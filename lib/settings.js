/**
 * 设置页共享的纯数据逻辑：版本信息、公开状态、修订号与保存请求解析。
 * 不依赖 Cordis / DOM，可在普通 Node 测试中直接调用。
 */

import { DEFAULT_CONFIG, MAX_DELAY_MS, MAX_RETRIES, resolveConfig } from './config.js'

/** 插件版本（与 package.json、client.js 同步维护）。 */
export const PLUGIN_VERSION = '1.1.1'

export const AUTHOR_NAME = 'ManYi（LuLu）'
export const AUTHOR_EMAIL = 'womanyi2023@outlook.com'
export const REPO_URL = 'https://github.com/Womanyi/Dsh-Retry'

/** 把规范化配置转成可 JSON 序列化的普通对象。 */
export function plainConfig(config) {
  return {
    enabled: config.enabled,
    delaysMs: [...config.delaysMs],
    retryModelRequests: config.retryModelRequests,
    retryTools: config.retryTools,
    retryTurnErrors: config.retryTurnErrors,
    disabledTools: [...config.disabledTools],
  }
}

/** 当前配置的稳定修订号；用于设置页的乐观并发保护。 */
export function revisionOf(config) {
  return JSON.stringify(plainConfig(config))
}

/** 返回给设置页的公开快照。 */
export function publicState(config) {
  const normalized = resolveConfig(plainConfig(config))
  return {
    version: PLUGIN_VERSION,
    author: AUTHOR_NAME,
    email: AUTHOR_EMAIL,
    repository: REPO_URL,
    config: plainConfig(normalized),
    defaults: plainConfig(resolveConfig(DEFAULT_CONFIG)),
    limits: { maxRetries: MAX_RETRIES, maxDelayMs: MAX_DELAY_MS },
    revision: revisionOf(normalized),
  }
}

/**
 * 解析设置页的保存请求；校验 baseRevision 与 config。
 * @param {unknown} body
 * @param {ReturnType<typeof resolveConfig>} currentConfig
 */
export function parseSaveRequest(body, currentConfig) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('请求体必须是 JSON 对象')
  }
  if (typeof body.baseRevision !== 'string' || body.baseRevision !== revisionOf(currentConfig)) {
    const error = new Error('配置已被其他窗口或手动编辑改动，已返回最新内容，请重新确认后再保存。')
    error.code = 'revision-mismatch'
    throw error
  }
  if (body.config === null || typeof body.config !== 'object' || Array.isArray(body.config)) {
    throw new Error('缺少 config 对象')
  }
  return resolveConfig(body.config)
}

/**
 * 生成写回 configEditor 的完整配置，保留原配置对象上的其他键。
 * @param {unknown} current 编辑器给出的当前原始配置
 * @param {ReturnType<typeof resolveConfig>} next 校验后的新配置
 */
export function configEditorPatch(current, next) {
  const base = current !== null && typeof current === 'object' && !Array.isArray(current) ? current : {}
  return {
    ...base,
    enabled: next.enabled,
    delaysMs: [...next.delaysMs],
    retryModelRequests: next.retryModelRequests,
    retryTools: next.retryTools,
    retryTurnErrors: next.retryTurnErrors,
    disabledTools: [...next.disabledTools],
  }
}
