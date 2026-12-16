import { S, all, one, visible } from './adapter.js'
import { clean } from '../shared/util.js'
import { parseQuota } from '../shared/quota.js'

const titleSelector =
  '[role=heading],h1,h2,h3,h4,h5,.usage-title,.title,.label,[data-model-name],[data-test-id*="usage-title"]'
const meterSelector = '[role=progressbar],[role=meter],progress,meter,mat-progress-bar,[aria-valuenow]'
const limitHeading =
  /^(?:Gemini\s*)?(?:(?:查看|檢視)?(?:用量|使用量|使用|用量和|用量與)(?:限制|限额|限額|上限|配额|配額)|usage (?:limits?|and limits|details)|limits and usage)$/i
const period =
  /^(?:当前时段|当前会话|本次会话|本次时段|目前工作階段|目前時段|当前用量|目前用量|每周|每週|本周|本週|今日|每日|\d+\s*(?:小时|小時|天)|current (?:session|usage|period)|this week|weekly|daily|\d+[- ]?hour)/i
const ignored =
  S.turn + ',message-content,[data-gu-ui],[contenteditable=true],.markdown,[role=menu],[role=menuitem]'
const title = (n) =>
  clean(
    n.getAttribute('aria-label') || one(titleSelector, n)?.textContent || n.innerText?.trim().split('\n')[0],
    100,
  )
export function usagePanels(ctx) {
  if (ctx.route?.view === 'usage') {
    const main =
      one(
        'usage-metrics-window,usage-limits-page,usage-page,.usage-metrics-container,main [data-test-id="usage-limits"]',
      ) ||
      one('main,[role=main]') ||
      document.body
    if (main && !ctx.foreign.has(main)) return [main]
  }
  const result = []
  for (const n of all(S.quota + ',' + S.quotaSurface)) {
    if (ctx.foreign.has(n) || n.closest(ignored) || n.matches('button,a') || !visible(n)) continue
    if (
      !n.matches(S.quota) &&
      ![
        title(n),
        ...all(titleSelector, n)
          .slice(0, 3)
          .map((el) => clean(el.textContent, 70)),
      ].some((s) => limitHeading.test(s))
    )
      continue
    if (!result.some((root) => root.contains(n))) result.push(n)
  }
  return result
}

// The standalone /usage page is not a modal. It can put the next reset
// before the percentage in weekly rows and after it in the current period.
// Only keep recognised labels and numeric parts, never adjacent navigation,
// account text, subscription promotions, or conversation titles.
const periodLabels =
  /^(?:当前用量|当前时段|当前会话|本次会话|目前用量|目前時段|目前工作階段|每周限额|每周用量|每週限額|每週用量|本周用量|本週用量|本周限额|每周上限|每週上限|current (?:usage|session|period|limit)|weekly (?:usage|limits?|allowance)|this week|weekly|(?:5|五)\s*[- ]?(?:hours?|小时|小時)(?: limit|用量|限额)?)$/i
const percentText =
  /(?:已使用|已用|已消耗|已耗用|剩余|剩餘|尚餘|用量已达|used|remaining)[:： ]*(?:了\s*)?\d{1,3}(?:\.\d+)?\s*[%％]|\d{1,3}(?:\.\d+)?\s*[%％]\s*(?:used|consumed|remaining|left|已使用|已用|剩余|剩餘)/i
