# 前后端对齐修复 · 本轮修改规格（2026-12-21）

状态：**已落地**（分支 `cursor/team-settings-fe-be-5470`；全局文档整理留给后续 agent）。

基线：`main`。依据：`dev-docs/2026-10-22-composer-agent-team-spec-v1.zh.md` S4.3.6（延后项）、`dev-docs/2026-10-22-zcode-agentloop-parity.md`（persona 漂移）、上一轮仓库审查结论。

---

## 1. 目标

1. **设置 UI 与 Team 配置面对齐**：在「智能体团队 → 专属限制」中编辑 `allowedEfforts`、`allowedBackends`、`allowedPresets`（与既有 `allowedModels` / `defaultModel` 同一次保存写入 `agent-team` 命名空间）。
2. **Host 暴露子代理执行后端目录**：客户端校验「允许的后端」时必须对照真实 `ctx.subagents.list()`，不得硬编码。
3. **GLM 示例 persona 与 Web `zcode-inspired` 对齐**：减少同一产品线下的 system 前缀漂移。
4. **留档**：本文件记录范围、验收与仍延后的项，供后续 agent 合并进主规格 §4.8。

---

## 2. 变更清单

| ID | 层 | 内容 | 验收 |
|----|-----|------|------|
| R1 | Host | `SubagentRuntime` 新增 `@Remote('listProviders')` → `{ providers: string[] }` | 单元测试；设置页可拉取 spawn/fork 等 |
| R2 | Client | `TeamModelRestrictionSettings` 扩展 `allowedEfforts` / `allowedBackends` / `allowedPresets`；保存时 `mutate` 五路径 | `controllers.client.spec.ts` 扩展用例 |
| R3 | Client | `TeamModelRestrictionFields` 增加档位、执行后端、预设三块多选（空集 = 不设限） | 手工：设置 → 智能体团队保存后 patch 含对应数组 |
| R4 | 配置 | `apps/cli/config/examples/glm-harness/cordis.yml` persona 与 `standard.patch.yml` zcode-inspired 一致 | 文本 diff 对齐 inspect/plan/evidence 段 |
| R5 | 文档 | 更新 `packages/client/ui-settings-subagent/README*.md`；主规格 S4.3.6 实施表改「已实现（本轮）」 | 读后与 UI 一致 |

### 仍延后（本轮不做）

- **S4.1.6 档案设置卡片**（`profiles` 仍仅 YAML / 工具 `list_agent_profiles`）。
- **per-model 档位**（规格「四级」指模型路由 + 全局档位白名单 + 后端白名单；不是每个 provider/model 行内选档位）。
- **ZCode/Pi 执行底座 Adapter（A07）**、agent-loop 软告警、全路由压缩表。

---

## 3. 语义（与后端一致）

- `allowedEfforts` / `allowedBackends` / `allowedPresets`：**空数组 = 该维不设 Team 限制**（与 `agent-team` Config 默认一致）。
- 执行后端选项来自 **`subagents.listProviders`**，与 `spawn_teammate` 的 `TEAM_BACKEND_NOT_AVAILABLE` 校验同一目录。
- 档位选项来自 **当前模型目录** 中、团队候选模型（Team 允许列表 ∩ Host 允许）所广告的 `reasoning.efforts` 的并集。
- 预设选项来自 **`agentPresets.list`** 的 roster id（不含 `zcode-inspired` 等隐藏逻辑变更）。

---

## 4. 测试命令（提交前）

```sh
./node_modules/.bin/vitest run --config configs/vitest.config.ts \
  packages/subagent/subagent/tests/service.spec.ts \
  packages/client/ui-settings-subagent/tests/controllers.client.spec.ts \
  packages/bundle/web-app/tests/zcode-preset.spec.ts
```

（全量 `agent-team` 需本机 native `system.node`；CI `cetus-validation` 覆盖 agent-team 子集。）

---

## 5. 给后续整理 agent 的备注

- 合并 `dev-docs/2026-10-22-composer-agent-team-spec-v1.zh.md` §4.8 中 S4.3.6 行与 §4.3 交付说明。
- 若需英文对稿，按 `docs/AGENTS.md` 双语规则补 `2026-12-21-fe-be-alignment-round.md`（可选）。
- 勿在本轮重复打开 Chief 备忘中已裁决的 mailbox/dormant 议题。