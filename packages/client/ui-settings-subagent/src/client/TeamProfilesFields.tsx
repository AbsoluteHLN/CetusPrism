/** Editor for deployment agent profiles on the Subagent settings page. */

import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { TeamProfilesCardFace, TeamProfilesCardState } from './team-profiles-card-controller.ts'
import cardCss from './SubagentCard.module.css'
import css from './SubagentModelSelectionFields.module.css'

type Props = PropsLocale<'settings.subagent'>
  & Pick<TeamProfilesCardFace, 'addProfile' | 'removeProfile' | 'editProfile' | 'toggleProfileEffort' | 'retryDirectory'>
  & { state: TeamProfilesCardState }

function textField(
  label: string,
  value: string,
  disabled: boolean,
  onChange: (value: string) => void,
) {
  return (
    <label className={css.defaultModel}>
      <span>{label}</span>
      <input type="text" autoComplete="off" disabled={disabled} value={value}
        onChange={event => { onChange(event.target.value) }} />
    </label>
  )
}

/** Render declared Team agent profiles. */
export function TeamProfilesFields({
  t, state, addProfile, removeProfile, editProfile, toggleProfileEffort, retryDirectory,
}: Props) {
  const disabled = !state.writable || state.saving
  return (
    <div className={css.selection}>
      <p className={css.hint}>{t('teamProfilesHelp')}</p>
      {state.directoryStatus === 'error'
        ? (
          <p className={css.notice} role="status">
            {t('teamProfilesDirectoryError')}
            {' '}
            <button type="button" disabled={disabled} onClick={() => { retryDirectory() }}>
              {t('teamProfilesRetryDirectory')}
            </button>
          </p>
        )
        : null}
      {state.profiles.map((profile, index) => (
        <fieldset key={profile.clientKey} className={cardCss.profileCard}>
          <legend>{`${t('teamProfilesCardLegend')} ${index + 1}`}</legend>
          {textField(t('teamProfilesId'), profile.id, disabled, value => { editProfile(profile.clientKey, 'id', value) })}
          {textField(t('teamProfilesName'), profile.name, disabled, value => { editProfile(profile.clientKey, 'name', value) })}
          <label className={css.defaultModel}>
            <span>{t('teamProfilesDescription')}</span>
            <textarea rows={2} disabled={disabled} value={profile.description}
              onChange={event => { editProfile(profile.clientKey, 'description', event.target.value) }} />
          </label>
          <label className={css.defaultModel}>
            <span>{t('teamProfilesBackend')}</span>
            <select
              disabled={disabled || state.directoryStatus !== 'ready'}
              value={profile.backend ?? ''}
              onChange={event => { editProfile(profile.clientKey, 'backend', event.target.value) }}
            >
              <option value="">{t('teamProfilesOptionalUnset')}</option>
              {state.backendOptions.map(backend => (
                <option key={backend} value={backend}>{backend}</option>
              ))}
            </select>
          </label>
          {textField(t('teamProfilesProvider'), profile.provider ?? '', disabled, value => { editProfile(profile.clientKey, 'provider', value) })}
          {textField(t('teamProfilesModel'), profile.model ?? '', disabled, value => { editProfile(profile.clientKey, 'model', value) })}
          <label className={css.defaultModel}>
            <span>{t('teamProfilesPreset')}</span>
            <select
              disabled={disabled || state.directoryStatus !== 'ready'}
              value={profile.preset ?? ''}
              onChange={event => { editProfile(profile.clientKey, 'preset', event.target.value) }}
            >
              <option value="">{t('teamProfilesOptionalUnset')}</option>
              {state.presetOptions.map(preset => (
                <option key={preset.id} value={preset.id}>{preset.label}</option>
              ))}
            </select>
          </label>
          {state.effortOptions.length > 0
            ? (
              <div className={css.group}>
                <p className={css.hint}>{t('teamProfilesEfforts')}</p>
                {state.effortOptions.map(effortId => (
                  <label key={effortId} className={css.model}>
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={(profile.allowedEfforts ?? []).includes(effortId)}
                      onChange={() => { toggleProfileEffort(profile.clientKey, effortId) }}
                    />
                    <span className={css.modelName}>{effortId}</span>
                  </label>
                ))}
              </div>
            )
            : null}
          <button type="button" disabled={disabled} onClick={() => { removeProfile(profile.clientKey) }}>
            {t('teamProfilesRemove')}
          </button>
        </fieldset>
      ))}
      <button type="button" disabled={disabled} onClick={() => { addProfile() }}>
        {t('teamProfilesAdd')}
      </button>
      {state.invalid
        ? <p className={css.invalid} role="status">{t('teamProfilesInvalid')}</p>
        : null}
    </div>
  )
}