# 上游差距评审：dsh-v0.2.3-alpha.3 → dsh-v0.3.0-rc.2（2026-12-14）

## 结论

通过本机 Git 代理 `http://127.0.0.1:7890` 已从 `official` 拉取上游标签 **`dsh-v0.3.0-rc.2`**（`3c8592f541`，2026-12-14）。相对上一轮融合点 **`dsh-v0.2.3-alpha.3`**（`841f76d3c5`）新增 **1570** 个提交、**1231** 个非合并提交；评审 worktree 位于 `E:/dependency-cache/cetusprism/upstream-dsh-0.3.0-rc.2`。

仓库纪律不变：**不做整树合并**，只对「fork 里路径存在且 `git apply --check` 干净」的提交做选择性回移。

| 口径 | 数量 |
|---|---|
| 非合并提交 | 1231 |
| 改动路径在 fork 中不存在（上游独有） | 1010 |
| 路径全部存在于 fork（进入 apply 检查） | 170 |
| `git apply --check` 干净通过 | **0** |
| 触及 quota 人设路径（preset / 快照 golden，已跳过自动应用） | 51 |

**本轮代码回移：0 个整提交。** fork 与 0.3 线在大量路径上已经分叉（CUA 从 experimental 升为内置包、`ui-session-panel`、`tool-registry-ptc`、`listing-cache.ts` 等仅存在于上游）；170 个「路径齐全」的提交也因 preimage 与本地行不一致而无法干净应用。产品侧继续携带已在 `a18eca33f5` 落地的 **alpha.3 四处窄范围修复** 与 fork 自有能力（Codex/Pi/ZCode 并行底座、HLN v4 UI、账号链路、DeepSeek 账号模型等）。

## 0.3.0-rc.2 相对 fork 的主要能力差距（不整包合并）

上游 rc.2 重点在 **Computer use / CUA** 内置化、`cua-mcp` profile、Windows CUA 鼠标释放修复、大量文档与 CI 门禁；这些多依赖 fork 未携带的包布局或 macOS 签名链，**不构成可直接 `git apply` 的回移块**。若后续要跟进 CUA，应单独立项按 seam 移植，而不是从 rc.2 整树覆盖。

## 保护项（未动）

- **无限 token 人设**：fork 在 `packages/bundle/web-app/presets/*.patch.yml` 与 5 份 `snapshots/web/*/system-prompt.expected.md` 共 **10 处**；上游 rc.2 **无任何** `token budget is unlimited` 文案，自动扫描已排除 51 个触及 preset/快照路径的上游提交。
- **账号路由优先、桌面 `nightly` 通道、workspace-changes 30s 超时** 等产品决策保持原样。
- **第六轮已落地**的 alpha.3 修复（session-controller 默认账号模型、plugin-manager busy、composer ResizeObserver、CLI `--version`）仍在 HEAD，未被本轮评审撤销。

## 验证与安装包

- 聚焦用例：`agent-preset-registry` external-runtime/backend（45）、`apps/cli/tests/args.spec.ts`（与其它 alpha.3 包用例在上一轮已验）。
- 安装包：产品版本 **`2.2.0-prelease-2026-12-14-A`**，Windows x64 NSIS 输出 **`E:/dependency-cache/cetusprism/dist/CetusPrism-v2.2.0-prelease-2026-12-14-A-setup.exe`**（构建后见 CHANGELOG 中的 SHA256）。