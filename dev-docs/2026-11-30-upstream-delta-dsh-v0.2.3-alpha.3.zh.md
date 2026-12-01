# 上游差距评审：dsh-v0.2.3-alpha.2 → dsh-v0.2.3-alpha.3（2026-11-30）

## 结论

本轮拉取上游最新评审标签 `dsh-v0.2.3-alpha.3`（`841f76d3c5`，2026-11-28），相对上一轮评审点 `dsh-v0.2.3-alpha.2`（`4b399c39a6`）新增 1150 个提交、6033 个文件变动。仓库纪律仍是不做整树合并、只做窄范围选择性回移（口径见 `docs/UPSTREAM.alignment.json`）。本轮从 934 个非合并提交里筛出 5 处干净可应用的缺陷，其中 4 处已在本 fork 落地并通过用例验证，1 处（typert 合并符号）因本 fork 自有的目录门禁既有红而推迟。

上游评审 worktree 位于 `E:/dependency-cache/cetusprism/upstream-dsh-0.2.3-alpha.3`；注意 `remote.official.fetch` 的 refspec 是 `+refs/heads/*:refs/remotes/upstream/*`，真实上游尖端在 `refs/remotes/upstream/master`，`official/master` 这个引用是陈旧的。

## 筛选口径与结果

| 口径 | 数量 |
|---|---|
| 非合并提交 | 934 |
| 改动路径在 fork 中不存在（上游独有） | 824 |
| 路径全部存在于 fork（进入 apply 检查） | 104 |
| `git apply --check` 干净通过 | 5 |
| 本轮实际回移 | 4（2 处整体应用、2 处按 fork 语义手工回移） |
| 干净可应用但本轮推迟 | 1 |

复算在干净的 fork HEAD worktree（`E:/dependency-cache/cetusprism/fork-review-base`）上执行，因此数字与本地工作树状态无关，可重复核对。

## 回移清单

| 上游提交 | 标题 | 方式 | fork 改动 | 理由 |
|---|---|---|---|---|
| `308ecaf1c2` | fix(ui-plugin-manager): keep a switch busy until the re-read shows its new state | 整体应用 | `packages/client/ui-plugin-manager/src/client/manager-store.ts` 与其用例 | 插件开关在重新读取到新状态之前保持 busy，用户不会在安装或卸载尚未落定时重复点击。 |
| `c8f38d5b5e` | fix(cli): exit naturally after printing the version | 整体应用 | `apps/cli/src/args.ts`、`apps/cli/src/bin.ts` 与其用例 | `--version` 不再走 `process.exit`，改成解析出 version 模式后自然返回。 |
| `181e7bdf1b` | fix(session-controller): keep the selected account model when signing in again | 手工（部分） | `packages/api/session-controller/src/index.ts` 与其用例 | 已保存的默认模型若仍是账号模型目录里在列的模型，就保留它和它自己的 effort，不再被重置成第一个账号模型。上游同批的 README 文案、`README.i18n.yaml` 与 `cordis-host-runner` 的 `api-catalog.ts` 不适用于本 fork：fork 没有该包、没有该文件，且 fork 的「账号路由优先于其他 provider 的 API Key」语义与上游不同。 |
| `fe394cc0b4` | fix(ui-conversation): keep composer resize handling out of ResizeObserver loops | 手工（部分） | `packages/client/ui-conversation/src/client/skeleton/control-row-layout.ts` 与其用例 | 尺寸测量延到 `requestAnimationFrame`，并在 dispose 时取消调度，避免在 ResizeObserver 回调里同步改布局形成回环。上游同一提交对 `ConversationSession.tsx` 的改动（用 `startTransition` 包裹视图页签折叠）在 fork 是另一套实现，fork 没有视图页签折叠，不适用。 |

## 评估后不落地的上游提交

| 上游提交 | 标题 | 不落地原因 |
|---|---|---|
| `5b24bd5258` | fix(typert): compare merged symbols when resolving package exports | 补丁本身干净可应用，上游新增用例在本 fork 也通过，但本轮推迟：本 fork 的 cordis-catalog 投影对 fork 自有类型（`BuiltinAgentBackendId`、`AgentDriverFactory`、`WorkspaceFileWrite`、`WorkspaceFileWriteOptions`）未登记分类，`packages/typert/generator/tests/cordis-catalog.spec.ts` 在纯净 fork HEAD 上就有 3 个失败；预推送检查按改动文件映射到包根并跑整包用例，因此任何触及 `packages/typert/generator` 的推送都会被这道既有红挡住。要落地这条上游修复，先要补齐 fork 的目录策略登记并重新生成目录文档。 |
| `630dddd1e1` | test(desktop): update default builder publish channel assertion in macos-signature | fork 的桌面发布通道固定为 `nightly`（`installed-update-builder`、`electron-builder-config`、`macos-app-update-config` 都写死 `nightly`），上游把断言改成 `stable` 与 fork 的发布配置相反。 |
| `07cc469c10` | fix(workspace-changes): give up a git command after 3 s instead of 30 s | 属于产品策略改动，fork 保留 30 秒上限；上游同时改写该包 README 的中英双份，落地需要额外的翻译登记。 |

## 验证

- 受影响三包的聚焦用例：`packages/api/session-controller`、`packages/client/ui-plugin-manager`、`packages/client/ui-conversation` 共 94 个测试文件、1795 个用例通过（2 个跳过）。
- `apps/cli`：`apps/cli/tests/args.spec.ts` 54 个用例通过，整包用例全绿。
- 既有基线：`packages/typert/generator/tests/cordis-catalog.spec.ts` 的 3 个失败在纯净 fork HEAD 上同样存在（fork 自有类型未登记到目录门禁的分类表），与本轮回移无关，也是推迟 typert 那条上游提交的原因。

## 保护项

- fork 自有的桌面发布通道 `nightly`、账号优先于其他 provider API Key 的默认模型策略、四种模式的无限 token 人设提示词，均未被上游文本覆盖。
- 本轮上游提交没有触碰 `packages/bundle/web-app/presets/` 与任何 quota 人设快照，quota 相关资产保持原样。
