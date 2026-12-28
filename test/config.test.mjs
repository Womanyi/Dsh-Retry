import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_CONFIG,
  DEFAULT_DELAYS_MS,
  MAX_DELAY_MS,
  MAX_RETRIES,
  resolveConfig,
} from '../lib/config.js'

test('默认配置：5 次重试，5/10/15/20/25 秒，三层都开启', () => {
  const config = resolveConfig({})
  assert.equal(config.enabled, true)
  assert.deepEqual(config.delaysMs, [5000, 10000, 15000, 20000, 25000])
  assert.deepEqual(config.delaysMs, [...DEFAULT_DELAYS_MS])
  assert.equal(config.retryModelRequests, true)
  assert.equal(config.retryTools, true)
  assert.equal(config.retryTurnErrors, true)
  assert.deepEqual(config.disabledTools, [])
  assert.equal(DEFAULT_CONFIG.enabled, true)
  assert.equal(Object.isFrozen(config), true)
  assert.equal(Object.isFrozen(config.delaysMs), true)
})

test('自定义配置保留数组顺序、允许空数组与零延迟', () => {
  const config = resolveConfig({
    enabled: false,
    delaysMs: [0, 1, 300],
    retryModelRequests: false,
    retryTools: false,
    retryTurnErrors: false,
    disabledTools: [' apply_patch ', 'apply_patch', 'write_file', ''],
  })
  assert.equal(config.enabled, false)
  assert.deepEqual(config.delaysMs, [0, 1, 300])
  assert.equal(config.retryModelRequests, false)
  assert.equal(config.retryTools, false)
  assert.equal(config.retryTurnErrors, false)
  assert.deepEqual(config.disabledTools, ['apply_patch', 'write_file'])
  assert.deepEqual(resolveConfig({ delaysMs: [] }).delaysMs, [])
})

test('非法配置会明确报错而不是静默回退', () => {
  assert.throws(() => resolveConfig('nope'), /config must be an object/)
  assert.throws(() => resolveConfig([]), /config must be an object/)
  assert.throws(() => resolveConfig({ mysterious: true }), /unknown key "mysterious"/)
  assert.throws(() => resolveConfig({ delaysMs: '5000' }), /must be an array/)
  assert.throws(() => resolveConfig({ delaysMs: [-1] }), /non-negative integer/)
  assert.throws(() => resolveConfig({ delaysMs: [1.5] }), /non-negative integer/)
  assert.throws(() => resolveConfig({ delaysMs: [Number.NaN] }), /non-negative integer/)
  assert.throws(() => resolveConfig({ delaysMs: [MAX_DELAY_MS + 1] }), /must not exceed/)
  assert.throws(() => resolveConfig({ delaysMs: Array(MAX_RETRIES + 1).fill(1) }), /at most 64 entries/)
  assert.throws(() => resolveConfig({ enabled: 'true' }), /must be a boolean/)
  assert.throws(() => resolveConfig({ retryTools: 1 }), /must be a boolean/)
  assert.throws(() => resolveConfig({ disabledTools: ['ok', 42] }), /array of tool-name strings/)
})
