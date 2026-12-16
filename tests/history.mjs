// Scale lab: all generated data is written to this test's fresh extension profile, then removed with it.
import { startPage } from './lab.mjs'
import { record, withEdge, output, pause } from './edge.mjs'
import { attached } from './fixture.mjs'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { crc32 } from '../src/shared/binary.js'
import assert from 'node:assert/strict'
const titles = +(process.env.GU_TITLES || 10000),
  bodies = +(process.env.GU_BODIES || 2500)
const rounds = +(process.env.GU_REPS || 3)
const out = await withEdge({ extensions: ['dist'] }, async (b) => {
  const page = await startPage(b, 101)
  const start = Date.now()
  await page.waitIndex()
  const meta = {
    time: new Date().toISOString(),
    sha256: createHash('sha256')
      .update(await readFile(join(process.env.GU_DIST || 'dist', 'worker.js')))
      .digest('hex'),
    edge: b.version.product,
    generatedTitles: titles,
    generatedBodies: bodies,
    stats: [],
    elapsed: {},
    queries: [],
  }
  const begin = Date.now()
  for (let offset = 0; offset < titles; offset += 250) {
    const n = Math.min(250, titles - offset)
    const value = await page.gu(
      '(async()=>{const refs=Array.from({length:' +
        n +
        '},(_,i)=>{const k=' +
        offset +
        '+i;return {id:"chat:history"+k,path:"/app/history"+k,title:"资料 "+String(k).padStart(5,"0")+" · "+["计算机网络","操作系统","数据结构","高等数学","经济学"][k%5]+" 第"+(k%70+1)+"章 课堂笔记",authoritative:true,originOrder:k}});return api("catalog",{refs})})()',
    )
    assert.equal(value, n)
  }
  meta.elapsed.titleImportMs = Date.now() - begin
  meta.stats.push(await page.api('stats'))
  const second = Date.now()
  const populate = async (lo, n) => {
    const chats = [],
      bodies = []
    for (let i = lo; i < lo + n; i++) {
      const c = {
        id: 'chat:history' + i,
        path: '/app/history' + i,
        title:
          '资料 ' +
          String(i).padStart(5, '0') +
          ' · ' +
          ['计算机网络', '操作系统', '数据结构', '高等数学', '经济学'][i % 5] +
          ' 第' +
          ((i % 70) + 1) +
          '章 课堂笔记',
        tags: [i % 2 ? '重点' : '预习'],
        star: i % 7 === 0,
        order: ['u:a', 'a:b'],
      }
      chats.push(c)
      const question = '第 ' + i + ' 组：梳理已学习的概念，给出例题与解答。'
      const answer =
        '课程编号 item-' +
        (100000 + i) +
        '。' +
        [
          'TCP 三次握手的报文次序和连接状态',
          '进程调度，时间片轮转与死锁预防',
          '平衡二叉树 AVL 的插入、旋转和复杂度',
          '微积分与级数收敛性，泰勒公式的应用',
          '市场均衡与价格弹性',
        ][i % 5] +
        '。该记录只用于检索性能测试。' +
        (i === 125 ? ' 指定稀有词 碧螺春 navigation' : '')
      for (const [j, content] of [question, answer].entries())
        bodies.push({
          chat: c.id,
          mid: j ? 'a:b' : 'u:a',
          role: j ? 'assistant' : 'user',
          model: j ? '测试样本' : '',
          md: content,
          plain: content,
          html: '<p>' + content + '</p>',
          kinds: j && i % 6 === 0 ? ['code'] : [],
        })
    }
    return api('restore', {
      data: { type: 'GeminiUltimate.library', version: 2, full: true, space: { folders: [] }, chats, bodies },
    })
  }
  for (let offset = 0; offset < bodies; offset += 100) {
    const n = Math.min(100, bodies - offset)
    const result = await page.gu('(' + String(populate) + ')(' + offset + ',' + n + ')')
    assert.equal(result.bodies, n * 2)
  }
  meta.elapsed.bodyImportMs = Date.now() - second
  meta.stats.push(await page.api('stats'))
  const benchmark = [
    { q: '碧螺春', expected: bodies > 125 ? 1 : 0 },
    { q: '资料 00037', expected: 1, mode: 'exact' },
    { q: '平衡二叉树 复杂度', expected: Math.floor((bodies + 2) / 5) },
    { q: 'navigtion', mode: 'fuzzy', expected: bodies > 125 ? 1 : 0 },
    { q: 'item-100111', expected: bodies > 111 ? 1 : 0 },
    { q: '操作系统', expected: Math.floor((titles + 3) / 5) },
    { q: '笔记', expected: titles + 1 },
    { q: '', filters: { model: '测试样本', star: true }, expected: Math.ceil(bodies / 7) },
    { q: '', filters: { area: 'title' }, expected: titles + 9 },
    { q: '二叉树', filters: { tag: '重点' }, expected: Math.floor((bodies + 2) / 10) },
  ]
  for (const { expected, ...params } of benchmark) {
    const times = [],
      elapsed = []
    let answer
    for (let rep = 0; rep < rounds; rep++) {
      const begin = performance.now()
      answer = await page.api('search', { params: { ...params, limit: 36 } })
      elapsed.push(Math.round((performance.now() - begin) * 10) / 10)
      times.push(answer.ms)
    }
    const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
    const row = {
      params,
      total: answer.total,
      expected,
      pass: answer.total === expected,
      inspected: answer.inspected,
      limited: answer.limited,
      workerMs: times,
      roundtripMs: elapsed,
      medianWorkerMs: median(times),
      medianRoundtripMs: median(elapsed),
    }
    meta.queries.push(row)
    console.log(
      params.q || JSON.stringify(params.filters),
      row.total,
      row.expected,
      row.medianWorkerMs,
      row.medianRoundtripMs,
      row.inspected,
    )
    await record(process.env.GU_HISTORY_REPORT || 'history-scale.json', meta)
  }
  meta.elapsed.totalMs = Date.now() - start
  if (process.env.GU_EXPORT_SCALE) {
    const downloadPath = join(output, 'scale-' + Date.now())
    await mkdir(downloadPath, { recursive: true })
    await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath })
    await page.set({ exportPrefs: { format: 'md', name: 'scale-{序号}', bundle: true } })
    const since = Date.now()
    await page.api('preview', { scope: 'all', title: '批量导出检验' })
    const preview = await attached(b, 'preview.html')
    await preview.wait('document.querySelector("main article")!==null', { timeout: 160000, step: 125 })
    const previewMs = Date.now() - since
    const status = await preview.js('document.querySelector(".summary").textContent')
    assert.equal(status, bodies + 1 + ' 个对话 · ' + (bodies * 2 + 8) + ' 条消息')
    const missing = titles - bodies + 8
    assert.ok(
      await preview.js('document.querySelector(".notes").textContent.includes("' + missing + ' 个对话")'),
    )
    await preview.call('HeapProfiler.collectGarbage')
    const heapMiB = Math.round(((await preview.call('Runtime.getHeapUsage')).usedSize / 1048576) * 100) / 100
    const nodes = await preview.js('document.querySelectorAll("*").length')
    console.log('Batch preview', previewMs, heapMiB, nodes, status)
    await preview.js(
      '(()=>{const s=document.querySelector("main select,main input.jump-to");if(s.tagName==="SELECT")s.selectedIndex=s.options.length-1;else s.value=s.max;s.dispatchEvent(new Event("change"));return true})()',
    )
    await preview.wait('document.querySelector("main article h1")?.textContent.includes("资料")')
    await preview.js('document.getElementById("download-file").click()')
    await preview.wait('document.querySelector("dialog[open] form")!==null')
    const clicked = Date.now()
    await preview.js('document.querySelector("dialog form").requestSubmit()')
    const file = join(downloadPath, 'scale-001.zip')
    for (let i = 0; i < 1200; i++) {
      if ((await stat(file).catch(() => null))?.size) break
      const warning = await preview.js('document.querySelector(".error-banner:not([hidden])")?.textContent')
      if (warning) throw Error(warning)
      await pause(100)
    }
    const data = await readFile(file)
    const downloadMs = Date.now() - clicked
    const entries = data.readUInt16LE(data.length - 12)
    assert.equal(entries, bodies + 1)
    const ids = new Set(),
      names = new Set()
    let offset = 0
    for (let i = 0; i < entries; i++) {
      assert.equal(data.readUInt32LE(offset), 0x04034b50)
      const nameLen = data.readUInt16LE(offset + 26),
        size = data.readUInt32LE(offset + 18)
      const from = offset + 30 + nameLen + data.readUInt16LE(offset + 28)
      const contents = data.subarray(from, from + size)
      assert.equal(crc32(contents), data.readUInt32LE(offset + 14))
      names.add(data.toString('utf8', offset + 30, offset + 30 + nameLen))
      const id = contents.toString().match(/item-(\d{6})/)?.[1]
      if (id) ids.add(Number(id))
      offset = from + size
    }
    assert.equal(names.size, entries)
    assert.equal(ids.size, bodies)
    for (let i = 0; i < bodies; i++) assert.ok(ids.has(100000 + i))
    assert.deepEqual(preview.errors, [])
    meta.bulk = {
      previewMs,
      heapMiB,
      nodes,
      missing,
      entries,
      downloadMs,
      bytes: data.length,
      verifiedIDs: ids.size,
    }
    console.log('Checked ZIP', meta.bulk)
    await preview.dispose()
  }
  meta.external = page.external
  meta.errors = page.errors
  return meta
})
await record(process.env.GU_HISTORY_REPORT || 'history-scale.json', out)
console.log('Elapsed', out.elapsed)
assert.deepEqual(out.external, [])
assert.deepEqual(out.errors, [])
assert.ok(out.queries.every((q) => q.pass))
