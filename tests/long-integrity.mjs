// Integrity under containment and collapsed messages. Do not retain text in the receipt.
import { withEdge, record, pause } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import { attached } from './fixture.mjs'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const turns = 1000
const result = await withEdge(
  { extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] },
  async (b) => {
    const began = Date.now()
    const p = await startPage(b, 808, { count: turns, histories: 120 })
    const data = {
      date: new Date().toISOString(),
      browser: b.version.product,
      turns,
      sha256: createHash('sha256')
        .update(await readFile((process.env.GU_DIST || 'dist') + '/content.js'))
        .digest('hex'),
    }
    const snapshot =
      '({users:document.querySelectorAll("user-query").length,answers:document.querySelectorAll("model-response").length,math:document.querySelectorAll("message-content [data-math]").length,tables:document.querySelectorAll("message-content table").length,code:document.querySelectorAll("message-content pre").length,images:document.querySelectorAll("message-content img").length,chars:document.querySelector("infinite-scroller").textContent.length})'
    const expected = await p.js(snapshot)
    assert.equal(expected.users, turns)
    assert.equal(expected.answers, turns)
    data.before = expected
    data.counts = await p.ready(
      '(async()=>{const s=await api("stats");return s.messages===2000 && s})()',
      160000,
    )
    data.indexMs = Date.now() - began
    data.offscreenCandidates = await p.js('document.querySelectorAll("[data-gu-cv]").length')
    assert.ok(data.offscreenCandidates > 400)
    const target = '第 847 轮'
    const q = await p.api('search', { params: { q: target, mode: 'exact' } })
    assert.equal(q.total, 1)
    assert.ok(q.rows[0].mid.endsWith('-846'))
    await p.open('搜索')
    await p.gu('setField(q(".gp-query input"),"第 847 轮")')
    await p.ready('!!q("[data-chat] mark")')
    await p.gu('q("[data-chat] .main").click()')
    await p.wait(
      '(()=>{const r=document.querySelector("[data-message-id=user-demo01-846]").getBoundingClientRect();return r.top>=0 && r.top<innerHeight})()',
    )
    data.landedOn = 847
    await p.click('收起工作台')
    await p.set({ reader: { collapse: 100 } })
    await p.wait('document.querySelectorAll("[data-gu-folded]").length>100')
    data.folded = await p.js('document.querySelectorAll("[data-gu-folded]").length')
    console.log('Indexed', data.counts.messages, 'CV', data.offscreenCandidates, 'folded', data.folded)
    await p.open('导出')
    await p.click('导出当前对话')
    const preview = await attached(b, 'preview.html')
    await preview.wait('document.querySelectorAll("main article .turn").length===2000', {
      timeout: 100000,
      step: 250,
    })
    data.export = await preview.js(
      '({users:document.querySelectorAll("main .turn.user").length,answers:document.querySelectorAll("main .turn.assistant").length,math:document.querySelectorAll("main .formula").length,tables:document.querySelectorAll("main article table").length,code:document.querySelectorAll("main article pre").length,images:document.querySelectorAll("main article img").length,end:document.querySelectorAll("main .turn.user").item(999).textContent.includes("第 1000 轮")})',
    )
    for (const k of ['users', 'answers', 'math', 'tables', 'code', 'images'])
      assert.equal(data.export[k], expected[k], k)
    assert.ok(data.export.end)
    assert.deepEqual(preview.errors, [])
    await preview.dispose()
    await activate(p)
    await p.set({ enabled: false })
    await p.wait('!document.querySelector("gu-ultimate,gu-sidebar,[data-gu-cv],[data-gu-folded]")')
    await pause(125)
    data.after = await p.js(snapshot)
    assert.deepEqual(data.after, expected)
    data.errors = p.errors
    data.requests = p.external
    data.warnings = p.logs
    assert.deepEqual(p.errors, [])
    assert.deepEqual(p.external, [])
    assert.deepEqual(p.logs, [])
    data.elapsedMs = Date.now() - began
    return data
  },
)
console.log(result)
await record('long-integrity.json', result)
