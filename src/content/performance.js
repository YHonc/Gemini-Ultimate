import { sheet } from '../shared/ui.js'
import { hasInfoLine, infoLineHeight } from '../shared/metrics.js'
import { scrollHost } from './adapter.js'

// Documents restored by the browser can already contain a complete thread
// when settings arrive. Keep its measured scroll range for first paint, then
// hand over to the normal, exact themed measurements in small idle groups.
export function warmThread(opts) {
  if (
    !opts.enabled ||
    !opts.features.performance ||
    opts.mode === 'native' ||
    !opts.features.theme ||
    opts.look.theme === 'native' ||
    document.hidden ||
    !CSS.supports('content-visibility', 'auto') ||
    !CSS.supports('contain-intrinsic-block-size', 'auto 50px') ||
    !document.body
  )
    return
  const turns = document.getElementsByTagName('model-response')
  if (turns.length < 36) return
  const staging = new Map()
  const protectedContent =
    'iframe,video,audio,textarea,[contenteditable=true],[aria-expanded=true],dialog[open],details[open]'
  const settings = opts.features.stats ? opts.activity : {}
  const reserved =
    ['user', 'assistant'].filter((role) => hasInfoLine(role, settings, opts.page.answerActions)).length *
    infoLineHeight
  const group = opts.mode === 'auto' && !location.pathname.includes('/share/') && turns.length >= 80
  // A restored thread may already have thousands of siblings laid out. Keep
  // a whole question and answer together until its own sizing pass. If the
  // host isn't an ordinary block with one pair, only stage the answer body.
  for (let i = 0; i < turns.length - 2; i++) {
    const body = turns[i].querySelector('.markdown-main-panel,.markdown')
    if (
      !body ||
      body.closest('model-thoughts,thinking-process,[contenteditable=true]') ||
      body.querySelector(protectedContent) ||
      body.hasAttribute('data-gu-first') ||
      body.style.getPropertyValue('contain-intrinsic-block-size')
    )
      continue
    let target = body
    let height
    const pair = group && body.closest('.conversation-container,conversation-container,[data-gu-turn-pair]')
    if (
      pair &&
      pair.querySelectorAll('model-response').length === 1 &&
      pair.querySelectorAll('user-query').length === 1 &&
      !pair.contains(document.activeElement) &&
      !pair.querySelector(protectedContent) &&
      !pair.matches('[data-gu-ui],[data-gu-first],[contenteditable=true]') &&
      !pair.style.getPropertyValue('contain-intrinsic-block-size')
    ) {
      const style = getComputedStyle(pair)
      if (/^(block|flow-root)$/.test(style.display) && /^(relative|static)$/.test(style.position)) {
        const contentHeight =
          pair.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
        if (contentHeight > 80) {
          target = pair
          height = contentHeight + reserved
        }
      }
    }
    height ??= body.offsetHeight
    if (height > 80) staging.set(body, { target, height, hadStyle: target.hasAttribute('style') })
  }
  if (!staging.size) return
  const release = sheet(
    document,
    '[data-gu-first]{content-visibility:auto!important}[data-gu-first=pair]:focus-within{content-visibility:visible!important}@media print{[data-gu-first]{content-visibility:visible!important}}',
  )
  const prop = 'contain-intrinsic-block-size'
  for (const [body, item] of staging) {
    const { target, height } = item
    target.setAttribute('data-gu-first', target === body ? 'body' : 'pair')
    target.style.setProperty(prop, 'auto ' + height + 'px', 'important')
    item.value = target.style.getPropertyValue(prop)
  }
  const restore = (body) => {
    const item = staging.get(body)
    if (!staging.delete(body)) return
    const { target, hadStyle, value } = item
    if (
      target.style.getPropertyValue(prop) === value &&
      target.style.getPropertyPriority(prop) === 'important'
    )
      target.style.removeProperty(prop)
    // Synchronize Chromium's lazily serialized style attribute before removing
    // the last declaration, otherwise a later read can recreate style="".
    if (!hadStyle && !target.getAttribute('style')) target.removeAttribute('style')
    target.removeAttribute('data-gu-first')
    if (!staging.size) release()
  }
  const clear = () => {
    for (const n of staging.keys()) restore(n)
  }
  return { staging, restore, clear }
}

