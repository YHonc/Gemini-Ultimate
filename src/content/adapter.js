import { clean, hash } from '../shared/util.js'
import { routeInfo } from '../shared/library.js'
import { levelId, modelParts, preferenceText } from '../shared/model.js'

// Host DOM knowledge belongs here. Never use one-time Angular class names or read private app state.
export const S = {
  history:
    '[data-test-id="chat-history-container"],infinite-scroller.chat-history,#chat-history,share-viewer .chat-history,[data-chat-scrollport]',
  chat: 'chat-window-content,share-viewer,chat-window,main,[role="main"]',
  user: 'user-query,[data-message-author-role="user"],[data-testid="user-message"]',
  answer:
    'model-response,share-turn-viewer response-container,[data-message-author-role="assistant"],[data-testid="assistant-message"]',
  fallbackAnswer: 'message-content, [data-test-id="model-response"]',
  body: '.markdown-main-panel,message-content .markdown, .markdown, [data-message-content]',
  userBody: '.query-text,[data-test-id="user-query-text"],.user-query-text,user-query-content',
  input:
    'rich-textarea .ql-editor[contenteditable="true"],[data-test-id="textarea-wrapper"] [contenteditable="true"],.ql-editor[role="textbox"],[contenteditable="true"][role="textbox"],textarea[aria-label],textarea[data-prompt]',
  inputWrap: 'input-area-v2,.input-area-container,input-container,[data-test-id="textarea-wrapper"]',
  send: '[data-test-id="send-button-container"] button:not([disabled]),button[data-test-id="send-button"],.send-button:not(.stop) button,button[aria-label*="发送"],button[aria-label*="Send message"]',
  stop: '[data-test-id*="stop-button"],.send-button.stop button,button[aria-label*="Stop response"],button[aria-label*="停止生成"],button[aria-label*="停止回答"],[data-streaming="true"]',
  poll: '[data-test-id="loading-content-spinner"],[aria-busy=true],mat-progress-spinner',
  model:
    '[data-test-id="bard-mode-menu-button"],button[data-test-id="model-selector"],bard-mode-switcher button[aria-haspopup],button.input-area-switch,button[data-model-selector],:is(input-area-v2,input-container,.input-area-container) button:is([aria-label*="选择模型"],[aria-label*="切换模型"],[aria-label*="選擇模型"],[aria-label*="Select model" i],[aria-label*="Switch model" i])',
  modelLabel:
    '[data-test-id="logo-pill-label-container"] span,.input-area-switch-label,.model-name,[data-model-name]',
  option:
    '[data-test-id^="bard-mode-option-"],[data-test-id^="model-option-"],[role=menuitemradio][data-model-name],[role=option][data-model-name],.gds-mode-switch-menu [role=menuitemradio],.gds-mode-switch-menu-list button,:is([data-test-id="model-menu"],.model-picker-menu,bard-mode-menu,model-selector-menu) :is(gem-menu-item,button,[role=option],[role=menuitemradio])',
  levelMenu:
    '[data-test-id*="thinking-level"],[data-test-id*="reasoning-level"],[data-test-id*="thinking-mode"],.thinking-level-selector,[data-thinking-level],[aria-label*="思考级别"],[aria-label*="思考等级"],[aria-label*="思考程度"],[aria-label*="思考强度"],[aria-label*="Thinking level" i],.gds-mode-switch-menu,bard-mode-menu,model-selector-menu',
  quota:
    'usage-metrics-window,usage-limits-dialog,usage-limits-window,usage-limit-dialog,usage-limits,usage-metrics-dialog,.usage-metrics-container,[data-test-id="usage-limits"],[data-test-id="usage-limits-dialog"],[data-test-id="usage-metrics-container"],[data-usage-limits]',
  quotaSurface: '[role=dialog],dialog[open],mat-dialog-container,gem-dialog,[role=region][aria-label]',
  quotaRow:
    '.gxu-currently,.gxu-weekly,[data-quota-label],[data-usage-row],[data-test-id*="usage-limit-row"],[data-test-id*="usage-metric-row"],.usage-metric,.usage-limit-item,.usage-metric-row,.usage-metrics-section,usage-metric,usage-limit-row',
  settings:
    '[data-test-id="mobile-open-settings"] button,[data-test-id="open-settings"] button,button[data-test-id="open-settings"],button[aria-label="设置和帮助"],button[aria-label="Settings & help"],gem-nav-list-item[data-test-id="mobile-open-settings"],:is(side-navigation-content,bard-sidenav,aside,nav,[data-gemini-sidebar]) :is(button,[role=button]):is([aria-label="设置"],[aria-label="設定"],[aria-label="Settings"],[aria-label="设置和帮助"],[aria-label="設定和說明"])',
  usageMenu:
    '[data-test-id*="usage-limit"],[data-test-id*="usage-metric"],[role="menuitem"],.mat-mdc-menu-item,[role="menu"] button,gem-menu-item,[role=menu] [role=button]',
  notice:
    '[role="alert"],mat-snack-bar-container,[data-test-id*="limit-banner"],[data-test-id*="quota"],[role="status"],[data-test-id="announcement-banner-container"],[data-test-id="model-limit-message"]',
  account:
    'a[aria-label*="Google Account"],a[aria-label*="Google 账号"],a[aria-label*="Google 帐号"],a[aria-label*="Google 帳戶"],a[href*="accounts.google.com/SignOutOptions"][aria-label],[data-test-id="account-switcher"][aria-label],button[aria-label*="Google Account"],header [data-email],.gb_B[aria-label*="@"]',
  side: 'side-navigation-content,bard-sidenav,nav[aria-label],aside[role="navigation"],[data-gemini-sidebar]',
  sideList:
    '[data-test-id="all-conversations"],conversations-list,[data-test-id="chats-expandable-section"],.conversation-list',
  sideSlot: '[data-test-id="overflow-container"],.sidenav-with-history-container',
  row: '[data-test-id="conversation"],a[href*="/app/"],a[href*="/gem/"],a[href*="/chat/"],[data-conversation-id]',
  title:
    '.conversation-title,[data-test-id="conversation-title"],.conversation-title-text,.title-text,.gds-label-l,.title,[data-thread-title]',
  pageTitle:
    '[data-test-id="conversation-title-bar"],chat-title,[data-test-id="chat-title"],share-viewer h1,.share-viewer_title',
  math: '[data-math],[data-latex],.math-inline,.math-block,.katex-display,.katex,math,mjx-container',
  code: 'pre,code-block,[data-test-id="code-block"]',
  ignore:
    '[data-gu-ui],.cdk-visually-hidden,.sr-only,.screen-reader-only,.visually-hidden,.screen-reader-user-query-label,button,style,script,noscript,template,svg,textarea,input,select,mat-icon,gem-icon,gem-icon-button,mat-progress-spinner,.code-block-decoration,.copy-button,[role=button],.response-footer,.response-actions,model-thoughts,thinking-process',
  sub: 'model-thoughts,thinking-process,[data-test-id="thoughts"],.thoughts-content,thoughts-container,deep-research-plan',
  attach:
    '[data-file-name],.file-name,.file-preview-container img,uploaded-file,attachment-preview,[data-test-id*="attachment"]',
  action: '.response-footer,.response-actions,message-actions,[data-test-id="response-actions"]',
  topBar:
    'top-bar-actions,chat-header,conversation-header,[data-test-id="top-bar-actions"],[data-chat-actions],.top-bar-actions',
  topShare:
    'button[aria-label="分享对话内容"],button[aria-label="分享对话"],button[aria-label="分享對話"],button[aria-label^="Share conversation" i],button[aria-label^="Share chat" i],button[data-test-id="share-conversation-button"],button[data-test-id="share-button"]',
  topMenu:
    'button[aria-label^="打开对话操作菜单"],button[aria-label^="開啟對話操作選單"],button[aria-label^="Open conversation actions" i],button[aria-label^="Open chat actions" i],[data-test-id="conversation-actions-menu-button"],[data-test-id="chat-actions-menu-button"]',
  navItem: 'gem-nav-list-item,gem-list-item,mat-list-item,[data-test-id],a,button,[role=button],[role=link]',
  navLogo:
    'gemini-logo,bard-logo,.gemini-logo,.gemini-logo-container,.logo-container,.logo-text,[data-test-id="gemini-logo"],[data-test-id="logo"],[data-test-id="bard-logo"],[aria-label="Gemini"]',
  chatActions:
    '[role=menuitem],gem-menu-item,[mat-menu-item],[role=menu] button,.mat-mdc-menu-item,.cdk-overlay-pane button,.cdk-overlay-pane [role=button],gem-menu button',
  thoughtToggle:
    'model-thoughts button,thinking-process button,[data-test-id="thoughts"] button,[data-test-id="show-thoughts"],button[aria-label*="显示思考"],button[aria-label*="顯示思考"],button[aria-label*="Show thinking" i],button[aria-label*="Show thoughts" i]',
  answerMore:
    'button[aria-label="显示更多选项"],button[aria-label="顯示更多選項"],button[aria-label="更多选项"],button[aria-label="更多選項"],button[aria-label="Show more options" i],button[aria-label="More options" i],button[data-test-id="more-menu-button"]',
  editPrompt:
    'textarea:not([hidden]),[contenteditable=true]:not(.ql-clipboard),[role=textbox]:not([aria-readonly=true]),[data-test-id="edit-query-input"],.edit-query-container',
}
S.turn = S.user + ',' + S.answer
export function nativeLabels(n) {
  const labels = [
    n.getAttribute('aria-label'),
    n.getAttribute('title'),
    n.textContent,
    ...(n.innerText || '').split(/\n/),
  ]
  // Material icons can contribute their ligature to textContent. Match a
  // complete text node or label instead of a substring of an action name.
  for (const child of n.querySelectorAll(
    'span,.label,.mat-mdc-menu-item-text,gem-menu-item-content,[class*=label]',
  )) {
    if (!child.closest('svg,[aria-hidden=true],mat-icon,gem-icon')) labels.push(child.textContent)
  }
  for (const child of n.childNodes) if (child.nodeType === 3) labels.push(child.nodeValue)
  return [...new Set(labels.map((t) => clean(t, 90)).filter(Boolean))]
}
export function nativeActions() {
  return all(S.chatActions).filter(
    (n) =>
      !n.closest('.markdown,pre,code,blockquote,textarea,input,[contenteditable=true],[data-gu-ui]') &&
      !n.matches('[aria-disabled=true],[disabled]') &&
      visible(n),
  )
}
export const one = (q, root = document) => root?.querySelector(q) || null
export const all = (q, root = document) => (root ? [...root.querySelectorAll(q)] : [])
export const visible = (n) =>
  !!n?.isConnected &&
  !n.hidden &&
  !n.closest('[hidden],[aria-hidden=true]') &&
  n.getClientRects().length > 0 &&
  getComputedStyle(n).visibility !== 'hidden'
