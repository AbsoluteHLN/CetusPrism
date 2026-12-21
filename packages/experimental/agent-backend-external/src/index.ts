/** Registers Pi/ZCode backends and supplies the non-DSH agent loop driver. */

import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { createExternalRuntimeProvider } from '@deepseek-ai/dsh-agent-preset-registry'
import type { ExternalAgentLoopFactory } from './types.ts'
import { ExternalLoopAgent } from './external-loop-agent.ts'
import { createStdioRuntimeBridge } from './stdio-runtime.ts'

export type { ExternalAgentLoopFactory, AgentLoopDriver } from './types.ts'

export default class ExternalAgentBackendPlugin {
  static inject = ['agentPresets'] as const
  static Config = z.object({
    piCommand: z.string().optional(),
    zcodeCommand: z.string().optional(),
  })

  constructor(
    ctx: Context,
    private readonly config: z.infer<typeof ExternalAgentBackendPlugin.Config>,
  ) {
    const factory: ExternalAgentLoopFactory = {
      create: (loopCtx, id, options, session, backend) => new ExternalLoopAgent(
        loopCtx,
        id,
        options,
        session,
        backend,
        async (runtimeId) => createStdioRuntimeBridge(
          runtimeId,
          runtimeId === 'pi' ? this.config.piCommand : this.config.zcodeCommand,
        ),
      ),
    }
    ctx.provide('externalAgentLoop', factory)

    const disposers: Array<() => void> = []
    if (this.config.piCommand !== undefined || process.env.DSH_PI_COMMAND !== undefined) {
      disposers.push(ctx.agentPresets.registerBackend(createExternalRuntimeProvider('pi', {
        command: this.config.piCommand ?? process.env.DSH_PI_COMMAND,
      })))
    }
    if (this.config.zcodeCommand !== undefined || process.env.DSH_ZCODE_COMMAND !== undefined) {
      disposers.push(ctx.agentPresets.registerBackend(createExternalRuntimeProvider('zcode', {
        command: this.config.zcodeCommand ?? process.env.DSH_ZCODE_COMMAND,
      })))
    }
    ctx.effect(() => () => { for (const dispose of disposers) dispose() }, 'external-agent-backend: providers')
  }
}