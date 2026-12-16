import { readFile, writeFile, mkdir, stat, copyFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { withEdge, pause, output, record } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import { attached } from './fixture.mjs'
import assert from 'node:assert/strict'
const folder = resolve(output, 'exports')
const downloads = resolve(output, 'download-' + Date.now())
await mkdir(folder, { recursive: true })
await mkdir(downloads, { recursive: true })
const report = { date: new Date().toISOString(), files: [], checks: [] }
async function testDownload(b, p, format, fileBase) {
  const name = 'sample-' + fileBase
  await p.js(
    '(()=>{const s=document.getElementById("format");s.value="' +
      format +
      '";s.dispatchEvent(new Event("change",{bubbles:true}));return true})()',
  )
  await pause(100)
  await p.js(
    '(()=>{const n=document.querySelector("[aria-label=文件命名规则]");n.value="' +
      name +
      '";n.dispatchEvent(new Event("change",{bubbles:true}));return true})()',
  )
  await pause(120)
  await p.js('document.getElementById("download-file").click()')
  if (await p.js('!!document.querySelector("dialog[open]")')) {
    await p.js('document.querySelector("dialog form").requestSubmit()')
  }
  const leaf = name + '.' + (fileBase === 'zip' ? 'zip' : format)
  const path = join(downloads, leaf)
  for (let i = 0; i < 150; i++) {
    if ((await stat(path).catch(() => null))?.size) break
    const error = await p.js('document.querySelector(".error-banner:not([hidden])")?.textContent')
    if (error) throw Error(error)
    await pause(100)
  }
  const data = await readFile(path)
  await copyFile(path, join(folder, leaf))
  report.files.push({
    name: leaf,
    bytes: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
  })
  return data
}
await withEdge({ extensions: ['dist'] }, async (b) => {
  report.browser = b.version.product
  await b.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: downloads,
    eventsEnabled: true,
  })
  const p = await startPage(b, 91, { count: 6 })
  await p.waitIndex(12)
  await p.api('meta', { ids: ['chat:demo01'], patch: { tags: ['学习', '归档'] } })
  await p.open('导出')
  await p.click('导出当前对话')
  const ex = await attached(b, 'preview.html')
  await ex.wait('document.querySelectorAll("article .turn").length===12')
  const prep = await ex.js(
    '({math:document.querySelectorAll(".paper math").length,tables:document.querySelectorAll(".paper table").length,images:document.querySelectorAll(".paper img").length})',
  )
  assert.deepEqual(prep, { math: 2, tables: 1, images: 1 })
  for (const f of ['md', 'html', 'txt', 'json', 'csv', 'docx']) {
    const d = await testDownload(b, ex, f, f)
    if (f !== 'docx') {
      const str = d.toString()
      assert.ok(str.includes('提取关键问题'), f)
      assert.ok(str.includes('回答') || str.includes('回看和整理'), f)
      assert.ok(!str.includes('你说') && !str.includes('复制代码'), f)
      if (f === 'md') {
        assert.match(str, /\$x\^2 \+ y\^2\$/)
        assert.ok(str.includes('$$\n\\frac{1}{2}\n$$'))
        assert.match(str, /1\.|2\. 写下最初的问题/)
        assert.ok(str.includes('  console.log("你好", name);'))
        assert.match(str, /\| 方法 \| 分数 \| 说明 \|/)
      }
      if (f === 'json') {
        const data = JSON.parse(str)
        assert.equal(data.conversations[0].messages.length, 12)
        assert.deepEqual(data.conversations[0].tags, ['学习', '归档'])
        assert.ok(!str.includes('example.test'))
      }
      if (f === 'html') {
        assert.ok(str.startsWith('<!doctype html>'))
        assert.ok(str.includes('<math'))
        assert.ok(str.includes('data:image/png;base64'))
      }
    } else assert.equal(d.readUInt32LE(0), 0x04034b50)
  }
  const offline = await b.page()
  await offline.call('Network.enable')
  await offline.call('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  })
  await offline.go(pathToFileURL(join(folder, 'sample-html.html')).href)
  await offline.wait('document.querySelector("img")?.naturalWidth>0')
  assert.equal(await offline.js('document.querySelectorAll("article .turn").length'), 12)
  await offline.shot('export-offline.png')
  await offline.dispose()
  await activate(ex)
  report.checks.push('offline HTML with MathML & inline image')
  await ex.js(
    '(()=>{const s=document.getElementById("format");s.value="pdf";s.dispatchEvent(new Event("change"));return true})()',
  )
  await ex.call('Emulation.setEmulatedMedia', { media: 'print' })
  await ex.js('window.dispatchEvent(new Event("beforeprint"))')
  await ex.wait('document.querySelectorAll(".print-stage article .turn").length===12')
  const pdf = await ex.call('Page.printToPDF', {
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
    generateTaggedPDF: true,
  })
  const bytes = Buffer.from(pdf.data, 'base64')
  await writeFile(join(folder, 'sample-pdf.pdf'), bytes)
  report.files.push({
    name: 'sample-pdf.pdf',
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  })
  await ex.js('window.dispatchEvent(new Event("afterprint"))')
  await ex.call('Emulation.setEmulatedMedia', { media: 'screen' })
  for (const k of [
    'includeUser',
    'includeLinks',
    'includeModel',
    'includeTime',
    'includeCode',
    'includeImages',
  ]) {
    await ex.js('document.querySelector("[data-pref=' + k + ']").click()')
  }
  assert.equal(
    await ex.js(
      'document.querySelectorAll(".document-view .user,.document-view pre,.document-view img,.document-view article a").length',
    ),
    0,
  )
  const stripped = JSON.parse((await testDownload(b, ex, 'json', 'filtered')).toString())
  assert.equal(stripped.conversations[0].messages.length, 6)
  assert.ok(!JSON.stringify(stripped).includes('本地测试模型'))
  assert.ok(!JSON.stringify(stripped).includes('console.log('))
  report.checks.push('filters remove user, code, images, models, time and links')
  assert.deepEqual(ex.errors, [])
  await ex.dispose()
  await activate(p)
  await p.set({
    exportPrefs: {
      includeUser: true,
      includeTime: true,
      includeModel: true,
      includeLinks: true,
      includeCode: true,
      includeImages: true,
      bundle: true,
      format: 'md',
    },
  })
  await p.js('F.route("demo02",3,30)')
  await p.ready('(async()=> (await api("stats")).indexed===2)()', 10000)
  await p.api('preview', { scope: 'all', title: '批量验收' })
  const batch = await attached(b, 'preview.html')
  await batch.wait('document.querySelector("main article")!==null')
  assert.ok(await batch.js('document.querySelector(".notes").innerText.includes("7 个对话")'))
  assert.ok(await batch.js('document.querySelector("#download-file").innerText.includes("ZIP")'))
  const z = await testDownload(b, batch, 'md', 'zip')
  assert.equal(z.readUInt16LE(z.length - 12), 2)
  report.checks.push('two valid chats + seven titles missing, explicit skip confirmation')
  await batch.dispose()
  await activate(p)
  await p.api('preview', { scope: 'selected', ids: ['chat:demo01', 'chat:demo02'], title: '两条对话' })
  const selected = await attached(b, 'preview.html')
  await selected.wait('document.querySelector("main article")!==null')
  assert.equal(await selected.js('document.querySelectorAll("main select option").length'), 2)
  await selected.dispose()
  await activate(p)
  report.checks.push('selected histories')
  assert.deepEqual(p.errors, [])
})
await record('file-verification.json', report)
console.log(
  report.files.map((f) => [f.name, f.bytes]),
  report.checks,
)
