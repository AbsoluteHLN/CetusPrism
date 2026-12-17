---
description: "通过声明式 preset 选择 Agent 的工具、提示词和技能。同一进程可以运行多种组合。配置失败会显示在列表中；现有 Agent 保留已经使用的组合。"
kind: "package-reference"
---

# @deepseek-ai/dsh-agent-preset-registry

[English](README.md) | 中文

## 内置智能体协议

v1.7.0-beta.1 通过导出的 `BuiltinAgentConfigStore` 与校验函数引入内置智能体协议。它以原子替换和单步回滚持久化启用声明及可配置安装目录。声明只包含公开驱动元数据；凭据、运行时路径和驱动私有配置会被拒绝。设计与兼容性记录见 [`dev-docs/archive/2026-10-11-builtin-agent-protocol-v1.7.0-beta.1.zh.md`](../../../dev-docs/archive/2026-10-11-builtin-agent-protocol-v1.7.0-beta.1.zh.md)。

`resolveBuiltinAgent` 和 `prepareBuiltinAgent` 通过 `ctx.agents` 提供原生、单次使用的生命周期。调用方提供 provider/model 路由，可选用预设；显式指定预设时必须挂载注册表。执行结果返回整个 Agent 空闲前观察到的 Session 事件和轮次结束记录，包括错误与取消，不把这些事件归因于单条消息，也不把空闲视为成功。调用方必须释放句柄。禁用声明、外部驱动、协议不匹配和无法判定的应用版本范围会在创建前被拒绝。[GLM 组合指南](../../../docs/user/guide/glm-harness.zh.md)介绍独立启用的原生策略；设置界面不会自动调用此辅助函数。

## 执行底座

底座负责 Agent 生命周期、请求调度和工具执行。它与 preset（负责提示词、工具组合和运行约束）、与模型（负责 provider、model 和 effort 路由）是彼此独立的维度。

`AgentPresetRegistry.registerBackend()` 是外部运行时唯一的接入入口。适配器只需回答一次探测（版本、来源、CetusPrism 能否与之通信），CetusPrism 不为其保存任何凭据或私有配置。该探测契约就是注册表登记的 `BuiltinAgentBackendProvider`。`backends` 远程方法发布 `AgentBackendCatalog`，以 DSH 开头，列出每个底座的版本、可用状态与能力。DSH、内嵌 Pi Core 与内嵌 ZCode Core 始终存在且可用。Pi Core 使用 `@earendil-works/pi-agent-core` 调度轮次；ZCode 使用官方 `AgentRuntime`、`executeTurn` 与工具调度器。两者都不运行 DSH 主模型/工具循环。三者的模型路由、工具授权与持久 Session 日志都由 CetusPrism 负责。

Composer 的底座入口列出这四个底座。无法启动会话的底座会以 Host 发布的原因拒绝，而不是静默回退到 DSH。

`externalRuntimes.codex` 指定安装在 PATH 之外的 Codex 可执行文件。该字段是 live 的：它由设置界面写入，变更无需重启即可生效——注册表会重建 provider 并重新探测新指名的可执行文件。目录同时发布该可执行文件以及部署是否指名了它。Pi Core 与 ZCode Core 已内嵌，不读取外部可执行文件。

ZCode 依赖解析到官方修订 `82a618d43999f50b22115cfba5d602ec2c6b9e8b`。源码检出通过相对的 `vendor/zcode` 包链接解析它。首次构建源码前运行 `node scripts/prepare-zcode-runtime.mjs`；脚本在检出目录之外准备该修订及依赖，然后创建链接。`CETUS_ZCODE_CACHE_ROOT` 指定缓存目录，`CETUS_DEPENDENCY_ROOT` 选择依赖存储位置，`CETUS_GITHUB_PROXY` 设置 GitHub 代理。Windows 安装包已经包含编译后的 ZCode 与 Pi 运行时；目标机器既不需要该缓存，也不需要外部可执行文件。

两个内嵌运行时都会拒绝格式错误或非对象的模型工具参数，不再用 `{}` 替代。工具执行仍经过 CetusPrism 授权与沙箱策略；模型失败保留结构化错误码和提供商状态。

## 概述

