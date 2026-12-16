import { el, host, sheet, icon, formModal } from '../shared/ui.js'
import { replyNames } from '../shared/display.js'
import {
  all,
  one,
  visible,
  S,
  editing,
  metricText,
  nativeMeasurement,
  messageTime,
  readText,
  nativeActions,
  nativeLabels,
} from './adapter.js'
import { effectiveQuota, quotaLabel } from '../shared/quota.js'
import { hash, sleep, stamp } from '../shared/util.js'
import { exactTime, elapsedText, textMetrics, hasInfoLine, infoLineHeight } from '../shared/metrics.js'
import { themeVars } from './theme.js'
import { shellOnly } from '../shared/library.js'

const togglePattern =
  /^(?:显示思考步骤|显示思考过程|查看思考过程|查看思考步骤|显示思路|顯示思考步驟|顯示思考過程|顯示思緒|show (?:thinking|thoughts|thinking steps|reasoning)|view (?:thinking|thoughts))$/i
const isThought = (n) => {
  // A submenu can contain a "show thoughts" description, but the actual
  // accessible name must never identify a share, copy or export operation.
  const label = n.getAttribute('aria-label')?.trim()
  if (label) return togglePattern.test(label)
  return (
    !/分享|共享|共用|导出|匯出|share|export/i.test(n.textContent) &&
    nativeLabels(n).some((t) => togglePattern.test(t))
  )
}
const noThoughts = new WeakMap()
const checking = new WeakSet()
const replyCommands = {
  listen: /^(?:听回复|聽回覆|朗读|朗讀|朗读回答|收听|聆聽|Listen|Read aloud|Listen to response)$/i,
  details: /^(?:查看回答详情|查看回覆詳細資料|View response details|Show response details)$/i,
  gmail: /^(?:导出为 Gmail 邮件草稿|匯出為 Gmail 草稿|Draft in Gmail|Export (?:as draft )?to Gmail)$/i,
  colab: /^(?:导出到 Colab|匯出至 Colab|Export to Colab)$/i,
  replit: /^(?:导出到 Replit|匯出至 Replit|Export to Replit)$/i,
  report: /^(?:举报法律问题|回報法律問題|Report legal issue)$/i,
  branch:
    /^(?:创建新的分支对话|创建分支对话|在新对话中创建分支|建立新對話分支|建立新的分支對話|Branch (?:in|into) new chat|Create (?:a )?new branch)$/i,
  docs: /^(?:导出到 Google 文档|匯出至 Google 文件|Export to (?:Google )?Docs)$/i,
  notebook: /^(?:添加至笔记本|添加到笔记本|新增至筆記本|加入筆記本|Add to (?:a )?notebook)$/i,
}
const matchesReply = (node, key) => {
  if (key === 'thoughts') return isThought(node)
  const labels = nativeLabels(node)
  if (
    labels.some(
      (s) =>
        /分享|共享|共用|删除|刪除|share|delete|反馈/i.test(s) || (key !== 'report' && /report|举报/i.test(s)),
    )
  )
    return false
  const a = node.getAttribute('aria-label')?.trim()
  if (a && !replyCommands[key]?.test(a)) return false
  return labels.some((s) => replyCommands[key]?.test(s))
}
function thoughtControls(row) {
  const usable = (n) =>
    !n.closest('[data-gu-ui],.markdown,pre,code,blockquote,[contenteditable=true]') &&
    !n.matches('[disabled],[aria-disabled=true]')
  const direct = all(S.thoughtToggle, row.node).find(
    (n) => usable(n) && (isThought(n) || n.matches('[data-test-id="show-thoughts"]:not([aria-label])')),
  )
  const menus = all(S.answerMore, row.node).filter(
    (n) =>
      usable(n) &&
      !n.closest(S.sub + ',code-block,pre,[role=menu]') &&
      !/share|分享|共享|共用|export|导出|匯出/i.test(
        [n.dataset.testId, n.title, n.getAttribute('aria-label'), n.textContent].join(' '),
      ) &&
      (!n.getAttribute('aria-label') ||
        /^(?:显示更多选项|顯示更多選項|更多选项|更多選項|(?:show )?more options)$/i.test(
          n.getAttribute('aria-label').trim(),
        )),
  )
  const menu = menus.length === 1 ? menus[0] : null
  return { direct, menu }
}
async function replyAction(ctx, row, life, update, key = 'thoughts') {
  if (!life.active || !row.node.isConnected || ctx.rows[row.n] !== row || checking.has(row.node)) return
  const epoch = ctx.routeVersion
  const { direct, menu } = thoughtControls(row)
  if (key === 'thoughts' && direct && visible(direct)) {
    if (direct.getAttribute('aria-expanded') !== 'true') direct.click()
    direct.scrollIntoView({ block: 'nearest' })
    return
  }
  if (
    !menu ||
    menu.matches('[disabled],[aria-disabled=true]') ||
    ctx.streaming ||
    !visible(menu) ||
    row.role !== 'assistant' ||
    !row.node.contains(menu)
  )
    throw Error('当前回答暂无可用的菜单入口')
  const before = new Set(nativeActions())
  if ([...before].some((n) => n.closest('[role=menu],.mat-mdc-menu-panel')))
    throw Error('请先收起已打开的菜单')
  // Never click the opener twice. In Gemini the menu can be replaced by a
  // share control at the same location when there are no thinking steps.
  const oldPanels = new Set(all('[role=menu],.mat-mdc-menu-panel,.cdk-overlay-pane,gem-menu'))
  const oldBackdrops = new Set(all('.cdk-overlay-backdrop'))
  checking.add(row.node)
  let panel
  try {
    menu.click()
    for (let i = 0; i < 14; i++) {
      await sleep(60)
      if (
        !life.active ||
        ctx.routeVersion !== epoch ||
        ctx.rows[row.n] !== row ||
        !menu.isConnected ||
        document.hidden
      )
        return
      const choices = nativeActions().filter(
        (n) => !before.has(n) && (!n.closest(S.turn) || row.node.contains(n)),
      )
      const roots = [
        ...new Set(
          choices
            .map((n) => n.closest('[role=menu],.mat-mdc-menu-panel,gem-menu,.cdk-overlay-pane'))
            .filter((n) => n && !oldPanels.has(n)),
        ),
      ]
      const controlled = document.getElementById(menu.getAttribute('aria-controls') || '')
      panel = controlled
        ? roots.find((n) => n === controlled || controlled.contains(n) || n.contains(controlled))
        : roots.length === 1
          ? roots[0]
          : null
      if (!panel || panel.closest('dialog,[role=dialog]')) continue
      const candidates = choices.filter((n) => panel.contains(n))
      const items = candidates.filter((n) => matchesReply(n, key))
      ctx.menuInfo = { type: key, count: candidates.length, matched: items.length }
      const targets = items.filter((n) => !items.some((x) => x !== n && n.contains(x)))
      if (targets.length === 1) {
        if (key === 'thoughts' || key === 'details') ctx.closePanel?.()
        if (!targets[0].isConnected || !panel.contains(targets[0]) || !matchesReply(targets[0], key)) return
        targets[0].click()
        return
      }
      if (!targets.length && candidates.length && i >= 5) break
    }
    if (panel?.isConnected) {
      const backdrop = all('.cdk-overlay-backdrop').filter((n) => !oldBackdrops.has(n))
      if (backdrop.length === 1 && !document.querySelector('dialog[open],[role=dialog]')) backdrop[0].click()
      else
        panel.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            keyCode: 27,
            bubbles: true,
            cancelable: true,
          }),
        )
      if (key === 'thoughts') noThoughts.set(row.node, menu)
      update(row)
    }
    ctx.toast(key === 'thoughts' ? '这条回答的原生菜单没有提供思考步骤' : '这条回答的菜单里没有该操作')
  } finally {
    checking.delete(row.node)
  }
}
const baseRules =
  ':host{display:block;min-width:0;box-sizing:border-box;max-width:100%;font:12px/1.55 var(--gu-stat-font,"Segoe UI","Microsoft YaHei UI",sans-serif);font-variant-numeric:tabular-nums;color:var(--gu-stat-muted,#68736f);user-select:none;direction:ltr;pointer-events:auto}*{box-sizing:border-box}button,span{display:inline-flex;align-items:center;flex:none;gap:5px;color:inherit;font:inherit;white-space:nowrap}button{border:0;background:transparent;padding:2px 5px;border-radius:6px;cursor:pointer;min-width:0}button:hover,button:focus-visible{background:var(--gu-stat-soft,#eff5f3);color:var(--gu-stat-color,#126858)}svg{flex:none}button:focus-visible{outline:2px solid currentColor}@media print{:host{display:none!important}}'
