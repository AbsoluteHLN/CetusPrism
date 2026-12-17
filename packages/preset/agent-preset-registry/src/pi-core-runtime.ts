/** Pi Agent Core scheduling with CetusPrism-owned model requests and tools. */

import { Agent, type AgentMessage, type AgentTool, type StreamFn } from '@earendil-works/pi-agent-core'
import { createAssistantMessageEventStream, type AssistantMessage, type Model } from '@earendil-works/pi-ai'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent as CetusAgent, AgentOptions } from '@deepseek-ai/dsh-agent'
import { LlmError, ToolCallId, type GenerateOptions, type RequestMessage, type ToolSchema } from '@deepseek-ai/dsh-llm'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import { scopeOf } from '@deepseek-ai/dsh-scope'
import type { ExternalRuntimeAdapter, ExternalRuntimeCapabilities, ExternalRuntimeEvent } from './external-runtime.ts'
import { parseToolArguments } from './tool-arguments.ts'

/** Inputs for one embedded Pi Core scheduler. */
export interface PiCoreRuntimeOptions {
  readonly ctx: Context
  readonly id: SessionId
  readonly options: AgentOptions
  readonly session: Session
}

/** Durable coordinates supplied by the owning driver. */
export interface PiCorePosition {
  readonly turn: number
  readonly step: number
}

/** Embedded Pi Agent Core version selected by the package manifest. */
export const PI_CORE_VERSION = '1.3.0'

