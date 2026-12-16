import base from '../shared/base.css'
import { el, btn, ib, flex, line, hint, select, toggle, sheet, icon, badge, notice } from '../shared/ui.js'
import { normalizeOptions, MODES, THEMES } from '../shared/config.js'
import { quotaLabel, quotaSources, effectiveQuota, resetLabel } from '../shared/quota.js'
import { rpc, stamp } from '../shared/util.js'
import { darkLook } from '../content/theme.js'
import { useLanguage } from '../shared/locale.js'
const css =
  'body{width:348px;padding:16px 17px;font-size:13px;background:var(--gu-panel)}header{display:flex;align-items:center;gap:9px;padding-bottom:14px}header img{width:29px;height:29px;border-radius:8px}h1{font-size:16px;letter-spacing:-.45px}main{display:flex;flex-direction:column;gap:13px}header .switch-name{display:none}.section{display:grid;gap:10px;background:var(--gu-soft);padding:14px;border-radius:13px}.section .amount{font-size:20px;letter-spacing:-.4px;font-weight:650;color:var(--gu-accent)}.section .warn{color:var(--gu-warn)}.page{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.page .btn{justify-content:start}.fieldrow{display:flex;align-items:center;justify-content:space-between;gap:12px}.fieldrow select{width:162px;padding:6px 9px}.btn{font-size:13px}footer{display:flex;align-items:center;gap:5px;padding-top:12px;border-top:1px solid var(--gu-rule);margin-top:13px}footer .btn{font-size:12px;color:var(--gu-muted);padding:4px 7px}.notice{max-width:316px;bottom:12px}.meta{display:flex;align-items:center;gap:6px;color:var(--gu-muted);font-size:12px}progress{width:100%;height:5px;accent-color:var(--gu-accent)}.dark-toggle{height:25px}.brand{display:flex;align-items:center;gap:8px}.quick{display:flex;gap:6px;flex-wrap:wrap}.quick .btn{padding:5px 9px;font-size:12px}'
sheet(document, base + '\n' + css)
const header = el('header', ''),
  main = el('main', ''),
  footer = el('footer', '')
