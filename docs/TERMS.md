# Dsh-Retry 用户协议与免责声明

最后更新：2026-12-29

本文件是 Dsh-Retry 插件（下称“本插件”）的用户协议与免责声明，作者为 **ManYi（LuLu）**（邮箱 <womanyi2023@outlook.com>，GitHub <https://github.com/Womanyi>）。在安装、启用或使用本插件前，请完整阅读本文件。你安装、启用或使用本插件，即视为你已阅读、理解并同意本文件全部内容。如果你不同意，请不要安装或立即停用并卸载本插件。

## 一、服务内容

1. 本插件是给 DeepSeek Harness（DSH）用的第三方、非官方 Host 插件，按 [MIT 许可证](../LICENSE) 发布源代码。
2. 本插件在检测到模型请求失败、工具执行异常或意外回合失败时，按用户配置的延迟表自动重新发起请求、重试工具调用或发送续跑消息。默认延迟表是 5000、10000、15000、20000、25000 毫秒，即最多 5 次重试。
3. 自动重试不保证成功，也不保证失败在重试预算内被解决；达到预算后本插件会停止并把失败交还会话。

## 二、用户责任

1. 你应自行判断是否启用本插件，合理设置 `delaysMs`、重试类别和 `disabledTools`。
2. 每次模型请求重试都是新的模型调用，可能产生额外 token 消耗或费用。你应自行承担这些费用，并在需要时关闭本插件或缩短重试计划。
3. 工具重试会重新执行同一个工具调用；如果首次调用在失败前已经部分生效，重试可能造成重复写入、重复修改、重复发送、重复安装、重复删除等副作用。对任何非幂等或破坏性工具，你应主动将其加入 `disabledTools` 或关闭 `retryTools`。
4. 你应遵守所使用模型提供方、工具提供方、云服务商及适用法律法规的要求。本插件不提供、也不会绕过任何付费、配额、限流、身份验证或访问控制；重试失败请求不会使你有权获得额外配额或绕过计费。
5. 你应自行保护会话日志与本机环境。本插件会在会话日志中记录重试事件（失败码、错误消息、提供方等）与会话兜底消息，并在 Host 日志中写入带 `[dsh-retry]` 前缀的诊断信息。

## 三、数据与隐私

1. 本插件不收集遥测、不向作者或任何第三方服务器发送数据、不包含广告或跟踪。
2. 本插件只在 DSH 宿主进程内工作，通过 DSH 已有的事件、会话日志与工具执行机制完成重试；重发模型请求时，请求仍然发往你在 DSH 中配置的模型提供方，适用该提供方的隐私政策和服务条款。
3. 本插件的运行日志和会话重试记录可能包含错误消息片段、提供方名称、工具名称等信息，保存在你的本机，由你自行保管和管理。

## 四、免责声明

1. 本插件按“现状”（AS IS）提供，不附带任何明示或默示担保，包括但不限于适销性、特定用途适用性、不侵权、无中断、无错误或结果准确的担保。
2. 在适用法律允许的最大范围内，作者不对因使用或无法使用本插件造成的任何直接、间接、附带、特殊、惩罚性或结果性损失承担责任，包括但不限于额外模型费用、配额损失、数据丢失或损坏、业务中断、第三方工具副作用、利润损失或声誉损失。
3. 作者不对 DeepSeek Harness、模型提供方、工具提供方或第三方服务的可用性、准确性、行为或政策负责。本插件不是 DeepSeek / DSH 官方产品，与官方无隶属、赞助或背书关系。
4. 你理解并同意，自动重试可能在不可恢复的错误上反复尝试（例如密钥无效、余额不足、请求非法、内容被拒绝），从而增加等待时间和费用；是否启用及重试次数由你决定。

## 五、用户协议的其他条款

1. 你可以在 MIT 许可证允许的范围内使用、复制、修改和分发本插件；再分发时请保留许可证与版权声明。
2. 你可以随时停用或卸载本插件来终止使用。卸载后，你的 DSH profile 中由本插件产生的配置覆盖项如仍保留，需要你自行清理。
3. 通过设置页保存配置会把改动写入当前 DSH profile 的插件配置（`cordis.patch.yml`）并触发插件重新加载；配置只保存在本机。运行环境缺少 DSH `configEditor` 或 `webServer` 时，设置页可能无法读取或保存，这是运行环境的限制，不视为本插件违约。
4. 本文件内容可能随插件版本更新而修改；更新后的文件随项目发布，自发布之日起生效。继续使用新版本视为接受更新后的条款。
5. 本文件未尽事宜，适用你所在地的强制性法律规定；如本文件任何条款被认定无效或不可执行，不影响其余条款的效力。
6. 问题反馈可通过 GitHub Issues 或邮箱联系作者。请不要在公开 issue 中粘贴密钥、完整会话隐私或敏感日志。

---

## English summary

Dsh-Retry is an unofficial, third-party plugin for DeepSeek Harness, provided under the MIT License **as is**, without warranties of any kind. By installing or using it you agree that: (1) retries are not guaranteed to succeed; (2) each model retry may incur additional costs and each tool retry may repeat side effects, and you are responsible for configuring limits and excluding non-idempotent tools; (3) the plugin does not bypass quotas, billing, rate limits, authentication or access controls; (4) the plugin does not collect telemetry or send data to the author, while retry records and diagnostic logs may be stored locally and shared with your configured model providers under their own terms; and (5) to the maximum extent permitted by law, the author (ManYi / LuLu) is not liable for any direct or indirect loss arising from use of or inability to use the plugin. The Chinese text above is the authoritative version.
