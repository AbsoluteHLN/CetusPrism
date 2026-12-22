/** Team-specific model ceiling, kept separate from the shared Subagent allowlist. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SettingsFormScope, SettingsFormScopeSnapshot } from '@deepseek-ai/dsh-client-ui-primitives'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import {
  subagentModelCandidates, subagentModelKey,
  type AllowedSubagentModel, type SubagentModelCandidate, type SubagentModelSelectionSettings,
} from './subagent-model-selection-card-controller.ts'

/** Team-specific model restrictions stored in the profile configuration. */
export interface TeamModelRestrictionSettings {
  allowedModels: AllowedSubagentModel[]
  defaultModel?: AllowedSubagentModel
  allowedEfforts?: string[]
  allowedBackends?: string[]
  allowedPresets?: string[]
}

/** One selectable Team range row (effort, execution backend, or preset). */
export interface TeamRangeOption {
  readonly id: string
  readonly label: string
  readonly selected: boolean
  /** Whether the deployment still advertises this id. */
  readonly registered: boolean
}

/** Catalog candidate annotated with the current Host authorization. */
export interface TeamModelRestrictionCandidate extends SubagentModelCandidate {
  /** This exact provider/model pair is also admitted by the shared Subagent policy. */
  hostAllowed: boolean
}

/** Observable Team settings form and catalog state. */
export interface TeamModelRestrictionState {
  available: boolean
  writable: boolean
  dirty: boolean
  invalid: boolean
  saving: boolean
  failed: boolean
  conflicted: boolean
  globalEnabled: boolean
  candidates: readonly TeamModelRestrictionCandidate[]
  catalogStatus: 'idle' | 'loading' | 'ready' | 'error'
  catalogPartial: boolean
  defaultModelKey: string
  effortOptions: readonly TeamRangeOption[]
  backendOptions: readonly TeamRangeOption[]
  presetOptions: readonly TeamRangeOption[]
  directoryStatus: 'idle' | 'loading' | 'ready' | 'error'
}

/** Form actions and observable state consumed by the Team settings card. */
export interface TeamModelRestrictionFace {
  hooks: { teamModelRestrictionCard: SnapshotStore<TeamModelRestrictionState> }
  toggleModel: (key: string) => void
  setDefault: (key: string) => void
  toggleEffort: (id: string) => void
  toggleBackend: (id: string) => void
  togglePreset: (id: string) => void
  retryCatalog: () => void
  save: () => void
  discard: () => void
}

type TeamRoute = { provider: string; model: string }
type CatalogModel = {
  id: string
  name: string
  reasoning?: { efforts: readonly { id: string; name: string }[] }
}
type CatalogGroup = { id: string; name: string; models: readonly CatalogModel[] }

type Draft = {
  routes: Map<string, TeamRoute>
  defaultModel?: TeamRoute
  efforts: Set<string>
  backends: Set<string>
  presets: Set<string>
  revision?: number
}

function copyRoutes(routes: readonly TeamRoute[]): TeamRoute[] {
  return routes.map(route => ({ ...route }))
}

function sameRoutes(left: readonly TeamRoute[], right: readonly TeamRoute[]): boolean {
  if (left.length !== right.length) return false
  const rightKeys = new Set(right.map(subagentModelKey))
  return left.every(route => rightKeys.has(subagentModelKey(route)))
}

function sameRoute(left: TeamRoute | undefined, right: TeamRoute | undefined): boolean {
  return left === undefined || right === undefined
    ? left === right
    : left.provider === right.provider && left.model === right.model
}

function defaultKey(route: TeamRoute | undefined): string {
  return route === undefined ? '' : `${encodeURIComponent(route.provider)}:${encodeURIComponent(route.model)}`
}

function sortedStrings(values: Iterable<string>): string[] {
  return [...values].sort((left, right) => left.localeCompare(right))
}

function sameStringSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false
  for (const entry of left) if (!right.has(entry)) return false
  return true
}

