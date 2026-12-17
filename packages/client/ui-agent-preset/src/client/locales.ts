/** Locale bundles for the agent-preset hero chip, header label, and management section. */

import { guideEn, guideZh, type PresetGuideKey } from './guide-locales.ts'

/** Locale keys these surfaces render. */
export type AgentPresetSettingsKey =
  | PresetGuideKey
  | 'builtInGroup'
  | 'customGroup'
  | 'seatHint'
  | 'headerHint'
  | 'nav'
  | 'sectionIntro'
  | 'setDefault'
  | 'view'
  | 'presetStandardName'
  | 'presetStandardDescription'
  | 'presetPtcName'
  | 'presetPtcDescription'
  | 'presetMinimalName'
  | 'presetMinimalDescription'
  | 'presetCordisName'
  | 'presetCordisDescription'
  | 'inUse'
  | 'noDescription'
  | 'brokenBadge'
  | 'switchRefused'
  | 'close'
  | 'creatorDraft'
  | 'createPlugin'
  | 'createPluginDescription'
  | 'createPluginChecking'
  | 'createPluginUnavailable'
  | 'createPluginMissing'
  | 'backendSeatHint'
  | 'backendVersion'
  | 'backendUnconfigured'
  | 'backendIncompatible'
  | 'backendSwitchRefused'
  | 'runtimeNav'
  | 'runtimeSectionIntro'
  | 'runtimeNativeNote'
  | 'runtimeUpstreamLink'
  | 'runtimeCommandLabel'
  | 'runtimeCommandHint'
  | 'runtimeEmbeddedNote'
  | 'runtimeSave'
  | 'runtimeReset'
  | 'runtimeUnavailable'

/** English copy. */
export const en: Record<AgentPresetSettingsKey, string> = {
  ...guideEn,
  builtInGroup: 'Built-in', customGroup: 'Custom',
  sectionIntro: 'Choose the agent’s tools and how it works. Use Standard mode for everyday tasks, or Creator mode to add capabilities to DSH.',

  seatHint: 'Choose the agent preset for your new task',
  headerHint: 'The agent preset chosen when this task started',
  nav: 'Agent presets',

  setDefault: 'Set as new task default',
  view: 'View configuration',

  presetStandardName: 'Standard mode',
  presetStandardDescription:
    'Work with code, files, and information. Suitable for most tasks, with search, editing, terminal commands, and other tools available as needed.',
  presetPtcName: 'PTC mode',
  presetPtcDescription:
    'Includes all Standard mode capabilities. Better suited to tasks that call tools in batches and then filter, organize, deduplicate, count, or summarize the results.',
  presetMinimalName: 'Minimal mode',
  presetMinimalDescription:
    'The agent works using only a terminal tool. Useful for testing and comparing its basic performance.',
  presetCordisName: 'Creator mode',
  presetCordisDescription:
    'Customize DSH through conversation. Let the agent write plugins that add features or UI, or combine tools and prompts to create your own mode.',

  inUse: 'New task default',

  noDescription: 'No description.',
  brokenBadge: 'Failed to load',

  switchRefused: 'Could not switch to {name}: {reason}',

  close: 'Close',

  creatorDraft: 'Let the agent help me create a preset',
  createPlugin: 'Let the agent create a plugin',
  createPluginDescription: 'Enter Creator mode and make your own DSH plugin',
  createPluginChecking: 'Checking whether Creator mode is available',
  createPluginUnavailable: 'Temporarily unavailable. Reopen this menu to retry',
  createPluginMissing: 'Creator mode is not included in this configuration',

  backendSeatHint: 'Execution backend for the next new session (DSH / Pi / ZCode / Codex — parallel; shared chat UI only)',
  backendVersion: 'Version',
  backendUnconfigured: 'No runtime is installed for this backend',
  backendIncompatible: 'The installed runtime does not match this version',

  backendSwitchRefused: 'Could not switch the execution backend: {reason}',

  runtimeNav: 'Execution backends',
  runtimeSectionIntro:
    'Pi and ZCode use embedded official runtimes. Codex uses an external executable. DSH is the native CetusPrism loop and needs no runtime configuration.',
  runtimeNativeNote: 'All backends use CetusPrism model routing, tool authorization, and session history. Only request scheduling belongs to the selected upstream runtime.',
  runtimeEmbeddedNote: 'Embedded runtime. Scheduling uses the upstream implementation; models, tools, and session history remain managed by CetusPrism. No executable configuration is needed.',
  runtimeUpstreamLink: 'Official repository',
  runtimeCommandLabel: 'Executable',
  runtimeCommandHint: 'Leave empty to look up {command} on PATH',
  runtimeSave: 'Save',
  runtimeReset: 'Use the default',
  runtimeUnavailable: 'This deployment offers no external runtime.',

}

