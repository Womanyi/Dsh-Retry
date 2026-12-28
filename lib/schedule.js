/**
 * 重试延迟表与可取消等待。
 */

/**
 * 取第 attempt 次重试（从 1 开始）的延迟毫秒数；超出配置预算返回 undefined。
 * @param {readonly number[]} delaysMs
 * @param {number} attempt
 * @returns {number | undefined}
 */
export function delayForAttempt(delaysMs, attempt) {
  if (!Number.isInteger(attempt) || attempt < 1) return undefined
  return delaysMs[attempt - 1]
}

/**
 * 等待指定毫秒数；任一信号中止都会立即结束等待并返回 false。
 * 使用手动事件监听而不是 AbortSignal.any，兼容性更稳，也便于测试。
 * @param {number} delayMs
 * @param {(AbortSignal | undefined)[]} signals
 * @returns {Promise<boolean>} true=完整等待结束；false=被中止
 */
export function waitWithAbort(delayMs, ...signals) {
  const activeSignals = signals.filter(signal => signal !== undefined && signal !== null)
  if (activeSignals.some(signal => signal.aborted)) return Promise.resolve(false)
  return new Promise(resolve => {
    let settled = false
    let timer
    function finish(value) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      for (const signal of activeSignals) signal.removeEventListener('abort', onAbort)
      resolve(value)
    }
    function onAbort() {
      finish(false)
    }
    timer = setTimeout(() => finish(true), Math.max(0, delayMs))
    for (const signal of activeSignals) signal.addEventListener('abort', onAbort, { once: true })
  })
}
