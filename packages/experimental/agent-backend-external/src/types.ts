/** Factory seam used by `dsh-agent-loop` when a session binds to Pi or ZCode. */

import type { Context } from '@deepseek-ai/cordis'
import type { AgentOptions } from '@deepseek-ai/dsh-agent'
import type { BuiltinAgentBackendId } from '@deepseek-ai/dsh-agent-preset-registry/types'
import type { Scope } from '@deepseek-ai/dsh-scope'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type { AgentCancelCause, CancelOptions } from '@deepseek-ai/dsh-agent'

/** Minimal driver surface `dsh-agent-loop` expects from any loop implementation. */
export interface AgentLoopDriver {
  readonly ctx: Context
  readonly scope: Scope
  cancel(cause: AgentCancelCause, options?: CancelOptions): void
  whenIdle(): Promise<void>
  runMaintenance<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T>
}

/** Creates a non-DSH loop driver for one published agent. */
export interface ExternalAgentLoopFactory {
  create(
    loopCtx: Context,
    id: SessionId,
    options: AgentOptions,
    session: Session,
    backend: Exclude<BuiltinAgentBackendId, 'dsh'>,
  ): AgentLoopDriver
}

declare module '@deepseek-ai/cordis' {
  interface Services {
  }
  interface Context {
    /** Present when the external agent backend plugin is mounted. */
    externalAgentLoop?: ExternalAgentLoopFactory
  }
}

export {}