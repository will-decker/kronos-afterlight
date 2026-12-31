import * as T from 'three'
import { gunzipSync } from 'fflate'
import { media, photo } from './assets'
import { clamp } from './tour'

// The profiles are the meridians of the actual Bloodshot meshes. The
// cut edges, gaps, label UVs and pivot positions stay in their native cm.
type Node = { mesh?: number; name: string; t: number[]; r: number[]; children?: number[] }
type Surface = { i: number; path: number[] }
type Part = { i: number; data: number[]; triangles: number[]; count: number; step: number; omit: number }
type Track = { node: number; n: number; samples: number[] }
type Asset = { nodes: Node[]; surfaces: Surface[]; parts: Part[]; tracks: Track[]; label: number[] }
const tau = 2 * Math.PI

async function load() {
  const [response, image] = await Promise.all([fetch(media('lathe.bin')), photo(media('bezel.png'))])
  if (!response.ok) throw Error('Lens could not be loaded')
  const bytes = gunzipSync(new Uint8Array(await response.arrayBuffer()))
  const spec = JSON.parse(new TextDecoder().decode(bytes)) as Asset
  if (spec.nodes.length !== 27 || spec.tracks.length !== 21) throw Error('Unexpected lens dimensions')
  const label = new T.Texture(image)
  label.flipY = false
  label.anisotropy = 4
  label.needsUpdate = true
  return { spec, label }
}

function shape(position: number[], normal: number[], triangles: number[], uv?: number[]) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  if (uv) geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(triangles)
  return geo
}
function turn(profile: Surface[], segments: number) {
  const positions: number[] = [],
    normals: number[] = [],
    faces: number[] = []
  for (const { path } of profile) {
    for (let j = 0; j < path.length; j += 4) {
      const radius = path[j],
        nz = path[j + 3],
        nr = path[j + 2],
        z = path[j + 1]
      const start = positions.length / 3
      for (let i = 0; i < segments; i++) {
        const angle = (i * tau) / segments,
          c = Math.cos(angle),
          s = Math.sin(angle)
        positions.push(radius * c, radius * s, z)
        normals.push(nr * c, nr * s, nz)
        if (!j) continue
        const r = start + i - segments,
          next = start + ((i + 1) % segments) - segments
        faces.push(r, next, r + segments, r + segments, next, next + segments)
      }
    }
  }
  return shape(positions, normals, faces)
}
function enamel([inner, outer, z]: number[]) {
  const positions: number[] = [],
    normals: number[] = [],
    faces: number[] = [],
    uv: number[] = []
  for (let i = 0; i <= 256; i++) {
    const u = i / 256,
      angle = tau * (u - 0.5)
    for (const r of [inner, outer]) {
      positions.push(Math.sin(angle) * r, Math.cos(angle) * r, z)
      normals.push(0, 0, 1)
      uv.push(u, r === outer ? 0 : 1)
    }
    const j = 2 * i
    if (i < 256) faces.push(j, j + 2, j + 1, j + 1, j + 2, j + 3)
  }
  return shape(positions, normals, faces, uv)
}
function repeat(part: Part, material: T.Material) {
  const { data, triangles, count, step, omit } = part
  const pos: number[] = [],
    nor: number[] = []
  for (let j = 0; j < data.length; j += 6) {
    pos.push(data[j] / 10000, data[j + 1] / 10000, data[j + 2] / 10000)
    nor.push(data[j + 3] / 10000, data[j + 4] / 10000, data[j + 5] / 10000)
  }
  const geometry = shape(pos, nor, triangles)
  if (count === 1) return new T.Mesh(geometry, material)
  const instance = new T.InstancedMesh(geometry, material, count)
  const mat = new T.Matrix4()
  let total = 0
  for (let i = 0; i < count; i++) {
    if (omit && (i + 1) % omit === 0) continue
    instance.setMatrixAt(total++, mat.makeRotationZ((i * tau) / step))
  }
  instance.count = total
  instance.instanceMatrix.needsUpdate = true
  return instance
}

export async function makeInstrument(makeMaterials: (label: T.Texture) => T.Material[]) {
  const { spec, label } = await load()
  const materials = makeMaterials(label)
  const pieces = materials.map((mat, i) => {
    const group = new T.Group()
    const profile = spec.surfaces.filter((surface) => surface.i === i)
    if (profile.length) group.add(new T.Mesh(turn(profile, i < 9 ? 136 : 112), mat))
    if (i === 2) group.add(new T.Mesh(enamel(spec.label), mat))
    for (const part of spec.parts.filter((p) => p.i === i)) group.add(repeat(part, mat))
    return group
  })
  const nodes = spec.nodes.map(({ mesh, name, t, r }) => {
    const obj = mesh !== undefined ? pieces[mesh].clone() : new T.Group()
    obj.name = name
    obj.position.fromArray(t)
    obj.quaternion.fromArray(r)
    // Meridian for each element has been turned about Z directly.
    if (mesh !== undefined && mesh >= 9) {
      obj.quaternion.identity()
      obj.traverse((m) => m.layers.set(1))
    }
    return obj
  })
  spec.nodes.forEach((node, i) => node.children?.forEach((j) => nodes[i].add(nodes[j])))
  const root = nodes[26],
    q = new T.Quaternion(),
    v = new T.Vector3()
  function pose(value: number) {
    const time = clamp(value) * 140
    const k = Math.min(139, Math.floor(time)),
      alpha = time - k
    for (const { node, n, samples } of spec.tracks) {
      const obj = nodes[node],
        offset = k * n
      if (n === 3) obj.position.fromArray(samples, offset).lerp(v.fromArray(samples, offset + 3), alpha)
      else
        obj.quaternion
          .fromArray(samples, offset)
          .slerp(q.fromArray(samples, offset + 4), alpha)
          .normalize()
    }
  }
  return { root, pose, nodes }
}
