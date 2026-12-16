// Produce the README illustrations in a throw-away, network-blocked profile.
// The inputs below are example lessons. All controls are from the built extension.
import { withEdge, pause } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import { attached } from './fixture.mjs'
import assert from 'node:assert/strict'

const zh = {
  en: false,
  topics: [
    '二分查找与边界条件',
    '图的遍历与最短路',
    '贪心算法的适用条件',
    '如何理解递归',
    '用栈实现表达式求值',
    '插值与最小二乘法',
    '概率论复习提纲',
    '给周报整理表格',
    '英文摘要润色',
  ],
  folders: ['算法笔记', '论文阅读', '项目开发'],
  questions: [
    '重复元素中，怎么找到第一个 3？',
    '为什么右边界可以取数组长度？',
    '演示一次完整的查找过程。',
    '怎么判断循环一定会结束？',
    '换成查找最后一个 3 呢？',
    '列出需要单独测试的边界。',
  ],
  heading: '二分查找，保留最左侧的答案',
  body: '找到 <code>3</code> 之后，<strong>继续向左找</strong>。',
  end: '循环结束时，<code>lo</code> 是第一个不小于目标值的下标。对 <code>[1, 3, 3, 5]</code> 返回 <strong>1</strong>。',
  marker: '左侧的答案',
  tag: '二分查找',
  label: '示例对话',
  composer: '向 Gemini 提问',
  prompt: '把这个问题整理成复习卡片',
}
const en = {
  en: true,
  topics: [
    'Binary search and boundaries',
    'Graphs and shortest paths',
    'When greedy algorithms work',
    'A guide to recursion',
    'Evaluating expressions with a stack',
    'Least squares and interpolation',
    'Probability study guide',
    'Weekly reports in tables',
    'Editing a research abstract',
  ],
  folders: ['Algorithms', 'Reading list', 'Projects'],
  questions: [
    'How do I find the first 3 in a sorted list?',
    'Why start with hi equal to the list length?',
    'Walk me through one full search.',
    'Why does the loop terminate?',
    'How do I find the last 3 instead?',
    'Which edge cases should I test?',
  ],
  heading: 'Binary search for the first match',
  body: 'Find <code>3</code> in <code>[1, 3, 3, 5]</code>. When a value matches, <strong>keep searching to the left</strong>. Store the candidate index in <code>hi</code>.',
  end: 'When the loop ends, <code>lo</code> is the first index whose value is at least the target. Here it returns <strong>1</strong>.',
  marker: 'first match',
  tag: 'Algorithms',
  label: 'Sample chat',
  composer: 'Ask Gemini',
  prompt: 'Turn this example into a flashcard',
}
function populate(data) {
  const posts = [...document.querySelectorAll('.conversation-container')].slice(
    data.start || 0,
    (data.start || 0) + 6,
  )
  document.title = data.topics[0] + ' - Gemini'
  document
    .querySelectorAll('nav .conversation-title')
    .forEach((node, i) => (node.textContent = data.topics[i]))
  document.querySelector('.test-banner').textContent = data.label
  document.querySelector('.nav-head').textContent = data.en ? '＋　New chat' : '＋　发起新对话'
  document.querySelector('.send-button button').textContent = data.en ? 'Send' : '发送'
  document.querySelector('.input-actions span').textContent = data.en ? '＋　Tools' : '＋　工具'
  document.querySelector('[data-test-id=logo-pill-label-container] span').textContent = data.en
    ? 'Auto'
    : '自动'
  const look = document.createElement('style')
  look.textContent =
    '.ql-editor:empty:before{content:' +
    JSON.stringify(data.composer) +
    '}.top,.layout{font-family:"Segoe UI","Microsoft YaHei UI",sans-serif}.conversation-container{max-width:760px}.top{height:52px}.conversation-title{font-size:14px}.markdown h2{margin:0 0 .6em}.response-footer{font-size:12px}.answer-tag{margin-top:0}code:not(pre code){font-family:Consolas,monospace}.test-banner{font-size:12px}nav a:first-child{background:#92baad2b;border-radius:12px}.query-text-line{margin:0}.nav-head{font-weight:500}'
  document.head.append(look)
  look.textContent +=
    '.nav-head.on, nav a:first-child{background:rgba(98,160,144,.14)}conversations-list{background:transparent}.answer-tag{color:inherit}.markdown pre{margin-top:43px}body .conversation-container{padding-top:19px;padding-bottom:18px}'
  posts.forEach((node, i) => {
    node.querySelector('.query-text-line').textContent =
      data.questions[i] + (data.start ? ' 第 ' + (data.start + i + 1) + ' 轮' : '')
    const ans = node.querySelector('model-response')
    ans.dataset.modelName = data.en ? 'Auto' : '自动'
    ans.removeAttribute('data-timestamp')
    const code =
      'def lower_bound(a, x):\n    lo, hi = 0, len(a)\n    while lo < hi:\n        mid = (lo + hi) // 2\n        if a[mid] < x:\n            lo = mid + 1\n        else:\n            hi = mid\n    return lo'
    const md = node.querySelector('.markdown')
    if (i === 0) {
      md.innerHTML =
        '<h2>' +
        data.heading +
        '</h2><p>' +
        data.body +
        '</p><pre><code class="language-python"></code></pre><p>' +
        data.end +
        '</p>'
      md.querySelector('code.language-python').textContent = code
    } else {
      const answers = data.en
        ? [
            'The range [lo, hi) excludes hi. An insertion at the end is valid.',
            'The first midpoint is 2. The next is 1. Both values are 3. The final check at 0 rules out 1.',
            'Each step makes the candidate range smaller.',
            'Find the first index with a value greater than 3, then step back once.',
            'Test an empty list, a single element, duplicates and a missing target.',
          ]
        : [
            '左闭右开的区间不包含右端点，允许返回数组末尾之后的插入位置。',
            '先比较下标 2 和 1，两次对应的值都是 3。检查下标 0 后，得到答案 1。',
            '每次比较后，候选区间都会严格缩短。',
            '先找到第一个大于 3 的位置，再向左移动一次并验证是否相等。',
            '检查空数组、单元素、重复元素、找不到目标和末尾插入五种情况。',
          ]
      md.textContent = answers[i - 1]
    }
    node
      .querySelectorAll('.response-footer button')
      .forEach((n, k) => (n.textContent = (data.en ? ['Copy', 'Like', 'Share'] : ['复制', '赞', '分享'])[k]))
  })
  return posts.length
}
async function gallery(b, d) {
  const sampleSetup = ';(' + String(populate) + ')(' + JSON.stringify(d) + ')'
  const p = await startPage(b, d.en ? 612 : 611, {
    count: 6,
    histories: 9,
    width: 1320,
    height: d.en ? 875 : 823,
    sampleSetup,
  })
  await p.waitIndex(12)
  await p.set({
    language: d.en ? 'en' : 'zh-CN',
    activity: { timestamps: false, elapsed: false, summary: false, thoughts: false, tokens: false },
    look: { fontSize: 16, leading: 1.65, gap: 12, theme: 'light' },
    layout: { width: 342, order: ['outline', 'library', 'search', 'prompts', 'assets', 'model'] },
  })
  assert.equal(await p.js('document.querySelectorAll(".conversation-container").length'), 6)
  await p.ready(
    '(async()=> (await api("search",{params:{q:' + JSON.stringify(d.marker) + '}})).total===1)()',
    20000,
  )
  for (const [i, name] of d.folders.entries())
    await p.api('edit', {
      kind: 'folder',
      item: { id: 'example-' + i, name, color: ['#108472', '#B88124', '#5C70BD'][i] },
    })
  await p.api('meta', {
    ids: ['chat:demo01', 'chat:demo02', 'chat:demo03'],
    patch: { folder: 'example-0', tags: [d.tag] },
  })
  await p.api('edit', {
    kind: 'prompts',
    item: {
      name: d.prompt,
      body: d.en ? 'Explain {{topic}} in five lines.' : '请把{{主题}}整理成三张问答卡片。',
    },
  })
  await p.ready('L().textContent.includes(' + JSON.stringify(d.folders[2]) + ')')
  await p.gu('q(".gu-handle button").click()')
  await p.ready(
    '!!q(".gp-title") && q("[data-widget=outline]")?.textContent.includes(' +
      JSON.stringify(d.questions[0]) +
      ')',
  )
  await p.ready('!q(".notice:not([hidden])")')
  await pause(450)
  const prefix = 'readme-' + (d.en ? 'en' : 'zh')
  const codePoint = await p.js(
    '(()=>{const b=document.querySelector(".markdown pre").getBoundingClientRect();return{x:b.x+b.width*.72,y:b.top+55}})()',
  )
  await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...codePoint })
  await pause(420)
  await p.shot(prefix + '-workspace.png')
  if (!d.en) {
    await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 45, y: 12 })
    await p.open('导出')
    await p.click('导出当前对话')
    const preview = await attached(b, 'preview.html')
    await preview.wait('document.querySelectorAll("article .turn").length===12')
    await preview.resize(1140, 880)
    assert.ok(await preview.js('document.querySelector("article").innerText.includes("二分查找与边界条件")'))
    await pause(280)
    await preview.shot(prefix + '-export.png')
    assert.deepEqual(preview.errors, [])
    await preview.dispose()
    await activate(p)
  }
  assert.deepEqual(p.external, [])
  assert.deepEqual(p.errors, [])
  assert.equal(await p.js('window.F.recorded.length'), 0)
  await p.dispose()
}
for (const sample of [zh, en])
  await withEdge({ extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, (b) =>
    gallery(b, sample),
  )
await withEdge({ extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
  const sampleSetup = ';(' + String(populate) + ')(' + JSON.stringify({ ...zh, start: 846 }) + ')'
  const p = await startPage(b, 613, { count: 1000, histories: 9, width: 1320, height: 856, sampleSetup })
  await p.set({
    activity: { timestamps: false, elapsed: false, thoughts: false, tokens: true, summary: true },
    look: { theme: 'dark' },
  })
  await p.ready('(async()=> (await api("stats")).messages===2000)()', 100000)
  for (const [i, name] of zh.folders.entries())
    await p.api('edit', {
      kind: 'folder',
      item: { id: 'showcase-' + i, name, color: ['#108472', '#B88124', '#5C70BD'][i] },
    })
  await p.open('搜索')
  const match = await p.api('search', { params: { q: '重复元素' } })
  assert.equal(match.total, 1)
  assert.ok(match.rows[0].mid.endsWith('-846'))
  await p.gu('setField(q(".gp-query input"),"重复元素")')
  await p.ready('qa("[data-chat] mark").some(m=>m.textContent.includes("重复元素"))')
  // The stable-layout demonstration and the immediate-click regression
  // use different timing. Keep the full readback after either jump.
  await p.wait('!!document.querySelector("[data-gu-cached]")')
  await p.gu('q("[data-chat] .main").click()')
  await p.wait(
    '(()=>{const r=document.querySelector("[data-message-id=user-demo01-846]").getBoundingClientRect();return r.top>=0 && r.top<innerHeight})()',
  )
  await pause(1800)
  assert.ok(
    await p.js(
      '(()=>{const target=document.querySelector("[data-message-id=user-demo01-846]");const box=target.getBoundingClientRect(),view=F.historyEl.getBoundingClientRect();return target.textContent.includes("第 847 轮")&&box.top>=view.top&&box.bottom<=view.bottom})()',
    ),
  )
  await p.shot('readme-zh-search.png')
  assert.deepEqual([p.external, p.errors, p.logs], [[], [], []])
  assert.equal(await p.js('window.F.recorded.length'), 0)
})
