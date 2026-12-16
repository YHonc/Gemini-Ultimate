// A fling can be interrupted by a tab switch, a route replacement or a setting change.
// Check the controls that actually landed beside each visible message, including after resume.
import { withEdge, record, buildHashes, pause } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import assert from 'node:assert/strict'
const data = { time: new Date().toISOString(), build: await buildHashes(), checks: [] }
function readViewport() {
  const host = window.F.historyEl
  const view = host.getBoundingClientRect()
  const users = [...host.querySelectorAll('user-query,model-response')]
  const visible = users.filter((node) => {
    const rect = node.getBoundingClientRect()
    return rect.bottom > view.top && rect.top < view.bottom
  })
  return {
    rows: users.length,
    paired: users.filter((n) => n.nextElementSibling?.matches('gu-turn-info,gu-stat-space')).length,
    visible: visible.length,
    present: visible.filter(
      (node) =>
        node.nextElementSibling?.localName === 'gu-turn-info' &&
        node.nextElementSibling?.getClientRects().length,
    ).length,
    duplicated: host.querySelectorAll(
      'gu-turn-info+gu-turn-info,gu-stat-space+gu-turn-info,gu-turn-info+gu-stat-space,gu-stat-space+gu-stat-space',
    ).length,
    live: host.querySelectorAll('gu-turn-info').length,
    placeholders: host.querySelectorAll('gu-stat-space').length,
    workbenches: document.querySelectorAll('gu-ultimate').length,
    mounted: !!host.querySelector('[data-gu-cv]'),
    sent: window.F.recorded.length,
    editing: document.querySelector('[data-test-id=textarea-wrapper] [role=textbox]')?.textContent,
  }
}
await withEdge({ extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
  const p = await startPage(b, 1301, { count: 160, histories: 28 })
  data.edge = b.version.product
  await p.waitIndex(320)
  const other = await b.page()
  await activate(p)
  const read = '(' + String(readViewport) + ')()'
  const sample = async (name, count) => {
    await p.wait(
      '(()=>{const r=' + read + ';return r.rows===' + count + '&&r.visible>0&&r.visible===r.present})()',
      { timeout: 9000 },
    )
    await pause(120)
    const { editing, ...state } = await p.js(read)
    assert.equal(state.rows, count)
    assert.ok(state.visible > 0 && state.present === state.visible, name)
    assert.equal(state.duplicated, 0)
    assert.equal(state.live + state.placeholders, state.rows)
    assert.equal(state.paired, state.rows)
    assert.ok(state.live > 0 && state.live < 28)
    assert.equal(state.sent, 0)
    assert.equal(state.workbenches, 1)
    assert.equal(editing, '保留这段草稿')
    data.checks.push({ name, ...state, draftKept: true })
  }
  const reach = async (ratio) =>
    p.js(
      '(()=>{const h=F.historyEl;h.scrollTop=(h.scrollHeight-h.clientHeight)*' +
        ratio +
        ';h.dispatchEvent(new Event("scroll"));return true})()',
    )
  await p.js('F.edit.textContent="保留这段草稿";true')
  await sample('initial', 320)
  await reach(0.82)
  await activate(other)
  await p.wait('document.hidden')
  await pause(350)
  await activate(p)
  await sample('backgroundReturn', 320)
  await reach(0.19)
  await p.js('F.route("swapped",128,20)')
  await p.wait('!!document.querySelector("[data-turn-id=pair-swapped-0]")')
  await sample('routeDuringScroll', 256)
  await reach(0.65)
  await p.set({ features: { stats: false } })
  await p.wait('!document.querySelector("gu-turn-info,gu-stat-space,gu-conversation-summary")')
  await p.set({ features: { stats: true } })
  await sample('reEnable', 256)
  await reach(0.52)
  await p.resize(768, 713)
  await pause(700)
  await sample('resizeDuringScroll', 256)
  await p.js('F.route("shortchat",3,20)')
  await p.wait('!!document.querySelector("[data-turn-id=pair-shortchat-0]")')
  await p.wait('!document.querySelector("[data-gu-first],[data-gu-cached],[data-gu-cv],[data-gu-sizing]")')
  await reach(0.98)
  await pause(350)
  await sample('shortChat', 6)
  await p.set({ enabled: false })
  await p.wait(
    '!document.querySelector("gu-turn-info,gu-stat-space,[data-gu-first],[data-gu-cached],[data-gu-cv],[data-gu-sizing],gu-ultimate")',
  )
  assert.equal(await p.js('F.edit.textContent'), '保留这段草稿')
  assert.deepEqual(p.external, [])
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.logs, [])
  data.released = true
  console.log(data.checks.map((r) => [r.name, r.present, r.visible, r.live, r.placeholders]))
})
await record('viewport-recovery.json', data)
