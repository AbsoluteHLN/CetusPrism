# dev-docs（开发过程文档）

产品与架构的权威文档在 `docs/`；本目录只存放开发过程记录与构建证据（如桌面壳重建、端口重定向的 QA 证据），按日期归档；构建证据统一放在 `evidence/`（原根目录 `verify-evidence/`，按日期分目录）。

## 当前工作文档

`2026-10-23-chief-adjudication-memo.md` 保存本轮审查裁决和已闭环事项；`2026-10-23-upgrade-plan.md` 保存仍需排期或用户决策的事项；`2026-10-22-composer-agent-team-spec-v1.zh.md` 保存 Agent Team 的现行规格；`2026-10-22-zcode-agentloop-parity.md` 保存仍被升级计划引用的对照材料。[`2026-12-05-readonly-review.md`](./2026-12-05-readonly-review.md) 保存 2026-12-05 只读审查的基线、验证结果与遗留问题。[`2026-12-16-safe-upstream-integration.zh.md`](./2026-12-16-safe-upstream-integration.zh.md) 保存当前上游选择性回移的保护范围、提交与验证结果。审查输入、重复意见和已经被裁决吸收的集成报告移入 `archive/`，不再作为当前状态来源。

新一轮评审结束后，先把结论合并到当前工作文档，再将被取代的过程记录移入 `archive/`，并在归档索引中登记原路径、归档日期和后继文档。
