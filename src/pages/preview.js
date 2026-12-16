import base from '../shared/base.css'
import css from './preview.css'
import {
  el,
  btn,
  ib,
  icon,
  sheet,
  notice,
  select,
  line,
  flex,
  hint,
  label,
  toggle,
  help,
  badge,
  confirmDialog,
} from '../shared/ui.js'
import { rpc, download, fmtSize } from '../shared/util.js'
import { normalizeExport } from '../shared/config.js'
import { useLanguage } from '../shared/locale.js'
import {
  mergeLoaded,
  prepareChat,
  renderChat,
  buildFile,
  paper,
  labels,
  targetName,
} from '../export/formats.js'

sheet(document, base + '\n' + paper + '\n' + css)
const toolbar = el('header', 'topbar')
const documentView = el('main', 'document-view')
const controls = el('aside', 'controls')
const area = el('div', 'preview-shell', documentView, controls)
const alert = el('div', { class: 'error-banner', role: 'alert', hidden: true })
const stage = el('div', { class: 'print-stage paper', hidden: true })
const progress = el('div', { role: 'status', class: 'progress' }, '正在读取本机快照…')
document.body.append(toolbar, alert, area, progress, stage)
area.hidden = true
const toast = notice(document.body)
const token = location.hash.slice(1)
let opts,
  job,
  folders,
  source = [],
  directory = null,
  activeChat = null,
  cancelled = false,
  missing = [],
  prepared = [],
  current = 0,
  working = false,
  timer,
  rerender = 0
const reason = (note) => {
  alert.hidden = !note
  alert.textContent = note
}
const build = () =>
  directory
    ? directory.filter((c) => opts.includeUser || c.answers)
    : source.map((c) => prepareChat(c, opts, folders)).filter((c) => c.messages.length)
