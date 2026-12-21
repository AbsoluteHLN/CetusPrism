/**
 * Session loop driver that rebuilds its delegate when the execution backend
 * is selected on a still-blank session (before the first turn).
 */

import type { Context } from '@deepseek-ai/cordis'
import type {
  Agent,
  AgentCancelCause,
  AgentOptions,
  AgentStatus,
  CancelOptions,
  InboxTarget,
} from '@deepseek-ai/dsh-agent'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type { SessionLoopDriver } from './external-loop-seam.ts'

export type ResolvedSessionBackend = 'dsh' | 'pi' | 'zcode'

/**
 * Whether this session may rebind its loop driver on `agent-backend/selected`
 * before the first turn. Pure DSH sessions without an external-loop factory
 * keep a direct {@link ReactLoopAgent} handle, matching the pre-multibase path.
 */
export function needsBackendRouting(loopCtx: Context, session: Session): boolean {
  if (loopCtx.get('externalAgentLoop') !== undefined) return true
  return resolveSessionBackend(loopCtx, session) !== 'dsh'
}

/** Read the execution backend from projection and optional session header. */
export function resolveSessionBackend(loopCtx: Context, session: Session): ResolvedSessionBackend {
  const projected = loopCtx.sessionProjections.stateOf(session, 'agentBackend')
  if (projected === 'pi' || projected === 'zcode') return projected
  const header = session.header.agentBackend
  if (header === 'pi' || header === 'zcode') return header
  return 'dsh'
}

function normalizeBackendId(backend: string): ResolvedSessionBackend {
  return backend === 'pi' || backend === 'zcode' ? backend : 'dsh'
}

/**
 * Stable {@link Agent} handle that swaps {@link SessionLoopDriver} delegates when
 * `agent-backend/selected` arrives before turn 1.
 */
export class RoutedSessionLoopAgent implements Agent {
  private inner: SessionLoopDriver
  private boundBackend: ResolvedSessionBackend
  private swapping: Promise<void> | undefined

  constructor(
    private readonly loopCtx: Context,
    public readonly id: SessionId,
    public readonly options: AgentOptions,
    public readonly session: Session,
    private readonly createDriver: (backend: ResolvedSessionBackend, eventSubject: Agent) => SessionLoopDriver,
  ) {
    this.boundBackend = resolveSessionBackend(loopCtx, session)
    this.inner = createDriver(this.boundBackend, this)
    const dispose = loopCtx.on('agent-backend/selected', (sessionId: SessionId, backend: string) => {
      void this.onBackendSelected(sessionId, backend)
    })
    loopCtx.effect(() => dispose, `routedLoop.backendListener(${id})`)
  }

  get scope(): SessionLoopDriver['scope'] {
    return this.inner.scope
  }

  get ctx(): SessionLoopDriver['ctx'] {
    return this.inner.ctx
  }

  get inbox(): SessionLoopDriver['inbox'] {
    return this.inner.inbox
  }

  get status(): AgentStatus {
    return this.inner.status
  }

  private canSwapBackend(): boolean {
    const boundary = this.loopCtx.sessionProjections.stateOf(this.session, 'turnBoundary')
    if (boundary === undefined) return true
    return boundary.openTurnStartSeq === null && boundary.lastTurn === 0
  }

  private async onBackendSelected(sessionId: SessionId, backend: string): Promise<void> {
    if (sessionId !== this.id) return
    const next = normalizeBackendId(backend)
    if (next === this.boundBackend) return
    if (!this.canSwapBackend()) return
    if (this.swapping !== undefined) {
      await this.swapping
      if (next === this.boundBackend) return
      if (!this.canSwapBackend()) return
    }
    this.swapping = this.swapTo(next)
    try {
      await this.swapping
    } finally {
      this.swapping = undefined
    }
  }

  private async swapTo(next: ResolvedSessionBackend): Promise<void> {
    await this.inner.whenIdle()
    this.inner.cancel({ kind: 'disposed' })
    await this.inner.whenIdle()
    await this.inner.scope.dispose()
    this.boundBackend = next
    this.inner = this.createDriver(next, this)
  }

  cancel(cause: AgentCancelCause, options?: CancelOptions): void {
    this.inner.cancel(cause, options)
  }

  whenIdle(): Promise<void> {
    return this.inner.whenIdle()
  }

  runMaintenance<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> {
    return this.inner.runMaintenance(job)
  }

  send(message: UserMessage, target: InboxTarget, wakeup: boolean): void {
    this.inner.send(message, target, wakeup)
  }

  followup(message: UserMessage): void {
    this.inner.followup(message)
  }

  steer(message: UserMessage): void {
    this.inner.steer(message)
  }

  inject(message: UserMessage): void {
    this.inner.inject(message)
  }
}