import { clean } from './util.js'

const levels = /^(?:low|medium|high|低|中|高)$/i
export function levelId(text) {
  const value = clean(text, 60).replace(
    /^(?:思考(?:程度|级别|等级|等級|級別|强度|強度|深度)|推理(?:强度|強度)|thinking(?: level)?|reasoning(?: effort)?)\s*[：:]?\s*/i,
    '',
  )
  if (!levels.test(value)) return ''
  return /^(low|低)$/i.test(value) ? 'low' : /^(medium|中)$/i.test(value) ? 'medium' : 'high'
}
export function isAuto(name) {
  return /^(?:自动|自動|auto|automatic|自动选择|自動選擇)$/i.test(clean(name, 100))
}
export function modelParts(value, level = '') {
  const raw = clean(value, 100)
  const parts = raw.match(
    /^(.+?)(?:(?:\s*[-·•|,，/（(]\s*|\s+)(?:思考(?:级别|程度|強度|强度)?[：: ]*|thinking(?: level)?[ :]+)?(low|medium|high|高|中|低)[）)]?|(?<=[a-z0-9])(高|中|低))$/i,
  )
  const name = clean(parts?.[1] || raw, 100)
  return { name, level: name && !isAuto(name) ? levelId(level) || levelId(parts?.[2] || parts?.[3]) : '' }
}
export function modelKey(name) {
  const base = modelParts(name).name
  return isAuto(base) ? 'auto' : base.replace(/^gemini\s+(?=[a-z])/i, '').toLowerCase()
}
export function modelFits(display, wanted, level = '', choices = []) {
  if (!display || !wanted) return false
  const actual = modelParts(display),
    target = modelParts(wanted, level)
  const a = modelKey(actual.name),
    t = modelKey(target.name)
  const match =
    a === t ||
    choices.some((c) => {
      const names = [c.name, c.alias, c.primary].filter(Boolean).map(modelKey)
      return names.includes(a) && names.includes(t)
    })
  return match && (!target.level || target.level === actual.level)
}
export function levelName(level) {
  return { low: '低', medium: '中', high: '高' }[level] || ''
}
export function preferenceText(name, level) {
  const m = modelParts(name, level)
  return m.name + (m.level ? ' · ' + levelName(m.level) : '')
}
