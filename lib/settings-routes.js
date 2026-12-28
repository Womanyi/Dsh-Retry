/**
 * 设置页的 Host 侧 HTTP 路由（由 DSH webServer 承载）。
 * GET  /dsh-retry/state  读取当前生效值与修订号
 * POST /dsh-retry/state  校验后通过 configEditor 写回当前插件行配置
 *
 * 路由与 enabled 无关：即使总开关关闭，设置页仍可读取并重新启用插件。
 */

import { configEditorPatch, parseSaveRequest, publicState } from './settings.js'

const ROUTE_PREFIX = '/dsh-retry'
const MAX_BODY_BYTES = 64 * 1024

function sendJson(res, status, payload) {
  if (res.writableEnded) return
  try {
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify(payload))
  } catch {
    // 客户端可能已经断开。
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error(`请求体超过 ${MAX_BODY_BYTES} 字节上限`))
        try { req.destroy() } catch { /* ignore */ }
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * 在插件上下文中注册设置路由。卸载时随 ctx.effect 自动移除。
 * @param {any} ctx Cordis 上下文
 * @param {ReturnType<import('./config.js').resolveConfig>} config 当前生效配置
 */
export function installSettingsRoutes(ctx, config) {
  const webServer = ctx.webServer ?? (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined)
  if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') {
    ctx.logger?.info?.('[dsh-retry] webServer 不可用，设置页路由未注册。')
    return
  }
  ctx.effect(
    () => webServer.register({
      kind: 'prefix',
      path: ROUTE_PREFIX,
      handler: async (req, res) => {
        let route = '/'
        try {
          const url = new URL(req.url ?? '/', 'http://localhost')
          route = url.pathname.slice(ROUTE_PREFIX.length) || '/'
        } catch {
          route = '/'
        }

        try {
          if (route === '/state' && req.method === 'GET') {
            sendJson(res, 200, { ok: true, value: publicState(config) })
            return
          }

          if (route === '/state' && req.method === 'POST') {
            const body = await readJsonBody(req)
            let next
            try {
              next = parseSaveRequest(body, config)
            } catch (error) {
              const revisionMismatch = error?.code === 'revision-mismatch'
              sendJson(res, revisionMismatch ? 409 : 400, {
                ok: false,
                error: {
                  code: revisionMismatch ? 'revision-mismatch' : 'invalid-config',
                  message: error?.message ?? String(error),
                },
                ...revisionMismatch ? { value: publicState(config) } : {},
              })
              return
            }

            const editor = typeof ctx.get === 'function' ? ctx.get('configEditor') : undefined
            const entry = ctx.fiber?.entry
            if (editor === undefined || editor === null || typeof editor.edit !== 'function' || entry === undefined) {
              sendJson(res, 503, {
                ok: false,
                error: {
                  code: 'settings-unavailable',
                  message: '当前 profile 无法保存插件配置（缺少 configEditor 或插件行信息）。',
                },
              })
              return
            }

            try {
              await editor.edit(entry, current => configEditorPatch(current, next))
            } catch (error) {
              sendJson(res, 500, {
                ok: false,
                error: {
                  code: 'save-failed',
                  message: `保存配置失败：${error?.message ?? error}`,
                },
              })
              return
            }

            sendJson(res, 200, { ok: true, value: publicState(next) })
            return
          }

          sendJson(res, 404, {
            ok: false,
            error: { code: 'not-found', message: `没有这条路由：${route}` },
          })
        } catch (error) {
          if (!res.headersSent) {
            sendJson(res, 400, {
              ok: false,
              error: { code: 'bad-request', message: error?.message ?? String(error) },
            })
          } else {
            try { res.end() } catch { /* 连接已断开 */ }
          }
        }
      },
    }),
    'dsh-retry: settings routes',
  )
}
