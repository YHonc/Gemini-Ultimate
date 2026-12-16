// Standalone regression driver. Creates a fresh, disposable Edge profile. No user browser access.
import { spawn } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, relative, sep } from 'node:path'
import { once, EventEmitter } from 'node:events'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export const project = fileURLToPath(new URL('../', import.meta.url))
export const output = resolve(project, 'test-results')
export { pause }
// Snapshot every installed file, including the panel loaded on demand.
export async function buildHashes(dir = process.env.GU_DIST || 'dist') {
  const root = resolve(project, dir)
  const files = await readdir(root, { recursive: true, withFileTypes: true })
  const hashes = {}
  for (const file of files) {
    if (!file.isFile()) continue
    const path = join(file.parentPath, file.name)
    hashes[relative(root, path).split(sep).join('/')] = createHash('sha256')
      .update(await readFile(path))
      .digest('hex')
  }
  return hashes
}
export async function record(name, data) {
  await mkdir(output, { recursive: true })
  await writeFile(join(output, name), Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2) + '\n')
}

export async function edge({ extensions = [], flags = [] } = {}) {
  const home = await realpath(tmpdir())
  const profile = await mkdtemp(join(home, 'gu-edge-'))
  const binary =
    process.env.EDGE_BIN ||
    [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
      .filter(Boolean)
      .map((base) => join(base, 'Microsoft/Edge/Application/msedge.exe'))
      .find(existsSync)
  if (!binary) throw Error('Set EDGE_BIN to the Edge executable.')
  const args = [
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-pipe',
    '--enable-unsafe-extension-debugging',
    '--headless=new',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-features=msEdgeSidebarV2,msEdgeFirstRunExperience,msEdgeShoppingAssistant',
    '--window-size=1440,960',
    '--lang=zh-CN',
    ...flags,
    'about:blank',
  ]
  const child = spawn(binary, args, {
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
  })
  const events = new EventEmitter()
  const pending = new Map()
  let seq = 0,
    rest = '',
    stderr = ''
  child.stderr.on('data', (d) => {
    stderr = (stderr + d.toString()).slice(-1200)
  })
  child.stdio[4].setEncoding('utf8')
  child.stdio[4].on('data', (chunk) => {
    const messages = (rest + chunk).split('\0')
    rest = messages.pop()
    for (const json of messages) {
      if (!json) continue
      const payload = JSON.parse(json)
      if (!payload.id) {
        events.emit(payload.method, payload.params, payload.sessionId)
        continue
      }
      const job = pending.get(payload.id)
      if (!job) continue
      pending.delete(payload.id)
      clearTimeout(job.timer)
      if (payload.error) job.reject(Error(job.method + ': ' + payload.error.message))
      else job.resolve(payload.result)
    }
  })
  child.once('exit', () => {
    for (const p of pending.values()) {
      clearTimeout(p.timer)
      p.reject(Error('Edge closed during ' + p.method + ' ' + stderr))
    }
    pending.clear()
  })
  function send(method, params = {}, sessionId, timeout = 30000) {
    return new Promise((resolve, reject) => {
      if (child.exitCode !== null) return reject(Error('Edge already closed'))
      const id = ++seq
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(Error('Timeout: ' + method + ' ' + stderr))
      }, timeout)
      pending.set(id, { resolve, reject, method, timer })
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    })
  }
  async function close() {
    if (child.exitCode === null) {
      const closed = once(child, 'exit').catch(() => {})
      await send('Browser.close', {}, undefined, 3000).catch(() => {})
      const guard = setTimeout(() => child.kill(), 5500)
      await closed
      clearTimeout(guard)
    }
    const target = await realpath(profile).catch(() => null)
    const leaf = target && relative(home, target)
    if (leaf && !leaf.includes(sep) && /^gu-edge-[\w-]+$/.test(leaf)) {
      await rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch((e) =>
        console.warn('Profile cleanup:', e.code),
      )
    }
  }
  async function page({ width = 1440, height = 960, targetId } = {}) {
    if (!targetId) ({ targetId } = await send('Target.createTarget', { url: 'about:blank' }))
    const { sessionId: sid } = await send('Target.attachToTarget', { targetId, flatten: true })
    const call = (method, params, timeout) => send(method, params, sid, timeout)
    const handles = []
    function on(name, fn) {
      const cb = (v, s) => {
        if (s === sid) fn(v)
      }
      events.on(name, cb)
      handles.push(() => events.off(name, cb))
    }
    const errors = [],
      contexts = new Map()
    on('Runtime.exceptionThrown', ({ exceptionDetails: d }) =>
      errors.push((d.exception?.description || d.text).slice(0, 400)),
    )
    on('Runtime.executionContextCreated', ({ context: c }) => contexts.set(c.id, c))
    on('Runtime.executionContextsCleared', () => contexts.clear())
    on('Runtime.executionContextDestroyed', (e) => contexts.delete(e.executionContextId))
    await Promise.all(['Page.enable', 'Runtime.enable', 'Performance.enable'].map((m) => call(m)))
    const resize = (width, height) =>
      call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await resize(width, height)
    async function js(expression, contextId, timeout) {
      const { exceptionDetails: d, result } = await call(
        'Runtime.evaluate',
        { expression, awaitPromise: true, returnByValue: true, userGesture: true, contextId },
        timeout,
      )
      if (d) throw Error((d.exception?.description || d.text).slice(0, 450))
      return result?.value
    }
    async function wait(expression, { timeout = 8000, context, step = 60 } = {}) {
      const start = Date.now()
      let last
      while (Date.now() - start < timeout) {
        try {
          const v = await js(expression, context)
          if (v) return v
        } catch (e) {
          last = e
        }
        await pause(step)
      }
      throw Error('Not ready: ' + expression.slice(0, 175) + ' ' + (last?.message || ''))
    }
    async function go(url) {
      const r = await call('Page.navigate', { url })
      if (r.errorText) throw Error('Navigation: ' + r.errorText)
      await wait("document.readyState !== 'loading' && location.href !== 'about:blank'", { timeout: 30000 })
    }
    async function shot(filename) {
      const { data } = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      await record(filename, Buffer.from(data, 'base64'))
    }
    async function metrics() {
      return Object.fromEntries((await call('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
    }
    async function dispose() {
      handles.splice(0).forEach((fn) => fn())
      await send('Target.closeTarget', { targetId }).catch(() => {})
    }
    return { call, js, wait, go, on, shot, resize, metrics, dispose, errors, contexts, sid, targetId }
  }
  try {
    const version = await send('Browser.getVersion', {}, undefined, 15000)
    const ids = []
    for (const dir of extensions) {
      const source = dir === 'dist' && process.env.GU_DIST ? process.env.GU_DIST : dir
      const { id } = await send('Extensions.loadUnpacked', { path: resolve(project, source) })
      ids.push(id)
    }
    return { child, version, send, events, close, page, ids, profile }
  } catch (e) {
    await close()
    throw e
  }
}

export async function withEdge(options, run) {
  const browser = await edge(options)
  try {
    return await run(browser)
  } finally {
    await browser.close()
  }
}
