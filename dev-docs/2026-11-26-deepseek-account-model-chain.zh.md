# DeepSeek 账号登录 → 账号模型可见性：Host 后端链路（2026-11-26）

- 范围：Desktop / Web 共用 bundle（`packages/bundle/base` + `packages/bundle/web-app`）下，从凭证存储到 `session.modelCatalog()` 再到浏览器模型 UI 的 **Host 侧**路径；不含 CSU / `llm-pi-ai` 自定义路由（见 [2026-10-23-model-access-review.md](./2026-10-23-model-access-review.md)）。
- 方法：静态读码 + 本机 `%DSH_HOME%/.credentials.yaml` 结构核对（不回显密钥内容）；端到端实机登录 **未在本轮复测**，相关步骤标「未验证」。
- Cetus 分叉相关：凭证 `version: "1"` 兼容见 `CHANGELOG.md`「后端启动与凭证兼容性」；上游 `dsh-v0.2.3-alpha.2` 的 `browser-auth.ts` 仍用严格 `version === 1`。

---

## 1. 结论摘要（可行动）

| 现象 | 最可能原因 | 首要核验 |
|------|------------|----------|
| 登录后完全没有「DeepSeek 账号」模型 | `$DSH_HOME/.credentials.yaml` 的 `records` 里**没有** `deepseek-account-platform/default` grant | 登录成功后该 record 是否自动出现 |
| 设置里账号页像已登录，但模型里仍无账号 | UI 来自 `account/watch`；目录来自 grant + `resolveToken`；二者可短暂不一致，**以 grant 为准** | grant 是否存在且 `issuer` 与当前 `platformOrigin` 一致 |
| 合成器仍默认官方/CSU 模型 | **设计如此**：`initializeDefaultModel()` 在任意非账号 provider 已配置 `apiKeyEnv` 且凭据 `configured` 时 **直接 return** | 见 §6；Cetus 若要「登录后强制默认账号」需改 `session-controller` |
| 整个应用无法会话 / RPC 失败 | `client-connection` 激活时读 `client-connection/browser-session`；非法 grant 会让 Connection 初始化抛错，后续 Remote 不可用 | Host 日志是否含 `browser-session credential record has an unsupported format` |
| 安装旧包仍见上述 connection 错误 | 产物未含 `storedSecretVersion` / `normalizeGrantPayload` | 对照 `dist` 内 `dsh-client-connection` 与 CHANGELOG 所列修复 |

**本机快照（2026-11-26）**：`records` 仅有 `client-connection/browser-session`；`refs` 含 `DEEPSEEK_API_KEY` 与 `CSU_API_KEY`；**无** `deepseek-account-platform/default`。在此状态下 Host **必须**将账号视为 `signed-out`，`deepseek-account` 的 `listModels` 为空，UI 按设计隐藏账号行。

---

## 2. 端到端链路（Mermaid）

```mermaid
flowchart TB
  subgraph boot [Host 启动]
    A[credentials-local 加载 .credentials.yaml]
    B[client-connection: BrowserAuth.create]
    C[deepseek-account-platform Service.init]
    D[llm-deepseek-account 注册 adapter]
    E[session-controller + ModelCatalogCache]
    A --> B
    A --> C
    C --> D
    D --> E
  end

  subgraph login [账号登录 OAuth]
    F[startSignIn / PKCE]
    G[auth_exchange 得 token]
    H["session.commit(grant) → KEY=deepseek-account-platform/default"]
    I["emit credentials/record-updated"]
    F --> G --> H --> I
  end

  subgraph catalog [模型目录]
    J[getState → credential-stored]
    K["resolveToken(baseURL)"]
    L["discoverModels → connection.models 配置表"]
    M["buildModelCatalog → listModels(deepseek-account)"]
    N["@Remote modelCatalog"]
    J --> K --> L --> M --> N
  end

  subgraph ui [浏览器]
    O[account/watch]
    P["initializeDefaultModel (登录成功时)"]
    Q["ModelCatalogDirectory.refresh on credentials/record-updated"]
    R["ModelsSettingsStore.load → 隐藏/显示账号行"]
    N --> Q
    N --> R
    H --> I --> Q
    O --> P
  end

  boot --> login
  login --> catalog
  catalog --> ui
```

