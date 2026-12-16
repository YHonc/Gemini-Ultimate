// Generate two local calibration images. The rectangle and all corner markers should
// remain visible after print scaling; their aspect ratios must not change.
import assert from 'node:assert/strict'
import { withEdge, record, output } from './edge.mjs'
import { startPage } from './lab.mjs'
import { attached } from './fixture.mjs'
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

async function calibration() {
  const body = document.querySelector('model-response .markdown')
  body.replaceChildren()
  for (const [width, height] of [
    [2200, 1050],
    [630, 2400],
  ]) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const g = canvas.getContext('2d')
    g.fillStyle = '#f0f6f4'
    g.fillRect(0, 0, width, height)
    g.strokeStyle = '#d1e5de'
    g.lineWidth = 3
    for (let x = 100; x < width; x += 100) g.strokeRect(x, 0, 1, height)
    for (let y = 100; y < height; y += 100) g.strokeRect(0, y, width, 1)
    g.strokeStyle = '#126253'
    g.lineWidth = 16
    g.strokeRect(9, 9, width - 18, height - 18)
    g.beginPath()
    g.arc(width / 2, height / 2, Math.min(width, height) * 0.36, 0, 2 * Math.PI)
    g.stroke()
    g.fillStyle = '#16382e'
    g.font = 'bold 48px sans-serif'
    g.textAlign = 'center'
    g.fillText(width + ' × ' + height, width / 2, height / 2 + 16)
    g.fillStyle = '#c0713f'
    for (const [x, y] of [
      [20, 20],
      [width - 105, 20],
      [20, height - 105],
      [width - 105, height - 105],
    ])
      g.fillRect(x, y, 85, 85)
    const img = document.createElement('img')
    img.alt = '图片尺寸校验 ' + width + ' × ' + height
    img.src = canvas.toDataURL()
    await img.decode()
    const heading = document.createElement('h2')
    heading.textContent = (width > height ? '横图' : '竖图') + ' · ' + width + ' × ' + height
    body.append(heading, img)
  }
  return true
}
await withEdge({ extensions: ['dist'] }, async (b) => {
  const p = await startPage(b, 481, { count: 1 })
  await p.js('(' + String(calibration) + ')()')
  await p.waitIndex(2)
  await p.open('导出')
  await p.click('导出当前对话')
  const ex = await attached(b, 'preview.html')
  await ex.wait('document.querySelectorAll("main article img").length===2')
  await ex.call('Emulation.setEmulatedMedia', { media: 'print' })
  await ex.js('window.dispatchEvent(new Event("beforeprint"))')
  await ex.wait('document.querySelectorAll(".print-stage img").length===2')
  const images = await ex.js(
    '(' +
      String(async () => {
        const nodes = [...document.querySelectorAll('.print-stage img')]
        await Promise.all(nodes.map((n) => n.decode()))
        return nodes.map((n) => {
          const r = n.getBoundingClientRect()
          return {
            source: [n.naturalWidth, n.naturalHeight],
            width: r.width,
            height: r.height,
            parentWidth: n.parentElement.clientWidth,
            embedded: n.src.startsWith('data:image/'),
            ratioError: Math.abs(r.width / r.height / (n.naturalWidth / n.naturalHeight) - 1),
          }
        })
      }) +
      ')()',
  )
  assert.deepEqual(
    images.map((i) => i.source),
    [
      [2200, 1050],
      [630, 2400],
    ],
  )
  assert.ok(
    images.every(
      (i) =>
        i.embedded &&
        i.width > 100 &&
        i.width <= i.parentWidth + 1 &&
        i.height <= 806 &&
        i.ratioError < 0.005,
    ),
  )
  const pdf = await ex.call(
    'Page.printToPDF',
    { printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false, generateTaggedPDF: true },
    90000,
  )
  const bytes = Buffer.from(pdf.data, 'base64')
  const folder = join(output, 'exports')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'print-images.pdf'), bytes)
  const report = {
    date: new Date().toISOString(),
    browser: b.version.product,
    images,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
  assert.deepEqual(p.external, [])
  assert.deepEqual(p.errors, [])
  assert.deepEqual(ex.errors, [])
  await record('image-sizing.json', report)
  console.log(report)
})
