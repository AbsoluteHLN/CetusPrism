import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime, {
  LlmAdapter, ToolCallId, createUserMessage, type GenerateOptions, type StreamChunk,
} from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import { createPiCoreDriver } from '../src/pi-core-driver.ts'

async function harness(): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(AgentLoop, { agents: [] })
  return ctx
}

function prompt(agent: { followup(message: ReturnType<typeof createUserMessage>): void }, text: string): void {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
}

function toolRound(id: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id: ToolCallId(id), name: 'record', argumentsDelta: '{"text":"' },
    { type: 'tool-call-delta', index: 0, id: ToolCallId(id), argumentsDelta: 'hello"}' },
    { type: 'block-end', index: 0, block: { type: 'tool-call', id: ToolCallId(id), name: 'record', arguments: '{"text":"hello"}' } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ]
}

function textRound(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

class ScriptedAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []
  private index = 0

  constructor(readonly rounds: StreamChunk[][]) { super() }

  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(structuredClone(options))
    const round = this.rounds[this.index++]
    if (round === undefined) throw new Error('unexpected model round')
    for (const chunk of round) yield chunk
  }
}

class WaitingAdapter extends LlmAdapter {
  started = false

  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.started = true
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'partial answer' }
    await new Promise<void>((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true })
    })
  }
}

