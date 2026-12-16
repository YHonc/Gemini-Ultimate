import { all, one, S, nativeActions, nativeLabels } from './adapter.js'
import { clean, sleep } from '../shared/util.js'
import { actionNames, displayControls } from '../shared/display.js'
import { ib, formModal, sheet, host, el } from '../shared/ui.js'
import { syncHost, themeVars } from './theme.js'
import base from '../shared/base.css'
import { sideShortcuts, settingsMenu } from './native-menus.js'

const navPatterns = {
  showLibrary: /^(库|媒體庫|媒体库|資源庫|Library)$/i,
  showSchedule: /^(已安排|排定的動作|已排程|已排定|Scheduled|Scheduled actions)$/i,
  showStudent: /^(学生|學生|Students?|Learning)$/i,
  showMore: /^(更多(?:选项|選項)?|More(?: options)?)$/i,
}
const commands = {
  rename: /^(重命名|重新命名|改名|Rename(?: chat)?)$/i,
  pin: /^(固定|取消固定|置顶|取消置顶|釘選|取消釘選|Pin(?: chat)?|Unpin(?: chat)?)$/i,
  pdf: /^(下载(?:为)?\s*PDF|下載(?:為)?\s*PDF|Download(?: as)? PDF)$/i,
  docs: /^(导出到 Google 文档|匯出至 Google 文件|Export to (?:Google )?Docs)$/i,
  notebook: /^(添加至笔记本|添加到笔记本|新增至筆記本|加入筆記本|Add to (?:a )?notebook)$/i,
  delete: /^(删除|刪除|删除对话|刪除對話|Delete(?: chat| conversation)?)$/i,
}
const banned = S.turn + ',.markdown,message-content,[data-gu-ui],[contenteditable=true],dialog,[role=dialog]'
function nativeControl(selector) {
  return all(selector).find(
    (n) =>
      !n.closest(
        banned + ',side-navigation-content,[role=menu],conversations-list,[data-test-id=conversation]',
      ),
  )
}
const uiText = (n) =>
  [n.getAttribute('aria-label'), n.getAttribute('title'), n.textContent]
    .map((v) => clean(v, 75))
    .filter(Boolean)
const resolveRow = (n) => n.closest('gem-nav-list-item,mat-list-item,gem-list-item,li,[role=listitem]') || n
function navigation(side) {
  const result = new Map()
  if (!side) return result
  const candidates = all(S.navItem, side)
  for (const n of candidates.slice(0, 100)) {
    if (n.closest(banned + ',' + S.sideList + ',a[href*="/app/"],[data-test-id="conversation"]')) continue
    if (n.childElementCount > 9 || n.querySelector('a[href*="/app/"]')) continue
    const names = uiText(n)
    for (const [key, pattern] of Object.entries(navPatterns)) {
      if (!names.some((name) => pattern.test(name))) continue
      const row = resolveRow(n)
      if (!row.contains(one(S.sideList, side))) result.set(row, key)
    }
  }
  const notebook = all(
    '[data-test-id*="notebook"],notebook-list,notebooks-list,notebooks-list-container,.notebooks-list,.notebooks-container,notebook-section',
    side,
  )
  for (const n of notebook) {
    if (n.closest(banned + ',' + S.sideList) || n.querySelector(S.sideList)) continue
    result.set(n, 'showNotebooks')
  }
  const buttons = candidates
    .slice(0, 120)
    .filter((n) => n.matches('a,button,[role=link]') && !n.closest(S.sideList))
  const first = buttons.find((n) => uiText(n).some((s) => /^(新建笔记本|新增筆記本|New notebook)$/i.test(s)))
  const last = buttons.find((n) => uiText(n).some((s) => /^(所有笔记本|所有筆記本|All notebooks)$/i.test(s)))
  if (first && last)
    for (let node = first.parentElement; node && node !== side; node = node.parentElement) {
      if (!node.contains(last)) continue
      if (
        !node.querySelector(S.sideList + ',[data-test-id=conversation],a[href$="/app"]') &&
        ![...result].some(([n, k]) => k !== 'showNotebooks' && node.contains(n))
      )
        result.set(node, 'showNotebooks')
      break
    }
  return result
}
function brandNode(side) {
  const allowed = (n) =>
    !n.closest(banned + ',' + S.sideList + ',a[href*="/app/"],[data-test-id=conversation]') &&
    !one('button[aria-haspopup],input,[contenteditable=true]', n)
  const candidate = all(S.navLogo).find(
    (n) =>
      allowed(n) &&
      (side?.contains(n) ||
        n.closest('header,top-bar,bard-sidenav,side-navigation-content,[data-gemini-sidebar]')) &&
      n.textContent.trim().length < 40,
  )
  let node = candidate
  if (!node) {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let i = 0; i < 240; i++) {
      const t = w.nextNode()
      if (!t) break
      if (
        t.data.length < 40 &&
        t.data.trim() === 'Gemini' &&
        allowed(t.parentElement) &&
        t.parentElement.getBoundingClientRect().top < 100
      ) {
        node = t.parentElement
        break
      }
    }
  }
  if (!node) return null
  for (let i = 0; i < 3 && node.parentElement && node.parentElement !== side; i++) {
    const p = node.parentElement
    if (
      !allowed(p) ||
      p.textContent.trim().length > 36 ||
      one('button,[role=button],a[aria-label]:not([aria-label="Gemini"])', p)
    )
      break
    if (
      one('img,svg,gem-icon,mat-icon,gemini-logo,gem-icon-button,[class*=logo]', p) ||
      p.textContent.trim() === 'Gemini'
    )
      node = p
    else break
  }
  return node
}
const displayedActions = () => nativeActions().filter((n) => !n.closest(banned))

