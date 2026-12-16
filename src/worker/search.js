import { clean, localDay, unique } from '../shared/util.js'
export const fold = (s) =>
  String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim()
function fingerprint(s) {
  let code = 0
  for (let i = 0; i < s.length; i++) code = (code * 131 + s.charCodeAt(i)) | 0
  return code >>> 0
}
// One-character lookups are common in Chinese. Bi- and trigrams keep substring queries selective.
// Hash collisions can only add candidates, never a match without text verification.
export function grams(input) {
  const s = fold(input)
  const keys = new Set()
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== ' ') keys.add(s.charCodeAt(i))
    if (i > 0) keys.add(65536 + fingerprint(s.slice(i - 1, i + 1)))
    if (i > 1) keys.add(9000000 + fingerprint(s.slice(i - 2, i + 1)))
  }
  return [...keys]
}
export function wordsOf(q, mode) {
  const s = fold(q)
  if (!s) return []
  if (mode === 'exact') return [s]
  return unique([...s.matchAll(/"([^"]+)"|“([^”]+)”|(\S+)/gu)].map((m) => m[1] || m[2] || m[3])).slice(0, 16)
}
export function queryGrams(word, mode) {
  const n = mode === 'fuzzy' ? (word.length >= 5 ? 2 : 1) : Math.min(word.length, 3)
  const g = []
  for (let i = 0; i + n <= word.length; i++) {
    const v = word.slice(i, i + n)
    if (v === ' ') continue
    g.push(n === 1 ? v.charCodeAt(0) : fingerprint(v) + (n === 2 ? 65536 : 9000000))
  }
  return unique(g)
}
function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0,
    j = 0,
    errors = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++errors > 1) return false
    if (a.length >= b.length) i++
    if (a.length <= b.length) j++
  }
  return errors + Math.abs(a.length - i - (b.length - j)) <= 1
}
function nearby(s, word) {
  if (word.length < 3 || word.length > 72) return null
  // A single edit must leave either the first or the second character in place.
  for (let i = 0; i <= s.length - word.length + 1; i++) {
    if (s[i] !== word[0] && s[i] !== word[1] && s[i + 1] !== word[1]) continue
    for (const n of [word.length, word.length - 1, word.length + 1]) {
      if (i + n <= s.length && oneEdit(s.slice(i, i + n), word)) return [i, n]
    }
  }
}
export function matchText(content, words, mode) {
  const s = fold(content)
  const hits = []
  let score = 0
  for (const word of words) {
    const i = s.indexOf(word)
    if (i >= 0) {
      hits.push([i, word.length])
      score += 10 + (i === 0 ? 4 : 0) + (s.indexOf(word, i + word.length) > -1 ? 2 : 0)
    } else {
      const fuzzy = mode === 'fuzzy' && nearby(s, word)
      if (!fuzzy) return null
      hits.push(fuzzy)
      score += 3
    }
  }
  const focus = hits.length ? Math.min(...hits.map((h) => h[0])) : 0
  const start = Math.max(0, focus - 32),
    end = Math.min(s.length, start + 150)
  const body = String(content).normalize('NFKC').replace(/\s+/gu, ' ').trim()
  const snippet = body.slice(start, end)
  return {
    snippet,
    highlights: hits.map(([i, len]) => [i - start, len]).filter(([i]) => i >= 0 && i < snippet.length),
    score,
  }
}
export function fits(c, filters) {
  if (!c || c.hidden) return false
  const day = filters.from || filters.to ? localDay(c.visited || c.updated) : ''
  return (
    (!filters.from || day >= filters.from) &&
    (!filters.to || day <= filters.to) &&
    (!filters.folders || filters.folders.includes(c.folder || '')) &&
    (!filters.star || c.star) &&
    (!filters.pinned || c.pinned) &&
    (!filters.tag || c.tags?.includes(filters.tag)) &&
    (!filters.model || c.models?.includes(filters.model)) &&
    (!filters.kind || c.kinds?.includes(filters.kind)) &&
    (!filters.attachment || c.attachments?.includes(filters.attachment))
  )
}
export function lightChat(c) {
  const { order = [], draft, note, progress, signature, ...fields } = c
  return { ...fields, count: order.length, hasDraft: !!draft, hasNote: !!note }
}
export function sortResults(results, sort) {
  return results.sort(
    (a, b) =>
      (sort === 'relevance' ? b.score - a.score : 0) ||
      Number(!!b.pinned) - Number(!!a.pinned) ||
      (sort === 'oldest' ? 1 : -1) * ((a.visited || 0) - (b.visited || 0)) ||
      (a.originOrder ?? Infinity) - (b.originOrder ?? Infinity) ||
      a.title.localeCompare(b.title, 'zh'),
  )
}
export function indexDoc(chat, mid, content) {
  return { key: chat + '|' + mid, chat, mid, keys: grams(content), content }
}
export function tagsForResults(chats) {
  const values = (field) =>
    unique(chats.flatMap((c) => c[field] || []))
      .filter(Boolean)
      .map((v) => clean(v, 80))
      .sort()
  return { tags: values('tags'), models: values('models'), attachments: values('attachments') }
}
