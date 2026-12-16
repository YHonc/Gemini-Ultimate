import { el, btn, ib, line, flex, sheet, icon, toggle, formModal, label, help, badge } from '../shared/ui.js'
import { clamp, clean, unique } from '../shared/util.js'
import { widgets, requires, baseLayout } from '../shared/config.js'
import { symbols, formInput, blank } from './bits.js'
import { libraryWidget } from './library.js'
import { toolRenderers } from './tools.js'
import { assetsWidget } from './assets.js'
import css from './panel.css'
export { withVariables } from './bits.js'

const renderers = { ...toolRenderers, search: libraryWidget, library: libraryWidget, assets: assetsWidget }
function available(ctx, key) {
  const f = ctx.opts.features
  if (key === 'model') return f.models || f.quota
  return !requires[key] || f[requires[key]]
}
function showLayout(ctx) {
  const layout = structuredClone(ctx.opts.layout)
  const list = el('div', 'gp-list')
  let drag
  const move = (key, at) => {
    const order = layout.order.filter((k) => k !== key)
    order.splice(clamp(at, 0, order.length), 0, key)
    layout.order = order
    render()
  }
  const render = () => {
    list.replaceChildren(
      ...layout.order.map((key, i) => {
        const row = el(
          'div',
          { class: 'row', draggable: true },
          icon('grab', 14),
          el(
            'label',
            'main',
            el('input', {
              type: 'checkbox',
              checked: !layout.hidden.includes(key),
              disabled: !available(ctx, key),
              onchange: (e) => {
                layout.hidden = e.target.checked
                  ? layout.hidden.filter((k) => k !== key)
                  : unique([...layout.hidden, key])
              },
            }),
            widgets[key],
            available(ctx, key) ? null : badge('模块已关'),
          ),
          ib('up', '上移 ' + widgets[key], () => move(key, i - 1), 'small', { disabled: i === 0 }),
          ib('down', '下移 ' + widgets[key], () => move(key, i + 1), 'small', {
            disabled: i === layout.order.length - 1,
          }),
        )
        row.ondragstart = (e) => {
          drag = key
          e.dataTransfer.setData('text/plain', widgets[key])
        }
        row.ondragover = (e) => {
          if (drag) {
            e.preventDefault()
            row.classList.add('selected')
          }
        }
        row.ondragleave = () => row.classList.remove('selected')
        row.ondrop = (e) => {
          e.preventDefault()
          if (drag) move(drag, i)
          drag = null
        }
        row.ondragend = () => {
          drag = null
        }
        return row
      }),
    )
  }
  render()
  const width = formInput(
    'width',
    { type: 'number', min: 292, max: 620, required: true },
    String(layout.width),
  )
  const name = formInput('name', { placeholder: '留空则只应用本次布局', maxlength: 30 })
  formModal(ctx.rootUI, {
    title: '自定义工作台',
    fields: [
      el('div', 'gp-grid', label('面板宽度 · px', width), label('保存为预设', name)),
      toggle('固定在页面右侧', layout.mode === 'pin', (v) => {
        layout.mode = v ? 'pin' : 'float'
      }),
      toggle('移出面板后自动收起', layout.hide, (v) => {
        layout.hide = v
      }),
      toggle('进入 Gemini 时展开', layout.startOpen, (v) => {
        layout.startOpen = v
      }),
      ctx.editDisplay
        ? btn(
            '页面显示',
            () => {
              list.closest('dialog')?.close()
              ctx.editDisplay?.()
            },
            { cls: 'secondary', icon: 'settings' },
          )
        : null,
      el('div', 'rule'),
      line(
        el('strong', '', '显示与顺序'),
        help('调整工作台总览中的模块。可以拖放，也可以用上下按钮排序。'),
        flex(),
        btn(
          '恢复顺序',
          () => {
            layout.order = [...baseLayout.order]
            layout.hidden = [...baseLayout.hidden]
            render()
          },
          { cls: 'small' },
        ),
      ),
      list,
    ],
    submit: '应用布局',
    save: async (data) => {
      const preset = clean(data.get('name'), 30)
      layout.width = Number(data.get('width'))
      const patch = { layout }
      if (preset)
        patch.layouts = [
          { name: preset, value: layout },
          ...ctx.opts.layouts.filter((p) => p.name !== preset),
        ].slice(0, 24)
      await ctx.configure(patch)
    },
  })
}
export function createPanel(ctx) {
  const lifetime = ctx.lifespan('工作台')
  lifetime.use(sheet(ctx.rootUI, css))
  const panel = el('aside', {
    class: 'gu-panel',
    role: 'complementary',
    'aria-label': 'Gemini Ultimate 工作台',
    hidden: true,
    tabIndex: -1,
  })
  const header = el('div', 'gp-top'),
    tabs = el('nav', { class: 'gp-tabs', 'aria-label': '工作台导航' })
  const scroll = el('div', { class: 'gp-scroll', tabIndex: -1 }),
    footer = el('div', 'gp-foot')
  const handle = el('div', {
    class: 'gp-resize',
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': '调整工作台宽度',
    tabIndex: 0,
    'aria-valuemin': 292,
    'aria-valuemax': 620,
  })
  panel.append(header, tabs, scroll, footer, handle)
  ctx.rootUI.append(panel)
  let page = 'home',
    args = {},
    state = {},
    pageLife,
    pinOff,
    autoClose,
    priorFocus,
    drag,
    oldLayout = '',
    oldFeatures = '',
    homePosition = null,
    updateSections = null,
    pinWidth = 0
  let width = ctx.opts.layout.width,
    resizeState = null
  const visible = () => !panel.hidden
  const access = (key) =>
    key === 'home' ||
    (Object.hasOwn(widgets, key) && available(ctx, key) && !ctx.opts.layout.hidden.includes(key))
  function size(value = ctx.opts.layout.width) {
    width = Math.round(clamp(value, 292, 620))
    panel.style.setProperty('--rail', width + 'px')
    handle.setAttribute('aria-valuenow', String(width))
    const pin = visible() && ctx.opts.layout.mode === 'pin' && innerWidth > width + 650
    panel.classList.toggle('pinned', pin)
    const next = pin ? width : 0
    if (next !== pinWidth) {
      pinOff?.()
      pinWidth = next
      if (pin) {
        const value = width + 'px'
        pinOff = sheet(
          document,
          '@media screen{html body{box-sizing:border-box!important;padding-right:' +
            value +
            '!important}bard-sidenav-container,chat-app,chat-app-orchestrator,body>main{max-width:100%!important}main.chat-app top-bar-actions{right:calc(' +
            value +
            ' + 12px)!important;inset-inline-end:calc(' +
            value +
            ' + 12px)!important;max-width:calc(100vw - ' +
            value +
            ' - 104px)!important}}',
        )
      }
    }
  }
  function remember() {
    oldLayout = JSON.stringify([ctx.opts.layout.order, ctx.opts.layout.hidden])
    oldFeatures = JSON.stringify(ctx.opts.features)
  }
  function top() {
    const pinned = ctx.opts.layout.mode === 'pin'
    header.replaceChildren(
      el('div', 'gp-title', el('span', 'symbol', icon('spark', 17)), '工作台'),
      flex(),
      ib(
        'pin',
        pinned ? '改为浮动' : '固定工作台',
        () => ctx.task(() => ctx.configure({ layout: { mode: pinned ? 'float' : 'pin' } })),
        pinned ? 'chosen' : '',
      ),
      ib('settings', '自定义工作台', () => showLayout(ctx)),
      ib('close', '收起工作台', close),
    )
    const visibleTabs = ['home', 'search', 'library', 'prompts'].filter(access)
    const labels = { home: '总览', search: '搜索', library: '文件夹', prompts: '提示词' }
    tabs.replaceChildren(
      ...visibleTabs.map((key) =>
        btn(labels[key], () => open(key), {
          icon: symbols[key],
          size: 15,
          cls: key === page ? 'chosen' : '',
          attrs: { 'aria-pressed': String(page === key), data: { page: key } },
        }),
      ),
    )
    tabs.hidden = visibleTabs.length < 2
  }
  function foot() {
    const scope = ctx.temporary ? '临时空间' : ctx.owner?.startsWith('manual-') ? '手动空间' : '本机空间'
    const status = btn(scope, () => (ctx.temporary ? ctx.selectSpace() : ctx.open('health')), {
      icon: ctx.temporary ? 'info' : 'lock',
      cls: 'scope' + (ctx.temporary ? ' temp' : ''),
      title: ctx.temporary ? '未识别账号，关闭标签页后清除。点击选择本机空间' : '账号资料保存在此浏览器中',
    })
    const q = ctx.quota()
    const quota = ctx.opts.features.quota && ctx.opts.quota.position === 'sidebar'
    const summary = ctx.issues.size
      ? '需检查 ' + ctx.issues.size + ' 项'
      : quota
        ? ctx.model
          ? ctx.model + ' · ' + ctx.status().label
          : ctx.status().label
        : ctx.rows.length + ' 条消息'
    const detail = btn(summary, () => open(ctx.issues.size ? 'health' : quota ? 'model' : 'outline'), {
      cls: 'flex',
      title: q?.hint || summary,
    })
    detail.replaceChildren(el('span', 'cut', summary))
    footer.replaceChildren(status, detail, ib('settings', '全部设置', ctx.settings, 'small'))
  }
  function createWidget(parent, kind, mini = false) {
    const scope = ctx.lifespan(widgets[kind])
    const box = el('div', { class: 'gp-content', data: { widget: kind } })
    parent.append(box)
    const fn = renderers[kind]
    const fail = (e) => {
      if (!scope.active) return
      box.replaceChildren(el('div', { class: 'gp-error', role: 'alert' }, e.message))
      ctx.error(widgets[kind], e)
    }
    try {
      const result = fn({ ctx, life: scope, box, kind, state, mini, args })
      if (result?.catch) result.catch(fail)
    } catch (e) {
      fail(e)
    }
    return () => {
      scope.dispose()
      box.remove()
    }
  }
  function rememberHome() {
    if (page !== 'home' || !scroll.querySelector('[data-section]')) return
    homePosition = {
      top: scroll.scrollTop,
      mounted: new Set([...scroll.querySelectorAll('[data-widget]')].map((n) => n.dataset.widget)),
    }
  }
  function dashboard(restore) {
    const configured = ctx.opts.layout,
      keys = configured.order.filter(access)
    if (!keys.length) {
      scroll.append(
        blank(
          'panel',
          '总览还没有模块',
          null,
          btn('选择模块', () => showLayout(ctx), { cls: 'soft' }),
        ),
      )
      return
    }
    const queue = new Map(),
      sections = new Map(),
      scope = pageLife
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const start = queue.get(entry.target)
          if (start && entry.isIntersecting && scope.active) {
            observer.unobserve(entry.target)
            queue.delete(entry.target)
            start()
          }
        }
      },
      { root: scroll, rootMargin: '120px 0px' },
    )
    scope.use(() => {
      observer.disconnect()
      queue.clear()
      updateSections = null
      for (const item of sections.values()) item.stop?.()
      sections.clear()
    })
    for (const kind of keys) {
      const section = el('section', { data: { section: kind } })
      const collapse = () =>
        ctx.task(() => {
          const current = ctx.opts.layout.collapsed
          return ctx.configure({
            layout: {
              collapsed: current.includes(kind)
                ? current.filter((k) => k !== kind)
                : unique([...current, kind]),
            },
          })
        })
      const dragHandle = ib('grab', '拖动排序', () => showLayout(ctx), 'drag small', { draggable: true })
      dragHandle.ondragstart = (e) => {
        drag = kind
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', widgets[kind])
      }
      dragHandle.ondragend = () => {
        drag = null
        section.classList.remove('drag-over')
      }
      section.ondragover = (e) => {
        if (drag && drag !== kind) {
          e.preventDefault()
          section.classList.add('drag-over')
        }
      }
      section.ondragleave = (e) => {
        if (!section.contains(e.relatedTarget)) section.classList.remove('drag-over')
      }
      section.ondrop = (e) => {
        section.classList.remove('drag-over')
        if (!drag || drag === kind) return
        e.preventDefault()
        const order = configured.order.filter((k) => k !== drag)
        order.splice(configured.order.indexOf(kind), 0, drag)
        drag = null
        ctx.task(() => ctx.configure({ layout: { order } }))
      }
      const title = btn(widgets[kind], () => open(kind), { icon: symbols[kind], cls: 'name', size: 16 })
      const switcher = ib('right', widgets[kind], collapse, 'small')
      section.append(
        el(
          'div',
          'gp-heading',
          title,
          kind === 'outline' ? badge(String(ctx.rows.length)) : null,
          flex(),
          dragHandle,
          ib('expand', '打开' + widgets[kind], () => open(kind), 'small'),
          switcher,
        ),
      )
      scroll.append(section)
      sections.set(kind, { section, switcher })
    }
    updateSections = (resume) => {
      const top = scroll.scrollTop
      for (const [kind, item] of sections) {
        const { section, switcher } = item
        const collapsed = ctx.opts.layout.collapsed.includes(kind)
        if (item.collapsed === collapsed) continue
        const first = item.collapsed == null
        item.collapsed = collapsed
        const name = (collapsed ? '展开' : '折叠') + widgets[kind]
        switcher.title = name
        switcher.setAttribute('aria-label', name)
        switcher.setAttribute('aria-expanded', String(!collapsed))
        switcher.replaceChildren(icon(collapsed ? 'right' : 'down', 17))
        if (collapsed) {
          observer.unobserve(section)
          queue.delete(section)
          item.stop?.()
          item.stop = null
        } else {
          const start = () => {
            if (scope.active && !item.collapsed && !item.stop) item.stop = createWidget(section, kind, true)
          }
          if (resume?.mounted.has(kind) || (!first && switcher === ctx.rootUI.activeElement)) start()
          else {
            queue.set(section, start)
            observer.observe(section)
          }
        }
      }
      if (resume || !queue.size || top) scroll.scrollTop = resume?.top ?? top
    }
    updateSections(restore)
    if (restore?.top) {
      let untouched = true
      const cancel = () => {
        untouched = false
      }
      for (const type of ['wheel', 'pointerdown', 'keydown', 'touchstart'])
        scope.on(scroll, type, cancel, { passive: true })
      const settle = () => {
        if (untouched) scroll.scrollTop = restore.top
      }
      scope.frame(settle)
      scope.later(settle, 140)
    }
  }
  function render(reset = false) {
    const old = scroll.scrollTop
    if (!reset) rememberHome()
    pageLife?.dispose()
    pageLife = ctx.lifespan('工作台视图')
    scroll.replaceChildren()
    top()
    foot()
    if (page === 'home') dashboard(homePosition)
    else {
      const area = el('section', 'detail')
      const heading = el(
        'div',
        'gp-sectionnav',
        ib('left', '返回总览', () => open('home'), 'small'),
        el('h3', '', widgets[page]),
        flex(),
      )
      if (page === 'outline') heading.append(badge(String(ctx.rows.length) + ' 条'))
      area.append(heading)
      scroll.append(area)
      if (available(ctx, page)) pageLife.use(createWidget(area, page))
      else
        area.append(
          blank(symbols[page], '此功能已关闭', null, btn('前往设置', ctx.settings, { cls: 'soft' })),
        )
    }
    if (page !== 'home' || !homePosition) scroll.scrollTop = reset ? 0 : old
    if (args.create) args = { ...args, create: false }
    remember()
  }
  function open(target = 'home', params = {}) {
    if (!lifetime.active) return
    if (!visible()) priorFocus = ctx.rootUI.activeElement || document.activeElement
    if (visible()) rememberHome()
    page = Object.hasOwn(widgets, target) ? target : 'home'
    args = params
    panel.hidden = false
    ctx.panelVisible = true
    size()
    render(true)
    ctx.emit('panel', true)
    if (page !== 'search') panel.focus({ preventScroll: true })
  }
  function close() {
    if (panel.hidden) return
    ctx.closeMenu?.()
    rememberHome()
    pageLife?.dispose()
    pageLife = null
    scroll.replaceChildren()
    panel.hidden = true
    ctx.panelVisible = false
    size()
    autoClose?.()
    ctx.emit('panel', false)
    if (priorFocus?.isConnected && document.activeElement === ctx.node)
      priorFocus.focus({ preventScroll: true })
    priorFocus = null
  }
  lifetime.on(handle, 'pointerdown', (e) => {
    if (e.button !== 0) return
    resizeState = { x: e.clientX, width }
    handle.setPointerCapture(e.pointerId)
    e.preventDefault()
  })
  let ticket, nextWidth
  lifetime.on(handle, 'pointermove', (e) => {
    if (!resizeState) return
    nextWidth = resizeState.width + resizeState.x - e.clientX
    if (!ticket)
      ticket = lifetime.frame(() => {
        ticket = null
        size(nextWidth)
      })
  })
  lifetime.on(handle, 'lostpointercapture', () => {
    if (!resizeState) return
    resizeState = null
    if (nextWidth) {
      ticket?.()
      ticket = null
      size(nextWidth)
      nextWidth = 0
    }
    ctx.task(() => ctx.configure({ layout: { width } }))
  })
  lifetime.on(handle, 'keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    size(width + (e.key === 'ArrowLeft' ? 16 : -16))
    ctx.task(() => ctx.configure({ layout: { width } }))
  })
  lifetime.on(
    window,
    'resize',
    lifetime.debounce(() => {
      if (visible()) size()
    }, 120),
  )
  lifetime.on(panel, 'pointerenter', () => autoClose?.())
  lifetime.on(panel, 'pointerleave', () => {
    if (ctx.opts.layout.hide && !resizeState && !ctx.drag) {
      autoClose?.()
      autoClose = lifetime.later(() => {
        if (
          !ctx.rootUI.querySelector('dialog[open],.gu-menu') &&
          !ctx.rootUI.activeElement?.matches('input,select,textarea') &&
          !panel.matches(':hover')
        )
          close()
      }, 720)
    }
  })
  lifetime.on(window, 'keydown', (e) => {
    if (
      e.key === 'Escape' &&
      visible() &&
      !ctx.rootUI.querySelector('dialog[open],.gu-menu,.gu-selection:not([hidden])')
    ) {
      e.preventDefault()
      close()
    }
  })
  ctx.listen(lifetime, 'settings', () => {
    if (!visible()) return
    if (document.hidden) {
      rememberHome()
      pageLife?.dispose()
      pageLife = null
      scroll.replaceChildren()
      return
    }
    size()
    if (
      oldLayout !== JSON.stringify([ctx.opts.layout.order, ctx.opts.layout.hidden]) ||
      oldFeatures !== JSON.stringify(ctx.opts.features)
    )
      render()
    else {
      updateSections?.()
      top()
      foot()
    }
  })
  lifetime.on(document, 'visibilitychange', () => {
    if (!visible()) return
    if (document.hidden) {
      if (
        !ctx.rootUI.activeElement?.matches('textarea,input,select') &&
        !ctx.rootUI.querySelector('dialog[open]')
      ) {
        rememberHome()
        pageLife?.dispose()
        pageLife = null
        scroll.replaceChildren()
      }
    } else if (!pageLife) {
      size()
      render()
    }
  })
  for (const key of ['owner', 'quota', 'controls', 'issue'])
    ctx.listen(lifetime, key, () => {
      if (visible()) foot()
    })
  ctx.listen(lifetime, 'rows', () => {
    if (!visible()) return
    foot()
    const n = scroll.querySelector('[data-section="outline"] .badge')
    if (n) n.textContent = String(ctx.rows.length)
  })
  ctx.listen(lifetime, 'route', () => {
    if (!visible()) return
    if (!ctx.route) {
      close()
      return
    }
    args = {}
    homePosition = null
    render(true)
  })
  function destroy() {
    close()
    lifetime.dispose()
    panel.remove()
    pinOff?.()
    state = {}
  }
  return { open, close, destroy, visible }
}
