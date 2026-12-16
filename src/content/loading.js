import { el, icon, ib } from '../shared/ui.js'
import { one, S, accountHint } from './adapter.js'
import { stamp } from '../shared/util.js'

// While the host is empty, render a small read-only excerpt in the extension
// shadow tree. No copied nodes ever enter the host conversation or its index.
export function mountLoading(ctx, life) {
  let card,
    pending,
    expire,
    blocked,
    seq = 0
  const clear = () => {
    seq++
    pending?.()
    expire?.()
    pending = expire = null
    card?.remove()
    card = null
  }
  const empty = () =>
    life.active &&
    !document.hidden &&
    ctx.route?.key &&
    !ctx.route.shared &&
    !ctx.rows.length &&
    !ctx.streaming &&
    !ctx.waitingForChat &&
    !one(S.turn) &&
    !one(S.fallbackAnswer, ctx.root) &&
    !one('dialog[open],[role=dialog][aria-modal=true],.error-container,[data-test-id="error-message"]')
  const place = () => {
    if (!card) return
    const r = (ctx.root || one(S.chat))?.getBoundingClientRect()
    const a = r?.width > 220 ? r.left : 0,
      b = r?.width > 220 ? r.right : innerWidth
    const right = Math.min(
      b,
      ctx.panelVisible
        ? (ctx.rootUI.querySelector('.gu-panel')?.getBoundingClientRect().left ?? b)
        : innerWidth,
    )
    card.style.setProperty('--center', (a + right) / 2 + 'px')
    card.style.setProperty('--room', Math.max(0, right - a - 38) + 'px')
    card.hidden = right - a < 270 || innerHeight < 380
  }
  const hide = () => {
    blocked = ctx.route
    clear()
  }
  async function show() {
    pending = null
    if (!empty() || blocked === ctx.route || card) return
    const token = ++seq,
      route = ctx.route,
      owner = ctx.owner,
      account = accountHint()
    const label = el('span', '', '正在加载对话…')
    const top = el('header', '', icon('history', 15), label, ib('close', '收起加载预览', hide, 'small'))
    card = el('div', { class: 'gu-loading' }, top, el('div', 'placeholder'), el('div', 'placeholder'))
    ctx.rootUI.append(card)
    place()
    expire = life.later(hide, 15000)
    if (!ctx.opts.features.search || !owner || ctx.temporary || !account || !owner.startsWith('user-')) return
    const saved = await ctx.call('excerpt', { key: route.key }).catch(() => null)
    if (
      !saved ||
      token !== seq ||
      route !== ctx.route ||
      ctx.owner !== owner ||
      accountHint() !== account ||
      !empty()
    )
      return
    label.textContent = '本机预览 · ' + stamp(saved.at) + ' · 等待网页更新'
    card.replaceChildren(
      top,
      ...saved.items.map((item) => el('p', item.role === 'user' ? 'question' : 'answer', item.text)),
    )
    place()
  }
  const start = () => {
    clear()
    if (ctx.route?.key && !ctx.route.shared && !ctx.rows.length && blocked !== ctx.route && !document.hidden)
      pending = life.later(show, 480)
  }
  ctx.listen(life, 'route', start)
  ctx.listen(life, 'privacy', clear)
  ctx.listen(life, 'owner', () => {
    if (!ctx.rows.length && ctx.route?.key && !ctx.temporary) start()
  })
  ctx.listen(life, 'rows', () => {
    if (ctx.rows.length && (card || pending)) hide()
  })
  ctx.listen(life, 'stream', (active) => {
    if (active) hide()
  })
  ctx.listen(life, 'surface', () => {
    if (card && !empty()) clear()
  })
  ctx.listen(life, 'root', place)
  ctx.listen(life, 'panel', place)
  life.on(window, 'resize', place, { passive: true })
  life.on(document, 'visibilitychange', () => (document.hidden ? clear() : start()))
  life.use(clear)
  start()
}
