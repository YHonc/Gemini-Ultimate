import { actions } from '../shared/config.js'
import { btn, el, ib, coords, sheet } from '../shared/ui.js'
import { applyTemplate } from '../shared/util.js'
import { insertText, hostNode, S } from './adapter.js'

const suggest = {
  ask: '我想继续了解这段内容：',
  explain: '请用直观的语言解释这段内容，并指出关键前提。',
  translate: '请翻译下面的内容。外文译成简体中文，中文译成英文，保留原文格式和专业术语。',
  summarize: '请用三个要点总结下面的内容。',
  rewrite: '请把这段话改写得更清楚、自然，保持原意。',
  example: '请为下面的观点举一个具体、完整的例子。',
  analyze: '请深入分析这段内容的推理、边界条件和可能的反例。',
  new: '请基于下面的引用回答我的问题：',
}
const glyphs = {
  ask: 'quote',
  copy: 'copy',
  markdown: 'code',
  explain: 'book',
  translate: 'translate',
  summarize: 'outline',
  rewrite: 'pen',
  example: 'spark',
  analyze: 'layers',
  star: 'bookmark',
  quote: 'quote',
  new: 'plus',
}
export function menu(ctx, rect, items, { hold = false, prefer = 'below', after } = {}) {
  ctx.closeMenu?.()
  const box = el('div', { class: 'gu-menu', role: 'menu', 'aria-label': '可用操作' })
  const controller = new AbortController()
  const close = () => {
    controller.abort()
    box.remove()
    if (ctx.closeMenu === close) ctx.closeMenu = null
    after?.()
  }
  ctx.closeMenu = close
  for (const entry of items) {
    if (!entry) continue
    if (entry === '-') {
      box.append(el('div', 'rule'))
      continue
    }
    const [name, icon, fn, active, disabled] = entry
    const b = btn(
      name,
      () => {
        close()
        ctx.task(fn)
      },
      { icon: active ? 'check' : icon, cls: active ? 'chosen' : '', disabled, attrs: { role: 'menuitem' } },
    )
    box.append(b)
  }
  const options = { capture: true, signal: controller.signal }
  const outside = (e) => {
    if (!e.composedPath().includes(ctx.node)) close()
  }
  document.addEventListener('pointerdown', outside, options)
  ctx.rootUI.addEventListener(
    'pointerdown',
    (e) => {
      if (!box.contains(e.target)) close()
    },
    options,
  )
  if (hold) box.addEventListener('mousedown', (e) => e.preventDefault(), options)
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        close()
      }
      if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
        const buttons = [...box.querySelectorAll('button:not([disabled])')]
        const from = buttons.indexOf(ctx.rootUI.activeElement)
        if (buttons.length) {
          e.preventDefault()
          buttons[(from + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus()
        }
      }
    },
    options,
  )
  document.addEventListener(
    'scroll',
    (e) => {
      if (e.target !== box) close()
    },
    { ...options, passive: true },
  )
  window.addEventListener('resize', close, { ...options, passive: true })
  ctx.rootUI.append(box)
  coords(box, rect, prefer)
  if (!hold) box.querySelector('button:not([disabled])')?.focus({ preventScroll: true })
  return close
}
export function mountSelection(ctx, life) {
  const bar = el('div', { class: 'gu-selection', role: 'toolbar', 'aria-label': '划词操作', hidden: true })
  ctx.rootUI.append(bar)
  let current,
    opening = false,
    dragging = false
  const custom = new Map(ctx.opts.selectionCustom.map((i) => [i.id, i]))
  const ids = ctx.opts.selectionOrder.filter((k) => ctx.opts.features.bookmarks || k !== 'star')
  let merge = ctx.opts.page.mergeActions
  const replaced = new Set()
  const nativeButton = 'button,[role=button],gem-button,ask-gemini-button'
  const restore = () => {
    for (const n of replaced) n.removeAttribute('data-gu-native-selection')
    replaced.clear()
  }
  const conceal = (n) => {
    if (
      n.closest(
        '[data-gu-ui],input-area-v2,.input-area-container,input-container,.markdown,pre,code,nav,header,dialog,[role=dialog],[contenteditable=true]',
      )
    )
      return
    if (
      [n.getAttribute('aria-label'), n.title, n.textContent].some((s) =>
        /^(?:问问|询问|問問|詢問|Ask)\s*Gemini$/i.test(s?.trim()),
      )
    ) {
      const root =
        n.closest('ask-gemini-button,ask-about-selection,selection-action-button,text-selection-toolbar') || n
      if (root.querySelectorAll('button').length > 1) return
      root.setAttribute('data-gu-native-selection', '')
      replaced.add(root)
    }
  }
  const watchNative = new MutationObserver((changes) => {
    if (bar.hidden || !merge) return
    for (const change of changes) {
      const n = hostNode(change.target)?.closest(nativeButton)
      if (n) conceal(n)
      for (const added of change.addedNodes)
        if (added.nodeType === 1 && !added.hasAttribute('data-gu-ui')) {
          if (added.matches(nativeButton)) conceal(added)
          for (const child of added.querySelectorAll(nativeButton)) conceal(child)
        }
    }
  })
  life.use(sheet(document, '[data-gu-native-selection]{display:none!important}'))
  function replaceSelection() {
    if (!merge || !ids.some((k) => k === 'ask' || k === 'quote')) return
    for (const n of document.querySelectorAll(nativeButton)) conceal(n)
    watchNative.observe(document.body, { subtree: true, childList: true, characterData: true })
  }
  function close() {
    watchNative.disconnect()
    restore()
    bar.hidden = true
    current = null
    if (opening) ctx.closeMenu?.()
    opening = false
  }
  async function act(key, data) {
    if (!data) return
    const { range, row } = data
    let value = data.value
    // The browser may return both the accessibility tree and the visual glyphs
    // of a formula. Quote a single complete expression, even on a partial drag.
    const start = hostNode(range.startContainer)?.closest(S.math)
    const end = hostNode(range.endContainer)?.closest(S.math)
    if (start || end || hostNode(range.commonAncestorContainer)?.querySelector(S.math)) {
      const epoch = ctx.routeVersion,
        owner = ctx.owner
      const lib = await ctx.capture()
      if (!life.active || owner !== ctx.owner || epoch !== ctx.routeVersion || !row.node.isConnected) return
      const first = start && lib.mathInfo(start)?.node
      const last = end && lib.mathInfo(end)?.node
      if (first && row.body.contains(first)) range.setStartBefore(first)
      if (last && row.body.contains(last)) range.setEndAfter(last)
      const fragment = range.cloneContents()
      if (fragment.querySelector(S.math)) {
        const clean = lib.captureFragment(fragment)
        value = clean.md || clean.plain || data.value
      }
    }
    const quoted = value
      .split(/\r?\n/)
      .map((x) => '> ' + x)
      .join('\n')
    if (key === 'copy' || key === 'markdown') {
      const lib = await ctx.capture()
      const result = key === 'copy' ? value : lib.captureFragment(range.cloneContents()).md || value
      await lib.copy({ text: result })
      ctx.toast(key === 'copy' ? '已复制选中文本' : '已复制 Markdown')
    } else if (key === 'star') await ctx.bookmark(row, value)
    else {
      const template = custom.get(key)
      const prompt = template
        ? applyTemplate(template.body, {
            text: value,
            selection: value,
            quote: quoted,
            选中内容: value,
            選中內容: value,
            引用: quoted,
          }) +
          (/\{\{\s*(?:text|selection|quote|选中内容|選中內容|引用)\s*\}\}/.test(template.body)
            ? ''
            : '\n\n' + quoted)
        : (key === 'quote' ? '' : suggest[key] + '\n\n') + quoted + '\n\n'
      if (key === 'new') {
        await ctx.call('new', { prompt })
        ctx.toast('已打开新对话，内容尚未发送')
      } else {
        insertText(prompt)
        ctx.toast('已插入输入框')
      }
    }
    close()
  }
  function show(keyboard = false) {
    if (!keyboard && (ctx.opts.selectionTrigger === 'key' || dragging)) return
    if (!ids.length || opening) return
    const selection = getSelection()
    if (!selection?.rangeCount || selection.isCollapsed) return close()
    const range = selection.getRangeAt(0).cloneRange()
    const start = hostNode(range.startContainer),
      end = hostNode(range.endContainer)
    const row = ctx.rowFor(start)
    if (
      !row ||
      row.role !== 'assistant' ||
      !row.body.contains(end) ||
      start?.closest('[contenteditable=true],input,textarea,[data-gu-ui],button')
    )
      return close()
    const value = selection.toString().trim()
    if (!value) return close()
    const rect = range.getBoundingClientRect()
    if (rect.bottom < 0 || rect.top > innerHeight || rect.width < 1) return close()
    current = { row, range, value }
    const count = innerWidth < 540 ? 2 : 4
    const label = (k) => actions[k] || custom.get(k)?.name
    bar.replaceChildren(
      ...ids.slice(0, count).map((k, i) =>
        btn(label(k), () => ctx.task(() => act(k, current)), {
          icon: glyphs[k] || 'spark',
          cls: i ? '' : 'first',
          size: 15,
        }),
      ),
    )
    if (ids.length > count)
      bar.append(
        ib('more', '更多划词操作', (e) => {
          const data = current
          const rect = e.currentTarget.getBoundingClientRect()
          opening = true
          menu(
            ctx,
            rect,
            ids.slice(count).map((k) => [label(k), glyphs[k] || 'spark', () => act(k, data)]),
            {
              hold: true,
              after: () => {
                opening = false
              },
            },
          )
        }),
      )
    bar.append(el('span', 'gu-divider'), ib('close', '收起划词菜单', close))
    bar.hidden = false
    replaceSelection()
    coords(bar, rect, 'below', 11)
    if (keyboard) bar.querySelector('button')?.focus({ preventScroll: true })
  }
  const later = life.debounce(() => show(), 105)
  ctx.toggleSelection = () => (bar.hidden ? show(true) : close())
  life.on(bar, 'mousedown', (e) => e.preventDefault())
  life.on(
    document,
    'pointerdown',
    (e) => {
      if (e.composedPath().includes(ctx.node)) return
      if (e.button === 0) dragging = true
      close()
    },
    { capture: true, passive: true },
  )
  life.on(
    window,
    'pointerup',
    (e) => {
      dragging = false
      if (!e.composedPath().includes(ctx.node)) later()
    },
    { passive: true },
  )
  life.on(window, 'pointercancel', () => {
    dragging = false
    close()
  })
  life.on(document, 'selectionchange', () => {
    if (dragging || opening) return
    if (getSelection()?.isCollapsed) {
      close()
      return
    }
    later()
  })
  life.on(document, 'scroll', close, { capture: true, passive: true })
  life.on(window, 'resize', close, { passive: true })
  life.on(
    window,
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !bar.hidden) {
        close()
        e.stopPropagation()
      }
    },
    { capture: true },
  )
  ctx.listen(life, 'route', close)
  ctx.listen(life, 'pagePreview', (page) => {
    merge = page.mergeActions
    close()
  })
  ctx.listen(life, 'privacy', close)
  life.use(() => {
    close()
    bar.remove()
    ctx.toggleSelection = null
  })
}
