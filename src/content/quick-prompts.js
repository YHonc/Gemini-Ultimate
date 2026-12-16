import { el, icon, btn, coords } from '../shared/ui.js'
import { textInEditor, insertText } from './adapter.js'

// Explicit, opt-in "//" prefix. Never triggers from an IME composition or a nonempty conversation draft.
export function mountQuickPrompts(ctx, life) {
  let dropdown = null,
    query = '',
    choices = [],
    active = 0,
    composing = false,
    source = null,
    dismissed = ''
  function close() {
    dropdown?.remove()
    dropdown = null
    choices = []
    source = null
    active = 0
  }
  function place() {
    if (!dropdown || !ctx.editor?.isConnected) return close()
    const rect = ctx.editor.getBoundingClientRect()
    if (rect.bottom < 10 || rect.top > innerHeight) return close()
    coords(dropdown, rect, 'above', 12)
    dropdown.style.left = Math.max(9, Math.min(innerWidth - dropdown.offsetWidth - 10, rect.left)) + 'px'
  }
  function paint() {
    if (!dropdown) return
    dropdown.querySelectorAll('[role=option]').forEach((n, i) => {
      n.classList.toggle('chosen', i === active)
      n.setAttribute('aria-selected', String(i === active))
    })
  }
  async function choose(i) {
    const entry = choices[i],
      input = source,
      original = query,
      owner = ctx.owner
    if (!entry || !input || !owner) return close()
    close()
    const full = await ctx.call('entries', { kind: 'prompts', key: entry.id })
    if (!full) throw Error('请重新选择提示词')
    await ctx.insertTemplate(full, (value) => {
      if (owner !== ctx.owner || input !== ctx.editor || !input.isConnected)
        throw Error('已切换对话，插入已取消')
      if (textInEditor(input) !== original) throw Error('草稿已变化，请重新选择提示词')
      insertText(value, { overwrite: true })
    })
  }
  function update() {
    const e = ctx.editor
    if (!e?.isConnected || ctx.route?.shared || composing || !ctx.space.prompts.length) return close()
    const value = textInEditor(e)
    if (!/^\/\/[^\r\n]{0,64}$/.test(value) || dismissed === value) return close()
    const term = value.slice(2).toLowerCase().trim()
    choices = ctx.space.prompts
      .filter((p) => !term || [p.name, ...p.tags].join(' ').toLowerCase().includes(term))
      .slice(0, 6)
    if (!choices.length) return close()
    active = 0
    source = e
    query = value
    if (!dropdown) {
      dropdown = el('div', { class: 'gu-menu gu-quick', role: 'listbox', 'aria-label': '快速插入提示词' })
      dropdown.onmousedown = (e) => e.preventDefault()
      ctx.rootUI.append(dropdown)
    }
    dropdown.replaceChildren(
      ...choices.map((entry, i) => {
        const node = btn(entry.name, () => ctx.task(() => choose(i)), {
          attrs: { role: 'option' },
          title: [entry.name, ...entry.tags].join(' · '),
        })
        node.replaceChildren(
          icon('spark', 16),
          el('span', 'cut flex', entry.name),
          el('span', 'quick-tag', entry.tags[0] || ''),
        )
        node.onpointerenter = () => {
          active = i
          paint()
        }
        return node
      }),
    )
    paint()
    place()
  }
  life.on(
    document,
    'input',
    (e) => {
      if (composing || e.isComposing || !ctx.editor?.contains(e.target)) return
      dismissed = ''
      update()
    },
    { capture: true },
  )
  life.on(
    document,
    'compositionstart',
    () => {
      composing = true
      close()
    },
    { capture: true },
  )
  life.on(
    document,
    'compositionend',
    () => {
      composing = false
      life.frame(update)
    },
    { capture: true },
  )
  life.on(
    window,
    'keydown',
    (e) => {
      if (
        !dropdown ||
        e.isComposing ||
        composing ||
        e.keyCode === 229 ||
        e.altKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.metaKey
      )
        return
      if (!source?.contains(e.target) || textInEditor(source) !== query) return close()
      if (!['Escape', 'ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') {
        dismissed = query
        close()
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        life.run(choose, active)
        return
      }
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
      paint()
    },
    { capture: true },
  )
  life.on(
    document,
    'pointerdown',
    (e) => {
      if (dropdown && !e.composedPath().includes(ctx.node) && !source?.contains(e.target)) close()
    },
    { capture: true, passive: true },
  )
  life.on(
    document,
    'scroll',
    () => {
      if (dropdown) place()
    },
    { capture: true, passive: true },
  )
  life.on(
    window,
    'resize',
    () => {
      if (dropdown) place()
    },
    { passive: true },
  )
  ctx.listen(life, 'route', close)
  ctx.listen(life, 'privacy', close)
  ctx.listen(life, 'space', () => {
    if (dropdown || (ctx.editor && document.activeElement === ctx.editor)) update()
  })
  life.use(close)
}
