// Run after npm run build. This uses an isolated local browser profile,
// walks both camera paths and deliberately removes features for fallback QA.
import { preview } from 'vite'
import { chromium, firefox, webkit } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'

const offline = process.argv.includes('--offline')
const stage = process.argv.includes('--stage')
const lensOnly = process.argv.includes('--lens')
const engine =
  lensOnly && process.argv.includes('--webkit')
    ? webkit
    : lensOnly && process.argv.includes('--firefox')
    ? firefox
    : chromium
const dir =
  '.studio/qa/live-' +
  (offline ? 'offline' : stage ? 'stage' : 'web') +
  (lensOnly ? '-lens-' + engine.name() : '')
mkdirSync(dir, { recursive: true })
const server = offline
  ? undefined
  : await preview({
      build: { outDir: stage ? '.studio/test-site' : 'dist' },
      preview: { port: 5271, host: '127.0.0.1', strictPort: true },
      logLevel: 'error',
    })
const base = server?.resolvedUrls.local[0] || pathToFileURL('output/KRONOS - Afterlight.html').href
const errors = [],
  results = {},
  browser = await engine.launch(
    engine !== chromium
      ? { headless: true }
      : {
          channel: 'chrome',
          headless: true,
          args: [
            '--enable-gpu',
            '--mute-audio',
            ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
          ],
        }
  )

function record(test, details) {
  results[test] = details
  console.log(test, JSON.stringify(details))
}
async function open(query, opts = {}, init, track = [], entry = base) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...opts })
  page.setDefaultTimeout(16000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) track.push(r.url())
  })
  if (init) await page.addInitScript(init)
  if (offline) await page.context().setOffline(true)
  await page.goto(entry + '?stats&' + query, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('body.ready,body.plain')
  await page.evaluate(() => document.fonts.ready)
  if (offline) assert.equal(track.length, 0)
  return page
}
const water = (p) =>
  p.locator('#waterline').evaluate((c) => ({ mode: document.body.dataset.water, ...c.dataset }))
const ready = (p) => p.waitForFunction(() => +document.querySelector('#waterline')?.dataset.blend === 1)
const photo = (p, key) => p.screenshot({ path: dir + '/' + key + '.png' })
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }

// Measure the composited picture, including opacity and texture upload errors.
// Header text, the caption and touch controls are outside the sampled area.
async function visibleGlass(p, name, exploded = false) {
  const { width: w, height: h } = p.viewportSize()
  const [x, y, width, height] = (
    exploded
      ? w < h
        ? [0.16, 0.25, 0.68, 0.39]
        : [0.14, 0.22, 0.72, 0.48]
      : w < h
      ? [0.21, 0.22, 0.59, 0.24]
      : [0.55, 0.32, 0.23, 0.24]
  ).map((v, i) => Math.round(v * (i % 2 ? h : w)))
  const bytes = await p.screenshot({ clip: { x, y, width, height } })
  const stats = await p.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 96
    const c = canvas.getContext('2d')
    c.drawImage(img, 0, 0, 128, 96)
    const pixels = c.getImageData(0, 0, 128, 96).data
    let total = 0,
      coat = 0,
      beam = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2]
      total += r + g + b
      if (b > 82 && b > r + 15) coat++
      if (r > 118 && g > 58) beam++
    }
    return { rgb: Math.round((total * 4) / (3 * pixels.length)), coat, beam }
  }, bytes.toString('base64'))
  if (exploded ? stats.beam < 30 : stats.rgb < 15 || stats.coat < 350) {
    await photo(p, name + '-failed')
    assert.fail(
      name + ' is missing the visible ' + (exploded ? 'beam' : 'coating') + ' ' + JSON.stringify(stats)
    )
  }
  return stats
}

// Above the barrel, the same portion of the negative should be visible
// before, during and after a turn. Compare the rendered window rather than
// the WebGL buffer, which is discarded after presentation.
async function topSky(p) {
  const { width, height } = p.viewportSize()
  const region = {
    x: Math.round(width * 0.23),
    y: 0,
    width: Math.round(width * 0.2),
    height: Math.round(height * 0.114),
  }
  const bytes = await p.screenshot({ clip: region })
  return bytes.toString('base64')
}
async function skyDelta(p, start) {
  const after = await topSky(p)
  const drift = await p.evaluate(
    async ([a, b]) => {
      const compare = async (data) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + data
        await image.decode()
        const c = document.createElement('canvas').getContext('2d')
        c.drawImage(image, 0, 0, 192, 70)
        return c.getImageData(0, 0, 192, 70).data
      }
      const [before, now] = await Promise.all([compare(a), compare(b)])
      let sum = 0
      for (let i = 0; i < now.length; i++) sum += Math.abs(before[i] - now[i])
      return (sum * 4) / (3 * now.length)
    },
    [start, after]
  )
  assert.ok(drift < 1, 'Abrupt change in the sky above the turning lens: ' + drift)
  return Number(drift.toFixed(3))
}