function fromSnapshot(snapshot: SettingsFormScopeSnapshot<TeamModelRestrictionSettings>): Draft {
  const value = snapshot.value
  return {
    routes: new Map((value?.allowedModels ?? []).map(route => [subagentModelKey(route), { ...route }])),
    efforts: new Set(value?.allowedEfforts ?? []),
    backends: new Set(value?.allowedBackends ?? []),
    presets: new Set(value?.allowedPresets ?? []),
    ...(value?.defaultModel === undefined ? {} : { defaultModel: { ...value.defaultModel } }),
    ...(snapshot.revision === undefined ? {} : { revision: snapshot.revision }),
  }
}

/** Staged editor that keeps Team routes a subset of the separately saved Host authorization. */
export class TeamModelRestrictionCardController {
  private catalogGroups: readonly CatalogGroup[] = []
  private registeredProviders = new Set<string>()
  private registeredPresets = new Set<string>()
  private catalogStatus: TeamModelRestrictionState['catalogStatus'] = 'idle'
  private directoryStatus: TeamModelRestrictionState['directoryStatus'] = 'idle'
  private catalogPartial = false
  private draft: Draft | undefined
  private saving = false
  private failed = false
  private conflicted = false
  private disposed = false
  private saveGeneration = 0
  private catalogGeneration = 0
  private readonly store: SnapshotStore<TeamModelRestrictionState>
  private readonly unsubscribeTeam: () => void
  private readonly unsubscribeGlobal: () => void

  constructor(
    private readonly teamScope: SettingsFormScope<TeamModelRestrictionSettings>,
    private readonly globalScope: SettingsFormScope<SubagentModelSelectionSettings>,
    private readonly ctx: ClientContext,
  ) {
    this.store = createSnapshotStore(this.projection())
    this.unsubscribeTeam = teamScope.subscribe(() => {
      const snapshot = teamScope.getSnapshot()
      if (this.draft !== undefined && !this.saving && snapshot.revision !== this.draft.revision) {
        const current = fromSnapshot(snapshot)
        if (sameRoutes([...current.routes.values()], [...this.draft.routes.values()])
          && sameRoute(current.defaultModel, this.draft.defaultModel)
          && sameStringSet(current.efforts, this.draft.efforts)
          && sameStringSet(current.backends, this.draft.backends)
          && sameStringSet(current.presets, this.draft.presets)) this.clearDraft()
        else this.conflicted = true
      }
      this.publish()
    })
    this.unsubscribeGlobal = globalScope.subscribe(() => {
      if (this.hostEnabled() && this.catalogStatus === 'idle') void this.loadCatalog()
      else this.publish()
    })
    if (this.hostEnabled()) void this.loadCatalog()
  }

  /** Unsubscribe settings observers and invalidate pending completions. */
  dispose(): void {
    this.disposed = true
    this.saveGeneration += 1
    this.catalogGeneration += 1
    this.unsubscribeTeam()
    this.unsubscribeGlobal()
  }

  /**
   * Expose the settings card state and editing actions.
   * @returns The settings card's observable state and editing actions.
   */
  inject(): TeamModelRestrictionFace {
    return {
      hooks: { teamModelRestrictionCard: this.store },
      toggleModel: key => { this.toggleModel(key) },
      setDefault: key => { this.setDefault(key) },
      toggleEffort: id => { this.toggleRange('efforts', id) },
      toggleBackend: id => { this.toggleRange('backends', id) },
      togglePreset: id => { this.toggleRange('presets', id) },
      retryCatalog: () => { void this.loadCatalog(true) },
      save: () => { void this.save() },
      discard: () => { this.discard() },
    }
  }

  /** Reload the model catalog under the current Host authorization. */
  refreshCatalog(): void {
    if (this.disposed) return
    this.catalogGeneration += 1
    this.catalogStatus = 'idle'
    this.catalogPartial = false
    if (this.hostEnabled()) void this.loadCatalog()
    else this.publish()
  }

