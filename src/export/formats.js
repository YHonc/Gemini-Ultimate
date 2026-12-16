import paper from './paper.css'
import { fileName, esc, localDay, clean } from '../shared/util.js'
import { safeRich, separated } from '../shared/format.js'
import { folderPath } from '../shared/library.js'
import { zipWriter } from '../shared/binary.js'
import { makeDocx } from './docx.js'
export const labels = {
  md: 'Markdown',
  pdf: 'PDF · 打印',
  html: '离线 HTML',
  txt: '纯文本',
  json: 'JSON',
  docx: 'Word 文档',
  csv: 'CSV 表格',
}
export const mimetypes = {
  md: 'text/markdown',
  html: 'text/html',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  zip: 'application/zip',
}
export { paper }
export function mergeLoaded(current, stored) {
  if (!stored?.messages?.length) return current
  const live = new Map(current.messages.map((m) => [m.mid, m]))
  const seen = new Set()
  const old = stored.messages
  const order = current.messages.map((x) => x.mid)
  const pos = new Map(order.map((k, i) => [k, i]))
  const out = []
  let index = 0
  for (const m of old) {
    const i = pos.get(m.mid)
    if (i !== undefined) {
      while (index < i) {
        const r = current.messages[index++]
        if (!seen.has(r.mid)) {
          out.push(r)
          seen.add(r.mid)
        }
      }
      index = Math.max(index, i + 1)
    }
    if (!seen.has(m.mid)) {
      out.push(live.get(m.mid) || m)
      seen.add(m.mid)
    }
  }
  for (const m of current.messages)
    if (!seen.has(m.mid)) {
      out.push(m)
      seen.add(m.mid)
    }
  return { ...stored, ...current, messages: out, earlier: out.length - current.messages.length }
}
function filteredMD(md, options) {
  if (options.includeLinks && options.includeImages && options.includeCode) return md
  let inside = null
  const lines = []
  for (let line of md.split('\n')) {
    const fence = line.match(/^\s*(\x60{3,}|~{3,})/)
    if (inside) {
      if (options.includeCode) lines.push(line)
      if (fence && fence[1][0] === inside[0] && fence[1].length >= inside.length) inside = null
      continue
    }
    if (fence) {
      inside = fence[1]
      if (options.includeCode) lines.push(line)
      continue
    }
    if (!options.includeImages) line = line.replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, '')
    if (!options.includeLinks)
      line = line
        .replace(/(?<!!)\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
        .replace(/<https?:\/\/[^>]+>/gi, '')
    lines.push(line)
  }
  return lines.join('\n').trim()
}
function stamp(t) {
  if (!Number.isFinite(+t) || +t < 1) return ''
  const d = new Date(+t)
  return Number.isFinite(d.getTime()) ? d.toLocaleString('zh-CN', { hour12: false }) : ''
}
export function prepareChat(chat, options, folders = []) {
  const tags = (chat.tags || []).filter((v) => typeof v === 'string')
  const location = folderPath(folders, chat.folder)
  const messages = []
  for (const m of chat.messages || []) {
    if (m.role === 'user' && !options.includeUser) continue
    const label = m.role === 'user' ? '你' : 'Gemini'
    const model = options.includeModel ? clean(m.model, 100) : ''
    const time = options.includeTime && stamp(m.time) ? m.time : 0
    const byline = [label, model, time && stamp(time)].filter(Boolean).join(' · ')
    const md = filteredMD(m.md || '', options)
    const rich = m.html ? safeRich(m.html, options) : ''
    const html = rich || (md ? '<p>' + esc(md).replace(/\n/g, '<br>') + '</p>' : '')
    const plain = options.includeImages && options.includeCode ? m.plain : md
    messages.push({
      role: m.role,
      byline,
      ...(model ? { model } : {}),
      ...(time ? { time } : {}),
      md,
      html,
      plain: plain || md,
      source: m.source || 'reconstructed',
      attachments: m.attachments || [],
    })
  }
  return {
    id: chat.id,
    title: clean(chat.title, 300) || 'Gemini 对话',
    tags,
    folder: location,
    meta: [location, ...tags.map((v) => '#' + v)].filter(Boolean).join(' · '),
    messages,
  }
}
export function renderChat(c) {
  return (
    '<article><header><h1>' +
    esc(c.title) +
    '</h1>' +
    (c.meta ? '<p>' + esc(c.meta) + '</p>' : '') +
    '</header>' +
    c.messages
      .map(
        (m) =>
          '<section class="turn ' +
          (m.role === 'user' ? 'user' : 'assistant') +
          '"><div class="byline">' +
          esc(m.byline) +
          '</div><div class="body">' +
          m.html +
          '</div></section>',
      )
      .join('') +
    '</article>'
  )
}
export function documentHTML(chats, style = 'paper', title = chats[0]?.title || 'Gemini') {
  return (
    '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\"><title>" +
    esc(title) +
    '</title><style>body{margin:0}.paper.night{background:#202523}' +
    paper +
    '</style></head>' +
    '<body class="paper ' +
    (style === 'night' ? 'night' : style === 'ink' ? 'ink' : '') +
    '">' +
    chats.map(renderChat).join('\n') +
    '</body></html>'
  )
}
function asText(chats, md) {
  return (
    chats
      .map((c) =>
        [
          (md ? '# ' : '') + c.title,
          c.meta,
          ...c.messages.map((m) => (md ? '## ' : '') + m.byline + '\n\n' + (md ? m.md : m.plain)),
        ]
          .filter(Boolean)
          .join('\n\n'),
      )
      .join(md ? '\n\n---\n\n' : '\n\n————————\n\n') + '\n'
  )
}
export function targetName(rule, title, number = 1) {
  const aliases = {
    标题: 'title',
    標題: 'title',
    序号: 'index',
    序號: 'index',
    时间: 'time',
    時間: 'time',
    日期: 'date',
  }
  return fileName(
    rule.replace(
      /\{(标题|日期|序号|时间|標題|序號|時間|title|date|time|index)\}/g,
      (_, key) =>
        ({
          title,
          date: localDay(),
          index: String(number).padStart(3, '0'),
          time: new Date().toTimeString().slice(0, 8).replaceAll(':', '-'),
        })[aliases[key] || key],
    ),
  )
}
export async function encode(chats, opts, title) {
  switch (opts.format) {
    case 'html':
      return documentHTML(chats, opts.style, title)
    case 'md':
      return asText(chats, true)
    case 'txt':
      return asText(chats, false)
    case 'json':
      return JSON.stringify({ format: 'Gemini Ultimate', version: 1, conversations: chats }, null, 2)
    case 'csv': {
      const header = [
        '标题',
        '分类',
        '标签',
        '角色',
        ...(opts.includeTime ? ['页面时间'] : []),
        ...(opts.includeModel ? ['模型'] : []),
        '正文（Markdown）',
      ]
      const rows = chats.flatMap((c) =>
        c.messages.map((m) => [
          c.title,
          c.folder,
          c.tags.join(', '),
          m.role,
          ...(opts.includeTime ? [stamp(m.time)] : []),
          ...(opts.includeModel ? [m.model || ''] : []),
          m.md,
        ]),
      )
      return '\ufeff' + separated([header, ...rows])
    }
    case 'docx':
      return (await makeDocx(chats)).bytes
    default:
      throw Error('请选择可下载格式')
  }
}
export async function buildFile(chats, opts, title, count = chats.length) {
  const base = targetName(opts.name, title)
  if (opts.bundle && count > 1) {
    const writer = zipWriter(true),
      names = new Set(),
      nextSuffix = new Map()
    let i = 0
    for await (const c of chats) {
      const stem = targetName(opts.name, c.title, ++i)
      let name = stem + '.' + opts.format
      const key = stem.toLowerCase()
      let n = nextSuffix.get(key) || 2
      while (names.has(name.toLowerCase())) name = stem + ' (' + n++ + ').' + opts.format
      nextSuffix.set(key, n)
      names.add(name.toLowerCase())
      writer.append(name, await encode([c], opts, c.title))
    }
    if (i !== count) throw Error('本机对话已变化，请重新打开导出预览')
    return { name: base + '.zip', data: writer.finish(), mime: mimetypes.zip }
  }
  const items = []
  for await (const c of chats) items.push(c)
  if (items.length !== count) throw Error('本机对话已变化，请重新打开导出预览')
  return {
    name: base + '.' + opts.format,
    data: await encode(items, opts, title),
    mime: mimetypes[opts.format],
  }
}
