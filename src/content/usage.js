import {
  S,
  all,
  one,
  visible,
  modelChoices,
  modelButton,
  modelName,
  levelChoices,
  levelButton,
  textInEditor,
  readText,
  editing,
  hostNode,
  nativeSettings,
  usageMenuEntry,
} from './adapter.js'
import {
  parseQuota,
  quotaKey,
  quotaLabel,
  quotaChange,
  effectiveQuota,
  resetLabel,
  quotaSources,
} from '../shared/quota.js'
import { clean, id, sleep, hash } from '../shared/util.js'
import { modelParts, modelFits, modelKey, preferenceText, levelName } from '../shared/model.js'
import { host, el, sheet, icon } from '../shared/ui.js'
import { syncHost } from './theme.js'

import { usagePanels, panelReadings, standaloneReadings, discardUsageRows } from './limit-panel.js'
const priority = (q) => (q.source === 'estimate' ? 0 : q.source === 'panel' ? 2 : 1)
export function forModel(ctx, name = ctx.model) {
  if (!name) return null
  const short = modelParts(name).name
  const model = ctx.choices.find((ch) => ch.name === short || ch.alias === short || ch.sub === short)
  const names = new Set([name, short, model?.name, model?.alias, model?.sub].filter(Boolean))
  return (
    ctx.quotas
      .filter((q) => !q.feature && (names.has(q.label) || names.has(q.label.replace(/ 用量$/, ''))))
      .map((q) => effectiveQuota(q))
      .sort(
        (x, y) =>
          Number(!!x.stale) - Number(!!y.stale) ||
          Number(x.source === 'estimate') - Number(y.source === 'estimate') ||
          (x.window && y.window && x.window !== y.window
            ? Number(!!(y.exhausted || y.unavailable)) - Number(!!(x.exhausted || x.unavailable)) ||
              (x.percent ?? 101) - (y.percent ?? 101)
            : 0) ||
          y.at - x.at ||
          priority(y) - priority(x),
      )[0] || null
  )
}
export function summaryQuota(ctx) {
  const direct = forModel(ctx)
  if (direct && !direct.stale && direct.source !== 'estimate') return direct
  const generic = ctx.quotas
    .map((q) => effectiveQuota(q))
    .filter(
      (q) =>
        q.source === 'panel' &&
        !q.stale &&
        !q.feature &&
        /用量限[制额額]|时段|時段|当前|目前|本次会话|本周|每周|每週|本週|每天|每日|小时|小時|session|weekly|this week|daily|hours?|current usage|usage limits?/i.test(
          q.label,
        ),
    )
  return (
    generic.find((q) => q.exhausted) ||
    generic.find((q) => !/周|週|weekly|this week/i.test(q.label)) ||
    generic[0] ||
    direct
  )
}
export function mountUsage(ctx, life) {
  let updating = false,
    queued = false,
    widget,
    button,
    expiry,
    cached = new Map()
  let choiceTime = 0,
    restoring = false,
    restoreStamp = '',
    lastIntent = null,
    pendingTimer,
    streamStart = 0,
    pendingTurn = null
  let pendingModel = '',
    allowedOwner = '',
    lastName = ctx.model,
    lastChange = 0
  const flags = ctx.opts.features
  const alert = (message) => {
    if (ctx.opts.quota.alerts) ctx.toast(message)
  }
  const consume = (fn) => async () => {
    try {
      await fn()
    } catch (e) {
      ctx.error('模型偏好', e)
    }
  }
  const ready = () => life.active && ctx.owner && ctx.owner === allowedOwner
  async function loadQuotas() {
    const owner = ctx.owner
    if (!owner || !flags.quota) return
    const q = await ctx.call('quotas')
    if (owner !== ctx.owner || !life.active) return
    ctx.quotas = q || []
    draw()
    ctx.emit('quota')
  }
  function draw() {
    const pos = ctx.opts.quota.position,
      mode = ctx.opts.quota.style
    expiry?.()
    const item = summaryQuota(ctx)
    const nearest = ctx.quotas
      .filter((q) => !effectiveQuota(q).stale)
      .map((q) => q.reset || q.at + 12 * 3600000)
      .filter((t) => t > Date.now())
      .sort((a, b) => a - b)[0]
    if (flags.quota && nearest && !document.hidden)
      expiry = life.later(
        () => {
          ctx.emit('quota')
          draw()
        },
        Math.max(100, Math.min(nearest - Date.now() + 30, mode === 'detail' ? 60000 : 2147483000)),
      )
    if (
      !flags.quota ||
      ['sidebar', 'popup'].includes(pos) ||
      !ctx.route ||
      ctx.route.shared ||
      ctx.route.view === 'usage' ||
      (pos === 'input' && ctx.opts.features.stats && ctx.opts.activity.summary && ctx.rows.length)
    ) {
      widget?.node.remove()
      return
    }
    const target =
      pos === 'left'
        ? one('[data-test-id="overflow-container"]', ctx.side) || one(S.sideSlot, ctx.side) || ctx.side
        : pos === 'model'
          ? ctx.trigger?.parentElement
          : ctx.editor?.closest('input-area-v2,.input-area-container,input-container')
    if (!target || target.closest('[contenteditable=true]')) {
      widget?.node.remove()
      return
    }
    if (!widget) {
      widget = host('gu-quota', target)
      sheet(
        widget.root,
        ':host{display:inline-flex;vertical-align:middle;max-width:100%;align-items:center;font:12px/1.4 "Segoe UI","Microsoft YaHei UI",sans-serif;z-index:3;pointer-events:auto}button{display:flex;align-items:center;gap:6px;cursor:pointer;border:0;background:color-mix(in srgb,var(--gu-quota,#14705d) 9%,transparent);color:var(--gu-quota,#14705d);font:inherit;border-radius:12px;padding:5px 10px;max-width:100%;white-space:nowrap}button:hover{filter:contrast(1.15)}button[data-warn]{color:#b16026}progress{width:48px;height:5px;accent-color:currentColor}:host([data-dark]) button{color:var(--gu-quota,#9ce1cd)}',
      )
      button = el('button', { type: 'button', onclick: () => ctx.open('model') })
      widget.root.append(button)
    }
    if (widget.node.parentElement !== target) target.append(widget.node)
    widget.node.toggleAttribute('data-attached', pos === 'input')
    syncHost(widget.node, ctx.opts.look, ctx.dark)
    const display =
      (item && item.label !== ctx.model && !forModel(ctx) ? item.label + ' · ' : '') + quotaLabel(item, mode)
    button.title = [
      ctx.model || '模型未知',
      item ? quotaSources[item.source] : '可打开 Gemini 设置中的用量限制',
      item?.hint,
      resetLabel(item),
    ]
      .filter(Boolean)
      .join('\n')
    button.toggleAttribute('data-warn', !!(item?.near || item?.exhausted || item?.unavailable))
    button.replaceChildren(icon('pie', 14), display)
    if (mode === 'bar' && item?.percent != null)
      button.append(el('progress', { max: 100, value: item.percent, 'aria-label': '剩余额度百分比' }))
    if (mode === 'detail' && item?.reset)
      button.append(document.createTextNode(' · ' + resetLabel(item).split(' · ')[0]))
  }
  async function scan() {
    if (!ready() || document.hidden || !flags.quota) return
    if (updating) {
      queued = true
      return
    }
    updating = true
    const owner = ctx.owner
    try {
      const fresh = []
      const panels = usagePanels(ctx)
      const page = ctx.route?.view === 'usage'
      for (const root of panels) {
        const items = page ? standaloneReadings(root, ctx.foreign) : panelReadings(root)
        fresh.push(...items)
      }
      if (panels.length && !fresh.length && !ctx.unreadableQuota) {
        ctx.unreadableQuota = true
        ctx.emit('quota')
      } else if (fresh.length && ctx.unreadableQuota) {
        ctx.unreadableQuota = false
        ctx.emit('quota')
      }
      for (const n of page ? [] : all(S.notice)) {
        if (
          ctx.foreign.has(n) ||
          panels.some((root) => root.contains(n)) ||
          n.closest(S.turn + ',' + S.quota + ',message-content,[data-gu-ui],[contenteditable=true]') ||
          !visible(n)
        )
          continue
        const s = clean(n.innerText, 420)
        if (
          !/limit|quota|剩余|剩餘|用量|额度|額度|上限|配额|配額|usage|remaining|(?:prompts?|messages?|requests?|credits?|responses?) left|(?:model|模型).*(?:不可用|unavailable)|已用完|已用\s*\d+\s*次|已使用\s*\d+\s*次/i.test(
            s,
          )
        )
          continue
        const known = ctx.choices?.find((o) => s.includes(o.name))
        const isFeature =
          /Deep Research|深度研究|深入研究|图片生成|图像生成|video generation|image generation|文件上传|视频生成|AI credits/i.test(
            s,
          )
        const result = parseQuota(s, {
          label: n.dataset.quotaLabel || known?.name || (isFeature ? '' : ctx.model),
        })
        if (result) fresh.push(result)
      }
      const present = new Set(fresh.map(quotaKey))
      for (const k of cached.keys()) if (!present.has(k)) cached.delete(k)
      for (const q of fresh) {
        if (ctx.owner !== owner || !ready()) return
        const key = quotaKey(q),
          sig = JSON.stringify([q.source, q.hint, q.percent, q.remaining, q.exhausted])
        const before = ctx.quotas.find((row) => quotaKey(row) === key)
        if (cached.get(key) === sig) continue
        const change = quotaChange(before, q, ctx.opts.quota.warn)
        const next = await ctx.call('quota', { item: q })
        if (ctx.owner !== owner) return
        cached.set(key, sig)
        ctx.quotas = next
        if (change) alert(q.label + ' · ' + change)
        draw()
        ctx.emit('quota')
      }
    } finally {
      updating = false
      if (queued) {
        queued = false
        scheduleScan()
      }
    }
  }
  const scheduleScan = life.debounce(scan, 240)
  function modelsAvailable() {
    const choices = modelChoices().filter((o) => !ctx.foreign.has(o.node))
    if (!choices.length) return
    const next = choices.map(({ name, disabled, sub, active, alias, primary }) => ({
      name,
      primary,
      disabled,
      sub,
      active,
      // Host menus sometimes mark the focused item active as well as the
      // checked radio. Only real menu labels are aliases of a model.
      alias: alias || '',
    }))
    if (JSON.stringify(next) === JSON.stringify(ctx.choices)) return
    ctx.choices = next
    ctx.emit('choices')
  }
  async function discover() {
    const b = modelButton(),
      owner = ctx.owner,
      epoch = ctx.routeVersion
    if (!flags.models || !ready() || restoring || !b || !visible(b) || ctx.streaming) return
    const valid = () => life.active && ctx.owner === owner && epoch === ctx.routeVersion && !document.hidden
    const opened = !modelChoices().length && b.getAttribute('aria-expanded') !== 'true'
    const when = Date.now()
    if (opened) b.click()
    for (let i = 0; i < 14 && valid() && !modelChoices().length; i++) await sleep(70)
    if (!valid()) return
    modelsAvailable()
    if (
      opened &&
      choiceTime < when &&
      b.isConnected &&
      (modelChoices().length || b.getAttribute('aria-expanded') === 'true')
    )
      b.click()
    return ctx.choices.length
  }
  async function choose(target, { automatic = false, level = '' } = {}) {
    const parts = modelParts(target, level)
    target = parts.name
    level = parts.level
    const generation = ctx.routeVersion,
      owner = ctx.owner
    if (!flags.models || !target || !ready() || restoring) return
    if (modelFits(ctx.model, target, level, ctx.choices)) return true
    const q = forModel(ctx, target)
    if (q && q.source !== 'estimate' && (q.exhausted || q.unavailable)) {
      offer(target + ' 已达上限或不可用')
      return false
    }
    let b = modelButton()
    if (!b || !visible(b)) throw Error('没有找到 Gemini 模型选择器')
    if (ctx.streaming) throw Error('正在生成回答，请稍后再切换')
    restoring = true
    let opened = false
    const when = Date.now()
    const valid = () =>
      life.active &&
      !document.hidden &&
      !ctx.streaming &&
      owner === ctx.owner &&
      generation === ctx.routeVersion &&
      choiceTime <= when
    const dismiss = () => {
      if (opened && b?.isConnected && (modelChoices().length || b.getAttribute('aria-expanded') === 'true'))
        b.click()
    }
    try {
      let items = modelChoices()
      if (!items.length) {
        b.click()
        opened = true
      }
      for (let i = 0; i < 9 && !items.length && valid(); i++) {
        await sleep(90)
        items = modelChoices()
      }
      if (!valid()) return false
      modelsAvailable()
      const hits = items.filter((o) =>
        [o.name, o.alias, o.primary].some((n) => n && modelKey(n) === modelKey(target)),
      )
      const pick = hits.length === 1 ? hits[0] : null
      if (!pick || pick.disabled) {
        dismiss()
        offer('当前菜单中' + (pick ? '不可使用' : '未找到') + '“' + target + '”')
        return false
      }
      if (automatic && choiceTime > Date.now() - 2500) {
        dismiss()
        return false
      }
      if (!modelFits(modelName(), target, '', ctx.choices)) {
        pick.node.click()
        for (let i = 0; i < 16 && valid(); i++) {
          await sleep(75)
          if (modelFits(modelName(), target, '', ctx.choices)) break
        }
      }
      if (!valid()) return false
      if (!modelFits(modelName(), target, '', ctx.choices)) {
        alert('未能确认切换结果，当前显示 ' + (modelName() || '未知'))
        return false
      }
      if (level && !modelFits(modelName(), target, level, ctx.choices)) {
        await sleep(120)
        if (!valid()) return false
        b = modelButton()
        if (
          b &&
          visible(b) &&
          !modelChoices().length &&
          !levelChoices().length &&
          !levelButton() &&
          b.getAttribute('aria-expanded') !== 'true'
        ) {
          b.click()
          opened = true
        }
        for (let i = 0; i < 12 && valid() && !levelButton() && !levelChoices().length; i++) await sleep(75)
        if (!valid() || !modelFits(modelName(), target, '', ctx.choices)) return false
        const sub = levelButton()
        if (sub && sub.getAttribute('aria-expanded') !== 'true' && !levelChoices().length) sub.click()
        for (let i = 0; i < 14 && valid() && !levelChoices().length; i++) await sleep(75)
        if (!valid() || !modelFits(modelName(), target, '', ctx.choices)) return false
        const levels = levelChoices().filter((v) => v.level === level && !v.disabled)
        if (levels.length !== 1) {
          dismiss()
          offer('已选中 ' + target + '，未能选择思考等级“' + levelName(level) + '”')
          return false
        }
        levels[0].node.click()
      }
      for (let i = 0; i < 12 && valid(); i++) {
        await sleep(90)
        if (valid() && modelFits(modelName(), target, level, ctx.choices)) {
          ctx.refresh?.()
          alert('已切换为 ' + modelName())
          return true
        }
      }
      if (valid()) alert('未能确认切换结果，当前显示 ' + (ctx.model || '未知'))
      return false
    } finally {
      restoring = false
    }
  }
  function offer(reason) {
    const pref = ctx.space?.models
    const backup =
      pref?.strategy === 'offer' &&
      pref.fallback &&
      !modelFits(ctx.model, pref.fallback, pref.fallbackLevel, ctx.choices)
    ctx.toast(
      reason,
      'error',
      backup
        ? {
            name: '改用 ' + preferenceText(pref.fallback, pref.fallbackLevel),
            run: consume(() => choose(pref.fallback, { level: pref.fallbackLevel })),
          }
        : { name: '查看', run: () => ctx.open('model') },
    )
  }
  const tryRestore = life.debounce(async () => {
    if (
      !flags.models ||
      !ready() ||
      ctx.waitingForChat ||
      ctx.route?.shared ||
      !ctx.route ||
      !ctx.model ||
      ctx.streaming ||
      document.hidden
    )
      return
    const ver = ctx.routeVersion,
      owner = ctx.owner
    const current = ctx.route.key ? await ctx.call('chat', { key: ctx.route.key }) : null
    if (!ready() || ver !== ctx.routeVersion || owner !== ctx.owner) return
    const lock = modelParts(current?.modelLock, current?.modelLevel)
    const { name: pref, level } = lock.name
      ? lock
      : modelParts(ctx.space?.models.favorite, ctx.space?.models.level)
    ctx.modelLock = lock.name
    ctx.modelLevel = lock.level
    ctx.desiredModel = pref
    ctx.desiredLevel = level
    ctx.emit('lock')
    if (!pref || modelFits(ctx.model, pref, level, ctx.choices) || choiceTime > Date.now() - 2600) return
    const stamp = owner + ':' + ctx.route.path + ':' + pref + ':' + level
    if (stamp === restoreStamp) return
    restoreStamp = stamp
    if (ctx.opts.autoModel) await choose(pref, { automatic: true, level })
    else
      ctx.toast('当前为 ' + ctx.model + '，偏好为 ' + preferenceText(pref, level), '', {
        name: '恢复',
        run: consume(() => choose(pref, { level })),
      })
  }, 750)
  function intent(event) {
    if (!event.isTrusted || !ready() || !ctx.route || ctx.route.shared) return
    const target = hostNode(event.target)
    const isKey = event.type === 'keydown'
    if (!isKey && target?.closest(S.row) && ctx.side?.contains(target)) {
      pendingTurn = null
      lastIntent = null
    }
    if (!target || target.closest(S.turn + ',[data-gu-ui],dialog,[role=dialog]')) return
    if (
      !isKey &&
      (target.closest(S.option) ||
        target.closest(S.levelMenu) ||
        (target.closest('[role=menuitemradio],[role=radio]') && modelChoices().length))
    ) {
      choiceTime = Date.now()
      return
    }
    if (!flags.quota && !flags.stats && !ctx.opts.keepHistory && !flags.drafts) return
    if (isKey) {
      if (
        event.key !== 'Enter' ||
        event.shiftKey ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.repeat ||
        !target.closest(S.input) ||
        target.closest(S.input) !== ctx.editor
      )
        return
    } else if (!target.closest(S.send) || target.closest(S.stop)) return
    const answer = ctx.rows.filter((r) => r.role === 'user').at(-1)
    const content = textInEditor()
    if (!content.trim() && !one(S.attach, ctx.editor?.closest(S.inputWrap))) return
    if (lastIntent && performance.now() - lastIntent.t < 450) return
    const seed = clean(content, 64)
    lastIntent = {
      id: id(),
      at: Date.now(),
      t: performance.now(),
      owner: ctx.owner,
      key: ctx.route.key,
      path: ctx.route.path,
      model: ctx.model,
      last: answer?.node,
      lastId: answer?.mid,
      seed,
      history: ctx.opts.keepHistory ? content : '',
    }
    pendingTimer?.()
    pendingTimer = life.later(() => {
      lastIntent = null
    }, 60000)
  }
  async function sent() {
    if (!lastIntent || !ready()) return
    const send = lastIntent
    const r = ctx.rows.filter((row) => row.role === 'user').at(-1)
    if (!r || r.node === send.last || r.mid === send.lastId || send.owner !== ctx.owner) return
    if (send.key && ctx.route?.key !== send.key) return
    if (
      send.seed &&
      (!r.label || (!r.label.includes(send.seed.slice(0, 28)) && !send.seed.includes(r.label.slice(0, 28))))
    )
      return
    if (!send.seed && !ctx.streaming && textInEditor().trim()) return
    lastIntent = null
    pendingTimer?.()
    r.observedModel = send.model
    pendingModel = send.model
    if (flags.stats) {
      pendingTurn = {
        mid: r.mid,
        node: r.node,
        owner: ctx.owner,
        route: ctx.route,
        signature: promptSignature(r),
        first: !send.key,
        t: send.t,
        at: send.at,
        active: ctx.streaming,
      }
      ctx.emit('turnTiming', { row: r, at: send.at, ms: 0 })
    }
    if (!streamStart) streamStart = send.t
    if (flags.drafts) await ctx.call('scratch', { key: send.key || send.path, value: '' })
    if (flags.quota || ctx.opts.keepHistory)
      await ctx.call('event', { event: { id: send.id, model: send.model, history: send.history } })
    ctx.emit('sent', send.id)
  }
  async function readyOwner() {
    allowedOwner = ctx.owner
    ctx.quotas = []
    ctx.unreadableQuota = false
    ctx.choices = []
    ctx.modelLock = ''
    ctx.modelLevel = ctx.desiredLevel = ''
    ctx.desiredModel = ''
    cached.clear()
    lastIntent = null
    pendingTurn = null
    restoreStamp = ''
    await loadQuotas()
    if (flags.quota) scheduleScan()
    if (flags.models) {
      modelsAvailable()
      tryRestore()
    }
  }
  function controls() {
    if (
      flags.models &&
      ctx.model &&
      lastName &&
      ctx.model !== lastName &&
      !restoring &&
      Date.now() - choiceTime > 2500 &&
      Date.now() - lastChange > 1600
    ) {
      lastChange = Date.now()
      alert('页面模型已从 ' + lastName + ' 切换到 ' + ctx.model)
      if (
        ctx.opts.autoModel &&
        ctx.desiredModel &&
        !modelFits(ctx.model, ctx.desiredModel, ctx.desiredLevel, ctx.choices)
      ) {
        restoreStamp = ''
        tryRestore()
      }
    }
    lastName = ctx.model
    if (flags.models) tryRestore()
    draw()
  }
  async function revealUsage() {
    if (!flags.quota || !ready()) return
    if (
      ctx.streaming ||
      one(':is(' + S.user + '):has(' + S.editPrompt + ')') ||
      (ctx.route?.view !== 'usage' &&
        (textInEditor().trim() ||
          one('uploaded-file,[data-file-name],attachment-preview', ctx.editor?.closest(S.inputWrap))))
    )
      throw Error('输入框有内容或正在生成，请先保留草稿再查看官方用量')
    const surface = usagePanels(ctx)[0]
    if (surface) {
      await scan()
      surface.scrollIntoView({ block: 'nearest' })
      return
    }
    const epoch = ctx.routeVersion,
      owner = ctx.owner
    const valid = () => life.active && ctx.routeVersion === epoch && ctx.owner === owner
    let entry = usageMenuEntry()
    if (!entry) {
      const settings = nativeSettings()
      if (!settings) throw Error('未找到设置入口，请从 Gemini 左下角打开用量限制')
      settings.click()
      for (let i = 0; i < 8 && !entry && valid(); i++) {
        await sleep(90)
        entry = usageMenuEntry()
      }
    }
    if (!valid()) return
    if (!entry) throw Error('当前 Gemini 菜单没有可识别的用量限制入口')
    entry.click()
    for (let i = 0; i < 24 && valid(); i++) {
      await sleep(130)
      if (!valid()) return
      if (ctx.route?.view === 'usage' || usagePanels(ctx).some((n) => panelReadings(n).length)) {
        await scan()
        return
      }
    }
    if (valid()) ctx.toast('已打开网页入口，暂未识别到明确的用量数字')
  }
  ctx.nativeUsage = () =>
    !!ctx.route && !ctx.route.shared && (!!nativeSettings() || !!usagePanels(ctx).length)
  ctx.revealUsage = revealUsage
  ctx.chooseModel = choose
  ctx.discoverModels = discover
  ctx.reloadQuota = loadQuotas
  ctx.checkPreference = () => {
    restoreStamp = ''
    tryRestore()
  }
  ctx.listen(life, 'owner', readyOwner)
  ctx.listen(life, 'privacy', () => {
    discardUsageRows(ctx)
    ctx.quotaOrigin = ''
    lastIntent = null
    pendingTurn = null
    streamStart = 0
    pendingModel = ''
    ctx.modelLock = ''
    ctx.modelLevel = ctx.desiredLevel = ''
    ctx.desiredModel = ''
    widget?.node.remove()
  })
  ctx.listen(life, 'controls', controls)
  ctx.listen(life, 'route', (prior) => {
    ctx.quotaOrigin =
      ctx.route?.view === 'usage' && prior?.key && prior.slot === ctx.route?.slot && !prior.shared
        ? prior.path
        : ''
    cached.clear()
    ctx.unreadableQuota = false
    if (flags.quota) scheduleScan()
    restoreStamp = ''
    ctx.desiredModel = ''
    ctx.modelLock = ''
    ctx.modelLevel = ctx.desiredLevel = ''
    if (
      pendingTurn &&
      !prior?.key &&
      prior?.slot === ctx.route?.slot &&
      ctx.route?.key &&
      !ctx.route.shared
    ) {
      pendingTurn.route = ctx.route
    } else {
      pendingTurn = null
      streamStart = 0
      pendingModel = ''
    }
    if (lastIntent?.key && ctx.route?.key !== lastIntent.key) {
      lastIntent = null
      pendingTimer?.()
    }
    tryRestore()
  })
  ctx.listen(life, 'space', tryRestore)
  const promptSignature = (r) => hash(readText(r.body, 125).replace(/\s+/g, ''))
  // The first response can stop streaming on /app before the permanent URL
  // arrives. Gemini also replaces the provisional question and answer nodes.
  // Retain only a short-lived signed observation and its original stop time.
  // A subsequent click on a sidebar chat, account change or an unrelated
  // question breaks the association. A deadline is never a completion signal.
  const reconcile = () => {
    const turn = pendingTurn
    if (
      !turn ||
      !life.active ||
      turn.owner !== ctx.owner ||
      turn.route !== ctx.route ||
      !ready() ||
      !ctx.rows.length ||
      ctx.route?.shared ||
      !flags.stats ||
      ctx.waitingForChat
    )
      return
    if (turn.end && Date.now() - turn.end > 60000) {
      pendingTurn = null
      return
    }
    const q = ctx.rows.findLast((r) => r.role === 'user')
    if (!q || editing(q) || !q.node.isConnected || !q.label || turn.signature !== promptSignature(q)) return
    if (turn.node !== q.node && turn.mid !== q.mid && !(turn.first && q.n === 0)) return
    const step = [ctx.route?.key, q.mid].join('|')
    if (turn.questionStamp !== step || turn.questionNode !== q.node) {
      turn.questionStamp = step
      turn.questionNode = q.node
      ctx.emit('turnTiming', { row: q, at: turn.at, ms: 0 })
    }
    const r = ctx.rows[q.n + 1]
    if (
      !turn.end ||
      ctx.streaming ||
      turn.ms < 1 ||
      turn.ms > 86400000 ||
      !r ||
      r.role !== 'assistant' ||
      !r.node.isConnected ||
      !r.body.isConnected ||
      !r.body.textContent.trim()
    )
      return
    // Skip the transient empty "thinking" shell.
    if (r.node === r.body && !one(S.body, r.node) && !readText(r.body, 36)) return
    const responseStamp = step + '|' + r.mid + '|' + hash(readText(r.body, 125))
    if (
      turn.confirmed &&
      turn.confirmed !== responseStamp &&
      turn.confirmedKey &&
      turn.confirmedKey === ctx.route.key
    )
      return
    if (turn.confirmed !== responseStamp || r.node !== turn.responseNode) {
      turn.confirmed = responseStamp
      turn.confirmedKey = ctx.route.key
      turn.responseNode = r.node
      ctx.emit('turnTiming', { row: r, at: turn.end, ms: turn.ms })
      ctx.lastResponse = {
        seconds: Math.round(turn.ms / 100) / 10,
        rate: Math.round((r.body.textContent.length * 1000) / turn.ms),
      }
      ctx.emit('generation')
    }
    if (ctx.route.key && turn.confirmed) {
      const finalStamp = turn.confirmed
      if (turn.cleanup === finalStamp) return
      turn.cleanup = finalStamp
      life.later(() => {
        if (pendingTurn === turn && turn.confirmed === finalStamp && !ctx.streaming) pendingTurn = null
      }, 2200)
    }
  }
  const settleTurn = life.debounce(reconcile, 180)
  ctx.listen(life, 'rows', () => {
    life.run(sent)
    if (pendingTurn) settleTurn()
  })
  ctx.listen(life, 'settled', () => {
    if (pendingTurn) settleTurn()
  })
  ctx.listen(life, 'stream', (streaming) => {
    if (streaming) {
      if (pendingTurn && !pendingTurn.confirmedKey) {
        pendingTurn.active = true
        pendingTurn.end = 0
      }
      if (!streamStart) streamStart = performance.now()
      return
    }
    if (flags.stats && pendingTurn?.active) {
      const turn = pendingTurn
      turn.end = Date.now()
      turn.ms = Math.round(performance.now() - turn.t)
      turn.active = false
      settleTurn()
      life.later(() => {
        if (pendingTurn === turn && !ctx.streaming) pendingTurn = null
      }, 60000)
    }
    if (flags.stats && streamStart) {
      const elapsed = (performance.now() - streamStart) / 1000
      const r = ctx.rows.at(-1)
      if (r?.role === 'assistant' && elapsed > 0.15) {
        if (pendingModel) r.observedModel = pendingModel
        ctx.lastResponse = {
          seconds: Math.round(elapsed * 10) / 10,
          rate: Math.round(r.body.textContent.length / elapsed),
        }
        ctx.emit('generation')
      }
    }
    streamStart = 0
    pendingModel = ''
    tryRestore()
  })
  ctx.listen(life, 'surface', () => {
    if (flags.quota) scheduleScan()
    if (flags.models) modelsAvailable()
    if (!widget?.node.isConnected) draw()
  })
  ctx.listen(life, 'theme', draw)
  if (ctx.opts.quota.position === 'input') {
    ctx.listen(life, 'settings', draw)
    ctx.listen(life, 'rows', draw)
    life.use(
      sheet(
        document,
        'gu-quota[data-attached]{position:absolute!important;inset-inline-end:0;bottom:100%;margin-bottom:6px}',
      ),
    )
  }
  ctx.listen(life, 'recordChanged', (area) => {
    if (area === 'quota' || area === 'erase') loadQuotas().catch((e) => ctx.error('额度', e))
    if (area === 'meta' || area === 'restore') tryRestore()
  })
  life.on(document, 'click', intent, { capture: true })
  life.on(document, 'keydown', intent, { capture: true })
  life.on(document, 'visibilitychange', () => {
    if (!document.hidden) {
      scheduleScan()
      tryRestore()
      draw()
    }
  })
  if (ctx.owner) life.run(readyOwner)
  life.use(() => {
    widget?.node.remove()
    ctx.chooseModel = null
    ctx.discoverModels = null
    ctx.reloadQuota = null
    ctx.checkPreference = null
    ctx.nativeUsage = null
    ctx.quotaOrigin = ''
    ctx.revealUsage = null
    ctx.quotas = []
    ctx.choices = []
    lastIntent = null
  })
}
