// Run against a production build, outside playback and offline recording.
// Compare identical screen areas, camera poses and sample counts. The integrated
// GPU and the compositor share memory, so avoid other renders during this test.
import { preview } from 'vite'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'

const portrait = process.argv.includes('--portrait')
const n = process.argv.includes('--brief') ? 96 : 240
const viewport = portrait ? { width: 390, height: 844 } : { width: 1440, height: 900 }
const dir = '.studio/qa/rays-' + (portrait ? 'tall' : 'wide')
mkdirSync(dir, { recursive: true })
const server = await preview({
  preview: { host: '127.0.0.1', port: 5271, strictPort: true },
  logLevel: 'error',
})
let browser
const summary = {
  viewport,
  framesPerSetting: n,
  shader: createHash('sha256').update(readFileSync('src/shore/programs/wgsl.ts')).digest('hex').slice(0, 16),
  runs: [],
  stills: {},
}
const round = (v) => Math.round(100 * v) / 100
const median = (a) => (a.length ? round(a.sort((x, y) => x - y)[Math.floor(a.length / 2)]) : null)
const errors = []
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  })
  summary.browser = browser.version()
  const page = await browser.newPage({
    viewport,
    screen: viewport,
    deviceScaleFactor: portrait ? 2 : 1,
    hasTouch: portrait,
    isMobile: portrait,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/\.mp4|\.m4a|\/stage-/.test(r.url())) errors.push('Extra asset ' + r.url())
  })
  const seen = new Set()
  for (const request of ['webgpu', 'webgl']) {
    await page.goto(server.resolvedUrls.local[0] + '?lab=lake&stats&water=' + request)
    await page.waitForFunction(() => +document.getElementById('waterline')?.dataset.blend === 1)
    await page.evaluate(() => document.fonts.ready)
    const renderer = await page.locator('body').getAttribute('data-water')
    if (seen.has(renderer)) continue
    seen.add(renderer)
    // The rAF sample and render must be on the same frame. Throw out the
    // pipeline start, sample switch, and 48 frames of initial GPU timings.
    for (const requested of [1, 2, 4, 8, 0]) {
      await page.selectOption('#rays-per-pixel', String(requested))
      const data = await page.evaluate(
        async ([count, manual]) => {
          const c = document.getElementById('waterline'),
            target = document.getElementById('stage')
          const warmup = manual ? 64 : 310
          const gpu = [],
            rates = [],
            samples = new Set(),
            sizes = new Set()
          let last = 0,
            old = 0
          for (let i = -warmup; i < count; i++) {
            const now = await new Promise(requestAnimationFrame)
            if (i % 3 === 0)
              target.dispatchEvent(
                new PointerEvent('pointermove', {
                  pointerType: 'mouse',
                  isPrimary: true,
                  clientX: (0.5 + 0.375 * Math.sin(i * 0.025)) * innerWidth,
                  clientY: (0.5 + 0.282 * Math.sin(i * 0.036)) * innerHeight,
                }),
              )
            if (i === 12 || i === 137) document.getElementById('ripple').click()
            const value = Number(c.dataset.ms)
            if (i >= 0) {
              if (value > 0 && value !== old) gpu.push(value)
              rates.push(now - last)
              samples.add(+c.dataset.samples)
              sizes.add(c.width + '×' + c.height)
            }
            last = now
            old = value
          }
          return { gpu, rates, samples: [...samples], sizes: [...sizes], camera: c.dataset.driver }
        },
        [n, requested],
      )
      const { rates, gpu, ...details } = data
      if (requested) assert.deepEqual(details.samples, [requested])
      const row = {
        renderer,
        requested: requested || 'auto',
        ...details,
        fps: round((1000 * n) / rates.reduce((x, y) => x + y, 0)),
        medianMs: median(rates),
        p95Ms: round(rates[Math.ceil(0.95 * n) - 1]),
        over25ms: rates.filter((ms) => ms > 25).length,
        distinctGpuSamples: gpu.length,
        medianGpuMs: median(gpu),
      }
      console.log(JSON.stringify(row))
      summary.runs.push(row)
    }
    // The divider's final frame fixes the scene, time, pose, and all waves.
    await page.locator('[data-pass="3"]').click()
    await page.waitForFunction(() => document.getElementById('fps').textContent === 'Paused')
    await page.addStyleTag({ content: '#stage > :not(#waterline):not(#scene){visibility:hidden!important}' })
    await page.evaluate(() => {
      const divider = document.getElementById('compare')
      divider.value = '0'
      divider.dispatchEvent(new Event('input'))
    })
    for (const k of [1, 2, 4, 8]) {
      await page.selectOption('#rays-per-pixel', String(k), { force: true })
      await page.waitForFunction((rays) => +document.querySelector('#waterline')?.dataset.samples === rays, k)
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      await page.screenshot({ path: dir + '/' + renderer + '-' + k + '.png' })
    }
    await page.evaluate(() => {
      const divider = document.getElementById('compare')
      divider.value = '100'
      divider.dispatchEvent(new Event('input'))
    })
    await page.screenshot({ path: dir + '/film.png' })
  }
  // Measure RGB differences in the same ungraded screenshots. No photo
  // filters, luminance normalisation, or spatial realignment.
  async function difference(a, b) {
    const delta = await page.evaluate(
      async (urls) => {
        const [one, two] = await Promise.all(
          urls.map(async (data) => {
            const img = new Image()
            img.src = 'data:image/png;base64,' + data
            await img.decode()
            const canvas = document.createElement('canvas')
            canvas.width = img.width
            canvas.height = img.height
            const g = canvas.getContext('2d', { willReadFrequently: true })
            g.drawImage(img, 0, 0)
            return g.getImageData(0, 0, img.width, img.height)
          }),
        )
        const total = one.width * one.height
        let rgb = 0,
          water = 0,
          above = 0
        const line = Math.floor(total * 0.69)
        for (let p = 0; p < total; p++) {
          let v = 0
          for (let c = 0; c < 3; c++) v += Math.abs(one.data[p * 4 + c] - two.data[p * 4 + c])
          rgb += v
          if (p >= line) water += v
          if (v > 36) above++
        }
        return [rgb / (3 * total), water / (3 * (total - line)), (100 * above) / total]
      },
      [a, b].map((file) => readFileSync(dir + '/' + file + '.png').toString('base64')),
    )
    return { meanRGB: round(delta[0]), bottom31Percent: round(delta[1]), pixelsOver12Pct: round(delta[2]) }
  }
  for (const r of seen) {
    for (const x of [1, 2, 4])
      summary.stills[r + '-' + x + ' vs 8x'] = await difference(r + '-' + x, r + '-8')
    summary.stills[r + '-4 vs film'] = await difference(r + '-4', 'film')
  }
  if (seen.size === 2) summary.stills['matched 4x'] = await difference('webgpu-4', 'webgl-4')
  // Time the same host-side camera in an isolated JS loop after all graphics
  // readings. These are amortised costs, not end-to-end application latency.
  const test = await build({
    entryPoints: ['src/shore/camera.ts'],
    bundle: true,
    minify: true,
    format: 'iife',
    globalName: 'CameraTest',
    write: false,
  })
  await page.addScriptTag({ content: test.outputFiles[0].text })
  const camera = await page.evaluate(async (tall) => {
    const { look, cameraModule } = window.CameraTest
    const binary = await (await fetch('./media/shore.wasm')).arrayBuffer()
    const rig = await cameraModule(binary)
    const runs = { blood: [], js: [] },
      sums = {}
    const poses = Array.from({ length: 512 }, (_, i) => [
      828 + (i % 312),
      Math.sin(0.013 * i),
      Math.cos(0.009 * i),
    ])
    const bytes = new Float32Array(32)
    const gate = tall ? 'tall' : 'wide'
    const width = innerWidth,
      height = innerHeight,
      n = 49152
    for (let k = 0; k < 10; k++) {
      for (const name of k % 2 ? ['blood', 'js'] : ['js', 'blood']) {
        const driver = name === 'blood' ? rig : undefined
        let sum = 0
        const start = performance.now()
        for (let i = 0; i < n; i++) {
          const p = poses[i % 512]
          look(bytes, gate, p[0], p[1], p[2], width, height, p[0] / 60, 4, driver)
          sum += bytes[i % 8]
        }
        const elapsed = performance.now() - start
        sums[name] = sum
        if (k >= 3) runs[name].push((1e3 * elapsed) / n)
      }
    }
    rig.dispose()
    if (Math.abs(sums.js - sums.blood) / n > 0.0001) throw Error('Inconsistent camera results')
    return runs
  }, portrait)
  summary.cameraMicrosecondsPerPose = { blood: median(camera.blood), js: median(camera.js) }
  console.log('Microseconds per pose', summary.cameraMicrosecondsPerPose)
  assert.deepEqual(errors, [])
  writeFileSync(dir + '/report.json', JSON.stringify(summary, null, 2) + '\n')
  console.log(summary.stills)
} finally {
  await browser?.close()
  await server.close()
}
