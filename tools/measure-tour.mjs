// Exercise the production tour on its own browser clock, unlike the director's
// exact frame clock in walkthrough.mjs. This measures submitted draws only.
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const native = process.argv.includes('--native')
const dir = '.studio/qa/tour'
mkdirSync(dir, { recursive: true })
const server = await preview({
  preview: { host: '127.0.0.1', port: 5271, strictPort: true },
  logLevel: 'error',
})
const results = [],
  errors = []
let browser
const round = (x) => Math.round(100 * x) / 100
const percentile = (a, p) => a.slice().sort((x, y) => x - y)[Math.ceil(a.length * p) - 1]
function cadence(rows) {
  const dt = rows.slice(1).map((r, i) => r[0] - rows[i][0])
  return {
    updates: rows.length,
    seconds: round((rows.at(-1)[0] - rows[0][0]) / 1000),
    medianMs: round(percentile(dt, 0.5)),
    p95Ms: round(percentile(dt, 0.95)),
    worstMs: round(Math.max(...dt)),
    over25ms: dt.filter((t) => t > 25).length,
    over50ms: dt.filter((t) => t > 50).length,
  }
}
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  })
  for (const [width, height, scale] of [
    [1440, 900, 1],
    [390, 844, 2],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(server.resolvedUrls.local[0] + '?stats' + (native ? '&native' : ''), {
      waitUntil: 'domcontentloaded',
    })
    await p.waitForSelector('body.ready')
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(480)
    await p.evaluate(() => {
      const c = document.getElementById('scene')
      window.draws = []
      const observer = new MutationObserver(() => {
        const { mode, p, want, frame } = c.dataset
        window.draws.push([performance.now(), +p, +want, +frame, mode])
      })
      observer.observe(c, { attributes: true, attributeFilter: ['data-mode'] })
    })
    await p.locator('#play').click()
    await p.waitForSelector('.touring')
    await p.waitForFunction(() => +document.getElementById('scene').dataset.p > 0.998, undefined, {
      timeout: 60000,
    })
    await p.waitForSelector('.touring', { state: 'detached', timeout: 10000 })
    const data = await p.evaluate(() => window.draws)
    await p.close()
    assert.ok(data.length > 100 && data.at(-1)[1] > 0.998, 'Incomplete guided tour')
    const rows = data.slice(data.findIndex((row) => row[1] > 0))
    const transport = rows.filter((r) => r[4] === 'native' || r[4] === 'codecs')
    const differences = transport.map((r) => Math.abs(r[2] - r[3]))
    const modes = Object.fromEntries(
      [...new Set(rows.map((r) => r[4]))].map((k) => [k, rows.filter((r) => r[4] === k).length]),
    )
    assert.ok(transport.length > 0 && differences.every(Number.isFinite))
    const r = {
      width,
      height,
      scale,
      modes,
      full: cadence(rows),
      opening: cadence(rows.filter((r) => r[1] < 0.139)),
      atWater: cadence(rows.filter((r) => r[1] >= 0.338 && r[1] < 0.516)),
      camera: cadence(rows.filter((r) => r[1] >= 0.516)),
      decoder: {
        updates: transport.length,
        exact: differences.filter((v) => v === 0).length,
        p95FrameError: percentile(differences, 0.95),
        maxFrameError: Math.max(...differences),
      },
    }
    console.log(width, 'browser updates', r.full, 'decoder', r.decoder)
    results.push(r)
  }
  assert.deepEqual(errors, [])
  const summary = {
    browser: browser.version(),
    native,
    metric:
      'Intervals between scene updates, excluding initial buffering. Frame error compares requested and decoded movie index, excluding posters and the 3D camera.',
    results,
  }
  writeFileSync(
    dir + '/' + (native ? 'native' : 'default') + '.json',
    JSON.stringify(summary, null, 2) + '\n',
  )
} finally {
  await browser?.close()
  await server.close()
}