  /** Discard the disconnected form state and refresh the catalog. */
  resetConnection(): void {
    if (this.disposed) return
    this.saveGeneration += 1
    this.saving = false
    this.clearDraft()
    this.catalogGroups = []
    this.registeredProviders = new Set()
    this.registeredPresets = new Set()
    this.refreshCatalog()
  }

  private current(): Draft { return fromSnapshot(this.teamScope.getSnapshot()) }
  private routes(): TeamRoute[] { return [...(this.draft?.routes ?? this.current().routes).values()].map(route => ({ ...route })) }
  private defaultModel(): TeamRoute | undefined {
    const route = this.draft === undefined ? this.current().defaultModel : this.draft.defaultModel
    return route === undefined ? undefined : { ...route }
  }
  private isSelected(key: string): boolean { return this.routes().some(route => subagentModelKey(route) === key) }
  private hostEnabled(): boolean {
    const { status, value } = this.globalScope.getSnapshot()
    return status === 'ready' && value?.enabled === true && (value.allowedModels?.length ?? 0) > 0
  }
  private hostAllows(route: TeamRoute): boolean {
    const value = this.globalScope.getSnapshot().value
    return value?.enabled === true
      && (value.allowedModels ?? []).some(candidate => candidate.provider === route.provider && candidate.model === route.model)
  }
  private ensureDraft(): Draft {
    if (this.draft === undefined) this.draft = this.current()
    this.conflicted = false
    this.failed = false
    return this.draft
  }
  private toggleModel(key: string): void {
    if (this.disposed || this.saving) return
    const candidate = this.candidates().find(row => row.key === key)
    if (candidate === undefined) return
    const selected = this.isSelected(key)
    if (!selected && !candidate.hostAllowed) return
    const draft = this.ensureDraft()
    if (selected) draft.routes.delete(key)
    else draft.routes.set(key, { provider: candidate.provider, model: candidate.model })
    if (draft.defaultModel && !draft.routes.has(subagentModelKey(draft.defaultModel))) delete draft.defaultModel
    this.finishEdit()
  }
  private setDefault(key: string): void {
    if (this.disposed || this.saving) return
    const draft = this.ensureDraft()
    if (!key) delete draft.defaultModel
    else {
      const route = [...draft.routes.values()].find(candidate => defaultKey(candidate) === key)
      if (!route || !this.hostAllows(route)) return
      draft.defaultModel = { ...route }
    }
    this.finishEdit()
  }
  private rangeSet(field: 'efforts' | 'backends' | 'presets'): Set<string> {
    return new Set(this.draft?.[field] ?? this.current()[field])
  }

  private toggleRange(field: 'efforts' | 'backends' | 'presets', id: string): void {
    if (this.disposed || this.saving || id.trim() === '') return
    const draft = this.ensureDraft()
    const set = draft[field]
    if (set.has(id)) set.delete(id)
    else set.add(id)
    this.finishEdit()
  }

  private finishEdit(): void {
    const current = this.current()
    const draft = this.draft
    if (draft === undefined) {
      this.publish()
      return
    }
    if (sameRoutes([...current.routes.values()], this.routes())
      && sameRoute(current.defaultModel, this.defaultModel())
      && sameStringSet(current.efforts, draft.efforts)
      && sameStringSet(current.backends, draft.backends)
      && sameStringSet(current.presets, draft.presets)) this.clearDraft()
    this.publish()
  }
  private clearDraft(): void { this.draft = undefined; this.conflicted = false }
  private discard(): void {
    if (this.saving) return
    this.clearDraft()
    this.failed = false
    this.publish()
  }

  private effortIdsForRoutes(routes: readonly TeamRoute[]): string[] {
    const efforts = new Set<string>()
    for (const group of this.catalogGroups) {
      for (const model of group.models) {
        const route = routes.find(candidate => candidate.provider === group.id && candidate.model === model.id)
        if (route === undefined) continue
        for (const effort of model.reasoning?.efforts ?? []) efforts.add(effort.id)
      }
    }
    return sortedStrings(efforts)
  }

