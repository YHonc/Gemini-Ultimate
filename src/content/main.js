import { clean, hash, rpc } from '../shared/util.js'
import { normalizeOptions } from '../shared/config.js'
import { useLanguage, currentLanguage } from '../shared/locale.js'
import { emptySpace, routeInfo, inAccount } from '../shared/library.js'
import { quotaLabel } from '../shared/quota.js'
import { host, sheet, notice, el, formModal, label } from '../shared/ui.js'
import { Lifetime, Modules } from './lifecycle.js'
import { digest, accountHint, insertText, S } from './adapter.js'
import { monitor } from './watch.js'
import { mountTheme, paintBeforeLayout } from './theme.js'
import { mountPerformance, resourceSample, sampleFrames, warmThread } from './performance.js'
import { mountLibrary, currentRef } from './indexer.js'
import { mountHandle, mountLeft } from './rail.js'
import { mountLoading } from './loading.js'
import { mountPage } from './page.js'
import { mountActivity } from './activity.js'
import { mountUsage, forModel, summaryQuota } from './usage.js'
import { mountSelection, menu } from './selection.js'
import { mountQuickPrompts } from './quick-prompts.js'
import { mountTools } from './message-tools.js'
import { mountKeys, mountReading, mountDrafts, travel, jumpTo, closestTurn } from './reading.js'
import base from '../shared/base.css'
import tools from './tools.css'

const bootKey = Symbol.for('gemini-ultimate.v1')
let active = null,
  warm = null,
  prefs,
  prePaint = null,
  languageRevision = 0
const ref = () => routeInfo(location.href)
const loadCapture = () => import(chrome.runtime.getURL('capture.js'))
const loadPanel = () => import(chrome.runtime.getURL('panel.js'))

