import { normalizeOptions, patchOptions } from '../shared/config.js'
import { clean, id, text } from '../shared/util.js'
import { routeInfo } from '../shared/library.js'
import { quotaKey, estimate, quotaSnapshot } from '../shared/quota.js'
import * as db from './db.js'
import { serveFiles } from '../shared/transfer.js'

const session = chrome.storage.session,
  local = chrome.storage.local
const site = 'https://gemini.google.com'
const own = chrome.runtime.getURL('')
const sessionKey = (tab) => 'tab:' + tab
const pending = new Map()
function serial(key, fn) {
  const last = pending.get(key) || Promise.resolve()
  const job = last.catch(() => {}).then(fn)
  pending.set(key, job)
  const clear = () => {
    if (pending.get(key) === job) pending.delete(key)
  }
  job.then(clear, clear)
  return job
}
async function options(patch, reset = false) {
  return serial('prefs', async () => {
    const { prefs } = await local.get('prefs')
    const value = normalizeOptions(reset ? null : prefs)
    const next = patch ? patchOptions(value, patch) : value
    if (reset || patch || prefs?.version !== next.version) await local.set({ prefs: next })
    return next
  })
}
async function identity(m, tab) {
  return serial('tab' + tab, async () => {
    const k = sessionKey(tab)
    const previous = (await session.get(k))[k]
    let owner
    if (/^[a-f0-9]{48}$/.test(m.digest)) owner = 'user-' + m.digest
    else if (m.manual && /^[a-f0-9]{48}$/.test(m.manual)) owner = 'manual-' + m.manual
    else if (previous?.owner?.startsWith('temp-') && previous.slot === m.slot && !m.rotate)
      owner = previous.owner
    else owner = 'temp-' + id()
    if (previous?.owner !== owner || previous.slot !== m.slot) {
      await session.set({ [k]: { owner, slot: m.slot } })
      if (previous?.owner?.startsWith('temp-')) await discardUnused(previous.owner)
    }
    return owner
  })
}
function discardUnused(owner) {
  if (!owner?.startsWith('temp-')) return
  return serial('cleanup:' + owner, async () => {
    const entries = await session.get(null)
    const inUse = Object.entries(entries).some(
      ([k, v]) => (k.startsWith('tab:') || k.startsWith('preview:')) && v?.owner === owner,
    )
    if (!inUse) await db.discard(owner)
  })
}
async function signal(owner, area) {
  await local.set({ change: { owner, area, revision: id() } })
}
async function maintenance(owner, prefs) {
  if (!prefs.retention) return
  const limit = Date.now() - prefs.retention * 86400000
  const old = await db.write(owner, ['chats', 'kv'], async (s) => {
    if (Date.now() - ((await db.request(s.kv.get('lastTrim'))) || 0) < 86400000) return []
    s.kv.put(Date.now(), 'lastTrim')
    const stale = []
    await db.walk(s.chats, null, 'next', (c) => {
      if (c.order.length && !c.star && !c.pinned && (c.visited || c.updated) < limit) stale.push(c.id)
    })
    return stale
  })
  if (old.length) await db.clearChats(owner, old, true)
}
async function claim(owner, chat, tab, free = false) {
  const key = 'lease:' + owner + ':' + chat
  return serial(key, async () => {
    const lease = (await session.get(key))[key]
    if (free) {
      if (lease?.tab === tab) await session.remove(key)
      return true
    }
    if (lease && lease.tab !== tab && lease.until > Date.now()) return false
    await session.set({ [key]: { tab, until: Date.now() + 45000 } })
    return true
  })
}
async function storeQuota(owner, item, removeKey) {
  return db.write(owner, ['kv'], async (s) => {
    const rows = (await db.request(s.kv.get('quotas'))) || []
    const key = removeKey || quotaKey(item)
    const rest = rows.filter((row) => quotaKey(row) !== key)
    if (!removeKey) rest.unshift(item)
    const next = rest.slice(0, 60)
    s.kv.put(next, 'quotas')
    const sample = removeKey
      ? null
      : quotaSnapshot(
          item,
          rows.find((v) => quotaKey(v) === key),
        )
    if (sample || removeKey) {
      const cutoff = Date.now() - 30 * 86400000
      const saved = (await db.request(s.kv.get('quotaChanges'))) || []
      const history = saved.filter((q) => q.at >= cutoff && (!removeKey || quotaKey(q) !== key))
      if (sample) history.unshift(sample)
      s.kv.put(history.slice(0, 120), 'quotaChanges')
    }
    return next
  })
}
async function previewJob(owner, m) {
  const token = id()
  const record = {
    source: m.source || null,
    ids: m.ids || null,
    folder: m.folder,
    scope: m.scope,
    title: clean(m.title),
    warn: clean(m.warn, 380),
    time: Date.now(),
  }
  if (!['one', 'current', 'selected', 'folder', 'all'].includes(record.scope)) throw Error('请选择导出范围')
  const dbKey = 'job:' + token
  const binding = 'preview:' + token
  await session.set({ [binding]: { owner, tab: -1 } })
  try {
    await db.write(owner, ['kv'], async (s) => {
      await db.walk(s.kv, IDBKeyRange.bound('job:', 'job:\uffff'), 'next', (job, c) => {
        if (Date.now() - job.time > 3600000) c.delete()
      })
      s.kv.put(record, dbKey)
    })
    const tab = await chrome.tabs.create({ url: chrome.runtime.getURL('preview.html') + '#' + token })
    await session.set({ [binding]: { owner, tab: tab.id } })
    return true
  } catch (e) {
    await session.remove(binding)
    try {
      await db.write(owner, ['kv'], (s) => s.kv.delete(dbKey))
    } finally {
      await discardUnused(owner)
    }
    throw e
  }
}
async function getJob(token, tab) {
  for (let i = 0; i < 3; i++) {
    const j = (await session.get('preview:' + token))['preview:' + token]
    if (j?.tab === tab) {
      const job = await db.read(j.owner, ['kv'], (s) => db.request(s.kv.get('job:' + token)))
      if (!job || Date.now() - job.time > 3600000) throw Error('预览已过期，请重新打开')
      return { owner: j.owner, job }
    }
    await new Promise((r) => setTimeout(r, 70))
  }
  throw Error('预览标签页已失效，请从 Gemini 中重新打开')
}
async function handle(m, sender) {
  if (sender.id !== chrome.runtime.id || !m || typeof m.type !== 'string') throw Error('请求来源无效')
  const ext = sender.url?.startsWith(own)
  const page = sender.origin === site || sender.url?.startsWith(site + '/')
  const tab = sender.tab?.id
  if (!ext && (!page || tab === undefined || sender.frameId !== 0)) throw Error('仅为 Gemini 主页面提供服务')
  if (m.type === 'settings') return options(m.patch, !!m.reset)
  if (m.type === 'options') {
    await chrome.runtime.openOptionsPage()
    return true
  }
  if (m.type === 'salt')
    return serial('salt', async () => {
      const { salt } = await local.get('salt')
      if (salt) return salt
      const value = id()
      await local.set({ salt: value })
      return value
    })
  if (m.type === 'context' && page) {
    const owner = await identity(m, tab)
    const prefs = await options()
    if (prefs.enabled && prefs.features.search) await maintenance(owner, prefs)
    return { owner, temporary: owner.startsWith('temp-') }
  }
  if (m.type === 'hello') return { version: chrome.runtime.getManifest().version }
  if (m.type === 'job' && ext) {
    const { owner, job } = await getJob(m.token, tab)
    const plan = job.source ? {} : await db.exportPlan(owner, job)
    const space = await db.spaceOf(owner, true)
    return { job: { ...job, ids: undefined }, ...plan, folders: space.folders }
  }
  if (m.type === 'jobChat' && ext) {
    const { owner, job } = await getJob(m.token, tab)
    if (m.items) return db.exportBatch(owner, job, m.items)
    if (job.scope !== 'current' || !m.key || m.key !== job.source?.id) throw Error('该对话不属于当前导出批次')
    return db.loadChat(owner, m.key, true)
  }
  if (!page) throw Error('请在 Gemini 标签页中打开资料库')
  const k = sessionKey(tab)
  const ctx = (await session.get(k))[k]
  const owner = ctx?.owner
  if (!owner || owner !== m.owner) throw Error('账号已切换，请在当前空间重试')
  // On same-document navigation, Edge can keep sender.url at the document's
  // *original* address. Use the browser-supplied top-level tab address when
  // available, then require the active account slot and conversation key.
  const currentRoute = () => {
    const route = routeInfo(sender.tab?.url || sender.url)
    return route && route.slot === ctx.slot ? route : null
  }
  const notify = async (job, area = 'library') => {
    const value = await job
    await signal(owner, area)
    return value
  }
  switch (m.type) {
    case 'space':
      return db.spaceOf(owner, m.compact, m.quick)
    case 'entries':
      return db.collection(owner, m.kind, m)
    case 'edit':
      return notify(db.updateSpace(owner, m.kind, m.item, m.remove, m.before, m.compact, m.quick), 'space')
    case 'catalog': {
      const changed = await db.catalog(owner, m.refs, m.active)
      if (changed) await signal(owner, 'catalog')
      return changed
    }
    case 'claim':
      return claim(owner, m.key, tab, m.free)
    case 'index': {
      const change = await db.upsert(owner, m.ref, m.items, m.order, m.observed)
      if (m.finished) await signal(owner, 'index')
      return change
    }
    case 'chat':
      return db.loadChat(owner, m.key, !!m.full)
    case 'excerpt': {
      const route = currentRoute()
      if (!route?.key || route.shared || route.key !== m.key || owner.startsWith('temp-')) return null
      return db.lastExcerpt(owner, m.key)
    }
    case 'meta':
      if (Object.keys(m.patch || {}).length === 1 && Object.hasOwn(m.patch, 'progress'))
        return db.updateChats(owner, m.ids, m.patch)
      return notify(db.updateChats(owner, m.ids, m.patch, !!m.addTags), 'meta')
    case 'search':
      return db.findChats(owner, m.params)
    case 'stats':
      return db.statsOf(owner)
    case 'remove':
      return notify(db.clearChats(owner, m.ids, m.bodyOnly), 'index')
    case 'usage':
      return db.usage(owner, !!m.history, !!m.changes)
    case 'timings': {
      const route = currentRoute()
      if (!route?.key || route.shared || route.key !== m.key) return m.entry ? false : []
      return db.timingRecords(owner, m.key, m.entry)
    }
    case 'event':
      return notify(db.saveEvent(owner, m.event), 'usage')
    case 'quotas':
      return db.read(owner, ['kv'], async (s) => (await db.request(s.kv.get('quotas'))) || [])
    case 'quota':
      return notify(storeQuota(owner, m.item, m.removeKey), 'quota')
    case 'estimate':
      return notify(storeQuota(owner, estimate(m.label, m.total, m.used, m.reset)), 'quota')
    case 'backup':
      return db.backup(owner, m.full)
    case 'restore':
      return notify(db.restore(owner, m.data), 'restore')
    case 'preview':
      return previewJob(owner, m)
    case 'new': {
      const info = currentRoute()
      if (!info) throw Error('未找到新对话入口')
      const url = site + info.home
      const next = await chrome.tabs.create({ url, active: true })
      await session.set({
        ['insert:' + next.id]: {
          at: Date.now(),
          text: text(m.prompt, 100000),
          owner,
          temporary: ctx.owner.startsWith('temp-'),
          slot: info.slot,
        },
      })
      return true
    }
    case 'takeInsert': {
      const key = 'insert:' + tab
      const payload = (await session.get(key))[key]
      if (!payload || payload.slot !== currentRoute()?.slot) return ''
      if (payload.owner !== owner && !(payload.temporary && owner.startsWith('temp-'))) return ''
      await session.remove(key)
      return Date.now() - payload.at < 90000 ? payload.text : ''
    }
    case 'scratch': {
      const name = 'scratch:' + text(m.key, 160)
      if (m.value !== undefined)
        return db.write(owner, ['kv'], (s) => {
          if (m.value) s.kv.put(text(m.value, 200000), name)
          else s.kv.delete(name)
          return true
        })
      return db.read(owner, ['kv'], (s) => db.request(s.kv.get(name)))
    }
    case 'erase': {
      if (m.kind === 'usage')
        await db.write(owner, ['kv', 'events'], (s) => {
          s.kv.delete('quotas')
          s.kv.delete('quotaChanges')
          s.events.clear()
        })
      else if (m.kind === 'drafts')
        await db.write(owner, ['kv', 'events'], async (s) => {
          await db.walk(s.kv, IDBKeyRange.bound('scratch:', 'scratch:\uffff'), 'next', (_, c) => c.delete())
          await db.walk(s.events, null, 'next', (r, c) => {
            if (r.history) {
              delete r.history
              c.update(r)
            }
          })
        })
      else if (m.kind === 'all') await db.discard(owner)
      else throw Error('清理类型无效')
      await signal(owner, 'erase')
      return true
    }
    default:
      throw Error('不支持的扩展操作')
  }
}
chrome.runtime.onConnect.addListener((port) => {
  serveFiles(port, handle).catch((e) => console.warn('文档传输失败', e.message))
})
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handle(message, sender).then(
    (value) => reply({ ok: true, value }),
    (e) => reply({ ok: false, error: clean(e.message || '操作失败', 270) }),
  )
  return true
})
chrome.runtime.onInstalled.addListener(() => {
  options().catch((e) => console.error('Settings migration:', e.message))
})
async function tidy(tab) {
  const entries = await session.get(null)
  const keys = [sessionKey(tab), 'insert:' + tab]
  const owners = new Set([entries[sessionKey(tab)]?.owner])
  for (const [key, v] of Object.entries(entries)) {
    if (key.startsWith('lease:') && (v.tab === tab || v.until < Date.now())) keys.push(key)
    if (key.startsWith('preview:') && v.tab === tab) {
      keys.push(key)
      owners.add(v.owner)
      await db.write(v.owner, ['kv'], (s) => s.kv.delete('job:' + key.slice(8)))
    }
  }
  await session.remove(keys)
  for (const owner of owners) await discardUnused(owner)
}
chrome.tabs.onRemoved.addListener((tab) => {
  serial('tidy', () => tidy(tab)).catch((e) => console.warn('清理临时空间失败', e.message))
})
chrome.runtime.onStartup.addListener(() => {
  indexedDB
    .databases()
    .then((list) =>
      Promise.all(
        list
          .filter((d) => d.name?.startsWith('gemini-ultimate-temp-'))
          .map((d) => db.discard(d.name.slice('gemini-ultimate-'.length))),
      ),
    )
    .catch((e) => console.warn(e.message))
})
