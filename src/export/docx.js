import { zip } from '../shared/binary.js'
import { esc, httpURL } from '../shared/util.js'
import { imageData } from '../shared/format.js'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const P = 'http://schemas.openxmlformats.org/package/2006/relationships'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const safe = (v) =>
  esc(String(v ?? '').replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, ''))
function mathRun(s) {
  return '<m:r><m:t xml:space="preserve">' + safe(s) + '</m:t></m:r>'
}
function mathNode(n) {
  if (n.nodeType === 3) return n.data.trim() ? mathRun(n.data) : ''
  const tag = n.localName,
    kids = [...n.children]
  if (tag === 'annotation' || tag === 'annotation-xml') return ''
  const expression = () => [...n.childNodes].map(mathNode).join('')
  const arg = (key, i) => '<m:' + key + '>' + (kids[i] ? mathNode(kids[i]) : '') + '</m:' + key + '>'
  const both = (key, name1, name2) => '<m:' + key + '>' + arg(name1, 0) + arg(name2, 1) + '</m:' + key + '>'
  switch (tag) {
    case 'mi':
    case 'mo':
    case 'mn':
    case 'mtext':
    case 'ms':
      return mathRun(n.textContent)
    case 'mspace':
      return mathRun(' ')
    case 'mfrac':
      return both('f', 'num', 'den')
    case 'msup':
      return both('sSup', 'e', 'sup')
    case 'msub':
      return both('sSub', 'e', 'sub')
    case 'msubsup':
      return '<m:sSubSup>' + arg('e', 0) + arg('sub', 1) + arg('sup', 2) + '</m:sSubSup>'
    case 'msqrt':
      return '<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>' + expression() + '</m:e></m:rad>'
    case 'mroot':
      return '<m:rad>' + arg('deg', 1) + arg('e', 0) + '</m:rad>'
    case 'mover':
      return both('limUpp', 'e', 'lim')
    case 'munder':
      return both('limLow', 'e', 'lim')
    case 'munderover':
      return '<m:limUpp><m:e>' + both('limLow', 'e', 'lim') + '</m:e>' + arg('lim', 2) + '</m:limUpp>'
    case 'mtable': {
      const ncols = Math.max(1, ...kids.map((r) => r.children.length))
      return (
        '<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="' +
        ncols +
        '"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs></m:mPr>' +
        kids
          .map(
            (row) =>
              '<m:mr>' + [...row.children].map((c) => '<m:e>' + mathNode(c) + '</m:e>').join('') + '</m:mr>',
          )
          .join('') +
        '</m:m>'
      )
    }
    default:
      return expression()
  }
}
function run(content, props = '') {
  if (!content) return ''
  const value = safe(content)
    .replace(/\t/g, '</w:t><w:tab/><w:t xml:space="preserve">')
    .replace(/\r\n?|\n/g, '</w:t><w:br/><w:t xml:space="preserve">')
  return (
    '<w:r>' +
    (props ? '<w:rPr>' + props + '</w:rPr>' : '') +
    '<w:t xml:space="preserve">' +
    value +
    '</w:t></w:r>'
  )
}
function paragraph(body, style = '', props = '') {
  return (
    '<w:p><w:pPr>' + (style ? '<w:pStyle w:val="' + style + '"/>' : '') + props + '</w:pPr>' + body + '</w:p>'
  )
}
const codeFont = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Microsoft YaHei"/>'
const styleMap = {
  strong: '<w:b/>',
  b: '<w:b/>',
  i: '<w:i/>',
  em: '<w:i/>',
  u: '<w:u w:val="single"/>',
  s: '<w:strike/>',
  del: '<w:strike/>',
  code: codeFont + '<w:color w:val="703F68"/><w:sz w:val="19"/>',
  sup: '<w:vertAlign w:val="superscript"/>',
  sub: '<w:vertAlign w:val="subscript"/>',
}
function styles() {
  const para = (key, name, r, p = '') =>
    '<w:style w:type="paragraph" w:styleId="' +
    key +
    '"><w:name w:val="' +
    name +
    '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr>' +
    p +
    '</w:pPr><w:rPr>' +
    r +
    '</w:rPr></w:style>'
  return (
    xml +
    '<w:styles xmlns:w="' +
    W +
    '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/><w:color w:val="1E2926"/><w:sz w:val="22"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:pPr><w:widowControl/><w:spacing w:after="130" w:line="345" w:lineRule="auto"/></w:pPr></w:style>' +
    para(
      'Title',
      'Title',
      '<w:b/><w:sz w:val="38"/>',
      '<w:keepNext/><w:spacing w:before="160" w:after="210"/>',
    ) +
    [1, 2, 3, 4, 5, 6]
      .map((n, i) =>
        para(
          'Heading' + n,
          'heading ' + n,
          '<w:b/><w:sz w:val="' + [32, 29, 26, 24, 23, 22][i] + '"/>',
          '<w:keepNext/><w:keepLines/><w:spacing w:before="190" w:after="90"/><w:outlineLvl w:val="' +
            i +
            '"/>',
        ),
      )
      .join('') +
    para(
      'Role',
      'Speaker',
      '<w:b/><w:color w:val="136655"/><w:sz w:val="24"/>',
      '<w:keepNext/><w:spacing w:before="260" w:after="90"/>',
    ) +
    para('Info', 'Information', '<w:color w:val="65726F"/><w:sz w:val="18"/>') +
    para(
      'Code',
      'Code',
      codeFont + '<w:color w:val="273735"/><w:sz w:val="18"/>',
      '<w:shd w:fill="F2F5F4"/><w:wordWrap w:val="0"/><w:spacing w:after="10" w:line="260" w:lineRule="auto"/><w:ind w:left="140" w:right="140"/>',
    ) +
    para(
      'Quote',
      'Quote',
      '<w:color w:val="465C55"/>',
      '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="70A697"/></w:pBdr><w:ind w:left="360"/>',
    ) +
    '</w:styles>'
  )
}
function rels(entries) {
  return (
    xml +
    '<Relationships xmlns="' +
    P +
    '">' +
    entries
      .map(
        ([id, type, target, external]) =>
          '<Relationship Id="' +
          id +
          '" Type="' +
          R +
          '/' +
          type +
          '" Target="' +
          safe(target) +
          '"' +
          (external ? ' TargetMode="External"' : '') +
          '/>',
      )
      .join('') +
    '</Relationships>'
  )
}
function bytesOf(src) {
  const bin = atob(src.slice(src.indexOf(',') + 1))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}
