export class Lifetime {
  constructor(report = () => {}) {
    this.active = true
    this.report = report
    this.cleanups = new Set()
    this.controller = new AbortController()
  }
  run(fn, ...args) {
    if (!this.active) return
    try {
      const result = fn(...args)
      if (result?.catch)
        result.catch((e) => {
          if (this.active) this.report(e)
        })
      return result
    } catch (e) {
      this.report(e)
    }
  }
  use(dispose) {
    if (typeof dispose !== 'function') return
    if (this.active) this.cleanups.add(dispose)
    else dispose()
    return dispose
  }
  on(el, type, fn, opts = {}) {
    const handle = (...args) => this.run(fn, ...args)
    el.addEventListener(type, handle, { ...opts, signal: this.controller.signal })
    return () => el.removeEventListener(type, handle, opts)
  }
  later(fn, ms) {
    const cancel = () => {
      clearTimeout(t)
      this.cleanups.delete(cancel)
    }
    const t = setTimeout(() => {
      this.cleanups.delete(cancel)
      this.run(fn)
    }, ms)
    return this.use(cancel)
  }
  frame(fn) {
    const cancel = () => {
      cancelAnimationFrame(raf)
      this.cleanups.delete(cancel)
    }
    const raf = requestAnimationFrame((t) => {
      this.cleanups.delete(cancel)
      this.run(fn, t)
    })
    return this.use(cancel)
  }
  idle(fn, timeout = 1400) {
    if (!globalThis.requestIdleCallback) return this.later(() => fn({ timeRemaining: () => 6 }), 12)
    const cancel = () => {
      cancelIdleCallback(token)
      this.cleanups.delete(cancel)
    }
    const token = requestIdleCallback(
      (deadline) => {
        this.cleanups.delete(cancel)
        this.run(fn, deadline)
      },
      { timeout },
    )
    return this.use(cancel)
  }
  debounce(fn, ms) {
    let cancel
    const schedule = (...args) => {
      cancel?.()
      cancel = this.later(() => fn(...args), ms)
    }
    schedule.cancel = () => cancel?.()
    return schedule
  }
  dispose() {
    if (!this.active) return
    this.active = false
    this.controller.abort()
    for (const fn of [...this.cleanups].reverse())
      try {
        fn()
      } catch (e) {
        this.report(e)
      }
    this.cleanups.clear()
  }
}
export class Modules {
  constructor(ctx) {
    this.ctx = ctx
    this.active = new Map()
    this.failures = new Map()
  }
  configure(name, stamp, init) {
    const old = this.active.get(name)
    const key = stamp === false ? false : JSON.stringify(stamp)
    if (old && old.key === key) return
    old?.life.dispose()
    this.active.delete(name)
    if (key === false) return
    this.failures.delete(name)
    let failures = 0
    const life = new Lifetime((error) => {
      if (!life.active) return
      this.failures.set(name, error.message)
      this.ctx.error(name, error)
      if (++failures >= 3) {
        life.dispose()
        this.ctx.toast(name + ' 已暂停，请检查兼容性或重新启用', 'error')
      }
    })
    this.active.set(name, { key, life })
    const result = life.run(init, this.ctx, life)
    if (typeof result === 'function') life.use(result)
  }
  dispose() {
    for (const mod of this.active.values()) mod.life.dispose()
    this.active.clear()
  }
}
