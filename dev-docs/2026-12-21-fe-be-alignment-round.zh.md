# 前后端对齐修复 · 本轮修改规格（2026-12-21）

状态：**已落地**（分支 `cursor/team-settings-fe-be-5470`；全局文档整理留给后续 agent）。

基线：`main`。依据：`dev-docs/2026-10-22-composer-agent-team-spec-v1.zh.md` S4.3.6（延后项）、`dev-docs/2026-10-22-zcode-agentloop-parity.md`（persona 漂移）、上一轮仓库审查结论。

---

## 1. 目标

1. **设置 UI 与 Team 配置面对齐**：在「智能体团队 → 专属限制」中编辑 `allowedEfforts`、`allowedBackends`、`allowedPresets`（与既有 `allowedModels` / `defaultModel` 同一次保存写入 `agent-team` 命名空间）。
2. **Host 暴露子代理 provider 目录**：客户端校验 Team `allowedBackends` / 档案 `backend` 时必须对照 `subagents.listProviders`，不得硬编码。
3. **GLM 示例 persona 与 Web `zcode-inspired` 对齐**：减少同一产品线下的 system 前缀漂移。
4. **留档**：本文件记录范围、验收与仍延后的项，供后续 agent 合并进主规格 §4.8。

---

## 1.1 执行后端逻辑图谱（纠错）

此前把「Composer 底座 `dsh|pi|zcode`」与「Team `allowedBackends` / `spawn|fork`」说成两套易混的「后端」，方向对但缺了三维正交关系。以 `packages/preset/agent-preset-registry/README.zh.md` 与 `docs/subsystems/subagent.md` 为准：

| 维度 | 服务/配置 | 取值例子 | 作用 |
|------|-----------|----------|------|
| **执行底座** | `ctx.agentPresets.registerBackend` → Remote `backends` | `dsh`（原生 loop）、`pi`、`zcode`（外部 runtime 探测） | **整段 Agent 会话**由谁跑 loop、谁接工具链；DSH 恒可用，Pi/ZCode 靠 `BuiltinAgentBackendProvider.describe()` |
| **Preset** | `agent-preset-registry` | `standard`、`zcode-inspired`… | 插件树与提示词编排，与底座、模型路由独立 |
| **模型路由** | `ctx.llm` + Session 头 | `provider` / `model` / effort | 请求走哪条 LLM 适配器 |
| **子代理 provider** | `ctx.subagents.registerProvider` → `listProviders` | `spawn`、`fork`、可选 `acp`… | **在 DSH 编排的父会话内**如何起 child Agent（进程内 fresh / fork 前缀等） |

关系要点：

1. **Composer 执行底座（产品目标）**：**DSH、Pi、ZCode 各是一条完整的原版 loop**（各自的生命周期、调度、工具执行），**不是**在 DSH loop 里「套一层 ZCode 皮肤」。三条线只在 UI 上**共用一个展示面板**（`AgentBackendSeat` + Remote `agentPresets/backends` 目录）；选哪条底座，会话就应绑定哪条 driver，默认仍是 DSH。
2. **Team 档案/范围的 `backend` 字段** = 子代理 provider 名（`types.ts`「Continuable subagent backend」），**不是** 上表的 `dsh|pi|zcode`。
3. **实现缺口（A05–A07）**：Pi/ZCode 的 stdio 桥接与会话绑定尚未落地，故 `backend-store` 在绑定完成前拒绝非 DSH；这与「三条完整底座」的设计不矛盾，是未接线。`BuiltinAgent driver: pi|zcode` 也不走 `prepareBuiltinAgent`，而走 **external-runtime registry**（见 `builtin-agent-adapter.ts`）。
4. **勿混淆**：`zcode-inspired` preset / GLM persona 是 **DSH 底座上**的编排与提示词，可作过渡体验，**不能**当作 ZCode 底座的验收替身（multibase spec 的「原则模式 ≠ 第三底座」）。

---

## 2. 变更清单

| ID | 层 | 内容 | 验收 |
|----|-----|------|------|
| R1 | Host | `SubagentRuntime` 新增 `@Remote('listProviders')` → `{ providers: string[] }` | 单元测试；设置页可拉取 spawn/fork 等 |
| R2 | Client | `TeamModelRestrictionSettings` 扩展 `allowedEfforts` / `allowedBackends` / `allowedPresets`；保存时 `mutate` 五路径 | `controllers.client.spec.ts` 扩展用例 |
| R3 | Client | `TeamModelRestrictionFields` 增加档位、执行后端、预设三块多选（空集 = 不设限） | 手工：设置 → 智能体团队保存后 patch 含对应数组 |
| R4 | 配置 | `apps/cli/config/examples/glm-harness/cordis.yml` persona 与 `standard.patch.yml` zcode-inspired 一致 | 文本 diff 对齐 inspect/plan/evidence 段 |
| R5 | 文档 | 更新 `packages/client/ui-settings-subagent/README*.md`；主规格 S4.3.6 / S4.1.6 实施表 | 读后与 UI 一致 |
| R6 | Client | S4.1.6 档案卡片（`agent-team.profiles` CRUD） | `TeamProfilesCardController` 测试通过 |

### 仍延后（本轮不做）

- ~~**S4.1.6 档案设置卡片**~~ → **已实现（2026-12-21 续）**：`TeamProfilesCardController` + `TeamProfilesFields`，写入 `agent-team.profiles`。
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