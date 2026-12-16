import { el, btn, ib, sheet } from '../shared/ui.js'
import { shortcut } from '../shared/util.js'
import { scrollHost, textInEditor, insertText } from './adapter.js'

function unfurl(row) {
  if (!row?.body) return
  row.body.removeAttribute('data-gu-folded')
  row.body.removeAttribute('data-gu-code-fold')
  row.body.closest('[data-gu-cv]')?.setAttribute('data-gu-reveal', '')
}
export function jumpTo(row, anchor = null) {
  if (!row?.node.isConnected) return
  unfurl(row)
  const n = anchor || row.node
  const cv = n.closest('[data-gu-cv]') || row.body.closest('[data-gu-cv]')
  cv?.setAttribute('data-gu-reveal', '')
  n.scrollIntoView({ block: 'center', behavior: 'instant' })
  requestAnimationFrame(() => {
    if (!n.isConnected) return
    const r = n.getBoundingClientRect()
    if (r.height > innerHeight * 0.72 || r.top < 0) n.scrollIntoView({ block: 'start', behavior: 'instant' })
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      n.animate([{ backgroundColor: 'rgba(91,172,149,.25)' }, { backgroundColor: 'rgba(91,172,149,0)' }], {
        duration: 1100,
        easing: 'ease-out',
      })
    cv?.removeAttribute('data-gu-reveal')
  })
}
export function closestTurn(ctx) {
  if (!ctx.rows.length) return null
  let lo = 0,
    hi = ctx.rows.length - 1
  const target = innerHeight * 0.32
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (ctx.rows[mid].node.getBoundingClientRect().bottom < target) lo = mid + 1
    else hi = mid
  }
  return ctx.rows[lo]
}
export function travel(ctx, where) {
  const host = scrollHost(ctx.root)
  ctx.releaseScroll?.()
  if (['top', 'bottom'].includes(where)) {
    ctx.travelCursor = null
    if (host) host.scrollTo({ top: where === 'top' ? 0 : host.scrollHeight, behavior: 'instant' })
    return
  }
  const cursor = ctx.travelCursor
  const current = cursor?.node.isConnected && ctx.rows[cursor.n] === cursor ? cursor : closestTurn(ctx)
  if (!current) return
  const index =
    where === 'previous' ? Math.max(current.n - 1, 0) : Math.min(current.n + 1, ctx.rows.length - 1)
  ctx.travelCursor = ctx.rows[index]
  jumpTo(ctx.travelCursor)
}
export function mountReading(ctx, life) {
  let scroller,
    unsubscribe,
    restored = '',
    suppressUntil = 0,
    locked = false,
    lockedAt = 0,
    timeLastInput = 0
  let restoreTicket,
    setting = false,
    pos,
    styleOff,
    folded = false
  const restoreBtn = btn(
    '跟随回答',
    () => {
      release()
      travel(ctx, 'bottom')
    },
    { icon: 'down' },
  )
  const follow = el('div', { class: 'gu-scroll', hidden: true }, restoreBtn)
  const exit = el(
    'div',
    { class: 'gu-exit', hidden: true },
    btn('退出沉浸', () => toggle(false), { icon: 'shrink' }),
  )
  ctx.rootUI.append(follow, exit)
  function release() {
    locked = false
    follow.hidden = true
    ctx.held = false
  }
  function toggle(value = !folded) {
    folded = value
    styleOff?.()
    if (folded)
      styleOff = sheet(
        document,
        'bard-sidenav,.side-nav-menu-button,[data-gemini-sidebar],gu-sidebar{display:none!important}bard-sidenav-content{margin-inline:0!important;max-width:100%!important;width:100%!important} :is(.conversation-container,share-turn-viewer){max-width:min(840px,94%)!important;margin-inline:auto!important}',
      )
    exit.hidden = !folded
    ctx.immersive = folded
    if (folded) ctx.closePanel?.()
    ctx.emit('reader')
  }
  async function save(leavingKey = ctx.route?.key) {
    if (
      !ctx.opts.reader.restore ||
      !pos ||
      ctx.owner !== pos.owner ||
      !leavingKey ||
      leavingKey !== pos.key ||
      !life.active
    )
      return
    const data = pos
    pos = null
    if (data.ratio >= 0 && data.ratio <= 1)
      await ctx.call('meta', { ids: [data.key], patch: { progress: data.ratio } })
  }
  const saveLater = life.debounce(save, 900)
  async function restore() {
    if (
      !ctx.opts.reader.restore ||
      !ctx.owner ||
      !ctx.route?.key ||
      !scroller ||
      !ctx.rows.length ||
      ctx.streaming
    )
      return
    const key = ctx.route.key,
      owner = ctx.owner
    if (restored === key || ctx.pendingJump) return
    const stamp = ctx.routeVersion
    const n = await ctx.call('chat', { key })
    if (
      !life.active ||
      key !== ctx.route?.key ||
      owner !== ctx.owner ||
      stamp !== ctx.routeVersion ||
      restored === key ||
      ctx.pendingJump ||
      !n
    )
      return
    if (scroller.scrollHeight <= scroller.clientHeight + 4) return
    restored = key
    if (
      n.progress == null ||
      n.progress > 0.987 ||
      (timeLastInput && performance.now() - timeLastInput < 650)
    )
      return
    suppressUntil = performance.now() + 800
    scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * n.progress
  }
  function onScroll() {
    if (!scroller || !ctx.route) return
    if (!scroller.isConnected) {
      bind()
      return
    }
    const holding = locked && ctx.streaming && ctx.opts.reader.hold
    const tracking =
      ctx.opts.reader.restore &&
      ctx.route.key &&
      ctx.owner &&
      ctx.rows.length &&
      timeLastInput > 0 &&
      performance.now() > suppressUntil &&
      performance.now() - timeLastInput < 3000
    if (!holding && !tracking) return ctx.emit('view')
    const y = scroller.scrollTop
    const max = scroller.scrollHeight - scroller.clientHeight
    if (holding && max > 0) {
      if (performance.now() - timeLastInput < 190) {
        lockedAt = y
        if (max - y < 12) release()
      } else if (Math.abs(y - lockedAt) > 4 && !setting) {
        setting = true
        scroller.scrollTop = lockedAt
        life.frame(() => {
          setting = false
        })
      }
    }
    if (tracking && max > 1) {
      // The first intentional scroll wins even if the initial IDB read is still pending.
      restored = ctx.route.key
      restoreTicket?.()
      pos = { key: ctx.route.key, owner: ctx.owner, ratio: Math.max(0, Math.min(1, y / max)) }
      saveLater()
    }
    ctx.emit('view')
  }
  function bind() {
    const root = scrollHost(ctx.root)
    if (root !== scroller) {
      unsubscribe?.()
      scroller = root
      const target = root === document.scrollingElement ? document : root
      if (target) unsubscribe = life.on(target, 'scroll', onScroll, { passive: true })
    }
    restoreTicket?.()
    if (ctx.opts.reader.restore && ctx.route?.key && restored !== ctx.route.key)
      restoreTicket = life.later(restore, 520)
  }
  function input(e) {
    if (e.composedPath().includes(ctx.node) || !scroller) return
    if (e.type === 'keydown' && e.target?.closest?.('textarea,input,[contenteditable=true]')) return
    if (
      e.type !== 'keydown' &&
      scroller !== document.scrollingElement &&
      !e.composedPath().includes(scroller)
    )
      return
    ctx.travelCursor = null
    timeLastInput = performance.now()
    suppressUntil = 0
    if (!ctx.streaming || !ctx.opts.reader.hold) return
    if (e.deltaY < 0 || e.key === 'PageUp' || e.key === 'Home' || e.type === 'touchmove') {
      locked = true
      lockedAt = scroller.scrollTop
      follow.hidden = false
      ctx.held = true
    }
    if (e.key === 'End') release()
  }
  ctx.releaseScroll = release
  ctx.toggleReading = toggle
  // The immediately following rows event performs the binding once. Reading
  // styles between the root and rows events would lay out the previous chat.
  ctx.listen(life, 'rows', bind)
  ctx.listen(life, 'recordReady', bind)
  ctx.listen(life, 'route', (previous) => {
    restoreTicket?.()
    saveLater.cancel()
    if (previous?.slot === ctx.route?.slot && pos) life.run(save, previous.key)
    restored = ''
    pos = null
    suppressUntil = 0
    timeLastInput = 0
    ctx.travelCursor = null
    release()
  })
  ctx.listen(life, 'privacy', () => {
    saveLater.cancel()
    pos = null
    restored = ''
    timeLastInput = 0
    release()
  })
  ctx.listen(life, 'stream', (value) => {
    if (!value) release()
  })
  for (const event of ['wheel', 'touchmove', 'pointerdown'])
    life.on(document, event, input, { passive: true, capture: true })
  life.on(window, 'keydown', (e) => {
    if (e.key === 'Escape' && folded && !ctx.rootUI.querySelector('dialog[open]')) toggle(false)
    if (['Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown'].includes(e.key)) input(e)
  })
  ctx.listen(life, 'leaving', () => save())
  life.on(document, 'visibilitychange', () => {
    if (document.hidden) life.run(save)
  })
  life.use(() => {
    styleOff?.()
    ctx.immersive = false
    ctx.travelCursor = null
    ctx.releaseScroll = null
    ctx.toggleReading = null
    follow.remove()
    exit.remove()
    ctx.emit('reader')
  })
  bind()
}