const inlineRules =
  baseRules +
  ':host{inline-size:100%;clear:both}.row{display:flex;align-items:center;gap:5px 13px;flex-wrap:wrap;padding:3px 3px 5px;min-height:24px;letter-spacing:0}.row.user{justify-content:flex-end}.row.user.left{justify-content:start}.row>button{color:var(--gu-stat-color,#126858);margin-left:-4px}.row .missing{opacity:.88} @media(max-width:550px){.row{gap:2px 10px;font-size:11px}}'
const totalRules =
  baseRules +
  ':host{display:block;width:100%;flex:0 0 auto;min-height:26px;container-type:inline-size}.strip{display:flex;gap:2px 9px;align-items:center;justify-content:center;flex-wrap:wrap;padding:4px 6px 2px;min-height:25px}.quotas{display:flex;gap:8px;color:var(--gu-stat-color,#146858)}.quotas .low{color:var(--gu-stat-low,#aa520f)}.dot{height:3px;width:3px;border-radius:50%;background:currentColor;opacity:.6}.totals{display:flex;gap:11px}@container(max-width:500px){.strip{font-size:11px;gap:0 4px}.dot{display:none}.totals,.quotas{gap:6px}.strip button{padding:2px 3px}}@container(max-width:330px){.strip{justify-content:flex-start}}'