async function embedImage(node, env) {
  const value = imageData(node.getAttribute('src'))
  if (!value) return
  let ext = value.slice(11, value.indexOf(';')),
    bytes = bytesOf(value)
  let bitmap
  try {
    bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/' + ext }))
    if (ext === 'webp') {
      const c = document.createElement('canvas')
      c.width = bitmap.width
      c.height = bitmap.height
      c.getContext('2d').drawImage(bitmap, 0, 0)
      bytes = bytesOf(c.toDataURL('image/png'))
      ext = 'png'
    }
    const index = env.pictures.size + 1
    const path = 'media/image' + index + '.' + ext
    const relation = env.add('image', path)
    env.files.push(['word/' + path, bytes])
    const scale = Math.min(1, 560 / bitmap.width, 760 / bitmap.height)
    const cx = Math.round(bitmap.width * 9525 * scale),
      cy = Math.round(bitmap.height * 9525 * scale)
    const desc = safe(node.alt || '图片')
    env.pictures.set(
      node,
      '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' +
        cx +
        '" cy="' +
        cy +
        '"/><wp:docPr id="' +
        index +
        '" name="Image ' +
        index +
        '" descr="' +
        desc +
        '"/>' +
        '<a:graphic><a:graphicData uri="' +
        PIC +
        '"><pic:pic><pic:nvPicPr><pic:cNvPr id="' +
        index +
        '" name="' +
        desc +
        '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' +
        relation +
        '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' +
        cx +
        '" cy="' +
        cy +
        '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>',
    )
  } catch {
    env.unavailable++
  } finally {
    bitmap?.close()
  }
}
function inline(n, env, props = '') {
  if (n.nodeType === 3) return run(n.data, props)
  if (n.nodeType !== 1) return ''
  const tag = n.localName
  if (tag === 'br') return '<w:r><w:br/></w:r>'
  if (tag === 'img') return env.pictures.get(n) || run('[' + (n.alt || '未能嵌入的图片') + ']')
  if (tag === 'math') return '<m:oMath>' + mathNode(n) + '</m:oMath>'
  if (tag === 'a') {
    const target = httpURL(n.getAttribute('href'))
    if (target) {
      const relationship = env.add('hyperlink', target, true)
      return (
        '<w:hyperlink r:id="' +
        relationship +
        '">' +
        run(n.textContent, props + '<w:color w:val="146A8D"/><w:u w:val="single"/>') +
        '</w:hyperlink>'
      )
    }
  }
  return [...n.childNodes].map((c) => inline(c, env, props + (styleMap[tag] || ''))).join('')
}
function table(node, env) {
  const rows = [...node.rows]
  if (!rows.length) return ''
  const cols = Math.min(
    64,
    Math.max(1, ...rows.map((r) => [...r.cells].reduce((total, c) => total + c.colSpan, 0))),
  )
  const width = Math.floor(9180 / cols)
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => '<w:' + side + ' w:val="single" w:sz="4" w:color="CBD7D3"/>')
    .join('')
  const merge = new Map()
  const tableRows = rows
    .map((r) => {
      const header = r.parentElement.localName === 'thead' || [...r.cells].every((c) => c.localName === 'th')
      let index = 0
      const cells = []
      const emit = (body, span, extra = '') => {
        cells.push(
          '<w:tc><w:tcPr><w:tcW w:w="' +
            width * span +
            '" w:type="dxa"/>' +
            (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') +
            extra +
            (header ? '<w:shd w:fill="E6F0ED"/>' : '') +
            '</w:tcPr>' +
            body +
            '</w:tc>',
        )
        index += span
      }
      const continueSpans = () => {
        while (merge.has(index)) {
          const item = merge.get(index)
          if (--item.left < 1) merge.delete(index)
          emit('<w:p/>', item.span, '<w:vMerge w:val="continue"/>')
        }
      }
      for (const c of r.cells) {
        continueSpans()
        const span = Math.max(1, Math.min(c.colSpan, cols))
        const align = c.getAttribute('align')
        const merged = c.rowSpan > 1
        if (merged) merge.set(index, { left: c.rowSpan - 1, span })
        const body = [...c.childNodes].map((child) => inline(child, env, header ? '<w:b/>' : '')).join('')
        emit(
          paragraph(body, '', align ? '<w:jc w:val="' + align + '"/>' : ''),
          span,
          merged ? '<w:vMerge w:val="restart"/>' : '',
        )
      }
      continueSpans()
      return '<w:tr><w:trPr>' + (header ? '<w:tblHeader/>' : '') + '</w:trPr>' + cells.join('') + '</w:tr>'
    })
    .join('')
  return (
    '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' +
    borders +
    '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="65" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="65" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    '<w:tblGrid>' +
    new Array(cols).fill('<w:gridCol w:w="' + width + '"/>').join('') +
    '</w:tblGrid>' +
    tableRows +
    '</w:tbl><w:p/>'
  )
}
function blocks(parent, env, level = 0, style = '') {
  let output = '',
    current = ''
  const flush = () => {
    if (current) {
      output += paragraph(current, style)
      current = ''
    }
  }
  for (const n of parent.childNodes) {
    if (n.nodeType === 3 && !n.data.trim() && !current) continue
    const tag = n.localName
    if (tag === 'pre') {
      flush()
      output += n.textContent
        .split('\n')
        .map((s) => paragraph(run(s || ' '), 'Code'))
        .join('')
    } else if (tag === 'table') {
      flush()
      output += table(n, env)
    } else if (tag === 'blockquote') {
      flush()
      output += blocks(n, env, level, 'Quote')
    } else if (tag === 'ol' || tag === 'ul') {
      flush()
      let index = Number(n.getAttribute('start')) || 1
      for (const li of n.children) {
        const bullet = tag === 'ol' ? String(index++) + '. ' : '• '
        const body = [...li.childNodes]
          .filter((x) => !['ol', 'ul'].includes(x.localName))
          .map((x) => inline(x, env))
          .join('')
        output += paragraph(
          run(bullet) + body,
          style,
          '<w:ind w:left="' + (level + 1) * 380 + '" w:hanging="240"/>',
        )
        for (const sub of li.children)
          if (['ul', 'ol'].includes(sub.localName)) {
            const wrapper = document.createDocumentFragment()
            wrapper.append(sub.cloneNode(true))
            output += blocks(wrapper, env, level + 1, style)
          }
      }
    } else if (/^h[1-6]$/.test(tag)) {
      flush()
      output += paragraph(inline(n, env), 'Heading' + tag[1])
    } else if (tag === 'hr') {
      flush()
      output += paragraph('', '', '<w:pBdr><w:bottom w:val="single" w:sz="4" w:color="CAD2D0"/></w:pBdr>')
    } else if (['p', 'div', 'figure', 'figcaption', 'article', 'summary', 'details'].includes(tag)) {
      flush()
      output += blocks(n, env, level, style)
    } else if (tag === 'span' && n.classList.contains('block')) {
      flush()
      output += paragraph(inline(n, env), '', '<w:jc w:val="center"/>')
    } else current += inline(n, env)
  }
  flush()
  return output
}
export async function makeDocx(chats) {
  const relations = [['rId1', 'styles', 'styles.xml']]
  const env = {
    pictures: new Map(),
    files: [],
    unavailable: 0,
    add(type, target, external = false) {
      const name = 'rId' + (relations.length + 1)
      relations.push([name, type, target, external])
      return name
    },
  }
  const parts = []
  for (const [i, c] of chats.entries()) {
    parts.push(paragraph(run(c.title), 'Title', i ? '<w:pageBreakBefore/>' : ''))
    if (c.meta) parts.push(paragraph(run(c.meta), 'Info'))
    for (const m of c.messages) {
      parts.push(paragraph(run(m.byline), 'Role'))
      const template = document.createElement('template')
      template.innerHTML = m.html
      for (const img of template.content.querySelectorAll('img')) await embedImage(img, env)
      parts.push(blocks(template.content, env) || paragraph(run(m.md)))
    }
  }
  const documentXML =
    xml +
    '<w:document xmlns:w="' +
    W +
    '" xmlns:m="' +
    M +
    '" xmlns:r="' +
    R +
    '" xmlns:wp="' +
    WP +
    '" xmlns:a="' +
    A +
    '" xmlns:pic="' +
    PIC +
    '"><w:body>' +
    parts.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1360" w:bottom="1300" w:left="1360" w:header="680" w:footer="680" w:gutter="0"/></w:sectPr></w:body></w:document>'
  const types =
    xml +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    ['png', 'jpeg', 'gif']
      .map((k) => '<Default Extension="' + k + '" ContentType="image/' + k + '"/>')
      .join('') +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'
  return {
    bytes: zip([
      ['[Content_Types].xml', types],
      ['_rels/.rels', rels([['rId1', 'officeDocument', 'word/document.xml']])],
      ['word/document.xml', documentXML],
      ['word/styles.xml', styles()],
      ['word/_rels/document.xml.rels', rels(relations)],
      ...env.files,
    ]),
    failed: env.unavailable,
  }
}
