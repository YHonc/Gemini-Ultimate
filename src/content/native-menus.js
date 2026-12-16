import { all, one, S, visible, nativeLabels, textInEditor, editing } from './adapter.js'
import { inAccount } from '../shared/library.js'
import { host, el, sheet, btn } from '../shared/ui.js'
import { navNames } from '../shared/display.js'
import { sleep } from '../shared/util.js'
import { syncHost } from './theme.js'

const panelSelector =
  '[role=menu],.mat-mdc-menu-panel,gem-menu,.cdk-overlay-pane,settings-menu,settings-menu-content'
const actionSelector =
  '[role=menuitem],[role=menuitemradio],.mat-mdc-menu-item,gem-menu-item,button,[role=button],a[href]'
const blocked =
  S.turn + ',message-content,.markdown,[data-gu-ui],pre,code,blockquote,textarea,[contenteditable=true]'
const alternatives = {
  customize: /^(?:自定义|自訂|Customize|Customi[sz]ation)$/i,
  videos: /^(?:视频|影片|Videos?)$/i,
  labs: /^(?:实验室|實驗室|(?:Gemini )?Labs?)$/i,
}
// Public destinations read from the actual links in Gemini's More menu.
const links = { customize: '/customize', videos: '/videos', labs: '/labs' }
const prefs = {
  usage: /^(?:(?:用量|使用量)(?:限额|限額|限制|上限)|Usage limits?)$/i,
  subscription: /^(?:管理订阅|管理訂閱|Manage (?:your )?subscription)$/i,
  upgrade: /^(?:升级(?:到|至)?\s*Google AI|升級(?:到|至)?\s*Google AI|Upgrade(?: to)? Google AI)(?:\s.*)?$/i,
  personal: /^(?:个性化智能服务|个性化|個人化智慧功能|個人化|Personalization|Personal intelligence)$/i,
  gems: /^Gems?$/i,
  theme: /^(?:主题|主題|Theme|Appearance)$/i,
  tasks: /^(?:任务设置|工作設定|任務設定|Task settings|Scheduled actions)$/i,
  browser: /^(?:浏览器|瀏覽器|Browser)$/i,
  watermark: /^(?:媒体水印|媒體浮水印|Media watermarks?)$/i,
  keyboard: /^(?:键盘快捷键|鍵盤快速鍵|鍵盤快捷鍵|Keyboard shortcuts)(?:\s*(?:Ctrl|⌘|Cmd).*)?$/i,
  import: /^(?:将记忆导入\s*Gemini|將記憶匯入\s*Gemini|Import (?:memories|memory) (?:to|into) Gemini)$/i,
  links: /^(?:你的公开链接|您的公開連結|你的公開連結|Your public links|Public links)$/i,
  feedback: /^(?:发送反馈|提供意見|傳送意見回饋|Send feedback|Feedback)$/i,
  help: /^(?:帮助|說明|Help)$/i,
  location: /^(?:位置|Location)$/i,
  activity: /^(?:Gemini\s*(?:历史记录|歷史記錄|活動記錄)|Gemini (?:Apps )?(?:history|activity))$/i,
}
const entries = Object.entries(prefs)
const permitted = (n) => !n.closest(blocked) && !n.matches(':disabled,[disabled],[aria-disabled=true]')
function named(node, pattern) {
  const a = node.getAttribute('aria-label')?.trim()
  if (a && /分享|共享|共用|删除|刪除|share|delete|upgrade|升级|升級/i.test(a)) return false
  return nativeLabels(node).some((name) => pattern.test(name))
}
const shells = () => all(panelSelector).filter((n) => !n.closest(blocked))
const contentOf = (n) =>
  n.closest('[role=menu],.mat-mdc-menu-panel,gem-menu') || n.closest('.cdk-overlay-pane')
