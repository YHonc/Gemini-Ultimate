// Read-only public page. One load per launch. All repeated comparisons use the same already rendered conversation.
import { withEdge, pause, record } from './edge.mjs'
import { extend, extensionPage, valueOf } from './fixture.mjs'
import assert from 'node:assert/strict'
import { defaults } from '../src/shared/config.js'
import { cpus } from 'node:os'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { pairedCases } from './public-cases.mjs'

const flags = process.env.GU_TEST_PROXY ? ['--proxy-server=' + process.env.GU_TEST_PROXY] : []
const url = 'https://gemini.google.com/' + pairedCases()[1] + '?hl=zh-CN'
const only = (keys) => Object.fromEntries(Object.keys(defaults.features).map((k) => [k, keys.includes(k)]))
const lightweight = ['copy', 'math', 'code', 'tables', 'selection', 'workspace', 'reading', 'shortcuts']
const versions = {
  suspended: { enabled: false },
  basic: {
    ...defaults,
    enabled: true,
    features: only(lightweight),
    reader: { ...defaults.reader, restore: false },
  },
  performance: {
    ...defaults,
    enabled: true,
    features: only([...lightweight, 'performance']),
    reader: { ...defaults.reader, restore: false },
  },
  common: { ...defaults, enabled: true },
}
const size = Number(process.env.GU_ROUNDS || 3)
const fixed = (x) => Math.round(x * 100) / 100
const results = []
async function sample(b, p, kind) {
  const counters = async () =>
    Object.fromEntries(
      (await b.send('SystemInfo.getProcessInfo')).processInfo.map((info) => [info.id, info.cpuTime]),
    )
  const start = await p.metrics(),
    before = await counters()
  const tick = performance.now()
  const measure = await p.js('(' + String(drive) + ')(' + JSON.stringify(kind) + ')', undefined, 90000)
  const wall = performance.now() - tick
  const end = await p.metrics(),
    after = await counters()
  const cpu = 1000 * Object.entries(after).reduce((s, [k, n]) => s + Math.max(0, n - (before[k] ?? n)), 0)
  return {
    ...measure,
    taskMs: fixed(1000 * (end.TaskDuration - start.TaskDuration)),
    styleMs: fixed(1000 * (end.RecalcStyleDuration - start.RecalcStyleDuration)),
    layoutMs: fixed(1000 * (end.LayoutDuration - start.LayoutDuration)),
    cpuMs: fixed(cpu),
    cpuPct: fixed(((cpu / wall) * 100) / cpus().length),
  }
}
async function drive(kind) {
  const content = document.querySelector('share-viewer .chat-history')
  const view = document.querySelector('share-viewer')
  let scroller = content
  while (
    scroller &&
    !(
      scroller.scrollHeight > scroller.clientHeight + 30 &&
      /auto|scroll/.test(getComputedStyle(scroller).overflowY)
    )
  )
    scroller = scroller.parentElement
  if (!scroller) throw Error('No scrollable public conversation')
  const wait = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const count = kind === 'scroll' ? 112 : 22,
    frames = [],
    long = []
  const obs = new PerformanceObserver((list) => long.push(...list.getEntries().map((x) => x.duration)))
  obs.observe({ entryTypes: ['longtask'] })
  const original = view.style.width
  scroller.scrollTop = 0
  await wait()
  await wait()
  const initial = await wait()
  let last = initial
  for (let i = 0; i < count; i++) {
    if (kind === 'scroll')
      scroller.scrollTop =
        (scroller.scrollHeight - scroller.clientHeight) * 0.5 * (1 - Math.cos((i * 2 * Math.PI) / count))
    else view.style.width = 600 + Math.round(115 * (1 + Math.sin(i * 0.45))) + 'px'
    const t = await wait()
    frames.push(t - last)
    last = t
  }
  if (original) view.style.width = original
  else view.style.removeProperty('width')
  scroller.scrollTop = 0
  await wait()
  await wait()
  long.push(...obs.takeRecords().map((e) => e.duration))
  obs.disconnect()
  const fixed = (n) => Math.round(n * 100) / 100
  return {
    fps: fixed((count * 1000) / (last - initial)),
    p95: fixed(frames.sort((a, b) => a - b)[Math.floor(0.95 * count)]),
    long: long.length,
    blocking: fixed(long.reduce((s, n) => s + Math.max(0, n - 50), 0)),
    height: scroller.scrollHeight,
    viewWidth: view.clientWidth,
    formulas: content.querySelectorAll('[data-math]').length,
  }
}
async function report(b, p, variant, round) {
  const item = { variant, round, measuredAt: new Date().toISOString() }
  await p.call('HeapProfiler.collectGarbage')
  item.heapMiB = fixed((await p.call('Runtime.getHeapUsage')).usedSize / 1048576)
  Object.assign(item, await p.call('Memory.getDOMCounters'))
  item.tagged = await p.js('document.querySelectorAll("[data-gu-cv]").length')
  item.scroll = await sample(b, p, 'scroll')
  await pause(320)
  item.resize = await sample(b, p, 'resize')
  assert.equal(item.scroll.formulas, 548)
  assert.equal(item.resize.formulas, 548)
  console.log(
    variant,
    round,
    JSON.stringify({
      heap: item.heapMiB,
      offscreen: item.tagged,
      scrollFps: item.scroll.fps,
      resizeFps: item.resize.fps,
      resizeMs: item.resize.layoutMs,
      scrollMs: item.scroll.taskMs,
    }),
  )
  return item
}
async function ready(p) {
  await p.go(url)
  await p.wait('document.querySelectorAll("message-content .markdown [data-math]").length>=548', {
    timeout: 70000,
  })
  await p.js('document.fonts.ready.then(()=>true)')
  await pause(2700)
}
function summaries(rows) {
  const output = {}
  const median = (v) => {
    const a = v.slice().sort((x, y) => x - y)
    return a.length % 2 ? a[Math.floor(a.length / 2)] : fixed((a[a.length / 2] + a[a.length / 2 - 1]) / 2)
  }
  for (const variant of new Set(rows.map((r) => r.variant))) {
    const group = rows.filter((r) => r.variant === variant)
    const obj = (output[variant] = {})
    for (const field of ['heapMiB', 'nodes', 'jsEventListeners', 'tagged'])
      obj[field] = median(group.map((r) => r[field]))
    for (const k of ['scroll', 'resize']) {
      obj[k] = {}
      for (const f of Object.keys(group[0][k])) obj[k][f] = median(group.map((r) => r[k][f]))
    }
  }
  return output
}
const out = {
  time: new Date().toISOString(),
  url,
  hash: createHash('sha256')
    .update(await readFile((process.env.GU_DIST || 'dist') + '/content.js'))
    .digest('hex'),
  viewport: [1440, 960],
  cpu: cpus()[0].model,
  logical: cpus().length,
  rounds: size,
  settings: versions,
  raw: results,
}
await withEdge({ flags }, async (b) => {
  out.edge = b.version.product
  const p = await b.page()
  const start = performance.now()
  await ready(p)
  const stats = await p.metrics()
  out.nativeWaitMs = fixed(performance.now() - start)
  out.nativeStartup = {
    taskMs: fixed(stats.TaskDuration * 1000),
    styleMs: fixed(stats.RecalcStyleDuration * 1000),
    layoutMs: fixed(stats.LayoutDuration * 1000),
  }
  for (let round = 1; round <= size; round++) results.push(await report(b, p, 'native', round))
})
await withEdge({ flags, extensions: ['dist'] }, async (b) => {
  const initial = await extensionPage(b)
  await initial.wait('!!document.querySelector("main section")')
  await valueOf(initial, 'settings', { patch: versions.suspended })
  await initial.dispose()
  const p = await b.page()
  await ready(p)
  await extend(p, b.ids[0])
  const order = ['basic', 'performance', 'common']
  for (let round = 0; round < size; round++) {
    for (const key of [...order.slice(round % 3), ...order.slice(0, round % 3)]) {
      await p.gu('setOpt(' + JSON.stringify(versions[key]) + ')')
      await p.ready('!!document.querySelector("gu-ultimate")')
      if (key !== 'basic') await p.wait('!!document.querySelector("[data-gu-cv]")')
      else await p.wait('!document.querySelector("[data-gu-cv]")')
      await pause(2300)
      results.push(await report(b, p, key, round + 1))
      out.summary = summaries(results)
      await record(process.env.GU_PUBLIC_REPORT || 'public-performance.json', out)
    }
  }
  out.exceptions = p.errors.length
  assert.equal(out.exceptions, 0)
})
out.summary = summaries(results)
await record(process.env.GU_PUBLIC_REPORT || 'public-performance.json', out)
