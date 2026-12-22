import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry, { agentEvents, type Agent, type AgentOptions } from '@deepseek-ai/dsh-agent'
import AgentLoop, { ReactLoopInbox, type SessionLoopDriver } from '@deepseek-ai/dsh-agent-loop'
import type { ResolvedSessionBackend } from '../src/routed-session-loop-agent.ts'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import SessionStore, { SessionId, type Session } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { agentBackendProjectionDefinition } from '@deepseek-ai/dsh-agent-preset-registry'

class ExternalStub implements SessionLoopDriver {
  readonly scope
  readonly ctx
  readonly inbox: ReactLoopInbox
  readonly backend: 'pi' | 'zcode'
  readonly status = 'idle' as const

  constructor(
    loopCtx: Context,
    public readonly id: SessionId,
    public readonly options: AgentOptions,
    public readonly session: Session,
    backend: 'pi' | 'zcode',
  ) {
    this.backend = backend
    this.scope = createScope(loopCtx, this)
    this.ctx = this.scope.ctx
    this.inbox = new ReactLoopInbox(loopCtx.sessionProjections, session, agentEvents(loopCtx, this))
  }

  cancel(): void {}
  whenIdle(): Promise<void> { return Promise.resolve() }
  runMaintenance<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> { return job(new AbortController().signal) }
  send(): void {}
  followup(): void {}
  steer(): void {}
  inject(): void {}
}

async function harness(): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  ctx.sessionProjections.register(agentBackendProjectionDefinition)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(AgentRegistry)
  return ctx
}

describe('session backend routing', () => {
  it('rebuilds the loop driver when backend is selected before the first turn', async () => {
    const ctx = await harness()
    const create = vi.fn((
      loopCtx: Context,
      id: SessionId,
      options: AgentOptions,
      session: Session,
      backend: ResolvedSessionBackend,
      _eventSubject: Agent,
    ) => new ExternalStub(loopCtx, id, options, session, backend as 'pi' | 'zcode'))
    ctx.provide('externalAgentLoop', { create })
    await ctx.plugin(AgentLoop, { agents: [] })
    const agent = await ctx.agentLoop.create(SessionId('routing'), { provider: 'mock', model: 'mock' })
    expect(create).not.toHaveBeenCalled()
    agent.session.append('agent-backend/selected', { agentBackend: 'pi' })
    ctx.emit('agent-backend/selected', agent.session.id, 'pi')
    await expect.poll(() => create.mock.calls.length).toBe(1)
    expect(create.mock.calls[0]?.[4]).toBe('pi')
    const driver = agent as SessionLoopDriver
    expect(driver.scope).toBe(create.mock.results[0]?.value.scope)
    await ctx.fiber.dispose()
  })
})