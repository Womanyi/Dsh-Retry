/**
 * Dsh-Retry 引擎：注册监听器、维护重试计数、记录日志与清理。
 * 只通过 ctx.on / ctx.effect / ctx.get / ctx.logger 与宿主交互，便于用假上下文单测。
 */

import { randomUUID } from 'node:crypto'
import { delayForAttempt, waitWithAbort } from './schedule.js'

/** 由 DSH 内置恢复插件优先处理的失败码（先压缩/卸载图片修复，再谈重试）。 */
const DELEGATED_CODES = new Set(['CONTEXT_WINDOW_EXCEEDED', 'IMAGE_OFFLOAD_REQUIRED'])

/** 续跑消息的来源标签：UI 不认识时会按普通消息回退展示，但日志里能明确看出是插件所发。 */
const CONTINUATION_SOURCE_KIND = 'dsh-retry'

function errorCode(error) {
  if (error !== null && typeof error === 'object') {
    if (typeof error.code === 'string') return error.code
    if (error.failure !== null && typeof error.failure === 'object' && typeof error.failure.code === 'string') {
      return error.failure.code
    }
    if (error.info !== null && typeof error.info === 'object' && typeof error.info.code === 'string') {
      return error.info.code
    }
  }
  return 'UNKNOWN'
}

function errorText(error, limit = 300) {
  let text
  if (error instanceof Error) text = error.message
  else if (typeof error === 'string') text = error
  else {
    try { text = JSON.stringify(error) } catch { text = String(error) }
  }
  if (typeof text !== 'string') text = String(text)
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

function makeLogger(ctx) {
  function write(level, message) {
    const logger = ctx?.logger
    try {
      const fn = logger?.[level] ?? logger?.info ?? logger?.warn
      if (typeof fn === 'function') fn.call(logger, `[dsh-retry] ${message}`)
    } catch {
      // 日志失败不能影响重试本身。
    }
  }
  return {
    info: message => write('info', message),
    warn: message => write('warn', message),
  }
}

function freezeDeep(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) freezeDeep(child)
  }
  return value
}

/**
 * 构造一条来源为 dsh-retry 的 UserMessage，用于 agent/error 兜底续跑。
 * @param {number} attempt 1 开始的第几次兜底重试
 * @param {number} total 总预算
 */
export function createContinuationMessage(attempt, total) {
  const text = [
    'The previous attempt ended with an error before the task was finished.',
    `This is an automatic retry (${attempt}/${total}) from the Dsh-Retry plugin.`,
    'Review the conversation and the current state, verify any partial side effects, then continue the unfinished task from where it stopped.',
    'Do not repeat steps that already completed successfully.',
  ].join(' ')
  return freezeDeep({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: CONTINUATION_SOURCE_KIND },
  })
}

/**
 * 创建并安装重试引擎。调用方负责在插件卸载时调用 dispose()。
 * @param {any} ctx Cordis 上下文（或测试用假上下文）
 * @param {ReturnType<import('./config.js').resolveConfig>} config
 */