export async function invokeNav(ctx, life, opener, key) {
  const stamp = ctx.routeVersion,
    owner = ctx.owner,
    side = ctx.side
  const valid = () =>
    life.active &&
    ctx.routeVersion === stamp &&
    ctx.owner === owner &&
    !document.hidden &&
    opener?.isConnected &&
    opener.closest(S.side) &&
    ctx.side === side &&
    side.contains(opener)
  if (!valid() || ctx.streaming || !alternatives[key]) throw Error('未找到侧栏的“更多”菜单')
  if (
    textInEditor(ctx.editor).trim() ||
    ctx.rows.some(editing) ||
    one('uploaded-file,[data-file-name],attachment-preview', ctx.editor?.closest(S.inputWrap))
  )
    throw Error('正在编辑或输入框有内容，请先保留草稿')
  const before = new Set(shells().filter(visible))
  if (before.size) throw Error('请先收起已打开的菜单')
  const destination = inAccount(links[key], ctx.route.home)
  if ((opener.closest('[data-gu-nav-hide]') || !visible(opener)) && destination) {
    location.assign(destination)
    return
  }
  opener.click()
  for (let i = 0; i < 18 && valid(); i++) {
    await sleep(50)
    if (!valid()) return
    const roots = shells().filter((n) => !before.has(n) && visible(n))
    const controls = document.getElementById(opener.getAttribute('aria-controls') || '')
    const choices = [...new Set(roots.flatMap((root) => all(actionSelector, root)))].filter(
      (n) =>
        permitted(n) &&
        visible(n) &&
        (!controls || controls.contains(n)) &&
        !n.closest('dialog,[role=dialog]') &&
        named(n, alternatives[key]),
    )
    const targets = choices.filter((n) => !choices.some((p) => p !== n && n.contains(p)))
    if (targets.length !== 1) continue
    const item = targets[0]
    const root = contentOf(item)
    if (
      !root ||
      (!controls &&
        !all(actionSelector, root).some(
          (n) => permitted(n) && Object.values(alternatives).some((pattern) => named(n, pattern)),
        ))
    )
      continue
    item.click()
    return
  }
  if (valid() && destination && !shells().some(visible)) location.assign(destination)
  else if (valid()) ctx.toast('当前账号没有这个入口，请查看 Gemini 的“更多”菜单')
}
export function sideShortcuts(ctx, life) {
  let nav,
    button,
    last = '',
    busy = false
  const remove = () => {
    nav?.node.remove()
    last = ''
    button = null
  }
  const update = (row, state) => {
    if (!row || !state.navExtras.length || ctx.route?.shared || !ctx.side?.contains(row)) return remove()
    const opener = row.matches('button,[role=button]')
      ? row
      : one('button,[role=button],[aria-haspopup]', row)
    if (!opener) return remove()
    button = opener
    if (!nav) {
      nav = host('gu-nav-shortcuts', document.createDocumentFragment())
      sheet(
        nav.root,
        ':host{display:block;align-self:stretch;min-width:0;flex:none;color:inherit;container-type:inline-size;font:14px/1.4 "Segoe UI","Microsoft YaHei UI",sans-serif}nav{display:grid;gap:1px}button{cursor:pointer;display:flex;color:inherit;align-items:center;gap:12px;padding:6px 10px;border:0;min-height:32px;background:transparent;font:inherit;border-radius:16px;text-align:start}button:hover,button:focus-visible{background:color-mix(in srgb,currentColor 7%,transparent)}button:focus-visible{outline:2px solid currentColor;outline-offset:-2px}svg{flex-shrink:0}@container(max-width:115px){button{font-size:0;gap:0;justify-content:center;padding:6px 2px}}@media print{:host{display:none!important}}',
      )
    }
    if (nav.node.previousElementSibling !== row) row.after(nav.node)
    syncHost(nav.node, ctx.opts.look, ctx.dark)
    const key = state.navExtras.join(',')
    if (key === last) return
    last = key
    const names = navNames()
    const group = el('nav', { 'aria-label': '更多快捷入口' })
    for (const k of state.navExtras) {
      const [name, icon] = names[k]
      group.append(
        btn(
          name,
          () =>
            ctx.task(async () => {
              if (busy) return
              busy = true
              try {
                await invokeNav(ctx, life, button, k)
              } finally {
                busy = false
              }
            }),
          { icon, attrs: { data: { extra: k } } },
        ),
      )
    }
    nav.root.replaceChildren(group)
  }
  life.use(remove)
  return { update, remove }
}

