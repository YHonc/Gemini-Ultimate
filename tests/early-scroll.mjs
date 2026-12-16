// A cold, empty profile on every trial. Begin scrolling from the page, before waiting
// for the extension, its index or any quiet period. No user account or network.
import { withEdge, record, pause } from './edge.mjs'
import { intercept, extend } from './fixture.mjs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const previous = process.env.GU_PREVIOUS
const current = process.env.GU_DIST || 'dist'
const rounds = Number(process.env.GU_ROUNDS || 3)
const counts = (process.env.GU_EARLY_COUNTS || '320,1000').split(',').map(Number)
const variants = previous ? ['native', 'previous', 'common'] : ['native', 'common']
const signature = async (dir, version) => {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
  assert.equal(manifest.name, 'Gemini Ultimate')
  if (version) assert.equal(manifest.version, version)
  return createHash('sha256')
    .update(await readFile(join(dir, 'content.js')))
    .digest('hex')
}
const report = {
  created: new Date().toISOString(),
  rounds,
  variants,
  counts,
  sha256: await signature(current),
  previousHash: previous ? await signature(previous, '1.1.0') : null,
  trials: [],
}
function install() {
  const fixed = (n) => Math.round(n * 100) / 100
  const frame = () => new Promise((done) => requestAnimationFrame(done))
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  function anchor() {
    const scroller = window.F.historyEl
    const r = scroller.getBoundingClientRect()
    const mid = document
      .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      ?.closest('[data-turn-id]')
    const id = mid?.getAttribute('data-turn-id')?.split('-').at(-1)
    return {
      height: scroller.scrollHeight,
      top: Math.round(scroller.scrollTop),
      turn: id == null ? null : Number(id),
      offset: mid ? fixed(mid.getBoundingClientRect().top - r.top) : null,
      progress: fixed((100 * scroller.scrollTop) / (scroller.scrollHeight - scroller.clientHeight)),
    }
  }
  window.firstAnchor = anchor
  async function sweep() {
    const tStart = performance.now()
    const scroll = window.F.historyEl
    const max = scroll.scrollHeight - scroll.clientHeight
    const steps = []
    let last = performance.now()
    const setAt = last
    let elapsed = 0
    // Same physical duration for every variant, independent of refresh rate.
    do {
      const fraction = Math.min(1, elapsed / 1000)
      scroll.scrollTop = Math.round(max * 0.76 * (1 - (1 - fraction) ** 2))
      await frame()
      const now = performance.now()
      steps.push(now - last)
      last = now
      elapsed = now - setAt
    } while (elapsed < 1000)
    scroll.scrollTop = Math.round(max * 0.76)
    await frame()
    const end = anchor()
    await wait(400)
    const short = anchor()
    const long = steps.filter((t) => t > 50)
    const sorted = steps.slice().sort((a, b) => a - b)
    return {
      startMs: fixed(tStart),
      steps: steps.length,
      elapsed: fixed(elapsed),
      firstGap: fixed(steps[0]),
      longest: fixed(Math.max(...steps)),
      p95: fixed(sorted[Math.ceil(sorted.length * 0.95) - 1]),
      over50: long.length,
      blockedMs: fixed(long.reduce((sum, t) => sum + t - 50, 0)),
      fps: fixed((steps.length * 1000) / elapsed),
      end,
      short,
    }
  }
  window.earlyTrial = (async () => {
    await new Promise((done) => document.addEventListener('DOMContentLoaded', done, { once: true }))
    const domMs = fixed(performance.now())
    // FCP can already have happened while the page was being built.
    const paint = await new Promise((done) => {
      const obs = new PerformanceObserver((list) => {
        const first = list.getEntries().find((n) => n.name === 'first-contentful-paint')
        if (first) {
          obs.disconnect()
          done(first.startTime)
        }
      })
      obs.observe({ type: 'paint', buffered: true })
    })
    const requestedMs = Math.max(paint, domMs) + 100
    await wait(Math.max(0, requestedMs - performance.now()))
    const data = await sweep()
    return { domMs, paintMs: fixed(paint), delayMs: fixed(data.startMs - requestedMs), ...data }
  })()
}
for (const turns of counts) {
  for (let r = 0; r < rounds; r++) {
    const order = variants.slice(r % variants.length).concat(variants.slice(0, r % variants.length))
    for (const variant of order) {
      const extensions = variant === 'native' ? [] : variant === 'previous' ? [previous] : ['dist']
      await withEdge({ extensions, flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
        const p = await b.page()
        const external = await intercept(p, { count: turns, histories: 240, heavy: true })
        await p.call('Page.addScriptToEvaluateOnNewDocument', { source: '(' + String(install) + ')()' })
        await p.go('https://gemini.google.com/app/demo01')
        const row = await p.js('window.earlyTrial', undefined, 90000)
        assert.ok(row?.steps > 0 && row.elapsed >= 1000 && row.paintMs > 0)
        if (variant !== 'native') {
          await extend(p, b.ids[0])
          await p.ready(
            '(async()=>{const c=(await chrome.storage.local.get("change")).change;if(!c?.owner)return false;const s=await chrome.runtime.sendMessage({type:"stats",owner:c.owner});return s.ok&&s.value.messages===' +
              turns * 2 +
              '})()',
            125000,
          )
        }
        await pause(500)
        const settled = await p.js('firstAnchor()')
        const total = await p.js(
          '({answers:document.querySelectorAll("model-response").length, users:document.querySelectorAll("user-query").length, formulas:document.querySelectorAll("[data-math]").length, tables:document.querySelectorAll("table").length, code:document.querySelectorAll("pre").length, sent:F.recorded.length})',
        )
        assert.deepEqual(total, {
          answers: turns,
          users: turns,
          formulas: turns * 2,
          tables: turns,
          code: turns,
          sent: 0,
        })
        assert.ok(Number.isInteger(settled.turn) && settled.turn >= 0 && settled.turn < turns)
        assert.deepEqual(p.errors, [])
        assert.deepEqual(external, [])
        const trial = {
          variant,
          turns,
          run: r + 1,
          edge: b.version.product,
          ...row,
          settled,
          total,
          turnShift: row.end.turn == null ? null : settled.turn - row.end.turn,
          errors: p.errors,
          requests: external,
        }
        report.trials.push(trial)
        await record(process.env.GU_EARLY_REPORT || 'early-scroll.json', report)
        console.log(
          turns,
          variant,
          r + 1,
          'FCP',
          row.paintMs,
          'delay',
          row.delayMs,
          'fps',
          row.fps,
          'p95',
          row.p95,
          'longest',
          row.longest,
          'shift',
          trial.turnShift,
          'range',
          settled.height - row.end.height,
        )
      })
    }
  }
}
