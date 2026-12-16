// The cold layout and the live information row reserve the same space.
export const infoLineHeight = 29
export function hasInfoLine(role, settings, shortcuts) {
  return !!(
    settings.timestamps ||
    (role === 'assistant' && (settings.elapsed || settings.tokens || settings.thoughts || shortcuts.length))
  )
}

export function textMetrics(text) {
  const han = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) || [])
    .length
  return {
    characters: text.length,
    han,
    words: han + (text.match(/[a-zA-Z0-9]+(?:['-][a-zA-Z0-9]+)*/g) || []).length,
    weight: han * 0.9 + (text.length - han) / 4,
  }
}
export function exactTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const date = new Date(ms)
  if (!Number.isFinite(+date)) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':')
  )
}
export function elapsedText(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  if (ms < 1000) return Math.round(ms) + ' ms'
  const secs = Math.round(ms / 100) / 10
  if (secs < 60) return secs.toFixed(1) + ' 秒'
  return Math.floor(secs / 60) + ' 分 ' + (secs % 60).toFixed(1) + ' 秒'
}
