import { S, one, all, messageTime } from './adapter.js'
import { highlightedHTML } from '../shared/syntax.js'
import { clean, esc, httpURL, unique } from '../shared/util.js'
import {
  mathMarkup,
  tokenClass,
  guessLanguage,
  fence,
  inlineCode,
  separated,
  markdownTable,
  imageData,
  richTags,
} from '../shared/format.js'

const triple = (md = '', html = '', plain = md) => ({ md, html, plain })
const combine = (parts, sep = '') =>
  triple(
    parts.map((x) => x.md).join(sep),
    parts.map((x) => x.html).join(''),
    parts.map((x) => x.plain).join(sep),
  )
const inlineNames = { b: '**', strong: '**', i: '*', em: '*', del: '~~', s: '~~' }
const blockNames = new Set([
  'div',
  'p',
  'section',
  'article',
  'main',
  'aside',
  'figure',
  'figcaption',
  'details',
  'summary',
  'response-element',
  'message-content',
  'structured-content-container',
])
const asBlock = (md, html, plain) => triple('\n\n' + md.trim() + '\n\n', html, '\n' + plain.trim() + '\n')
const normalized = (s) => s.replace(/\u200b/g, '').replace(/\u00a0/g, ' ')
export function mathInfo(n) {
  if (!n) return null
  const math =
    n.closest('[data-math],[data-latex],.math-block,.math-inline,.katex-display,mjx-container') ||
    n.closest('.katex,math') ||
    n
  const ml = math.matches('math') ? math : one('math', math)
  const ann = one('annotation[encoding="application/x-tex"],annotation[encoding="application/x-latex"]', math)
  const raw =
    math.getAttribute('data-math') ||
    math.getAttribute('data-latex') ||
    ann?.textContent ||
    one('[data-latex]', math)?.getAttribute('data-latex') ||
    ''
  const tex = raw.trim()
  const block =
    math.matches('.math-block,.katex-display,[display=block],[display=true]') ||
    ml?.getAttribute('display') === 'block' ||
    !!one('.katex-display', math)
  const markdown = !tex ? '' : block ? '$$\n' + tex + '\n$$' : '$' + tex + '$'
  return { tex, block, markdown, mathml: ml ? mathMarkup(ml) : '', node: math }
}
export function readCode(n) {
  const block = n.closest('code-block,[data-test-id="code-block"]') || n.closest('pre') || n
  const pre = block.matches('pre') ? block : one('pre', block) || block
  const c = one('code', pre) || pre
  const lang =
    c.dataset.language ||
    pre.dataset.language ||
    block.dataset.language ||
    [...c.classList, ...pre.classList].find((x) => /^lang(uage)?-/.test(x)) ||
    one('.code-block-decoration > span,.code-language,.language-name,[data-test-id=code-language]', block)
      ?.textContent
  const code = c.querySelector('br') ? sourceText(c) : c.textContent
  return { code, lang: guessLanguage(lang, code), pre, block, c }
}
function sourceText(n) {
  if (n.nodeType === 3) return n.data
  if (n.nodeType !== 1 || n.hasAttribute('data-gu-ui')) return ''
  if (n.localName === 'br') return '\n'
  return [...n.childNodes].map(sourceText).join('')
}
function codeMarkup(element) {
  if (element.nodeType === 3) return esc(element.data)
  if (element.nodeType !== 1 || element.hasAttribute('data-gu-ui')) return ''
  if (element.localName === 'br') return '\n'
  const cls = tokenClass(element.getAttribute('class'))
  const inner = [...element.childNodes].map(codeMarkup).join('')
  return cls ? '<span class="token ' + cls + '">' + inner + '</span>' : inner
}
function supportsImage(el, inlineImages) {
  let src = el.getAttribute('src') || el.currentSrc || ''
  if (imageData(src)) return src
  if (inlineImages && el.complete && el.naturalWidth > 0 && el.naturalWidth * el.naturalHeight <= 12000000) {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = el.naturalWidth
      canvas.height = el.naturalHeight
      canvas.getContext('2d').drawImage(el, 0, 0)
      src = canvas.toDataURL('image/png')
      canvas.width = canvas.height = 1
      if (imageData(src)) return src
    } catch {
      /* Cross-origin pixels remain unavailable. The source link is preserved below. */
    }
  }
  return httpURL(src, location.href)
}
function makeRenderer({ inlineImages = false } = {}) {
  const kinds = new Set()
  const plainCode = []
  // Preserve whitespace inside source code while normalising the surrounding prose.
  const plainMarker = (source) => '\u0000gu-code-' + (plainCode.push(source) - 1) + '\u0000'
  const expandPlain = (text) => text.replace(/\u0000gu-code-(\d+)\u0000/g, (s, i) => plainCode[i] ?? s)
  let imageCount = 0
  const many = (n, ctx) => combine([...n.childNodes].map((x) => render(x, ctx)))
  function tableData(table) {
    const matrix = [],
      markup = [],
      align = [],
      html = []
    const rows = [...table.rows]
    let cellCount = 0
    for (const [i, row] of rows.entries()) {
      matrix[i] ??= []
      markup[i] ??= []
      const cells = []
      let c = 0
      for (const cell of row.cells) {
        while (matrix[i][c] !== undefined) c++
        const value = many(cell, { cell: true })
        const plain = expandPlain(value.plain.trim().replace(/\n{2,}/g, '\n'))
        const md = value.md.trim().replace(/\n{2,}/g, '\n')
        const a = cell.getAttribute('align') || cell.style.textAlign
        if (/^(left|right|center)$/.test(a)) align[c] = a
        const colSpan = Math.min(500, cell.colSpan)
        const rowSpan = Math.min(rows.length - i, cell.rowSpan || rows.length - i)
        cellCount += colSpan * rowSpan
        if (cellCount > 500000) throw Error('表格过大，请分段复制')
        for (let y = 0; y < rowSpan; y++)
          for (let x = 0; x < colSpan; x++) {
            matrix[i + y] ??= []
            markup[i + y] ??= []
            matrix[i + y][c + x] = x || y ? '' : plain
            markup[i + y][c + x] = x || y ? '' : md
          }
        const t = cell.localName
        const attr =
          (colSpan > 1 ? ' colspan="' + colSpan + '"' : '') +
          (rowSpan > 1 ? ' rowspan="' + rowSpan + '"' : '') +
          (align[c] ? ' align="' + align[c] + '"' : '')
        cells.push('<' + t + attr + '>' + value.html + '</' + t + '>')
        c += colSpan
      }
      html.push({
        part: ['thead', 'tfoot'].includes(row.parentElement?.localName)
          ? row.parentElement.localName
          : 'tbody',
        html: '<tr>' + cells.join('') + '</tr>',
      })
    }
    const caption = table.caption ? many(table.caption, {}) : null
    const body = ['thead', 'tbody', 'tfoot']
      .map((part) => {
        const list = html.filter((r) => r.part === part)
        return list.length ? '<' + part + '>' + list.map((r) => r.html).join('') + '</' + part + '>' : ''
      })
      .join('')
    return {
      matrix,
      md: markdownTable(markup, align),
      html: '<table>' + (caption ? '<caption>' + caption.html + '</caption>' : '') + body + '</table>',
    }
  }
  function render(n, ctx = {}) {
    if (n.nodeType === 3) {
      const value = normalized(n.data).replace(/[ \t\r\n]+/g, ' ')
      return triple(value, esc(value), value)
    }
    if (n.nodeType === 11) return many(n, ctx)
    if (n.nodeType !== 1 || n.matches(S.ignore) || n.matches(S.sub)) return triple()
    const tag = n.localName
    if (tag === 'br') return triple('\n', '<br>', '\n')
    if (tag === 'hr') return asBlock('---', '<hr>', '—')
    if (n.matches(S.math)) {
      const info = mathInfo(n)
      kinds.add('math')
      const content = info.markdown || info.mathml || clean(n.textContent, 5000)
      const html =
        '<span class="formula' +
        (info.block ? ' block' : '') +
        '" data-tex="' +
        esc(info.tex) +
        '">' +
        (info.mathml || esc(content)) +
        '</span>'
      return info.block
        ? asBlock(content, html, info.tex || content)
        : triple(content, html, info.tex || content)
    }
    if (tag === 'pre' || (tag === 'code-block' && one('pre', n))) {
      const { lang, code, c } = readCode(n)
      kinds.add('code')
      const markup = c.childElementCount ? codeMarkup(c) : highlightedHTML(code, lang)
      return asBlock(
        fence(code, lang === 'text' ? '' : lang),
        '<pre><code class="language-' + esc(lang) + '">' + markup + '</code></pre>',
        plainMarker(code),
      )
    }
    if (tag === 'code' || tag === 'kbd') {
      const s = n.textContent
      return triple(inlineCode(s), '<' + tag + '>' + esc(s) + '</' + tag + '>', s)
    }
    if (tag === 'table') {
      kinds.add('table')
      const t = tableData(n)
      return asBlock(t.md, t.html, separated(t.matrix, '\t', false))
    }
    if (tag === 'img') {
      if (n.matches('[aria-hidden=true],.avatar') || n.closest('button,mat-icon')) return triple()
      const alt = clean(n.alt, 250) || '图片'
      const src = supportsImage(n, inlineImages)
      imageCount++
      kinds.add('image')
      const embedded = src.startsWith('data:')
      const md = src
        ? '![' + alt.replace(/[[\]]/g, '') + '](' + src.replace(/\(/g, '%28').replace(/\)/g, '%29') + ')'
        : '[' + alt + ']'
      return triple(
        md,
        '<img ' + (embedded ? 'src' : 'data-gu-src') + '="' + esc(src) + '" alt="' + esc(alt) + '">',
        '[' + alt + ']',
      )
    }
    if (tag === 'ul' || tag === 'ol') {
      const start = Number(n.getAttribute('start')) || 1
      const items = [...n.children].filter((c) => c.localName === 'li')
      const parts = items.map((li, i) => {
        const p = many(li, { ...ctx, list: true })
        const bullet = tag === 'ol' ? (li.hasAttribute('value') ? li.value : i + start) + '. ' : '- '
        const indent = ' '.repeat(bullet.length)
        const md =
          bullet +
          p.md
            .trim()
            .replace(/\n{3,}/g, '\n\n')
            .replace(/\n/g, '\n' + indent)
        return triple(md, '<li>' + p.html + '</li>', bullet + p.plain.trim())
      })
      const both = combine(parts, '\n')
      const html =
        '<' +
        tag +
        (tag === 'ol' && start !== 1 ? ' start="' + start + '"' : '') +
        '>' +
        both.html +
        '</' +
        tag +
        '>'
      return ctx.list
        ? triple('\n' + both.md + '\n', html, '\n' + both.plain + '\n')
        : asBlock(both.md, html, both.plain)
    }
    const p = many(n, ctx)
    if (!p.html && !p.md) return p
    const wrap = (k) => '<' + k + '>' + p.html + '</' + k + '>'
    if (tag === 'a') {
      const href = httpURL(n.getAttribute('href') || '', location.href)
      if (!href || !n.hasAttribute('href')) return p
      kinds.add('link')
      return triple(
        '[' +
          (p.md.trim() || href).replace(/[[\]]/g, '\\$&') +
          '](' +
          href.replace(/\(/g, '%28').replace(/\)/g, '%29') +
          ')',
        '<a href="' + esc(href) + '" rel="noreferrer noopener">' + (p.html || esc(href)) + '</a>',
        p.plain,
      )
    }
    if (tag === 'blockquote') {
      kinds.add('quote')
      return asBlock(
        p.md
          .trim()
          .replace(/\n{3,}/g, '\n\n')
          .split('\n')
          .map((line) => '> ' + line)
          .join('\n'),
        wrap(tag),
        p.plain,
      )
    }
    if (/^h[1-6]$/.test(tag)) return asBlock('#'.repeat(+tag[1]) + ' ' + p.md.trim(), wrap(tag), p.plain)
    if (inlineNames[tag]) {
      const sign = inlineNames[tag]
      return triple(sign + p.md.trim() + sign, wrap(tag), p.plain)
    }
    if (['sup', 'sub', 'u', 'mark'].includes(tag)) return triple(wrap(tag), wrap(tag), p.plain)
    if (blockNames.has(tag)) {
      if (n.matches('.query-text-line'))
        return triple(p.md.trimEnd() + '\n', wrap('p'), p.plain.trimEnd() + '\n')
      const html = richTags.has(tag) && tag !== 'div' ? wrap(tag) : p.html
      if (n.matches('.query-text,.markdown,.markdown-main-panel') || (ctx.cell && tag === 'div'))
        return triple(p.md, html, p.plain)
      return asBlock(p.md, html, p.plain)
    }
    return p
  }
  return {
    render,
    tableData,
    expandPlain,
    kinds,
    get imageCount() {
      return imageCount
    },
  }
}
function tidy(value) {
  const fenced = [],
    marker = '\u0000gu-block-'
  return value
    .replace(
      /^([^\S\r\n]*)(\x60{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm,
      (x) => marker + (fenced.push(x) - 1) + '\0',
    )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(/\u0000gu-block-(\d+)\0/g, (m, i) => fenced[i] ?? m)
}
export function captureFragment(fragment, options = {}) {
  const r = makeRenderer(options)
  const x = r.render(fragment)
  return {
    md: tidy(x.md),
    plain: r.expandPlain(x.plain.replace(/\n{3,}/g, '\n\n').trim()),
    html: x.html,
    kinds: [...r.kinds],
    imageCount: r.imageCount,
  }
}
export function captureMessage(row, options = {}) {
  const { body, node } = row
  const out = captureFragment(body, options)
  const original =
    body.getAttribute('data-markdown') ||
    node.getAttribute('data-raw-markdown') ||
    body.getAttribute('data-raw-markdown')
  if (original?.trim()) out.md = original
  const attachments = unique(
    all(S.attach, node).map((n) => {
      if (n.matches('img')) return '图片'
      const ext = (n.dataset.fileName || n.textContent || '').trim().match(/\.([a-z0-9]{1,8})$/i)?.[1]
      return ext?.toLowerCase() || '文件'
    }),
  )
  const model = clean(
    node.dataset.modelName ||
      one('[data-test-id="response-model"],[data-message-model]', node)?.textContent ||
      row.observedModel,
    100,
  )
  return {
    ...out,
    role: row.role,
    mid: row.mid,
    time: messageTime(row),
    model,
    attachments,
    source: original ? 'original' : 'reconstructed',
  }
}
export function tableFormat(table, format) {
  const { matrix, md, html } = makeRenderer().tableData(table)
  const tsv = separated(matrix, '\t')
  if (format === 'md') return { text: md }
  if (format === 'html') return { text: html }
  if (format === 'csv') return { text: separated(matrix) }
  if (format === 'tsv') return { text: tsv }
  return {
    text: tsv,
    html: html
      .replaceAll('<table>', '<table style="border-collapse:collapse" border="1">')
      .replace(
        /<(td|th)([^>]*)>/g,
        '<$1$2 style="border:1px solid #ccd3d1;padding:6px 10px;vertical-align:top">',
      ),
  }
}
export async function copy({ text, html }) {
  if (!text && !html) throw Error('没有可复制的内容')
  if (html) {
    if (!globalThis.ClipboardItem || !navigator.clipboard?.write)
      throw Error('此页面不支持富文本剪贴板，请选择 Markdown')
    const data = {
      'text/plain': new Blob([text || ''], { type: 'text/plain' }),
      'text/html': new Blob([html], { type: 'text/html' }),
    }
    await navigator.clipboard.write([new ClipboardItem(data)])
  } else await navigator.clipboard.writeText(text)
}
export function mathFormat(info, mode) {
  if (mode === 'mathml') {
    if (!info.mathml) throw Error('这条公式没有可用的 MathML')
    return { text: info.mathml }
  }
  if (mode === 'rich') {
    if (!info.mathml) throw Error('缺少 MathML，无法提供富文本公式')
    return { text: info.tex || info.mathml, html: info.mathml }
  }
  if (!info.tex) throw Error('没有可读取的 LaTeX 源码，可尝试 MathML')
  return { text: mode === 'markdown' ? info.markdown : info.tex }
}
