import { withEdge, record, pause } from './edge.mjs'
import { publicCases } from './public-cases.mjs'
import { extend, attached } from './fixture.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const flags = process.env.GU_TEST_PROXY ? ['--proxy-server=' + process.env.GU_TEST_PROXY] : []
const paths = publicCases()
const result = await withEdge({ extensions: ['dist'], flags }, async (b) => {
  const results = {
    date: new Date().toISOString(),
    browser: b.version.product,
    routes: [],
    contentSHA256: createHash('sha256')
      .update(await readFile((process.env.GU_DIST || 'dist') + '/content.js'))
      .digest('hex'),
  }
  for (const path of paths) {
    if (!/^(?:app|share\/[a-f0-9]{12})$/.test(path)) throw Error('Invalid route')
    const p = await b.page()
    const item = { path, warnings: [], errors: 0 }
    results.routes.push(item)
    await p.call('Network.enable')
    item.failedResources = 0
    p.on('Network.responseReceived', (x) => {
      if (x.type === 'Document' && x.response.url.startsWith('https://gemini.google.com/'))
        item.status = x.response.status
    })
    p.on('Network.loadingFailed', (x) => {
      if (!x.canceled && ['Document', 'Fetch', 'XHR', 'Script'].includes(x.type)) item.failedResources++
    })
    p.on('Runtime.consoleAPICalled', (r) => {
      if (r.args[0]?.value?.startsWith?.('[Gemini Ultimate]')) item.warnings.push(r.args[0].value)
    })
    try {
      const started = Date.now()
      await p.go('https://gemini.google.com/' + path + '?hl=zh-CN')
      await p.wait(
        path === 'app'
          ? '!!document.querySelector(".ql-editor")'
          : 'document.querySelector("message-content .markdown")?.textContent.length>20',
        { timeout: 60000 },
      )
      item.readyMs = Date.now() - started
      await extend(p, b.ids[0])
      await p.ready('!!q(".gu-handle")')
      await pause(2500)
      if (path === 'app') {
        await p.wait('!!document.querySelector("[data-test-id=bard-mode-menu-button]")', { timeout: 70000 })
        item.modelReadyMs = Date.now() - started
        await p.shot('live-app.png')
        await p.open('模型与额度')
        await pause(400)
        await p.js('document.querySelector("[data-test-id=bard-mode-menu-button]").click()')
        await p.ready('q("[data-widget=model]")?.innerText.includes("不可用")', 9000)
        item.detectedOptions = await p.gu('qa("[data-widget=model] .row").length')
        item.unavailable = await p.gu('qa("[data-widget=model] button[disabled]").length')
        await p.shot('live-model.png')
        await p.call('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key: 'Escape',
          code: 'Escape',
          windowsVirtualKeyCode: 27,
        })
        await p.call('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'Escape',
          code: 'Escape',
          windowsVirtualKeyCode: 27,
        })
        await p.gu('setOpt({look:{theme:"dark"}})')
        await pause(400)
        await p.shot('live-dark.png')
        item.darkContrast = await p.js(`(()=>{
        const n=document.querySelector('.zero-state-container .message-text,.message-text,.gemini-sidenav-text')
        if(!n)return null
        const lum=v=>v.match(/\\d+/g).slice(0,3).map(a=>a/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)
        const a=lum(getComputedStyle(n).color),d=lum(getComputedStyle(document.body).backgroundColor)
        return Math.round((Math.max(a,d)+.05)/(Math.min(a,d)+.05)*100)/100
      })()`)
        if (item.darkContrast != null) assert.ok(item.darkContrast > 4.5, 'dark page contrast')
        await p.gu('setOpt({look:{theme:"system"},layout:{mode:"pin"}})')
        await pause(350)
        await p.open('文件夹')
        await pause(400)
        await p.shot('live-folders.png')
        item.liveEditor = await p.js('!!document.querySelector("rich-textarea .ql-editor[role=textbox]")')
        item.topControlsClear = await p.gu(`(()=>{
        const controls=document.querySelector('top-bar-actions'),panel=q('.gu-panel')
        if(!controls||!panel||!panel.classList.contains('pinned'))return null
        return controls.getBoundingClientRect().right<=panel.getBoundingClientRect().left+1
      })()`)
        assert.notEqual(item.topControlsClear, false, 'top bar is overlapped')
      } else {
        item.dom = await p.js(
          '({questions:document.querySelectorAll("user-query").length,answers:document.querySelectorAll("message-content .markdown").length,math:document.querySelectorAll("[data-math]").length,tables:document.querySelectorAll("table").length,code:document.querySelectorAll("pre").length,tagged:document.querySelectorAll("[data-gu-cv]").length})',
        )
        await p.open('对话目录')
        await p.ready('!!q(".gp-outline .row")')
        item.outline = await p.gu('qa(".gp-outline .row").length')
        await p.click('回答', 'q(".gp-chips")')
        item.responseLinks = await p.gu('qa(".gp-outline .row").length')
        await p.open('导出')
        await p.click('导出当前对话')
        const ex = await attached(b, 'preview.html')
        await ex.wait('!!document.querySelector(".paper article")', { timeout: 35000 })
        item.preview = await ex.js(
          '({questions:document.querySelectorAll("article .turn.user").length,answers:document.querySelectorAll("article .turn.assistant").length,math:document.querySelectorAll("article .formula").length,mathml:document.querySelectorAll("article math").length,tables:document.querySelectorAll("article table").length,code:document.querySelectorAll("article pre").length})',
        )
        item.exportErrors = ex.errors.length
        await ex.dispose()
        assert.equal(item.preview.questions, item.dom.questions)
        assert.equal(item.preview.answers, item.dom.answers)
        assert.equal(item.preview.math, item.dom.math)
        assert.equal(item.preview.tables, item.dom.tables)
        assert.equal(item.preview.code, item.dom.code)
      }
      item.errors = p.errors.length
      item.passed = !item.warnings.length && !item.exportErrors && !item.errors
    } catch (e) {
      item.exception = e.message.slice(0, 190)
      item.state = await p
        .js(
          '({activeHost:location.hostname==="gemini.google.com",state:document.readyState,bodyChars:document.body?.textContent?.length,conversation:!!document.querySelector("share-viewer"),messages:document.querySelectorAll("message-content").length,root:!!document.querySelector("gu-ultimate"),offline:!navigator.onLine})',
        )
        .catch(() => null)
      item.passed = false
    }
    console.log(JSON.stringify(item))
    await p.dispose()
  }
  return results
})
await record(process.env.GU_LIVE_REPORT || 'real-edge-check.json', result)
if (result.routes.some((r) => !r.passed)) process.exitCode = 1
