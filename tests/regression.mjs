import assert from 'node:assert/strict'
import { withEdge, pause, record, buildHashes } from './edge.mjs'
import { intercept, extensionPage, attached, valueOf, testPage } from './fixture.mjs'
import {
  startPage,
  fixtureUser,
  activate,
  prepare,
  reload,
  key,
  testTyping,
  pressOn,
  instrumentCopy,
} from './lab.mjs'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { registerUpdates } from './updates.mjs'

const scenarios = []
const group = (name, run) => scenarios.push({ name, run })
group('isolation', async (b, p) => {
  const counts = await p.waitIndex()
  assert.deepEqual([counts.total, counts.indexed, counts.messages], [9, 1, 8])
  const root = await p.js(
    '({mounts:document.querySelectorAll("gu-ultimate").length,side:document.querySelectorAll("gu-sidebar").length,chat:document.querySelectorAll("model-response").length})',
  )
  assert.deepEqual(root, { mounts: 1, side: 1, chat: 4 })
  assert.equal(await p.js('document.querySelector("gu-ultimate").shadowRoot'), null)
  assert.equal(await p.js('typeof window.api'), 'undefined')
  const other = await b.page()
  await intercept(other)
  await other.go('https://gemini.google.com/not-a-chat')
  await pause(300)
  assert.equal(await other.js('!!document.querySelector("gu-ultimate")'), false)
  await other.dispose()
  const non = await b.page()
  await non.go('data:text/html,<html>Other site</html>')
  assert.equal(
    [...non.contexts.values()].some((c) => c.origin.includes(b.ids[0])),
    false,
  )
  await non.dispose()
  await activate(p)
  await p.set({ enabled: false })
  await p.wait('!document.querySelector("gu-ultimate,gu-sidebar,[data-gu-cv],gu-quota")')
  assert.equal(await p.js('document.documentElement.hasAttribute("data-gu-math-copy")'), false)
  const restored = await p.js(
    '({sheets:document.adoptedStyleSheets.length,rows:document.querySelectorAll("model-response").length})',
  )
  assert.deepEqual(restored, { sheets: 0, rows: 4 })
  await p.set({ enabled: true })
  await p.ready('!!q(".gu-handle")')
  assert.equal((await p.api('stats')).messages, 8)
  return counts
})
group('folders', async (b, p) => {
  await p.waitIndex()
  await p.open('文件夹')
  await p.ready('qa("[data-chat]").length===9')
  await p.click('新建文件夹')
  await p.form({ name: '读书笔记' })
  const space = await p.api('space')
  assert.equal(space.folders.length, 1, await p.failAlert())
  const root = space.folders[0]
  await p.ready('L().textContent.includes("读书笔记")&&!!findRow("读书笔记")')
  await p.click('文件夹操作', 'findRow("读书笔记")')
  await p.click('新建子文件夹')
  await p.form({ name: '计算机' })
  const sub = (await p.api('space')).folders.find((x) => x.parent === root.id)
  assert.equal(sub.name, '计算机')
  await p.ready('!!findRow("计算机")')
  await p.click('文件夹操作', 'findRow("计算机")')
  await p.click('编辑或移动')
  await p.form({ name: '数学' })
  assert.equal((await p.api('space')).folders.find((x) => x.id === sub.id).name, '数学')
  await p.ready(
    'qa("[data-folder]").some(n=>n.dataset.folder==="' + sub.id + '"&&n.textContent.includes("数学"))',
  )
  await p.click('文件夹操作', 'findRow("数学")')
  await p.click('设置自动分类')
  await p.form({ words: '公式,代数' })
  assert.equal((await p.api('chat', { key: 'chat:demo02' })).folder, sub.id)
  await p.click('多选')
  await p.gu('qa("[data-chat] input").slice(0,2).forEach(n=>n.click())')
  await p.ready('textIn(".gp-batch").includes("2 条")')
  const selected = await p.gu('qa("[data-chat].selected").map(n=>n.dataset.chat)')
  await p.click('批量移动')
  await p.form({ folder: root.id })
  for (const k of selected) assert.equal((await p.api('chat', { key: k })).folder, root.id)
  await p.click('批量添加标签')
  await p.form({ tags: '复习,开发' })
  for (const k of selected) assert.deepEqual((await p.api('chat', { key: k })).tags, ['复习', '开发'])
  await p.click('结束批量选择')
  await p.ready('!!q("[data-chat]")')
  await p.gu(
    '(()=>{const a=q("[data-chat]"),to=findRow("数学"),dataTransfer=new DataTransfer();globalThis.dragged=a.dataset.chat;for(const [el,type] of [[a,"dragstart"],[to,"dragover"],[to,"drop"]])el.dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true,clientY:to.getBoundingClientRect().bottom-1}));return true})()',
  )
  await p.ready('(async()=> (await api("chat",{key:dragged})).folder==="' + sub.id + '")()')
  await p.api('edit', { kind: 'folder', item: { id: root.id }, remove: true })
  const result = await p.api('space')
  assert.equal(result.folders[0].parent, '')
  assert.equal((await p.api('stats')).total, 9)
  return { created: 2, renamed: true, moved: selected.length, drag: true, rules: result.rules.length }
})
group('search', async (b, p) => {
  await p.waitIndex()
  const search = async (q, options = {}) => p.api('search', { params: { q, ...options } })
  const terms = ['结论', '推导 结论', '"提取关键问题"', '平方根', 'console.log', '你好', 'Set()']
  for (const term of terms) assert.equal((await search(term)).total, 1, term)
  assert.equal((await search('结论 推导', { mode: 'exact' })).total, 0)
  assert.equal((await search('提取关健问题', { mode: 'fuzzy' })).total, 1)
  assert.equal((await search('结论', { filters: { area: 'title' } })).total, 0)
  assert.equal((await search('数学公式', { filters: { area: 'title' } })).total, 1)
  for (const kind of ['math', 'table', 'code', 'image', 'link', 'quote']) {
    assert.equal((await search('', { filters: { kind } })).total, 1, kind)
  }
  await p.open('搜索')
  await p.gu('setField(q(".gp-query input"),"平方根")')
  await p.ready('!!q("[data-chat] mark")')
  assert.equal(await p.gu('q("[data-chat] mark").textContent'), '平方根')
  await p.gu('q("[data-chat] .main").click()')
  await pause(200)
  assert.ok(await p.js('F.historyEl.scrollTop>0'))
  await p.click('高级筛选')
  await p.ready('q(".gp-filterbox").hidden===false')
  await p.gu('setField(q(".gp-filterbox select"),"exact","change")')
  await p.ready('qa("[data-chat]").length===1')
  return { terms: terms.length, kindFilters: 6, position: await p.js('Math.round(F.historyEl.scrollTop)') }
})
group('modelQuota', async (b, p) => {
  await p.waitIndex()
  await p.open('模型与额度')
  await p.click('查看网页模型菜单')
  await p.ready('qa("[data-widget=model] .row").length===3')
  await p.gu('findRow("深度推理").querySelector("button").click()')
  await p.wait(
    'document.querySelector("[data-test-id=logo-pill-label-container] span").textContent==="深度推理"',
  )
  await p.click('模型偏好设置')
  await p.ready('!!q("dialog[open] [name=favorite]") && !!q("dialog[open] [name=lock]")')
  await p.gu(
    'fill("favorite","深度推理");fill("lock","深度推理");fill("strategy","offer");fill("fallback","自动");q("dialog input[name=auto]").click();submit()',
  )
  await p.ready('!q("dialog[open]")')
  assert.equal((await p.api('space')).models.favorite, '深度推理')
  assert.equal((await p.api('chat', { key: 'chat:demo01' })).modelLock, '深度推理')
  await p.js('F.quota("已用 17 / 20 次，将于明天 09:00 重置","深度推理",true)')
  await p.ready(
    '(async()=> (await api("quotas")).some(q=>q.remaining===3&&q.percent===15&&q.source==="panel"))()',
  )
  await p.js('F.quota("已达到使用上限，请于明天 09:00 再试","深度推理")')
  await p.ready('(async()=> (await api("quotas")).some(q=>q.exhausted&&q.source==="notice"))()')
  await p.js('F.changeModel("自动")')
  await pause(3400)
  assert.equal(
    await p.js('document.querySelector("[data-test-id=logo-pill-label-container] span").textContent'),
    '自动',
  )
  await p.js('F.quota("今日剩余 15 次，共 30 次，明天 10:00 重置","深度推理",true)')
  await p.ready('(async()=> (await api("quotas")).some(q=>q.remaining===15))()')
  await p.click('手动估算')
  await p.form({ label: '手动参考', used: '3', total: '10' })
  assert.ok((await p.api('quotas')).some((q) => q.source === 'estimate' && q.remaining === 7))
  await p.js('F.quota("");F.route("demo03",3)')
  await p.wait(
    'document.querySelector("[data-test-id=logo-pill-label-container] span").textContent==="深度推理"',
    { timeout: 6500 },
  )
  await p.set({ autoModel: false, quota: { position: 'model', style: 'bar' } })
  await p.wait('!!document.querySelector("gu-quota")')
  await p.js('F.quota("选择课程，额度限额说明","非用量")')
  await pause(400)
  assert.ok(!(await p.api('quotas')).some((q) => q.label === '非用量'))
  return { choices: 3, officialPanel: true, manual: true, restore: true }
})
group('nativeUsagePage', async (b, p) => {
  await p.waitIndex()
  await p.js(
    'history.pushState({},"","/usage");document.querySelector("main").innerHTML=' +
      JSON.stringify(
        '<h1>用量限额</h1><div>刚刚更新</div><div><div role=option><div><span>当前用量</span><strong>已使用 23%</strong></div><div>重置时间：2:47</div></div><div role=option><div><div>每周限额</div><div>重置时间：明天22:47</div></div><strong>已使用 12%</strong></div></div><aside>已使用 100%</aside><div>5 倍用量</div>',
      ),
  )
  await p.ready('(async()=> (await api("quotas")).filter(q=>q.page).length===2)()')
  const readings = await p.api('quotas')
  const s = readings.find((q) => q.period === 'session'),
    w = readings.find((q) => q.period === 'week')
  assert.deepEqual([s.percent, w.percent, s.remaining, w.remaining], [77, 88, null, null])
  assert.equal(new Date(s.reset).getHours(), 2)
  assert.equal(new Date(w.reset).getHours(), 22)
  assert.ok(!readings.some((q) => q.hint.includes('5 倍')))
  await p.js('document.querySelector("main strong").textContent="已使用 56% 剩余 67%"')
  await pause(800)
  assert.equal((await p.api('quotas')).find((q) => q.period === 'session').percent, 77)
  await p.js('document.querySelector("main strong").textContent="已使用 32%"')
  await p.ready('(async()=> (await api("quotas")).find(q=>q.period==="session")?.percent===68)()')
  await p.js(
    'history.pushState({},"","/app/demo01");document.querySelector("main").replaceChildren(F.historyEl);F.load("demo01")',
  )
  await p.open('模型与额度')
  await p.ready(
    'q("[data-widget=model]").textContent.includes("68%") && q("[data-widget=model]").textContent.includes("88%")',
  )
  assert.equal((await p.api('quotas')).length, 2)
  assert.equal(await p.api('chat', { key: 'chat:usage' }), null)
  assert.equal(await p.js('F.recorded.length'), 0)
  return { standalone: true, changed: true, twoWindows: true, scoped: true }
})
group('modelLevels', async (b, p) => {
  await p.waitIndex()
  await p.js(
    '(' +
      function () {
        const b = document.querySelector('[data-test-id=bard-mode-menu-button]')
        let model = 'Neon',
          level = '高'
        function display() {
          b.setAttribute('aria-label', '打开模式选择器，当前模式为“' + model + ' ' + level + '”')
          b.querySelector('span').innerHTML = '<span>' + model + '</span><span>' + level + '</span>'
          document.querySelector('.gds-mode-switch-menu')?.remove()
          b.setAttribute('aria-expanded', 'false')
        }
        display()
        b.onclick = () => {
          if (document.querySelector('.gds-mode-switch-menu')) return display()
          const box = document.createElement('div')
          box.setAttribute('role', 'menu')
          box.className = 'gds-mode-switch-menu'
          b.setAttribute('aria-expanded', 'true')
          for (const [label, sub] of [
            ['自动', '根据需求调整回答'],
            ['日常帮助', '4 Hydrogen'],
            ['更深入的分析', '4 Neon'],
            ['代码和复杂工作', '4 Carbon'],
          ]) {
            const option = document.createElement('button')
            option.setAttribute('role', 'menuitemradio')
            option.dataset.testId = 'bard-mode-option-' + label
            if (label === '自动') option.className = 'selected'
            option.disabled = sub.includes('Carbon')
            option.innerHTML = '<span class=label>' + label + '</span><span class=sublabel>' + sub + '</span>'
            option.onclick = () => {
              model = sub.split(' ')[1] || label
              level = model === '自动' ? '' : '低'
              display()
            }
            box.append(option)
          }
          const sub = document.createElement('button')
          sub.setAttribute('aria-haspopup', 'menu')
          sub.setAttribute('role', 'menuitem')
          sub.textContent = '思考等级'
          sub.onclick = () => {
            const list = document.createElement('div')
            list.setAttribute('role', 'menu')
            for (const n of ['低', '中', '高']) {
              const t = document.createElement('button')
              t.setAttribute('role', 'menuitemradio')
              t.innerHTML = '<span class=label>' + n + '</span>'
              t.onclick = () => {
                level = n
                display()
              }
              list.append(t)
            }
            box.append(list)
          }
          box.append(sub)
          document.body.append(box)
        }
      }.toString() +
      ')()',
  )
  await p.open('模型与额度')
  await p.click('模型偏好设置')
  await p.ready('!!q("dialog select[name=favorite]")')
  assert.deepEqual(
    await p.gu('qa("dialog [name=favorite] option").map(o=>o.value).sort()'),
    ['', 'Carbon', 'Hydrogen', 'Neon', '自动'].sort(),
  )
  await p.gu('q("dialog details").open=true;fill("customName","Local Model");click("添加",q("dialog"))')
  await p.gu('fill("favorite","自动");q("[name=favorite]").dispatchEvent(new Event("change"))')
  assert.ok(await p.gu('q("[name=favoriteLevel]").disabled'))
  await p.gu(
    'fill("lock","Hydrogen");q("[name=lock]").dispatchEvent(new Event("change"));fill("lockLevel","medium");submit()',
  )
  await p.ready('!q("dialog[open]")&&!!by("恢复")')
  const saved = await p.api('chat', { key: 'chat:demo01' })
  assert.equal(saved.modelLevel, 'medium')
  assert.deepEqual((await p.api('space')).models.custom, ['Local Model'])
  await p.click('恢复')
  await p.wait(
    'document.querySelector("bard-mode-switcher button").getAttribute("aria-label").includes("Hydrogen 中")',
  )
  await p.ready('q("[data-widget=model]").textContent.includes("已匹配")')
  assert.equal(await p.gu('qa("[data-widget=model] .row .badge.good").length'), 1)
  assert.equal(await p.gu('qa(".gp-level.primary[aria-pressed=true] svg").length'), 1)
  assert.equal(await p.gu('qa(".gp-level.secondary[aria-pressed=false]").length'), 2)
  await pause(180)
  await p.click('选择思考等级 高')
  await p.wait(
    'document.querySelector("bard-mode-switcher button").getAttribute("aria-label").includes("Hydrogen 高")',
  )
  assert.equal(await p.js('F.recorded.length'), 0)
  assert.doesNotMatch(await p.gu('q("[data-widget=model]").textContent'), /null|undefined/)
  return { twoStage: true, custom: true, disabled: true, autoManaged: true, locked: true }
})
group('usageWindows', async (b, p) => {
  await p.waitIndex()
  await p.js(
    'document.body.insertAdjacentHTML("beforeend",' +
      JSON.stringify(
        '<div role="dialog" aria-label="用量限额"><h2>用量限额</h2><section><h3>当前时段</h3><div role="progressbar" aria-label="已使用" aria-valuenow="12" aria-valuemax="80" style="height:5px"></div><span>2 小时 10 分钟后刷新</span></section><section><h3>每周用量</h3><div role="meter" aria-label="剩余额度" aria-valuenow="63" style="height:5px"></div><span>将于明天 10:22 重置</span></section><section><h3>未注明方向</h3><div role="progressbar" aria-valuenow="34" style="height:5px"></div></section></div>',
      ) +
      ')',
  )
  await p.ready('(async()=> (await api("quotas")).length===2)()')
  const data = await p.api('quotas')
  const current = data.find((q) => q.label === '当前时段'),
    weekly = data.find((q) => q.label === '每周用量')
  assert.equal(current.percent, 85)
  assert.equal(current.reset - current.at, 130 * 60000)
  assert.equal(weekly.percent, 63)
  assert.equal(weekly.remaining, null)
  assert.equal(weekly.meter, 'remaining')
  await p.open('模型与额度')
  assert.match(await p.gu('textIn("[data-widget=model]")'), /无法换算/)
  await p.js('document.querySelector("[role=meter]").setAttribute("aria-valuenow",0)')
  await p.ready('q(".gp-quota").textContent.includes("已达上限")')
  await p.js(
    'document.querySelector("[role=dialog]").remove();document.body.insertAdjacentHTML("beforeend","<div role=dialog aria-label=\\"Usage limits\\"><h2>Usage limits</h2><p>Current session</p><p>17% used</p><p>Weekly</p><p>99% remaining</p></div>")',
  )
  await p.ready('(async()=> (await api("quotas")).some(x=>x.label==="Weekly"&&x.percent===99))()')
  assert.equal((await p.api('quotas')).find((x) => x.label === 'Current session').percent, 83)
  assert.equal(await p.js('F.recorded.length'), 0)
  return { current: 85, weekly: 63, ambiguousIgnored: true, exhausted: true, english: true }
})
group('usageEntry', async (b, p) => {
  await p.waitIndex()
  await p.js(
    '(()=>{const button=document.createElement("button");button.dataset.testId="open-settings";button.textContent="设置和帮助";document.querySelector("bard-sidenav").append(button);button.onclick=()=>{const item=document.createElement("button");item.setAttribute("role","menuitem");item.textContent="用量限制";item.onclick=()=>{F.quota("本周用量 32% 已用，明天 14:20 重置","每周用量",true);item.remove()};document.body.append(item)}})()',
  )
  await p.open('模型与额度')
  await testTyping(p, '只在离线样本中保留的草稿')
  await p.click('查看 Gemini 用量限制')
  await p.ready('q(".notice")?.textContent.includes("草稿")')
  assert.equal(await p.js('!!document.querySelector("usage-metrics-window")'), false)
  await p.js('F.edit.replaceChildren()')
  await p.click('查看 Gemini 用量限制')
  await p.ready('(async()=> (await api("quotas")).some(q=>q.percent===68&&q.source==="panel"))()')
  assert.match(await p.gu('textIn(".gp-quota")'), /68%/)
  await p.js(
    'F.quota("");document.querySelector(".markdown p").innerHTML="<span role=alert>已达到使用上限</span>"',
  )
  await pause(700)
  assert.equal((await p.api('quotas')).length, 1)
  for (const position of ['model', 'input', 'left', 'sidebar', 'popup']) {
    await p.set({ quota: { position, style: 'bar' } })
    if (position === 'input') {
      await p.ready(
        '!document.querySelector("gu-quota") && chrome.dom.openOrClosedShadowRoot(document.querySelector("gu-conversation-summary")).querySelector(".quotas").textContent.includes("68%")',
      )
      await p.set({ activity: { summary: false } })
      await p.wait(
        '!!document.querySelector("gu-quota[data-attached]") && !document.querySelector("gu-conversation-summary")',
      )
      await p.set({ activity: { summary: true } })
      await p.wait(
        '!document.querySelector("gu-quota") && !!document.querySelector("gu-conversation-summary")',
      )
      continue
    }
    await p.ready(
      'document.querySelectorAll("gu-quota").length===' + (['sidebar', 'popup'].includes(position) ? 0 : 1),
    )
  }
  await p.set({ features: { quota: false } })
  await p.js('F.quota("You have 3 prompts left","Disabled")')
  await pause(500)
  assert.equal((await p.api('quotas')).length, 1)
  return { settingsEntry: true, visibleTextOnly: true, placementModes: 5 }
})
group('quotaHistory', async (b, p) => {
  await p.waitIndex()
  await p.js('F.quota("本周用量，已用 8 / 20 次","自动",true)')
  await p.ready('(async()=> (await api("usage",{changes:true})).changes.length===1)()')
  await p.js('F.quota("本周用量，已用 8 / 20 次","自动",true)')
  await pause(520)
  await p.js('F.quota("本周用量，已用 10 / 20 次","自动",true)')
  await p.ready('(async()=> (await api("usage",{changes:true})).changes.length===2)()')
  await p.api('estimate', { label: '手填', total: 9, used: 7 })
  await p.js('F.quota("Image generation: 0 requests remaining","自动")')
  await p.ready('(async()=> (await api("usage",{changes:true})).changes.length===3)()')
  const data = await p.api('usage', { changes: true })
  assert.equal(data.totals[0], 0)
  assert.deepEqual(
    data.changes.map((c) => c.remaining),
    [0, 10, 12],
  )
  assert.ok(data.changes.every((c) => !Object.hasOwn(c, 'hint') && c.source !== 'estimate'))
  await p.open('模型与额度')
  assert.match(await p.gu('q(".gp-quota .gp-value").innerText'), /剩余 10/)
  await p.click('本机用量')
  await p.ready('!!q(".gp-changes summary")')
  await p.gu('q(".gp-changes summary").click()')
  await p.ready('qa(".gp-observation").length===3')
  await p.api('erase', { kind: 'usage' })
  assert.equal((await p.api('usage', { changes: true })).changes.length, 0)
  return { observations: 3, duplicateCount: 0, estimatesExcluded: true, isolatedFeature: true, cleared: true }
})
group('promptDraft', async (b, p, n) => {
  await p.waitIndex()
  await p.set({ features: { drafts: true }, keepHistory: true })
  await p.open('提示词')
  await p.click('新建提示词')
  await p.form({ name: '提取主题', body: '请用{{语言|中文}}解释{{主题}}。', tags: '阅读，翻译' })
  await p.ready('!!findRow("提取主题")')
  await p.gu('findRow("提取主题").querySelector(".main").click()')
  await p.form({ var1: '交易成本' })
  assert.match(await p.js('F.edit.innerText'), /请用中文解释交易成本。/)
  assert.deepEqual(await p.js('F.recorded'), [])
  await p.ready('(async()=>!!(await api("scratch",{key:"chat:demo01"})))()')
  await reload(p, b, n)
  await p.ready('!!q(".gu-restore:not([hidden])")')
  await p.click('恢复', 'q(".gu-restore")')
  assert.match(await p.js('F.edit.innerText'), /交易成本/)
  await p.js('F.edit.focus()')
  await key(p, 'Enter', 'Enter', 13, 8)
  assert.equal((await p.api('usage')).totals[0], 0)
  await key(p, 'Enter', 'Enter', 13)
  await p.ready('(async()=> (await api("usage")).totals[0]===1)()')
  await pause(1250)
  const stats = await p.api('usage', { history: true })
  assert.deepEqual(stats.totals, [1, 1, 1, 1])
  assert.equal(stats.history.length, 1)
  assert.equal((await p.api('scratch', { key: 'chat:demo01' })) || '', '')
  await p.ready('(async()=> (await api("search",{params:{q:"流式结束"}})).total===1)()', 12000)
  return { events: stats.totals[0], draftRestored: true, stream: true }
})
group('fastNavigation', async (b, p) => {
  await p.waitIndex()
  await p.set({ features: { drafts: true }, reader: { restore: true } })
  await testTyping(p, '还没写完，切换时应保留')
  await p.js('F.edit.replaceChildren();F.route("demo03",3,40)')
  await pause(800)
  assert.equal(await p.api('scratch', { key: 'chat:demo01' }), '还没写完，切换时应保留')
  assert.equal((await p.api('scratch', { key: 'chat:demo03' })) || '', '')
  await testTyping(p, '另一条草稿')
  await p.js('F.route("demo01",4,40);F.edit.replaceChildren()')
  await p.ready('!!q(".gu-restore:not([hidden])")')
  await p.click('恢复', 'q(".gu-restore")')
  assert.equal(await p.js('F.edit.innerText'), '还没写完，切换时应保留')
  assert.equal(await p.api('scratch', { key: 'chat:demo03' }), '另一条草稿')
  // Scroll before the first delayed restore. ScrollTop from the previous tab must not win.
  await p.wait('!!document.querySelector("[data-turn-id*=demo01]")')
  await pause(65)
  await p.js(
    'F.historyEl.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));F.historyEl.scrollTop=(F.historyEl.scrollHeight-F.historyEl.clientHeight)*0.46',
  )
  await pause(150)
  await p.js('F.route("demo05",3,50);F.edit.replaceChildren()')
  await pause(950)
  const progress = (await p.api('chat', { key: 'chat:demo01' })).progress
  assert.ok(progress > 0.44 && progress < 0.48, 'previous scroll position lost: ' + progress)
  await p.js('F.route("demo01",4,40)')
  await p.wait('!!document.querySelector("[data-turn-id*=demo01]")&&F.historyEl.scrollTop>0')
  const ratio = await p.js('F.historyEl.scrollTop/(F.historyEl.scrollHeight-F.historyEl.clientHeight)')
  assert.ok(Math.abs(progress - ratio) < 0.02, 'progress must restore on return')
  await p.js(
    'F.historyEl.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));F.historyEl.scrollTop=(F.historyEl.scrollHeight-F.historyEl.clientHeight)*0.68',
  )
  await pause(95)
  await p.set({ features: { reading: false } })
  await p.set({ features: { reading: true } })
  const afterToggle = (await p.api('chat', { key: 'chat:demo01' })).progress
  assert.ok(Math.abs(afterToggle - 0.68) < 0.02, 'progress not saved before module restart: ' + afterToggle)
  assert.equal(await p.js('F.recorded.length'), 0)
  return { drafts: 2, progress, restoredRatio: ratio, afterToggle, unsent: true }
})
group('temporaryPreview', async (b, p) => {
  await p.waitIndex()
  const temp = await testPage(b, { user: '' })
  await temp.ready('!!q(".gu-handle")')
  await temp.open('导出')
  await temp.click('导出当前对话')
  const preview = await attached(b, 'preview.html')
  await preview.wait('!!document.querySelector(".paper .turn")')
  const control = await extensionPage(b)
  const tempCount =
    '(async()=> (await indexedDB.databases()).filter(d=>d.name.startsWith("gemini-ultimate-temp-")).length)()'
  assert.equal(await control.js(tempCount), 1)
  await temp.dispose()
  await pause(400)
  assert.equal(await control.js(tempCount), 1, 'preview still needs the temporary space')
  await preview.call('Page.reload')
  await pause(400)
  await preview.wait('document.querySelectorAll(".paper .turn").length===8')
  await preview.dispose()
  await pause(800)
  assert.equal(await control.js(tempCount), 0, 'orphaned temporary data after closing the last preview')
  await control.dispose()
  await activate(p)
  assert.equal((await p.api('stats')).messages, 8)
  return { previewRetained: true, orphanSpaces: 0, unrelatedMessages: 8 }
})
group('messageTime', async (b, p) => {
  await p.waitIndex()
  await pressOn(p, '.markdown p')
  assert.equal(await p.gu('!!q(".gu-tools time")'), false)
  await p.set({ reader: { showTime: true } })
  await pressOn(p, '.query-text-line')
  assert.equal(await p.gu('!!q(".gu-tools time")'), false)
  await pressOn(p, '.markdown p')
  await p.ready('!!q(".gu-tools time")')
  assert.equal(await p.gu('q(".gu-tools time").dateTime'), new Date(1796070600000).toISOString())
  await p.js(
    '(()=>{const n=document.querySelector("model-response");n.removeAttribute("data-timestamp");n.querySelector(".markdown p").insertAdjacentHTML("beforeend","<time datetime=2025-02-03T04:05:06Z>正文引用的日期</time>")})()',
  )
  await pressOn(p, '.query-text-line')
  await pressOn(p, '.markdown p')
  assert.equal(await p.gu('!!q(".gu-tools time")'), false)
  return { offByDefault: true, hostTime: true, citedDateIgnored: true }
})
group('clipboard', async (b, p) => {
  await p.waitIndex()
  await instrumentCopy(p)
  await pressOn(p, '.math-inline', 'left')
  await p.ready('proof.length===1')
  assert.equal(await p.gu('proof[0]["text/plain"]'), 'x^2 + y^2')
  await pressOn(p, '.math-inline', 'right')
  await p.ready('!!q(".gu-menu")')
  await p.click('富文本公式 · MathML')
  assert.match(await p.gu('proof.at(-1)["text/html"]'), /<math/)
  await pressOn(p, 'pre code')
  await p.ready('!!by("复制代码",q(".gu-tools"))')
  await p.click('复制代码', 'q(".gu-tools")')
  const code = await p.js('document.querySelector("pre code").textContent')
  assert.equal(await p.gu('proof.at(-1)["text/plain"]'), code)
  await p.click('显示行号', 'q(".gu-tools")')
  assert.ok(await p.js('!!document.querySelector("gu-code-lines")'))
  await p.click('折叠代码', 'q(".gu-tools")')
  assert.equal(await p.js('document.querySelector("pre code").textContent'), code)
  await p.click('自动换行', 'q(".gu-tools")')
  assert.equal(await p.js('getComputedStyle(document.querySelector("pre code")).whiteSpace'), 'pre-wrap')
  await pressOn(p, 'table tbody td')
  await p.click('复制表格', 'q(".gu-tools")')
  const rich = await p.gu('proof.at(-1)')
  assert.match(rich['text/html'], /rowspan="2"/)
  assert.match(rich['text/plain'], /主动回忆\t96/)
  await p.click('选择表格格式', 'q(".gu-tools")')
  await p.click('CSV', 'q(".gu-menu")')
  assert.match(await p.gu('proof.at(-1)["text/plain"]'), /'=1\+2/)
  await pressOn(p, '.markdown p')
  await p.click('复制 Markdown', 'q(".gu-tools")')
  const md = await p.gu('proof.at(-1)["text/plain"]')
  assert.match(md, /## 提取关键问题/)
  assert.match(md, /\*\*要记住的结论\*\*/)
  assert.match(md, /2\. 写下最初的问题/)
  const item = await p.api('chat', { key: 'chat:demo01', full: true })
  assert.ok(item.messages.every((m) => !m.md.includes('你说') && !m.md.includes('复制代码')))
  assert.ok(item.messages.find((m) => m.kinds.includes('code')).md.includes(code))
  const preserved = await p.gu(
    '(' +
      String(async () => {
        const lib = await import(chrome.runtime.getURL('capture.js'))
        const block = document.createElement('pre')
        block.innerHTML =
          '<code class="language-python">    if done:<br>        pass<br><br><br>    return 5  <br></code>'
        return lib.captureFragment(block)
      }) +
      ')()',
  )
  assert.equal(preserved.plain, '    if done:\n        pass\n\n\n    return 5  \n')
  assert.ok(preserved.md.includes('    if done:\n        pass\n\n\n    return 5  \n'))
  return { mimePayloads: await p.gu('proof.length'), textLength: code.length, osClipboard: 'untouched' }
})
group('quickPrompts', async (b, p) => {
  await p.waitIndex()
  await p.api('edit', {
    kind: 'prompts',
    item: { name: '阅读模板', tags: ['复习'], body: '保留结论，给出三个问题。' },
  })
  await p.api('edit', {
    kind: 'prompts',
    item: { name: '双语注释', tags: ['翻译'], body: '请用{{语言|英文}}注释。' },
  })
  await p.set({ quickPrompts: true })
  await testTyping(p, '//复习')
  await p.ready('qa(".gu-quick button").length===1')
  await key(p, 'Enter', 'Enter', 13)
  await p.wait('F.edit.innerText.includes("保留结论")')
  assert.equal(await p.js('F.recorded.length'), 0)
  await p.js('F.edit.replaceChildren()')
  await testTyping(p, '//双语')
  await p.ready('qa(".gu-quick button").length===1')
  await key(p, 'Tab', 'Tab', 9)
  await p.form({ var0: '法语' })
  await p.wait('F.edit.innerText.includes("请用法语注释")')
  assert.equal(await p.js('F.recorded.length'), 0)
  await p.js('F.edit.replaceChildren()')
  await testTyping(p, '//')
  await p.ready('qa(".gu-quick button").length===2')
  await key(p, 'Escape', 'Escape', 27)
  assert.equal(await p.gu('!!q(".gu-quick")'), false)
  assert.equal(await p.js('F.edit.innerText'), '//')
  await p.js('F.edit.replaceChildren()')
  await testTyping(p, '文字中的 // 示例')
  assert.equal(await p.gu('!!q(".gu-quick")'), false)
  assert.equal((await p.api('usage')).totals[0], 0)
  return { tag: true, keyboard: true, variable: true, cancel: true, unsent: true }
})
group('selection', async (b, p) => {
  await p.waitIndex()
  await instrumentCopy(p)
  const choose =
    '(()=>{const t=document.querySelector(".markdown p");const r=new Range();r.selectNodeContents(t);const s=getSelection();s.removeAllRanges();s.addRange(r);return s.toString()})()'
  const text = await p.js(choose)
  await p.ready('!!q(".gu-selection:not([hidden])")')
  await p.click('更多划词操作')
  await p.click('复制 Markdown', 'q(".gu-menu")')
  assert.match(await p.gu('proof.at(-1)["text/plain"]'), /\*\*要记住的结论\*\*/)
  await p.js(choose)
  await p.ready('!!q(".gu-selection:not([hidden])")')
  await p.click('引用', 'q(".gu-selection")')
  const value = await p.js('F.edit.innerText')
  assert.ok(value.includes('> ' + text))
  assert.equal(await p.js('F.recorded.length'), 0)
  await p.js(choose)
  await p.ready('!!q(".gu-selection:not([hidden])")')
  await p.click('更多划词操作')
  await p.click('收藏', 'q(".gu-menu")')
  const bookmarks = (await p.api('space')).bookmarks
  assert.equal(bookmarks.length, 1)
  assert.equal(bookmarks[0].body, text)
  await p.set({ features: { selection: false } })
  await p.js(choose)
  await pause(180)
  assert.equal(await p.gu('!!q(".gu-selection")'), false)
  assert.equal(await p.js('getSelection().toString()'), text)
  return { md: true, quote: true, bookmarks: 1 }
})
group('assets', async (b, p) => {
  await p.waitIndex()
  await instrumentCopy(p)
  await p.open('对话素材')
  await p.ready('qa("[data-asset]").length===5')
  assert.equal(await p.gu('qa("[data-asset=math]").length'), 2)
  await p.click('复制公式', 'q("[data-asset=math]")')
  assert.equal(await p.gu('proof.at(-1)["text/plain"]'), 'x^2 + y^2')
  await p.click('图片', 'q("[data-widget=assets] .gp-chips")')
  assert.equal(await p.gu('qa("[data-asset]").length'), 1)
  await p.click('预览图片')
  assert.equal(await p.gu('!!q("dialog canvas")'), true)
  await p.click('关闭', 'q("dialog")')
  await p.click('代码', 'q("[data-widget=assets] .gp-chips")')
  await p.click('复制代码', 'q("[data-asset=code]")')
  assert.match(await p.gu('proof.at(-1)["text/plain"]'), /console.log/)
  await p.gu('setField(q(".gp-query input"),"no such value")')
  assert.equal(await p.gu('qa("[data-asset]").length'), 0)
  await p.click('收起工作台')
  await p.js(
    '(()=>{const node=document.querySelector("pre code");node.textContent="const number = 42; // example";node.scrollIntoView({block:"center"});return true})()',
  )
  await p.ready('CSS.highlights.has("gu-code-keyword")&&CSS.highlights.has("gu-code-number")')
  assert.equal(await p.js('document.querySelector("pre code").innerHTML'), 'const number = 42; // example')
  await p.set({ reader: { highlight: false }, features: { assets: false } })
  await p.ready('!CSS.highlights.has("gu-code-keyword")')
  await p.open()
  assert.equal(await p.gu('!!q("[data-section=assets]")'), false)
  return { assets: 5, formula: true, preview: true, copyCode: true, syntaxPreservedDOM: true }
})

group('routing', async (b, p) => {
  await p.waitIndex()
  const before = await p.api('chat', { key: 'chat:demo01', full: true })
  await p.js('F.route("demo03",2,400)')
  await p.ready(
    '(async()=> (await api("chat",{key:"chat:demo03",full:true}))?.messages?.length===4)()',
    10000,
  )
  const after = await p.api('chat', { key: 'chat:demo03', full: true })
  assert.ok(after.messages.every((m) => m.mid.includes('demo03')))
  assert.ok(before.messages.every((m) => m.mid.includes('demo01')))
  await p.js('F.historyEl.prepend(F.pair(32,"前置消息"))')
  await p.ready(
    '(async()=> (await api("chat",{key:"chat:demo03",full:true})).messages[0].plain.includes("前置消息"))()',
  )
  await p.js('F.historyEl.firstElementChild.remove()')
  await pause(1350)
  const hidden = await p.api('chat', { key: 'chat:demo03', full: true })
  assert.equal(hidden.messages.length, 6)
  await p.open('导出')
  await p.click('导出当前对话')
  const page = await attached(b, 'preview.html')
  await page.wait('!!document.querySelector(".paper .turn")')
  assert.equal(await page.js('document.querySelectorAll(".turn").length'), 6)
  await page.dispose()
  await activate(p)
  await p.js('F.route("demo04",1,20)')
  await p.ready('(async()=> (await api("chat",{key:"chat:demo04",full:true}))?.messages?.length===2)()')
  return { original: before.messages.length, switched: after.messages.length, merged: hidden.messages.length }
})
group('accountTabs', async (b, p, n) => {
  await p.waitIndex()
  await p.api('edit', { kind: 'folder', item: { name: '账号 A 专属' } })
  const other = await startPage(b, n, { count: 2 })
  try {
    await other.ready('L().textContent.includes("账号 A 专属")')
    await other.set({ look: { theme: 'oled' } })
    await p.wait('getComputedStyle(document.body).backgroundColor==="rgb(0, 0, 0)"')
    await Promise.all([
      p.api('edit', { kind: 'folder', item: { name: 'A1' } }),
      other.api('edit', { kind: 'folder', item: { name: 'A2' } }),
    ])
    assert.equal((await p.api('space')).folders.length, 3)
    await other.open('文件夹')
    await other.js('F.identify("separate-b@example.test")')
    await other.ready('!L().textContent.includes("账号 A 专属")')
    await other.ready(
      '(async()=>{try{await api("space");return false}catch(e){return /账号已切换/.test(e.message)}})()',
    )
    await assert.rejects(other.api('space'), /账号已切换/)
    await prepare(other, 'separate-b@example.test')
    assert.equal((await other.api('space')).folders.length, 0)
    await pause(1500)
    assert.equal(
      (await other.api('stats')).total,
      0,
      'previous account DOM was retained after the identity changed',
    )
    await other.js('F.load("demo01",2)')
    await other.waitIndex(4)
    assert.equal((await other.api('stats')).total, 1, 'stale sidebar entries must not be indexed')
    await other.api('edit', { kind: 'folder', item: { name: '账号 B 专属' } })
    assert.equal((await p.api('space')).folders.length, 3)
    await other.js('F.identify("' + fixtureUser(n) + '")')
    await other.ready('L().textContent.includes("账号 A 专属")')
    await prepare(other, n)
    assert.equal((await other.api('space')).folders.length, 3)
    assert.deepEqual(other.errors, [])
  } finally {
    await other.dispose()
    await activate(p)
  }
  return { isolated: true, concurrentEdits: 2, configSync: true }
})
group('backup', async (b, p) => {
  await p.waitIndex()
  await p.api('edit', { kind: 'folder', item: { id: 'book', name: '本机项目' } })
  await p.api('meta', {
    ids: ['chat:demo01'],
    patch: { folder: 'book', tags: ['文献'], note: '回归测试', star: true },
  })
  await p.api('edit', { kind: 'prompts', item: { name: '读书模板', body: '提取 {{主题}}' } })
  const data = await p.api('backup', { full: true })
  const small = await p.api('backup', { full: false })
  assert.equal(data.bodies.length, 8)
  assert.equal(small.bodies, undefined)
  assert.ok(data.chats.every((c) => !c.draft))
  await p.api('erase', { kind: 'all' })
  assert.equal((await p.api('stats')).total, 0)
  await p.api('restore', { data })
  const c = await p.api('chat', { key: 'chat:demo01', full: true })
  assert.equal(c.messages.length, 8)
  const meta = await p.api('chat', { key: 'chat:demo01' })
  assert.equal(meta.note, '回归测试')
  assert.equal(c.folder, 'book')
  assert.ok(!('note' in c), 'Personal notes never enter the export snapshot')
  assert.equal((await p.api('search', { params: { q: '复利' } })).total, 1)
  assert.equal((await p.api('space')).prompts.length, 1)
  const corrupt = structuredClone(data)
  corrupt.space.folders[0].parent = 'book'
  await assert.rejects(p.api('restore', { data: corrupt }), /循环|无效|超限/)
  const duplicate = structuredClone(data)
  duplicate.bodies.push(duplicate.bodies[0])
  await assert.rejects(p.api('restore', { data: duplicate }), /重复消息/)
  const missing = structuredClone(data)
  missing.bodies.pop()
  await assert.rejects(p.api('restore', { data: missing }), /不完整/)
  assert.equal((await p.api('chat', { key: 'chat:demo01' })).note, '回归测试')
  assert.equal((await p.api('stats')).messages, 8)
  await p.api('remove', { ids: ['chat:demo01'], bodyOnly: true })
  assert.equal((await p.api('stats')).messages, 0)
  assert.equal((await p.api('stats')).total, 9)
  return {
    messages: data.bodies.length,
    rollback: true,
    rejected: ['circular folders', 'duplicate messages', 'missing body'],
  }
})
group('turnInfo', async (b, p) => {
  await p.waitIndex()
  await p.gu(
    'globalThis.statIn=(s)=>{const e=document.querySelector(s);return e?chrome.dom.openOrClosedShadowRoot(e)?.textContent:""}',
  )
  await p.ready('statIn("gu-conversation-summary")?.includes("Token")')
  const summary = await p.gu('statIn("gu-conversation-summary")')
  assert.match(summary, /4 轮/)
  assert.match(summary, /总耗时未记录/)
  await p.js(
    'document.querySelector("input-area-v2").style.cssText="display:flex;flex-direction:row";document.querySelector(".text-input-field").style.flex="1"',
  )
  assert.ok(
    await p.js(
      'F.edit.getBoundingClientRect().width>240 && document.querySelector("gu-conversation-summary").getBoundingClientRect().top>=F.edit.getBoundingClientRect().bottom',
    ),
  )
  assert.match(await p.gu('statIn("user-query + gu-turn-info")'), /时间未提供/)
  assert.match(
    await p.gu('statIn("model-response + gu-turn-info")'),
    /2026-\d\d-\d\d \d\d:\d\d:\d\d.*耗时未记录.*约 .* Token/,
  )
  await p.js(
    'document.querySelector("model-response").setAttribute("data-duration-ms","2234");document.querySelector("model-response").setAttribute("data-output-tokens","321")',
  )
  await p.ready(
    'statIn("model-response + gu-turn-info").includes("2.2 秒") && statIn("model-response + gu-turn-info").includes("321 Token")',
  )
  await p.ready('statIn("gu-conversation-summary").includes("累计 2.2 秒 (1/4)")')
  await p.js(
    '(' +
      function () {
        const more = document.createElement('button')
        more.setAttribute('aria-label', '显示更多选项')
        globalThis.actions = []
        more.onclick = () => {
          const m = document.createElement('div')
          m.setAttribute('role', 'menu')
          for (const name of ['创建新的分支对话', '导出到 Google 文档', '显示思考步骤']) {
            const b = document.createElement('button')
            b.setAttribute('role', 'menuitem')
            b.textContent = name
            b.onclick = () => {
              globalThis.actions.push(name)
              m.remove()
            }
            m.append(b)
          }
          document.body.append(m)
        }
        document.querySelector('model-response .response-footer').append(more)
      }.toString() +
      ')()',
  )
  await p.ready('statIn("model-response + gu-turn-info").includes("思考步骤")')
  await p.gu(
    'chrome.dom.openOrClosedShadowRoot(document.querySelector("model-response + gu-turn-info")).querySelector("button").click()',
  )
  await p.wait('actions.length===1')
  assert.deepEqual(await p.js('actions'), ['显示思考步骤'])
  await p.ready('(async()=> (await api("chat",{key:"chat:demo01",full:true})).messages.length===8)()')
  const chat = await p.api('chat', { key: 'chat:demo01', full: true })
  assert.ok(
    chat.messages.every(
      (m) => !/(?:gu-turn-info|时间未提供|321 Token|耗时未记录)/.test(m.html + m.md + m.plain),
    ),
  )
  assert.equal(await p.js('F.recorded.length'), 0)
  await p.set({
    activity: { timestamps: false, elapsed: false, tokens: false, thoughts: false, summary: false },
  })
  await p.wait('!document.querySelector("gu-turn-info,gu-conversation-summary")')
  return {
    clock: true,
    qualifiedDuration: true,
    estimatedAndReported: true,
    summary: true,
    nativeThoughts: true,
    indexUnchanged: true,
  }
})
group('observedTiming', async (b, p) => {
  await p.waitIndex()
  // Offline DOM fixture only. There are no Gemini network calls here.
  await testTyping(p, '本地计时回归', true)
  await p.ready('(async()=> (await api("timings",{key:"chat:demo01"})).length===2)()')
  const times = await p.api('timings', { key: 'chat:demo01' })
  const answer = times.find((t) => t.mid.startsWith('a:')),
    question = times.find((t) => t.mid.startsWith('u:'))
  assert.equal(question.ms, 0)
  assert.ok(answer.ms > 200 && answer.ms < 12000 && answer.at > question.at)
  assert.ok(Math.abs(answer.at - question.at - answer.ms) < 120)
  assert.ok(times.every((r) => Object.keys(r).sort().join(',') === 'at,mid,ms,sig'))
  await p.js(
    'F.historyEl.lastElementChild.querySelector("model-response").removeAttribute("data-timestamp");F.historyEl.scrollTop=F.historyEl.scrollHeight',
  )
  await p.gu(
    'globalThis.bottomInfo=()=>chrome.dom.openOrClosedShadowRoot(document.querySelector(".conversation-container:last-child model-response + gu-turn-info"))?.textContent',
  )
  await p.ready('bottomInfo()?.includes("本机") && !bottomInfo()?.includes("耗时未记录")')
  await p.waitIndex(10)
  await p.js(
    'globalThis.lastPair=F.historyEl.lastElementChild.cloneNode(true);lastPair.querySelectorAll("gu-turn-info").forEach(n=>n.remove());F.route("demo02",2)',
  )
  await pause(550)
  await p.js(
    'history.pushState({},"","/app/demo01");F.load("demo01");F.historyEl.append(lastPair);F.historyEl.scrollTop=F.historyEl.scrollHeight',
  )
  await p.ready('bottomInfo()?.includes("本机") && !bottomInfo()?.includes("耗时未记录")')
  await p.js(
    'F.historyEl.lastElementChild.querySelector(".markdown").textContent="替换原回答，不可沿用计时记录"',
  )
  await p.ready('bottomInfo()?.includes("耗时未记录")')
  await p.api('remove', { ids: ['chat:demo01'], bodyOnly: true })
  assert.deepEqual(await p.api('timings', { key: 'chat:demo01' }), [])
  return { clockPersisted: true, stream: true, metadataOnly: true, changedAnswerRejected: true, erased: true }
})
group('pageDisplay', async (b, p) => {
  await p.waitIndex()
  await p.js(
    '(' +
      function () {
        const side = document.querySelector('side-navigation-content')
        side.insertAdjacentHTML(
          'afterbegin',
          '<div class="logo-container"><svg></svg><span>Gemini</span></div><div class="links"><a>库</a><a>学生</a><a>已安排</a><button aria-label="更多选项">更多</button></div><div class="notebooks-list"><a>新建笔记本</a><a>所有笔记本</a></div>',
        )
        const a = document.createElement('top-bar-actions')
        a.innerHTML =
          '<button aria-label="分享对话内容">分享</button><button aria-label="打开对话操作菜单。">⋮</button>'
        globalThis.invoked = []
        a.lastChild.onclick = () => {
          const m = document.createElement('div')
          m.setAttribute('role', 'menu')
          for (const label of ['固定', '重命名', '下载 PDF', '导出到 Google 文档', '添加至笔记本', '删除']) {
            const b = document.createElement('button')
            b.setAttribute('role', 'menuitem')
            b.textContent = label
            b.onclick = () => {
              globalThis.invoked.push(label)
              m.remove()
            }
            m.append(b)
          }
          document.body.append(m)
        }
        document.body.append(a)
      }.toString() +
      ')()',
  )
  await p.wait('!!document.querySelector("gu-header-tools") && !!document.querySelector("[data-gu-brand]")')
  await p.gu(
    'globalThis.headUI=()=>chrome.dom.openOrClosedShadowRoot(document.querySelector("gu-header-tools"));click("页面显示",headUI())',
  )
  await p.ready('!!q("dialog[open]")')
  await p.gu('click("左侧导航",q("dialog"));')
  assert.ok(
    await p.gu(
      'q("[data-display=showStudent]").getClientRects().length && !q("[data-shortcut=rename]").getClientRects().length',
    ),
  )
  await p.gu('click("右上角",q("dialog"));')
  await p.gu(
    'q("[data-display=showStudent]").click();q("[data-display=showMenu]").click();q("[data-display=showShare]").click();q("[data-display=showNotebooks]").click();q("[data-shortcut=rename]").click();q("[data-shortcut=delete]").click()',
  )
  assert.equal(await p.js('document.querySelectorAll("[data-gu-conceal]").length'), 2)
  assert.equal(await p.js('getComputedStyle(document.querySelector(".notebooks-list")).display'), 'none')
  assert.equal(
    (await p.js('getComputedStyle(document.querySelector(".links a:nth-child(2)")).display')) === 'none',
    false,
  )
  await p.click('取消')
  await p.wait('!document.querySelector("[data-gu-conceal]")')
  await p.gu(
    'click("页面显示",headUI());q("[data-display=showMenu]").click();q("[data-shortcut=rename]").click();q("[data-shortcut=delete]").click();submit()',
  )
  await p.ready('!q("dialog[open]") && !!by("重命名",headUI())')
  await p.gu('click("重命名",headUI())')
  await p.wait('invoked.length===1')
  assert.deepEqual(await p.js('invoked'), ['重命名'])
  await p.gu('click("删除对话",headUI())')
  await p.ready('!!q("dialog[open]")')
  await p.click('取消')
  assert.deepEqual(await p.js('invoked'), ['重命名'])
  await p.set({ look: { theme: 'native' } })
  await p.wait(
    '!document.querySelector("gu-header-tools,[data-gu-brand],[data-gu-nav-hide],[data-gu-conceal],[data-gu-command]")',
  )
  assert.equal(await p.js('document.querySelectorAll("top-bar-actions button").length'), 2)
  return { scoped: true, restore: true, hiddenMenu: true, cancelDelete: true }
})
group('firstLoad', async (b, p) => {
  await p.waitIndex()
  await p.js('F.route("demo02",2)')
  await p.wait('!!document.querySelector("[data-message-id^=user-demo02]")')
  await pause(250)
  await p.js('F.historyEl.replaceChildren();history.pushState({},"","/app/demo01")')
  await p.ready('q(".gu-loading")?.textContent.includes("本机预览")')
  assert.equal(await p.gu('qa(".gu-loading p").length'), 2)
  assert.equal(await p.js('F.historyEl.childElementCount'), 0)
  await p.js('F.load("demo01")')
  await p.ready('!q(".gu-loading")')
  await p.js('globalThis.slot=document.querySelector("conversations-list");slot.remove()')
  await p.wait('!document.querySelector("gu-sidebar")')
  await p.js('document.querySelector("[data-test-id=overflow-container]").append(slot)')
  await p.wait('document.querySelector("gu-sidebar")?.nextElementSibling===slot')
  await p.js('F.historyEl.replaceChildren();history.pushState({},"","/app/unseen")')
  await p.ready('!!q(".gu-loading")')
  assert.equal(await p.gu('qa(".gu-loading p").length'), 0)
  await p.js('F.identify("other@example.invalid")')
  await pause(850)
  assert.equal(await p.gu('qa(".gu-loading p").length'), 0)
  await p.set({ loadingPreview: false })
  await p.ready('!q(".gu-loading")')
  return { localExcerpt: 2, emptyHost: true, foreignExcerpt: 0, delayedNavigation: true }
})
group('workbenchScroll', async (b, p) => {
  await p.waitIndex()
  await p.resize(1280, 640)
  await p.open()
  await p.ready('!!q("[data-widget=outline]")')
  await p.gu('q(".gp-scroll").scrollTop=q(".gp-scroll").scrollHeight')
  await pause(300)
  await p.gu('q(".gp-scroll").scrollTop=q(".gp-scroll").scrollHeight')
  await pause(250)
  const before = await p.gu('q(".gp-scroll").scrollTop')
  assert.ok(before > 180)
  await p.gu(
    'globalThis.head=by("展开性能与兼容性");head.focus({preventScroll:true});globalThis.sibling=q("[data-section=outline]"); head.click()',
  )
  await p.ready('!!by("折叠性能与兼容性")')
  await pause(250)
  const after = await p.gu('q(".gp-scroll").scrollTop')
  assert.ok(Math.abs(before - after) < 3, 'scroll jumped from ' + before + ' to ' + after)
  assert.ok(await p.gu('U().activeElement===head && sibling.isConnected && !!q("[data-widget=health]")'))
  await p.click('折叠性能与兼容性')
  await p.ready('!q("[data-widget=health]") && !!by("展开性能与兼容性")')
  assert.ok(await p.gu('Math.abs(q(".gp-scroll").scrollTop-' + before + ')<3 && sibling.isConnected'))
  await p.click('打开性能与兼容性')
  assert.match(await p.gu('q("[data-widget=health]").textContent'), /首次识别消息[\d.]+ (?:ms|秒)/)
  await p.click('采样帧率')
  await p.ready('q("[data-widget=health]").textContent.includes("平均帧率")')
  const text = await p.gu('q("[data-widget=health]").textContent')
  assert.match(text, /页面元素数[\d,]+/)
  assert.match(text, /帧间隔 P95/)
  assert.match(text, /超出 50 ms 的阻塞时间/)
  assert.doesNotMatch(text, /NaN|null|undefined/)
  await p.click('返回总览')
  await pause(300)
  const returned = await p.gu('q(".gp-scroll").scrollTop')
  assert.ok(Math.abs(before - returned) < 3, 'returned to ' + returned + ' instead of ' + before)
  return { before, after, returned }
})
group('preferences', async (b, p) => {
  await p.waitIndex()
  const opt = await extensionPage(b)
  await opt.wait('document.querySelectorAll("input[role=switch]").length>=20')
  const update = async (script) => {
    await opt.js(script)
    await pause(150)
  }
  await update('location.hash="theme"')
  for (const k of ['dark', 'oled', 'minimal', 'custom', 'native', 'system', 'light']) {
    await update('document.querySelector(".theme-card.' + k + '").click()')
    assert.equal((await valueOf(opt, 'settings')).look.theme, k)
  }
  await update('document.querySelector(".theme-card.custom").click()')
  await update(
    'document.querySelector("textarea").value=".markdown h2{color:#993366!important}";document.querySelector(".advanced-css+div button").click()',
  )
  await p.wait('getComputedStyle(document.querySelector(".markdown h2")).color==="rgb(153, 51, 102)"')
  await update(
    'document.querySelector("textarea").value="@import url(https://example.invalid/a.css);";document.querySelector(".advanced-css+div button").click()',
  )
  assert.match(await opt.js('document.querySelector(".form-error").textContent'), /本地样式/)
  await update('location.hash="keys"')
  await opt.js('document.querySelector(".chip-key").click();document.querySelector(".chip-key").focus()')
  await key(opt, 'j', 'KeyJ', 74, 1)
  await pause(200)
  assert.equal((await valueOf(opt, 'settings')).keys.toggle, 'Alt+J')
  for (const w of [1440, 375]) {
    await opt.resize(w, w < 400 ? 800 : 920)
    for (const k of ['general', 'theme', 'panel', 'reading', 'quota', 'selection', 'keys', 'data']) {
      await update('location.hash="' + k + '"')
      assert.ok(await opt.js('document.documentElement.scrollWidth<=innerWidth+2'), k + ' overflow at ' + w)
    }
  }
  await opt.dispose()
  await activate(p)
  await key(p, 'j', 'KeyJ', 74, 1)
  await p.ready('!!q(".gu-panel:not([hidden])")')
  await p.click('自定义工作台')
  await p.form({ width: '408', name: '窄版工作台' })
  await p.ready('Math.round(q(".gu-panel").getBoundingClientRect().width)===408')
  await p.resize(390, 844)
  await pause(300)
  assert.equal(await p.gu('q(".gu-panel").classList.contains("pinned")'), false)
  assert.ok(await p.gu('q(".gu-panel").getBoundingClientRect().right<innerWidth'))
  assert.deepEqual(opt.errors, [])
  return { themes: 7, settingsPages: 8, widths: [1440, 375], hotkey: 'Alt+J', preset: true }
})
group('lightPreset', async (b, p) => {
  await p.waitIndex()
  await p.set({ features: { drafts: true, math: false }, mode: 'fast', keepHistory: true })
  const before = await p.gu('(async()=>(await chrome.storage.local.get("prefs")).prefs)()')
  const opt = await extensionPage(b)
  await opt.wait('!!document.querySelector("[data-preset=reading]")')
  await opt.js(
    'document.querySelector("[data-preset=reading]").click();document.querySelector("dialog form").requestSubmit()',
  )
  await p.wait('!document.querySelector("gu-sidebar")&&!!document.querySelector("gu-ultimate")')
  const light = await valueOf(opt, 'settings')
  assert.equal(light.keepHistory, false)
  assert.equal(light.features.search, false)
  assert.equal(light.features.theme, false)
  assert.equal(light.features.performance, true)
  await opt.call('Page.reload')
  await opt.wait('document.querySelector("[data-preset=reading]")?.innerText.includes("恢复")')
  await opt.js('document.querySelector("[data-preset=reading]").click()')
  await activate(p)
  await p.wait('!!document.querySelector("gu-sidebar")')
  assert.deepEqual(await valueOf(opt, 'settings'), before)
  assert.equal((await p.api('stats')).messages, 8)
  await opt.dispose()
  return { lightFeatures: 9, restoreAfterReload: true, unchangedMessages: 8 }
})
group('compatibility', async (b, p) => {
  await p.waitIndex()
  await p.js('document.querySelector("main").replaceChildren();history.pushState({},"","/app/no-content")')
  await pause(1100)
  assert.equal(await p.js('document.querySelectorAll("gu-ultimate").length'), 1)
  const notice = await p.gu('q(".notice")?.textContent')
  await p.open('性能与兼容性')
  assert.match(await p.gu('textIn("[data-widget=health]")'), /未识别/)
  await p.call('Network.enable')
  await p.call('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  })
  const found = await p.api('search', { params: { q: '间隔复习' } })
  assert.equal(found.total, 1)
  await p.call('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  })
  await p.js(
    'document.querySelector("main").innerHTML="<div data-message-author-role=user data-message-id=qqq>兼容问题</div><div data-message-author-role=assistant data-message-id=aaa><article data-message-content>兼容测试的回答</article></div>"',
  )
  await p.ready('(async()=> (await api("search",{params:{q:"兼容测试的回答"}})).total===1)()', 13000)
  return { offlineSearch: true, alternativeDom: true, notice: notice || '' }
})

registerUpdates(group)
const requested = process.argv.slice(2)
const selection = scenarios.filter((x) => !requested.length || requested.includes(x.name))
assert.ok(selection.length, 'No matching scenario')
const report = {
  time: new Date().toISOString(),
  build: await buildHashes(),
  sha256: createHash('sha256')
    .update(await readFile((process.env.GU_DIST || 'dist') + '/content.js'))
    .digest('hex'),
  results: [],
}
for (const [i, { name, run }] of selection.entries()) {
  const entry = { name }
  const start = Date.now()
  try {
    await withEdge({ extensions: ['dist'] }, async (b) => {
      report.edge = b.version.product
      const p = await startPage(b, i + 1)
      try {
        const info = await run(b, p, i + 1)
        await pause(180)
        assert.deepEqual(p.errors, [])
        assert.deepEqual(p.external, [])
        assert.deepEqual(p.logs, [])
        entry.details = info
        entry.pass = true
      } catch (e) {
        entry.errors = p.errors
        entry.logs = p.logs
        entry.notice = await p.failAlert?.().catch(() => null)
        await p.shot('error-' + name + '.png').catch(() => {})
        throw e
      }
    })
  } catch (e) {
    entry.pass = false
    entry.error = e.stack?.split('\n').slice(0, 9).join('\n')
  }
  entry.ms = Date.now() - start
  console.log(
    entry.pass ? 'PASS' : 'FAIL',
    name,
    entry.ms,
    entry.error || '',
    entry.notice || '',
    entry.logs || '',
  )
  report.results.push(entry)
  await record('regression' + (requested.length ? '-' + requested.join('-') : '') + '.json', report)
}
if (report.results.some((r) => !r.pass)) process.exitCode = 1
