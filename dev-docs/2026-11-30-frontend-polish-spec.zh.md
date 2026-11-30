# CetusPrism 前端打磨与前后端链路对接规格（v1.1）

- **日期**：2026-11-30
- **分支**：`v2.0.1`（工作区另有 51 项在途改动，本轮不 reset / checkout / stash，不编译安装包）
- **规格依据**：用户口头授权「使用 KyperWorkflow 整理规格，然后优化当前软件前端构建……完成后上传 github，但不编译新安装包」
- **KyperWorkflow 状态文件**：`C:\Users\19635\.kyper\cetusprism-frontend-polish\state.json`（项目外，schema_version 1）
- **角色目录**：explorer / implementer / test-author / reviewer / integrator（KyperWorkflow role_catalog）
- **规划器输出**：`workflow_plan` 给出 4 个波次、6 个启动批次、关键路径 `engine-decoration → composer-fade-contract → verification → docs-sync`，写入范围冲突 0，阻塞 0

---

## 1. 目标

1. **前端美观性**：消除双引擎叠加带来的视觉噪声，让表面、控件、焦点、圆角遵守同一套令牌。
2. **前端可用性**：键盘可达、状态有反馈、窄视口不裁切、输入框遵守引擎契约。
3. **前后端链路合理对接**：修复宿主侧真实断链（包导入失败导致 9 个插件条目未激活），修掉在途改动引入的默认模型链路回归，并让跨包依赖遵守仓库既有分层约定。

**不做**：不编译新安装包；不改动上游 subagent-codex 包的对外语义；不重构另一条在途工作流（v2.0.3 链路兼容 / 账号模型链）的其余部分。

---

## 2. 前置事实（本轮实测，非推断）

| 事实 | 证据 |
|---|---|
| 工作区 `build:lib` 失败 | `packages/preset/agent-preset-registry/src/external-runtime-codex.ts`：TS6133 未用参数、TS2322 `argv[0]` 可能为 undefined |
| 宿主启动后 9 个条目未激活 | e2e 脚手架告警：`session-controller`、`agent-preset-registry` 报 failed to import，其下游 schedule / ui-deliverables / preset-* 全部 pending |
| 断链真因 | 构建产物 `lib/index.js` 保留 `import … from @deepseek-ai/dsh-subagent-codex/src/run.ts`：运行时把 TypeScript 源码当模块加载，Node 报 "TypeScript parameter property is not supported in strip-only mode" |
| 分层环 | registry → subagent-codex → subagent → registry（subagent 对注册表是类型级依赖，但项目引用成环） |
| v3.5 装饰层泄漏 | 真实浏览器：外观画廊 50 个引擎元素中，control 的 `::after` 带 `linear-gradient(90deg, rgb(217,164,65), rgb(111,157,209))` |
| 行操作键盘不可达 | 真实浏览器：`.rowActions` 计算样式 `display: none`，按钮 tabIndex=0 但不在渲染树内 |
| 用量表窄视口裁切 | `UsageSection.module.css` 的 `.table` 为 `overflow: hidden` + 固定 px 栅格 |
| 输入框高度冲突 | `Input.module.css` 同时声明 `height: 32px` 与 `min-height: var(--hln-ui-field-height)` |
| composer fade 计算值被简写重置 | `background` 简写把 `background-repeat` 重置为 `repeat`，且 `color-mix()` 的计算值是 `color(srgb …)`，断言里的 `rgba?(` 匹配不到停靠点 |

---

## 3. 任务图（KyperWorkflow state 文件中的 12 个原子任务）

