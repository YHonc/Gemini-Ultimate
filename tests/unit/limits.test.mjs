import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseQuota,
  parseReset,
  quotaChange,
  quotaLabel,
  effectiveQuota,
  estimate,
  quotaKey,
} from '../../src/shared/quota.js'

const date = new Date(2026, 11, 15, 11, 20, 0).getTime()
const options = { now: date, label: '自定义模型' }
test('Explicit remaining meter, conflicting fraction and relative refresh', () => {
  const q = parseQuota('当前时段 3 小时 8 分钟后刷新', {
    ...options,
    source: 'panel',
    remainingPercent: 15.5,
  })
  assert.equal(q.reset - date, 188 * 60000)
  assert.equal(q.percent, 15.5)
  assert.equal(q.remaining, null)
  assert.equal(parseQuota('每周用量已使用 80%', { ...options, remainingPercent: 80 }), null)
  assert.equal(parseQuota('每周用量已使用 100%', { ...options, remainingPercent: 0.1 }), null)
  assert.equal(parseQuota('每周用量 已使用了 22%', options).percent, 78)
})
test('No known remaining supply is inferred from model, upgrade or usage prose', () => {
  for (const raw of [
    'Welcome',
    'Gemini Pro',
    '用量限制',
    'Upgrade to increase your limits',
    '已发送 12 条消息',
    '10 more examples',
    '模型上限 10 万 token',
    '5 小时上限和每周上限',
  ])
    assert.equal(parseQuota(raw, options), null, raw)
  assert.equal(quotaLabel(null), '额度未知')
})
test('Chinese remaining number with a total and reset', () => {
  const q = parseQuota('今日剩余 7 次，共 20 次，今天 16:45 重置', options)
  assert.equal(q.remaining, 7)
  assert.equal(q.total, 20)
  assert.equal(q.used, 13)
  assert.equal(q.percent, 35)
  assert.equal(q.reset, new Date(2026, 11, 15, 16, 45).getTime())
  assert.equal(q.source, 'notice')
})
test('English, traditional Chinese, relative time and percentages', () => {
  assert.equal(parseQuota('You have 3 prompts left', options).remaining, 3)
  assert.equal(parseQuota('尚餘用量：剩餘 3 次。', options).remaining, 3)
  assert.equal(parseQuota('Weekly limit · 72% used', { ...options, source: 'panel' }).percent, 28)
  assert.equal(parseQuota('5-hour usage · 12% remaining', options).percent, 12)
  assert.equal(parseQuota('You have 10 more prompts before your limit.', options).remaining, 10)
  assert.equal(parseQuota('Usage limit: 100%', options), null)
  assert.equal(parseQuota('今日用量 已用 84%', options).used, null)
  assert.equal(parseQuota('用量上限，已使用 85%，预计 2 小时后重置', options).percent, 15)
  assert.equal(parseReset('Resets in 2 hours 15 minutes', date), date + 135 * 60000)
  assert.equal(parseReset('明天下午 3:05 恢复', date), new Date(2026, 11, 16, 15, 5).getTime())
})
test('Exhaustion, unavailability and approaching the limit are distinct', () => {
  const full = parseQuota("You've reached your limit. Try again at 7:00 PM", options)
  assert.equal(full.remaining, 0)
  assert.equal(full.exhausted, true)
  assert.equal(full.reset, new Date(2026, 11, 15, 19).getTime())
  const low = parseQuota('您即将达到用量上限', options)
  assert.equal(low.near, true)
  assert.equal(low.exhausted, false)
  const unavailable = parseQuota('当前模型暂不可用', options)
  assert.equal(unavailable.unavailable, true)
  assert.equal(unavailable.remaining, null)
  assert.equal(parseQuota('用量已达到上限的 80%', options)?.exhausted || false, false)
  assert.equal(parseQuota('未达到使用上限', options), null)
})
test('Used / total syntax is qualified before inferring remaining amounts', () => {
  const q = parseQuota('已用 12 / 25 次，用量将在 17:00 重置', options)
  assert.equal(q.total, 25)
  assert.equal(q.remaining, 13)
  assert.equal(q.percent, 52)
  const en = parseQuota('Usage: 7 of 15 prompts used', options)
  assert.equal(en.used, 7)
  assert.equal(en.remaining, 8)
  assert.equal(parseQuota('01/20 11:20 重置', options).total, null)
  assert.equal(parseQuota('剩余 20% · 5 小时后重置', options).remaining, null)
})
test('An expired countdown never claims a verified restoration', () => {
  const q = parseQuota('用量上限已达到，明天 8:00 恢复', options)
  const x = effectiveQuota(q, q.reset + 1)
  assert.equal(x.stale, true)
  assert.equal(x.remaining, null)
  assert.equal(x.exhausted, false)
  assert.equal(quotaChange(q, x, 15), '')
  assert.match(quotaChange(q, { remaining: 12, percent: 80 }, 15), /恢复/)
})
test('Unknown time formats are kept as hints without fabricated local times', () => {
  assert.equal(parseReset('next Monday', date), 0)
  assert.equal(parseReset('Resets 5:20 PM UTC', date), 0)
  assert.equal(parseReset('星期四 15:00 重置', date), 0)
  assert.equal(parseReset('Resets at 25:90', date), 0)
  assert.equal(parseReset('重置于 15 月 36 日 11:00', date), 0)
})
test('A quota not attributable to a model stays independently scoped to its feature', () => {
  const a = parseQuota('Deep Research: 4 requests remaining')
  const b = parseQuota('Image generation: 1 request remaining')
  assert.notEqual(quotaKey(a), quotaKey(b))
  assert.equal(a.feature, 'Deep Research')
})
test('No quota double count after user estimate, thresholds only fire on crossing', () => {
  const est = estimate('离线参考', 50, 19)
  assert.equal(est.source, 'estimate')
  assert.equal(est.remaining, 31)
  assert.throws(() => estimate('任意', 3, 6))
  assert.match(quotaLabel(est), /估算/)
  const q = { ...est, percent: 10 }
  assert.match(quotaChange(est, q, 20), /接近/)
  assert.equal(quotaChange(q, { ...q, percent: 9 }, 20), '')
})
test('Numeric usage windows are not reset dates or message counts', () => {
  const m = parseQuota('已用 5 / 15 次，明天 03:45 重置', options)
  assert.equal(m.reset, new Date(2026, 11, 16, 3, 45).getTime())
  assert.equal(parseQuota('用量信息 已用 18 ％，剩余 3 小时', options).used, null)
  assert.equal(parseQuota('本日用量，已使用 2 小时', options), null)
  assert.equal(
    parseQuota('Usage: 5-hour limit: 15% used, weekly details in settings', options).remaining,
    null,
  )
  assert.equal(parseQuota('用量为上限的 80%，还有额度', options), null)
  assert.equal(parseQuota('剩余额度不足，可能无法完成请求', options), null)
  assert.equal(parseQuota('本次用量已达到 90% 上限', options)?.exhausted || false, false)
})
test('A rolling window is not a countdown and ambiguous dates stay unknown', () => {
  for (const text of [
    'Usage resets every 5 hours',
    '每日重置，按过去 5 小时计算用量',
    'Resets on 01/02 at 10:00',
    'Resets at 7:30 pm utc',
    '用量将于明天 14:00 GMT+2 重置',
    'Limit resets every 7 days at 09:00',
    'Resets on April 5 at 11:00',
    'Usage resets at 18:00 PST',
  ])
    assert.equal(parseReset(text, date), 0, text)
  assert.equal(parseReset('Usage resets in 45 minutes', date), date + 45 * 60000)
  assert.equal(parseReset('额度将在 2 小时 5 分钟后恢复', date), date + 125 * 60000)
  assert.equal(parseReset('1 hour 15 minutes left until reset', date), date + 75 * 60000)
  assert.equal(parseReset('用量重置倒计时：2 小时 10 分钟', date), date + 130 * 60000)
  assert.equal(parseReset('5-hour limit: resets in 3h 10m', date), date + 190 * 60000)
  assert.equal(parseQuota('Weekly usage · 5 hours left until reset', options).window, 'Weekly')
  assert.equal(parseQuota('额度剩余 18%，5 小时后重置', options).window, '')
})
test('Estimates and mixed percentages retain their meaning and disagreements stay unknown', () => {
  assert.match(quotaLabel(estimate('参考', 2, 2)), /估算/)
  assert.equal(parseQuota('已用 80%，剩余 4 次，用量将在明天 15:00 重置', options).percent, 20)
  assert.equal(parseQuota('用量已用 7 次，剩余 30%', options).percent, 30)
  assert.equal(parseQuota('Usage: 75% used, 5 messages left', options).percent, 25)
  assert.equal(parseQuota('Usage: 6 prompts remaining, 40% used', options).percent, 60)
  assert.equal(parseQuota('Usage: 80% used, 20% remaining', options).percent, 20)
  assert.equal(parseQuota('Usage: 80% used, 30% remaining', options), null)
  assert.equal(parseQuota('用量 已使用 56% 剩余 67%', options), null)
  assert.equal(parseQuota('用量 已使用 56% 剩余 44%', options).percent, 44)
  assert.equal(parseQuota('Usage: remaining 12% used 37%', options), null)
  assert.equal(parseQuota('Usage: 2/20 messages remaining, 60% left', options), null)
  assert.equal(parseQuota('20% of your limit remaining', options).percent, 20)
  assert.equal(parseQuota('You have reached 90% of your limit', options).percent, 10)
  assert.equal(parseQuota('Limit: 0.01% remaining', options).exhausted, false)
  assert.notEqual(parseQuota('Limit: 0.01% remaining', options).percent, 0)
  assert.equal(parseQuota('每周用量，已用 1,200 次，共 2,000 次', options).remaining, 800)
})
test('Local estimates are never presented as confirmation of a platform event', () => {
  const full = estimate('本机参考', 20, 20)
  assert.equal(quotaChange(full, estimate('本机参考', 20, 6), 15), '')
  assert.equal(quotaChange(null, full, 15), '')
})
test('Dates, credit units and conflicting usage statements are conservative', () => {
  const q = parseQuota('当前时段 剩余 22% · 12/16 09:00 重置', options)
  assert.equal(q.percent, 22)
  assert.equal(q.remaining, null)
  assert.equal(q.total, null)
  assert.equal(q.reset, new Date(2026, 11, 16, 9).getTime())
  assert.equal(parseReset('12/15 08:15 重置', date), new Date(2026, 11, 15, 8, 15).getTime())
  assert.equal(parseReset('11/20 10:15 重置', date), 0)
  assert.equal(parseReset('01/20 12:00 重置', date), new Date(2027, 0, 20, 12).getTime())
  assert.equal(parseQuota('今日已用 9 次，共 10 次', options).remaining, 1)
  assert.equal(parseQuota('今天可用 12 次，已用 3 次', options).remaining, 12)
  assert.equal(parseQuota('已用 10，剩余 90，共 100', options).remaining, 90)
  assert.equal(parseQuota('今日 剩余 1 次，共 10 次，已达到上限', options), null)
  assert.equal(parseQuota('已用 3 次，共 1 次，将于 15:00 重置', options), null)
  assert.equal(parseQuota('已用 7 次，12/16 09:00 重置', options).total, null)
  assert.equal(parseQuota('剩余 3.5 小时，本次额度每 5 小时重置', options), null)
  assert.equal(parseQuota('Usage · 3.5 credits remaining', options)?.remaining ?? null, null)
  assert.equal(parseQuota('Usage · 20,000 credits remaining', options).remaining, 20000)
  assert.equal(parseQuota('Usage · 90 minutes remaining', options), null)
})
test('Equal-model windows and distinct product features never share a key', () => {
  const weekly = parseQuota('Weekly remaining: 3 messages', options)
  const hourly = parseQuota('5-hour limit, remaining: 3 messages', options)
  assert.notEqual(quotaKey(weekly), quotaKey(hourly))
  const img = parseQuota('Image generation: 1 request remaining', options)
  assert.notEqual(quotaKey(img), quotaKey(weekly))
  assert.equal(parseQuota('用量 7 天内已使用 5 次', options).window, '7 天')
})
