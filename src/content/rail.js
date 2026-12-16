import { el, ib, btn, icon, host, sheet } from '../shared/ui.js'
import { S, one } from './adapter.js'
import { syncHost } from './theme.js'
import { widgets, requires } from '../shared/config.js'
import { railIcons } from '../shared/display.js'
import base from '../shared/base.css'

const styles =
  ':host{display:block;flex:0 0 auto;min-width:0;min-height:0;height:auto;padding:3px 10px 7px;color:var(--gu-ink);font:13px var(--gu-font);container-type:inline-size}' +
  'section{display:flex;flex-direction:column;border-bottom:1px solid var(--gu-rule);padding:4px 0 8px;gap:2px}' +
  '.head,.entry{display:flex;align-items:center;gap:1px;min-width:0;border-radius:12px;min-height:34px;color:var(--gu-ink)}' +
  '.head>.btn:first-child,.entry>.name{flex:1;min-width:0;overflow:hidden;justify-content:start;gap:10px;text-overflow:ellipsis;padding-left:10px;font-size:13px}' +
  '.head>.btn:first-child{font-weight:600}.head>.btn:first-child svg{color:var(--gu-accent)}' +
  '.entry>.name{font-weight:450}.entry>.name>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
  '.entry>.btn.icon-only{width:22px;min-height:27px}.entry>.name svg{color:var(--folder)}.entry.over{background:var(--gu-tint);outline:1px dashed var(--gu-accent)}' +
  '.tree{max-height:min(36vh,350px);overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}.tree .shortcut{color:var(--gu-muted);font-size:12px;padding-left:12px;justify-content:start}' +
  '@container(max-width:120px){section{border:0;align-items:center}.head>.btn:not(:first-child),.tree,.head>.btn:first-child>span{display:none}.head>.btn:first-child{padding:6px}}' +
  '@media print{:host{display:none!important}}'