| 任务 | 角色 | 组件 | 依赖 | 写入范围（排他） | 验收标准 |
|---|---|---|---|---|---|
| `fix-codex-wiring` | implementer | code-change | — | `packages/preset/agent-preset-registry/src/external-runtime-codex.ts`、`packages/subagent/subagent-codex/src/index.ts` | 宿主启动时 9 个条目全部激活；注册表不再静态导入上游 .ts 源，适配器在 start() 时动态加载并通过形状守卫 |
| `engine-decoration` | implementer | code-change | — | `apps/web/public/hln-cetus-theme.css` | 所有 `[data-hln-ui-surface]`/`[data-hln-ui-control]` 的 `::before`/`::after` 计算 content 为 none |
| `row-actions-a11y` | implementer | code-change | — | `packages/client/ui-workspace/src/client/rows/Rows.module.css` | 行操作不再是 display:none；悬停、`:focus-within`、触屏下可见且可聚焦 |
| `field-height` | implementer | code-change | — | `packages/client/ui-primitives/src/Input.module.css` | 字段框高度等于 `--hln-ui-field-height` |
| `usage-table-scroll` | implementer | code-change | — | `packages/client/ui-settings-usage/src/client/UsageSection.module.css` | 窄视口下表格横向可滚动而非被裁掉 |
| `composer-fade-contract` | implementer | code-change | engine-decoration | `apps/web/public/hln-cetus-theme.css` | fade 的 `background-repeat` 为 no-repeat、渐变停靠点保持 rgba 可读；cetus-motion 与 ide-layout 两条 e2e 通过 |
| `link-default-model` | implementer | code-change | — | `packages/api/session-controller/src/index.ts` | 账号路由优先于其他 provider 的 API key；没有凭据服务时恢复默认模型的副作用安静降级 |
| `link-mock-endpoint` | implementer | code-change | link-default-model | `packages/test-support/client-runtime/src/assembly/remote-default-responses.ts` | 远端默认响应表登记 `session/initializeDefaultModel`，客户端用例不再报未匹配请求 |
| `registry-backend-catalog` | test-author | test-only | fix-codex-wiring | `packages/preset/agent-preset-registry/tests/registry.spec.ts` | 执行后端清单断言覆盖 DSH、Pi、ZCode 与 Codex |
| `polish-e2e` | test-author | test-only | engine-decoration、row-actions-a11y、field-height、usage-table-scroll | `apps/web/tests/frontend-polish.e2e.ts` | 真实浏览器断言行操作可达、字段高度契约、伪元素复位三项 |
| `verification` | reviewer | review-only | 以上六项 | — | 复核各门禁真实数字，区分本次引入与既有红，列出未验证项 |
| `docs-sync` | integrator | doc-sync | verification | `dev-docs/2026-11-30-frontend-polish-spec.zh.md`、`CHANGELOG.md` | 规格、证据、结论入档 |

**排他性**：每个文件的写入者唯一；`engine-decoration` 与 `composer-fade-contract` 串行（同一文件）；`verification` 不写文件。

**排程（workflow_plan 实测输出）**

- 波次 1（无依赖）：`engine-decoration`、`field-height`、`fix-codex-wiring`、`link-default-model`、`row-actions-a11y`、`usage-table-scroll`
- 波次 2：`composer-fade-contract`、`link-mock-endpoint`、`polish-e2e`、`registry-backend-catalog`
- 波次 3：`verification`
- 波次 4：`docs-sync`
- 启动批次（同批无依赖/写入范围/角色上限冲突）：6 批；角色上限 implementer 2、test-author 2、reviewer 3、integrator 1
- 关键路径：`engine-decoration` → `composer-fade-contract` → `verification` → `docs-sync`
- 写入范围冲突 0，阻塞 0

---

## 4. 跨包依赖约定（本轮确立）

生产代码不得跨包深引 `@deepseek-ai/*/src/*`：仓库既有惯例是深引只出现在测试里，生产代码一律消费包公开入口。本次断链正是深引造成的。

因此 `fix-codex-wiring` 采用依赖倒置而非改上游包：注册表的 codex 适配器在 `start()` 时按需 `import()` 上游协议包，并用本地显式接口加运行时守卫校验模块形状（不使用 as unknown 断言）。上游包只在公开入口再导出三个符号，对外语义不变。

---

## 5. 本轮在在途改动里修掉的真实回归

| 回归 | 现象 | 修法 |
|---|---|---|
| 默认模型链路断言与实现不一致 | `initializeDefaultModel` 删除 `hasProviderApiKey` 早退后，用例仍断言凭据被读取 | 用例改为断言「账号路由不再读取其他 provider 的密钥」，与 CHANGELOG 记录的账号优先决策一致 |
| 凭据服务缺失时产生 21 个未处理异常 | `ctx.credentials.readRecord` 在没有凭据缝的上下文里直接抛错 | 恢复账号默认的副作用改为 try/catch 降级并记日志，不再抛未处理异常 |
| 远端 mock 缺端点 | 设置面板用例报 `session/initializeDefaultModel (unary)` 未匹配 | 默认响应表登记该端点 |
| 注册表后端清单期望过时 | 期望 `[dsh, pi, zcode]`，实际含 codex | 用例改为四个后端 |
| 默认模型保存泄漏调用方后续修改 | 选择对象在 await 之后才被读取，调用方改写对象后落库值跟着变 | `saveSelection` 在调用时快照选择值 |

---

## 6. 未验证与限制（如实标注）

