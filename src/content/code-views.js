import { sheet } from '../shared/ui.js'
import { guessLanguage } from '../shared/format.js'
import { lex } from '../shared/syntax.js'
import { one, all } from './adapter.js'
import { themeVars } from './theme.js'

export function observeCode(ctx, life, onNumbers) {
  const colorsEnabled = ctx.opts.reader.highlight && globalThis.Highlight && CSS.highlights
  if (!colorsEnabled && !ctx.opts.reader.numbers) return
  const buckets = new Map(),
    active = new Map(),
    nearby = new Set(),
    watching = new Set(),
    formatted = new WeakSet()
  let release,
    work,
    seen = new WeakMap()
  function clear(pre) {
    for (const [type, range] of active.get(pre) || []) buckets.get(type)?.delete(range)
    active.delete(pre)
  }
  function style() {
    if (!colorsEnabled) return
    const vars = themeVars(ctx.opts.look, ctx.dark)
    const dark =
      ctx.opts.look.codeTheme === 'night' ||
      ctx.opts.look.codeTheme === 'forest' ||
      (ctx.opts.look.codeTheme === 'auto' && ctx.dark)
    const palette = {
      keyword: vars.syntax,
      string: dark ? '#a2d8b0' : '#16765a',
      number: dark ? '#ffb377' : '#9b4c10',
      function: dark ? '#87c4fb' : '#245d9a',
      comment: dark ? '#a5b0b5' : '#667774',
    }
    release?.()
    release = sheet(
      document,
      Object.entries(palette)
        .map(([name, color]) => 'pre code::highlight(gu-code-' + name + '){color:' + color + '}')
        .join(''),
    )
  }
  function highlight(pre) {
    clear(pre)
    if (!colorsEnabled || document.hidden) return
    const c = one('code', pre),
      node = c?.firstChild
    if (!node || node.nodeType !== 3 || node.nextSibling || node.length > 60000 || active.size >= 10) return
    const language =
      c.dataset.language ||
      pre.dataset.language ||
      [...c.classList, ...pre.classList].find((x) => /^lang(uage)?-/.test(x)) ||
      one('.code-block-decoration > span,.code-language', pre.closest('code-block'))?.textContent
    const lang = guessLanguage(language, node.data)
    const list = lex(node.data, lang, 450)
    if (!list.length) return
    const local = []
    for (const token of list) {
      let group = buckets.get(token.type)
      if (!group) {
        group = new Highlight()
        CSS.highlights.set('gu-code-' + token.type, group)
        buckets.set(token.type, group)
      }
      const r = new StaticRange({
        startContainer: node,
        endContainer: node,
        startOffset: token.start,
        endOffset: token.end,
      })
      group.add(r)
      local.push([token.type, r])
    }
    active.set(pre, local)
  }
  function paintNearby() {
    if (document.hidden || ctx.scrolling) return
    for (const pre of active.keys()) if (!nearby.has(pre)) clear(pre)
    for (const pre of nearby) {
      if (!pre.isConnected) continue
      if (ctx.opts.reader.numbers && !formatted.has(pre)) {
        formatted.add(pre)
        life.run(onNumbers, pre)
      }
      if (!active.has(pre)) life.run(highlight, pre)
    }
  }
  ctx.listen(life, 'scrollRest', paintNearby)
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const pre = entry.target
        if (entry.isIntersecting && pre.isConnected) nearby.add(pre)
        else nearby.delete(pre)
      }
      paintNearby()
    },
    { rootMargin: '160px 0px' },
  )
  function sync() {
    if (document.hidden) return
    for (const pre of watching)
      if (!pre.isConnected) {
        io.unobserve(pre)
        watching.delete(pre)
        nearby.delete(pre)
        clear(pre)
      }
    for (const row of ctx.rows) {
      if (
        row.role !== 'assistant' ||
        row.rev === seen.get(row.node) ||
        (ctx.streaming && row === ctx.rows.at(-1))
      )
        continue
      seen.set(row.node, row.rev)
      for (const pre of all('pre', row.body)) {
        const c = one('code', pre)
        if (!c || (!ctx.opts.reader.numbers && (c.childElementCount || c.textContent.length > 60000)))
          continue
        if (watching.has(pre)) {
          if (active.has(pre)) {
            clear(pre)
            if (!ctx.scrolling && nearby.has(pre)) highlight(pre)
          }
          continue
        }
        if (watching.size >= 1500) continue
        watching.add(pre)
        io.observe(pre)
      }
    }
  }
  const schedule = () => {
    work?.()
    work = life.idle(sync, 850)
  }
  function reset() {
    work?.()
    io.disconnect()
    watching.clear()
    nearby.clear()
    for (const pre of active.keys()) clear(pre)
    for (const [type, bucket] of buckets) {
      const key = 'gu-code-' + type
      if (CSS.highlights?.get(key) === bucket) CSS.highlights.delete(key)
      bucket.clear()
    }
    buckets.clear()
    seen = new WeakMap()
  }
  ctx.listen(life, 'rows', schedule)
  ctx.listen(life, 'settled', schedule)
  ctx.listen(life, 'route', reset)
  ctx.listen(life, 'privacy', reset)
  ctx.listen(life, 'theme', style)
  life.on(document, 'visibilitychange', () => {
    if (document.hidden) reset()
    else schedule()
  })
  life.use(() => {
    release?.()
    reset()
  })
  style()
  schedule()
}
