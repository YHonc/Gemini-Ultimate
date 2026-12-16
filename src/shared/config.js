import { clamp, parseColor, text, unique } from './util.js'

export const revision = 3
export const THEMES = {
  native: 'Gemini 原生',
  system: '跟随系统',
  light: 'ChatGPT 浅色',
  dark: 'ChatGPT 深色',
  oled: 'OLED 纯黑',
  minimal: '极简',
  custom: '自定义',
}
export const MODES = {
  auto: '自动优化',
  native: '原生',
  balanced: '均衡',
  fast: '高性能',
  extreme: '极致性能',
}
export const modules = {
  workspace: '右侧工作台',
  performance: '长对话优化',
  theme: '主题与排版',
  library: '文件夹与标签',
  search: '正文索引与搜索',
  quota: '额度与本机用量',
  models: '模型偏好',
  selection: '划词菜单',
  copy: '消息复制',
  math: '公式复制',
  tables: '表格工具',
  code: '代码工具',
  export: '对话导出',
  prompts: '提示词库',
  drafts: '本机草稿',
  bookmarks: '收藏与书签',
  reading: '阅读辅助',
  shortcuts: '快捷键',
  stats: '字数与生成统计',
  notes: '笔记与链接',
  assets: '对话素材',
}
export const widgets = {
  outline: '对话目录',
  search: '历史搜索',
  library: '文件夹',
  stars: '收藏',
  prompts: '提示词',
  assets: '对话素材',
  model: '模型与额度',
  usage: '用量趋势',
  stats: '对话统计',
  actions: '快捷操作',
  export: '导出',
  notes: '随手记',
  recent: '最近访问',
  links: '常用链接',
  health: '性能与兼容性',
}
export const requires = {
  search: 'search',
  library: 'library',
  stars: 'bookmarks',
  prompts: 'prompts',
  usage: 'quota',
  stats: 'stats',
  export: 'export',
  notes: 'notes',
  links: 'notes',
  recent: 'library',
  assets: 'assets',
}
export const actions = {
  ask: '追问',
  explain: '解释',
  translate: '翻译',
  summarize: '总结',
  rewrite: '改写',
  example: '举例',
  analyze: '深入分析',
  copy: '复制',
  markdown: '复制 Markdown',
  star: '收藏',
  quote: '引用',
  new: '新对话提问',
}
export const commands = {
  toggle: '打开或收起工作台',
  search: '搜索记录',
  outline: '对话目录',
  prompts: '插入提示词',
  previous: '上一条消息',
  next: '下一条消息',
  top: '回到顶部',
  bottom: '跳到底部',
  select: '划词菜单',
  read: '沉浸阅读',
  export: '导出预览',
  settings: '扩展设置',
}
export const keyDefaults = {
  toggle: 'Alt+U',
  search: 'Alt+K',
  outline: 'Alt+O',
  prompts: 'Alt+P',
  previous: 'Alt+ArrowUp',
  next: 'Alt+ArrowDown',
  top: 'Alt+Home',
  bottom: 'Alt+End',
  select: 'Alt+Q',
  read: 'Alt+R',
  export: 'Alt+E',
  settings: 'Alt+,',
}
export const COLORS = {
  bg: ['页面背景', '#ffffff'],
  primary: ['主色', '#115e53'],
  accent: ['强调', '#cd702e'],
  text: ['正文', '#202124'],
  heading: ['标题', '#151719'],
  link: ['链接', '#146a8d'],
  bubble: ['用户气泡', '#f1f3f4'],
  answer: ['回答文字', '#252729'],
  code: ['代码底色', '#f5f6f7'],
  syntax: ['语法关键字', '#884392'],
  inline: ['行内代码', '#924722'],
  math: ['数学公式', '#172b32'],
  table: ['表格底色', '#ffffff'],
  line: ['表格边框', '#d9dedc'],
  quote: ['引用', '#557069'],
  left: ['左侧栏', '#f6f7f7'],
  right: ['工作台', '#ffffff'],
  input: ['输入框', '#ffffff'],
  quota: ['额度组件', '#15675b'],
}
export const dimensions = {
  fontSize: ['正文字号', 13, 24, 16, 'px'],
  weight: ['字重', 300, 700, 400, '', 50],
  leading: ['行距', 1.25, 2.3, 1.76, '', 0.05],
  gap: ['段落间距', 0, 32, 13, 'px'],
  width: ['回答宽度上限', 560, 1640, 960, 'px', 10],
  inputWidth: ['输入框宽度上限', 480, 1500, 780, 'px', 10],
  padding: ['两侧留白', 0, 80, 20, 'px'],
  radius: ['圆角', 0, 32, 16, 'px'],
  barSize: ['滚动条宽度', 4, 16, 9, 'px'],
  motion: ['过渡时长', 0, 400, 140, 'ms', 10],
}
export const defaultLook = {
  theme: 'system',
  font: 'system',
  fontCustom: '',
  align: 'right',
  codeTheme: 'auto',
  css: '',
  colors: Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, v[1]])),
  ...Object.fromEntries(Object.entries(dimensions).map(([k, v]) => [k, v[3]])),
}
export const baseLayout = {
  width: 354,
  mode: 'pin',
  hide: false,
  showHandle: true,
  edge: 'right',
  startOpen: false,
  order: Object.keys(widgets),
  hidden: ['links'],
  collapsed: ['usage', 'stats', 'export', 'notes', 'recent', 'health', 'assets'],
}
export const headerKeys = ['rename', 'pin', 'pdf', 'docs', 'notebook', 'delete']
export const navKeys = ['customize', 'videos', 'labs']
export const settingsKeys = [
  'subscription',
  'upgrade',
  'personal',
  'gems',
  'theme',
  'tasks',
  'browser',
  'watermark',
  'keyboard',
  'import',
  'links',
  'feedback',
  'help',
  'location',
  'activity',
]
export const railKeys = [
  'search',
  'prompts',
  'export',
  'outline',
  'library',
  'stars',
  'assets',
  'model',
  'usage',
  'stats',
  'notes',
  'health',
]
export const answerKeys = [
  'details',
  'listen',
  'branch',
  'docs',
  'gmail',
  'colab',
  'replit',
  'notebook',
  'report',
]
export const pageDefaults = {
  brand: 'wordmark',
  brandText: 'Gemini',
  showLibrary: true,
  showSchedule: false,
  showStudent: false,
  showMore: false,
  showNotebooks: true,
  showShare: true,
  showMenu: true,
  showCustomize: true,
  actionStyle: 'icons',
  shortcuts: ['pdf'],
  navExtras: [],
  compactSettings: true,
  settingsVisible: ['personal', 'gems', 'theme', 'keyboard', 'links', 'activity'],
  rail: ['search', 'prompts', 'export'],
  answerActions: [],
  mergeActions: true,
}
export const statDefaults = { timestamps: true, elapsed: true, tokens: true, thoughts: true, summary: true }
export const defaults = {
  version: revision,
  beforeReading: null,
  enabled: true,
  features: Object.fromEntries(Object.keys(modules).map((k) => [k, k !== 'drafts'])),
  mode: 'auto',
  look: defaultLook,
  layout: baseLayout,
  page: pageDefaults,
  activity: statDefaults,
  looks: [],
  layouts: [],
  keys: keyDefaults,
  quota: { position: 'sidebar', style: 'compact', warn: 20, alerts: true },
  mathMode: 'latex',
  selectionOrder: [
    'ask',
    'quote',
    'copy',
    'translate',
    'explain',
    'summarize',
    'star',
    'markdown',
    'new',
    'rewrite',
    'example',
    'analyze',
  ],
  selectionCustom: [],
  selectionTrigger: 'auto',
  language: 'zh-CN',
  reader: {
    restore: true,
    hold: false,
    collapse: 0,
    wrap: false,
    numbers: false,
    highlight: true,
    showTime: false,
  },
  keepHistory: false,
  quickPrompts: false,
  retention: 0,
  autoIndex: true,
  autoModel: false,
  restoreDraft: false,
  showFolders: true,
  loadingPreview: true,
  exportPrefs: {
    format: 'md',
    includeUser: true,
    includeTime: true,
    includeModel: true,
    includeImages: true,
    includeLinks: true,
    includeCode: true,
    style: 'paper',
    name: '{标题} - {日期}',
    bundle: false,
  },
}
const pick = (v, keys, fallback) => (keys.includes(v) ? v : fallback)
const number = (val, min, max, d) => (Number.isFinite(+val) ? clamp(+val, min, max) : d)
const bool = (v, d) => (typeof v === 'boolean' ? v : d)
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const list = (v, d = []) => (Array.isArray(v) ? v : d)
const booleanFields = (input, d) =>
  Object.fromEntries(
    Object.entries(d)
      .filter(([, v]) => typeof v === 'boolean')
      .map(([k, v]) => [k, bool(input[k], v)]),
  )