| 项 | 状态 | 原因 |
|---|---|---|
| 全仓单测（本机） | 部分 | 本机 Windows 无符号链接权限（`fs.symlink` 直接 EPERM），大量符号链接用例在改动之外的环境性失败；变更包集合（386 文件 / 6163 例）已全绿 |
| codex 真机协议握手 | 部分 | `@openai/codex 0.153.4` 已安装且真机用例能跑通 6 例；1 例「dangerously-bypass-approvals-and-sandbox」真实产品用例失败（真实 CLI 未执行夹具下发的命令），归因未完成，标 not_run |
| pi / zcode 真机握手 | not_run | 本机 PATH 无这两个可执行文件 |
| v3.5 遗留主题名与 v4 的级联胜负 | not_run | 未实机切换到 v3.5 主题名验证 |
| 窄视口下用量表实际数据态 | 部分 | 空工作区无用量数据，表格未渲染；本轮断言的是样式契约而非数据态几何 |
| 项目图谱 project_map | blocked | 仓库体量超出该工具的文件上限，改用定向勘察 |
| 双引擎主题令牌全量收敛（21 档裸字号收到 4–5 档） | 未做 | 影响面过宽，需要独立一轮并同步全局 golden |
| 设置区异步反馈文案（loading / saving / failed） | 未做 | 需要双语 typed dictionary 同步与 i18n 重登记，列入下一轮 |
| casts 基线漂移 | 既有红 | `verify-no-unknown-casts` 报 14 个文件的断言指纹不在基线内；这些文件本轮与在途改动都未触碰，属仓库既有漂移 |

---

## 7. 既有红与本次改动的区分

本轮不顺手改绿既有红：媒体引用 symlink EPERM、ui-theme apply.client.spec.ts 的退役行断言、CSS 语料门禁的既有越界、components 文案断言、casts 基线漂移、翻译配对在其他包的漂移——这些在交付说明中逐一列出并标注归属。

本次引入的红必须为绿：焦点环语料、字段高度契约、行操作可达性、宿主导入断链、composer fade 计算值契约、默认模型链路断言与实现的一致性、远端 mock 端点登记、注册表后端清单期望。

---

## 8. 发布（v2.1.0）

用户在本轮末解除「不编译安装包」的约束，要求按规格编译安装包，版本 v2.1.0，落在先前说明的共享缓存目录。

| 项 | 值 |
|---|---|
| 产物 | `E:/dependency-cache/cetusprism/dist/CetusPrism-v2.1.0-setup.exe` |
| 体积 | 171.8 MB（未打包载荷 703.7 MB / 14434 个文件） |
| 版本元数据 | FileVersion 2.1.0，ProductVersion 2.1.0 |
| SHA256 | `CB2A6E3C76C43B73847F25FB0476D3EBFA984512E613BA3F4863C2BB472EC249` |
| 签名 | 无（构建机无签名证书，electron-builder 跳过签名） |
| 构建命令 | `pnpm run package:win`（build:native-system → build:lib → build:web → tauri shell → NSIS） |

**版本同步**：根 `package.json`、`apps/desktop`、`apps/electron` 与 `docs/UPSTREAM.alignment.json` 的 `productVersion` 同步到 2.1.0；工作区包版本 `0.2.1-alpha.1` 不变；CHANGELOG 顶部段落按仓库既有做法直接改名为 `[2.1.0] - 2026-11-30`。

**发布过程中修掉的两处真实缺陷**

| 缺陷 | 现象 | 修法 |
|---|---|---|
| 离线载荷门禁在 Windows 上从未真正执行 | `scripts/check-offline-pack.mjs` 用绝对路径做 ESM 动态导入，Node 只接受 file URL，脚本在本机直接启动失败 | 改为 `pathToFileURL`；修正后本机跑通并通过（无禁用路径、无 CRT 依赖） |
| 正式版基线下的打包运行版本用例 | 用例硬拼「产品版本.日期.序号」，预发布基线成立、正式版基线不合法（正式版须以 `test` 字段开头），打包配置拒绝该构建版本，预发布推送被拦下 | 用例改用仓库自己的 `desktopBuildVersionPrefix` 从产品版本派生，两种基线都成立 |

**新增限制与说明**

- 安装包未签名，用户端会看到未知发布者提示。
- 载荷明显变大：随包携带官方 Codex CLI 的 Windows 原生二进制（`@openai/codex-win32-x64` 未压缩 377.4 MB，其中 codex.exe 281.7 MB、code-mode-host 69.1 MB），这是 Codex 执行后端进入产品包络的直接结果；非 Windows 平台的预编译包已在打包时裁剪 5 个。
- 仓库既有的 `scripts/**` 用例自漂移（25 个文件）与本轮改动无关，也不落在推送前聚焦门禁的范围内，未在本轮处理。