function workspace(opts) {
  const ui = host(),
    rootUI = ui.root
  sheet(rootUI, base + '\n' + tools)
  const toast = notice(rootUI)
  const bus = new EventTarget()
  const events = new Lifetime((e) => error('页面适配', e))
  const ctx = {
    node: ui.node,
    rootUI,
    toast,
    opts,
    events,
    prePaint,
    warm,
    rows: [],
    sideRows: [],
    route: ref(),
    routeVersion: 1,
    title: '',
    owner: '',
    temporary: true,
    model: '',
    desiredModel: '',
    modelLock: '',
    modelLevel: '',
    desiredLevel: '',
    choices: [],
    quotas: [],
    streaming: false,
    panelVisible: false,
    dark: false,
    space: emptySpace(),
    index: null,
    compat: '',
    foreign: new WeakSet(),
    waitingForChat: false,
    untrustedTitle: '',
    priorEditor: null,
    issues: new Map(),
    metrics: {
      scans: 0,
      mutations: 0,
      batches: 0,
      maxScan: 0,
      totalScan: 0,
      routeStart: 0,
      firstMessage: null,
      firstEditor: null,
      firstHistory: null,
      started: performance.now(),
    },
    listen: (life, name, fn) => life.on(bus, name, (e) => fn(e.detail)),
    emit: (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail })),
    error,
    task,
    open,
    settings: () => task(() => rpc('options')),
    capture: loadCapture,
    call,
    edit,
    move,
    configure: (patch) => rpc('settings', { patch }),
    refreshSpace,
    bookmark,
    exportJob,
    accountChanged,
    dispose,
    rowFor: (node) => (node ? ctx.rows.find((r) => r.node === node || r.node.contains(node)) : null),
    goto,
    menu: (rect, items, opts) => menu(ctx, rect, items, opts),
    jump: (row, anchor) => {
      ctx.releaseScroll?.()
      ctx.travelCursor = row
      jumpTo(row, anchor)
    },
    travel: (to) => travel(ctx, to),
    closest: () => closestTurn(ctx),
    insert: insertText,
    insertTemplate: async (entry, insert) => {
      const lib = await loadPanel()
      return lib.withVariables({ ...ctx, insert }, entry)
    },
    resources: () => resourceSample(ctx),
    frames: (life) => sampleFrames(life),
    quota: (name) => forModel(ctx, name),
    status,
    ref: () => currentRef(ctx),
    update,
    lifespan: (label) => new Lifetime((e) => error(label, e)),
  }
  const registry = new Modules(ctx)
  prePaint = null
  warm = null
  const safety = new Set()
  let panel,
    opening,
    desired,
    identityRevision = 0,
    ownerJob,
    resolvedSlot = '',
    accountSignature = '',
    disposed = false,
    reqSpace = 0,
    taking = false,
    needsStorage = false
  function error(name, e) {
    if (disposed) return
    const message = clean(e?.message || String(e), 200)
    if (/Extension context invalidated|扩展已更新/.test(message)) {
      dispose()
      return
    }
    ctx.issues.set(name, message)
    console.warn('[Gemini Ultimate] ' + name + ': ' + message)
    if (!safety.has(name)) {
      safety.add(name)
      toast(name + ' · ' + message, 'error')
    }
    ctx.emit('issue', name)
  }
  async function task(fn) {
    try {
      return await fn()
    } catch (e) {
      if (!disposed) toast(e.message || '操作未完成', 'error')
      return undefined
    }
  }
  function call(type, args = {}) {
    const owner = ctx.owner
    if (!owner || disposed) return Promise.reject(Error('正在识别本机空间，请稍后再试'))
    return rpc(type, { ...args, owner }).then((r) => {
      if (owner !== ctx.owner || disposed) throw Error('已切换账号，已停止原空间操作')
      return r
    })
  }
  async function refreshSpace() {
    if (!ctx.owner || disposed) return
    const ticket = ++reqSpace
    const value = await call('space', {
      compact: true,
      quick: ctx.opts.quickPrompts && ctx.opts.features.prompts,
    })
    if (ticket === reqSpace) {
      ctx.space = value
      ctx.emit('space')
    }
  }
  async function edit(kind, item, remove = false, before) {
    const next = await call('edit', {
      kind,
      item,
      remove,
      before,
      compact: true,
      quick: ctx.opts.quickPrompts && ctx.opts.features.prompts,
    })
    ++reqSpace
    ctx.space = next
    ctx.emit('space')
    return next
  }
  async function move(ids, folder) {
    if (!ids?.length) throw Error('请先选择对话')
    await ctx.catalogNow?.()
    return call('meta', { ids, patch: { folder } })
  }
  async function takeInsert() {
    if (taking || !ctx.owner || !ctx.editor || ctx.route?.shared || ctx.route?.key) return
    taking = true
    try {
      const value = await call('takeInsert')
      if (value && ctx.editor?.isConnected) {
        insertText(value)
        toast('引用已放入输入框，确认后即可发送')
      }
    } finally {
      taking = false
    }
  }
  async function accountChanged(raw = accountHint(), manual = '') {
    if (!needsStorage) return
    const slot = ref()?.slot || '0'
    if (slot !== resolvedSlot && ctx.owner && raw && accountSignature === 'user:' + hash(raw)) raw = ''
    const sig = raw ? 'user:' + hash(raw) : manual ? 'manual:' + hash(manual) : ''
    if (accountSignature === sig && resolvedSlot === slot && ctx.owner) return
    const stamp = ++identityRevision
    if (ctx.owner) {
      // An account label may change before the router replaces the previous person's DOM.
      // Discard only our references to it. Do not touch or copy site content while waiting.
      if (!ctx.temporary || slot !== resolvedSlot) {
        for (const row of ctx.rows) ctx.foreign.add(row.node)
        for (const node of ctx.lastAccountRows || []) ctx.foreign.add(node)
        for (const link of ctx.sideRows) ctx.foreign.add(link.node)
        for (const node of ctx.lastAccountSide || []) ctx.foreign.add(node)
        for (const node of document.querySelectorAll([S.quota, S.quotaSurface, S.notice, S.option].join(',')))
          ctx.foreign.add(node)
        ctx.waitingForChat = !!(ctx.rows.length || ctx.lastAccountRows?.length)
        ctx.untrustedTitle = document.title
        ctx.priorEditor = ctx.editor
        ctx.lastResponse = null
        ctx.travelCursor = null
        ctx.rows = []
        ctx.sideRows = []
        ctx.title = ''
        ctx.pendingJump = null
        ctx.emit('privacy')
      }
      ctx.closeMenu?.()
      panel?.destroy()
      panel = null
      for (const d of rootUI.querySelectorAll('dialog[open]')) d.close()
      ctx.routeVersion++
      ctx.owner = ''
      ctx.temporary = true
      ctx.quotas = []
      ctx.choices = []
      ctx.space = emptySpace()
      ctx.emit('space')
    }
    accountSignature = sig
    resolvedSlot = slot
    const salt = await rpc('salt')
    const value = raw || manual ? await digest(raw || 'manual:' + manual, salt) : ''
    if (disposed || stamp !== identityRevision) return
    const account = await rpc('context', { digest: raw ? value : '', manual: manual ? value : '', slot })
    if (disposed || stamp !== identityRevision) return
    ctx.owner = account.owner
    ctx.temporary = account.temporary
    await refreshSpace()
    if (disposed || stamp !== identityRevision) return
    ctx.emit('owner')
    if (ctx.waitingForChat || ctx.untrustedTitle) ctx.refresh?.()
    await takeInsert()
    if (ctx.opts.layout.startOpen && ctx.opts.features.workspace && !panel) await open('home')
  }
  ctx.selectSpace = () =>
    formModal(rootUI, {
      title: '选择本机空间',
      intro: el(
        'p',
        'confirm-body',
        '网页没有可识别的账号标记。填写一个只属于当前账号的空间名。下次需要手动输入同一个名字，临时记录不会自动合并。',
      ),
      fields: label(
        '本机空间名',
        el('input', { name: 'name', maxlength: 80, required: true, placeholder: '例如：个人学习' }),
      ),
      submit: '进入空间',
      save: async (data) => {
        const name = clean(data.get('name'), 80)
        if (!name) throw Error('请输入名称')
        await accountChanged('', name)
      },
    })
  async function open(target = 'home', args = {}) {
    if (!ctx.opts.features.workspace) {
      toast('右侧工作台已关闭', '', { name: '设置', run: ctx.settings })
      return
    }
    if (!ctx.route) {
      toast('请在 Gemini 对话页面打开')
      return
    }
    if (target === 'toggle' && panel?.visible()) {
      panel.close()
      return
    }
    desired = { target: target === 'toggle' ? 'home' : target, args }
    if (!panel) {
      if (!opening) opening = loadPanel()
      try {
        const code = await opening
        if (disposed || !ctx.opts.features.workspace) return
        if (!panel) panel = code.createPanel(ctx)
      } catch (e) {
        error('工作台', e)
        return
      } finally {
        opening = null
      }
    }
    if (desired) {
      const dest = desired
      desired = null
      await task(() => panel.open(dest.target, dest.args))
    }
  }
  ctx.closePanel = () => panel?.close()
  async function bookmark(row, selected) {
    if (!ctx.opts.features.bookmarks) throw Error('请先启用收藏')
    const link = currentRef(ctx)
    if (!link) throw Error('请等待对话生成稳定地址')
    const content = selected || (await ctx.capture()).captureMessage(row).md
    if (!content.trim()) throw Error('这条消息暂时没有可收藏的文字')
    const key = 'mark-' + hash(link.id + '|' + row.mid + '|' + content.slice(0, 50000))
    const prev = await call('entries', { kind: 'bookmarks', key })
    if (prev) {
      toast('这段内容已收藏', '', { name: '查看', run: () => open('stars') })
      return
    }
    await edit('bookmarks', { ...link, id: key, mid: row.mid, n: row.n, body: content })
    toast('已加入收藏', '', { name: '查看', run: () => open('stars') })
  }
  async function exportJob(scope, args = {}) {
    if (!ctx.opts.features.export) throw Error('对话导出已关闭')
    const job = { scope, ids: args.ids, folder: args.folder, title: args.title }
    if (scope === 'one' || scope === 'current') {
      const rows = scope === 'one' ? [args.row] : [...ctx.rows]
      if (!rows.length || !rows[0]) throw Error('当前页面还没有已加载的消息')
      const epoch = ctx.routeVersion
      const owner = ctx.owner
      const target = ctx.ref()
      const title = ctx.title
      const check = () => {
        if (
          disposed ||
          owner !== ctx.owner ||
          epoch !== ctx.routeVersion ||
          rows.some((r) => !r.node.isConnected)
        )
          throw Error('页面正在切换，请等对话稳定后再导出')
      }
      const lib = await ctx.capture()
      check()
      const messages = []
      for (let i = 0; i < rows.length; i++) {
        if (epoch !== ctx.routeVersion || !rows[i].node.isConnected)
          throw Error('页面正在切换，请等对话稳定后再导出')
        messages.push(lib.captureMessage(rows[i], { inlineImages: true }))
        if (i % 15 === 14) await new Promise((r) => setTimeout(r, 0))
      }
      check()
      const saved = target?.id ? await call('chat', { key: target.id }) : null
      check()
      job.source = {
        ...target,
        title,
        tags: saved?.tags || [],
        folder: saved?.folder || '',
        messages,
      }
      job.title = title
      if (scope === 'current')
        job.warn =
          (ctx.streaming ? '仍在生成，导出内容可能尚未完成。' : '') +
          '合并本页已加载消息与当前对话的本机快照。网页未加载且从未收录的历史消息无法导出。'
    }
    return call('preview', job)
  }
  function goto(item, hit) {
    const mid = hit?.mid || item.mid
    if (item.id === ctx.route?.key || item.chat === ctx.route?.key) {
      const row = ctx.rows.find((r) => r.mid === mid) || (!mid ? ctx.rows[0] : null)
      if (row) {
        ctx.jump(row)
        if (innerWidth < 880) panel?.close()
      } else toast('对话已打开，目标消息尚未加载')
      return
    }
    const url = inAccount(item.path, ctx.route?.home)
    if (!url) throw Error('对话地址无效')
    const u = new URL(url)
    if (mid && /^[\w:.-]{1,200}$/.test(mid)) u.hash = 'gu-message=' + encodeURIComponent(mid)
    location.assign(u.href)
  }
  const jumpFromURL = () => {
    if (!ctx.pendingJump) return
    const row = ctx.rows.find((r) => r.mid === ctx.pendingJump)
    if (!row) return
    ctx.pendingJump = null
    ctx.jump(row)
    if (location.hash.startsWith('#gu-message='))
      history.replaceState(history.state, '', location.pathname + location.search)
  }
  function status() {
    const q = summaryQuota(ctx)
    return {
      available: true,
      version: chrome.runtime.getManifest().version,
      enabled: true,
      temporary: ctx.temporary,
      model: ctx.model,
      quota: q,
      quotas: ctx.quotas.slice(0, 12),
      label: (q && q.label !== ctx.model && !forModel(ctx) ? q.label + ' · ' : '') + quotaLabel(q),
      count: ctx.rows.length,
      mode: ctx.perf?.mode || 'native',
      tagged: ctx.perf?.tagged || 0,
      panel: ctx.panelVisible,
      editor: !!ctx.editor,
      issues: ctx.issues.size,
      compat: ctx.compat,
      indexed: ctx.index?.done || 0,
      path: ctx.route?.view,
    }
  }
  function update(next) {
    const quickChanged =
      ctx.opts.quickPrompts !== next.quickPrompts || ctx.opts.features.prompts !== next.features.prompts
    // A preference change can replace the module before its debounced save runs.
    // Flush using the old identity and settings, just as for a page transition.
    if (
      (ctx.opts.features.reading &&
        (!next.features.reading || JSON.stringify(ctx.opts.reader) !== JSON.stringify(next.reader))) ||
      (ctx.opts.features.drafts && (!next.features.drafts || ctx.opts.restoreDraft !== next.restoreDraft))
    )
      ctx.emit('leaving')
    ctx.opts = next
    const f = next.features,
      c = registry.configure.bind(registry)
    const previousStorage = needsStorage
    needsStorage = !!(
      f.library ||
      f.search ||
      f.models ||
      f.prompts ||
      f.notes ||
      f.bookmarks ||
      f.export ||
      f.drafts ||
      f.quota ||
      f.stats ||
      (f.reading && next.reader.restore) ||
      next.keepHistory ||
      (f.selection && next.selectionOrder.includes('new'))
    )
    const observe =
      Object.entries(f).some(([key, value]) => value && !['shortcuts', 'theme'].includes(key)) ||
      (f.theme && next.look.theme !== 'native') ||
      next.keepHistory
    c('主题', [f.theme, next.look], mountTheme)
    c('页面显示', f.theme && next.look.theme !== 'native' && next.page, mountPage)
    c('性能', f.performance && next.mode !== 'native' && next.mode, mountPerformance)
    c(
      '资料库',
      (f.library || f.search || f.notes || f.models || (f.reading && next.reader.restore) || f.bookmarks) && [
        f.library,
        f.search,
        next.autoIndex,
      ],
      mountLibrary,
    )
    c('左侧文件夹', f.library && next.showFolders, mountLeft)
    c('加载预览', f.workspace && next.loadingPreview && [f.search], mountLoading)
    c(
      '快捷栏',
      f.workspace && [f, next.page.rail, next.layout.showHandle, next.layout.edge, next.keys, f.shortcuts],
      mountHandle,
    )
    c(
      '模型与用量',
      (f.quota || f.models || f.stats || f.drafts || next.keepHistory) && [
        f.quota,
        f.models,
        f.stats,
        f.drafts,
        next.quota,
        next.autoModel,
        next.keepHistory,
      ],
      mountUsage,
    )
    c(
      '划词',
      f.selection && [
        next.selectionOrder,
        next.selectionCustom,
        next.selectionTrigger,
        f.bookmarks,
        next.page.mergeActions,
      ],
      mountSelection,
    )
    c(
      '消息工具',
      (f.math || f.tables || f.copy || f.code || f.reading || f.export || f.bookmarks) && [
        f.math,
        f.tables,
        f.copy,
        f.code,
        f.reading,
        f.export,
        f.bookmarks,
        f.selection,
        next.page.mergeActions,
        next.mathMode,
        next.reader,
      ],
      mountTools,
    )
    c('阅读', f.reading && next.reader, mountReading)
    c(
      '消息统计',
      ((f.stats && Object.values(next.activity).some(Boolean)) || next.page.answerActions.length > 0) && [
        f.stats,
        next.activity,
        f.search,
        next.autoIndex,
        next.page.answerActions,
      ],
      mountActivity,
    )
    c('草稿', f.drafts && [next.restoreDraft], mountDrafts)
    c('快捷模板', f.prompts && next.quickPrompts, mountQuickPrompts)
    c('快捷键', f.shortcuts && [f, next.keys], mountKeys)
    c('页面适配', observe, monitor)
    if (!f.workspace && panel) {
      panel.destroy()
      panel = null
    }
    if (!needsStorage && previousStorage) {
      identityRevision++
      ctx.owner = ''
      ctx.space = emptySpace()
      ctx.temporary = true
      ctx.quotas = []
    }
    if (needsStorage && !previousStorage && ownerJob) events.run(accountChanged)
    if (needsStorage && ctx.owner && quickChanged) events.run(refreshSpace)
    ctx.emit('settings', next)
  }
  function dispose() {
    if (disposed) return
    ctx.emit('leaving')
    disposed = true
    ctx.closeMenu?.()
    panel?.destroy()
    registry.dispose()
    events.dispose()
    toast.clear()
    ui.node.remove()
    if (active === ctx) active = null
  }
  const hashParams = new URLSearchParams(location.hash.slice(1))
  ctx.pendingJump = hashParams.get('gu-message')
  ctx.listen(events, 'rows', jumpFromURL)
  ctx.listen(events, 'controls', takeInsert)
  ctx.listen(events, 'route', () => {
    if (ref()?.slot !== resolvedSlot) events.run(accountChanged)
    ctx.compat = ''
    ctx.lastResponse = null
  })
  if (ctx.pendingJump)
    events.later(() => {
      if (ctx.pendingJump) {
        toast('目标消息尚未加载，请在 Gemini 中加载更早的对话')
        ctx.pendingJump = null
      }
    }, 10000)
  events.on(window, 'pagehide', (e) => {
    if (e.persisted) return
    ctx.emit('leaving')
  })
  update(opts)
  ownerJob = accountChanged()
    .then(() => {
      if (hashParams.get('gu-open') === 'model' && !disposed) open('model')
    })
    .catch((e) => error('本机资料库', e))
  return ctx
}

