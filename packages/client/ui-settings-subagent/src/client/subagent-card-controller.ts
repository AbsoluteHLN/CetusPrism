/** Shared presentation and actions for the two Host-owned Subagent settings sections. */

import type { SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SubagentLimitsCardFace, SubagentLimitsCardState } from './subagent-limits-card-controller.ts'
import type {
  SubagentModelSelectionCardFace, SubagentModelSelectionCardState,
} from './subagent-model-selection-card-controller.ts'
import type { TeamModelRestrictionFace, TeamModelRestrictionState } from './team-model-restriction-card-controller.ts'
import type { TeamProfilesCardFace, TeamProfilesCardState } from './team-profiles-card-controller.ts'

const EMPTY_TEAM_MODEL_STATE: TeamModelRestrictionState = {
  available: false,
  writable: false,
  dirty: false,
  invalid: false,
  saving: false,
  failed: false,
  conflicted: false,
  globalEnabled: false,
  candidates: [],
  catalogStatus: 'idle',
  catalogPartial: false,
  defaultModelKey: '',
  effortOptions: [],
  backendOptions: [],
  presetOptions: [],
  directoryStatus: 'idle',
}

const EMPTY_TEAM_MODEL_FACE: TeamModelRestrictionFace = {
  hooks: { teamModelRestrictionCard: createSnapshotStore(EMPTY_TEAM_MODEL_STATE) },
  toggleModel: () => {},
  setDefault: () => {},
  toggleEffort: () => {},
  toggleBackend: () => {},
  togglePreset: () => {},
  retryCatalog: () => {},
  save: () => {},
  discard: () => {},
}

const EMPTY_TEAM_PROFILES_STATE: TeamProfilesCardState = {
  available: false,
  writable: false,
  dirty: false,
  invalid: false,
  saving: false,
  failed: false,
  conflicted: false,
  profiles: [],
  backendOptions: [],
  presetOptions: [],
  effortOptions: [],
  directoryStatus: 'idle',
}

const EMPTY_TEAM_PROFILES_FACE: TeamProfilesCardFace = {
  hooks: { teamProfilesCard: createSnapshotStore(EMPTY_TEAM_PROFILES_STATE) },
  addProfile: () => {},
  removeProfile: () => {},
  editProfile: () => {},
  toggleProfileEffort: () => {},
  retryDirectory: () => {},
  save: () => {},
  discard: () => {},
}

/** The Host-owned Subagent, Team, and delegation-limit forms composed into one card. */
export interface SubagentCardFace {
  hooks: SubagentLimitsCardFace['hooks'] & SubagentModelSelectionCardFace['hooks']
    & TeamModelRestrictionFace['hooks'] & TeamProfilesCardFace['hooks']
  editLimit: SubagentLimitsCardFace['edit']
  resetLimit: SubagentLimitsCardFace['resetField']
  toggleEnabled: SubagentModelSelectionCardFace['toggleEnabled']
  toggleModel: SubagentModelSelectionCardFace['toggleModel']
  retryCatalog: SubagentModelSelectionCardFace['retryCatalog']
  toggleTeamModel: TeamModelRestrictionFace['toggleModel']
  setTeamDefault: TeamModelRestrictionFace['setDefault']
  toggleTeamEffort: TeamModelRestrictionFace['toggleEffort']
  toggleTeamBackend: TeamModelRestrictionFace['toggleBackend']
  toggleTeamPreset: TeamModelRestrictionFace['togglePreset']
  retryTeamCatalog: TeamModelRestrictionFace['retryCatalog']
  addTeamProfile: TeamProfilesCardFace['addProfile']
  removeTeamProfile: TeamProfilesCardFace['removeProfile']
  editTeamProfile: TeamProfilesCardFace['editProfile']
  toggleTeamProfileEffort: TeamProfilesCardFace['toggleProfileEffort']
  retryTeamProfilesDirectory: TeamProfilesCardFace['retryDirectory']
  /** Save valid drafts through their owning namespace controllers. */
  save: () => void
  /** Discard both drafts without changing persisted settings. */
  discard: () => void
}

