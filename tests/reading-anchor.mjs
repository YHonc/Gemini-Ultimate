// On short conversations two late information rows used to change the range
// of a saved scroll percentage after the user had already stopped scrolling.
import { withEdge, pause, record, buildHashes } from './edge.mjs'
import { startPage } from './lab.mjs'
import assert from 'node:assert/strict'
const note = { time: new Date().toISOString(), build: await buildHashes(), stops: [] }
await withEdge({ extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
  const p = await startPage(b, 1718, { count: 4, histories: 12 })
  await p.waitIndex(8)
  await p.set({ reader: { restore: true } })
  await pause(720)
  const location =
    '(()=>{const r=F.historyEl;return {range:r.scrollHeight-r.clientHeight,ratio:r.scrollTop/(r.scrollHeight-r.clientHeight),bars:r.querySelectorAll("gu-turn-info").length}})()'
  note.edge = b.version.product
  note.initial = await p.js(location)
  for (const ratio of [0.46, 0.68, 0.12, 0.97]) {
    await p.js(
      'F.historyEl.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));F.historyEl.scrollTop=(F.historyEl.scrollHeight-F.historyEl.clientHeight)*' +
        ratio,
    )
    await pause(420)
    const row = await p.js(location)
    note.stops.push({ expected: ratio, ...row })
  }
  await p.set({ features: { reading: false } })
  await p.set({ features: { reading: true } })
  note.saved = (await p.api('chat', { key: 'chat:demo01' })).progress
  note.sent = await p.js('F.recorded.length')
  console.log(note.initial, note.stops, note.saved)
  for (const row of note.stops) {
    assert.ok(
      Math.abs(row.range - note.initial.range) <= 2,
      'reading range moved by ' + (row.range - note.initial.range) + ' px',
    )
    assert.ok(Math.abs(row.ratio - row.expected) < 0.005)
  }
  assert.ok(Math.abs(note.saved - 0.97) < 0.005)
  assert.equal(note.sent, 0)
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.external, [])
  assert.deepEqual(p.logs, [])
})
await record('reading-anchor.json', note)