function apply(raw) {
  prefs = normalizeOptions(raw)
  if (!prefs.enabled || !ref()) {
    warm?.clear()
    warm = null
    prePaint?.release()
    prePaint = null
    active?.dispose()
    return
  }
  if (!active) active = workspace(prefs)
  else active.update(prefs)
}
async function localizeAndApply(next) {
  const version = ++languageRevision
  if (next.language !== currentLanguage()) {
    try {
      if (!(await useLanguage(next.language)) || version !== languageRevision) return
      active?.dispose()
    } catch (e) {
      console.warn('[Gemini Ultimate] Locale unavailable', e.message)
    }
  } else await useLanguage(next.language)
  if (version !== languageRevision) return
  apply(next)
}
async function bootstrap() {
  const { prefs: initial } = await chrome.storage.local.get('prefs')
  let latest = normalizeOptions(initial)
  let starting = true
  const early = () => {
    warm?.clear()
    warm = null
    prePaint?.release()
    prePaint = null
    if (!ref()) return
    try {
      warm = warmThread(latest)
      prePaint = paintBeforeLayout(latest)
    } catch (e) {
      console.warn('[Gemini Ultimate] 首屏样式未就绪', e.message)
    }
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (changes.prefs) {
      latest = normalizeOptions(changes.prefs.newValue)
      if (starting) early()
      else localizeAndApply(latest).catch((e) => console.error('[Gemini Ultimate] Settings:', e.message))
    }
    const event = changes.change?.newValue
    if (active && event?.owner === active.owner) {
      const ctx = active
      if (['space', 'restore', 'erase'].includes(event.area)) ctx.events.run(ctx.refreshSpace)
      ctx.emit('recordChanged', event.area)
    }
  })
  if (document.readyState === 'loading') {
    early()
    await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
  }
  starting = false
  await localizeAndApply(latest)
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || !message?.gu) return
    if (message.gu === 'status') {
      reply(active ? active.status() : { available: true, enabled: prefs.enabled })
      return
    }
    if (!active) {
      reply({ ok: false, error: '请启用扩展并打开 Gemini 对话页' })
      return
    }
    const ctx = active
    const run = async () => {
      if (message.gu === 'export') await ctx.exportJob('current')
      else if (message.gu === 'open') await ctx.open(message.section || 'home')
      else if (message.gu === 'usage') return ctx.call('usage')
      else if (message.gu === 'read') ctx.toggleReading?.()
      else if (message.gu === 'refresh') ctx.refresh?.()
      return { ok: true }
    }
    run().then(reply, (e) => reply({ ok: false, error: e.message }))
    return true
  })
  window.navigation?.addEventListener('currententrychange', () => {
    if (!chrome.runtime?.id) return active?.dispose()
    if (!active && prefs.enabled && ref()) apply(prefs)
    if (active && !ref()) active.dispose()
  })
}
if (!globalThis[bootKey]) {
  globalThis[bootKey] = true
  bootstrap().catch((e) => console.error('[Gemini Ultimate] 初始化失败', e.message))
}
