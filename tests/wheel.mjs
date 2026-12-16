// Browser wheel input in a disposable, offline Edge profile. No assignments
// to the scroll position in the test. Everything in the conversation is synthetic.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { withEdge, record, pause, buildHashes } from './edge.mjs'
import { startPage } from './lab.mjs'
import { intercept } from './fixture.mjs'

const prior = process.env.GU_PREVIOUS
const smoke = process.argv.includes('--smoke')
const turns = smoke ? 160 : 1000
const histories = 771
const cycles = smoke ? 1 : 3
const variants = smoke ? ['common'] : prior ? ['native', 'previous', 'common'] : ['native', 'common']
const sample = { time: new Date().toISOString(), turns, histories, build: await buildHashes(), cases: [] }
if (prior) {
  const manifest = JSON.parse(await readFile(join(prior, 'manifest.json'), 'utf8'))
  assert.equal(manifest.name, 'Gemini Ultimate')
  assert.equal(manifest.version, '1.1.0')
  sample.previousHash = (await buildHashes(prior))['content.js']
}
function snapshot() {
  const root = window.F.historyEl
  const box = root.getBoundingClientRect()
  const rows = [...root.querySelectorAll('user-query,model-response')]
  const visible = rows.filter((e) => {
    const rect = e.getBoundingClientRect()
    return rect.top < box.bottom && rect.bottom > box.top
  })
  return {
    position: root.scrollTop,
    height: root.scrollHeight,
    visible: visible.length,
    info: visible.filter((e) => e.nextElementSibling?.localName === 'gu-turn-info').length,
    populated: visible.filter((e) => e.textContent.trim() && e.getBoundingClientRect().height > 0).length,
    side: document.querySelector('side-navigation-content').scrollTop,
    cards: document.querySelectorAll('nav [data-test-id=conversation]').length,
    questions: root.querySelectorAll('user-query').length,
    answers: root.querySelectorAll('model-response').length,
    math: root.querySelectorAll('[data-math]').length,
    tables: root.querySelectorAll('table').length,
    code: root.querySelectorAll('pre').length,
    chars: root.textContent.length,
    sendCount: window.F.recorded.length,
  }
}
function observe() {
  const scroller = window.F.historyEl
  const wheels = [],
    moves = []
  const controller = new AbortController()
  const opts = { passive: true, signal: controller.signal }
  scroller.addEventListener('wheel', (e) => wheels.push([performance.now(), e.deltaY, e.isTrusted]), opts)
  scroller.addEventListener('scroll', () => moves.push([performance.now(), scroller.scrollTop]), opts)
  const initial = scroller.scrollTop
  const obs = new PerformanceObserver((list) => longs.push(...list.getEntries().map((e) => e.duration)))
  const longs = []
  obs.observe({ entryTypes: ['longtask'] })
  window.finishWheel = () => {
    controller.abort()
    obs.disconnect()
    delete window.finishWheel
    const round = (n) => Math.round(n * 100) / 100
    return {
      wheelEvents: wheels.length,
      untrusted: wheels.filter((w) => !w[2]).length,
      received: wheels.reduce((n, w) => n + w[1], 0),
      scrollEvents: moves.length,
      start: initial,
      end: scroller.scrollTop,
      stepTimes: moves.map((m) => round(m[0] - wheels[0][0])),
      steps: moves.map((m) => m[1]),
      longs,
    }
  }
  const r = scroller.getBoundingClientRect()
  const x = Math.round(r.left + r.width * 0.36),
    y = Math.round(r.top + r.height * 0.46)
  return { x, y, inside: scroller.contains(document.elementFromPoint(x, y)) }
}
const fixed = (n) => Math.round(n * 100) / 100
const observeState = async (p) => p.js('(' + String(snapshot) + ')()')
const panelTopOf = async (p) => p.gu('q(".gp-scroll").scrollTop')
async function scrollResults(p) {
  const point = await p.gu(`(()=>{
    const pane = q(".gp-scroll"), rect=pane.getBoundingClientRect()
    const x=Math.floor(rect.left+rect.width*.35), y=Math.floor(rect.top+rect.height*.6)
    return {x,y,inside:pane.contains(U().elementFromPoint(x,y)),room:pane.scrollHeight-pane.clientHeight}
  })()`)
  assert.ok(point.inside && point.room > 500)
  const { x, y } = point
  const before = await observeState(p)
  const top = await panelTopOf(p)
  await p.gu(`(()=>{
    const panel=q(".gp-scroll"), history=document.querySelector("infinite-scroller"), signal=new AbortController(),events=[]
    for(const [name,node] of [["panel",panel],["chat",history]])node.addEventListener("wheel",e=>{
      events.push([name,e.deltaY,e.isTrusted])
    },{passive:true,capture:true,signal:signal.signal})
    globalThis.readWheel=()=>{signal.abort();delete globalThis.readWheel;return events}
    return true
  })()`)
  await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await pause(75)
  const hit = await p.gu(
    `q(".gp-scroll").matches(":hover") && q(".gp-scroll").contains(U().elementFromPoint(${x},${y}))`,
  )
  assert.ok(hit, 'pointer must reach search results before sending wheel input')
  const positions = []
  for (const deltaY of [480, -480]) {
    await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY })
    await pause(450)
    const panel = await panelTopOf(p)
    const state = await observeState(p)
    positions.push({ panel, chat: state.position - before.position, side: state.side - before.side })
  }
  const events = await p.gu('readWheel()')
  return { top, positions, events, hit }
}
async function burst(p, delta, count, withPanel) {
  const panelTop = withPanel ? await panelTopOf(p) : null
  const { x, y, inside } = await p.js('(' + String(observe) + ')()')
  assert.ok(inside, 'wheel target must be in the conversation')
  await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await pause(75)
  const start = performance.now(),
    pending = []
  for (let i = 0; i < count; i++) {
    const remaining = start + i * 12 - performance.now()
    if (remaining > 0) await pause(remaining)
    pending.push(p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', deltaX: 0, deltaY: delta, x, y }))
  }
  await Promise.all(pending)
  const elapsed = fixed(performance.now() - start)
  await pause(600)
  const seen = await p.js('finishWheel()')
  const intervals = seen.stepTimes
    .slice(1)
    .map((t, i) => fixed(t - seen.stepTimes[i]))
    .sort((a, b) => a - b)
  assert.ok(seen.scrollEvents > 1 && seen.wheelEvents > 0)
  assert.equal(seen.untrusted, 0)
  assert.equal(Math.round(seen.received), delta * count)
  assert.ok(delta > 0 ? seen.end > seen.start : seen.start > seen.end)
  return {
    delta,
    count,
    elapsed,
    ...seen,
    p95: intervals[Math.ceil(intervals.length * 0.95) - 1],
    slowest: intervals.at(-1),
    sideShift: withPanel ? (await panelTopOf(p)) - panelTop : 0,
    after: await observeState(p),
  }
}
async function sampleCase(b, variant, run) {
  const opt = { count: turns, histories, heavy: true }
  let p
  if (variant === 'native') {
    p = await b.page()
    p.external = await intercept(p, opt)
    await p.go('https://gemini.google.com/app/demo01')
    await p.wait('!!window.F')
  } else {
    p = await startPage(b, 793, opt)
    await p.ready('(async()=> (await api("stats")).messages===' + turns * 2 + ')()', 125000)
    await p.wait('!document.querySelector("[data-gu-first],[data-gu-sizing]")')
  }
  // Start at the same page age in every profile. Otherwise a native run can
  // start while the renderer is still processing first-use font and GC work.
  const readyMs = await p.js('performance.now()')
  await pause(Math.max(1200, (smoke ? 3000 : 22000) - readyMs))
  const setupMs = await p.js('performance.now()')
  const result = { variant, run, browser: b.version.product, readyMs, setupMs, groups: [] }
  for (const panel of variant === 'native' ? [false] : [false, true]) {
    let searchCount = 0
    if (panel) {
      await p.open('搜索')
      await p.ready('!!q(".gp-query input")')
      await p.gu('setField(q(".gp-query input"),"其他学习对话")')
      await p.ready('qa("[data-chat] mark").some(m=>m.textContent.includes("其他学习对话"))')
      searchCount = await p.gu('Number(q(".gp-result-head span").textContent.match(/\\d+/)?.[0])')
      await pause(1100)
    }
    const before = await observeState(p)
    const series = []
    for (const delta of [360, 1200, -1200, -360]) {
      const row = await burst(p, delta, smoke ? 28 : 90, panel)
      series.push(row)
      console.log(
        variant,
        run,
        panel ? 'search' : 'closed',
        delta,
        'events',
        row.scrollEvents,
        'P95',
        row.p95,
        'max',
        row.slowest,
        'delta',
        row.end - row.start,
        'info',
        row.after.info + '/' + row.after.visible,
        'height',
        row.after.height - before.height,
      )
    }
    const group = { panel, before, series, searchCount }
    if (panel) {
      group.resultScroll = await scrollResults(p)
      group.queryKept = await p.gu(
        'q(".gp-query input").value==="其他学习对话"&&qa("[data-chat] mark").some(m=>m.textContent.includes("其他学习对话"))',
      )
      group.queries = []
      for (const [term, hit] of [
        ['代码练习', 1],
        ['数学公式与推理', 1],
        ['其他学习对话', 767],
      ]) {
        // Start a new query as the previous broad request is being scheduled.
        await p.gu('setField(q(".gp-query input"),"学习")')
        await pause(184)
        const at = performance.now()
        await p.gu(
          'globalThis.lastSort=q(".gp-result-head select");setField(q(".gp-query input"),' +
            JSON.stringify(term) +
            ')',
        )
        await p.ready(
          'q(".gp-result-head select")!==lastSort && Number(q(".gp-result-head span")?.textContent.match(/\\d+/)?.[0])===' +
            hit +
            '&&qa("[data-chat] mark").some(m=>m.textContent.includes(' +
            JSON.stringify(term) +
            '))',
        )
        const ms = fixed(performance.now() - at)
        await pause(310)
        assert.ok(
          await p.gu(
            'q(".gp-query input").value===' +
              JSON.stringify(term) +
              '&&Number(q(".gp-result-head span").textContent.match(/\\d+/)[0])===' +
              hit,
          ),
        )
        group.queries.push({ term, hit, ms })
      }
      await p.gu('delete globalThis.lastSort')
    }
    result.groups.push(group)
  }
  return { ...result, errors: p.errors, logs: p.logs || [], requests: p.external }
}
for (let i = 0; i < cycles; i++) {
  const order = variants.slice(i % variants.length).concat(variants.slice(0, i % variants.length))
  for (const variant of order) {
    const extensions = variant === 'native' ? [] : [variant === 'common' ? 'dist' : prior]
    const row = await withEdge({ extensions, flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, (b) =>
      sampleCase(b, variant, i + 1),
    )
    sample.cases.push(row)
    await record(smoke ? 'wheel-smoke.json' : prior ? 'wheel.json' : 'wheel-current.json', sample)
    assert.deepEqual([row.logs, row.errors, row.requests], [[], [], []])
    for (const g of row.groups) {
      if (g.panel) {
        assert.equal(g.searchCount, 767)
        assert.equal(g.queryKept, true)
        const { top, positions, events } = g.resultScroll
        assert.deepEqual(events, [
          ['panel', 480, true],
          ['panel', -480, true],
        ])
        assert.equal(positions[0].panel - top, 480)
        assert.equal(positions[1].panel, top)
        assert.ok(positions.every((p) => p.chat === 0 && p.side === 0))
      }
      assert.equal(g.before.cards, histories)
      assert.equal(g.before.questions, turns)
      assert.equal(g.before.answers, turns)
      assert.equal(g.before.math, 2 * turns)
      assert.equal(g.before.tables, turns)
      assert.equal(g.before.code, turns)
      for (const step of g.series) {
        const a = step.after
        for (const k of ['questions', 'answers', 'cards', 'chars', 'math', 'tables', 'code', 'side'])
          assert.equal(a[k], g.before[k], k)
        assert.equal(a.sendCount, 0)
        assert.equal(step.sideShift, 0)
        assert.ok(a.visible > 0 && a.visible === a.populated)
        if (variant === 'common') {
          assert.equal(a.visible, a.info)
          assert.ok(Math.abs(a.height - g.before.height) < 6)
          assert.ok(Math.abs(step.end - step.start - step.delta * step.count) < 3)
        }
      }
    }
  }
}
console.log('Verified', sample.cases.length, 'offline browser runs')
