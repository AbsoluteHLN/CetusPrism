/** Official ZCode AgentRuntime scheduling with CetusPrism-owned I/O and persistence. */

import {
  AgentRuntime,
  createToolRegistry,
  defaultToolScheduler,
  type SessionEvent,
  type ToolEntry,
  type AgentRuntimeDeps,
} from '@zcode/core'
import {
  InMemorySessionEventStore, createRootTraceContext, createSessionId,
  type Model, type ModelEvent, type ModelRequest, type ModelResult, type SessionEventStorePort,
} from '@zcode/contracts'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent as CetusAgent, AgentOptions } from '@deepseek-ai/dsh-agent'
import { LlmError, ToolCallId, type GenerateOptions, type LlmFailure, type StreamChunk, type ToolSchema } from '@deepseek-ai/dsh-llm'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import { scopeOf } from '@deepseek-ai/dsh-scope'
import type { ExternalRuntimeAdapter, ExternalRuntimeCapabilities, ExternalRuntimeEvent } from './external-runtime.ts'
import { parseToolArguments } from './tool-arguments.ts'

/** ZCode revision used by the vendored runtime. */
export const ZCODE_CORE_COMMIT = '82a618d43999f50b22115cfba5d602ec2c6b9e8b'

/** Inputs for one governed ZCode scheduler. */
export interface ZCodeCoreRuntimeOptions {
  readonly ctx: Context
  readonly id: SessionId
  readonly options: AgentOptions
  readonly session: Session
}

/** Durable coordinates for one ZCode model round. */
export interface ZCodeCorePosition {
  readonly turn: number
  readonly step: number
}

/** One official ZCode runtime; Cetus remains the only durable transcript. */
export class ZCodeCoreRuntime implements ExternalRuntimeAdapter {
  readonly runtimeId = 'zcode' as const
  readonly runtimeVersion = ZCODE_CORE_COMMIT
  /** Builds each request from the durable Cetus Session. */
  prepareRequest: ((position: ZCodeCorePosition, signal: AbortSignal) => Promise<GenerateOptions>) | undefined
  private readonly listeners = new Set<(event: ExternalRuntimeEvent) => void>()
  private readonly eventStore: SessionEventStorePort = new InMemorySessionEventStore({ retention: 'unbounded' })
  private caller: CetusAgent | undefined
  private runtime: AgentRuntime | undefined
  private position: ZCodeCorePosition | undefined
  private currentTurn = 0
  private currentStep = 0
  private hasRequest = false
  private readonly toolNames = new Map<string, string>()
  private readonly toolResults = new Map<string, { result: unknown; isError: boolean }>()
  private readonly finishedToolCalls = new Set<string>()

  private executor(): NonNullable<AgentRuntimeDeps['toolExecutor']> {
    type Executor = NonNullable<AgentRuntimeDeps['toolExecutor']>
    type ScheduleOptions = Parameters<Executor['executeSchedule']>[2]
    type BatchOptions = Parameters<Executor['executeBatch']>[1]
    const caller = this.caller
    if (caller === undefined) throw new Error('ZCode requires a bound Cetus agent')
    const executeOne: Executor['execute'] = async (call, options) => {
      const startedAt = new Date()
      const result = await this.options.ctx.tools.execute({
        callId: ToolCallId(call.id), name: call.name,
        arguments: typeof call.input === 'object' && call.input !== null && !Array.isArray(call.input) ? call.input : {},
        agent: caller, signal: options?.signal ?? new AbortController().signal,
      })
      const text = result.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
      this.toolResults.set(call.id, { result: text, isError: result.isError })
      const message = result.isError ? result.error.message : text
      const error = result.isError ? { type: 'ToolExecutionFailed', message } : undefined
      return {
        toolCallId: call.id, toolName: call.name, success: !result.isError,
        output: error === undefined ? result.value : text,
        modelContent: text, durationMs: Date.now() - startedAt.getTime(), startedAt, completedAt: new Date(),
        ...error === undefined ? {} : { error },
      }
    }
    return {
      areReadsDeniedWithoutPrompt: async paths => paths.map(() => false),
      execute: executeOne,
      executeBatch: async (calls: Parameters<Executor['executeBatch']>[0], options?: BatchOptions) => {
        const results = []
        for (const call of calls) results.push(await executeOne(call, options))
        return results
      },
      async *executeSchedule(calls, _schedule, options?: ScheduleOptions) {
        yield { type: 'batch_start', parallelGroupIndex: 0, toolCallIds: calls.map(call => call.id) }
        const results = []
        for (const call of calls) results.push(await executeOne(call, options))
        yield { type: 'batch_complete', parallelGroupIndex: 0, results }
        return results
      },
      trackExternalBackgroundTask: async () => {},
    }
  }

