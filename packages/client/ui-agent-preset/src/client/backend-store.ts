/**
 * The execution-backend catalog as the composer reads it.
 *
 * A backend owns the Agent lifecycle, the request scheduling and the tool
 * execution. It is a separate dimension from the preset (the prompt, the tool
 * set and the runtime constraints) and from the model (the provider, the model
 * and the effort routing).
 *
 * The catalog comes from one `agentPresets.backends` call. Every backend stays
 * visible even when it cannot start a session, because the reason it cannot
 * is exactly what the composer has to explain.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the ctx.remote merge into this program.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { AgentBackendCatalog } from '@deepseek-ai/dsh-agent-preset-registry/types'

/** One execution backend as the composer renders it. */
export interface AgentBackendOption {
  /** Stable backend identity. */
  readonly id: 'dsh' | 'pi' | 'zcode'
  /** Display name of the backend. */
  readonly name: string
  /** Installed runtime version, or `unconfigured` when no runtime answered. */
  readonly version: string
  /** Whether this backend can start a session. */
  readonly availability: 'ready' | 'unconfigured' | 'incompatible'
  /** Why this backend cannot start a session; absent when it can. */
  readonly reason?: string
}

/** The backend every session runs on unless a registered runtime replaces it. */
export const DEFAULT_AGENT_BACKEND = 'dsh'

/** Backend chip snapshot. */
export interface AgentBackendSeatState {
  /** The catalog read state; `unavailable` means the host offers no backends. */
  status: 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'
  /** The read failure, when the host answered with one. */
  error: string | null
  /** Every backend, DSH first. */
  options: readonly AgentBackendOption[]
  /** The backend the next session runs on. */
  current: string
  /** The refusal a pick produced, with the reason the host gave. */
  refusal: string | null
}

const INITIAL: AgentBackendSeatState = {
  status: 'idle', error: null, options: [], current: DEFAULT_AGENT_BACKEND, refusal: null,
}

/**
 * Read the backend catalog, turning a refusal into the message the chip shows.
 * @param ctx - the browser plugin context carrying the Remote namespaces.
 * @returns the catalog, or the message to show in its place.
 */
export async function readBackendCatalog(ctx: ClientContext): Promise<
  { ok: true; value: AgentBackendCatalog } | { ok: false; error: string }
> {
  const result = await ctx.remote.agentPresets.backends()
  if (result.ok) return { ok: true, value: result.value }
  // Execution backends are optional: without that service every session runs
  // on DSH, so callers receive the same empty catalog as a mounted service
  // that offers none.
  if (result.error.code === 'gateway/invocation-unavailable') return { ok: true, value: { backends: [] } }
  return { ok: false, error: result.error.message }
}

/**
 * The catalog rows as the chip renders them.
 * @param backends - the catalog the host answered with.
 * @returns one option per backend, in host order.
 */
export function backendOptions(
  backends: readonly {
    id: 'dsh' | 'pi' | 'zcode'
    name: string
    version: string
    availability: 'ready' | 'unconfigured' | 'incompatible'
    reason?: string
  }[],
): AgentBackendOption[] {
  return backends.map(backend => ({
    id: backend.id,
    name: backend.name,
    version: backend.version,
    availability: backend.availability,
    ...backend.reason === undefined ? {} : { reason: backend.reason },
  }))
}

/** Staged backend choice shared across composer backend chips. */
export interface AgentBackendStage {
  id: string | undefined
}

function backendOf(
  session: Pick<import('@deepseek-ai/dsh-api-session-controller/client').SessionSummary, 'projectionValues'> | undefined,
): string | undefined {
  const value = session?.projectionValues?.agentBackend
  return typeof value === 'string' ? value : undefined
}

/**
 * The controller behind the composer backend chip.
 *
 * Catalog reads stay deployment-wide; a pick stages until a blank session can
 * commit it through `agentPresets.selectBackend`.
 */
export class AgentBackendSeatController {
  /** Chip snapshot the renderer subscribes to. */
  readonly store: SnapshotStore<AgentBackendSeatState> = createSnapshotStore(INITIAL)

