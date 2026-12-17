# 安全边界内的上游回移（2026-12-16）

本轮目标是在不覆盖 CetusPrism 自有实现的前提下，回移当前上游中可独立验证的修复。评审基线为本地 `v2.0.1` 的 `a18eca33f51ef68420b927e8d58f9147490131ba`，目标为通过本机代理拉取的 `official/master` `d87fa15ef2c744cab21b4684eb7bd3d882c36a39`。两者没有可用的 Git merge base，因此不执行整树合并，也不把上游版本号、profile 或 Session 数据格式写入产品。

## 保护范围

- 账号目录、默认模型路由、Desktop 壳与打包链保持本地实现。
- Pi 与 ZCode 的官方运行时适配继续通过 Cetus 的模型、工具授权与 Session 日志运行，不接回 DSH 主循环。
- 无限 token 人设及其快照、HLN UI 和 IDE 自有改动不被上游文件覆盖。
- 构建、依赖和评审工作树位于 `E:/dependency-cache` 或 Codex worktree 目录，不在仓库内复制依赖。

## 筛选与回移

对基线到上游目标的非合并修复提交先检查全部路径是否存在，再对完整补丁执行 `git apply --check`。候选还必须反向检查，以排除已经落地的修复。最终仅人工回移以下独立改动，并保留本地 API 与注释风格。

| 上游提交 | 本地回移内容 |
| --- | --- |
| `7d2d22aaf96bb54754209e46579de1735febdf66` | 文件类型表改用 `Map`，避免 `constructor` 等名称命中对象原型。 |
| `92b23cb7924ad41481f39edf192f261394dd9821` | 输入框命令 token 边界拆分后清除溢出节点样式，避免 Lexical 合并循环与光标异常。 |
| `407d7a1475818c84840c3373bd808b6e421e8774` | 图片浮层避让 Windows 顶栏，关闭按钮下移。 |
| `3acbd088679ede8822eafadb557081e4a5fa0cd9` | 右栏首次展开时，让新挂载的停靠项从收起状态开始滑动。 |
| `bf75167423614d1e1b6532d05a0b3db19890081a` | 窄标题栏裁剪并淡化溢出的操作，不遮挡工具控件。 |
| `2401aac8f90f7982ae208cbe8f69413686de2ead` | Host 重新列出已移除的 Session 时，清除本地 removed 标记。 |
| `a8ea5fcf815132159527e835d1facb3642b6ab7c` | 启动外部应用时移除继承的 `ELECTRON_RUN_AS_NODE`，避免 Electron 应用进入 Node 模式。 |
| `c72582e587f7b98756a3cd2dc0faa5512cd5de7d` | PDF 文本层完成排版后整体挂载，保留文档作用域样式。 |
| `dbb150ff0e589ec5b34a261c201a853affe71a29` | 空闲期限即使遇到不响应取消的读取也按时拒绝；适配器不再等待被放弃的异步生成器排空。 |

其余通过补丁检查的提交没有自动应用。Session 存储切分、Typert、profile、依赖锁文件、macOS CUA 和全套 UI 栈仍需要各自独立评审；本轮不声称完成上游 0.3 全量融合。

## 验证

- 文件类型、输入场景、PDF 与外部应用启动：4 个测试文件，132 个测试通过。
- Session 生命周期与右栏呈现：3 个测试文件，189 个测试通过。
- 超时、传输重试与 pi-ai：19 个测试文件，465 个测试通过；新增回归后，相关 3 个文件 138 个测试通过。
- `tsc -b configs/tsconfig.client.json packages/api/session-controller/tsconfig.json packages/host/open-in-app/tsconfig.json` 通过。
- `tsc -b` 对 `timeout`、`llm-deepseek`、`llm-pi-ai`、`llm-retry` 通过。
- 改动文件的 oxlint 通过；`packages/host/open-in-app/src/resolver.ts:287` 保留原有的未使用 disable 警告。
- open-in-app、ui-sidebar-right 与 session-controller 三组中英文 README 配对一致。
- 重建 `ui-primitives` 客户端产物与 Web 页面后，`DSH_SNAPSHOT=replay pnpm exec vitest run --config configs/vitest.web.config.ts apps/web/tests/markdown-images.e2e.ts` 的 2 个测试通过，包含图片浮层避让 Windows 顶栏的浏览器断言。
- 该浏览器测试原先在 Windows 上把请求路径与 `path.join()` 的结果直接比较；实际 Markdown 地址混用盘符反斜杠和正斜杠，且相对图片请求保留 `\\.` 前缀。测试改为按客户端实际地址断言，产品图片加载逻辑未改动。快照同步已有 `DSH` 按钮。

评审证据位于 `E:/dependency-cache/cetusprism/safe-integration-clean.json` 与 `safe-integration-remaining.json`。隔离上游工作树为 `C:/Users/19635/.codex/worktrees/cetusprism-safe-integration/repo`，干净 Cetus 基线工作树为 `E:/dependency-cache/cetusprism/safe-integration-base`。

## 2026-12-17 安装前复核

