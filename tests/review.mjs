import { withEdge, pause } from './edge.mjs'
import { testPage, extensionPage, attached } from './fixture.mjs'
await withEdge({ extensions: ['dist'] }, async (b) => {
  const p = await testPage(b, { count: 6 })
  p.on('Runtime.consoleAPICalled', (e) => {
    if (['error', 'warning'].includes(e.type))
      console.log(
        'log',
        e.args.map((v) => v.value),
      )
  })
  try {
    await p.ready('!!q(".gu-handle")')
    await pause(1500)
    await p.shot('fixture.png')
    console.log(
      'surface',
      await p.gu(
        '({ui:U().textContent.slice(0,120),left:L()?.textContent.slice(0,100),tags:document.querySelectorAll("[data-gu-cv]").length})',
      ),
    )
    await p.open()
    await p.ready('!!q("[data-widget=outline]")')
    await pause(400)
    console.log('dashboard', await p.gu('q(".gu-panel").innerText.slice(0,350)'))
    await p.shot('dashboard.png')
    await p.open('搜索')
    await pause(450)
    await p.shot('search.png')
    await p.open('文件夹')
    await pause(350)
    await p.shot('library.png')
    await p.open('模型与额度')
    await pause(450)
    await p.shot('model.png')
    await p.open('导出')
    await p.click('导出当前对话')
    const ex = await attached(b, 'preview.html')
    await ex.wait('!!document.querySelector(".paper article")')
    console.log('preview', await ex.js('document.body.innerText.slice(0,270)'), ex.errors)
    await ex.shot('preview.png')
  } catch (e) {
    console.log('ui failed', e.message, await p.gu('U()?.textContent.slice(0,400)').catch(() => ''))
    await p.shot('failed.png')
  }
  console.log('errors', p.errors)
  const opt = await extensionPage(b)
  await opt.wait('document.querySelectorAll("main section").length>0')
  await opt.shot('settings.png')
  await opt.js('location.hash="theme"')
  await pause(300)
  await opt.shot('theme.png')
  await opt.resize(375, 780)
  await pause(270)
  await opt.shot('theme-mobile.png')
  console.log('options errors', opt.errors)
})
