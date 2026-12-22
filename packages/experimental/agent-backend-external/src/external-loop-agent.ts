/**
 * Minimal agent loop that delegates turns to an external Pi or ZCode runtime.
 *
 * DSH sessions keep using `ReactLoopAgent`; this driver is only constructed
 * when the session projection names a non-DSH backend.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {
  Agent,
  AgentCancelCause,
  AgentEventDispatch,
  AgentOptions,
  AgentStatus,
  CancelOptions,
  InboxTarget,
} from '@deepseek-ai/dsh-agent'
import { agentEvents } from '@deepseek-ai/dsh-agent'
import { createAssistantMessage } from '@deepseek-ai/dsh-llm'
import { ReactLoopInbox } from '@deepseek-ai/dsh-agent-loop'
import type { BuiltinAgentBackendId } from '@deepseek-ai/dsh-agent-preset-registry'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import { createScope, type Scope } from '@deepseek-ai/dsh-scope'
import type {} from '@deepseek-ai/dsh-session-projection'
import type { StdioRuntimeBridge } from './stdio-runtime.ts'

type ExternalBackend = Exclude<BuiltinAgentBackendId, 'dsh'>

type Phase =
  | { kind: 'idle'; lastTurn: number }
  | { kind: 'running'; abort: AbortController; turn: number; wakeRequested: boolean }

/** Bridge one external runtime process for a single session agent. */
export class ExternalLoopAgent implements Agent {
  readonly scope: Scope
  readonly ctx: Context
  readonly inbox: ReactLoopInbox
  private readonly dispatch: AgentEventDispatch
  private phase: Phase
  private activityDone = Promise.resolve()
  private runtime: StdioRuntimeBridge | undefined

  constructor(
    private readonly loopCtx: Context,
    public readonly id: SessionId,
    public readonly options: AgentOptions,
    public readonly session: Session,
    private readonly backend: ExternalBackend,
    private readonly openRuntime: (backend: ExternalBackend) => Promise<StdioRuntimeBridge>,
    eventSubject: Agent = this,
  ) {
    this.dispatch = agentEvents(loopCtx, eventSubject)
    this.scope = createScope(loopCtx, this)
    this.ctx = this.scope.ctx
    this.inbox = new ReactLoopInbox(this.loopCtx.sessionProjections, session, this.dispatch)
    const lastTurn = this.loopCtx.sessionProjections.stateOf(session, 'turnBoundary')?.lastTurn ?? 0
    this.phase = { kind: 'idle', lastTurn }
    this.ctx.effect(() => () => { void this.stopRuntime() }, `externalLoop.runtime(${id})`)
  }

  get status(): AgentStatus {
    return this.phase.kind === 'idle' ? 'idle' : 'running'
  }

  private setPhase(next: Phase): void {
    const previousStatus = this.status
    this.phase = next
    const status = this.status
    if (previousStatus !== status) this.dispatch.emit('agent/status', { status })
  }

  send(message: UserMessage, target: InboxTarget, wakeup: boolean): void {
    this.inbox.append(target, message)
    if (wakeup) this.wakeDriver()
  }

  followup(message: UserMessage): void {
    this.send(message, 'next-turn', true)
  }

  steer(message: UserMessage): void {
    this.send(message, 'next-step', true)
  }

  inject(message: UserMessage): void {
    this.send(message, 'next-step', false)
  }

  private wakeDriver(): void {
    if (this.phase.kind !== 'idle') {
      if (this.phase.kind === 'running') this.phase.wakeRequested = true
      return
    }
    const driver = Promise.withResolvers<void>()
    this.activityDone = driver.promise
    const turn = this.phase.lastTurn + 1
    this.setPhase({ kind: 'running', abort: new AbortController(), turn, wakeRequested: false })
    void (async () => {
      try {
        const messages = this.inbox.claim('next-turn', turn)
        for (const userMessage of messages) {
          this.session.append('user/message', userMessage, { surfaceOp: 'append' })
        }
        const prompt = messages.map((m) => (
          typeof m.content === 'string' ? m.content : JSON.stringify(m.content)
        )).join('\n')
        await this.runExternalTurn(turn, prompt)
      } finally {
        this.setPhase({ kind: 'idle', lastTurn: turn })
        driver.resolve()
        if (this.phase.kind === 'idle' && this.inbox.hasPending) this.wakeDriver()
      }
    })()
  }

  private async stopRuntime(): Promise<void> {
    if (this.runtime === undefined) return
    const runtime = this.runtime
    this.runtime = undefined
    await runtime.stop().catch(() => undefined)
  }

  cancel(_cause: AgentCancelCause, options: CancelOptions = {}): void {
    if (!options.keepInbox) this.inbox.clear()
    if (this.phase.kind === 'running') this.phase.abort.abort(_cause)
  }

  async whenIdle(): Promise<void> {
    await this.activityDone
  }

  runMaintenance<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.phase.kind !== 'idle') throw new Error(`agent "${this.id}" already has active work`)
    return job(new AbortController().signal)
  }

  /** Run one user turn through the external runtime and log model-visible events. */
  private async runExternalTurn(turn: number, text: string): Promise<void> {
    try {
      if (this.runtime === undefined) {
        this.runtime = await this.openRuntime(this.backend)
        await this.runtime.start()
      }
      this.session.append('turn/start', { turn })
      await this.runtime.request('session/prompt', { text })
      const assistant = createAssistantMessage({
        content: [{ type: 'text', text: `[${this.backend}] external runtime accepted turn (${text.length} chars)` }],
        source: {
          provider: this.options.provider ?? 'external',
          model: this.options.model ?? this.backend,
        },
      })
      this.session.append('assistant/message', {
        turn,
        step: 0,
        message: assistant,
        stream: [],
      }, { surfaceOp: 'append' })
      this.session.append('turn/end', { turn, reason: { kind: 'completed' } })
    } finally {
      // activityDone owned by wakeDriver
    }
  }
}