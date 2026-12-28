import test from 'node:test'
import assert from 'node:assert/strict'
import {
  install,
  makeAgent,
  makeConfig,
  makeCtx,
  requestFailure,
  sleep,
} from './helpers.mjs'

test('模型请求：按配置顺序延迟重试，写原生 llm/retry 记录，用尽预算后交还失败', async () => {
  const harness = makeCtx()
  const agent = harness.registerAgent(makeAgent())
  const config = makeConfig({
    delaysMs: [10, 15, 20],
    retryTools: false,
    retryTurnErrors: true,
  })
  const engine = install(harness, config)

  let downstreamCalls = 0
  harness.on('agent/request-finish', async () => {
    downstreamCalls += 1
    return { kind: 'retry' }
  })

  const started = Date.now()
  for (let retry = 1; retry <= 3; retry += 1) {
    const outcome = await harness.waterfall('agent/request-finish', [requestFailure(agent)])
    assert.deepEqual(outcome, { kind: 'retry' })
    const retryEvents = agent.session.events.filter(event => event.type === 'llm/retry')
    assert.equal(retryEvents.length, retry)
    const event = retryEvents.at(-1).data
    assert.equal(event.retry, retry)
    assert.equal(event.maxRetries, 3)
    assert.equal(event.delayMs, config.delaysMs[retry - 1])
    assert.equal(event.mode, 'normal')
    assert.equal(event.provider, 'test-provider')
    assert.equal(event.failure.code, 'SERVER')
    assert.equal(typeof event.retryId, 'string')
    assert.match(event.policyKey, /^dsh-retry:\[10,15,20\]$/)
  }
  const elapsed = Date.now() - started
  assert.ok(elapsed >= 44, `三次延迟之和应至少约 45ms，实际 ${elapsed}ms`)
  assert.equal(agent.session.events.filter(event => event.type === 'llm/retry-started').length, 3)
  assert.equal(downstreamCalls, 0, '接管期间不应调用下游官方重试器')

  const exhausted = await harness.waterfall('agent/request-finish', [requestFailure(agent)])
  assert.equal(exhausted, undefined)
  assert.equal(agent.session.events.filter(event => event.type === 'llm/retry').length, 3, '用尽预算后不再排第 4 次')
  assert.equal(downstreamCalls, 0, '用尽预算也不应让官方重试器再追加次数')

  // 请求层已用尽预算的失败：agent/error 不应再额外续跑。
  await harness.emit('agent/error', { agent, turn: 1, step: 1, error: new Error('server failed') })
  await sleep(30)
  assert.equal(agent.followups.length, 0)
  await engine.dispose()
})

test('模型请求：成功响应继续传给下游，不写重试记录', async () => {
  const harness = makeCtx()
  const agent = harness.registerAgent(makeAgent())
  const engine = install(harness, makeConfig({ delaysMs: [5], retryTools: false }))
  const seen = []
  harness.on('agent/request-finish', async (payload) => {
    seen.push(payload.reason.kind)
    return { kind: 'marker' }
  })
  const outcome = await harness.waterfall('agent/request-finish', [requestFailure(agent, {
    reason: { kind: 'stop' },
  })])
  assert.deepEqual(outcome, { kind: 'marker' })
  assert.deepEqual(seen, ['stop'])
  assert.equal(agent.session.events.length, 0)

  // 下一次失败仍在同一 turn:step 时，计数重置为第 1 次。
  const retry = await harness.waterfall('agent/request-finish', [requestFailure(agent)])
  assert.deepEqual(retry, { kind: 'retry' })
  assert.equal(agent.session.events.at(-2).data.retry, 1)
  await engine.dispose()
})

test('模型请求：取消与插件卸载都立即结束等待，不写 retry-started', async () => {
  const harness = makeCtx()
  const agent = harness.registerAgent(makeAgent('cancel-agent'))
  const engine = install(harness, makeConfig({ delaysMs: [120000], retryTools: false, retryTurnErrors: false }))
  const controller = new AbortController()
  const started = Date.now()
  const pending = harness.waterfall('agent/request-finish', [requestFailure(agent, {
    signal: controller.signal,
  })])
  await sleep(20)
  controller.abort(new Error('user cancelled'))
  assert.equal(await pending, undefined)
  assert.ok(Date.now() - started < 2000)
  assert.equal(agent.session.events.filter(event => event.type === 'llm/retry-started').length, 0)
  await engine.dispose()

  // 卸载中断进行中的等待
  const harness2 = makeCtx()
  const agent2 = harness2.registerAgent(makeAgent('dispose-agent'))
  const engine2 = install(harness2, makeConfig({ delaysMs: [120000], retryTools: false, retryTurnErrors: false }))
  const started2 = Date.now()
  const pending2 = harness2.waterfall('agent/request-finish', [requestFailure(agent2)])
  await sleep(20)
  await engine2.dispose()
  assert.equal(await pending2, undefined)
  assert.ok(Date.now() - started2 < 2000)
  assert.equal(agent2.session.events.filter(event => event.type === 'llm/retry-started').length, 0)
})

