/** CetusPrism Agent driver backed by the official ZCode AgentRuntime. */

import type { Context } from '@deepseek-ai/cordis'
import { assembleContextFor, type AgentDriverFactory, type AgentOptions } from '@deepseek-ai/dsh-agent'
import {
  canonicalHeader, headerEquals, type EpochHeader, type Session, type SessionId,
} from '@deepseek-ai/dsh-session'
import { joinContextSections, renderContextSections, renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import { RuntimeContextProjection, SystemPromptProjection } from '@deepseek-ai/dsh-agent-loop/runtime-context'
import { LlmError, type GenerateOptions, type LlmCallConfig, type PreparedLlmCall } from '@deepseek-ai/dsh-llm'
import { deepFreeze } from '@deepseek-ai/dsh-util-values'
import { PiLoopAgent } from './pi-loop-agent.ts'
import { ZCodeCoreRuntime, type ZCodeCorePosition } from './zcode-core-runtime.ts'
import type { BaseExternalAgentDriverOptions } from './external-agent-driver.ts'

/** Construction options for the official ZCode Core driver. */
export type ZCodeCoreDriverOptions = Omit<BaseExternalAgentDriverOptions<ZCodeCoreRuntime>, 'adapter'>

/** One ZCode Agent lifecycle whose requests and tools remain governed by CetusPrism. */
export class ZCodeCoreDriver extends PiLoopAgent {
  private readonly core: ZCodeCoreRuntime
  private readonly systemPrompt: SystemPromptProjection
  private readonly runtimeContext: RuntimeContextProjection
  private requestHeaderLogged = false
  private surfaceGeneration = -1

  constructor(loopCtx: Context, id: SessionId, options: AgentOptions, session: Session, driverOptions: ZCodeCoreDriverOptions) {
    const core = new ZCodeCoreRuntime({ ctx: loopCtx, id, options, session })
    super(loopCtx, id, options, session, { ...driverOptions, adapter: core })
    this.core = core
    this.systemPrompt = new SystemPromptProjection(session)
    this.runtimeContext = new RuntimeContextProjection(this.ctx, session)
    core.bindAgent(this)
    core.prepareRequest = (position, signal) => this.prepareRequest(position, signal)
  }

  /** Bind the durable step before ZCode begins its first model round. */
  protected override beforeRun(turn: number, step: number): void {
    this.core.bindPosition({ turn, step })
  }

  private async prepareRequest(position: ZCodeCorePosition, signal: AbortSignal): Promise<GenerateOptions> {
    const baseline = this.session.requestHeader()
    const proposal = this.requestProposal(baseline)
    let prepared: PreparedLlmCall | undefined
    let config: LlmCallConfig
    try {
      prepared = await this.loopCtx.llm.prepareCall(proposal, signal)
      config = prepared.config
    } catch (error: unknown) {
      if (!(error instanceof LlmError) || error.code !== 'NO_ADAPTER') throw error
      config = proposal
    }
    const assembly = await this.loopCtx.systemPrompt.assemble(assembleContextFor(this, signal))
    signal.throwIfAborted()
    const rendered = renderPrompt(assembly)
    const sections = renderContextSections(assembly)
    const context = this.runtimeContext.project(joinContextSections(sections), sections)
    if (context !== undefined) this.session.append('user/message', context, { surfaceOp: 'append' })
    const startsSeries = !this.requestHeaderLogged && baseline !== undefined
      || this.surfaceGeneration !== this.session.surface.contentGeneration
    for (const commit of this.systemPrompt.project(rendered, {
      inHistory: prepared?.systemPromptUpdate === 'in-history', startsSeries,
    })) this.session.append('system/message', { turn: position.turn, step: position.step, message: commit.message }, commit.intent)
    const header = canonicalHeader({
      config,
      ...prepared === undefined ? {} : { adapterDefaults: prepared.adapterDefaults },
      ...assembly.tools.length === 0 ? {} : { tools: assembly.tools },
    })
    const changed = baseline === undefined || !headerEquals(baseline, header)
    if (!this.requestHeaderLogged) {
      this.session.append('request/header', {
        header, reason: baseline === undefined ? 'initial' : 'resume', ...startsSeries ? { startsSeries: true } : {},
      })
      this.requestHeaderLogged = true
    } else if (changed) {
      this.session.append('request/header', { header, reason: 'change', ...startsSeries ? { startsSeries: true } : {} })
    } else if (startsSeries) {
      this.session.append('request/header', { header, reason: 'series' })
    }
    const requestContext = {
      provider: config.provider, model: config.model,
      ...prepared?.context === undefined ? {} : { contextWindow: prepared.context.contextWindow },
      ...prepared?.systemPromptUpdate === undefined ? {} : { systemPromptUpdate: prepared.systemPromptUpdate },
    }
    const previousContext = this.session.requestContext()
    if (previousContext?.provider !== requestContext.provider
      || previousContext.model !== requestContext.model
      || previousContext.contextWindow !== requestContext.contextWindow
      || previousContext.systemPromptUpdate !== requestContext.systemPromptUpdate) {
      this.session.append('request/context', requestContext)
    }
    this.surfaceGeneration = this.session.surface.contentGeneration
    const messages = this.session.deriveMessages()
    for (const message of messages) deepFreeze(message)
    Object.freeze(messages)
    return {
      ...config, messages, toolHistory: this.session.toolHistory(),
      ...assembly.tools.length === 0 ? {} : { tools: assembly.tools },
      sessionId: this.id, signal,
    }
  }

  private requestProposal(header: EpochHeader | undefined): LlmCallConfig {
    if (header === undefined) {
      if (this.options.provider === undefined || this.options.model === undefined) {
        throw new Error(`agent "${this.id}" has no provider/model`)
      }
      return {
        provider: this.options.provider, model: this.options.model,
        ...this.options.reasoningEffort === undefined ? {} : { reasoningEffort: this.options.reasoningEffort },
        ...this.options.maxTokens === undefined ? {} : { maxTokens: this.options.maxTokens },
      }
    }
    const proposal = { ...header.config }
    if (header.adapterDefaults?.reasoningEffort === true) delete proposal.reasoningEffort
    if (header.adapterDefaults?.maxTokens === true) delete proposal.maxTokens
    return proposal
  }
}

/**
 * Build a driver factory backed by the official ZCode AgentRuntime.
 * @param options - Shared driver options.
 * @returns A factory that creates ZCode Core drivers.
 */
export function createZCodeCoreDriver(options: ZCodeCoreDriverOptions = {}): AgentDriverFactory {
  return (loopCtx, id, agentOptions, session) => new ZCodeCoreDriver(loopCtx, id, agentOptions, session, options)
}
