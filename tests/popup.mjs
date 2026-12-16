import { withEdge, record, buildHashes } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import { extensionPage } from './fixture.mjs'
import assert from 'node:assert/strict'

await withEdge({ extensions: ['dist'] }, async (b) => {
  const p = await startPage(b, 17)
  await p.waitIndex()
  await p.js('F.quota("今日剩余 72%，于明天 10:30 重置","自动",true)')
  await p.ready('(async()=> (await api("quotas")).length>0)()')
  const state = { date: new Date().toISOString(), edge: b.version.product, build: await buildHashes() }
  state.reopened = []
  const ext = await extensionPage(b, 'settings.html')
  await ext.wait('document.querySelector("main section")!==null')
  await activate(p)
  const events = []
  const popupURL = 'chrome-extension://' + b.ids[0] + '/popup.html'
  const track = ({ targetInfo }) => {
    if (targetInfo?.url === popupURL) events.push(targetInfo.type)
  }
  b.events.on('Target.targetCreated', track)
  b.events.on('Target.targetInfoChanged', track)
  await b.send('Target.setDiscoverTargets', { discover: true, filter: [{}] })
  const result = await ext.js(
    '(' +
      String(async () => {
        try {
          await chrome.action.openPopup()
          const reports = []
          for (const ms of [0, 80, 180]) {
            if (ms) await new Promise((resolve) => setTimeout(resolve, ms))
            const views = chrome.extension.getViews({ type: 'popup' })
            const contexts = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] })
            const doc = views[0]?.document
            reports.push({
              ms,
              popupContexts: contexts.length,
              views: views.length,
              ready: !!doc?.querySelector('header h1'),
              containsUsage: /剩余 72%/.test(doc?.body?.innerText || ''),
              controls: doc?.querySelectorAll('button').length || 0,
            })
          }
          return { status: 'native', reports }
        } catch (e) {
          return { status: e.message }
        }
      }) +
      ')()',
  )
  state.popupAPI = result.status
  state.contexts = result.reports
  state.targets = [...new Set(events)]
  b.events.off('Target.targetCreated', track)
  b.events.off('Target.targetInfoChanged', track)
  await b.send('Target.setDiscoverTargets', { discover: false })
  let popup
  try {
    if (result.status !== 'native' || !result.reports.some((r) => r.popupContexts))
      throw Error('headed UI needed')
    // Observe Edge's real action view from another page of this test extension.
    // A popup cannot be resized using the normal emulated web-page viewport.
    const scope = (expr) =>
      '(()=>{const w=chrome.extension.getViews({type:"popup"})[0];if(!w)return null;const {document,innerWidth,innerHeight,Event}=w;return (' +
      expr +
      ')})()'
    const wait = async (expr) => {
      try {
        return await ext.wait(scope(expr))
      } catch (error) {
        const probe = await ext.js(`(async()=>{
          const views=chrome.extension.getViews({type:'popup'})
          const doc=views[0]?.document
          const live=await chrome.runtime.getContexts({contextTypes:['POPUP']})
          return {views:views.length,contexts:live.length,header:!!doc?.querySelector("header h1"),
            paused:!!doc?.body?.innerText.includes('增强已暂停'),controls:doc?.querySelectorAll('button').length||0}
        })()`)
        await record('popup-interrupted.json', { state, probe })
        // Native toolbar flyouts are transient. Only a confirmed destruction
        // permits opening a new view. A visible view with incorrect content
        // must fail, and we never repeat the original mutating click.
        if (probe.views === 0 && probe.contexts === 0 && state.reopened.length < 2) {
          state.reopened.push({
            afterMode: !!state.changedPerformance,
            afterPause: !!state.safeMode,
            ...probe,
          })
          await activate(p)
          await ext.js('chrome.action.openPopup()')
          return ext.wait(scope(expr))
        }
        throw Error('Native popup state at failure ' + JSON.stringify(probe), { cause: error })
      }
    }
    popup = { js: (expr) => ext.js(scope(expr)), wait, errors: ext.errors }
    state.surface = 'native-action-popup'
  } catch (e) {
    state.fallbackReason = e.message.slice(0, 95)
    // Edge headless can omit the toolbar surface. Render the packaged page in a background extension tab.
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank', background: true })
    popup = await b.page({ targetId, width: 348, height: 540 })
    await activate(p)
    await popup.go('chrome-extension://' + b.ids[0] + '/popup.html')
    state.surface = 'background-extension-page'
  }
  await popup.wait('!!document.querySelector("header h1")')
  await popup.wait('document.body.innerText.includes("打开工作台")')
  const text = await popup.js('document.body.innerText')
  state.surfaceSize = await popup.js(
    '({width:innerWidth,height:innerHeight,content:document.documentElement.scrollWidth})',
  )
  state.hasUsage = /剩余 72%/.test(text)
  state.hasModel = /自动/.test(text)
  state.hasTools = /打开工作台/.test(text)
  state.nativePopupConfirmed = !!state.contexts?.some(
    (x) => x.popupContexts === 1 && x.views === 1 && x.ready && x.containsUsage && x.controls >= 3,
  )
  console.log(JSON.stringify(state), text.slice(0, 210))
  await record('popup-verification.json', state)
  assert.ok(state.hasUsage && state.hasTools && state.hasModel)
  if (state.surface === 'native-action-popup') assert.equal(state.nativePopupConfirmed, true)
  if (state.surface === 'background-extension-page') {
    await activate(popup)
    await popup.resize(348, 540)
    await popup.shot('popup.png')
    await activate(p)
  }
  await popup.js(
    '(()=>{const n=document.querySelector("select");n.value="balanced";n.dispatchEvent(new Event("change"));return true})()',
  )
  await p.ready('(async()=> (await chrome.storage.local.get("prefs")).prefs.mode==="balanced")()')
  state.changedPerformance = true
  await popup.js('document.querySelector("header input").click()')
  await p.wait('!document.querySelector("gu-ultimate")')
  await popup.wait('document.body.innerText.includes("增强已暂停")')
  state.safeMode = true
  await popup.js('document.querySelector("main button").click()')
  await p.wait('!!document.querySelector("gu-ultimate")')
  await popup.wait('document.body.innerText.includes("打开工作台")')
  state.resume = true
  assert.deepEqual(popup.errors, [])
  await popup
    .js('[...document.querySelectorAll("button")].find(b=>b.textContent.includes("搜索历史")).click()')
    .catch(() => {})
  await p.ready('!!q("[data-widget=search]")')
  state.navigateHistory = true
  await record('popup-verification.json', state)
})
