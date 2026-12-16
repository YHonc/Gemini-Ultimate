import { withEdge, record, output } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import { attached } from './fixture.mjs'
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const subprocess = promisify(execFile)
const buildDocument = () => {
  const part = document.querySelector('message-content .markdown')
  const table = document.createElement('table')
  const head = table.createTHead().insertRow()
  for (const s of ['记录编号', '材料内容', '检验数值', '原文说明', '附录']) {
    const h = document.createElement('th')
    h.textContent = s
    head.append(h)
  }
  const tb = table.createTBody()
  for (let i = 0; i < 145; i++) {
    const r = tb.insertRow()
    for (const value of [
      'ROW' + String(i).padStart(3, '0'),
      '复习资料与课堂笔记，包含中文与英文。',
      String(i * i),
      '包含逗号、单元格换行。\n下一行',
      '核对无误',
    ])
      r.insertCell().textContent = value
  }
  part.append(table)
  const code = document.createElement('pre'),
    body = document.createElement('code')
  body.className = 'language-python'
  body.textContent = Array.from(
    { length: 330 },
    (_, i) =>
      'L' +
      String(i).padStart(3, '0') +
      ' = ' +
      (i % 23 ? 'print("校验第 ' + (i + 1) + ' 行")' : '"' + ('abcde' + i).repeat(54) + '"'),
  ).join('\n')
  code.append(body)
  part.append(code)
  const end = document.createElement('p')
  end.textContent = '结束标记-ALLDONE'
  part.append(end)
  return { rows: tb.rows.length, lines: body.textContent.split('\n').length }
}
await withEdge({ extensions: ['dist'] }, async (b) => {
  const p = await startPage(b, 311, { count: 2 })
  const counts = await p.js('(' + String(buildDocument) + ')()')
  await p.ready('(async()=> (await api("search",{params:{q:"ALLDONE"}})).total===1)()', 20000)
  await p.open('导出')
  await p.click('导出当前对话')
  const ex = await attached(b, 'preview.html')
  await ex.wait('!!document.querySelector(".document-view article")')
  await ex.js(
    '(()=>{const f=document.querySelector("#format");f.value="pdf";f.dispatchEvent(new Event("change"));window.dispatchEvent(new Event("beforeprint"));return true})()',
  )
  await ex.wait('document.querySelectorAll(".print-stage table tbody tr").length===145')
  await ex.call('Emulation.setEmulatedMedia', { media: 'print' })
  await ex.js('document.fonts.ready.then(()=>true)')
  const pdf = await ex.call(
    'Page.printToPDF',
    { preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true },
    90000,
  )
  await mkdir(join(output, 'exports'), { recursive: true })
  const file = join(output, 'exports', 'print-stress.pdf')
  await writeFile(file, Buffer.from(pdf.data, 'base64'))
  const { stdout } = await subprocess('pdftotext.exe', ['-layout', '-enc', 'UTF-8', file, '-'], {
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  })
  const missingRows = [],
    missingLines = []
  for (let i = 0; i < 145; i++) if (!stdout.includes('ROW' + String(i).padStart(3, '0'))) missingRows.push(i)
  for (let i = 0; i < 330; i++) if (!stdout.includes('L' + String(i).padStart(3, '0'))) missingLines.push(i)
  const result = {
    browser: b.version.product,
    date: new Date().toISOString(),
    ...counts,
    pages: stdout.split('\f').filter((s) => s.trim()).length,
    tableHeaders: stdout.match(/记录编号/g)?.length || 0,
    missingRows,
    missingLines,
    ending: stdout.includes('ALLDONE'),
    han: stdout.includes('复习资料'),
    errors: ex.errors,
  }
  console.log(result)
  await record('print-stress.json', result)
  assert.deepEqual(missingRows, [])
  assert.deepEqual(missingLines, [])
  assert.ok(result.tableHeaders > 1 && result.ending && result.han)
  await ex.dispose()
  await activate(p)
  // Imported markup is never interpreted by the page. Only a sanitized subset reaches the output renderer.
  const unsafe = {
    id: 'chat:hostile',
    path: '/app/hostile',
    title: '<img src=x onerror=alert(1)>',
    messages: [
      {
        mid: 'a:1',
        role: 'assistant',
        md: '安全文本',
        plain: '安全文本',
        html: '<p onclick="alert(1)">安全文本</p><img src="https://example.invalid/pixel.png" onerror="alert(2)"><a href="javascript:alert(1)">link</a><iframe src="https://example.invalid/"></iframe><object></object><style>body{display:none}</style><script>document.body.dataset.unsafe=1</script><math><mi onclick="x()">k</mi></math>',
      },
    ],
  }
  await p.api('preview', { scope: 'one', source: unsafe })
  const safe = await attached(b, 'preview.html')
  await safe.wait('!!document.querySelector("article")')
  const proof = await safe.js(
    '({text:document.querySelector("article").innerText.includes("安全文本"),bad:document.querySelectorAll("article script,article iframe,article object,article style,article img,article [onclick],article [onerror],article a[href^=javascript]").length,requested:performance.getEntriesByType("resource").filter(e=>e.name.includes("example.invalid")).length,formula:document.querySelectorAll("article math").length})',
  )
  console.log(proof)
  assert.deepEqual(proof, { text: true, bad: 0, requested: 0, formula: 1 })
  await record('import-safety.json', proof)
})
