import { clean, httpURL, text, parseColor, id, unique } from './util.js'
import { levelId, modelParts } from './model.js'

export const palette = ['#137767', '#5573bf', '#8855b6', '#b46437', '#bb5070', '#536670']
export const symbols = ['folder', 'book', 'code', 'spark', 'star', 'pen', 'archive', 'pin', 'tag', 'heart']
export const validId = (v) =>
  typeof v === 'string' &&
  /^[\w:.-]{1,200}$/.test(v) &&
  !['__proto__', 'constructor', 'prototype', '.', '..'].includes(v)
export function routeInfo(href) {
  try {
    const u = new URL(href, 'https://gemini.google.com')
    if (u.origin !== 'https://gemini.google.com') return null
    const m = u.pathname.match(
      /^\/(u\/(\d+)\/)?(app|gem|gems|share|chat|notebook|usage|notebooks|library|search|scheduled|students|student|labs|videos|video|personalization|customize|settings)(?:\/([\w-]+))?(?:\/([\w-]+))?\/?$/,
    )
    if (!m) return null
    const [, prefix = '', slot = '0', view, a = '', b = ''] = m
    if (view === 'usage' && a) return null
    let key = ''
    if (view === 'share' && a) key = 'share:' + a
    else if (['app', 'chat'].includes(view) && a && a !== 'new') key = 'chat:' + a
    else if (b && ['notebook', 'gem', 'gems'].includes(view)) key = 'chat:' + b
    const path = u.pathname.replace(/\/$/, '')
    return { slot, view, key, path, home: '/' + prefix + 'app', shared: view === 'share' }
  } catch {
    return null
  }
}
// Gemini also renders the persistent navigation on these pages. Their cards and
// search snippets must never be classified as a conversation or locally indexed.
export const shellOnly = (route) =>
  !!route && !['app', 'chat', 'gem', 'gems', 'notebook', 'share'].includes(route.view)
