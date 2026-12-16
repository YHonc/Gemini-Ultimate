// Negative controls for the release evidence. Mutate only an isolated copy and
// require the unmodified data to pass before and after running the controls.
import { cp, mkdir, mkdtemp, realpath, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const root = fileURLToPath(new URL('../', import.meta.url))
const base = await realpath(tmpdir())
const scratch = await mkdtemp(join(base, 'gu-proof-check-'))
const invoke = () =>
  spawnSync(process.execPath, ['tools/verify-results.mjs', '--archived'], {
    cwd: scratch,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60000,
  })
const cases = [
  [
    'wheel',
    'wheel moved the wrong pane',
    (d) => {
      d.cases.find((r) => r.variant === 'common').groups[1].resultScroll.positions[0].chat += 45
    },
  ],
  [
    'wheel',
    'missed wheel travel',
    (d) => {
      d.cases.find((r) => r.variant === 'common').groups[0].series[1].received -= 1200
    },
  ],
  [
    'wheel',
    'censored a slow scroll interval',
    (d) => {
      d.cases.find((r) => r.variant === 'common').groups[0].series[0].slowest = 0
    },
  ],
  [
    'soak-30m-release',
    'search returned no matching text',
    (d) => {
      d.searchChecks[23].matched = 0
    },
  ],
  [
    'reading-anchor',
    'short chat range drift',
    (d) => {
      d.stops[0].range += 53
    },
  ],
  [
    'popup-race',
    'late controls after pausing',
    (d) => {
      d.paused.buttons.push('打开工作台')
    },
  ],
  [
    'regression',
    'misrouted share action',
    (d) => {
      d.results.find((r) => r.name === 'safeThoughts').details.shareHits = 1
    },
  ],
  [
    'regression',
    'duplicate title',
    (d) => {
      d.results.find((r) => r.name === 'titleScan').details.duplicates = 1
    },
  ],
  [
    'regression',
    'missing edit check',
    (d) => {
      d.results = d.results.filter((r) => r.name !== 'editAndMerge')
    },
  ],
  [
    'responsive',
    'clipped save button',
    (d) => {
      d.widths.at(-1).tabs.at(-1).saveVisible = false
    },
  ],
  [
    'viewport-recovery',
    'missing visible information row',
    (d) => {
      d.checks[1].present--
    },
  ],
  [
    'restored-layout',
    'unrestored author style',
    (d) => {
      d.result.preserved = false
    },
  ],
  [
    'scroll-check',
    'changed scroll range',
    (d) => {
      d.cases[0].samples[2].rangeDelta = 200
    },
  ],
  [
    'early-scroll',
    'incorrect cold-start rate',
    (d) => {
      d.trials[1].fps *= 2
    },
  ],
  [
    'dense-benchmark',
    'missing formula',
    (d) => {
      d.reports.find((r) => r.variant === 'common').elements.math--
    },
  ],
  [
    'edge-benchmark',
    'wrong prior build',
    (d) => {
      d.previousHash = d.sha256
    },
  ],
  [
    'memory',
    'incomplete memory sample',
    (d) => {
      d.samples.pop()
    },
  ],
  [
    'soak-30m-release',
    'panel from a different build',
    (d) => {
      d.build['panel.js'] = '0'.repeat(64)
    },
  ],
  [
    'soak-release-progress',
    'truncated duration',
    (d) => {
      d.durationSeconds = 100
    },
  ],
  [
    'summary',
    'manually changed summary',
    (d) => {
      d.bench.common.scroll.fps++
    },
  ],
]
try {
  await mkdir(join(scratch, 'tools'))
  for (const f of ['dist', 'docs/evidence', 'tools/verify-results.mjs'])
    await cp(join(root, f), join(scratch, f), { recursive: true })
  const before = invoke()
  assert.equal(before.status, 0, before.stderr)
  for (const [name, label, corrupt] of cases) {
    const path = join(scratch, 'docs', 'evidence', name + '.json')
    const original = await readFile(path)
    const item = JSON.parse(original)
    corrupt(item)
    try {
      await writeFile(path, JSON.stringify(item))
      const attempt = invoke()
      assert.equal(attempt.status, 1, 'Expected rejection: ' + label)
      assert.match(attempt.stderr, /AssertionError/, label)
      console.log('REJECTED', label)
    } finally {
      await writeFile(path, original)
    }
  }
  const after = invoke()
  assert.equal(after.status, 0, after.stderr)
  console.log('Clean evidence verified twice. Negative checks:', cases.length)
} finally {
  const checked = await realpath(scratch)
  assert.equal(dirname(checked), base)
  assert.match(basename(checked), /^gu-proof-check-[A-Za-z0-9]+$/)
  await rm(checked, { recursive: true, force: true, maxRetries: 3 })
}
