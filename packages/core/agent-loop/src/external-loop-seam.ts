/**
 * Type-only seam for optional Pi/ZCode drivers without depending on the experimental plugin package.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentOptions } from '@deepseek-ai/dsh-agent'
import type { Scope } from '@deepseek-ai/dsh-scope'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'

/** Lifecycle owner used by agent-loop for both DSH and external session drivers. */
export type SessionLoopDriver = Agent & { readonly scope: Scope }

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionStateMap {
    /** Execution backend bound before the first turn (`dsh-agent-preset-registry`). */
    agentBackend: 'dsh' | 'pi' | 'zcode'
  }
}

/** Factory provided by `@deepseek-ai/dsh-experimental-agent-backend-external` when mounted. */
export interface ExternalAgentLoopFactory {
  create(
    loopCtx: Context,
    id: SessionId,
    options: AgentOptions,
    session: Session,
    backend: 'pi' | 'zcode',
    eventSubject: Agent,
  ): SessionLoopDriver
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    externalAgentLoop?: ExternalAgentLoopFactory
  }

  interface Events {
  /**
   * Emitted when a blank session selects an execution backend (`dsh-agent-preset-registry`).
   * @param sessionId - bound session.
   * @param agentBackend - chosen backend id.
   */
    'agent-backend/selected'(sessionId: SessionId, agentBackend: string): void
  }
}

export {}