// Verify the packaged preview against a local folder, without accessing any live history.
import { withEdge, record, pause } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import { attached } from './fixture.mjs'
import assert from 'node:assert/strict'

const report = await withEdge({ extensions: ['dist'] }, async (b) => {
  const p = await startPage(b, 606)
  await p.waitIndex()
  const at = new Date().toISOString()
  const create = async () => {
    const folders = [
      { id: 'learn', name: '学习' },
      { id: 'math', name: '代数', parent: 'learn' },
      { id: 'private', name: '其他' },
    ]
    const chats = [],
      bodies = []
    for (let i = 0; i < 75; i++) {
      const id = 'chat:foldercheck' + i
      const folder = i >= 70 ? 'private' : i % 2 ? 'math' : 'learn'
      const order = ['u:question', 'a:answer']
      chats.push({
        id,
        path: '/app/foldercheck' + i,
        title: '课程记录 ' + String(i).padStart(2, '0'),
        folder,
        order,
        note: '不应导出笔记',
      })
      for (const mid of order) {
        const role = mid[0] === 'a' ? 'assistant' : 'user'
        const plain = (role === 'user' ? '提问' : '回答') + ' # ' + i
        bodies.push({ chat: id, mid, role, plain, md: plain, html: '<p>' + plain + '</p>' })
      }
    }
    return api('restore', {
      data: { type: 'GeminiUltimate.library', version: 2, space: { folders }, chats, bodies, full: true },
    })
  }
  assert.equal((await p.gu('(' + String(create) + ')()')).bodies, 150)
  await p.set({ exportPrefs: { format: 'md', bundle: true } })
  const open = async () => {
    await p.api('preview', { scope: 'folder', folder: ['learn', 'math'], title: '学习' })
    const tab = await attached(b, 'preview.html')
    await tab.wait('document.querySelector("main article")!==null')
    return tab
  }
  const v = await open()
  const status = () => v.js('document.querySelector(".summary").textContent')
  assert.equal(await status(), '70 个对话 · 140 条消息')
  assert.equal(await v.js('document.querySelectorAll("main select option").length'), 70)
  assert.equal(await v.js('document.body.innerText.includes("不应导出笔记")'), false)
  await v.js('document.querySelector("[data-pref=includeUser]").click()')
  await v.wait('document.querySelectorAll("main .turn").length===1')
  assert.equal(await status(), '70 个对话 · 70 条消息')
  assert.equal(await v.js('document.querySelectorAll("main .user").length'), 0)
  const scope = await v.js(
    '(' +
      String(async () => {
        const token = location.hash.slice(1)
        const job = await chrome.runtime.sendMessage({ type: 'job', token })
        const listing = job.value.listing
        const outside = await chrome.runtime.sendMessage({
          type: 'jobChat',
          token,
          items: [{ id: 'chat:foldercheck73', rev: 'unrelated' }],
        })
        const cut = await chrome.runtime.sendMessage({ type: 'jobChat', token, items: listing.slice(0, 48) })
        const other = await chrome.runtime.sendMessage({ type: 'jobChat', token, key: 'chat:demo01' })
        return {
          count: listing.length,
          displayed: cut.value.length,
          denied: !outside.ok && !other.ok,
          subset: listing.every((x) => Number(x.id.slice('chat:foldercheck'.length)) < 70),
          privateText: JSON.stringify(job.value).includes('不应导出笔记'),
        }
      }) +
      ')()',
  )
  assert.deepEqual(scope, { count: 70, displayed: 48, denied: true, subset: true, privateText: false })
  await v.js(
    '(()=>{document.querySelector("#download-file").click();document.querySelector("header button.secondary").click();return true})()',
  )
  await v.wait('!document.querySelector("#download-file").disabled && !document.querySelector("aside").inert')
  assert.ok(await v.js('document.body.innerText.includes("已取消导出")'))
  await p.api('meta', { ids: ['chat:foldercheck12'], patch: { tags: ['已修改'] } })
  await v.js('document.getElementById("download-file").click()')
  await v.wait(
    'document.querySelector(".error-banner:not([hidden])")?.textContent.includes("本机对话已变化")',
  )
  assert.deepEqual(v.errors, [])
  await v.dispose()
  await activate(p)
  await p.set({ exportPrefs: { includeUser: true, format: 'pdf', bundle: false } })
  const print = await open()
  await print.js(
    '(()=>{window.print=()=>{window.printReady=document.querySelectorAll(".print-stage article").length};document.getElementById("download-file").click();return true})()',
  )
  await print.wait('window.printReady===70')
  assert.equal(await print.js('document.querySelectorAll(".print-stage .turn").length'), 140)
  assert.equal(
    await print.js('document.querySelector(".print-stage").textContent.includes("不应导出笔记")'),
    false,
  )
  await print.js('window.dispatchEvent(new Event("afterprint"))')
  await pause(40)
  assert.equal(await print.js('document.querySelector(".print-stage").childElementCount'), 0)
  assert.deepEqual(print.errors, [])
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.external, [])
  return {
    time: at,
    browser: b.version.product,
    scope,
    filteredMessages: 70,
    cancelled: true,
    changedSnapshotRejected: true,
    printStageChats: 70,
    printStageMessages: 140,
    printStageReleased: true,
    privateNotesExcluded: true,
  }
})
console.log(report)
await record('batch-integrity.json', report)