const loadBatch = async (items) => {
  const docs = await rpc('jobChat', { token, items: items.map(({ id, rev }) => ({ id, rev })) })
  if (!docs.length || docs.some((c, i) => c.id !== items[i]?.id || c.messages.length !== items[i].count))
    throw Error('本机对话已变化，请重新打开导出预览')
  return docs
}
async function* exportItems() {
  if (!directory) {
    yield* prepared
    return
  }
  for (let i = 0; i < prepared.length;) {
    if (cancelled) throw Error('已取消导出')
    const docs = await loadBatch(prepared.slice(i, i + 48))
    for (const c of docs) {
      if (cancelled) throw Error('已取消导出')
      const chat = prepareChat(c, opts, folders)
      if (!chat.messages.length) throw Error('本机对话已变化，请重新打开导出预览')
      yield chat
      i++
    }
    document.getElementById('download-file').textContent = i + ' / ' + prepared.length
  }
}
function chooseRecord() {
  const change = (v) => {
    const index = Number(v)
    if (!Number.isInteger(index) || index < 0 || index >= prepared.length) return
    current = index
    render(false)
  }
  if (prepared.length <= 120)
    return select(
      Object.fromEntries(prepared.map((c, i) => [String(i), i + 1 + ' · ' + c.title])),
      String(current),
      change,
      { 'aria-label': '预览对话' },
    )
  const page = el('input', {
    type: 'number',
    class: 'jump-to',
    min: 1,
    max: prepared.length,
    'aria-label': '跳至对话序号',
    value: current + 1,
    onchange: (e) => {
      const n = e.target.valueAsNumber
      if (Number.isInteger(n) && n >= 1 && n <= prepared.length) change(n - 1)
      else e.target.value = current + 1
    },
  })
  return page
}
function skippedTitles() {
  const panel = el('details', 'skipped', el('summary', '', '查看未收录标题'))
  let next = 0
  const more = btn('显示更多标题', append, { cls: 'small soft' })
  function append() {
    more.remove()
    for (const name of missing.slice(next, next + 60)) panel.append(hint(name || '已移除的本机记录'))
    next += 60
    if (next < missing.length) panel.append(more)
  }
  panel.addEventListener('toggle', () => {
    if (panel.open && !next) append()
  })
  return panel
}
function applyWidth(root) {
  for (const table of root.querySelectorAll('table')) {
    const max = Math.max(
      1,
      ...[...table.rows].slice(0, 16).map((r) => [...r.cells].reduce((s, c) => s + c.colSpan, 0)),
    )
    table.classList.toggle('wide', max >= 7)
  }
  for (const math of root.querySelectorAll('math')) {
    const host = math.parentElement
    if (!host.classList.contains('block')) continue
    const parent = Math.min(host.clientWidth || 630, 620)
    if (math.scrollWidth > parent) {
      math.style.fontSize = Math.max(0.52, parent / math.scrollWidth) + 'em'
    }
  }
}
function savePrefs() {
  clearTimeout(timer)
  timer = setTimeout(
    () => rpc('settings', { patch: { exportPrefs: opts } }).catch((e) => toast(e.message, 'error')),
    240,
  )
}
function update(optsPatch, rebuild = true) {
  opts = normalizeExport({ ...opts, ...optsPatch })
  savePrefs()
  render(rebuild)
}
function fill(root, markup) {
  // renderChat uses escaped metadata and safeRich on every body, including restored archives.
  const template = document.createElement('template')
  template.innerHTML = markup
  root.replaceChildren(template.content)
  applyWidth(root)
}
function render(rebuild = true) {
  const epoch = ++rerender
  reason('')
  if (rebuild) prepared = build()
  const total = prepared.reduce(
    (s, c) => s + (directory ? (opts.includeUser ? c.count : c.answers) : c.messages.length),
    0,
  )
  const title = job.title || prepared[0]?.title || 'Gemini 对话'
  const isPrint = opts.format === 'pdf',
    archive = opts.bundle && !isPrint && prepared.length > 1
  const dest = isPrint
    ? '保存为 PDF'
    : archive
      ? '下载 ZIP'
      : '下载 ' + labels[opts.format].replace('Word 文档', 'DOCX')
  const mainBtn = btn(dest, produce, {
    icon: 'download',
    cls: 'primary',
    disabled: working || !total,
    attrs: { id: 'download-file' },
  })
  toolbar.replaceChildren(
    el('div', 'identity', el('img', { src: 'icon/48.png', alt: '' }), el('h1', '', '导出预览')),
    el('span', 'summary', prepared.length + ' 个对话 · ' + total + ' 条消息'),
    flex(),
    mainBtn,
  )
  const fileName = targetName(opts.name, title)
  document.title = fileName
  current = Math.min(current, Math.max(0, prepared.length - 1))
  const format = select(labels, opts.format, (f) => update({ format: f }, false), {
    'aria-label': '格式',
    id: 'format',
  })
  const theme = select(
    { paper: '纸白', night: '深色', ink: '墨色衬线' },
    opts.style,
    (v) => update({ style: v }, false),
    { 'aria-label': '导出主题' },
  )
  const name = el('input', {
    maxLength: 100,
    value: opts.name,
    'aria-label': '文件命名规则',
    onchange: (e) => update({ name: e.target.value }, false),
  })
  const under = hint(fileName + '.' + (archive ? 'zip' : opts.format))
  name.addEventListener('input', () => {
    under.textContent = targetName(name.value, title) + '.' + (archive ? 'zip' : opts.format)
  })
  const checklist = [
    ['includeUser', '用户提问'],
    ['includeModel', '模型信息'],
    ['includeTime', '页面提供的时间'],
    ['includeImages', '图片'],
    ['includeLinks', '引用链接'],
    ['includeCode', '代码块'],
  ]
  const options = el(
    'div',
    'choices',
    checklist.map(([key, text]) =>
      toggle(text, opts[key], (v) => update({ [key]: v }), '', { data: { pref: key } }),
    ),
  )
  const notes = []
  if (job.warn) notes.push(job.warn)
  if (['folder', 'selected', 'all'].includes(job.scope))
    notes.push('历史对话使用本机已收录的正文，网页未加载或未收录部分不在文件中。')
  if (missing.length) notes.push(missing.length + ' 个对话只有标题或缺少正文，已排除。')
  const outside = directory
    ? 0
    : prepared.reduce(
        (s, c) =>
          s + c.messages.reduce((sum, m) => sum + (m.html.match(/data-missing-image=/g) || []).length, 0),
        0,
      )
  if (outside) notes.push(outside + ' 张图片无法内嵌，保留可用链接或占位说明。')
  if (directory) notes.push('按需读取每段正文。图片无法内嵌时保留可用链接，批量导出建议分文件打包。')
  if (isPrint) notes.push('点击右上角后，在浏览器打印窗口选择“另存为 PDF”。打印自动使用浅色纸张。')
  if (opts.format === 'docx')
    notes.push('Word 文档使用固定的可编辑样式。复杂公式优先转换为 Office Math，缺少 MathML 的保留原文。')
  if (opts.format === 'md') notes.push('有源码时优先使用，否则重建 Markdown。')
  controls.replaceChildren(
    el('h2', '', '导出设置'),
    label('格式', format),
    ...(['html', 'pdf'].includes(opts.format) ? [label('文档主题', theme)] : []),
    label('文件名', name),
    el('div', 'name-hint', under, help('支持 {标题}、{日期}、{时间}、{序号}')),
    ...((directory || source).length > 1 && !isPrint
      ? [toggle('每个对话单独成文件，打包 ZIP', opts.bundle, (v) => update({ bundle: v }, false))]
      : []),
    el('h3', '', '包含内容'),
    options,
    ...(notes.length
      ? [
          el(
            'div',
            'notes',
            notes.map((v) => hint(v)),
          ),
        ]
      : []),
  )
  if (missing.length) controls.append(skippedTitles())
  if (!prepared.length) {
    documentView.replaceChildren(
      el(
        'div',
        'nothing',
        icon('form', 30),
        el('h2', '', '没有可导出的消息'),
        hint('请打开原对话并等待正文收录，或调整右侧勾选项。'),
      ),
    )
    return
  }
  const entry = prepared[current]
  const book = el('div', 'paper ' + opts.style)
  const pagination =
    prepared.length > 1
      ? line(
          ib(
            'left',
            '上一个对话',
            () => {
              current--
              render(false)
            },
            '',
            { disabled: current === 0 },
          ),
          chooseRecord(),
          ib(
            'right',
            '下一个对话',
            () => {
              current++
              render(false)
            },
            '',
            { disabled: current === prepared.length - 1 },
          ),
          flex(),
          badge(current + 1 + ' / ' + prepared.length),
        )
      : null
  documentView.replaceChildren(...(pagination ? [pagination] : []), book)
  if (!directory) return showItem(entry, book, epoch)
  if (activeChat?.id === entry.id) return showItem(prepareChat(activeChat, opts, folders), book, epoch)
  book.append(hint('正在读取本机快照…'))
  mainBtn.disabled = true
  loadBatch([entry])
    .then(([c]) => {
      if (epoch !== rerender) return
      activeChat = c
      showItem(prepareChat(c, opts, folders), book, epoch)
      mainBtn.disabled = false
    })
    .catch((e) => {
      if (epoch !== rerender) return
      book.replaceChildren()
      reason(e.message)
    })
}
function showItem(item, book, epoch) {
  fill(book, renderChat(item))
  if (opts.format === 'md' || opts.format === 'txt' || opts.format === 'json' || opts.format === 'csv') {
    const raw = el('details', 'raw', el('summary', '', '查看' + labels[opts.format] + ' 内容'))
    raw.addEventListener('toggle', async () => {
      if (!raw.open || raw.childElementCount > 1) return
      const { encode } = await import('../export/formats.js')
      const str = await encode([item], opts, item.title)
      if (epoch === rerender)
        raw.append(
          el('pre', '', str.slice(0, 160000) + (str.length > 160000 ? '\n… 预览已截短，下载保留全文' : '')),
        )
    })
    documentView.append(raw)
  }
}
async function getStage() {
  if (stage.childNodes.length && stage.dataset.rev === String(rerender)) return
  stage.hidden = false
  stage.className = 'print-stage paper ' + opts.style
  stage.replaceChildren()
  if (directory) {
    for await (const chat of exportItems()) {
      const template = document.createElement('template')
      template.innerHTML = renderChat(chat)
      stage.append(template.content)
    }
  } else fill(stage, prepared.map(renderChat).join(''))
  await Promise.all([...stage.querySelectorAll('img')].map((n) => n.decode().catch(() => null)))
  await document.fonts.ready
  applyWidth(stage)
  stage.dataset.rev = String(rerender)
}
async function produce() {
  if (working || !prepared.length) return
  if (missing.length) {
    confirmDialog(
      document.body,
      '有 ' + missing.length + ' 个对话未收录正文',
      '本次只会导出已有正文的 ' + prepared.length + ' 个对话。',
      '继续导出',
      () => {
        setTimeout(generate, 0)
      },
    )
  } else await generate()
}
async function generate() {
  const downloadBtn = document.getElementById('download-file')
  const label = downloadBtn.textContent
  working = true
  cancelled = false
  const cancel = btn(
    '取消',
    () => {
      cancelled = true
      cancel.disabled = true
    },
    { cls: 'secondary' },
  )
  if (directory) downloadBtn.before(cancel)
  downloadBtn.disabled = true
  downloadBtn.textContent = '正在准备…'
  controls.inert = true
  documentView.inert = true
  reason('')
  try {
    if (opts.format === 'pdf') {
      await getStage()
      if (cancelled) throw Error('已取消导出')
      window.print()
      return
    }
    const file = await buildFile(
      exportItems(),
      opts,
      job.title || prepared[0]?.title || 'Gemini',
      prepared.length,
    )
    if (cancelled) throw Error('已取消导出')
    download(file.name, file.data, file.mime)
    toast(
      '已交给浏览器下载 · ' +
        fmtSize(
          typeof file.data === 'string'
            ? new Blob([file.data]).size
            : (file.data.size ?? file.data.byteLength),
        ),
    )
  } catch (e) {
    if (cancelled) toast('已取消导出')
    else reason('导出失败 · ' + e.message)
    stage.replaceChildren()
    stage.hidden = true
  } finally {
    working = false
    controls.inert = false
    documentView.inert = false
    cancel.remove()
    downloadBtn.disabled = false
    downloadBtn.replaceChildren(icon('download', 17), label)
  }
}
async function start() {
  const [config, state] = await Promise.all([rpc('settings'), rpc('job', { token })])
  await useLanguage(config.language)
  opts = config.exportPrefs
  job = state.job
  folders = state.folders
  if (job.source) {
    let data = job.source
    if (job.scope === 'current' && job.source.id) {
      const existing = await rpc('jobChat', { token, key: job.source.id })
      data = mergeLoaded(data, existing)
      if (data.earlier) job.warn += ' 已补入本机保存的 ' + data.earlier + ' 条历史消息。'
    }
    source.push(data)
  } else {
    missing = state.missing
    const listing = state.listing
    if (listing.length > 16 || listing.reduce((sum, c) => sum + c.count, 0) > 240) directory = listing
    else {
      while (source.length < listing.length) source.push(...(await loadBatch(listing.slice(source.length))))
    }
  }
  progress.hidden = true
  area.hidden = false
  render()
}
window.addEventListener('beforeprint', () => {
  if (directory && stage.dataset.rev !== String(rerender)) {
    stage.replaceChildren(hint('批量打印请在导出预览中选择 PDF 并点击“保存为 PDF”。'))
    return
  }
  if (prepared.length) getStage().catch((e) => reason(e.message))
})
window.addEventListener('afterprint', () => {
  delete stage.dataset.rev
  stage.replaceChildren()
  stage.hidden = true
})
window.addEventListener('pagehide', () => {
  if (opts) rpc('settings', { patch: { exportPrefs: opts } }).catch(() => {})
})
start().catch((e) => {
  progress.hidden = true
  reason(e.message)
  toolbar.replaceChildren(
    el('h1', '', '无法打开导出预览'),
    flex(),
    btn('关闭', () => window.close(), { cls: 'secondary' }),
  )
})
