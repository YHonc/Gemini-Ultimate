// Read-only public web smoke test. No account, messages, shared browser profile or saved page contents.
import { withEdge, record, pause } from './edge.mjs'
import { publicCases } from './public-cases.mjs'
import { performance } from 'node:perf_hooks'

const flags = process.env.GU_TEST_PROXY ? ['--proxy-server=' + process.env.GU_TEST_PROXY] : []
const enabled = process.argv.includes('--enabled')
const probe = process.argv.includes('--probe')
const routes = publicCases()
const round = (n) => Math.round(n * 100) / 100

const sampling = `(() => {
 const log=window.__guLab={long:[],paints:[],frames:[]};
 new PerformanceObserver(list=>{log.long.push(...list.getEntries().map(x=>x.duration))})
   .observe({entryTypes:['longtask']});
 new PerformanceObserver(list=>{log.paints.push(...list.getEntries().map(x=>[x.name,x.startTime]))})
   .observe({entryTypes:['paint']});
})()`
const report = await withEdge({ flags, extensions: enabled ? ['dist'] : [] }, async (b) => {
  const result = {
    time: new Date().toISOString(),
    browser: b.version.product,
    enabled,
    headless: true,
    viewport: '1440 × 960',
    pages: [],
  }
  for (const route of routes) {
    if (!/^(?:app|share\/[a-f\d]{8,20})$/.test(route)) throw Error('Only public share paths are permitted.')
    const p = await b.page()
    const row = { route }
    result.pages.push(row)
    try {
      await p.call('Page.addScriptToEvaluateOnNewDocument', { source: sampling })
      const start = performance.now()
      await p.go('https://gemini.google.com/' + route + '?hl=zh-CN')
      try {
        await p.wait(
          route === 'app'
            ? `document.querySelector('[contenteditable=true][role=textbox]')!==null`
            : `document.querySelector('message-content,.markdown,model-response')?.textContent.trim().length>10`,
          { timeout: 70000 },
        )
        row.readyMs = round(performance.now() - start)
      } catch {
        row.readyMs = null
      }
      await pause(3000)
      const m = await p.metrics()
      Object.assign(
        row,
        await p.js(`(()=>{
       const n=q=>document.querySelectorAll(q).length, box=document.querySelector('[data-test-id=bard-mode-menu-button]')
       const log=window.__guLab
       return {path:location.pathname,nodes:n('*'),messages:n('user-query,model-response'),answerBodies:n('message-content .markdown'),tables:n('table'),formulas:n('.katex,math,math-block'),code:n('pre'),editor:n('[role=textbox][contenteditable=true]'),model:box?.innerText?.trim().slice(0,40),gu:n('gu-ultimate'),longTasks:log.long.length,blockingMs:Math.round(log.long.reduce((a,d)=>a+Math.max(d-50,0),0)),paints:Object.fromEntries(log.paints.map(([name,t])=>[name,Math.round(t)])) }
     })()`),
      )
      Object.assign(row, {
        heapMiB: round(m.JSHeapUsedSize / 1048576),
        taskMs: round(m.TaskDuration * 1000),
        styleMs: round(m.RecalcStyleDuration * 1000),
        layoutMs: round(m.LayoutDuration * 1000),
      })
      if (probe) {
        const analysis = await p.js(`(()=>{
         const edge=n=>n? [n.localName, n.getAttribute('data-test-id'),(n.getAttribute('class')||'').split(' ').filter(x=>!x.startsWith('ng-')).slice(0,4).join('.')].filter(Boolean).join(':') :null
         const chain=n=>{const a=[];for(;n&&a.length<11;n=n.parentElement)a.push(edge(n));return a}
         const host=document.querySelector('message-content .markdown,.markdown,model-response')
         return {parts:[...new Set([...document.querySelectorAll('*')].map(n=>n.localName).filter(x=>/chat|message|response|turn|model|query|share|history|content|markdown|latex|formula|math|sidenav|input-area/.test(x)))].slice(0,55),
          editor:chain(document.querySelector('[contenteditable=true][role=textbox]')),answer:chain(host),user:chain(document.querySelector('user-query .query-text,user-query')),formula:chain(document.querySelector('annotation,.katex,math,[data-math]')),
          scroll:[...document.querySelectorAll('*')].filter(n=>n.clientHeight>100&&n.scrollHeight>n.clientHeight+10&&/(auto|scroll)/.test(getComputedStyle(n).overflowY)).map(n=>[edge(n),n.scrollHeight]).slice(0,5),
          model:chain(document.querySelector('[data-test-id=bard-mode-menu-button]')),modelParts:[...document.querySelectorAll('[data-test-id=bard-mode-menu-button] *')].map(n=>edge(n)).slice(0,14)}
       })()`)
        console.log('DOM', route, JSON.stringify(analysis))
        if (route === 'app') {
          await p.js(`document.querySelector('[data-test-id=bard-mode-menu-button]')?.click()`)
          await pause(450)
          console.log(
            'model menu',
            await p.js(
              `[...document.querySelectorAll('[role=menuitem],[role=menuitemradio],[role=option],[data-test-id*=mode-option]')].filter(n=>n.getClientRects().length).slice(0,14).map(n=>[n.localName,n.getAttribute('data-test-id'),n.getAttribute('role'),n.innerText.slice(0,46),[...n.children].map(x=>x.className?.toString().slice(0,50))])`,
            ),
          )
        }
      }
      row.pageErrors = p.errors.length
      console.log(JSON.stringify(row))
    } catch (e) {
      row.error = e.message.slice(0, 165)
      console.log(row)
    } finally {
      await p.dispose()
    }
  }
  return result
})
await record('live-' + (enabled ? 'enhanced' : 'native') + '.json', report)
if (report.pages.some((x) => x.error || x.readyMs === null || (enabled && x.gu !== 1))) process.exitCode = 1
