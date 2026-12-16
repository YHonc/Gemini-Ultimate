// Regression for a 64+ MiB *serialized* library transfer. Skip the UI download to save disk copies.
import { withEdge, record } from './edge.mjs'
import { startPage } from './lab.mjs'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const bundle = await build({
  entryPoints: ['src/shared/transfer.js'],
  write: false,
  bundle: true,
  format: 'iife',
  globalName: 'LocalTransfer',
  target: 'chrome120',
})
const check = async () => {
  const call = async (type, extras) => {
    const result = await LocalTransfer.largeRequest({ type, owner: userKey, ...extras })
    if (!result.ok) throw Error(result.error)
    return result.value
  }
  const data = {
    type: 'GeminiUltimate.library',
    version: 2,
    space: { folders: [] },
    chats: [],
    bodies: [],
    full: true,
  }
  const payload = 'a'.repeat(4300000)
  const start = performance.now()
  for (let i = 0; i < 8; i++) {
    const id = 'chat:large-test-' + i,
      mid = 'a:' + i
    data.chats.push({ id, path: '/app/large-test-' + i, title: '大文件校验 ' + i, order: [mid] })
    data.bodies.push({
      role: 'assistant',
      mid,
      chat: id,
      plain: '合成正文 ' + i,
      html: '<p>段落 ' + i + ' ' + payload + '</p>',
      md: '正文 ' + i + ' ' + payload + '✅',
    })
  }
  const rawSize = new TextEncoder().encode(JSON.stringify(data)).byteLength
  const restored = await call('restore', { data })
  data.chats.length = 0
  data.bodies.length = 0
  const second = performance.now()
  const returned = await call('backup', { full: true })
  const entries = returned.bodies.filter((m) => m.chat.includes('large-test-'))
  const ok = entries.every(
    (m) => m.md.endsWith('✅') && m.md.length > 4300000 && m.html.endsWith('</p>') && m.html.length > 4300000,
  )
  return {
    rawSize,
    restored,
    read: entries.length,
    ok,
    putMs: Math.round(second - start),
    readMs: Math.round(performance.now() - second),
  }
}
await withEdge({ extensions: ['dist'] }, async (b) => {
  const p = await startPage(b, 307)
  await p.waitIndex()
  await p.js(bundle.outputFiles[0].text + '\ntrue', p.context)
  const result = await p.js('(' + String(check) + ')()', p.context, 120000)
  await record('transfer.json', { time: new Date().toISOString(), browser: b.version.product, ...result })
  console.log(result)
  assert.equal(result.read, 8)
  assert.ok(result.rawSize > 64 * 1024 * 1024 && result.ok)
  assert.deepEqual(p.errors, [])
})
