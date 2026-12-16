// Large backups and export snapshots cross only the native extension messaging channel.
// One chunk in flight per direction prevents a queue of copies building up in the browser.
export const FILE_CHANNEL = 'gu-local-document-v1'
export const CHUNK_CHARS = 1024 * 1024
const MAX_CHARS = 192 * 1024 * 1024
export function chunksNeeded(type, args) {
  if (['backup', 'restore', 'job', 'jobChat'].includes(type) || (type === 'chat' && args.full)) return true
  if (type === 'index' || type === 'preview') {
    let estimate = 0
    for (const m of args.items || args.source?.messages || []) {
      estimate += (m.html?.length || 0) + (m.md?.length || 0) + (m.plain?.length || 0)
      if (estimate > 3 * CHUNK_CHARS) return true
    }
  }
  return false
}
function tooLarge() {
  return Error('单批内容超过可用的本地传输容量，请缩小导出或备份范围')
}
function send(port, payload) {
  return new Promise((resolve, reject) => {
    const encoded = JSON.stringify(payload)
    if (encoded.length > MAX_CHARS) {
      reject(tooLarge())
      return
    }
    let position = 0,
      index = 0
    const end = () => {
      port.onMessage.removeListener(ack)
      port.onDisconnect.removeListener(closed)
    }
    const next = () => {
      if (position >= encoded.length) {
        end()
        resolve()
        return
      }
      try {
        const data = encoded.slice(position, position + CHUNK_CHARS)
        position += data.length
        port.postMessage({ sequence: ++index, data, last: position === encoded.length })
      } catch (e) {
        end()
        reject(e)
      }
    }
    const ack = (m) => {
      if (m?.ack === index) next()
    }
    const closed = () => {
      end()
      reject(Error('本机传输中断，请重试'))
    }
    port.onDisconnect.addListener(closed)
    port.onMessage.addListener(ack)
    next()
  })
}
function receive(port) {
  return new Promise((resolve, reject) => {
    let total = 0
    const parts = []
    const end = () => {
      port.onMessage.removeListener(accept)
      port.onDisconnect.removeListener(closed)
    }
    const accept = (message) => {
      if (message?.ack) return
      try {
        if (
          message?.sequence !== parts.length + 1 ||
          typeof message.data !== 'string' ||
          message.data.length > CHUNK_CHARS
        )
          throw Error('本地数据块顺序无效')
        total += message.data.length
        if (total > MAX_CHARS) throw tooLarge()
        parts.push(message.data)
        port.postMessage({ ack: message.sequence })
        if (message.last) {
          end()
          const data = JSON.parse(parts.join(''))
          parts.length = 0
          resolve(data)
        }
      } catch (e) {
        end()
        reject(e)
      }
    }
    const closed = () => {
      end()
      reject(Error('本机传输中断，请重试'))
    }
    port.onMessage.addListener(accept)
    port.onDisconnect.addListener(closed)
  })
}
export async function largeRequest(request) {
  const port = chrome.runtime.connect({ name: FILE_CHANNEL })
  try {
    const pending = receive(port)
    pending.catch(() => {})
    await send(port, request)
    return await pending
  } finally {
    port.disconnect()
  }
}
export async function serveFiles(port, handle) {
  if (port.name !== FILE_CHANNEL) return
  if (port.sender?.id !== chrome.runtime.id) {
    port.disconnect()
    return
  }
  try {
    const m = await receive(port)
    if (!['backup', 'restore', 'preview', 'job', 'jobChat', 'chat', 'index'].includes(m.type))
      throw Error('无效的文档操作')
    const value = await handle(m, port.sender)
    await send(port, { ok: true, value })
  } catch (e) {
    try {
      await send(port, { ok: false, error: e.message?.slice(0, 220) || '文档操作失败' })
    } catch {}
  } finally {
    port.disconnect()
  }
}