/**
 * Derive the shared card state without duplicating either form's subscriptions.
 * @param limits - Current delegation-limit form.
 * @param models - Current model-authorization form.
 * @param teamModels - Current Team-specific model restriction form.
 * @returns Availability and settlement across the sections this Host serves.
 */
export function subagentCardShell(
  limits: SubagentLimitsCardState,
  models: SubagentModelSelectionCardState,
  teamModels: TeamModelRestrictionState = EMPTY_TEAM_MODEL_STATE,
  teamProfiles: TeamProfilesCardState = EMPTY_TEAM_PROFILES_STATE,
): SettingsFormShell {
  const sections = [limits, models, teamModels, teamProfiles].filter(section => section.available)
  return {
    available: sections.length > 0,
    writable: sections.every(section => section.writable),
    dirty: sections.some(section => section.dirty),
    invalid: sections.some(section => section.invalid)
      || (models.available && models.dirty && models.conflicted)
      || (teamModels.available && teamModels.dirty && teamModels.invalid)
      || (teamProfiles.available && teamProfiles.dirty && teamProfiles.invalid),
    saving: sections.some(section => section.saving),
    failed: sections.some(section => section.failed),
  }
}

/**
 * Compose one card from the existing forms; each write retains its namespace revision fence.
 * @param limits - Limit form source and actions.
 * @param models - Model form source and actions.
 * @param teamModels - Team restriction form source and actions.
 * @returns Framework-bound sources and shared save/discard actions.
 */
export function subagentCardFace(
  limits: SubagentLimitsCardFace,
  models: SubagentModelSelectionCardFace,
  teamModels: TeamModelRestrictionFace = EMPTY_TEAM_MODEL_FACE,
  teamProfiles: TeamProfilesCardFace = EMPTY_TEAM_PROFILES_FACE,
): SubagentCardFace {
  return {
    hooks: { ...limits.hooks, ...models.hooks, ...teamModels.hooks, ...teamProfiles.hooks },
    editLimit: limits.edit,
    resetLimit: limits.resetField,
    toggleEnabled: models.toggleEnabled,
    toggleModel: models.toggleModel,
    retryCatalog: models.retryCatalog,
    toggleTeamModel: teamModels.toggleModel,
    setTeamDefault: teamModels.setDefault,
    toggleTeamEffort: teamModels.toggleEffort,
    toggleTeamBackend: teamModels.toggleBackend,
    toggleTeamPreset: teamModels.togglePreset,
    retryTeamCatalog: teamModels.retryCatalog,
    addTeamProfile: teamProfiles.addProfile,
    removeTeamProfile: teamProfiles.removeProfile,
    editTeamProfile: teamProfiles.editProfile,
    toggleTeamProfileEffort: teamProfiles.toggleProfileEffort,
    retryTeamProfilesDirectory: teamProfiles.retryDirectory,
    save: () => {
      const limitState = limits.hooks.subagentLimitsCard.getSnapshot()
      const modelState = models.hooks.subagentModelSelectionCard.getSnapshot()
      const teamState = teamModels.hooks.teamModelRestrictionCard.getSnapshot()
      const profileState = teamProfiles.hooks.teamProfilesCard.getSnapshot()
      const state = subagentCardShell(limitState, modelState, teamState, profileState)
      if (!state.available || !state.writable || !state.dirty || state.invalid || state.saving) return
      if (modelState.available && modelState.dirty) models.save()
      if (teamState.available && teamState.dirty) teamModels.save()
      if (profileState.available && profileState.dirty) teamProfiles.save()
      if (limitState.available && limitState.dirty) limits.save()
    },
    discard: () => {
      if (subagentCardShell(
        limits.hooks.subagentLimitsCard.getSnapshot(),
        models.hooks.subagentModelSelectionCard.getSnapshot(),
        teamModels.hooks.teamModelRestrictionCard.getSnapshot(),
        teamProfiles.hooks.teamProfilesCard.getSnapshot(),
      ).saving) return
      limits.discard()
      models.discard()
      teamModels.discard()
      teamProfiles.discard()
    },
  }
}
