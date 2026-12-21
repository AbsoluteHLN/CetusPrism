/**
 * Minimal agent loop that delegates turns to an external Pi or ZCode runtime.
 *
 * DSH sessions keep using `ReactLoopAgent`; this driver is only constructed
 * when the session projection names a non-DSH backend.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentCancelCause, AgentOptions, CancelOptions } from '@deepseek-ai/dsh-agent'
import { agentEvents } from '@deepseek-ai/dsh-agent'
import { createAssistantMessage } from '@deepseek-ai/dsh-llm'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import { createScope, type Scope } from '@deepseek-ai/dsh-scope'
import type { BuiltinAgentBackendId } from '@deepseek-ai/dsh-agent-preset-registry/types'
import type { AgentLoopDriver } from './types.ts'
import type { InboxTarget } from '@deepseek-ai/dsh-agent'
import type { StdioRuntimeBridge } from './stdio-runtime.ts'

/** Bridge one external runtime process for a single session agent. */
export class ExternalLoopAgent implements Agent, AgentLoopDriver {
  readonly scope: Scope
  readonly ctx: Context
  private activityDone = Promise.resolve()
  private disposed = false
  private runtime: StdioRuntimeBridge | undefined

  constructor(
    private readonly loopCtx: Context,
    public readonly id: SessionId,
    public readonly options: AgentOptions,
    public readonly session: Session,
    private readonly backend: Exclude<BuiltinAgentBackendId, 'dsh'>,
    private readonly openRuntime: (backend: Exclude<BuiltinAgentBackendId, 'dsh'>) => Promise<StdioRuntimeBridge>,
  ) {
    this.scope = createScope(loopCtx, this)
    this.ctx = this.scope.ctx
    agentEvents(loopCtx, this)
    this.ctx.effect(() => () => { void this.stopRuntime() }, `externalLoop.runtime(${id})`)
  }

  send(message: UserMessage, _target: InboxTarget, wakeup: boolean): void {
    if (wakeup) void this.runUserTurn(message)
  }

  followup(message: UserMessage): void {
    void this.runUserTurn(message)
  }

  steer(message: UserMessage): void {
    void this.runUserTurn(message)
  }

  inject(message: UserMessage): void {
    void this.runUserTurn(message)
  }

  private async stopRuntime(): Promise<void> {
    if (this.runtime === undefined) return
    const runtime = this.runtime
    this.runtime = undefined
    await runtime.stop().catch(() => undefined)
  }

  cancel(_cause: AgentCancelCause, _options: CancelOptions = {}): void {
    void this.stopRuntime()
  }

  async whenIdle(): Promise<void> {
    await this.activityDone
  }

  runMaintenance<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> {
    return job(new AbortController().signal)
  }

  /** Run one user turn through the external runtime and log model-visible events. */
  async runUserTurn(message: UserMessage): Promise<void> {
    const done = Promise.withResolvers<void>()
    this.activityDone = done.promise
    const turn = (this.loopCtx.sessionProjections.stateOf(this.session, 'turnBoundary')?.lastTurn ?? 0) + 1
    try {
      if (this.runtime === undefined) {
        this.runtime = await this.openRuntime(this.backend)
        await this.runtime.start()
      }
      this.session.append('user/message', message)
      this.session.append('turn/start', { turn })
      const text = typeof message.content === 'string'
        ? message.content
        : JSON.stringify(message.content)
      await this.runtime.request('session/prompt', { text })
      const assistant = createAssistantMessage({
        role: 'assistant',
        content: `[${this.backend}] external runtime accepted turn (${text.length} chars)`,
      })
      this.session.append('assistant/message', { turn, step: 0, message: assistant, stream: false })
      this.session.append('turn/end', { turn, reason: { kind: 'completed' } })
    } finally {
      done.resolve()
    }
  }
}