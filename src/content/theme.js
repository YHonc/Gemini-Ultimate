import { sheet } from '../shared/ui.js'
import { COLORS } from '../shared/config.js'

export function darkLook(look, sys = matchMedia('(prefers-color-scheme: dark)').matches) {
  if (look.theme === 'custom') {
    const v = look.colors.bg
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16))
    return v[0] * 0.25 + v[1] * 0.65 + v[2] * 0.1 < 136
  }
  return ['dark', 'oled'].includes(look.theme) || (['system', 'native'].includes(look.theme) && sys)
}
export function themeVars(look, dark) {
  const light = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, v[1]]))
  const colors =
    look.theme === 'custom'
      ? { ...look.colors }
      : dark
        ? {
            ...light,
            bg: '#202123',
            primary: '#8cdbc7',
            accent: '#f0b377',
            text: '#e7e9eb',
            heading: '#f5f6f8',
            link: '#8fc7fc',
            bubble: '#313337',
            answer: '#e1e3e6',
            code: '#17191c',
            syntax: '#cf9cff',
            inline: '#ffc59d',
            math: '#f1f3f7',
            table: '#232628',
            line: '#43474b',
            quote: '#a3bcb5',
            left: '#191b1d',
            right: '#202325',
            input: '#2c2e31',
            quota: '#8cdbc7',
          }
        : light
  if (look.theme === 'oled')
    Object.assign(colors, {
      bg: '#000000',
      left: '#080808',
      right: '#0b0b0b',
      bubble: '#191919',
      input: '#131313',
      code: '#0d0d0d',
      table: '#090909',
    })
  if (look.theme === 'minimal')
    Object.assign(colors, {
      bg: '#fbfbf9',
      left: '#f6f6f2',
      code: '#f0f1ed',
      bubble: '#f1f2ed',
      primary: '#3b5144',
    })
  if (look.codeTheme !== 'auto')
    Object.assign(
      colors,
      {
        night: { code: '#171a21', syntax: '#d1a5f0', codeInk: '#e2e8f0' },
        paper: { code: '#f5f6f7', syntax: '#914293', codeInk: '#202124' },
        forest: { code: '#0d2724', syntax: '#8fddbe', codeInk: '#d3eee4' },
      }[look.codeTheme],
    )
  const fonts = {
    system: '"Segoe UI",system-ui,"Microsoft YaHei UI",sans-serif',
    sans: 'Arial,"Microsoft YaHei",sans-serif',
    serif: 'Georgia,"Noto Serif CJK SC","SimSun",serif',
    mono: '"Cascadia Code",Consolas,monospace',
    custom: '"' + look.fontCustom + '","Segoe UI",sans-serif',
  }
  return { ...colors, codeInk: colors.codeInk || colors.answer, family: fonts[look.font] }
}
// Parse locally, then only re-emit style rules. No imports, remote assets or escaped resource functions.
export function customRules(css) {
  if (!css?.trim()) return ''
  const s = css.replace(/\/\*[\s\S]*?\*\//g, '')
  if (
    /[@\\]|(?:url|image|image-set|cross-fade|paint|element|expression|src)\s*\(|-moz-binding|behavior\s*:|:visited|javascript:/i.test(
      s,
    )
  )
    throw Error('自定义 CSS 仅支持本地样式规则，不能引用外部资源、转义或 @ 规则')
  const rules = new CSSStyleSheet()
  rules.replaceSync(s)
  if (!rules.cssRules.length) throw Error('未识别到有效的 CSS 规则')
  const allowed = [...rules.cssRules]
    .map((r) => {
      if (!(r instanceof CSSStyleRule) || r.cssRules?.length) throw Error('请使用单层 CSS 样式规则')
      if (/gu-ultimate|gu-sidebar|data-gu-ui/i.test(r.selectorText))
        throw Error('自定义 CSS 不能修改扩展控制面板')
      for (const prop of [...r.style]) r.style.setProperty(prop, r.style.getPropertyValue(prop), 'important')
      return r.cssText
    })
    .join('\n')
  return '@layer gu-user{' + allowed + '}'
}
export function syncHost(node, look, dark) {
  node.toggleAttribute('data-dark', dark)
  const vars = themeVars(look, dark)
  for (const k of ['--gu-accent', '--gu-panel', '--gu-quota', '--gu-bg']) node.style.removeProperty(k)
  if (look.theme === 'custom' || look.theme === 'oled') {
    node.style.setProperty('--gu-panel', vars.right)
    node.style.setProperty('--gu-bg', vars.right)
    node.style.setProperty('--gu-accent', vars.primary)
    node.style.setProperty('--gu-quota', vars.quota)
  }
  node.style.setProperty('--gu-motion', look.motion + 'ms')
}
export function themeCSS(x, dark) {
  if (x.theme === 'native') return ''
  const v = themeVars(x, dark),
    css = []
  function rule(sel, props) {
    css.push(
      sel +
        '{' +
        props
          .split(';')
          .filter(Boolean)
          .map((p) => p + '!important')
          .join(';') +
        '}',
    )
  }
  const page =
    ':is(bard-sidenav-content,chat-window,chat-window-content,share-landing-page,chat-app,main,[data-test-id="chat-history-container"])'
  const ai =
    ':is(model-response,share-turn-viewer response-container,[data-message-author-role=assistant],message-content)'
  const md =
    ':is(message-content .markdown,.markdown-main-panel,[data-message-author-role=assistant] [data-message-content],model-response .markdown)'
  const query =
    ':is(.query-text,.user-query-text,[data-test-id="user-query-text"],[data-message-author-role=user] [data-message-content])'
  const nav =
    ':is(bard-sidenav,side-navigation-content,.sidenav-with-history-container,[data-gemini-sidebar])'
  const input =
    ':is(input-area-v2 .text-input-field,.input-area-container .text-input-field,rich-textarea,.ql-editor[role=textbox])'
  const base = 'color:' + v.text + ';background-color:' + v.bg
  const minimal = x.theme === 'minimal'
  const tokens = {
    'gem-sys-color--surface': v.bg,
    'gem-sys-color--surface-bright': v.bg,
    'gem-sys-color--on-surface': v.text,
    'gem-sys-color--on-surface-variant': v.answer,
    'gem-sys-color--on-surface-low': v.quote,
    'gem-sys-color--primary': v.primary,
    'gem-sys-color--on-primary': dark ? '#052d28' : '#ffffff',
    'gem-sys-color--surface-container': v.left,
    'gem-sys-color--surface-container-low': v.left,
    'gem-sys-color--surface-container-lowest': v.bg,
    'gem-sys-color--surface-container-high': v.bubble,
    'gem-sys-color--surface-container-highest': v.bubble,
    'gem-sys-color--outline-variant': v.line,
    'gem-sys-color--inverse-surface': v.text,
    'gem-sys-color--inverse-on-surface': v.bg,
    'lumi-sys-color--on-surface': v.text,
    'lumi-sys-color--on-surface-variant': v.quote,
    'lumi-sys-color--on-surface-low': v.line,
    'lumi-sys-color--surface-dim': v.bubble,
    'lumi-sys-color--surface-bright': v.input,
    'lumi-sys-color--surface-background': v.bg,
    'lumi-sys-color--surface': v.bg,
    'lumi-sys-color-states--hover-on-surface': 'color-mix(in srgb,' + v.text + ' 9%,transparent)',
    'lumi-sys-color-states--pressed-on-surface': 'color-mix(in srgb,' + v.text + ' 15%,transparent)',
    'bard-color-form-field-placeholder': v.quote,
    'bard-color-on-new-conversation-button': v.text,
    'bard-color-synthetic--chat-window-surface-container': v.bg,
    'bard-color-synthetic--chat-window-surface-container-highest': v.input,
    'mat-list-list-item-label-text-color': v.text,
    'mat-list-list-item-leading-icon-color': v.text,
  }
  rule(
    'html:root,html body',
    'color-scheme:' +
      (dark ? 'dark' : 'light') +
      ';' +
      Object.entries(tokens)
        .map(([k, val]) => '--' + k + ':' + val)
        .join(';'),
  )
  rule('html,body,' + page, base)
  rule(nav, 'color:' + v.text + ';background-color:' + v.left)
  rule(
    nav +
      ' :is(.conversation-title,.conversation-title-text,[data-test-id="conversation-title"],.title-text,.gds-body-l,.action-link),.gemini-sidenav-text,.zero-state-container .message-text',
    'color:' + v.text + ';font-family:' + v.family,
  )
  rule(':is(.signed-out-disclaimer,[data-test-id=signed-out-disclaimer])', 'color:' + v.quote)
  rule(
    'gem-button.gem-button-type-accent button',
    'background-color:' + v.primary + ';color:' + (dark ? '#072822' : '#ffffff'),
  )
  rule(
    'gem-button.gem-button-type-accent :is(.gem-button-content,.gds-body-m,.mdc-button__label)',
    'color:' + (dark ? '#072822' : '#ffffff'),
  )
  rule(
    ':is(.conversation-container,conversation-container,share-turn-viewer,.share-viewer_chat-container,[data-gu-turn-pair])',
    'max-width:min(' + x.width + 'px,100%);margin-inline:auto',
  )
  rule(
    ':is(.input-area-container,input-container .input-area-fieldset)',
    'max-width:min(' + x.inputWidth + 'px,100%);margin-inline:auto',
  )
  rule(input, 'background-color:' + v.input + ';color:' + v.text + ';caret-color:' + v.primary)
  rule(
    'input-area-v2 .text-input-field',
    'border-radius:' + Math.max(9, x.radius + 6) + 'px;box-shadow:0 0 0 1px ' + v.line + ',0 3px 12px #1111',
  )
  rule(
    'rich-textarea .ql-editor,.ql-editor[role="textbox"]',
    'font-family:' + v.family + ';font-size:' + x.fontSize + 'px;line-height:1.55',
  )
  rule('rich-textarea .ql-editor::before', 'color:color-mix(in srgb,' + v.text + ' 62%,transparent)')
  rule(
    'user-query .user-query-bubble-with-background,[data-message-author-role=user] .user-bubble',
    'background-color:' + v.bubble + ';border-radius:' + x.radius + 'px;color:' + v.text,
  )
  rule(
    'user-query .query-content,.user-query-container .query-bubble-anchor',
    'justify-content:' + (x.align === 'left' ? 'flex-start' : 'flex-end'),
  )
  rule(
    query,
    'font:' +
      x.weight +
      ' ' +
      x.fontSize +
      'px/' +
      Math.min(1.85, x.leading) +
      ' ' +
      v.family +
      ';color:' +
      v.text +
      ';overflow-wrap:anywhere',
  )
  rule(ai, 'color:' + v.answer)
  rule(
    md,
    'font:' +
      x.weight +
      ' ' +
      x.fontSize +
      'px/' +
      x.leading +
      ' ' +
      v.family +
      ';color:' +
      v.answer +
      ';overflow-wrap:anywhere;letter-spacing:normal',
  )
  rule(md + ' :is(p,li,dd,td,th)', 'font-family:inherit;font-size:inherit;line-height:inherit;color:inherit')
  rule(md + ' p', 'margin-block:0 ' + x.gap + 'px')
  rule(md + ' :is(li,blockquote)>p:last-child', 'margin-bottom:0')
  rule(
    md + ' :is(h1,h2,h3,h4,h5,h6)',
    'color:' +
      v.heading +
      ';font-family:' +
      v.family +
      ';font-weight:650;letter-spacing:-.018em;line-height:1.42;margin:1.35em 0 .53em',
  )
  ;[1.52, 1.32, 1.16, 1.04, 1, 0.96].forEach((s, i) => rule(md + ' h' + (i + 1), 'font-size:' + s + 'em'))
  rule(md + ' > :first-child', 'margin-top:0')
  rule(md + ' :is(ol,ul)', 'padding-inline-start:1.55em;margin-block:.45em .9em')
  rule(md + ' li', 'margin-block:.23em')
  rule(md + ' li::marker', 'color:' + v.quote)
  rule(
    md + ' blockquote',
    'border:0;border-inline-start:3px solid ' +
      v.quote +
      ';padding:.25em 1em;color:' +
      v.quote +
      ';margin:1em 0;background-color:transparent',
  )
  rule(
    md + ' :is(a,[data-citation-index])',
    'color:' + v.link + ';text-decoration-thickness:1px;text-underline-offset:3px',
  )
  rule(md + ' a:hover', 'text-decoration:underline')
  rule(
    md + ' :not(pre)>code:not(.code-container)',
    'font: .88em/1.5 "Cascadia Mono",Consolas,monospace;color:' +
      v.inline +
      ';background-color:' +
      v.bubble +
      ';border-radius:5px;padding:.12em .35em;overflow-wrap:anywhere',
  )
  rule(
    md + ' :is(.code-block,.code-block-decoration,pre)',
    'color:' + v.codeInk + ';background-color:' + v.code,
  )
  rule(
    md +
      ' :is(code-block,.code-block,.formatted-code-block-in-response,[data-test-id="code-block"]) :is(.code-block-decoration,.code-block-decoration-container,.code-block-header,.code-block-content,.code-block-internal-container,.code-block-wrapper,.code-container)',
    'background-color:' + v.code + ';color:' + v.codeInk + ';border-color:' + v.line,
  )
  rule(
    md +
      ' :is(code-block,.code-block,[data-test-id="code-block"]) :is(button,gem-icon,mat-icon,.code-language,.code-block-decoration span)',
    'color:' + v.codeInk + ';fill:currentColor',
  )
  rule(
    md +
      ' :is(code-block,.code-block,[data-test-id="code-block"]) :is(pre,.code-block-decoration,.code-container)',
    'border-radius:0;margin:0',
  )
  rule(
    md +
      ' :is(code-block>.code-block,code-block>div,.code-block-internal-container,.formatted-code-block-in-response)',
    'background:' +
      v.code +
      ';color:' +
      v.codeInk +
      ';border-radius:' +
      Math.max(6, x.radius - 4) +
      'px;box-shadow:inset 0 0 0 1px ' +
      v.line,
  )
  rule(
    'code-block .formatted-code-block-internal-container',
    'padding:0;background-color:' +
      v.code +
      ';color:' +
      v.codeInk +
      ';border-radius:' +
      Math.max(6, x.radius - 4) +
      'px;overflow:clip',
  )
  rule(
    'code-block .code-block-decoration.header-formatted',
    'padding:3px 12px 3px 16px;background-color:' +
      v.code +
      ';border-bottom:1px solid color-mix(in srgb,' +
      v.codeInk +
      ' 12%, transparent);color:' +
      v.codeInk,
  )
  rule(
    'code-block .code-block:has(.formatted-code-block-internal-container)',
    'margin-inline:0;max-width:100%;border:1px solid color-mix(in srgb,' + v.codeInk + ' 13%, transparent)',
  )
  rule(md + ' :is(.code-block,pre)', 'border-radius:' + Math.max(5, x.radius - 4) + 'px;max-width:100%')
  rule(md + ' pre', 'padding:15px 17px;overflow-x:auto;margin-block:.5em 1em')
  rule(md + ' pre', 'font: ' + Math.round(x.fontSize * 0.88) + 'px/1.65 "Cascadia Mono",Consolas,monospace')
  rule(md + ' pre code', 'font:inherit;color:inherit;background-color:transparent')
  rule(md + ' :is(.hljs-keyword,.hljs-built_in,.token.keyword,.hljs-selector-tag)', 'color:' + v.syntax)
  rule(md + ' :is(.hljs-string,.token.string)', 'color:' + v.primary)
  rule(md + ' :is(.hljs-number,.token.number)', 'color:' + v.accent)
  rule(md + ' :is(.hljs-comment,.token.comment)', 'color:' + v.quote + ';font-style:italic')
  rule(md + ' :is(.math-inline,.math-block,.katex,math)', 'color:' + v.math)
  rule(
    md + ' :is(.math-block,.katex-display)',
    'max-width:100%;overflow-x:auto;overflow-y:hidden;padding-block:.35em',
  )
  rule(
    md + ' table',
    'background-color:' +
      v.table +
      ';border-collapse:separate;border-spacing:0;color:' +
      v.text +
      ';max-width:100%;font-size:.95em',
  )
  rule(
    md + ' :is(th,td)',
    'border:0;border-bottom:1px solid ' + v.line + ';padding:10px 13px;vertical-align:top',
  )
  rule(md + ' th', 'font-weight:600;background-color:' + v.bubble)
  rule(md + ' :is(img,video)', 'max-width:100%;height:auto;border-radius:' + x.radius + 'px')
  rule(':is(.response-container-content,.query-content,share-turn-viewer)', 'min-width:0')
  rule('infinite-scroller.chat-history', 'padding-inline:' + x.padding + 'px')
  rule(
    ':is(infinite-scroller,side-navigation-content *,message-content pre,.table-block,rich-textarea)',
    'scrollbar-width:' + (x.barSize < 10 ? 'thin' : 'auto') + ';scrollbar-color:' + v.line + ' transparent',
  )
  rule(
    ':is(infinite-scroller,side-navigation-content *,message-content pre)::-webkit-scrollbar',
    'width:' + x.barSize + 'px;height:' + x.barSize + 'px',
  )
  rule(
    ':is(.response-footer,.response-actions,message-actions) button',
    'border-radius:8px;transition:background-color ' + x.motion + 'ms',
  )
  if (minimal) rule(md + ' :is(pre,blockquote)', 'box-shadow:none;border-radius:5px')
  return css.join('\n')
}
export function mountTheme(ctx, life) {
  let release
  const media = matchMedia('(prefers-color-scheme: dark)')
  const render = () => {
    const x = ctx.opts.features.theme ? ctx.opts.look : { ...ctx.opts.look, theme: 'native' }
    const dark = darkLook(x, media.matches)
    ctx.dark = dark
    syncHost(ctx.node, x, dark)
    release?.()
    if (ctx.prePaint && ctx.prePaint.dark === dark && ctx.prePaint.look === JSON.stringify(x))
      release = ctx.prePaint.release
    else {
      ctx.prePaint?.release()
      if (x.theme !== 'native') {
        let custom = ''
        if (x.theme === 'custom')
          try {
            custom = customRules(x.css)
          } catch (e) {
            ctx.error('自定义样式', e)
          }
        release = sheet(document, themeCSS(x, dark) + '\n' + custom)
      }
    }
    ctx.prePaint = null
    ctx.emit('theme', dark)
  }
  render()
  life.on(media, 'change', render)
  life.use(() => release?.())
}
export function paintBeforeLayout(opts) {
  if (!opts.enabled || !opts.features.theme || opts.look.theme === 'native') return null
  const x = opts.look,
    dark = darkLook(x)
  const custom = x.theme === 'custom' ? customRules(x.css) : ''
  return { look: JSON.stringify(x), dark, release: sheet(document, themeCSS(x, dark) + '\n' + custom) }
}