export function inAccount(path, home = '/app') {
  const route = routeInfo(path)
  if (!route) return ''
  const prefix = home.replace(/app$/, '')
  return 'https://gemini.google.com' + prefix + route.path.replace(/^\/(?:u\/\d+\/)?/, '')
}
export function emptySpace() {
  return {
    folders: [],
    rules: [],
    prompts: [],
    links: [],
    bookmarks: [],
    models: modelPrefs(),
    revision: 0,
  }
}
export function tags(input) {
  return unique(
    (Array.isArray(input) ? input : String(input || '').split(/[,，、\n]/))
      .map((s) => clean(s, 40))
      .filter(Boolean),
  ).slice(0, 32)
}
export function descendants(folders, key) {
  const ids = new Set([key])
  for (let round = 0; round < folders.length; round++) {
    const before = ids.size
    for (const f of folders) if (ids.has(f.parent)) ids.add(f.id)
    if (ids.size === before) break
  }
  return ids
}
export function depth(folders, key) {
  const seen = new Set()
  while (key) {
    if (seen.has(key)) return Infinity
    seen.add(key)
    key = folders.find((f) => f.id === key)?.parent
  }
  return seen.size
}
export function folderPath(folders, key) {
  const names = []
  while (key && names.length <= folders.length) {
    const file = folders.find((f) => f.id === key)
    if (!file) break
    names.unshift(file.name)
    key = file.parent
  }
  return names.join(' / ')
}
export function setFolder(folders, patch, before) {
  const current = folders.find((f) => f.id === patch.id)
  const item = { ...current, ...patch }
  const name = clean(item.name, 50),
    key = validId(item.id) ? item.id : id(),
    parent = item.parent || ''
  if (!name) throw Error('请填写文件夹名称')
  if (!current && folders.length >= 2000) throw Error('此空间已达 2000 个文件夹')
  if (parent && !folders.some((f) => f.id === parent)) throw Error('上级文件夹已不存在')
  if (folders.some((f) => f.name === name && f.parent === parent && f.id !== key))
    throw Error('同级已有这个文件夹')
  if (parent === key || (parent && descendants(folders, key).has(parent)))
    throw Error('不能把文件夹移入自身或子目录')
  const next = {
    id: key,
    parent,
    name,
    color: parseColor(item.color, palette[0]),
    icon: symbols.includes(item.icon) ? item.icon : 'folder',
    closed: !!item.closed,
  }
  const position = folders.findIndex((f) => f.id === key)
  const result = folders.filter((f) => f.id !== key)
  const target = before ? result.findIndex((f) => f.id === before) : position
  result.splice(target < 0 ? result.length : target, 0, next)
  if (result.some((f) => depth(result, f.id) > 12)) throw Error('最多支持 12 层文件夹')
  return result
}
export function removeFolder(space, key) {
  const gone = space.folders.find((f) => f.id === key)
  if (!gone) throw Error('找不到该文件夹')
  const folders = space.folders
    .filter((f) => f.id !== key)
    .map((f) => (f.parent === key ? { ...f, parent: gone.parent } : f))
  return { ...space, folders, rules: space.rules.filter((r) => r.folder !== key) }
}
export function classify(space, title) {
  const s = clean(title).toLocaleLowerCase()
  return (
    space.rules.find((r) => r.enabled && r.words.some((w) => s.includes(w.toLocaleLowerCase())))?.folder || ''
  )
}
export function saveEntry(space, kind, raw, remove = false) {
  if (!['prompts', 'links', 'rules', 'bookmarks'].includes(kind)) throw Error('未知收藏类型')
  const key = validId(raw.id) ? raw.id : id()
  if (remove) return { ...space, [kind]: space[kind].filter((e) => e.id !== key) }
  const item = { id: key }
  if (kind === 'rules') {
    item.words = tags(raw.words)
    item.folder = space.folders.find((f) => f.id === raw.folder)?.id
    item.enabled = raw.enabled !== false
    if (!item.words.length || !item.folder) throw Error('请指定关键词和目标文件夹')
  } else if (kind === 'bookmarks') {
    const parsed = routeInfo(raw.path)
    if (!parsed?.key || !clean(raw.body)) throw Error('这条消息尚无稳定的对话地址')
    Object.assign(item, {
      chat: parsed.key,
      path: parsed.path,
      mid: text(raw.mid, 200),
      title: clean(raw.title),
      body: text(raw.body, 50000),
      at: Number(raw.at) || Date.now(),
      n: Math.max(0, Number(raw.n) || 0),
    })
  } else {
    item.name = clean(raw.name, 80)
    if (!item.name) throw Error('请填写名称')
    if (kind === 'links') {
      item.url = httpURL(raw.url)
      if (!item.url) throw Error('请输入完整的 HTTP 或 HTTPS 网址')
    } else {
      item.body = text(raw.body, 50000)
      item.tags = tags(raw.tags)
      if (!item.body.trim()) throw Error('请填写模板正文')
    }
  }
  const list = [...space[kind]]
  const i = list.findIndex((e) => e.id === key)
  if (i < 0) list.unshift(item)
  else list[i] = item
  return { ...space, [kind]: list }
}
export function modelPrefs(raw = {}) {
  const a = modelParts(raw.favorite, raw.level),
    b = modelParts(raw.fallback, raw.fallbackLevel)
  return {
    favorite: a.name,
    level: a.level,
    fallback: b.name,
    fallbackLevel: b.level,
    custom: unique(
      (Array.isArray(raw.custom) ? raw.custom : []).map((n) => modelParts(n).name).filter(Boolean),
    ).slice(0, 32),
    strategy: raw.strategy === 'offer' ? 'offer' : 'ask',
    known: unique(
      (Array.isArray(raw.known) ? raw.known : []).map((x) => modelParts(x).name).filter(Boolean),
    ).slice(0, 64),
  }
}
export function restoreSpace(raw) {
  if (!raw || !Array.isArray(raw.folders) || raw.folders.length > 2000) throw Error('文件夹备份格式无效')
  const s = emptySpace()
  const ids = new Set(raw.folders.map((f) => f.id))
  if (ids.size !== raw.folders.length || [...ids].some((k) => !validId(k)))
    throw Error('文件夹标识无效或重复')
  s.folders = raw.folders.map((f) => {
    if (!clean(f.name) || (f.parent && !ids.has(f.parent))) throw Error('文件夹名称或上级无效')
    return {
      id: f.id,
      name: clean(f.name, 50),
      parent: f.parent || '',
      color: parseColor(f.color, palette[0]),
      icon: symbols.includes(f.icon) ? f.icon : 'folder',
      closed: !!f.closed,
    }
  })
  if (s.folders.some((f) => depth(s.folders, f.id) > 12)) throw Error('文件夹层级循环或超限')
  s.models = modelPrefs(raw.models)
  for (const k of ['prompts', 'links', 'rules', 'bookmarks']) {
    const list = raw[k] || []
    if (!Array.isArray(list) || list.length > 20000) throw Error('备份条目数或类型不正确')
    const cleanList = [],
      seen = new Set()
    for (const input of list) {
      const it = saveEntry({ ...s, [k]: [] }, k, input)[k][0]
      if (seen.has(it.id)) throw Error('备份内含重复标识')
      seen.add(it.id)
      cleanList.push(it)
    }
    s[k] = cleanList
  }
  return s
}
export function cleanMeta(patch) {
  const v = {}
  if (typeof patch.folder === 'string') v.folder = validId(patch.folder) ? patch.folder : ''
  if (patch.tags !== undefined) v.tags = tags(patch.tags)
  for (const k of ['pinned', 'star', 'manual']) if (typeof patch[k] === 'boolean') v[k] = patch[k]
  if (typeof patch.modelLock === 'string') {
    const lock = modelParts(patch.modelLock, patch.modelLevel)
    v.modelLock = lock.name
    v.modelLevel = lock.level
  } else if (typeof patch.modelLevel === 'string') v.modelLevel = levelId(patch.modelLevel)
  if (typeof patch.note === 'string') v.note = text(patch.note, 100000)
  if (typeof patch.draft === 'string') v.draft = text(patch.draft, 200000)
  if (Number.isFinite(patch.progress)) v.progress = Math.min(1, Math.max(0, patch.progress))
  return v
}
export function mergeSequence(previous, next) {
  if (!previous.length) return [...next]
  if (!next.length) return [...previous]
  const old = new Map(previous.map((k, i) => [k, i]))
  const overlap = next.filter((k) => old.has(k))
  if (!overlap.length) return unique([...previous, ...next])
  // Interleave both orders around their shared anchors. A native gap in the middle of
  // a chat must not move previously recorded messages to the end of that chat.
  const result = [],
    incoming = new Set(next)
  let from = 0
  for (const key of next) {
    const i = old.get(key)
    if (i !== undefined && i >= from) {
      for (; from < i; from++) if (!incoming.has(previous[from])) result.push(previous[from])
      from = i + 1
    }
    result.push(key)
  }
  for (; from < previous.length; from++) if (!incoming.has(previous[from])) result.push(previous[from])
  return unique(result)
}