function periodName(label) {
  if (!periodLabels.test(label)) return ''
  return /周|週|weekly|week/i.test(label) ? 'week' : 'session'
}
export function standaloneReadings(root, foreign) {
  const skip =
    S.turn +
    ',nav,aside,side-navigation-content,bard-sidenav,[data-gu-ui],[contenteditable=true],button,a,[hidden],[aria-hidden=true],script,style'
  const groups = new Map()
  // Read static label nodes in the rendered main region. Limit the walk to
  // the quota page and discard skeletons or incomplete/conflicting values.
  const nodes = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let t = walker.nextNode(); t && nodes.length < 160; t = walker.nextNode()) {
    const label = clean(t.data, 120)
    if (!label || t.parentElement?.closest(skip)) continue
    if (periodName(label)) nodes.push([t.parentElement, label])
  }
  for (const [origin, label] of nodes) {
    if (!visible(origin) || foreign?.has(origin)) continue
    let best = ''
    for (let n = origin; n && root.contains(n); n = n.parentElement) {
      if (nodes.some(([o]) => o !== origin && n.contains(o))) break
      const raw = n.innerText || ''
      if (raw.length > 600) break
      if (percentText.test(raw)) {
        best = raw
        if (/重置|重設|刷新|重设|reset|refresh/i.test(raw)) break
      }
      if (n === root) break
    }
    if (!best) continue
    const pct = [...best.matchAll(new RegExp(percentText.source, 'gi'))].map((m) => m[0]).join(' ')
    const reset = best
      .split(/\n/)
      .map((line) => clean(line, 150))
      .find((line) => /重置|重設|刷新|重设|reset|refresh/i.test(line))
    const time = reset?.replace(label, '').replace(percentText, '').trim() || ''
    const q = parseQuota([label, pct, time].join(' '), { source: 'panel', label })
    if (q?.percent == null) continue
    const scope = periodName(label)
    q.period = scope
    q.window = ''
    q.page = true
    if (groups.has(scope) && groups.get(scope)?.percent !== q.percent) groups.set(scope, null)
    else if (!groups.has(scope)) groups.set(scope, q)
  }
  return [...groups.values()].filter(Boolean)
}
export function discardUsageRows(ctx) {
  if (ctx.route?.view !== 'usage') return
  for (const root of usagePanels(ctx)) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode()))
      if (periodName(clean(node.data, 120))) ctx.foreign.add(node.parentElement)
  }
}
function meaning(text) {
  const free = /remaining|left\b|剩余|剩下|剩餘|尚餘|可用额度|可用額度/i.test(text)
  const used = /\bused\b|consumed|已使用|已用|已消耗|已耗用/i.test(text)
  return free === used ? '' : used ? 'used' : 'remaining'
}
function barReading(bar, raw) {
  if (!bar) return {}
  const accessible = clean(
    [bar.getAttribute('aria-label'), bar.getAttribute('aria-valuetext')].filter(Boolean).join(' '),
    180,
  )
  const semantic = meaning(accessible) || meaning(raw)
  const value = bar.getAttribute('aria-valuenow') ?? bar.getAttribute('value')
  const min = Number(bar.getAttribute('aria-valuemin') ?? bar.getAttribute('min') ?? 0)
  const max = Number(
    bar.getAttribute('aria-valuemax') ?? bar.getAttribute('max') ?? (bar.matches('progress,meter') ? 1 : 100),
  )
  const data = { semantic, accessible }
  if (
    semantic &&
    value?.trim() &&
    +value >= min &&
    +value <= max &&
    max > min &&
    Number.isFinite(max - min)
  ) {
    const v = (100 * (+value - min)) / (max - min)
    if (semantic === 'used') data.usedPercent = v
    else data.remainingPercent = v
  }
  return data
}
// Walk up only as far as the nearest single-meter group. A weekly row must
// never borrow the current window's reset or label.
function meterRow(bar, panel) {
  let candidate = bar
  for (let n = bar.parentElement; n && panel.contains(n); n = n.parentElement) {
    if (all(meterSelector, n).filter((x) => !x.parentElement?.closest(meterSelector)).length > 1) break
    candidate = n
    if (n === panel || n.matches('li,section,[role=listitem],.usage-item,' + S.quotaRow)) break
  }
  return candidate
}
function readRow(row, lines, suppliedLabel = '') {
  const bar = row && (row.matches(meterSelector) ? row : one(meterSelector, row))
  const m = barReading(bar, lines)
  const raw = clean(lines, 450)
  const heading = row && clean(one(titleSelector, row)?.textContent, 100)
  const first = lines
    .split(/\n/)
    .map((x) => clean(x, 90))
    .find((line) => period.test(line) && !/\d\s*[%％]|重置|refresh|reset/i.test(line))
  let name =
    suppliedLabel ||
    row?.dataset.quotaLabel ||
    (heading && !limitHeading.test(heading) ? heading : '') ||
    first ||
    (row?.matches('.gxu-weekly') ? '每周用量' : row?.matches('.gxu-currently') ? '当前时段' : '')
  if (!name && m.accessible && period.test(m.accessible)) name = m.accessible
  name = clean(
    name.replace(
      /(?:[：:·,，\- ]*(?:\d+(?:\.\d+)?\s*[%％]|(?:已使用|已用|剩余|剩餘|刷新|重置|resets?|used|remaining)\s*\d).*)$/i,
      '',
    ),
    90,
  )
  const uniqueLabel = name && !raw.includes(name) ? name + ' ' : ''
  const extra = m.accessible && !raw.includes(m.accessible) ? ' ' + m.accessible : ''
  const q = parseQuota(uniqueLabel + raw + extra, { source: 'panel', label: name, ...m })
  if (q && (m.usedPercent != null || m.remainingPercent != null)) q.meter = m.semantic
  return q
}
export function panelReadings(panel) {
  let items = all(S.quotaRow, panel).filter((n) => visible(n) && !one(S.quotaRow, n) && !n.closest(ignored))
  if (!items.length)
    items = [
      ...new Set(
        all(meterSelector, panel)
          .filter((n) => visible(n) && !n.closest(ignored) && !n.parentElement?.closest(meterSelector))
          .map((b) => meterRow(b, panel)),
      ),
    ]
  if (items.length) return items.map((n) => readRow(n, n.innerText || '')).filter(Boolean)
  const lines = (panel.innerText || '')
    .split(/\n/)
    .map((x) => clean(x, 220))
    .filter(Boolean)
  const groups = []
  for (const line of lines) {
    if (period.test(line) && !/后重置|後重設|后刷新|until reset|after|left until/i.test(line)) groups.push([])
    groups.at(-1)?.push(line)
  }
  if (groups.length > 1)
    return groups.map((lines) => readRow(null, lines.join('\n'), lines[0])).filter(Boolean)
  const data = readRow(panel, lines.join('\n'))
  return data ? [data] : []
}
