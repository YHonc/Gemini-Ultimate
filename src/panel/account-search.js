import { all, one, S, visible, accountHint, sideEntries } from '../content/adapter.js'
import { btn, el, help, line } from '../shared/ui.js'
import { sleep } from '../shared/util.js'
import { routeInfo } from '../shared/library.js'

// Only the search box opened from Gemini's own navigation is a valid target.
// Do not type into an arbitrary textbox, synthesize Enter or submit a form.
const launchers =
  'button,[role=button],[data-test-id="search-button"],[data-test-id="search-chats"],[data-test-id="open-search"],a[href$="/search"]'
const searchName =
  /^(?:搜索(?:对话(?:内容)?|聊天(?:记录)?|历史对话)?|搜尋(?:對話(?:內容)?|聊天(?:記錄)?)?|search(?: chats?| conversations?| chat history| your chats)?)$/i
function launcher(ctx) {
  const nodes = all(launchers, ctx.side).concat(
    all(':is(bard-sidenav,side-navigation-header,header) :is(button,[role=button])'),
  )
  return nodes.find(
    (n) =>
      !n.closest('[data-gu-ui],' + S.sideList + ',' + S.turn) &&
      visible(n) &&
      !n.matches(':disabled,[aria-disabled=true]') &&
      (n.matches(
        '[data-test-id="search-button"],[data-test-id="search-chats"],[data-test-id="open-search"],a[href$="/search"]',
      ) ||
        [n.getAttribute('aria-label'), n.getAttribute('title')].some((s) => searchName.test(s?.trim()))),
  )
}
function searchBox() {
  const boxes = all('input[type=search],input[type=text],input:not([type]),input[role=searchbox]').filter(
    (n) =>
      !n.disabled &&
      !n.readOnly &&
      visible(n) &&
      !n.closest('[data-gu-ui],' + S.turn + ',' + S.inputWrap + ',rich-textarea,.markdown') &&
      ([n.placeholder, n.getAttribute('aria-label')].some((t) => searchName.test(t?.trim())) ||
        (n.closest('[role=dialog],dialog,.cdk-overlay-pane') &&
          n.matches('[role=searchbox],[type=search]')) ||
        n.closest(
          'search-dialog,search-conversations,chat-search,[role=search],[data-test-id*="search-dialog"]',
        )),
  )
  return boxes.length === 1 ? boxes[0] : null
}
async function searchAccount(ctx, value, life) {
  const owner = ctx.owner,
    slot = ctx.route?.slot,
    account = accountHint()
  const valid = () =>
    life.active &&
    !document.hidden &&
    owner === ctx.owner &&
    slot === ctx.route?.slot &&
    account === accountHint()
  if (!valid() || ctx.route?.shared) throw Error('请先打开已登录的 Gemini 主页')
  let box = searchBox()
  const opened = !box
  if (!box) {
    const button = launcher(ctx)
    if (!button) throw Error('未找到账号搜索入口，请先展开 Gemini 左侧栏')
    button.click()
    for (let i = 0; i < 30 && valid() && !box; i++) {
      await sleep(65)
      box = searchBox()
    }
  }
  if (!valid()) return
  if (!box) throw Error('未识别到 Gemini 搜索框，请在原生搜索中输入关键词')
  if (!opened && value && box.value && box.value !== value) throw Error('Gemini 搜索框已有关键词，已保留原文')
  // Gemini restores the previous search term while constructing the dialog.
  // A freshly opened search is explicitly for the new query. A field already
  // being edited by the user must never be overwritten.
  if (opened) {
    const original = box
    let manual = false
    const typed = (e) => {
      if (e.isTrusted) manual = true
    }
    original.addEventListener('input', typed)
    await sleep(140)
    original.removeEventListener('input', typed)
    if (manual || !valid()) return
    box = searchBox()
    if (!box || box !== original) throw Error('请在 Gemini 搜索框输入关键词')
  }
  if (!valid() || !box.isConnected || box.disabled || box.readOnly) return
  box.focus({ preventScroll: true })
  if (box.value !== value && (opened || value)) {
    box.value = value
    box.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: value ? 'insertText' : 'deleteContentBackward',
        data: value || null,
      }),
    )
    await sleep(200)
    if (!valid()) return
    if (box.value !== value) throw Error('请在 Gemini 搜索框输入关键词')
  }
  ctx.closePanel?.()
  if (box.isConnected) box.focus({ preventScroll: true })
}

