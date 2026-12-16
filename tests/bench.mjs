// Fixed workload, isolated Chromium processes. CPU is sampled across this test browser only.
import { withEdge, record, pause } from './edge.mjs'
import { intercept, extend, extensionPage, valueOf } from './fixture.mjs'
import { performance } from 'node:perf_hooks'
import { cpus, totalmem } from 'node:os'
import { defaults } from '../src/shared/config.js'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'

const rounds = Number(process.env.GU_ROUNDS || 3),
  length = Number(process.env.GU_TURNS || 128)
const tune = process.env.GU_VARIANTS?.split(',') || ['native', 'basic', 'performance', 'common']
const short = !!process.env.GU_QUICK
const names = Object.keys(defaults.features)
const only = (...keys) => Object.fromEntries(names.map((n) => [n, keys.includes(n)]))
const basic = ['workspace', 'copy', 'math', 'tables', 'code', 'selection', 'shortcuts', 'reading']
const versions = {
  native: null,
  basic: { features: only(...basic), reader: { restore: false } },
  performance: { features: only(...basic, 'performance'), mode: 'auto', reader: { restore: false } },
  common: {},
  previous: {},
  commonNative: { mode: 'native' },
  noTheme: { features: { theme: false } },
  noIndex: { autoIndex: false },
  onlyCV: { features: only('performance') },
  rawUI: { features: only('workspace') },
  empty: { features: only() },
  themeOnly: { features: only('theme') },
  off: { enabled: false },
  balanced: { features: only(...basic, 'performance'), mode: 'balanced', reader: { restore: false } },
  powerkit: { companion: true },
}
export const round = (n, k = 2) => Math.round(n * 10 ** k) / 10 ** k
export const median = (ns) => {
  ns = [...ns].sort((a, b) => a - b)
  return ns.length % 2 ? ns[(ns.length - 1) / 2] : round((ns[ns.length / 2] + ns[ns.length / 2 - 1]) / 2, 3)
}
function summarize(groups) {
  const summary = {}
  for (const k of Object.keys(groups[0] || {})) {
    const list = groups.map((v) => v[k])
    if (list.every((x) => typeof x === 'number')) summary[k] = median(list)
    else if (list.every((x) => x && typeof x === 'object' && !Array.isArray(x))) summary[k] = summarize(list)
  }
  return summary
}
async function cpu(b) {
  const { processInfo } = await b.send('SystemInfo.getProcessInfo')
  return new Map(processInfo.map((r) => [r.id, r.cpuTime]))
}
async function privateMemory(b) {
  if (process.platform !== 'win32') return {}
  const { processInfo } = await b.send('SystemInfo.getProcessInfo')
  const ids = processInfo.map((p) => Number(p.id)).filter((n) => Number.isSafeInteger(n) && n > 0)
  if (!ids.length) return {}
  const cmd =
    '$p=Get-Process -Id ' +
    ids.join(',') +
    ' -ErrorAction SilentlyContinue; $p | ForEach-Object { [PSCustomObject]@{ id=$_.Id;privateBytes=$_.PrivateMemorySize64;resident=$_.WorkingSet64 } } | ConvertTo-Json -Compress'
  const { stdout } = await promisify(execFile)(
    'pwsh.exe',
    ['-NoProfile', '-NonInteractive', '-Command', cmd],
    { windowsHide: true, timeout: 12000 },
  )
  const items = [JSON.parse(stdout)].flat().filter((t) => ids.includes(t.id))
  const rendererIds = processInfo.filter((p) => p.type.toLowerCase() === 'renderer').map((p) => p.id)
  const renderers = items.filter((p) => rendererIds.includes(p.id))
  const sum = (rows, k) => round(rows.reduce((n, p) => n + Number(p[k]), 0) / 1048576, 2)
  return {
    browserPrivateMiB: sum(items, 'privateBytes'),
    browserWorkingSetsMiB: sum(items, 'resident'),
    rendererPrivateMiB: sum(renderers, 'privateBytes'),
    processes: items.length,
    renderers: renderers.length,
  }
}
function diff(before, after) {
  let cpu = 0
  for (const [id, t] of after) if (before.has(id)) cpu += Math.max(0, t - before.get(id))
  return cpu * 1000
}
async function sample(b, p, run) {
  const c0 = await cpu(b),
    a = await p.metrics(),
    start = performance.now()
  const info = await run()
  const elapsed = performance.now() - start
  const z = await p.metrics(),
    c1 = await cpu(b)
  const busy = diff(c0, c1)
  return {
    ...info,
    wallMs: round(elapsed),
    taskMs: round(1000 * (z.TaskDuration - a.TaskDuration)),
    styleMs: round(1000 * (z.RecalcStyleDuration - a.RecalcStyleDuration)),
    layoutMs: round(1000 * (z.LayoutDuration - a.LayoutDuration)),
    scriptMs: round(1000 * (z.ScriptDuration - a.ScriptDuration)),
    cpuMs: round(busy),
    cpuOneCorePct: round((busy / elapsed) * 100),
    cpuMachinePct: round(((busy / elapsed) * 100) / cpus().length, 3),
  }
}
async function workerUsage(b) {
  const t = (await b.send('Target.getTargets')).targetInfos.find(
    (t) => t.type === 'service_worker' && t.url.includes(b.ids[0]),
  )
  if (!t) return 0
  const { sessionId } = await b.send('Target.attachToTarget', { targetId: t.targetId, flatten: true })
  try {
    await b.send('HeapProfiler.collectGarbage', {}, sessionId)
    const heap = await b.send('Runtime.getHeapUsage', {}, sessionId)
    return round(heap.usedSize / 1048576, 3)
  } finally {
    await b.send('Target.detachFromTarget', { sessionId })
  }
}
const runWork = async ({ kind, count }) => {
  const intervals = [],
    long = [],
    times = [],
    syncTimes = []
  const target = window.F.historyEl
  const node = window.F.edit
  const obs = new PerformanceObserver((entries) => {
    long.push(...entries.getEntries().map((e) => e.duration))
  })
  obs.observe({ entryTypes: ['longtask'] })
  const wait = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const first = await wait()
  let last = first
  const max = target.scrollHeight - target.clientHeight
  const content = target.lastElementChild.querySelector('.markdown')
  const stream = document.createElement('p')
  if (kind === 'input') node.focus({ preventScroll: true })
  if (kind === 'stream') {
    stream.textContent = '开始'
    content.appendChild(stream)
    document.querySelector('.send-button').classList.add('stop')
  }
  for (let i = 0; i < count; i++) {
    const start = performance.now()
    if (kind === 'reading') target.scrollTop = Math.round(Math.min(max, i * 65))
    else if (kind === 'scroll')
      target.scrollTop = Math.round(max * 0.5 * (1 - Math.cos((i * 2 * Math.PI) / count)))
    else if (kind === 'resize') target.style.width = 620 + (i % 8) * 21 + 'px'
    else if (kind === 'input') {
      document.execCommand('insertText', false, String.fromCharCode(0x4eac + (i % 42)))
    } else if (kind === 'stream') {
      stream.firstChild.appendData(' 文本' + i + '。')
      if (i % 10 === 0) {
        const line = document.createElement('span')
        line.textContent = '重点'
        stream.appendChild(line)
      }
    }
    syncTimes.push(performance.now() - start)
    const t = await wait()
    intervals.push(t - last)
    times.push(performance.now() - start)
    last = t
  }
  if (kind === 'stream') document.querySelector('.send-button').classList.remove('stop')
  if (kind === 'resize') target.style.width = ''
  await new Promise((r) => setTimeout(r, 60))
  long.push(...obs.takeRecords().map((e) => e.duration))
  obs.disconnect()
  const percentile = (values, f) =>
    values.slice().sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * f) - 1)]
  const fixed = (n) => Math.round(n * 100) / 100
  return {
    fps: fixed((count * 1000) / (last - first)),
    frameP50: fixed(percentile(intervals, 0.5)),
    frameP95: fixed(percentile(intervals, 0.95)),
    latencyP50: fixed(percentile(times, 0.5)),
    latencyP95: fixed(percentile(times, 0.95)),
    syncP95: fixed(percentile(syncTimes, 0.95)),
    gapsOver25: intervals.filter((v) => v > 25).length,
    long: long.length,
    blockingMs: fixed(long.reduce((s, n) => s + Math.max(n - 50, 0), 0)),
    frames: count,
  }
}
async function setup(b, variant) {
  if (variant === 'native' || variant === 'powerkit') return
  const config = await extensionPage(b)
  await config.wait('!!document.querySelector("main section")')
  await valueOf(config, 'settings', { patch: versions[variant] })
  await config.dispose()
}
async function trustedInput(p) {
  // Browser-inserted characters in the intercepted test editor. No Enter and no submit.
  await p.js(
    '(' +
      String(() => {
        const edit = window.F.edit
        edit.focus({ preventScroll: true })
        const life = new AbortController()
        let start = 0,
          trusted = 0
        const sync = [],
          frames = []
        edit.addEventListener(
          'beforeinput',
          () => {
            start = performance.now()
          },
          { capture: true, signal: life.signal },
        )
        edit.addEventListener(
          'input',
          (e) => {
            if (!start) return
            if (e.isTrusted) trusted++
            const t = start
            sync.push(performance.now() - t)
            start = 0
            requestAnimationFrame(() => frames.push(performance.now() - t))
          },
          { capture: true, signal: life.signal },
        )
        window.guInputProbe = () => {
          life.abort()
          delete window.guInputProbe
          return { trusted, sync, frames, sent: window.F.recorded.length }
        }
        return true
      }) +
      ')()',
  )
  const count = short ? 24 : 60
  for (let i = 0; i < count; i++) {
    await p.call('Input.insertText', { text: String.fromCharCode(0x4f20 + i) })
    await p.js('new Promise(r=>requestAnimationFrame(()=>r(true)))')
  }
  const results = await p.js('guInputProbe()')
  assert.equal(results.sent, 0)
  assert.equal(results.trusted, count)
  assert.equal(results.frames.length, count)
  const p95 = (a) => round([...a].sort((a, b) => a - b)[Math.ceil(count * 0.95) - 1])
  return {
    count,
    trusted: results.trusted,
    mutationP95: p95(results.sync),
    nextFrameP50: median(results.frames.map((x) => round(x))),
    nextFrameP95: p95(results.frames),
  }
}
async function trial(variant, b) {
  await setup(b, variant)
  const p = await b.page()
  const unauthorized = await intercept(p, { count: length, histories: 240, heavy: true })
  await p.call('Page.addScriptToEvaluateOnNewDocument', {
    source:
      'window.tLong=[];window.tObs=new PerformanceObserver(list=>tLong.push(...list.getEntries().map(e=>e.duration)));tObs.observe({type:"longtask",buffered:true})',
  })
  const out = { variant, version: b.version.product }
  const start = performance.now()
  await p.go('https://gemini.google.com/app/demo01')
  await p.wait('!!window.F')
  out.loadedMs = round(performance.now() - start)
  if (variant !== 'native' && variant !== 'powerkit') {
    await extend(p, b.ids[0])
    if (variant !== 'off') await p.ready('!!document.querySelector("gu-ultimate")')
  }
  const baseline = await p.js(
    '({questions:document.querySelectorAll("user-query").length,answers:document.querySelectorAll("model-response").length,math:document.querySelectorAll(".math-inline").length,tables:document.querySelectorAll("table").length,pre:document.querySelectorAll("pre").length})',
  )
  out.elements = baseline
  out.cpuThreads = await p.js('navigator.hardwareConcurrency')
  if (['common', 'previous', 'commonNative', 'noTheme'].includes(variant)) {
    const indexed = await p.ready(
      '(async()=>{const change=(await chrome.storage.local.get("change")).change;if(change?.area!=="index")return false;const result=await chrome.runtime.sendMessage({type:"stats",owner:change.owner});return result.ok&&result.value.messages===' +
        length * 2 +
        '&&result.value.messages})()',
      60000,
    )
    assert.equal(indexed, length * 2, 'index must be complete before timing')
    out.indexReadyMs = round(performance.now() - start)
  }
  await pause(Math.max(150, (short ? 3300 : 7000) - (performance.now() - start)))
  const now = await p.metrics()
  await p.js('tLong.push(...tObs.takeRecords().map(e=>e.duration));tObs.disconnect();true')
  Object.assign(out, {
    setupWindowMs: round(performance.now() - start),
    initTaskMs: round(now.TaskDuration * 1000),
    initialLong: await p.js('tLong.length'),
    initialTbtMs: round(await p.js('tLong.reduce((s,v)=>s+Math.max(0,v-50),0)')),
    initStyleMs: round(now.RecalcStyleDuration * 1000),
    initLayoutMs: round(now.LayoutDuration * 1000),
    tagged: await p.js('document.querySelectorAll("[data-gu-cv]").length'),
    domElements: await p.js('document.querySelectorAll("*").length'),
    fcpMs: await p.js('performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null'),
    domReadyMs: await p.js('performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd ?? null'),
    ...(await p.call('Memory.getDOMCounters')),
  })
  await p.call('HeapProfiler.collectGarbage')
  out.heapMiB = round((await p.call('Runtime.getHeapUsage')).usedSize / 1048576, 3)
  out.workerHeapMiB = await workerUsage(b)
  out.summedHeapMiB = round(out.heapMiB + out.workerHeapMiB, 3)
  if (!short || process.env.GU_MEMORY) out.memory = await privateMemory(b)
  out.idle = await sample(b, p, async () => {
    await pause(short ? 450 : 1500)
    return {}
  })
  for (const [kind, count] of [
    ['reading', 120],
    ['scroll', 120],
    ['input', 100],
    ['resize', 32],
    ['stream', 90],
  ]) {
    if (['input', 'stream'].includes(kind)) await p.js('F.historyEl.scrollTop=F.historyEl.scrollHeight')
    await pause(220)
    const layoutSnapshot =
      '({height:F.historyEl.scrollHeight,controls:document.querySelectorAll("gu-turn-info").length,unmeasured:document.querySelectorAll("[data-gu-first],[data-gu-sizing]").length})'
    if (kind === 'scroll') out.beforeSweep = await p.js(layoutSnapshot)
    out[kind] = await sample(b, p, () =>
      p.js(
        '(' +
          String(runWork) +
          ')(' +
          JSON.stringify({ kind, count: short ? Math.ceil(count * 0.52) : count }) +
          ')',
        undefined,
        90000,
      ),
    )
    if (kind === 'input') assert.ok(await p.js('F.edit.innerText.length>0'))
    if (kind === 'scroll') {
      await pause(210)
      out.afterSweep = await p.js(layoutSnapshot)
      out.scrollHeightChange = out.afterSweep.height - out.beforeSweep.height
      if (variant === 'common' && length >= 48) {
        assert.ok(out.afterSweep.controls > 0 && out.afterSweep.controls < 24, 'Unexpected turn UI count')
        assert.ok(out.beforeSweep.unmeasured === 0 && out.afterSweep.unmeasured === 0, 'Unmeasured turns')
        assert.ok(Math.abs(out.scrollHeightChange) < 8, 'Scroll range changed by ' + out.scrollHeightChange)
      }
    }
  }
  await pause(300)
  out.trustedInput = await trustedInput(p)
  await pause(1050)
  const intact = await p.js(
    '({questions:document.querySelectorAll("user-query").length,answers:document.querySelectorAll("model-response").length,math:document.querySelectorAll(".math-inline").length,tables:document.querySelectorAll("table").length,pre:document.querySelectorAll("pre").length})',
  )
  assert.deepEqual(intact, baseline)
  out.remained = true
  const transition = await sample(b, p, async () => {
    return p.js(
      '(async()=>{const start=performance.now();F.route("next",10,0);while(!document.querySelector("[data-turn-id*=next]"))await new Promise(r=>requestAnimationFrame(r));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {paintMs:Math.round((performance.now()-start)*10)/10}})()',
    )
  })
  out.transition = transition
  // Positive control is intentionally after every timed segment. Distinguish zero observed
  // tasks from an unavailable PerformanceObserver or disabled Long Tasks API.
  out.longTaskControl = await p.js('(' + String(checkObserver) + ')()')
  assert.ok(out.longTaskControl >= 65, 'Long Tasks observer positive control failed')
  assert.ok(out.fcpMs > 0, 'First contentful paint was not observed')
  if (variant === 'commonNative') assert.equal(out.tagged, 0, 'native rendering must not tag messages')
  if (['common', 'performance'].includes(variant) && length >= 48) assert.ok(out.tagged > 0)
  assert.deepEqual(unauthorized, [])
  assert.deepEqual(p.errors, [])
  return out
}
async function checkObserver() {
  if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) return null
  let longest = 0
  const collect = (entries) => {
    for (const e of entries) longest = Math.max(longest, e.duration)
  }
  const observer = new PerformanceObserver((list) => collect(list.getEntries()))
  observer.observe({ entryTypes: ['longtask'] })
  await new Promise((resolve) =>
    setTimeout(() => {
      const until = performance.now() + 72
      while (performance.now() < until) {
        /* isolated test tab only */
      }
      resolve()
    }, 20),
  )
  await new Promise((resolve) => setTimeout(resolve, 150))
  collect(observer.takeRecords())
  observer.disconnect()
  return longest
}
const reports = []
const snapshot = {
  created: new Date().toISOString(),
  sha256: createHash('sha256')
    .update(await readFile(join(process.env.GU_DIST || 'dist', 'content.js')))
    .digest('hex'),
  cpu: cpus()[0].model,
  logicalCores: cpus().length,
  ramGiB: round(totalmem() / 2 ** 30),
  turns: length,
  rounds,
  quick: short,
  variants: tune,
  config: versions,
  reports,
}
for (let r = 0; r < rounds; r++) {
  const order = tune.slice(r % tune.length).concat(tune.slice(0, r % tune.length))
  if (r % 2 && tune.length > 2) order.reverse()
  for (const variant of order) {
    let extensions = variant === 'native' ? [] : ['dist']
    if (variant === 'previous') {
      const dir = process.env.GU_PREVIOUS
      if (!dir) throw Error('Set GU_PREVIOUS to the extracted prior release folder')
      const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
      assert.equal(manifest.name, 'Gemini Ultimate')
      assert.equal(manifest.version, '1.1.0')
      snapshot.previousHash = createHash('sha256')
        .update(await readFile(join(dir, 'content.js')))
        .digest('hex')
      extensions = [dir]
    }
    if (variant === 'powerkit') {
      const dir = process.env.GU_COEXIST_DIR
      if (!dir) throw Error('Specify GU_COEXIST_DIR pointing to verified Gemini Power Kit files')
      const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
      if (!manifest.name.startsWith('Gemini Power Kit')) throw Error('Not the expected local extension')
      snapshot.powerKitVersion = manifest.version
      extensions = [dir]
    }
    const out = await withEdge({ extensions, flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, (b) =>
      trial(variant, b),
    )
    reports.push({ ...out, run: r + 1 })
    snapshot.medians = Object.fromEntries(
      tune
        .filter((k) => reports.some((t) => t.variant === k))
        .map((k) => [k, summarize(reports.filter((x) => x.variant === k))]),
    )
    await record(process.env.GU_REPORT || 'edge-benchmark.json', snapshot)
    console.log(
      variant,
      r + 1,
      JSON.stringify({
        heap: out.summedHeapMiB,
        init: out.initTaskMs,
        tagged: out.tagged,
        scroll: out.scroll.fps,
        input: out.input.latencyP95,
        resize: out.resize.fps,
        stream: out.stream.fps,
        load: out.loadedMs,
      }),
    )
  }
}