export function readingPreset(options) {
  const keep = new Set([
    'workspace',
    'performance',
    'copy',
    'math',
    'tables',
    'code',
    'selection',
    'shortcuts',
    'reading',
  ])
  if (options.beforeReading) {
    const { features, mode, restore, keepHistory } = options.beforeReading
    return { features, mode, reader: { restore }, keepHistory, beforeReading: null }
  }
  return {
    features: Object.fromEntries(Object.keys(modules).map((k) => [k, keep.has(k)])),
    mode: 'auto',
    reader: { restore: false },
    keepHistory: false,
    beforeReading: {
      features: { ...options.features },
      mode: options.mode,
      restore: options.reader.restore,
      keepHistory: options.keepHistory,
    },
  }
}
export function normalizeLook(value) {
  const x = obj(value),
    d = defaultLook
  return {
    theme: pick(x.theme, Object.keys(THEMES), d.theme),
    font: pick(x.font, ['system', 'serif', 'sans', 'mono', 'custom'], 'system'),
    fontCustom: text(x.fontCustom, 90).replace(/[^\p{L}\p{N} -]/gu, ''),
    codeTheme: pick(x.codeTheme, ['auto', 'paper', 'night', 'forest'], 'auto'),
    align: pick(x.align, ['right', 'left'], 'right'),
    css: text(x.css, 20000),
    colors: Object.fromEntries(Object.entries(d.colors).map(([k, v]) => [k, parseColor(x.colors?.[k], v)])),
    ...Object.fromEntries(
      Object.entries(dimensions).map(([k, [, lo, hi, v]]) => [k, number(x[k], lo, hi, v)]),
    ),
  }
}
export function normalizeLayout(value) {
  const x = obj(value),
    d = baseLayout
  const chosen = (xs, fallback) =>
    unique(list(xs, fallback).filter((k) => typeof k === 'string' && Object.hasOwn(widgets, k)))
  return {
    ...booleanFields(x, d),
    width: Math.round(number(x.width, 292, 620, d.width)),
    mode: pick(x.mode, ['pin', 'float'], d.mode),
    edge: pick(x.edge, ['right', 'left'], 'right'),
    order: unique([...chosen(x.order, d.order), ...d.order]),
    hidden: chosen(x.hidden, d.hidden),
    collapsed: chosen(x.collapsed, d.collapsed),
  }
}
export function normalizePage(value) {
  const v = obj(value)
  const chosen = (key, choices) => unique(list(v[key], pageDefaults[key]).filter((k) => choices.includes(k)))
  return {
    ...booleanFields(v, pageDefaults),
    brand: pick(v.brand, ['wordmark', 'native', 'hidden'], pageDefaults.brand),
    brandText:
      text(v.brandText, 28)
        .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim() || 'Gemini',
    actionStyle: pick(v.actionStyle, ['icons', 'labels'], pageDefaults.actionStyle),
    shortcuts: chosen('shortcuts', headerKeys),
    navExtras: chosen('navExtras', navKeys),
    settingsVisible: chosen('settingsVisible', settingsKeys),
    rail: chosen('rail', railKeys),
    answerActions: chosen('answerActions', answerKeys),
  }
}
export function normalizeExport(value) {
  const v = obj(value),
    d = defaults.exportPrefs
  return {
    ...booleanFields(v, d),
    format: pick(v.format, ['md', 'txt', 'json', 'html', 'docx', 'pdf', 'csv'], 'md'),
    style: pick(v.style, ['paper', 'night', 'ink'], 'paper'),
    name: text(v.name, 100) || d.name,
  }
}
function presetList(v, normalize) {
  return list(v)
    .slice(0, 24)
    .filter((p) => p && typeof p.name === 'string')
    .map((p) => ({ name: text(p.name, 30), value: normalize(p.value) }))
}
export function normalizeOptions(value) {
  const v = obj(value),
    d = defaults
  const look = { ...obj(v.look) }
  if (!look.theme && typeof v.theme === 'string') look.theme = v.theme
  const reader = obj(v.reader),
    q = obj(v.quota),
    f = obj(v.features)
  const custom = list(v.selectionCustom)
    .filter((x) => x && /^[a-z0-9-]{1,66}$/i.test(x.id) && !Object.hasOwn(actions, x.id) && x.name && x.body)
    .slice(0, 24)
    .map((x) => ({ id: x.id, name: text(x.name, 22), body: text(x.body, 6000) }))
  const ids = [...Object.keys(actions), ...custom.map((x) => x.id)]
  const order = unique(list(v.selectionOrder, d.selectionOrder).filter((k) => ids.includes(k)))
  const keys = Object.fromEntries(
    Object.entries(keyDefaults).map(([k, def]) => {
      const raw = v.keys?.[k]
      return [
        k,
        typeof raw === 'string' && (raw === '' || /^(?:(?:Ctrl|Alt|Shift|Meta)\+){1,4}[^+]{1,15}$/.test(raw))
          ? raw
          : def,
      ]
    }),
  )
  return {
    version: revision,
    beforeReading: v.beforeReading?.features
      ? {
          features: booleanFields(obj(v.beforeReading.features), d.features),
          mode: pick(v.beforeReading.mode, Object.keys(MODES), d.mode),
          restore: bool(v.beforeReading.restore, d.reader.restore),
          keepHistory: bool(v.beforeReading.keepHistory, d.keepHistory),
        }
      : null,
    ...booleanFields(v, d),
    features: booleanFields(f, d.features),
    mode: pick(v.mode, Object.keys(MODES), 'auto'),
    look: normalizeLook(look),
    layout: normalizeLayout(v.layout),
    page: normalizePage(v.page),
    activity: booleanFields(obj(v.activity), statDefaults),
    looks: presetList(v.looks, normalizeLook),
    layouts: presetList(v.layouts, normalizeLayout),
    keys,
    quota: {
      position: pick(q.position, ['model', 'input', 'left', 'sidebar', 'popup'], 'sidebar'),
      style: pick(q.style, ['compact', 'numbers', 'percent', 'bar', 'detail'], 'compact'),
      warn: number(q.warn, 0, 100, 20),
      alerts: bool(q.alerts, true),
    },
    mathMode: pick(v.mathMode, ['latex', 'markdown', 'mathml', 'rich'], 'latex'),
    selectionOrder: order,
    selectionCustom: custom,
    selectionTrigger: pick(v.selectionTrigger, ['auto', 'key'], 'auto'),
    language: pick(v.language, ['zh-CN', 'zh-TW', 'en'], 'zh-CN'),
    reader: { ...booleanFields(reader, d.reader), collapse: number(reader.collapse, 0, 200000, 0) },
    retention: pick(v.retention, [0, 7, 30, 90, 365], 0),
    exportPrefs: normalizeExport(v.exportPrefs),
  }
}
// Shallow patches inside named sections keep independent tabs from replacing one another's fields.
export function patchOptions(current, patch) {
  const merged = { ...current, ...obj(patch) }
  for (const k of [
    'features',
    'reader',
    'layout',
    'keys',
    'quota',
    'look',
    'exportPrefs',
    'page',
    'activity',
  ])
    if (patch?.[k]) merged[k] = { ...obj(current[k]), ...obj(patch[k]) }
  if (patch?.look?.colors) merged.look.colors = { ...current.look.colors, ...patch.look.colors }
  return normalizeOptions(merged)
}
