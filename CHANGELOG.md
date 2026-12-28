# Changelog

本项目遵循“每次更新都更新更新日志”的约定。版本号采用 SemVer。

## 1.1.1 — 2026-12-29

### 新增

- **设置菜单页面**：新增 `client.js`（Web Client 半，手写 CJS 浏览器模块、无 JSX/无构建），通过 `settings.section` 槽注册「Dsh-Retry 自动重试」设置页（id `dsh-retry`，order 26，位于「系统提示词」之后）。
- 设置页可配置：总开关 `enabled`；模型请求失败、工具执行异常、意外回合失败三个重试范围开关；`delaysMs` 延迟计划（实时解析为「第 N 次 · 秒数」标签与总等待时间，支持「恢复默认延迟」）；`disabledTools` 排除工具列表；以及「保存并应用」「还原修改」「填入默认值」「重新读取」按钮。页面包含风险提示与作者/版本/用户协议摘要。
- 新增 Host 设置路由 `GET /dsh-retry/state` 与 `POST /dsh-retry/state`（由 DSH `webServer` 承载）：读取公开状态与修订号；保存时严格校验配置与 `baseRevision`，冲突返回 409 和最新快照，再通过 DSH `configEditor` 写回当前 profile 的 `cordis.patch.yml` 中 `dsh-retry` 行并重新加载插件。
- 新增 `lib/settings.js`（公开状态、修订号、保存请求解析、configEditor 补丁）与 `lib/settings-routes.js`；`index.js` 声明 `inject = ['webServer']`，并始终安装设置路由（`enabled:false` 时仍可打开设置页重新启用）。
- `package.json` 导出 `./client`，`files` 加入 `client.js`，`dsh.client` 声明 `platform: web`、`immediately: true`。
- 设置页增加 5 项单元测试（`test/settings.test.mjs`），单元测试合计 16 项全部通过。

### 真实界面验证（DSH 0.4.0-rc.1 Desktop）

- 设置导航实际显示「Dsh-Retry 自动重试」；打开后正常读取并渲染当前配置：默认延迟 `5000, 10000, 15000, 20000, 25000`、5 个延迟标签与「共 5 次重试，等待总计 75 秒」，所有开关与输入框显示正常。
- 将延迟输入改为 `1000, 2000`，页面实时显示「共 2 次重试，等待总计 3 秒」；点击「保存并应用」后显示「已保存并应用。」且「配置与当前生效值一致」，profile 的 `cordis.patch.yml` 中 `dsh-retry` 行写入了 `delaysMs: [1000, 2000]`，Host 日志显示插件重新加载并重新注册路由。
- 点击「填入默认值」→「保存并应用」后恢复默认延迟并保存成功，profile 中 `dsh-retry` 的配置恢复为默认 5 项延迟，所有开关为开启、「不重试的工具」为空。
- 对话界面实际显示本插件模型重试的 `llm/retry` 为「已重试模型请求（1/5）· 5s」。
- 说明：本机验证期间因 Host 模块缓存复用了旧安装路径，已使用新的本地安装路径加载并验证 1.1.1；从 `.tgz` 全新安装或重启 DSH 后不存在该缓存现象。

### 改进与修复

- 修正设置页在总开关关闭时无法重新启用的设计：路由注册不再依赖 `enabled`。
- `enabled`、`disabledTools` 等配置字段的说明与设置页提示保持一致；隐私/协议说明补充配置写回本机 profile。

## 1.0.1 — 2026-12-29

### 改进（文档与配置说明，运行时逻辑不变）

- 中英文插件描述补充费用与工具副作用警告；`retryTools`、`disabledTools` 的配置说明也写明风险与匹配规则。
- `Config` 各字段说明改为中英双语，`delaysMs` 说明补齐 0–3600000 整数、最多 64 项与 `[]` 关闭的约束（与 README、校验逻辑一致）。
- README 开头新增“先看这三件事”：永久性错误也会重试满、工具重试默认开启且可能重复副作用、完全关闭方法与“`delaysMs: []` 不会回退到内置 `dsh-llm-retry`”的说明。
- 统一 `disabledTools` 示例为真实工具名 `["apply_patch", "write", "edit"]`，并说明按 `definition.name` 精确匹配、写错静默无效。
- README 明确：加载期非法配置报英文 `dsh-retry: invalid config: ...`；重试记录可在会话日志/Host 日志查看，聊天界面渲染未做视觉验证；插件页与配置表单的实际界面渲染未做浏览器验证。
- README 补充重试计数为当前 Host 进程内存态，Host 重启或插件重载后从 0 计数（请求层与回合兜底均如此）。
- 重新打包发布资产为 `Dsh-Retry-1.0.1.7z`、`dsh-retry-1.0.1.tgz`、`SHA256SUMS.txt`；`1.0.0` 的真实 Host 端到端验证结论继续适用（运行逻辑未改）。