async function inspect(p, from) {
  if (from === 'menu') await p.locator('#index').click()
  if (from !== 'entry') await p.locator(from === 'menu' ? '#menu .inspect' : '.choices .inspect').click()
  await p.waitForSelector('#bench[open].loaded')
  await p.waitForFunction(() => +document.querySelector('#assembly').value > 300)
  await p.locator('#assembly').evaluate((e) => {
    e.value = '891'
    e.dispatchEvent(new Event('input'))
  })
  await p.waitForFunction(() => +document.querySelector('#assembly').value >= 880)
  await p.waitForTimeout(374)
  const state = await p.locator('#scene').evaluate((c) => ({
    mode: c.dataset.mode,
    opacity: getComputedStyle(c).opacity,
    count: JSON.parse(c.dataset.info),
  }))
  assert.equal(state.mode, 'bench')
  assert.equal(state.opacity, '1')
  assert.ok(state.count.triangles > 50000)
  await visibleGlass(p, 'inspection-' + from, true)
  await photo(p, 'inspect-' + from)
  await p.keyboard.press('Escape')
  await p.waitForSelector('#bench', { state: 'hidden' })
  return state.count.triangles
}
async function run() {
  // Opening an inspector from a cold link must also work while the first
  // image is still decoding. Confirm the temporary still is replaced.
  {
    const p = await open('inspect', {}, () => {
      const decode = HTMLImageElement.prototype.decode
      let first = true
      HTMLImageElement.prototype.decode = async function () {
        if (first) {
          first = false
          await new Promise((resolve) => setTimeout(resolve, 805))
          const placeholder = document.querySelector('#bench[open] #still-lens')
          window.waitingForLens = !!placeholder && !placeholder.hidden && placeholder.naturalWidth > 100
        }
        return decode.call(this)
      }
    })
    const triangles = await inspect(p, 'entry')
    const interim = await p.evaluate(() => window.waitingForLens)
    assert.equal(interim, true)
    await p.waitForSelector('#stage:not(.returning):not(.examining) #orbit-surface')
    await p.waitForTimeout(245)
    record('direct-lens', { triangles, interim, hero: await visibleGlass(p, 'after-direct') })
    await p.close()
  }
  if (lensOnly) {
    for (const [name, opts] of [
      ['desktop', {}],
      ['portrait', { viewport: mobile.viewport }],
      ['touch', { ...mobile, isMobile: engine !== firefox }],
    ]) {
      const p = await open('', opts)
      await p.waitForSelector('#orbit-surface')
      await p.waitForTimeout(280)
      const opening = await visibleGlass(p, name)
      await photo(p, 'opening-' + name)
      const triangles = await inspect(p, 'hero')
      await p.waitForSelector('#stage:not(.returning):not(.examining) #orbit-surface')
      await p.waitForFunction(() => document.querySelector('#scene').dataset.mode === 'plate')
      await p.waitForTimeout(250)
      const restored = await visibleGlass(p, name + '-return')
      record(name, { opening, restored, triangles })
      await p.close()
    }
    return
  }
  {
    const p = await open('')
    await p.waitForSelector('#orbit-surface')
    await p.waitForTimeout(280)
    const opening = await visibleGlass(p, 'hero')
    const sky = await topSky(p)
    const box = await p.locator('#orbit-surface').boundingBox()
    await p.mouse.move(box.x + box.width * 0.58, box.y + box.height * 0.5)
    await p.mouse.down()
    await p.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.35, { steps: 12 })
    await p.mouse.up()
    await p.waitForFunction(() => document.querySelector('#scene').dataset.mode === 'orbit')
    await p.waitForTimeout(500)
    const pose = () => p.locator('#scene').evaluate((c) => JSON.parse(c.dataset.orbit))
    const start = await pose()
    const onTurn = await skyDelta(p, sky)
    assert.ok(Math.abs(start.yaw) > 0.25)
    const triangles = await inspect(p, 'hero')
    await p.waitForSelector('#stage:not(.returning):not(.examining) #orbit-surface')
    await p.waitForFunction(() => document.querySelector('#scene').dataset.mode === 'orbit')
    const end = await pose()
    assert.ok(Math.abs(start.yaw - end.yaw) < 0.015 && Math.abs(start.tilt - end.tilt) < 0.015)
    const afterInspect = await skyDelta(p, sky)
    await p.locator('#orbit-home').click()
    await p.waitForFunction(() => document.querySelector('#scene').dataset.mode === 'plate')
    const onReset = await skyDelta(p, sky)
    record('lens', {
      opening,
      triangles,
      angle: start.yaw,
      returned: end.yaw,
      sky: { onTurn, afterInspect, onReset },
    })
    await p.close()
  }
  {
    // Check the actual keyboard path. The inspector covers its opener,
    // and the tour replaces the starting controls with a pause button.
    const p = await open('')
    const focused = (s) => p.waitForSelector(s + ':focus-visible')
    for (const s of ['button.brand', '#sound', '#index', '#play', '.choices .inspect']) {
      await p.keyboard.press('Tab')
      await focused(s)
    }
    for (const entry of ['.choices .inspect', '#index']) {
      await p.focus(entry)
      await p.keyboard.press('Enter')
      if (entry === '#index') await p.locator('#menu .inspect').press('Enter')
      await p.waitForSelector('#bench.loaded[open]')
      await p.keyboard.press('Escape')
      await focused(entry)
      await p.waitForSelector('#stage:not(.returning):not(.examining) #orbit-surface')
    }
    await p.locator('#play').press('Enter')
    await focused('#next')
    await p.keyboard.press('Space')
    await p.waitForSelector('#stage.paused')
    record('keyboard', { inspector: 'both entries', tour: 'paused' })
    await p.close()
  }
  for (const [key, opts, init] of [
    ['auto', {}, null],
    [
      'webgl',
      mobile,
      () => {
        Object.defineProperty(navigator, 'gpu', { value: undefined })
      },
    ],
  ]) {
    const track = []
    const p = await open('lake', opts, init, track)
    await ready(p)
    const initial = await water(p)
    if (key === 'webgl') assert.equal(initial.mode, 'webgl')
    if (!offline) assert.equal(initial.driver, 'blood')
    const unused = track.filter((url) => /\.mp4|lathe\.bin|bezel\.png|\/camera-.*\.js/.test(url))
    assert.deepEqual(unused, [], 'Direct lake entry should defer film, lens and camera assembly')
    if (key === 'webgl') {
      await p.touchscreen.tap(247, 588)
    } else {
      await p.mouse.move(115, 230)
      await p.waitForTimeout(520)
      const left = await water(p)
      await p.mouse.move(1150, 323, { steps: 6 })
      await p.waitForTimeout(500)
      assert.ok(parseFloat((await water(p)).eye) - parseFloat(left.eye) > 1.9)
      await p.mouse.click(737, 636)
    }
    await p.waitForTimeout(394)
    const wet = await water(p)
    assert.equal(wet.taps, '1')
    assert.ok(+wet.time > +initial.time)
    await photo(p, 'drop-' + key)
    await p.locator('#tide').click()
    await p.waitForTimeout(117)
    const paused = await water(p)
    await p.waitForTimeout(244)
    assert.equal((await water(p)).time, paused.time)
    if (key === 'auto') await p.locator('#take').press('Enter')
    else await p.locator('#take').tap()
    await p.waitForSelector('#print[open]')
    const jpg = await p.locator('#negative').evaluate((img) => {
      const c = document.createElement('canvas')
      c.width = 40
      c.height = 40
      const g = c.getContext('2d')
      g.drawImage(img, 60, 60, img.naturalWidth - 120, img.naturalHeight - 220, 0, 0, 40, 40)
      const r = g.getImageData(0, 0, 40, 40).data.filter((_, j) => j % 4 === 0)
      return [img.naturalWidth, img.naturalHeight, Math.max(...r) - Math.min(...r), img.src.length]
    })
    assert.ok(jpg[2] > 155 && jpg[3] > 180000)
    const jpeg = await p.locator('#negative').evaluate((img) => img.src.split(',')[1])
    writeFileSync(dir + '/print-' + key + '.jpg', Buffer.from(jpeg, 'base64'))
    if (key === 'auto') {
      await p.keyboard.press('Escape')
      await p.waitForSelector('#take:focus-visible')
    } else await p.locator('#retake').tap()
    await p.locator('#tide').click()
    await p.waitForFunction((t) => +document.querySelector('#waterline').dataset.time > t, +paused.time)
    if (key === 'auto') {
      await inspect(p, 'menu')
      await ready(p)
      await p.locator('#next').click()
      await p.waitForSelector('body[data-camera="live"] #stage[data-chapter="3"]')
      await p.waitForFunction(() => document.getElementById('scene')?.dataset.mode === 'three')
      await p.waitForTimeout(520)
      await photo(p, 'through-iris')
    }
    record('lake-' + key, {
      actual: wet.mode,
      camera: wet.driver,
      print: jpg.slice(0, 2),
      videoBytesOnEntry: 0,
    })
    if (offline) assert.equal(track.length, 0)
    await p.close()
  }
  {
    // Exercise both sides of the cut while scrubbing in both directions.
    const p = await open('')
    const seek = async (n) => {
      await p.locator('#timeline').evaluate((e, value) => {
        e.value = String(value)
        e.dispatchEvent(new Event('input'))
      }, n)
      await p.waitForFunction(
        (value) => Math.abs(+document.getElementById('scene').dataset.p - value / 10000) < 0.0004,
        n
      )
    }
    await seek(3770)
    await p.waitForFunction(() => {
      const d = document.querySelector('#scene').dataset
      return d.mode !== 'strip' && d.mode !== 'poster' && Math.abs(+d.frame - +d.want) <= 1
    })
    await seek(4080)
    await p.waitForFunction(() => +document.querySelector('#waterline')?.dataset.blend > 0.33)
    await p.waitForTimeout(365)
    const midway = await water(p)
    const opacity = await p.locator('#scene').evaluate((c) => Number(getComputedStyle(c).opacity))
    assert.ok(+midway.blend > 0.35 && +midway.blend < 0.65)
    assert.ok(Math.abs(1 - opacity - Number(midway.blend)) < 0.02)
    await photo(p, 'handoff')
    await seek(4970)
    await ready(p)
    await p.waitForSelector('body[data-camera="live"]')
    await seek(5220)
    const iris = await water(p)
    assert.ok(+iris.blend > 0.5 && +iris.blend < 1)
    assert.equal(await p.locator('#scene').getAttribute('data-mode'), 'three')
    await photo(p, 'iris-window')
    await seek(6500)
    await p.locator('#waterline').waitFor({ state: 'hidden' })
    const when = (await water(p)).time
    await p.waitForTimeout(186)
    assert.equal((await water(p)).time, when)
    await seek(4860)
    await ready(p)
    await p.locator('#ripple').click()
    await p.waitForFunction(() => document.getElementById('waterline').dataset.taps === '1')
    await seek(0)
    await p.waitForSelector('#orbit-surface')
    await p.locator('#waterline').waitFor({ state: 'hidden' })
    await p.waitForFunction(() => document.getElementById('scene').dataset.mode === 'plate')
    record('timeline', { blend: +midway.blend, film: opacity, iris: +iris.blend, returned: true })
    await p.close()
  }
  for (const standalone of offline ? [false, true] : [false]) {
    const track = []
    const path = standalone ? pathToFileURL('output/KRONOS - Water study.html').href : base
    const p = await open(standalone ? '' : 'lab=lake', {}, null, track, path)
    assert.equal(await p.locator('.lab-back').count(), standalone ? 0 : 1)
    await p.locator('#learn').click()
    await p.waitForSelector('#water-notes[open]')
    await p.locator('#water-notes .close').click()
    await ready(p)
    const start = await water(p)
    await p.click('#ripple')
    await p.waitForFunction(() => document.querySelector('#waterline')?.dataset.taps === '1')
    for (const i of [1, 2, 3]) {
      await p.locator('[data-pass="' + i + '"]').click()
      await p.waitForTimeout(246)
      await photo(p, (standalone ? 'lesson-' : 'pass-') + i)
    }
    assert.equal(await p.locator('#fps').textContent(), 'Paused')
    assert.ok(Math.abs(+(await water(p)).time - 1139 / 60) < 0.0001)
    await p.locator('#compare').focus()
    await p.keyboard.press('End')
    assert.equal(await p.locator('#compare').inputValue(), '100')
    await p.locator('#rays-per-pixel').selectOption('4')
    await p.waitForFunction(() => document.querySelector('#waterline').dataset.samples === '4')
    if (start.mode === 'webgpu') {
      await p.locator('#api').selectOption('webgl')
      await p.waitForSelector('body[data-water="webgl"]')
      await ready(p)
    }
    await p.locator('#tide').click()
    await p.waitForFunction(() => +document.querySelector('#waterline').dataset.time > 19.1)
    if (offline) assert.equal(track.length, 0)
    else assert.ok(!track.find((url) => /\.mp4|\.m4a|\/stage-/.test(url)))
    if (standalone) {
      await p.setViewportSize({ width: 390, height: 844 })
      await p.waitForFunction(() => document.querySelector('#scene img')?.naturalHeight > 1700)
      await p.locator('[data-pass="0"]').click()
      await photo(p, 'lesson-tall')
    }
    record(standalone ? 'standalone' : 'study', {
      mode: start.mode,
      camera: start.driver,
      alternate: (await water(p)).mode,
      passes: 4,
    })
    await p.close()
  }
  if (!offline) {
    if (results['lake-auto'].actual === 'webgpu') {
      // Ask the live device to retire while a ripple is in flight. The
      // replacement WebGL canvas must remain interactive at the same chapter.
      const p = await open('lake', {}, () => {
        const request = GPUAdapter.prototype.requestDevice
        GPUAdapter.prototype.requestDevice = async function (...args) {
          const device = await request.apply(this, args)
          window.retire = () => device.destroy()
          return device
        }
      })
      await ready(p)
      assert.equal((await water(p)).mode, 'webgpu')
      await p.click('#ripple')
      await p.waitForFunction(() => document.querySelector('#waterline')?.dataset.taps === '1')
      await p.evaluate(() => window.retire())
      await p.waitForSelector('body[data-water="webgl"]')
      await ready(p)
      await p.click('#ripple')
      await p.waitForFunction(() => document.querySelector('#waterline')?.dataset.taps === '2')
      const result = await water(p)
      record('fallback-gpu', { mode: result.mode, driver: result.driver, taps: result.taps })
      await p.close()
    }
    for (const mode of ['plain', 'lite', 'reduced', 'js', 'missing', 'lost']) {
      const track = []
      const params = 'lake&' + (mode === 'js' ? 'js-camera' : mode === 'lost' ? 'water=webgl' : mode)
      const p = await open(
        params,
        { reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference' },
        mode === 'plain'
          ? () => {
              Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
            }
          : mode === 'missing'
          ? () => {
              const previous = window.fetch
              window.fetch = (u, ...args) =>
                String(u).includes('shore.wasm')
                  ? Promise.resolve(new Response('', { status: 404 }))
                  : previous(u, ...args)
            }
          : null,
        track
      )
      if (mode === 'plain') {
        await p.locator('#index').click()
        await p.locator('#menu .inspect').click()
        await p.waitForFunction(() => document.querySelector('#bench[open] #still-lens')?.naturalWidth > 100)
        await photo(p, 'no-gl')
        await p.click('#bench .close')
      } else if (mode === 'lite' || mode === 'reduced') {
        assert.ok(!track.find((h) => /valley\.webp|\.mp4|shore\.wasm/.test(h)))
        assert.equal(await p.locator('#waterline').count(), 0)
        if (mode === 'reduced') {
          await p.click('#tide')
          await ready(p)
        }
      } else {
        await ready(p)
        if (mode === 'lost') {
          await p
            .locator('#waterline')
            .evaluate((c) => c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
          await p.waitForSelector('body[data-water=film]')
          assert.equal(await p.locator('#waterline').count(), 0)
          assert.equal(await p.locator('#scene').evaluate((c) => getComputedStyle(c).opacity), '1')
        } else assert.equal((await water(p)).driver, 'js')
      }
      record(
        'fallback-' + mode,
        await p.evaluate(() => document.body.dataset.water || document.body.className)
      )
      await p.close()
    }
  }
}

try {
  await run()
  assert.deepEqual(errors, [])
  writeFileSync(dir + '/checks.json', JSON.stringify(results, null, 2) + '\n')
} finally {
  await browser.close()
  await server?.close()
}
