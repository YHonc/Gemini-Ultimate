import base from '../shared/base.css'
import css from './settings.css'
import {
  el,
  icon,
  btn,
  ib,
  line,
  stack,
  hint,
  select,
  sheet,
  label,
  toggle,
  help,
  notice,
  formModal,
  confirmDialog,
  readFile,
  badge,
} from '../shared/ui.js'
import {
  defaults,
  readingPreset,
  normalizeOptions,
  patchOptions,
  modules,
  THEMES,
  MODES,
  widgets,
  dimensions,
  COLORS,
  defaultLook,
  baseLayout,
  actions,
  commands,
  keyDefaults,
} from '../shared/config.js'
import { clean, id, rpc, unique, shortcut, download, localDay } from '../shared/util.js'
import { darkLook, themeVars, customRules } from '../content/theme.js'
import { useLanguage, currentLanguage } from '../shared/locale.js'

sheet(document, base + '\n' + css)
const toast = notice(document.body)
const navigation = {
  general: ['常用设置', 'settings'],
  theme: ['主题与排版', 'sun'],
  panel: ['工作台布局', 'panel'],
  reading: ['阅读与复制', 'book'],
  quota: ['模型与用量', 'pie'],
  selection: ['划词操作', 'quote'],
  keys: ['快捷键', 'keyboard'],
  data: ['数据与隐私', 'lock'],
}
const fragment = () => location.hash.slice(1)
let page = Object.hasOwn(navigation, fragment()) ? fragment() : 'general'
let opts = normalizeOptions(defaults),
  timer,
  queue = {},
  saving = 0,
  previewApply,
  repaint = false
const nav = el('nav', { 'aria-label': '设置分类' })
const foot = el('div', 'side-end')
const side = el(
  'aside',
  'side',
  el('div', 'brand', el('img', { src: 'icon/48.png', alt: '' }), 'Gemini Ultimate'),
  nav,
  foot,
)
const status = el('span', { class: 'saved', role: 'status' })
const main = el('main', 'main')
const layout = el('div', 'layout', side, main)
document.body.append(layout)
const guard =
  (fn) =>
  async (...args) => {
    try {
      await fn(...args)
    } catch (e) {
      toast(e.message, 'error')
    }
  }
function showSaved(state = 'saved', message = '') {
  status.classList.toggle('error', state === 'error')
  status.replaceChildren(
    icon(state === 'error' ? 'info' : state === 'saving' ? 'history' : 'check', 15),
    message || { saving: '保存中…', saved: '已保存在本机', error: '保存失败' }[state],
  )
}
function useTheme() {
  document.documentElement.toggleAttribute(
    'data-dark',
    darkLook(opts.features.theme ? opts.look : { theme: 'native' }),
  )
}
function mergePatch(left, right) {
  const v = { ...left, ...right }
  for (const k of [
    'features',
    'layout',
    'look',
    'keys',
    'reader',
    'quota',
    'exportPrefs',
    'page',
    'activity',
  ])
    if (right[k]) v[k] = { ...left[k], ...right[k] }
  if (right.look?.colors) v.look.colors = { ...left.look?.colors, ...right.look.colors }
  return v
}
async function flush() {
  clearTimeout(timer)
  if (!Object.keys(queue).length) return
  const patch = queue
  queue = {}
  saving++
  try {
    const fresh = await rpc('settings', { patch })
    if (saving === 1 && !Object.keys(queue).length) {
      opts = fresh
      showSaved()
    }
  } catch (e) {
    showSaved('error')
    toast('保存失败 · ' + e.message, 'error')
    const current = await chrome.storage.local.get('prefs')
    opts = normalizeOptions(current.prefs)
    draw()
  } finally {
    saving--
  }
}
function change(patch, rerender = false, slow = false) {
  opts = patchOptions(opts, patch)
  queue = mergePatch(queue, patch)
  clearTimeout(timer)
  useTheme()
  showSaved('saving')
  if (rerender) draw(true)
  else previewApply?.()
  if (slow) timer = setTimeout(flush, 95)
  else return flush()
}
const row = (name, control, tip) =>
  el('div', 'setting-row', el('span', 'label', name, tip ? help(tip) : null), control)
const rows = (...items) => el('div', 'rows', items)
const group = (...items) => el('div', 'group', items)
const buttons = (...items) => el('div', 'actions', items)
const section = (title, ...items) =>
  el('section', '', el('hgroup', '', el('h2', '', title)), el('div', 'section-body', items))
