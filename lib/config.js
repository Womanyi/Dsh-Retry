/**
 * Dsh-Retry 配置默认值与校验。
 * 不依赖 Cordis，可在普通 Node 测试中直接调用。
 */

/** 默认重试延迟（毫秒）：第 1～5 次分别在 5、10、15、20、25 秒后重试。 */
export const DEFAULT_DELAYS_MS = Object.freeze([5_000, 10_000, 15_000, 20_000, 25_000])

/** 单次延迟上限：1 小时。 */
export const MAX_DELAY_MS = 60 * 60 * 1_000

/** 延迟数组最多允许的条目数（即最大自动重试次数）。 */
export const MAX_RETRIES = 64

/** 默认配置。 */
export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  delaysMs: DEFAULT_DELAYS_MS,
  retryModelRequests: true,
  retryTools: true,
  retryTurnErrors: true,
  disabledTools: Object.freeze([]),
})

const KNOWN_KEYS = new Set([
  'enabled',
  'delaysMs',
  'retryModelRequests',
  'retryTools',
  'retryTurnErrors',
  'disabledTools',
])

function invalid(message) {
  return new Error(`dsh-retry: invalid config: ${message}`)
}

function readBoolean(raw, key) {
  const value = raw[key]
  if (value === undefined) return DEFAULT_CONFIG[key]
  if (typeof value !== 'boolean') throw invalid(`"${key}" must be a boolean`)
  return value
}

function readDelays(raw) {
  const value = raw.delaysMs
  if (value === undefined) return Object.freeze([...DEFAULT_DELAYS_MS])
  if (!Array.isArray(value)) throw invalid('"delaysMs" must be an array of non-negative integers (milliseconds)')
  if (value.length > MAX_RETRIES) throw invalid(`"delaysMs" may contain at most ${MAX_RETRIES} entries`)
  const delays = value.map((entry, index) => {
    if (typeof entry !== 'number' || !Number.isFinite(entry) || !Number.isInteger(entry) || entry < 0) {
      throw invalid(`"delaysMs[${index}]" must be a non-negative integer number of milliseconds`)
    }
    if (entry > MAX_DELAY_MS) {
      throw invalid(`"delaysMs[${index}]" must not exceed ${MAX_DELAY_MS} ms`)
    }
    return entry
  })
  return Object.freeze(delays)
}

function readDisabledTools(raw) {
  const value = raw.disabledTools
  if (value === undefined) return Object.freeze([])
  if (!Array.isArray(value) || value.some(entry => typeof entry !== 'string')) {
    throw invalid('"disabledTools" must be an array of tool-name strings')
  }
  return Object.freeze([...new Set(value.map(entry => entry.trim()).filter(entry => entry.length > 0))])
}

/**
 * 把用户配置规范化并冻结。非法值会抛出可读错误，让插件在加载时明确失败，
 * 而不是悄悄回退到默认值。
 * @param {unknown} raw 原始配置（来自 Cordis 行 config）
 * @returns {Readonly<{enabled: boolean, delaysMs: readonly number[], retryModelRequests: boolean, retryTools: boolean, retryTurnErrors: boolean, disabledTools: readonly string[]}>}
 */
export function resolveConfig(raw) {
  if (raw === undefined || raw === null) raw = {}
  if (typeof raw !== 'object' || Array.isArray(raw)) throw invalid('config must be an object')
  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key)) throw invalid(`unknown key "${key}"`)
  }
  return Object.freeze({
    enabled: readBoolean(raw, 'enabled'),
    delaysMs: readDelays(raw),
    retryModelRequests: readBoolean(raw, 'retryModelRequests'),
    retryTools: readBoolean(raw, 'retryTools'),
    retryTurnErrors: readBoolean(raw, 'retryTurnErrors'),
    disabledTools: readDisabledTools(raw),
  })
}
