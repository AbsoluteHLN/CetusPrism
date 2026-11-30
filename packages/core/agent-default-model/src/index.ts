/**
 * Default model selection for an Agent without a session-specific selection.
 *
 * @module @deepseek-ai/dsh-agent-default-model
 */
import type {} from '@deepseek-ai/dsh-settings'

import type { Volatile } from '@deepseek-ai/cordis'

import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-config-editor'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Default model selection for Agents created without an explicit model. */
    agentDefaultModel: AgentDefaultModelConfig
  }
}

/** Default model selection supplied by plugin configuration. */
export interface Config {
  /** Registered provider route. */
  provider: Volatile<string>
  /** Provider-owned model id. */
  model: Volatile<string>
  /** Adapter-owned reasoning effort; omission follows the provider default. */
  reasoningEffort: Volatile<string | undefined>
}

/** Project stored settings onto the Agent-facing selection type. */
function selection(settings: { provider: string; model: string; reasoningEffort?: string }): ModelSelection {
  return {
    provider: settings.provider,
    model: settings.model,
    ...settings.reasoningEffort === undefined
      ? {}
      : { reasoningEffort: ReasoningEffortId(settings.reasoningEffort) },
  }
}

/**
 * Owns the default model selection independently of any Host or transport.
 * Each operation reads the owning Config references.
 */
export class AgentDefaultModelConfig extends Service {
  private saves: Promise<void> = Promise.resolve()

  static Config = z.object({
    provider: z.string().required().volatile(),
    model: z.string().required().volatile(),
    reasoningEffort: z.string().volatile(),
  })

  constructor(private readonly ownerContext: Context, private config: Config) {
    super(ownerContext, 'agentDefaultModel')

    ownerContext.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ownerContext.fiber)) })
  }

  /**
   * Read the current default model selection.
   * @returns a detached provider, model, and optional reasoning selection.
   */
  currentSelection(): ModelSelection {
    const reasoningEffort = this.config.reasoningEffort.get()
    return selection({
      provider: this.config.provider.get(), model: this.config.model.get(),
      ...reasoningEffort === undefined ? {} : { reasoningEffort },
    })
  }

  /**
   * Apply a selection to the live plugin config so `currentSelection()` changes
   * before any profile persistence runs.
   * @param next - resolved selection accepted by an entry point.
   * @returns after the Loader entry settles, when a bound entry exists.
   */
  private async applyLiveSelection(next: ModelSelection): Promise<void> {
    const entry = this.ownerContext.fiber.entry
    const fiber = entry?.fiber
    if (entry === undefined || fiber === undefined) return
    const current = structuredClone((entry.options.config ?? {}) as Record<string, unknown>)
    const config = {
      provider: next.provider,
      model: next.model,
      reasoningEffort: next.reasoningEffort === undefined ? undefined : String(next.reasoningEffort),
    }
    await entry.update({ config: { ...current, ...config } })
    await fiber.await()
  }

  /**
   * Save the complete default model selection. The live Config references update
   * immediately; profile persistence is optional when a configuration editor is
   * mounted. Saves commit in submission order; a failed write rejects its caller
   * without blocking later saves.
   * @param next - resolved selection accepted by an entry point.
   * @returns fulfillment after the live entry and optional profile write settle.
   */
  async saveSelection(next: ModelSelection): Promise<void> {
    // The selection is snapshotted here, at call time: the live update awaits
    // before it writes, and a caller that mutates its own object in the
    // meantime must not change what this save persists.
    const snapshot: ModelSelection = {
      provider: next.provider, model: next.model,
      ...next.reasoningEffort === undefined ? {} : { reasoningEffort: next.reasoningEffort },
    }
    await this.applyLiveSelection(snapshot)
    const entry = this.ownerContext.fiber.entry
    if (entry === undefined) return
    const editor = this.ctx.get('configEditor')
    if (editor === undefined) return
    const config = {
      provider: snapshot.provider, model: snapshot.model,
      ...snapshot.reasoningEffort === undefined ? {} : { reasoningEffort: String(snapshot.reasoningEffort) },
    }
    const saved = this.saves.then(() => editor.edit(entry, () => config))
    this.saves = saved.catch(() => {})
    await saved
  }
}

export default AgentDefaultModelConfig
