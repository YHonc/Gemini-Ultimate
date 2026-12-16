import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeOptions, defaults, patchOptions, readingPreset } from '../../src/shared/config.js'
import { httpURL, fileName, applyTemplate, templateVars } from '../../src/shared/util.js'
import {
  setFolder,
  removeFolder,
  folderPath,
  routeInfo,
  inAccount,
  saveEntry,
  emptySpace,
  restoreSpace,
  classify,
  descendants,
  mergeSequence,
  cleanMeta,
} from '../../src/shared/library.js'
import { strategy } from '../../src/content/performance.js'
import { Lifetime, Modules } from '../../src/content/lifecycle.js'
import { wordsOf, matchText, queryGrams, grams, fits } from '../../src/worker/search.js'
import { crc32, zip, zipWriter } from '../../src/shared/binary.js'
import { lex, highlightedHTML } from '../../src/shared/syntax.js'
import {
  markdownTable,
  separated,
  guessLanguage,
  fence,
  inlineCode,
  codeSuffix,
  imageData,
} from '../../src/shared/format.js'

test('Incremental archive has byte-for-byte identical UTF-8 entries across Blob boundaries', async () => {
  const files = Array.from({ length: 645 }, (_, i) => [
    '测试目录/文稿' + i + '.md',
    i === 321 ? 'A'.repeat(2100000) : '正文 ' + i,
  ])
  const writer = zipWriter(true)
  for (const [name, data] of files) writer.append(name, data)
  assert.deepEqual(new Uint8Array(await writer.finish().arrayBuffer()), zip(files))
  assert.throws(() => writer.append('../file', 'no'))
  assert.throws(() => writer.append(files[0][0], 'duplicate'))
})
test('Migrate a flat theme key and sanitize invalid settings', () => {
  const value = normalizeOptions({
    theme: 'oled',
    version: 1,
    enabled: true,
    features: { search: false, foo: true },
    layout: { width: 10, order: ['stars', 'stars', 'missing'] },
  })
  assert.equal(value.look.theme, 'oled')
  assert.equal(value.version, 3)
  assert.equal(value.layout.width, 292)
  assert.equal(value.layout.order[0], 'stars')
  assert.equal(new Set(value.layout.order).size, value.layout.order.length)
  assert.equal(value.features.foo, undefined)
  assert.equal(value.features.search, false)
  assert.equal(value.features.quota, true)
  assert.deepEqual(normalizeOptions(value), value)
  assert.equal(
    normalizeOptions({ look: { colors: { bg: 'url(https://invalid)' } } }).look.colors.bg,
    '#ffffff',
  )
})
test('Light reading restores individual switches, mode and recording preferences after reload', () => {
  const prior = patchOptions(defaults, {
    mode: 'fast',
    keepHistory: true,
    features: { drafts: true, math: false },
    reader: { hold: true },
  })
  const light = patchOptions(prior, readingPreset(prior))
  assert.deepEqual(
    Object.entries(light.features)
      .filter(([, on]) => on)
      .map(([k]) => k)
      .sort(),
    ['code', 'copy', 'math', 'performance', 'reading', 'selection', 'shortcuts', 'tables', 'workspace'],
  )
  assert.equal(light.keepHistory, false)
  assert.equal(light.reader.restore, false)
  const reloaded = normalizeOptions(JSON.parse(JSON.stringify(light)))
  assert.deepEqual(patchOptions(reloaded, readingPreset(reloaded)), prior)
})
test('Nested patches do not wipe other tabs’ preferences', () => {
  const a = patchOptions(defaults, {
    look: { colors: { bg: '#abcdef' }, width: 1000 },
    features: { code: false },
  })
  const b = patchOptions(a, { look: { colors: { text: '#202120' } }, features: { math: false } })
  assert.equal(b.look.colors.bg, '#abcdef')
  assert.equal(b.look.width, 1000)
  assert.equal(b.features.code, false)
  assert.equal(b.features.math, false)
  assert.equal(defaults.features.code, true)
})
test('Conversation keys strip account positions and reject foreign paths', () => {
  const ref = routeInfo('https://gemini.google.com/u/4/app/72be?hl=zh-CN#abc')
  assert.equal(ref.key, 'chat:72be')
  assert.equal(ref.home, '/u/4/app')
  assert.equal(routeInfo('/gem/research/session1').key, 'chat:session1')
  assert.equal(routeInfo('/u/2/gem/research').key, '')
  assert.equal(routeInfo('/share/72be').key, 'share:72be')
  assert.equal(routeInfo('https://example.test/app/x'), null)
  assert.equal(routeInfo('javascript:alert(1)'), null)
  assert.equal(routeInfo('/app').key, '')
  assert.equal(inAccount('/u/2/app/abc', '/u/4/app'), 'https://gemini.google.com/u/4/app/abc')
})
test('Folder tree ordering, cycles, deletion and maximum depth', () => {
  let fs = []
  for (let i = 0; i < 12; i++)
    fs = setFolder(fs, { id: 'f' + i, name: '组 ' + i, parent: i ? 'f' + (i - 1) : '' })
  assert.throws(() => setFolder(fs, { id: 'bad', parent: 'f11', name: '层级错误' }))
  assert.throws(() => setFolder(fs, { id: 'f0', parent: 'f3' }))
  assert.throws(() => setFolder(fs, { id: 'new', parent: '', name: '组 0' }))
  assert.equal(descendants(fs, 'f4').size, 8)
  fs = setFolder(fs, { id: 'first', name: '优先' }, 'f0')
  assert.equal(fs[0].id, 'first')
  assert.equal(folderPath(fs, 'f1'), '组 0 / 组 1')
  const s = removeFolder({ ...emptySpace(), folders: fs }, 'f1')
  assert.equal(s.folders.find((f) => f.id === 'f2').parent, 'f0')
})
test('Restore validates references and data is kept separate', () => {
  let space = emptySpace()
  space.folders = setFolder([], { name: '数学', id: 'math' })
  space = saveEntry(space, 'rules', { words: '数学, Algebra', folder: 'math' })
  space = saveEntry(space, 'prompts', { name: '分析', body: '{{主题}}', tags: '学习,学习' })
  assert.deepEqual(space.prompts[0].tags, ['学习'])
  assert.equal(classify(space, 'ALGEBRA homework'), 'math')
  assert.equal(classify(space, '物理'), '')
  assert.deepEqual(restoreSpace(space), space)
  assert.throws(() => restoreSpace({ folders: [{ id: 'a', name: 'A', parent: 'a' }] }))
  assert.throws(() => saveEntry(space, 'links', { name: '危险', url: 'javascript:1' }))
  assert.throws(() => saveEntry(space, 'bookmarks', { body: '片段', path: 'https://evil.test/app/123' }))
  assert.deepEqual(cleanMeta({ folder: '__proto__', tags: ['A', 'A'], progress: 9 }), {
    folder: '',
    tags: ['A'],
    progress: 1,
  })
})
test('An incomplete native view does not overwrite recorded history', () => {
  assert.deepEqual(mergeSequence(['a', 'b', 'c'], ['b', 'c', 'd']), ['a', 'b', 'c', 'd'])
  assert.deepEqual(mergeSequence(['c', 'd'], ['a', 'b', 'c']), ['a', 'b', 'c', 'd'])
  assert.deepEqual(mergeSequence(['a', 'b'], []), ['a', 'b'])
  assert.deepEqual(mergeSequence(['a', 'b'], ['c', 'd']), ['a', 'b', 'c', 'd'])
  assert.deepEqual(mergeSequence(['a', 'b', 'c'], ['a', 'c']), ['a', 'b', 'c'])
})
test('Index tokens cover Chinese, one-character matches, Latin and Unicode normalization', () => {
  const str = '中国数学，ＡＢＣ的函数。测试 Greek Δοκιμή'
  for (const word of ['中', '数学', '函数', '中国数学', 'abc', 'greek', 'δοκιμή']) {
    const gramsSet = new Set(grams(str))
    for (const g of queryGrams(word, 'all')) assert.ok(gramsSet.has(g), word)
    assert.ok(matchText(str, [word], 'all'))
  }
  assert.deepEqual(wordsOf('函数 "linear algebra" 测试', 'all'), ['函数', 'linear algebra', '测试'])
  assert.deepEqual(wordsOf('精确 一段', 'exact'), ['精确 一段'])
  assert.equal(matchText('线性代数', ['线性', '函数'], 'all'), null)
  assert.equal(matchText('线性代数', ['线性方数'], 'all'), null)
  assert.ok(matchText('线性代数', ['线性方数'], 'fuzzy'))
  assert.ok(matchText('navigation', ['navigtion'], 'fuzzy'))
  assert.ok(matchText('navigation', ['navixgation'], 'fuzzy'))
  assert.equal(matchText('abc', ['xyz'], 'fuzzy'), null)
})
test('Filters intersect dates, attachments, models, folders, tags and stars', () => {
  const chat = {
    visited: new Date(2026, 2, 12, 12).getTime(),
    models: ['A'],
    attachments: ['pdf'],
    kinds: ['math', 'code'],
    tags: ['学习'],
    folder: 'f',
    star: true,
  }
  const criteria = {
    from: '2026-03-12',
    to: '2026-03-12',
    folders: ['f'],
    star: true,
    tag: '学习',
    model: 'A',
    kind: 'math',
    attachment: 'pdf',
  }
  assert.equal(fits(chat, criteria), true)
  for (const k of ['from', 'folders', 'tag', 'model', 'kind', 'attachment'])
    assert.equal(fits(chat, { ...criteria, [k]: k === 'from' ? '2027-01-01' : 'x' }), false, k)
})
test('Spreadsheet-safe CSV and Markdown preserve breaks and pipes', () => {
  assert.equal(
    separated([['a,b', '"', 'line\nline', '=SUM(A1)', '-4', '+abc', '@danger']]),
    '"a,b","""","line\nline",\'=SUM(A1),-4,\'+abc,\'@danger',
  )
  const md = markdownTable(
    [
      ['a', 'b'],
      ['x|y', 'A\nB'],
    ],
    ['left', 'right'],
  )
  assert.match(md, /x\\\|y/)
  assert.match(md, /:--- \| ---:/)
  assert.match(md, /A<br>B/)
})
test('Code fences exceed the longest nested fence and preserve indent', () => {
  const tick = String.fromCharCode(96)
  assert.equal(
    fence('  ' + tick.repeat(3) + '\n  x', 'js'),
    tick.repeat(4) + 'js\n  ' + tick.repeat(3) + '\n  x\n' + tick.repeat(4),
  )
  assert.equal(inlineCode(tick + 'a'), tick.repeat(2) + ' ' + tick + 'a ' + tick.repeat(2))
  assert.equal(guessLanguage(null, 'def f():\n    pass'), 'python')
  assert.equal(guessLanguage('language-js'), 'javascript')
  assert.equal(codeSuffix('javascript'), 'js')
  assert.equal(codeSuffix('exe'), 'txt')
})
test('URL, filename and safe image guards', () => {
  assert.equal(httpURL('https://example-user@example.org/'), '')
  assert.equal(httpURL('javascript:alert(1)'), '')
  assert.ok(fileName('CON').startsWith('_'))
  assert.ok(!fileName('../dir:bad*name').match(/[<>:*\\/]/))
  assert.equal(imageData('data:image/svg+xml;base64,AAA='), '')
  assert.equal(imageData('https://example.org/1.png'), '')
})
test('Syntax highlighting escapes source, keeps indentation and limits work', () => {
  const str = 'const n = 8;\n  console.log("<x>"); // note\n'
  const tokens = lex(str, 'javascript')
  assert.deepEqual(
    tokens.map((t) => t.type),
    ['keyword', 'number', 'function', 'string', 'comment'],
  )
  assert.match(highlightedHTML(str, 'javascript'), /&lt;x&gt;/)
  assert.equal(lex(str.repeat(3000), 'javascript').length, 0)
  assert.equal(lex(str, 'javascript', 2).length, 2)
  assert.deepEqual(lex('wrong language', 'not-supported'), [])
})
test('ZIP file integrity and path checks', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
  const z = zip([
    ['a.txt', 'a'],
    ['中文.md', '你好'],
  ])
  assert.equal(new DataView(z.buffer).getUint32(0, true), 0x04034b50)
  assert.equal(new DataView(z.buffer).getUint32(z.length - 22, true), 0x06054b50)
  assert.throws(() => zip([['../bad', 'x']]))
  assert.throws(() =>
    zip([
      ['a', 'x'],
      ['a', 'b'],
    ]),
  )
})
test('Variable defaults, deliberate empty input and Chinese names', () => {
  const body = '{{主题}} · {{语言|中文}} · {{主题}}'
  assert.deepEqual(templateVars(body), [
    ['主题', ''],
    ['语言', '中文'],
  ])
  assert.equal(applyTemplate(body, { 主题: '数学' }), '数学 · 中文 · 数学')
  assert.equal(applyTemplate(body, { 主题: '数学', 语言: '' }), '数学 ·  · 数学')
})
test('Repeated faults pause only the failing module, release its handlers and allow explicit recovery', async () => {
  const target = new EventTarget()
  const notices = [],
    errors = []
  const registry = new Modules({
    error: (name, e) => errors.push([name, e.message]),
    toast: (message) => notices.push(message),
  })
  let healthy = 0,
    failed = 0,
    cleaned = 0
  registry.configure('stable', true, (_, life) => {
    life.on(target, 'tick', () => healthy++)
  })
  registry.configure('unstable', true, (_, life) => {
    life.use(() => cleaned++)
    life.on(target, 'tick', () => {
      failed++
      if (failed === 2) {
        // Node's EventTarget separately reports rejected listener returns. The browser listener
        // path is exercised by browser-lifecycle.mjs. Here test the async Lifetime boundary itself.
        life.run(async () => {
          throw Error('controlled failure')
        })
        return
      }
      throw Error('controlled failure')
    })
  })
  for (let i = 0; i < 6; i++) {
    target.dispatchEvent(new Event('tick'))
    await Promise.resolve()
  }
  assert.deepEqual([healthy, failed, cleaned, errors.length, notices.length], [6, 3, 1, 3, 1])
  assert.equal(registry.failures.get('unstable'), 'controlled failure')
  registry.configure('unstable', false)
  registry.configure('unstable', true, (_, life) => {
    life.on(target, 'tick', () => failed++)
  })
  target.dispatchEvent(new Event('tick'))
  assert.equal(registry.failures.size, 0)
  registry.dispose()
  target.dispatchEvent(new Event('tick'))
  assert.deepEqual([healthy, failed, cleaned], [7, 4, 1])
})
test('Adaptive performance and cleanup', async () => {
  assert.deepEqual(
    [strategy('auto', 1), strategy('auto', 17), strategy('auto', 90), strategy('auto', 220)],
    ['native', 'balanced', 'fast', 'extreme'],
  )
  assert.equal(strategy('native', 999), 'native')
  const events = new EventTarget(),
    life = new Lifetime()
  let clicks = 0
  life.on(events, 'event', () => clicks++)
  events.dispatchEvent(new Event('event'))
  life.later(() => clicks++, 10)
  life.dispose()
  events.dispatchEvent(new Event('event'))
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(clicks, 1)
})