  constructor(private readonly options: ZCodeCoreRuntimeOptions) {}

  /**
   * Bind the Cetus agent whose scope authorizes every tool call.
   * @param agent - Agent used for Cetus tool authorization.
   */
  bindAgent(agent: CetusAgent): void { this.caller = agent }

  /**
   * Bind the durable step before ZCode starts its turn.
   * @param position - Durable turn and step receiving the request.
   */
  bindPosition(position: ZCodeCorePosition): void { this.position = position }

  capabilities(): ExternalRuntimeCapabilities {
    return { streaming: true, steering: false, followUp: false, hostPermission: true, hostUserInput: false, hostSideToolExecution: true }
  }

  async start(): Promise<void> {}

  async stop(): Promise<void> {
    if (this.runtime === undefined) return
    this.runtime.stopActiveForegroundExecution()
    await this.runtime.close()
    this.runtime = undefined
  }

  async request(): Promise<unknown> { return {} }

  subscribe(listener: (event: ExternalRuntimeEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private emit(event: ExternalRuntimeEvent): void {
    for (const listener of this.listeners) listener(event)
  }

  private async generate(request: ModelRequest): Promise<ModelResult> {
    const prepare = this.prepareRequest
    const position = this.position
    if (prepare === undefined || position === undefined) throw new Error('ZCode request is not bound to a durable step')
    const signal = request.abortSignal ?? new AbortController().signal
    const generated = await prepare(position, signal)
    this.bindRound()
    const bound = this.position ?? position
    const system = generated.messages.find(message => message.role === 'system')
    this.emit({
      type: 'request_started', provider: generated.provider, model: generated.model,
      system: system?.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n') ?? '',
      tools: generated.tools ?? [], ...bound,
    })
    const textBlocks: NonNullable<ModelResult['textBlocks']> = []
    const reasoning: NonNullable<ModelResult['reasoning']> = []
    const toolCalls: NonNullable<ModelResult['toolCalls']> = []
    let finishReason = 'stop'
    const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
    const emitChunk = (chunk: StreamChunk): void => {
      this.emit({ type: 'stream_chunk', chunk, ...bound })
      if (chunk.type === 'block-end') {
        if (chunk.block.type === 'text') textBlocks.push({ type: 'text', text: chunk.block.text })
        if (chunk.block.type === 'reasoning') reasoning.push({ type: 'reasoning', text: chunk.block.text })
      }
      if (chunk.type === 'finish') {
        finishReason = chunk.reason.kind === 'tool-calls' ? 'tool-calls' : chunk.reason.kind === 'max-tokens' ? 'length' : chunk.reason.kind
        if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') throw this.modelFailure(chunk.reason.failure)
      }
    }
    for await (const chunk of this.options.ctx.llm.stream(generated)) {
      if (chunk.type === 'block-end' && chunk.block.type === 'tool-call') {
        toolCalls.push({ id: chunk.block.id, name: chunk.block.name, input: parseToolArguments(chunk.block.arguments, chunk.block.name) })
      }
      emitChunk(chunk)
    }
    return {
      text: textBlocks.map(block => block.text).join(''),
      textBlocks, reasoning,
      finishReason, usage, toolCalls,
    }
  }

  private async *stream(request: ModelRequest): AsyncIterable<ModelEvent> {
    const prepare = this.prepareRequest
    const position = this.position
    if (prepare === undefined || position === undefined) throw new Error('ZCode request is not bound to a durable step')
    const generated = await prepare(position, request.abortSignal ?? new AbortController().signal)
    this.bindRound()
    const bound = this.position ?? position
    const system = generated.messages.find(message => message.role === 'system')
    this.emit({
      type: 'request_started', provider: generated.provider, model: generated.model,
      system: system?.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n') ?? '',
      tools: generated.tools ?? [], ...bound,
    })
    let textIndex = 0
    let reasoningIndex = 0
    let toolIndex = 0
    const toolIds = new Map<number, { id: string; name: string; input: string }>()
    const toolCalls: NonNullable<ModelResult['toolCalls']> = []
    let finishReason = 'stop'
    const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
    yield { type: 'start' }
    for await (const chunk of this.options.ctx.llm.stream(generated)) {
      this.emit({ type: 'stream_chunk', chunk, ...bound })
      if (chunk.type === 'block-start') {
        if (chunk.blockType === 'text') yield { type: 'text_start', id: `text-${textIndex++}` }
        if (chunk.blockType === 'reasoning') yield { type: 'reasoning_start', id: `reasoning-${reasoningIndex++}` }
        if (chunk.blockType === 'tool-call') {
          const id = `tool-${toolIndex++}`
          toolIds.set(chunk.index, { id, name: '', input: '' })
          yield { type: 'tool_input_start', id, toolName: '' }
        }
      } else if (chunk.type === 'text-delta') {
        yield { type: 'text_delta', text: chunk.text }
      } else if (chunk.type === 'reasoning-delta') {
        yield { type: 'reasoning_delta', text: chunk.text }
      } else if (chunk.type === 'tool-call-delta') {
        const tool = toolIds.get(chunk.index)
        if (tool !== undefined) {
          tool.name = chunk.name ?? tool.name
          tool.input += chunk.argumentsDelta
          yield { type: 'tool_input_delta', id: tool.id, delta: chunk.argumentsDelta }
        }
      } else if (chunk.type === 'block-end' && chunk.block.type === 'tool-call') {
        const tool = toolIds.get(chunk.index)
        const call = { id: chunk.block.id, name: chunk.block.name, input: parseToolArguments(chunk.block.arguments, chunk.block.name) }
        toolCalls.push(call)
        if (tool !== undefined) {
          tool.id = call.id
          tool.name = call.name
          tool.input = chunk.block.arguments
          yield { type: 'tool_input_end', id: call.id }
        }
        yield { type: 'tool_call', toolCall: call }
      } else if (chunk.type === 'finish') {
        finishReason = chunk.reason.kind === 'tool-calls' ? 'tool-calls' : chunk.reason.kind === 'max-tokens' ? 'length' : chunk.reason.kind
        if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') throw this.modelFailure(chunk.reason.failure)
      }
    }
    yield { type: 'finish', finishReason, usage }
  }

  private modelFactory: NonNullable<AgentRuntimeDeps['modelFactory']> = input => {
    const make = (options: NonNullable<Model['options']>): Model => ({
      providerId: input.selection.providerId as Model['providerId'],
      modelId: input.selection.modelId as Model['modelId'],
      properties: {
        requiresMfjsToolSchema: false,
        contextWindow: 128_000, inputFormat: { supportsText: true, supportsImage: false, supportsVideo: false, supportsAudio: false, supportsPdf: false },
        outputFormat: { supportsText: true }, supportsToolCall: true, supportsJsonSchemaOutput: false,
        supportsNativeWebSearch: false, supportsMidConversationSystem: true,
      },
      optionSpecs: {
        reasoningLevel: { values: ['disabled'], map: 'cetus' },
        maxOutputTokens: { max: options.maxOutputTokens ?? 8192, map: 'cetus' },
      },
      options,
      bind: next => make({ ...options, ...next }),
      generateText: request => this.generate(request),
      streamText: request => this.stream(request),
    })
    const reasoningLevel = input.selection.options?.reasoningLevel
    return make({
      ...reasoningLevel === undefined ? {} : { reasoningLevel },
      maxOutputTokens: this.options.options.maxTokens ?? 8192,
    })
  }

  private toolEntry(schema: ToolSchema): ToolEntry {
    const caller = this.caller
    const runtime = this
    if (caller === undefined) throw new Error('ZCode requires a bound Cetus agent')
    return {
      capability: schema.name,
      inputSchema: schema.parameters as Record<string, unknown>,
      outputSchema: { type: 'object' },
      permission: {
        permission: 'read', reason: 'CetusPrism authorizes this call before execution', riskLevel: 'low',
        sideEffectScope: 'none', needsApproval: false, patternSources: [], denyPriority: 'afterStaticAllow',
      },
      resultBudget: { maxInlineBytes: 1_000_000, maxModelBytes: 1_000_000, strategy: 'truncate' },
      timeout: { kind: 'none' },
      cancellation: { supported: true, cleanup: 'bestEffort', userVisibleMessage: 'Tool call cancelled' },
      trace: { required: true, propagateToAdapters: false, recordInput: 'full', recordOutput: 'full' },
      metadata: {
        name: schema.name, description: schema.description, readOnly: true, destructive: false,
        concurrentSafe: true, sideEffectScope: 'none', riskLevel: 'low', needsApproval: false,
      },
      async handler(args, context) {
        const value = typeof args === 'object' && args !== null && !Array.isArray(args) ? args : {}
        try {
          const result = await runtime.options.ctx.tools.execute({
            callId: ToolCallId(context.toolCallId), name: schema.name, arguments: value,
            agent: caller, signal: context.abortSignal,
          })
          const text = result.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
          const message = result.isError ? result.error.message : text
          runtime.toolResults.set(context.toolCallId, { result: text, isError: result.isError })
          if (result.isError) throw new Error(message)
          return { content: [{ type: 'text', text }], details: result.value }
        } catch (error: unknown) {
          if (!runtime.toolResults.has(context.toolCallId)) {
            runtime.toolResults.set(context.toolCallId, { result: error instanceof Error ? error.message : String(error), isError: true })
          }
          throw error
        }
      },
    }
  }

  private onEvent = (event: SessionEvent): void => {
    const payload = event.payload
    if (typeof payload !== 'object' || payload === null) return
    const data = payload as Record<string, unknown>
    if (event.type === 'streaming_tool_ledger_updated' && data.status === 'tool_started') {
      const toolCallId = String(data.toolCallId ?? '')
      const toolName = String(data.toolName ?? '')
      this.toolNames.set(toolCallId, toolName)
      this.emit({
        type: 'tool_started', toolCallId, toolName,
        args: data.input, ...this.position,
      })
    } else if (event.type === 'tool_call_result') {
      const toolCallId = String(data.toolCallId ?? '')
      if (this.finishedToolCalls.has(toolCallId)) return
      this.finishedToolCalls.add(toolCallId)
      const result = data.result
      const output = typeof result === 'object' && result !== null && 'output' in result ? result.output : result
      const settled = this.toolResults.get(toolCallId)
      this.emit({
        type: 'tool_finished', toolCallId, toolName: String(data.toolName ?? ''),
        result: settled?.result ?? (typeof output === 'string' ? output : JSON.stringify(output)),
        isError: settled?.isError ?? false,
        ...this.position,
      })
      this.toolResults.delete(toolCallId)
      this.toolNames.delete(toolCallId)
    } else if (event.type === 'tool_call_error') {
      const toolCallId = String(data.toolCallId ?? '')
      if (this.finishedToolCalls.has(toolCallId)) return
      const settled = this.toolResults.get(toolCallId)
      const error = data.error
      const message = typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : settled?.result ?? 'Tool execution failed'
      this.finishedToolCalls.add(toolCallId)
      this.emit({
        type: 'tool_finished', toolCallId, toolName: this.toolNames.get(toolCallId) ?? '',
        result: message, isError: true, ...this.position,
      })
      this.toolResults.delete(toolCallId)
      this.toolNames.delete(toolCallId)
    } else if (event.type === 'streaming_tool_ledger_updated' && data.status === 'tool_result_committed') {
      const toolCallId = String(data.toolCallId ?? '')
      if (this.finishedToolCalls.has(toolCallId)) return
      const settled = this.toolResults.get(toolCallId)
      if (settled !== undefined) {
        this.finishedToolCalls.add(toolCallId)
        this.emit({
          type: 'tool_finished', toolCallId, toolName: this.toolNames.get(toolCallId) ?? String(data.toolName ?? ''),
          result: settled.result, isError: settled.isError, ...this.position,
        })
        this.toolResults.delete(toolCallId)
        this.toolNames.delete(toolCallId)
      }
    }
  }

  private bindRound(): void {
    if (this.hasRequest) {
      this.currentStep += 1
      this.emit({ type: 'message_started', message: { role: 'assistant' }, turn: this.currentTurn, step: this.currentStep })
    }
    this.position = { turn: this.currentTurn, step: this.currentStep }
    this.hasRequest = true
  }

  /** Execute one prompt using the official ZCode turn loop and scheduler. */
  async runTurn(input: string, signal: AbortSignal): Promise<void> {
    const { ctx, id } = this.options
    const caller = this.caller
    if (caller === undefined) throw new Error('ZCode requires a bound Cetus agent')
    const tools = ctx.tools.schemas(scopeOf(caller.ctx))
    const registry = createToolRegistry()
    for (const tool of tools) registry.register(this.toolEntry(tool), { silentDuplicateWarning: true })
    const runtime = new AgentRuntime(createSessionId(id), {
      workingDirectory: process.cwd(), mode: 'build', maxTurns: 100, modelStreaming: 'on',
      modelSelection: {
        providerId: this.options.options.provider ?? 'zcode', modelId: this.options.options.model ?? 'zcode',
        options: { reasoningLevel: 'disabled' },
      },
      subagents: { enabled: false }, toolConcurrency: { maxConcurrency: 2 },
    }, {
      eventStore: this.eventStore, modelFactory: this.modelFactory,
      toolRegistry: registry, toolExecutor: this.executor(), toolScheduler: defaultToolScheduler,
      traceContext: createRootTraceContext({ sessionId: createSessionId(id) }),
    })
    this.runtime = runtime
    this.currentTurn = this.position?.turn ?? 0
    this.currentStep = this.position?.step ?? 0
    this.hasRequest = false
    this.toolNames.clear()
    this.toolResults.clear()
    this.finishedToolCalls.clear()
    const unsubscribe = runtime.subscribeEvents({ onSessionEvent: this.onEvent })
    const abort = (): void => { runtime.stopActiveForegroundExecution() }
    signal.addEventListener('abort', abort, { once: true })
    try {
      await runtime.executeTurn(input, undefined, { abortSignal: signal })
      signal.throwIfAborted()
    } catch (error: unknown) {
      throw this.locateLlmFailure(error) ?? error
    } finally {
      signal.removeEventListener('abort', abort)
      unsubscribe()
      await runtime.close()
      this.runtime = undefined
    }
  }

  async abortTurn(): Promise<void> { this.runtime?.stopActiveForegroundExecution() }

  private modelFailure(failure: LlmFailure): LlmError {
    return new LlmError(failure.message, failure.code, {
      ...failure.status === undefined ? {} : { status: failure.status },
      ...failure.providerRetryAfterMs === undefined ? {} : { providerRetryAfterMs: failure.providerRetryAfterMs },
      ...failure.requestId === undefined ? {} : { requestId: failure.requestId },
      ...failure.offloadImages === undefined ? {} : { offloadImages: failure.offloadImages },
    })
  }

  private locateLlmFailure(error: unknown): LlmError | undefined {
    if (error instanceof LlmError) return error
    if (error instanceof AggregateError) {
      for (const member of error.errors) {
        const failure = this.locateLlmFailure(member)
        if (failure !== undefined) return failure
      }
    }
    return error instanceof Error ? this.locateLlmFailure(error.cause) : undefined
  }
}
