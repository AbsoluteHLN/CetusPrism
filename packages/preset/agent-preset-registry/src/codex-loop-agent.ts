/**
 * Dedicated agent loop driver for the Codex external runtime.
 *
 * Codex executes as an app-server subprocess (`codex app-server --stdio`)
 * using the official JSON-RPC contract shared with
 * {@link @deepseek-ai/dsh-subagent-codex}. Turn bridging and attribution
 * (`external:codex`) come from {@link BaseExternalAgentDriver}.
 *
 * @module @deepseek-ai/dsh-agent-preset-registry/codex-loop-agent
 */

import type { Context } from '@deepseek-ai/cordis'
import type { AgentDriverFactory, AgentOptions } from '@deepseek-ai/dsh-agent'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import { BaseExternalAgentDriver, type BaseExternalAgentDriverOptions } from './external-agent-driver.ts'
import type { CodexRuntimeAdapterOptions } from './external-runtime-codex.ts'
import { CodexRuntimeAdapter } from './external-runtime-codex.ts'
import type { ExternalRuntimeAdapter } from './external-runtime.ts'

/** Construction options for {@link CodexLoopAgent}. */
export interface CodexLoopAgentOptions extends BaseExternalAgentDriverOptions<ExternalRuntimeAdapter> {}

/** Agent driver dedicated to Codex's independent loop. */
export class CodexLoopAgent extends BaseExternalAgentDriver<ExternalRuntimeAdapter> {
  constructor(
    loopCtx: Context,
    id: SessionId,
    options: AgentOptions,
    session: Session,
    driverOptions: CodexLoopAgentOptions,
  ) {
    super(loopCtx, id, options, session, driverOptions)
  }
}

/**
 * Create an {@link AgentDriverFactory} backed by the Codex independent loop.
 * @param adapter - the Codex runtime adapter instance.
 * @param options - Shared driver options.
 * @returns driver factory function for `agentLoop.createAgent`.
 */
export function createCodexLoopDriver(
  adapterOptions: CodexRuntimeAdapterOptions = {},
  options?: Omit<CodexLoopAgentOptions, 'adapter'>,
): AgentDriverFactory {
  return (loopCtx, id, agentOptions, session) =>
    new CodexLoopAgent(loopCtx, id, agentOptions, session, {
      adapter: new CodexRuntimeAdapter({
        ...adapterOptions,
        ...(session.header.cwd === undefined ? {} : { cwd: session.header.cwd }),
      }),
      ...options,
    })
}
