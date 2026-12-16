import { el, btn, sheet, modal } from '../shared/ui.js'
import { download, fileName, clean, stamp } from '../shared/util.js'
import { codeSuffix, richTags, MATH_TAGS } from '../shared/format.js'
import { S, one, all, hostNode, insertText, messageTime, editing } from './adapter.js'
import { menu } from './selection.js'
import { observeCode } from './code-views.js'

const rules =
  '[data-gu-duplicate-copy]{visibility:hidden!important;pointer-events:none!important}' +
  '[data-gu-active-tools]+gu-turn-info[data-shifted]{visibility:hidden!important;pointer-events:none!important}' +
  ':is(' +
  S.user +
  '):has(' +
  S.editPrompt +
  ') [data-gu-duplicate-copy]{visibility:visible!important}' +
  '[data-gu-folded]{max-height:156px!important;overflow:auto!important;scrollbar-width:thin;mask-image:linear-gradient(to bottom,black 86%,#0006)}' +
  'pre[data-gu-code-fold]{max-height:6.5em!important;overflow:auto!important}' +
  'pre[data-gu-wrap],pre[data-gu-wrap] code,pre[data-gu-wrap] code *{white-space:pre-wrap!important;overflow-wrap:anywhere!important;word-break:break-word!important}' +
  'pre[data-gu-nowrap],pre[data-gu-nowrap] code{white-space:pre!important;overflow-wrap:normal!important}' +
  'pre[data-gu-lines]{position:relative!important;display:flex!important;align-items:flex-start;gap:14px}' +
  'pre[data-gu-lines]>code{flex:1 0 auto;min-width:0}pre[data-gu-lines][data-gu-wrap]>code{flex:1 1 auto}' +
  'gu-code-lines{display:block!important;flex:none;user-select:none;pointer-events:none;white-space:pre!important;text-align:right;opacity:.48;border-right:1px solid #8886;padding-right:11px}' +
  '[data-gu-math-copy] :is([data-math],.math-block,.math-inline,.katex,math,[data-latex]){cursor:copy}' +
  '[data-gu-math-copy] :is(.math-block,.math-inline,[data-math]):hover{background-color:color-mix(in srgb,currentColor 6%,transparent);border-radius:5px}' +
  '@media print{[data-gu-folded],pre[data-gu-code-fold]{max-height:none!important;overflow:visible!important;mask:none!important}gu-code-lines{display:none!important}}'
