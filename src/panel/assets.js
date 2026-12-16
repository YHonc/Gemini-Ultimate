import { el, btn, ib, icon, flex, modal, help } from '../shared/ui.js'
import { fileName, download, httpURL, clean } from '../shared/util.js'
import { codeSuffix } from '../shared/format.js'
import { zip } from '../shared/binary.js'
import { blank, chips, queryBox } from './bits.js'

const names = { all: '全部', code: '代码', table: '表格', math: '公式', image: '图片' }
const icons = { code: 'code', table: 'table', math: 'sigma', image: 'layers' }
const formulas = '[data-math],[data-latex],.math-inline,.math-block,.katex-display,.katex,math,mjx-container'
const selectors = 'pre,table,img,' + formulas
function supportedImage(n) {
  return (
    !n.closest('button,mat-icon,gem-icon,.avatar,[data-gu-ui],[aria-hidden="true"]') &&
    !!(n.currentSrc || n.getAttribute('src'))
  )
}
function inventory(ctx, reader) {
  const result = []
  for (const row of ctx.rows) {
    if (!row.body.isConnected) continue
    const candidates = row.body.querySelectorAll(selectors)
    for (const n of candidates) {
      // A table can contain distinct equations, code and images. Only suppress nested
      // render layers of the same formula and content that belongs to a code sample.
      if (n.closest('[data-gu-ui]') || n.parentElement?.closest('pre')) continue
      if (n.matches(formulas) && n.parentElement?.closest(formulas)) continue
      if (n.localName === 'img' && n.closest(formulas)) continue
      let kind = 'math',
        label = '',
        details = ''
      if (n.localName === 'img') {
        if (!supportedImage(n)) continue
        kind = 'image'
        label = clean(n.alt, 110) || '对话图片'
        details = n.naturalWidth ? n.naturalWidth + ' × ' + n.naturalHeight : '等待图片加载'
      } else if (n.localName === 'table') {
        kind = 'table'
        label =
          clean(
            n.caption?.textContent ||
              [...(n.rows[0]?.cells || [])].map((c) => clean(c.textContent, 24)).join(' · '),
            100,
          ) || '表格'
        details = n.rows.length + ' 行'
      } else if (n.localName === 'pre') {
        kind = 'code'
        const info = reader.readCode(n)
        label = clean(info.code.split('\n', 1)[0], 100) || info.lang
        details =
          info.lang + ' · ' + (info.code.split('\n').length - Number(info.code.endsWith('\n'))) + ' 行'
      } else {
        label =
          clean(
            n.dataset.math ||
              n.dataset.latex ||
              n.querySelector('annotation[encoding="application/x-tex"]')?.textContent ||
              n.textContent,
            100,
          ) || '数学公式'
        details = n.matches('.math-block,.katex-display,[display=block]') ? '独立公式' : '行内公式'
      }
      result.push({ row, kind, label, details, node: n, index: result.length + 1 })
    }
  }
  return result
}
function canvasOf(img, maxWidth, maxHeight) {
  if (!img.complete || !img.naturalWidth || !img.isConnected) return null
  const scale = Math.min(1, maxWidth / img.naturalWidth, maxHeight / img.naturalHeight)
  const canvas = el('canvas', {
    width: Math.max(1, Math.round(img.naturalWidth * scale)),
    height: Math.max(1, Math.round(img.naturalHeight * scale)),
  })
  try {
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } catch {
    return null
  }
}
function viewImage(ctx, item) {
  const image = canvasOf(item.node, 1600, 1200)
  if (!image) throw Error('此图片尚未加载，请先跳到原文')
  const link = httpURL(item.node.currentSrc || item.node.src)
  modal(
    ctx.rootUI,
    item.label,
    el('div', 'gp-image-preview', image),
    (close) => [
      link && el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', class: 'btn' }, '打开原图'),
      flex(),
      btn(
        '定位到原文',
        () => {
          close()
          ctx.jump(item.row, item.node)
        },
        { icon: 'arrow', cls: 'secondary' },
      ),
    ],
    null,
    'gp-image-dialog',
  )
}
async function pngData(img) {
  if (img.naturalWidth * img.naturalHeight > 12000000) throw Error('原图超过本机转换上限，请从原对话下载')
  const canvas = canvasOf(img, img.naturalWidth, img.naturalHeight)
  if (!canvas) throw Error('图片尚未加载，请先跳到原文')
  try {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw Error()
    return new Uint8Array(await blob.arrayBuffer())
  } catch {
    throw Error('网站限制了图片像素读取，请改用 Gemini 的原图下载')
  } finally {
    canvas.width = canvas.height = 1
  }
}
function assetValue(reader, item) {
  const n = item.node
  if (!n.isConnected) throw Error('对话已变化，请重新打开素材')
  if (item.kind === 'code') {
    const { code, lang } = reader.readCode(n)
    return { suffix: codeSuffix(lang), data: code }
  }
  if (item.kind === 'table') return { suffix: 'csv', data: '\ufeff' + reader.tableFormat(n, 'csv').text }
  if (item.kind === 'math') {
    const info = reader.mathInfo(n)
    if (!info.tex && !info.mathml) throw Error('公式没有可读取的源码')
    return { suffix: info.tex ? 'tex' : 'mml', data: info.tex || info.mathml }
  }
  return { suffix: 'png', data: pngData(n) }
}
export async function assetsWidget({ ctx, life, box, mini, state }) {
  const reader = await ctx.capture()
  if (!life.active) return
  const saved = (state.assets ??= { kind: 'all', query: '' })
  let all = [],
    matched = [],
    limit = mini ? 4 : 36
  const tabs = el('div', ''),
    list = el('div', 'gp-list'),
    actions = el('div', 'gp-result-head')
  const more = btn(
    '显示更多',
    () => {
      limit += 48
      paint()
    },
    { icon: 'down', cls: 'small' },
  )
  const search = queryBox(
    '查找代码、表头或公式',
    (value) => {
      saved.query = value
      limit = 36
      paint()
    },
    null,
    saved.query,
  )
  const pack = btn('打包', () => ctx.task(archive), { cls: 'small soft', icon: 'download' })
  function descriptor(item, suffix) {
    return (
      String(item.index).padStart(3, '0') + '-' + names[item.kind] + '-消息' + (item.row.n + 1) + '.' + suffix
    )
  }
  async function downloadOne(item) {
    const { data, suffix } = assetValue(reader, item)
    download(
      descriptor(item, suffix),
      await data,
      item.kind === 'image' ? 'image/png' : 'text/plain;charset=utf-8',
    )
  }
  async function archive() {
    const files = [],
      omitted = []
    const group = [...matched]
    pack.disabled = true
    let bytes = 0
    try {
      for (const [index, item] of group.entries()) {
        if (!life.active) return
        try {
          const { data, suffix } = assetValue(reader, item)
          const content = await data
          files.push([descriptor(item, suffix), content])
          bytes += typeof content === 'string' ? new TextEncoder().encode(content).length : content.byteLength
        } catch (e) {
          omitted.push('第 ' + item.index + ' 项 · ' + e.message)
        }
        if (bytes > 140 * 1024 * 1024) throw Error('素材合计较大，请按类型或关键词分批保存')
        if (index % 32 === 31) await new Promise((r) => setTimeout(r, 0))
      }
      if (!files.length) throw Error(omitted[0] || '没有可保存的素材')
      if (omitted.length) files.push(['未收录.txt', omitted.join('\r\n')])
      download(fileName(ctx.title) + '-素材.zip', zip(files), 'application/zip')
      ctx.toast(
        '已打包 ' +
          (group.length - omitted.length) +
          ' 项' +
          (omitted.length ? '，' + omitted.length + ' 项不可读取，详见清单' : ''),
      )
    } finally {
      pack.disabled = false
    }
  }
  async function copyItem(item) {
    if (item.kind === 'table') await reader.copy(reader.tableFormat(item.node, 'rich'))
    else {
      const { data } = assetValue(reader, item)
      await reader.copy({ text: await data })
    }
    ctx.toast('已复制' + names[item.kind])
  }
  function entry(item) {
    const jump = () => {
      ctx.jump(item.row, item.node)
      if (innerWidth < 850) ctx.closePanel()
    }
    const thumb = item.kind === 'image' ? canvasOf(item.node, 40, 40) : null
    const badgeEl = thumb || icon(icons[item.kind], 16)
    const main = el(
      'button',
      { class: 'main', type: 'button', title: item.label, onclick: jump },
      badgeEl,
      el(
        'span',
        'stack flex',
        el('span', 'title cut', item.label),
        el('span', 'meta cut', '第 ' + (item.row.n + 1) + ' 条 · ' + item.details),
      ),
    )
    const action =
      item.kind === 'image'
        ? ib('eye', '预览图片', () => ctx.task(() => viewImage(ctx, item)), 'small')
        : ib('copy', '复制' + names[item.kind], () => ctx.task(() => copyItem(item)), 'small')
    return el(
      'div',
      { class: 'row', data: { asset: item.kind } },
      main,
      action,
      ib('download', '下载' + names[item.kind], () => ctx.task(() => downloadOne(item)), 'small'),
    )
  }
  function paint() {
    if (!life.active) return
    tabs.replaceChildren(
      chips(names, saved.kind, (key) => {
        saved.kind = key
        limit = mini ? 4 : 36
        paint()
      }),
    )
    const query = mini ? '' : saved.query.toLowerCase().trim()
    matched = all.filter(
      (m) =>
        (saved.kind === 'all' || saved.kind === m.kind) &&
        (!query ||
          (m.label + ' ' + m.details).toLowerCase().includes(query) ||
          (m.kind === 'code' && m.node.textContent.toLowerCase().includes(query))),
    )
    actions.replaceChildren(el('span', '', matched.length + ' 项'), flex())
    if (!mini && matched.length)
      actions.append(help('只处理本页已加载的素材。图片仅在浏览器允许读取时本地转成 PNG，不另行请求。'), pack)
    list.replaceChildren(...matched.slice(0, limit).map(entry))
    if (!matched.length)
      list.append(blank('layers', query ? '没有匹配的素材' : '未发现此类素材', null, null, true))
    more.hidden = mini || limit >= matched.length
  }
  const rebuild = () => {
    all = inventory(ctx, reader)
    paint()
  }
  box.append(tabs, ...(mini ? [] : [search.box]), actions, list, more)
  const schedule = life.debounce(rebuild, 300)
  ctx.listen(life, 'settled', schedule)
  ctx.listen(life, 'rows', schedule)
  rebuild()
}