---

## 3. 凭证：两类存储、三个关键 record

持久化文件：`$DSH_HOME/.credentials.yaml`（Desktop 默认 `%AppData%\@deepseek-ai\dsh-electron\dsh`）。实现：`packages/credentials/credentials-local`。

| 键 | 用途 | 与「账号模型」关系 |
|----|------|-------------------|
| `client-connection/browser-session` | Web/Electron 壳访问 Host `/api` 的签名密钥 grant | **不**承载 DeepSeek 平台 token；格式错误会导致 **整个 Connection 插件加载失败**（`browser-auth.ts` `storedSecret` / `initializeSecret`） |
| `deepseek-account-platform/default` | 平台 OAuth token + `issuer` | **账号登录的唯一持久化依据**；`getState()` 无此 record → `signed-out`（`deepseek-account-platform/src/index.ts` `getState`） |
| `deepseek-account-platform/device` | 设备 UUID | 登录 exchange 必需；与模型列表无直接关系 |
| `refs/*` | API Key 引用（如 `DEEPSEEK_API_KEY`） | 供 **api-key provider** 使用；`hasProviderApiKey` 读的是 settings 里各 provider 的 `apiKeyEnv`，不是「有没有 refs 段」本身（但 settings 指向的 ref 须在 store 里 `configured`） |

**Grant 版本字段**：读盘时 `credentials-local` 的 `normalizeGrantPayload` 将 YAML 字符串 `"1"` 规范为数字 `1`。`deepseek-account-platform` 的 zod `grantVersion` 在解析时同样接受字符串 `1`。`browser-auth` 的 `storedSecretVersion` 对 browser-session grant 做同等宽松。未合入这些修复的旧包仍可能因 `version: "1"` 启动失败。

**登录提交**：OAuth 成功后 `session.commit({ kind: 'grant', payload: { version: 1, token, issuer: this.origin } })`（`deepseek-account-platform` 约 606 行）。失败抛 `PlatformAuthError('storage')`，**不会**留下半拉子 grant。

**init 时 issuer 清理**：若磁盘 grant 的 `issuer` 与当前配置的 `platformOrigin` 不一致，init 会 `deleteRecord(KEY)`（约 172–180 行），表现为退登。

---

## 4. 账号状态 vs 模型 token

- **API 面**：`DeepSeekAccount` 服务定义在 `packages/credentials/deepseek-account`；平台实现 `deepseek-account-platform` 提供 `getState`、`startSignIn`、`resolveToken` 等。
- **`credential-stored` 判定**：`readRecord(KEY)` 存在且 grant 通过 `grant.safeParse`（约 183–190 行）。不调用平台 API。
- **`resolveToken(url)`**（约 390–405 行）：仅当 `url` 的 origin 等于配置的 `inferenceOrigin`（默认 `https://api.deepseek.com`）且 grant 合法、非 mock、issuer 规则通过时返回 token；否则 `undefined`。
- **与 browser-session 无关**：账号 token **不会**写入 `refs`；此前对话中「登录后直接的 apikey」在架构上 **不存在**——账号路由用 `x-dsh-auth-token`（`llm-deepseek-account` `resolveAuth`）。

---

## 5. LLM：`deepseek-account` 如何进入 catalog

