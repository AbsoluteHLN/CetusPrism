---
description: "通过 stdio 外部运行时可选挂载 Pi 与 ZCode 会话执行底座。"
kind: "package-reference"
---

# @deepseek-ai/dsh-experimental-agent-backend-external

[English](README.md) | 中文

## 概述

当会话绑定 Pi 或 ZCode 而非默认 DSH 循环时，本插件提供 `ctx.externalAgentLoop`，并通过按行 JSON 的 stdio 桥接驱动轮次。DSH 会话仍使用 `ReactLoopAgent`；仅当需要真正运行 Pi/ZCode 底座时才挂载本包。

## 目录

- [使用本包](#use-this-package)
- [环境](#environment)
- [已知限制](#known-limitations)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

1. 在 Cordis profile 中挂载 `@deepseek-ai/dsh-experimental-agent-backend-external`，并保留 `@deepseek-ai/dsh-agent-preset-registry`（后端选择与投影）。
2. 通过 preset registry 注册 Pi/ZCode 底座，并在首轮开始前调用 `selectBackend`（Composer 芯片或 `@Remote('selectBackend')`）。
3. 确保上游运行时命令在 `PATH` 中（见 `@deepseek-ai/dsh-agent-preset-registry` 的 `EXTERNAL_RUNTIME_UPSTREAMS`），或在插件配置中覆盖启动命令（若已支持）。

本实验性 API 无稳定性承诺。当前桥接仅接受 prompt 并记录占位 assistant 消息；完整 Pi/ZCode 协议在后续里程碑实现。

<a id="environment"></a>
## 环境

| 变量 | 作用 |
| --- | --- |
| _(无必需项)_ | 上游默认命令来自 preset registry 目录。 |

<a id="known-limitations"></a>
## 已知限制

- 未接入默认 `web-app` bundle；需在 profile 中显式挂载插件。
- stdio 协议覆盖范围有限（会话启动 + `session/prompt`）；尚无工具流式输出。
- 首轮开始后 preset registry 会拒绝切换底座。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

本开发备注仅供维护者参考，不构成权威说明。

包路径：`packages/experimental/agent-backend-external`。修改外部循环接缝或 `RoutedSessionLoopAgent` 时请运行仓库 `pnpm run typecheck` 与 `packages/core/agent-loop/tests/backend-routing.spec.ts`。

</details>