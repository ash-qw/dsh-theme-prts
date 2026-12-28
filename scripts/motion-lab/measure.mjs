// Linux / Intel i915. Chromium's GPU process CPU time is NOT GPU busy time.
// Use DRM counters for this browser's render clients, and RAPL for the package.
import { chromium } from 'playwright'
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir, cpus } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const [html = 'artifacts/motion-lab.html', output = 'artifacts/motion-results.json'] = process.argv.slice(2)
const runtime = mkdtempSync(join(tmpdir(), 'motion-lab-'))
const read = path => readFileSync(path, 'utf8').trim()
const rapl = '/sys/class/powercap/intel-rapl:0/'
assert.equal(read(rapl + 'name'), 'package-0')
const range = Number(read(rapl + 'max_energy_range_uj'))
function gpuCounters(pid) {
  const dir = '/proc/' + pid + '/fdinfo/'
  const clients = new Map()
  for (const fd of readdirSync(dir)) {
    let info
    try { info = read(dir + fd) } catch (error) {
      if (error.code === 'ENOENT') continue
      throw error
    }
    const id = info.match(/drm-client-id:\s*(\d+)/)?.[1]
    const ns = info.match(/drm-engine-render:\s*(\d+) ns/)?.[1]
    if (id && ns) clients.set(id, Number(ns))
  }
  assert.ok(clients.size, 'No per-client DRM render counters')
  return clients
}
const browser = await chromium.launch({
  channel: 'chromium', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=vulkan', '--enable-gpu-rasterization'],
  env: { ...process.env, XDG_RUNTIME_DIR: runtime },
})
try {
  const sys = await browser.newBrowserCDPSession()
  const { gpu } = await sys.send('SystemInfo.getInfo')
  const renderer = gpu.auxAttributes.glRenderer
  console.log(renderer)
  assert.ok(/Intel/i.test(renderer) && !/SwiftShader|llvmpipe/i.test(renderer))
  const page = await browser.newPage({ viewport: { width: 980, height: 560 } })
  page.on('pageerror', error => { throw error })
  async function sample() {
    const { processInfo } = await sys.send('SystemInfo.getProcessInfo')
    const gpu = processInfo.find(p => p.type === 'GPU')
    return {
      cpu: new Map(processInfo.map(p => [p.id, p.cpuTime])),
      gpu: gpuCounters(gpu.id),
      energy: Number(read(rapl + 'energy_uj')), time: performance.now(),
    }
  }
  const delta = (a, b) => [...b].reduce((s, [k, v]) => s + v - (a.get(k) ?? v), 0)
  const data = process.argv[4] ? JSON.parse(read(resolve(process.argv[4]))) :
    { cpu: cpus()[0].model, renderer, chromium: browser.version(), date: new Date(), samples: [] }
  assert.equal(data.renderer, renderer)
  assert.equal(data.chromium, browser.version())
  const prior = data.samples.length / 12
  assert.ok(Number.isInteger(prior) && prior < 5)
  const kinds = ['resonance', 'flow', 'electric']
  const round = n => +n.toFixed(3)
  // Rotate order and phase between passes. No tracing, FPS counters, other
  // columns or live dashboard during the five-second measurement windows.
  for (const [pass, order] of ['ABCD', 'DCBA', 'BADC', 'CDAB', 'ACDB'].entries()) {
    if (pass < prior) continue
    for (let i = 0; i < kinds.length; i++) {
      const kind = kinds[(i + pass) % kinds.length]
      for (const mode of order) {
        const url = pathToFileURL(resolve(html))
        url.searchParams.set('bench', kind + '-' + mode)
        url.searchParams.set('phase', pass * 5)
        await page.goto(url.href)
        const state = await page.evaluate(() => window.benchmark)
        assert.equal(state.running, mode !== 'D')
        if (data.settings) assert.deepEqual(state.settings, data.settings)
        data.settings = state.settings
        await page.waitForTimeout(1000)
        const a = await sample()
        await page.waitForTimeout(5000)
        const b = await sample()
        const seconds = (b.time - a.time) / 1000
        assert.ok([...a.gpu.keys()].every(id => b.gpu.has(id)), 'GPU process changed')
        const result = {
          kind, mode, pass: pass + 1, seconds: round(seconds),
          cpu: round(delta(a.cpu, b.cpu) * 100 / seconds),
          gpu: round(delta(a.gpu, b.gpu) / 1e7 / seconds),
          watts: round(((b.energy - a.energy + range) % range) / 1e6 / seconds),
        }
        console.log(result.kind, mode, result.cpu, result.gpu, result.watts)
        data.samples.push(result)
        writeFileSync(output, JSON.stringify(data, null, 2) + '\n')
      }
    }
  }
} finally {
  await browser.close()
  rmSync(runtime, { recursive: true, force: true })
}
