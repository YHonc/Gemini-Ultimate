// Application-level memory telemetry. The trace is collected only from this fresh test process.
// Record numeric frame/process metadata, never a browser trace or the contents of messages.
import { withEdge, record, pause } from './edge.mjs'
import { intercept, extend } from './fixture.mjs'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { cpus, totalmem } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { defaults } from '../src/shared/config.js'
import assert from 'node:assert/strict'
const fixed = (n) => Math.round(n * 100) / 100
const dbPath = process.env.GU_DIST || 'dist'
const variants = (process.env.GU_VARIANTS || 'native,basic,performance,common').split(',')
const rounds = Number(process.env.GU_ROUNDS || 1)
const count = Number(process.env.GU_TURNS || 100),
  waitFor = Number(process.env.GU_REST || 47)
const report = {
  created: new Date().toISOString(),
  profile: 'fresh per variant, no settings tab',
  cpu: cpus()[0].model,
  logical: cpus().length,
  memoryGiB: fixed(totalmem() / 2 ** 30),
  count,
  rounds,
  waitFor,
  sha256: createHash('sha256')
    .update(await readFile(join(dbPath, 'content.js')))
    .digest('hex'),
  samples: [],
}
async function targets(b) {
  const { targetInfos } = await b.send('Target.getTargets')
  return targetInfos
}
async function initConfig(b, variant) {
  if (['native', 'common', 'previous'].includes(variant)) return
  let worker
  for (let i = 0; i < 60; i++) {
    worker = (await targets(b)).find((x) => x.type === 'service_worker' && x.url.includes(b.ids[0]))
    if (worker) break
    await pause(70)
  }
  if (!worker) throw Error('MV3 worker did not start during install')
  const { sessionId } = await b.send('Target.attachToTarget', { targetId: worker.targetId, flatten: true })
  await b.send('Runtime.enable', {}, sessionId)
  await pause(220)
  const features = Object.fromEntries(
    Object.keys(defaults.features).map((k) => [
      k,
      ['workspace', 'math', 'copy', 'code', 'tables', 'selection', 'shortcuts', 'reading'].includes(k),
    ]),
  )
  const cfg = {
    ...defaults,
    enabled: variant !== 'disabled',
    features,
    reader: { ...defaults.reader, restore: false },
  }
  if (variant === 'performance') cfg.features.performance = true
  if (variant === 'themeOnly' || variant === 'searchOnly' || variant === 'cvOnly') {
    cfg.features = Object.fromEntries(
      Object.keys(defaults.features).map((k) => [
        k,
        k === { themeOnly: 'theme', searchOnly: 'search', cvOnly: 'performance' }[variant] ||
          k === 'workspace',
      ]),
    )
  }
  if (variant === 'noTheme' || variant === 'noIndex' || variant === 'noCV' || variant === 'noLayout') {
    cfg.features = { ...defaults.features, theme: variant !== 'noTheme', performance: variant !== 'noCV' }
    cfg.autoIndex = variant !== 'noIndex'
    cfg.reader = { ...defaults.reader }
  }
  const result = await b.send(
    'Runtime.evaluate',
    {
      expression:
        '(async()=>{await chrome.storage.local.set({prefs:' + JSON.stringify(cfg) + '});return true})()',
      awaitPromise: true,
      returnByValue: true,
    },
    sessionId,
  )
  if (!result.result?.value)
    throw Error(
      'Unable to configure test profile ' +
        (result.exceptionDetails?.text || result.result?.description || ''),
    )
  await b.send('Target.detachFromTarget', { sessionId })
}
async function findPID(b, p) {
  const pids = new Set()
  const frameId = (await p.call('Page.getFrameTree')).frameTree.frame.id
  const listener = ({ value }) => {
    for (const event of value) {
      if (event.name === 'TracingStartedInBrowser') {
        for (const frame of event.args?.data?.frames || [])
          if (frame.frame === frameId && Number.isInteger(frame.processId)) pids.add(frame.processId)
      }
      if (event.name === 'UserTiming::Measure' || event.name === 'gu-verification-pid')
        if (event.pid) pids.add(event.pid)
    }
  }
  b.events.on('Tracing.dataCollected', listener)
  try {
    await b.send('Tracing.start', {
      categories: 'devtools.timeline,disabled-by-default-devtools.timeline,blink.user_timing',
      transferMode: 'ReportEvents',
    })
    await p.js('performance.mark("gu-verification-pid");true')
    const done = once(b.events, 'Tracing.tracingComplete')
    await b.send('Tracing.end')
    await done
  } finally {
    b.events.off('Tracing.dataCollected', listener)
  }
  return [...pids]
}
async function memoryOf(b, p, rendererIDs, started) {
  const worker = (await targets(b)).find((t) => t.type === 'service_worker' && t.url.includes(b.ids[0]))
  const { processInfo } = await b.send('SystemInfo.getProcessInfo')
  const ids = processInfo.map((p) => Number(p.id)).filter((n) => Number.isSafeInteger(n) && n > 0)
  const script =
    '$live=Get-Process -Id ' +
    ids.join(',') +
    ' -ErrorAction SilentlyContinue; $live | ForEach-Object { [PSCustomObject]@{ id=$_.Id;privateBytes=$_.PrivateMemorySize64;resident=$_.WorkingSet64 } } | ConvertTo-Json -Compress'
  const { stdout } = await promisify(execFile)(
    'pwsh.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 15000 },
  )
  const values = [JSON.parse(stdout)]
    .flat()
    .filter((t) => ids.includes(t.id))
    .map((t) => ({ ...t, type: processInfo.find((p) => p.id === t.id)?.type || 'other' }))
  const sum = (v, k = 'privateBytes') => fixed(v.reduce((a, n) => a + n[k], 0) / 1048576)
  const renders = values.filter((x) => x.type.toLowerCase() === 'renderer')
  const renderer = values.filter((x) => rendererIDs.includes(x.id))
  const dom = await p.call('Memory.getDOMCounters')
  const heap = await p.call('Runtime.getHeapUsage')
  return {
    atSec: fixed((Date.now() - started) / 1000),
    workerActive: !!worker,
    totalMiB: sum(values),
    processCount: values.length,
    renderers: renders.length,
    renderAllMiB: sum(renders),
    pagePidCount: renderer.length,
    pagePrivateMiB: sum(renderer),
    pageWorkingSetMiB: sum(renderer, 'resident'),
    pageJSHeapMiB: fixed(heap.usedSize / 1048576),
    dom,
    processBreakdown: Object.fromEntries(
      [...new Set(values.map((x) => x.type))].map((k) => [k, sum(values.filter((x) => x.type === k))]),
    ),
  }
}
for (let round = 1; round <= rounds; round++) {
  for (const variant of variants.slice(round - 1).concat(variants.slice(0, round - 1))) {
    const folder =
      variant === 'previous'
        ? process.env.GU_PREVIOUS
        : process.env.GU_CSS_SWEEP
          ? '.work/sweep/' + variant
          : 'dist'
    if (variant === 'previous') {
      assert.ok(folder, 'Set GU_PREVIOUS to the extracted prior release folder')
      const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'))
      assert.equal(manifest.name, 'Gemini Ultimate')
      assert.equal(manifest.version, '1.1.0')
      report.previousHash = createHash('sha256')
        .update(await readFile(join(folder, 'content.js')))
        .digest('hex')
    }
    await withEdge(
      { extensions: variant === 'native' ? [] : [folder], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] },
      async (b) => {
        report.browser = b.version.product
        await initConfig(b, process.env.GU_CSS_SWEEP ? 'common' : variant)
        const p = await b.page()
        const external = await intercept(p, { count, histories: 220, heavy: true })
        const start = Date.now()
        await p.go('https://gemini.google.com/app/demo01')
        await p.wait('!!window.F')
        if (variant !== 'native') {
          await extend(p, b.ids[0])
          if (variant !== 'disabled') await p.ready('!!q(".gu-handle")')
        }
        if (
          process.env.GU_CSS_SWEEP ||
          ['previous', 'common', 'searchOnly', 'noTheme', 'noCV'].includes(variant)
        )
          await p.ready(
            '(async()=> (await chrome.storage.local.get("change")).change?.area==="index")()',
            50000,
          )
        const rendererIDs = await findPID(b, p)
        await pause(Math.max(0, 6000 - (Date.now() - start)))
        const item = { variant, round }
        report.samples.push(item)
        item.active = await memoryOf(b, p, rendererIDs, start)
        console.log(
          variant,
          round,
          'PIDs',
          rendererIDs.length,
          'active',
          item.active.pagePrivateMiB,
          item.active.totalMiB,
          item.active.workerActive,
        )
        await record(process.env.GU_MEMORY_REPORT || 'memory.json', report)
        const idleCpu = await b.send('SystemInfo.getProcessInfo')
        const begin = Date.now()
        await pause(Math.max(0, waitFor * 1000 - (Date.now() - start)))
        const elapsed = Date.now() - begin
        const wakeCpu = await b.send('SystemInfo.getProcessInfo')
        const cpuMs = wakeCpu.processInfo.reduce((s, e) => {
          const old = idleCpu.processInfo.find((t) => t.id === e.id)
          return s + (old ? Math.max(0, e.cpuTime - old.cpuTime) * 1000 : 0)
        }, 0)
        item.idleCpu = {
          elapsedMs: elapsed,
          cpuMs: fixed(cpuMs),
          pctOfMachine: fixed((cpuMs * 100) / elapsed / cpus().length),
        }
        item.idle = await memoryOf(b, p, rendererIDs, start)
        await p.call('HeapProfiler.collectGarbage')
        await pause(140)
        item.afterGC = await memoryOf(b, p, rendererIDs, start)
        if (variant === 'common' || variant === 'previous') {
          await p.open('搜索')
          await p.gu('setField(q(".gp-query input"),"复习")')
          await p.ready('!!q("[data-chat] mark")')
          item.woken = (await targets(b)).some((t) => t.type === 'service_worker' && t.url.includes(b.ids[0]))
        }
        item.errors = p.errors
        item.requests = external
        assert.deepEqual(item.errors, [])
        assert.deepEqual(item.requests, [])
        for (const window of [item.active, item.idle, item.afterGC]) {
          assert.equal(window.pagePidCount, 1)
          assert.ok(window.pagePrivateMiB > 0)
        }
        if (variant === 'common' || variant === 'previous') assert.equal(item.woken, true)
        console.log(
          variant,
          round,
          'idle',
          item.idle.pagePrivateMiB,
          item.idle.totalMiB,
          item.idle.workerActive,
          'after GC',
          item.afterGC.pageJSHeapMiB,
          'wake search',
          item.woken,
        )
        await record(process.env.GU_MEMORY_REPORT || 'memory.json', report)
      },
    )
  }
}
