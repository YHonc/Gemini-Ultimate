import { editing } from './adapter.js'
export const currentRef = (ctx) =>
  ctx.route?.key && !ctx.waitingForChat
    ? { id: ctx.route.key, path: ctx.route.path, title: ctx.title || '未命名对话' }
    : null

export function mountLibrary(ctx, life) {
  let visited = '',
    seenSide = new Map(),
    writing = false,
    again = false,
    cancelWork,
    version = 0,
    lastLease = '',
    until = 0
  let indexed = new WeakMap()
  const status = (ctx.index = { pending: 0, done: 0, working: false, elsewhere: false, error: '', size: 0 })
  const ref = () => currentRef(ctx)
  const enabled = () => ctx.opts.features.search && ctx.opts.autoIndex
  async function catalog() {
    if (!ctx.owner || !ctx.route || document.hidden) return
    const current = ref()
    const key = ctx.route.key
    const refs = new Map()
    if (current) refs.set(key, current)
    if (ctx.opts.features.library || ctx.opts.features.search) {
      for (const [originOrder, { node, ...entry }] of ctx.sideRows.entries()) {
        if (seenSide.get(entry.id) === entry.title) continue
        refs.set(entry.id, { ...entry, originOrder })
      }
    }
    if (!refs.size) return
    const active = visited !== key ? key : ''
    const owner = ctx.owner
    const changed = [...refs.values()].filter(
      (v) => (active && v.id === active) || seenSide.get(v.id) !== v.title,
    )
    for (let i = 0; i < changed.length; i += 150) {
      if (!life.active || ctx.owner !== owner) return
      const subset = changed.slice(i, i + 150)
      try {
        await ctx.call('catalog', { refs: subset, active })
      } catch (error) {
        if (!life.active || owner !== ctx.owner || key !== ctx.route?.key) return
        throw error
      }
      if (!life.active || owner !== ctx.owner || key !== ctx.route?.key) return
      for (const c of subset) seenSide.set(c.id, c.title)
    }
    if (ctx.owner !== owner || ctx.route?.key !== key) return
    visited = key
    if (seenSide.size > 3000) seenSide = new Map([...seenSide].slice(-1200))
    if (active) ctx.emit('recordReady')
  }
  const catalogSoon = life.debounce(catalog, 180)
  function release() {
    if (lastLease && ctx.owner) ctx.call('claim', { key: lastLease, free: true }).catch(() => {})
    lastLease = ''
    until = 0
  }
  const invalidate = () => {
    version++
    catalogSoon.cancel()
    cancelWork?.()
    cancelWork = null
    release()
    visited = ''
    seenSide.clear()
    indexed = new WeakMap()
    Object.assign(status, { pending: 0, done: 0, working: false, elsewhere: false, error: '', size: 0 })
  }
  async function collect(force = false) {
    if (writing) {
      again = true
      return
    }
    const current = ref()
    if (
      !current ||
      !ctx.owner ||
      !ctx.rows.length ||
      !ctx.opts.features.search ||
      (!force && !enabled()) ||
      document.hidden
    )
      return
    const epoch = version,
      owner = ctx.owner,
      stamp = ctx.routeVersion
    const valid = () =>
      life.active &&
      version === epoch &&
      ctx.owner === owner &&
      ctx.routeVersion === stamp &&
      !document.hidden
    const rows = ctx.rows.filter(
      (r, i) =>
        r.node.isConnected &&
        r.label &&
        !editing(r) &&
        !(ctx.streaming && i === ctx.rows.length - 1 && r.role === 'assistant'),
    )
    let todo = rows.filter((r) => force || indexed.get(r.node) !== r.rev)
    if (!todo.length) return
    writing = true
    status.working = true
    status.error = ''
    status.elsewhere = false
    status.size = rows.length
    status.pending = todo.length
    ctx.emit('progress')
    try {
      await catalog()
      if (!valid()) return
      if (!force && (!lastLease || until < Date.now())) {
        if (!(await ctx.call('claim', { key: current.id }))) {
          status.elsewhere = true
          return
        }
        lastLease = current.id
        until = Date.now() + 42000
      }
      const lib = await ctx.capture()
      if (!valid()) return
      while (todo.length && valid()) {
        if (!force) {
          const pauseUntil = performance.now() + 1500
          while (ctx.scrolling && valid() && performance.now() < pauseUntil) {
            await new Promise((resolve) => {
              const done = () => {
                life.cleanups.delete(resolve)
                resolve()
              }
              life.use(resolve)
              const cancel = life.later(done, 125)
              cancelWork = () => {
                cancel()
                done()
              }
            })
          }
          if (!valid()) return
          await new Promise((r) => {
            const callback = () => {
              life.cleanups.delete(r)
              r()
            }
            life.use(r)
            const cancel = life.idle(callback, 500)
            cancelWork = () => {
              cancel()
              callback()
            }
          })
        }
        if (!valid()) return
        const batch = [],
          processed = []
        let chars = 0
        const started = performance.now()
        while (
          todo.length &&
          batch.length < 20 &&
          chars < 56000 &&
          performance.now() - started < (ctx.scrolling ? 1.5 : 5)
        ) {
          const row = todo.shift()
          if (!row.node.isConnected || !row.body.isConnected || editing(row)) continue
          const msg = lib.captureMessage(row)
          if (!msg.plain.trim() && !msg.imageCount && !msg.md) continue
          chars += msg.html.length + msg.md.length
          batch.push(msg)
          processed.push([row.node, row.rev])
        }
        if (!batch.length) continue
        const final = !todo.length
        const order = final
          ? rows
              .filter((r) => indexed.has(r.node) || processed.some(([node]) => node === r.node))
              .map((r) => r.mid)
          : undefined
        const value = await ctx.call('index', {
          ref: current,
          items: batch,
          order,
          observed: final,
          finished: final,
        })
        if (!valid()) return
        for (const [node, rev] of processed) indexed.set(node, rev)
        status.pending = todo.length
        status.done = value.count
        if (final || performance.now() - (status.lastUpdate || 0) > 300) {
          status.lastUpdate = performance.now()
          ctx.emit('progress')
        }
      }
    } catch (e) {
      if (valid()) {
        status.error = e.message
        ctx.error('搜索索引', e)
      }
    } finally {
      cancelWork = null
      writing = false
      if (life.active) {
        status.working = false
        ctx.emit('progress')
        release()
      }
      if (again && life.active) {
        again = false
        schedule()
      }
    }
  }
  const schedule = life.debounce(() => collect(false), 850)
  const start = () => {
    if (!ctx.owner) return
    catalogSoon()
    if (enabled()) schedule()
  }
  ctx.forceIndex = () => collect(true)
  ctx.catalogNow = catalog
  ctx.listen(life, 'owner', () => {
    invalidate()
    start()
  })
  ctx.listen(life, 'privacy', invalidate)
  ctx.listen(life, 'route', invalidate)
  ctx.listen(life, 'side', catalogSoon)
  ctx.listen(life, 'title', catalogSoon)
  ctx.listen(life, 'rows', start)
  ctx.listen(life, 'settled', () => {
    if (enabled()) schedule()
  })
  ctx.listen(life, 'recordChanged', (area) => {
    if (area === 'erase') {
      invalidate()
    }
    if (area === 'restore') {
      seenSide.clear()
      indexed = new WeakMap()
    }
  })
  life.on(document, 'visibilitychange', () => {
    if (document.hidden) {
      release()
      schedule.cancel()
    } else start()
  })
  life.use(() => {
    invalidate()
    ctx.index = null
    ctx.forceIndex = null
    ctx.catalogNow = null
  })
  start()
}
