import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Only rigid pieces sharing a parent space and material can be combined.
// Keep transparent glass separate to preserve its depth order.
export function batch(root: T.Object3D, recursive = false) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const sets = new Map<string, T.Mesh[]>()
  const collect = (m: T.Object3D) => {
    if (
      !(m instanceof T.Mesh) ||
      m.children.length ||
      m.material.transparent ||
      Array.isArray(m.material) ||
      !m.visible
    )
      return
    const key =
      m.material.uuid + '-' + Object.keys(m.geometry.attributes).sort().join() + '-' + !!m.geometry.index
    if (!sets.has(key)) sets.set(key, [])
    sets.get(key)!.push(m)
  }
  if (recursive) root.traverseVisible(collect)
  else root.children.forEach(collect)
  sets.forEach((meshes) => {
    if (meshes.length < 2) return
    const parts = meshes.map((m) =>
      m.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, m.matrixWorld)),
    )
    const geometry = mergeGeometries(parts)
    if (!geometry) return
    const joined = new T.Mesh(geometry, meshes[0].material)
    joined.name = meshes[0].name + ' × ' + meshes.length
    meshes.forEach((m) => m.removeFromParent())
    root.add(joined)
  })
}

// An inner retaining ring. Lettering and fasteners stay in the lens's local space.
export function retainingRing(parent: T.Group, clippingPlanes: T.Plane[]) {
  const canvas = document.createElement('canvas')
  // Unroll the engraved annulus. A 4096 x 80 strip has comparable
  // angular resolution to a 2K square with no empty center.
  const width = 4096,
    height = 80
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#151210'
  ctx.fillRect(0, 0, width, height)
  function engrave(text: string, theta: number, dir = 1) {
    const step = 0.045 * dir
    let phi = theta - ((text.length - 1) * step) / 2
    ctx.fillStyle = '#bea78c'
    ctx.font = '24px Arial'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    for (const glyph of text) {
      ctx.save()
      ctx.translate((0.5 + phi / (Math.PI * 2)) * width, height / 2)
      if (dir < 0) ctx.rotate(Math.PI)
      ctx.fillText(glyph, 0, 0)
      ctx.restore()
      phi += step
    }
  }
  engrave('K R O N O S', -1.03)
  engrave('1:4   90mm', -2.13, -1)
  engrave('N º   0 0 0 4 2 7', 1.85, -1)
  const data = ctx.getImageData(0, 0, width, height)
  let seed = 334
  for (let i = 0; i < data.data.length; i += 4) {
    seed = (1664525 * seed + 1013904223) >>> 0
    const v = (seed >>> 27) - 16
    for (let k = 0; k < 3; k++) data.data[i + k] += v
  }
  ctx.putImageData(data, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const band = new T.RingGeometry(19.1, 21.35, 192, 1, -Math.PI / 2)
  const uv = band.getAttribute('uv')
  for (let i = 0; i < 193; i++) {
    uv.setXY(i, 1 - i / 192, 0)
    uv.setXY(i + 193, 1 - i / 192, 1)
  }
  const face = new T.Mesh(band, new T.MeshBasicMaterial({ map, toneMapped: false, clippingPlanes }))
  face.position.z = 33.63
  parent.add(face)
  const bronze = new T.MeshStandardMaterial({
    color: 0xd29358,
    metalness: 0.91,
    roughness: 0.27,
    clippingPlanes,
  })
  for (const radius of [19.08, 21.32]) {
    const trim = new T.Mesh(new T.TorusGeometry(radius, 0.068, 8, 192), bronze)
    trim.position.z = 33.63
    parent.add(trim)
  }
  const slot = new T.MeshBasicMaterial({ color: 0x110b07, clippingPlanes })
  for (let i = 0; i < 4; i++) {
    const a = -0.045 + (i * Math.PI) / 2
    const head = new T.Mesh(new T.SphereGeometry(0.42, 24, 14), bronze)
    head.scale.z = 0.37
    head.position.set(Math.cos(a) * 20.25, Math.sin(a) * 20.25, 33.6)
    const groove = new T.Mesh(new T.BoxGeometry(0.77, 0.074, 0.03), slot)
    groove.position.copy(head.position)
    groove.position.z += 0.14
    groove.rotation.z = 0.56 + i
    parent.add(head, groove)
  }
}