  private rangeOptions(
    stored: ReadonlySet<string>,
    registered: ReadonlySet<string>,
    catalog: readonly { id: string; label: string }[],
  ): TeamRangeOption[] {
    const seen = new Set<string>()
    const rows: TeamRangeOption[] = []
    for (const entry of catalog) {
      seen.add(entry.id)
      rows.push({
        id: entry.id,
        label: entry.label,
        selected: stored.has(entry.id),
        registered: registered.has(entry.id),
      })
    }
    for (const id of sortedStrings(stored)) {
      if (seen.has(id)) continue
      rows.push({ id, label: id, selected: true, registered: registered.has(id) })
    }
    return rows
  }

  private candidates(): TeamModelRestrictionCandidate[] {
    const stored = this.current().routes
    for (const [key, route] of this.draft?.routes ?? []) stored.set(key, route)
    const selected = new Set(this.routes().map(subagentModelKey))
    const candidates: SubagentModelCandidate[] = subagentModelCandidates(this.catalogGroups, [...stored.values()], selected)
    return candidates.map(candidate => ({ ...candidate, hostAllowed: this.hostAllows(candidate) }))
  }

  private projection(): TeamModelRestrictionState {
    const snapshot = this.teamScope.getSnapshot()
    const routes = this.routes()
    const defaultModel = this.defaultModel()
    const dirty = this.draft !== undefined
      && (!sameRoutes([...this.current().routes.values()], routes)
        || !sameRoute(this.current().defaultModel, defaultModel))
    const globalReady = this.globalScope.getSnapshot().status === 'ready'
    const invalidDefault = defaultModel !== undefined
      && (!routes.some(route => route.provider === defaultModel.provider && route.model === defaultModel.model)
        || (globalReady && this.hostEnabled() && !this.hostAllows(defaultModel)))
    const invalidHostRoute = globalReady && this.hostEnabled()
      && routes.some(route => !this.hostAllows(route))
    const efforts = this.rangeSet('efforts')
    const backends = this.rangeSet('backends')
    const presets = this.rangeSet('presets')
    const scopeRoutes = routes.length > 0
      ? routes
      : this.candidates().filter(row => row.hostAllowed).map(row => ({ provider: row.provider, model: row.model }))
    const effortCatalog = this.effortIdsForRoutes(scopeRoutes).map(id => ({ id, label: id }))
    const backendCatalog = sortedStrings(this.registeredProviders).map(id => ({ id, label: id }))
    const presetCatalog = sortedStrings(this.registeredPresets).map(id => ({ id, label: id }))
    const effortOptions = this.rangeOptions(efforts, new Set(effortCatalog.map(row => row.id)), effortCatalog)
    const backendOptions = this.rangeOptions(backends, this.registeredProviders, backendCatalog)
    const presetOptions = this.rangeOptions(presets, this.registeredPresets, presetCatalog)
    const directoriesReady = this.catalogStatus === 'ready' && this.directoryStatus === 'ready'
    const invalidRange = directoriesReady && (
      [...efforts].some(id => !effortCatalog.some(row => row.id === id))
      || [...backends].some(id => !this.registeredProviders.has(id))
      || [...presets].some(id => !this.registeredPresets.has(id))
    )
    const currentDraft = this.current()
    const draftActive = this.draft !== undefined
    const rangeDirty = draftActive && (
      !sameStringSet(currentDraft.efforts, efforts)
      || !sameStringSet(currentDraft.backends, backends)
      || !sameStringSet(currentDraft.presets, presets)
    )
    return {
      available: snapshot.status === 'ready',
      writable: snapshot.writable,
      dirty: dirty || rangeDirty,
      invalid: (dirty || rangeDirty) && (invalidDefault || invalidHostRoute || invalidRange || this.conflicted),
      saving: this.saving,
      failed: this.failed,
      conflicted: this.conflicted,
      globalEnabled: this.hostEnabled(),
      candidates: this.candidates(),
      catalogStatus: this.catalogStatus,
      catalogPartial: this.catalogPartial,
      defaultModelKey: defaultKey(defaultModel),
      effortOptions,
      backendOptions,
      presetOptions,
      directoryStatus: this.directoryStatus,
    }
  }
  private publish(): void { if (!this.disposed) this.store.set(this.projection()) }

