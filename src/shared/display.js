import { el, ib, btn, line, icon, label, hint, select, toggle, flex } from './ui.js'
import {
  headerKeys,
  pageDefaults,
  normalizePage,
  navKeys,
  settingsKeys,
  railKeys,
  answerKeys,
  widgets,
} from './config.js'

export function menuNames() {
  return {
    subscription: '管理订阅',
    upgrade: '升级推广',
    personal: '个性化智能服务',
    gems: 'Gem',
    theme: '主题',
    tasks: '任务设置',
    browser: '浏览器',
    watermark: '媒体水印',
    keyboard: '键盘快捷键',
    import: '将记忆导入 Gemini',
    links: '公开链接',
    feedback: '发送反馈',
    help: '帮助',
    location: '位置',
    activity: 'Gemini 历史记录',
  }
}
export function navNames() {
  return { customize: ['自定义', 'settings'], videos: ['视频', 'video'], labs: ['实验室', 'lab'] }
}
export function replyNames() {
  return {
    details: ['回答详情', 'eye'],
    listen: ['听回复', 'sound'],
    branch: ['创建分支对话', 'branch'],
    docs: ['导出到 Google 文档', 'form'],
    gmail: ['导出为 Gmail 草稿', 'form'],
    colab: ['导出到 Colab', 'code'],
    replit: ['导出到 Replit', 'code'],
    notebook: ['添加至笔记本', 'book'],
    report: ['举报法律问题', 'help'],
  }
}
export const railIcons = {
  search: 'search',
  prompts: 'spark',
  export: 'download',
  outline: 'outline',
  library: 'folder',
  stars: 'bookmark',
  assets: 'layers',
  model: 'layers',
  usage: 'pie',
  stats: 'sigma',
  notes: 'pen',
  health: 'speed',
}

