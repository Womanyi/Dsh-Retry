import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolveConfig, MAX_RETRIES, MAX_DELAY_MS } from '../lib/config.js'
import {
  AUTHOR_EMAIL,
  AUTHOR_NAME,
  PLUGIN_VERSION,
  configEditorPatch,
  parseSaveRequest,
  plainConfig,
  publicState,
  revisionOf,
} from '../lib/settings.js'

const root = new URL('../', import.meta.url)

test('版本号在 package.json、settings.js 与 client.js 中保持同步', async () => {
  const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  const client = await readFile(new URL('client.js', root), 'utf8')
  assert.equal(pkg.version, PLUGIN_VERSION)
  assert.match(client, new RegExp(`const VERSION = '${PLUGIN_VERSION.replaceAll('.', '\\.')}'`))
  assert.equal(pkg.exports['./client'], './client.js')
  assert.ok(pkg.files.includes('client.js'))
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(AUTHOR_NAME, 'ManYi（LuLu）')
  assert.equal(AUTHOR_EMAIL, 'womanyi2023@outlook.com')
  assert.ok(client.includes("id: '@manyi-lulu/dsh-retry'"))
  assert.ok(client.includes("name: 'settings.section'"))
  assert.ok(client.includes("id: 'dsh-retry'"))
  assert.ok(!client.includes('require(\'@deepseek-ai/'))
})

test('publicState 返回完整配置、默认值、限制与修订号', () => {
  const config = resolveConfig({ delaysMs: [1000, 2000], disabledTools: ['write'] })
  const state = publicState(config)
  assert.equal(state.version, PLUGIN_VERSION)
  assert.equal(state.author, AUTHOR_NAME)
  assert.equal(state.email, AUTHOR_EMAIL)
  assert.equal(state.repository, 'https://github.com/Womanyi/Dsh-Retry')
  assert.deepEqual(state.config, {
    enabled: true,
    delaysMs: [1000, 2000],
    retryModelRequests: true,
    retryTools: true,
    retryTurnErrors: true,
    disabledTools: ['write'],
  })
  assert.deepEqual(state.defaults.delaysMs, [5000, 10000, 15000, 20000, 25000])
  assert.equal(state.defaults.retryTools, true)
  assert.deepEqual(state.limits, { maxRetries: MAX_RETRIES, maxDelayMs: MAX_DELAY_MS })
  assert.equal(state.revision, revisionOf(config))
  // 冻结配置转成普通数组，便于 JSON 往返。
  assert.deepEqual(JSON.parse(JSON.stringify(state)).config.delaysMs, [1000, 2000])
})

test('revisionOf 对不同配置稳定区分', () => {
  const a = resolveConfig({ delaysMs: [1000, 2000] })
  const b = resolveConfig({ delaysMs: [1000, 3000] })
  const c = resolveConfig({ delaysMs: [1000, 2000], disabledTools: ['write'] })
  assert.equal(revisionOf(a), revisionOf(resolveConfig({ delaysMs: [1000, 2000] })))
  assert.notEqual(revisionOf(a), revisionOf(b))
  assert.notEqual(revisionOf(a), revisionOf(c))
  assert.deepEqual(plainConfig(a).delaysMs, [1000, 2000])
})

test('parseSaveRequest 校验 baseRevision 与配置内容', () => {
  const current = resolveConfig({})
  const baseRevision = revisionOf(current)
  const next = parseSaveRequest({
    baseRevision,
    config: {
      enabled: false,
      delaysMs: [0, 250, 1500],
      retryModelRequests: false,
      retryTools: false,
      retryTurnErrors: false,
      disabledTools: ['apply_patch', 'write'],
    },
  }, current)
  assert.equal(next.enabled, false)
  assert.deepEqual(next.delaysMs, [0, 250, 1500])
  assert.deepEqual(next.disabledTools, ['apply_patch', 'write'])
  assert.equal(next.retryModelRequests, false)

  assert.throws(
    () => parseSaveRequest({ baseRevision: 'stale', config: {} }, current),
    error => error.code === 'revision-mismatch' && /重新确认/.test(error.message),
  )
  assert.throws(() => parseSaveRequest(null, current), /JSON 对象/)
  assert.throws(() => parseSaveRequest({ baseRevision }, current), /缺少 config/)
  assert.throws(
    () => parseSaveRequest({ baseRevision, config: { delaysMs: [-1] } }, current),
    /invalid config/,
  )
  assert.throws(
    () => parseSaveRequest({ baseRevision, config: { dangerousKey: true } }, current),
    /unknown key/,
  )
})

test('configEditorPatch 保留其他键并写入完整规范化配置', () => {
  const next = resolveConfig({
    enabled: true,
    delaysMs: [100, 200],
    retryTools: false,
    disabledTools: ['write'],
  })
  const patch = configEditorPatch({ futureOption: 'keep-me', retryTools: true }, next)
  assert.equal(patch.futureOption, 'keep-me')
  assert.deepEqual(patch.delaysMs, [100, 200])
  assert.equal(patch.retryTools, false)
  assert.deepEqual(patch.disabledTools, ['write'])
  assert.equal(patch.retryModelRequests, true)
  assert.equal(patch.retryTurnErrors, true)
  // 返回的是可直接 JSON 序列化的普通数组，不是冻结对象。
  assert.notEqual(patch.delaysMs, next.delaysMs)
  assert.deepEqual(configEditorPatch(null, next).delaysMs, [100, 200])
})
