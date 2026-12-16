import assert from 'node:assert/strict'
import { testPage, extend, extensionPage, valueOf } from './fixture.mjs'
import { pause } from './edge.mjs'

export const fixtureUser = (number) => 'lab-' + number + '@example.test'
export async function startPage(b, number = 0, opts = {}) {
  const p = await testPage(b, { user: fixtureUser(number), ...opts })
  p.logs = []
  p.on('Runtime.consoleAPICalled', (r) => {
    if (['warning', 'error'].includes(r.type) && r.args[0]?.value?.includes('[Gemini Ultimate]'))
      p.logs.push(r.args[0]?.value)
  })
  await p.ready('!!q(".gu-handle")')
  return prepare(p, number)
}
export async function prepare(p, number) {
  const who = typeof number === 'number' ? fixtureUser(number) : number
  await p.gu(
    '(async()=>{' +
      'const salt=(await chrome.runtime.sendMessage({type:"salt"})).value;' +
      'const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(salt+"\\0"+' +
      JSON.stringify(who) +
      '));' +
      'globalThis.userKey="user-"+[...new Uint8Array(bytes).slice(0,24)].map(n=>n.toString(16).padStart(2,"0")).join("");' +
      'globalThis.api=async(type,args={})=>{const reply=await chrome.runtime.sendMessage({type,...args,owner:userKey});if(!reply.ok)throw Error(reply.error);return reply.value};' +
      'globalThis.sdata=async()=>api("stats");' +
      'globalThis.textIn=(s)=>q(s)?.innerText||"";' +
      'globalThis.fill=(key,str,ev="input")=>setField(q("[name="+key+"]",qa("dialog").at(-1)),str,ev);' +
      'globalThis.submit=()=>qa("dialog").at(-1).querySelector("form").requestSubmit();' +
      'globalThis.findRow=s=>qa(".gp-list .row").find(n=>n.innerText.includes(s));' +
      'return true})()',
  )
  p.api = (type, args = {}) => p.gu('api(' + JSON.stringify(type) + ',' + JSON.stringify(args) + ')')
  p.set = async (patch) => {
    const result = await p.gu('setOpt(' + JSON.stringify(patch) + ')')
    assert.ok(result.ok, result.error)
    await pause(90)
  }
  p.form = async (values) => {
    await p.ready('!!q("dialog[open]")')
    for (const [k, v] of Object.entries(values))
      await p.gu('fill(' + JSON.stringify(k) + ',' + JSON.stringify(v) + ')')
    await p.gu('submit()')
    await pause(150)
  }
  p.failAlert = async () =>
    p.gu('q(".form-error:not([hidden])")?.textContent||q(".notice:not([hidden])")?.textContent')
  p.waitIndex = (count = 8) =>
    p.ready('(async()=>{const s=await sdata();return s.messages>=' + count + '&&s})()', 25000)
  await p.ready('(async()=>!!(await api("space")))()')
  return p
}
export async function activate(p) {
  await p.call('Page.bringToFront')
  await p.wait('!document.hidden')
}
export async function reload(p, b, n) {
  const current = p.context
  await p.call('Page.reload', { ignoreCache: true })
  for (let i = 0; i < 80 && p.contexts.has(current); i++) await pause(40)
  await p.wait('!!window.F')
  await extend(p, b.ids[0])
  await p.ready("!!q('.gu-handle')")
  await prepare(p, n)
}
export async function key(p, key, code, windowsVirtualKeyCode, modifiers = 0) {
  const info = { key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, modifiers }
  await p.call('Input.dispatchKeyEvent', { ...info, type: 'rawKeyDown' })
  await p.call('Input.dispatchKeyEvent', { ...info, type: 'keyUp' })
}
export async function testTyping(p, text, submit = false) {
  await activate(p)
  await p.js('F.edit.focus()')
  await p.call('Input.insertText', { text })
  if (submit) await key(p, 'Enter', 'Enter', 13)
}
export async function pressOn(p, sel, operation = 'hover') {
  const coords = await p.js(
    '(()=>{const el=document.querySelector(' +
      JSON.stringify(sel) +
      ');el.scrollIntoView({block:"center"});const r=el.getBoundingClientRect();return {x:r.left+Math.min(45,r.width/2),y:r.top+Math.min(12,r.height/2)}})()',
  )
  await pause(110)
  const button = operation === 'right' ? 'right' : 'left'
  await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...coords })
  if (operation !== 'hover') {
    await p.call('Input.dispatchMouseEvent', { type: 'mousePressed', ...coords, button, clickCount: 1 })
    await p.call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...coords, button, clickCount: 1 })
  }
  await pause(170)
}
export async function instrumentCopy(p) {
  // Capture the MIME payloads at the final browser API boundary. Never overwrite the user's OS clipboard.
  await p.gu(
    '(()=>{globalThis.proof=[];Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async t=>proof.push({"text/plain":t}),write:async items=>{for(const item of items){const out={};for(const type of item.types)out[type]=await (await item.getType(type)).text();proof.push(out)}}}});return true})()',
  )
}
export async function setGlobal(b, patch) {
  const settings = await extensionPage(b)
  await settings.wait('document.querySelector("main section")!==null')
  await valueOf(settings, 'settings', { patch })
  await settings.dispose()
}
export async function resolveTab(b, p) {
  const ext = await extensionPage(b)
  const tabId = await ext.js(
    '(async()=>{const tabs=await chrome.tabs.query({});return tabs.find(t=>t.width===' +
      (await p.js('window.innerWidth')) +
      '&&t.id>0)?.id})()',
  )
  await ext.dispose()
  return tabId
}