1. **注册**：`packages/bundle/base/cordis.patch.yml` 挂载 `llm-deepseek-account` 与 `deepseek-account-platform`（均非 disabled）。
2. **Adapter**：`registerDeepSeekProvider` → `DeepSeekAdapter.listModels` 调用插件注入的 `discoverModels`（`packages/llm/llm-deepseek/src/adapter.ts` 34–36 行）。
3. **发现逻辑**（`packages/llm/llm-deepseek-account/src/index.ts` 44–51 行）：
   - 先 `resolveAuth` → 内部 `account.resolveToken(connection.baseURL)`；
   - 若抛 `LlmError` 且 `code === 'ACCOUNT_SIGN_IN_REQUIRED'` → 返回 **`[]`**（不抛到 catalog 层）；
   - 否则将 **`connection.models`（配置中的静态模型表）** 映射为 `LlmModelInfo`。
4. **重要**：账号模型列表 **不是** 登录后即时调平台 `/models` 拉取；来自 `llm-deepseek-account` / `llm-deepseek` 配置里的 `models`（默认见 `llm-deepseek` `DEFAULT_MODELS`）。登录只解决 **鉴权门闩**，不解决「列表从哪来」——列表缺省时查 settings / cordis.patch，而非查账号接口。
5. **聚合**：`session-controller` `buildModelCatalog` 对每个 `ctx.llm.listProviders()` 调 `listModels`，丢弃 `models.length === 0` 的 group（`catalog.ts` 64–65 行）。失败 provider 进入 `failures` 数组。

**缓存**：Host `ModelCatalogCache`（TTL 3s + `llm/adapters-updated` / default 变更失效）。账号 grant 提交 **不** 自动发 `llm/adapters-updated`；客户端靠 `credentials/record-updated` 触发重新 `modelCatalog()`。

---

## 6. 默认模型：`initializeDefaultModel`

触发（`packages/client/ui-settings-account/src/client/index.ts`）：

1. **新登录成功**：`credential-stored` 且 `attempt.phase === 'succeeded'`，且上一帧 attempt 尚未成功。
2. **冷启动已登录**：首次 `credential-stored` 且 `attempt === null`（磁盘 grant 恢复，无本次登录尝试）。

两种情形各调用一次 `session.initializeDefaultModel()`（退登后重置门闩）。

Host 实现（`packages/api/session-controller/src/index.ts`）：取 catalog 中 `deepseek-account` 第一个可用模型并 `agentDefaultModel.saveSelection()`。**Cetus 2.0.3-B 起不再**因 `hasProviderApiKey` 跳过——即使 `DEEPSEEK_API_KEY` / `CSU_API_KEY` 已配置也会写入账号默认。

说明：改的是**部署默认**与新建会话的初始路由；**已有会话**里已保存的模型选择不会被此方法改写。仍须存在 `deepseek-account-platform/default` grant，否则 catalog 无账号模型、初始化会 `session/provider-models-unavailable`。

---

## 7. 浏览器 UI 如何决定「显不显示账号行」

| 表面 | 逻辑 | 源码 |
|------|------|------|
| 设置 → 模型 | `ModelsSettingsStore.load`：若存在账号 provider 行，调 `session.modelCatalog()`；仅当 `groups` 含 `id === 'deepseek-account'` 且 `models.length > 0` 时 `accountAvailable`，否则 **过滤掉整行** | `ui-settings-models/.../store.ts` 303–311、329 行 |
| 合成器模型菜单 | 共享 `ModelCatalogDirectory`；监听 `credentials/record-updated` → `refresh()` | `ui-model-selection/.../service.ts` 54–56 行 |
| 账号设置页 | `credential-stored` / `signed-out` 来自 `account/watch`，与 catalog 独立 | `ui-settings-account` |

**刷新合并**：Models 页在 `status === 'idle'` 时忽略后台 `refresh()`（未打开过则不读）；登录后若用户未打开过模型页，首次打开会 `load()` 拉最新 catalog。

---

## 8. 分层排障清单（建议顺序）

1. **Host 是否存活**：桌面日志 / 开发者工具网络：`/api` 是否 401/连接失败。搜 `client-connection`、`browser-session`、`unsupported format`。
2. **凭证文件结构**（勿把内容贴到公开渠道）：
   - `records.deepseek-account-platform/default` 是否存在、`kind: grant`、`payload.version` 为 1 或 `"1"`（修复后二者皆可）、`issuer` 是否为当前环境平台源。
   - 勿与 `refs` 混淆：refs 不能代替 grant。
