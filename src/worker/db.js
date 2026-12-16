import { clean, hash, id, text, unique, localDay } from '../shared/util.js'
import {
  validId,
  routeInfo,
  emptySpace,
  setFolder,
  removeFolder,
  restoreSpace,
  saveEntry,
  modelPrefs,
  cleanMeta,
  classify,
  mergeSequence,
  tags,
} from '../shared/library.js'
import {
  fold,
  queryGrams,
  wordsOf,
  matchText,
  lightChat,
  sortResults,
  fits,
  indexDoc,
  tagsForResults,
} from './search.js'

const schema = 3
const opened = new Map()
// Keep one projected metadata index in the event worker only while the worker is alive.
// It contains no drafts, notes, body text, message order or term arrays.
let projection = null,
  metadataEpoch = 0
function forget(owner) {
  metadataEpoch++
  if (!owner || projection?.owner === owner) projection = null
}
async function headers(owner, s) {
  if (projection?.owner === owner) return projection
  const stamp = metadataEpoch
  const rows = (await request(s.chats.getAll())).map(lightChat)
  const view = { owner, rows, map: new Map(rows.map((c) => [c.id, c])), extra: null, recent: null }
  if (stamp === metadataEpoch && rows.length >= 120 && rows.length <= 16000) projection = view
  return view
}
export function request(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error || Error('本地数据库读取失败'))
  })
}
function name(owner) {
  if (!/^(?:user|temp|manual)-[a-z0-9-]{12,72}$/.test(owner)) throw Error('本机空间标识无效')
  return 'gemini-ultimate-' + owner
}
export async function open(owner) {
  const dbName = name(owner)
  if (opened.has(dbName)) return opened.get(dbName)
  const promise = new Promise((resolve, reject) => {
    const r = indexedDB.open(dbName, schema)
    r.onupgradeneeded = (e) => {
      const db = r.result
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      if (!db.objectStoreNames.contains('entryBodies')) {
        const bodies = db.createObjectStore('entryBodies')
        if (e.oldVersion > 0) {
          const kv = r.transaction.objectStore('kv')
          const read = kv.get('space')
          read.onsuccess = () => {
            if (read.result) persistSpace({ kv, entryBodies: bodies }, read.result)
          }
        }
      }
      if (!db.objectStoreNames.contains('chats')) {
        const s = db.createObjectStore('chats', { keyPath: 'id' })
        s.createIndex('visited', 'visited')
      }
      if (!db.objectStoreNames.contains('docs')) {
        const s = db.createObjectStore('docs', { keyPath: 'key' })
        s.createIndex('byTerm', 'keys', { multiEntry: true })
        s.createIndex('byChat', 'chat')
      }
      if (!db.objectStoreNames.contains('bodies')) {
        const s = db.createObjectStore('bodies', { keyPath: 'key' })
        s.createIndex('byChat', 'chat')
      }
      if (!db.objectStoreNames.contains('events')) {
        const s = db.createObjectStore('events', { keyPath: 'id' })
        s.createIndex('at', 'at')
      }
    }
    r.onsuccess = () => {
      const db = r.result
      db.onversionchange = () => {
        db.close()
        opened.delete(dbName)
      }
      db.onclose = () => opened.delete(dbName)
      resolve(db)
    }
    r.onblocked = () => reject(Error('请关闭旧版扩展页面后重试'))
    r.onerror = () => reject(r.error)
  })
  opened.set(dbName, promise)
  try {
    return await promise
  } catch (e) {
    opened.delete(dbName)
    throw e
  }
}
export async function discard(owner) {
  forget(owner)
  const dbName = name(owner)
  if (opened.has(dbName)) {
    ;(await opened.get(dbName)).close()
    opened.delete(dbName)
  }
  await request(indexedDB.deleteDatabase(dbName))
}
export async function transact(owner, stores, mode, fn, keepProjection = false) {
  const db = await open(owner)
  const tx = db.transaction(stores, mode)
  const finished = new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error || Error('数据库事务已回滚'))
  })
  finished.catch(() => {})
  const s = Object.fromEntries(stores.map((k) => [k, tx.objectStore(k)]))
  try {
    const value = await fn(s)
    await finished
    if (mode === 'readwrite' && stores.includes('chats') && !keepProjection) forget(owner)
    return value
  } catch (e) {
    try {
      tx.abort()
    } catch {}
    if (e.name === 'QuotaExceededError') throw Error('本机存储空间不足，请备份后清理旧索引')
    throw e
  }
}
export const read = (owner, stores, fn) => transact(owner, stores, 'readonly', fn)
export const write = (owner, stores, fn) => transact(owner, stores, 'readwrite', fn)
export const readSpace = async (s) => (await request(s.kv.get('space'))) || emptySpace()
const collections = ['bookmarks', 'prompts']
function persistSpace(s, space) {
  const header = { ...space }
  for (const kind of collections) {
    header[kind] = (space[kind] || []).map((item) => {
      if (typeof item.body !== 'string') return item
      const { body, ...meta } = item
      s.entryBodies.put(body, [kind, item.id])
      return meta
    })
  }
  s.kv.put(header, 'space')
  return header
}
async function populate(s, kind, list) {
  return Promise.all(
    list.map(async (item) => ({ ...item, body: (await request(s.entryBodies.get([kind, item.id]))) || '' })),
  )
}
async function fullSpace(s) {
  const space = await readSpace(s)
  for (const kind of collections) space[kind] = await populate(s, kind, space[kind])
  return space
}
function brief(space, quick = false) {
  return {
    ...space,
    bookmarkCount: space.bookmarks.length,
    promptCount: space.prompts.length,
    bookmarks: [],
    prompts: quick ? space.prompts.map(({ id, name, tags }) => ({ id, name, tags })) : [],
  }
}
export const spaceOf = (owner, compact = false, quick = false) =>
  read(owner, ['kv', 'entryBodies'], async (s) => (compact ? brief(await readSpace(s), quick) : fullSpace(s)))
