import test from 'node:test'
import assert from 'node:assert/strict'
import { inAccount, routeInfo, shellOnly } from '../../src/shared/library.js'
import {
  normalizePage,
  patchOptions,
  normalizeOptions,
  answerKeys,
  settingsKeys,
  navKeys,
} from '../../src/shared/config.js'
import { navNames, menuNames, replyNames, railIcons } from '../../src/shared/display.js'
import { themeCSS } from '../../src/content/theme.js'
import { hasInfoLine, infoLineHeight } from '../../src/shared/metrics.js'

test('Initial and live layout reserve only the enabled information rows', () => {
  const lines = (options, actions = []) =>
    ['user', 'assistant'].filter((role) => hasInfoLine(role, options, actions)).length
  assert.equal(lines({ summary: true }), 0)
  assert.equal(lines({ timestamps: true }), 2)
  for (const key of ['tokens', 'elapsed', 'thoughts']) assert.equal(lines({ [key]: true }), 1)
  assert.equal(lines({}, ['listen']), 1)
  assert.equal(lines({ timestamps: true, tokens: true }, ['listen']) * infoLineHeight, 58)
})

test('Notebook list and Gemini utility routes retain the account but never have message keys', () => {
  for (const path of [
    'notebooks/view',
    'library',
    'scheduled',
    'students',
    'labs',
    'videos',
    'customize',
    'usage',
    'search',
    'notebooks/view/section',
  ]) {
    const route = routeInfo('/u/7/' + path + '?hl=en')
    assert.equal(route.key, '')
    assert.equal(route.slot, '7')
    assert.equal(shellOnly(route), true)
    assert.equal(inAccount('/' + path, route.home), 'https://gemini.google.com/u/7/' + path)
  }
  assert.equal(routeInfo('/notebook/id/abc123').key, 'chat:abc123')
  assert.equal(shellOnly(routeInfo('/notebook/id/abc123')), false)
  assert.equal(routeInfo('https://example.test/notebooks/view'), null)
  assert.equal(routeInfo('/notebooks/view/id/other'), null)
})
test('Menu preferences use allowlists, remove duplicates and preserve an intentional empty list', () => {
  const page = normalizePage({
    navExtras: ['labs', 'labs', '__proto__', 'customize'],
    answerActions: ['delete', 'share', 'gmail', 'listen', 'listen'],
    settingsVisible: [],
    rail: ['health', 'notes', 'search', 'health', 'bad'],
  })
  assert.deepEqual(page.navExtras, ['labs', 'customize'])
  assert.deepEqual(page.settingsVisible, [])
  assert.deepEqual(page.answerActions, ['gmail', 'listen'])
  assert.deepEqual(page.rail, ['health', 'notes', 'search'])
  assert.ok(page.compactSettings && page.mergeActions)
  const previous = normalizeOptions({ page: { showShare: false, brand: 'native', showMore: true } })
  const after = patchOptions(previous, { page: { rail: [], navExtras: ['labs'] } })
  assert.equal(after.page.showShare, false)
  assert.equal(after.page.brand, 'native')
  assert.equal(after.page.showMore, true)
  assert.deepEqual(after.page.rail, [])
  assert.equal(after.features.stats, true)
  assert.deepEqual(after.activity, previous.activity)
})
test('All supported menu commands have labels, and quota cannot be disabled from the settings list', () => {
  for (const [names, keys] of [
    [navNames(), navKeys],
    [menuNames(), settingsKeys],
    [replyNames(), answerKeys],
  ]) {
    assert.deepEqual(Object.keys(names).sort(), [...keys].sort())
    for (const key of keys) assert.ok(names[key]?.length)
  }
  assert.equal(settingsKeys.includes('usage'), false)
  assert.equal(answerKeys.includes('share'), false)
  assert.deepEqual(normalizePage({ rail: Object.keys(railIcons) }).rail, Object.keys(railIcons))
})
test('Code shell and foreground use the same palette in light and dark themes', () => {
  const { look } = normalizeOptions({})
  for (const dark of [true, false]) {
    const css = themeCSS(look, dark)
    assert.match(css, /formatted-code-block-internal-container\{padding:0!important;/)
    const bg = dark ? '#17191c' : '#f5f6f7'
    assert.ok(
      css.includes('formatted-code-block-internal-container{padding:0!important;background-color:' + bg),
    )
  }
  assert.equal(themeCSS({ ...look, theme: 'native' }, false), '')
})
