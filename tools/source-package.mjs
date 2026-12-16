// Explicit source-package allowlist. No local profiles, workspace trials, caches or dependencies.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { posix } from 'node:path'
import { zip } from '../src/shared/binary.js'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const paths = [
  'README.md',
  'README.en.md',
  '.gitattributes',
  '.gitignore',
  '.prettierrc.json',
  'package.json',
  'package-lock.json',
]
const groups = {
  src: /^(?:manifest\.json|(?:content|export|pages|shared|worker|panel)\/[\w-]+\.(?:js|css)|locales\/(?:en|zh-TW)\.json)$/,
  tools: /^[\w-]+\.mjs$/,
  tests: /^(?:unit\/)?[\w.-]+\.(?:mjs|ps1)$/,
  dist: /^(?:icon\/\d+\.png|[\w-]+\.(?:json|html|js))$/,
  docs: /^(?:调研与取舍|验收与性能|功能与维护|使用手册)\.md$|^assets\/(?:cover-(?:zh|en)\.svg|(?:zh|en)-(?:workspace|search|export)\.png)$|^evidence\/(?:[\w-]+\.(?:json|png)|sample-docx\.docx|sample-html\.html|sample-pdf\.pdf|print-(?:stress|images)\.pdf)$/,
}
for (const [dir, allowed] of Object.entries(groups)) {
  const all = await readdir(dir, { recursive: true, withFileTypes: true })
  for (const file of all) {
    if (file.isDirectory()) continue
    const key = (file.parentPath + '/' + file.name).replaceAll('\\', '/').replace(/^\.\//, '')
    if (!file.isFile() || !key.startsWith(dir + '/') || !allowed.test(key.slice(dir.length + 1)))
      throw Error('Review unexpected file before including: ' + key)
    paths.push(key)
  }
}
const entries = []
const listed = new Set(paths)
assert.equal(listed.size, paths.length)
for (const required of [
  'README.md',
  'README.en.md',
  'docs/使用手册.md',
  'docs/功能与维护.md',
  'docs/验收与性能.md',
  'docs/调研与取舍.md',
  'docs/evidence/summary.json',
  'src/manifest.json',
  'dist/manifest.json',
])
  assert.ok(listed.has(required), 'Required release material missing: ' + required)
for (const p of paths.sort()) {
  const bytes = await readFile(p)
  if (!/\.(?:png|pdf|docx)$/.test(p)) {
    const s = bytes.toString('utf8')
    if (p.endsWith('.md')) {
      for (const [, url] of s.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
        if (/^(?:https?:|#)/i.test(url)) continue
        const local = posix.normalize(posix.join(posix.dirname(p), decodeURIComponent(url.split('#')[0])))
        assert.ok(
          listed.has(local) || [...listed].some((x) => x.startsWith(local.replace(/\/$/, '') + '/')),
          p + ' references a missing file ' + local,
        )
      }
      assert.ok(!s.includes('\uFFFD'), 'Check document encoding: ' + p)
      for (const [, url] of s.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(?:https?:|#)/i.test(url)) continue
        const local = posix.normalize(posix.join(posix.dirname(p), decodeURIComponent(url.split('#')[0])))
        assert.ok(
          listed.has(local) || [...listed].some((x) => x.startsWith(local.replace(/\/$/, '') + '/')),
          p + ' has missing link ' + local,
        )
      }
    }
    assert.ok(
      !/(?:[a-z]:[\\/]+Users[\\/]|[a-z]:[\\/]+Documents and Settings|BEGIN [A-Z0-9 ]*PRIVATE KEY|(?:api[_-]?key|password|access_token)\s*[:=]\s*['"][^'"]{12,})/i.test(
        s,
      ),
      'Review private value or machine path: ' + p,
    )
  }
  entries.push([p, bytes])
}
const evidence = JSON.parse(await readFile('docs/evidence/package.json', 'utf8'))
assert.equal(evidence.version, pkg.version)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
for (const item of evidence.entries) assert.equal(digest(await readFile('dist/' + item.path)), item.sha256)
assert.equal(digest(await readFile('release/' + evidence.name)), evidence.sha256)
const name = 'Gemini-Ultimate-' + pkg.version + '-Source.zip'
const archive = zip(entries)
await mkdir('release', { recursive: true })
await writeFile('release/' + name, archive)
await writeFile('release/' + name + '.sha256', digest(archive) + '  ' + name + '\n')
console.log(name, paths.length + ' files', archive.length + ' bytes', digest(archive))