const callout = (...contents) => el('div', 'callout', icon('info', 16), el('div', '', contents))
const sw = (name, key, tip) => toggle(name, opts[key], (value) => change({ [key]: value }), tip)
const file = (prefix, type, value) =>
  download(
    'Gemini-Ultimate-' + prefix + '-' + localDay() + '.json',
    JSON.stringify({ type, version: 1, value }, null, 2),
    'application/json',
  )
function rangeField(name, min, max, value, step, unit, fn) {
  const output = el('output', '', value + unit)
  const input = el('input', {
    type: 'range',
    min,
    max,
    step,
    value,
    'aria-label': name,
    oninput: (e) => {
      const n = Number(e.target.value)
      output.value = n + unit
      fn(n)
    },
  })
  return row(name, el('div', 'range', input, output))
}
function switches(names = Object.keys(modules)) {
  return el(
    'div',
    'feature-grid',
    names.map((k) =>
      toggle(modules[k], opts.features[k], (v) => change({ features: { [k]: v } }), '', {
        data: { module: k },
      }),
    ),
  )
}
const selectField = (name, values, value, fn, tip) =>
  row(name, select(values, value, fn, { 'aria-label': name }), tip)
function general() {
  const modes = el(
    'div',
    'modes',
    Object.entries(MODES).map(([key, name]) =>
      btn(name, () => change({ mode: key }, true), {
        cls: opts.mode === key ? 'chosen' : 'secondary',
        attrs: { 'aria-pressed': String(opts.mode === key) },
      }),
    ),
  )
  const description = {
    auto: '根据对话长度与内容密度选择策略，短对话保留原生布局。',
    native: '停止离屏布局优化，保留已启用的其他增强。',
    balanced: '保留最近 8 条消息的原生渲染，降低较早回答的布局开销。',
    fast: '保留最近 4 条消息，长回答按段落启用离屏布局。',
    extreme: '保留最近 2 条消息，同时处理较早的提问和回答。大幅滚动时可能出现短暂的重新排版。',
  }
  return [
    section('长对话渲染', modes, hint(description[opts.mode])),
    section(
      '快捷偏好',
      rows(
        selectField(
          '界面语言',
          { 'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English' },
          opts.language,
          guard(async (language) => {
            await useLanguage(language)
            await change({ language }, true)
          }),
        ),
        selectField('页面主题', THEMES, opts.look.theme, (theme) => change({ look: { theme } }, true)),
        toggle(
          '显示页面快捷栏',
          opts.layout.showHandle,
          (v) => change({ layout: { showHandle: v } }),
          '隐藏后仍可用弹窗或快捷键打开工作台。',
        ),
        sw('在原生导航中显示文件夹', 'showFolders'),
        sw(
          '加载期间预览最近两条消息',
          'loadingPreview',
          '网页仍在加载时，从当前账号的本机索引读取本对话末尾的文字。网页消息出现后立即收起。',
        ),
        sw(
          '在空输入框键入 // 查找提示词',
          'quickPrompts',
          '输入名称或标签过滤。方向键选择，回车或 Tab 插入，Esc 退出。不会代发消息。',
        ),
        sw('自动收录已加载的正文', 'autoIndex', '仅在启用正文索引与搜索时生效。关闭后可以在工作台手动收录。'),
      ),
    ),
    section(
      '功能模块',
      buttons(
        btn(
          opts.beforeReading ? '恢复切换前的功能' : '轻量阅读',
          () => {
            const apply = () => change(readingPreset(opts), true)
            if (opts.beforeReading) return apply()
            formModal(document.body, {
              title: '轻量阅读',
              fields: el(
                'p',
                'confirm-body',
                '保留工作台、自动渲染优化、阅读、划词、复制与快捷键。暂停主题、索引、模型用量等其他增强，关闭阅读进度和输入记录。已有资料保留，可随时恢复之前的开关。',
              ),
              submit: '切换',
              save: apply,
            })
          },
          { icon: 'book', cls: 'soft', attrs: { 'data-preset': 'reading' } },
        ),
        btn(
          '恢复默认开关',
          () =>
            change(
              {
                features: { ...defaults.features },
                beforeReading: null,
                ...(opts.beforeReading
                  ? {
                      reader: { restore: defaults.reader.restore },
                      mode: defaults.mode,
                      keepHistory: defaults.keepHistory,
                    }
                  : {}),
              },
              true,
            ),
          {
            icon: 'reset',
            cls: 'secondary',
          },
        ),
      ),
      switches(),
    ),
  ]
}
function presetBlock(kind) {
  const isTheme = kind === 'look',
    array = isTheme ? 'looks' : 'layouts',
    noun = isTheme ? '主题' : '布局'
  const items = opts[array]
  const add = () =>
    formModal(document.body, {
      title: '保存' + noun + '预设',
      fields: label(
        '名称',
        el('input', {
          name: 'name',
          required: true,
          maxlength: 30,
          placeholder: isTheme ? '例如：晚间阅读' : '例如：论文工作台',
        }),
      ),
      save: async (data) => {
        const name = clean(data.get('name'), 30)
        if (!name) throw Error('请输入名称')
        const list = [
          { name, value: structuredClone(opts[kind]) },
          ...items.filter((p) => p.name !== name),
        ].slice(0, 24)
        await change({ [array]: list }, true)
      },
    })
  return stack(
    el(
      'div',
      'presets',
      items.map((item, i) =>
        el(
          'div',
          'preset',
          btn(item.name, () => change({ [kind]: item.value }, true)),
          ib(
            'close',
            '删除预设 ' + item.name,
            () => change({ [array]: items.filter((_, j) => i !== j) }, true),
            'small',
          ),
        ),
      ),
    ),
    buttons(
      btn('保存当前' + noun, add, { icon: 'plus', cls: 'secondary' }),
      btn(
        '恢复默认' + noun,
        () => change({ [kind]: structuredClone(isTheme ? defaultLook : baseLayout) }, true),
        { icon: 'reset', cls: 'secondary' },
      ),
      isTheme && btn('导出主题', () => file('主题', 'GeminiUltimate.theme', opts.look), { icon: 'download' }),
      isTheme &&
        btn(
          '导入主题',
          guard(async () => {
            const raw = await readFile('.json', 1 << 20)
            if (!raw) return
            if (
              raw.type !== 'GeminiUltimate.theme' ||
              !raw.value?.theme ||
              !Object.hasOwn(THEMES, raw.value.theme)
            )
              throw Error('请选择 Gemini Ultimate 主题文件')
            customRules(raw.value.css || '')
            formModal(document.body, {
              title: '应用导入的主题',
              fields: el(
                'p',
                'confirm-body',
                THEMES[raw.value.theme] + (raw.value.css ? '，包含自定义 CSS。确认来源可信后再应用。' : ''),
              ),
              submit: '应用',
              save: () => change({ look: raw.value }, true),
            })
          }),
          { icon: 'upload' },
        ),
    ),
  )
}
import { displayControls } from '../shared/display.js'
function lookPage() {
  const x = opts.look
  const look = (key, value, rerender = false, slow = false) =>
    change({ look: { [key]: value } }, rerender, slow)
  const cards = el('div', 'theme-grid')
  for (const [key, name] of Object.entries(THEMES)) {
    const style = { ...x, theme: key }
    const colors = themeVars(style, darkLook(style))
    const swatch = el(
      'div',
      'swatch',
      el('div', 'menu-demo', el('i'), el('i'), el('i')),
      el('div', 'wire', el('b'), el('i'), el('i'), el('i'), el('em')),
    )
    for (const [k, v] of Object.entries({
      bg: colors.bg,
      fg: colors.answer,
      side: colors.left,
      bubble: colors.bubble,
    }))
      swatch.style.setProperty('--demo-' + k, v)
    const card = el(
      'button',
      {
        type: 'button',
        class: 'theme-card ' + key,
        'aria-pressed': String(key === x.theme),
        'aria-label': name,
        onclick: () => look('theme', key, true),
      },
      swatch,
      el('span', 'caption', name, key === x.theme ? icon('check', 16) : null),
    )
    cards.append(card)
  }
  const bubble = el('div', 'user', '如何把长对话整理成笔记？')
  const title = el('strong', '', '先从一个问题开始')
  const code = el('code', '', 'Markdown')
  const answer = el('p', '', '打开目录找到关键回答，选中要点添加书签，再导出为 ', code, '。')
  const sample = el('div', 'sample', el('span', 'sample-label', '排版预览'), bubble, title, answer)
  previewApply = () => {
    const x = opts.look,
      v = themeVars(x, darkLook(x))
    Object.assign(sample.style, {
      background: v.bg,
      color: v.answer,
      fontFamily: v.family,
      fontSize: x.fontSize + 'px',
      lineHeight: String(x.leading),
      fontWeight: String(x.weight),
      gap: Math.min(x.gap, 20) + 'px',
    })
    Object.assign(bubble.style, {
      background: v.bubble,
      borderRadius: x.radius + 'px',
      color: v.text,
      alignSelf: x.align === 'right' ? 'end' : 'start',
    })
    Object.assign(title.style, { color: v.heading, fontSize: '1.12em' })
    Object.assign(code.style, { background: v.code, color: v.inline })
  }
  previewApply()
  const ranges = Object.entries(dimensions).map(([k, [name, min, max, , unit, step = 1]]) =>
    rangeField(name, min, max, x[k], step, unit, (v) => look(k, v, false, true)),
  )
  const typography = rows(
    selectField(
      '字体',
      {
        system: '系统界面字体',
        sans: '无衬线',
        serif: '衬线 / 宋体',
        mono: '等宽',
        custom: '指定已安装字体',
      },
      x.font,
      (v) => look('font', v, true),
    ),
    x.font === 'custom' &&
      row(
        '字体名称',
        el('input', {
          maxlength: 90,
          value: x.fontCustom,
          placeholder: 'Microsoft YaHei',
          onchange: (e) => look('fontCustom', e.target.value),
        }),
      ),
    selectField('用户消息对齐', { right: '靠右', left: '靠左' }, x.align, (v) => look('align', v)),
    selectField(
      '代码高亮配色',
      { auto: '跟随主题', paper: '纸白', night: '深夜', forest: '松林' },
      x.codeTheme,
      (v) => look('codeTheme', v),
    ),
    ranges,
  )
  const content = [
    section(
      '配色方案',
      cards,
      x.theme === 'native'
        ? hint('原生模式保留 Gemini 自身的样式。你可以先调整偏好，再切换到其他主题。')
        : sample,
    ),
  ]
  if (x.theme === 'custom') {
    const colors = el(
      'div',
      'colors',
      Object.entries(COLORS).map(([k, [name]]) => {
        const hex = el('code', '', x.colors[k])
        const chip = el('input', {
          type: 'color',
          value: x.colors[k],
          'aria-label': name,
          oninput: (e) => {
            hex.textContent = e.target.value
            change({ look: { colors: { [k]: e.target.value } } }, false, true)
          },
        })
        return el('label', 'color-row', chip, name, hex)
      }),
    )
    const editor = el(
      'textarea',
      {
        class: 'advanced-css',
        spellcheck: false,
        rows: 6,
        placeholder: 'message-content .markdown h2 { letter-spacing: 0; }',
        'aria-label': '自定义 CSS',
      },
      x.css,
    )
    const alert = el('span', 'hint')
    content.push(
      section('自定义颜色', colors),
      section(
        '自定义 CSS',
        editor,
        line(
          btn(
            '校验并应用',
            async () => {
              try {
                customRules(editor.value)
                await look('css', editor.value)
                alert.textContent = '样式已应用'
                alert.className = 'hint'
              } catch (e) {
                alert.textContent = e.message
                alert.className = 'form-error'
              }
            },
            { cls: 'secondary' },
          ),
          alert,
        ),
        hint('支持本地样式规则。外部资源、@ 规则与脚本会被拒绝。'),
      ),
    )
  }
  content.push(
    section('页面显示', displayControls(opts.page, (_, patch) => change({ page: patch })).outer),
    section('排版与间距', typography),
    section('主题预设', presetBlock('look')),
  )
  return content
}
function sortable(keys, labelOf, make, save) {
  let drag
  const move = (key, index) => {
    const next = keys.filter((k) => k !== key)
    next.splice(index, 0, key)
    save(next)
  }
  return el(
    'div',
    'panel-settings',
    keys.map((key, i) => {
      const row = el(
        'div',
        { class: 'reorder', draggable: true },
        el('span', 'handle', icon('grab', 16)),
        make(key),
        ib('up', '上移 ' + labelOf(key), () => move(key, i - 1), 'small', { disabled: i === 0 }),
        ib('down', '下移 ' + labelOf(key), () => move(key, i + 1), 'small', {
          disabled: i === keys.length - 1,
        }),
      )
      row.ondragstart = (e) => {
        drag = key
        e.dataTransfer.setData('text/plain', labelOf(key))
      }
      row.ondragover = (e) => {
        if (drag) {
          e.preventDefault()
          row.classList.add('drag-over')
        }
      }
      row.ondragleave = () => row.classList.remove('drag-over')
      row.ondrop = (e) => {
        e.preventDefault()
        if (drag) move(drag, i)
        drag = null
        row.classList.remove('drag-over')
      }
      row.ondragend = () => {
        drag = null
      }
      return row
    }),
  )
}
function panelPage() {
  const x = opts.layout,
    update = (patch, redraw = false, slow = false) => change({ layout: patch }, redraw, slow)
  const set = (array, k, on) => (on ? unique([...array, k]) : array.filter((t) => t !== k))
  return [
    section(
      '显示方式',
      rows(
        selectField(
          '停靠方式',
          { float: '浮动', pin: '固定在右侧' },
          x.mode,
          (v) => update({ mode: v }),
          '窄屏会自动改为浮动，不挤压聊天输入框。',
        ),
        rangeField('工作台宽度', 292, 620, x.width, 2, 'px', (v) => update({ width: v }, false, true)),
        selectField('快捷栏位置', { right: '页面右侧', left: '页面左侧' }, x.edge, (v) =>
          update({ edge: v }),
        ),
        toggle('进入 Gemini 时展开', x.startOpen, (v) => update({ startOpen: v })),
        toggle('鼠标移出后自动收起', x.hide, (v) => update({ hide: v })),
        toggle('显示页面快捷栏', x.showHandle, (v) => update({ showHandle: v })),
      ),
    ),
    section(
      '总览内容与顺序',
      sortable(
        x.order,
        (k) => widgets[k],
        (k) => [
          toggle(widgets[k], !x.hidden.includes(k), (v) =>
            update({ hidden: set(opts.layout.hidden, k, !v) }),
          ),
          el(
            'label',
            'field-name',
            el('input', {
              type: 'checkbox',
              checked: x.collapsed.includes(k),
              onchange: (e) => update({ collapsed: set(opts.layout.collapsed, k, e.target.checked) }),
            }),
            '折叠',
          ),
        ],
        (order) => update({ order }, true),
      ),
    ),
    section('布局预设', presetBlock('layout')),
  ]
}
function readerPage() {
  const x = opts.reader,
    update = (patch) => change({ reader: patch })
  const feature = (key, title, tip) =>
    toggle(title, opts.activity[key], (v) => change({ activity: { [key]: v } }), tip, {
      data: { activity: key },
    })
  return [
    section(
      '消息信息与用量',
      rows(
        toggle('字数与生成统计', opts.features.stats, (v) => change({ features: { stats: v } })),
        feature(
          'timestamps',
          '提问和回答的详细时间',
          '显示网页时间或本机确认的发送、完成时间，精确到秒。缺失的历史时间不会补写。',
        ),
        feature('elapsed', '每条回答的耗时', '记录本机观察到的发送至生成结束的用时。未完整观察时保留未知。'),
        feature('tokens', '估算 Token', '只统计已加载的正文，无法反映隐藏推理或服务端计费。'),
        feature('thoughts', '思考步骤入口', '通过回答的原生菜单打开 Gemini 公开的思考步骤。'),
        feature('summary', '输入框下方的对话汇总', '显示轮次、已记录的累计耗时、Token 粗估与官方额度快照。'),
      ),
    ),
    section(
      '阅读进度',
      rows(
        toggle('返回对话时恢复阅读位置', x.restore, (v) => update({ restore: v })),
        toggle(
          '在消息工具栏显示时间',
          x.showTime,
          (v) => update({ showTime: v }),
          '仅在网页提供消息时间时显示，悬停可查看完整日期。',
        ),
        toggle(
          '生成中上翻时保留阅读位置',
          x.hold,
          (v) => update({ hold: v }),
          '只在你主动向上滚动时启用。点“跟随回答”恢复。',
        ),
        row(
          '自动收起长回答',
          group(
            el('input', {
              type: 'number',
              value: x.collapse,
              min: 0,
              max: 200000,
              step: 500,
              'aria-label': '自动折叠字符阈值',
              css: { width: '108px' },
              onchange: (e) => update({ collapse: +e.target.value }),
            }),
            hint('字符，0 关闭'),
          ),
        ),
      ),
    ),
    section(
      '代码与公式',
      rows(
        toggle(
          '为未着色的代码补充语法高亮',
          x.highlight,
          (v) => update({ highlight: v }),
          '仅处理视口附近的纯文本代码，不修改源码或网站已有高亮。',
        ),
        toggle('默认换行显示代码', x.wrap, (v) =>
          update({ wrap: v, numbers: v ? false : opts.reader.numbers }).then(() => draw(true)),
        ),
        toggle(
          '默认显示代码行号',
          x.numbers,
          (v) => update({ numbers: v, wrap: v ? false : opts.reader.wrap }).then(() => draw(true)),
          '按源码行编号，与自动换行互斥。',
        ),
        selectField(
          '单击公式复制',
          { latex: 'LaTeX 源码', markdown: 'Markdown 公式', mathml: 'MathML 源码', rich: 'MathML 富文本' },
          opts.mathMode,
          (mathMode) => change({ mathMode }),
        ),
      ),
    ),
    section('可用工具', switches(['copy', 'math', 'tables', 'code', 'export', 'reading', 'assets'])),
    callout(
      '公式右键菜单可临时选择格式。按住 Shift 再单击右键，使用原生菜单。下载的 CSV 和 TSV 会对可能被表格软件执行的文本加上前导单引号。',
    ),
  ]
}
function quotaPage() {
  const q = opts.quota
  return [
    section(
      '额度显示',
      rows(
        selectField(
          '显示位置',
          {
            sidebar: '右侧工作台',
            model: '模型选择器旁',
            input: '输入框附近',
            left: '左侧导航',
            popup: '仅扩展弹窗',
          },
          q.position,
          (v) => change({ quota: { position: v } }),
        ),
        selectField(
          '显示样式',
          { compact: '简洁', numbers: '数字', percent: '百分比', bar: '进度条', detail: '详细信息' },
          q.style,
          (v) => change({ quota: { style: v } }),
        ),
        toggle('低额度、耗尽与恢复提醒', q.alerts, (v) => change({ quota: { alerts: v } })),
        rangeField('剩余额度预警阈值', 0, 100, q.warn, 1, '%', (v) =>
          change({ quota: { warn: v } }, false, true),
        ),
      ),
    ),
    section(
      '模型选择',
      rows(
        sw(
          '自动恢复已指定的模型',
          'autoModel',
          '通过 Gemini 原生菜单尝试一次。指定项不可用时停止，并由你决定下一步。',
        ),
        row(
          '默认、会话与备用模型',
          btn(
            '在 Gemini 中管理',
            guard(async () => {
              const t = await chrome.tabs.create({ url: 'https://gemini.google.com/app#gu-open=model' })
              return !!t.id
            }),
            { icon: 'arrow', cls: 'secondary' },
          ),
        ),
      ),
    ),
    section(
      '如何读取额度',
      callout(
        '在 Gemini 中打开“设置 → 用量限制”。扩展只读取可辨认的面板和提示，保留观察时间。模型列表来自页面。若仅有百分比，不推算聊天次数。',
      ),
      rows(
        row('官方用量面板', badge('网页快照', 'good')),
        row('限额或重置通知', badge('网页提示')),
        row('自己输入总量和已用量', badge('手动估算')),
        row('没有可靠信号', badge('未知')),
      ),
      hint(
        '统计限于本机当前空间，可能漏掉其他设备、浏览器或未确认提交的操作。发送记录不会直接计入官方消耗。',
      ),
      el(
        'a',
        {
          href: 'https://support.google.com/gemini/answer/16275805?hl=zh-CN',
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        'Google 关于用量限制的说明 ↗',
      ),
    ),
  ]
}
function selectionPage() {
  const custom = opts.selectionCustom
  const name = (k) => actions[k] || custom.find((c) => c.id === k)?.name || '自定义操作'
  const keys = unique([...opts.selectionOrder, ...Object.keys(actions), ...custom.map((c) => c.id)])
  const dialog = (entry = {}) =>
    formModal(document.body, {
      title: entry.id ? '编辑操作' : '新建划词操作',
      fields: [
        label(
          '菜单名称',
          el('input', {
            name: 'name',
            required: true,
            maxlength: 22,
            value: entry.name || '',
            placeholder: '例如：校对',
          }),
        ),
        label(
          '提示词',
          el(
            'textarea',
            {
              name: 'body',
              required: true,
              maxlength: 6000,
              rows: 6,
              placeholder: '请校对下面这段话：\n\n{{引用}}',
            },
            entry.body || '',
          ),
        ),
        hint('{{选中内容}} 表示原文，{{引用}} 表示带引用标记的原文。没有占位符时会自动附上引用。'),
      ],
      save: (data) => {
        const key = entry.id || id()
        return change(
          {
            selectionCustom: [
              ...custom.filter((c) => c.id !== key),
              { id: key, ...Object.fromEntries(data) },
            ],
            selectionOrder: unique([...opts.selectionOrder, key]),
          },
          true,
        )
      },
    })
  return [
    section(
      '触发方式',
      rows(
        selectField(
          '菜单出现时机',
          { auto: '选中回答后显示', key: '仅使用快捷键' },
          opts.selectionTrigger,
          (v) => change({ selectionTrigger: v }),
        ),
      ),
      hint('菜单按顺序优先显示前四项，窄屏显示前两项，其余收进更多操作。'),
    ),
    section(
      '菜单顺序',
      sortable(
        keys,
        name,
        (k) => [
          toggle(name(k), opts.selectionOrder.includes(k), (v) =>
            change({ selectionOrder: keys.filter((t) => (t === k ? v : opts.selectionOrder.includes(t))) }),
          ),
          !Object.hasOwn(actions, k) &&
            ib('pen', '编辑 ' + name(k), () => dialog(custom.find((c) => c.id === k)), 'small'),
          !Object.hasOwn(actions, k) &&
            ib(
              'trash',
              '删除 ' + name(k),
              () =>
                confirmDialog(document.body, '删除划词操作', name(k), '删除', () =>
                  change(
                    {
                      selectionCustom: custom.filter((c) => c.id !== k),
                      selectionOrder: opts.selectionOrder.filter((t) => t !== k),
                    },
                    true,
                  ),
                ),
              'small',
            ),
        ],
        (order) => change({ selectionOrder: order.filter((k) => opts.selectionOrder.includes(k)) }, true),
      ),
      buttons(
        btn('新建操作', () => dialog(), { icon: 'plus', cls: 'secondary' }),
        btn('恢复默认顺序', () => change({ selectionOrder: defaults.selectionOrder }, true), {
          icon: 'reset',
        }),
      ),
    ),
  ]
}
function keysPage() {
  function listen(button, key) {
    button.classList.add('recording')
    button.textContent = '按下组合键'
    const stop = () => {
      button.classList.remove('recording')
      button.textContent = opts.keys[key] || '未设置'
      button.onkeydown = null
      button.onblur = null
    }
    button.onblur = stop
    button.onkeydown = (e) => {
      if (e.key === 'Tab') return stop()
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return stop()
      const code = shortcut(e)
      if (!code) return
      if (!e.altKey && !e.ctrlKey && !e.metaKey) {
        toast('至少包含 Ctrl、Alt 或 Meta', 'error')
        return
      }
      const conflict = Object.keys(opts.keys).find((k) => k !== key && opts.keys[k] === code)
      if (conflict) {
        toast('已用于“' + commands[conflict] + '”', 'error')
        return
      }
      change({ keys: { [key]: code } })
      stop()
    }
  }
  return [
    section(
      'Gemini 页面快捷键',
      rows(
        Object.entries(commands).map(([k, name]) =>
          row(
            name,
            group(
              btn(opts.keys[k] || '未设置', (e) => listen(e.currentTarget, k), {
                cls: 'chip-key',
                title: '重新设置 ' + name,
              }),
              ib('close', '清除 ' + name, () => change({ keys: { [k]: '' } }, true), 'small'),
            ),
          ),
        ),
      ),
      buttons(
        btn('恢复默认快捷键', () => change({ keys: keyDefaults }, true), { icon: 'reset', cls: 'secondary' }),
      ),
      hint('点击组合键再按新快捷键，Esc 退出录入。系统和浏览器保留的快捷键可能优先响应。'),
    ),
  ]
}
function dataPage() {
  const backup = () => file('设置', 'GeminiUltimate.settings', opts)
  const restore = guard(async () => {
    const data = await readFile('.json', 3 * 1024 * 1024)
    if (!data) return
    if (data.type !== 'GeminiUltimate.settings' || !data.value?.features || data.version !== 1)
      throw Error('请选择 Gemini Ultimate 设置备份')
    const next = normalizeOptions(data.value)
    for (const v of [next.look, ...next.looks.map((t) => t.value)]) customRules(v.css)
    formModal(document.body, {
      title: '恢复设置',
      fields: el(
        'p',
        'confirm-body',
        '替换功能开关、主题、工作台布局和快捷键。对话资料不受影响。' +
          (next.look.css ? '此备份包含自定义 CSS。' : ''),
      ),
      submit: '恢复',
      save: () => change(next, true),
    })
  })
  return [
    section(
      '本机数据',
      rows(
        sw('自动收录已加载的正文', 'autoIndex'),
        selectField(
          '旧对话正文保留时间',
          { 0: '长期保留', 7: '7 天', 30: '30 天', 90: '90 天', 365: '365 天' },
          String(opts.retention),
          (v) => {
            if (v === '0') return change({ retention: 0 })
            const dlg = confirmDialog(
              document.body,
              '更改本机保留时间',
              '下次打开时清除超过 ' + v + ' 天未访问的正文索引。已收藏、置顶的对话和分类信息会保留。',
              '应用',
              () => change({ retention: +v }),
            )
            dlg.box.addEventListener('close', () => draw(true), { once: true })
          },
        ),
        toggle('自动保存输入草稿', opts.features.drafts, (v) => change({ features: { drafts: v } })),
        sw('空白输入框自动恢复草稿', 'restoreDraft'),
        sw(
          '额外保留最近输入内容',
          'keepHistory',
          '仅保存已识别的提交，保留约 30 天。关闭后不再追加，已存内容可在工作台清除。',
        ),
      ),
    ),
    section(
      '设置备份与恢复',
      buttons(
        btn('导出设置', backup, { icon: 'download', cls: 'secondary' }),
        btn('导入设置', restore, { icon: 'upload', cls: 'secondary' }),
        btn(
          '恢复默认设置',
          () =>
            confirmDialog(
              document.body,
              '恢复默认设置',
              '清除自定义主题、布局预设、划词操作和快捷键。不会删除本机对话。',
              '恢复默认',
              async () => {
                opts = await rpc('settings', { reset: true })
                draw(true)
              },
            ),
          { icon: 'reset' },
        ),
      ),
      hint('设置文件不包含对话和账号数据。资料库的备份、合并与清除入口位于“工作台 → 文件夹 → 备份”中。'),
    ),
    section(
      '数据边界',
      callout(
        '所有设置与索引只存放在此浏览器配置中。页面可辨认的账号标记经本机加盐摘要后分区，未识别时使用临时空间。手动空间需要你自行区分。备份文件是明文，请妥善保管。',
      ),
      rows(
        row('扩展权限', badge('storage', 'good')),
        row('运行网站', el('code', '', 'gemini.google.com')),
        row('当前版本', badge(chrome.runtime.getManifest().version)),
      ),
    ),
  ]
}
const sections = {
  general,
  theme: lookPage,
  panel: panelPage,
  reading: readerPage,
  quota: quotaPage,
  selection: selectionPage,
  keys: keysPage,
  data: dataPage,
}
function draw(keep = false) {
  const top = scrollY
  if (opts.language !== currentLanguage()) {
    useLanguage(opts.language)
      .then(() => draw(keep))
      .catch((e) => toast(e.message, 'error'))
    return
  }
  document.title = navigation[page][0] + ' · Gemini Ultimate'
  previewApply = null
  useTheme()
  nav.replaceChildren(
    ...Object.entries(navigation).map(([k, [name, glyph]]) =>
      btn(
        name,
        () => {
          if (page !== k) location.hash = k
        },
        {
          icon: glyph,
          cls: k === page ? 'chosen' : '',
          attrs: { 'aria-current': k === page ? 'page' : null, data: { tab: k } },
        },
      ),
    ),
  )
  foot.replaceChildren(
    toggle('启用增强', opts.enabled, (v) => change({ enabled: v }, true)),
    hint('v' + chrome.runtime.getManifest().version + ' · 仅限 Gemini 网页'),
  )
  const header = el('header', '', el('h1', '', navigation[page][0]), status)
  main.replaceChildren(header)
  if (!opts.enabled)
    main.append(el('div', 'callout safe', icon('info', 18), '增强已暂停，修改偏好后可随时恢复。'))
  main.append(...sections[page]())
  if (!saving && !timer) showSaved()
  scrollTo(0, keep ? top : 0)
}
window.addEventListener('hashchange', () => {
  page = Object.hasOwn(navigation, fragment()) ? fragment() : 'general'
  draw()
})
window.addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush()
})
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => draw(true))
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.prefs || saving || Object.keys(queue).length) return
  const value = normalizeOptions(changes.prefs.newValue)
  if (JSON.stringify(value) === JSON.stringify(opts)) return
  opts = value
  if (document.activeElement?.matches('textarea,input[type=text]')) repaint = true
  else draw(true)
})
document.addEventListener('focusout', () => {
  if (repaint) {
    repaint = false
    draw(true)
  }
})
rpc('settings')
  .then(async (v) => {
    opts = v
    await useLanguage(v.language)
    showSaved()
    draw()
  })
  .catch((e) => {
    main.replaceChildren(el('div', 'form-error', e.message))
  })
