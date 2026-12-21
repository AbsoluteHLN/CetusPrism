/** Registers Pi/ZCode backends and supplies the non-DSH agent loop driver. */

import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { createExternalRuntimeProvider } from '@deepseek-ai/dsh-agent-preset-registry'
import type { ExternalAgentLoopFactory } from './types.ts'
import { ExternalLoopAgent } from './external-loop-agent.ts'
import { createStdioRuntimeBridge } from './stdio-runtime.ts'

export type { ExternalAgentLoopFactory } from './types.ts'

export default class ExternalAgentBackendPlugin {
  static inject = ['agentPresets'] as const
  static Config = z.object({
    piCommand: z.union([z.string().min(1), z.const(undefined)]),
    zcodeCommand: z.union([z.string().min(1), z.const(undefined)]),
  })

  constructor(
    ctx: Context,
    private readonly config: { piCommand?: string | undefined; zcodeCommand?: string | undefined },
  ) {
    const factory: ExternalAgentLoopFactory = {
      create: (loopCtx, id, options, session, backend, eventSubject) => new ExternalLoopAgent(
        loopCtx,
        id,
        options,
        session,
        backend,
        async (runtimeId) => createStdioRuntimeBridge(
          runtimeId,
          runtimeId === 'pi' ? this.config.piCommand : this.config.zcodeCommand,
        ),
        eventSubject,
      ),
    }
    ctx.provide('externalAgentLoop', factory)

    const disposers: Array<() => void> = []
    if (this.config.piCommand !== undefined || process.env.DSH_PI_COMMAND !== undefined) {
      const piCommand = this.config.piCommand ?? process.env.DSH_PI_COMMAND
      disposers.push(ctx.agentPresets.registerBackend(createExternalRuntimeProvider('pi', {
        ...piCommand === undefined ? {} : { command: piCommand },
      })))
    }
    if (this.config.zcodeCommand !== undefined || process.env.DSH_ZCODE_COMMAND !== undefined) {
      const zcodeCommand = this.config.zcodeCommand ?? process.env.DSH_ZCODE_COMMAND
      disposers.push(ctx.agentPresets.registerBackend(createExternalRuntimeProvider('zcode', {
        ...zcodeCommand === undefined ? {} : { command: zcodeCommand },
      })))
    }
    ctx.effect(() => () => { for (const dispose of disposers) dispose() }, 'external-agent-backend: providers')
  }
}