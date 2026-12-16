// Check and publish only the numeric evidence and selected screenshots for this local release.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const proof = 'docs/evidence/'
const source = process.argv.includes('--archived') ? proof : 'test-results/'
const files = new Map()
async function get(name) {
  const raw = await readFile(source + name + '.json', 'utf8')
  assert.ok(
    !/[a-z]:[\\/]+Users[\\/]|BEGIN [A-Z ]*PRIVATE KEY/i.test(raw),
    'Local path or private data in ' + name,
  )
  const obj = JSON.parse(raw)
  // Keep counts and timings, not the locators of individual conversations.
  if (source !== proof) {
    if (name === 'live-native' || name === 'live-enhanced') {
      for (const row of obj.pages)
        if (row.route !== 'app') {
          row.route = row.code ? 'public-code' : 'public-math'
          row.path = row.route
        }
    }
    if (name === 'real-edge-check')
      for (const row of obj.routes) if (row.dom) row.path = row.dom.code ? 'public-code' : 'public-math'
    if (name === 'public-performance') {
      delete obj.url
      obj.sample = 'public-math'
    }
  }
  assert.doesNotMatch(JSON.stringify(obj), /(?:^|\/)share\/[\da-f]{12}\b|["']share\/[\da-f]{12}\b/i)
  files.set(name, obj)
  return obj
}
const fingerprint = (x) => createHash('sha256').update(x).digest('hex')
const pkg = await get('package')
assert.ok(pkg.rootManifest && pkg.sameFiles && pkg.entries.length === 17)
assert.deepEqual(pkg.permissions, ['storage'])
assert.deepEqual(pkg.matches, ['https://gemini.google.com/*'])
for (const entry of pkg.entries)
  assert.equal(fingerprint(await readFile('dist/' + entry.path)), entry.sha256, entry.path)
if (source !== proof) assert.equal(fingerprint(await readFile('release/' + pkg.name)), pkg.sha256)
const hash = (path) => pkg.entries.find((z) => z.path === path).sha256
const content = hash('content.js')
const build = Object.fromEntries(pkg.entries.map((v) => [v.path, v.sha256]))
const browser = await get('regression')
assert.equal(browser.sha256, content)
assert.deepEqual(browser.build, build)
const names = [
  'isolation',
  'folders',
  'search',
  'modelQuota',
  'usageEntry',
  'quotaHistory',
  'promptDraft',
  'fastNavigation',
  'temporaryPreview',
  'messageTime',
  'clipboard',
  'quickPrompts',
  'selection',
  'assets',
  'routing',
  'accountTabs',
  'backup',
  'preferences',
  'lightPreset',
  'compatibility',
  'nativeUsagePage',
  'modelLevels',
  'usageWindows',
  'turnInfo',
  'observedTiming',
  'pageDisplay',
  'firstLoad',
  'workbenchScroll',
  'instantPreference',
  'firstTurnHandoff',
  'mathQuote',
  'nonChatRoutes',
  'safeThoughts',
  'editAndMerge',
  'oneSelection',
  'nativeMenus',
  'accountSearch',
  'titleScan',
]
assert.deepEqual(browser.results.map((t) => t.name).sort(), names.sort())
assert.ok(browser.results.every((t) => t.pass))
const group = (name) => browser.results.find((t) => t.name === name).details
for (const [name, keys] of Object.entries({
  nativeUsagePage: ['standalone', 'changed', 'twoWindows', 'scoped'],
  usageWindows: ['ambiguousIgnored', 'exhausted', 'english'],
  modelLevels: ['twoStage', 'custom', 'disabled', 'autoManaged', 'locked'],
  turnInfo: [
    'clock',
    'qualifiedDuration',
    'estimatedAndReported',
    'summary',
    'nativeThoughts',
    'indexUnchanged',
  ],
  observedTiming: ['clockPersisted', 'stream', 'metadataOnly', 'changedAnswerRejected', 'erased'],
  pageDisplay: ['scoped', 'restore', 'hiddenMenu', 'cancelDelete'],
  firstLoad: ['emptyHost', 'delayedNavigation'],
  instantPreference: ['immediate', 'stored'],
  firstTurnHandoff: ['delayedUrl', 'replacedNodes', 'otherRouteClean'],
  mathQuote: ['completeFormula', 'oneLine'],
  nonChatRoutes: ['notebooks', 'library', 'back', 'noCardIndex'],
  safeThoughts: [
    'ambiguousShareIgnored',
    'secondClickAvoided',
    'unavailableRemoved',
    'listenOnly',
    'branchCancelled',
  ],
  editAndMerge: ['editPreserved', 'composerIsolated', 'notIndexed', 'infoRestored', 'changeable'],
  oneSelection: ['lateTooltipHidden', 'otherUntouched', 'restored', 'quoted'],
  nativeMenus: ['navShortcut', 'railOrder', 'unknownVisible', 'usageVisible', 'restored'],
  accountSearch: [
    'localByDefault',
    'explicitNativeSearch',
    'repeat',
    'composerUnchanged',
    'missingFieldSafe',
  ],
  titleScan: ['noBodyFetch', 'stop'],
})) {
  for (const key of keys) assert.equal(group(name)[key], true, name + ' ' + key)
}
assert.equal(group('instantPreference').aliases, 1)
assert.ok(group('firstTurnHandoff').completedMs > 0)
assert.equal(group('mathQuote').occurrences, 1)
assert.equal(group('safeThoughts').shareHits, 0)
assert.equal(group('editAndMerge').fit.overlap, false)
assert.ok(group('editAndMerge').fit.right <= group('editAndMerge').fit.edit)
assert.equal(group('nativeMenus').collapsed, 5)
assert.equal(group('nativeMenus').expanded, 9)
assert.equal(group('accountSearch').sent, 0)
assert.equal(group('titleScan').additional, 3)
assert.equal(group('titleScan').duplicates, 0)
assert.equal(group('titleScan').restored, 48)
const scroll = group('workbenchScroll')
assert.ok(
  scroll.before > 180 &&
    Math.abs(scroll.after - scroll.before) < 3 &&
    Math.abs(scroll.returned - scroll.before) < 3,
)
assert.equal(group('firstLoad').foreignExcerpt, 0)
assert.equal(group('firstLoad').localExcerpt, 2)
assert.equal(group('usageWindows').current, 85)
assert.equal(group('usageWindows').weekly, 63)
const fast = browser.results.find((r) => r.name === 'fastNavigation').details
assert.ok(
  Math.abs(fast.progress - fast.restoredRatio) < 0.02 &&
    fast.unsent &&
    Math.abs(fast.afterToggle - 0.68) < 0.02,
)
const longChat = await get('long-integrity')
assert.equal(longChat.sha256, content)
assert.ok(
  longChat.turns === 1000 &&
    longChat.counts.messages === 2000 &&
    longChat.export.end &&
    longChat.landedOn === 847,
)
assert.ok(
  !longChat.errors.length && !longChat.warnings.length && !longChat.requests.length && longChat.folded > 0,
)
assert.deepEqual(longChat.before, longChat.after)
for (const k of ['users', 'answers', 'math', 'tables', 'code', 'images'])
  assert.equal(longChat.before[k], longChat.export[k])
const sweep = await get('scroll-check')
assert.equal(sweep.sha256, content)
const warm = await get('restored-layout')
const viewport = await get('viewport-recovery')
assert.equal(viewport.edge, browser.edge)
assert.deepEqual(viewport.build, build)
assert.ok(viewport.released)
assert.deepEqual(
  viewport.checks.map((s) => [s.name, s.rows]),
  [
    ['initial', 320],
    ['backgroundReturn', 320],
    ['routeDuringScroll', 256],
    ['reEnable', 256],
    ['resizeDuringScroll', 256],
    ['shortChat', 6],
  ],
)
for (const item of viewport.checks) {
  assert.ok(item.draftKept && item.visible > 0 && item.present === item.visible)
  assert.ok(!item.duplicated && item.workbenches === 1 && item.sent === 0 && item.live > 0 && item.live < 28)
  assert.equal(item.live + item.placeholders, item.rows)
  assert.equal(item.paired, item.rows)
}
const readingAnchor = await get('reading-anchor')
assert.deepEqual(readingAnchor.build, build)
assert.equal(readingAnchor.edge, browser.edge)
assert.deepEqual(
  readingAnchor.stops.map((s) => s.expected),
  [0.46, 0.68, 0.12, 0.97],
)
assert.equal(readingAnchor.sent, 0)
assert.ok(Math.abs(readingAnchor.saved - 0.97) < 0.005)
assert.ok(
  readingAnchor.stops.every(
    (s) => Math.abs(s.range - readingAnchor.initial.range) <= 2 && Math.abs(s.ratio - s.expected) < 0.005,
  ),
)
const race = await get('popup-race')
assert.equal(race.edge, browser.edge)
assert.deepEqual(race.build, build)
assert.deepEqual(race.paused, { disabled: true, buttons: ['恢复增强'], selects: 0, duplicate: false })
assert.equal(race.resumed, true)
assert.deepEqual(warm.build, build)
assert.equal(warm.edge, browser.edge)
assert.deepEqual(warm.result, {
  lineSpace: 58,
  grouped: true,
  held: true,
  excluded: true,
  bodyPass: true,
  released: true,
  noMarkers: true,
  preserved: true,
  noLines: true,
  native: true,
  noPublicGroups: true,
})
assert.deepEqual(
  sweep.cases.map((x) => [x.turns, x.heavy]),
  [
    [320, true],
    [1000, false],
  ],
)
const stops = [0.92, 0.37, 1, 0.13, 0.63, 0]
for (const item of sweep.cases) {
  const { before, samples, turns } = item
  assert.equal(item.browser, browser.edge)
  assert.ok(item.restored && !item.logs.length && !item.errors.length && !item.requests.length)
  assert.ok(before.users === turns && before.answers === turns && before.characters > 0 && before.height > 0)
  assert.ok(!before.blank && before.visibleRows > 0 && before.visibleRows === before.visibleInfo)
  assert.equal(samples.length, stops.length)
  for (const [i, sample] of samples.entries()) {
    assert.ok(Math.abs(sample.rangeDelta) <= 5 && Math.abs(sample.position - stops[i]) < 0.006)
    assert.ok(sample.visible > 0 && sample.mounted >= sample.visible && sample.mounted < 28)
    assert.ok(sample.fps > 0 && sample.p95 > 0)
  }
}
const live = await get('real-edge-check')
assert.equal(live.contentSHA256, content)
assert.equal(live.routes.length, 3)
assert.ok(live.routes.every((t) => t.passed && t.status === 200 && !t.errors && !t.warnings.length))
const app = live.routes.find((t) => t.path === 'app')
assert.ok(app.liveEditor && app.detectedOptions && app.darkContrast > 4.5 && app.topControlsClear)
for (const row of live.routes.filter((t) => t.dom)) {
  for (const f of ['questions', 'answers', 'math', 'tables', 'code']) assert.equal(row.preview[f], row.dom[f])
  assert.equal(row.exportErrors, 0)
}
const clicks = await get('public-interactions')
assert.equal(clicks.cases.length, 2)
assert.ok(clicks.editor.inserted && clicks.editor.noUserTurn && clicks.editor.cleared)
for (const c of clicks.cases) {
  assert.ok(c.clickExact && c.codeExact !== false && c.galleryMath === c.before.n)
  assert.ok(c.formulas.exact === c.before.n && c.after.n === c.before.n && c.before.chars === c.after.chars)
  assert.ok(!c.pageErrors && c.after.visibleEnd && !c.after.formulasWithoutBoxes)
}
const earliest = await get('live-native')
const cold = await get('live-enhanced')
for (const s of [earliest, cold]) {
  assert.equal(s.pages.length, 3)
  assert.ok(s.pages.every((p) => p.readyMs > 0 && p.gu === Number(s.enabled) && !p.error))
}
const popup = await get('popup-verification')
assert.deepEqual(popup.build, build)
assert.equal(popup.edge, browser.edge)
const isolation = await get('browser-lifecycle')
assert.deepEqual(isolation.result, {
  healthy: 7,
  faults: 3,
  released: 1,
  notices: 1,
  unhandled: 0,
  recovered: 1,
  isolated: true,
})
assert.ok(
  popup.nativePopupConfirmed &&
    popup.surface === 'native-action-popup' &&
    popup.changedPerformance &&
    popup.safeMode &&
    popup.resume &&
    popup.navigateHistory,
)
const langs = await get('languages')
const responsive = await get('responsive')
assert.deepEqual(responsive.build, build)
assert.equal(responsive.browser, browser.edge)
assert.deepEqual(
  responsive.widths.map((r) => [r.width, r.height]),
  [
    [1440, 920],
    [768, 720],
    [390, 844],
    [360, 640],
  ],
)
for (const item of responsive.widths) {
  assert.deepEqual(
    item.tabs.map((t) => t.name),
    ['右上角', '左侧导航', '设置菜单', '快捷工具'],
  )
  assert.ok(item.tabs.every((t) => t.overflow <= 1 && t.saveVisible && t.left >= 0 && t.right >= 0))
  assert.ok(item.model.overflow <= 1 && item.model.width > 80)
}
assert.equal(langs.locales.length, 3)
assert.ok(!langs.errors.length && !langs.logs.length)
assert.ok(
  langs.locales.every(
    (x) => x.preview.lang === x.lang && x.fileName === '001-原文测试' && x.sizes.every((v) => v.overflow < 2),
  ),
)
for (const k of ['power-kit-compat', 'chrome-compat']) {
  const c = await get(k)
  assert.ok(
    c.allInjected &&
      c.searchHighlight &&
      c.formula &&
      c.mounts === 1 &&
      c.panels === 1 &&
      c.switchTo.answers === 6,
  )
  assert.ok(!c.errors.length && !c.warnings.length && !c.blocked.length)
}
const docs = await get('file-verification')
assert.equal(docs.files.length, 9)
assert.ok(docs.files.every((f) => f.bytes > 0 && /^[\da-f]{64}$/.test(f.sha256)))
if (source !== proof)
  for (const f of docs.files)
    assert.equal(fingerprint(await readFile(source + 'exports/' + f.name)), f.sha256)
const docx = await get('word-verification')
assert.ok(
  docx.formulas >= 2 &&
    docx.tables >= 1 &&
    docx.pictures >= 1 &&
    docx.links >= 1 &&
    docx.hasChinese &&
    docx.lastMessage &&
    docx.code,
)
const pdf = await get('print-stress')
assert.ok(
  !pdf.missingRows.length && !pdf.missingLines.length && pdf.ending && pdf.han && pdf.tableHeaders > 1,
)
const importCheck = await get('import-safety')
assert.ok(!importCheck.bad && !importCheck.requested && importCheck.text)
const batch = await get('batch-integrity')
assert.ok(
  batch.cancelled &&
    batch.changedSnapshotRejected &&
    batch.scope.denied &&
    batch.privateNotesExcluded &&
    batch.printStageMessages === 140,
)
const archive = await get('transfer')
assert.ok(archive.ok && archive.rawSize > 64 * 1024 * 1024 && archive.read === 8)
const old = await get('library-upgrade')
assert.ok(
  old.restored.ending && old.restored.prompts === old.prompts && old.restored.bookmarks === old.bookmarks,
)
const hist = await get('history-scale')
const first = await get('history-before')
const prevBatch = await get('history-export-before')
assert.equal(hist.sha256, hash('worker.js'))
assert.equal(hist.generatedTitles, first.generatedTitles)
assert.equal(hist.generatedBodies, first.generatedBodies)
assert.ok(hist.queries.length === 10 && hist.queries.every((q) => q.total === q.expected && !q.limited))
assert.ok(hist.bulk.entries === 2501 && hist.bulk.verifiedIDs === 2500 && hist.bulk.missing === 7508)
for (const field of ['entries', 'bytes', 'verifiedIDs', 'missing'])
  assert.equal(hist.bulk[field], prevBatch.bulk[field], field)
const round = (n) => Math.round(n * 1000) / 1000
function median(rows, fn) {
  const sorted = rows.map(fn).sort((a, b) => a - b)
  assert.ok(sorted.length && sorted.every(Number.isFinite))
  const i = Math.floor(sorted.length / 2)
  return round(sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2)
}
const summary = {
  version: pkg.version,
  sha256: pkg.sha256,
  edge: browser.edge,
  checks: browser.results.length,
  scrollChecks: sweep.cases.map(({ turns, samples }) => ({
    turns,
    stops: samples.length,
    maxDriftPx: Math.max(...samples.map((x) => Math.abs(x.rangeDelta))),
    maxControls: Math.max(...samples.map((x) => x.mounted)),
  })),
  search: hist.queries.map((q) => ({
    query: q.params,
    results: q.total,
    original: first.queries.find((t) => JSON.stringify(t.params) === JSON.stringify(q.params))
      ?.medianWorkerMs,
    now: median(q.workerMs, (n) => n),
    roundTrip: median(q.roundtripMs, (n) => n),
  })),
  bulk: { previous: prevBatch.bulk, now: hist.bulk },
  soaks: {},
  memory: {},
  public: {},
  bench: {},
}
for (const k of ['soak-45m', 'soak-90m-restart', 'soak-30m-release', 'soak-release-progress']) {
  const r = await get(k)
  const end = r.stats.at(-1)
  assert.ok(end.cycle === r.cycles && r.durationSeconds >= (r.cycles * r.pace) / 1000 && r.ended)
  assert.ok(!r.errors.length && !r.logs.length && !r.requests.length && r.epochs.every((e) => e.ok))
  assert.ok(r.stats.every((t) => t.mounts === 1 && t.panels === 1 && !t.errors && !t.warnings))
  if (k === 'soak-release-progress') {
    assert.equal(r.hash, content)
    assert.ok(r.reading && r.progressChecks === 60)
  }
  if (k === 'soak-30m-release' || k === 'soak-release-progress') {
    assert.deepEqual(r.build, build)
    assert.equal(r.hash, content)
    assert.equal(r.cycles, k === 'soak-30m-release' ? 600 : 300)
    assert.ok(!r.failure)
    if (k === 'soak-30m-release') {
      assert.equal(r.searchChecks.length, 150)
      assert.ok(
        r.searchChecks.every(
          ({ cycle, matched, ms, phrase }, i) =>
            cycle === 4 * (i + 1) &&
            matched > 0 &&
            ms > 0 &&
            phrase === (cycle % 12 === 8 ? '平面上的距离' : '关键问题'),
        ),
      )
    }
    assert.equal(r.epochs.length, Math.floor(r.cycles / 24))
    assert.equal(r.retained.length, 3)
    assert.ok(r.retained.every((t) => Number.isInteger(t.detachedNodes) && t.detachedNodes >= 0))
    assert.ok(r.driftMiB < 2 && r.listenerDiff < 35)
    assert.ok(r.durationSeconds >= (k === 'soak-30m-release' ? 1800 : 900))
  }
  const warm = r.stats[2]
  summary.soaks[k] = {
    cycles: r.cycles,
    s: round(r.durationSeconds),
    release: r.hash === content,
    startHeap: warm.heapMiB,
    endHeap: end.heapMiB,
    drift: r.driftMiB,
    nodes: [warm.nodes, end.nodes],
    listeners: [warm.jsEventListeners, end.jsEventListeners],
    detached: (r.retained || []).map((x) => x.detachedNodes),
    progressChecks: r.progressChecks || 0,
    searchChecks: r.searchChecks?.length || 0,
  }
}
const mem = await get('memory'),
  test = await get('edge-benchmark'),
  real = await get('public-performance')
assert.ok(!test.quick && real.hash === content && mem.sha256 === content && test.sha256 === content)
assert.ok(test.rounds >= 3 && real.rounds >= 3 && mem.rounds >= 3 && mem.waitFor >= 45)
assert.ok(real.exceptions === 0 && mem.browser === browser.edge && real.edge === browser.edge)
const groups = ['native', 'basic', 'performance', 'common']
const previousHash = 'b15ebf4a8f8d935b87145e87262896780a12c24c52f91e8e6f06e0855f2ce5fa'
assert.equal(test.previousHash, previousHash)
assert.equal(mem.previousHash, previousHash)
const early = await get('early-scroll')
assert.equal(early.sha256, content)
assert.equal(early.previousHash, previousHash)
assert.deepEqual(early.counts, [320, 1000])
assert.deepEqual(early.variants, ['native', 'previous', 'common'])
assert.equal(early.rounds, 3)
assert.equal(early.trials.length, early.counts.length * early.variants.length * early.rounds)
summary.earlyScroll = {}
for (const turns of early.counts) {
  const item = (summary.earlyScroll[turns] = {})
  for (const variant of early.variants) {
    const samples = early.trials.filter((x) => x.turns === turns && x.variant === variant)
    assert.deepEqual(
      samples.map((x) => x.run),
      [1, 2, 3],
    )
    for (const x of samples) {
      assert.equal(x.edge, browser.edge)
      assert.deepEqual(x.total, {
        answers: turns,
        users: turns,
        formulas: turns * 2,
        tables: turns,
        code: turns,
        sent: 0,
      })
      assert.ok(!x.errors.length && !x.requests.length)
      assert.ok(x.paintMs > 0 && x.domMs > 0 && x.elapsed >= 1000 && x.p95 > 0 && x.longest >= x.p95)
      assert.ok(Math.abs((x.steps * 1000) / x.elapsed - x.fps) < 0.02)
      assert.ok(Math.abs(x.startMs - Math.max(x.paintMs, x.domMs) - 100 - x.delayMs) < 0.05)
      for (const m of [x.end, x.short, x.settled]) {
        assert.ok(
          Number.isInteger(m.turn) && m.turn >= 0 && m.turn < turns && m.progress > 65 && m.progress < 85,
        )
        assert.ok(Number.isFinite(m.offset) && m.height > m.top && m.top > 0)
      }
      assert.equal(x.turnShift, x.settled.turn - x.end.turn)
      if (variant === 'common') {
        assert.equal(x.turnShift, 0)
        assert.equal(x.end.turn, x.short.turn)
        assert.ok(Math.abs(x.settled.offset - x.end.offset) < 3)
      }
    }
    const stats = (item[variant] = {})
    for (const key of [
      'paintMs',
      'domMs',
      'delayMs',
      'startMs',
      'fps',
      'p95',
      'longest',
      'over50',
      'blockedMs',
    ])
      stats[key] = median(samples, (x) => x[key])
    stats.maxTurnShift = Math.max(...samples.map((x) => Math.abs(x.turnShift)))
    stats.maxOffsetPx = round(Math.max(...samples.map((x) => Math.abs(x.settled.offset - x.end.offset))))
    stats.maxExtentDelta = Math.max(...samples.map((x) => Math.abs(x.settled.height - x.end.height)))
  }
}
assert.equal(test.turns, 320)
assert.equal(mem.count, 100)
assert.equal(test.cpu, mem.cpu)
assert.equal(test.logicalCores, mem.logical)
assert.equal(test.cpu, real.cpu)
assert.equal(test.logicalCores, real.logical)
assert.deepEqual(test.config.previous, {})
assert.deepEqual(test.config.common, {})
assert.equal(test.reports.length, test.rounds * (groups.length + 2))
assert.equal(mem.samples.length, mem.rounds * (groups.length + 1))
for (const g of [...groups, 'previous']) {
  const sample = mem.samples.filter((r) => r.variant === g)
  assert.equal(sample.length, mem.rounds)
  assert.deepEqual(
    sample.map((v) => v.round),
    Array.from({ length: mem.rounds }, (_, i) => i + 1),
  )
  assert.ok(
    sample.every(
      (v) =>
        !v.errors.length &&
        !v.requests.length &&
        v.idle.pagePidCount === 1 &&
        (!['common', 'previous'].includes(g) || v.woken),
    ),
  )
  const s = (summary.memory[g] = {})
  for (const step of ['active', 'idle', 'afterGC']) {
    const x = (s[step] = {})
    for (const f of ['pagePrivateMiB', 'pageWorkingSetMiB', 'pageJSHeapMiB', 'totalMiB'])
      x[f] = median(sample, (r) => r[step][f])
  }
  s.asleep = sample.filter((r) => !r.idle.workerActive).length
  s.cpuPct = median(sample, (r) => r.idleCpu.pctOfMachine)
  if (g === 'previous') continue
  const publicSet = real.raw.filter((x) => x.variant === g)
  assert.equal(publicSet.length, real.rounds)
  assert.ok(publicSet.every((x) => x.scroll.formulas === 548 && x.resize.formulas === 548))
  const pub = (summary.public[g] = {})
  for (const step of ['scroll', 'resize']) {
    const row = (pub[step] = {})
    for (const f of ['fps', 'p95', 'long', 'blocking', 'layoutMs', 'cpuPct', 'taskMs'])
      row[f] = median(publicSet, (x) => x[step][f])
  }
}
for (const g of [...groups, 'previous', 'powerkit']) {
  const rows = test.reports.filter((r) => r.variant === g)
  assert.equal(rows.length, test.rounds)
  assert.deepEqual(
    rows.map((v) => v.run),
    Array.from({ length: test.rounds }, (_, i) => i + 1),
  )
  assert.ok(
    rows.every(
      (r) =>
        r.remained &&
        r.version === browser.edge &&
        r.elements.questions === test.turns &&
        r.elements.math === 2 * test.turns &&
        r.elements.tables === test.turns &&
        r.elements.pre === test.turns &&
        r.elements.answers === test.turns &&
        r.longTaskControl >= 65 &&
        r.trustedInput.trusted === 60 &&
        r.fcpMs > 0,
    ),
  )
  const s = (summary.bench[g] = {})
  for (const k of [
    'loadedMs',
    'domReadyMs',
    'initTaskMs',
    'initialLong',
    'initialTbtMs',
    'fcpMs',
    'tagged',
    'domElements',
    'nodes',
    'jsEventListeners',
    'heapMiB',
    'workerHeapMiB',
    'summedHeapMiB',
  ])
    s[k] = median(rows, (x) => x[k])
  for (const phase of ['reading', 'scroll', 'input', 'resize', 'stream']) {
    const row = (s[phase] = {})
    for (const k of [
      'fps',
      'frameP95',
      'latencyP50',
      'latencyP95',
      'syncP95',
      'styleMs',
      'layoutMs',
      'scriptMs',
      'taskMs',
      'long',
      'blockingMs',
      'cpuMachinePct',
    ])
      row[k] = median(rows, (x) => x[phase][k])
  }
  s.transitionMs = median(rows, (x) => x.transition.paintMs)
  s.trustedInput = {
    mutationP95: median(rows, (x) => x.trustedInput.mutationP95),
    nextFrameP50: median(rows, (x) => x.trustedInput.nextFrameP50),
    nextFrameP95: median(rows, (x) => x.trustedInput.nextFrameP95),
  }
  s.idleCpu = median(rows, (x) => x.idle.cpuMachinePct)
  if (g === 'common' || g === 'previous') {
    assert.ok(rows.every((r) => r.indexReadyMs > 0))
    s.indexReadyMs = median(rows, (x) => x.indexReadyMs)
    s.scrollHeightChange = median(rows, (x) => x.scrollHeightChange)
    s.afterSweepControls = median(rows, (x) => x.afterSweep.controls)
  }
  if (g === 'common') {
    assert.ok(
      rows.every(
        (r) =>
          Math.abs(r.scrollHeightChange) < 8 &&
          r.afterSweep.controls > 0 &&
          r.afterSweep.controls < 24 &&
          !r.beforeSweep.unmeasured &&
          !r.afterSweep.unmeasured,
      ),
    )
  }
}
const dense = await get('dense-benchmark')
assert.deepEqual(dense.variants, ['native', 'previous', 'common'])
assert.equal(dense.turns, 1000)
assert.equal(dense.rounds, 3)
assert.equal(dense.quick, false)
assert.equal(dense.cpu, test.cpu)
assert.equal(dense.logicalCores, test.logicalCores)
assert.equal(dense.sha256, content)
assert.equal(dense.previousHash, previousHash)
assert.equal(dense.reports.length, dense.rounds * dense.variants.length)
summary.dense = {}
for (const g of dense.variants) {
  const rows = dense.reports.filter((x) => x.variant === g)
  assert.deepEqual(
    rows.map((x) => x.run),
    [1, 2, 3],
  )
  assert.deepEqual(dense.config[g], test.config[g])
  for (const r of rows) {
    assert.equal(r.version, browser.edge)
    assert.ok(r.remained && r.trustedInput.trusted === 60 && r.longTaskControl >= 65)
    assert.deepEqual(r.elements, { questions: 1000, answers: 1000, math: 2000, tables: 1000, pre: 1000 })
    assert.equal(r.scrollHeightChange, r.afterSweep.height - r.beforeSweep.height)
    if (g !== 'native') assert.ok(r.indexReadyMs > 0)
    if (g === 'common') {
      assert.ok(Math.abs(r.scrollHeightChange) < 8 && r.afterSweep.controls > 0 && r.afterSweep.controls < 24)
      assert.equal(r.beforeSweep.unmeasured + r.afterSweep.unmeasured, 0)
    }
  }
  const stats = (summary.dense[g] = {})
  for (const key of ['loadedMs', 'fcpMs', 'scrollHeightChange', 'summedHeapMiB', 'nodes'])
    stats[key] = median(rows, (r) => r[key])
  stats.afterSweepControls = median(rows, (r) => r.afterSweep.controls)
  if (g !== 'native') stats.indexReadyMs = median(rows, (r) => r.indexReadyMs)
  stats.transitionMs = median(rows, (r) => r.transition.paintMs)
  stats.inputP95 = median(rows, (r) => r.trustedInput.nextFrameP95)
  for (const phase of ['reading', 'scroll', 'resize', 'stream']) {
    const metrics = (stats[phase] = {})
    for (const key of ['fps', 'frameP95', 'long', 'blockingMs', 'cpuMachinePct', 'gapsOver25'])
      metrics[key] = median(rows, (r) => r[phase][key])
  }
}
// Browser wheel input can be coalesced. Validate the delivered distance and
// recompute event intervals from the page timestamps, never from command rate.
const wheel = await get('wheel')
assert.deepEqual(wheel.build, build)
assert.equal(wheel.previousHash, previousHash)
assert.equal(wheel.turns, 1000)
assert.equal(wheel.histories, 771)
assert.equal(wheel.cases.length, 9)
summary.wheel = {}
const p95 = (series) => series.toSorted((a, b) => a - b)[Math.ceil(series.length * 0.95) - 1]
for (const variant of ['native', 'previous', 'common']) {
  const rows = wheel.cases.filter((r) => r.variant === variant)
  assert.deepEqual(
    rows.map((r) => r.run),
    [1, 2, 3],
  )
  for (const row of rows) {
    assert.equal(row.browser, browser.edge)
    assert.ok(row.readyMs > 0 && row.setupMs >= 21990 && row.setupMs >= row.readyMs)
    assert.deepEqual([row.errors, row.logs, row.requests], [[], [], []])
    assert.deepEqual(
      row.groups.map((g) => g.panel),
      variant === 'native' ? [false] : [false, true],
    )
  }
  for (const panel of variant === 'native' ? [false] : [false, true]) {
    const items = rows.map((r) => r.groups.find((g) => g.panel === panel))
    const samples = items.map((g) => {
      const b = g.before
      assert.equal(b.cards, 771)
      assert.equal(b.questions, 1000)
      assert.equal(b.answers, 1000)
      assert.equal(b.math, 2000)
      assert.equal(b.tables, 1000)
      assert.equal(b.code, 1000)
      assert.ok(b.chars > 0 && b.height > 140400 && b.sendCount === 0)
      if (panel) {
        assert.equal(g.searchCount, 767)
        assert.equal(g.queryKept, true)
        assert.deepEqual(
          g.queries.map((q) => [q.term, q.hit]),
          [
            ['代码练习', 1],
            ['数学公式与推理', 1],
            ['其他学习对话', 767],
          ],
        )
        assert.ok(g.queries.every((q) => q.ms > 0 && q.ms < 8000))
        const { top, positions, events, hit } = g.resultScroll
        assert.equal(hit, true)
        assert.deepEqual(events, [
          ['panel', 480, true],
          ['panel', -480, true],
        ])
        assert.deepEqual(positions, [
          { panel: top + 480, chat: 0, side: 0 },
          { panel: top, chat: 0, side: 0 },
        ])
      }
      assert.deepEqual(
        g.series.map((t) => t.delta),
        [360, 1200, -1200, -360],
      )
      const gaps = []
      let distanceError = 0,
        maxRangeChange = 0,
        missing = 0,
        priorPosition = b.position
      for (const t of g.series) {
        const after = t.after
        for (const key of [
          'questions',
          'answers',
          'math',
          'tables',
          'code',
          'chars',
          'cards',
          'side',
          'sendCount',
        ])
          assert.equal(after[key], b[key])
        assert.ok(
          after.visible > 0 &&
            after.visible === after.populated &&
            after.info <= after.visible &&
            after.info >= 0,
        )
        assert.equal(t.count, 90)
        assert.equal(t.sideShift, 0)
        assert.equal(t.untrusted, 0)
        assert.ok(t.elapsed > 1000 && t.wheelEvents > 0 && t.scrollEvents > 1)
        assert.equal(t.received, t.delta * t.count)
        assert.equal(t.stepTimes.length, t.scrollEvents)
        assert.equal(t.steps.length, t.scrollEvents)
        assert.ok((t.end - t.start) * t.delta > 0)
        assert.ok(t.steps.every((n) => Number.isFinite(n) && n >= 0))
        const intervals = t.stepTimes
          .slice(1)
          .map((time, i) => Math.round((time - t.stepTimes[i]) * 100) / 100)
        assert.ok(intervals.every((n) => n >= 0 && Number.isFinite(n)))
        assert.equal(t.p95, p95(intervals))
        assert.equal(t.slowest, Math.max(...intervals))
        gaps.push(...intervals)
        distanceError = Math.max(distanceError, Math.abs(t.end - t.start - t.received))
        maxRangeChange = Math.max(maxRangeChange, Math.abs(after.height - b.height))
        missing += after.visible - after.info
        if (variant === 'common') {
          assert.equal(t.start, priorPosition)
          assert.equal(t.end, after.position)
          assert.equal(t.steps.at(-1), after.position)
          assert.ok(distanceError < 3 && maxRangeChange < 6 && missing === 0)
        }
        priorPosition = after.position
      }
      if (variant === 'common') assert.ok(Math.abs(priorPosition - b.position) < 3)
      return {
        p95: p95(gaps),
        max: Math.max(...gaps),
        distanceError,
        maxRangeChange,
        missing,
        longs: g.series.reduce((n, t) => n + t.longs.length, 0),
      }
    })
    const key = variant + (panel ? 'WithSearch' : '')
    summary.wheel[key] = {
      p95: median(samples, (s) => s.p95),
      max: Math.max(...samples.map((s) => s.max)),
      maxDistanceError: Math.max(...samples.map((s) => s.distanceError)),
      maxRangeChange: Math.max(...samples.map((s) => s.maxRangeChange)),
      missing: variant === 'native' ? null : samples.reduce((sum, s) => sum + s.missing, 0),
      longTasks: samples.reduce((sum, s) => sum + s.longs, 0),
      inputs: items.reduce((sum, g) => sum + g.series.reduce((n, t) => n + t.count, 0), 0),
    }
  }
}
const paired = await get('rendering-mode')
assert.equal(paired.sha256, content)
assert.equal(paired.turns, test.turns)
assert.equal(paired.rounds, 3)
assert.equal(paired.config.commonNative.mode, 'native')
assert.deepEqual(Object.keys(paired.config.commonNative), ['mode'])
summary.renderMode = {}
for (const key of ['commonNative', 'common']) {
  const samples = paired.reports.filter((x) => x.variant === key)
  assert.equal(samples.length, paired.rounds)
  assert.ok(
    samples.every(
      (r) =>
        r.version === browser.edge &&
        r.remained &&
        r.trustedInput.trusted === 60 &&
        r.indexReadyMs > 0 &&
        (key === 'commonNative' ? r.tagged === 0 : r.tagged > 0),
    ),
  )
  const row = (summary.renderMode[key] = {})
  for (const phase of ['reading', 'scroll', 'resize', 'stream']) {
    row[phase] = { fps: median(samples, (x) => x[phase].fps), p95: median(samples, (x) => x[phase].frameP95) }
  }
  row.switchMs = median(samples, (x) => x.transition.paintMs)
  row.continuousInputP95 = median(samples, (x) => x.input.latencyP95)
  row.browserInputP95 = median(samples, (x) => x.trustedInput.nextFrameP95)
}
const figures = ['workspace-zh-CN', 'live-dark', 'locale-zh-CN-general-1280', 'export-offline']
const sizes = await get('image-sizing')
assert.equal(sizes.images.length, 2)
assert.ok(
  sizes.images.every(
    (i) => i.embedded && i.ratioError < 0.005 && i.width <= i.parentWidth + 1 && i.height <= 806,
  ),
)
const examples = [
  'sample-docx.docx',
  'sample-html.html',
  'sample-pdf.pdf',
  'print-stress.pdf',
  'print-images.pdf',
]
summary.examples = {}
for (const filename of examples) {
  const path = source === proof ? proof + filename : source + 'exports/' + filename
  const bytes = await readFile(path)
  const sha256 = fingerprint(bytes)
  if (filename === 'print-images.pdf') assert.equal(sha256, sizes.sha256)
  const info = docs.files.find((x) => x.name === filename)
  if (info) assert.equal(sha256, info.sha256)
  if (filename.endsWith('.pdf')) assert.equal(bytes.toString('ascii', 0, 5), '%PDF-')
  else if (filename.endsWith('.docx')) assert.equal(bytes.readUInt32LE(0), 0x04034b50)
  else assert.ok(bytes.toString().startsWith('<!doctype html>') && !/<script\b/i.test(bytes.toString()))
  summary.examples[filename] = { bytes: bytes.length, sha256 }
}
if (source !== proof) {
  await mkdir(proof, { recursive: true })
  for (const [key, value] of files)
    await writeFile(proof + key + '.json', JSON.stringify(value, null, 2) + '\n')
  for (const k of figures) await copyFile(source + k + '.png', proof + k + '.png')
  for (const k of examples) await copyFile(source + 'exports/' + k, proof + k)
  await writeFile(proof + 'summary.json', JSON.stringify(summary, null, 2) + '\n')
} else {
  assert.deepEqual(JSON.parse(await readFile(proof + 'summary.json', 'utf8')), summary)
  for (const k of figures) assert.ok((await readFile(proof + k + '.png')).length > 5000)
}
console.log('Checked', files.size, 'reports and', figures.length, 'screenshots for', pkg.sha256)
