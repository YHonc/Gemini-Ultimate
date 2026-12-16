// Synthetic DOM used ONLY via CDP in disposable profiles. No Google endpoints are called.
import { pause } from './edge.mjs'
import { strict as assert } from 'node:assert'
export const sampleOwner = 'lab-reader@example.test'
export const tinyImage =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const appearance =
  'body{margin:0;font:16px/1.65 "Segoe UI","Microsoft YaHei UI",sans-serif;color:#222b2a;background:white}*{box-sizing:border-box}button,input,textarea{font:inherit}button{cursor:pointer;color:inherit;background:none;border:0}' +
  '.test-banner{font-size:11px;color:#60716a;background:#e6eee8;border-radius:6px;padding:4px 8px;white-space:nowrap}.top{display:flex;height:62px;flex:none;align-items:center;gap:20px;padding:0 22px;border-bottom:1px solid #dfe5e3}.top .brand{font-size:21px;font-weight:550;letter-spacing:-.5px}.spacer{flex:1}.top a{width:30px;height:30px;border-radius:50%;background:#35635e;color:#fff;display:grid;place-items:center}' +
  'body{height:100vh;display:flex;flex-direction:column;overflow:hidden}.layout{display:grid;grid-template-columns:245px minmax(0,1fr);flex:1;min-height:0}bard-sidenav,side-navigation-content,conversations-list{display:block;background:#f4f6f6;min-height:0;height:100%;overflow:auto}side-navigation-content{padding:16px 9px}.nav-head{display:block;padding:10px 12px;margin-bottom:15px;border-radius:13px}.nav-head.on{background:#e7eeeb}.conversation-title{display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}nav a{display:block;padding:9px 12px;text-decoration:none;font-size:13px;color:inherit}' +
  'main{display:flex;min-width:0;min-height:0;flex-direction:column}infinite-scroller{position:relative;display:block;overflow:auto;flex:1;min-height:0;overflow-anchor:auto;scrollbar-gutter:stable;scroll-padding:60px 0}.conversation-container{display:block;max-width:800px;padding:20px 26px;margin-inline:auto}user-query,model-response,message-content,.query-text,.markdown{display:block;min-width:0}.query-content{display:flex;justify-content:flex-end}.query-text{max-width:100%}.query-text-line{margin:0}.user-query-bubble-with-background{padding:10px 17px;border-radius:18px;background:#edf2f6;max-width:80%}.cdk-visually-hidden{position:absolute;clip:rect(0 0 0 0);width:1px;height:1px;overflow:hidden}' +
  'model-response{padding:23px 0 4px}.answer-tag{font-size:13px;color:#45625a;margin:4px 0 8px;display:flex;align-items:center;gap:6px}.answer-tag:before{content:"✦";font-size:18px}p{margin:0 0 13px}h2{font-size:21px;margin:10px 0 8px}h3{font-size:18px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d6e0dc;padding:9px;text-align:left}blockquote{margin:14px 0;padding:4px 16px;border-left:3px solid #9fbeb3}pre{white-space:pre;overflow:auto;max-width:100%;background:#f1f5f4;margin:9px 0;padding:16px;border-radius:12px;font:14px/1.6 Consolas,monospace}.math-block{padding:12px}.math-inline{color:#193b33}math{font-family:"Cambria Math",math}code-block{display:block}.response-footer{display:flex;gap:10px;align-items:center;color:#697874;font-size:13px}' +
  'input-area-v2,rich-textarea{display:block}.input-area-container{width:calc(100% - 36px);max-width:795px;align-self:center;padding:12px 0 22px}.text-input-field{background:white;box-shadow:0 0 0 1px #d9e2de,0 4px 18px #2541320a;border-radius:21px;padding:12px 18px}.ql-editor{min-height:44px;max-height:165px;overflow:auto;outline:none;white-space:pre-wrap}.ql-editor:empty:before{content:"向 Gemini 提问";color:#758482}.input-actions{display:flex;align-items:center;gap:12px;font-size:14px}.send-button button{background:#164f45;border-radius:25px;padding:6px 15px;color:#fff}.model-menu{position:absolute;bottom:81px;left:30%;z-index:100;background:#fff;border:1px solid #ddd;padding:7px;border-radius:16px;box-shadow:0 4px 20px #0002}.model-menu gem-menu-item{display:block;padding:8px 14px;cursor:pointer}.model-menu .sublabel{font-size:13px;color:#777}.model-menu .disabled{opacity:.5}[role=alert],usage-metrics-window{display:block;position:fixed;top:65px;left:26%;z-index:20;background:#f3e9ca;border-radius:12px;max-width:420px;padding:10px}' +
  '@media(max-width:760px){.layout{grid-template-columns:minmax(0,1fr)}bard-sidenav{display:none}.top{padding:0 16px;height:49px}.conversation-container{padding:16px}.test-banner{font-size:11px}.input-area-container{padding-bottom:15px}}'

