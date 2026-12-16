// Test small browser windows without using an account, editor or native site.
import { withEdge, pause, record, buildHashes } from './edge.mjs'
import { startPage } from './lab.mjs'
import assert from 'node:assert/strict'
const report = { time: new Date().toISOString(), build: await buildHashes(), widths: [] }
await withEdge({ extensions: ['dist'], flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
  report.browser = b.version.product
  const p = await startPage(b, 900)
  await p.waitIndex()
  await p.js(
    'document.body.insertAdjacentHTML("beforeend",`<top-bar-actions style="position:fixed;right:18px;top:8px;display:flex"><button aria-label="分享对话内容">分享</button><button aria-label="打开对话操作菜单。">⋮</button></top-bar-actions>`)',
  )
  await p.wait('!!document.querySelector("gu-header-tools")')
  for (const [w, h] of [
    [1440, 920],
    [768, 720],
    [390, 844],
    [360, 640],
  ]) {
    await p.resize(w, h)
    const measurement = { width: w, height: h, tabs: [] }
    await pause(300)
    await p.gu(
      'click("页面显示",chrome.dom.openOrClosedShadowRoot(document.querySelector("gu-header-tools")))',
    )
    await p.ready('!!q("dialog[open]")')
    for (const tab of ['右上角', '左侧导航', '设置菜单', '快捷工具']) {
      await p.gu('click("' + tab + '",q("dialog"))')
      await pause(100)
      const data = await p.gu(
        '(()=>{const box=q("dialog[open]"),s=q(".modal-body",box),b=by("保存显示",box),r=b.getBoundingClientRect(),d=box.getBoundingClientRect();return [s.scrollWidth-s.clientWidth,Math.round(d.left),Math.round(innerWidth-d.right),r.top>0 && r.bottom<=innerHeight+1]})()',
      )
      console.log('settings', w, tab, data)
      measurement.tabs.push({
        name: tab,
        overflow: data[0],
        left: data[1],
        right: data[2],
        saveVisible: data[3],
      })
      assert.ok(data[0] <= 1 && data[1] >= 0 && data[2] >= 0 && data[3])
    }
    await p.click('取消')
    await p.open('模型与额度')
    await p.click('模型偏好设置')
    await p.ready('!!q("dialog [name=favorite]")')
    await p.gu('q(".gp-extra-models").open=true')
    const size = await p.gu(
      '(()=>{const dialog=q("dialog[open]"),body=q(".modal-body",dialog),control=q("select[name=lock]",dialog);return [body.scrollWidth-body.clientWidth,control.offsetWidth]})()',
    )
    console.log('model', w, size)
    assert.ok(size[0] <= 1 && size[1] > 80)
    measurement.model = { overflow: size[0], width: size[1] }
    report.widths.push(measurement)
    await p.click('取消')
    await p.click('收起工作台')
  }
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.logs, [])
  assert.deepEqual(p.external, [])
  await record('responsive.json', report)
})