通过 `http://127.0.0.1:7890` 重新拉取并查询 GitHub API，确认官方 master 为 `d87fa15ef2c744cab21b4684eb7bd3d882c36a39`，`dsh-v0.3.0-rc.3` 为 `181d6850adc0aee018af2e4d66def7f42f23e3be`，fork 的 `main` 为 `47c02715ac948018d20f804c71e6396bae186cc7`，`v2.0.1` 为本地基线 `a18eca33f51ef68420b927e8d58f9147490131ba`。本地陈旧的 `refs/remotes/upstream/master` 不代表 GitHub master 的当前顺序，版本判断以远端 API 为准。

`dsh-v0.3.0-rc.2` 到 `rc.3` 的增量主要是 CUA 输入释放、AppCast、新的阻塞问题期限协议和 Computer Use 默认开关。CetusPrism 没有对应的新 Host 期限协议与 AppCast 实现，不能只复制其客户端或测试；这些增量保持暂缓。rc.3 之后 master 的修复继续按独立补丁筛选，不把整棵上游树覆盖到 fork。

安装前已将 `D:/Cetus/dshconfig` 完整备份到 `E:/dependency-cache/cetusprism/backups/20261217-010448-dshconfig`，并备份 `%APPDATA%/CetusPrism/dsh-home.json`。安装目录仍为 `D:/Cetus/CetusPrism`，自定义 home 仍为 `D:/Cetus/dshconfig`；安装与验收不修改用户 profile、Session、凭据或默认模型配置。

本轮产品版本为 `2.2.0-prelease-2026-12-17-A`，构建与依赖缓存继续放在 `E:/dependency-cache`。验收只使用 CSU 的 `DeepSeek` 模型，不选择 GLM、Qwen、OpenCode 或其他 provider。

## 安装与已安装版本验收

`pnpm run dist:win` 最终退出码为 0，唯一安装包为 `E:/dependency-cache/cetusprism/dist/CetusPrism-v2.2.0-prelease-2026-12-17-A-setup.exe`，大小 203,691,008 字节，SHA256 为 `D6D16C860A56FC3AC483BE565E304DB5F5E79BB28FF204122E81A8911A634C27`。安装目录为 `D:/Cetus/CetusPrism`，注册表显示名称 `CetusPrism 2.2.0-prelease-2026-12-17-A`，卸载入口为 `D:/Cetus/CetusPrism/Uninstall CetusPrism.exe /currentuser`。

安装前发现 ZCode 缓存包的 `link:` 依赖不能进入 pnpm 离线包，锁文件缺少对应记录；改为缓存目录内的 `file:` 相对依赖后重新安装。安装前 smoke 又发现 `agent-preset-registry` 的新共享 chunk 未列入发布文件，导致 Session Controller 无法导入；将该 chunk 与 `invariant.js` 纳入包文件后重新打包。安装产物中的 Session Controller、Agent Preset Registry、ZCode Core 与 Pi Core 均可导入，启动日志没有 `Failed to load plugins` 或 `did not activate`。

已安装 Host 使用 `D:/Cetus/dshconfig` 启动。安装前后 `%APPDATA%/CetusPrism/dsh-home.json` 的 SHA256 均为 `CD6EBFD59CA0A2BB9FABC2B6E20B1EF5DB0B90E7B33806F6733AF56DC190F79D`，仍指向 `D:/Cetus/dshconfig`。验收前后 profile 文件 1117 个、Session 196 个、storage 202 个、attachment 1758 个，默认模型仍为 `csu/DeepSeek`；没有修改 profile、凭据或默认模型。备份位于 `E:/dependency-cache/cetusprism/backups/20261217-010448-dshconfig`。

- Registry、IDE 与 Agent Preset 相关测试：40 个文件，431 个测试通过。
- Pi 与 ZCode Core 驱动测试：2 个文件，8 个测试通过；MCP Client 类型修复后，9 个文件，128 个测试通过。
- 安装目录中的 DSH、Pi、ZCode 后端目录均为 `ready`，三者均通过 `csu/DeepSeek` 的真实对话验收，并分别通过 Cetus `read` 工具读取 `package.json`。真实响应均记录在各自 Session 中。
- ZCode 验收会话在 Host 重启后仍保留两轮对话、一次工具调用和三次模型响应，确认持久化恢复。
- IDE 在独立验收目录中打开文本、Markdown、PNG、PDF、WAV 与 WebM；编辑后插入符位于内容末尾且处于编辑器矩形内，媒体均生成可加载的 Blob URL，音频时长为 0.25 秒、视频为 320×180、时长 2 秒。验收目录为 `E:/dependency-cache/cetusprism/ide-media-acceptance`，不写入用户工作区。
- 浏览器控制台与页面异常均为空；验收结束后已启动安装版 `D:/Cetus/CetusPrism/CetusPrism.exe`。

浏览器验收使用本机 Edge。测试夹具中的 MPEG-4/MP4 不受当前 Chromium 媒体栈支持，检查其 `error.code === 4`；改用 Edge 支持的 VP9/WebM 后通过。这是验收夹具的编码限制，没有改动产品查看器或转码逻辑。MP4 容器是否在 Chromium 中播放取决于安装环境提供的专有编解码器。

证据日志位于 `E:/dependency-cache/cetusprism/backups/installed-model-check.log`、`installed-ide-media-check.log`、`installed-persistence-check.mjs` 与安装日志 `20261217-010448-dshconfig-build.log`。上游整树 0.3 迁移仍未执行，rc.3 的 CUA 输入释放、AppCast 与阻塞期限协议继续暂缓。