export function actionNames() {
  return {
    rename: ['重命名', 'pen'],
    pin: ['固定或取消固定', 'pin'],
    pdf: ['下载 PDF', 'download'],
    docs: ['导出到 Google 文档', 'form'],
    notebook: ['添加至笔记本', 'book'],
    delete: ['删除对话', 'trash'],
  }
}
export function displayControls(value, notify, compact = false) {
  let state = normalizePage(value)
  let selected = 'header'
  const outer = el('div', 'gu-display-options')
  const publish = (patch, rebuild = false) => {
    state = normalizePage({ ...state, ...patch })
    if (rebuild) draw()
    notify(state, patch)
  }
  const switchFor = (key, name) =>
    toggle(name, state[key], (v) => publish({ [key]: v }), '', { data: { display: key } })
  function choices(key, keys, names) {
    return el(
      'div',
      'gu-pick-actions',
      keys.map((k) => {
        const [text, glyph] = names[k]
        const selected = state[key].includes(k)
        const control = btn(
          text,
          () => {
            const next = state[key].includes(k) ? state[key].filter((x) => x !== k) : [...state[key], k]
            publish({ [key]: next })
            control.classList.toggle('chosen', next.includes(k))
            control.classList.toggle('secondary', !next.includes(k))
            control.setAttribute('aria-pressed', String(next.includes(k)))
          },
          {
            icon: glyph,
            cls: selected ? 'chosen' : 'secondary',
            attrs: { 'aria-pressed': String(selected), data: { [key]: k } },
          },
        )
        return control
      }),
    )
  }
  function draw() {
    const actions = actionNames()
    const extra = el('div', 'gu-pick-actions')
    const list = el('div', 'gu-action-preview')
    const showActions = () => {
      list.replaceChildren()
      for (const [i, k] of state.shortcuts.entries()) {
        const [name, glyph] = actions[k]
        const shift = (step) => {
          const a = [...state.shortcuts]
          a.splice(i, 1)
          a.splice(i + step, 0, k)
          publish({ shortcuts: a })
          showActions()
        }
        list.append(
          line(
            icon(glyph, 15),
            el('span', 'cut flex', name),
            ib('left', '向左移动 ' + name, () => shift(-1), 'small', { disabled: !i }),
            ib('right', '向右移动 ' + name, () => shift(1), 'small', {
              disabled: i === state.shortcuts.length - 1,
            }),
          ),
        )
      }
    }
    for (const key of headerKeys) {
      const [name, glyph] = actions[key]
      const button = btn(
        name,
        () => {
          const picked = state.shortcuts.includes(key)
          publish({
            shortcuts: picked ? state.shortcuts.filter((k) => k !== key) : [...state.shortcuts, key],
          })
          button.setAttribute('aria-pressed', String(!picked))
          button.classList.toggle('chosen', !picked)
          button.classList.toggle('secondary', picked)
          showActions()
        },
        {
          icon: glyph,
          cls: state.shortcuts.includes(key) ? 'chosen' : 'secondary',
          attrs: { 'aria-pressed': String(state.shortcuts.includes(key)), data: { shortcut: key } },
        },
      )
      extra.append(button)
    }
    showActions()
    const brand = select(
      { native: '原版图标与文字', wordmark: '仅显示文字', hidden: '隐藏标识' },
      state.brand,
      (v) => publish({ brand: v }, true),
      { 'aria-label': '左上角标识' },
    )
    const name = el('input', {
      type: 'text',
      value: state.brandText,
      maxlength: 28,
      'aria-label': '自定义标题',
      oninput: (e) => publish({ brandText: e.target.value }),
    })
    const style = select(
      { icons: '仅图标', labels: '图标和文字' },
      state.actionStyle,
      (v) => publish({ actionStyle: v }),
      { 'aria-label': '快捷操作样式' },
    )
    const reset = btn('恢复默认', () => publish({ ...pageDefaults }, true), { cls: 'small', icon: 'reset' })
    const top = el(
      'div',
      'gu-display-pane',
      el(
        'div',
        'gu-display-grid',
        switchFor('showShare', '分享'),
        switchFor('showMenu', '三点菜单'),
        switchFor('showCustomize', '页面显示按钮'),
        label('快捷操作样式', style),
      ),
      el('div', 'gu-display-title', '外显的对话操作'),
      extra,
      list,
      hint('点选操作，再用箭头调整顺序。外显按钮调用原生菜单。导出文档、固定和删除会先确认。'),
    )
    const side = el(
      'div',
      'gu-display-pane',
      el(
        'div',
        'gu-display-grid',
        label('左上角标识', brand),
        state.brand === 'wordmark' ? label('自定义标题', name) : null,
        switchFor('showLibrary', '库'),
        switchFor('showSchedule', '已安排'),
        switchFor('showStudent', '学生'),
        switchFor('showMore', '更多'),
        switchFor('showNotebooks', '笔记本'),
      ),
      el('div', 'gu-display-title', '从“更多”移到侧栏'),
      choices('navExtras', navKeys, navNames()),
      hint('点亮的项目会直接显示在左侧，即使已隐藏“更多”。可用项目取决于当前账号。'),
    )
    const settingsNames = menuNames()
    const settingChoices = el(
      'div',
      'gu-display-grid',
      settingsKeys.map((k) =>
        toggle(
          settingsNames[k],
          state.settingsVisible.includes(k),
          (v) => {
            publish({
              settingsVisible: v
                ? [...state.settingsVisible, k]
                : state.settingsVisible.filter((x) => x !== k),
            })
          },
          '',
          { data: { setting: k } },
        ),
      ),
    )
    settingChoices.hidden = !state.compactSettings
    const settings = el(
      'div',
      'gu-display-pane',
      toggle(
        '精简 Gemini 设置菜单',
        state.compactSettings,
        (v) => {
          settingChoices.hidden = !v
          publish({ compactSettings: v })
        },
        '',
        { data: { display: 'compactSettings' } },
      ),
      hint('保留用量限额。下方选中项会直接显示，其他已识别的选项可在菜单底部临时展开。'),
      settingChoices,
    )
    const tools = el(
      'div',
      'gu-display-pane',
      switchFor('mergeActions', '合并重复的复制与划词操作'),
      hint('使用扩展工具时收起对应的原生按钮。编辑提问时保留取消和更新。'),
      el('div', 'gu-display-title', '回答下方的快捷操作'),
      choices('answerActions', answerKeys, replyNames()),
      hint('菜单项因回答而异。创建分支、导出、添加至笔记本和举报前会先确认。'),
      el('div', 'gu-display-title', '右侧快捷栏'),
      choices('rail', railKeys, Object.fromEntries(railKeys.map((k) => [k, [widgets[k], railIcons[k]]]))),
      hint('按点选顺序排列。工作台和设置始终保留，已关闭的模块自动略过。'),
    )
    if (compact) {
      const switchTo = (key) => {
        selected = key
        top.hidden = selected !== 'header'
        side.hidden = selected !== 'nav'
        settings.hidden = selected !== 'settings'
        tools.hidden = selected !== 'tools'
        const body = outer.closest('.modal-body')
        if (body) body.scrollTop = 0
        for (const [k, b] of Object.entries(tabs)) {
          b.classList.toggle('chosen', k === key)
          b.setAttribute('aria-pressed', String(k === key))
        }
      }
      const tabs = {
        header: btn('右上角', () => switchTo('header'), { icon: 'more' }),
        nav: btn('左侧导航', () => switchTo('nav'), { icon: 'panel' }),
        settings: btn('设置菜单', () => switchTo('settings'), { icon: 'settings' }),
        tools: btn('快捷工具', () => switchTo('tools'), { icon: 'layers' }),
      }
      outer.replaceChildren(
        line(el('div', 'gu-region-tabs', ...Object.values(tabs)), flex(), reset),
        top,
        side,
        settings,
        tools,
      )
      switchTo(selected)
    } else
      outer.replaceChildren(
        line(el('strong', '', '右上角'), flex(), reset),
        top,
        el('div', 'rule'),
        el('strong', '', '左侧导航'),
        side,
        el('div', 'rule'),
        el('strong', '', '设置菜单'),
        settings,
        el('div', 'rule'),
        el('strong', '', '快捷工具'),
        tools,
      )
  }
  draw()
  return { outer, value: () => state }
}
