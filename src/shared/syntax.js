// A small lexical fallback for plain, single-text-node code. Native highlighting always wins.
import { esc } from './util.js'
const common =
  'if else return import from as class export async await yield break continue switch case do for while function const var let true false null try catch finally throw new this default in out of typeof instanceof static public private protected extends implements interface enum type super void int float double long char string boolean auto using namespace include struct match def None True False elif lambda with is not and or pass raise print self for except finally global nonlocal assert del fn mut use pub mod trait impl package func go range defer select where group join like inner left right outer update insert values into order by having limit create table view index unique primary key distinct null union all set alter drop exists count max min sum begin end then when'
const keywords = new Set(common.toLowerCase().split(' '))
const supported = new Set([
  'javascript',
  'typescript',
  'jsx',
  'tsx',
  'python',
  'ruby',
  'go',
  'rust',
  'java',
  'kotlin',
  'php',
  'c',
  'cpp',
  'csharp',
  'swift',
  'sql',
  'bash',
  'shell',
  'powershell',
  'yaml',
  'json',
  'css',
  'html',
  'r',
  'dart',
])
const identifiers =
  /\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|\x60(?:\\.|[^\x60\\])*\x60|\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b|[$_a-zA-Z][\w$]*/g
export function lex(code, lang, limit = 900) {
  if (!supported.has(lang) || code.length > 60000) return []
  const list = []
  const hash = ['python', 'ruby', 'r', 'bash', 'shell', 'yaml', 'powershell'].includes(lang)
  const slash = !hash && !['sql', 'json'].includes(lang)
  const tokens = new RegExp(identifiers.source, 'g')
  let result
  while ((result = tokens.exec(code)) && list.length < limit) {
    const [s] = result
    let type
    if (s.startsWith('//') || s.startsWith('/*') || s.startsWith('--') || s[0] === '#') {
      if (s.startsWith('--') ? lang === 'sql' : s[0] === '#' ? hash : slash) type = 'comment'
      else {
        tokens.lastIndex = result.index + (s.startsWith('--') ? 2 : 1)
        continue
      }
    } else if (/['"\x60]/.test(s[0])) type = 'string'
    else if (/^\d/.test(s)) type = 'number'
    else if (keywords.has(s.toLowerCase())) type = 'keyword'
    else if (code[tokens.lastIndex] === '(') type = 'function'
    if (type) list.push({ start: result.index, end: tokens.lastIndex, type })
  }
  return list
}
export function highlightedHTML(code, lang) {
  const out = []
  let i = 0
  for (const t of lex(code, lang, 2400)) {
    out.push(
      esc(code.slice(i, t.start)),
      '<span class="token ',
      t.type,
      '">',
      esc(code.slice(t.start, t.end)),
      '</span>',
    )
    i = t.end
  }
  out.push(esc(code.slice(i)))
  return out.join('')
}
