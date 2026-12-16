// Hold the usage reply of the previous render until the user has pressed Pause.
// Simulate only the completion order of the test extension's own local RPC.
import { withEdge, record, pause, buildHashes } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import assert from 'node:assert/strict'
const report = { time: new Date().toISOString(), build: await buildHashes() }
await withEdge({ extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
  const p = await startPage(b, 1735)
  await p.waitIndex()
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank', background: true })
  const popup = await b.page({ targetId, width: 360, height: 545 })
  await activate(p)
  await popup.go('chrome-extension://' + b.ids[0] + '/popup.html')
  await popup.wait('document.body.innerText.includes("打开工作台")')
  await popup.js(`(()=>{
    const send=chrome.tabs.sendMessage.bind(chrome.tabs)
    window.held=false
    chrome.tabs.sendMessage=async(...args)=>{
      const value=await send(...args)
      if(args[1]?.gu==='usage'&&!window.held){
        window.held=true
        await new Promise(r=>{window.releaseReply=r})
      }
      return value
    }
    const select=document.querySelector('select')
    select.value='balanced'
    select.dispatchEvent(new Event('change'))
    return true
  })()`)
  await popup.wait('window.held && typeof window.releaseReply==="function"')
  await popup.js('document.querySelector("header input").click()')
  await p.wait('!document.querySelector("gu-ultimate")')
  await popup.wait('document.body.innerText.includes("增强已暂停")')
  await popup.js('window.releaseReply();true')
  await pause(240)
  report.edge = b.version.product
  report.paused = await popup.js(
    '({disabled:!document.querySelector("header input").checked,buttons:[...document.querySelectorAll("main button")].map(n=>n.innerText),selects:document.querySelectorAll("main select").length,duplicate:document.body.innerText.includes("打开工作台")})',
  )
  console.log('after delayed reply', report.paused)
  assert.deepEqual(report.paused, { disabled: true, buttons: ['恢复增强'], selects: 0, duplicate: false })
  await popup.js('document.querySelector("main button").click()')
  await p.wait('!!document.querySelector("gu-ultimate")')
  await popup.wait('document.body.innerText.includes("打开工作台")')
  report.resumed = await popup.js(
    'document.querySelector("header input").checked&&document.querySelector("select")?.value==="balanced"',
  )
  assert.equal(report.resumed, true)
  assert.deepEqual(popup.errors, [])
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.logs, [])
  assert.deepEqual(p.external, [])
})
await record('popup-race.json', report)
