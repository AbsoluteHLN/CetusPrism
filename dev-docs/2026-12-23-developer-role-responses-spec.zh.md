# 自定义 OpenAI Responses 网关与 `developer` 角色（2026-12-23）

分支：`cursor/developer-role-auto-pin-5470`。PR：#20。溯源：Kiya 装机 `2.2.0-prelease-2026-12-23-A` ≈ `v2.0.1` @ `48cf80db…`，`dsh-llm-pi-ai` 在 `developerRoleRisk` 为真时 **严格拒绝** 保存，截图红字来自 **本地目录校验**（`modelErrors`），请求未发出。

## 事实

| 项 | 结论 |
| --- | --- |
| 复现场景 | `stepthesis` + `step-5` + 全 `reasoningEfforts`，`api: openai-responses`，`baseURL: https://co.air-outer.com/v1/` |
| `v2.0.1` | 仍报需 `compat.supportsDeveloperRole: false` |
| `main`（#18 已合） | 仅对 **非 OpenAI 家族** 的 Responses 自动钉 `false`；主机判断曾用 `baseURL.includes(host)`，路径含 `api.openai.com` 的网关会误判 |
| 用户诉求 | 整合式默认（可保存、默认 `system`），OpenRouter `openai/`/`anthropic/` Chat Completions 仍显式声明；非零散 patch |

## 代码整合（`packages/llm/llm-pi-ai/src/catalog.ts`）

1. **`isOpenAiEndpoint(baseURL)`** — 仅解析 **hostname**（含 `*.openai.azure.com` 等），避免路径子串误判。
2. **`applyDeveloperRoleCompatFloor`** — `developerRoleRisk` 时：OpenRouter 特例 `invalid(...)`；否则合并 `compat.supportsDeveloperRole: false`（与 `resolveModelCompat` 单点衔接）。
3. **注释** — `RouteCatalog.warnings` 与 `developerRoleRisk` JSDoc 与行为一致。

## 测试与文档

| 任务 | 证据 |
| --- | --- |
| 主机名网关/真 OpenAI | `catalog.spec.ts` `uses the Responses hostname…` |
| stepthesis 六档 effort + Responses 线协议 | `saves Responses efforts and sends …` + mock SSE |
| 延迟校验 `modelOverrides` | `defers an unknown modelOverrides id…` |
| 包 README 中英 | `supportsDeveloperRole` 默认与 hostname 规则 |

## 用户侧直至新构建

在路由或 `step-5` 上设 `compat.supportsDeveloperRole: false` 可立即绕过；合入并升级安装包后自定义 Responses 网关推理模型默认可保存且以 `system` 发送。

## 待办（规格外）

- 将同一整合合入 **`v2.0.1` 发布线**（用户当前 D 盘安装跟踪该线）。
- Windows 安装包与 `E:\dependency-cache` 清理：**已按用户要求暂停**。