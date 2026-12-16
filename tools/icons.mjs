import { deflateSync } from 'node:zlib'
import { crc32 } from '../src/shared/binary.js'
const u32 = (n) => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(type, bytes) {
  const data = Buffer.concat([Buffer.from(type), bytes])
  return Buffer.concat([u32(bytes.length), data, u32(crc32(data))])
}
function color(x, y) {
  const dx = Math.max(Math.abs(x - 32) - 17, 0),
    dy = Math.max(Math.abs(y - 32) - 17, 0)
  if (dx * dx + dy * dy > 14 * 14) return [0, 0, 0, 0]
  const r = Math.hypot(x - 31.5, y - 32)
  const sx = Math.abs(x - 46) / 10,
    sy = Math.abs(y - 17) / 11
  if (Math.sqrt(sx) + Math.sqrt(sy) < 1.1) return [255, 200, 113, 255]
  if (
    (y >= 32 && r < 18 && r > 10) ||
    (y >= 16 && y < 32 && x >= 13.5 && x <= 21.5) ||
    (y >= 27 && y < 32 && x >= 41.5 && x <= 49.5)
  )
    return [247, 255, 251, 255]
  return [13, 88, 79, 255]
}
export function icon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const total = [0, 0, 0, 0]
      for (let cy = 0; cy < 6; cy++)
        for (let cx = 0; cx < 6; cx++) {
          const c = color(((x + (cx + 0.5) / 6) * 64) / size, ((y + (cy + 0.5) / 6) * 64) / size)
          for (let j = 0; j < 4; j++) total[j] += c[j]
        }
      for (let j = 0; j < 4; j++)
        raw[y * (size * 4 + 1) + x * 4 + 1 + j] = Math.round(
          total[j] / (j === 3 ? 36 : Math.max(1, total[3] / 255)),
        )
    }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
