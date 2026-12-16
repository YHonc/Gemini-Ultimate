// User-reported regressions. Each scenario runs in a fresh, intercepted Edge profile.
import assert from 'node:assert/strict'
import { pause } from './edge.mjs'
import { pressOn, key, testTyping } from './lab.mjs'
const run = (p, fn) => p.js('(' + String(fn) + ')()')
const shadow =
  'globalThis.shadow=s=>{const n=document.querySelector(s);return n&&chrome.dom.openOrClosedShadowRoot(n)};true'
export function registerUpdates(group) {
  group('instantPreference', async (b, p) => {
    await p.waitIndex()
    await p.open('模型与额度')
    await p.click('查看网页模型菜单')
    await p.ready('qa("[data-widget=model] .row").length===3')
    // Simulate the native button changing before the next observer frame.
    await p.gu(
      'document.querySelector("[data-test-id=logo-pill-label-container] span").textContent="深度推理";click("模型偏好设置")',
    )
    await p.ready('!!q("dialog select[name=favorite]")')
    const visible = await p.gu('qa("dialog select[name=favorite] option").map(x=>x.value)')
    assert.ok(visible.includes('深度推理'), JSON.stringify(visible))
    assert.equal(visible.filter((v) => v === '深度推理' || v === 'Test').length, 1)
    await p.gu('fill("favorite","深度推理","change");fill("lock","深度推理","change");submit()')
    await p.ready('!q("dialog[open]")')
    assert.equal((await p.api('space')).models.favorite, '深度推理')
    assert.equal((await p.api('chat', { key: 'chat:demo01' })).modelLock, '深度推理')
    return { immediate: true, aliases: 1, stored: true }
  })
  group('firstTurnHandoff', async (b, p) => {
    await p.waitIndex()
    await p.gu(shadow)
    await p.js('history.pushState({},"","/app");F.historyEl.replaceChildren()')
    await p.wait('!document.querySelector("gu-turn-info")')
    await pause(350)
    await testTyping(p, '首次发送后换地址的计时', true)
    await p.wait('F.recorded.length===1')
    await p.wait('!document.querySelector(".send-button.stop")')
    await pause(650)
    await run(p, () => {
      const final = window.F.historyEl.firstElementChild.cloneNode(true)
      final.querySelectorAll('[data-gu-ui]').forEach((n) => n.remove())
      final.querySelector('user-query').dataset.messageId = 'server-uid'
      const answer = final.querySelector('model-response')
      answer.dataset.messageId = 'server-aid'
      answer.removeAttribute('data-timestamp')
      history.pushState({}, '', '/app/fresh-id')
      window.F.historyEl.replaceChildren()
      setTimeout(() => window.F.historyEl.append(final), 260)
    })
    await p.ready('(async()=> (await api("timings",{key:"chat:fresh-id"})).length===2)()')
    const records = await p.api('timings', { key: 'chat:fresh-id' })
    const a = records.find((t) => t.mid === 'a:server-aid'),
      q = records.find((t) => t.mid === 'u:server-uid')
    assert.ok(a.ms > 200 && a.ms < 5000 && Math.abs(a.at - q.at - a.ms) < 150)
    await p.ready('shadow("model-response + gu-turn-info").textContent.includes("本机")')
    await p.ready('shadow("gu-conversation-summary").textContent.includes("累计")')
    await p.js('F.route("unrelated-01",1,0)')
    await pause(450)
    assert.deepEqual(await p.api('timings', { key: 'chat:unrelated-01' }), [])
    assert.equal(await p.js('F.recorded.length'), 1)
    assert.deepEqual(await p.api('timings', { key: 'chat:fresh-id' }), [])
    assert.equal(await p.api('excerpt', { key: 'chat:fresh-id' }), null)
    await p.js('history.pushState({},"","/app/fresh-id");F.historyEl.replaceChildren()')
    await p.ready('(async()=> (await api("timings",{key:"chat:fresh-id"})).length===2)()')
    return { delayedUrl: true, replacedNodes: true, completedMs: a.ms, otherRouteClean: true }
  })
  group('mathQuote', async (b, p) => {
    await p.waitIndex()
    await run(p, () => {
      const box = document.querySelector('.markdown p')
      box.innerHTML =
        '验算 <span class="math-inline" data-math="f(n)=n^2"><span class="katex"><math><mi>f</mi><mn>2</mn></math><span>f(n)=</span><sup>2</sup></span></span>，结束。'
      const range = new Range()
      range.setStart(box.firstChild, 0)
      range.setEnd(box.querySelector('sup').firstChild, 1)
      const selection = getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    })
    await p.ready('!!q(".gu-selection:not([hidden])")')
    await p.click('引用')
    await p.wait('F.edit.innerText.includes("f(n)=n^2")')
    const txt = await p.js('F.edit.innerText.trim()')
    assert.equal(txt, '> 验算 $f(n)=n^2$')
    assert.equal(await p.js('F.recorded.length'), 0)
    return { completeFormula: true, occurrences: 1, oneLine: true }
  })
  group('nonChatRoutes', async (b, p) => {
    await p.waitIndex()
    await run(p, () => {
      const side = document.querySelector('side-navigation-content')
      side.insertAdjacentHTML(
        'afterbegin',
        '<div class="logo-container"><svg></svg>Gemini</div><div class="links"><a href="/library">库</a><a>学生</a><a>已安排</a><button aria-label="更多选项">更多</button></div><div class="notebooks-list"><a>新建笔记本</a><a href="/notebooks/view">所有笔记本</a></div>',
      )
    })
    await p.wait('!!document.querySelector("[data-gu-brand]")')
    await p.gu(shadow)
    for (const path of ['/notebooks/view', '/library', '/notebooks/view']) {
      await p.js('history.pushState({},"","' + path + '")')
      await p.wait(
        '!!document.querySelector("gu-ultimate") && !!document.querySelector("[data-gu-brand]") && !!document.querySelector("gu-sidebar") && !document.querySelector("gu-turn-info")',
      )
      assert.ok(await p.js('!!document.querySelector(".links a:nth-child(2)[data-gu-nav-hide]")'))
      await p.ready('!!q(".gu-handle:not([hidden])")')
      assert.equal(await p.js('document.querySelectorAll("gu-sidebar").length'), 1)
      assert.equal((await p.api('stats')).messages, 8)
    }
    await p.js('F.route("demo03",2,10)')
    await p.wait('!!document.querySelector("[data-message-id=user-demo03-0]+gu-turn-info")')
    assert.equal((await p.waitIndex(12)).messages, 12)
    return { notebooks: true, library: true, back: true, noCardIndex: true }
  })
  group('safeThoughts', async (b, p) => {
    await p.waitIndex()
    await p.gu(shadow)
    await run(p, () => {
      globalThis.shareHits = 0
      globalThis.menuHits = 0
      globalThis.actions = []
      const footer = document.querySelector('model-response .response-footer')
      const decoy = document.createElement('button')
      decoy.setAttribute('aria-haspopup', 'menu')
      decoy.setAttribute('aria-label', '分享')
      decoy.onclick = () => window.shareHits++
      footer.prepend(decoy)
    })
    await pause(850)
    const answer = 'model-response + gu-turn-info'
    assert.ok(!(await p.gu('shadow("' + answer + '")?.textContent.includes("思考步骤")')))
    await run(p, () => {
      const footer = document.querySelector('model-response .response-footer')
      const more = document.createElement('button')
      more.setAttribute('aria-label', '显示更多选项')
      more.onclick = () => {
        if (document.querySelector('#native-actions')) {
          window.shareHits++
          return
        }
        window.menuHits++
        const m = document.createElement('div')
        m.id = 'native-actions'
        m.setAttribute('role', 'menu')
        m.innerHTML =
          '<button aria-label="分享" role="menuitem"><span>显示思考步骤</span></button><button role="menuitem">分享和导出</button><button role="menuitem">朗读</button><button role="menuitem">创建新的分支对话</button>'
        more.setAttribute('aria-expanded', 'true')
        more.setAttribute('aria-controls', m.id)
        const end = () => {
          more.setAttribute('aria-expanded', 'false')
          m.remove()
        }
        m.onkeydown = (e) => {
          if (e.key === 'Escape') end()
        }
        for (const item of m.children)
          item.onclick = () => {
            if (item.textContent === '朗读') window.actions.push('listen')
            else window.shareHits++
            end()
          }
        document.body.append(m)
      }
      footer.append(more)
    })
    await p.ready('shadow("' + answer + '")?.textContent.includes("思考步骤")')
    await p.gu('click("思考步骤",shadow("' + answer + '"))')
    await p.wait('menuHits===1 && !document.querySelector("#native-actions")')
    await p.ready('!shadow("' + answer + '").textContent.includes("思考步骤")')
    assert.equal(await p.js('shareHits'), 0)
    await p.set({ page: { answerActions: ['branch', 'listen'] } })
    await p.ready('!!by("听回复",shadow("' + answer + '"))')
    await p.gu('click("创建分支对话",shadow("' + answer + '"))')
    await p.click('取消')
    assert.equal(await p.js('menuHits'), 1)
    await p.gu('click("听回复",shadow("' + answer + '"))')
    await p.wait('actions.length===1')
    assert.deepEqual(await p.js('[shareHits,menuHits,actions,F.recorded.length]'), [0, 2, ['listen'], 0])
    return {
      ambiguousShareIgnored: true,
      secondClickAvoided: true,
      unavailableRemoved: true,
      listenOnly: true,
      branchCancelled: true,
      shareHits: 0,
    }
  })
  group('editAndMerge', async (b, p) => {
    await p.waitIndex()
    await run(p, () => {
      const user = document.querySelector('user-query')
      user.insertAdjacentHTML(
        'beforeend',
        '<div style="display:flex;justify-content:end;height:35px"><button aria-label="复制提示">复制提示</button><button aria-label="修改">修改</button></div>',
      )
      user.querySelector('[aria-label=修改]').onclick = () => {
        globalThis.original = user.firstChild
        const input = document.createElement('textarea')
        input.setAttribute('aria-label', '为 Gemini 输入提示')
        input.value = '草稿不能覆盖历史'
        window.original.replaceWith(input)
        input.focus()
      }
    })
    await pressOn(p, '.query-text-line')
    await p.ready('!!q(".gu-tools:not([hidden])")')
    await p.wait('getComputedStyle(document.querySelector("[aria-label=复制提示]")).visibility==="hidden"')
    const fit = await p.gu(
      '(()=>{const r=q(".gu-tools").getBoundingClientRect(),e=document.querySelector("[aria-label=修改]").getBoundingClientRect();return {right:Math.round(r.right),edit:Math.round(e.left),overlap:r.right>e.left && r.top<e.bottom && r.bottom>e.top}})()',
    )
    assert.ok(!fit.overlap)
    await p.gu(shadow)
    await p.ready('shadow("gu-conversation-summary")?.textContent.includes("Token")')
    const before = await p.gu('shadow("gu-conversation-summary").querySelector(".totals").textContent')
    await p.js('document.querySelector("[aria-label=修改]").click()')
    await p.ready('q(".gu-tools").hidden')
    await p.wait(
      '!document.querySelector(".conversation-container:first-child user-query+gu-turn-info")?.getClientRects().length',
    )
    await pause(1700)
    assert.equal(
      await p.js('!!document.querySelector(".conversation-container:first-child user-query+gu-turn-info")'),
      false,
    )
    assert.ok(await p.js('document.querySelectorAll("user-query+gu-turn-info").length>0'))
    await p.js('F.edit.textContent="主输入草稿";document.querySelector("textarea").focus()')
    await key(p, 'Enter', 'Enter', 13)
    assert.equal((await p.api('usage')).totals[0], 0)
    assert.equal(await p.js('F.edit.textContent'), '主输入草稿')
    assert.equal(await p.gu('shadow("gu-conversation-summary").querySelector(".totals").textContent'), before)
    const record = await p.api('chat', { key: 'chat:demo01', full: true })
    assert.equal(record.messages.length, 8)
    assert.ok(!JSON.stringify(record.messages).includes('草稿不能覆盖历史'))
    await p.js('document.querySelector("textarea").replaceWith(original)')
    await p.wait('!!document.querySelector(".conversation-container:first-child user-query+gu-turn-info")')
    await p.set({ page: { mergeActions: false } })
    await pressOn(p, '.query-text-line')
    assert.equal(
      await p.js('getComputedStyle(document.querySelector("[aria-label=复制提示]")).visibility'),
      'visible',
    )
    return {
      editPreserved: true,
      composerIsolated: true,
      notIndexed: true,
      infoRestored: true,
      changeable: true,
      fit,
    }
  })
  group('oneSelection', async (b, p) => {
    await p.waitIndex()
    const select =
      '(()=>{const r=new Range();r.selectNodeContents(document.querySelector(".markdown p"));const s=getSelection();s.removeAllRanges();s.addRange(r)})()'
    await p.js(select)
    await p.ready('!!q(".gu-selection:not([hidden])")')
    await p.js(
      'document.body.insertAdjacentHTML("beforeend", \'<div class="cdk-overlay-pane"><button id="nativeQuote">问问 Gemini</button><button id="other">搜索</button></div>\')',
    )
    await p.wait('!nativeQuote.getClientRects().length')
    assert.ok(await p.js('other.getClientRects().length>0'))
    await p.click('引用')
    await p.wait('F.edit.textContent.includes("> ") && nativeQuote.getClientRects().length>0')
    await p.set({ page: { mergeActions: false } })
    await p.js(select)
    await p.ready('!!q(".gu-selection:not([hidden])")')
    assert.ok(await p.js('nativeQuote.getClientRects().length>0'))
    assert.equal(await p.js('F.recorded.length'), 0)
    return { lateTooltipHidden: true, otherUntouched: true, restored: true, quoted: true }
  })
  group('nativeMenus', async (b, p) => {
    await p.waitIndex()
    await p.gu(shadow)
    await run(p, () => {
      const side = document.querySelector('side-navigation-content')
      side.insertAdjacentHTML(
        'afterbegin',
        '<div class="links"><a>库</a><button aria-label="更多选项">更多</button></div>',
      )
      globalThis.navActions = []
      document.querySelector('.links button').onclick = () => {
        const overlay = document.createElement('div')
        overlay.setAttribute('role', 'menu')
        overlay.innerHTML = '<button>视频</button><button>自定义</button><button>实验室</button>'
        for (const el of overlay.children)
          el.onclick = () => {
            window.navActions.push(el.innerText)
            overlay.remove()
          }
        document.body.append(overlay)
      }
    })
    await p.set({
      page: { navExtras: ['labs', 'videos'], showMore: true, rail: ['stars', 'outline', 'model'] },
    })
    await p.ready('!!shadow("gu-nav-shortcuts") && qa(".gu-handle [data-rail]").length===3')
    assert.deepEqual(await p.gu('qa(".gu-handle [data-rail]").map(b=>b.dataset.rail)'), [
      'stars',
      'outline',
      'model',
    ])
    await p.gu('click("实验室",shadow("gu-nav-shortcuts"))')
    await p.wait('navActions.length===1')
    assert.deepEqual(await p.js('navActions'), ['实验室'])
    await run(p, () => {
      const layer = document.createElement('div')
      layer.className = 'cdk-overlay-pane'
      const m = document.createElement('div')
      m.setAttribute('role', 'menu')
      layer.append(m)
      for (const label of [
        '用量限额',
        '管理订阅',
        '升级到 Google AI Ultra',
        '主题',
        '键盘快捷键',
        '发送反馈',
        '位置',
        '未知功能',
        'Gemini 历史记录',
      ]) {
        const button = document.createElement('button')
        button.setAttribute('role', 'menuitem')
        button.textContent = label
        m.append(button)
      }
      document.body.append(layer)
      window.visibleMenu = () =>
        [...m.querySelectorAll('button')]
          .filter((n) => n.getClientRects().length > 0)
          .map((n) => n.textContent)
    })
    await p.wait('!!document.querySelector("gu-settings-toggle")')
    assert.deepEqual(await p.js('visibleMenu()'), [
      '用量限额',
      '主题',
      '键盘快捷键',
      '未知功能',
      'Gemini 历史记录',
    ])
    await p.gu('shadow("gu-settings-toggle").querySelector("button").click()')
    assert.equal(await p.js('visibleMenu().length'), 9)
    await p.gu('shadow("gu-settings-toggle").querySelector("button").click()')
    assert.equal(await p.js('visibleMenu().length'), 5)
    await p.set({ page: { settingsVisible: ['theme', 'feedback'] } })
    await p.wait('visibleMenu().includes("发送反馈") && !visibleMenu().includes("位置")')
    await p.set({ page: { compactSettings: false } })
    await p.wait('visibleMenu().length===9 && !document.querySelector("gu-settings-toggle")')
    await p.set({ enabled: false })
    await p.wait('!document.querySelector("gu-nav-shortcuts,[data-gu-secondary],[data-gu-nav-hide]")')
    return {
      navShortcut: true,
      railOrder: true,
      unknownVisible: true,
      usageVisible: true,
      collapsed: 5,
      expanded: 9,
      restored: true,
    }
  })
  group('accountSearch', async (b, p) => {
    await p.waitIndex()
    await run(p, () => {
      const side = document.querySelector('side-navigation-content')
      side.insertAdjacentHTML('afterbegin', '<button aria-label="搜索对话内容">搜索</button>')
      const search = side.firstElementChild
      window.handled = []
      search.onclick = () => {
        const d = document.createElement('div')
        d.setAttribute('role', 'dialog')
        d.innerHTML = '<input type="search" placeholder="搜索对话">'
        const field = d.firstChild
        field.oninput = () => {
          window.handled.push(field.value)
        }
        document.body.append(d)
      }
      window.F.edit.textContent = '不能覆盖的草稿'
    })
    await p.open('搜索')
    await p.gu('setField(q(".gp-query input"),"只交给搜索")')
    await pause(320)
    assert.deepEqual(await p.js('handled'), [])
    await p.click('搜索 Gemini 账号')
    await p.wait('handled.length===1')
    assert.deepEqual(await p.js('[handled,F.edit.textContent,F.recorded.length]'), [
      ['只交给搜索'],
      '不能覆盖的草稿',
      0,
    ])
    await p.ready('!q(".gu-panel:not([hidden])")')
    await p.js(
      'document.querySelector("[role=dialog]").remove();document.querySelector("side-navigation-content>button").addEventListener("click",()=>{document.querySelector("input[type=search]").value="只交给搜索"})',
    )
    await p.open('搜索')
    await p.gu('setField(q(".gp-query input"),"第二次关键词")')
    await p.click('搜索 Gemini 账号')
    await p.wait('handled.length===2')
    await p.ready('!q(".gu-panel:not([hidden])")')
    assert.equal(await p.js('document.querySelector("input[type=search]").value'), '第二次关键词')
    await p.js(
      'document.querySelector("[role=dialog]").remove();const dead=document.querySelector("side-navigation-content>button");dead.replaceWith(dead.cloneNode(true))',
    )
    await p.open('搜索')
    await p.click('搜索 Gemini 账号')
    await p.ready('q(".notice").textContent.includes("未识别")')
    assert.equal(await p.js('F.edit.textContent'), '不能覆盖的草稿')
    assert.deepEqual(await p.js('handled'), ['只交给搜索', '第二次关键词'])
    return {
      localByDefault: true,
      explicitNativeSearch: true,
      repeat: true,
      composerUnchanged: true,
      missingFieldSafe: true,
      sent: 0,
    }
  })
  group('titleScan', async (b, p) => {
    const initial = await p.waitIndex()
    const count = await run(p, () => {
      const list = document.querySelector('conversations-list')
      list.style.cssText = 'height:128px;overflow:auto'
      const parent = list.querySelector('nav')
      for (const a of parent.children) a.style.cssText = 'display:block;height:34px'
      list.scrollTop = 48
      globalThis.added = 0
      list.addEventListener('scroll', () => {
        if (list.scrollTop + list.clientHeight < list.scrollHeight - 3 || window.added >= 3) return
        window.added++
        const link = document.createElement('a')
        link.href = '/app/history' + window.added
        link.textContent = '更早的标题 ' + window.added
        link.style.cssText = 'display:block;height:110px'
        parent.append(link)
      })
      return list.scrollTop
    })
    assert.equal(count, 48)
    await p.open('搜索')
    await p.click('补齐标题')
    await p.ready('q(".gp-account-report").textContent.includes("读取结束")', 20000)
    const stats = await p.api('stats')
    assert.equal(stats.total, initial.total + 3)
    assert.equal(stats.messages, initial.messages)
    assert.equal(await p.js('document.querySelector("conversations-list").scrollTop'), 48)
    await p.gu('setField(q(".gp-query input"),"更早的标题")')
    await p.ready('qa("[data-chat]").length===3')
    await p.click('补齐标题')
    await p.click('停止读取标题')
    await p.ready('q(".gp-account-report").textContent.includes("已停止")')
    assert.equal((await p.api('stats')).total, stats.total)
    return { additional: 3, restored: 48, noBodyFetch: true, stop: true, duplicates: 0 }
  })
}
