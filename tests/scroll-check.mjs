// Navigate a long chat at normal and fling speeds. Layout counters are taken
// outside the timed loop so reading geometry does not force a layout per frame.
import { withEdge, record, pause } from './edge.mjs'
import { startPage } from './lab.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const dist = process.env.GU_DIST || 'dist'
const proof = {
  created: new Date().toISOString(),
  sha256: createHash('sha256')
    .update(await readFile(dist + '/content.js'))
    .digest('hex'),
  cases: [],
}
for (const [turns, heavy] of [
  [320, true],
  [1000, false],
]) {
  await withEdge({ extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
    const p = await startPage(b, 1023, { count: turns, histories: 125, heavy })
    await p.ready('(async()=> (await api("stats")).messages===' + turns * 2 + ')()', 125000)
    await p.wait(
      '!document.querySelector("[data-gu-sizing],[data-gu-first]") && !!document.querySelector("[data-gu-cv]")',
      { timeout: 30000 },
    )
    const read = () => p.js('(' + String(totals) + ')()')
    await pause(1250)
    const before = await read()
    assert.ok(before.metadata > 0 && before.metadata < 28)
    const samples = []
    for (const end of [0.92, 0.37, 1, 0.13, 0.63, 0]) {
      const data = await p.js('(' + String(sweep) + ')(' + end + ')')
      await pause(330)
      const after = await read()
      assert.equal(after.users, before.users)
      assert.equal(after.answers, before.answers)
      assert.equal(after.math, before.math)
      assert.equal(after.tables, before.tables)
      assert.equal(after.code, before.code)
      assert.equal(after.characters, before.characters)
      assert.ok(
        Math.abs(before.height - after.height) <= 5,
        'scroll height delta ' + (after.height - before.height),
      )
      assert.ok(
        after.visibleRows > 0 && !after.blank && after.visibleInfo === after.visibleRows,
        'visible rows without metadata ' + JSON.stringify(after),
      )
      assert.ok(after.metadata > 0 && after.metadata < 28, 'excess metadata')
      assert.ok(Math.abs(after.position - end) < 0.006)
      samples.push({
        ...data,
        rangeDelta: after.height - before.height,
        visible: after.visibleRows,
        mounted: after.metadata,
        position: after.position,
      })
    }
    await p.set({ features: { performance: false, stats: false } })
    await p.wait(
      '!document.querySelector("[data-gu-cached],[data-gu-cv],[data-gu-first],[data-gu-sizing],gu-stat-space,gu-turn-info")',
    )
    assert.equal((await read()).characters, before.characters)
    assert.deepEqual(p.errors, [])
    assert.deepEqual(p.logs, [])
    assert.deepEqual(p.external, [])
    proof.cases.push({
      browser: b.version.product,
      turns,
      heavy,
      before,
      samples,
      restored: true,
      errors: p.errors,
      logs: p.logs,
      requests: p.external,
    })
    console.log(
      'PASS',
      turns,
      'turns',
      samples.map((x) => [x.rangeDelta, x.mounted, x.visible, x.fps]),
    )
  })
}
await record('scroll-check.json', proof)
function totals() {
  const q = (s, n = document) => [...n.querySelectorAll(s)]
  const root = window.F.historyEl,
    clip = root.getBoundingClientRect()
  const rows = q('user-query,model-response', root)
  const visible = rows.filter((n) => {
    const r = n.getBoundingClientRect()
    return r.top < clip.bottom && r.bottom > clip.top
  })
  return {
    height: root.scrollHeight,
    users: q('user-query').length,
    answers: q('model-response').length,
    metadata: q('gu-turn-info', root).length,
    visibleRows: visible.length,
    visibleInfo: visible.filter((n) => n.nextElementSibling?.localName === 'gu-turn-info').length,
    blank: visible.some((n) => !n.textContent.trim() || n.getBoundingClientRect().height <= 0),
    math: q('[data-math]', root).length,
    tables: q('table', root).length,
    code: q('pre', root).length,
    characters: root.textContent.length,
    position: +(root.scrollTop / (root.scrollHeight - root.clientHeight)).toFixed(4),
  }
}
async function sweep(end) {
  const root = window.F.historyEl,
    max = root.scrollHeight - root.clientHeight,
    from = root.scrollTop
  const frame = () => new Promise((r) => requestAnimationFrame(r))
  const t0 = await frame()
  let last = t0
  const intervals = []
  for (let i = 1; i <= 60; i++) {
    root.scrollTop = Math.round(from + ((end * max - from) * i) / 60)
    let t = await frame()
    intervals.push(t - last)
    last = t
  }
  return {
    fps: Math.round((60000 / (last - t0)) * 100) / 100,
    p95: +intervals.sort((a, b) => a - b)[56].toFixed(2),
  }
}
