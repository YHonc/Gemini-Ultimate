import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeOptions, patchOptions, pageDefaults } from '../../src/shared/config.js'
import { cleanMeta, modelPrefs, routeInfo } from '../../src/shared/library.js'
import { modelFits, modelParts, levelId, preferenceText } from '../../src/shared/model.js'
import { elapsedText, exactTime, textMetrics } from '../../src/shared/metrics.js'
import { effectiveQuota, parseQuota, quotaKey, quotaLabel } from '../../src/shared/quota.js'

test('Unpacked upgrades keep previous preferences and isolate page and activity patches', () => {
  const legacy = normalizeOptions({
    version: 3,
    language: 'zh-TW',
    layout: { width: 456 },
    reader: { showTime: true },
    features: { stats: false },
  })
  const next = patchOptions(legacy, {
    page: { brand: 'hidden', shortcuts: ['pin', 'pin', 'unknown', 'pdf'] },
    activity: { elapsed: false },
  })
  assert.deepEqual(legacy.page, pageDefaults)
  assert.equal(next.layout.width, 456)
  assert.equal(next.language, 'zh-TW')
  assert.equal(next.reader.showTime, true)
  assert.equal(next.features.stats, false)
  assert.deepEqual(next.page.shortcuts, ['pin', 'pdf'])
  assert.equal(next.page.showShare, true)
  assert.equal(next.activity.timestamps, true)
  assert.equal(next.activity.elapsed, false)
  assert.equal(patchOptions(next, { page: { brandText: '   ' } }).page.brandText, 'Gemini')
})
test('Thinking levels are separate from model names and explicit versions', () => {
  for (const name of ['Neon高', 'Neon 高', 'Neon · 高', 'Neon High', 'Neon (High)'])
    assert.deepEqual(modelParts(name), { name: 'Neon', level: 'high' })
  assert.equal(modelParts('中').name, '中')
  assert.equal(levelId('思考等级：中'), 'medium')
  assert.equal(levelId('not high'), '')
  assert.equal(modelFits('Neon · 中', 'Neon', 'medium'), true)
  assert.equal(modelFits('Neon · 中', 'Neon', 'low'), false)
  assert.equal(modelFits('Gemini 3 Flash', 'Gemini 4 Flash'), false)
  assert.equal(modelFits('Neon 高', '自动', '', [{ name: '自动', active: true }]), false)
  assert.equal(preferenceText('自动', 'high'), '自动')
  assert.equal(modelParts('Auto', 'low').level, '')
  assert.equal(modelParts('Hydrogen high', 'medium').level, 'medium')
})
test('Saved models retain their own intensity, with bounded custom suggestions', () => {
  const models = modelPrefs({
    favorite: 'Neon高',
    fallback: 'Hydrogen',
    fallbackLevel: 'low',
    custom: ['A', 'A', 'B', ...Array.from({ length: 50 }, (_, i) => 'Model ' + i)],
  })
  assert.equal(models.favorite, 'Neon')
  assert.equal(models.level, 'high')
  assert.equal(models.fallbackLevel, 'low')
  assert.equal(models.custom.length, 32)
  assert.deepEqual(models.custom.slice(0, 2), ['A', 'B'])
  const chat = cleanMeta({ modelLock: 'Neon 中' })
  assert.equal(chat.modelLock, 'Neon')
  assert.equal(chat.modelLevel, 'medium')
  assert.equal(cleanMeta({ modelLock: '', modelLevel: 'high' }).modelLevel, '')
})
test('App and quota routes keep the same account slot, with no fictitious usage chat', () => {
  const site = 'https://gemini.google.com'
  assert.equal(routeInfo(site + '/u/3/usage?hl=en').slot, '3')
  assert.equal(routeInfo(site + '/usage').key, '')
  assert.equal(routeInfo(site + '/usage/abcde'), null)
  assert.equal(routeInfo('https://example.invalid/usage'), null)
})
test('Independent reset boundaries do not turn stale observations into restored quotas', () => {
  const now = new Date(2026, 11, 16, 1, 12).getTime()
  const session = {
    ...parseQuota('当前用量 已使用 31% 重置时间：2:47', { source: 'panel', label: '当前用量', now }),
    period: 'session',
  }
  const week = {
    ...parseQuota('每周限额 重置时间：12月16日22:47 已使用 18%', { source: 'panel', label: '每周限额', now }),
    period: 'week',
  }
  assert.notEqual(quotaKey(session), quotaKey(week))
  assert.equal(quotaKey({ ...week, label: 'Weekly limit' }), quotaKey(week))
  assert.equal(session.remaining, null)
  assert.equal(session.percent, 69)
  assert.equal(week.percent, 82)
  assert.equal(session.reset, new Date(2026, 11, 16, 2, 47).getTime())
  assert.equal(week.reset, new Date(2026, 11, 16, 22, 47).getTime())
  assert.equal(effectiveQuota(session, session.reset - 1).percent, 69)
  assert.equal(effectiveQuota(session, session.reset).percent, null)
  assert.equal(quotaLabel(session, 'compact', session.reset), '待页面更新')
  assert.equal(effectiveQuota(week, session.reset).percent, 82)
  assert.equal(effectiveQuota(week, week.reset).stale, true)
})
test('Visible text estimates and timestamp formatting do not invent old times', () => {
  assert.equal(exactTime(0), '')
  assert.equal(exactTime(NaN), '')
  assert.equal(exactTime(new Date(2026, 1, 3, 4, 5, 6).getTime()), '2026-02-03 04:05:06')
  assert.equal(elapsedText(0), '')
  assert.equal(elapsedText(421), '421 ms')
  assert.equal(elapsedText(7600), '7.6 秒')
  assert.equal(elapsedText(61600), '1 分 1.6 秒')
  assert.deepEqual(textMetrics('中文abcd'), { characters: 6, han: 2, words: 3, weight: 2.8 })
})
