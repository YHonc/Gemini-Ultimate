import { el, btn, icon, hint, label, formModal } from '../shared/ui.js'
import { applyTemplate, templateVars } from '../shared/util.js'
import { folderPath } from '../shared/library.js'

export const symbols = {
  home: 'panel',
  outline: 'outline',
  search: 'search',
  library: 'folder',
  stars: 'bookmark',
  prompts: 'spark',
  assets: 'layers',
  model: 'model',
  usage: 'chart',
  stats: 'pie',
  export: 'download',
  actions: 'bolt',
  notes: 'pen',
  recent: 'history',
  links: 'link',
  health: 'speed',
}
export const blank = (name, title, detail, action, compact = false) =>
  el(
    'div',
    'gp-empty' + (compact ? ' compact' : ''),
    icon(name, compact ? 16 : 23),
    el('strong', '', title),
    detail ? hint(detail) : null,
    action,
  )
export const queryBox = (placeholder, change, filter, value = '') => {
  const input = el('input', {
    type: 'search',
    value,
    placeholder,
    'aria-label': placeholder,
    oninput: (e) => {
      if (!e.isComposing) change(e.target.value)
    },
    oncompositionend: (e) => change(e.target.value),
  })
  return { input, box: el('div', 'gp-query', icon('search', 16), input, filter) }
}
export function chips(items, current, choose) {
  return el(
    'div',
    'gp-chips',
    Object.entries(items).map(([k, v]) =>
      btn(v, () => choose(k), {
        cls: k === current ? 'chosen' : '',
        attrs: { 'aria-pressed': String(k === current) },
      }),
    ),
  )
}
export const actionList = (items) =>
  el(
    'div',
    'gp-grid',
    items
      .filter(Boolean)
      .map(([name, glyph, fn, disabled]) => btn(name, fn, { icon: glyph, cls: 'secondary', disabled })),
  )
export const pair = (name, v) => el('div', 'gp-nums', el('span', '', name), el('strong', '', v))
export const metrics = (entries) =>
  el(
    'div',
    'gp-data',
    entries.map(([k, v]) => el('div', '', el('span', 'gp-value', String(v)), el('span', 'hint', k))),
  )
export const formInput = (key, opts = {}, v = '') =>
  el('input', { name: key, value: v, type: 'text', ...opts })
export function folderOptions(folders, { all = false, none = true, exclude } = {}) {
  const out = {}
  if (all) out['*'] = '全部文件夹'
  if (none) out[''] = '未分类'
  for (const f of folders) if (!exclude?.has(f.id)) out[f.id] = folderPath(folders, f.id)
  return out
}
export function withVariables(ctx, entry) {
  const fields = templateVars(entry.body)
  const insert = (values) => {
    ctx.insert(applyTemplate(entry.body, values))
    ctx.toast('已插入提示词')
    if (innerWidth < 850) ctx.closePanel()
  }
  if (!fields.length) return insert(Object.create(null))
  const preview = el('div', 'gp-preview', entry.body)
  const inputs = fields.map(([key, def], i) =>
    formInput('var' + i, { placeholder: key, required: !def }, def),
  )
  const values = () => Object.fromEntries(fields.map(([k], i) => [k, inputs[i].value]))
  const update = () => {
    preview.textContent = applyTemplate(entry.body, values())
  }
  inputs.forEach((input) => input.addEventListener('input', update))
  update()
  return formModal(ctx.rootUI, {
    title: entry.name,
    fields: [...fields.map(([name], i) => label(name, inputs[i])), preview],
    submit: '插入输入框',
    save: (_, dialog) => {
      const vars = values()
      dialog.close()
      ctx.task(() => insert(vars))
    },
  })
}
export function templateDialog(ctx, entry = {}) {
  const name = formInput('name', { required: true, maxlength: 80, placeholder: '例如：文献精读' }, entry.name)
  const body = el(
    'textarea',
    {
      name: 'body',
      rows: 7,
      required: true,
      maxlength: 50000,
      placeholder: '请用{{语言|中文}}归纳{{主题}}的主要观点。',
    },
    entry.body || '',
  )
  return formModal(ctx.rootUI, {
    title: entry.id ? '编辑提示词' : '新建提示词',
    fields: [
      label('名称', name),
      label('提示词', body),
      hint('用 {{变量}} 留下待填内容，{{变量|默认值}} 可以预填。'),
      label('标签', formInput('tags', { placeholder: '用逗号分隔' }, entry.tags?.join('，'))),
    ],
    save: async (data) => {
      await ctx.edit('prompts', { id: entry.id, ...Object.fromEntries(data) })
      ctx.toast('已保存提示词')
    },
  })
}
export function menuAt(ctx, e, items) {
  ctx.menu(e.currentTarget.getBoundingClientRect(), items)
}
export function highlight(hit) {
  const node = el('span', 'excerpt')
  let p = 0
  for (const [i, len] of [...(hit.highlights || [])].sort((a, b) => a[0] - b[0])) {
    if (i < p || i >= hit.snippet.length) continue
    node.append(hit.snippet.slice(p, i), el('mark', '', hit.snippet.slice(i, i + len)))
    p = i + len
  }
  node.append(hit.snippet.slice(p))
  return node
}
export function setBusy(box) {
  box.replaceChildren(el('span', { class: 'gp-status', role: 'status' }, '正在读取本机资料…'))
}
