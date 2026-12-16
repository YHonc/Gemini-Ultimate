import { build, transform } from 'esbuild'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, relative } from 'node:path'
import { createHash } from 'node:crypto'
import { zip } from '../src/shared/binary.js'
import { icon } from './icons.mjs'
import { languagePlugin } from './language.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const release = process.argv.includes('--pack')
const target = process.argv.includes('--stage') && !release ? '.work/candidate' : 'dist'
const manifest = JSON.parse(await readFile('src/manifest.json', 'utf8'))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
if (manifest.version !== pkg.version) throw Error('Version mismatch')
const files = new Map()
const translate = await languagePlugin(files)
files.set('manifest.json', JSON.stringify(manifest, null, 2) + '\n')
for (const size of [16, 32, 48, 128]) files.set('icon/' + size + '.png', icon(size))
const cssAsText = {
  name: 'stylesheets',
  setup(builder) {
    builder.onLoad({ filter: /\.css$/ }, async ({ path }) => ({
      contents: (
        await transform(await readFile(path, 'utf8'), { loader: 'css', minify: true, target: 'chrome120' })
      ).code,
      loader: 'text',
    }))
  },
}
for (const type of ['iife', 'esm']) {
  const entryPoints =
    type === 'iife'
      ? {
          content: 'src/content/main.js',
          worker: 'src/worker/main.js',
          popup: 'src/pages/popup.js',
          settings: 'src/pages/settings.js',
          preview: 'src/pages/preview.js',
        }
      : { panel: 'src/panel/main.js', capture: 'src/content/capture.js' }
  const result = await build({
    entryPoints,
    outdir: 'dist',
    platform: 'browser',
    target: 'chrome120',
    plugins: [cssAsText, translate],
    format: type,
    bundle: true,
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
    write: false,
    metafile: true,
    logLevel: 'warning',
  })
  if (Object.keys(result.metafile.inputs).some((p) => p.includes('node_modules/')))
    throw Error('Runtime dependency review required')
  for (const f of result.outputFiles)
    files.set(relative(resolve('dist'), f.path).replaceAll('\\', '/'), f.contents)
}
for (const html of ['popup', 'settings', 'preview']) {
  const title = {
    popup: 'Gemini Ultimate',
    settings: '设置 · Gemini Ultimate',
    preview: '导出预览 · Gemini Ultimate',
  }[html]
  files.set(
    html + '.html',
    '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      title +
      '</title>' +
      '<link rel="icon" href="icon/32.png"><script defer src="' +
      html +
      '.js"></script></head><body></body></html>\n',
  )
}
await mkdir(target + '/icon', { recursive: true })
for (const [name, data] of files) await writeFile(target + '/' + name, data)
const onDisk = (await readdir(target, { recursive: true, withFileTypes: true })).filter((e) => e.isFile())
if (onDisk.length !== files.size) throw Error('Unexpected files in dist. Inspect before packaging.')
const bytes = [...files.values()].reduce((n, f) => n + Buffer.byteLength(f), 0)
console.log(
  'Gemini Ultimate ' +
    manifest.version +
    ' · ' +
    files.size +
    ' files · ' +
    bytes +
    ' bytes · initial content ' +
    files.get('content.js').length +
    ' bytes',
)
if (release) {
  const archive = zip([...files].sort(([a], [b]) => a.localeCompare(b, 'en')))
  await mkdir('release', { recursive: true })
  const name = 'Gemini-Ultimate-' + manifest.version + '-Edge.zip'
  await writeFile('release/' + name, archive)
  const digest = createHash('sha256').update(archive).digest('hex')
  await writeFile('release/' + name + '.sha256', digest + '  ' + name + '\n')
  console.log(name, digest)
}
