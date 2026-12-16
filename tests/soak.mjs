import { withEdge, record, pause, buildHashes } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const cycles = Number(process.env.GU_CYCLES || 120)
const pace = Number(process.env.GU_PACE || 1700)
const step = Number(process.env.GU_SAMPLE || 15)
const reading = process.env.GU_READING === '1'
const name = process.env.GU_SOAK_REPORT || 'edge-soak.json'
const data = {
  started: new Date().toISOString(),
  build: await buildHashes(),
  cycles,
  pace,
  reading,
  progressChecks: 0,
  searchChecks: [],
  sampleEvery: step,
  hash: createHash('sha256')
    .update(await readFile((process.env.GU_DIST || 'dist') + '/content.js'))
    .digest('hex'),
  stats: [],
  epochs: [],
  retained: [],
}
function fixed(v) {
  return Math.round(v * 1000) / 1000
}
async function retained(p, cycle) {
  let chunks = []
  if (!p.heapListener) {
    p.heapListener = true
    p.on('HeapProfiler.addHeapSnapshotChunk', (event) => {
      if (p.collectHeap) p.collectHeap.push(event.chunk)
    })
  }
  p.collectHeap = chunks
  try {
    await p.call(
      'HeapProfiler.takeHeapSnapshot',
      { reportProgress: false, captureNumericValue: false },
      90000,
    )
  } finally {
    p.collectHeap = null
  }
  const dump = JSON.parse(chunks.join(''))
  chunks = []
  const { meta } = dump.snapshot,
    n = dump.nodes,
    width = meta.node_fields.length
  const kinds = meta.node_types[0],
    nameAt = meta.node_fields.indexOf('name'),
    sizeAt = meta.node_fields.indexOf('self_size'),
    detached = meta.node_fields.indexOf('detachedness')
  const totals = {},
    tracked = {}
  const allowed = new Set([
    'HTMLDivElement',
    'HTMLButtonElement',
    'HTMLSpanElement',
    'HTMLDocument',
    'ShadowRoot',
    'EventListener',
    'Array',
    'Object',
    'Map',
    'Set',
    'WeakMap',
    'WeakSet',
    'AbortController',
    'AbortSignal',
    'MutationObserver',
    'IntersectionObserver',
    'ResizeObserver',
    'CSSStyleSheet',
    'Promise',
    'EventTarget',
    'StaticRange',
    'Range',
  ])
  let detachedNodes = 0
  for (let i = 0; i < n.length; i += width) {
    const kind = kinds[n[i]],
      name = dump.strings[n[i + nameAt]]
    totals[kind] = (totals[kind] || 0) + n[i + sizeAt]
    if (allowed.has(name) && ['object', 'native'].includes(kind)) tracked[name] = (tracked[name] || 0) + 1
    if (detached >= 0 && n[i + detached] === 2 && kind === 'native') detachedNodes++
  }
  return { cycle, totals, tracked, detachedNodes }
}
await withEdge({ extensions: ['dist'] }, async (b) => {
  data.browser = b.version.product
  const p = await startPage(b, 208, { count: 18, histories: 60 })
  const q = await startPage(b, 208, { count: 12, histories: 60 })
  await activate(p)
  await p.waitIndex(36)
  await p.set({ features: { drafts: true }, reader: { hold: true, restore: reading } })
  await p.open()
  await p.ready('!!q("[data-widget=outline]")')
  await p.click('收起工作台')
  const start = Date.now()
  const capture = async (i) => {
    await p.call('HeapProfiler.collectGarbage')
    await q.call('HeapProfiler.collectGarbage')
    await pause(80)
    const counts = await p.call('Memory.getDOMCounters')
    const heap = await p.call('Runtime.getHeapUsage')
    const qheap = await q.call('Runtime.getHeapUsage')
    const snap = {
      cycle: i,
      seconds: fixed((Date.now() - start) / 1000),
      heapMiB: fixed(heap.usedSize / 1048576),
      secondMiB: fixed(qheap.usedSize / 1048576),
      ...counts,
      errors: p.errors.length + q.errors.length,
      warnings: p.logs.length + q.logs.length,
      panels: await p.gu('qa(".gu-panel").length'),
      mounts: await p.js('document.querySelectorAll("gu-ultimate").length'),
      domSize: await p.js('document.querySelectorAll("*").length'),
      work: await p.gu('sdata()'),
    }
    assert.equal(snap.mounts, 1)
    assert.equal(snap.panels, 1)
    data.stats.push(snap)
    await record(name, data)
    console.log(i, snap.seconds, snap.heapMiB, snap.nodes, snap.jsEventListeners, snap.errors, snap.warnings)
  }
  await capture(0)
  for (let i = 1; i <= cycles; i++) {
    const t = Date.now(),
      chat = 'demo' + String((i % 12) + 1).padStart(2, '0')
    await p.js('F.route("' + chat + '",18,40)')
    await p.wait('!!document.querySelector("[data-turn-id=\\"pair-' + chat + '-0\\"]")')
    if (i % 3 === 0) await p.js('void F.stream(22,16)')
    await p.open(i % 4 === 0 ? '搜索' : 'home')
    if (i % 4 === 0) {
      const started = Date.now()
      const phrase = i % 12 === 8 ? '平面上的距离' : '关键问题'
      try {
        await p.gu(
          'globalThis.priorSort=q(".gp-result-head select");globalThis.expectedQuery=' +
            JSON.stringify(phrase) +
            ';setField(q(".gp-query input"),expectedQuery)',
        )
        const matched = await p.ready(
          'q(".gp-query input")?.value===expectedQuery && !!q(".gp-result-head select") && q(".gp-result-head select")!==priorSort && qa("[data-chat] mark").filter(n=>n.textContent.includes(expectedQuery)).length',
        )
        await p.gu('delete globalThis.priorSort;delete globalThis.expectedQuery')
        data.searchChecks.push({ cycle: i, ms: Date.now() - started, matched, phrase })
      } catch (error) {
        const snapshot = await p
          .gu(
            `(()=>{
          const panel=q(".gu-panel"), warning=q(".gp-error")?.textContent||''
          return {hidden:document.hidden,focused:document.hasFocus(),panel:panel?.hidden===false,
            currentTab:q(".gp-tabs .chosen")?.textContent, inputPresent:!!q(".gp-query input"),
            queryKept:q(".gp-query input")?.value===globalThis.expectedQuery, heading:q(".gp-result-head")?.textContent,
            sort:!!q(".gp-result-head select"), found:qa("[data-chat]").length, highlighters:qa("[data-chat] mark").length,
            error:warning.slice(0,120), notice:q(".notice")?.textContent?.slice(0,120)}
        })()`,
          )
          .catch(() => null)
        data.failure = {
          cycle: i,
          elapsedMs: Date.now() - started,
          snapshot,
          errors: p.errors.length,
          warnings: p.logs.length,
        }
        console.error('Search did not complete', data.failure)
        await record(name, data)
        throw error
      }
    }
    if (reading) {
      const ratio = 0.25 + (i % 9) * 0.05
      await p.js(
        'F.historyEl.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));F.historyEl.scrollTop=(F.historyEl.scrollHeight-F.historyEl.clientHeight)*' +
          ratio,
      )
    } else await p.js('F.historyEl.scrollTop=F.historyEl.scrollHeight*.7')
    await pause(180)
    await p.click('收起工作台')
    if (i % 5 === 0) await p.set({ look: { theme: i % 10 ? 'dark' : 'system' } })
    if (i % 15 === 0) {
      await p.set({ features: { selection: false, math: false, reading: false, code: false } })
      await p.set({ features: { selection: true, math: true, reading: true, code: true } })
    }
    if (i % 24 === 0) {
      await activate(q)
      await q.js('F.historyEl.scrollTop=F.historyEl.scrollHeight')
      await q.open('文件夹')
      await pause(200)
      await q.click('收起工作台')
      await activate(p)
      data.epochs.push({ cycle: i, ok: await p.js('document.visibilityState==="visible"') })
    }
    await pause(Math.max(0, pace - (Date.now() - t)))
    if (reading && i % 5 === 0) {
      const saved = await p.api('chat', { key: 'chat:' + chat })
      const expected = 0.25 + (i % 9) * 0.05
      assert.ok(
        Math.abs(saved.progress - expected) < 0.025,
        'read progress at ' + i + ' was ' + saved.progress + ' vs ' + expected,
      )
      data.progressChecks++
    }
    if (i % step === 0 || i === cycles) await capture(i)
    if (process.env.GU_HEAP && (i === step * 2 || i === cycles || i === Math.round(cycles / 2))) {
      data.retained.push(await retained(p, i))
      await record(name, data)
    }
  }
  data.durationSeconds = fixed((Date.now() - start) / 1000)
  const stable = data.stats.filter((t) => t.cycle >= step * 2)
  const half = Math.floor(stable.length / 2)
  const mean = (a, k) => a.reduce((s, t) => s + t[k], 0) / a.length
  if (half) {
    data.driftMiB = fixed(mean(stable.slice(-half), 'heapMiB') - mean(stable.slice(0, half), 'heapMiB'))
    data.listenerDiff = fixed(
      mean(stable.slice(-half), 'jsEventListeners') - mean(stable.slice(0, half), 'jsEventListeners'),
    )
    data.domDiff = fixed(mean(stable.slice(-half), 'nodes') - mean(stable.slice(0, half), 'nodes'))
  }
  data.errors = [...p.errors, ...q.errors]
  data.logs = [...p.logs, ...q.logs].slice(0, 12)
  data.requests = [...p.external, ...q.external]
  data.ended = new Date().toISOString()
  await record(name, data)
  assert.deepEqual(data.errors, [])
  assert.deepEqual(data.logs, [])
  assert.deepEqual(data.requests, [])
  assert.equal(data.searchChecks.length, Math.floor(cycles / 4))
  if (half) {
    assert.ok(data.driftMiB < 2)
    assert.ok(data.listenerDiff < 35)
  }
})
