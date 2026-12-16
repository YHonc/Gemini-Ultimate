// Disposable signed-out Edge. No buttons on the site that can submit a prompt are activated.
import { withEdge, pause, record } from './edge.mjs'
import { extend } from './fixture.mjs'
import { instrumentCopy, pressOn } from './lab.mjs'
import assert from 'node:assert/strict'
import { pairedCases } from './public-cases.mjs'

const samples = pairedCases()
const flags = process.env.GU_TEST_PROXY ? ['--proxy-server=' + process.env.GU_TEST_PROXY] : []
const data = {
  date: new Date().toISOString(),
  scope: 'Signed out, public shares. Clipboard inspected at API boundary.',
  cases: [],
}
await withEdge({ extensions: ['dist'], flags }, async (b) => {
  data.browser = b.version.product
  const p = await b.page()
  await p.go('https://gemini.google.com/app?hl=zh-CN')
  await p.wait('!!document.querySelector("rich-textarea [contenteditable=true]")', { timeout: 65000 })
  await p.wait('!!document.querySelector("[data-test-id=bard-mode-menu-button]")', { timeout: 70000 })
  await extend(p, b.ids[0])
  await p.ready('!!q(".gu-handle")')
  await p.open('提示词')
  await p.click('新建提示词')
  await p.gu(
    'setField(q("dialog [name=name]"),"本机输入框验证");setField(q("dialog [name=body]"),"本机界面预览 {{编号|125}}");q("dialog form").requestSubmit()',
  )
  await p.ready('!!q("[data-widget=prompts] .main")')
  await p.gu('q("[data-widget=prompts] .main").click()')
  await p.ready('!!q("dialog input[name=var0]")')
  await p.gu('q("dialog form").requestSubmit()')
  await p.wait(
    'document.querySelector("rich-textarea [contenteditable=true]").innerText.includes("本机界面预览 125")',
  )
  await pause(450)
  const editor = await p.js(
    '(()=>{const e=document.querySelector("rich-textarea [contenteditable=true]");return {inserted:e.innerText.trim()==="本机界面预览 125",nativeSendAppeared:!!document.querySelector("[data-test-id=send-button-container] button"),noUserTurn:!document.querySelector("user-query")}})()',
  )
  assert.ok(editor.inserted && editor.noUserTurn)
  await p.js(
    '(()=>{const e=document.querySelector("rich-textarea [contenteditable=true]");e.focus();const s=getSelection(),r=new Range();r.selectNodeContents(e);s.removeAllRanges();s.addRange(r);return document.execCommand("delete",false)})()',
  )
  await p.wait('!document.querySelector("rich-textarea [contenteditable=true]").innerText.trim()')
  data.editor = { ...editor, cleared: true }
  console.log('editor', data.editor)
  await record('public-interactions.json', data)
  await p.dispose()
  for (const [index, samplePath] of samples.entries()) {
    const tab = await b.page()
    await tab.go('https://gemini.google.com/' + samplePath + '?hl=zh-CN')
    await tab.wait(
      'document.querySelectorAll("message-content .markdown [data-math]").length>=' + (index === 0 ? 4 : 548),
      { timeout: 60000 },
    )
    await extend(tab, b.ids[0])
    await tab.ready('!!q(".gu-handle")')
    await pause(2200)
    await instrumentCopy(tab)
    const before = await tab.js(
      '({n:document.querySelectorAll("message-content .markdown [data-math]").length,chars:document.querySelector("message-content .markdown").textContent.length,mathml:document.querySelectorAll("message-content math").length,blocks:document.querySelectorAll("message-content pre").length})',
    )
    const item = { sample: before.blocks ? 'code' : 'math', before }
    item.inTables = await tab.js('document.querySelectorAll("message-content table [data-math]").length')
    const actualTex = await tab.gu(
      '(async()=>{const lib=await import(chrome.runtime.getURL("capture.js"));let exact=0,empty=0;const nodes=document.querySelectorAll("message-content .markdown [data-math]");for(const n of nodes){const info=lib.mathInfo(n);if(!info.tex)empty++;else if(info.tex===n.getAttribute("data-math").trim())exact++}return {count:nodes.length,exact,empty}})()',
    )
    item.formulas = actualTex
    assert.equal(actualTex.exact, before.n)
    const selected = await tab.js(
      '(()=>{const all=[...document.querySelectorAll("message-content [data-math]")];const target=all.find(n=>n.querySelector("math")&&n.getBoundingClientRect().height>5)||all[0];target.dataset.auditTarget="yes";target.scrollIntoView({block:"center"});return !!target})()',
    )
    if (selected) {
      await pause(250)
      await pressOn(tab, '[data-audit-target=yes]', 'left')
      item.clickExact = await tab.gu(
        'proof.some(v=>v["text/plain"]===document.querySelector("[data-audit-target=yes]").getAttribute("data-math").trim())',
      )
      await tab.js('document.querySelector("[data-audit-target]").removeAttribute("data-audit-target")')
    }
    if (before.blocks) {
      await pressOn(tab, 'message-content pre')
      await tab.ready('!!by("复制代码",q(".gu-tools"))')
      await tab.click('复制代码', 'q(".gu-tools")')
      item.codeExact = await tab.gu(
        'proof.at(-1)?.["text/plain"]===document.querySelector("message-content pre code").textContent',
      )
    }
    await tab.open('对话素材')
    await tab.ready('!!q("[data-asset]")')
    item.gallery = await tab.gu('q("[data-widget=assets] .gp-result-head>span")?.textContent')
    await tab.gu('q("[data-widget=assets] .gp-chips button:nth-child(4)").click()')
    item.galleryMath = await tab.gu('parseInt(q("[data-widget=assets] .gp-result-head>span")?.textContent)')
    await tab.gu('qa("[data-asset] .main").at(-1).click()')
    await pause(180)
    item.hasMarkerInView = await tab.js(
      '[...document.querySelectorAll("message-content [data-math]")].some(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<innerHeight})',
    )
    await tab.click('收起工作台')
    const check = await tab.js(
      '(async()=>{const root=document.querySelector("message-content .markdown");const last=root.lastElementChild;last.scrollIntoView({block:"end"});await new Promise(r=>setTimeout(r,300));const r=last.getBoundingClientRect();return {n:root.querySelectorAll("[data-math]").length,chars:root.textContent.length,visibleEnd:r.bottom>0&&r.top<innerHeight,formulasWithoutBoxes:[...root.querySelectorAll("[data-math]")].filter(x=>x.getClientRects().length===0).length,overflow:document.documentElement.scrollWidth-innerWidth}})()',
    )
    item.after = check
    item.pageErrors = tab.errors.length
    data.cases.push(item)
    console.log(JSON.stringify(item))
    await record('public-interactions.json', data)
    assert.equal(before.n, check.n)
    assert.equal(before.chars, check.chars)
    assert.ok(check.visibleEnd && check.overflow <= 1 && check.formulasWithoutBoxes === 0)
    assert.ok(item.hasMarkerInView)
    assert.equal(item.pageErrors, 0)
    await tab.dispose()
  }
})
assert.ok(data.cases.every((c) => c.clickExact && c.codeExact !== false && c.galleryMath === c.before.n))