describe('PiCoreDriver', () => {
  it('uses Cetus routing and tools, logging each Pi round before its tool result', async () => {
    const ctx = await harness()
    const adapter = new ScriptedAdapter([toolRound('call-1'), textRound('finished')])
    ctx.llm.registerAdapter(['cetus'], adapter)
    ctx.systemPrompt.section({ name: 'test', order: 0, text: 'Pi system prompt' })
    let executions = 0
    ctx.tools.register(defineTool({
      name: 'record', description: 'record text', parameters: { text: { type: 'string', required: true } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args) { executions += 1; return args.text },
    }))
    const handle = await ctx.agentLoop.createAgent(ctx, {
      sessionId: SessionId('pi-core-success'), agentOptions: { provider: 'cetus', model: 'test-model' },
      driver: createPiCoreDriver(),
    })
    try {
      prompt(handle.agent, 'run')
      await handle.agent.whenIdle()
      expect(executions).toBe(1)
      expect(adapter.requests).toHaveLength(2)
      expect(adapter.requests[0]?.tools?.map(tool => tool.name)).toEqual(['record'])
      expect(adapter.requests[1]?.messages.some(message => message.role === 'tool')).toBe(true)
      const events = handle.agent.session.snapshotEvents()
      expect(events.filter(event => event.type === 'request/header')).toHaveLength(1)
      expect(events.filter(event => event.type === 'request/context')).toHaveLength(1)
      expect(events.filter(event => event.type === 'step/start')).toHaveLength(2)
      const assistants = events.filter(event => event.type === 'assistant/message')
      expect(assistants).toHaveLength(2)
      expect(assistants[0]?.data.message.content).toContainEqual({
        type: 'tool-call', id: 'call-1', name: 'record', arguments: '{"text":"hello"}',
      })
      const callIndex = events.findIndex(event => event.type === 'tool/call')
      const assistantIndex = events.findIndex(event => event.type === 'assistant/message')
      const resultIndex = events.findIndex(event => event.type === 'tool/result')
      expect(assistantIndex).toBeLessThan(callIndex)
      expect(callIndex).toBeLessThan(resultIndex)
      expect(events.at(-1)).toMatchObject({ type: 'turn/end', data: { reason: { kind: 'completed' } } })
    } finally {
      await handle.dispose()
      await ctx.fiber.dispose()
    }
  })

  it('enforces tools/pre-execute before the Pi tool body runs', async () => {
    const ctx = await harness()
    const adapter = new ScriptedAdapter([toolRound('denied'), textRound('denied result received')])
    ctx.llm.registerAdapter(['cetus'], adapter)
    let executions = 0
    ctx.tools.register(defineTool({
      name: 'record', description: 'record text', parameters: { text: { type: 'string', required: true } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args) { executions += 1; return args.text },
    }))
    ctx.on('tools/pre-execute', async (_exec, _next) => ({ kind: 'deny', reason: 'not allowed' }))
    const handle = await ctx.agentLoop.createAgent(ctx, {
      sessionId: SessionId('pi-core-denied'), agentOptions: { provider: 'cetus', model: 'test-model' },
      driver: createPiCoreDriver(),
    })
    try {
      prompt(handle.agent, 'run')
      await handle.agent.whenIdle()
      expect(executions).toBe(0)
      expect(adapter.requests).toHaveLength(2)
      const result = handle.agent.session.snapshotEvents().find(event => event.type === 'tool/result')
      expect(result).toMatchObject({ data: { message: { isError: true } } })
    } finally {
      await handle.dispose()
      await ctx.fiber.dispose()
    }
  })

  it('cancels the embedded scheduler and preserves the streamed prefix', async () => {
    const ctx = await harness()
    const adapter = new WaitingAdapter()
    ctx.llm.registerAdapter(['cetus'], adapter)
    const handle = await ctx.agentLoop.createAgent(ctx, {
      sessionId: SessionId('pi-core-cancel'), agentOptions: { provider: 'cetus', model: 'test-model' },
      driver: createPiCoreDriver(),
    })
    try {
      prompt(handle.agent, 'wait')
      await vi.waitFor(() => { expect(adapter.started).toBe(true) })
      handle.agent.cancel({ kind: 'user' })
      await handle.agent.whenIdle()
      const events = handle.agent.session.snapshotEvents()
      expect(events.at(-1)).toMatchObject({ type: 'turn/end', data: { reason: { kind: 'aborted', reason: { kind: 'user' } } } })
      expect(events.find(event => event.type === 'assistant/message')).toMatchObject({
        data: { interrupted: true, message: { content: [{ type: 'text', text: 'partial answer' }] } },
      })
    } finally {
      await handle.dispose()
      await ctx.fiber.dispose()
    }
  })

  it('rebuilds a resumed request from the durable Session', async () => {
    const ctx = await harness()
    const adapter = new ScriptedAdapter([textRound('first answer')])
    ctx.llm.registerAdapter(['cetus'], adapter)
    const first = await ctx.agentLoop.createAgent(ctx, {
      sessionId: SessionId('pi-core-resume'), agentOptions: { provider: 'cetus', model: 'test-model' },
      driver: createPiCoreDriver(),
    })
    let seed: ReturnType<typeof first.agent.session.snapshotEvents> = []
    try {
      prompt(first.agent, 'remember this')
      await first.agent.whenIdle()
      seed = first.agent.session.snapshotEvents()
    } finally {
      await first.dispose()
    }
    const resumedAdapter = new ScriptedAdapter([textRound('second answer')])
    adapter.stream = resumedAdapter.stream.bind(resumedAdapter)
    const resumed = await ctx.agentLoop.createAgent(ctx, {
      sessionId: SessionId('pi-core-resumed'), seed,
      agentOptions: { provider: 'cetus', model: 'test-model' }, driver: createPiCoreDriver(),
    })
    try {
      prompt(resumed.agent, 'continue')
      await resumed.agent.whenIdle()
      expect(resumedAdapter.requests[0]?.messages).toEqual(expect.arrayContaining([
        expect.objectContaining({ role: 'user', content: [{ type: 'text', text: 'remember this' }] }),
        expect.objectContaining({ role: 'assistant', content: [{ type: 'text', text: 'first answer' }] }),
      ]))
      expect(resumed.agent.session.snapshotEvents().filter(event => event.type === 'request/header')).toHaveLength(2)
      expect(resumed.agent.session.snapshotEvents().at(-1)).toMatchObject({ type: 'turn/end', data: { reason: { kind: 'completed' } } })
    } finally {
      await resumed.dispose()
      await ctx.fiber.dispose()
    }
  })

  it('rejects malformed model tool JSON without executing the tool', async () => {
    const ctx = await harness()
    const adapter = new ScriptedAdapter([toolRound('pi-invalid')])
    adapter.rounds[0] = [adapter.rounds[0]![0]!, adapter.rounds[0]![1]!, {
      type: 'block-end', index: 0,
      block: { type: 'tool-call', id: ToolCallId('pi-invalid'), name: 'record', arguments: '{"text":' },
    }]
    ctx.llm.registerAdapter(['cetus'], adapter)
    let executions = 0
    ctx.tools.register(defineTool({
      name: 'record', description: 'record text', parameters: { text: { type: 'string', required: true } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute() { executions += 1; return 'unexpected' },
    }))
    const handle = await ctx.agentLoop.createAgent(ctx, {
      sessionId: SessionId('pi-core-invalid-json'), agentOptions: { provider: 'cetus', model: 'test-model' },
      driver: createPiCoreDriver(),
    })
    try {
      prompt(handle.agent, 'run')
      await handle.agent.whenIdle()
      expect(executions).toBe(0)
      expect(handle.agent.session.snapshotEvents().at(-1)).toMatchObject({
        type: 'turn/end', data: { reason: { kind: 'error', error: { code: 'INVALID_ARGS' } } },
      })
    } finally {
      await handle.dispose()
      await ctx.fiber.dispose()
    }
  })

  it('preserves structured model failure facts', async () => {
    const ctx = await harness()
    const adapter = new ScriptedAdapter([[{
      type: 'finish', reason: { kind: 'error', failure: { message: 'rate limited', code: 'RATE_LIMIT', status: 429 } },
    }]])
    ctx.llm.registerAdapter(['cetus'], adapter)
    const handle = await ctx.agentLoop.createAgent(ctx, {
      sessionId: SessionId('pi-core-rate-limit'), agentOptions: { provider: 'cetus', model: 'test-model' },
      driver: createPiCoreDriver(),
    })
    try {
      prompt(handle.agent, 'run')
      await handle.agent.whenIdle()
      expect(handle.agent.session.snapshotEvents().at(-1)).toMatchObject({
        type: 'turn/end', data: { reason: { kind: 'error', error: { code: 'RATE_LIMIT', status: 429 } } },
      })
    } finally {
      await handle.dispose()
      await ctx.fiber.dispose()
    }
  })
})