export function mountLeft(ctx, life) {
  let view = null,
    expanded = true,
    rendered = '',
    lastWidth = 0
  const managed = new Map()
  function releaseNodes() {
    for (const [node, was] of managed) {
      if (was === null) node.removeAttribute('draggable')
      else node.setAttribute('draggable', was)
    }
    managed.clear()
  }
  const observer = new ResizeObserver((entries) => {
    lastWidth = entries[0]?.contentRect.width || 0
  })
  function attach() {
    if (!ctx.opts.showFolders || !ctx.side?.isConnected || !ctx.route || ctx.route.shared) {
      view?.node.remove()
      releaseNodes()
      return
    }
    const count = one(S.sideList, ctx.side)
    const history = one('infinite-scroller .chat-history', ctx.side)
    // The outer navigation is a flex column managed by the site. Adding an extra
    // child there while history is loading can push its shortcuts to the bottom.
    const list = count || ctx.sideRows[0]?.node?.closest('nav,ul,[role=list]')
    const target = list?.parentElement || history
    if (
      !target ||
      !ctx.side.contains(target) ||
      (!ctx.sideRows.length && !count && !history?.childElementCount)
    ) {
      view?.node.remove()
      releaseNodes()
      return
    }
    const slot = list || history?.firstElementChild
    if (!view) {
      view = host('gu-sidebar', target)
      sheet(view.root, base + '\n' + styles)
      observer.observe(view.node)
      life.on(view.root, 'dragover', (e) => {
        const row = e.target.closest?.('[data-folder]')
        if (row && ctx.drag) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          row.classList.add('over')
        }
      })
      life.on(view.root, 'dragleave', (e) => e.target.closest?.('[data-folder]')?.classList.remove('over'))
      life.on(view.root, 'drop', (e) => {
        const row = e.target.closest?.('[data-folder]')
        if (!row || !ctx.drag) return
        e.preventDefault()
        e.stopPropagation()
        row.classList.remove('over')
        const drag = ctx.drag
        ctx.drag = null
        ctx.task(async () => {
          if (drag.folder) await ctx.edit('folder', { id: drag.folder, parent: row.dataset.folder })
          else {
            await ctx.move(drag.ids, row.dataset.folder)
            ctx.toast('已移入 ' + (row.title || '文件夹'))
          }
        })
      })
    }
    const before =
      slot === view.node ? view.node.nextSibling : slot || target.querySelector(':scope > infinite-scroller')
    if (view.node.parentElement !== target || (before && view.node.nextSibling !== before)) {
      target.insertBefore(view.node, before || target.firstChild)
    }
    syncHost(view.node, ctx.opts.features.theme ? ctx.opts.look : { theme: 'native', motion: 140 }, ctx.dark)
    const alive = new Set(ctx.sideRows.map((s) => s.node))
    for (const [n, old] of managed)
      if (!alive.has(n)) {
        if (old === null) n.removeAttribute('draggable')
        else n.setAttribute('draggable', old)
        managed.delete(n)
      }
    for (const { node } of ctx.sideRows)
      if (!node.draggable && !managed.has(node)) {
        managed.set(node, node.getAttribute('draggable'))
        node.draggable = true
      }
    render()
  }
  function render(force = false) {
    if (!view?.node.isConnected) return
    const folders = ctx.space?.folders || []
    const key = String(expanded) + ':' + JSON.stringify(folders)
    if (key === rendered && !force) return
    rendered = key
    const open = btn(
      '我的文件夹',
      () => {
        if ((lastWidth && lastWidth < 120) || !folders.length) {
          ctx.open('library')
          return
        }
        expanded = !expanded
        render(true)
      },
      { icon: expanded ? 'folderOpen' : 'folder' },
    )
    open.replaceChildren(icon(expanded ? 'folderOpen' : 'folder'), el('span', 'cut', '我的文件夹'))
    const header = el(
      'div',
      'head',
      open,
      ib('plus', '新建文件夹', () => ctx.open('library', { create: true }), 'small'),
      ib('search', '搜索本机记录', () => ctx.open(ctx.opts.features.search ? 'search' : 'library'), 'small'),
    )
    const tree = el('div', { class: 'tree', hidden: !expanded })
    const grouped = new Map()
    for (const f of folders) {
      if (!grouped.has(f.parent)) grouped.set(f.parent, [])
      grouped.get(f.parent).push(f)
    }
    let count = 0
    function add(parent, level = 0) {
      if (level > 12) return
      for (const f of grouped.get(parent) || []) {
        if (++count > 75) return
        const sub = grouped.get(f.id)
        const target = btn(f.name, () => ctx.open('library', { folder: f.id }), {
          cls: 'name',
          title: f.name,
        })
        target.replaceChildren(icon(f.icon, 16), el('span', 'cut', f.name))
        target.style.setProperty('--folder', f.color)
        const toggle = sub
          ? ib(
              f.closed ? 'right' : 'down',
              f.closed ? '展开子目录' : '折叠子目录',
              () => ctx.task(() => ctx.edit('folder', { id: f.id, closed: !f.closed })),
              'small',
            )
          : el('span', { css: { width: '22px' } })
        tree.append(
          el(
            'div',
            {
              class: 'entry',
              title: f.name,
              data: { folder: f.id },
              css: { paddingLeft: Math.min(6, level) * 12 + 'px' },
            },
            toggle,
            target,
          ),
        )
        if (!f.closed) add(f.id, level + 1)
      }
    }
    add('')
    tree.append(
      btn(folders.length ? '所有对话' : '整理对话', () => ctx.open('library'), {
        cls: 'shortcut full',
        icon: 'layers',
        size: 15,
      }),
    )
    view.root.replaceChildren(el('section', '', header, tree))
  }
  life.on(
    document,
    'dragstart',
    (e) => {
      const c = ctx.sideRows.find((c) => c.node === e.target || c.node.contains(e.target))
      if (c) {
        ctx.drag = { ids: [c.id] }
        e.dataTransfer.effectAllowed = 'copyMove'
      }
    },
    { capture: true },
  )
  life.on(document, 'dragend', () => {
    ctx.drag = null
    view?.root.querySelectorAll('.over').forEach((n) => n.classList.remove('over'))
  })
  ctx.listen(life, 'side', attach)
  ctx.listen(life, 'route', attach)
  ctx.listen(life, 'space', () => render())
  ctx.listen(life, 'theme', attach)
  life.use(() => {
    observer.disconnect()
    releaseNodes()
    view?.node.remove()
    ctx.drag = null
  })
  attach()
}
export function mountHandle(ctx, life) {
  const f = ctx.opts.features
  const rail = el('div', {
    class: 'gu-handle ' + (ctx.opts.layout.edge === 'left' ? 'left' : ''),
    role: 'toolbar',
    'aria-label': 'Gemini Ultimate 快捷工具',
  })
  const title = (name, key) =>
    name + (ctx.opts.features.shortcuts && ctx.opts.keys[key] ? ' · ' + ctx.opts.keys[key] : '')
  const toggle = ib('panel', title('打开工作台', 'toggle'), () => ctx.open('toggle'), '')
  const labels = { search: '搜索聊天', prompts: '提示词库', export: '导出对话' }
  const render = (page = ctx.opts.page) => {
    rail.replaceChildren(toggle)
    for (const key of page.rail) {
      if ((requires[key] && !f[requires[key]]) || (key === 'model' && !f.models && !f.quota)) continue
      const button = ib(railIcons[key], title(labels[key] || widgets[key], key), () =>
        key === 'export' && ctx.rows.length ? ctx.task(() => ctx.exportJob('current')) : ctx.open(key),
      )
      button.dataset.rail = key
      rail.append(button)
    }
    rail.append(
      el('div', 'rule'),
      ib('settings', title('设置', 'settings'), () => ctx.settings()),
    )
  }
  render()
  ctx.listen(life, 'pagePreview', render)
  const sync = () => {
    rail.hidden = !!ctx.panelVisible || !ctx.opts.layout.showHandle || ctx.immersive || !ctx.route
  }
  ctx.listen(life, 'panel', sync)
  ctx.listen(life, 'reader', sync)
  ctx.listen(life, 'route', sync)
  ctx.rootUI.append(rail)
  life.use(() => rail.remove())
  sync()
}