test('内置恢复码优先交给下游：下游接管时不消耗本插件预算', async () => {
  const harness = makeCtx()
  const agent = harness.registerAgent(makeAgent('delegate-agent'))
  const engine = install(harness, makeConfig({ delaysMs: [5], retryTools: false, retryTurnErrors: false }))
  let downstreamCalls = 0
  harness.on('agent/request-finish', async (payload) => {
    downstreamCalls += 1
    return payload.reason.failure.code === 'CONTEXT_WINDOW_EXCEEDED' ? { kind: 'retry' } : undefined
  })
  const started = Date.now()
  const outcome = await harness.waterfall('agent/request-finish', [requestFailure(agent, {
    reason: { kind: 'error', failure: { code: 'CONTEXT_WINDOW_EXCEEDED', message: 'too long' } },
  })])
  assert.deepEqual(outcome, { kind: 'retry' })
  assert.equal(downstreamCalls, 1)
  assert.equal(agent.session.events.length, 0)
  assert.ok(Date.now() - started < 1000)

  // 普通失败由本插件接管，不调用下游
  const outcome2 = await harness.waterfall('agent/request-finish', [requestFailure(agent, {
    turn: 2,
    reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'provider aborted' } },
  })])
  assert.deepEqual(outcome2, { kind: 'retry' })
  assert.equal(downstreamCalls, 1)
  assert.equal(agent.session.events.at(-2).data.failure.code, 'ABORTED')
  await engine.dispose()
})

test('工具异常：按相同延迟表重试工具体，成功后恢复原定义', async () => {
  const harness = makeCtx()
  const engine = install(harness, makeConfig({ delaysMs: [10, 15], retryModelRequests: false, retryTurnErrors: false }))
  let attempts = 0
  const originalExecute = async function (args, exec) {
    attempts += 1
    assert.deepEqual(args, { path: 'a.txt' })
    if (attempts < 3) throw Object.assign(new Error(`temporary failure ${attempts}`), { code: 'TRANSIENT' })
    return { ok: true }
  }
  const definition = { name: 'flaky_tool', execute: originalExecute }
  const signal = new AbortController().signal
  const exec = { name: 'flaky_tool', arguments: { path: 'a.txt' }, definition, signal }
  const dispatch = async () => {
    try {
      const value = await exec.definition.execute(exec.arguments, exec)
      return { isError: false, value }
    } catch (error) {
      return { isError: true, error }
    }
  }
  const started = Date.now()
  const result = await harness.waterfall('tools/execute', [exec], dispatch)
  assert.equal(result.isError, false)
  assert.deepEqual(result.value, { ok: true })
  assert.equal(attempts, 3)
  assert.ok(Date.now() - started >= 24, '两次延迟 10+15ms 后重试')
  assert.match(harness.logs.map(entry => entry.message).join('\n'), /retry 1\/2 in 10ms/)
  await engine.dispose()
  assert.equal(definition.execute, originalExecute)
})

test('工具异常：非法参数不重试，disabledTools 排除的工具不重试', async () => {
  const harness = makeCtx()
  const engine = install(harness, makeConfig({
    delaysMs: [5],
    retryModelRequests: false,
    retryTurnErrors: false,
    disabledTools: ['manual_tool'],
  }))
  let argsAttempts = 0
  const argsDefinition = {
    name: 'needs_args',
    execute() {
      argsAttempts += 1
      throw Object.assign(new Error('invalid arguments: x'), { code: 'INVALID_ARGS', name: 'ToolArgsError' })
    },
  }
  const execA = { name: 'needs_args', arguments: {}, definition: argsDefinition, signal: new AbortController().signal }
  const resultA = await harness.waterfall('tools/execute', [execA], async () => {
    try { return { isError: false, value: await execA.definition.execute({}, execA) } } catch (error) { return { isError: true, error } }
  })
  assert.equal(resultA.isError, true)
  assert.equal(argsAttempts, 1)

  let manualAttempts = 0
  const originalManual = () => {
    manualAttempts += 1
    throw new Error('always fails')
  }
  const manualDefinition = { name: 'manual_tool', execute: originalManual }
  const execB = { name: 'manual_tool', arguments: {}, definition: manualDefinition, signal: new AbortController().signal }
  const started = Date.now()
  const resultB = await harness.waterfall('tools/execute', [execB], async () => {
    try { return { isError: false, value: await execB.definition.execute({}, execB) } } catch (error) { return { isError: true, error } }
  })
  assert.equal(resultB.isError, true)
  assert.equal(manualAttempts, 1)
  assert.equal(manualDefinition.execute, originalManual)
  assert.ok(Date.now() - started < 1000)
  await engine.dispose()
})

