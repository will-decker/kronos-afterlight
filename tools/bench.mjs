// Export the Bloodshot model as a set of profiles and repeated parts.
// No mesh reducer, remote conversion service or external runtime needed.
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const checking = process.argv.includes('--check')
const source =
  process.argv.slice(2).find((s) => s !== '--check') ??
  (checking ? 'masters/KRONOS - Mechanism.glb' : '.studio/bloodshot/target/afterlight-kinetic.glb')
const blob = readFileSync(source)
const length = blob.readUInt32LE(12)
const doc = JSON.parse(blob.subarray(20, 20 + length))
const bin = blob.subarray(28 + length)
function array(id) {
  const a = doc.accessors[id],
    w = doc.bufferViews[a.bufferView]
  const type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType]
  const n = { VEC2: 2, VEC3: 3, VEC4: 4, SCALAR: 1 }[a.type]
  const raw = new type(
    bin.buffer,
    bin.byteOffset + (w.byteOffset || 0) + (a.byteOffset || 0),
    w.byteStride ? ((a.count - 1) * w.byteStride) / type.BYTES_PER_ELEMENT + n : a.count * n,
  )
  if (!w.byteStride) return raw
  const dst = new type(a.count * n)
  for (let i = 0; i < a.count; i++) {
    const p = (i * w.byteStride) / type.BYTES_PER_ELEMENT
    dst.set(raw.subarray(p, p + n), i * n)
  }
  return dst
}
function part(i) {
  const p = doc.meshes[i].primitives[0]
  const pos = array(p.attributes.POSITION),
    nor = array(p.attributes.NORMAL),
    idx = array(p.indices),
    uv = p.attributes.TEXCOORD_0 == null ? null : array(p.attributes.TEXCOORD_0)
  return { pos, nor, idx, uv }
}
assert.equal(doc.nodes.length, 27)
assert.equal(doc.meshes.length, 16)
const { channels, samplers } = doc.animations[0]
assert.equal(channels.length, 21)
const round = (n) => +n.toFixed(6)
const tracks = channels.map((c) => {
  const { node, path } = c.target
  const s = samplers[c.sampler]
  const values = array(s.output)
  const n = path === 'rotation' ? 4 : 3
  assert.equal(values.length, 961 * n)
  // 7 seconds at 20 Hz. Keep every animated part, including all nine pivots.
  const samples = []
  for (let f = 30; f <= 450; f += 3) samples.push(...Array.from(values.subarray(f * n, f * n + n), round))
  return { node, n, samples }
})
const nodes = doc.nodes.map((n) => ({
  mesh: n.mesh,
  name: n.name,
  t: n.translation,
  r: n.rotation,
  children: n.children,
}))
const cache = doc.meshes.map((_, i) => part(i))
let tris = 0
for (const node of nodes) if (node.mesh !== undefined) tris += cache[node.mesh].idx.length / 3
assert.equal(tris, 859040)
const surfaces = []
// Recover one meridian directly from each lathed group. The final ring
// closes over the first. Glass rows include the tool's duplicated bevel edge.
function turned(i, base, cols, rows, glass = false) {
  const { pos, nor } = cache[i]
  const path = []
  const samples = Array.from({ length: rows }, (_, j) => j)
  for (const j of samples) {
    if (glass && (j < 38 || j > 49) && j % 3 !== 0 && j !== 87) continue
    const k = 3 * (base + j * cols)
    const axial = glass ? 1 : 2
    const segment = [pos[k], pos[k + axial], nor[k], nor[k + axial]]
    assert.ok(segment.every(Number.isFinite))
    path.push(...segment.map(round))
  }
  surfaces.push({ i, path })
}
function rings(i, start, count) {
  for (let k = 0; k < count; k++) turned(i, start + k * 4097, 241, 17)
}
rings(0, 0, 18)
rings(1, 0, 7)
rings(4, 0, 3)
rings(4, 42963, 7)
rings(5, 0, 5)
rings(6, 0, 4)
rings(7, 0, 4)
for (let i = 9; i <= 15; i++) turned(i, 0, 225, 88, true)

