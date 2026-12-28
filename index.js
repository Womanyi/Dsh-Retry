/**
 * Dsh-Retry — Host 半。
 *
 * 三个互补的恢复层：
 *  1. `agent/request-finish`：接管模型请求的延迟重试（所有失败码），
 *     默认 5 次：5 / 10 / 15 / 20 / 25 秒，并写入 DSH 原生的 llm/retry 记录。
 *  2. `tools/execute`：包装工具体，对工具体抛出的异常按同一延迟表重试。
 *  3. `agent/error`：对没有经过请求层重试的意外回合失败，延迟后发送一条
 *     来源为 `dsh-retry` 的继续消息，让 Agent 从断点继续。
 *
 * 配置与纯逻辑在 lib/ 中，方便单独测试；本文件只负责 Cordis 接入。
 */

import Schema from '@deepseek-ai/schemastery'
import { DEFAULT_DELAYS_MS, MAX_DELAY_MS, MAX_RETRIES, resolveConfig } from './lib/config.js'
import { createRetryEngine } from './lib/engine.js'
import { installSettingsRoutes } from './lib/settings-routes.js'

export const name = 'dsh-retry'
/** 需要 DSH 的 webServer 来承载设置页读写路由。 */
export const inject = ['webServer']

export const Config = Schema.object({
  enabled: Schema.boolean().default(true)
    .description('启用 Dsh-Retry 自动重试 | Enable automatic retries.'),
  delaysMs: Schema.array(Schema.natural().max(MAX_DELAY_MS))
    .default([...DEFAULT_DELAYS_MS])
    .max(MAX_RETRIES)
    .description('每次重试前的等待毫秒数；数组长度即最大重试次数；每项为 0–3600000 的整数，最多 64 项；默认 [5000, 10000, 15000, 20000, 25000]；[] 表示不重试 | Delay in ms before each retry; array length is the max retry count; integers 0–3600000, up to 64 entries; default [5000, 10000, 15000, 20000, 25000]; [] disables retries.'),
  retryModelRequests: Schema.boolean().default(true)
    .description('模型请求以错误或非用户取消的中止结束时，在同一回合内延迟重试，覆盖所有失败码 | Retry failed model requests (all failure codes) in the same turn.'),
  retryTools: Schema.boolean().default(true)
    .description('工具调用抛出工具体异常时，按相同延迟表重试；默认开启，可能重复有副作用的工具操作，请用 disabledTools 排除 | Retry thrown tool exceptions with the same schedule; enabled by default and may repeat side effects; exclude tools with disabledTools.'),
  retryTurnErrors: Schema.boolean().default(true)
    .description('其他未预期的步骤/回合失败，延迟后发送继续消息恢复会话 | Continue after unexpected turn failures not already handled at the request layer.'),
  disabledTools: Schema.array(Schema.string()).default([])
    .description('不自动重试的工具名称；必须与工具定义 name 完全一致，写错不会报错也不会生效 | Tool names excluded from retries; must exactly match definition.name; unknown names are ignored silently.'),
})

/**
 * 安装自动重试引擎。
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} [rawConfig]
 */
export function apply(ctx, rawConfig = {}) {
  const config = resolveConfig(rawConfig)
  // 设置页路由必须始终注册：即使 enabled=false，也要能在设置里重新启用。
  installSettingsRoutes(ctx, config)
  const log = ctx.logger ?? {}
  if (!config.enabled) {
    log.info?.('[dsh-retry] 已在配置中关闭：不注册重试监听器，设置页仍可重新启用。')
    return
  }
  const engine = createRetryEngine(ctx, config)
  ctx.effect(() => () => engine.dispose(), 'dsh-retry: abort waits, clear timers, restore tools')
}
