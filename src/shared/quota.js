import { clean, clamp, stamp } from './util.js'

const unavailable =
  /temporarily unavailable|not available|currently unavailable|disabled for|无法使用|不可用|無法使用|暫不支援|暂不支持/i
const empty =
  /you(?:'ve|’ve| have)? (?:reached|hit|exceeded) .{0,85}(?:quota|limit)|limit (?:has been )?reached|(?:quota|credits?) (?:is )?(?:exhausted|used up)|已(?:经|經)?(?:用完|用尽|用盡|耗尽|耗盡)|已(?:经|經)?(?:达到|達到|超出).{0,62}(?:上限|限额|限額|配额|配額)|(?:上限|限額|限额)已(?:经|經)?(?:达到|達到)|已無剩餘|已无剩余|次数已用尽|上限に達/i
const almost =
  /near(?:ing)? (?:the |your )?limit|approaching|almost (?:out|reached)|接近|快要用完|即将(?:用尽|达到|超出)|即將(?:用盡|達到|超出)|剩余不多/i
const usage =
  /用量|额度|配额|上限|限额|剩余|剩下|可再|重置|恢复|限制|額度|配額|限額|剩餘|重設|恢復|用尽|用完|usage|limit|quota|reset|remaining|left|credits?|available again|try again (?:at|in|after)/i
const dateWords =
  /(?:重置|恢复|重設|恢復|刷新|重设|更新限额|可再次|再试|將於|将于|reset|refresh|try again|available again|resumes?|renews?)/i
const noticeDate =
  /(?:\b(?:today|tomorrow|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b|今天|明天|明日|今日)/i
const compactNumber = (s) => {
  const n = Number(s?.replace(/,/g, ''))
  return Number.isFinite(n) && n >= 0 && n <= 1e9 ? n : null
}
function pickNum(s, ...patterns) {
  for (const re of patterns) {
    const m = s.match(re)
    if (m) return compactNumber(m[1])
  }
  return null
}
export function parseReset(s, now = Date.now()) {
  const i = s.search(dateWords)
  if (i < 0) return 0
  const after = s.slice(i, i + 110),
    phrase = s.slice(Math.max(0, i - 48), i + 110)
  // A period such as "every 5 hours" does not specify where we are in that period.
  const rel =
    after.match(
      /(?:\b(?:in|after)\s+|还需|還需|需等待|还剩|還剩|尚需|倒[计計][时時][：:]?|[时時][间間][：:])\s*(?:約|约|about\s+)?(\d{1,3})\s*(hours?|hrs?|h\b|minutes?|mins?|m\b|天|days?|小时|小時|分钟|分鐘)(?:\s*(?:and\s*)?(\d{1,2})\s*(?:minutes?|mins?|m\b|分钟|分鐘))?/i,
    ) ||
    phrase.match(
      /(\d{1,3})\s*(小时|小時|分钟|分鐘|天)(?:\s*(\d{1,2})\s*(?:分钟|分鐘))?\s*[后後]\s*(?:重置|恢复|重設|重设|刷新|恢復|可再次|再试)/,
    ) ||
    phrase.match(
      /(\d{1,3})\s*(hours?|hrs?|h\b|minutes?|mins?|m\b|days?)(?:\s*(?:and\s*)?(\d{1,2})\s*(?:minutes?|mins?|m\b))?\s*(?:(?:left|remaining)\s+)?(?:until|before|to)\s+(?:the\s+)?reset/i,
    )
  if (
    rel &&
    !/\d{1,2}[:：]\d{2}/.test(
      after.slice(0, after.indexOf(rel[0]) < 0 ? Number.MAX_SAFE_INTEGER : after.indexOf(rel[0])),
    )
  ) {
    const factor = /^h|时|時/i.test(rel[2]) ? 60 : /^d|天/i.test(rel[2]) ? 1440 : 1
    return now + (Number(rel[1]) * factor + Number(rel[3] || 0)) * 60000
  }
  const time = phrase.match(/(?:(上午|下午|晚上|早上)\s*)?(\d{1,2})[:：](\d{2})\s*([ap]\.?m\.?)?/i)
  if (
    !time ||
    /\b(?:GMT|UTC|[A-Z]{2,4}T)\b/.test(phrase) ||
    /\b(?:gmt|utc|[pecm][ds]t|cest|cet|jst|kst|ist|bst)\b|\bevery\s+\d+\s*(?:hours?|days?)/i.test(phrase)
  )
    return 0
  let hour = Number(time[2])
  const minute = Number(time[3])
  if (hour > 23 || minute > 59 || ((time[1] || time[4]) && (hour < 1 || hour > 12))) return 0
  if ((/下午|晚上/.test(time[1]) || /^p/i.test(time[4])) && hour < 12) hour += 12
  if ((/上午|早上/.test(time[1]) || /^a/i.test(time[4])) && hour === 12) hour = 0
  const d = new Date(now)
  d.setHours(hour, minute, 0, 0)
  const date =
    phrase.match(/(?:(20\d{2})\s*[年/-]\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*(?:日|号|號)?/) ||
    phrase.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/) ||
    phrase.match(/\b()(0?[1-9]|1[0-2])\/(1[3-9]|2\d|3[01])(?=\s+(?:at\s+)?\d{1,2}:)/i) ||
    phrase.match(/(?:于|於)\s*()(\d{1,2})[/-](\d{1,2})(?=\s+\d{1,2}:)/)
  if (date) {
    const y = Number(date[1]) || d.getFullYear()
    d.setFullYear(y, Number(date[2]) - 1, Number(date[3]))
    if (d.getMonth() !== Number(date[2]) - 1 || d.getDate() !== Number(date[3])) return 0
    if (!date[1] && d.getTime() <= now) {
      const today = new Date(now)
      if (today.getMonth() >= 10 && d.getMonth() <= 1) d.setFullYear(y + 1)
      else if (today.getMonth() !== d.getMonth() || today.getDate() !== d.getDate()) return 0
    }
  } else if (/明天|明日|tomorrow/i.test(phrase)) d.setDate(d.getDate() + 1)
  else if (/(?:^|\s)\d{1,2}[/-]\d{1,2}\s+(?:at\s+)?\d{1,2}:\d{2}/i.test(phrase)) return 0
  else if (
    /星期|周[一二三四五六日天]|週[一二三四五六日天]|(?:Mon|Tues?|Wed|Thur?s?|Fri|Sat|Sun)(?:day)?\b|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w+\s+\d+/i.test(
      phrase,
    )
  )
    return 0
  else if (d.getTime() <= now && !noticeDate.test(phrase)) d.setDate(d.getDate() + 1)
  return d.getTime()
}
export function parseQuota(
  raw,
  {
    label = '',
    source = 'notice',
    now = Date.now(),
    semantic = '',
    usedPercent = null,
    remainingPercent = null,
  } = {},
) {
  const s = clean(raw, 500)
  if (
    !s ||
    (!usage.test(s) &&
      !unavailable.test(s) &&
      !empty.test(s) &&
      !almost.test(s) &&
      source !== 'panel' &&
      !/(?:已用|已使用|可用)\s*\d[\d,]*\s*(?:次|条|條|个|個)/.test(s))
  )
    return null
  const ofLimit = s.match(
    /(?:已达(?:到)?|已達(?:到)?|reached)\s*(?:用量|使用|此|本周)?(?:上限|限额|限額)的?\s*(\d{1,3}(?:\.\d+)?)\s*[%％]/i,
  )
  const exhausted =
    empty.test(s) &&
    !almost.test(s) &&
    (!ofLimit || Number(ofLimit[1]) === 100) &&
    !/(?:已用完|已达|have reached|you've reached|you’ve reached).{0,25}\b(?:[1-9]?[0-9])\s*[%％]/i.test(s)
  const blocked = unavailable.test(s)
  let remaining = pickNum(
    s,
    /(?:剩余|剩餘|剩下|可用|还可(?:以)?(?:发送|使用|提问)?|可再|僅餘|仅余|remaining)[:：]?\s*(\d+(?:,\d{3})*)\s*(?:次|条|條|个|個|messages?|prompts?|requests?|credits?|\/(?=\d+\s*(?:次|条|條|messages?|prompts?|requests?|credits?|$))|[，。]|$)/i,
    /(?<![\d.,])(\d+(?:,\d{3})*)\s*(?:more\s+)?(?:messages?|prompts?|requests?|credits?|responses?|次|条|條)?\s*(?:remaining|left|more (?:requests?|prompts?|messages?)|可用)/i,
    /(?:you (?:have|can (?:send|use)))\s*([\d,]+)\s+more\s+(?:prompts?|messages?|requests?)/i,
  )
  let used = pickNum(
    s,
    /(?:已(?:经|經)?(?:使用|消耗|用掉|用)|used[:：]?)\s*(\d+(?:,\d{3})*)(?![\d,.%％])(?!\s*(?:%|％|小时|小時|分钟|分鐘|天|hours?|mins?|days?))/i,
    /(?<![\d.,])(\d+(?:,\d{3})*)\s*(?:prompts?|requests?|messages?|credits?)\s+used\b/i,
  )
  let total = pickNum(
    s,
    /(?:共计|合计|总计|總計|上限为|總額|总额度|总共|共|total(?: limit)?[:：]?)\s*([\d,]+)(?![\d,%])/i,
  )
  const pair = s.match(
    /([\d,]+)\s*(?:\/|\bout of\b|\bof\b)\s*([\d,]+)\s*(?:prompts?|messages?|requests?|credits?|次|条|條|个|個)?\s*(used|left|remaining)?/i,
  )
  if (pair) {
    const before = s.slice(Math.max(0, pair.index - 15), pair.index).replace(/[:：\s]+$/, '')
    const after = s.slice(pair.index + pair[0].length)
    const left =
      /^(?:left|remaining)$/i.test(pair[3]) || /(?:left|remaining|可用|剩余|剩餘|剩下)$/i.test(before)
    const consumed = /^used$/i.test(pair[3]) || /(?:used|已用|已使用|已消耗)$/i.test(before)
    if ((left || consumed) && !/^(?:[年月日/]|(?:at\s+)?\d{1,2}[:：])/i.test(after)) {
      const count = compactNumber(pair[1])
      total = compactNumber(pair[2])
      if (left) remaining = count
      else used = count
    }
  }
  // Qualify each percentage locally. A neighbouring count can have the opposite meaning.
  const readings = []
  const ratios = [...s.matchAll(/(?<![\d.])(\d{1,3}(?:\.\d+)?)\s*[%％]/g)]
  for (const pct of ratios) {
    const n = Number(pct[1])
    if (n > 100) continue
    const left = s.slice(Math.max(0, pct.index - 24), pct.index).trimEnd()
    const tail = s.slice(pct.index + pct[0].length, pct.index + pct[0].length + 36).trimStart()
    // Adjacent labels in separate DOM spans may have only whitespace between
    // them. A label followed by a new number belongs to that next reading.
    const right =
      /^(?:used|consumed|remaining|left|available|已用|已使用|已消耗|剩余|剩餘|可用)\s*[:：]?\s*\d/i.test(
        tail,
      )
        ? ''
        : tail
    const free =
      /(?:remaining|left|available|剩余|剩餘|剩下|可用)(?:额度|額度|用量|配額|限额|限額)?[：:]?$/i.test(
        left,
      ) ||
      /^(?:of (?:your |the )?limit\s+)?(?:remaining|left|available(?! again)|可用|剩余|剩餘)/i.test(right)
    const spent =
      /(?:已用|已使用|消耗|已達到?|已达到?|used|consumed|usage of|reached)(?:了|的)?(?:额度|額度|用量|限额|限額)?[：:]?$/i.test(
        left,
      ) ||
      /^(?:used|consumed|已用|已使用|已消耗|of (?:the |your )?(?:quota|limit) (?:used|consumed))/i.test(
        right,
      ) ||
      (ratios.length === 1 && !!ofLimit)
    if (free && spent) continue
    if (free || (!spent && ratios.length === 1 && semantic === 'remaining')) readings.push(n)
    else if (spent || (ratios.length === 1 && semantic === 'used')) readings.push(100 - n)
  }
  if (Number.isFinite(usedPercent) && usedPercent >= 0 && usedPercent <= 100) readings.push(100 - usedPercent)
  if (Number.isFinite(remainingPercent) && remainingPercent >= 0 && remainingPercent <= 100)
    readings.push(remainingPercent)
  let percent = readings[0] ?? null
  if (readings.some((v) => Math.abs(v - percent) > 1 || (v === 0) !== (percent === 0))) return null
  if (total !== null && ((remaining !== null && remaining > total) || (used !== null && used > total)))
    return null
  if (total != null && remaining != null && used != null && remaining + used !== total) return null
  if (total !== null && used !== null && remaining === null) remaining = total - used
  if (total !== null && remaining !== null && used === null) used = total - remaining
  if (exhausted) {
    if (remaining > 0 || percent > 0) return null
    remaining = 0
    percent = 0
    if (total != null) used = total
  }
  if (total > 0 && remaining !== null) {
    const fromCount = (100 * remaining) / total
    if (percent !== null && Math.abs(percent - fromCount) > 1) return null
    percent = fromCount
  }
  const at = parseReset(s, now)
  if (
    !exhausted &&
    !blocked &&
    !almost.test(s) &&
    remaining === null &&
    used === null &&
    total === null &&
    percent === null &&
    !at
  )
    return null
  const category = s.match(
    /Deep Research|深度研究|深入研究|图片生成|图像生成|圖片生成|生成图片|生成圖像|image generation|视频生成|影片生成|生成视频|video generation|文件上传|檔案上傳|file uploads?|高级推理|進階推理|advanced reasoning|AI credits|AI 点数|AI 點數/i,
  )?.[0]
  const window = s
    .replace(
      /(?:in|after)\s+\d+\s*(?:hours?|days?)|\d+\s*(?:小时|小時|天)\s*[后後]|\d+\s*(?:hours?|days?)\s*(?:left|remaining|until)/gi,
      '',
    )
    .match(
      /weekly|每周|每週|本周|本週|\b\d+[- ]days?|daily|每日|每天|今日|\b\d+[- ]?hours?|\d+\s*(?:小时|小時|天)|current session|当前时段|本次会话|目前工作階段|当前会话|本次时段|目前時段|当次会话|本轮用量/i,
    )?.[0]
  const name = clean(label || category || '用量限制', 90)
  return {
    label: name,
    window: window || '',
    feature: category || '',
    remaining,
    used,
    total,
    percent:
      percent === null
        ? null
        : percent > 0 && percent < 0.1
          ? percent
          : Math.round(clamp(percent, 0, 100) * 10) / 10,
    exhausted: exhausted || remaining === 0 || percent === 0,
    near: almost.test(s),
    unavailable: blocked,
    reset: at,
    source,
    at: now,
    hint: s,
  }
}
export function quotaKey(item) {
  if (item.source === 'panel' && ['week', 'session'].includes(item.period)) return 'usage/' + item.period
  return [item.label, item.feature, item.window].filter(Boolean).join(' / ')
}
export function effectiveQuota(item, now = Date.now()) {
  if (!item) return null
  if ((item.reset && now >= item.reset) || (!item.reset && now - item.at >= 12 * 3600000))
    return {
      ...item,
      stale: true,
      remaining: null,
      used: null,
      percent: null,
      exhausted: false,
      unavailable: false,
      near: false,
    }
  return item
}
export function quotaLabel(item, style = 'compact', now = Date.now()) {
  const q = effectiveQuota(item, now)
  if (!q) return '额度未知'
  if (q.stale) return '待页面更新'
  if (q.unavailable) return '暂不可用'
  if (q.exhausted) return (q.source === 'estimate' ? '估算 · ' : '') + '已达上限'
  let value = ''
  if (['percent', 'bar'].includes(style) && q.percent !== null) value = '剩余 ' + q.percent + '%'
  else if (style === 'compact' && q.remaining !== null) value = '剩余 ' + q.remaining
  else if (q.remaining !== null) value = '剩余 ' + q.remaining + (q.total !== null ? ' / ' + q.total : '')
  else if (q.percent !== null) value = '剩余 ' + q.percent + '%'
  else if (q.used !== null) value = '已用 ' + q.used + (q.total ? ' / ' + q.total : '')
  else if (q.near) value = '接近上限'
  else value = '余量未知'
  return (q.source === 'estimate' ? '估算 · ' : '') + value
}
export function resetLabel(item, now = Date.now()) {
  if (!item?.reset) return ''
  const diff = item.reset - now
  if (diff <= 0) return '预计时间已过，需重新查看'
  const min = Math.ceil(diff / 60000)
  return (
    '约 ' +
    (min >= 1440 ? Math.floor(min / 1440) + ' 天 ' : '') +
    (min >= 60 ? Math.floor((min % 1440) / 60) + ' 小时 ' : '') +
    (min % 60 ? (min % 60) + ' 分钟' : '') +
    '后 · ' +
    stamp(item.reset)
  )
}
export function estimate(label, total, used, reset = 0) {
  if (
    !clean(label) ||
    !Number.isSafeInteger(total) ||
    total <= 0 ||
    !Number.isSafeInteger(used) ||
    used < 0 ||
    used > total
  )
    throw Error('请填写名称、总量和已用量，且已用量不能超过总量')
  return {
    label: clean(label, 90),
    total,
    used,
    remaining: total - used,
    percent: Math.round(((total - used) * 1000) / total) / 10,
    exhausted: used === total,
    near: false,
    unavailable: false,
    reset,
    at: Date.now(),
    hint: '根据你填写的总量和已用量计算，与本机发送记录独立。',
    source: 'estimate',
    window: '手动',
  }
}
export function quotaChange(before, after, warn) {
  if (!after || after.stale) return ''
  if (after.source === 'estimate' && (after.exhausted || before?.exhausted || before?.unavailable)) return ''
  if (after.unavailable && !before?.unavailable) return '当前不可用'
  if (after.exhausted && !before?.exhausted) return '已达上限'
  if (
    (before?.exhausted || before?.unavailable) &&
    !after.exhausted &&
    !after.unavailable &&
    (after.remaining > 0 || after.percent > 0)
  )
    return '页面显示额度已恢复'
  const low = (q) => q && (q.near || (q.percent !== null && q.percent <= warn))
  return low(after) && !low(before) ? '接近使用上限' : ''
}
export function quotaSnapshot(item, previous) {
  if (!item || !['panel', 'notice'].includes(item.source)) return null
  const fields = ['remaining', 'used', 'total', 'percent', 'exhausted', 'unavailable', 'near']
  if (
    item.remaining == null &&
    item.used == null &&
    item.percent == null &&
    !item.exhausted &&
    !item.unavailable &&
    !item.near
  )
    return null
  if (
    previous &&
    previous.source === item.source &&
    fields.every((k) => previous[k] === item[k]) &&
    !effectiveQuota(previous, item.at).stale
  )
    return null
  return Object.fromEntries(
    ['label', 'feature', 'window', 'period', 'at', 'source', ...fields].map((k) => [k, item[k]]),
  )
}
export const quotaSources = {
  panel: '官方用量面板',
  notice: 'Gemini 页面提示',
  estimate: '手动估算',
  unknown: '未知',
}