function readerClone(n) {
  if (n.nodeType === 3) return document.createTextNode(n.data)
  if (n.nodeType !== 1 || n.matches(S.ignore)) return null
  if (n.matches('[data-math],.math-inline,.math-block,.katex-display,.katex')) {
    const m = n.querySelector('math')
    return m ? readerClone(m) : el('code', '', n.getAttribute('data-math') || n.textContent)
  }
  const tag = n.localName
  if (tag === 'img') {
    const src = n.currentSrc || n.src
    return /^data:image\/(?:png|jpe?g|gif|webp);|^blob:/.test(src)
      ? el('img', { src, alt: n.alt || '图片' })
      : el('span', 'muted', n.alt || '图片见原消息')
  }
  const copy = MATH_TAGS.has(tag)
    ? document.createElementNS('http://www.w3.org/1998/Math/MathML', tag)
    : richTags.has(tag)
      ? el(tag)
      : document.createDocumentFragment()
  if (tag === 'a' && /^https?:/.test(n.href)) {
    copy.href = n.href
    copy.target = '_blank'
    copy.rel = 'noopener noreferrer'
  }
  if (['td', 'th'].includes(tag)) {
    copy.colSpan = n.colSpan
    copy.rowSpan = n.rowSpan
  }
  if (MATH_TAGS.has(tag))
    for (const a of n.attributes)
      if (['display', 'encoding', 'mathvariant', 'stretchy', 'columnalign'].includes(a.name))
        copy.setAttribute(a.name, a.value)
  for (const child of n.childNodes) {
    const next = readerClone(child)
    if (next) copy.append(next)
  }
  return copy
}
function readingView(ctx, row) {
  const content = el('article', 'gu-prose')
  const copy = readerClone(row.body)
  if (copy) content.append(copy)
  modal(
    ctx.rootUI,
    row.role === 'user' ? '提问 · 专注阅读' : '回答 · 专注阅读',
    content,
    null,
    null,
    'gu-reader',
  )
}
export function mountTools(ctx, life) {
  const f = ctx.opts.features
  const toolbar = el('div', { class: 'gu-tools', role: 'toolbar', 'aria-label': '消息工具', hidden: true })
  ctx.rootUI.append(toolbar)
  const touched = new Set(),
    manual = new WeakSet()
  let over = null,
    overRow = null,
    overType = '',
    hideTimer,
    posFrame
  let replacement,
    edit,
    footer,
    merge = ctx.opts.page.mergeActions
  const restoreNative = () => {
    replacement?.removeAttribute('data-gu-duplicate-copy')
    overRow?.node.removeAttribute('data-gu-active-tools')
    replacement = edit = footer = null
  }
  function integrate(row, kind, target) {
    if (!merge || (kind === 'message' && !f.copy) || kind === 'table') return
    const user = row.role === 'user'
    const root =
      kind === 'code' ? target.closest('code-block,.code-block,[data-test-id="code-block"]') : row.node
    if (!root) return
    const buttons = all('button,[role=button]', root).filter(
      (n) =>
        !n.closest('[data-gu-ui],.markdown a,pre,code,[contenteditable=true]') &&
        (kind === 'code' || !n.closest('code-block,.markdown,table,model-thoughts,thinking-process')),
    )
    const match = (n, pattern) =>
      [n.getAttribute('aria-label'), n.title, n.textContent].some((label) => pattern.test(label?.trim()))
    const copy = buttons.find((n) =>
      kind === 'code'
        ? match(n, /^(?:复制代码|複製程式碼|Copy code)$/i)
        : match(
            n,
            /^(?:复制提示(?:词)?|複製提示(?:詞)?|复制回答|複製回覆|复制|複製|Copy(?: prompt| response| answer)?)$/i,
          ),
    )
    if (user) {
      edit = buttons.find(
        (n) =>
          match(n, /^(?:修改(?:提示词)?|编辑(?:提示词)?|編輯(?:提示)?|Edit(?: prompt| query)?)$/i) ||
          n.matches('[data-test-id*="edit-query"],[data-test-id*="edit-button"]') ||
          one('[data-mat-icon-name="edit"],[fonticon="edit"]', n),
      )
      row.node.setAttribute('data-gu-active-tools', '')
    } else if (kind === 'message') footer = one(S.action, row.node)
    if (copy) {
      copy.setAttribute('data-gu-duplicate-copy', '')
      replacement = copy
    }
  }
  life.use(
    sheet(
      document,
      rules +
        (f.code && ctx.opts.reader.wrap
          ? 'body :is(message-content,model-response,[data-message-author-role=assistant]) pre:not([data-gu-nowrap]),body :is(message-content,model-response,[data-message-author-role=assistant]) pre:not([data-gu-nowrap]) code{white-space:pre-wrap!important;overflow-wrap:anywhere!important}'
          : ''),
    ),
  )
  if (f.math) document.documentElement.setAttribute('data-gu-math-copy', '')
  function clear(n) {
    for (const name of [
      'data-gu-folded',
      'data-gu-wrap',
      'data-gu-nowrap',
      'data-gu-code-fold',
      'data-gu-lines',
    ])
      n.removeAttribute(name)
    one(':scope > gu-code-lines', n)?.remove()
  }
  function cleanup() {
    hide()
    for (const n of touched) clear(n)
    touched.clear()
  }
  function hide() {
    restoreNative()
    hideTimer?.()
    posFrame?.()
    toolbar.hidden = true
    over = overRow = null
    overType = ''
  }
  function afterLeave() {
    hideTimer?.()
    hideTimer = life.later(hide, 380)
  }
  function position() {
    posFrame = null
    if (!over?.isConnected || !overRow?.node.isConnected || editing(overRow)) return hide()
    const r = over.getBoundingClientRect(),
      w = toolbar.offsetWidth,
      h = toolbar.offsetHeight
    if (r.bottom < 12 || r.top > innerHeight || r.width < 40) return hide()
    const drop = overType !== 'message'
    let top = drop
      ? Math.max(10, Math.min(r.bottom - h - 3, r.top - h - 3))
      : r.top < 0
        ? Math.max(10, Math.min(r.bottom - h, 70))
        : Math.max(8, r.top - h - 4)
    let left = r.right - w
    // Keep Edit native. Join its row only when the toolbar fits beside it.
    const e =
      edit?.getBoundingClientRect() || (overRow.role === 'user' ? replacement?.getBoundingClientRect() : null)
    if (!drop && e?.width && e.left - w > 8 && e.top > r.top && e.bottom < innerHeight - 8) {
      top = e.top + (e.height - h) / 2
      left = e.left - w - 4
    } else if (!drop && overRow.role === 'assistant') {
      const known =
        footer ||
        one('button[aria-label="显示更多选项"],button[aria-label="Show more options"]', overRow.node)
          ?.parentElement
      const buttons = known ? all('button,[role=button]', known) : []
      const actions = buttons.map((n) => n.getBoundingClientRect()).filter((a) => a.width > 5 && a.height > 5)
      const end = actions.sort((a, b) => b.right - a.right)[0]
      if (
        end &&
        end.right + w + 14 < Math.min(innerWidth, r.right + 12) &&
        end.top > 10 &&
        end.bottom < innerHeight - 8 &&
        end.top >= r.top + 10
      ) {
        left = end.right + 9
        top = end.top + (end.height - h) / 2
      }
    }
    const panel =
      ctx.panelVisible && ctx.rootUI.querySelector('.gu-panel:not([hidden])')?.getBoundingClientRect()
    const edge = panel?.left > innerWidth / 3 ? panel.left - 9 : innerWidth - 12
    const bottom = ctx.editor?.closest(S.inputWrap)?.getBoundingClientRect().top
    const limit = bottom > innerHeight * 0.56 && bottom < innerHeight ? bottom - 9 : innerHeight - 10
    if (r.top > limit) return hide()
    toolbar.style.top = Math.round(Math.max(6, Math.min(limit - h, top))) + 'px'
    toolbar.style.left = Math.round(Math.max(7, Math.min(edge - w, left))) + 'px'
  }
  function action(label, icon, fn, active = false, full = false) {
    return btn(
      label,
      (e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        ctx.task(() => fn(rect))
      },
      { icon, cls: active ? 'chosen' : '', only: !full, size: 16 },
    )
  }
  function fold(row) {
    const n = row.body
    n.toggleAttribute('data-gu-folded')
    n.scrollTop = 0
    manual.add(n)
    touched.add(n)
    if (n.getBoundingClientRect().bottom < 0) n.scrollIntoView({ block: 'start' })
    if (overRow === row) show(row, 'message', n, true)
  }
  function numbers(pre, on) {
    const c = one('code', pre)
    if (!c) {
      if (on) ctx.toast('此代码块缺少可分离的代码节点', 'error')
      return
    }
    const old = one(':scope > gu-code-lines', pre)
    if (old) old.remove()
    pre.toggleAttribute('data-gu-lines', on)
    touched.add(pre)
    if (!on) return
    const count = c.textContent.replace(/\n$/, '').split('\n').length
    if (count > 30000) {
      pre.removeAttribute('data-gu-lines')
      throw Error('超长代码块请先下载查看行号')
    }
    const item = el('gu-code-lines', { 'data-gu-ui': '', 'aria-hidden': 'true' })
    const computed = getComputedStyle(c)
    for (const key of ['fontSize', 'fontFamily', 'lineHeight', 'fontWeight', 'paddingTop', 'marginTop'])
      item.style[key] = computed[key]
    const shadow = item.attachShadow({ mode: 'closed' })
    shadow.append(document.createTextNode(Array.from({ length: count }, (_, i) => i + 1).join('\n')))
    pre.prepend(item)
    if (pre.hasAttribute('data-gu-wrap') || ctx.opts.reader.wrap)
      ctx.toast('行号按源代码计算，已切换为不换行')
    pre.removeAttribute('data-gu-wrap')
    pre.setAttribute('data-gu-nowrap', '')
  }
  async function copyMessage(row, mode) {
    const lib = await ctx.capture()
    const m = lib.captureMessage(row, { inlineImages: mode === 'rich' })
    if (mode === 'rich') await lib.copy({ html: m.html, text: m.plain })
    else await lib.copy({ text: mode === 'text' ? m.plain : m.md })
    ctx.toast(
      mode === 'rich'
        ? '已写入 HTML 和纯文本'
        : mode === 'text'
          ? '已复制文本'
          : m.source === 'original'
            ? '已复制原始 Markdown'
            : '已复制重建的 Markdown',
    )
  }
  function renderMessage(row) {
    const folded = row.body.hasAttribute('data-gu-folded')
    const time = f.reading && ctx.opts.reader.showTime && messageTime(row)
    const more = [
      f.copy && ['复制纯文本', 'copy', () => copyMessage(row, 'text')],
      f.copy && ['复制富文本', 'form', () => copyMessage(row, 'rich')],
      f.selection && [
        '引用到输入框',
        'quote',
        async () => {
          const value = (await ctx.capture()).captureMessage(row).md
          insertText(
            value
              .split('\n')
              .map((s) => '> ' + s)
              .join('\n') + '\n\n',
          )
        },
      ],
      f.reading && ['专注阅读', 'expand', () => readingView(ctx, row)],
    ].filter(Boolean)
    return [
      time &&
        el(
          'time',
          { datetime: new Date(time).toISOString(), title: new Date(time).toLocaleString() },
          stamp(time),
        ),
      f.copy && action('复制 Markdown', 'copy', () => copyMessage(row, 'md')),
      f.bookmarks && action('收藏消息', 'bookmark', () => ctx.bookmark(row)),
      f.reading && action(folded ? '展开消息' : '折叠消息', folded ? 'down' : 'up', () => fold(row), folded),
      f.export && action('导出消息', 'download', () => ctx.exportJob('one', { row })),
      more.length && action('更多消息操作', 'more', (rect) => menu(ctx, rect, more)),
    ].filter(Boolean)
  }
  function renderCode(row, pre) {
    const wrapped =
      pre.hasAttribute('data-gu-wrap') || (ctx.opts.reader.wrap && !pre.hasAttribute('data-gu-nowrap'))
    const folded = pre.hasAttribute('data-gu-code-fold')
    const refresh = () => show(row, 'code', pre, true)
    const lang =
      (one('code', pre)?.className || '').match(/language-([\w#+-]+)/i)?.[1] ||
      clean(one('.code-block-decoration > span,.code-language', pre.closest('code-block'))?.textContent, 20)
    return [
      lang && el('span', 'lang', lang),
      action(
        '复制代码',
        'copy',
        async () => {
          const lib = await ctx.capture()
          await lib.copy({ text: lib.readCode(pre).code })
          ctx.toast('已复制代码')
        },
        false,
        true,
      ),
      action(
        '自动换行',
        'wrap',
        () => {
          pre.toggleAttribute('data-gu-wrap', !wrapped)
          pre.toggleAttribute('data-gu-nowrap', wrapped)
          if (!wrapped && pre.hasAttribute('data-gu-lines')) numbers(pre, false)
          touched.add(pre)
          refresh()
        },
        wrapped,
      ),
      action(
        '显示行号',
        'outline',
        () => {
          numbers(pre, !pre.hasAttribute('data-gu-lines'))
          refresh()
        },
        pre.hasAttribute('data-gu-lines'),
      ),
      action(
        folded ? '展开代码' : '折叠代码',
        folded ? 'down' : 'up',
        () => {
          pre.toggleAttribute('data-gu-code-fold')
          touched.add(pre)
          refresh()
        },
        folded,
      ),
      action('下载代码文件', 'download', async () => {
        const { lang, code } = (await ctx.capture()).readCode(pre)
        const n = all('pre', row.body).indexOf(pre) + 1
        download(
          fileName(ctx.title) + '-' + (row.n + 1) + '-' + n + '.' + codeSuffix(lang),
          code,
          'text/plain;charset=utf-8',
        )
      }),
    ].filter(Boolean)
  }
  function renderTable(table) {
    async function copyAs(type) {
      const lib = await ctx.capture(),
        data = lib.tableFormat(table, type)
      await lib.copy(data)
      ctx.toast(type === 'rich' ? '已复制表格富文本和 TSV' : '已复制 ' + type.toUpperCase())
    }
    return [
      action('复制表格', 'table', () => copyAs('rich'), false, true),
      action('选择表格格式', 'down', (rect) =>
        menu(ctx, rect, [
          ['Markdown', 'code', () => copyAs('md')],
          ['HTML 源码', 'form', () => copyAs('html')],
          ['CSV', 'table', () => copyAs('csv')],
          ['TSV · Excel / Sheets', 'table', () => copyAs('tsv')],
          ['富文本表格', 'copy', () => copyAs('rich')],
          '-',
          [
            '下载 CSV',
            'download',
            async () =>
              download(
                fileName(ctx.title) + '.csv',
                '\ufeff' + (await ctx.capture()).tableFormat(table, 'csv').text,
                'text/csv;charset=utf-8',
              ),
          ],
          [
            '下载 TSV',
            'download',
            async () =>
              download(
                fileName(ctx.title) + '.tsv',
                '\ufeff' + (await ctx.capture()).tableFormat(table, 'tsv').text,
                'text/tab-separated-values;charset=utf-8',
              ),
          ],
        ]),
      ),
    ]
  }
  function show(row, type, target, force = false) {
    if (!target || editing(row)) return hide()
    hideTimer?.()
    if (over === target && overType === type && !force) return
    restoreNative()
    over = target
    overRow = row
    overType = type
    const items =
      type === 'code' ? renderCode(row, target) : type === 'table' ? renderTable(target) : renderMessage(row)
    if (!items.length) {
      hide()
      return
    }
    toolbar.replaceChildren(...items)
    toolbar.hidden = false
    integrate(row, type, target)
    position()
  }
  function point(e) {
    if (e.composedPath().includes(ctx.node)) {
      hideTimer?.()
      return
    }
    const n = hostNode(e.target)
    if (!n || n.closest('[data-gu-ui]')) return afterLeave()
    const row = ctx.rowFor(n)
    if (row && editing(row)) return hide()
    if (row && row === overRow && overType === 'message' && row.node.contains(n) && !row.body.contains(n)) {
      hideTimer?.()
      return
    }
    if (!row || !row.body.contains(n) || !getSelection()?.isCollapsed) return afterLeave()
    const code = f.code && n.closest('pre')
    const table = f.tables && n.closest('table')
    if (ctx.scrolling && e.type !== 'focusin') return hide()
    if (code) show(row, 'code', code)
    else if (table) show(row, 'table', table)
    else show(row, 'message', row.body)
  }
  async function formula(n, mode) {
    const lib = await ctx.capture(),
      info = lib.mathInfo(n)
    const data = lib.mathFormat(info, mode)
    await lib.copy(data)
    ctx.toast(
      '已复制 ' +
        { rich: 'MathML 富文本', latex: 'LaTeX', markdown: 'Markdown 公式', mathml: 'MathML' }[mode],
    )
  }
  function mathClick(e) {
    if (
      !e.isTrusted ||
      e.shiftKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.defaultPrevented ||
      !getSelection()?.isCollapsed
    )
      return
    const n = hostNode(e.target)?.closest(S.math)
    if (!n || !ctx.rowFor(n) || n.closest('a,button,[contenteditable=true],pre,code')) return
    if (e.type === 'contextmenu') {
      e.preventDefault()
      hide()
      menu(ctx, { top: e.clientY, bottom: e.clientY, left: e.clientX, width: 1 }, [
        ['复制 LaTeX', 'sigma', () => formula(n, 'latex')],
        ['Markdown 公式', 'code', () => formula(n, 'markdown')],
        ['MathML 源码', 'form', () => formula(n, 'mathml')],
        ['富文本公式 · MathML', 'copy', () => formula(n, 'rich')],
      ])
    } else ctx.task(() => formula(n, ctx.opts.mathMode))
  }
  function automatic() {
    for (const n of touched)
      if (!n.isConnected) {
        clear(n)
        touched.delete(n)
      }
    if (!ctx.opts.reader.collapse) return
    for (const r of ctx.rows) {
      if (r.role !== 'assistant' || (r === ctx.rows.at(-1) && ctx.streaming)) continue
      if (
        f.reading &&
        ctx.opts.reader.collapse &&
        !manual.has(r.body) &&
        r.body.textContent.length >= ctx.opts.reader.collapse
      ) {
        touched.add(r.body)
        r.body.toggleAttribute('data-gu-folded', true)
      }
    }
  }
  ctx.fold = fold
  if (f.code)
    observeCode(ctx, life, (pre) => {
      if (!touched.has(pre)) numbers(pre, true)
    })
  ctx.readerView = (row) => readingView(ctx, row)
  ctx.showMessageTools = (row) => show(row, 'message', row.body)
  life.on(document, 'pointerover', point, { passive: true })
  life.on(document, 'focusin', point)
  life.on(
    document,
    'scroll',
    () => {
      if (!over || posFrame) return
      posFrame = life.frame(position)
    },
    { capture: true, passive: true },
  )
  life.on(document, 'selectionchange', () => {
    if (!getSelection()?.isCollapsed) hide()
  })
  life.on(toolbar, 'pointerenter', () => hideTimer?.())
  life.on(toolbar, 'pointerleave', afterLeave)
  life.on(toolbar, 'focusout', (e) => {
    if (!toolbar.contains(e.relatedTarget)) afterLeave()
  })
  life.on(window, 'blur', hide)
  if (f.math) {
    life.on(document, 'click', mathClick, { capture: true })
    life.on(document, 'contextmenu', mathClick, { capture: true })
  }
  ctx.listen(life, 'route', cleanup)
  ctx.listen(life, 'privacy', cleanup)
  ctx.listen(life, 'pagePreview', (page) => {
    merge = page.mergeActions
    hide()
  })
  ctx.listen(life, 'editing', hide)
  life.on(
    document,
    'click',
    (e) => {
      const row = ctx.rowFor(e.target)
      if (row?.role === 'user' && e.target.closest?.('button,[role=button]')) hide()
    },
    { capture: true },
  )
  ctx.listen(life, 'rows', automatic)
  automatic()
  life.use(() => {
    cleanup()
    toolbar.remove()
    document.documentElement.removeAttribute('data-gu-math-copy')
    ctx.fold = null
    ctx.readerView = null
    ctx.showMessageTools = null
  })
}