export function mountPage(ctx, life) {
  let state = ctx.opts.page,
    toolbar,
    anchor,
    lastStyle = '',
    lastUI = '',
    redo,
    busy = false
  const nav = new Set()
  let brand, more, share
  const names = actionNames()
  const shortcuts = sideShortcuts(ctx, life)
  settingsMenu(ctx, life, () => state)
  const clearMarks = () => {
    for (const n of nav) n.removeAttribute('data-gu-nav-hide')
    nav.clear()
    brand?.removeAttribute('data-gu-brand')
    brand?.removeAttribute('data-gu-caption')
    brand = null
  }
  const clearHeader = () => {
    for (const n of [share, more]) {
      n?.removeAttribute('data-gu-command')
      n?.removeAttribute('data-gu-conceal')
    }
    toolbar?.node.remove()
    toolbar = null
    lastUI = ''
    share = more = anchor = null
  }
  const paint = () => {
    const vars = themeVars(ctx.opts.look, ctx.dark)
    const key = JSON.stringify([vars.heading, vars.line, vars.bubble, vars.text, vars.family])
    if (key === lastStyle) return
    lastStyle = key
    redo?.()
    redo = sheet(
      document,
      '[data-gu-nav-hide],[data-gu-brand=hidden]{display:none!important}' +
        '[data-gu-brand=wordmark]{display:inline-flex!important;align-items:center!important;max-width:180px!important;min-width:0!important;overflow:hidden!important;color:transparent!important;font-size:0!important;background-image:none!important;gap:0!important}' +
        '[data-gu-brand=wordmark]>*{display:none!important}[data-gu-brand=wordmark]::before{content:none!important}' +
        '[data-gu-brand=wordmark]::after{content:attr(data-gu-caption)!important;display:block!important;color:' +
        vars.heading +
        '!important;font:610 17px/1.4 ' +
        vars.family +
        '!important;letter-spacing:-.45px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}' +
        '[data-gu-command]{display:inline-flex!important;align-items:center!important;justify-content:center!important;min-height:32px!important;height:32px!important;color:' +
        vars.text +
        '!important;background:transparent!important;border-radius:10px!important;box-shadow:none!important;border:0!important;transition:background 120ms!important}' +
        '[data-gu-command=share]{padding-inline:12px!important;box-shadow:inset 0 0 0 1px ' +
        vars.line +
        '!important;font-weight:550!important}' +
        '[data-gu-command=menu]{width:32px!important;min-width:32px!important;padding:0!important}' +
        '[data-gu-command]:hover{background:' +
        vars.bubble +
        '!important}' +
        '[data-gu-command][data-gu-conceal]{visibility:hidden!important;position:absolute!important;pointer-events:none!important;right:0!important}' +
        '@media(max-width:640px){[data-gu-brand=wordmark]{max-width:110px!important}}',
    )
  }
  function left() {
    clearMarks()
    if (!ctx.route || ctx.route.shared) return shortcuts.remove()
    const items = navigation(ctx.side)
    const moreItem = [...items].find(([, key]) => key === 'showMore')?.[0]
    shortcuts.update(moreItem, state)
    for (const [n, k] of items)
      if (!state[k]) {
        n.setAttribute('data-gu-nav-hide', k)
        nav.add(n)
      }
    if (state.brand !== 'native') {
      brand = brandNode(ctx.side)
      brand?.setAttribute('data-gu-brand', state.brand)
      brand?.setAttribute('data-gu-caption', state.brandText)
    }
    ctx.navInfo = { brand: !!brand, hidden: nav.size }
  }
  async function run(key, epoch, owner) {
    if (
      busy ||
      !life.active ||
      ctx.routeVersion !== epoch ||
      ctx.owner !== owner ||
      !ctx.route?.key ||
      ctx.route.shared ||
      !more?.isConnected ||
      ctx.streaming ||
      document.hidden
    )
      throw Error('请等当前对话稳定后再试')
    const before = new Set(displayedActions())
    if ([...before].some((n) => n.closest('[role=menu],.mat-mdc-menu-panel')))
      throw Error('请先收起已打开的菜单')
    const opener = more
    const valid = () =>
      life.active &&
      !document.hidden &&
      epoch === ctx.routeVersion &&
      owner === ctx.owner &&
      opener === more &&
      opener.isConnected &&
      !ctx.streaming
    busy = true
    try {
      opener.click()
      for (let i = 0; i < 14 && valid(); i++) {
        await sleep(55)
        if (!valid()) return
        const entries = displayedActions().filter((n) => !before.has(n))
        const found = entries.filter((n) => nativeLabels(n).some((s) => commands[key].test(s)))
        ctx.menuInfo = { type: 'header', count: entries.length, matched: found.length }
        const items = found.filter((n) => !found.some((p) => p !== n && p.contains(n)))
        if (items.length === 1) {
          const target = items[0],
            menu = target.closest('[role=menu],.mat-mdc-menu-panel,.cdk-overlay-pane,gem-menu')
          if (
            !menu ||
            !entries.some(
              (n) =>
                menu.contains(n) &&
                nativeLabels(n).some(
                  (s) => commands.rename.test(s) || commands.pdf.test(s) || commands.notebook.test(s),
                ),
            )
          )
            continue
          target.click()
          return
        }
      }
      if (valid()) ctx.toast('未找到对应操作，请在 Gemini 菜单中选择')
    } finally {
      busy = false
    }
  }
  function action(key) {
    const stamp = ctx.routeVersion,
      owner = ctx.owner
    const execute = () => ctx.task(() => run(key, stamp, owner))
    const note = {
      pin: '将切换当前对话在 Gemini 中的固定状态。',
      docs: '将把当前对话内容导出到你登录的 Google 文档。',
      delete: '删除会影响 Google 账号中的当前对话。请确认已选对对话。',
      notebook: '将打开 Gemini 的笔记本选择入口。',
    }[key]
    if (!note) return execute()
    formModal(ctx.rootUI, {
      title: names[key][0],
      fields: el('p', 'confirm-body', note),
      danger: key === 'delete',
      submit: '继续',
      save: execute,
    })
  }
  function edit() {
    if (ctx.rootUI.querySelector('dialog[open]')) return
    const controls = displayControls(
      state,
      (next) => {
        state = next
        ctx.emit('pagePreview', state)
        left()
        header()
      },
      true,
    )
    const dialog = formModal(ctx.rootUI, {
      title: '页面显示',
      cls: 'gu-display-dialog',
      fields: controls.outer,
      submit: '保存显示',
      save: () => ctx.configure({ page: controls.value() }),
    })
    dialog.box.addEventListener(
      'close',
      () => {
        if (!life.active) return
        state = ctx.opts.page
        ctx.emit('pagePreview', state)
        left()
        header()
      },
      { once: true },
    )
  }
  function header() {
    if (!ctx.route?.key || ctx.route.shared || !ctx.route) return clearHeader()
    const s = share?.isConnected ? share : nativeControl(S.topShare)
    const m = more?.isConnected ? more : nativeControl(S.topMenu)
    if (!s && !m) return clearHeader()
    const first = s || m
    let parent = first.closest(S.topBar)
    if (!parent || (s && m && (!parent.contains(s) || !parent.contains(m)))) {
      parent = first.parentElement
      while (parent && s && m && !parent.contains(m)) parent = parent.parentElement
    }
    if (!parent || parent.matches('body,html,main,[role=main],chat-app') || parent.closest(banned))
      return clearHeader()
    let before = first
    while (before.parentElement && before.parentElement !== parent) before = before.parentElement
    if (anchor !== parent || m !== more || s !== share || !toolbar?.node.isConnected) {
      clearHeader()
      more = m
      share = s
      anchor = parent
      toolbar = host('gu-header-tools', parent)
      sheet(
        toolbar.root,
        base +
          '\n:host{display:inline-flex;position:relative;min-width:0;width:auto;flex:0 1 auto;align-items:center;pointer-events:auto;margin-inline-end:5px;vertical-align:middle;z-index:2}nav{display:flex;align-items:center;gap:3px;max-width:42vw;overflow-x:auto;scrollbar-width:none}nav button.btn{white-space:nowrap;font-size:13px;min-height:32px;height:32px;flex-shrink:0;padding:6px 9px;gap:6px;border-radius:10px}nav .btn.icon-only{width:32px;padding:5px;color:var(--gu-muted)}nav .btn.icon-only:hover{color:var(--gu-ink)}nav .danger-key:hover{color:var(--gu-danger,#b44)}nav .btn>svg{flex:none}@media (max-width:800px){nav{max-width:33vw}nav .label{display:none}nav .btn{padding:5px!important}}@media print{:host{display:none!important}}',
      )
      parent.insertBefore(toolbar.node, before)
    }
    const signature = JSON.stringify([
      state.shortcuts,
      state.showShare,
      state.showMenu,
      state.showCustomize,
      state.actionStyle,
      ctx.dark,
      ctx.opts.look.theme,
    ])
    if (signature === lastUI) return
    lastUI = signature
    if (s) {
      s.setAttribute('data-gu-command', 'share')
      s.toggleAttribute('data-gu-conceal', !state.showShare)
    }
    if (m) {
      m.setAttribute('data-gu-command', 'menu')
      m.toggleAttribute('data-gu-conceal', !state.showMenu)
    }
    const group = el('nav', { 'aria-label': '对话快捷操作' })
    if (m)
      for (const key of state.shortcuts) {
        const [label, glyph] = names[key]
        const button = ib(glyph, label, () => action(key), key === 'delete' ? 'danger-key' : '')
        if (state.actionStyle === 'labels') {
          button.classList.remove('icon-only')
          button.append(el('span', 'label', label))
        }
        group.append(button)
      }
    if (state.showCustomize) group.append(ib('settings', '页面显示', edit))
    syncHost(toolbar.node, ctx.opts.look, ctx.dark)
    toolbar.root.replaceChildren(group)
    toolbar.node.style.display = group.childElementCount ? 'inline-flex' : 'none'
    ctx.headerInfo = { share: !!s, menu: !!m, actions: group.childElementCount }
  }
  ctx.editDisplay = edit
  ctx.listen(life, 'surface', header)
  ctx.listen(life, 'side', left)
  ctx.listen(life, 'theme', () => {
    paint()
    lastUI = ''
    header()
  })
  ctx.listen(life, 'route', () => {
    shortcuts.remove()
    clearHeader()
    clearMarks()
  })
  ctx.listen(life, 'privacy', () => {
    shortcuts.remove()
    clearHeader()
    clearMarks()
  })
  life.use(() => {
    ctx.editDisplay = null
    ctx.headerInfo = ctx.navInfo = null
    clearHeader()
    clearMarks()
    redo?.()
  })
  paint()
  left()
  header()
}