const parts = []
function piece(i, vertices, triangles, count = 1, step = count, omit = 0) {
  const { pos, nor } = cache[i]
  const data = []
  for (const j of vertices) {
    const k = j * 3
    assert.ok(k + 2 < pos.length)
    for (let d = 0; d < 3; d++) data.push(Math.round(pos[k + d] * 10000))
    for (let d = 0; d < 3; d++) data.push(Math.round(nor[k + d] * 10000))
  }
  assert.ok(triangles.every((v) => v >= 0 && v < vertices.length))
  parts.push({ i, data, triangles, count, step, omit })
}
const seq = (n, x = 0) => Array.from({ length: n }, (_, i) => x + i)
function grid(i, start, x, y, stride, repeat, faces = 1) {
  const vertices = [],
    triangles = []
  for (let side = 0; side < faces; side++) {
    const base = vertices.length
    for (const row of y)
      for (const col of x) vertices.push(start + side * stride * stride + row * stride + col)
    for (let a = 1; a < y.length; a++)
      for (let b = 1; b < x.length; b++) {
        const j = base + (a - 1) * x.length + b - 1
        triangles.push(j, j + 1, j + x.length, j + x.length, j + 1, j + x.length + 1)
      }
  }
  piece(i, vertices, triangles, repeat)
}
const detail = [0, 2, 3, 5]
grid(0, 73746, detail, detail, 6, 192, 6)
grid(0, 73746 + 192 * 216, detail, detail, 6, 260, 6)
grid(4, 12291, detail, detail, 6, 142, 6)
grid(5, 5 * 4097, seq(4), seq(4), 4, 12, 6)
grid(
  7,
  4 * 4097,
  seq(17).map((v) => v * 3),
  seq(37).filter((x) => x % 2 === 0),
  49,
  9,
)
const ticks = 7 * 4097
const tickIndices = Array.from(cache[1].idx.subarray(7 * 23040, 7 * 23040 + 36), (n) => n - ticks)
piece(1, seq(24, ticks), tickIndices, 18)
piece(1, seq(24, ticks + 24), tickIndices, 108, 108, 6)
piece(8, seq(cache[8].pos.length / 3), Array.from(cache[8].idx))
// Registration dots are under 2 mm. Sample their existing UV grids.
for (const offset of [0, 2145])
  grid(
    3,
    offset,
    seq(17).map((x) => x * 4),
    seq(9).map((x) => x * 4),
    65,
    1,
  )
grid(3, 4290, seq(4), seq(4), 4, 1, 6)
// Exact UV strip only once. Seam belongs underneath the optic.
const label = [-cache[2].pos[1], -cache[2].pos[4], cache[2].pos[2]]
const labelView = doc.bufferViews[doc.images[0].bufferView]
const bezel = bin.subarray(labelView.byteOffset, labelView.byteOffset + labelView.byteLength)
const result = gzipSync(Buffer.from(JSON.stringify({ nodes, surfaces, parts, tracks, label })), { level: 9 })
if (checking) {
  // gzip implementation details vary. Compare the actual profile and label.
  assert.ok(
    gunzipSync(readFileSync('public/media/lathe.bin')).equals(gunzipSync(result)),
    'Web profiles differ from the GLB',
  )
  assert.ok(readFileSync('public/media/bezel.png').equals(bezel), 'Web label differs from the GLB')
} else {
  writeFileSync('public/media/lathe.bin', result)
  writeFileSync('public/media/bezel.png', bezel)
}
console.log(
  tris,
  'triangles in the Bloodshot master.',
  surfaces.length,
  'profiles and',
  parts.length,
  'templates,',
  tracks.length,
  'tracks.',
)
console.log('Original', blob.byteLength, 'bytes. Web', result.length, '+', bezel.length, 'bytes.')
