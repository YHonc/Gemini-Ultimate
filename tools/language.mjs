// Match human-facing string literals at build time. Runtime never traverses the host UI or translates user data.
import { parse } from 'acorn'
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import { relative, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
function literals(source) {
  const nodes = []
  function visit(n, parent) {
    if (!n || typeof n !== 'object') return
    if (n.type === 'Literal' && typeof n.value === 'string') {
      if (!/[\u3400-\u9fff]/.test(n.value) || n.value.length > 360) return
      if (parent?.type === 'Property' && n === parent.key) return
      if (parent?.type === 'BinaryExpression' && ['===', '==', '!==', '!='].includes(parent.operator)) return
      if (
        n.value.includes('[aria-label=') ||
        n.value.includes('data-test-id') ||
        (n.value.includes('http') && n.value.includes('://')) ||
        n.value.includes('gu-')
      )
        return
      nodes.push({ node: n, parent })
      return
    }
    if (Array.isArray(n)) {
      for (const x of n) visit(x, parent)
      return
    }
    for (const key of Object.keys(n)) if (key !== 'start' && key !== 'end') visit(n[key], n)
  }
  visit(parse(source, { ecmaVersion: 'latest', sourceType: 'module' }))
  return nodes
}
export async function inventory() {
  const files = (await readdir('src', { recursive: true })).filter((p) => p.endsWith('.js')).sort()
  const labels = new Map()
  for (const path of files) {
    const source = await readFile(join('src', path), 'utf8')
    for (const {
      node: { value },
    } of literals(source)) {
      if (!labels.has(value)) labels.set(value, [])
      if (!labels.get(value).includes(path)) labels.get(value).push(path)
    }
  }
  return labels
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const labels = await inventory()
  await mkdir('.work', { recursive: true })
  await writeFile('.work/strings.json', JSON.stringify([...labels.keys()], null, 1) + '\n')
  await writeFile('.work/locations.json', JSON.stringify(Object.fromEntries(labels), null, 1) + '\n')
  console.log(labels.size + ' labels, ' + [...labels.keys()].join('').length + ' characters')
}

const records = {
  'shared/config.js': [
    'THEMES',
    'MODES',
    'modules',
    'widgets',
    'commands',
    'actions',
    'COLORS',
    'dimensions',
  ],
  'shared/quota.js': ['quotaSources'],
  'content/selection.js': ['suggest'],
  'pages/settings.js': ['navigation'],
  'export/formats.js': ['labels'],
  'panel/assets.js': ['names'],
}
const rawFiles = ['shared/locale.js', 'shared/binary.js', 'shared/syntax.js']
export function localize(source, filename, keys) {
  const name = relative(resolve('src'), filename).replaceAll('\\', '/')
  if (rawFiles.includes(name) || name.startsWith('worker/')) return source
  const whole = []
  if (records[name]) {
    const program = parse(source, { ecmaVersion: 'latest', sourceType: 'module' })
    for (const item of program.body) {
      const decl = item.declaration || item
      for (const v of decl.declarations || [])
        if (records[name].includes(v.id.name) && v.init?.type === 'ObjectExpression') whole.push(v.init)
    }
  }
  const edits = whole.map((n) => [n.start, n.end, '__guRecord(' + source.slice(n.start, n.end) + ')'])
  for (const { node, parent } of literals(source)) {
    if (!keys.has(node.value) || whole.some((v) => node.start >= v.start && node.end <= v.end)) continue
    if (name === 'shared/config.js' || (name === 'content/adapter.js' && node.value === '未命名对话'))
      continue
    if (name === 'shared/quota.js' && ['用量限制', '手动'].includes(node.value)) continue
    if (name === 'content/limit-panel.js' && ['每周用量', '当前时段'].includes(node.value)) continue
    if (name === 'content/capture.js' && ['文件', '图片'].includes(node.value)) continue
    if (name === 'content/main.js' && node.value === '本机资料库') continue
    if (parent.type === 'Property' && parent.computed && parent.key === node) continue
    edits.push([node.start, node.end, '__guT(' + source.slice(node.start, node.end) + ')'])
  }
  if (!edits.length) return source
  for (const [a, b, t] of edits.sort((x, y) => y[0] - x[0])) source = source.slice(0, a) + t + source.slice(b)
  const location = name.startsWith('shared/') ? './locale.js' : '../shared/locale.js'
  return (
    'import {translate as __guT,translatedLabels as __guRecord} from ' +
    JSON.stringify(location) +
    ';\n' +
    source
  )
}
export async function languagePlugin(files) {
  const en = JSON.parse(await readFile('src/locales/en.json', 'utf8'))
  const tw = JSON.parse(await readFile('src/locales/zh-TW.json', 'utf8'))
  const keys = new Set(Object.keys(en))
  for (const key of keys) if (!tw[key] || !en[key]) throw Error('Incomplete locale entry ' + key)
  for (const [tag, catalog] of [
    ['en', en],
    ['zh-TW', tw],
  ])
    files.set('locale-' + tag + '.js', 'export default ' + JSON.stringify(catalog) + ';\n')
  return {
    name: 'localized-ui',
    setup(builder) {
      builder.onLoad({ filter: /\.js$/ }, async ({ path }) => {
        const source = await readFile(path, 'utf8')
        return { contents: localize(source, path, keys), loader: 'js' }
      })
    },
  }
}
