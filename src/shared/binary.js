// Small deterministic ZIP writer for DOCX and multi-file downloads. UTF-8 names, no ZIP64.
const encoder = new TextEncoder()
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n >>> 0
})
export function crc32(data) {
  let sum = 0xffffffff
  for (const b of data) sum = crcTable[(b ^ sum) & 255] ^ (sum >>> 8)
  return (sum ^ 0xffffffff) >>> 0
}
export function concat(...buffers) {
  const result = new Uint8Array(buffers.reduce((s, b) => s + b.length, 0))
  let offset = 0
  for (const b of buffers) {
    result.set(b, offset)
    offset += b.length
  }
  return result
}
function header(...fields) {
  const bytes = new Uint8Array(
    fields.flatMap(([n, size]) => Array.from({ length: size }, (_, i) => (n >>> (8 * i)) & 255)),
  )
  return bytes
}
export function zipWriter(asBlob = false) {
  const locals = [],
    central = [],
    seen = new Set()
  let offset = 0,
    cdSize = 0,
    block = [],
    blockSize = 0
  const flush = () => {
    if (!block.length) return
    locals.push(new Blob(block))
    block = []
    blockSize = 0
  }
  function append(name, source) {
    if (seen.size >= 65534) throw Error('单个压缩包文件过多，请分批导出')
    if (!name || /(^\/|\\|(?:^|\/)\.\.(?:\/|$)|\0)/.test(name) || seen.has(name))
      throw Error('压缩包路径重复或无效')
    seen.add(name)
    const fileName = encoder.encode(name)
    const data = typeof source === 'string' ? encoder.encode(source) : source
    if (fileName.length > 65535 || !(data instanceof Uint8Array)) throw Error('压缩包条目格式错误')
    const common = header(
      [20, 2],
      [0x800, 2],
      [0, 2],
      [0, 2],
      [0x5821, 2],
      [crc32(data), 4],
      [data.length, 4],
      [data.length, 4],
      [fileName.length, 2],
      [0, 2],
    )
    const local = concat(header([0x04034b50, 4]), common, fileName)
    const ref = concat(
      header([0x02014b50, 4], [20, 2]),
      common,
      header([0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]),
      fileName,
    )
    if (asBlob) {
      block.push(local, data)
      blockSize += local.length + data.length
      if (blockSize >= 2 * 1024 * 1024 || block.length >= 512) flush()
    } else locals.push(local, data)
    central.push(ref)
    offset += local.length + data.length
    cdSize += ref.length
    if (offset + cdSize > 0x7fffffff) throw Error('压缩包超过 2 GB，请分批导出')
  }
  function finish() {
    const count = seen.size
    const end = header(
      [0x06054b50, 4],
      [0, 2],
      [0, 2],
      [count, 2],
      [count, 2],
      [cdSize, 4],
      [offset, 4],
      [0, 2],
    )
    if (asBlob) {
      flush()
      return new Blob([...locals, ...central, end], { type: 'application/zip' })
    }
    const result = new Uint8Array(offset + cdSize + end.length)
    let pos = 0
    for (const parts of [locals, central, [end]])
      for (const part of parts) {
        result.set(part, pos)
        pos += part.length
      }
    return result
  }
  return { append, finish }
}
export function zip(entries) {
  const writer = zipWriter()
  for (const [name, data] of entries) writer.append(name, data)
  return writer.finish()
}