document.body.append(header, main, footer)
const toast = notice(document.body)
let opts, tab
let revision = 0
let writes = Promise.resolve()
const settings = () => chrome.runtime.openOptionsPage()
function goGemini() {
  chrome.tabs.create({ url: 'https://gemini.google.com/app' })
}
async function talk(gu, params = {}) {
  if (!tab?.id) return null
  return chrome.tabs.sendMessage(tab.id, { gu, ...params }).catch(() => null)
}
async function open(section) {
  const reply = await talk(section === 'export' ? 'export' : 'open', { section })
  if (reply?.ok) window.close()
  else toast(reply?.error || '请刷新 Gemini 页面后再试', 'error')
}
async function update(patch) {
  const ticket = ++revision
  const saving = writes.then(() => rpc('settings', { patch }))
  writes = saving.catch(() => {})
  try {
    opts = await saving
    if (ticket === revision) await render(ticket)
  } catch (e) {
    if (ticket !== revision) return
    await render(ticket)
    toast(e.message, 'error')
  }
}
async function render(ticket = ++revision) {
  document.documentElement.toggleAttribute(
    'data-dark',
    darkLook(opts.features.theme ? opts.look : { theme: 'native' }),
  )
  const f = opts.features
  header.replaceChildren(
    el('img', { src: 'icon/48.png', alt: '' }),
    el('h1', '', 'Gemini Ultimate'),
    flex(),
    toggle('启用全部增强', opts.enabled, (v) => update({ enabled: v })),
  )
  // Prepare data before replacing the visible view. Never let a slow read
  // from the previous settings append active controls to a paused popup.
  const site = opts.enabled ? await talk('status') : null
  if (ticket !== revision) return
  const usage = site?.available && f.quota ? await talk('usage') : null
  if (ticket !== revision) return
  footer.replaceChildren(
    btn('完整设置', settings, { icon: 'settings' }),
    flex(),
    el('span', 'hint', 'v' + chrome.runtime.getManifest().version),
    ib(
      'reset',
      opts.enabled ? '暂停并恢复原生界面' : '恢复增强',
      () => update({ enabled: !opts.enabled }),
      'small',
    ),
  )
  main.replaceChildren()
  if (!opts.enabled) {
    main.append(
      el(
        'div',
        'section',
        el('h3', '', '增强已暂停'),
        hint('Gemini 将使用原生界面，已保存的本机资料与偏好保持不变。'),
      ),
      btn('恢复增强', () => update({ enabled: true }), { cls: 'primary full' }),
    )
    return
  }
  if (!site?.available) {
    main.append(
      el(
        'div',
        'section',
        el('h3', '', '在 Gemini 中使用'),
        hint('如果已经打开 Gemini，请在安装或更新后刷新一次页面。'),
      ),
      btn('打开 Gemini', goGemini, { icon: 'arrow', cls: 'primary full' }),
    )
  } else {
    let item = effectiveQuota(site.quota)
    const group = el(
      'div',
      'section',
      line(
        icon('model', 17),
        el('strong', 'cut flex', site.model || '模型未知'),
        site.temporary ? badge('临时空间') : badge('本机空间', 'good'),
      ),
    )
    if (f.quota) {
      const detail = el('div', 'stack')
      const redraw = () => {
        detail.replaceChildren(
          line(
            el('span', 'amount' + (item?.exhausted ? ' warn' : ''), quotaLabel(item, opts.quota.style)),
            flex(),
            badge(quotaSources[item?.source || 'unknown']),
          ),
        )
        if (item?.percent != null)
          detail.append(el('progress', { max: 100, value: item.percent, 'aria-label': '剩余额度百分比' }))
        if (item?.reset) detail.append(hint(resetLabel(item)))
        if (item?.at && item.source !== 'estimate') detail.append(hint('读取于 ' + stamp(item.at)))
      }
      if (site.quotas?.length > 1 || (site.quotas?.length && item?.label !== site.model)) {
        const choices = Object.fromEntries(
          site.quotas.map((q, i) => [
            String(i),
            [...new Set([q.label, q.feature, q.window].filter(Boolean))].join(' · '),
          ]),
        )
        if (!item) choices.current = '当前模型'
        const initial = item
          ? String(site.quotas.findIndex((v) => v.at === item.at && v.label === item.label))
          : 'current'
        group.append(
          select(
            choices,
            initial,
            (v) => {
              item = effectiveQuota(site.quotas[+v])
              redraw()
            },
            { 'aria-label': '选择额度项' },
          ),
        )
      }
      redraw()
      group.append(detail)
      if (usage?.totals)
        group.append(
          el(
            'div',
            'meta',
            '本机今天发送 ' + usage.totals[0] + ' 次',
            flex(),
            f.workspace ? btn('查看用量', () => open('model'), { cls: 'small soft', icon: 'right' }) : null,
          ),
        )
    } else group.append(hint('本页 ' + (site.count || 0) + ' 条消息'))
    main.append(group)
    if (f.workspace)
      main.append(btn('打开工作台', () => open('home'), { icon: 'panel', cls: 'primary full' }))
    const actions = [
      f.workspace && f.search && ['搜索历史', 'search', 'search'],
      f.workspace && f.library && ['文件夹', 'folder', 'library'],
      f.workspace && f.prompts && ['提示词', 'spark', 'prompts'],
      f.export && ['导出对话', 'download', 'export'],
    ].filter(Boolean)
    if (actions.length)
      main.append(
        el(
          'div',
          'page',
          actions.map(([name, glyph, key]) =>
            btn(name, () => open(key), {
              icon: glyph,
              cls: 'secondary',
              disabled: key === 'export' && !site.count,
            }),
          ),
        ),
      )
    if (site.compat) main.append(hint(site.compat))
    if (site.issues && f.workspace)
      main.append(
        btn('检查 ' + site.issues + ' 项兼容性提示', () => open('health'), {
          icon: 'info',
          cls: 'secondary',
        }),
      )
  }
  if (f.performance)
    main.append(
      el(
        'label',
        'fieldrow',
        '渲染模式',
        select(MODES, opts.mode, (mode) => update({ mode })),
      ),
    )
  if (f.theme)
    main.append(
      el(
        'label',
        'fieldrow',
        '页面主题',
        select(THEMES, opts.look.theme, (theme) => update({ look: { theme } })),
      ),
    )
}
async function start() {
  ;[tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  opts = normalizeOptions((await chrome.storage.local.get('prefs')).prefs)
  await useLanguage(opts.language)
  await render()
}
start().catch((e) => {
  main.replaceChildren(el('p', 'form-error', e.message), btn('打开设置', settings, { cls: 'secondary' }))
})