export const own = (n) =>
  n?.nodeType === 1 ? n.closest('[data-gu-ui]') : n?.parentElement?.closest('[data-gu-ui]')
export const hostNode = (n) => (n?.nodeType === 1 ? n : n?.parentElement)
export const rootOf = () => one(S.history) || one(S.chat)
export const editing = (row) => row?.role === 'user' && !!one(S.editPrompt, row.node)
export function editor() {
  // An inline prompt edit and the composer can share the same role and label.
  // Never insert a quote/draft or count a submit against the edit box.
  const excluded = S.turn + ',[role=dialog],dialog,[data-gu-ui],.ql-clipboard,[hidden],[aria-hidden=true]'
  const e = one(S.input)
  if (e?.isConnected && !e.closest(excluded)) return e
  if (!e) return null
  return all(S.input).find((n) => !n.closest(excluded) && visible(n)) || null
}
export function modelButton() {
  const b = one(S.model)
  if (!b) return null
  if (b && !b.closest(S.turn + ',message-content,[data-gu-ui],[hidden]')) return b
  return all(S.model).find((n) => !n.closest(S.turn + ',message-content,[data-gu-ui]') && visible(n))
}
export function modelName(b = modelButton()) {
  if (!b) return ''
  const n = one(S.modelLabel, b) || b
  const spoken = b.getAttribute('aria-label') || ''
  const selection = spoken.match(
    /(?:当前模式为|目前模式為|current (?:mode|model)(?: is)?)[\s:："'“”‘’「」]*(.+?)[”’"』」。.]*$/i,
  )?.[1]
  const label = clean(
    selection || n.getAttribute('data-model-name') || n.textContent?.trim().split('\n')[0],
    100,
  )
  if (/^(?:select model|选择模型|切换模型|模型)$/i.test(label)) return ''
  const explicit =
    b.getAttribute('data-thinking-level') ||
    one('[data-thinking-level],[data-test-id*="thinking-level"],.thinking-level', b)?.textContent
  const split = modelParts(label)
  const level =
    levelId(explicit) ||
    split.level ||
    all('span', b)
      .map((s) => levelId(s.textContent))
      .find(Boolean)
  return level ? preferenceText(split.name, level) : label
}
const optionBlocked = (n) =>
  n.matches(':disabled,[disabled],[aria-disabled=true],.disabled,[data-locked=true]') ||
  !!one(
    '.disabled,[aria-disabled=true],[data-locked=true],.lock-icon,[data-mat-icon-name="lock"],[fonticon="lock"]',
    n,
  )