const layoutRules =
  '[data-gu-stat-anchor=relative]{position:relative!important}' +
  '[data-gu-stat-anchor]{margin-block-end:var(--gu-strip-height,29px)!important}' +
  'gu-conversation-summary[data-gu-ui]{position:absolute!important;inset-block-start:100%!important;inset-inline-start:0!important;width:100%!important;min-width:0!important;max-width:100%!important;z-index:5;pointer-events:auto}' +
  'gu-turn-info[data-gu-ui]{display:block!important;min-width:0!important;flex:none;align-self:stretch;max-width:100%;clear:both;box-sizing:border-box}' +
  'gu-stat-space[data-gu-ui]{display:block!important;height:' +
  infoLineHeight +
  'px;flex:none;pointer-events:none;user-select:none}' +
  'gu-turn-info[data-gu-reserved]{min-block-size:' +
  infoLineHeight +
  'px}' +
  ':is(' +
  S.user +
  '):has(' +
  S.editPrompt +
  ') + :is(gu-turn-info,gu-stat-space){display:none!important}' +
  'user-query:is(:hover,:focus-within):has(button[aria-label]) + gu-turn-info[data-shifted]{visibility:hidden!important;pointer-events:none!important}' +
  '@media print{gu-stat-space[data-gu-ui],gu-turn-info[data-gu-ui]{display:none!important}}'
