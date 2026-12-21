/** Declared agent profiles (S4.1.6): deployment identities for Team spawn. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SettingsFormScope, SettingsFormScopeSnapshot } from '@deepseek-ai/dsh-client-ui-primitives'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** One agent profile row in the `agent-team` namespace. */
export interface TeamAgentProfileSettings {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly backend?: string
  readonly provider?: string
  readonly model?: string
  readonly allowedEfforts?: readonly string[]
  readonly preset?: string
}

export type TeamProfilesNamespace = { profiles?: readonly TeamAgentProfileSettings[] }

const MEMBER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u

type ProfileDraft = TeamAgentProfileSettings & { readonly clientKey: string }

/** Observable profiles editor state. */
export interface TeamProfilesCardState {
  available: boolean
  writable: boolean
  dirty: boolean
  invalid: boolean
  saving: boolean
  failed: boolean
  conflicted: boolean
  profiles: readonly ProfileDraft[]
  backendOptions: readonly string[]
  presetOptions: readonly { id: string; label: string }[]
  effortOptions: readonly string[]
  directoryStatus: 'idle' | 'loading' | 'ready' | 'error'
}

export interface TeamProfilesCardFace {
  hooks: { teamProfilesCard: SnapshotStore<TeamProfilesCardState> }
  addProfile: () => void
  removeProfile: (clientKey: string) => void
  editProfile: (clientKey: string, field: keyof TeamAgentProfileSettings, value: string) => void
  toggleProfileEffort: (clientKey: string, effortId: string) => void
  retryDirectory: () => void
  save: () => void
  discard: () => void
}

type Draft = {
  profiles: ProfileDraft[]
  revision?: number
}

let nextClientKey = 0

function newClientKey(): string {
  nextClientKey += 1
  return `profile-${nextClientKey}`
}

function emptyProfile(): ProfileDraft {
  return { clientKey: newClientKey(), id: '', name: '', description: '' }
}

function fromPersisted(profile: TeamAgentProfileSettings): ProfileDraft {
  return {
    clientKey: newClientKey(),
    id: profile.id,
    name: profile.name,
    description: profile.description,
    ...(profile.backend === undefined ? {} : { backend: profile.backend }),
    ...(profile.provider === undefined ? {} : { provider: profile.provider }),
    ...(profile.model === undefined ? {} : { model: profile.model }),
    ...(profile.preset === undefined ? {} : { preset: profile.preset }),
    ...(profile.allowedEfforts === undefined ? {} : { allowedEfforts: [...profile.allowedEfforts] }),
  }
}

function fromSnapshot(snapshot: SettingsFormScopeSnapshot<TeamProfilesNamespace>): Draft {
  const profiles = (snapshot.value?.profiles ?? []).map(fromPersisted)
  return {
    profiles,
    ...(snapshot.revision === undefined ? {} : { revision: snapshot.revision }),
  }
}

function normalizeForSave(profile: ProfileDraft): TeamAgentProfileSettings | undefined {
  const id = profile.id.trim()
  const name = profile.name.trim()
  const description = profile.description.trim()
  if (!id && !name && !description
      && profile.backend === undefined && profile.provider === undefined
      && profile.model === undefined && profile.preset === undefined
      && (profile.allowedEfforts === undefined || profile.allowedEfforts.length === 0)) {
    return undefined
  }
  const efforts = profile.allowedEfforts?.map(e => e.trim()).filter(e => e.length > 0)
  const backend = profile.backend?.trim()
  const provider = profile.provider?.trim()
  const model = profile.model?.trim()
  const preset = profile.preset?.trim()
  return {
    id,
    name,
    description,
    ...(backend === undefined || backend.length === 0 ? {} : { backend }),
    ...(provider === undefined || provider.length === 0 ? {} : { provider }),
    ...(model === undefined || model.length === 0 ? {} : { model }),
    ...(preset === undefined || preset.length === 0 ? {} : { preset }),
    ...(efforts === undefined || efforts.length === 0 ? {} : { allowedEfforts: efforts }),
  }
}

function validateProfiles(profiles: readonly TeamAgentProfileSettings[]): boolean {
  const ids = new Set<string>()
  for (const profile of profiles) {
    if (!MEMBER_NAME.test(profile.id)) return false
    if (!MEMBER_NAME.test(profile.name) || profile.name.length > 64 || profile.name === 'lead') return false
    if (profile.description.length === 0) return false
    if (ids.has(profile.id)) return false
    ids.add(profile.id)
  }
  return true
}

function sameProfiles(left: readonly TeamAgentProfileSettings[], right: readonly TeamAgentProfileSettings[]): boolean {
  if (left.length !== right.length) return false
  return left.every((profile, index) => {
    const other = right[index]
    if (other === undefined) return false
    return profile.id === other.id
    && profile.name === other.name
    && profile.description === other.description
    && profile.backend === other.backend
    && profile.provider === other.provider
    && profile.model === other.model
    && profile.preset === other.preset
    && JSON.stringify(profile.allowedEfforts ?? []) === JSON.stringify(other.allowedEfforts ?? [])
  })
}

/** Editor for `agent-team.profiles` on the Subagent settings page. */
export class TeamProfilesCardController {
  private draft: Draft | undefined
  private backendOptions: string[] = []
  private presetOptions: { id: string; label: string }[] = []
  private effortOptions: string[] = []
  private directoryStatus: TeamProfilesCardState['directoryStatus'] = 'idle'
  private saving = false
  private failed = false
  private conflicted = false
  private disposed = false
  private saveGeneration = 0
  private directoryGeneration = 0
  private readonly store: SnapshotStore<TeamProfilesCardState>
  private readonly unsubscribe: () => void

