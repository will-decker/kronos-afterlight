import { clamp } from '../tour'
import type { Gate } from '../assets'
import type { Uniforms } from './surface'

// The native camera in film/sea.metal ends at a 35 metre standoff. Slide it
// on a short dolly around that point. Near brass and distant mountain walls
// move by different amounts because each ray really has a different origin.
type Bindings = {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (bytes: number, align: number) => number
  blood_free: (p: number, bytes: number) => void
  dolly: (p: number, length: number, f: number, x: number, y: number, gate: number) => number
  intersect: (p: number, length: number, x: number, y: number) => number
}
export async function cameraModule(bytes: ArrayBuffer) {
  const { instance } = await WebAssembly.instantiate(bytes)
  const e = instance.exports as unknown as Bindings
  e.__wasm_call_ctors?.()
  const n = 16,
    addr = e.blood_alloc(n * 4, 16) >>> 0
  if (!addr) throw Error('Could not reserve the camera uniforms')
  // Nothing else can allocate in this isolated module. Still, re-acquire
  // the view in case a future runtime grows the memory during a call.
  const view = () => new Float32Array(e.memory.buffer, addr, n)
  return {
    compose(u: Uniforms, f: number, x: number, y: number, tall: boolean) {
      if (!e.dolly(addr, n, f, x, y, +tall)) throw Error('Camera rejected the pose')
      u.set(view().subarray(0, 8))
    },
    hit(u: Uniforms, x: number, y: number) {
      view().set(u.subarray(0, 11))
      if (e.intersect(addr, n, x, y)) return Array.from(view().subarray(11, 13))
    },
    dispose() {
      e.blood_free(addr, n * 4)
    },
  }
}
export type CameraModule = Awaited<ReturnType<typeof cameraModule>>

export function look(
  data: Uniforms,
  gate: Gate,
  frame: number,
  horizontal: number,
  elevation: number,
  width: number,
  height: number,
  seconds: number,
  samples: number,
  rig?: CameraModule,
) {
  const portrait = gate === 'tall'
  const aspect = portrait ? 8 / 15 : 1.6,
    cover = width / height / aspect
  data.set(
    [
      aspect,
      Math.min(cover, 1),
      Math.min(1, 1 / cover),
      portrait ? 720 : 1600,
      width,
      height,
      seconds,
      samples,
    ],
    8,
  )
  if (rig) return rig.compose(data, frame, horizontal, elevation, portrait)
  const v = 1 - clamp((frame / 60 - 11.18) / 8.12)
  const c = 1 - Math.pow(v, 2.2)
  const dx = (portrait ? 1.02 : 1.82) * horizontal
  const dy = (portrait ? 0.284 : 0.354) * elevation
  const x = -7.5 * Math.pow(v, 2.12) + dx
  const y = 1.43 + 4.1 * Math.pow(v, 2.85) + dy
  const z = 73 - 38 * c
  const fx = 0.68 - 1.73 * v + 0.68 * dx - x
  const fy = 4.93 + 0.14 * v + 0.59 * dy - y
  const n = Math.hypot(fx, fy, z)
  const focal = (0.51 + 0.105 * c) * (portrait ? 2.18 : 1.23)
  data.set([x, y, z, c, fx / n, fy / n, -z / n, focal])
}

// Invert the camera projection at y=0. The disturbance is anchored to the
// point hit by the visitor, so moving the camera won't drag the water with it.
export function waterHit(data: Uniforms, x: number, y: number, rig?: CameraModule) {
  if (rig) return rig.hit(data, x, y)
  const [ex, ey, ez, , fx, fy, fz, focal, aspect, sx, sy] = data
  const ux = (x - 0.5) * sx,
    uy = ((y - 0.5) * sy) / aspect
  const horizontal = Math.hypot(fx, fz)
  const rx = -fz / horizontal,
    rz = fx / horizontal
  const dx = fx * focal + rx * ux + rz * fy * uy
  const dy = fy * focal - horizontal * uy
  const dz = fz * focal + rz * ux - rx * fy * uy
  if (dy >= 0) return
  const t = -ey / dy
  if (t > 90) return
  return [ex + t * dx, ez + t * dz]
}
