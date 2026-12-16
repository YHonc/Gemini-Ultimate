import { clean } from './util.js'
import { currentLanguage, translate } from './locale.js'
const ns = 'http://www.w3.org/2000/svg'
const paths = {
  sparkle: 'M12 2C12 8.2 15.8 12 22 12C15.8 12 12 15.8 12 22C12 15.8 8.2 12 2 12C8.2 12 12 8.2 12 2Z',
  spark:
    'M9.5 4C9.5 9.5 12 12 17.5 12C12 12 9.5 14.5 9.5 20C9.5 14.5 7 12 1.5 12C7 12 9.5 9.5 9.5 4ZM19 2v6m-3-3h6m-3 11v5m-2.5-2.5h5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  outline: 'M8 5h12M8 12h9M8 19h12M3.5 5h.1M3.5 12h.1M3.5 19h.1',
  search: 'M20.5 20.5 16 16M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  folder: 'M3 7V5a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 2h18',
  folderOpen:
    'M3 18V5a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2M3 19l2-8h17l-2.2 8a1 1 0 0 1-1 .8H4a1 1 0 0 1-1-1Z',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'M4 12l5 5L20 6',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  up: 'm5 15 7-7 7 7',
  down: 'm5 9 7 7 7-7',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  top: 'M5 4h14m-7 16V8m-5 5 5-5 5 5',
  bottom: 'M5 20h14M12 4v12m-5-5 5 5 5-5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4',
  copy: 'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM3 15V5a2 2 0 0 1 2-2h10',
  book: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14',
  bookmark: 'M6 20V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v15l-6-4-6 4Z',
  star: 'm12 2 3.06 6.2 6.84 1-4.95 4.8 1.17 6.8L12 17.6l-6.12 3.2L7.05 14 2.1 9.2l6.84-1L12 2Z',
  heart: 'M20 5.5a5.2 5.2 0 0 0-7.4 0L12 6l-.6-.5a5.2 5.2 0 1 0-7.4 7.4L12 21l8-8.1a5.2 5.2 0 0 0 0-7.4Z',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
  pen: 'm4 16-1 5 5-1L20.5 7.5a1.9 1.9 0 0 0 0-2.7l-1.3-1.3a1.9 1.9 0 0 0-2.7 0ZM14 6l4 4',
  settings: 'M5 3v4m0 4v10M12 3v10m0 4v4m7-18v3m0 4v11M3 7h4v4H3zM10 13h4v4h-4zM17 6h4v4h-4z',
  panel: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm10 0v16m3-12h1m-1 4h1',
  pin: 'M9 4h10l-1 2-1 5 3 3H6l3-3V6L8 4h1Zm4 10v7',
  history: 'M3 5v5h5M3.5 10a8.5 8.5 0 1 1 1.7 7M12 7v5l3 2',
  pie: 'M10 3a9 9 0 1 0 11 11H10V3Zm4 0v7h7a8 8 0 0 0-7-7Z',
  chart: 'M4 19h16M6 15v-4m6 4V4m6 11V8',
  speed: 'M4 18a9 9 0 1 1 16 0H4Zm8-4 5-6',
  model: 'm12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5M12 12v10',
  code: 'm8 6-6 6 6 6M16 6l6 6-6 6M14 3l-4 18',
  tag: 'M3 4v8l9 9 9-9-9-9H4a1 1 0 0 0-1 1ZM8 8h.1',
  quote: 'M4 7h6v6l-3 4H4l2-4H4V7Zm10 0h6v6l-3 4h-3l2-4h-2V7Z',
  more: 'M5 12h.2M12 12h.2M19 12h.2',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  lab: 'M9 3h6M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10',
  branch: 'M6 4v11a4 4 0 0 0 4 4h7M6 13a5 5 0 0 1 5-5h7M15 5l3 3-3 3M15 16l3 3-3 3',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  share:
    'M9 11 16 7M9 13l7 4M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  stopwatch: 'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM10 2h4M12 6V2M18 8l2-2M12 14l3-3',
  grab: 'M8 5h.1m7.9 0h.1M8 12h.1m7.9 0h.1M8 19h.1m7.9 0h.1',
  archive: 'M3 4h18v4H3zM5 8v12h14V8m-9 4h4',
  link: 'M9 15l6-6m-6.5.5-3 3a4.2 4.2 0 0 0 6 6l3-3m-5-7 3-3a4.2 4.2 0 0 1 6 6l-3 3',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  shrink: 'M4 9h5V4m6 0v5h5M9 20v-5H4m11 5v-5h5',
  form: 'M6 3h9l4 4v14H5V3h1Zm9 0v5h4M9 12h6m-6 4h4',
  filter: 'M3 5h18l-7 8v6l-4 2v-8L3 5Z',
  moon: 'M20.5 14.5a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-12-2a3 3 0 1 1 4.7 2.5c-1.2.7-1.7 1-1.7 2M12 17h.1',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v6m0-10h.1',
  bolt: 'M13 2 4 14h7l-1 8 10-13h-8l1-7Z',
  keyboard:
    'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  eye: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  chat: 'M4 4h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-5 3v-3H3V5a1 1 0 0 1 1-1Zm4 5h8m-8 4h5',
  wrap: 'M4 6h13a4 4 0 0 1 0 8h-5m3-3-3 3 3 3M4 11h4m-4 6h3',
  table: 'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11m6-11v11',
  reset: 'M4 5v6h6M4.5 10a8 8 0 1 1 2 8',
  translate: 'M2 5h12M8 2v3M5 8c1 4 4 7 7 8M12 5C11 11 7 15 3 17M12 21l5-12 5 12m-8-4h6',
  layers: 'm12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  sigma: 'M19 6V4H5l8 8-8 8h14v-2',
}
export function icon(name, size = 18) {
  const svg = document.createElementNS(ns, 'svg')
  for (const [k, v] of Object.entries({
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': ['more', 'grab'].includes(name) ? 3 : 1.75,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(k, v)
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', paths[name] || paths.spark)
  svg.append(path)
  return svg
}
export function el(tag, props, ...children) {
  const n = document.createElement(tag)
  if (typeof props === 'string') n.className = props
  else if (props)
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue
      if (k === 'class') n.className = v
      else if (k === 'css') Object.assign(n.style, v)
      else if (k === 'data') Object.assign(n.dataset, v)
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v)
      else if (
        [
          'value',
          'checked',
          'selected',
          'disabled',
          'hidden',
          'open',
          'readOnly',
          'draggable',
          'tabIndex',
          'spellcheck',
        ].includes(k)
      )
        n[k] = v
      else n.setAttribute(k, String(v))
    }
  n.append(...children.flat(8).filter((v) => v != null && v !== false))
  return n
}
export function btn(label, fn, opts = {}) {
  const { icon: glyph, only = false, cls = '', title = label, disabled = false, size = 17, attrs = {} } = opts
  return el(
    'button',
    {
      type: 'button',
      class: 'btn ' + (only ? 'icon-only ' : '') + cls,
      title,
      'aria-label': label,
      disabled,
      onclick: fn,
      ...attrs,
    },
    glyph ? icon(glyph, size) : null,
    only ? null : label,
  )
}
export const ib = (symbol, label, fn, cls = '', attrs = {}) =>
  btn(label, fn, { only: true, icon: symbol, cls, attrs })
export const line = (...nodes) => el('div', 'line', ...nodes)
export const stack = (...nodes) => el('div', 'stack', ...nodes)
export const hint = (s) => el('p', 'hint', s)
export const flex = () => el('span', 'flex')
export const label = (name, input, tip = '') =>
  el('label', { class: 'field', title: tip }, el('span', 'field-name', name), input)
export const help = (s) =>
  el(
    'span',
    { class: 'help', title: s, 'aria-label': s, tabIndex: 0 },
    icon('help', 15),
    el('span', { role: 'tooltip' }, s),
  )
export function select(options, value, onchange, props = {}) {
  const n = el(
    'select',
    { ...props, onchange: (e) => onchange?.(e.target.value, e) },
    Object.entries(options).map(([k, v]) => el('option', { value: k }, v)),
  )
  n.value = value
  return n
}
export function toggle(name, checked, fn, tip = '', props = {}) {
  const input = el('input', {
    type: 'checkbox',
    role: 'switch',
    'aria-label': name,
    checked,
    onchange: (e) => fn(e.target.checked, e),
    ...props,
  })
  return el(
    'label',
    { class: 'switch', title: tip || name },
    el('span', 'switch-name', name, tip ? help(tip) : null),
    input,
  )
}
export function sheet(root, css) {
  const style = new CSSStyleSheet()
  style.replaceSync(css)
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, style]
  return () => {
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => s !== style)
  }
}
export function host(tag = 'gu-ultimate', parent = document.body) {
  const node = el(tag, { 'data-gu-ui': '', translate: 'no', lang: currentLanguage() })
  const root = node.attachShadow({ mode: 'closed' })
  parent.append(node)
  return { node, root }
}
export function badge(text, cls = '') {
  return el('span', 'badge ' + cls, text)
}
export function notice(root) {
  let timer
  const n = el('div', { class: 'notice', role: 'status', 'aria-live': 'polite', hidden: true })
  root.append(n)
  function show(message, kind = '', action = null) {
    clearTimeout(timer)
    n.hidden = false
    n.className = 'notice ' + kind
    n.replaceChildren(icon(kind === 'error' ? 'info' : 'check', 16), el('span', '', clean(message, 260)))
    if (action)
      n.append(
        btn(
          action.name,
          () => {
            n.hidden = true
            action.run()
          },
          { cls: 'on-notice' },
        ),
      )
    n.append(
      ib('close', '关闭提示', () => {
        n.hidden = true
      }),
    )
    timer = setTimeout(
      () => {
        n.hidden = true
      },
      action || kind === 'error' ? 7500 : 2800,
    )
  }
  show.clear = () => {
    clearTimeout(timer)
    n.remove()
  }
  return show
}
export function coords(node, rect, prefer = 'above', gap = 8) {
  const w = node.offsetWidth,
    h = node.offsetHeight
  const left = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2))
  const above = rect.top - gap - h,
    below = rect.bottom + gap
  const y = (prefer === 'above' && above >= 6) || (below + h > innerHeight && above >= 6) ? above : below
  node.style.left = Math.round(left) + 'px'
  node.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + 'px'
}
export function modal(root, title, content, footer, after, cls = '') {
  const box = el('dialog', { class: 'modal ' + cls, 'aria-label': title })
  const dismiss = () => box.close()
  const inner = el('div', 'modal-body', content)
  box.append(el('div', 'modal-head', el('h2', '', title), flex(), ib('close', '关闭', dismiss)), inner)
  if (footer) box.append(el('div', 'modal-foot', typeof footer === 'function' ? footer(dismiss) : footer))
  box.addEventListener(
    'close',
    () => {
      box.remove()
      after?.()
    },
    { once: true },
  )
  box.addEventListener('click', (e) => {
    if (e.target !== box) return
    const r = box.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss()
  })
  root.append(box)
  box.showModal()
  return { box, inner, close: dismiss }
}
export function formModal(root, { title, fields, submit = '保存', danger = false, save, intro, cls }) {
  const error = el('div', { role: 'alert', class: 'form-error', hidden: true })
  const form = el('form', 'stack form', intro, fields, error)
  let busy = false
  const ok = btn(submit, null, { cls: danger ? 'danger' : 'primary', attrs: { type: 'submit' } })
  form.append(
    line(
      flex(),
      btn('取消', () => d.close()),
      ok,
    ),
  )
  const d = modal(root, title, form, null, null, cls)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (busy) return
    busy = true
    ok.disabled = true
    try {
      const result = await save(new FormData(form), d)
      if (result !== false) d.close()
    } catch (err) {
      error.textContent = translate(err.message)
      error.hidden = false
    } finally {
      busy = false
      ok.disabled = false
    }
  })
  const input = form.querySelector('[autofocus],input:not([type=hidden]),textarea,select')
  input?.focus()
  return d
}
export function confirmDialog(root, title, body, submit, fn) {
  return formModal(root, { title, fields: el('p', 'confirm-body', body), submit, danger: true, save: fn })
}
export function readFile(accept = '.json', max = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const input = el('input', { type: 'file', accept })
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.addEventListener(
      'change',
      async () => {
        try {
          const f = input.files[0]
          if (!f) return resolve(null)
          if (f.size > max) throw Error('文件过大，请使用分批备份')
          resolve(JSON.parse(await f.text()))
        } catch (e) {
          reject(e instanceof SyntaxError ? Error('文件不是有效的 JSON') : e)
        }
      },
      { once: true },
    )
    input.click()
  })
}
