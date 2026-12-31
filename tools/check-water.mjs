import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

// Compare the shipped module with its browser fallback. Both must agree
// on each end of the tilt range, narrow phones, wide screens and the horizon.
const file = process.argv[2] || 'public/media/shore.wasm'
const bytes = readFileSync(file)
const { outputFiles } = await build({
  entryPoints: ['src/shore/camera.ts'],
  write: false,
  bundle: true,
  format: 'esm',
})
const { cameraModule, look, waterHit } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), [])
const rig = await cameraModule(bytes)
const native = new Float32Array(28),
  fallback = new Float32Array(28)
let locations = 0,
  hits = 0,
  far = 0,
  err = 0,
  delta = 0
for (const [gate, w, h] of [
  ['wide', 1600, 1000],
  ['wide', 2240, 960],
  ['tall', 720, 1350],
  ['tall', 390, 844],
  ['tall', 812, 850],
]) {
  for (let frame = 813; frame <= 1139; frame += 2)
    for (const x of [-1, 0, 0.28, 1]) {
      const params = [gate, frame, x, Math.cos(frame * 0.17), w, h, 21.54, 2]
      look(native, ...params, rig)
      look(fallback, ...params)
      for (let j = 0; j < 16; j++) err = Math.max(err, Math.abs(native[j] - fallback[j]))
      assert.ok(Math.abs(Math.hypot(...native.slice(4, 7)) - 1) < 1e-6)
      for (const y of [0.12, 0.57, 0.665, 0.717, 0.8, 0.911, 1]) {
        const u = 0.52 + 0.34 * x
        const a = waterHit(native, u, y, rig),
          b = waterHit(fallback, u, y)
        assert.equal(!!a, !!b)
        if (a) {
          delta = Math.max(delta, Math.hypot(a[0] - b[0], a[1] - b[1]))
          hits++
        } else far++
      }
      locations++
    }
}
assert.ok(
  err < 0.00004 && delta < 0.003 && hits > 2500 && far > 2500,
  'position error ' + err + ' hit error ' + delta,
)
rig.dispose()
console.log(
  'Blood → WASM',
  bytes.length,
  'bytes •',
  locations,
  'poses •',
  hits + far,
  'rays • largest world-space hit deviation',
  (delta * 1000).toFixed(3),
  'mm',
)
