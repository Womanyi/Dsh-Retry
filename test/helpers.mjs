import { resolveConfig } from '../lib/config.js'
import { createRetryEngine } from '../lib/engine.js'

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export function makeConfig(overrides = {}) {
  return resolveConfig({ enabled: true, ...overrides })
}

/**
 * 极简 Cordis 假上下文：支持 prepend 监听、waterfall、emit、effect、get('agents')。
 */
export function makeCtx() {
  const listeners = new Map()
  const effects = []
  const logs = []
  const agents = []

  const logger = {
    info: message => logs.push({ level: 'info', message }),
    warn: message => logs.push({ level: 'warn', message }),
    error: message => logs.push({ level: 'error', message }),
  }

  function on(name, listener, options) {
    const list = listeners.get(name) ?? []
    if (options?.prepend) list.unshift(listener)
    else list.push(listener)
    listeners.set(name, list)
    return () => {
      const index = list.indexOf(listener)
      if (index >= 0) list.splice(index, 1)
    }
  }

  const ctx = {
    logger,
    on,
    effect(setup) {
      const disposer = setup()
      effects.push(disposer)
      return disposer
    },
    get(name) {
      if (name !== 'agents') return undefined
      return {
        list: () => [...agents],
        get: id => agents.find(agent => agent.id === id),
      }
    },
  }

  async function waterfall(name, args, inner = async () => undefined) {
    const hooks = [...(listeners.get(name) ?? [])]
    let index = 0
    const dispatch = () => {
      while (index < hooks.length) {
        const hook = hooks[index++]
        let called = false
        const next = () => {
          if (called) throw new Error('next() called multiple times')
          called = true
          return dispatch()
        }
        return Promise.resolve().then(() => hook(...args, next))
      }
      return Promise.resolve(inner())
    }
    return dispatch()
  }

  async function emit(name, ...args) {
    for (const hook of [...(listeners.get(name) ?? [])]) {
      await hook(...args)
    }
  }

  function registerAgent(agent) {
    agents.push(agent)
    return agent
  }

  async function dispose() {
    for (const disposer of effects.splice(0).reverse()) {
      if (typeof disposer === 'function') await disposer()
    }
  }

  return { ctx, listeners, logs, agents, on, waterfall, emit, registerAgent, dispose }
}

export function makeAgent(id = 'agent-1') {
  const events = []
  const followups = []
  const agent = {
    id,
    status: 'idle',
    session: {
      id,
      events,
      append(type, data) {
        events.push({ type, data })
      },
    },
    followups,
    followup(message) {
      followups.push(message)
    },
  }
  return agent
}

export function install(harness, config) {
  const engine = createRetryEngine(harness.ctx, config)
  return engine
}

export function requestFailure(agent, overrides = {}) {
  return {
    agent,
    turn: 1,
    step: 1,
    config: { provider: 'test-provider', model: 'test-model' },
    reason: {
      kind: 'error',
      failure: { code: 'SERVER', message: 'upstream server failed', status: 503 },
    },
    signal: new AbortController().signal,
    ...overrides,
  }
}
