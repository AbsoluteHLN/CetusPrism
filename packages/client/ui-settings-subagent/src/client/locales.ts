/** Locale bundles for the Subagent settings page. */

import type { SettingsFormLabels } from '@deepseek-ai/dsh-client-ui-primitives'

/** Locale keys the page renders. */
export type SubagentSettingsLocaleKey =
  | 'overridden' | 'reset' | 'readOnly' | 'unavailable'
  | 'save' | 'saving' | 'saveFailed'
  | 'subagentTitle' | 'subagentDescription' | 'subagentLimitsTitle'
  | 'subagentMaxDepth'
  | 'subagentDepthHelpLabel' | 'subagentDepthHelp'
  | 'subagentDepthZero' | 'subagentDepthOne' | 'subagentDepthOverride'
  | 'subagentMaxActive'
  | 'subagentCapacityHelpLabel' | 'subagentCapacityHelp'
  | 'subagentDepthInvalid'
  | 'subagentCapacityInvalid'
  | 'subagentModelSelectionTitle'
  | 'subagentModelSelectionToggle' | 'subagentModelSelectionChoose' | 'subagentModelSelectionAllowed'
  | 'subagentModelSelectionLoading' | 'subagentModelSelectionLoadFailed' | 'subagentModelSelectionRetry'
  | 'subagentModelSelectionPartial' | 'subagentModelSelectionUnavailable'
  | 'subagentModelSelectionUnavailableGroup' | 'subagentModelSelectionEmpty'
  | 'subagentModelSelectionRequired' | 'subagentModelSelectionConflict' | 'subagentModelSelectionOff'
  | 'teamModelRestrictionTitle' | 'teamModelRestrictionHelp' | 'teamModelRestrictionAllowed'
  | 'teamModelRestrictionHostRequired' | 'teamModelRestrictionHostDenied'
  | 'teamModelRestrictionEmpty' | 'teamModelRestrictionDefault' | 'teamModelRestrictionNoDefault'
  | 'teamModelRestrictionInvalid'
  | 'teamModelRestrictionEfforts' | 'teamModelRestrictionEffortsHelp' | 'teamModelRestrictionEffortsEmpty'
  | 'teamModelRestrictionBackends' | 'teamModelRestrictionBackendsHelp' | 'teamModelRestrictionBackendsEmpty'
  | 'teamModelRestrictionPresets' | 'teamModelRestrictionPresetsHelp' | 'teamModelRestrictionPresetsEmpty'
  | 'teamModelRestrictionUnregisteredEffort' | 'teamModelRestrictionUnregisteredBackend'
  | 'teamModelRestrictionUnregisteredPreset'
  | 'teamProfilesTitle' | 'teamProfilesHelp' | 'teamProfilesCardLegend' | 'teamProfilesId'
  | 'teamProfilesName' | 'teamProfilesDescription' | 'teamProfilesBackend' | 'teamProfilesProvider'
  | 'teamProfilesModel' | 'teamProfilesPreset' | 'teamProfilesEfforts' | 'teamProfilesOptionalUnset'
  | 'teamProfilesAdd' | 'teamProfilesRemove' | 'teamProfilesInvalid'
  | 'teamProfilesDirectoryError' | 'teamProfilesRetryDirectory'

