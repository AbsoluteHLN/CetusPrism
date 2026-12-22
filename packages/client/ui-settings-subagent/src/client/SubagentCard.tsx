/** One settings card for Subagent delegation limits and model authorization. */

import { useId } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { SettingsForm } from '@deepseek-ai/dsh-client-ui-primitives'
import { formLabels } from './locales.ts'
import { SubagentLimitsFields } from './SubagentLimitsFields.tsx'
import { SubagentModelSelectionFields } from './SubagentModelSelectionFields.tsx'
import { TeamModelRestrictionFields } from './TeamModelRestrictionFields.tsx'
import { TeamProfilesFields } from './TeamProfilesFields.tsx'
import { subagentCardShell, type SubagentCardFace } from './subagent-card-controller.ts'
import css from './SubagentCard.module.css'

/** Framework-derived props for the shared Subagent settings card. */
export type SubagentCardProps = PropsRuntime<'plugins.item'>
  & PropsLocale<'settings.subagent'> & InjectFace<SubagentCardFace>

/**
 * Render the shared authorization form in Settings.
 * @param props - Settings runtime, locale, and form actions.
 * @returns The delegation and model authorization form.
 */
export function SubagentSection(props: PropsRuntime<'settings.section'>
  & PropsLocale<'settings.subagent'> & InjectFace<SubagentCardFace>) {
  return <SubagentCard {...props} view="page" />
}

/**
 * Render the available Subagent settings with one configuration page and save footer.
 * @param props - Locale, both form snapshots, and their shared actions.
 * @returns The summary or the available settings form.
 */
export function SubagentCard(props: SubagentCardProps) {
  const { t } = props
  const limits = props.useSubagentLimitsCard(snapshot => snapshot)
  const models = props.useSubagentModelSelectionCard(snapshot => snapshot)
  const teamModels = props.useTeamModelRestrictionCard(snapshot => snapshot)
  const teamProfiles = props.useTeamProfilesCard(snapshot => snapshot)
  const headingId = useId()
  if (props.view === 'summary') return t('subagentDescription')
  const state = subagentCardShell(limits, models, teamModels, teamProfiles)
  return (
    <SettingsForm labels={formLabels(t)}
      state={state} onSave={props.save} onDiscard={props.discard}>
      {limits.available
        ? (
          <section className={css.section} aria-labelledby={`${headingId}-limits`}>
            <h3 className={css.heading} id={`${headingId}-limits`}>{t('subagentLimitsTitle')}</h3>
            <SubagentLimitsFields t={t} state={{ ...limits, saving: state.saving }}
              edit={props.editLimit} resetField={props.resetLimit} />
          </section>
        )
        : null}
      {models.available
        ? (
          <section className={css.section} aria-labelledby={`${headingId}-models`}>
            <h3 className={css.heading} id={`${headingId}-models`}>{t('subagentModelSelectionTitle')}</h3>
            <SubagentModelSelectionFields t={t} state={{ ...models, saving: state.saving }}
              toggleEnabled={props.toggleEnabled} toggleModel={props.toggleModel} retryCatalog={props.retryCatalog} />
          </section>
        )
        : null}
      {teamModels.available
        ? (
          <section className={css.section} aria-labelledby={`${headingId}-team-models`}>
            <h3 className={css.heading} id={`${headingId}-team-models`}>{t('teamModelRestrictionTitle')}</h3>
            <TeamModelRestrictionFields t={t} state={{ ...teamModels, saving: state.saving }}
              toggleModel={props.toggleTeamModel} setDefault={props.setTeamDefault}
              toggleEffort={props.toggleTeamEffort} toggleBackend={props.toggleTeamBackend} togglePreset={props.toggleTeamPreset}
              retryCatalog={props.retryTeamCatalog} />
          </section>
        )
        : null}
      {teamProfiles.available
        ? (
          <section className={css.section} aria-labelledby={`${headingId}-team-profiles`}>
            <h3 className={css.heading} id={`${headingId}-team-profiles`}>{t('teamProfilesTitle')}</h3>
            <TeamProfilesFields t={t} state={{ ...teamProfiles, saving: state.saving }}
              addProfile={props.addTeamProfile} removeProfile={props.removeTeamProfile}
              editProfile={props.editTeamProfile} toggleProfileEffort={props.toggleTeamProfileEffort}
              retryDirectory={props.retryTeamProfilesDirectory} />
          </section>
        )
        : null}
    </SettingsForm>
  )
}