export async function collection(owner, kind, { key, offset = 0, limit = 36, query = '' } = {}) {
  if (!collections.includes(kind)) throw Error('未知收藏类型')
  return read(owner, ['kv', 'entryBodies'], async (s) => {
    const space = await readSpace(s)
    const items = space[kind]
    if (key) {
      const entry = items.find((v) => v.id === key)
      return entry ? (await populate(s, kind, [entry]))[0] : null
    }
    const start = Math.max(0, Number(offset) || 0),
      size = Math.min(80, Math.max(1, Number(limit) || 36))
    const q = fold(query)
    if (!q) return { total: items.length, rows: await populate(s, kind, items.slice(start, start + size)) }
    const rows = []
    let total = 0
    for (let i = 0; i < items.length; i += 48) {
      const batch = await populate(s, kind, items.slice(i, i + 48))
      for (const entry of batch) {
        if (!fold([entry.title, entry.name, ...(entry.tags || []), entry.body].join(' ')).includes(q))
          continue
        if (total++ >= start && rows.length < size) rows.push(entry)
      }
    }
    return { total, rows }
  })
}
const ALL = ['chats', 'kv', 'docs', 'bodies', 'events', 'entryBodies']
function normalizeLink(raw) {
  const route = routeInfo(raw.path)
  if (!route?.key || (raw.id && raw.id !== route.key)) throw Error('缺少稳定的 Gemini 会话地址')
  return { id: route.key, path: route.path, title: clean(raw.title, 300) }
}
function newChat(ref, space) {
  return {
    id: ref.id,
    path: ref.path,
    title: ref.title || '未命名对话',
    tags: [],
    folder: classify(space, ref.title),
    manual: false,
    pinned: false,
    star: false,
    order: [],
    models: [],
    kinds: [],
    attachments: [],
    visited: 0,
    updated: Date.now(),
  }
}
function titleDoc(s, c) {
  s.docs.put(indexDoc(c.id, '@', c.title))
}
function safeMessage(m, chat) {
  if (!validId(m.mid) || !['user', 'assistant'].includes(m.role)) throw Error('消息标识或角色无效')
  if ([m.md, m.html, m.plain].some((v) => typeof v !== 'string' || v.length > 12500000))
    throw Error('单条消息过大或缺少正文，未写入索引')
  const v = {
    key: chat + '|' + m.mid,
    chat,
    mid: m.mid,
    role: m.role,
    md: m.md,
    html: m.html,
    plain: m.plain,
    time: Number(m.time) || 0,
    model: clean(m.model, 110),
    source: m.source === 'original' ? 'original' : 'reconstructed',
    kinds: tags(m.kinds || []),
    attachments: tags(m.attachments || []),
    imageCount: Math.max(0, Number(m.imageCount) || 0),
  }
  v.sig = hash(v.md + '\0' + v.html + '\0' + v.plain + '\0' + v.model)
  return v
}
export async function catalog(owner, refs, active = '') {
  if (!Array.isArray(refs) || refs.length > 500) throw Error('请分批收录历史标题')
  return write(owner, ['chats', 'kv', 'docs'], async (s) => {
    const space = await readSpace(s)
    let changed = 0
    const links = refs.map(normalizeLink)
    const oldRows = await Promise.all(links.map((link) => request(s.chats.get(link.id))))
    for (const [n, entry] of refs.entries()) {
      const ref = links[n]
      const old = oldRows[n]
      const c = old || newChat(ref, space)
      const rename = ref.title && ref.title !== c.title && (entry.authoritative || !c.named)
      const visit = ref.id === active
      if (!old || rename || visit || (entry.authoritative && !c.named)) {
        if (entry.authoritative) c.originOrder = entry.originOrder ?? n
        if (rename) c.title = ref.title
        if (entry.authoritative && ref.title) c.named = true
        c.path = ref.path
        if (!c.manual) c.folder = classify(space, c.title)
        if (visit) c.visited = Date.now()
        s.chats.put(c)
        if (rename || !old) titleDoc(s, c)
        changed++
      }
    }
    return changed
  })
}
export async function upsert(owner, ref, items, order, observed = false) {
  const link = normalizeLink(ref)
  if (!Array.isArray(items) || items.length > 100) throw Error('请分批收录正文')
  const normalized = items.map((m) => safeMessage(m, link.id))
  return write(owner, ['chats', 'kv', 'docs', 'bodies'], async (s) => {
    let c = await request(s.chats.get(link.id))
    if (!c) {
      c = newChat(link, await readSpace(s))
      titleDoc(s, c)
    }
    let count = 0
    const oldBodies = await Promise.all(normalized.map((v) => request(s.bodies.get(v.key))))
    for (const [i, v] of normalized.entries()) {
      const old = oldBodies[i]
      if (old && !v.time) v.time = old.time
      if (old && !v.model) v.model = old.model
      if (old && old.sig === v.sig && old.time === v.time && old.model === v.model) continue
      s.bodies.put(v)
      s.docs.put(indexDoc(c.id, v.mid, v.plain || v.md))
      c.kinds = unique([...c.kinds, ...v.kinds])
      c.attachments = unique([...c.attachments, ...v.attachments])
      if (v.model) c.models = unique([...c.models, v.model])
      count++
    }
    const incoming = order?.length ? unique(order.filter(validId)) : normalized.map((m) => m.mid)
    c.order = mergeSequence(c.order, incoming)
    c.bodySeen = Date.now()
    if (observed) c.observed = true
    if (count) c.updated = Date.now()
    s.chats.put(c)
    return { changed: count, count: c.order.length }
  })
}
export async function updateSpace(owner, kind, item, remove, before, compact = false, quick = false) {
  return write(owner, ['kv', 'chats', 'entryBodies'], async (s) => {
    let space = await readSpace(s)
    if (kind === 'folder' && remove) {
      const parent = space.folders.find((f) => f.id === item.id)?.parent || ''
      space = removeFolder(space, item.id)
      await walk(s.chats, null, 'next', (c) => {
        if (c.folder === item.id) {
          c.folder = parent
          s.chats.put(c)
        }
      })
    } else if (kind === 'folder') space.folders = setFolder(space.folders, item, before)
    else if (kind === 'models') space.models = modelPrefs({ ...space.models, ...item })
    else if (kind === 'applyRules') {
      await walk(s.chats, null, 'next', (c) => {
        const folder = classify(space, c.title)
        if (folder && (item?.force || !c.manual)) {
          c.folder = folder
          c.manual = false
          s.chats.put(c)
        }
      })
    } else {
      space = saveEntry(space, kind, item, remove)
      if (remove && collections.includes(kind)) s.entryBodies.delete([kind, item.id])
    }
    space.revision++
    const header = persistSpace(s, space)
    return compact ? brief(header, quick) : fullSpace(s)
  })
}
export async function updateChats(owner, ids, patch, addTags = false) {
  if (!ids?.length || ids.some((k) => !validId(k))) throw Error('请选择对话')
  const meta = cleanMeta(patch)
  // Reading position is intentionally absent from projected headers and search filters.
  if (Object.keys(meta).length === 1 && Object.hasOwn(meta, 'progress'))
    return transact(
      owner,
      ['chats'],
      'readwrite',
      async (s) => {
        let changed = 0
        for (const key of unique(ids)) {
          const c = await request(s.chats.get(key))
          if (!c || c.progress === meta.progress) continue
          s.chats.put({ ...c, progress: meta.progress })
          changed++
        }
        return changed
      },
      true,
    )
  return write(owner, ['chats', 'kv'], async (s) => {
    const space = await readSpace(s)
    if (meta.folder && !space.folders.some((f) => f.id === meta.folder)) throw Error('文件夹已不存在')
    if (Object.hasOwn(meta, 'folder')) meta.manual = true
    let changed = 0
    for (const key of unique(ids)) {
      const c = await request(s.chats.get(key))
      if (!c) continue
      const next = { ...c, ...meta }
      if (meta.tags && addTags) next.tags = tags([...c.tags, ...meta.tags])
      s.chats.put(next)
      changed++
    }
    if (changed === 0) throw Error('未找到本机记录，请先打开对话')
    return changed
  })
}
export function walk(store, range, direction, fn) {
  return new Promise((resolve, reject) => {
    const r = store.openCursor(range, direction)
    r.onerror = () => reject(r.error)
    r.onsuccess = () => {
      const cursor = r.result
      if (!cursor) {
        resolve()
        return
      }
      try {
        if (fn(cursor.value, cursor) === false) resolve()
        else cursor.continue()
      } catch (e) {
        reject(e)
      }
    }
  })
}
async function withMessages(s, c) {
  const bodies = await request(s.bodies.index('byChat').getAll(c.id))
  const map = new Map(bodies.map((v) => [v.mid, v]))
  const messages = c.order.map((k) => map.get(k)).filter(Boolean)
  const missing = c.order.length - messages.length
  const { draft, note, progress, order, ...info } = c
  return { ...info, messages, missing }
}
export async function lastExcerpt(owner, key) {
  return read(owner, ['chats', 'bodies'], async (s) => {
    const c = await request(s.chats.get(key))
    if (!c?.order?.length || !c.bodySeen) return null
    const rows = await Promise.all(c.order.slice(-2).map((mid) => request(s.bodies.get(c.id + '|' + mid))))
    const items = rows
      .filter((row) => row && row.chat === key && row.plain?.trim())
      .map((row) => ({
        role: row.role,
        text: clean(row.plain.slice(0, 600), 460),
      }))
    return items.length ? { at: c.bodySeen, items } : null
  })
}
export async function loadChat(owner, key, withBody = false) {
  return read(owner, ['chats', 'bodies'], async (s) => {
    const c = await request(s.chats.get(key))
    if (!c) return null
    return withBody ? withMessages(s, c) : c
  })
}
const exportRevision = (c) => hash(JSON.stringify([c.updated, c.title, c.tags, c.folder, c.order]))
// Send a directory to the preview, not thousands of message bodies or private notes.
export function exportPlan(owner, job) {
  return read(owner, ['chats', 'bodies'], async (s) => {
    const selected = job.scope === 'selected'
    const rows = selected
      ? await Promise.all(unique(job.ids || []).map((key) => request(s.chats.get(key))))
      : await request(s.chats.getAll())
    const listing = [],
      missing = []
    const folders = new Set(job.folder || [])
    for (const c of rows) {
      if (job.scope === 'folder' && !folders.has(c?.folder)) continue
      if (!c?.order?.length) {
        missing.push(c?.title || '')
        continue
      }
      // Native identifiers have role prefixes. Older imports can have opaque IDs.
      const answers = c.order.every((k) => /^[ua]:/.test(k))
        ? c.order.filter((k) => k.startsWith('a:')).length
        : (await withMessages(s, c)).messages.filter((m) => m.role === 'assistant').length
      listing.push({ id: c.id, title: c.title, count: c.order.length, answers, rev: exportRevision(c) })
    }
    return { listing, missing }
  })
}
export function exportBatch(owner, job, items) {
  if (!Array.isArray(items) || !items.length || items.length > 48) throw Error('该对话不属于当前导出批次')
  const selected = new Set(job.ids || []),
    folders = new Set(job.folder || [])
  return read(owner, ['chats', 'bodies'], async (s) => {
    const out = []
    let chars = 0
    for (const { id, rev } of items) {
      if (
        !validId(id) ||
        (job.scope === 'selected' && !selected.has(id)) ||
        !['selected', 'folder', 'all'].includes(job.scope)
      )
        throw Error('该对话不属于当前导出批次')
      const c = await request(s.chats.get(id))
      if (!c || (job.scope === 'folder' && !folders.has(c.folder)) || rev !== exportRevision(c))
        throw Error('本机对话已变化，请重新打开导出预览')
      const doc = await withMessages(s, c)
      if (doc.missing || !doc.messages.length) throw Error('本机对话缺少部分正文，请重新收录后导出')
      out.push(doc)
      for (const m of doc.messages) chars += m.md.length + m.html.length + m.plain.length
      if (chars >= 2 * 1024 * 1024) break
    }
    return out
  })
}
export async function statsOf(owner) {
  return read(owner, ['chats', 'kv', 'bodies'], async (s) => {
    const stored = await request(s.bodies.count())
    const view = await headers(owner, s)
    view.extra ??= {
      total: view.rows.length,
      indexed: view.rows.filter((c) => c.count).length,
      ...tagsForResults(view.rows),
    }
    return { ...view.extra, messages: stored }
  })
}
export async function findChats(owner, params = {}) {
  const start = performance.now(),
    q = clean(params.q, 250)
  const mode = params.mode || 'all'
  const words = wordsOf(q, mode)
  const limit = Math.max(1, Math.min(500, Number(params.limit) || 60))
  const offset = Math.max(0, Number(params.offset) || 0)
  const filters = params.filters || {}
  const sort = params.sort || (q ? 'relevance' : 'newest')
  return read(owner, ['docs', 'chats'], async (s) => {
    const results = new Map()
    let inspected = 0,
      limited = false
    if (!words.length) {
      const quick = sort === 'newest' && params.recent
      if (quick) {
        await walk(s.chats.index('visited'), IDBKeyRange.lowerBound(1), 'prev', (c) => {
          if (!fits(c, filters)) return
          results.set(c.id, { ...lightChat(c), score: 0 })
          if (results.size >= limit) return false
        })
      } else {
        const view = await headers(owner, s)
        const empty = !Object.values(filters).some((v) => !!v)
        const recent = sort === 'newest' && empty
        let rows = recent ? view.recent : null
        if (!rows) {
          rows = sortResults(empty ? [...view.rows] : view.rows.filter((c) => fits(c, filters)), sort)
          if (recent) view.recent = rows
        }
        return {
          rows: rows.slice(offset, offset + limit),
          total: rows.length,
          ms: Math.round((performance.now() - start) * 10) / 10,
          inspected,
          limited,
        }
      }
    } else {
      const index = s.docs.index('byTerm')
      const keys = [...(await candidatesFor(index, words, mode))].filter(
        (key) =>
          !(
            (filters.area === 'title' && !key.endsWith('|@')) ||
            (filters.area === 'body' && key.endsWith('|@'))
          ),
      )
      const view =
        projection?.owner === owner ? projection : keys.length >= 220 ? await headers(owner, s) : null
      const byChat = view?.map || new Map()
      const maxScan = 30000
      const bodyKeys = []
      function check(chat, mid, content) {
        if (!fits(chat, filters)) return
        inspected++
        const hit = matchText(content, words, mode)
        if (!hit) return
        if (mid === '@') hit.score += 25
        const prev = results.get(chat.id)
        const anchor = { ...hit, mid: mid === '@' ? '' : mid }
        const hits = prev?.hits || []
        if (hits.length < 8) hits.push(anchor)
        const result = prev && prev.score >= hit.score ? prev : { ...chat, ...anchor, hits }
        result.hitCount = (prev?.hitCount || 0) + 1
        results.set(chat.id, result)
      }
      if (!view) {
        const ids = unique(keys.map((k) => k.slice(0, k.indexOf('|'))))
        const rows = await Promise.all(ids.map((k) => request(s.chats.get(k))))
        for (const c of rows) if (c) byChat.set(c.id, lightChat(c))
      }
      for (const k of keys) {
        const sep = k.indexOf('|'),
          id = k.slice(0, sep)
        const c = byChat.get(id)
        if (!c) continue
        if (k.endsWith('|@')) check(c, '@', c.title)
        else if (fits(c, filters)) {
          if (bodyKeys.length < maxScan) bodyKeys.push(k)
          else limited = true
        }
      }
      for (let i = 0; i < bodyKeys.length; i += 96) {
        const docs = await Promise.all(bodyKeys.slice(i, i + 96).map((k) => request(s.docs.get(k))))
        for (const doc of docs) if (doc) check(byChat.get(doc.chat), doc.mid, doc.content)
      }
    }
    const rows = sortResults([...results.values()], sort)
    return {
      rows: rows.slice(offset, offset + limit),
      total: rows.length,
      ms: Math.round((performance.now() - start) * 10) / 10,
      inspected,
      limited,
    }
  })
}
async function candidatesFor(index, words, mode) {
  // Choose rare grams first. A fuzzy query includes both ends so that one typo is tolerated.
  if (mode === 'fuzzy') {
    const term = words.slice().sort((a, b) => b.length - a.length)[0]
    const gs = queryGrams(term, mode)
    const tests = term.length < 3 ? gs.slice(0, 1) : unique([gs[0], gs.at(-1)]).filter((x) => x !== undefined)
    const union = new Set()
    for (const k of tests) for (const key of await request(index.getAllKeys(k))) union.add(key)
    return union
  }
  const all = unique(
    words.flatMap((w) => {
      const gs = queryGrams(w, mode)
      return gs.length <= 6 ? gs : [gs[0], gs[1], gs[Math.floor(gs.length / 2)], gs.at(-2), gs.at(-1)]
    }),
  )
  if (!all.length) return []
  // Bounded probes avoid walking every posting for very frequent terms just to count them.
  const window = 384
  const samples = await Promise.all(all.map(async (k) => [k, await request(index.getAllKeys(k, window))]))
  samples.sort((a, b) => a[1].length - b[1].length)
  if (!samples[0][1].length) return []
  let possible =
    samples[0][1].length < window ? samples[0][1] : await request(index.getAllKeys(samples[0][0]))
  for (const [key, first] of samples.slice(1, 4)) {
    if (possible.length < 30) break
    const next = new Set(first.length < window ? first : await request(index.getAllKeys(key)))
    possible = possible.filter((k) => next.has(k))
  }
  return possible
}
export async function clearChats(owner, ids, bodyOnly = false) {
  const wanted = ids ? new Set(ids) : null
  return write(owner, ['chats', 'docs', 'bodies', 'kv', 'entryBodies'], async (s) => {
    let removed = 0
    const keys = wanted ? [...wanted] : await request(s.chats.getAllKeys())
    for (const key of keys) {
      const c = await request(s.chats.get(key))
      s.kv.delete('timings:' + key)
      if (!c) continue
      for (const table of [s.docs, s.bodies]) {
        for (const k of await request(table.index('byChat').getAllKeys(key)))
          if (!bodyOnly || !k.endsWith('|@')) table.delete(k)
      }
      if (bodyOnly) {
        c.order = []
        c.kinds = []
        c.attachments = []
        c.bodySeen = 0
        s.chats.put(c)
      } else s.chats.delete(key)
      removed++
    }
    if (!bodyOnly) {
      const space = await readSpace(s)
      space.bookmarks = space.bookmarks.filter((b) => {
        if (wanted && !wanted.has(b.chat)) return true
        s.entryBodies.delete(['bookmarks', b.id])
        return false
      })
      s.kv.put(space, 'space')
    }
    return removed
  })
}
// Local observation is separate from page-provided metadata and from message
// text. Deleting indexed content also removes these optional timing records.
export function timingRecords(owner, key, entry) {
  if (!validId(key) || !key.startsWith('chat:')) throw Error('缺少稳定的 Gemini 会话地址')
  const bucket = 'timings:' + key
  if (!entry) return read(owner, ['kv'], async (s) => (await request(s.kv.get(bucket))) || [])
  if (
    !validId(entry.mid) ||
    !validId(entry.sig) ||
    !Number.isSafeInteger(entry.at) ||
    entry.at <= 0 ||
    entry.at > Date.now() + 60000 ||
    !Number.isSafeInteger(entry.ms) ||
    entry.ms < 0 ||
    entry.ms > 86400000
  )
    throw Error('消息时间无效')
  return write(owner, ['kv', 'chats'], async (s) => {
    if (!(await request(s.chats.getKey(key)))) return false
    const list = (await request(s.kv.get(bucket))) || []
    const saved = { mid: entry.mid, sig: entry.sig, at: entry.at, ms: entry.ms }
    s.kv.put([...list.filter((t) => t.mid !== entry.mid).slice(-1023), saved], bucket)
    return true
  })
}
export async function saveEvent(owner, event) {
  const e = {
    id: validId(event.id) ? event.id : id(),
    at: Date.now(),
    model: clean(event.model, 100),
    kind: clean(event.kind, 50) || '聊天',
  }
  if (event.history) e.history = text(event.history, 30000)
  return write(owner, ['events', 'kv'], async (s) => {
    if (await request(s.events.getKey(e.id))) return false
    s.events.add(e)
    const cutoff = e.at - 31 * 86400000
    await walk(s.events.index('at'), IDBKeyRange.upperBound(cutoff), 'next', (_, cursor) => cursor.delete())
    return true
  })
}
export async function usage(owner, history = false, changes = false) {
  return read(owner, ['events', 'kv'], async (s) => {
    const now = Date.now(),
      start = now - 30 * 86400000
    const rows = await request(s.events.index('at').getAll(IDBKeyRange.lowerBound(start)))
    const totals = [0, 0, 0, 0],
      models = new Map(),
      trend = new Map(),
      days = localDay(now)
    for (const row of rows) {
      const key = row.model || '模型未知',
        day = localDay(row.at)
      const values = models.get(key) || [0, 0, 0, 0]
      for (const [i, is] of [
        day === days,
        now - row.at < 86400000,
        now - row.at < 604800000,
        true,
      ].entries()) {
        if (is) {
          totals[i]++
          values[i]++
        }
      }
      models.set(key, values)
      trend.set(day, (trend.get(day) || 0) + 1)
    }
    return {
      totals,
      changes: changes ? ((await request(s.kv.get('quotaChanges'))) || []).filter((q) => q.at >= start) : [],
      models: [...models],
      trend: [...trend],
      history: history
        ? rows
            .filter((r) => r.history)
            .slice(-50)
            .reverse()
        : [],
    }
  })
}
export async function backup(owner, full) {
  return read(owner, ALL, async (s) => {
    const space = await fullSpace(s)
    const chats = await request(s.chats.getAll())
    const base = {
      type: 'GeminiUltimate.library',
      version: 2,
      created: new Date().toISOString(),
      full: !!full,
      space,
    }
    if (!full)
      return {
        ...base,
        chats: chats.map((c) => ({
          id: c.id,
          path: c.path,
          title: c.title,
          tags: c.tags,
          folder: c.folder,
          manual: c.manual,
          star: c.star,
          pinned: c.pinned,
          modelLock: c.modelLock,
          modelLevel: c.modelLevel,
          note: c.note,
        })),
      }
    return { ...base, chats: chats.map(({ draft, ...c }) => c), bodies: await request(s.bodies.getAll()) }
  })
}
export async function restore(owner, data) {
  if (
    data?.type !== 'GeminiUltimate.library' ||
    data.version !== 2 ||
    !Array.isArray(data.chats) ||
    data.chats.length > 60000 ||
    (data.full && !Array.isArray(data.bodies))
  )
    throw Error('需要本扩展的资料库备份文件')
  const incoming = restoreSpace(data.space)
  const headers = data.chats.map((c) => ({
    ...normalizeLink(c),
    ...cleanMeta({ ...c, draft: undefined }),
    visited: Math.min(Date.now(), Number(c.visited) || 0),
  }))
  const chats = new Set(headers.map((c) => c.id))
  if (
    chats.size !== headers.length ||
    headers.some((c) => c.folder && !incoming.folders.some((f) => f.id === c.folder))
  )
    throw Error('会话重复或所属文件夹无效')
  const messages = data.full
    ? data.bodies.map((m) => {
        if (!chats.has(m.chat)) throw Error('正文没有对应的会话')
        const safe = safeMessage(m, m.chat)
        // Imported rich text is untrusted; only the allow-listed export renderer can interpret it.
        return safe
      })
    : []
  const grouped = new Map()
  const messageKeys = new Set()
  for (const m of messages) {
    if (messageKeys.has(m.key)) throw Error('备份内含重复消息，请检查原文件')
    messageKeys.add(m.key)
    if (!grouped.has(m.chat)) grouped.set(m.chat, [])
    grouped.get(m.chat).push(m)
  }
  if (data.full)
    for (const c of data.chats) {
      if (
        c.order !== undefined &&
        (!Array.isArray(c.order) ||
          c.order.some((mid) => !validId(mid) || !messageKeys.has(c.id + '|' + mid)) ||
          new Set(c.order).size !== c.order.length)
      )
        throw Error('备份的消息顺序或正文不完整')
    }
  return write(owner, ALL, async (s) => {
    const space = await fullSpace(s)
    for (const key of ['folders', 'links', 'rules', 'prompts', 'bookmarks']) {
      const map = new Map([...space[key], ...incoming[key]].map((e) => [e.id, e]))
      space[key] = [...map.values()]
    }
    const merged = restoreSpace({ ...space, models: incoming.models })
    merged.revision = space.revision + 1
    persistSpace(s, merged)
    for (const [i, head] of headers.entries()) {
      const old = await request(s.chats.get(head.id))
      const c = {
        ...(old || newChat(head, merged)),
        ...head,
        visited: Math.max(old?.visited || 0, head.visited),
      }
      const addition = grouped.get(c.id) || []
      const added = new Set(addition.map((m) => m.mid))
      const sequence = unique([...(data.chats[i].order || []).filter((k) => added.has(k)), ...added])
      c.order = mergeSequence(c.order, sequence)
      for (const m of addition) {
        if (await request(s.bodies.getKey(m.key))) continue
        s.bodies.put(m)
        s.docs.put(indexDoc(c.id, m.mid, m.plain || m.md))
        c.kinds = unique([...c.kinds, ...m.kinds])
        c.attachments = unique([...c.attachments, ...m.attachments])
        if (m.model) c.models = unique([...c.models, m.model])
      }
      s.chats.put(c)
      titleDoc(s, c)
    }
    return { chats: headers.length, bodies: messages.length }
  })
}
