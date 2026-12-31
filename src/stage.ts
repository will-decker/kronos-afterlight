import { type Pose, opticalBench } from './bench'
import type { makeCamera } from './camera'
import { flags, type Exposure } from './assets'
import { landscape } from './landscape'
import * as T from 'three'

export type Shot = {
  p: number
  water?: number
  f: number
  travel: number
  spin: number
  tilt: number
  rays: boolean
  orbit?: { yaw: number; tilt: number }
  width: number
  pointer: { x: number; y: number; power: number }
  frame?: Exposure
}
export function createStage(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.localClippingEnabled = true

  const optics = landscape()
  const eye = new T.Camera()
  const report = flags.has('stats')
  let width = 0,
    height = 0
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      width = w
      height = h
      renderer.setPixelRatio(Math.min(devicePixelRatio, w < h ? 1.6 : 1.5, Math.sqrt(3200000 / (w * h))))
      renderer.setSize(w, h, false)
    }
    return { w, h }
  }
  let bench: Awaited<ReturnType<typeof opticalBench>> | undefined
  let loading: Promise<void> | undefined
  function prepareBench() {
    return (loading ??= opticalBench(renderer, optics)
      .then((model) => {
        bench = model
      })
      .catch((e) => {
        loading = undefined
        throw e
      }))
  }
  function inspect(pose: Pose) {
    if (!bench || !resize()) throw Error('The inspection stage is unavailable')
    const stats = bench.view(pose)
    if (report) {
      canvas.dataset.info = JSON.stringify(stats)
      canvas.dataset.transition = String(pose.transition ?? 1)
    }
  }

  let live: Awaited<ReturnType<typeof makeCamera>> | undefined
  let preparing: Promise<void> | undefined
  function prepareCamera() {
    return (preparing ??= import('./camera').then(async (module) => {
      live = await module.makeCamera(renderer, optics)
    }))
  }
  function draw(shot: Shot) {
    const dims = resize()
    if (!dims) return
    const { p, frame, pointer, width: fanWidth } = shot
    if (frame && p < 0.48) optics.present(frame, canvas, fanWidth, pointer)
    optics.uniforms.visibleLake.value = shot.water ?? 0
    let warming = false
    if (p === 0 && bench && shot.orbit && frame?.tracks?.orbit && frame.frame < 246) {
      const count = bench.view({ opening: 0, ...shot.orbit }, frame)
      if (report) canvas.dataset.info = JSON.stringify(count)
      return false
    }
    if (p <= 0 || !live) {
      if (live) warming = live.prime()
      renderer.render(optics.plate, eye)
    } else live.render(shot, dims.w, dims.h)
    if (report) canvas.dataset.info = JSON.stringify(renderer.info.render)
    return warming
  }
  return {
    draw,
    prepareBench,
    inspect,
    prepareCamera,
    get cameraReady() {
      return !!live
    },
    get orbitReady() {
      return !!bench
    },
    setProjection: optics.setProjection,
    updateProjection: optics.updateProjection,
    stats: renderer.info,
  }
}