export function mountDrafts(ctx, life) {
  let restored = '',
    cached = '',
    activeKey = '',
    owner = '',
    revision = 0,
    changing = false,
    pending = null
  const bar = el('div', { class: 'gu-restore', hidden: true })
  ctx.rootUI.append(bar)
  function key() {
    return ctx.route?.key || ctx.route?.path || ''
  }
  async function save() {
    const draft = pending
    if (!draft || !ctx.owner || draft.owner !== ctx.owner) return
    pending = null
    if (draft.value === cached) return
    const previous = cached
    cached = draft.value
    try {
      await ctx.call('scratch', { key: draft.key, value: draft.value })
    } catch (error) {
      if (life.active && ctx.owner === draft.owner && key() === draft.key && revision === draft.revision) {
        cached = previous
        pending = draft
        throw error
      }
    }
  }
  const later = life.debounce(save, 550)
  function input(e) {
    if (e.target === ctx.editor || ctx.editor?.contains(e.target)) {
      if (
        ctx.priorEditor === ctx.editor &&
        (!textInEditor(ctx.editor) ||
          (e.isTrusted && e.inputType === 'insertText' && textInEditor(ctx.editor).trim() === e.data))
      )
        ctx.priorEditor = null
      if (
        !ctx.owner ||
        owner !== ctx.owner ||
        !activeKey ||
        activeKey !== key() ||
        ctx.waitingForChat ||
        ctx.route?.shared ||
        ctx.priorEditor === ctx.editor ||
        changing
      )
        return
      bar.hidden = true
      revision++
      // The host can clear the editor before updating its SPA URL. Keep the last input,
      // never read the new conversation's editor when the debounced write fires.
      const ed = ctx.editor
      const simple =
        !ed.matches('textarea,input') &&
        (!ed.childElementCount ||
          (ed.childElementCount === 1 &&
            ed.firstElementChild.matches('p') &&
            !ed.firstElementChild.childElementCount))
      const value = simple ? ed.textContent.replace(/\n+$/, '') : textInEditor(ed)
      pending = { owner, key: activeKey, value, revision }
      later()
    }
  }
  async function load() {
    if (!ctx.editor || !ctx.owner || ctx.waitingForChat || !key() || ctx.route?.shared || !life.active) return
    if (ctx.priorEditor === ctx.editor && !textInEditor(ctx.editor).trim()) ctx.priorEditor = null
    if (restored === ctx.owner + ':' + key()) return
    activeKey = key()
    owner = ctx.owner
    restored = owner + ':' + activeKey
    const mark = revision
    const value = await ctx.call('scratch', { key: activeKey })
    if (
      !life.active ||
      key() !== activeKey ||
      ctx.owner !== owner ||
      mark !== revision ||
      !ctx.editor ||
      !value
    )
      return
    cached = value
    if (textInEditor(ctx.editor).trim()) return
    const apply = () => {
      if (ctx.owner !== owner || key() !== activeKey || textInEditor().trim()) return
      changing = true
      try {
        insertText(value)
        bar.hidden = true
      } finally {
        changing = false
      }
    }
    if (ctx.opts.restoreDraft) apply()
    else {
      bar.replaceChildren(
        el('span', '', value.length + ' 字草稿'),
        btn('恢复', apply, { cls: 'soft small' }),
        ib('close', '忽略本次恢复', () => {
          bar.hidden = true
        }),
      )
      bar.hidden = false
    }
  }
  ctx.listen(life, 'owner', () => {
    restored = ''
    cached = ''
    bar.hidden = true
    life.run(load)
  })
  ctx.listen(life, 'privacy', () => {
    pending = null
    restored = ''
    activeKey = ''
    revision++
    cached = ''
    bar.hidden = true
    later.cancel()
  })
  ctx.listen(life, 'recordReady', load)
  ctx.listen(life, 'rows', load)
  ctx.listen(life, 'route', (previous) => {
    if (previous?.slot === ctx.route?.slot && pending) life.run(save)
    pending = null
    activeKey = ''
    restored = ''
    cached = ''
    revision++
    bar.hidden = true
    later.cancel()
  })
  ctx.listen(life, 'controls', load)
  ctx.listen(life, 'sent', () => {
    pending = null
    cached = ''
    later.cancel()
    bar.hidden = true
  })
  life.on(document, 'input', input, { capture: true })
  ctx.listen(life, 'leaving', save)
  life.on(document, 'visibilitychange', () => {
    if (document.hidden) life.run(save)
  })
  life.use(() => {
    pending = null
    bar.remove()
  })
  life.run(load)
}
export function mountKeys(ctx, life) {
  const actions = {
    toggle: () => ctx.open('toggle'),
    search: () => ctx.open('search'),
    outline: () => ctx.open('outline'),
    prompts: () => ctx.open('prompts'),
    previous: () => travel(ctx, 'previous'),
    next: () => travel(ctx, 'next'),
    top: () => travel(ctx, 'top'),
    bottom: () => travel(ctx, 'bottom'),
    select: () => ctx.toggleSelection?.(),
    read: () => ctx.toggleReading?.(),
    export: () => ctx.exportJob('current'),
    settings: () => ctx.settings(),
  }
  const map = new Map(),
    opts = ctx.opts
  for (const [key, value] of Object.entries(opts.keys)) {
    if (!value) continue
    if (
      ['toggle', 'search', 'outline', 'prompts'].includes(key) &&
      (!opts.features.workspace || (['search', 'prompts'].includes(key) && !opts.features[key]))
    )
      continue
    if (
      (key === 'select' && !opts.features.selection) ||
      (key === 'export' && !opts.features.export) ||
      (key === 'read' && !opts.features.reading)
    )
      continue
    map.set(value, actions[key])
  }
  life.on(
    window,
    'keydown',
    (e) => {
      if (e.defaultPrevented || ctx.rootUI.querySelector('dialog[open]')) return
      const code = shortcut(e)
      if (!code || !map.has(code)) return
      if (
        e.target?.closest?.('input,textarea,[contenteditable=true]') &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey
      )
        return
      e.preventDefault()
      e.stopPropagation()
      ctx.task(map.get(code))
    },
    { capture: true },
  )
}
