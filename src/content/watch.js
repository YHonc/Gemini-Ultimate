import {
  S,
  one,
  own,
  hostNode,
  rootOf,
  editor,
  listTurns,
  accountHint,
  modelButton,
  modelName,
  visible,
  sideEntries,
  readTitle,
  readText,
} from './adapter.js'
import { routeInfo, shellOnly } from '../shared/library.js'

export function monitor(ctx, life) {
  let scanTicket,
    watcher,
    structural = true,
    widgets = true,
    sideDirty = true,
    settlePending = false,
    routeStamp = location.pathname
  let cache = new WeakMap(),
    nameHint = accountHint(),
    lastSide = null,
    held = null,
    revision = 0
  const dirty = new Set(),
    changes = new Set()
  // Announce the beginning of a scroll once. Subsequent events only renew
  // the quiet period. Never read geometry on this path.
  const rest = life.debounce(() => {
    ctx.scrolling = false
    if (!document.hidden) ctx.emit('scrollRest')
  }, 95)
  life.on(
    document,
    'scroll',
    (event) => {
      const n = event.target
      if (!ctx.root || (n !== document && n !== ctx.root && !n.contains?.(ctx.root))) return
      if (!ctx.scrolling) {
        ctx.scrolling = true
        ctx.emit('scrollStart')
      }
      rest()
    },
    { capture: true, passive: true },
  )
  ctx.rowFor = (node) => {
    for (let n = node; n && n !== ctx.root; n = n.parentElement) {
      const item = cache.get(n)
      if (item && ctx.rows[item.n] === item && item.node.isConnected) return item
    }
    return null
  }
  const impacts = S.turn + ',' + S.history + ',' + S.chat + ',' + S.fallbackAnswer
  const controls = [
    S.account,
    S.stop,
    S.model,
    S.option,
    S.levelMenu,
    S.quota,
    S.quotaSurface,
    S.notice,
    S.input,
    S.side,
    S.sideList,
    S.topBar,
    S.topShare,
    S.topMenu,
  ].join(',')
  const keyOf = () => routeInfo(location.href)
  function broadcastRoute(force = false) {
    if (!force && routeStamp === location.pathname) return false
    const old = ctx.route,
      route = keyOf()
    routeStamp = location.pathname
    if (!force && old?.path === route?.path) return false
    rest.cancel()
    ctx.scrolling = false
    const first = old?.key && ctx.rows[0]?.node
    held =
      old?.key !== route?.key && first?.isConnected
        ? { first, when: performance.now(), label: ctx.rows[0].label, slot: old.slot }
        : null
    if (old?.slot !== route?.slot) {
      ctx.lastAccountRows = ctx.rows.map((r) => r.node)
      ctx.lastAccountSide = ctx.sideRows.map((r) => r.node)
    }
    ctx.route = route
    ctx.title = ''
    ctx.rows = []
    ctx.root = null
    ctx.sideRows = []
    ctx.routeVersion++
    ctx.metrics.routeStart = performance.now()
    ctx.metrics.firstMessage = null
    ctx.metrics.firstEditor = null
    ctx.metrics.firstHistory = null
    dirty.clear()
    changes.clear()
    cache = new WeakMap()
    ctx.emit('route', old)
    ctx.lastAccountRows = null
    ctx.lastAccountSide = null
    structural = widgets = sideDirty = true
    queue()
    for (const delay of [160, 650, 2200])
      life.later(() => {
        if (route === ctx.route) {
          structural = widgets = sideDirty = true
          queue()
        }
      }, delay)
    return true
  }
  function rescan() {
    scanTicket = null
    if (document.hidden) return
    if (broadcastRoute()) return
    const start = performance.now()
    // In-place navigation often leaves the old subtree in the document for
    // another frame. Avoid running all control queries over that stale page.
    if (
      held &&
      structural &&
      held.first.isConnected &&
      held.label === readText(one(S.userBody, held.first) || held.first, 125) &&
      performance.now() - held.when < 120 &&
      ctx.route?.slot === held.slot
    )
      return
    if (widgets || structural) {
      const hint = accountHint()
      if (hint !== nameHint) {
        nameHint = hint
        life.run(ctx.accountChanged, hint)
      }
      const prev = ctx.streaming
      const stop = (ctx.editor?.isConnected && one(S.stop, ctx.editor.closest(S.inputWrap))) || one(S.stop)
      ctx.streaming = !!(stop && visible(stop))
      const trigger = modelButton()
      const name = modelName(trigger)
      const input = shellOnly(ctx.route) ? null : editor()
      const changed = ctx.editor !== input || ctx.trigger !== trigger || ctx.model !== name
      ctx.editor = input
      if (input) ctx.metrics.firstEditor ??= performance.now() - ctx.metrics.routeStart
      ctx.trigger = trigger
      const lastModel = ctx.model
      ctx.model = name
      if (changed) ctx.emit('controls', lastModel)
      if (prev !== ctx.streaming) ctx.emit('stream', ctx.streaming)
      ctx.emit('surface')
      widgets = false
    }
    const side = sideDirty ? one(S.side) : lastSide
    if (sideDirty || lastSide !== side) {
      ctx.side = lastSide = side
      ctx.sideRows =
        ctx.opts.features.library || ctx.opts.features.search
          ? sideEntries(side).filter((entry) => !ctx.foreign.has(entry.node))
          : []
      sideDirty = false
      if (ctx.sideRows.length) ctx.metrics.firstHistory ??= performance.now() - ctx.metrics.routeStart
      ctx.emit('side')
    }
    if (structural) {
      const root = shellOnly(ctx.route) ? null : rootOf()
      if (root !== ctx.root) {
        ctx.root = root
        ctx.emit('root')
      }
      if (
        held &&
        held.first.isConnected &&
        root?.contains(held.first) &&
        held.label === readText(one(S.userBody, held.first) || held.first, 125)
      ) {
        // An SPA URL can change several frames before Angular replaces the previous conversation.
        if (performance.now() - held.when > 11000) ctx.compat = '页面仍在显示旧对话，已暂停新地址的索引'
        structural = false
        return
      }
      held = null
      for (const row of dirty) row.dirty = true
      const observed = ctx.route ? listTurns(root, cache) : []
      ctx.rows = observed.filter((r) => !ctx.foreign.has(r.node))
      if (ctx.rows.length) {
        ctx.waitingForChat = false
        ctx.metrics.firstMessage ??= performance.now() - ctx.metrics.routeStart
      }
      if (ctx.rows.length !== observed.length)
        ctx.rows.forEach((r, i) => {
          r.n = i
        })
      if (ctx.rows.length || ctx.editor) ctx.compat = ''
      ctx.metrics.scans++
      for (const row of ctx.rows) {
        if (row.dirty || !row.rev) {
          row.rev = ++revision
          row.dirty = false
          changes.add(row)
        }
      }
      const lastTitle = ctx.title
      ctx.title = ctx.waitingForChat
        ? ''
        : ctx.untrustedTitle && ctx.untrustedTitle === document.title
          ? ctx.sideRows.find((c) => c.id === ctx.route?.key)?.title ||
            ctx.rows.find((r) => r.role === 'user')?.label ||
            '未命名对话'
          : readTitle(ctx.rows, ctx.sideRows)
      structural = false
      dirty.clear()
      ctx.emit('rows', changes)
      changes.clear()
      if (ctx.title !== lastTitle) ctx.emit('title')
    }
    const took = performance.now() - start
    ctx.metrics.maxScan = Math.max(ctx.metrics.maxScan, took)
    ctx.metrics.totalScan += took
    ctx.metrics.batches++
    if (settlePending) {
      settlePending = false
      ctx.emit('settled')
    }
  }
  function queue() {
    if (!scanTicket && !document.hidden) scanTicket = life.frame(rescan)
  }
  const quiet = life.debounce(() => {
    // Only a changed turn needs new content metadata when text is streamed in place.
    // A structural replacement still goes through the ordered root scan below.
    if (
      !structural &&
      dirty.size &&
      [...dirty].every((r) => r.node.isConnected && r.body.isConnected && r.body !== r.node && r.stable)
    ) {
      for (const row of dirty) {
        row.rev = ++revision
        row.label = readText(row.body, 125)
      }
      ctx.emit('rows', dirty)
      dirty.clear()
    } else if (dirty.size) structural = true
    widgets = settlePending = true
    queue()
  }, 550)
  const slowSide = life.debounce(() => {
    sideDirty = true
    queue()
  }, 200)
  const slowControls = life.debounce(() => {
    widgets = true
    queue()
  }, 100)
  const streamPulse = life.debounce(() => {
    ctx.emit('streamChange')
  }, 160)
  const touchStream = () => {
    if (!ctx.streaming) slowControls()
    streamPulse()
    quiet()
  }
  function mutations(records) {
    if (!life.active) return
    ctx.metrics.mutations++
    if (routeStamp !== location.pathname) {
      broadcastRoute()
      return
    }
    if (document.hidden) {
      structural = widgets = sideDirty = true
      return
    }
    let menuChanged = false,
      pulse = false,
      panels = false
    for (const m of records) {
      const t = hostNode(m.target)
      if (!t || own(t)) continue
      if (
        m.type === 'childList' &&
        m.addedNodes.length + m.removedNodes.length > 0 &&
        [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 1 && n.hasAttribute('data-gu-ui'))
      )
        continue
      const row = t.closest(S.turn)
      if (row && cache.has(row)) {
        if (
          m.type === 'childList' &&
          row.matches(S.user) &&
          (row.querySelector(S.editPrompt) ||
            [...m.removedNodes].some(
              (n) => n.nodeType === 1 && (n.matches(S.editPrompt) || n.querySelector(S.editPrompt)),
            ))
        ) {
          structural = widgets = true
          ctx.emit('editing', cache.get(row))
        }
        dirty.add(cache.get(row))
        pulse = true
        continue
      }
      if (
        m.type === 'attributes' &&
        ['aria-label', 'data-email', 'data-model-name'].includes(m.attributeName)
      ) {
        panels = true
        continue
      }
      if (t.closest(S.input) || t.closest('.ql-clipboard')) continue
      if (m.type === 'childList' && !menuChanged) {
        const menuSelector =
          '[role=menu],.cdk-overlay-pane,gem-menu,.mat-mdc-menu-panel,settings-menu,settings-menu-content'
        if (
          t.closest(menuSelector) ||
          [...m.addedNodes, ...m.removedNodes].some(
            (n) =>
              n.nodeType === 1 &&
              (n.matches(menuSelector) ||
                (!ctx.root?.contains(t) && !ctx.side?.contains(t) && n.querySelector(menuSelector))),
          )
        )
          menuChanged = true
      }
      if (ctx.side?.contains(t)) {
        if (
          !ctx.sideRows.length &&
          !sideDirty &&
          m.type === 'childList' &&
          m.addedNodes.length &&
          ctx.side.querySelector(S.row)
        )
          sideDirty = true
        else slowSide()
        if (t.closest(S.account)) panels = true
        continue
      }
      if (ctx.route?.view === 'usage') {
        slowControls()
        continue
      }
      if (
        t.closest(
          S.quota + ',' + S.quotaSurface + ',' + S.model + ',' + S.notice + ',' + S.option + ',' + S.account,
        )
      ) {
        panels = true
        continue
      }
      if (m.type === 'attributes') {
        if (['aria-busy', 'data-streaming', 'aria-disabled'].includes(m.attributeName)) panels = true
        continue
      }
      if (m.type === 'characterData') {
        if (t.localName === 'title') {
          structural = true
          queue()
        }
        continue
      }
      if (ctx.root?.contains(t)) {
        structural = true
        panels = true
        pulse = true
        continue
      }
      for (const n of [...m.addedNodes, ...m.removedNodes])
        if (n.nodeType === 1) {
          if (n.matches(impacts) || n.querySelector(impacts)) {
            structural = true
            pulse = true
          }
          if (n.matches(controls) || n.querySelector(controls)) {
            panels = true
            if (!ctx.side?.isConnected || n.matches(S.side)) sideDirty = true
          }
        }
    }
    if (menuChanged) ctx.emit('menuSurface')
    if (pulse) touchStream()
    if (panels) widgets = true
    if (widgets || structural || sideDirty) queue()
  }
  const run = () => {
    structural = widgets = sideDirty = true
    queue()
  }
  ctx.refresh = run
  watcher = new MutationObserver((records) => life.run(mutations, records))
  watcher.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      'aria-label',
      'aria-disabled',
      'data-streaming',
      'aria-busy',
      'data-model-name',
      'data-thinking-level',
      'data-email',
      'aria-valuenow',
      'aria-valuemax',
      'aria-valuetext',
      'data-timestamp',
      'data-message-timestamp',
      'data-duration-ms',
      'data-output-tokens',
      'datetime',
    ],
  })
  life.use(() => {
    watcher.disconnect()
    ctx.scrolling = false
    dirty.clear()
    changes.clear()
    cache = new WeakMap()
    ctx.rows = []
    ctx.root = null
    ctx.side = null
    ctx.editor = null
    ctx.trigger = null
    ctx.sideRows = []
    ctx.refresh = null
  })
  if (window.navigation) life.on(window.navigation, 'currententrychange', () => broadcastRoute())
  life.on(window, 'popstate', () => broadcastRoute())
  life.on(window, 'pageshow', run)
  life.on(document, 'visibilitychange', () => {
    if (!document.hidden) run()
  })
  life.on(window, 'focus', () => {
    if (!ctx.editor?.isConnected || !ctx.root?.isConnected) run()
  })
  ctx.route = keyOf()
  run()
  life.later(() => {
    if (!ctx.editor && !ctx.rows.length && ctx.route && !shellOnly(ctx.route)) {
      ctx.compat = ctx.route.shared
        ? '分享内容尚未加载，或链接已失效'
        : '暂未识别到输入框或消息，请检查页面是否加载完成'
      ctx.emit('compat')
    }
  }, 12000)
}
