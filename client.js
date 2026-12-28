/**
 * Dsh-Retry — Client 半。
 *
 * 手写浏览器模块（CJS 风格，由 DSH Client module-loader 加载），
 * 不依赖 React 之外的任何模块，也不需要 JSX / 构建。
 * 在「设置」里注册一页「Dsh-Retry 自动重试」，通过 Host 半的
 * /dsh-retry/state 路由读写插件配置（写入当前 profile 的插件行）。
 */
window.__ModuleLoader__.load({
  id: '@manyi-lulu/dsh-retry',
  factory: (require) => {
    const PACKAGE_ID = '@manyi-lulu/dsh-retry'
    const VERSION = '1.1.1'
    const API_PATH = 'dsh-retry'
    const MAX_RETRIES = 64
    const MAX_DELAY_MS = 3600000
    const DEFAULT_DELAYS_MS = [5000, 10000, 15000, 20000, 25000]
    const AUTHOR = 'ManYi（LuLu）'
    const AUTHOR_EMAIL = 'womanyi2023@outlook.com'
    const REPO_URL = 'https://github.com/Womanyi/Dsh-Retry'

    const h = require('react').createElement
    const React = require('react')

    /** 调一次 Host 半路由，成功返回 value，失败抛带原因的 Error。 */
    async function api(path, init) {
      let url
      try {
        url = new URL(`${API_PATH}${path}`, document.baseURI).href
      } catch {
        url = `${API_PATH}${path}`
      }
      let response
      try {
        response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init })
      } catch (error) {
        throw new Error(`连不上 Host 半（插件可能正在重新加载）：${error?.message ?? error}`)
      }
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || payload === null || payload.ok !== true) {
        const message = payload && payload.error && typeof payload.error.message === 'string'
          ? payload.error.message
          : `请求失败（HTTP ${response.status}）`
        const error = new Error(message)
        error.status = response.status
        if (payload && payload.value) error.value = payload.value
        throw error
      }
      return payload.value
    }

    function formFromConfig(config) {
      const source = config !== null && typeof config === 'object' ? config : {}
      return {
        enabled: source.enabled === true,
        retryModelRequests: source.retryModelRequests !== false,
        retryTools: source.retryTools !== false,
        retryTurnErrors: source.retryTurnErrors !== false,
        delaysText: Array.isArray(source.delaysMs) ? source.delaysMs.join(', ') : DEFAULT_DELAYS_MS.join(', '),
        disabledToolsText: Array.isArray(source.disabledTools) ? source.disabledTools.join(', ') : '',
      }
    }

    function parseDelays(text) {
      const raw = String(text ?? '').trim()
      if (raw === '') return { values: [], error: null }
      const parts = raw.split(/[\s,，、;；]+/u).filter(Boolean)
      if (parts.length > MAX_RETRIES) {
        return { values: [], error: `最多 ${MAX_RETRIES} 项（即最多 ${MAX_RETRIES} 次重试）` }
      }
      const values = []
      for (const part of parts) {
        if (!/^\d+$/u.test(part)) {
          return { values: [], error: `“${part}” 不是非负整数毫秒数` }
        }
        const value = Number(part)
        if (!Number.isSafeInteger(value) || value < 0 || value > MAX_DELAY_MS) {
          return { values: [], error: `“${part}” 超出范围（0–${MAX_DELAY_MS} 毫秒）` }
        }
        values.push(value)
      }
      return { values, error: null }
    }

    function parseTools(text) {
      return [...new Set(
        String(text ?? '')
          .split(/[\s,，、;；]+/u)
          .map(value => value.trim())
          .filter(value => value.length > 0),
      )]
    }

    function formatDelay(ms) {
      if (ms === 0) return '立即'
      if (ms % 1000 === 0) return `${ms / 1000} 秒`
      return `${ms} 毫秒`
    }

    function formatDuration(ms) {
      if (ms === 0) return '0 秒'
      if (ms % 1000 === 0) return `${ms / 1000} 秒`
      if (ms > 1000) return `${(ms / 1000).toFixed(1)} 秒`
      return `${ms} 毫秒`
    }

    function buildConfig(form) {
      const parsed = parseDelays(form.delaysText)
      if (parsed.error !== null) return { error: parsed.error }
      return {
        error: null,
        config: {
          enabled: form.enabled === true,
          delaysMs: parsed.values,
          retryModelRequests: form.retryModelRequests === true,
          retryTools: form.retryTools === true,
          retryTurnErrors: form.retryTurnErrors === true,
          disabledTools: parseTools(form.disabledToolsText),
        },
      }
    }

    function sameConfig(left, right) {
      return JSON.stringify(left) === JSON.stringify(right)
    }

    function sleep(ms) {
      return new Promise(resolve => setTimeout(resolve, ms))
    }

    const STYLE = `
.dr-page { display:flex; flex-direction:column; gap:14px; padding:4px 2px 28px; max-width:860px; color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.5; }
.dr-head { display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; }
.dr-title { margin:0; font-size:16px; font-weight:600; }
.dr-ver { font-size:11px; color:var(--dsw-alias-label-secondary); }
.dr-lead { margin:0; color:var(--dsw-alias-label-secondary); line-height:1.65; }
.dr-card { display:flex; gap:12px; align-items:flex-start; padding:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-1); }
.dr-card-main, .dr-toggle-main { display:flex; flex-direction:column; gap:2px; min-width:0; }
.dr-card-title, .dr-toggle-title { font-weight:600; }
.dr-card-desc, .dr-toggle-desc { color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.6; }
.dr-switch { position:relative; flex:none; width:38px; height:22px; margin-top:1px; padding:0; border:none; border-radius:999px; background:var(--dsw-alias-state-idle-primary); cursor:pointer; transition:background .16s ease; }
.dr-switch[aria-checked="true"] { background:var(--dsw-alias-brand-primary); }
.dr-switch:disabled { opacity:.5; cursor:default; }
.dr-switch-knob { position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:var(--dsw-alias-bg-base); transition:transform .16s ease; }
.dr-switch[aria-checked="true"] .dr-switch-knob { transform:translateX(16px); }
.dr-section { display:flex; flex-direction:column; gap:8px; padding:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-1); }
.dr-section-head { display:flex; flex-direction:column; gap:2px; }
.dr-section-title { margin:0; font-size:13px; font-weight:600; }
.dr-section-desc { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.65; }
.dr-toggle { display:flex; gap:12px; align-items:flex-start; padding:8px 0; }
.dr-toggle + .dr-toggle { border-top:1px solid var(--dsw-alias-border-l1); }
.dr-input { box-sizing:border-box; width:100%; padding:8px 10px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-family:ui-monospace,SFMono-Regular,Consolas,"Cascadia Mono",monospace; font-size:12.5px; line-height:1.5; outline:none; }
.dr-input:focus { border-color:var(--dsw-alias-brand-primary); }
.dr-input:disabled { opacity:.55; cursor:default; }
.dr-input[aria-invalid="true"] { border-color:var(--dsw-alias-state-error-primary); }
.dr-chips { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.dr-chip { padding:2px 8px; border-radius:999px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11px; line-height:1.5; white-space:nowrap; }
.dr-hint { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.6; }
.dr-error { color:var(--dsw-alias-state-error-primary); font-size:12px; line-height:1.6; }
.dr-warn { padding:9px 12px; border:1px solid var(--dsw-alias-state-warn-primary); border-radius:8px; color:var(--dsw-alias-state-warn-primary); font-size:12px; line-height:1.65; }
.dr-meta { display:flex; flex-wrap:wrap; gap:10px; align-items:center; font-size:12px; color:var(--dsw-alias-label-secondary); }
.dr-notice[data-kind="ok"] { color:var(--dsw-alias-state-success-primary); }
.dr-notice[data-kind="error"] { color:var(--dsw-alias-state-error-primary); }
.dr-actions { display:flex; flex-wrap:wrap; gap:8px; }
.dr-btn { padding:6px 12px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font-size:12.5px; cursor:pointer; }
.dr-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); }
.dr-btn:disabled { opacity:.5; cursor:default; }
.dr-btn-primary { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); }
.dr-btn-small { padding:3px 9px; font-size:11.5px; }
.dr-btn:focus-visible, .dr-switch:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.dr-about { padding-top:10px; border-top:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.7; }
.dr-about summary { cursor:pointer; color:var(--dsw-alias-label-primary); }
.dr-about h4 { margin:12px 0 4px; color:var(--dsw-alias-label-primary); font-size:12.5px; }
.dr-about p { margin:0 0 6px; }
.dr-about ul { margin:0 0 6px; padding-left:18px; }
.dr-about a { color:var(--dsw-alias-brand-primary); }
@media (max-width: 520px) {
  .dr-page { padding-bottom:20px; }
  .dr-actions .dr-btn { flex:1 1 auto; }
  .dr-chip { font-size:10.5px; }
}
`

    function Switch(props) {
      const { checked, onChange, disabled, label } = props
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          className: 'dr-switch',
          'aria-checked': checked === true ? 'true' : 'false',
          'aria-label': label,
          disabled: disabled === true,
          onClick: () => onChange(checked !== true),
        },
        h('span', { className: 'dr-switch-knob' }),
      )
    }

    function ToggleCard(props) {
      const { title, desc, checked, onChange, disabled } = props
      return h(
        'div',
        { className: 'dr-toggle' },
        h(Switch, { checked, onChange, disabled, label: title }),
        h(
          'div',
          { className: 'dr-toggle-main' },
          h('span', { className: 'dr-toggle-title' }, title),
          h('span', { className: 'dr-toggle-desc' }, desc),
        ),
      )
    }

    function Section(props) {
      const { title, desc, children } = props
      return h(
        'section',
        { className: 'dr-section' },
        h(
          'div',
          { className: 'dr-section-head' },
          h('h3', { className: 'dr-section-title' }, title),
          desc ? h('p', { className: 'dr-section-desc' }, desc) : null,
        ),
        children,
      )
    }

    function About(props) {
      const { data } = props
      const version = data && typeof data.version === 'string' ? data.version : VERSION
      const author = data && typeof data.author === 'string' ? data.author : AUTHOR
      const email = data && typeof data.email === 'string' ? data.email : AUTHOR_EMAIL
      const repo = data && typeof data.repository === 'string' ? data.repository : REPO_URL
      return h(
        'details',
        { className: 'dr-about' },
        h('summary', null, '关于 · 作者 · 用户协议与免责声明'),
        h('h4', null, '作者'),
        h('p', null, `${author} · ${email}`),
        h('p', null, `版本 v${version} · MIT License · 仓库：${repo}`),
        h('h4', null, '用户协议与免责声明（摘要）'),
        h(
          'ul',
          null,
          h('li', null, '本插件按“现状”提供，不保证重试一定成功，也不保证重试后的结果正确、服务可用或数据完整。'),
          h('li', null, '每次重试都可能产生额外的模型调用费用；密钥无效、余额不足、请求非法等永久性错误也会按预算重试满。'),
          h('li', null, '工具重试默认开启，可能重复执行有副作用的操作；写文件、打补丁、删除、安装、发送、支付等工具请先加入上方的“不重试的工具”。'),
          h('li', null, '配置保存在当前 DSH profile 的插件配置中；重试日志随 DSH 会话日志与 Host 日志保存在本机，本插件不向作者或第三方上传数据。'),
          h('li', null, '本插件是第三方非官方插件，与 DeepSeek / DSH 官方无隶属关系；完整条款见仓库 docs/TERMS.md。'),
        ),
        h(
          'p',
          null,
          h('a', { href: `${repo}/blob/main/docs/TERMS.md`, target: '_blank', rel: 'noreferrer' }, '完整用户协议与免责声明'),
          ' · ',
          h('a', { href: `${repo}#readme`, target: '_blank', rel: 'noreferrer' }, '使用说明 README'),
        ),
      )
    }

    function RetrySettingsPage() {
      const [data, setData] = React.useState(null)
      const [form, setForm] = React.useState(null)
      const [savedForm, setSavedForm] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)

      const adopt = React.useCallback((value, markSaved = true) => {
        const nextForm = formFromConfig(value?.config)
        setData(value)
        setForm(nextForm)
        if (markSaved) setSavedForm(nextForm)
      }, [])

      const readState = React.useCallback(async (showError = true) => {
        setBusy(true)
        try {
          const value = await api('/state')
          adopt(value)
          setNotice(null)
          return value
        } catch (error) {
          if (showError) setNotice({ kind: 'error', text: error?.message ?? String(error) })
          return null
        } finally {
          setBusy(false)
        }
      }, [adopt])

      React.useEffect(() => {
        void readState()
      }, [readState])

      async function confirmState(expectedConfig, attempts, delayMs) {
        for (let index = 0; index < attempts; index += 1) {
          try {
            const value = await api('/state')
            if (sameConfig(value?.config, expectedConfig)) return value
          } catch {
            // 插件重新加载期间路由可能短暂不可用，稍后再试。
          }
          if (index < attempts - 1) await sleep(delayMs)
        }
        return null
      }

      async function save() {
        if (data === null || form === null) return
        const built = buildConfig(form)
        if (built.error !== null) {
          setNotice({ kind: 'error', text: `延迟配置无效：${built.error}` })
          return
        }
        setBusy(true)
        setNotice(null)
        const expected = built.config
        try {
          let value = null
          try {
            value = await api('/state', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ baseRevision: data.revision, config: expected }),
            })
          } catch (error) {
            if (error && error.value) {
              adopt(error.value)
              setNotice({ kind: 'error', text: error.message })
              return
            }
            if (typeof error?.status === 'number' && error.status < 500) {
              setNotice({ kind: 'error', text: error?.message ?? String(error) })
              return
            }
            // 保存可能已经写回并触发插件重载；用 GET 状态确认，避免把成功误报为失败。
            value = await confirmState(expected, 10, 300)
            if (value === null) {
              setNotice({ kind: 'error', text: error?.message ?? String(error) })
              return
            }
          }
          // 再用当前（重载后的）插件实例确认一次；确认不到也接受 POST 返回的成功结果。
          const confirmed = await confirmState(expected, 4, 250)
          adopt(confirmed ?? value)
          const enabled = (confirmed ?? value)?.config?.enabled === true
          setNotice({
            kind: 'ok',
            text: enabled
              ? '已保存并应用。'
              : '已保存。当前总开关已关闭，不会执行自动重试。',
          })
        } catch (error) {
          setNotice({ kind: 'error', text: error?.message ?? String(error) })
        } finally {
          setBusy(false)
        }
      }

      const parsedDelays = parseDelays(form === null ? '' : form.delaysText)
      const delaysValid = parsedDelays.error === null
      const disabledTools = parseTools(form === null ? '' : form.disabledToolsText)
      const dirty = data !== null && form !== null && savedForm !== null
        && JSON.stringify(form) !== JSON.stringify(savedForm)
      const version = data && typeof data.version === 'string' ? data.version : VERSION
      const limits = data && data.limits && typeof data.limits === 'object'
        ? data.limits
        : { maxRetries: MAX_RETRIES, maxDelayMs: MAX_DELAY_MS }

      const header = h(
        'div',
        { className: 'dr-head' },
        h('h2', { className: 'dr-title' }, 'Dsh-Retry 自动重试'),
        h('span', { className: 'dr-ver' }, `v${version}`),
      )

      if (form === null) {
        return h(
          'div',
          { className: 'dr-page' },
          h('style', null, STYLE),
          header,
          h('p', { className: 'dr-lead' }, '当会话失败时按自定义延迟自动重试。'),
          h(
            'div',
            { className: 'dr-section' },
            h('p', { className: 'dr-hint' }, busy ? '正在读取当前配置…' : '当前无法读取配置。请确认 Dsh-Retry 插件已启用，然后重试。'),
            notice !== null
              ? h('div', { className: 'dr-error', role: 'alert' }, notice.text)
              : null,
            h(
              'div',
              { className: 'dr-actions' },
              h('button', {
                type: 'button',
                className: 'dr-btn dr-btn-primary',
                disabled: busy,
                onClick: () => { void readState() },
              }, '重新读取'),
            ),
          ),
          h(About, { data }),
        )
      }

      const toggle = (key) => (value) => {
        setForm(previous => ({ ...previous, [key]: value }))
      }

      return h(
        'div',
        { className: 'dr-page' },
        h('style', null, STYLE),
        header,
        h(
          'p',
          { className: 'dr-lead' },
          '当会话失败时按自定义延迟自动重试。保存后会立即写回当前插件配置并重新加载本插件，新的重试计划从后续失败开始生效。',
        ),
        h(
          'div',
          { className: 'dr-card' },
          h(Switch, {
            checked: form.enabled,
            onChange: toggle('enabled'),
            disabled: busy,
            label: '启用 Dsh-Retry 自动重试',
          }),
          h(
            'div',
            { className: 'dr-card-main' },
            h('span', { className: 'dr-card-title' }, '启用自动重试'),
            h(
              'span',
              { className: 'dr-card-desc' },
              form.enabled
                ? '状态：已启用（会话失败时按下方计划重试）'
                : '状态：已停用（不执行任何自动重试；仍可保存其他配置或重新启用）',
            ),
          ),
        ),
        h(
          Section,
          {
            title: '重试范围',
            desc: '选择要自动重试的失败层；关闭某一层不会影响其他层。模型请求重试与兜底续跑都可能增加 token 消耗。',
          },
          h(ToggleCard, {
            title: '模型请求失败',
            desc: '在同一回合内重试所有模型请求失败码（非用户取消）；每次重试都是一次新的模型调用，会产生额外费用。',
            checked: form.retryModelRequests,
            onChange: toggle('retryModelRequests'),
            disabled: busy,
          }),
          h(ToggleCard, {
            title: '工具执行异常',
            desc: '工具抛出异常时按延迟表重试同一个调用；默认开启，可能重复有副作用的操作，参数校验失败与硬超时不重试。',
            checked: form.retryTools,
            onChange: toggle('retryTools'),
            disabled: busy,
          }),
          h(ToggleCard, {
            title: '意外回合失败',
            desc: '请求层之外的步骤/回合错误，延迟后发送来源为 dsh-retry 的继续消息；消息对模型可见，会增加输入 token。',
            checked: form.retryTurnErrors,
            onChange: toggle('retryTurnErrors'),
            disabled: busy,
          }),
        ),
        h(
          Section,
          {
            title: '延迟计划（毫秒）',
            desc: `用逗号或空格分隔每次重试前的等待毫秒数。数组长度就是最大重试次数（最多 ${limits.maxRetries ?? MAX_RETRIES} 项，每项 0–${limits.maxDelayMs ?? MAX_DELAY_MS} 的整数）；全部留空表示不重试。按顺序执行，不做指数放大或随机抖动。`,
          },
          h('input', {
            className: 'dr-input',
            type: 'text',
            inputMode: 'text',
            spellCheck: false,
            autoComplete: 'off',
            value: form.delaysText,
            placeholder: DEFAULT_DELAYS_MS.join(', '),
            'aria-label': '每次重试前的等待毫秒数',
            'aria-invalid': !delaysValid,
            disabled: busy,
            onChange: (event) => setForm(previous => ({ ...previous, delaysText: event.target.value })),
          }),
          delaysValid
            ? h(
              React.Fragment,
              null,
              h(
                'div',
                { className: 'dr-chips' },
                parsedDelays.values.length === 0
                  ? h('span', { className: 'dr-chip' }, '不重试（0 次）')
                  : parsedDelays.values.map((ms, index) => h(
                    'span',
                    { className: 'dr-chip', key: `delay-${index}` },
                    `第 ${index + 1} 次 · ${formatDelay(ms)}`,
                  )),
              ),
              parsedDelays.values.length > 0
                ? h('p', { className: 'dr-hint' }, `共 ${parsedDelays.values.length} 次重试，等待总计 ${formatDuration(parsedDelays.values.reduce((sum, value) => sum + value, 0))}。`)
                : null,
            )
            : h('p', { className: 'dr-error', role: 'alert' }, `延迟配置无效：${parsedDelays.error}`),
          h(
            'div',
            { className: 'dr-chips' },
            h('button', {
              type: 'button',
              className: 'dr-btn dr-btn-small',
              disabled: busy,
              onClick: () => setForm(previous => ({
                ...previous,
                delaysText: DEFAULT_DELAYS_MS.join(', '),
              })),
            }, '恢复默认延迟'),
          ),
        ),
        h(
          Section,
          {
            title: '不重试的工具',
            desc: '多个工具名用逗号或空格分隔。名称必须与工具定义 name 完全一致，写错不会报错也不会生效；留空表示所有可包装的工具都会重试。',
          },
          h('input', {
            className: 'dr-input',
            type: 'text',
            inputMode: 'text',
            spellCheck: false,
            autoComplete: 'off',
            value: form.disabledToolsText,
            placeholder: 'apply_patch, write, edit',
            'aria-label': '不自动重试的工具名称',
            disabled: busy,
            onChange: (event) => setForm(previous => ({ ...previous, disabledToolsText: event.target.value })),
          }),
          h(
            'p',
            { className: 'dr-hint' },
            disabledTools.length === 0
              ? '当前没有排除任何工具；有副作用的工具请先写入这里。'
              : `将排除 ${disabledTools.length} 个工具：${disabledTools.join('、')}`,
          ),
        ),
        form.retryTools
          ? h(
            'div',
            { className: 'dr-warn' },
            '工具重试默认开启，写文件、打补丁、删除、安装、发送、支付等有副作用的工具，请先加入上方的“不重试的工具”。每次模型请求重试也会产生额外费用；密钥无效、余额不足、请求非法等永久性错误同样会按预算重试满。',
          )
          : null,
        h(
          'div',
          { className: 'dr-meta' },
          dirty
            ? h('span', { className: 'dr-notice' }, '有未保存的修改')
            : h('span', { className: 'dr-notice' }, '配置与当前生效值一致'),
          notice !== null
            ? h('span', {
              className: 'dr-notice',
              'data-kind': notice.kind,
              role: notice.kind === 'error' ? 'alert' : 'status',
              'aria-live': 'polite',
            }, notice.text)
            : null,
        ),
        h(
          'div',
          { className: 'dr-actions' },
          h('button', {
            type: 'button',
            className: 'dr-btn dr-btn-primary',
            disabled: busy || data === null || !dirty || !delaysValid,
            onClick: () => { void save() },
          }, busy ? '处理中…' : '保存并应用'),
          h('button', {
            type: 'button',
            className: 'dr-btn',
            disabled: busy || !dirty,
            onClick: () => setForm(savedForm),
          }, '还原修改'),
          h('button', {
            type: 'button',
            className: 'dr-btn',
            disabled: busy || data === null,
            onClick: () => setForm(formFromConfig(data?.defaults)),
          }, '填入默认值'),
          h('button', {
            type: 'button',
            className: 'dr-btn',
            disabled: busy,
            onClick: () => { void readState() },
          }, '重新读取'),
        ),
        h(About, { data }),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          ctx.slots.inject('settings.section', () =>
            ctx.slots.register(
              {
                name: 'settings.section',
                id: 'dsh-retry',
                order: 26,
                label: () => 'Dsh-Retry 自动重试',
              },
              RetrySettingsPage,
            ),
          )
        } catch (error) {
          console.warn(`[${PACKAGE_ID}] 注册设置页失败：`, error)
        }
      },
    }
  },
})