const MODEL: Model<'openai-completions'> = {
  id: 'cetus-routed', name: 'CetusPrism', api: 'openai-completions', provider: 'cetus', baseUrl: '',
  input: ['text'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128_000, maxTokens: 8192, reasoning: false,
}

const EMPTY_USAGE: AssistantMessage['usage'] = {
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
}

function timestamp(message: RequestMessage): number {
  return 'timestamp' in message && typeof message.timestamp === 'number' ? message.timestamp : Date.now()
}

/** Convert one durable Cetus message to Pi's transcript representation. */
function toPi(message: RequestMessage): AgentMessage | undefined {
  const time = timestamp(message)
  switch (message.role) {
    case 'system':
      return { role: 'system', content: message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n'), timestamp: time }
    case 'user':
      return { role: 'user', content: message.content.flatMap(block => block.type === 'text' ? [{ type: 'text' as const, text: block.text }] : []), timestamp: time }
    case 'assistant':
      return {
        role: 'assistant',
        content: message.content.flatMap((block): AssistantMessage['content'] => {
          if (block.type === 'text') return [{ type: 'text', text: block.text }]
          if (block.type === 'reasoning') return [{ type: 'thinking', thinking: block.text }]
          if (block.type === 'tool-call') return [{ type: 'toolCall', id: block.id, name: block.name, arguments: parseToolArguments(block.arguments, block.name) }]
          return []
        }),
        api: 'openai-completions', provider: message.source.provider, model: message.source.model,
        usage: EMPTY_USAGE, stopReason: 'stop', timestamp: time,
      }
    case 'tool':
      return {
        role: 'toolResult', toolCallId: message.toolCallId, toolName: message.source.callId,
        isError: message.isError === true, timestamp: time,
        content: message.content.flatMap(block => block.type === 'text' ? [{ type: 'text' as const, text: block.text }] : []),
      }
    default:
      return undefined
  }
}

/** One Pi Core scheduler; the shared external driver owns all Session writes. */
export class PiCoreRuntime implements ExternalRuntimeAdapter {
  readonly runtimeId = 'pi' as const
  readonly runtimeVersion = PI_CORE_VERSION
  /** Builds the exact model-visible request from the durable Session. */
  prepareRequest: ((position: PiCorePosition, signal: AbortSignal) => Promise<GenerateOptions>) | undefined
  private readonly listeners = new Set<(event: ExternalRuntimeEvent) => void>()
  private agent: Agent | undefined
  private caller: CetusAgent | undefined
  private position: PiCorePosition | undefined

  constructor(private readonly options: PiCoreRuntimeOptions) {}

  /**
   * Bind the Cetus agent whose scope governs tool authorization.
   * @param agent - Agent used for Cetus tool authorization.
   */
  bindAgent(agent: CetusAgent): void { this.caller = agent }

  /**
   * Set the durable coordinates for the next model round.
   * @param position - Durable turn and step receiving the request.
   */
  bindPosition(position: PiCorePosition): void { this.position = position }

  capabilities(): ExternalRuntimeCapabilities {
    return { streaming: true, steering: false, followUp: false, hostPermission: true, hostUserInput: false, hostSideToolExecution: true }
  }

  async start(): Promise<void> {}
  async stop(): Promise<void> { this.agent?.abort() }
  async request(): Promise<unknown> { return {} }

  subscribe(listener: (event: ExternalRuntimeEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private emit(event: ExternalRuntimeEvent): void {
    for (const listener of this.listeners) listener(event)
  }

  /** Run one prompt through Pi Core and publish normalized events. */
  async runTurn(input: string, signal: AbortSignal): Promise<void> {
    const { ctx, session } = this.options
    const caller = this.caller
    if (caller === undefined) throw new Error('Pi Core requires a bound Cetus agent')
    const scope = scopeOf(caller.ctx)
    const tools: ToolSchema[] = ctx.tools.schemas(scope)
    const history = session.deriveMessages()
    let streamFailure: LlmError | undefined
    const last = history.at(-1)
    const initialMessages = (last?.role === 'user' ? history.slice(0, -1) : history).flatMap(message => {
      const converted = toPi(message)
      return converted === undefined ? [] : [converted]
    })
    const streamFn: StreamFn = (_model, _transcript, streamOptions) => {
      const stream = createAssistantMessageEventStream()
      const prepare = this.prepareRequest
      const partial = this.emptyMessage()
      void (async () => {
        try {
          if (prepare === undefined) throw new Error('Pi Core request builder is unavailable')
          const currentPosition = this.position
          if (currentPosition === undefined) throw new Error('Pi Core request was not bound to a durable step')
          const request = await prepare(currentPosition, streamOptions?.signal ?? signal)
          const bound = this.position
          if (bound === undefined) throw new Error('Pi Core request was not bound to a durable step')
          this.emit({ type: 'message_started', message: { role: 'assistant' }, ...bound })
          const system = request.messages.find(message => message.role === 'system')
          this.emit({
            type: 'request_started', provider: request.provider, model: request.model,
            system: system?.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n') ?? '',
            tools: request.tools ?? [], ...bound,
          })
          for await (const chunk of ctx.llm.stream(request)) {
            this.emit({ type: 'stream_chunk', chunk, ...bound })
            if (chunk.type === 'block-start') {
              partial.content[chunk.index] = chunk.blockType === 'reasoning'
                ? { type: 'thinking', thinking: '' }
                : chunk.blockType === 'tool-call'
                  ? { type: 'toolCall', id: '', name: '', arguments: {} }
                  : { type: 'text', text: '' }
              stream.push({
                type: chunk.blockType === 'reasoning' ? 'thinking_start' : chunk.blockType === 'tool-call' ? 'toolcall_start' : 'text_start',
                contentIndex: chunk.index, partial: structuredClone(partial),
              })
            } else if (chunk.type === 'text-delta') {
              const block = partial.content[chunk.index]
              if (block?.type === 'text') block.text += chunk.text
              stream.push({ type: 'text_delta', contentIndex: chunk.index, delta: chunk.text, partial: structuredClone(partial) })
            } else if (chunk.type === 'reasoning-delta') {
              const block = partial.content[chunk.index]
              if (block?.type === 'thinking') block.thinking += chunk.text
              stream.push({ type: 'thinking_delta', contentIndex: chunk.index, delta: chunk.text, partial: structuredClone(partial) })
            } else if (chunk.type === 'tool-call-delta') {
              const block = partial.content[chunk.index]
              if (block?.type === 'toolCall') {
                block.id = chunk.id
                if (chunk.name !== undefined) block.name = chunk.name
              }
              stream.push({ type: 'toolcall_delta', contentIndex: chunk.index, delta: chunk.argumentsDelta, partial: structuredClone(partial) })
            } else if (chunk.type === 'block-end' && chunk.block.type === 'tool-call') {
              partial.content[chunk.index] = {
                type: 'toolCall', id: chunk.block.id, name: chunk.block.name,
                arguments: parseToolArguments(chunk.block.arguments, chunk.block.name),
              }
            } else if (chunk.type === 'finish') {
              partial.stopReason = chunk.reason.kind === 'aborted' || chunk.reason.kind === 'error'
                ? chunk.reason.kind
                : chunk.reason.kind === 'tool-calls' ? 'toolUse' : chunk.reason.kind === 'max-tokens' ? 'length' : 'stop'
              if (chunk.reason.kind === 'aborted' || chunk.reason.kind === 'error') {
                partial.errorMessage = chunk.reason.failure.message
                streamFailure = new LlmError(chunk.reason.failure.message, chunk.reason.failure.code, {
                  ...chunk.reason.failure.status === undefined ? {} : { status: chunk.reason.failure.status },
                  ...chunk.reason.failure.providerRetryAfterMs === undefined ? {} : { providerRetryAfterMs: chunk.reason.failure.providerRetryAfterMs },
                  ...chunk.reason.failure.requestId === undefined ? {} : { requestId: chunk.reason.failure.requestId },
                  ...chunk.reason.failure.offloadImages === undefined ? {} : { offloadImages: chunk.reason.failure.offloadImages },
                })
                stream.push({ type: 'error', reason: chunk.reason.kind, error: structuredClone(partial) })
              } else {
                stream.push({ type: 'done', reason: partial.stopReason as 'stop' | 'length' | 'toolUse', message: structuredClone(partial) })
              }
            }
          }
        } catch (error: unknown) {
          const streamSignal = streamOptions?.signal ?? signal
          partial.stopReason = streamSignal.aborted ? 'aborted' : 'error'
          partial.errorMessage = error instanceof Error ? error.message : String(error)
          if (error instanceof LlmError) streamFailure = error
          stream.push({ type: 'error', reason: partial.stopReason, error: structuredClone(partial) })
        }
        stream.end(structuredClone(partial))
      })()
      return stream
    }
    const agentTools: AgentTool[] = tools.map(schema => ({
      name: schema.name, description: schema.description, label: schema.name,
      parameters: schema.parameters as AgentTool['parameters'],
      async execute(toolCallId, args, toolSignal) {
        const schemaArguments = typeof args === 'object' && args !== null && !Array.isArray(args) ? args : {}
        const result = await ctx.tools.execute({
          callId: ToolCallId(toolCallId), name: schema.name, arguments: schemaArguments,
          agent: caller, signal: toolSignal ?? signal,
        })
        return {
          content: result.content.flatMap(block => block.type === 'text' ? [{ type: 'text' as const, text: block.text }] : []),
          details: result.isError ? result.error : result.value,
          isError: result.isError,
        }
      },
    }))
    const agent = new Agent({ initialState: { messages: initialMessages, tools: agentTools, model: MODEL }, streamFn })
    this.agent = agent
    const unsubscribe = agent.subscribe(event => {
      const position = this.position
      if (position === undefined) return
      if (event.type === 'message_end' && event.message.role === 'assistant') {
        this.position = { turn: position.turn, step: position.step + 1 }
      } else if (event.type === 'tool_execution_start') {
        this.emit({ type: 'tool_started', toolCallId: event.toolCallId, toolName: event.toolName, args: event.args, ...position })
      } else if (event.type === 'tool_execution_end') {
        const step = this.position?.step ?? position.step
        this.emit({
          type: 'tool_finished', toolCallId: event.toolCallId, toolName: event.toolName,
          result: event.result.content.flatMap((block: { type: string; text?: string }) => block.type === 'text' ? [block.text ?? ''] : []).join('\n'),
          isError: event.isError, turn: position.turn, step,
        })
      }
    })
    const abort = (): void => { agent.abort() }
    signal.addEventListener('abort', abort, { once: true })
    try {
      await agent.prompt(input)
      await agent.waitForIdle()
      const last = agent.state.messages.findLast((message): message is AssistantMessage => message.role === 'assistant')
      if (last?.stopReason === 'error' || last?.stopReason === 'aborted') {
        throw streamFailure ?? new Error(last.errorMessage ?? `Pi stopped with ${last.stopReason}`)
      }
    } finally {
      signal.removeEventListener('abort', abort)
      unsubscribe()
      this.agent = undefined
    }
  }

  async abortTurn(): Promise<void> { this.agent?.abort() }

  private emptyMessage(): AssistantMessage {
    return {
      role: 'assistant', content: [], api: 'openai-completions', provider: 'cetus', model: 'cetus-routed',
      usage: EMPTY_USAGE, stopReason: 'stop', timestamp: Date.now(),
    }
  }
}
