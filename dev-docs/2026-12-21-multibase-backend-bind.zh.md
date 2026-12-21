# 三底座会话绑定与外部 loop（2026-12-21）

分支：`cursor/multibase-backend-bind-5470`。对应 multibase A05 首段 + 外部 driver 骨架（A06/A07 持续）。

## 已交付

- **Session**：可选 header `agentBackend`；事件 `agent-backend/selected`；投影 `agentBackend`（默认 `dsh`）。
- **Host**：`agentPresets.selectBackend`；目录仍走 `backends` + `registerBackend`。
- **Composer**：底座 chip 与 preset 相同——空白会话上 `selectBackend` 落盘。
- **分流**：`agent-loop` 在 `agentBackend !== 'dsh'` 时走 `ctx.externalAgentLoop`（`@deepseek-ai/dsh-experimental-agent-backend-external`），**DSH 仍用 `ReactLoopAgent`，未改 loop 内核**。
- **外部包**：stdio JSONL 桥 + `ExternalLoopAgent`（首版把用户回合交给 `session/prompt` 并写回 `assistant/message`）。

## 启用 Pi / ZCode

在 profile 中挂载 `experimental-agent-backend-external`，并设置 `piCommand` / `zcodeCommand`（或 `DSH_PI_COMMAND` / `DSH_ZCODE_COMMAND`）。未注册 provider 时目录仍为 unconfigured。

## 后续（规格内）

- 完整协议适配（Pi/ZCode 事件 → Session 全量重建、工具权限链声明）。
- 切换底座 = 新会话 UX；resume/fork 与 Team/computer 能力矩阵。
- 真实 runtime 验收 fixture 与 multibase A11 回归。