// Exercise the cold layout before normal live observers take ownership.
// Use a real Edge layout engine and the same source code that is in the extension.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { withEdge, record, buildHashes } from './edge.mjs'
import { intercept } from './fixture.mjs'
import { normalizeOptions } from '../src/shared/config.js'
const bundle = (
  await build({
    entryPoints: ['src/content/performance.js'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'LayoutTest',
    target: 'chrome120',
  })
).outputFiles[0].text
function check(warm, opts) {
  const pairs = [...document.querySelectorAll('.conversation-container')]
  const body = (i) => pairs[i].querySelector('.markdown')
  const count = () => document.querySelectorAll('[data-gu-first]').length
  const prop = 'contain-intrinsic-block-size'
  const styled = pairs[3]
  styled.style.setProperty(prop, 'auto 211px', 'important')
  pairs[4].style.display = 'flex'
  pairs[5].style.position = 'sticky'
  pairs[6].querySelector('user-query').append(document.createElement('textarea'))
  body(7).append(document.createElement('video'))
  body(8).style.setProperty(prop, 'auto 201px')
  const other = document.createElement('model-response')
  pairs[9].append(other)
  pairs[10].querySelector('button').focus()
  const before =
    pairs[1].clientHeight -
    parseFloat(getComputedStyle(pairs[1]).paddingTop) -
    parseFloat(getComputedStyle(pairs[1]).paddingBottom)
  const original = pairs[1].textContent
  const sheetCount = document.adoptedStyleSheets.length
  const stage = warm(opts)
  if (!stage) throw Error('Missing cold pass')
  const lineSpace = stage.staging.get(body(1)).height - before
  const grouped = stage.staging.get(body(1)).target === pairs[1]
  const held = pairs
    .slice(-2)
    .every((p) => !p.hasAttribute('data-gu-first') && !p.querySelector('[data-gu-first]'))
  const excluded =
    [3, 4, 5, 6, 7, 8, 9, 10].every((i) => !pairs[i].hasAttribute('data-gu-first')) &&
    !body(7).hasAttribute('data-gu-first') &&
    !body(8).hasAttribute('data-gu-first')
  const bodyPass = body(6).getAttribute('data-gu-first') === 'body'
  const partial = count()
  const initial = stage.staging.get(body(1))
  const inspect = {
    hadStyle: initial.hadStyle,
    saved: initial.value,
    priority: pairs[1].style.getPropertyPriority(prop),
    before: partial,
  }
  stage.restore(body(1))
  const released =
    !pairs[1].hasAttribute('data-gu-first') &&
    !pairs[1].hasAttribute('style') &&
    pairs[1].textContent === original &&
    count() === partial - 1
  if (!released)
    throw Error(
      'Restored layout did not release one pair ' +
        JSON.stringify({
          ...inspect,
          after: count(),
          marker: pairs[1].getAttribute('data-gu-first'),
          style: pairs[1].getAttribute('style'),
          same: pairs[1].textContent === original,
        }),
    )
  pairs[12].style.setProperty(prop, 'auto 185px', 'important')
  pairs[13].style.backgroundColor = 'blue'
  stage.clear()
  stage.clear()
  const noMarkers = count() === 0 && !stage.staging.size && document.adoptedStyleSheets.length === sheetCount
  const preserved =
    styled.style.getPropertyValue(prop) === 'auto 211px' &&
    body(8).style.getPropertyValue(prop) === 'auto 201px' &&
    pairs[12].style.getPropertyValue(prop) === 'auto 185px' &&
    pairs[13].style.backgroundColor === 'blue'
  const basic = warm({ ...opts, features: { ...opts.features, stats: false } })
  const noLines = basic.staging.get(body(1)).height === before
  basic.clear()
  const native = !warm({ ...opts, mode: 'native' }) && !warm({ ...opts, enabled: false }) && count() === 0
  history.replaceState({}, '', '/share/test')
  const page = warm(opts)
  const noPublicGroups = !document.querySelector('[data-gu-first="pair"]')
  page.clear()
  return {
    lineSpace,
    grouped,
    held,
    excluded,
    bodyPass,
    released,
    noMarkers,
    preserved,
    noLines,
    native,
    noPublicGroups,
  }
}
const data = {
  at: new Date().toISOString(),
  build: await buildHashes(),
  component: 'cold layout, local fixture',
}
await withEdge({ flags: ['--host-resolver-rules=MAP * ~NOTFOUND'] }, async (b) => {
  const p = await b.page()
  const requests = await intercept(p, { count: 96, heavy: true, histories: 20 })
  await p.go('https://gemini.google.com/app/demo01')
  await p.wait('!!window.F')
  data.edge = b.version.product
  data.result = await p.js(
    bundle + '\n(' + String(check) + ')(LayoutTest.warmThread,' + JSON.stringify(normalizeOptions({})) + ')',
  )
  console.log(data.result)
  assert.equal(data.result.lineSpace, 58)
  for (const [k, v] of Object.entries(data.result)) if (k !== 'lineSpace') assert.equal(v, true, k)
  assert.deepEqual(requests, [])
  assert.deepEqual(p.errors, [])
})
await record('restored-layout.json', data)