通过声明式 preset 选择 Agent 的工具、提示词和技能。同一进程可以运行多种组合。配置失败会显示在列表中；现有 Agent 保留已经使用的组合。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与待办](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

### 最小配置

```yaml
- id: agent-preset-registry
  name: '@deepseek-ai/dsh-agent-preset-registry'
  config:
    default: standard
- id: preset-standard
  name: '@deepseek-ai/dsh-agent-preset'
  config:
    id: standard
    plugins: []
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `default` | 必填 | 未显式指定时使用的 preset ID |

Web 内置定义来自 `dsh-web-app` bundle。定义使用普通插件行；注册表不扫描目录，也不接受 preset 路径。`agent-preset-registry` 条目的 volatile 字段 `selectedDefault` 保留用户默认值，新会话优先使用它而不是部署 `default`。profile patch 仍可能带有已废弃的 `modeSelectionEnabled` 字段；注册表未声明该字段，既不读取也不重写它。

注册表不写入任何声明。`read` Remote 把一条声明的子插件列表按 entry-list YAML 方言（含 `!!js` 条件）渲染回来，供客户端展示 preset 的组成；没有任何接口接受 YAML 写回。新建 preset 或覆盖内置 preset 都是 bundle 补丁：插入一行 `@deepseek-ai/dsh-agent-preset`，或按该行 id 写覆盖补丁，再用 `plugin_manager` 安装到 profile；创造模式在对话中编写这类 bundle。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

每个声明在启动时创建注册表拥有的 scope 和内存 Loader 树。更新或移除声明会让旧代际退役；Agent、子 Agent 和临时历史读取各自持有引用，最后一个引用释放后才销毁插件树。插件注册继承 preset scope，Agent scope 的父链接决定可见性；Agent loop 仍由宿主共享。

preset 的服务提供方及其消费方必须共享同一个 `cordis:group` 隔离 realm。条目局部隔离不会沿 Agent 注册 scope 传播：组外的普通 Context 查找（包括 `agent.ctx`）仍选择 Host realm。`agentPresets.serviceFor()` 显式检查保留的组合，不改变普通服务查找。

激活审计检查导入失败、缺失服务和向全局泄漏的服务。导入失败、激活失败和泄漏会拒绝挂载。等待 Host 服务的行保持挂载，每次读取和绑定都在 Host Loader 树结算后重新审计，因此启动顺序不决定结果。失败只禁用该定义的新绑定。会话日志保存 preset ID 和空白会话的切换记录；重启恢复使用该 ID 的当前定义，缺失时拒绝恢复。已退役的 `zcode-inspired` 人格标识为兼容性解析为 `standard`；它不是声明，不会出现在列表中，也不会改写已存储记录。

`inspectCompositions()` 读取本注册表仍保留的全部代际；传入 Agent 上下文时只选择它绑定的精确代际，在此没有绑定时返回空列表。每个 `AgentPresetInspection` 包含 preset ID、纯数据形式的活动模块引用及解析基址，以及泄漏的服务名。检查器查询运行中的服务，而不是模块级挂载表；结果不包含 Loader 树或 fiber。这些记录定义在 [composition-inventory.ts](src/composition-inventory.ts) 中。

| 文件 | 职责 |
|---|---|
| [index.ts](src/index.ts) | 注册、代际与 Agent 绑定 |
| [mount.ts](src/mount.ts) | 隔离插件树与激活审计 |

</details>

<a id="further-exploration"></a>
## 延伸阅读

- [Scope](../../core/scope/README.zh.md) — 注册隔离。
- [Agent](../../core/agent/README.zh.md) — 会话运行时。
- [Cordis](../../../docs/cordis-primer.zh.md) — 插件配置与生命周期。

<a id="model-experience"></a>
## 模型体验

### Preset 选择

#### 模型看到的内容

没有直接内容：所选 preset 的 `plugins` 拥有模型可见的工具和提示词片段。

#### Token 影响

本包自身没有；每个挂载的 `plugins` 行声明自己的工具和片段。

#### KV Cache effect

已有 Agent 保留插件和提示词。新 Agent 从当前定义构建前缀。

## 已知限制与待办

<a id="known-limitations-and-deferred-work"></a>

- preset 不是安全沙箱：YAML 及插件可以执行 Host 代码。用户覆盖替换完整子插件列表，不自动合并内置列表的未来更新。进程退出后不保存旧代际的插件实现。
- 会话级底座绑定已经存在：会话在创建时绑定 Host 当时选中的底座，把该绑定记入自己的日志，恢复时据此重建同一个驱动器。Pi Core 与 ZCode Core 已内嵌；Codex 仍需要安装在 `externalRuntimes.codex` 指定的外部运行时。
- 选中的运行时无法启动会话时，创建会被拒绝，而不是改跑原生循环：这个选择是为某个运行时做出的，换一个驱动器运行的会话并不是被选中的那个。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
