// Independent contracts at the Bloodshot / WebGL boundary. No GPU required.
import { strict as assert } from 'node:assert'
import { build } from 'esbuild'
import { readFileSync, statSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const draft = process.argv.includes('--draft')
const bundle = await build({
  entryPoints: ['src/tour.ts'],
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
})
const tour = await import(
  'data:application/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
)
const {
  names,
  destinations,
  baseFrame,
  cameraPath,
  chapter,
  caption,
  duration,
  sampleTour,
  hold,
  lastFrame,
} = tour
assert.equal(names.length, 6)
assert.equal(destinations.length, names.length)
for (const [i, p] of destinations.entries()) {
  assert.equal(chapter(p), i)
  assert.ok(caption(p, i).opacity > 0.999)
}
const visited = new Set(),
  frames = new Set()
let prev = { position: 0, film: 0 }
for (let f = 0; f <= duration * 60; f++) {
  const t = f / 60,
    shot = sampleTour(t)
  assert.ok(shot.position >= prev.position - 1e-8 && shot.position <= 1)
  assert.ok(shot.film >= prev.film - 1e-8)
  assert.ok(shot.width >= 0.2 && shot.width <= 1.8)
  if (shot.freeze) assert.equal(baseFrame(shot.position), hold)
  if (t <= 21)
    assert.ok(Math.abs(baseFrame(shot.position) - Math.min(lastFrame, Math.round(shot.film * 60))) <= 1)
  frames.add(baseFrame(shot.position))
  visited.add(chapter(shot.position))
  prev = shot
}
assert.equal(visited.size, 6)
assert.ok(frames.size >= 1139)
assert.equal(sampleTour(duration).position, 1)
for (const p of [0.23, 0.24, 0.25, 0.26, 0.27]) assert.equal(baseFrame(p), hold)
for (const [p, v] of [
  [0.516, 0],
  [0.647, 0.32],
  [0.813, 0.64],
  [1, 1],
])
  assert.ok(Math.abs(cameraPath(p) - v) < 0.000001)
assert.equal(baseFrame(0.516), 1139)
console.log('Timeline checked at 60 Hz.', visited.size, 'chapters and', frames.size, 'distinct exposures.')
const asset = (file) => 'public/media/' + file
for (const gate of ['wide', 'tall']) {
  const t = JSON.parse(readFileSync(asset(gate + '.json'), 'utf8'))
  assert.equal(t.rim.length, 41)
  assert.equal(t.orbit.length, 42)
  // Independently cast two points on the front element into the film.
  // Even a one-pixel scale or roll error is visible at the handoff.
  let discrepancy = 0
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
  const norm = (a) => Math.sqrt(dot(a, a))
  for (const [frame, m] of t.orbit.entries()) {
    assert.ok(m.length === 10 && m.every(Number.isFinite))
    const eye = m.slice(0, 3),
      f = m.slice(3, 6),
      r = m.slice(6, 9),
      focal = m[9]
    assert.ok(
      Math.abs(norm(f) - 1) < 0.00001 && Math.abs(norm(r) - 1) < 0.00001 && Math.abs(dot(f, r)) < 0.00001,
    )
    assert.ok(focal > 0)
    if (frame >= t.rim.length) continue
    const up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    for (const [i, x] of [0, 2.04].entries()) {
      const pt = [x - eye[0], -eye[1], 1.82 - eye[2]]
      const q = dot(pt, f)
      assert.ok(q > 0)
      const u = 0.5 + (dot(pt, r) * focal) / q
      const v = 0.5 - (dot(pt, up) * focal * t.width) / (t.height * q)
      const dx = Math.abs(u - t.rim[frame][2 * i]) * t.width
      const dy = Math.abs(v - t.rim[frame][2 * i + 1]) * t.height
      discrepancy = Math.max(discrepancy, dx, dy)
    }
  }
  assert.ok(discrepancy < 0.1, gate + ' projection off by ' + discrepancy + ' px')
  console.log(
    gate,
    'maximum disagreement across the 82 measured points:',
    discrepancy.toFixed(3),
    'px per axis.',
  )
  assert.equal(t.hits.length, 43)
  assert.equal(t.strikes.length, 7)
  for (let i = 1; i < t.strikes.length; i++) assert.ok(t.strikes[i] > t.strikes[i - 1])
  assert.ok(t.hits.every((sample) => sample.length === 16 && sample.every(Number.isFinite)))
  assert.ok(t.rim.every((r) => r.length === 4 && r.every(Number.isFinite)))
  for (const i of [0, 1, 2, 3, 4, 5, 'strip', 'fan', 'stand']) {
    const webp = readFileSync(asset(gate + '-' + i + '.webp'))
    assert.equal(webp.subarray(8, 12).toString(), 'WEBP')
  }
  let bytes = 0,
    count = 0
  if (!draft) assert.equal(t.reels.length, 4)
  for (const [i, r] of t.reels.entries()) {
    assert.equal(r.first, [0, 216, 396, 648][i])
    assert.equal(r.last, [216, 396, 648, 1140][i])
    assert.equal((r.samples.length * 60) / r.fps, r.last - r.first)
    assert.ok(r.samples[0] < 0 && r.config.length > 5 && r.codec.startsWith('avc1.'))
    const mp4 = readFileSync(asset(gate + '-r' + r.first + '.mp4'))
    assert.equal(mp4.length, r.length)
    assert.ok(mp4.indexOf(Buffer.from(r.config, 'base64')) > 0)
    assert.ok(mp4.indexOf('moov') < mp4.indexOf('mdat'))
    let cursor = r.start,
      refs = 0
    for (const sample of r.samples) {
      if (sample < 0) refs = 0
      assert.ok(++refs <= 16)
      const end = cursor + Math.abs(sample)
      assert.ok(end <= r.length)
      while (cursor < end) {
        const len = mp4.readUInt32BE(cursor)
        assert.ok(len > 0)
        cursor += len + 4
      }
      assert.equal(cursor, end)
      count++
    }
    bytes += r.length
  }
  console.log(
    gate,
    'camera tracks and nine WebPs checked.',
    count,
    'indexed samples,',
    (bytes / 1e6).toFixed(2),
    'MB.',
  )
}
assert.equal(readFileSync(asset('valley.webp')).subarray(8, 12).toString(), 'WEBP')
const rig = JSON.parse(gunzipSync(readFileSync(asset('lathe.bin'))))
assert.equal(rig.nodes.length, 27)
assert.equal(rig.surfaces.length, 55)
assert.equal(rig.parts.length, 11)
assert.equal(rig.tracks.length, 21)
for (const track of rig.tracks) assert.equal(track.samples.length, 141 * track.n)
for (const surface of rig.surfaces) assert.equal(surface.path.length % 4, 0)
for (const template of rig.parts)
  assert.ok(template.triangles.every((i) => i >= 0 && i < template.data.length / 6))
assert.ok(statSync(asset('room.m4a')).size > 0)
console.log(
  'Inspection checked.',
  statSync(asset('lathe.bin')).size + statSync(asset('bezel.png')).size,
  'model bytes.',
)
