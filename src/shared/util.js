import { chunksNeeded, largeRequest } from './transfer.js'
import { currentLanguage, translate } from './locale.js'
export const unique = (list) => [...new Set(list)]
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
export const text = (v, max = 256) => (typeof v === 'string' ? v.slice(0, max) : '')
export const clean = (v, max = 180) =>
  text(v, max * 4)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
export const id = () => crypto.randomUUID()
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export function localDay(t = Date.now()) {
  const d = new Date(t)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function stamp(n) {
  if (!n || !Number.isFinite(Number(n))) return ''
  return new Date(Number(n)).toLocaleString(currentLanguage(), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}
export function fileName(s, fallback = 'Gemini') {
  let name = clean(s, 125)
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/^\.+|[. ]+$/g, '')
    .trim()
  if (/^(?:CON|PRN|AUX|NUL|COM\d|LPT\d)(?:\.|$)/i.test(name)) name = '_' + name
  return name || fallback
}
export function esc(s) {
  return String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
}
export function httpURL(value, base) {
  try {
    const url = new URL(value, base)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}
export function hash(s) {
  let a = 2166136261,
    b = 0x9e3779b9
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619)
    b = Math.imul(b ^ c, 0x5bd1e995)
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}
export function fmtSize(bytes) {
  if (bytes > 1048576) return (bytes / 1048576).toFixed(1) + ' MB'
  return Math.max(0, Math.ceil(bytes / 1024)) + ' KB'
}
export function debounce(fn, delay) {
  let handle
  function invoke(...args) {
    clearTimeout(handle)
    handle = setTimeout(() => {
      handle = undefined
      fn(...args)
    }, delay)
  }
  invoke.cancel = () => {
    clearTimeout(handle)
    handle = undefined
  }
  return invoke
}
export function shortcut(e) {
  if (e.isComposing || e.key === 'Process' || e.repeat || ['Control', 'Alt', 'Shift', 'Meta'].includes(e.key))
    return ''
  const key = e.code?.startsWith('Key')
    ? e.code.slice(3)
    : e.key === ' '
      ? 'Space'
      : e.key.length === 1
        ? e.key.toUpperCase()
        : e.key
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta', key]
    .filter(Boolean)
    .join('+')
}
export async function rpc(type, args = {}) {
  if (!globalThis.chrome?.runtime?.id) throw Error('扩展已更新，请刷新 Gemini 标签页')
  const message = { type, ...args }
  const result = chunksNeeded(type, args)
    ? await largeRequest(message)
    : await chrome.runtime.sendMessage(message)
  if (!result?.ok) throw Error(translate(result?.error || '本机扩展暂未响应，请重试'))
  return result.value
}
export function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function parseColor(s, fallback) {
  return /^#[a-f0-9]{6}$/i.test(s) ? s : fallback
}
export function applyTemplate(body, vars) {
  return body.replace(
    /\{\{\s*([^{}|]{1,60}?)(?:\|([^{}]*))?\s*\}\}/g,
    (_, key, d = '') => vars[key.trim()] ?? d,
  )
}
export function templateVars(body) {
  const map = new Map()
  for (const [, k, d = ''] of body.matchAll(/\{\{\s*([^{}|]{1,60}?)(?:\|([^{}]*))?\s*\}\}/g))
    map.set(k.trim(), d)
  return [...map]
}