function listScroller(side) {
  const example = one(S.row, side) || one(S.sideList, side)
  for (let n = example?.parentElement; n && side.contains(n); n = n.parentElement)
    if (
      n.clientHeight > 64 &&
      n.scrollHeight > n.clientHeight + 3 &&
      /auto|scroll/.test(getComputedStyle(n).overflowY)
    )
      return n
  return null
}
// Pull in only titles exposed by normal sidebar scrolling. A quiet bottom is
// not evidence that the website has returned every conversation in the account.
async function expandTitles(ctx, life, progress, stopped) {
  const side = ctx.side,
    account = accountHint(),
    owner = ctx.owner,
    epoch = ctx.routeVersion
  if (!side || !visible(side) || side.getBoundingClientRect().width < 112)
    throw Error('请先展开 Gemini 左侧栏')
  if (!account || ctx.temporary || !owner?.startsWith('user-'))
    throw Error('请先确认当前账号，临时空间不批量读取历史标题')
  const valid = () =>
    life.active &&
    ctx.panelVisible &&
    !stopped() &&
    !document.hidden &&
    owner === ctx.owner &&
    epoch === ctx.routeVersion &&
    side === ctx.side &&
    side.isConnected &&
    accountHint() === account
  const saved = new Map()
  const port = listScroller(side)
  const top = port?.scrollTop
  let last = 0,
    changedAt = performance.now(),
    priorHeight = -1,
    limited = false,
    quietMs = 5700,
    stepped = false,
    changed = true,
    entries = [],
    didNudge = false,
    delay = 150
  const remember = (entries) => {
    const batch = []
    for (const { node, ...entry } of entries) {
      if (saved.get(entry.id) === entry.title) continue
      batch.push({ ...entry, originOrder: saved.size })
      saved.set(entry.id, entry.title)
    }
    return batch
  }
  const interaction = new AbortController()
  let manual = false
  const stop = () => {
    manual = true
  }
  const changes = new MutationObserver(() => {
    changed = true
  })
  changes.observe(port || side, { subtree: true, childList: true, characterData: true })
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    side.addEventListener(event, stop, { capture: true, passive: true, signal: interaction.signal })
  try {
    if (port) {
      port.scrollTop = 0
      await sleep(140)
    }
    while (valid() && !manual) {
      if (port && !port.isConnected) break
      if (changed || stepped) {
        changed = stepped = false
        entries = sideEntries(side).filter(
          (entry) =>
            !ctx.foreign.has(entry.node) &&
            (!/^\/u\/\d+\//.test(entry.path) || routeInfo(entry.path)?.slot === ctx.route.slot),
        )
        const batch = remember(entries)
        for (let i = 0; i < batch.length && valid() && !manual; i += 150)
          await ctx.call('catalog', { refs: batch.slice(i, i + 150), active: '' })
        if (!valid() || manual) break
        if (saved.size !== last) {
          progress(saved.size)
          const floor = saved.size >= 100 ? 15000 : 5700
          if (last)
            quietMs = Math.max(floor, Math.min(35000, Math.round((performance.now() - changedAt) * 3.3)))
          else quietMs = floor
          last = saved.size
          changedAt = performance.now()
          didNudge = false
          delay = 150
        }
      }
      if (!port || !port.isConnected) break
      const max = port.scrollHeight - port.clientHeight
      if (max !== priorHeight) {
        priorHeight = max
        changed = true
      }
      if (saved.size >= 10000) {
        limited = true
        break
      }
      const atEnd = port.scrollTop >= max - 3
      const quiet = performance.now() - changedAt
      const busy =
        atEnd && one('[aria-busy=true],mat-progress-spinner,[role=progressbar],.loading-spinner', port)
      const loading = busy && visible(busy)
      if (atEnd && !changed && quiet > (loading ? Math.max(30000, quietMs) : quietMs)) break
      if (atEnd && !loading && !didNudge && quiet > quietMs * 0.5 && max > 130) {
        // Re-enter the lazy-load boundary once. Do not keep requesting an
        // exhausted history, and never reset this deadline for a spinner.
        didNudge = true
        port.scrollTop = max - 110
      }
      if (!atEnd) {
        const virtual =
          entries.length &&
          entries.at(-1).node.getBoundingClientRect().bottom <
            port.getBoundingClientRect().top + max - port.scrollTop - port.clientHeight
        const before = port.scrollTop
        port.scrollTop = virtual ? Math.min(max, port.scrollTop + Math.floor(port.clientHeight * 0.88)) : max
        stepped = virtual
        if (port.scrollTop <= before && quiet > quietMs) break
      }
      await sleep(atEnd ? delay : 180)
      delay = Math.min(650, delay + 90)
    }
    return { seen: last, stopped: !valid() || manual, limited }
  } finally {
    interaction.abort()
    changes.disconnect()
    if (
      !manual &&
      port?.isConnected &&
      ctx.owner === owner &&
      ctx.routeVersion === epoch &&
      accountHint() === account
    )
      port.scrollTop = top
  }
}
export function accountSearch(ctx, life, query, update) {
  const log = el('div', { class: 'gp-account-report', role: 'status', hidden: true })
  let stop = false,
    reading = false
  let latest = 0
  ctx.listen(life, 'side', () => {
    if (!reading && latest && ctx.sideRows.length > latest) {
      latest = ctx.sideRows.length
      log.textContent = '侧栏后来又加载了标题 · 当前 ' + latest + ' 个'
    }
  })
  const find = btn(
    '搜索 Gemini 账号',
    () =>
      ctx.task(async () => {
        if (find.disabled) return
        find.disabled = true
        try {
          await searchAccount(ctx, query.value.trim(), life)
        } finally {
          find.disabled = false
        }
      }),
    { icon: 'search', cls: 'small soft', title: '仅在点击时把上方关键词填入 Gemini 官方搜索框' },
  )
  const scan = btn(
    '补齐标题',
    () =>
      ctx.task(async () => {
        if (reading) {
          stop = true
          return
        }
        reading = true
        latest = 0
        find.disabled = true
        stop = false
        scan.textContent = '停止'
        scan.setAttribute('aria-label', '停止读取标题')
        log.hidden = false
        log.textContent = '正在读取左侧栏…'
        try {
          const data = await expandTitles(
            ctx,
            life,
            (n) => {
              log.textContent = '已看到 ' + n + ' 个标题 · 可随时停止'
            },
            () => stop,
          )
          if (!life.active) return
          latest = data.stopped ? 0 : data.seen
          log.textContent =
            (data.stopped ? '已停止' : data.limited ? '已达本次读取上限' : '本次侧栏读取结束') +
            ' · ' +
            data.seen +
            ' 个不重复标题'
          if (!data.seen && !data.stopped) log.textContent = '未找到对话标题，请检查侧栏和网络连接'
          await update()
        } catch (error) {
          if (life.active) log.textContent = error.message
        } finally {
          reading = false
          scan.textContent = '补齐标题'
          scan.setAttribute('aria-label', '补齐标题')
          find.disabled = false
        }
      }),
    { cls: 'small secondary', title: '临时滚动 Gemini 侧栏，收录加载到的标题，结束后返回原位' },
  )
  const scope = el(
    'div',
    'gp-account-tools',
    line(
      find,
      scan,
      help(
        '输入时只查本机。点账号搜索将关键词交给 Gemini，可查找未收录的对话。补齐标题会滚动侧栏，不打开对话，无法保证取回账号全部记录。',
      ),
    ),
    log,
  )
  return scope
}
