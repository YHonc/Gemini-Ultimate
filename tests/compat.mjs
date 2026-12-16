import { withEdge, record } from './edge.mjs'
import { startPage, instrumentCopy, pressOn } from './lab.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const companion = process.env.GU_COEXIST_DIR
const chrome = process.env.EDGE_BIN?.endsWith('chrome.exe')
const dirs = ['dist']
if (companion) {
  const manifest = JSON.parse(await readFile(resolve(companion, 'manifest.json'), 'utf8'))
  if (!manifest.name.startsWith('Gemini Power Kit'))
    throw Error('Expected a local, verified Gemini Power Kit installation')
  dirs.push(companion)
}
const report = await withEdge(
  { extensions: dirs, flags: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-component-update'] },
  async (b) => {
    const p = await startPage(b, 123, { count: 12, histories: 24 })
    const rows = await p.waitIndex(24)
    const isolation = await p.gu('document.querySelectorAll("gu-ultimate").length')
    const contexts = [...p.contexts.values()].map((c) => c.origin)
    const allInjected = b.ids.every((id) => contexts.includes('chrome-extension://' + id))
    assert.equal(isolation, 1)
    assert.equal(allInjected, true)
    await p.open('搜索')
    await p.gu('setField(q(".gp-query input"),"平面上的距离")')
    await p.ready('!!q("[data-chat] mark")')
    await p.click('收起工作台')
    await instrumentCopy(p)
    await pressOn(p, '.math-inline', 'left')
    await p.ready('proof.length>0')
    const formula = await p.gu('proof.at(-1)["text/plain"]')
    await p.js('F.route("demo02",6,80)')
    await p.ready('(async()=> (await sdata()).indexed===2)()')
    await p.open()
    await p.ready('!!q("[data-widget=outline]")')
    const companions = await p.js(
      '[...new Set([...document.querySelectorAll("[class*=gpk-],[class*=gemini-toc],[id*=gemini],[class*=gemini-prompt]")].map(n=>String(n.id||n.className||n.localName).slice(0,55)))].slice(0,18)',
    )
    const main = await p.js(
      '({questions:document.querySelectorAll("user-query").length,answers:document.querySelectorAll("model-response").length,composer:!!document.querySelector(".ql-editor")})',
    )
    const extra = await p.gu('qa(".gu-panel").length')
    await p.shot(companion ? 'coexist.png' : chrome ? 'chrome.png' : 'compat.png')
    return {
      date: new Date().toISOString(),
      brand: b.version.product,
      version: b.version.userAgent.match(/Edg\/[\d.]+|HeadlessChrome\/[\d.]+/)?.[0],
      test: 'synthetic, isolated, DNS disabled',
      extensions: b.ids.length,
      allInjected,
      mounts: isolation,
      panels: extra,
      searchHighlight: true,
      formula: formula === 'x^2 + y^2',
      initial: rows.messages,
      switchTo: main,
      errors: p.errors.map((e) => e.replace(/chrome-extension:\/\/\w+\//g, 'extension/').split('\n')[0]),
      warnings: p.logs,
      companionMarkers: companions,
      blocked: p.external,
    }
  },
)
await record(companion ? 'power-kit-compat.json' : chrome ? 'chrome-compat.json' : 'edge-compat.json', report)
console.log(report)
assert.equal(report.formula, true)
assert.equal(report.switchTo.answers, 6)
assert.equal(report.panels, 1)
assert.deepEqual(report.errors, [])
assert.deepEqual(report.warnings, [])