// Keep unknown and newly introduced settings visible. Only a menu that
// contains several matching account controls qualifies for compaction.
export function settingsMenu(ctx, life, current) {
  const marked = new Set()
  let panel,
    shortcut,
    expanded = false,
    pending,
    last = ''
  const unmark = () => {
    for (const n of marked) n.removeAttribute('data-gu-secondary')
    marked.clear()
  }
  const clear = () => {
    unmark()
    shortcut?.node.remove()
    panel = null
    expanded = false
    last = ''
  }
  life.use(sheet(document, '[data-gu-secondary]{display:none!important}'))
  function render(force = false) {
    pending = null
    const page = current()
    if (!page.compactSettings || !ctx.route || ctx.route.shared || document.hidden) return clear()
    if (panel && (!panel.isConnected || panel.closest('[aria-hidden=true],[hidden]'))) clear()
    const roots = panel
      ? [panel]
      : shells().filter(
          (n) =>
            !n.closest('dialog,[role=dialog]') &&
            !n.parentElement?.closest('[role=menu],.mat-mdc-menu-panel'),
        )
    for (const root of roots) {
      if (!root.isConnected || (!panel && !visible(root))) continue
      const choices = new Map()
      for (const node of all(actionSelector, root).slice(0, 90)) {
        if (node.closest(blocked) || node.childElementCount > 10 || node.querySelector('[role=menu]'))
          continue
        const labels = nativeLabels(node)
        const match = entries.find(([, pattern]) => labels.some((s) => pattern.test(s)))
        if (!match) continue
        const exact = node.closest('gem-menu-item,.mat-mdc-menu-item,[role=menuitem]') || node
        if (!root.contains(exact) || exact.querySelectorAll('[role=menuitem]').length > 1) continue
        choices.set(exact, match[0])
      }
      const kinds = new Set(choices.values())
      if (kinds.size < 3 || !(kinds.has('usage') || kinds.has('personal') || kinds.has('activity'))) continue
      const secondary = [...choices].filter(([, k]) => k !== 'usage' && !page.settingsVisible.includes(k))
      if (!secondary.length) return clear()
      const signature = [...choices.values()].join(',') + '|' + page.settingsVisible.join(',')
      if (
        !force &&
        signature === last &&
        shortcut?.node.isConnected &&
        (expanded || secondary.every(([n]) => marked.has(n)))
      )
        return
      unmark()
      panel = root
      last = signature
      if (!expanded) {
        for (const [n] of secondary) {
          n.setAttribute('data-gu-secondary', '')
          marked.add(n)
        }
      }
      if (!shortcut) {
        shortcut = host('gu-settings-toggle', document.createDocumentFragment())
        sheet(
          shortcut.root,
          ':host{display:block;width:100%;color:inherit;font:13px "Segoe UI","Microsoft YaHei UI",sans-serif}button{background:transparent;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:36px;border:0;border-top:1px solid color-mix(in srgb,currentColor 12%,transparent);color:inherit;font:inherit;cursor:pointer}button:focus-visible{outline:2px solid currentColor;outline-offset:-2px}button:hover{background:color-mix(in srgb,currentColor 7%,transparent)}',
        )
      }
      const parent = one('.mat-mdc-menu-content, [role=menu],gem-menu', root) || root
      if (shortcut.node.parentNode !== parent) parent.append(shortcut.node)
      const toggle = btn(
        expanded ? '收起次要设置' : '显示其余设置' + ' · ' + secondary.length,
        (event) => {
          event.preventDefault()
          event.stopPropagation()
          expanded = !expanded
          render(true)
          shortcut?.root.querySelector('button')?.focus({ preventScroll: true })
        },
        { icon: expanded ? 'up' : 'down', size: 15, attrs: { 'aria-expanded': String(expanded) } },
      )
      shortcut.root.replaceChildren(toggle)
      return
    }
    if (panel) clear()
  }
  const schedule = () => {
    if (pending || (!panel && !current().compactSettings)) return
    pending = life.frame(() => render())
  }
  ctx.listen(life, 'menuSurface', schedule)
  ctx.listen(life, 'route', clear)
  ctx.listen(life, 'privacy', clear)
  ctx.listen(life, 'pagePreview', () => render(true))
  life.on(document, 'visibilitychange', schedule)
  life.use(clear)
  schedule()
}