/** English copy. */
export const en: Record<SubagentSettingsLocaleKey, string> = {
  overridden: 'Overridden',
  reset: 'Reset to default',
  readOnly: 'This deployment stores settings read-only.',
  unavailable: 'This plugin is not loaded, so it cannot be configured right now.',
  save: 'Save',
  saving: 'Saving…',
  saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
  subagentTitle: 'Agent Teams',
  subagentDescription: 'Set Subagent and Agent Team limits and authorized models.',
  subagentLimitsTitle: 'Limits',
  subagentMaxDepth: 'Maximum recursion depth',
  subagentDepthHelpLabel: 'About maximum recursion depth',
  subagentDepthHelp: 'Limits how many levels of Subagents an Agent can create.',
  subagentDepthZero: 'Disable Subagents',
  subagentDepthOne: 'Only the main Agent can create Subagents',
  subagentDepthOverride: 'If a tool defines its own maximum recursion depth, that setting takes precedence.',
  subagentMaxActive: 'Subagent parallelism limit',
  subagentCapacityHelpLabel: 'About the Subagent parallelism limit',
  subagentCapacityHelp: 'Total live Subagents under the same main Agent, across all recursion levels. The main Agent is excluded. New start requests are rejected when the limit is reached.',
  subagentDepthInvalid: 'Enter a whole number of 0 or more.',
  subagentCapacityInvalid: 'Enter a whole number of 1 or more.',
  subagentModelSelectionTitle: 'Model selection',
  subagentModelSelectionToggle: 'Allow Subagents and Agent Teams to choose models',
  subagentModelSelectionChoose: 'When enabled, agents can choose an authorized provider and model for each new Subagent or Team member. Omit a choice to inherit the parent route. Saved authorization applies to new conversations; existing conversations keep their authorization.',
  subagentModelSelectionAllowed: 'Models Subagents and Teams may choose',
  subagentModelSelectionLoading: 'Loading models…',
  subagentModelSelectionLoadFailed: 'Models could not be loaded.',
  subagentModelSelectionRetry: 'Retry',
  subagentModelSelectionPartial: 'Some model providers could not be loaded; saved choices remain removable.',
  subagentModelSelectionUnavailable: 'Currently unavailable',
  subagentModelSelectionUnavailableGroup: 'Saved but currently unavailable',
  subagentModelSelectionEmpty: 'No model provider currently advertises a model.',
  subagentModelSelectionRequired: 'Select at least one model before saving.',
  subagentModelSelectionConflict: 'Settings changed elsewhere. Discard your draft and try again.',
  subagentModelSelectionOff: 'Subagents use configured defaults or inherit the parent agent\'s model. Saved model choices are retained.',
  teamModelRestrictionTitle: 'Agent Team model restriction',
  teamModelRestrictionHelp: 'This is an extra Team-only ceiling. A selected route must also remain in the shared Subagent allowlist above. An empty Team list adds no further restriction.',
  teamModelRestrictionAllowed: 'Models available to Agent Teams',
  teamModelRestrictionHostRequired: 'Enable model selection above and authorize routes there first. Existing Team selections remain visible for removal.',
  teamModelRestrictionHostDenied: 'Not in shared allowlist',
  teamModelRestrictionEmpty: 'No shared-authorized model routes are currently available.',
  teamModelRestrictionDefault: 'Default model for new Team members',
  teamModelRestrictionNoDefault: 'Inherit the Lead route when allowed',
  teamModelRestrictionInvalid: 'Remove routes that are no longer shared-authorized, clear unregistered range entries, or clear the default before saving.',
  teamModelRestrictionEfforts: 'Allowed reasoning efforts',
  teamModelRestrictionEffortsHelp: 'Optional Team-only ceiling on reasoning effort ids. Empty means no extra limit. Options come from models in the Team list above (or the shared allowlist when the Team list is empty).',
  teamModelRestrictionEffortsEmpty: 'No reasoning efforts are advertised for the current model scope.',
  teamModelRestrictionBackends: 'Allowed execution backends',
  teamModelRestrictionBackendsHelp: 'Optional limit on spawn/fork backends (for example spawn or fork). Empty means no extra limit.',
  teamModelRestrictionBackendsEmpty: 'No subagent execution backends are registered.',
  teamModelRestrictionPresets: 'Allowed agent presets',
  teamModelRestrictionPresetsHelp: 'Optional limit on preset ids recorded for teammates. Empty means no extra limit. Applying a preset to a child session still follows the product boundary documented for Agent Teams.',
  teamModelRestrictionPresetsEmpty: 'No agent presets are registered.',
  teamModelRestrictionUnregisteredEffort: 'No longer advertised',
  teamModelRestrictionUnregisteredBackend: 'Not registered',
  teamModelRestrictionUnregisteredPreset: 'Not registered',
  teamProfilesTitle: 'Agent profiles',
  teamProfilesHelp: 'Reusable teammate identities stored in deployment configuration. Use lower-kebab-case for id and name; the id must be unique. Leave optional fields empty to omit them from the saved profile.',
  teamProfilesCardLegend: 'Profile',
  teamProfilesId: 'Profile id',
  teamProfilesName: 'Member name',
  teamProfilesDescription: 'Description',
  teamProfilesBackend: 'Execution backend (subagent provider)',
  teamProfilesProvider: 'LLM provider',
  teamProfilesModel: 'Model id',
  teamProfilesPreset: 'Agent preset',
  teamProfilesEfforts: 'Allowed reasoning efforts',
  teamProfilesOptionalUnset: 'Not set',
  teamProfilesAdd: 'Add profile',
  teamProfilesRemove: 'Remove profile',
  teamProfilesInvalid: 'Fix ids and names (lower-kebab-case, name not "lead"), add a description for each profile, and remove duplicate ids before saving.',
  teamProfilesDirectoryError: 'Could not load backends, presets, or effort options.',
  teamProfilesRetryDirectory: 'Retry',
}