export function strategy(mode, count, heavy = false) {
  if (mode !== 'auto') return mode
  if (count >= 160) return 'extreme'
  if (count >= 48) return 'fast'
  if (count >= 16 || heavy) return 'balanced'
  return 'native'
}
const rules =
  '[data-gu-sizing]{contain:layout style!important}' +
  '[data-gu-cv]{content-visibility:auto!important}' +
  '[data-gu-cached] [data-gu-cv=turn]{content-visibility:visible!important;contain:layout style!important}' +
  '[data-gu-cv]:focus-within,[data-gu-cv]:target,[data-gu-reveal]{content-visibility:visible!important}' +
  '@media print{[data-gu-cv]{content-visibility:visible!important;contain:none!important;contain-intrinsic-size:none!important}}'
const originalSize = new WeakMap()
function reset(n) {
  n.removeAttribute('data-gu-cv')
  const original = originalSize.get(n)
  if (original && n.style.getPropertyValue('contain-intrinsic-block-size') === original.gu) {
    if (original.value) n.style.setProperty('contain-intrinsic-block-size', original.value, original.priority)
    else n.style.removeProperty('contain-intrinsic-block-size')
    if (!original.hadStyle && !n.getAttribute('style')) n.removeAttribute('style')
  }
  originalSize.delete(n)
}
export function mountPerformance(ctx, life) {
  const warm = ctx.warm
  ctx.warm = null
  const marked = new Set()
  let lane = null,
    stableTicket = null,
    lastWidth = 0,
    cooldown = false
  const keepLayout = (set) => {
    if (!lane || settings !== 'auto') return
    if (
      set &&
      (document.hidden ||
        ctx.streaming ||
        ctx.scrolling ||
        !lane.isConnected ||
        cooldown ||
        ctx.rows.length > 2200 ||
        ctx.rows.length < 32)
    )
      return
    if (set === lane.hasAttribute('data-gu-cached')) return
    lane.toggleAttribute('data-gu-cached', set)
    state.cached = set
    ctx.emit('perf')
  }
  const loosen = () => {
    if (settings !== 'auto' || !lane) return
    stableTicket?.()
    cooldown = true
    keepLayout(false)
    stableTicket = life.later(() => {
      stableTicket = null
      cooldown = false
      keepLayout(true)
    }, 760)
  }
  const widthWatch = new ResizeObserver((entries) => {
    const w = entries.at(-1).contentRect.width
    if (lastWidth && Math.abs(w - lastWidth) > 0.5) loosen()
    lastWidth = w
  })
  const preparing = new Set()
  const unstage = () => {
    for (const node of preparing) node.removeAttribute('data-gu-sizing')
    preparing.clear()
  }
  let ticket, observer, measure
  const settings = ctx.opts.mode
  const capable =
    CSS.supports('content-visibility', 'auto') && CSS.supports('contain-intrinsic-block-size', 'auto 50px')
  const state = (ctx.perf = { mode: 'native', tagged: 0, skipped: 0, capable })
  if (!capable) {
    warm?.clear()
    ctx.error('性能优化', Error('浏览器缺少离屏布局支持，已回到原生模式'))
    return
  }
  life.use(sheet(document, rules))
  function clear() {
    stableTicket?.()
    stableTicket = null
    cooldown = false
    widthWatch.disconnect()
    keepLayout(false)
    lane = null
    lastWidth = 0
    warm?.clear()
    ticket?.()
    measure?.()
    observer?.disconnect()
    unstage()
    for (const n of marked) reset(n)
    marked.clear()
    state.mode = 'native'
    state.tagged = 0
    state.skipped = 0
  }
  // One measurement pass before introducing containment prevents shrinking the scroll range.
  // Previously measured heights stay valid until Chromium establishes its intrinsic auto size.
  function sync() {
    ticket?.()
    measure?.()
    if (document.hidden || !ctx.root || !ctx.rows.length) {
      if (!ctx.rows.length) clear()
      return
    }
    const rows = ctx.rows
    const large =
      rows.length < 16 && rows.some((r) => r.role === 'assistant' && r.body.childElementCount >= 38)
    const mode = strategy(settings, rows.length, large)
    if (mode === 'native') {
      if (marked.size || warm?.staging.size) clear()
      return
    }
    const keep = mode === 'extreme' ? 2 : mode === 'fast' ? 4 : 8
    const targets = new Map()
    const scroller = scrollHost(ctx.root)
    if (settings === 'auto' && lane !== ctx.root) {
      keepLayout(false)
      widthWatch.disconnect()
      lane = ctx.root
      widthWatch.observe(lane)
      lastWidth = 0
    }
    keepLayout(true)
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      const stable = i < rows.length - keep
      if (!stable && (!large || (ctx.streaming && i === rows.length - 1))) continue
      if (r.role === 'user' && (mode !== 'extreme' || (r.label.length < 100 && r.body.childElementCount < 6)))
        continue
      if (r.role === 'assistant' && r.body.childElementCount >= 38 && (large || mode !== 'balanced')) {
        for (const block of r.body.children)
          if (
            block.matches('p,li,ul,ol,blockquote,pre,code-block,table,div.math-block,div.table-block') &&
            !block.closest('[contenteditable=true]')
          )
            targets.set(block, 'block')
      } else if (stable && r.body !== scroller && !r.body.closest('[contenteditable=true]'))
        targets.set(r.body, 'turn')
    }
    for (const n of marked)
      if (!targets.has(n) || !n.isConnected) {
        reset(n)
        marked.delete(n)
      }
    const candidates = [...targets].filter(([n]) => !marked.has(n))
    if (warm?.staging.size) {
      for (const n of warm.staging.keys()) if (!targets.has(n)) warm.restore(n)
    }
    state.mode = mode
    state.tagged = marked.size
    observer?.disconnect()
    unstage()
    if (!candidates.length) return
    let cursor = 0
    const step = () => {
      if (document.hidden || !life.active) return
      if (ctx.scrolling) {
        pending = true
        return
      }
      const stop = warm?.staging.size ? Math.min(cursor + 24, candidates.length) : candidates.length
      const next = () => {
        unstage()
        if (cursor < candidates.length) measure = life.idle(step, 400)
      }
      // Read sizes during the browser's own layout. Do not force one layout per idle batch.
      const sizes = []
      observer = new ResizeObserver((entries, ro) => {
        ro.disconnect()
        if (observer === ro) observer = null
        if (!life.active || document.hidden) return unstage()
        for (const entry of entries) {
          const n = entry.target,
            kind = targets.get(n),
            height = entry.contentRect.height
          if (!kind || height < (kind === 'block' ? 30 : 54) || !n.isConnected) continue
          sizes.push([n, kind, height])
        }
        if (!sizes.length) return next()
        measure = life.frame(() => {
          unstage()
          if (document.hidden) return
          for (const [n, kind, height] of sizes) {
            if (!n.isConnected) continue
            const name = 'contain-intrinsic-block-size'
            const original = {
              hadStyle: n.hasAttribute('style'),
              value: n.style.getPropertyValue(name),
              priority: n.style.getPropertyPriority(name),
            }
            n.style.setProperty(name, 'auto ' + height + 'px', 'important')
            original.gu = n.style.getPropertyValue(name)
            originalSize.set(n, original)
            n.dataset.guCv = kind
            marked.add(n)
          }
          state.tagged = marked.size
          sizes.length = 0
          ctx.emit('perf')
          next()
        })
      })
      for (; cursor < stop; cursor++) {
        const [n] = candidates[cursor]
        warm?.restore(n)
        if (n.isConnected && !n.querySelector('iframe,video,audio,textarea,[contenteditable=true]')) {
          // Auto containment establishes an independent block formatting context.
          // Measure under the same conditions so child margins will not be lost
          // progressively as previously skipped answers enter the viewport.
          n.setAttribute('data-gu-sizing', '')
          preparing.add(n)
          observer.observe(n)
        }
      }
      if (!preparing.size) {
        observer.disconnect()
        observer = null
        next()
      }
    }
    step()
  }
  const queue = () => {
    ticket?.()
    if (ctx.scrolling) {
      pending = true
      return
    }
    pending = false
    ticket = life.idle(sync, 800)
  }
  let pending = false
  ctx.listen(life, 'scrollRest', () => {
    if (pending) queue()
    else if (!stableTicket && !state.cached) keepLayout(true)
  })
  ctx.listen(life, 'stream', loosen)
  ctx.listen(life, 'streamChange', loosen)
  ctx.listen(life, 'panel', loosen)
  ctx.listen(life, 'reader', loosen)
  life.on(window, 'resize', loosen, { passive: true })
  ctx.listen(life, 'rows', queue)
  // Gemini updates the URL before replacing the old DOM. Keep its existing
  // layout until the new rows arrive rather than reflowing the departing chat.
  ctx.listen(life, 'route', () => {
    ticket?.()
    observer?.disconnect()
    measure?.()
    stableTicket?.()
    stableTicket = null
    cooldown = false
    const version = ctx.routeVersion
    ticket = life.later(() => {
      if (version === ctx.routeVersion && !ctx.rows.length) clear()
    }, 1100)
  })
  ctx.listen(life, 'settled', queue)
  ctx.listen(life, 'theme', () => {
    clear()
    queue()
  })
  life.on(document, 'visibilitychange', () => {
    if (!document.hidden) queue()
  })
  life.on(
    window,
    'resize',
    life.debounce(() => {
      clear()
      queue()
    }, 250),
    { passive: true },
  )
  life.use(() => {
    clear()
    ctx.perf = null
  })
  queue()
}
export function resourceSample(ctx) {
  const memory = performance.memory
  const navigation = performance.getEntriesByType('navigation')[0]
  const paint = performance.getEntriesByName('first-contentful-paint', 'paint')[0]
  const m = ctx.metrics
  return {
    heapMiB: memory ? Math.round(memory.usedJSHeapSize / 104857.6) / 10 : null,
    tagged: ctx.perf?.tagged || 0,
    cached: !!ctx.perf?.cached,
    mode: ctx.perf?.mode || 'native',
    scans: ctx.metrics.scans,
    mutations: ctx.metrics.mutations,
    batches: ctx.metrics.batches,
    pending: ctx.index?.pending || 0,
    rows: ctx.rows.length,
    peak: Math.round(ctx.metrics.maxScan * 10) / 10,
    mean: m.batches ? Math.round((m.totalScan * 10) / m.batches) / 10 : null,
    start: m.started,
    server: navigation?.responseStart || null,
    dom: navigation?.domContentLoadedEventEnd || null,
    paint: paint?.startTime ?? null,
    message: m.firstMessage,
    editor: m.firstEditor,
    history: m.firstHistory,
    route: !!m.routeStart,
    links: ctx.sideRows.length,
    indexed: ctx.index?.done ?? null,
    nodes: document.getElementsByTagName('*').length,
    memoryLimit: memory?.jsHeapSizeLimit ? Math.round(memory.jsHeapSizeLimit / 1048576) : null,
  }
}
export function sampleFrames(life, duration = 1600) {
  return new Promise((resolve) => {
    if (document.hidden || !life.active) return resolve(null)
    const start = performance.now(),
      intervals = []
    let last = 0,
      long = null,
      blocking = 0,
      obs
    const collect = (entries) => {
      for (const entry of entries) {
        if (entry.startTime < start) continue
        long++
        blocking += Math.max(0, entry.duration - 50)
      }
    }
    if (globalThis.PerformanceObserver?.supportedEntryTypes.includes('longtask')) {
      long = 0
      obs = new PerformanceObserver((list) => collect(list.getEntries()))
      obs.observe({ entryTypes: ['longtask'] })
    }
    let frameOff
    const cancelled = life.use(() => {
      frameOff?.()
      unbind()
      obs?.disconnect()
      life.cleanups.delete(cancelled)
      resolve(null)
    })
    const unbind = life.on(document, 'visibilitychange', () => {
      if (document.hidden) cancelled()
    })
    const frame = (t) => {
      if (last) intervals.push(t - last)
      last = t
      if (t - start < duration && document.visibilityState === 'visible') {
        frameOff = life.frame(frame)
        return
      }
      unbind()
      if (obs) collect(obs.takeRecords())
      obs?.disconnect()
      life.cleanups.delete(cancelled)
      const span = intervals.reduce((sum, v) => sum + v, 0)
      resolve(
        span
          ? {
              fps: Math.round((1000 * intervals.length) / span),
              long,
              blocking: long == null ? null : Math.round(blocking),
              longest: Math.round(Math.max(...intervals) * 10) / 10,
              slow: intervals.filter((d) => d > 33.34).length,
              frames: intervals.length,
              span: Math.round(span),
              p95: Math.round(intervals.sort((a, b) => a - b)[Math.floor(intervals.length * 0.95)] * 10) / 10,
            }
          : null,
      )
    }
    frameOff = life.frame(frame)
  })
}
