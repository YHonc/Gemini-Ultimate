import { esc, httpURL } from './util.js'
export function csvCell(value, separator = ',', safe = true) {
  let s = String(value ?? '').replace(/\r\n?/g, '\n')
  if (
    safe &&
    /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s) &&
    !/^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(s)
  )
    s = "'" + s
  return s.includes(separator) || /[\n"]/.test(s) || /^\s|\s$/.test(s)
    ? '"' + s.replaceAll('"', '""') + '"'
    : s
}
export function separated(rows, separator = ',', safe = true) {
  return rows.map((row) => row.map((v) => csvCell(v, separator, safe)).join(separator)).join('\r\n')
}
export function markdownTable(matrix, align = []) {
  const n = matrix.reduce((a, row) => Math.max(a, row.length), 0)
  if (!n) return ''
  const render = (r) =>
    '| ' +
    Array.from({ length: n }, (_, i) =>
      String(r[i] ?? '')
        .trim()
        .replace(/\\?\|/g, '\\|')
        .replace(/\r?\n/g, '<br>'),
    ).join(' | ') +
    ' |'
  const mark = Array.from(
    { length: n },
    (_, i) => ({ center: ':---:', right: '---:', left: ':---' })[align[i]] || '---',
  )
  return [render(matrix[0]), render(mark), ...matrix.slice(1).map(render)].join('\n')
}
export function fence(code, lang = '') {
  const longest = Math.max(
    2,
    ...[...code.matchAll(new RegExp(String.fromCharCode(96) + '{3,}', 'g'))].map((m) => m[0].length),
  )
  const ticks = String.fromCharCode(96).repeat(longest + 1)
  return ticks + lang + '\n' + code + (code.endsWith('\n') ? '' : '\n') + ticks
}
export function inlineCode(s) {
  const t = String.fromCharCode(96)
  const len = Math.max(0, ...[...s.matchAll(new RegExp(t + '+', 'g'))].map((m) => m[0].length)) + 1
  const pad = s.startsWith(t) || s.endsWith(t) || (s.startsWith(' ') && s.endsWith(' ')) ? ' ' : ''
  return t.repeat(len) + pad + s + pad + t.repeat(len)
}
export function guessLanguage(value, code = '') {
  let lang = String(value || '')
    .toLowerCase()
    .trim()
    .split(/\s+/)[0]
    .replace(/^(?:lang|language)-/, '')
  lang =
    {
      'c++': 'cpp',
      'c#': 'csharp',
      js: 'javascript',
      ts: 'typescript',
      py: 'python',
      shellscript: 'shell',
      纯文本: 'text',
      plaintext: 'text',
    }[lang] || lang
  if (
    /^[a-z0-9#+.-]{1,40}$/.test(lang) &&
    !['text', 'code', 'unknown', 'formatted', '复制', 'expand'].includes(lang)
  )
    return lang
  const s = code.slice(0, 1200)
  if (/^\s*[[{][\s\S]*"[^"]+"\s*:/m.test(s)) return 'json'
  if (/(^|\n)\s*(?:def |from \w+ import |import (?:pandas|os|numpy)|print\()/.test(s)) return 'python'
  if (/(^|\n)(?:\s*(?:interface|type|enum)\s+\w+\s*[={]|.*:\s*(?:number|string|boolean)\s*[;=])/.test(s))
    return 'typescript'
  if (/(^|\n)\s*(?:const |let |var |function |export |console\.log\()/.test(s)) return 'javascript'
  if (/^\s*(?:select |with |create table|insert into)/i.test(s)) return 'sql'
  if (/^\s*(?:<!doctype|<(?:body|html|div)\b)/i.test(s)) return 'html'
  if (/^\s*(?:#include|using namespace)/m.test(s)) return 'cpp'
  if (/^\s*(?:fn main|use std::)/m.test(s)) return 'rust'
  if (/^#!.*sh|^\s*(?:npm|pip|git|curl|uv) /m.test(s)) return 'bash'
  return 'text'
}
export function codeSuffix(lang) {
  return (
    {
      javascript: 'js',
      typescript: 'ts',
      python: 'py',
      ruby: 'rb',
      bash: 'sh',
      shell: 'sh',
      powershell: 'ps1',
      cpp: 'cpp',
      csharp: 'cs',
      c: 'c',
      java: 'java',
      kotlin: 'kt',
      go: 'go',
      rust: 'rs',
      swift: 'swift',
      html: 'html',
      xml: 'xml',
      css: 'css',
      scss: 'scss',
      json: 'json',
      yaml: 'yaml',
      markdown: 'md',
      latex: 'tex',
      sql: 'sql',
      r: 'r',
      php: 'php',
      tsx: 'tsx',
      jsx: 'jsx',
      vue: 'vue',
      lua: 'lua',
      dart: 'dart',
      dockerfile: 'dockerfile',
      toml: 'toml',
      matlab: 'm',
      scala: 'scala',
    }[lang] || 'txt'
  )
}
export const MATH_TAGS = new Set(
  'math semantics annotation mrow mi mn mo mspace ms mtext mfrac mroot msqrt mstyle merror mpadded mphantom mfenced menclose msub msup msubsup munder mover munderover mmultiscripts mprescripts none mtable mtr mtd mlabeledtr maligngroup malignmark maction'.split(
    ' ',
  ),
)
const mathAttrs = new Set(
  'display mathvariant mathsize stretchy symmetric fence separator largeop movablelimits accent accentunder columnalign rowalign columnspacing rowspacing linethickness notation encoding scriptlevel lspace rspace width height depth minsize maxsize bevelled'.split(
    ' ',
  ),
)
export function mathMarkup(node) {
  if (node.nodeType === 3) return esc(node.data)
  const name = node.localName
  if (!MATH_TAGS.has(name)) return ''
  const attrs = [...node.attributes]
    .filter((a) => mathAttrs.has(a.name) && a.value.length < 150 && !/url\s*\(/i.test(a.value))
    .map((a) => ' ' + a.name + '="' + esc(a.value) + '"')
    .join('')
  return (
    '<' +
    name +
    (name === 'math' ? ' xmlns="http://www.w3.org/1998/Math/MathML"' : '') +
    attrs +
    '>' +
    [...node.childNodes].map(mathMarkup).join('') +
    '</' +
    name +
    '>'
  )
}
export function imageData(s) {
  return /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(s || '') ? s : ''
}
export const allowedToken =
  /(?:^| )(?:hljs-|token )?(keyword|function|built_in|title|number|string|attr|tag|comment|operator|literal|selector-tag|variable|property|type|punctuation|class-name)(?: |$)/
export const tokenClass = (cls) => String(cls || '').match(allowedToken)?.[1]
export const richTags = new Set(
  'p div article h1 h2 h3 h4 h5 h6 strong b em i s del sup sub u pre code blockquote ul ol li hr br a img table thead tbody tfoot tr th td caption span kbd mark details summary figure figcaption'.split(
    ' ',
  ),
)
// Strict allow-list used a second time at the export boundary, including for imported backups.
export function safeRich(html, { includeLinks = true, includeImages = true, includeCode = true } = {}) {
  const template = document.createElement('template')
  template.innerHTML = String(html || '')
  const render = (node) => {
    if (node.nodeType === 3) return esc(node.data)
    if (node.nodeType !== 1) return ''
    const tag = node.localName
    if (tag === 'math') return mathMarkup(node)
    if (!richTags.has(tag)) return ''
    if (tag === 'br' || tag === 'hr') return '<' + tag + '>'
    if (tag === 'pre' && !includeCode) return ''
    if (tag === 'img') {
      if (!includeImages) return ''
      const url = node.getAttribute('src') || node.getAttribute('data-gu-src')
      const img = imageData(url)
      const alt = esc(node.getAttribute('alt') || '图片')
      if (img) return '<img alt="' + alt + '" src="' + img + '">'
      const link = httpURL(url)
      return link && includeLinks
        ? '<a data-missing-image="1" href="' +
            esc(link) +
            '" rel="noreferrer noopener">[' +
            alt +
            ' · 原图链接]</a>'
        : '<span data-missing-image="1">[' + alt + ' · 图片未嵌入]</span>'
    }
    const body = [...node.childNodes].map(render).join('')
    if (tag === 'a') {
      const link = httpURL(node.getAttribute('href'))
      return includeLinks && link
        ? '<a href="' + esc(link) + '" rel="noreferrer noopener">' + body + '</a>'
        : body
    }
    let attrs = ''
    if (['td', 'th'].includes(tag)) {
      for (const k of ['rowspan', 'colspan'])
        if (/^[1-9]\d{0,2}$/.test(node.getAttribute(k))) attrs += ' ' + k + '="' + node.getAttribute(k) + '"'
      if (/^(center|left|right)$/.test(node.getAttribute('align')))
        attrs += ' align="' + node.getAttribute('align') + '"'
    }
    if (tag === 'ol' && /^\d{1,5}$/.test(node.getAttribute('start')))
      attrs += ' start="' + node.getAttribute('start') + '"'
    const cls = node.getAttribute('class') || ''
    if (/^(?:language-[\w#+.-]{1,40}|formula(?: block)?|token [\w-]{1,30}|code-line)$/.test(cls))
      attrs += ' class="' + esc(cls) + '"'
    if (node.hasAttribute('data-tex') && tag === 'span')
      attrs += ' data-tex="' + esc(node.getAttribute('data-tex')) + '"'
    return '<' + tag + attrs + '>' + body + '</' + tag + '>'
  }
  return [...template.content.childNodes].map(render).join('')
}