/** Simplified Chinese copy. */
export const zh: Record<SubagentSettingsLocaleKey, string> = {
  overridden: '已覆盖',
  reset: '恢复默认',
  readOnly: '本部署的设置为只读。',
  unavailable: '该插件当前未加载，暂时无法配置。',
  save: '保存',
  saving: '保存中…',
  saveFailed: '本部署没有接受这些值，已保留供你修改。',
  subagentTitle: '智能体团队',
  subagentDescription: '设置子智能体与智能体团队的运行限制和可用模型。',
  subagentLimitsTitle: '运行限制',
  subagentMaxDepth: '最大递归深度',
  subagentDepthHelpLabel: '最大递归深度说明',
  subagentDepthHelp: '限制 Agent 创建子智能体的递归层级。',
  subagentDepthZero: '禁用子智能体',
  subagentDepthOne: '仅允许主 Agent 创建子智能体',
  subagentDepthOverride: '如果某个工具单独设置了最大递归深度，以该工具的设置为准。',
  subagentMaxActive: '子智能体并行数量上限',
  subagentCapacityHelpLabel: '子智能体并行数量上限说明',
  subagentCapacityHelp: '同一主 Agent 下，所有递归层级同时存活的子智能体总数，主 Agent 不计入。达到上限时，新的启动请求会被拒绝。',
  subagentDepthInvalid: '请输入不小于 0 的整数。',
  subagentCapacityInvalid: '请输入不小于 1 的整数。',
  subagentModelSelectionTitle: '模型选择',
  subagentModelSelectionToggle: '允许子智能体与智能体团队选择模型',
  subagentModelSelectionChoose: '开启后，Agent 可以从下方授权的提供方和模型中，为新的子智能体或团队成员选择模型。不指定时继承父 Agent 的模型。保存后对新会话生效，现有会话保持原授权。',
  subagentModelSelectionAllowed: '子智能体与团队可选择的模型',
  subagentModelSelectionLoading: '正在加载模型…',
  subagentModelSelectionLoadFailed: '无法加载模型。',
  subagentModelSelectionRetry: '重试',
  subagentModelSelectionPartial: '部分模型提供方暂时无法加载；已保存的选择仍可移除。',
  subagentModelSelectionUnavailable: '当前不可用',
  subagentModelSelectionUnavailableGroup: '已保存但当前不可用',
  subagentModelSelectionEmpty: '当前没有模型提供方公布模型。',
  subagentModelSelectionRequired: '保存前请至少选择一个模型。',
  subagentModelSelectionConflict: '设置已在其他位置更新。请放弃修改后重试。',
  subagentModelSelectionOff: '关闭后，子智能体使用配置的默认模型或继承父 Agent 的模型；已选模型会保留。',
  teamModelRestrictionTitle: '智能体团队专属限制',
  teamModelRestrictionHelp: '此列表是团队额外的模型上限。团队所选路由仍须同时保留在上方的通用子智能体允许列表中。团队列表留空表示不增加额外限制。',
  teamModelRestrictionAllowed: '团队成员可使用的模型',
  teamModelRestrictionHostRequired: '请先在上方启用模型选择并授权路由；已有团队选择仍可查看和移除。',
  teamModelRestrictionHostDenied: '不在通用允许列表',
  teamModelRestrictionEmpty: '当前没有通用授权的模型路由。',
  teamModelRestrictionDefault: '新团队成员默认模型',
  teamModelRestrictionNoDefault: '符合限制时继承 Lead 模型',
  teamModelRestrictionInvalid: '请移除已不在通用允许列表的模型、未注册的范围项，或清除默认模型后再保存。',
  teamModelRestrictionEfforts: '允许的推理档位',
  teamModelRestrictionEffortsHelp: '可选的团队专属推理档位上限；留空表示不额外限制。选项来自上方团队模型（团队列表为空时来自通用允许列表）所公布模型的档位。',
  teamModelRestrictionEffortsEmpty: '当前模型范围内没有可用的推理档位。',
  teamModelRestrictionBackends: '允许的执行后端',
  teamModelRestrictionBackendsHelp: '可选的 spawn/fork 等执行后端上限；留空表示不额外限制。',
  teamModelRestrictionBackendsEmpty: '当前没有已注册的子智能体执行后端。',
  teamModelRestrictionPresets: '允许的 Agent 预设',
  teamModelRestrictionPresetsHelp: '可选的预设 id 上限（记录在团队成员上）；留空表示不额外限制。子会话实际编排仍受 Agent Teams 产品边界约束。',
  teamModelRestrictionPresetsEmpty: '当前没有已注册的 Agent 预设。',
  teamModelRestrictionUnregisteredEffort: '已不再公布',
  teamModelRestrictionUnregisteredBackend: '未注册',
  teamModelRestrictionUnregisteredPreset: '未注册',
  teamProfilesTitle: '智能体档案',
  teamProfilesHelp: '可跨会话复用的队友身份，写入部署配置。id 与 name 使用小写 kebab-case；id 不可重复。可选字段留空则保存时不写入。',
  teamProfilesCardLegend: '档案',
  teamProfilesId: '档案 id',
  teamProfilesName: '成员名',
  teamProfilesDescription: '说明',
  teamProfilesBackend: '执行后端（子代理 provider）',
  teamProfilesProvider: 'LLM 提供方',
  teamProfilesModel: '模型 id',
  teamProfilesPreset: '智能体预设',
  teamProfilesEfforts: '允许的思考档位',
  teamProfilesOptionalUnset: '不设置',
  teamProfilesAdd: '添加档案',
  teamProfilesRemove: '删除档案',
  teamProfilesInvalid: '请修正 id/name（小写 kebab-case，且 name 不能为 lead）、为每条档案填写说明，并去掉重复 id 后再保存。',
  teamProfilesDirectoryError: '无法加载执行后端、预设或档位选项。',
  teamProfilesRetryDirectory: '重试',
}

/**
 * The form frame's copy, read from this page's dictionary.
 * @param t - the page's locale reader.
 * @returns the labels the shared settings form renders.
 */
export function formLabels(t: (key: SubagentSettingsLocaleKey) => string): SettingsFormLabels {
  return { unavailable: t('unavailable'), readOnly: t('readOnly'), saveFailed: t('saveFailed'), save: t('save'), saving: t('saving') }
}