export function createRetryEngine(ctx, config) {
  const log = makeLogger(ctx)
  const lifetime = new AbortController()
  const timers = new Set()
  const active = new Set()
  const disposers = []
  const wrappedTools = new Map()
  const warnedDefinitions = new WeakSet()
  const disabledTools = new Set(config.disabledTools)
  const requestStates = new WeakMap()
  const turnStates = new WeakMap()
  let disposed = false

  function track(promise) {
    const tracked = Promise.resolve(promise).finally(() => active.delete(tracked))
    active.add(tracked)
    return tracked
  }

  function requestStateOf(agent) {
    let state = requestStates.get(agent)
    if (state === undefined) {
      state = { key: undefined, retries: 0, exhaustedKey: undefined }
      requestStates.set(agent, state)
    }
    return state
  }

  function turnStateOf(agent) {
    let state = turnStates.get(agent)
    if (state === undefined) {
      state = { episodeRetries: 0, pendingKey: undefined, pendingTimer: undefined, lastErrorKey: undefined }
      turnStates.set(agent, state)
    }
    return state
  }

  function resetTurnState(agent) {
    const state = turnStates.get(agent)
    if (state === undefined) return
    if (state.pendingTimer !== undefined) {
      clearTimeout(state.pendingTimer)
      timers.delete(state.pendingTimer)
    }
    state.episodeRetries = 0
    state.pendingKey = undefined
    state.pendingTimer = undefined
    state.lastErrorKey = undefined
  }

  function appendSessionEvent(agent, type, data) {
    try {
      const session = agent?.session
      if (session !== null && typeof session === 'object' && typeof session.append === 'function') {
        session.append(type, data)
        return true
      }
    } catch (error) {
      log.warn(`could not record "${type}" in the session log: ${errorText(error)}`)
    }
    return false
  }

  // ---------------------------------------------------------------------------
  // 1. 模型请求层：agent/request-finish
  // ---------------------------------------------------------------------------
  async function ownRequestRetry(payload, failure) {
    const { agent, signal, turn, step } = payload
    const key = `${turn}:${step}`
    const state = requestStateOf(agent)
    if (state.key !== key) {
      state.key = key
      state.retries = 0
      state.exhaustedKey = undefined
    }
    if (state.retries >= config.delaysMs.length) {
      state.exhaustedKey = key
      log.warn(`model request retry budget exhausted (turn ${turn}, step ${step}, code ${failure.code}); surfacing the failure.`)
      return undefined
    }
    const retry = state.retries + 1
    const delayMs = delayForAttempt(config.delaysMs, retry)
    const provider = typeof payload.config?.provider === 'string' ? payload.config.provider : 'unknown'
    const retryId = randomUUID()
    const policyKey = `dsh-retry:${JSON.stringify(config.delaysMs)}`
    state.retries = retry
    appendSessionEvent(agent, 'llm/retry', {
      retryId,
      turn,
      step,
      provider,
      mode: 'normal',
      policyKey,
      retry,
      maxRetries: config.delaysMs.length,
      delayMs,
      failure,
    })
    log.warn(`model request failed on ${provider} (${failure.code}: ${errorText(failure.message)}); retry ${retry}/${config.delaysMs.length} in ${delayMs}ms.`)
    const waited = await waitWithAbort(delayMs, signal, lifetime.signal)
    if (!waited || signal?.aborted || lifetime.signal.aborted) {
      log.info(`model request retry ${retry}/${config.delaysMs.length} cancelled (turn ${turn}, step ${step}).`)
      return undefined
    }
    appendSessionEvent(agent, 'llm/retry-started', { retryId, turn, step, retry })
    log.info(`resending the failed model request (turn ${turn}, step ${step}, retry ${retry}/${config.delaysMs.length}).`)
    return { kind: 'retry' }
  }

  async function onRequestFinish(payload, next) {
    const { agent, reason, signal, turn, step } = payload
    if (reason?.kind !== 'error' && reason?.kind !== 'aborted') return next()
    if (signal?.aborted || lifetime.signal.aborted) return undefined
    const rawFailure = reason.failure
    const failure = rawFailure !== null && typeof rawFailure === 'object'
      && typeof rawFailure.code === 'string' && typeof rawFailure.message === 'string'
      ? rawFailure
      : { code: 'UNKNOWN', message: errorText(rawFailure) }
    if (DELEGATED_CODES.has(failure.code)) {
      let downstream
      try {
        downstream = await next()
      } catch (error) {
        log.warn(`delegated recovery for ${failure.code} failed (${errorText(error)}); applying the configured retry schedule.`)
      }
      if (signal?.aborted || lifetime.signal.aborted) return undefined
      if (downstream?.kind === 'retry') return downstream
      // 下游（压缩 / 图片卸载）没有接管：按配置的重试计划再试。
    }
    return ownRequestRetry(payload, failure)
  }

  if (config.retryModelRequests) {
    const dispose = ctx.on(
      'agent/request-finish',
      (payload, next) => {
        if (lifetime.signal.aborted) return undefined
        return track(onRequestFinish(payload, next).catch(error => {
          log.warn(`request-finish handler failed: ${errorText(error)}`)
          return undefined
        }))
      },
      { prepend: true },
    )
    if (typeof dispose === 'function') disposers.push(dispose)
  }

  // ---------------------------------------------------------------------------
  // 2. 工具层：包装 definition.execute，按相同延迟表重试工具体异常
  // ---------------------------------------------------------------------------
  function shouldRetryToolError(error, exec) {
    if (disposed || lifetime.signal.aborted) return false
    if (exec?.signal?.aborted === true) return false
    const code = errorCode(error)
    // 相同的非法参数重发也只会得到相同校验错误，直接交还模型修正。
    if (code === 'INVALID_ARGS') return false
    return true
  }

  function ensureToolWrapped(definition) {
    if (definition === null || typeof definition !== 'object') return
    if (typeof definition.execute !== 'function') return
    const toolName = typeof definition.name === 'string' ? definition.name : '(unnamed)'
    if (disabledTools.has(toolName)) return
    const existing = wrappedTools.get(definition)
    if (existing !== undefined && definition.execute === existing.wrapped) return
    if (!Object.isExtensible(definition) || Object.isSealed(definition) || Object.isFrozen(definition)) {
      if (!warnedDefinitions.has(definition)) {
        warnedDefinitions.add(definition)
        log.warn(`tool "${toolName}" has a frozen definition; tool retries are unavailable for it.`)
      }
      return
    }
    const original = definition.execute
    let wrapped
    wrapped = async function executeWithRetry(args, exec) {
      if (disposed || lifetime.signal.aborted || !config.retryTools || disabledTools.has(toolName)) {
        return original.call(this, args, exec)
      }
      let retries = 0
      for (;;) {
        try {
          const result = await original.call(this, args, exec)
          if (retries > 0) {
            log.info(`tool "${toolName}" succeeded after ${retries} ${retries === 1 ? 'retry' : 'retries'}.`)
          }
          return result
        } catch (error) {
          if (!shouldRetryToolError(error, exec)) throw error
          if (retries >= config.delaysMs.length) throw error
          const delayMs = delayForAttempt(config.delaysMs, retries + 1)
          retries += 1
          log.warn(`tool "${toolName}" failed (${errorCode(error)}: ${errorText(error)}); retry ${retries}/${config.delaysMs.length} in ${delayMs}ms.`)
          const waited = await waitWithAbort(delayMs, exec?.signal, lifetime.signal)
          if (!waited) throw error
        }
      }
    }
    try {
      definition.execute = wrapped
    } catch (error) {
      if (!warnedDefinitions.has(definition)) {
        warnedDefinitions.add(definition)
        log.warn(`could not wrap tool "${toolName}" for retries: ${errorText(error)}`)
      }
      return
    }
    wrappedTools.set(definition, { original, wrapped })
  }

  if (config.retryTools) {
    const dispose = ctx.on(
      'tools/execute',
      (exec, next) => {
        if (!disposed && lifetime.signal.aborted === false) {
          try { ensureToolWrapped(exec?.definition) } catch (error) {
            log.warn(`could not prepare tool retry wrapper: ${errorText(error)}`)
          }
        }
        return next()
      },
      { prepend: true },
    )
    if (typeof dispose === 'function') disposers.push(dispose)
  }

  // ---------------------------------------------------------------------------
  // 3. 回合层：对未由请求层处理的意外失败延迟续跑
  // ---------------------------------------------------------------------------
  function findAgentBySession(session) {
    const service = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
    if (service === undefined || service === null || typeof service.list !== 'function') return undefined
    try {
      return service.list().find(agent => agent?.session === session)
    } catch {
      return undefined
    }
  }

  function handleAgentError({ agent, turn, step, error }) {
    if (disposed || lifetime.signal.aborted || agent === null || typeof agent !== 'object') return
    const key = `${turn}:${step}`
    const requestState = requestStates.get(agent)
    if (requestState?.exhaustedKey === key) {
      // 这一失败已经在请求层用完用户配置的重试预算，不再额外续跑。
      requestState.exhaustedKey = undefined
      return
    }
    const state = turnStateOf(agent)
    if (state.lastErrorKey === key || state.pendingKey === key) return
    state.lastErrorKey = key
    if (state.pendingTimer !== undefined) {
      clearTimeout(state.pendingTimer)
      timers.delete(state.pendingTimer)
      state.pendingKey = undefined
      state.pendingTimer = undefined
    }
    if (state.episodeRetries >= config.delaysMs.length) {
      log.warn(`turn-failure retry budget exhausted for agent ${String(agent.id)} (turn ${turn}, step ${step}); surfacing the failure.`)
      return
    }
    const retry = state.episodeRetries + 1
    const delayMs = delayForAttempt(config.delaysMs, retry)
    state.episodeRetries = retry
    state.pendingKey = key
    log.warn(`agent failure on turn ${turn}, step ${step} (${errorCode(error)}: ${errorText(error)}); continuing in ${delayMs}ms as retry ${retry}/${config.delaysMs.length}.`)
    const timer = setTimeout(() => {
      timers.delete(timer)
      if (disposed || lifetime.signal.aborted) return
      if (state.pendingKey !== key) return
      state.pendingKey = undefined
      state.pendingTimer = undefined
      const service = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      if (service !== undefined && service !== null && typeof service.get === 'function' && service.get(agent.id) !== agent) return
      try {
        agent.followup(createContinuationMessage(retry, config.delaysMs.length))
        log.info(`sent automatic continuation for agent ${String(agent.id)} (retry ${retry}/${config.delaysMs.length}).`)
      } catch (followError) {
        log.warn(`could not send automatic continuation for agent ${String(agent.id)}: ${errorText(followError)}`)
      }
    }, delayMs)
    state.pendingTimer = timer
    timers.add(timer)
  }

  if (config.retryTurnErrors) {
    const disposeError = ctx.on('agent/error', payload => {
      try { handleAgentError(payload ?? {}) } catch (error) {
        log.warn(`agent/error handler failed: ${errorText(error)}`)
      }
    })
    if (typeof disposeError === 'function') disposers.push(disposeError)
  }

  const disposeSession = ctx.on('session/event', (session, event) => {
    if (disposed) return
    try {
      const type = event?.type
      if (type === 'turn/end') {
        if (event?.data?.reason?.kind === 'error') return
        const agent = findAgentBySession(session)
        if (agent !== undefined) resetTurnState(agent)
      } else if (type === 'user/message') {
        // 只有真正来自用户的新输入才开启新的失败回合；
        // 运行上下文和本插件自己发出的续跑消息不能重置兜底预算。
        if (event?.data?.source?.kind !== 'user') return
        const agent = findAgentBySession(session)
        if (agent !== undefined) resetTurnState(agent)
      }
    } catch {
      // 观察者失败不影响会话事件本身。
    }
  })
  if (typeof disposeSession === 'function') disposers.push(disposeSession)

  const disposeAgent = ctx.on('agent/disposed', payload => {
    const agent = payload?.agent
    if (agent === null || typeof agent !== 'object') return
    resetTurnState(agent)
    requestStates.delete(agent)
  })
  if (typeof disposeAgent === 'function') disposers.push(disposeAgent)

  async function dispose() {
    if (disposed) return
    disposed = true
    lifetime.abort(new Error('dsh-retry disposed'))
    for (const disposeListener of disposers.splice(0)) {
      try { disposeListener() } catch { /* 已卸载 */ }
    }
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
    for (const [definition, record] of wrappedTools) {
      try {
        if (definition.execute === record.wrapped) definition.execute = record.original
      } catch {
        // 定义已被其他插件替换或冻结，保留现状。
      }
    }
    wrappedTools.clear()
    await Promise.allSettled([...active])
  }

  return { dispose }
}
