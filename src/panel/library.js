import {
  el,
  btn,
  ib,
  icon,
  hint,
  stack,
  line,
  flex,
  select,
  label,
  toggle,
  formModal,
  confirmDialog,
  readFile,
  modal,
  badge,
  help,
} from '../shared/ui.js'
import { id, clean, localDay, stamp, download, fmtSize } from '../shared/util.js'
import { palette, symbols, descendants, folderPath } from '../shared/library.js'
import { formInput, folderOptions, blank, queryBox, highlight, menuAt } from './bits.js'
import { accountSearch } from './account-search.js'

function picker(values, start, draw, update) {
  const box = el('div', 'gp-choice')
  const apply = (value) => {
    update(value)
    for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.value === value))
  }
  for (const v of values)
    box.append(
      el(
        'button',
        { type: 'button', title: v, 'aria-label': v, data: { value: v }, onclick: () => apply(v) },
        draw(v),
      ),
    )
  apply(start)
  return box
}
export function folderDialog(ctx, item = {}, parent = '') {
  const folders = ctx.space.folders
  const blocked = item.id ? descendants(folders, item.id) : new Set()
  const options = { '': '顶层', ...folderOptions(folders, { none: false, exclude: blocked }) }
  const selected = { icon: item.icon || 'folder', color: item.color || palette[0] }
  const color = el('input', {
    type: 'color',
    value: selected.color,
    'aria-label': '自选文件夹颜色',
    oninput: (e) => {
      selected.color = e.target.value
    },
  })
  const tones = picker(
    palette,
    selected.color,
    (v) => el('span', { class: 'gp-dot', css: { backgroundColor: v } }),
    (v) => {
      color.value = v
      selected.color = v
    },
  )
  const icons = picker(
    symbols,
    selected.icon,
    (n) => icon(n, 17),
    (v) => {
      selected.icon = v
    },
  )
  const name = formInput(
    'name',
    { placeholder: '例如：论文阅读', maxlength: 50, autofocus: '', required: true },
    item.name,
  )
  const file = id()
  return formModal(ctx.rootUI, {
    title: item.id ? '编辑文件夹' : '新建文件夹',
    fields: [
      label('名称', name),
      label('上级文件夹', select(options, item.parent ?? parent, null, { name: 'parent' })),
      label('图标', icons),
      label('颜色', line(tones, color)),
    ],
    submit: item.id ? '保存' : '创建',
    save: async (data) => {
      await ctx.edit('folder', { ...item, id: item.id || file, ...Object.fromEntries(data), ...selected })
      ctx.toast(item.id ? '文件夹已更新' : '文件夹已创建')
    },
  })
}
function ruleDialog(ctx, item = {}, folder = '') {
  const folders = ctx.space.folders
  const selected = item.folder || folder || folders[0]?.id
  if (!selected) return folderDialog(ctx)
  return formModal(ctx.rootUI, {
    title: '自动分类',
    fields: [
      label(
        '标题包含任一关键词',
        formInput('words', { required: true, placeholder: '数学，函数，几何' }, item.words?.join('，')),
      ),
      label('移入', select(folderOptions(folders, { none: false }), selected, null, { name: 'folder' })),
      toggle('应用到已有的未手动分类对话', true, () => {}, '', { name: 'apply' }),
    ],
    save: async (data) => {
      await ctx.edit('rules', {
        ...item,
        folder: data.get('folder'),
        words: data.get('words'),
        enabled: true,
      })
      if (data.has('apply')) await ctx.edit('applyRules', {})
      ctx.toast('规则已保存')
    },
  })
}
function rulesView(ctx) {
  const box = el('div', 'stack')
  const render = () => {
    const s = ctx.space
    box.replaceChildren(
      btn('添加分类规则', () => ruleDialog(ctx), { icon: 'plus', cls: 'secondary' }),
      ...s.rules.map((r) =>
        line(
          el(
            'div',
            'stack flex',
            el('strong', '', r.words.join('、')),
            hint('→ ' + folderPath(s.folders, r.folder)),
          ),
          ib('pen', '编辑规则', () => ruleDialog(ctx, r)),
          ib('trash', '移除规则', () =>
            ctx.task(async () => {
              await ctx.edit('rules', r, true)
              render()
            }),
          ),
        ),
      ),
      !s.rules.length
        ? hint('按标题关键词分类，优先采用最上面的匹配规则。手动移动的对话不会被覆盖。')
        : el('span', ''),
    )
  }
  const life = ctx.lifespan('分类规则')
  ctx.listen(life, 'space', render)
  render()
  modal(ctx.rootUI, '分类规则', box, null, () => life.dispose())
}
async function moveDialog(ctx, ids) {
  const folders = ctx.space.folders
  const dest = select(folderOptions(folders), '', null, { name: 'folder' })
  const dlg = formModal(ctx.rootUI, {
    title: '移动 ' + ids.length + ' 条对话',
    fields: [
      label('目标文件夹', dest),
      btn('新建文件夹', () => folderDialog(ctx), { icon: 'plus', cls: 'soft' }),
    ],
    submit: '移动',
    save: async (data) => {
      await ctx.move(ids, data.get('folder'))
      ctx.toast('对话已移动')
    },
  })
  const life = ctx.lifespan('移动对话')
  ctx.listen(life, 'space', () => {
    const selected = dest.value
    const names = folderOptions(ctx.space.folders)
    dest.replaceChildren(...Object.entries(names).map(([k, v]) => el('option', { value: k }, v)))
    if (Object.hasOwn(names, selected)) dest.value = selected
  })
  dlg.box.addEventListener('close', () => life.dispose(), { once: true })
}
function tagDialog(ctx, ids, existing = []) {
  formModal(ctx.rootUI, {
    title: ids.length === 1 ? '编辑标签' : '批量添加标签',
    fields: [
      label('用逗号分隔', formInput('tags', { placeholder: '写作，学习，待整理' }, existing.join('，'))),
    ],
    save: async (data) => {
      await ctx.call('meta', { ids, patch: { tags: data.get('tags') }, addTags: ids.length > 1 })
      ctx.toast('标签已更新')
    },
  })
}
function archiveTools(ctx, event) {
  const backup = async (full) => {
    const data = await ctx.call('backup', { full })
    const content = JSON.stringify(data)
    download('Gemini-' + (full ? '资料库' : '分类') + '-' + localDay() + '.json', content, 'application/json')
    ctx.toast('已准备 ' + data.chats.length + ' 条记录 · ' + fmtSize(new Blob([content]).size))
  }
  menuAt(ctx, event, [
    ['备份分类和收藏', 'download', () => backup(false)],
    ['备份资料库及正文', 'archive', () => backup(true)],
    [
      '从备份合并',
      'upload',
      async () => {
        const data = await readFile('.json', 180 * 1024 * 1024)
        if (!data) return
        if (data.type !== 'GeminiUltimate.library' || data.version !== 2)
          throw Error('请选择资料库备份，不是设置备份')
        formModal(ctx.rootUI, {
          title: '合并到当前空间',
          fields: el(
            'p',
            'confirm-body',
            '将合并 ' +
              (data.chats?.length || 0) +
              ' 条对话、' +
              (data.space?.folders?.length || 0) +
              ' 个文件夹。相同标识的分类以导入内容为准，已有消息正文优先保留。请确认来自同一个账号。',
          ),
          submit: '合并',
          save: async () => {
            const v = await ctx.call('restore', { data })
            await ctx.refreshSpace()
            ctx.toast('已合并 ' + v.chats + ' 条对话')
          },
        })
      },
    ],
    '-',
    ['管理分类规则', 'layers', () => rulesView(ctx)],
    [
      '清空正文索引',
      'trash',
      () =>
        confirmDialog(
          ctx.rootUI,
          '清空本机正文索引',
          '保留标题、标签、文件夹、笔记及收藏。重新访问后可再次收录。',
          '清空索引',
          async () => {
            await ctx.call('remove', { bodyOnly: true })
            ctx.toast('已清空本机正文索引')
          },
        ),
    ],
    [
      '清除当前空间',
      'trash',
      () =>
        confirmDialog(
          ctx.rootUI,
          '清除当前本机空间',
          '这会清除本空间里的索引、分类、用量、笔记、草稿及提示词。建议先备份。Gemini 网站的对话会保留。',
          '清除本机数据',
          async () => {
            await ctx.call('erase', { kind: 'all' })
            ctx.toast('本机空间已清除')
          },
        ),
    ],
  ])
}
function tree(ctx, life, container, selected, choose) {
  const folders = ctx.space.folders
  const grouped = new Map()
  for (const f of folders) {
    if (!grouped.has(f.parent)) grouped.set(f.parent, [])
    grouped.get(f.parent).push(f)
  }
  const create = (f, level, sub) => {
    const custom = !['*', ''].includes(f.id)
    const target = el('div', {
      class: 'row' + (selected === f.id ? ' selected' : ''),
      data: { folder: f.id },
      css: { paddingLeft: Math.min(level, 7) * 12 + 'px' },
      draggable: custom,
    })
    const toggle = sub
      ? ib(
          f.closed ? 'right' : 'down',
          f.closed ? '展开文件夹' : '折叠文件夹',
          () => ctx.task(() => ctx.edit('folder', { id: f.id, closed: !f.closed })),
          'chevron',
        )
      : el('span', 'chevron')
    const glyph = icon(f.icon || 'folder', 16)
    if (f.color) glyph.style.color = f.color
    const title = el(
      'button',
      { type: 'button', class: 'main', title: f.name, onclick: () => choose(f.id) },
      glyph,
      el('span', 'cut', f.name),
    )
    target.append(toggle, title)
    if (custom) {
      target.append(
        ib(
          'more',
          '文件夹操作',
          (e) =>
            menuAt(ctx, e, [
              ['新建子文件夹', 'plus', () => folderDialog(ctx, {}, f.id)],
              ['编辑或移动', 'pen', () => folderDialog(ctx, f)],
              ['设置自动分类', 'layers', () => ruleDialog(ctx, {}, f.id)],
              ctx.opts.features.export && [
                '导出此文件夹',
                'download',
                () => ctx.exportJob('folder', { folder: [...descendants(folders, f.id)], title: f.name }),
              ],
              '-',
              [
                '删除文件夹',
                'trash',
                () =>
                  confirmDialog(
                    ctx.rootUI,
                    '删除“' + f.name + '”',
                    '子文件夹和对话会移到上一级，原始聊天会保留。',
                    '删除文件夹',
                    async () => {
                      await ctx.edit('folder', f, true)
                      if (selected === f.id) choose(f.parent || '*')
                    },
                  ),
              ],
            ]),
          'action',
        ),
      )
      target.ondragstart = (e) => {
        e.stopPropagation()
        ctx.drag = { folder: f.id }
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', f.name)
      }
      target.ondragend = () => {
        ctx.drag = null
      }
    }
    if (f.id !== '*') {
      const clear = () => target.classList.remove('before', 'over')
      target.ondragover = (e) => {
        if (!ctx.drag || ctx.drag.folder === f.id) return
        e.preventDefault()
        e.stopPropagation()
        const first = custom && ctx.drag.folder && e.clientY - target.getBoundingClientRect().top < 12
        target.classList.toggle('before', !!first)
        target.classList.toggle('over', !first)
        e.dataTransfer.dropEffect = 'move'
      }
      target.ondragleave = (e) => {
        if (!target.contains(e.relatedTarget)) clear()
      }
      target.ondrop = (e) => {
        e.preventDefault()
        e.stopPropagation()
        const drag = ctx.drag,
          before = target.classList.contains('before')
        clear()
        ctx.drag = null
        if (!drag || drag.folder === f.id) return
        ctx.task(async () => {
          if (drag.folder)
            await ctx.edit(
              'folder',
              { id: drag.folder, parent: before ? f.parent : f.id },
              false,
              before ? f.id : undefined,
            )
          else {
            await ctx.move(drag.ids, f.id)
            ctx.toast('已移动 ' + drag.ids.length + ' 条对话')
          }
        })
      }
    }
    return target
  }
  const fragment = document.createDocumentFragment()
  fragment.append(
    create({ name: '全部对话', id: '*', icon: 'layers' }, 0),
    create({ name: '未分类', id: '', icon: 'archive' }, 0),
  )
  function fill(parent, level = 0) {
    for (const f of grouped.get(parent) || []) {
      fragment.append(create(f, level, !!grouped.get(f.id)?.length))
      if (!f.closed && level < 12) fill(f.id, level + 1)
    }
  }
  fill('')
  const scroll = container.scrollTop
  container.replaceChildren(fragment)
  container.scrollTop = scroll
}
function filtersView(ctx, params, stats, refresh) {
  const f = params.filters
  const options = (arr, zero = '全部') => Object.fromEntries([['', zero], ...arr.map((v) => [v, v])])
  const selectFilter = (key, values, name) =>
    label(
      name,
      select(values, f[key] || '', (v) => {
        f[key] = v
        refresh()
      }),
    )
  const date = (key, name) =>
    label(
      name,
      el('input', {
        type: 'date',
        value: f[key] || '',
        onchange: (e) => {
          f[key] = e.target.value
          refresh()
        },
      }),
    )
  return stack(
    el(
      'div',
      'gp-grid',
      label(
        '匹配方式',
        select({ all: '全部关键词', exact: '精确短语', fuzzy: '模糊 · 1 字差异' }, params.mode, (v) => {
          params.mode = v
          refresh()
        }),
      ),
      selectFilter('area', { '': '标题及正文', title: '仅标题', body: '仅正文' }, '搜索范围'),
      date('from', '访问日期从'),
      date('to', '到'),
      label(
        '文件夹',
        select(folderOptions(ctx.space.folders, { all: true }), params.folder, (v) => {
          params.folder = v
          refresh()
        }),
      ),
      selectFilter('tag', options(stats.tags), '标签'),
      selectFilter('model', options(stats.models), '模型'),
      selectFilter(
        'kind',
        { '': '全部', code: '代码', math: '公式', table: '表格', image: '图片', link: '链接', quote: '引用' },
        '正文类型',
      ),
      selectFilter('attachment', options(stats.attachments), '附件'),
      label(
        '状态',
        select(
          { all: '全部', star: '已收藏', pinned: '已置顶' },
          f.star ? 'star' : f.pinned ? 'pinned' : 'all',
          (v) => {
            f.star = v === 'star'
            f.pinned = v === 'pinned'
            refresh()
          },
        ),
      ),
    ),
    btn(
      '重置筛选',
      () => {
        params.filters = {}
        params.folder = '*'
        params.mode = 'all'
        refresh(true)
      },
      { icon: 'reset', cls: 'small' },
    ),
  )
}
function searchRow(ctx, c, selected, selectItem, batch, rerender) {
  const id = c.id
  const row = el('div', {
    class: 'row' + (selected.has(id) ? ' selected' : '') + (id === ctx.route?.key ? ' current' : ''),
    data: { chat: id },
    draggable: true,
  })
  const t = el(
    'span',
    'title cut',
    c.pinned ? icon('pin', 13) : null,
    c.star ? icon('star', 13) : null,
    c.title,
  )
  const meta = [
    c.visited ? stamp(c.visited) : '',
    c.count ? c.count + ' 条消息' : '仅标题',
    folderPath(ctx.space.folders, c.folder),
    ...(c.tags || []).map((v) => '#' + v),
  ]
    .filter(Boolean)
    .join(' · ')
  const content = el('span', 'stack flex', t, c.snippet ? highlight(c) : null, el('span', 'meta cut', meta))
  const main = el(
    'button',
    {
      type: 'button',
      class: 'main',
      title: c.title,
      onclick: () => (batch ? selectItem(id) : ctx.task(() => ctx.goto(c, c))),
    },
    content,
  )
  const update = async (patch) => {
    await ctx.call('meta', { ids: [id], patch })
    rerender()
  }
  const items = () => [
    [c.pinned ? '取消置顶' : '置顶', 'pin', () => update({ pinned: !c.pinned })],
    [c.star ? '取消收藏' : '收藏对话', 'star', () => update({ star: !c.star })],
    ctx.opts.features.library && ['移动到文件夹', 'folder', () => moveDialog(ctx, [id])],
    ctx.opts.features.library && ['编辑标签', 'tag', () => tagDialog(ctx, [id], c.tags)],
    ctx.opts.features.export && [
      '导出对话',
      'download',
      () => ctx.exportJob('selected', { ids: [id], title: c.title }),
    ],
    ['查看本地正文', 'book', () => localPreview(ctx, c)],
    [
      '从本机资料库移除',
      'trash',
      () =>
        confirmDialog(
          ctx.rootUI,
          '移除本机记录',
          '将移除此对话的本地索引、笔记和书签。Gemini 中的原对话会保留。',
          '移除',
          async () => {
            await ctx.call('remove', { ids: [id] })
            rerender()
          },
        ),
    ],
  ]
  if (batch)
    row.append(
      el('input', {
        type: 'checkbox',
        checked: selected.has(id),
        'aria-label': '选择 ' + c.title,
        onchange: () => selectItem(id),
      }),
    )
  row.append(
    main,
    ib('more', '对话操作', (e) => menuAt(ctx, e, items()), 'small'),
  )
  if (c.hits?.length > 1 && !batch) {
    const links = c.hits
      .filter((h) => h.mid)
      .map((h, i) => ['消息 ' + (i + 1) + ' · ' + clean(h.snippet, 45), 'chat', () => ctx.goto(c, h)])
    row.append(btn(String(c.hitCount) + ' 处', (e) => menuAt(ctx, e, links), { cls: 'small soft' }))
  }
  row.ondragstart = (e) => {
    ctx.drag = { ids: selected.has(id) ? [...selected] : [id] }
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', c.title)
  }
  row.ondragend = () => {
    ctx.drag = null
  }
  return row
}
async function localPreview(ctx, c) {
  const chat = await ctx.call('chat', { key: c.id, full: true })
  if (!chat?.messages?.length) {
    ctx.toast('尚未收录正文，请打开这条对话')
    return
  }
  const body = el(
    'div',
    'stack',
    hint('本机快照 · ' + chat.messages.length + ' 条消息，可能不含未加载的内容。'),
  )
  const d = modal(ctx.rootUI, c.title, body)
  for (const m of chat.messages) {
    body.append(
      line(
        badge(m.role === 'user' ? '你' : 'Gemini'),
        flex(),
        ib('arrow', '跳到此消息', () => {
          d.close()
          ctx.goto(c, m)
        }),
      ),
      el('div', 'gp-preview', m.md),
    )
  }
}
export function libraryWidget({ ctx, life, box, mini, args = {}, state, kind }) {
  const folderMode = kind === 'library',
    canSearch = ctx.opts.features.search
  if (mini) {
    if (folderMode) {
      const nav = el('div', 'gp-list gp-tree')
      const render = () => tree(ctx, life, nav, '', (key) => ctx.open('library', { folder: key }))
      render()
      ctx.listen(life, 'space', render)
      box.append(
        nav,
        btn('新建文件夹', () => folderDialog(ctx), { icon: 'plus', cls: 'secondary' }),
      )
    } else {
      const input = btn('搜索标题和正文', () => ctx.open('search'), { icon: 'search', cls: 'secondary full' })
      const info = el('span', 'gp-status')
      const refresh = async () => {
        if (!ctx.owner) return
        const count = await ctx.call('stats')
        if (life.active)
          info.textContent = '已见 ' + count.total + ' 个标题 · ' + count.indexed + ' 个已收录正文'
      }
      box.append(input, info)
      life.run(refresh)
      ctx.listen(life, 'progress', life.debounce(refresh, 300))
    }
    return
  }
  const params = (state[kind] ??= { q: '', mode: 'all', sort: 'newest', folder: '*', filters: {} })
  if (args.folder !== undefined) params.folder = args.folder
  if (args.star) params.filters.star = true
  const selected = new Set()
  let version = 0,
    batch = false,
    page = 0,
    haveFilters = false,
    result = null,
    stats = { total: 0, indexed: 0, tags: [], models: [], attachments: [] }
  const info = el('div', 'gp-status'),
    status = el(
      'div',
      'gp-callout',
      info,
      flex(),
      help(
        '只收录在当前本机空间里加载过的内容。日期按本机最近访问或首次收录时间筛选，模型和附件须在页面可见。',
      ),
    )
  const nav = el('div', 'gp-list gp-tree')
  const advanced = el('div', { class: 'gp-filterbox', hidden: true }),
    resultHead = el('div', 'gp-result-head')
  const list = el('div', 'gp-list'),
    bar = el('div', { class: 'gp-batch', hidden: true }),
    pager = el('div', 'line')
  const self = ctx.ref()
  const resultRows = (keepRows = false) => {
    if (!result) return
    if (keepRows) {
      for (const row of list.querySelectorAll('[data-chat]')) {
        const checked = selected.has(row.dataset.chat)
        row.classList.toggle('selected', checked)
        const input = row.querySelector('input[type=checkbox]')
        if (input) input.checked = checked
      }
    } else
      list.replaceChildren(...result.rows.map((c) => searchRow(ctx, c, selected, selectItem, batch, refresh)))
    if (!keepRows && !result.rows.length)
      list.append(
        blank(
          folderMode ? 'folder' : 'search',
          params.q ? '没有匹配的记录' : folderMode ? '此分类内暂无对话' : '暂无可检索的对话',
          params.q
            ? '可缩短关键词或清除筛选条件。'
            : folderMode
              ? '从全部对话拖入，或用下方操作添加当前对话。'
              : '先打开对话，已加载的内容才会进入本机索引。',
        ),
      )
    bar.hidden = !batch
    if (batch) {
      const ids = [...selected]
      const all = result.rows.every((r) => selected.has(r.id))
      const done = () => {
        selected.clear()
        batch = false
        refresh()
      }
      bar.replaceChildren(
        btn(all ? '取消本页' : '全选本页', () => {
          for (const r of result.rows)
            if (all) selected.delete(r.id)
            else selected.add(r.id)
          resultRows(true)
        }),
        el('strong', '', String(ids.length) + ' 条'),
        flex(),
      )
      if (ctx.opts.features.library)
        bar.append(
          ib('folder', '批量移动', () => ctx.task(() => moveDialog(ctx, ids)), 'small', {
            disabled: !ids.length,
          }),
          ib('tag', '批量添加标签', () => tagDialog(ctx, ids), 'small', { disabled: !ids.length }),
        )
      if (ctx.opts.features.export)
        bar.append(
          ib(
            'download',
            '导出所选',
            () => ctx.task(() => ctx.exportJob('selected', { ids, title: '所选对话' })),
            'small',
            { disabled: !ids.length },
          ),
        )
      bar.append(
        ib(
          'star',
          '批量收藏',
          () =>
            ctx.task(async () => {
              await ctx.call('meta', { ids, patch: { star: true } })
              done()
            }),
          'small',
          { disabled: !ids.length },
        ),
        ib('close', '结束批量选择', done, 'small'),
      )
    }
  }
  function selectItem(k) {
    if (selected.has(k)) selected.delete(k)
    else selected.add(k)
    resultRows(true)
  }
  function choose(value) {
    params.folder = value
    page = 0
    refresh(true)
  }
  const updateFilters = () =>
    advanced.replaceChildren(
      filtersView(ctx, params, stats, (reset) => {
        page = 0
        refresh(reset)
      }),
    )
  const filter = ib(
    'filter',
    '高级筛选',
    () => {
      haveFilters = !haveFilters
      advanced.hidden = !haveFilters
      filter.classList.toggle('chosen', haveFilters)
      if (haveFilters) updateFilters()
    },
    'small',
  )
  const delayed = life.debounce(() => refresh(), 180)
  const { box: query, input } = queryBox(
    canSearch ? '搜索标题或正文，空格组合关键词' : '查找对话标题',
    (v) => {
      params.q = v
      page = 0
      version++
      if (!folderMode) params.sort = v ? 'relevance' : 'newest'
      delayed()
    },
    canSearch ? filter : null,
    params.q,
  )
  const summary = async () => {
    if (!ctx.owner) return
    stats = await ctx.call('stats')
    if (!life.active) return
    const status = ctx.index
    info.textContent =
      (status?.error
        ? '收录异常 · '
        : status?.elsewhere
          ? '另一标签页收录中 · '
          : status?.working
            ? '正在收录 · '
            : '') +
      '本机 · ' +
      stats.total +
      ' 个标题 · ' +
      stats.indexed +
      ' 个含正文 · ' +
      stats.messages +
      ' 条消息'
    if (canSearch && !ctx.opts.autoIndex) info.textContent += ' · 手动收录'
  }
  async function refresh(reset = false) {
    if (!ctx.owner || !life.active) return
    if (reset === true && haveFilters) updateFilters()
    const v = ++version
    const folders = ctx.space.folders
    if (params.folder && !folders.some((f) => f.id === params.folder)) params.folder = '*'
    if (folderMode) tree(ctx, life, nav, params.folder, choose)
    const filters = { ...params.filters }
    if (!canSearch) filters.area = 'title'
    if (params.folder !== '*')
      filters.folders = params.folder ? [...descendants(folders, params.folder)] : ['']
    const size = 36
    let data
    try {
      data = await ctx.call('search', { params: { ...params, filters, offset: page * size, limit: size } })
    } catch (e) {
      if (life.active) list.replaceChildren(el('p', 'gp-error', e.message))
      return
    }
    if (!life.active || v !== version) return
    if (!data.rows.length && page > 0) {
      page = 0
      return refresh()
    }
    result = data
    resultHead.replaceChildren(
      el(
        'span',
        '',
        String(data.total) +
          (data.limited ? ' 以上' : '') +
          ' 条' +
          (params.q ? ' · ' + data.ms + ' ms' : ''),
      ),
      flex(),
      select(
        { newest: '最近访问', oldest: '较早访问', relevance: '相关性' },
        params.sort,
        (v) => {
          params.sort = v
          page = 0
          refresh()
        },
        { 'aria-label': '排序' },
      ),
      btn(
        batch ? '完成' : '多选',
        () => {
          batch = !batch
          selected.clear()
          refresh()
        },
        { cls: 'small ' + (batch ? 'chosen' : '') },
      ),
    )
    if (data.limited) resultHead.append(hint('已核验前 30,000 条候选正文，请缩小搜索范围。'))
    const pageCount = Math.ceil(data.total / size)
    const goPage = (index) => {
      page = Math.max(0, Math.min(index, pageCount - 1))
      const origin = page
      life.run(async () => {
        await refresh()
        if (!life.active || page !== origin) return
        const pane = box.closest('.gp-scroll')
        if (pane)
          pane.scrollTop = Math.max(
            0,
            pane.scrollTop + resultHead.getBoundingClientRect().top - pane.getBoundingClientRect().top - 6,
          )
        list.querySelector('[data-chat] .main')?.focus({ preventScroll: true })
      })
    }
    pager.replaceChildren()
    if (data.total > size)
      pager.append(
        ib('left', '上一页', () => goPage(page - 1), '', { disabled: page === 0 }),
        flex(),
        pageCount <= 3
          ? hint(page + 1 + ' / ' + pageCount)
          : select(
              Object.fromEntries(
                Array.from({ length: pageCount }, (_, i) => [String(i), i + 1 + ' / ' + pageCount]),
              ),
              String(page),
              (v) => goPage(Number(v)),
              { 'aria-label': '跳到搜索结果页', class: 'gp-pager-select' },
            ),
        flex(),
        ib('right', '下一页', () => goPage(page + 1), '', { disabled: (page + 1) * size >= data.total }),
      )
    resultRows()
  }
  if (folderMode)
    box.append(
      line(
        btn('新建文件夹', () => folderDialog(ctx, {}, params.folder === '*' ? '' : params.folder), {
          icon: 'plus',
          cls: 'secondary flex',
        }),
        ib('layers', '自动分类', () => rulesView(ctx)),
        ib('archive', '备份、合并与清理', (e) => archiveTools(ctx, e)),
      ),
      nav,
    )
  box.append(query, advanced)
  if (!folderMode && canSearch && !ctx.route?.shared)
    box.append(
      accountSearch(ctx, life, input, async () => {
        page = 0
        await summary()
        await refresh()
      }),
    )
  if (canSearch) {
    if (ctx.forceIndex && ctx.route?.key)
      status.append(
        ib(
          'reset',
          '立即收录当前对话',
          () =>
            ctx.task(async () => {
              await ctx.forceIndex()
              await summary()
              await refresh()
            }),
          'small',
        ),
      )
    box.append(status)
  }
  if (folderMode && self)
    box.append(
      btn(
        '将当前对话移入…',
        () =>
          ctx.task(async () => {
            await ctx.catalogNow?.()
            await moveDialog(ctx, [self.id])
          }),
        { icon: 'folderOpen', cls: 'soft full' },
      ),
    )
  box.append(resultHead, bar, list, pager)
  const rerun = life.debounce(() => {
    life.run(summary)
    life.run(refresh)
  }, 180)
  ctx.listen(life, 'space', () => {
    if (folderMode) tree(ctx, life, nav, params.folder, choose)
    rerun()
  })
  ctx.listen(life, 'owner', rerun)
  ctx.listen(life, 'recordChanged', (area) => {
    if (['restore', 'erase', 'index', 'catalog', 'meta'].includes(area)) rerun()
  })
  ctx.listen(life, 'progress', life.debounce(summary, 400))
  life.run(summary)
  life.run(refresh)
  if (!folderMode) life.frame(() => input.focus({ preventScroll: true }))
  if (args.create) life.frame(() => folderDialog(ctx))
}
