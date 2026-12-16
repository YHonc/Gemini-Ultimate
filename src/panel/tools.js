import {
  el,
  btn,
  ib,
  icon,
  hint,
  line,
  flex,
  select,
  label,
  formModal,
  confirmDialog,
  help,
  badge,
  toggle,
} from '../shared/ui.js'
import { localDay, clean, stamp, unique, httpURL } from '../shared/util.js'
import { MODES } from '../shared/config.js'
import { modelName } from '../content/adapter.js'
import { modelParts, modelFits, isAuto, preferenceText } from '../shared/model.js'
import { textMetrics, elapsedText } from '../shared/metrics.js'
import { quotaLabel, quotaSources, quotaKey, effectiveQuota, resetLabel } from '../shared/quota.js'
import {
  metrics,
  pair,
  blank,
  actionList,
  formInput,
  menuAt,
  withVariables,
  templateDialog,
  queryBox,
  chips,
} from './bits.js'

function usageWidget({ ctx, life, box, mini }) {
  let span = 7
  const render = async () => {
    if (!ctx.owner) return
    const data = await ctx.call('usage', { history: !mini && ctx.opts.keepHistory, changes: !mini })
    if (!life.active) return
    const titles = ['今天', '24 小时', '7 天', '30 天']
    box.replaceChildren(metrics(data.totals.map((v, i) => [titles[i], v])))
    const chart = el('div', {
      class: 'gp-trend',
      role: 'img',
      'aria-label': '最近 ' + span + ' 天本机发送次数趋势',
    })
    const history = new Map(data.trend)
    const days = Array.from({ length: span }, (_, i) => {
      const d = new Date()
      d.setDate(d.getDate() - span + i + 1)
      const key = localDay(d)
      return { key, v: history.get(key) || 0 }
    })
    const max = Math.max(1, ...days.map((d) => d.v))
    for (const d of days)
      chart.append(
        el('div', {
          title: d.key + ' · ' + d.v + ' 次',
          css: { height: Math.round((d.v / max) * 100) + '%' },
        }),
      )
    box.append(
      line(
        el('span', 'gp-section', '本机发送记录'),
        help(
          '仅统计当前 Edge 配置、当前空间里观察到发送动作和对应新提问的记录。其他设备或未被识别的发送不计入。次数不等于官方额度消耗。',
        ),
        flex(),
        chips({ 7: '7 天', 30: '30 天' }, String(span), (v) => {
          span = Number(v)
          life.run(render)
        }),
      ),
      chart,
      line(hint(days[0].key.slice(5)), flex(), hint('今天')),
    )
    if (!data.models.length) box.append(hint('尚未观察到已发送的提问。'))
    else {
      box.append(el('div', 'gp-section', '按模型 · 近 ' + span + ' 天'))
      for (const [name, values] of data.models) box.append(pair(name, values[span === 7 ? 2 : 3] + ' 次'))
    }
    if (!mini) {
      box.append(hint('仅含本机可识别的发送次数，和官方消耗分开计算。'))
      if (data.changes?.length) {
        const timeline = el(
          'details',
          'gp-changes',
          el('summary', '', '网页额度变化 · ' + data.changes.length),
        )
        let cursor = 0
        const more = btn('显示更多记录', append, { cls: 'small secondary' })
        function append() {
          more.remove()
          if (!cursor)
            timeline.append(
              hint('记录网页最近 30 天内的数值或状态变化，最多 120 条。不能据此认定某次提问消耗了多少额度。'),
            )
          for (const q of data.changes.slice(cursor, cursor + 12)) {
            const label = unique([q.label, q.feature, q.window].filter(Boolean)).join(' · ')
            const value = quotaLabel(q, 'numbers', q.at)
            timeline.append(
              el(
                'div',
                'gp-observation',
                line(el('strong', { class: 'cut flex', title: label }, label), el('span', '', value)),
                hint(stamp(q.at) + ' · ' + quotaSources[q.source]),
              ),
            )
          }
          cursor += 12
          if (cursor < data.changes.length) timeline.append(more)
        }
        timeline.addEventListener('toggle', () => {
          if (timeline.open && !cursor) append()
        })
        box.append(timeline)
      }
      if (ctx.opts.keepHistory) {
        box.append(el('div', 'gp-section', '最近输入'))
        for (const item of data.history.slice(0, 15)) {
          const b = btn(clean(item.history, 38), () => ctx.task(() => ctx.insert(item.history)), {
            icon: 'quote',
            cls: 'secondary',
            title: '插入 · ' + stamp(item.at),
          })
          b.replaceChildren(icon('quote', 15), el('span', 'cut', clean(item.history, 100)))
          box.append(b)
        }
      }
      box.append(
        btn(
          '清空本机用量记录',
          () =>
            confirmDialog(
              ctx.rootUI,
              '清空用量和额度快照',
              '这会同时清除关联的输入历史。',
              '清空',
              async () => {
                await ctx.call('erase', { kind: 'usage' })
                await render()
              },
            ),
          { cls: 'danger-text small' },
        ),
      )
    }
  }
  const lazy = life.debounce(render, 220)
  ctx.listen(life, 'owner', lazy)
  ctx.listen(life, 'recordChanged', (k) => {
    if (['usage', 'erase'].includes(k) || (!mini && k === 'quota')) lazy()
  })
  return render()
}
function estimateDialog(ctx) {
  formModal(ctx.rootUI, {
    title: '手动估算余量',
    fields: [
      label('模型或功能', formInput('label', { required: true, placeholder: '例如：图片生成' }, ctx.model)),
      el(
        'div',
        'gp-grid',
        label('已知总量', formInput('total', { type: 'number', min: 1, required: true })),
        label('已知已用量', formInput('used', { type: 'number', min: 0, required: true })),
      ),
      label('预计恢复时间（可选）', formInput('reset', { type: 'datetime-local' })),
      hint('按你填写的总量减去已用量。不会自动扣除本机发送次数。'),
    ],
    submit: '保存估算',
    save: async (data) => {
      const when = data.get('reset') ? new Date(data.get('reset')).getTime() : 0
      if (when && when <= Date.now()) throw Error('请选择将来的时间')
      await ctx.call('estimate', {
        label: data.get('label'),
        total: +data.get('total'),
        used: +data.get('used'),
        reset: when,
      })
      await ctx.reloadQuota()
    },
  })
}
function officialWindows(ctx, windows, mini) {
  const group = el('div', 'gp-quota gp-windows')
  const at = Math.min(...windows.map((w) => w.at))
  group.append(line(el('strong', '', '剩余额度'), flex(), badge('官方快照', 'good')))
  for (const q of windows) {
    const item = effectiveQuota(q)
    const low =
      !item.stale && (item.exhausted || (item.percent != null && item.percent <= ctx.opts.quota.warn))
    const section = el('div', 'gp-window' + (low ? ' low' : ''))
    const value = item.stale ? '待更新' : item.percent == null ? '未知' : item.percent + '%'
    const label = item.period === 'week' ? '每周限额' : '当前时段'
    section.append(
      line(
        el('span', '', label),
        flex(),
        el('strong', { class: 'gp-value', 'aria-label': label + ' · ' + quotaLabel(item) }, value),
      ),
    )
    if (item.percent != null)
      section.append(
        el('progress', { max: 100, value: item.percent, 'aria-label': label + ' · ' + quotaLabel(item) }),
      )
    if (!mini) {
      if (item.reset) section.append(hint(item.stale ? '已过重置时间，请重新查看' : resetLabel(item)))
      else section.append(hint('网页未显示重置时间'))
    }
    group.append(section)
  }
  group.append(hint('读取于 ' + stamp(at)))
  if (!mini) {
    const detail = el(
      'details',
      'gp-window-detail',
      el('summary', 'hint', '原始读数与来源'),
      hint('网页只显示比例，无法换算成还能发送几条。'),
    )
    for (const w of windows)
      detail.append(
        line(
          hint(w.hint),
          flex(),
          ib(
            'close',
            '清除这条快照',
            () =>
              ctx.task(async () => {
                await ctx.call('quota', { removeKey: quotaKey(w) })
                await ctx.reloadQuota()
              }),
            'small',
          ),
        ),
      )
    group.append(detail)
  }
  return group
}
function quotaBox(ctx, raw, detail = false) {
  const q = effectiveQuota(raw),
    unknown = !q
  const low =
    q && (q.exhausted || q.unavailable || q.near || (q.percent != null && q.percent <= ctx.opts.quota.warn))
  const section = el('div', 'gp-quota' + (low ? ' low' : ''))
  const name = unique([q?.label || ctx.model || '当前模型', q?.feature, q?.window].filter(Boolean)).join(
    ' · ',
  )
  const title = line(
    el('strong', { class: 'cut flex', title: name }, name),
    badge(quotaSources[q?.source || 'unknown'], q?.source === 'panel' ? 'good' : ''),
  )
  if (q && detail)
    title.append(
      ib(
        'close',
        '清除这条快照',
        () =>
          ctx.task(async () => {
            await ctx.call('quota', { removeKey: quotaKey(q) })
            await ctx.reloadQuota()
          }),
        'small',
      ),
    )
  section.append(title, el('div', 'gp-value', quotaLabel(q, ctx.opts.quota.style)))
  if (!unknown) {
    if (q.percent != null)
      section.append(el('progress', { value: q.percent, max: 100, 'aria-label': '剩余 ' + q.percent + '%' }))
    const numbers = [
      q.used != null ? '已用 ' + q.used : '',
      q.total != null ? '总量 ' + q.total : '',
      q.percent != null && q.remaining != null ? '剩余 ' + q.percent + '%' : '',
    ].filter(Boolean)
    if (!q.stale && numbers.length && (detail || ctx.opts.quota.style === 'detail'))
      section.append(hint(numbers.join(' · ')))
    if (q.reset) section.append(hint(resetLabel(q)))
    if (q.source !== 'estimate')
      section.append(hint('读取于 ' + stamp(q.at) + (q.meter ? ' · 网页进度条' : '')))
    if (detail && q.percent != null && q.total == null && q.remaining == null)
      section.append(hint('网页只显示比例，无法换算成还能发送几条。'))
    if (q.hint && detail)
      section.append(el('details', '', el('summary', 'hint', '查看原始提示'), hint(q.hint)))
  } else section.append(hint('打开 Gemini 左下角的设置，选择“用量限额”或“用量限制”以读取当前数据。'))
  return section
}
async function modelDialog(ctx) {
  const epoch = ctx.routeVersion,
    owner = ctx.owner
  if (!ctx.choices.length && ctx.trigger && !ctx.streaming) await ctx.discoverModels?.()
  if (
    epoch !== ctx.routeVersion ||
    owner !== ctx.owner ||
    !ctx.node.isConnected ||
    !ctx.panelVisible ||
    ctx.rootUI.querySelector('dialog[open]')
  )
    return
  const prefs = ctx.space.models || {}
  const lock = ctx.route?.key && !ctx.route.shared ? await ctx.call('chat', { key: ctx.route.key }) : null
  if (
    epoch !== ctx.routeVersion ||
    owner !== ctx.owner ||
    !ctx.panelVisible ||
    ctx.rootUI.querySelector('dialog[open]')
  )
    return
  const current = modelParts(lock?.modelLock, lock?.modelLevel)
  const manual = new Set(prefs.custom || [])
  // The native button can change one animation frame before the observer runs.
  // Read it again when opening preferences, and group the version label and
  // its selected name into one option. Keep explicit user aliases intact.
  const displayed = modelName() || ctx.model
  const selectedName = modelParts(displayed).name
  const sameModel = (a, b) => modelFits(a, b, '', ctx.choices)
  const canonical = (name) => {
    if (!name || manual.has(name)) return name
    if (selectedName && sameModel(name, selectedName)) return selectedName
    return ctx.choices.find((c) => sameModel(name, c.name))?.name || name
  }
  const known = unique(
    [...ctx.choices.map((c) => c.name), selectedName, ...(prefs.known || []).map((s) => modelParts(s).name)]
      .filter(Boolean)
      .map(canonical),
  )
  const available = ctx.route?.key && !ctx.route.shared
  const slots = []
  function row(title, name, value, level) {
    const levelInput = select({ '': '跟随网页', low: '低', medium: '中', high: '高' }, level || '', null, {
      name: name + 'Level',
      'aria-label': title + ' · 思考等级',
    })
    const update = () => {
      levelInput.disabled = !choice.value || isAuto(choice.value)
      if (levelInput.disabled) levelInput.value = ''
    }
    const choice = select({}, '', update, { name, 'aria-label': title })
    slots.push({ choice, levelInput, update, initial: value || '' })
    return el('div', 'gp-preference', label(title, choice), label('思考等级', levelInput))
  }
  const favorite = row('全局默认模型', 'favorite', prefs.favorite, prefs.level)
  const local = available ? row('仅此对话锁定', 'lock', current.name, current.level) : null
  const fallback = row('备用模型', 'fallback', prefs.fallback, prefs.fallbackLevel)
  const tags = el('div', 'gp-model-tags')
  const refresh = (initial = false) => {
    for (const slot of slots) {
      const value = canonical(initial ? slot.initial : slot.choice.value)
      const names = unique([...known, ...manual, ...(initial ? [value] : [])].filter(Boolean))
      slot.choice.replaceChildren(
        el('option', { value: '' }, '不指定'),
        ...names.map((n) => {
          const actual = ctx.choices.find((item) => sameModel(item.name, n))
          const status = actual?.disabled
            ? ' · 不可用'
            : actual || modelFits(ctx.model, n)
              ? ''
              : manual.has(n)
                ? ' · 自定义'
                : ' · 待确认'
          return el('option', { value: n }, n + status)
        }),
      )
      slot.choice.value = names.includes(value) ? value : ''
      slot.update()
    }
    tags.replaceChildren(
      ...[...manual].map((name) =>
        btn(
          name,
          () => {
            manual.delete(name)
            refresh()
          },
          { icon: 'close', cls: 'small soft', title: '移除自定义模型 ' + name },
        ),
      ),
    )
  }
  const custom = formInput('customName', {
    maxlength: 100,
    placeholder: '输入网页菜单中的模型名',
    'aria-label': '自定义模型名称',
  })
  const add = () => {
    const n = modelParts(custom.value).name
    if (!n || manual.size >= 32) return custom.focus()
    if (!known.includes(n)) manual.add(n)
    custom.value = ''
    refresh()
    slots[0].choice.value = n
    slots[0].update()
  }
  custom.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      add()
    }
  }
  refresh(true)
  formModal(ctx.rootUI, {
    title: '模型偏好',
    fields: [
      line(icon('model', 16), hint('网页当前选择'), flex(), badge(displayed || '模型未知', 'good')),
      favorite,
      local,
      el(
        'details',
        'gp-extra-models',
        el('summary', '', '自定义模型'),
        line(custom, btn('添加', add, { cls: 'secondary', icon: 'plus' })),
        tags,
        hint('名称需与网页菜单一致。添加后可设为偏好，切换前会核对可用性。'),
      ),
      label(
        '指定模型不可用时',
        select({ ask: '提示后由我决定', offer: '提示并提供备用选项' }, prefs.strategy, null, {
          name: 'strategy',
        }),
      ),
      fallback,
      toggle(
        '自动恢复我的选择',
        ctx.opts.autoModel,
        () => {},
        '通过网页模型菜单选择并回读结果。备用模型始终由你确认。',
        { name: 'auto' },
      ),
      hint('对话锁定优先于全局默认。自动模式由 Gemini 决定思考等级，其他模型可选低、中、高。'),
    ],
    save: async (data) => {
      if (data.get('strategy') === 'offer' && !data.get('fallback')) throw Error('请选择备用模型')
      if (epoch !== ctx.routeVersion || owner !== ctx.owner) throw Error('对话已切换，请重新打开模型偏好')
      if (custom.value.trim()) throw Error('请先添加自定义模型或清空输入框')
      if (available) {
        await ctx.catalogNow?.()
        if (epoch !== ctx.routeVersion || owner !== ctx.owner) throw Error('对话已切换，请重新打开模型偏好')
        await ctx.call('meta', {
          ids: [ctx.route.key],
          patch: { modelLock: data.get('lock'), modelLevel: data.get('lockLevel') || '' },
        })
        ctx.modelLock = data.get('lock')
        ctx.modelLevel = data.get('lockLevel') || ''
      }
      if (epoch !== ctx.routeVersion || owner !== ctx.owner) throw Error('对话已切换，请重新打开模型偏好')
      await ctx.edit('models', {
        favorite: data.get('favorite'),
        level: data.get('favoriteLevel') || '',
        fallback: data.get('fallback'),
        fallbackLevel: data.get('fallbackLevel') || '',
        strategy: data.get('strategy'),
        known,
        custom: [...manual],
      })
      await ctx.configure({ autoModel: data.has('auto') })
      ctx.checkPreference?.()
      ctx.toast('模型偏好已更新')
    },
  })
}
function modelWidget({ ctx, life, box, mini }) {
  const f = ctx.opts.features
  let until
  const render = () => {
    const preferred = ctx.modelLock || ctx.space.models?.favorite
    const level = ctx.modelLock ? ctx.modelLevel : ctx.space.models?.level
    box.replaceChildren()
    const usagePage = ctx.route?.view === 'usage'
    if (f.models && !usagePage) {
      box.append(
        line(
          icon('model', 18),
          el('strong', 'cut flex', ctx.model || '模型未知'),
          ctx.streaming ? badge('生成中', 'good') : null,
          ib('settings', '模型偏好设置', () => ctx.task(() => modelDialog(ctx)), 'small'),
        ),
      )
      if (preferred)
        box.append(
          line(
            icon('lock', 14),
            hint((ctx.modelLock ? '本次对话' : '默认') + ' · ' + preferenceText(preferred, level)),
            flex(),
            !modelFits(ctx.model, preferred, level, ctx.choices)
              ? btn('恢复', () => ctx.task(() => ctx.chooseModel(preferred, { level })), {
                  cls: 'small soft',
                })
              : badge('已匹配', 'good'),
          ),
        )
      if (!mini) {
        if (ctx.choices.length) {
          const list = el('div', 'gp-list')
          for (const ch of ctx.choices) {
            const row = el('div', 'row')
            const selected = modelFits(ctx.model, ch.name, '', [ch])
            row.append(
              el(
                'button',
                {
                  type: 'button',
                  class: 'main',
                  disabled: ch.disabled,
                  onclick: () => ctx.task(() => ctx.chooseModel(ch.name)),
                },
                icon(selected ? 'check' : 'model', 15),
                el(
                  'span',
                  'stack flex',
                  el('span', 'cut title', ch.name),
                  ch.sub ? el('span', 'cut meta', ch.sub) : null,
                ),
              ),
            )
            if (ch.disabled) row.append(badge('不可用', 'warn'))
            else if (selected) row.append(badge('当前', 'good'))
            list.append(row)
          }
          box.append(list)
          if (ctx.model && !isAuto(ctx.model)) {
            const current = modelParts(ctx.model)
            box.append(
              line(
                hint('思考等级'),
                flex(),
                ...Object.entries({ low: '低', medium: '中', high: '高' }).map(([id, title]) =>
                  btn(title, () => ctx.task(() => ctx.chooseModel(current.name, { level: id })), {
                    cls: 'small gp-level ' + (current.level === id ? 'primary' : 'secondary'),
                    icon: current.level === id ? 'check' : undefined,
                    size: 13,
                    disabled: ctx.streaming,
                    attrs: {
                      'aria-pressed': String(current.level === id),
                      'aria-label': '选择思考等级 ' + title,
                    },
                  }),
                ),
              ),
            )
          }
          if (ctx.trigger)
            box.append(
              btn('重新读取模型列表', () => ctx.task(() => ctx.discoverModels?.()), {
                cls: 'small',
                icon: 'reset',
              }),
            )
        } else if (ctx.trigger)
          box.append(btn('查看网页模型菜单', () => ctx.trigger?.click(), { icon: 'down', cls: 'secondary' }))
        else box.append(hint('此页面没有可识别的模型选择器。'))
        box.append(
          btn('设置默认模型与会话锁定', () => ctx.task(() => modelDialog(ctx)), {
            icon: 'lock',
            cls: 'secondary',
            disabled: !ctx.owner,
          }),
        )
      }
    }
    if (f.quota) {
      const q = ctx.status().quota
      const windows = ['session', 'week']
        .map((k) => ctx.quotas.find((row) => row.page && row.period === k && row.source === 'panel'))
        .filter(Boolean)
      if (!windows.length || (q && !q.page)) box.append(quotaBox(ctx, q, !mini))
      if (windows.length) box.append(officialWindows(ctx, windows, mini))
      if (ctx.unreadableQuota) box.append(hint('用量面板暂时没有明确数字。已有快照保留原读取时间。'))
      if (usagePage && ctx.quotaOrigin)
        box.append(
          btn('返回刚才的对话', () => location.assign(ctx.quotaOrigin), {
            icon: 'left',
            cls: 'secondary full',
          }),
        )
      if (!usagePage && (!mini || !q || q.stale || windows.some((w) => effectiveQuota(w).stale))) {
        if (ctx.nativeUsage?.())
          box.append(
            btn('查看 Gemini 用量限制', () => ctx.task(() => ctx.revealUsage()), {
              icon: 'pie',
              cls: 'secondary full',
            }),
          )
      }
      if (!mini) {
        for (const item of ctx.quotas)
          if (!item.page && (!q || quotaKey(item) !== quotaKey(q))) box.append(quotaBox(ctx, item, true))
        box.append(
          line(
            btn('手动估算', () => estimateDialog(ctx), { icon: 'plus', cls: 'secondary flex' }),
            btn('本机用量', () => ctx.open('usage'), { icon: 'chart', cls: 'soft' }),
          ),
        )
      }
      until?.()
      if (ctx.quotas.some((item) => item.reset > Date.now())) until = life.later(render, 60000)
    }
  }
  for (const name of ['quota', 'lock', 'choices', 'stream', 'space', 'controls', 'owner'])
    ctx.listen(life, name, render)
  render()
}
function statsWidget({ ctx, life, box, mini }) {
  const cached = new WeakMap()
  const paint = () => {
    let characters = 0,
      words = 0,
      cjk = 0,
      user = 0
    for (const r of ctx.rows) {
      let item = cached.get(r.body)
      if (!item || item.rev !== r.rev) {
        const stats = ctx.measureText?.(r) || textMetrics(r.body.textContent)
        item = {
          rev: r.rev,
          n: stats.characters,
          cjk: stats.han,
          w: stats.words,
        }
        cached.set(r.body, item)
      }
      characters += item.n
      words += item.w
      cjk += item.cjk
      if (r.role === 'user') user++
    }
    const tokens = Math.ceil(cjk * 0.9 + (characters - cjk) / 4)
    box.replaceChildren(
      metrics([
        ['提问', user],
        ['回答', ctx.rows.length - user],
        ['可见字符', characters.toLocaleString('zh-CN')],
      ]),
      pair('约合字词', words.toLocaleString('zh-CN')),
      line(
        hint('Token 粗估'),
        help(
          '按 DOM 文本估计。汉字、假名和韩文每字符按 0.9 个，其余每 4 个字符按 1 个。渲染标注、公式及分词差异会造成误差。',
        ),
        flex(),
        el('strong', '', tokens.toLocaleString('zh-CN')),
      ),
    )
    if (ctx.activity?.timed)
      box.append(
        pair('累计生成用时', elapsedText(ctx.activity.ms)),
        pair('已记录用时的回答', ctx.activity.timed + ' / ' + ctx.activity.answers),
      )
    if (ctx.lastResponse)
      box.append(
        pair('上次可观察生成时长', ctx.lastResponse.seconds + ' 秒'),
        pair('估计速度', ctx.lastResponse.rate + ' 字符/秒'),
      )
    if (!mini) box.append(hint('只计算本页已加载的文本。生成速度来自页面生成状态和可读取的字符数。'))
  }
  ctx.listen(life, 'rows', life.debounce(paint, 180))
  ctx.listen(life, 'generation', paint)
  ctx.listen(life, 'totals', paint)
  paint()
}
function healthWidget({ ctx, life, box, mini }) {
  let last,
    busy = false
  const ms = (n) =>
    n == null ? '暂无数据' : n >= 1000 ? (n / 1000).toFixed(2) + ' 秒' : Math.round(n * 10) / 10 + ' ms'
  const group = (name, ...items) => el('div', 'gp-diagnostics', el('h4', '', name), ...items)
  const unavailable = '浏览器未提供'
  const results = (data) =>
    data
      ? [
          pair('平均帧率', data.fps + ' FPS'),
          pair('帧间隔 P95', ms(data.p95)),
          pair('最慢一帧', ms(data.longest)),
          pair('超过 33 ms 的帧', data.slow + ' / ' + data.frames),
          pair('长任务', data.long == null ? unavailable : data.long + ' 个'),
          pair('超出 50 ms 的阻塞时间', data.blocking == null ? unavailable : ms(data.blocking)),
          hint('采样时长 ' + ms(data.span) + '。95% 的帧间隔不超过 P95。长任务会推迟点击和输入响应。'),
        ]
      : [hint('请保持此页面在前台')]
  const render = () => {
    const r = ctx.resources()
    const view = el(
      'div',
      { class: 'stack', 'aria-live': 'polite' },
      ...(last === undefined ? [] : results(last)),
    )
    const sample = btn(
      last ? '再次采样' : '采样帧率',
      () =>
        ctx.task(async () => {
          if (busy) return
          busy = sample.disabled = true
          sample.textContent = '采样中…'
          const data = await ctx.frames(life)
          if (!life.active) return
          last = data
          busy = sample.disabled = false
          sample.textContent = '再次采样'
          view.replaceChildren(...results(data))
        }),
      { icon: 'speed', cls: 'secondary flex' },
    )
    const wait = r.message == null && ctx.route?.key && !ctx.rows.length
    box.replaceChildren(
      ...[
        metrics([
          ['当前策略', MODES[r.mode]],
          ['已加载消息', r.rows],
          ['离屏候选', r.tagged],
        ]),
        hint(
          r.mode === 'native'
            ? ctx.opts.mode === 'auto' && ctx.opts.features.performance
              ? '当前对话较短，自动模式沿用网页渲染。'
              : '当前由网页直接渲染消息。'
            : r.cached
              ? '阅读时保留已排好的正文。调整宽度或生成回答时，浏览器可延后绘制屏幕外的内容。'
              : '离屏候选是浏览器可延后绘制的内容块。消息仍可搜索和导出。',
        ),
        group(
          '滚动与响应',
          hint('点击采样后滚动对话约 1.6 秒。结果包括页面和其他扩展的影响。'),
          line(
            sample,
            ib('reset', '刷新诊断', () => {
              if (busy) return
              ctx.refresh?.()
              life.later(render, 200)
            }),
          ),
          view,
        ),
        mini
          ? null
          : group(
              r.route ? '切换对话后' : '打开页面后',
              pair('首次识别消息', wait ? '等待网页内容' : ms(r.message)),
              pair('首次识别输入框', ms(r.editor)),
              pair('首次识别历史列表', ms(r.history)),
              hint('从页面导航或切换对话开始计时。后台标签页可能延后识别。'),
            ),
        mini
          ? null
          : group(
              '页面加载与内存',
              pair('首字节到达', ms(r.server)),
              pair('首次绘制内容', ms(r.paint)),
              pair('页面结构就绪', ms(r.dom)),
              pair('扩展开始挂载', ms(r.start)),
              pair('页面元素数', r.nodes.toLocaleString()),
              pair('页面 JS 堆', r.heapMiB == null ? unavailable : r.heapMiB + ' MiB'),
              pair('JS 堆上限', r.memoryLimit == null ? unavailable : r.memoryLimit + ' MiB'),
              hint('加载时间从本次整页导航起算。JS 堆是当前页面的近似值，无法单独衡量插件内存。'),
            ),
        mini
          ? null
          : group(
              '扩展处理',
              pair('当前版本', chrome.runtime.getManifest().version),
              pair('已挂载的消息信息栏', String(document.getElementsByTagName('gu-turn-info').length)),
              pair('页面变更批次', r.mutations),
              pair('消息扫描次数', r.scans),
              pair('合并调度次数', r.batches),
              pair('平均调度耗时', ms(r.mean)),
              pair('最长一次调度', ms(r.peak)),
              pair('当前历史入口', r.links),
              pair('本页待收录消息', r.indexed == null ? '未启用' : r.pending),
              hint('消息信息栏随阅读位置更新。合并调度耗时包含同步界面更新，不含后台数据库操作。'),
            ),
        group(
          '页面兼容性',
          pair('输入框', ctx.editor ? '已识别' : '未识别'),
          pair('对话区域', ctx.root ? '已识别' : '未识别'),
          pair('模型选择器', ctx.trigger ? '已识别' : '未识别'),
          !mini && ctx.headerInfo ? pair('右上方操作', ctx.headerInfo.actions + ' 个') : null,
          !mini && ctx.navInfo ? pair('已收起导航入口', ctx.navInfo.hidden + ' 个') : null,
          !mini && ctx.menuInfo
            ? pair(
                ctx.menuInfo.type === 'thoughts' ? '思考步骤匹配项' : '对话操作匹配项',
                ctx.menuInfo.matched + ' / ' + ctx.menuInfo.count,
              )
            : null,
          pair('用量面板', ctx.quotas.some((q) => q.source === 'panel') ? '已有快照' : '尚未读取'),
          !mini ? hint('未识别时先等网页加载，再刷新诊断。分享页可能没有输入框和模型菜单。') : null,
        ),
      ].filter(Boolean),
    )
    if (ctx.compat) box.prepend(el('div', 'gp-error', ctx.compat))
    for (const [k, v] of ctx.issues) box.append(el('div', 'gp-error', k + ' · ' + v))
    box.append(
      btn('暂停全部增强', () => ctx.task(() => ctx.configure({ enabled: false })), {
        icon: 'reset',
        cls: 'secondary full',
      }),
    )
  }
  render()
}
function outlineWidget({ ctx, life, box, mini, state }) {
  const set = (state.outline ??= { mode: 'user', query: '', page: 0 })
  const list = el('div', 'gp-list gp-outline'),
    bottom = el('div', 'line')
  const { box: search } = queryBox(
    '筛选当前对话',
    (value) => {
      set.query = value
      set.page = 0
      render()
    },
    null,
    set.query,
  )
  const modes = el('div', '')
  if (!mini) box.append(search)
  box.append(modes, list, bottom)
  const max = mini ? 6 : 60
  let active = null,
    items = [],
    byNode = new Map()
  const selectView = () => {
    if (!life.active || !list.isConnected) return
    const current = ctx.closest()
    if (active !== current?.node) {
      for (const n of list.querySelectorAll('.current')) n.classList.remove('current')
      active = current?.node
      byNode.get(active)?.classList.add('current')
    }
  }
  let frame = null
  const onScroll = () => {
    if (!frame)
      frame = life.frame(() => {
        frame = null
        selectView()
      })
  }
  function render() {
    modes.replaceChildren(
      chips({ user: '提问', assistant: '回答', headings: '标题', all: '全部' }, set.mode, (m) => {
        set.mode = m
        set.page = 0
        render()
      }),
    )
    items = []
    byNode = new Map()
    let q = 0,
      a = 0
    for (const row of ctx.rows) {
      const n = row.role === 'user' ? ++q : ++a
      if (['all', row.role].includes(set.mode))
        items.push({ row, n, label: row.label || (row.role === 'user' ? '附件提问' : '正在生成…') })
      if (['all', 'headings'].includes(set.mode) && row.role === 'assistant')
        for (const h of row.body.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
          const label = clean(h.textContent, 150)
          if (label) items.push({ row, label, heading: h, n: parseInt(h.localName[1]) })
        }
    }
    if (set.query && !mini)
      items = items.filter((v) => v.label.toLowerCase().includes(set.query.toLowerCase()))
    list.replaceChildren()
    bottom.replaceChildren()
    active = null
    if (!items.length) {
      list.append(
        blank('outline', ctx.rows.length ? '没有符合条件的条目' : '这里会显示对话目录', null, null, true),
      )
      return
    }
    const start = mini
      ? Math.max(0, items.length - max)
      : Math.min(set.page * max, Math.floor((items.length - 1) / max) * max)
    for (const { row, label, n, heading } of items.slice(start, start + max)) {
      const index = heading
        ? 'H' + n
        : row.role === 'user'
          ? String(n).padStart(2, '0')
          : set.mode === 'all'
            ? '答'
            : String(n).padStart(2, '0')
      const entry = el('div', {
        class: 'row' + (heading ? ' sub' : ''),
        css: { paddingLeft: (heading ? Math.min(n, 4) * 6 : 3) + 'px' },
      })
      const go = () => {
        ctx.jump(row, heading)
        if (innerWidth < 820) ctx.closePanel()
      }
      entry.append(
        el(
          'button',
          { class: 'main', type: 'button', title: label, onclick: go },
          el('span', 'mini-icon', index),
          el('span', 'txt', label),
        ),
      )
      if (!heading && !mini)
        entry.append(
          ib(
            'more',
            '消息操作',
            (e) =>
              menuAt(ctx, e, [
                ['定位消息', 'arrow', go],
                ctx.opts.features.copy && [
                  '复制 Markdown',
                  'copy',
                  async () => {
                    const lib = await ctx.capture()
                    await lib.copy({ text: lib.captureMessage(row).md })
                    ctx.toast('已复制 Markdown')
                  },
                ],
                ctx.opts.features.bookmarks && ['收藏', 'bookmark', () => ctx.bookmark(row)],
                ctx.opts.features.reading && ['折叠或展开', 'down', () => ctx.fold(row)],
                ctx.opts.features.reading && ['专注阅读', 'book', () => ctx.readerView(row)],
                ctx.opts.features.export && ['导出', 'download', () => ctx.exportJob('one', { row })],
              ]),
            'action small',
          ),
        )
      if (!byNode.has(row.node)) byNode.set(row.node, entry)
      list.append(entry)
    }
    bottom.append(
      ib('top', '顶部', () => ctx.travel('top'), 'small'),
      ib('up', '上一条消息', () => ctx.travel('previous'), 'small'),
      flex(),
      hint(start + 1 + '–' + Math.min(start + max, items.length) + ' / ' + items.length),
      flex(),
      ib('down', '下一条消息', () => ctx.travel('next'), 'small'),
      ib('bottom', '底部', () => ctx.travel('bottom'), 'small'),
    )
    if (!mini && items.length > max)
      bottom.append(
        ib(
          'left',
          '上页',
          () => {
            set.page = Math.max(set.page - 1, 0)
            render()
          },
          'small',
          { disabled: start === 0 },
        ),
        ib(
          'right',
          '下页',
          () => {
            set.page++
            render()
          },
          'small',
          { disabled: start + max >= items.length },
        ),
      )
    onScroll()
  }
  ctx.listen(life, 'rows', life.debounce(render, 140))
  ctx.listen(life, 'view', onScroll)
  if (!ctx.opts.features.reading) life.on(document, 'scroll', onScroll, { capture: true, passive: true })
  render()
}
function collectionPager(life, element, refresh, page, total, size) {
  element.hidden = total <= size
  if (element.hidden) return
  element.replaceChildren(
    ib('left', '上一页', () => life.run(refresh, page - 1), 'small', { disabled: page === 0 }),
    flex(),
    hint(page * size + 1 + '–' + Math.min((page + 1) * size, total) + ' / ' + total),
    flex(),
    ib('right', '下一页', () => life.run(refresh, page + 1), 'small', {
      disabled: (page + 1) * size >= total,
    }),
  )
}
function promptsWidget({ ctx, life, box, mini }) {
  const list = el('div', 'gp-list')
  const pagination = line()
  let search = '',
    page = 0,
    request = 0
  const size = mini ? 4 : 30
  const paint = async (next = page) => {
    if (!ctx.owner) return
    const ticket = ++request
    page = next
    const result = await ctx.call('entries', {
      kind: 'prompts',
      offset: page * size,
      limit: size,
      query: search,
    })
    if (!life.active || ticket !== request) return
    if (!result.rows.length && page > 0) return paint(0)
    list.replaceChildren()
    if (!result.rows.length)
      list.append(blank('spark', search ? '没有匹配的提示词' : '把常用提示词存成模板', null, null, true))
    if (!mini) collectionPager(life, pagination, paint, page, result.total, size)
    for (const entry of result.rows) {
      const insert = () => ctx.task(() => withVariables(ctx, entry))
      const row = el(
        'div',
        'row',
        el(
          'button',
          { class: 'main', type: 'button', title: '插入 ' + entry.name, onclick: insert },
          el(
            'span',
            'stack flex',
            el('span', 'title cut', entry.name),
            el('span', 'excerpt', entry.body.slice(0, 180)),
          ),
        ),
      )
      row.append(
        ib(
          'more',
          '提示词操作',
          (e) =>
            menuAt(ctx, e, [
              ['插入提示词', 'arrow', insert],
              ['编辑', 'pen', () => templateDialog(ctx, entry)],
              [
                '复制模板',
                'copy',
                async () => {
                  await navigator.clipboard.writeText(entry.body)
                  ctx.toast('已复制模板')
                },
              ],
              [
                '删除',
                'trash',
                () =>
                  confirmDialog(ctx.rootUI, '删除提示词', entry.name, '删除', () =>
                    ctx.edit('prompts', entry, true),
                  ),
              ],
            ]),
          'small',
        ),
      )
      list.append(row)
    }
  }
  const refresh = life.debounce(() => paint(page), 100)
  if (!mini)
    box.append(
      queryBox('按名称、内容或标签查找', (v) => {
        search = v.toLowerCase()
        page = 0
        refresh()
      }).box,
      toggle(
        '输入 // 快速插入',
        ctx.opts.quickPrompts,
        (v) => ctx.task(() => ctx.configure({ quickPrompts: v })),
        '在空输入框输入 // 和名称或标签，选中后只填入内容。',
      ),
    )
  box.append(
    list,
    ...(mini ? [] : [pagination]),
    btn('新建提示词', () => templateDialog(ctx), { icon: 'plus', cls: 'secondary full' }),
  )
  ctx.listen(life, 'space', refresh)
  return paint()
}
function starsWidget({ ctx, life, box, mini }) {
  const rows = el('div', 'gp-list')
  const pagination = line()
  let page = 0,
    query = '',
    request = 0
  const size = mini ? 4 : 24
  const paint = async (next = page) => {
    if (!ctx.owner) return
    page = next
    const ticket = ++request
    const result = await ctx.call('entries', { kind: 'bookmarks', offset: page * size, limit: size, query })
    if (!life.active || ticket !== request) return
    if (!result.rows.length && page > 0) return paint(0)
    rows.replaceChildren()
    if (!mini) collectionPager(life, pagination, paint, page, result.total, size)
    for (const item of result.rows) {
      rows.append(
        el(
          'div',
          'row',
          el(
            'button',
            { type: 'button', class: 'main', onclick: () => ctx.task(() => ctx.goto(item, item)) },
            icon('bookmark', 14),
            el(
              'span',
              'stack flex',
              el('span', 'title cut', item.title),
              el('span', 'excerpt', item.body.slice(0, 200)),
            ),
          ),
          ib(
            'more',
            '收藏操作',
            (e) =>
              menuAt(ctx, e, [
                [
                  '查看收藏',
                  'book',
                  () =>
                    formModal(ctx.rootUI, {
                      title: item.title,
                      fields: el('div', 'gp-preview', item.body),
                      submit: '复制',
                      save: () => navigator.clipboard.writeText(item.body),
                    }),
                ],
                ['插入到输入框', 'quote', () => ctx.insert(item.body)],
                ['复制', 'copy', () => navigator.clipboard.writeText(item.body)],
                ['取消收藏', 'trash', () => ctx.edit('bookmarks', item, true)],
              ]),
            'small',
          ),
        ),
      )
    }
    if (ctx.owner && page === 0) {
      const result = await ctx.call('search', {
        params: { q: query, filters: { star: true }, limit: mini ? 3 : 30 },
      })
      if (!life.active || ticket !== request) return
      for (const item of result.rows)
        rows.append(
          el(
            'div',
            'row',
            el(
              'button',
              { type: 'button', class: 'main', onclick: () => ctx.goto(item) },
              icon('star', 15),
              el('span', 'cut', item.title),
            ),
            ib(
              'close',
              '取消对话收藏',
              () => ctx.task(() => ctx.call('meta', { ids: [item.id], patch: { star: false } })),
              'small',
            ),
          ),
        )
      if (!mini && result.total > 30 && ctx.opts.features.library)
        rows.append(
          btn('查看全部收藏对话', () => ctx.open('library', { star: true }), { cls: 'secondary full' }),
        )
    }
    if (!rows.childNodes.length)
      rows.append(
        blank('bookmark', query ? '没有匹配的记录' : '收藏的消息和片段会出现在这里', null, null, true),
      )
  }
  const refresh = life.debounce(() => paint(page), 130)
  if (!mini)
    box.append(
      queryBox('搜索收藏', (v) => {
        query = v
        page = 0
        refresh()
      }).box,
    )
  box.append(rows, ...(mini ? [] : [pagination]))
  ctx.listen(life, 'space', refresh)
  ctx.listen(life, 'recordChanged', (a) => {
    if (a === 'meta') refresh()
  })
  return paint()
}
function linksWidget({ ctx, life, box }) {
  const edit = (entry = {}) =>
    formModal(ctx.rootUI, {
      title: '常用链接',
      fields: [
        label('名称', formInput('name', { required: true }, entry.name)),
        label('网址', formInput('url', { required: true, type: 'url', placeholder: 'https://' }, entry.url)),
      ],
      save: (data) => ctx.edit('links', { id: entry.id, ...Object.fromEntries(data) }),
    })
  function render() {
    const list = el('div', 'gp-list')
    for (const entry of ctx.space.links)
      list.append(
        el(
          'div',
          'row',
          el(
            'a',
            { href: httpURL(entry.url), target: '_blank', rel: 'noopener noreferrer', class: 'main' },
            icon('link', 15),
            el('span', 'cut', entry.name),
          ),
          ib('pen', '编辑链接', () => edit(entry), 'small'),
          ib('trash', '删除链接', () => ctx.task(() => ctx.edit('links', entry, true)), 'small'),
        ),
      )
    box.replaceChildren(
      list,
      btn('添加链接', () => edit(), { icon: 'plus', cls: 'secondary' }),
    )
  }
  ctx.listen(life, 'space', render)
  render()
}
async function notesWidget({ ctx, life, box }) {
  const ref = ctx.ref()
  if (!ref || !ctx.owner) {
    box.append(blank('pen', '打开一段对话后添加笔记', null, null, true))
    return
  }
  const input = el('textarea', {
    class: 'gp-note',
    placeholder: '记下这次对话的想法…',
    maxlength: 100000,
    'aria-label': '会话笔记',
  })
  const indicator = el('span', 'gp-status')
  const c = await ctx.call('chat', { key: ref.id })
  if (!life.active) return
  input.value = c?.note || ''
  let prior = input.value,
    saving = false
  const owner = ctx.owner
  const save = async () => {
    if (saving || prior === input.value || ctx.owner !== owner) return
    const value = input.value
    saving = true
    try {
      if (!c && ctx.route?.key === ref.id) await ctx.catalogNow?.()
      if (ctx.owner !== owner) return
      await ctx.call('meta', { ids: [ref.id], patch: { note: value } })
      prior = value
      indicator.textContent = '已保存在本机'
    } catch (e) {
      indicator.textContent = e.message
      throw e
    } finally {
      saving = false
    }
    if (input.value !== prior) await save()
  }
  const wait = life.debounce(save, 650)
  life.on(input, 'input', () => {
    indicator.textContent = '待保存'
    wait()
  })
  life.on(input, 'blur', save)
  life.on(window, 'pagehide', save)
  life.on(document, 'visibilitychange', () => {
    if (document.hidden) return save()
  })
  life.use(() => {
    if (input.value !== prior) ctx.task(save)
  })
  box.append(
    input,
    line(
      indicator,
      flex(),
      btn(
        '复制',
        () =>
          ctx.task(async () => {
            await navigator.clipboard.writeText(input.value)
            ctx.toast('已复制笔记')
          }),
        { icon: 'copy', cls: 'small' },
      ),
    ),
  )
}
async function recentWidget({ ctx, life, box, mini }) {
  if (!ctx.owner) return
  const rows = await ctx.call('search', { params: { recent: true, sort: 'newest', limit: mini ? 4 : 40 } })
  if (!life.active) return
  const list = el('div', 'gp-list')
  if (!rows.rows.length) list.append(blank('history', '还没有访问记录', null, null, true))
  for (const entry of rows.rows)
    list.append(
      el(
        'div',
        'row',
        el(
          'button',
          { type: 'button', class: 'main', onclick: () => ctx.goto(entry) },
          icon('chat', 15),
          el('span', 'cut flex', entry.title),
          el('span', 'meta', stamp(entry.visited)),
        ),
      ),
    )
  box.replaceChildren(list)
}
function exportWidget({ ctx, box }) {
  box.append(
    btn('导出当前对话', () => ctx.task(() => ctx.exportJob('current')), {
      icon: 'download',
      cls: 'primary full',
      disabled: !ctx.rows.length,
    }),
    actionList([
      ctx.opts.features.library && ['选择多条', 'folder', () => ctx.open('library')],
      ['全部已收录', 'archive', () => ctx.task(() => ctx.exportJob('all', { title: '本机对话' }))],
    ]),
    hint('预览后可选 Markdown、PDF、HTML、TXT、JSON、DOCX 或 CSV。未加载的记录不会自动补齐。'),
  )
}
function actionsWidget({ ctx, box }) {
  const f = ctx.opts.features
  box.append(
    actionList([
      ['返回顶部', 'top', () => ctx.travel('top')],
      ['跳到底部', 'bottom', () => ctx.travel('bottom')],
      f.reading && ['沉浸阅读', 'book', () => ctx.toggleReading()],
      f.copy && [
        '复制对话',
        'copy',
        () =>
          ctx.task(async () => {
            const lib = await ctx.capture()
            if (!ctx.rows.length) throw Error('还没有已加载的消息')
            const md = ctx.rows
              .map(
                (row) =>
                  '## ' + (row.role === 'user' ? '你' : 'Gemini') + '\n\n' + lib.captureMessage(row).md,
              )
              .join('\n\n')
            await lib.copy({ text: md })
            ctx.toast('已复制页面加载的 ' + ctx.rows.length + ' 条消息')
          }),
      ],
      f.prompts && ['新建模板', 'spark', () => templateDialog(ctx)],
      f.bookmarks && [
        '收藏对话',
        'star',
        () =>
          ctx.task(async () => {
            const c = ctx.ref()
            if (!c) throw Error('对话尚未生成稳定地址')
            await ctx.catalogNow?.()
            await ctx.call('meta', { ids: [c.id], patch: { star: true } })
            ctx.toast('已收藏对话')
          }),
      ],
      f.assets && ['对话素材', 'layers', () => ctx.open('assets')],
      ['兼容性检查', 'speed', () => ctx.open('health')],
      ['扩展设置', 'settings', ctx.settings],
    ]),
  )
}
export const toolRenderers = {
  outline: outlineWidget,
  model: modelWidget,
  usage: usageWidget,
  stats: statsWidget,
  health: healthWidget,
  prompts: promptsWidget,
  stars: starsWidget,
  links: linksWidget,
  notes: notesWidget,
  recent: recentWidget,
  export: exportWidget,
  actions: actionsWidget,
}