3. **账号状态 RPC**：设置 → 账号是否为已登录；若 UI 已登录但无 grant，查登录是否在 `committing` 阶段失败（storage）。
4. **Catalog RPC**（未验证：需 DevTools 或 SDK）：`session.modelCatalog()` 的 `groups` 是否含 `deepseek-account`；`failures` 是否含该 id 及 message。
5. **默认未切换**：若 catalog 正常但默认仍为 CSU/官方，对照 §6；非 bug。
6. **产物版本**：安装包是否 ≥ `2.0.3-prelease-2026-11-26-A` 且含凭证兼容；链路矩阵见 [2026-11-26-v2.0.3-chain-compatibility.zh.md](./2026-11-26-v2.0.3-chain-compatibility.zh.md)；`docs/UPSTREAM.alignment.json` `localBackportsThisRound` 记录 backport。

**聚焦单测（本地回归）**：

```sh
pnpm exec vitest run packages/client/connection/tests/browser-auth.host.spec.ts
pnpm exec vitest run packages/credentials/credentials-local/tests/records.spec.ts
pnpm exec vitest run packages/credentials/deepseek-account-platform/tests/account-envelope.spec.ts
pnpm exec vitest run packages/api/session-controller/tests/session-models.host.spec.ts -t "account login"
```

---

## 9. 后续可调整位点（Cetus 维护者）

| 目标 | 调整位置 | 副作用 |
|------|----------|--------|
| 登录后强制默认账号模型（即使已有 API Key） | `session-controller` `initializeDefaultModel`：去掉或收紧 `hasProviderApiKey` 早退；同步改 `session-models.host.spec.ts` 与 `packages/client/ui-settings-account/README.md` | 覆盖用户原默认路由；与上游 Harness 行为分叉 |
| 账号可见模型 ID/名称 | `llm-deepseek-account` 插件 Config / profile `cordis.patch.yml` 的 `models` | 不调用平台 discovery；改配置即改目录 |
| 平台 / 推理环境 | `deepseek-account-platform`：`platformOrigin`、`inferenceOrigin`、`allowLoopbackHttp` | issuer 不匹配会删 grant；`resolveToken` 与 baseURL origin 必须一致 |
| 登录后 catalog 不刷新 | 可考虑 Host 在 grant commit 后 `emit llm/adapters-updated`（当前无）；或客户端扩大监听（已有 `credentials/record-updated`） | 改事件语义需测全 UI |
| 启动兼容旧凭证 YAML | 保持 `credentials-local` + `browser-auth` + `grantVersion` 预处理 | 上游合并时需反复 cherry-pick（见 UPSTREAM alignment） |
| CSU 与账号并存产品策略 | 文档化默认路由：profile 里 `agent-default-model` vs 用户登录流 | 与 [2026-10-23 模型接入审查](./2026-10-23-model-access-review.md) 的 CSU 红线分开讨论 |

---

## 10. 相关包 README（权威契约）

- `packages/credentials/deepseek-account-platform/README.md` — OAuth、grant、`resolveToken`
- `packages/credentials/credentials-local/README.md` — `.credentials.yaml` 语法与 `record-updated`
- `packages/llm/llm-deepseek-account` — 账号 adapter（目录内无独立 README 时以 `src/index.ts` 为准）
- `packages/api/session-controller/README.md` — `modelCatalog`、`initializeDefaultModel`
- `packages/client/ui-settings-models/README.md` — 账号行显示条件
- `packages/client/ui-model-selection/README.md` — catalog 失效与刷新

---

## 11. 修订记录

| 日期 | 说明 |
|------|------|
| 2026-11-26 | 首版：静态链路 + 本机凭证结构验证；实机 OAuth 复测待补 |