export function fixture({
  count = 4,
  histories = 9,
  heavy = false,
  user = sampleOwner,
  disabled = false,
  stream = false,
  dense = false,
  sampleSetup = '',
} = {}) {
  const js = `
 const sampleConfig=${JSON.stringify({ count, histories, heavy, user, disabled, stream, dense, tinyImage })}
 const historyEl=document.querySelector('infinite-scroller')
 const edit=document.querySelector('.ql-editor')
 let current='demo01',seq=10000,model='自动',recorded=[]
 const queries=['怎样建立适合长期使用的阅读笔记？','请用公式解释复利增长的规律。','整理成带有比较维度的表格。','用 JavaScript 展示一个可运行的例子。','怎样从这些材料中找出最重要的结论？','回顾本次对话的关键步骤。']
 const math='<span class="math-inline" data-math="x^2 + y^2"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><msup><mi>y</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">x^2 + y^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true" hidden>x2+y2</span></span></span>'
 const display='<div class="math-block" data-math="\\\\frac{1}{2}"><math display="block"><mfrac><mn>1</mn><mn>2</mn></mfrac></math></div>'
 const table='<table><thead><tr><th>方法</th><th align="right">分数</th><th>说明</th></tr></thead><tbody><tr><td rowspan="2">主动回忆</td><td>96</td><td>间隔复习<br>每周一次</td></tr><tr><td>89</td><td>先问后答</td></tr><tr><td>公式文本</td><td>-12.5</td><td>=1+2</td></tr></tbody></table>'
 const code='<code-block><div class="code-block-decoration"><span>JavaScript</span><button tabindex="-1">复制代码</button></div><pre><code class="language-javascript"><span class="hljs-keyword">const</span> greet = (name) =&gt; {\\n  console.log("你好", name);\\n};\\n</code></pre></code-block>'
 function response(i){
   const lead='<p>先区分<strong>要记住的结论</strong>与推导过程。把新的想法写成可以回答的短问题，回顾时先尝试作答，再核对原文。</p>'
   const sections=[
    '<h2>提取关键问题</h2>'+lead+'<h3>把材料拆成线索</h3><ol start="2"><li>写下最初的问题<ul><li>补充证据</li><li>标明来源</li></ul></li><li>隔天尝试复述</li></ol><blockquote><p>让每次回顾都能产生一个可以检查的答案。</p></blockquote><p>这一组含有 <a href="https://example.org/guide?q=1&amp;a=2">参考链接</a> 和行内代码 <code>Set()</code>。</p>',
    '<h2>公式与直觉</h2><p>以平面上的距离为例，平方项之和为 '+math+'，再取平方根。</p>'+display+'<p>以上公式具有可核对的源文本。</p>',
    '<h2>比较几种方法</h2>'+table+'<p>为了比较方法，保持复习时长和题目难度一致。</p>',
    '<h2>最短实现</h2>'+code+'<p>调用函数时传入名字即可。</p><img width="3" height="3" alt="测试像素" src="'+sampleConfig.tinyImage+'">',
    '<h2>从记录中得到结论</h2>'+lead+'<p>Keywords: distinctiveword navigation archive.</p>',
    '<h2>回看和整理</h2>'+lead+'<ul><li>标出问题</li><li>尝试回忆</li><li>核对答案</li></ul>'
   ]
   if(sampleConfig.dense&&i===0)return '<h2>大型段落与公式</h2>'+Array.from({length:210},(_,j)=>'<p>第 '+(j+1)+' 段，'+math+' 对应二次项。每段包含重复布局与可核对公式。</p>').join('')
   if(!sampleConfig.heavy)return sections[i%sections.length]
   return '<h2>阅读问题 '+(i+1)+'</h2>'+lead+'<p>'+math+' 以及另一组 '+math+'。</p>'+table+'<pre><code class="language-javascript">'+Array.from({length:16},(_,j)=>'<span class="hljs-keyword">const</span> value'+j+' = '+(i+j)+'; // index '+i+'-'+j).join('\\n')+'</code></pre><ul><li>第一段附注</li><li>进一步分析</li><li>结论</li></ul>'
 }
 function pair(i,q){
    const item=document.createElement('div');item.className='conversation-container';item.dataset.turnId='pair-'+current+'-'+i
    item.innerHTML='<user-query data-message-id="user-'+current+'-'+i+'"><div class="query-content"><span class="user-query-bubble-with-background"><div class="query-text"><h5 class="cdk-visually-hidden">你说</h5><p class="query-text-line"></p></div></span></div></user-query><model-response data-message-id="answer-'+current+'-'+i+'" data-model-name="本地测试模型" data-timestamp="1796070600000"><div class="answer-tag">Gemini</div><message-content><div class="markdown markdown-main-panel"></div></message-content><div class="response-footer"><button>复制</button><button>赞</button><button>分享</button></div></model-response>'
    item.querySelector('.query-text-line').textContent=q||queries[i%queries.length]+(i>=queries.length?' 第 '+(i+1)+' 轮':'')
    item.querySelector('.markdown').innerHTML=response(i)
    return item
 }
 function load(k,n=sampleConfig.count){
   current=k
   const fragment=document.createDocumentFragment()
   for(let i=0;i<n;i++)fragment.appendChild(pair(i))
   historyEl.replaceChildren(fragment)
   historyEl.scrollTop=0
   document.title=k==='demo01'?'阅读与笔记方法 - Gemini':'测试对话 '+k+' - Gemini'
 }
 function route(k,n=3,delay=60){
   history.pushState({},'', '/app/'+k)
   setTimeout(()=>load(k,n),delay)
 }
 function identify(email){
   const n=document.querySelector('header a')
   n.setAttribute('aria-label',email?'Google Account: Lab ('+email+')':'登录')
 }
 function changeModel(name){
   model=name;document.querySelector('[data-test-id=logo-pill-label-container] span').textContent=name
   document.querySelector('.model-menu')?.remove()
 }
 function chooser(){
   const old=document.querySelector('.model-menu')
   if(old){old.remove();return}
   const box=document.createElement('div')
   box.className='model-menu';box.setAttribute('role','menu')
   for(const [label,sub] of [['自动','智能选择'],['深度推理','4 Test'],['暂不可用','仅用于本机测试']]){
     const item=document.createElement('gem-menu-item')
     const disabled=label==='暂不可用'||sampleConfig.disabled&&label==='深度推理'
     item.dataset.testId='bard-mode-option-'+label;item.setAttribute('role','menuitemradio')
     item.setAttribute('aria-disabled',String(disabled))
     item.innerHTML='<gem-menu-item-content class="'+(disabled?'disabled':'')+'"><div class="label-container"><span class="label">'+label+'</span><div class="sublabel">'+sub+'</div></div></gem-menu-item-content>'
     item.onclick=()=>{if(!disabled)changeModel(label)}
     box.append(item)
   }
   document.body.append(box)
 }
 function quota(raw,label='深度推理',panel=false){
   document.querySelectorAll('usage-metrics-window,[role=alert]').forEach(n=>n.remove())
   if(!raw)return
   const n=document.createElement(panel?'usage-metrics-window':'div')
   if(panel)n.innerHTML='<div class="gxu-currently" data-quota-label="'+label+'"></div>'
   else {n.setAttribute('role','alert');n.dataset.quotaLabel=label}
   ;(panel?n.firstChild:n).textContent=raw;document.body.append(n)
 }
 async function stream(chars=120,ms=16){
   const button=document.querySelector('.send-button')
   button.classList.add('stop');button.firstElementChild.setAttribute('aria-label','停止生成')
   const row=historyEl.lastElementChild.querySelector('.markdown')
   const p=document.createElement('p');p.textContent='流式开始 ';row.append(p)
   for(let i=0;i<chars;i++){
     p.firstChild.appendData(String.fromCharCode(0x4e00+(i%180)))
     await new Promise(r=>setTimeout(r,ms))
   }
   p.firstChild.appendData(' 流式结束')
   button.classList.remove('stop');button.firstElementChild.setAttribute('aria-label','发送')
 }
 function send(){
   if(!edit.innerText.trim())return
   const text=edit.innerText.trim()
   recorded.push(text);edit.replaceChildren()
   historyEl.append(pair(seq++,text))
   stream(32,15)
 }
 edit.addEventListener('keydown',e=>{if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}})
 document.querySelector('.send-button button').onclick=send
 document.querySelector('[data-test-id=bard-mode-menu-button]').onclick=chooser
 document.querySelector('nav').addEventListener('click',e=>{
   const item=e.target.closest('a')
   if(item){e.preventDefault();route(item.getAttribute('href').split('/').at(-1))}
 })
 identify(sampleConfig.user)
 document.querySelector('nav').innerHTML=Array.from({length:sampleConfig.histories},(_,i)=>'<a data-test-id="conversation" href="/app/demo'+String(i+1).padStart(2,'0')+'"><span class="conversation-title">'+(i===0?'阅读与笔记方法':i===1?'数学公式与推理':i===2?'表格与数据导出':i===3?'代码练习':('其他学习对话 '+(i+1)))+'</span></a>').join('')
 load(location.pathname.split('/').at(-1)||'demo01')
 window.F={pair,route,load,quota,identify,changeModel,chooser,stream,recorded,edit,historyEl,table,math,code}
 ${sampleSetup}
 `
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>测试对话</title><style>' +
    appearance +
    '</style></head>' +
    '<body><header class="top"><span class="brand">Gemini</span><span class="test-banner">本地回归样本</span><span class="spacer"></span><a>U</a></header>' +
    '<div class="layout"><bard-sidenav><side-navigation-content><div class="nav-head on">＋　发起新对话</div><div data-test-id="overflow-container"><conversations-list data-test-id="all-conversations"><nav></nav></conversations-list></div></side-navigation-content></bard-sidenav>' +
    '<main><infinite-scroller class="chat-history" data-test-id="chat-history-container"></infinite-scroller><div class="input-area-container"><input-area-v2><div class="text-input-field"><div data-test-id="textarea-wrapper"><rich-textarea><div class="ql-editor" contenteditable="true" role="textbox" aria-label="提问"></div></rich-textarea></div><div class="input-actions"><span>＋　工具</span><span class="spacer"></span><bard-mode-switcher><button data-test-id="bard-mode-menu-button"><span data-test-id="logo-pill-label-container"><span>自动</span></span> ﹀</button></bard-mode-switcher><div data-test-id="send-button-container" class="send-button"><button aria-label="发送">发送</button></div></div></div></input-area-v2></div></main></div><script>' +
    js +
    '</script></body></html>'
  )
}
export async function intercept(p, options = {}) {
  const page = fixture(options)
  const prevented = []
  await p.call('Fetch.enable', { patterns: [{ urlPattern: 'http*://*/*' }] })
  p.on('Fetch.requestPaused', (r) => {
    const url = new URL(r.request.url)
    const ok = url.hostname === 'gemini.google.com' && r.resourceType === 'Document'
    if (!ok && url.pathname !== '/favicon.ico') prevented.push([url.hostname, r.resourceType])
    p.call('Fetch.fulfillRequest', {
      requestId: r.requestId,
      responseCode: ok ? 200 : 204,
      responseHeaders: [
        { name: 'Content-Type', value: 'text/html; charset=utf-8' },
        { name: 'Cache-Control', value: 'no-store' },
      ],
      body: ok ? Buffer.from(page).toString('base64') : '',
    }).catch(() => {})
  })
  return prevented
}
export async function testPage(b, options = {}, name = 'demo01') {
  const p = await b.page(options)
  p.external = await intercept(p, options)
  await p.go('https://gemini.google.com/app/' + name)
  await p.wait('!!window.F')
  return extend(p, b.ids[0])
}
export async function extend(p, id) {
  let context
  for (let i = 0; i < 60; i++) {
    context = [...p.contexts.values()].find((c) => c.origin === 'chrome-extension://' + id)?.id
    if (context) break
    await pause(50)
  }
  assert.ok(context, 'extension execution context')
  const setup = `
    globalThis.U=()=>chrome.dom.openOrClosedShadowRoot(document.querySelector('gu-ultimate'))
    globalThis.L=()=>chrome.dom.openOrClosedShadowRoot(document.querySelector('gu-sidebar'))
    globalThis.q=(s,r=U())=>r.querySelector(s)
    globalThis.qa=(s,r=U())=>[...r.querySelectorAll(s)]
    globalThis.by=(s,root=U())=>qa('button:not([disabled])',root).find(b=>b.getAttribute('aria-label')===s||b.textContent.trim()===s)
    globalThis.click=(name,root=U())=>{const node=by(name,root); if(!node)throw Error('No visible button '+name);node.click()}
    globalThis.setField=(e,value,type='input')=>{e.value=value;e.dispatchEvent(new Event(type,{bubbles:true}))}
    globalThis.setOpt=async patch=>chrome.runtime.sendMessage({type:'settings',patch})
    globalThis.statusData=async()=>({hasUI:!!document.querySelector('gu-ultimate'),notices:U()?.querySelector('.notice')?.textContent||''})
    true
  `
  await p.js(setup, context)
  const gu = (script) => p.js(script, context)
  const ready = (script, timeout = 8000) => p.wait(script, { timeout, context })
  const click = async (name, root = 'U()') => {
    await gu('click(' + JSON.stringify(name) + ',' + root + ')')
    await pause(90)
  }
  const open = async (key = 'home') => {
    if (!(await gu('!!q(".gu-panel:not([hidden])")'))) await clickTitle('打开工作台')
    if (key === 'home') await click('总览')
    else if (['搜索', '文件夹', '提示词'].includes(key)) await click(key, 'q(".gp-tabs")')
    else {
      if (!(await gu('!!q(".gp-scroll [data-section]")'))) await click('总览', 'q(".gp-tabs")')
      await click('打开' + key)
    }
  }
  const clickTitle = async (prefix) => {
    await ready('!!q(\'button[aria-label^="' + prefix + '"]\')')
    await gu('q(\'button[aria-label^="' + prefix + '"]\').click()')
    await pause(150)
  }
  return Object.assign(p, { gu, ready, click, clickTitle, open, context })
}
export async function extensionPage(b, path = 'settings.html', opts = {}) {
  const p = await b.page(opts)
  await p.go('chrome-extension://' + b.ids[0] + '/' + path)
  return p
}
export async function attached(b, fragment) {
  let target
  for (let i = 0; i < 100; i++) {
    const list = (await b.send('Target.getTargets')).targetInfos
    target = list.find((t) => t.url.startsWith('chrome-extension://' + b.ids[0] + '/' + fragment))
    if (target) break
    await pause(75)
  }
  assert.ok(target, 'extension page ' + fragment)
  return b.page({ targetId: target.targetId })
}
export async function clickAt(p, x, y, button = 'left') {
  await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await p.call('Input.dispatchMouseEvent', { type: 'mousePressed', button, x, y, clickCount: 1 })
  await p.call('Input.dispatchMouseEvent', { type: 'mouseReleased', button, x, y, clickCount: 1 })
}
export async function valueOf(p, type, args = {}) {
  return p.js(
    '(async()=>{const reply=await chrome.runtime.sendMessage(' +
      JSON.stringify({ type, ...args }) +
      ');if(!reply?.ok)throw Error(reply?.error);return reply.value})()',
  )
}