## 1.0.0 — 2026-12-29

### 新增

- 首个公开版本，面向 DeepSeek Harness `^0.4.0-rc.1`（在 `0.4.0-rc.1` Desktop 上制作）。
- **模型请求重试**：通过 `agent/request-finish` 接管模型请求失败恢复，覆盖所有失败码与非用户取消的提供方中止；默认 5 次重试，延迟分别为 5、10、15、20、25 秒，按配置顺序执行。
- 重试记录使用 DSH 原生 `llm/retry` 与 `llm/retry-started` 会话事件，可在会话日志中看到次数、最大次数、延迟与提供方。
- 保留内置上下文压缩（`CONTEXT_WINDOW_EXCEEDED`）与图片卸载（`IMAGE_OFFLOAD_REQUIRED`）的优先修复；它们接管时不消耗本插件预算。
- 预算耗尽后交还失败，不连锁触发内置 `dsh-llm-retry` 追加次数。
- **工具异常重试**：包装工具定义的 `execute`，按同一延迟表重试工具体抛出的异常；跳过 `INVALID_ARGS` 参数校验失败、用户取消、已中止的工具超时信号和冻结定义；支持 `disabledTools`。
- **回合兜底续跑**：`agent/error` 捕获请求层未处理的意外失败，延迟后通过 `agent.followup()` 发送来源 `dsh-retry` 的继续消息；与请求层已耗尽预算的失败去重，连续失败共享预算，在成功回合结束或用户新消息后重置。
- 配置项：`enabled`、`delaysMs`、`retryModelRequests`、`retryTools`、`retryTurnErrors`、`disabledTools`，带 Schemastery 表单 schema 与加载时严格校验。
- 完整生命周期清理：插件卸载时中止等待、清除计时器并恢复被包装的工具定义。
- 中文/英文插件元数据（标题、描述）、自绘 SVG 图标。
- 文档：中文 README（安装、配置、行为细节、边界、隐私、费用与副作用说明）、用户协议与免责声明、MIT 许可证、本更新日志。
- 单元测试：11 项全部通过（配置校验；模型请求延迟顺序、预算耗尽、成功放行、取消/卸载；内置恢复码委派；工具异常重试、排除与取消；回合兜底延迟、预算、成功重置与用户新消息取消计时）。
- 真实 Host 端到端验证（DSH `0.4.0-rc.1` Desktop，临时自测插件注册一个模拟失败一次的模型适配器、工具和一次准备阶段失败的适配器，测完已移除）：
  - 模型请求：首败后实际约 5.2 秒重试并成功（2 次尝试），会话内出现带 `policyKey: dsh-retry:[5000,10000,15000,20000,25000]`、`retry: 1`、`maxRetries: 5`、`delayMs: 5000` 的 `llm/retry` 与 `llm/retry-started`，最终回合 `completed`、回复 `OK`。
  - 工具异常：首败后实际约 5.0 秒自动重试成功（2 次尝试），最终工具结果 `isError: false`。
  - 回合兜底：`prepareCall` 首次失败产生 `agent/error` 后约 5.3 秒自动发送 `source.kind = dsh-retry` 的继续消息，下一回合 `completed` 并回复 `OK`。
  - 安装验证：`plugin_manager install_bundle` 返回 `application: applied`，`cordis_inspect` 显示 `include:dsh-retry` 的 Config 为 `schema`。
  - 原始自测记录保存在 [`docs/verification-0.4.0-rc.1.json`](docs/verification-0.4.0-rc.1.json)。

### 已知限制

- 仅接管经过 DSH AgentLoop 的会话模型请求；直接调用 `ctx.llm.stream()` 的辅助调用不经过本插件的请求入口。
- 工具被 DSH 硬超时（共享截止信号中止）后不会重新计时重试。
- 工具重试不判断幂等性；有副作用的工具请加入 `disabledTools`。
- 回合兜底的继续消息对模型可见，会增加输入 token；兜底失败计数仅保存在当前 Host 进程内，Host 重启后重新计数。
- 如果失败发生在当前用户输入首次写入会话日志之前，模型中可见的历史可能不包含这条未提交输入（DSH inbox 行为）；续跑仍会执行，但无法恢复未写入日志的提示内容。