const fingerprint = (r) => hash(r.mid + '|' + readText(r.body, 125))
const localeNumber = (n) => n.toLocaleString()
export function mountActivity(ctx, life) {
  const settings = ctx.opts.features.stats ? ctx.opts.activity : {}
  const replyLabels = replyNames()
  let shortcuts = ctx.opts.page.answerActions
  const active = () => !!ctx.route && !ctx.route.shared && !shellOnly(ctx.route)
  const seen = new Map(),
    records = new Map(),
    displays = new Map(),
    slots = new Map(),
    metrics = new WeakMap()
  const inline = new CSSStyleSheet(),
    totalStyle = new CSSStyleSheet()
  inline.replaceSync(inlineRules)
  totalStyle.replaceSync(totalRules)
  let bar,
    barKey = '',
    idle,
    generation = 0,
    ticket = 0,
    recordEpoch = '',
    tally = null
  let anchor, reflow
  life.use(sheet(document, layoutRules))
  const watchStrip = new ResizeObserver((entries) => {
    if (!anchor?.isConnected || !bar?.node.isConnected) return
    const h = Math.max(26, Math.ceil(entries[0].contentRect.height) + 4)
    if (h < 120 && anchor.style.getPropertyValue('--gu-strip-height') !== h + 'px')
      anchor.style.setProperty('--gu-strip-height', h + 'px')
  })
  const detachBar = () => {
    watchStrip.disconnect()
    anchor?.removeAttribute('data-gu-stat-anchor')
    anchor?.style.removeProperty('--gu-strip-height')
    anchor = null
    bar?.node.remove()
    barKey = ''
  }
  // Keep our information in a separate line after the turn. In particular,
  // user-query is a horizontal flex container in the signed-in Gemini site.
  function position(row, element) {
    const node = row.node,
      parent = node.parentElement
    if (!parent) return
    const slot = slots.get(row)
    if (slot && slot.previousElementSibling === node) slot.replaceWith(element)
    else if (element.parentElement !== parent || element.previousElementSibling !== node) node.after(element)
    if (slot) element.setAttribute('data-gu-reserved', '')
  }
  function align() {
    reflow = null
    if (ctx.scrolling) return
    const changes = []
    for (const row of near) {
      const widget = displays.get(row)
      if (!widget?.node.isConnected || !row.body?.isConnected) continue
      const r = widget.node.getBoundingClientRect()
      const textNode =
        row.role === 'user'
          ? one('.user-query-bubble-with-background,.query-text-line', row.node)
          : one('p,h1,h2,h3,pre,table,ul,ol', row.body)
      const t = (textNode || row.body).getBoundingClientRect()
      if (!r.width || !t.width) continue
      const left = Math.max(0, Math.min(t.left - r.left, r.width - 180))
      const right = Math.max(0, Math.min(r.right - t.right, r.width - 180))
      const alignRight = row.role === 'user' && ctx.opts.look.align !== 'left'
      changes.push([
        widget.node,
        alignRight ? 'paddingRight' : 'paddingLeft',
        Math.round(alignRight ? right : left) + 'px',
      ])
      if (row.role === 'user' && textNode) {
        const gap = r.top - (widget.dy || 0) - t.bottom
        const dy = -Math.round(Math.min(56, Math.max(0, gap - 7)))
        widget.dy = dy
        widget.node.toggleAttribute('data-shifted', dy !== 0)
        changes.push([widget.node, 'transform', 'translateY(' + dy + 'px)'])
      }
    }
    for (const [node, key, value] of changes) if (node.style[key] !== value) node.style[key] = value
  }
  function alignSoon() {
    if (!reflow) reflow = life.frame(align)
  }
  const watchWidth = new ResizeObserver(alignSoon)
  const theme = () => {
    const look = ctx.opts.features.theme ? ctx.opts.look : { ...ctx.opts.look, theme: 'native' }
    const v = themeVars(look, ctx.dark)
    return (
      ':host{--gu-stat-back:' +
      v.bg +
      ';--gu-stat-muted:' +
      (ctx.dark ? '#adb9b6' : '#64726e') +
      ';--gu-stat-color:' +
      v.primary +
      ';--gu-stat-soft:' +
      v.bubble +
      ';--gu-stat-low:' +
      (ctx.dark ? '#ffbc84' : '#994813') +
      ';--gu-stat-font:' +
      v.family +
      '}'
    )
  }
  const applyTheme = () => {
    const tokens = theme()
    inline.replaceSync(inlineRules + tokens)
    totalStyle.replaceSync(
      totalRules + tokens + ':host{background:var(--gu-stat-back);border-radius:0 0 12px 12px}',
    )
  }
  const measure = (row) => {
    let item = metrics.get(row)
    if (editing(row)) return item || { weight: 0, chars: 0 }
    if (!item || item.rev !== row.rev || item.mid !== row.mid) {
      item = { rev: row.rev, mid: row.mid, ...textMetrics(metricText(row)) }
      metrics.set(row, item)
    }
    return item
  }
  ctx.measureText = measure
  function relevant(row) {
    const mark = records.get(row.mid)
    if (!mark) return null
    const item = measure(row)
    item.sig ??= fingerprint(row)
    return item.sig === mark.sig ? mark : null
  }
  function details(row) {
    const item = measure(row),
      observation = relevant(row)
    if (!item.native) {
      const ms =
        row.role === 'assistant' && settings.elapsed
          ? nativeMeasurement(row, 'data-duration-ms') || nativeMeasurement(row, 'data-elapsed-ms')
          : null
      const tokens = settings.tokens ? nativeMeasurement(row, 'data-output-tokens') : null
      item.native = { time: settings.timestamps ? messageTime(row) : 0, ms, tokens }
    }
    const actual = item.native
    return {
      time: actual.time || observation?.at || 0,
      ownTime: !actual.time && !!observation?.at,
      ms: actual.ms || observation?.ms || 0,
      ownMs: !actual.ms && !!observation?.ms,
      tokens: actual.tokens ?? Math.ceil(item.weight),
      estimate: actual.tokens == null,
    }
  }
  const remove = (row, reserve = false) => {
    const node = displays.get(row)?.node
    const stub = slots.get(row)
    if (reserve && stub && node?.isConnected) node.replaceWith(stub)
    else node?.remove()
    displays.delete(row)
    if (!reserve) {
      stub?.remove()
      slots.delete(row)
    }
  }
  function draw(row) {
    if (!life.active || !active() || ctx.rows[row.n] !== row || !row.node.isConnected || document.hidden)
      return
    const user = row.role === 'user'
    const live = !user && ctx.streaming && row === ctx.rows.at(-1)
    if (
      live ||
      editing(row) ||
      (user && !settings.timestamps) ||
      (!user &&
        !(
          settings.timestamps ||
          settings.elapsed ||
          settings.tokens ||
          settings.thoughts ||
          shortcuts.length
        ))
    )
      return remove(row)
    const { time, ownTime, ms, ownMs, tokens, estimate } = details(row)
    const controls = !user && (settings.thoughts || shortcuts.length) ? thoughtControls(row) : null
    const thought =
      settings.thoughts &&
      !!(controls?.direct || (controls?.menu && noThoughts.get(row.node) !== controls.menu))
    const signature = [
      time,
      ownTime,
      ms,
      ownMs,
      tokens,
      estimate,
      thought,
      ctx.opts.look.align,
      controls?.menu ? shortcuts.join(',') : '',
    ].join('|')
    let widget = displays.get(row)
    if (
      widget?.node.isConnected &&
      widget.sig === signature &&
      widget.node.previousElementSibling === row.node
    )
      return
    const items = []
    if (settings.timestamps) {
      const when = time ? exactTime(time) : '时间未提供'
      const title = time
        ? ownTime
          ? user
            ? '本机记录的发送时间'
            : '本机观察到的完成时间'
          : 'Gemini 网页时间'
        : '网页没有提供这条历史消息的时间'
      items.push(
        el(
          'span',
          { title, class: time ? '' : 'missing' },
          icon('clock', 13),
          when + (ownTime ? ' · 本机' : ''),
        ),
      )
    }
    if (!user && settings.elapsed)
      items.push(
        el(
          'span',
          {
            title: ms
              ? ownMs
                ? '从本机发送到网页结束生成的时间'
                : '网页标注的生成耗时'
              : '历史回答缺少计时记录',
          },
          icon('stopwatch', 13),
          ms ? elapsedText(ms) : '耗时未记录',
        ),
      )
    if (!user && settings.tokens)
      items.push(
        el(
          'span',
          { title: estimate ? '按已加载回答正文粗估，不包含隐藏推理、输入或附件。' : '网页提供的输出 Token' },
          icon('sigma', 13),
          (estimate ? '约 ' : '') + localeNumber(tokens) + ' Token',
        ),
      )
    if (thought)
      items.push(
        el(
          'button',
          {
            type: 'button',
            title: '打开 Gemini 提供的思考步骤。部分回答可能没有此项。',
            onclick: () => ctx.task(() => replyAction(ctx, row, life, draw)),
          },
          icon('spark', 13),
          '思考步骤',
        ),
      )
    if (controls?.menu)
      for (const key of shortcuts) {
        const [name, glyph] = replyLabels[key]
        const run = () => ctx.task(() => replyAction(ctx, row, life, draw, key))
        items.push(
          el(
            'button',
            {
              type: 'button',
              title: name,
              'aria-label': name,
              onclick: () => {
                if (key === 'listen' || key === 'details') return run()
                const when = ctx.routeVersion
                const note = ['docs', 'gmail', 'colab', 'replit'].includes(key)
                  ? '此操作可能将回答内容传给目标服务，并在账号中生成文件或草稿。'
                  : key === 'report'
                    ? '将打开 Gemini 的举报入口。请核对内容后自行决定是否提交。'
                    : '将在 Gemini 中对这条回答执行所选操作。'
                formModal(ctx.rootUI, {
                  title: name,
                  fields: el('p', 'confirm-body', note),
                  submit: '继续',
                  save: () => {
                    if (when === ctx.routeVersion && life.active && ctx.rows[row.n] === row) return run()
                  },
                })
              },
            },
            icon(glyph, 14),
            name,
          ),
        )
      }
    if (!items.length) return remove(row)
    if (!widget) {
      widget = host('gu-turn-info', document.createDocumentFragment())
      widget.root.adoptedStyleSheets = [inline]
      displays.set(row, widget)
    }
    position(row, widget.node)
    alignSoon()
    widget.sig = signature
    widget.root.replaceChildren(el('div', 'row ' + (user ? 'user ' + ctx.opts.look.align : 'answer'), items))
  }
  const near = new Set()
  let paused = false
  // On very long pages even an empty observer callback leaves Chromium
  // measuring thousands of intersections per frame. Keep the current rows
  // intact and ask for a fresh viewport only when scrolling has stopped.
  function resumeObserver() {
    if (!paused || ctx.scrolling || document.hidden) return false
    paused = false
    near.clear()
    for (const node of seen.keys()) if (node.isConnected) observer.observe(node)
    return true
  }
  function paintNearby() {
    if (ctx.scrolling || document.hidden || paused) return
    if (ctx.rows.length >= 40)
      for (const [row, widget] of displays)
        if (!near.has(row) && !widget.root.activeElement) remove(row, true)
    for (const row of near) life.run(draw, row)
  }
  ctx.listen(life, 'scrollStart', () => {
    if (paused || seen.size < 160) return
    paused = true
    observer.disconnect()
    observer.takeRecords()
  })
  ctx.listen(life, 'scrollRest', () => {
    if (!resumeObserver()) paintNearby()
    alignSoon()
  })
  const observer = new IntersectionObserver(
    (entries) => {
      if (paused || !life.active) return
      for (const entry of entries) {
        const row = seen.get(entry.target)
        if (!row) continue
        if (entry.isIntersecting) {
          near.add(row)
        } else near.delete(row)
      }
      paintNearby()
    },
    { rootMargin: '580px 0px' },
  )
  function summary() {
    if (
      !settings.summary ||
      !active() ||
      !ctx.editor?.isConnected ||
      !ctx.rows.length ||
      document.hidden ||
      ctx.immersive
    ) {
      detachBar()
      return
    }
    const wrap =
      ctx.editor.closest('input-area-v2,.input-area-container,input-container') ||
      ctx.editor.closest('.text-input-field')
    if (!wrap || wrap.closest('[contenteditable=true]')) return detachBar()
    if (anchor !== wrap) {
      detachBar()
      anchor = wrap
      anchor.setAttribute(
        'data-gu-stat-anchor',
        getComputedStyle(wrap).position === 'static' ? 'relative' : 'keep',
      )
    }
    if (!bar) {
      bar = host('gu-conversation-summary', wrap)
      bar.root.adoptedStyleSheets = [totalStyle]
    } else if (bar.node.parentElement !== wrap) wrap.append(bar.node)
    watchStrip.observe(bar.node)
    const q = ctx.opts.features.quota && ctx.opts.quota.position !== 'popup'
    const general = q
      ? ctx.quotas.filter((x) => x.page && x.source === 'panel').map((x) => effectiveQuota(x))
      : []
    const session = general.find((x) => x.period === 'session'),
      week = general.find((x) => x.period === 'week')
    const quota = ctx.status().quota
    const key = JSON.stringify([
      tally,
      ctx.rows.length,
      ctx.streaming,
      session?.percent,
      week?.percent,
      session?.at,
      week?.at,
      session?.stale,
      week?.stale,
      quota?.at,
      quota?.stale,
      quota?.percent,
      ctx.opts.quota.position,
      ctx.opts.quota.warn,
      q,
      ctx.opts.features.workspace,
    ])
    if (key === barKey && bar.node.isConnected) return
    barKey = key
    const strip = el('div', 'strip')
    const main = el(ctx.opts.features.workspace ? 'button' : 'span', {
      class: 'totals',
      type: 'button',
      title: '仅统计已加载的消息。累计耗时只包括有记录的回答。',
      onclick: ctx.opts.features.workspace ? () => ctx.open('stats') : null,
    })
    main.append(
      el(
        'span',
        '',
        icon('chat', 13),
        String(tally?.questions ?? ctx.rows.filter((r) => r.role === 'user').length) + ' 轮',
      ),
    )
    if (settings.elapsed) {
      const part =
        tally?.timed && tally.timed < tally.answers ? ' (' + tally.timed + '/' + tally.answers + ')' : ''
      main.append(
        el(
          'span',
          '',
          icon('stopwatch', 13),
          tally?.timed
            ? '累计 ' + elapsedText(tally.ms) + part
            : ctx.streaming
              ? '正在生成…'
              : '总耗时未记录',
        ),
      )
    }
    if (settings.tokens && tally)
      main.append(
        el(
          'span',
          { title: '已加载提问和回答的正文估算，非官方用量' },
          '约 ' + localeNumber(Math.ceil(tally.weight)) + ' Token',
        ),
      )
    strip.append(main)
    if (q) {
      const group = el(ctx.opts.features.workspace ? 'button' : 'span', {
        type: 'button',
        class: 'quotas',
        onclick: ctx.opts.features.workspace ? () => ctx.open('model') : null,
      })
      const add = (item, name) => {
        const label = item?.stale
          ? item.period === 'week'
            ? '本周待更新'
            : '时段待更新'
          : item && item.percent != null
            ? name + ' ' + item.percent + '%'
            : quotaLabel(item)
        group.append(
          el(
            'span',
            {
              class: item?.percent != null && item.percent <= ctx.opts.quota.warn ? 'low' : '',
              title: item
                ? ['读取于 ' + stamp(item.at), item.reset ? '重置时间 ' + stamp(item.reset) : '']
                    .filter(Boolean)
                    .join('\n')
                : '点此查看用量来源',
            },
            label,
          ),
        )
      }
      group.append(icon('pie', 13))
      if (session || week) {
        if (session) add(session, '时段剩余')
        if (week) add(week, '本周剩余')
        const at = Math.min(...general.map((item) => item.at))
        group.append(
          el('span', { title: '官方用量快照 · ' + stamp(at) }, '快照' + ' ' + exactTime(at).slice(11, 16)),
        )
      } else group.append(el('span', '', quota ? quotaLabel(quota) : '查看额度'))
      strip.append(el('i', 'dot'), group)
      if (ctx.nativeUsage?.()) {
        const title = '前往 Gemini 更新额度'
        strip.append(
          el(
            'button',
            {
              type: 'button',
              class: 'refresh',
              'aria-label': title,
              title,
              onclick: () =>
                ctx.task(async () => {
                  if (ctx.opts.features.workspace) await ctx.open('model')
                  await ctx.revealUsage?.()
                }),
            },
            icon('reset', 13),
          ),
        )
      }
    }
    bar.root.replaceChildren(strip)
  }
  function total() {
    idle?.()
    idle = null
    const rev = ++generation
    tally = null
    if (!active() || document.hidden || !ctx.rows.length || !settings.summary) {
      summary()
      return
    }
    const rows = ctx.rows.slice()
    let i = 0
    const value = { questions: 0, answers: 0, timed: 0, ms: 0, weight: 0 }
    function work(deadline) {
      if (!life.active || rev !== generation || document.hidden) return
      const start = performance.now()
      do {
        const row = rows[i++]
        if (row.role === 'user') value.questions++
        else value.answers++
        if (ctx.streaming && row === rows.at(-1) && row.role === 'assistant') continue
        if (settings.tokens) value.weight += measure(row).weight
        if (settings.elapsed && row.role === 'assistant') {
          const ms = details(row).ms
          if (ms) {
            value.ms += ms
            value.timed++
          }
        }
      } while (i < rows.length && performance.now() - start < 5 && deadline.timeRemaining() > 1)
      if (i < rows.length) idle = life.idle(work, 650)
      else {
        idle = null
        tally = value
        ctx.activity = value
        ctx.emit('totals')
        summary()
      }
    }
    idle = life.idle(work, 450)
    if (!bar?.node.isConnected) summary()
  }
  const refreshTotals = life.debounce(total, 115)
  function sync() {
    if (!active() || document.hidden) return
    for (const [node, row] of seen)
      if (ctx.rows[row.n] !== row || !node.isConnected || !hasInfoLine(row.role, settings, shortcuts)) {
        observer.unobserve(node)
        seen.delete(node)
        near.delete(row)
        remove(row)
      }
    for (const row of ctx.rows)
      if (!seen.has(row.node) && hasInfoLine(row.role, settings, shortcuts)) {
        seen.set(row.node, row)
        if (!paused) observer.observe(row.node)
      }
    // Even a short thread can be taller than the viewport. Reserve space
    // before saving any reading position so later controls cannot move it.
    for (const row of seen.values()) {
      if (
        slots.has(row) ||
        !row.node.isConnected ||
        editing(row) ||
        (row.role === 'assistant' && row === ctx.rows.at(-1) && ctx.streaming)
      )
        continue
      const stub = el('gu-stat-space', { 'data-gu-ui': '', 'aria-hidden': 'true' })
      slots.set(row, stub)
      const widget = displays.get(row)
      if (widget) widget.node.setAttribute('data-gu-reserved', '')
      else row.node.after(stub)
    }
    if (!resumeObserver()) paintNearby()
    if (!ctx.rows.length) summary()
    refreshTotals()
  }
  function reset(leaving = false) {
    generation++
    ticket++
    idle?.()
    idle = null
    refreshTotals.cancel()
    observer.disconnect()
    paused = false
    observer.takeRecords()
    seen.clear()
    near.clear()
    for (const row of displays.keys()) remove(row)
    if (leaving && slots.size) {
      const stale = [...slots.values()]
      const cleanup = () => {
        for (const stub of stale) stub.remove()
        life.cleanups.delete(cleanup)
      }
      life.use(cleanup)
      life.later(cleanup, 130)
    } else for (const stub of slots.values()) stub.remove()
    slots.clear()
    records.clear()
    recordEpoch = ''
    barKey = ''
    detachBar()
    tally = ctx.activity = null
  }
  async function load() {
    const route = ctx.route,
      owner = ctx.owner
    if (!active() || !owner || !route?.key || !ctx.opts.features.search || ctx.temporary) return
    const id = owner + '|' + route.key
    if (recordEpoch === id) return
    recordEpoch = id
    const t = ++ticket
    const rows = await ctx.call('timings', { key: route.key }).catch(() => [])
    if (t !== ticket || !life.active || route !== ctx.route || owner !== ctx.owner) return
    for (const row of rows) if (!records.has(row.mid)) records.set(row.mid, row)
    if (rows.length) sync()
  }
  async function store({ row, at, ms }) {
    if (!active() || !row?.node.isConnected || ctx.rows[row.n] !== row) return
    const entry = { mid: row.mid, at, ms, sig: fingerprint(row) }
    records.set(entry.mid, entry)
    metrics.delete(row)
    if (near.has(row)) draw(row)
    refreshTotals()
    const key = ctx.route?.key,
      owner = ctx.owner
    if (!key || !owner || ctx.temporary || !ctx.opts.features.search || !ctx.opts.autoIndex) return
    try {
      await ctx.catalogNow?.()
      if (life.active && ctx.owner === owner && ctx.route?.key === key)
        await ctx.call('timings', { key, entry })
    } catch (e) {
      if (life.active && owner === ctx.owner && ctx.route?.key === key) throw e
    }
  }
  ctx.listen(life, 'turnTiming', store)
  ctx.listen(life, 'pagePreview', (page) => {
    shortcuts = page.answerActions
    sync()
  })
  ctx.listen(life, 'privacy', reset)
  ctx.listen(life, 'route', () => {
    reset(true)
    life.run(load)
  })
  ctx.listen(life, 'owner', load)
  ctx.listen(life, 'recordChanged', (area) => {
    if (area === 'erase') {
      reset()
      sync()
    }
  })
  ctx.listen(life, 'theme', () => {
    applyTheme()
    sync()
  })
  ctx.listen(life, 'rows', sync)
  ctx.listen(life, 'root', () => {
    watchWidth.disconnect()
    if (ctx.root) watchWidth.observe(ctx.root)
    alignSoon()
  })
  ctx.listen(life, 'panel', alignSoon)
  ctx.listen(life, 'stream', () => {
    sync()
    summary()
  })
  for (const name of ['controls', 'reader', 'quota', 'settings']) ctx.listen(life, name, summary)
  life.on(document, 'visibilitychange', () => {
    if (!document.hidden) {
      sync()
      summary()
    }
  })
  life.use(() => {
    reset()
    watchWidth.disconnect()
    ctx.measureText = null
  })
  if (ctx.root) watchWidth.observe(ctx.root)
  applyTheme()
  life.run(load)
  sync()
}