  constructor(
    private readonly scope: SettingsFormScope<TeamProfilesNamespace>,
    private readonly ctx: ClientContext,
  ) {
    this.store = createSnapshotStore(this.projection())
    this.unsubscribe = this.scope.subscribe(() => { this.publish() })
    void this.refreshDirectory()
  }

  inject(): TeamProfilesCardFace {
    return {
      hooks: { teamProfilesCard: this.store },
      addProfile: () => { this.editDraft(draft => ({ ...draft, profiles: [...draft.profiles, emptyProfile()] })) },
      removeProfile: clientKey => {
        this.editDraft(draft => ({
          ...draft,
          profiles: draft.profiles.filter(profile => profile.clientKey !== clientKey),
        }))
      },
      editProfile: (clientKey, field, value) => {
        this.editDraft(draft => ({
          ...draft,
          profiles: draft.profiles.map((profile) => {
            if (profile.clientKey !== clientKey) return profile
            if (field === 'allowedEfforts') return profile
            return { ...profile, [field]: value }
          }),
        }))
      },
      toggleProfileEffort: (clientKey, effortId) => {
        this.editDraft(draft => ({
          ...draft,
          profiles: draft.profiles.map((profile) => {
            if (profile.clientKey !== clientKey) return profile
            const current = new Set(profile.allowedEfforts ?? [])
            if (current.has(effortId)) current.delete(effortId)
            else current.add(effortId)
            const allowedEfforts = [...current].sort((a, b) => a.localeCompare(b))
            const { allowedEfforts: _omit, ...rest } = profile
            return allowedEfforts.length === 0 ? rest : { ...rest, allowedEfforts }
          }),
        }))
      },
      retryDirectory: () => { void this.refreshDirectory(true) },
      save: () => { void this.save() },
      discard: () => { this.clearDraft() },
    }
  }

  dispose(): void {
    this.disposed = true
    this.unsubscribe()
  }

  private current(): Draft {
    return this.draft ?? fromSnapshot(this.scope.getSnapshot())
  }

  private persistedProfiles(): TeamAgentProfileSettings[] {
    return (this.scope.getSnapshot().value?.profiles ?? []).map(row => ({ ...row }))
  }

  private draftProfiles(): TeamAgentProfileSettings[] {
    return this.current().profiles
      .map(normalizeForSave)
      .filter((profile): profile is TeamAgentProfileSettings => profile !== undefined)
  }

  private clearDraft(): void {
    this.draft = undefined
    this.conflicted = false
    this.publish()
  }

  private editDraft(mutate: (draft: Draft) => Draft): void {
    const base = this.draft ?? fromSnapshot(this.scope.getSnapshot())
    this.draft = mutate({
      profiles: base.profiles.map(p => ({ ...p })),
      ...(base.revision === undefined ? {} : { revision: base.revision }),
    })
    this.publish()
  }

  private projection(): TeamProfilesCardState {
    const snapshot = this.scope.getSnapshot()
    const available = snapshot.status === 'ready'
    const writable = available && snapshot.writable
    const persisted = this.persistedProfiles()
    const staged = this.draftProfiles()
    const dirty = this.draft !== undefined && !sameProfiles(persisted, staged)
    const invalid = dirty && !validateProfiles(staged)
    return {
      available,
      writable,
      dirty,
      invalid,
      saving: this.saving,
      failed: this.failed,
      conflicted: this.conflicted,
      profiles: this.current().profiles,
      backendOptions: this.backendOptions,
      presetOptions: this.presetOptions,
      effortOptions: this.effortOptions,
      directoryStatus: this.directoryStatus,
    }
  }

  private publish(): void {
    if (this.disposed) return
    this.store.set(this.projection())
  }

  private async refreshDirectory(force = false): Promise<void> {
    if (this.disposed || (this.directoryStatus === 'loading' && !force)) return
    const generation = ++this.directoryGeneration
    this.directoryStatus = 'loading'
    this.publish()
    try {
      const [catalog, providers, presets] = await Promise.all([
        this.ctx.remote.session.modelCatalog(),
        this.ctx.remote.subagents.listProviders(),
        this.ctx.remote.agentPresets.list(),
      ])
      if (this.disposed || generation !== this.directoryGeneration) return
      const efforts = new Set<string>()
      if (catalog.ok) {
        for (const group of catalog.value.groups) {
          for (const model of group.models) {
            for (const effort of model.reasoning?.efforts ?? []) efforts.add(effort.id)
          }
        }
      }
      this.effortOptions = [...efforts].sort((a, b) => a.localeCompare(b))
      this.backendOptions = providers.ok ? [...providers.value.providers].sort((a, b) => a.localeCompare(b)) : []
      this.presetOptions = presets.ok
        ? presets.value.presets.map(row => ({ id: row.id, label: row.id }))
        : []
      this.directoryStatus = 'ready'
    } catch {
      if (this.disposed || generation !== this.directoryGeneration) return
      this.backendOptions = []
      this.presetOptions = []
      this.effortOptions = []
      this.directoryStatus = 'error'
    }
    this.publish()
  }

  private async save(): Promise<void> {
    const snapshot = this.scope.getSnapshot()
    const profiles = this.draftProfiles()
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
    const accepted = await this.scope.mutate([
      profiles.length === 0
        ? { op: 'unset', path: ['profiles'] }
        : { op: 'set', path: ['profiles'], value: profiles },
    ], this.draft?.revision)
    if (generation !== this.saveGeneration) return
    const landed = accepted && sameProfiles(this.persistedProfiles(), profiles)
    this.saving = false
    this.failed = !landed
    if (landed) this.clearDraft()
    this.publish()
  }
}