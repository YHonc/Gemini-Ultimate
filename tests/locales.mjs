import { withEdge, pause, record } from './edge.mjs'
import { startPage, activate } from './lab.mjs'
import { extensionPage, attached } from './fixture.mjs'
import assert from 'node:assert/strict'
const data = { time: new Date().toISOString(), locales: [] }
await withEdge({ extensions: ['dist'] }, async (b) => {
  data.edge = b.version.product
  const p = await startPage(b, 211, { count: 6 })
  await p.waitIndex(12)
  await p.api('edit', { kind: 'folder', item: { name: '新建文件夹' } })
  const opt = await extensionPage(b, 'settings.html')
  await opt.wait('!!document.querySelector("main select")')
  const modes = [
    ['en', 'General', 'Workspace', 'Folders'],
    ['zh-TW', '常用設定', '工作臺', '資料夾'],
    ['zh-CN', '常用设置', '工作台', '文件夹'],
  ]
  for (const [lang, title, heading, folder] of modes) {
    await activate(opt)
    await opt.js('location.hash="general"')
    await pause(180)
    await opt.js(
      '(()=>{const s=[...document.querySelectorAll("main select")].find(x=>x.querySelector("option[value=en]"));s.value="' +
        lang +
        '";s.dispatchEvent(new Event("change"));return true})()',
    )
    await opt.wait(
      'document.documentElement.lang==="' +
        lang +
        '"&&document.querySelector("main h1").innerText==="' +
        title +
        '"',
    )
    const item = { lang, title, sections: [], sizes: [] }
    for (const size of [1280, 390]) {
      await opt.resize(size, 840)
      for (const tab of ['general', 'theme', 'panel', 'reading', 'quota', 'selection', 'keys', 'data']) {
        await opt.js('location.hash="' + tab + '"')
        await pause(100)
        const state = await opt.js(
          '({text:document.querySelector("main h1").textContent,overflow:document.documentElement.scrollWidth-innerWidth,untranslated:document.querySelector("main").innerText.match(/[\\u3400-\\u9fff]{2,}/g)?.slice(0,12)||[]})',
        )
        item.sizes.push({ size, tab, ...state })
        if (size === 1280) item.sections.push(state.text)
        if (['general', 'theme'].includes(tab))
          await opt.shot('locale-' + lang + '-' + tab + '-' + size + '.png')
      }
    }
    await activate(p)
    await p.ready('document.querySelector("gu-ultimate")?.lang==="' + lang + '"')
    await p.gu('q(".gu-handle button").click()')
    await p.ready('!!q(".gp-title")')
    item.title = await p.gu('q(".gp-title").innerText')
    item.buttons = await p.gu('qa(".gp-tabs button").map(x=>x.innerText)')
    assert.equal(item.title, heading)
    assert.ok(item.buttons.includes(folder))
    await p.ready('qa("[data-widget=outline] .row").length>=1 || !!q("[data-widget=outline] button")')
    await p.ready('!!q("[data-widget=search] button")')
    await pause(160)
    item.translated = await p.gu('q(".gu-panel").innerText.slice(0,290)')
    await p.shot('workspace-' + lang + '.png')
    await p.gu('q("[data-page=library]").click()')
    await p.ready('qa(".gp-tree [data-folder]").length>=3')
    const actualUserTitle = await p.gu(
      'qa(".gp-tree [data-folder]").at(-1).querySelector(".main span").textContent',
    )
    assert.equal(actualUserTitle, '新建文件夹', 'user text must not be translated')
    await p.gu('q(".gp-top button:last-child").click()')
    await p.api('preview', { scope: 'selected', ids: ['chat:demo01'], title: '原文测试' })
    const v = await attached(b, 'preview.html')
    await v.wait('!!document.querySelector("article")')
    item.preview = await v.js(
      '({title:document.querySelector(".identity").innerText,body:document.querySelector(".body").textContent.slice(0,40),lang:document.documentElement.lang,errors:!!document.querySelector(".error-banner:not([hidden])")})',
    )
    assert.equal(item.preview.lang, lang)
    assert.ok(item.preview.body.includes('怎样建立适合长期使用的阅读笔记'))
    assert.equal(item.preview.errors, false)
    const rule = lang === 'en' ? '{index}-{title}' : lang === 'zh-TW' ? '{序號}-{標題}' : '{序号}-{标题}'
    const previewName = await v.js(
      '(()=>{const n=document.querySelector(".controls input:not([type=checkbox])");n.value=' +
        JSON.stringify(rule) +
        ';n.dispatchEvent(new Event("change"));return document.title})()',
    )
    assert.equal(previewName, '001-原文测试')
    item.fileName = previewName
    await v.dispose()
    data.locales.push(item)
    await record('languages.json', data)
    console.log(
      lang,
      item.title,
      item.buttons,
      item.sections,
      item.sizes.filter((x) => x.overflow > 1 || (lang === 'en' && x.untranslated.length > 1)),
      item.preview,
    )
  }
  data.errors = [...p.errors, ...opt.errors]
  data.logs = p.logs
  await record('languages.json', data)
  assert.deepEqual(data.errors, [])
  assert.deepEqual(data.logs, [])
  assert.ok(data.locales.every((x) => x.sizes.every((v) => v.overflow < 2)))
})
