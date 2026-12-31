// Render only the live meshes for the photographic edition. Keep text,
// captions and lighting overlays in HTML for both the still and live views.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const dir = '.studio/frames/fallback'
mkdirSync(dir, { recursive: true })
const server = await createServer({
  server: { host: '127.0.0.1', port: 5269, hmr: false, watch: null },
  cacheDir: 'node_modules/.vite-poster',
})
let browser
try {
  await server.listen()
  const { destinations } = await server.ssrLoadModule('/src/tour.ts')
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--use-angle=metal'],
  })
  const errors = []
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(server.resolvedUrls.local[0] + '?stats')
  await page.waitForSelector('body.ready')
  await page.addStyleTag({
    content:
      'header,footer,.shade,.chapter,.bench-top,.bench-controls,#orbit-home {visibility:hidden!important}',
  })
  for (const [gate, width, height] of [
    ['wide', 1600, 1000],
    ['tall', 840, 1575],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.querySelector('#lens .inspect').click())
    await page.waitForFunction(
      () =>
        document.querySelector('#scene').dataset.mode === 'bench' &&
        document.querySelector('#assembly').value === '1000',
    )
    const stand = dir + '/' + gate + '-stand.png'
    await page.screenshot({ path: stand })
    execFileSync('cwebp', [
      '-quiet',
      '-q',
      '89',
      '-sharp_yuv',
      stand,
      '-o',
      'public/media/' + gate + '-stand.webp',
    ])
    console.log('Exposed inspection', gate)
    await page.evaluate(() => document.querySelector('#bench').close())
    await page.waitForFunction(() => document.querySelector('#scene').dataset.mode !== 'bench')
    if (process.argv.includes('--stand')) continue
    for (const id of [3, 4, 5]) {
      await page.evaluate(
        (p) => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * p),
        destinations[id],
      )
      await page.waitForFunction(
        ([id, gate]) => {
          const stage = document.querySelector('#stage'),
            scene = document.querySelector('canvas')
          return (
            +stage.dataset.chapter === id &&
            scene.dataset.gate === gate &&
            scene.dataset.mode === 'three' &&
            (id > 3 || scene.dataset.frame === '1139')
          )
        },
        [id, gate],
      )
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      )
      const image = dir + '/' + gate + '-' + id + '.png'
      await page.screenshot({ path: image })
      execFileSync('cwebp', [
        '-quiet',
        '-q',
        '87',
        '-sharp_yuv',
        image,
        '-o',
        'public/media/' + gate + '-' + id + '.webp',
      ])
      console.log('Exposed', gate, id)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