test('工具异常：等待期间被取消则停止，不继续消耗重试次数', async () => {
  const harness = makeCtx()
  const engine = install(harness, makeConfig({ delaysMs: [120000], retryModelRequests: false, retryTurnErrors: false }))
  let attempts = 0
  const definition = {
    name: 'cancellable_tool',
    execute() {
      attempts += 1
      throw new Error('temporary')
    },
  }
  const controller = new AbortController()
  const exec = { name: 'cancellable_tool', arguments: {}, definition, signal: controller.signal }
  const started = Date.now()
  const pending = harness.waterfall('tools/execute', [exec], async () => {
    try { return { isError: false, value: await exec.definition.execute({}, exec) } } catch (error) { return { isError: true, error } }
  })
  await sleep(20)
  controller.abort(new Error('user cancelled'))
  const result = await pending
  assert.equal(result.isError, true)
  assert.equal(attempts, 1)
  assert.ok(Date.now() - started < 2000)
  await engine.dispose()
})

test('回合兜底：延迟续跑、共享预算、成功回合重置、用户新消息取消计时', async () => {
  const harness = makeCtx()
  const agent = harness.registerAgent(makeAgent('turn-agent'))
  const engine = install(harness, makeConfig({
    delaysMs: [15, 25],
    retryModelRequests: false,
    retryTools: false,
  }))

  // 同一 turn:step 重复上报只续跑一次
  await harness.emit('agent/error', { agent, turn: 1, step: 1, error: new Error('boom') })
  await harness.emit('agent/error', { agent, turn: 1, step: 1, error: new Error('boom') })
  assert.equal(agent.followups.length, 0, '延迟未到不立即发送')
  await sleep(30)
  assert.equal(agent.followups.length, 1)
  const first = agent.followups[0]
  assert.equal(first.role, 'user')
  assert.equal(first.source.kind, 'dsh-retry')
  assert.equal(typeof first.id, 'string')
  assert.match(first.content[0].text, /automatic retry \(1\/2\) from the Dsh-Retry plugin/)
  assert.equal(Object.isFrozen(first), true)

  // 续跑消息与运行上下文不重置预算
  await harness.emit('session/event', agent.session, { type: 'user/message', data: first })
  await harness.emit('session/event', agent.session, { type: 'user/message', data: { source: { kind: 'runtime-context' } } })
  await harness.emit('agent/error', { agent, turn: 2, step: 1, error: new Error('boom again') })
  await sleep(35)
  assert.equal(agent.followups.length, 2)
  assert.match(agent.followups[1].content[0].text, /automatic retry \(2\/2\)/)

  // 预算用尽（2 次）
  await harness.emit('agent/error', { agent, turn: 3, step: 1, error: new Error('boom third') })
  await sleep(35)
  assert.equal(agent.followups.length, 2)

  // 成功回合重置预算
  await harness.emit('session/event', agent.session, { type: 'turn/end', data: { turn: 3, reason: { kind: 'completed' } } })
  const beforeReset = Date.now()
  await harness.emit('agent/error', { agent, turn: 4, step: 1, error: new Error('boom after success') })
  await sleep(30)
  assert.equal(agent.followups.length, 3)
  assert.ok(Date.now() - beforeReset >= 14)
  assert.match(agent.followups[2].content[0].text, /automatic retry \(1\/2\)/)

  // 用户新消息取消待执行的续跑，并重置预算
  await harness.emit('agent/error', { agent, turn: 5, step: 1, error: new Error('will be superseded') })
  await harness.emit('session/event', agent.session, { type: 'user/message', data: { source: { kind: 'user' } } })
  await sleep(35)
  assert.equal(agent.followups.length, 3, '用户已经接手，不应再自动续跑')

  // 清理计时器
  await engine.dispose()
})
