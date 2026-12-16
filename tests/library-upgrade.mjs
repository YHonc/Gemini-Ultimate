import assert from 'node:assert/strict'
import { withEdge, record } from './edge.mjs'
import { extensionPage, valueOf } from './fixture.mjs'
import { startPage, fixtureUser } from './lab.mjs'

const report = { time: new Date().toISOString() }
const seed = async (salt, address) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '\0' + address))
  const key =
    'user-' + [...new Uint8Array(digest).slice(0, 24)].map((n) => n.toString(16).padStart(2, '0')).join('')
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open('gemini-ultimate-' + key, 2)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  const space = {
    folders: [
      { id: 'migrate', name: '旧文件夹', parent: '', color: '#5033ab', closed: false, icon: 'folder' },
    ],
    models: { favorite: '', fallback: '', strategy: 'ask', known: [] },
    rules: [],
    links: [],
    prompts: [],
    bookmarks: [],
    revision: 20,
  }
  for (let i = 0; i < 1200; i++) {
    const filler = '模板内容只用于浏览器负载验证。'.repeat(90)
    space.prompts.push({
      id: 'p' + i,
      name: '模板 ' + i,
      tags: ['旧标签'],
      body: filler + (i === 1107 ? '检索目标-1107' : '普通说明 ' + i),
    })
    if (i < 400)
      space.bookmarks.push({
        id: 'b' + i,
        chat: 'chat:demo01',
        path: '/app/demo01',
        title: '旧收藏 ' + i,
        mid: 'a:answer-demo01-0',
        body: filler + '书签原文-' + i,
        at: Date.now(),
        n: 1,
      })
  }
  const tx = db.transaction('kv', 'readwrite')
  tx.objectStore('kv').put(space, 'space')
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  })
  db.close()
  return new TextEncoder().encode(JSON.stringify(space)).length
}
await withEdge({ extensions: ['dist'] }, async (b) => {
  report.browser = b.version.product
  const config = await extensionPage(b)
  const salt = await valueOf(config, 'salt')
  report.priorBytes = await config.js(
    '(' + String(seed) + ')(' + JSON.stringify(salt) + ',' + JSON.stringify(fixtureUser(302)) + ')',
  )
  await config.dispose()
  const p = await startPage(b, 302)
  await p.waitIndex()
  const thin = await p.api('space', { compact: true })
  report.startBytes = Buffer.byteLength(JSON.stringify(thin))
  report.prompts = thin.promptCount
  report.bookmarks = thin.bookmarkCount
  assert.equal(thin.folders[0].name, '旧文件夹')
  assert.equal(thin.prompts.length, 0)
  assert.equal(thin.bookmarks.length, 0)
  assert.equal(thin.promptCount, 1200)
  assert.equal(thin.bookmarkCount, 400)
  const quick = await p.api('space', { compact: true, quick: true })
  assert.equal(quick.prompts.length, 1200)
  assert.equal(quick.prompts[0].body, undefined)
  report.quickBytes = Buffer.byteLength(JSON.stringify(quick))
  const t = performance.now()
  const query = await p.api('entries', { kind: 'prompts', query: '检索目标-1107' })
  report.queryMs = Math.round(performance.now() - t)
  assert.equal(query.total, 1)
  assert.equal(query.rows[0].id, 'p1107')
  await p.open('提示词')
  await p.ready('qa("[data-widget=prompts] .row").length===30')
  await p.click('下一页')
  await p.ready('textIn("[data-widget=prompts]").includes("模板 30")')
  const specific = await p.api('entries', { kind: 'bookmarks', key: 'b399' })
  assert.ok(specific.body.endsWith('书签原文-399'))
  await p.open('收藏')
  await p.ready('qa("[data-widget=stars] .row").length===24')
  await p.gu('setField(q("[data-widget=stars] input[type=search]"),"书签原文-399")')
  await p.ready('qa("[data-widget=stars] .row").length===1')
  await p.api('edit', { kind: 'folder', item: { id: 'migrate', name: '更新后文件夹' }, compact: true })
  const still = await p.api('entries', { kind: 'bookmarks', key: 'b399' })
  assert.equal(still.body, specific.body)
  const full = await p.gu(
    '(async()=>{const data=await api("backup",{full:false});return {prompts:data.space.prompts.length,bookmarks:data.space.bookmarks.length,ending:data.space.prompts[1107].body.endsWith("检索目标-1107")}})()',
  )
  assert.deepEqual(full, { prompts: 1200, bookmarks: 400, ending: true })
  await p.api('edit', { kind: 'bookmarks', remove: true, item: { id: 'b399' }, compact: true })
  assert.equal(await p.api('entries', { kind: 'bookmarks', key: 'b399' }), null)
  report.restored = full
  report.errors = p.errors
  report.logs = p.logs
  assert.deepEqual(p.logs, [])
  assert.deepEqual(p.errors, [])
})
console.log(report)
await record('library-upgrade.json', report)