/** Simplified Chinese copy. */
export const zh: Record<AgentPresetSettingsKey, string> = {
  ...guideZh,
  builtInGroup: '内置', customGroup: '自定义',
  sectionIntro: '选择 Agent 的工具和工作方式。日常任务用「标准模式」，扩展 DSH 的能力用「创造模式」。',

  seatHint: '选择新任务使用的 Agent 预设',
  headerHint: '本任务的 Agent 预设，在任务开始时确定',
  nav: 'Agent 预设',

  setDefault: '设为新任务默认',
  view: '查看配置',

  presetStandardName: '标准模式',
  presetStandardDescription: '处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。',
  presetPtcName: 'PTC 模式',
  presetPtcDescription: '包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。',
  presetMinimalName: '极简模式',
  presetMinimalDescription: 'Agent 仅使用终端工具完成任务，适合测试和对比其基础表现。',
  presetCordisName: '创造模式',
  presetCordisDescription: '用对话定制 DSH：让 Agent 编写插件，添加新功能或界面；也能组合工具和提示词，创建自己的模式。',

  inUse: '新任务默认',

  noDescription: '暂无描述。',
  brokenBadge: '加载失败',

  switchRefused: '无法切换到「{name}」：{reason}',

  close: '关闭',

  creatorDraft: '让 Agent 帮我创建预设模式',
  createPlugin: '让 Agent 创建插件',
  createPluginDescription: '进入创造模式，制作属于你的 DSH 插件',
  createPluginChecking: '正在确认创造模式是否可用',
  createPluginUnavailable: '暂时不可用，请重新打开菜单重试',
  createPluginMissing: '当前配置未提供创造模式',

  backendSeatHint: '下一个新会话的执行底座（DSH / Pi / ZCode / Codex 并行，仅共用对话界面）',
  backendVersion: '版本',
  backendUnconfigured: '未安装该底座的运行时',
  backendIncompatible: '已安装的运行时与当前版本不兼容',

  backendSwitchRefused: '无法切换执行底座：{reason}',

  runtimeNav: '执行底座',
  runtimeSectionIntro:
    'Pi 与 ZCode 使用内嵌的官方运行时；Codex 使用外部可执行文件。DSH 是 CetusPrism 原生循环，无需配置运行时。',
  runtimeNativeNote: '所有底座都使用 CetusPrism 的模型路由、工具授权与会话历史；只有请求调度属于所选上游运行时。',
  runtimeEmbeddedNote: '已内嵌运行时。调度使用上游实现；模型、工具与会话历史仍由 CetusPrism 管理，无需配置可执行文件。',
  runtimeUpstreamLink: '官方仓库',
  runtimeCommandLabel: '可执行文件',
  runtimeCommandHint: '留空则从 PATH 查找 {command}',
  runtimeSave: '保存',
  runtimeReset: '恢复默认',
  runtimeUnavailable: '当前部署没有提供外部运行时。',

}

// The resolution itself is the shared fold in `dsh-agent-preset-registry/display`,
// re-exported here so every surface in this plugin reads one path; the
// Settings plugin list inlines the same fold over this plugin's dictionaries.
export { isBuiltInPreset, presetDisplayText } from '@deepseek-ai/dsh-agent-preset-registry/display'
export type { PresetDisplaySource, PresetDisplayText } from '@deepseek-ai/dsh-agent-preset-registry/display'
