// In-browser component test for rejected asynchronous listeners in the isolated world.
import { build } from 'esbuild'
import { withEdge, record } from './edge.mjs'
import { startPage } from './lab.mjs'
import assert from 'node:assert/strict'
const script = (
  await build({
    entryPoints: ['src/content/lifecycle.js'],
    write: false,
    format: 'iife',
    bundle: true,
    globalName: 'LifecycleTest',
    target: 'chrome120',
  })
).outputFiles[0].text
async function exercise(Modules) {
  const eventSource = new EventTarget()
  let healthy = 0,
    faults = 0,
    released = 0,
    notices = 0,
    unhandled = 0,
    recovered = 0
  const unexpected = () => unhandled++
  window.addEventListener('unhandledrejection', unexpected)
  const registry = new Modules({ error: () => faults++, toast: () => notices++ })
  registry.configure('good', true, (_, life) => {
    life.on(eventSource, 'turn', () => healthy++)
  })
  registry.configure('bad', true, (_, life) => {
    life.use(() => released++)
    life.on(eventSource, 'turn', async () => {
      await Promise.resolve()
      throw Error('intentional test error')
    })
  })
  for (let i = 0; i < 6; i++) {
    eventSource.dispatchEvent(new Event('turn'))
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  const isolated = registry.failures.has('bad') && !registry.failures.has('good')
  registry.configure('bad', false)
  registry.configure('bad', true, (_, life) => {
    life.on(eventSource, 'turn', () => recovered++)
  })
  eventSource.dispatchEvent(new Event('turn'))
  registry.dispose()
  eventSource.dispatchEvent(new Event('turn'))
  await new Promise((resolve) => setTimeout(resolve, 80))
  window.removeEventListener('unhandledrejection', unexpected)
  return { healthy, faults, released, notices, unhandled, recovered, isolated }
}
await withEdge({ extensions: ['dist'] }, async (b) => {
  const p = await startPage(b, 1111)
  await p.waitIndex()
  const result = await p.js(script + '\n(' + String(exercise) + ')(LifecycleTest.Modules)', p.context)
  assert.deepEqual(result, {
    healthy: 7,
    faults: 3,
    released: 1,
    notices: 1,
    unhandled: 0,
    recovered: 1,
    isolated: true,
  })
  assert.deepEqual(p.errors, [])
  assert.deepEqual(p.logs, [])
  assert.deepEqual(p.external, [])
  await record('browser-lifecycle.json', {
    at: new Date().toISOString(),
    browser: b.version.product,
    component: 'Lifecycle source bundle, synthetic browser events',
    result,
  })
  console.log(result)
})