const optionLabel = (node) =>
  clean(
    node.dataset.modelName ||
      one('.label,[data-model-name],.mode-title,.model-title,[data-test-id="model-name"]', node)
        ?.textContent ||
      node.innerText?.trim().split('\n')[0] ||
      node.getAttribute('aria-label'),
    100,
  )
const safeOption = (n) =>
  !n.closest(S.turn + ',message-content,[data-gu-ui],[contenteditable=true]') && visible(n)
export function levelChoices(extra) {
  const selector =
    '[role=menuitemradio],[role=menuitem],[role=option],[role=radio],button,gem-menu-item,[data-thinking-level]'
  const roots = all(S.levelMenu)
  if (modelButton()?.getAttribute('aria-expanded') === 'true' || modelChoices().length)
    roots.push(...all('[role=menu],.cdk-overlay-pane [role=radiogroup],.cdk-overlay-pane [role=listbox]'))
  if (extra) roots.push(extra)
  const nodes = [...new Set(roots.flatMap((n) => [...(n.matches(selector) ? [n] : []), ...all(selector, n)]))]
  return nodes.flatMap((node) => {
    const level = levelId(node.dataset.thinkingLevel || optionLabel(node) || node.getAttribute('aria-label'))
    if (
      !level ||
      node.matches(S.model) ||
      !safeOption(node) ||
      node.parentElement?.closest(selector)?.matches('[role=menuitemradio],[role=radio],gem-menu-item')
    )
      return []
    return [
      {
        node,
        level,
        disabled: optionBlocked(node) || !!node.parentElement?.closest('[aria-disabled=true],[disabled]'),
        active: node.matches('[aria-checked=true],[aria-selected=true],[aria-pressed=true],.selected'),
      },
    ]
  })
}
export function levelButton() {
  return all(
    S.levelMenu +
      ',[role=menuitem][aria-haspopup],gem-menu-item[aria-haspopup],.cdk-overlay-pane [aria-haspopup]',
  ).find(
    (n) =>
      n.matches(
        'button[aria-haspopup],[role=button][aria-haspopup],[role=menuitem],gem-menu-item[aria-haspopup]',
      ) &&
      !n.matches(S.model) &&
      !optionBlocked(n) &&
      safeOption(n) &&
      (/^(?:思考(?:等级|級別|級數|等級|级别|程度|强度|強度)|thinking level|reasoning effort)(?:\s|$)/i.test(
        clean(n.getAttribute('aria-label') || n.innerText, 55),
      ) ||
        n.matches('[data-test-id*="thinking-level"]')),
  )
}
export function modelChoices() {
  const nodes = all(S.option)
  return nodes
    .filter((n) => !n.parentElement?.closest(S.option) && safeOption(n))
    .map((node) => {
      const primary = optionLabel(node)
      const secondary = clean(
        one('.sublabel,.model-subtitle', node)?.textContent || node.innerText?.split('\n')[1],
        100,
      )
      const version = secondary.match(/^(?:Gemini\s+)?\d+(?:\.\d+)?\s+([A-Za-z][\w.-]*(?:\s+[\w.-]+){0,3})$/i)
      const name = version?.[1] || primary
      const sub = version ? primary + ' · ' + secondary : secondary
      const disabled = optionBlocked(node)
      const active =
        node.matches('[aria-checked=true],[aria-selected=true],.selected') || !!one('.selected,.active', node)
      const alias = clean(
        node.dataset.modelName || node.getAttribute('data-model-label') || (version ? secondary : ''),
        100,
      )
      return { name, sub, disabled, node, active, alias, primary }
    })
    .filter(
      (x) =>
        x.name &&
        !levelId(x.name) &&
        !/^(?:升级|购买|了解详情|upgrade|buy|learn more|设置|settings|思考级别|thinking level)/i.test(x.name),
    )
}
export function nativeSettings() {
  const n = all(
    S.settings +
      ',:is(button,[role=button],[role=menuitem]):is([aria-label="设置"],[aria-label="設定"],[aria-label="Settings"])',
  ).find(
    (n) =>
      visible(n) && !n.closest(S.turn + ',message-content,[data-gu-ui],.markdown,[contenteditable=true]'),
  )
  return n?.querySelector('button:not([disabled])') || n
}
export function usageMenuEntry() {
  const accepted =
    /^(?:(?:查看|管理|檢視)?(?:用量|使用量|使用|配额|配額)(?:上限|限额|限制|限額|情況|情况|詳情|详情)?|usage(?: limits?| details)?|view usage(?: limits?)?|limits? and usage|利用状況)$/i
  return all(S.usageMenu).find(
    (n) =>
      !n.closest(S.turn + ',message-content,[data-gu-ui]') &&
      visible(n) &&
      !n.matches(':disabled,[aria-disabled=true],.disabled') &&
      [
        n.textContent,
        n.getAttribute('aria-label'),
        n.innerText?.trim().split('\n')[0],
        one('.label,.title-text,.mat-mdc-menu-item-text', n)?.textContent,
      ].some((t) => accepted.test(clean(t, 60))),
  )
}
export function accountHint() {
  const node = one(S.account)
  const s = node?.getAttribute('data-email') || node?.getAttribute('aria-label') || ''
  return s.match(/[^\s()<>,:@]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0]?.toLowerCase() || ''
}
export async function digest(raw, salt) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '\0' + raw))
  return [...new Uint8Array(bytes).slice(0, 24)].map((n) => n.toString(16).padStart(2, '0')).join('')
}
export function readTitle(rows, sidebar) {
  const selected = sidebar?.find((c) => c.id === routeInfo(location.href)?.key)
  const title = clean(selected?.title || one(S.pageTitle)?.textContent || '', 220)
  const tab = clean(document.title.replace(/(?:^|\s[-–—|]\s)(?:Google )?Gemini(?:\s.*)?$/i, ''), 160)
  return (
    title ||
    tab ||
    clean(
      rows
        .find((x) => x.role === 'user')
        ?.body?.textContent?.replace(/^(?:你说|You said|你說)[:：]?\s*/i, ''),
      85,
    ) ||
    '未命名对话'
  )
}
// Only a host-provided message timestamp is meaningful. Dates cited inside an answer,
// and the time when the local index first saw it, are not message timestamps.
export function messageTime({ node, body }) {
  let raw = node.dataset.timestamp || node.dataset.messageTimestamp || node.getAttribute('datetime')
  if (!raw) {
    const time = all('time[datetime],[data-timestamp]', node).find(
      (n) =>
        !own(n) &&
        !n.closest(S.sub + ',blockquote,pre,code') &&
        (body === node ? n.matches('[data-test-id*="timestamp"],[data-message-time]') : !body.contains(n)),
    )
    raw = time?.dateTime || time?.dataset.timestamp
  }
  if (!raw) return 0
  const t = /^\d{10}(?:\d{3})?$/.test(raw)
    ? Number(raw) * (raw.length === 10 ? 1000 : 1)
    : /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(raw)
      ? Date.parse(raw)
      : 0
  return Number.isFinite(t) && t > 0 ? t : 0
}
export function nativeMeasurement({ node, body }, attr) {
  const ownValue = node.getAttribute(attr)
  const other =
    ownValue == null && node !== body
      ? all('[' + attr + ']', node)
          .find((n) => !body.contains(n) && !own(n) && !n.closest(S.sub))
          ?.getAttribute(attr)
      : null
  const raw = ownValue ?? other
  const value = raw && /^\d{1,9}$/.test(raw) ? Number(raw) : null
  return value > 0 ? value : null
}
export function metricText(row) {
  const { body, node } = row
  if (!body) return ''
  if (body !== node && !one(S.sub + ',time[datetime],[data-gu-ui],.cdk-visually-hidden,.katex-mathml', body))
    return body.textContent
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT
      return n.matches(S.ignore + ',' + S.sub + ',time[datetime],.katex-mathml')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_SKIP
    },
  })
  const values = []
  let next
  while ((next = walker.nextNode())) values.push(next.data)
  return values.join('')
}
export function sideEntries(side = one(S.side)) {
  if (!side) return []
  const out = new Map()
  const slot = routeInfo(location.href)?.slot
  for (const node of all(S.row, side)) {
    if (own(node)) continue
    const anchor = node.matches('a') ? node : one('a[href]', node) || node.closest('a[href]')
    let href = anchor?.getAttribute('href') || node.getAttribute('href') || node.dataset.href
    if (!href) {
      const key = node.dataset.conversationId || node.getAttribute('data-chat-id')
      if (key && /^[a-z0-9_-]{5,128}$/i.test(key)) href = '/app/' + key.replace(/^c_/, '')
    }
    const r = href && routeInfo(href)
    if (!r?.key || r.shared || out.has(r.key) || (slot && /^\/u\/\d+\//.test(r.path) && r.slot !== slot))
      continue
    const title = clean(
      one(S.title, node)?.textContent || node.getAttribute('aria-label') || node.textContent,
      260,
    )
    if (title) out.set(r.key, { id: r.key, path: r.path, title, authoritative: true, node })
  }
  return [...out.values()]
}
export function readText(el, limit = 120) {
  if (!el) return ''
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.nodeType === 3
        ? NodeFilter.FILTER_ACCEPT
        : n.matches(S.ignore)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_SKIP,
  })
  let s = '',
    n
  while (s.length < limit && (n = walker.nextNode())) s += n.data.slice(0, limit - s.length) + ' '
  return clean(s, limit)
}
function bodyOf(n, role) {
  if (role === 'user') return one(S.userBody, n) || n
  const main =
    one('message-content .markdown-main-panel', n) || one('message-content .markdown', n) || one(S.body, n)
  if (main && !main.closest(S.sub)) return main
  return all('message-content,.markdown', n).find((item) => !item.closest(S.sub)) || n
}
export function listTurns(root, previous = new WeakMap()) {
  if (!root) return []
  let nodes = all(S.turn, root)
  if (!nodes.some((n) => n.matches(S.answer))) {
    nodes = all(S.turn + ',' + S.fallbackAnswer, root).filter(
      (n) => !n.matches(S.fallbackAnswer) || !n.parentElement?.closest(S.fallbackAnswer),
    )
  }
  const rows = [],
    counts = new Map()
  for (const node of nodes) {
    if (node.parentElement?.closest(S.turn) || node.closest(S.sub) || own(node)) continue
    const role = node.matches(S.user) ? 'user' : 'assistant'
    const existing = previous.get(node)
    if (existing && editing(existing)) {
      existing.n = rows.length
      rows.push(existing)
      continue
    }
    const body =
      existing && !existing.dirty && existing.body.isConnected && node.contains(existing.body)
        ? existing.body
        : bodyOf(node, role)
    const label =
      existing?.body === body && !existing.dirty && existing.label ? existing.label : readText(body, 125)
    const host = node.closest('[data-turn-id],[data-message-id],share-turn-viewer,.conversation-container')
    const candidate =
      node.dataset.messageId ||
      node.getAttribute('data-response-id') ||
      node.getAttribute('data-query-id') ||
      host?.dataset.turnId ||
      host?.dataset.messageId ||
      one('message-content[id]', node)?.id ||
      node.id ||
      host?.id
    const stable =
      candidate &&
      /^[\w.-]{3,140}$/.test(candidate) &&
      !/^(:?mat-|cdk-|ng-|message-\d{1,5}$)/i.test(candidate)
    // When streaming markup has no ID, the associated question is a steadier anchor than
    // a partially rendered response prefix. The occurrence suffix distinguishes branches.
    const previousQuestion = role === 'assistant' && rows.at(-1)?.role === 'user' ? rows.at(-1) : null
    const base =
      role[0] +
      ':' +
      (stable
        ? candidate
        : previousQuestion
          ? 'reply-' + hash(previousQuestion.mid)
          : hash(label || 'pending'))
    const repeat = counts.get(base) || 0
    counts.set(base, repeat + 1)
    const mid = base + (repeat ? '.' + repeat : '')
    const item = existing || {}
    if (existing && existing.body !== body) item.dirty = true
    Object.assign(item, { node, body, role, mid, label, n: rows.length, stable: !!stable })
    previous.set(node, item)
    rows.push(item)
  }
  return rows
}
export function scrollHost(root) {
  if (!root) return document.scrollingElement
  for (let n = root; n && n !== document.body; n = n.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(n).overflowY) && n.clientHeight > 50) return n
  }
  return document.scrollingElement
}
export function textInEditor(e = editor()) {
  return e?.matches('textarea,input') ? e.value : e?.innerText?.replace(/\n+$/, '') || ''
}
export function insertText(value, { overwrite = false, atCaret = false } = {}) {
  const e = editor()
  if (!e || !value) throw Error('未找到可编辑的 Gemini 输入框')
  const old = textInEditor(e)
  const insert = !overwrite && !atCaret && old.trim() ? '\n\n' + value : value
  const selection = getSelection()
  e.focus({ preventScroll: true })
  if (e.matches('textarea,input')) {
    const start = overwrite ? 0 : atCaret ? e.selectionStart : e.value.length
    e.setRangeText(insert, start, overwrite ? e.value.length : atCaret ? e.selectionEnd : start, 'end')
    e.dispatchEvent(new InputEvent('input', { bubbles: true, data: insert, inputType: 'insertText' }))
  } else {
    if (!atCaret || !e.contains(selection.anchorNode)) {
      const range = new Range()
      range.selectNodeContents(e)
      if (!overwrite) range.collapse(false)
      selection.removeAllRanges()
      selection.addRange(range)
    }
    const done = document.execCommand('insertText', false, insert)
    if (!done && textInEditor(e) === old) {
      const r = selection.rangeCount && selection.getRangeAt(0)
      if (!r || !e.contains(r.commonAncestorContainer)) throw Error('请先点击输入框')
      r.deleteContents()
      const text = document.createTextNode(insert)
      r.insertNode(text)
      r.setStartAfter(text)
      r.collapse(true)
      selection.removeAllRanges()
      selection.addRange(r)
      e.dispatchEvent(new InputEvent('input', { bubbles: true, data: insert, inputType: 'insertText' }))
    }
  }
  if (!textInEditor(e).trim()) throw Error('输入框没有接收内容，请重新选择文本')
}