  private async loadCatalog(force = false): Promise<void> {
    if (this.disposed || !this.hostEnabled() || (this.catalogStatus === 'loading' && !force)) return
    const generation = ++this.catalogGeneration
    this.catalogStatus = 'loading'
    this.directoryStatus = 'loading'
    this.catalogPartial = false
    this.publish()
    try {
      const [catalog, providers, presets] = await Promise.all([
        this.ctx.remote.session.modelCatalog(),
        this.ctx.remote.subagents.listProviders(),
        this.ctx.remote.agentPresets.list(),
      ])
      if (this.disposed || generation !== this.catalogGeneration) return
      if (!catalog.ok) throw new Error('Model catalog unavailable')
      this.catalogGroups = catalog.value.groups.map(group => ({
        id: group.id,
        name: group.name,
        models: group.models.map(model => ({
          id: model.id,
          name: model.name,
          ...(model.reasoning === undefined
            ? {}
            : { reasoning: { efforts: model.reasoning.efforts.map(effort => ({ id: effort.id, name: effort.name })) } }),
        })),
      }))
      this.catalogPartial = catalog.value.failures.length > 0
      this.catalogStatus = 'ready'
      if (providers.ok) this.registeredProviders = new Set(providers.value.providers)
      else this.registeredProviders = new Set()
      if (presets.ok) this.registeredPresets = new Set(presets.value.presets.map(row => row.id))
      else this.registeredPresets = new Set()
      this.directoryStatus = 'ready'
    } catch {
      if (this.disposed || generation !== this.catalogGeneration) return
      this.catalogGroups = []
      this.registeredProviders = new Set()
      this.registeredPresets = new Set()
      this.catalogStatus = 'error'
      this.directoryStatus = 'error'
    }
    this.publish()
  }

  private async save(): Promise<void> {
    const snapshot = this.teamScope.getSnapshot()
    const routes = this.routes()
    const defaultModel = this.defaultModel()
    if (this.disposed || snapshot.status !== 'ready' || !snapshot.writable || this.saving
      || !this.projection().dirty || this.projection().invalid) return
    if (this.draft !== undefined && snapshot.revision !== this.draft.revision) {
      this.conflicted = true
      this.publish()
      return
    }
    const generation = this.saveGeneration
    this.saving = true
    this.failed = false
    this.conflicted = false
    this.publish()
    const draft = this.draft ?? this.current()
    const accepted = await this.teamScope.mutate([
      { op: 'set', path: ['allowedModels'], value: copyRoutes(routes) },
      defaultModel === undefined
        ? { op: 'unset', path: ['defaultModel'] }
        : { op: 'set', path: ['defaultModel'], value: { ...defaultModel } },
      { op: 'set', path: ['allowedEfforts'], value: sortedStrings(draft.efforts) },
      { op: 'set', path: ['allowedBackends'], value: sortedStrings(draft.backends) },
      { op: 'set', path: ['allowedPresets'], value: sortedStrings(draft.presets) },
    ], this.draft?.revision)
    if (generation !== this.saveGeneration) return
    const landed = accepted
      && sameRoutes([...this.current().routes.values()], routes)
      && sameRoute(this.current().defaultModel, defaultModel)
      && sameStringSet(this.current().efforts, draft.efforts)
      && sameStringSet(this.current().backends, draft.backends)
      && sameStringSet(this.current().presets, draft.presets)
    this.saving = false
    this.failed = !landed
    if (landed) this.clearDraft()
    this.publish()
  }
}
