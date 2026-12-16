// The dictionary is shared between the isolated, lazily loaded UI bundles in this frame.
const slot = Symbol.for('gemini-ultimate.locale.v1')
const state = (globalThis[slot] ??= { code: 'zh-CN', dictionary: null, request: 0 })
export const currentLanguage = () => state.code
export function translate(s) {
  return state.dictionary && typeof s === 'string' && Object.hasOwn(state.dictionary, s)
    ? state.dictionary[s]
    : s
}
export async function useLanguage(code = 'zh-CN') {
  const request = ++state.request
  if (code !== state.code) {
    const next = ['en', 'zh-TW'].includes(code) ? code : 'zh-CN'
    const filename = 'locale-' + next + '.js'
    const url =
      location.protocol === 'chrome-extension:'
        ? new URL(filename, location.href).href
        : chrome.runtime.getURL(filename)
    const dictionary = next === 'zh-CN' ? null : (await import(url)).default
    if (request !== state.request) return false
    state.dictionary = dictionary
    state.code = next
  }
  if (location.protocol === 'chrome-extension:') document.documentElement.lang = state.code
  return true
}
export function translatedLabels(raw) {
  // These records contain display labels only. IDs, option values and user strings remain unchanged.
  return new Proxy(raw, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver)
      if (!state.dictionary || typeof key !== 'string' || !Object.hasOwn(target, key)) return value
      if (Array.isArray(value)) return [translate(value[0]), ...value.slice(1)]
      return translate(value)
    },
  })
}