  /** Only the newest catalog read may publish after overlapping refreshes. */
  private loadGeneration = 0
  private pendingSelection: Promise<undefined> | undefined

  constructor(
    private readonly ctx: ClientContext,
    private readonly currentSession: () => Pick<
      import('@deepseek-ai/dsh-api-session-controller/client').SessionSummary,
      'id' | 'blank' | 'projectionValues'
    > | undefined,
    private readonly staged: AgentBackendStage = { id: undefined },
  ) {}

  private set(patch: Partial<AgentBackendSeatState>): void {
    this.store.set({ ...this.store.getSnapshot(), ...patch })
  }

  private clearStage(): void {
    this.staged.id = undefined
  }

  /**
   * Read the backend catalog.
   * @returns once the snapshot reflects the host.
   */
  async load(): Promise<void> {
    const generation = ++this.loadGeneration
    this.set({ status: 'loading', error: null })
    const catalog = await readBackendCatalog(this.ctx)
    if (generation !== this.loadGeneration) return
    if (!catalog.ok) {
      this.set({ status: 'error', error: catalog.error })
      return
    }
    const options = backendOptions(catalog.value.backends)
    if (options.length === 0) {
      this.set({ status: 'unavailable', options: [] })
      return
    }
    const session = this.currentSession()
    const fallback = DEFAULT_AGENT_BACKEND
    this.set({
      status: 'ready',
      error: null,
      options,
      current: this.staged.id ?? (session === undefined ? fallback : backendOf(session) ?? fallback),
      refusal: null,
    })
    await this.apply()
  }

  /**
   * Pick the backend the next session runs on.
   * @param id - the requested backend identity.
   * @returns the refusal text, or undefined once the pick settled.
   */
  async select(id: string): Promise<string | undefined> {
    const refusal = this.refusalForId(id)
    if (refusal !== undefined) {
      this.set({ refusal })
      return refusal
    }
    this.staged.id = id
    this.set({ current: id, refusal: null })
    return await this.apply(true)
  }

  private refusalForId(id: string): string | undefined {
    const backend = this.store.getSnapshot().options.find(option => option.id === id)
    if (backend === undefined) return `unknown agent backend: ${id}`
    if (backend.availability !== 'ready') return backend.reason ?? `${backend.name} backend is not configured`
    return undefined
  }

  /** Acknowledge a displayed refusal. */
  dismissRefusal(): void {
    this.set({ refusal: null })
  }

  /** Commit a staged backend to the current blank session when possible. */
  async apply(asked = false): Promise<string | undefined> {
    while (this.pendingSelection !== undefined) await this.pendingSelection
    const staged = this.staged.id
    const session = this.currentSession()
    if (staged === undefined) {
      const current = session === undefined ? DEFAULT_AGENT_BACKEND : backendOf(session) ?? DEFAULT_AGENT_BACKEND
      if (current !== this.store.getSnapshot().current) this.set({ current })
      return
    }
    if (session === undefined) return
    if (!session.blank && !asked) {
      this.clearStage()
      return
    }
    if ((backendOf(session) ?? DEFAULT_AGENT_BACKEND) === staged) {
      this.clearStage()
      return
    }
    const localRefusal = this.refusalForId(staged)
    if (localRefusal !== undefined) {
      this.set({ refusal: localRefusal })
      this.clearStage()
      return localRefusal
    }
    const completion = Promise.withResolvers<undefined>()
    this.pendingSelection = completion.promise
    this.clearStage()
    try {
      const result = await this.ctx.remote.agentPresets.selectBackend(session.id, staged)
      if (!result.ok) {
        const refusal = result.error.message
        this.set({ refusal, current: backendOf(session) ?? DEFAULT_AGENT_BACKEND })
        return refusal
      }
      this.set({ current: result.value, refusal: null })
    } catch (error) {
      const refusal = error instanceof Error ? error.message : String(error)
      this.set({ refusal })
      return refusal
    } finally {
      this.pendingSelection = undefined
      completion.resolve(undefined)
    }
    return undefined
  }
}
