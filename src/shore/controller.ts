import { conserve, flags, media, photo, type Gate } from '../assets'
import { clamp, mix, ramp } from '../tour'
import { look, waterHit, cameraModule, type CameraModule } from './camera'
import { budget } from './quality'
import type { Backend, Surface } from './surface'

export type Inspection = { pass: 0 | 1 | 2 | 3; samples: number }

type State = {
  frame: number
  gate: Gate
  now: number
  local: number
  reduced: boolean
  auto: boolean
  blocked: boolean
}

export function makeShore(
  stage: HTMLElement,
  wake: () => void,
  pauseTour: () => void,
  study?: Inspection,
  onDrop?: (x: number, y: number) => void,
) {
  const scene = stage.querySelector<HTMLElement>('#scene')!
  const tide = stage.querySelector<HTMLButtonElement>('#tide')!
  const ripple = stage.querySelector<HTMLButtonElement>('#ripple')!
  const report = flags.has('stats')
  const pref = flags.get('water')
  const off = conserve() || pref === 'film'
  const quality = budget()
  const u = new Float32Array(32)
  let previousPass = 0,
    resume = false
  let engine: Surface | undefined, rig: CameraModule | undefined
  let plate: Promise<HTMLImageElement> | undefined
  let dead = false,
    loading = false,
    failed = false,
    tryGL = pref === 'webgl',
    attempt = 0
  let prev = 0,
    entered = 0,
    visibility = 0,
    clock = 0,
    open = false,
    paused = false,
    allowed = false
  let x = 0,
    y = 0,
    toX = 0,
    toY = 0,
    goal = 0,
    touch = 0,
    taps = 0,
    lastDrop = 0
  let reduced = false,
    auto = false,
    seenFrame = 0,
    gate: Gate = 'wide'
  let pointer: number | undefined
  const canMove = () => !paused && (!reduced || allowed)
  function controls() {
    const enabled = !off && !dead && !failed && !auto && (!!engine || reduced)
    stage.classList.toggle('has-water', enabled)
    const frozen = !canMove()
    const name = frozen ? 'Play water' : 'Pause water'
    if (tide.getAttribute('aria-label') !== name) {
      tide.title = name
      tide.setAttribute('aria-label', name)
      tide.classList.toggle('frozen', frozen)
    }
    ripple.disabled = !engine || frozen
    ripple.hidden = !engine
  }
  async function loadRig() {
    if (!window.WebAssembly || flags.has('js-camera')) return
    try {
      const response = await fetch(media('shore.wasm'))
      if (!response.ok) throw Error('Camera not found')
      const ready = await cameraModule(await response.arrayBuffer())
      if (dead) ready.dispose()
      else {
        rig = ready
        // A slow Wasm response can arrive after a paused study has drawn.
        if (engine) wake()
      }
    } catch {
      /* Blocked WebAssembly uses the same camera path in TypeScript. */
    }
  }
  function layer(value: number, local: number) {
    if (value !== visibility) {
      visibility = value
      if (engine) engine.canvas.hidden = !value
    }
    const alpha = local === 0 ? 1 - value : 1
    if (scene.style.getPropertyValue('--film') !== String(alpha))
      scene.style.setProperty('--film', String(alpha))
  }
  function release() {
    const previous = engine
    engine = undefined
    previous?.canvas.remove()
    previous?.dispose()
    visibility = 0
    entered = prev = 0
    scene.style.removeProperty('--film')
  }
  function fail(name: Backend, id: number, cause?: unknown) {
    if (id !== attempt || dead) return
    attempt++
    if (cause && report) console.warn(name + ' lake unavailable', cause)
    release()
    loading = false
    tryGL = true
    failed = name === 'webgl'
    controls()
    if (failed) document.body.dataset.water = 'film'
    else prepare()
    wake()
  }
  async function prepare(replace?: Backend) {
    if (off || dead || failed || (engine && !replace) || loading) return
    if (replace) tryGL = replace === 'webgl'
    const id = ++attempt
    const name: Backend = tryGL || !navigator.gpu ? 'webgl' : 'webgpu'
    loading = true
    if (!plate) {
      plate = photo(media('valley.webp'))
      void loadRig()
    }
    const lost = () => fail(name, id)
    try {
      const shader =
        name === 'webgpu' ? import('./gpu').then((m) => m.webgpu) : import('./gl').then((m) => m.webgl)
      const [init, img] = await Promise.all([shader, plate])
      if (dead || attempt !== id) return
      const surface = await init(img, lost)
      if (dead || attempt !== id) {
        surface.dispose()
        return
      }
      loading = false
      if (engine) release()
      quality.reset()
      engine = surface
      const canvas = surface.canvas
      canvas.hidden = true
      canvas.setAttribute('aria-hidden', 'true')
      canvas.id = 'waterline'
      scene.after(canvas)
      document.body.dataset.water = surface.name
      controls()
      wake()
    } catch (error) {
      fail(name, id, error)
    }
  }
  function update(state: State) {
    const { now, frame, local, blocked } = state
    if (state.reduced !== reduced) {
      reduced = state.reduced
      allowed = false
      paused = false
      controls()
    }
    if (state.auto !== auto) {
      auto = state.auto
      controls()
    }
    if (off || dead || failed) return 0
    const compare = study?.pass === 3
    if (study && previousPass !== study.pass) {
      if (compare) {
        resume = !paused
        paused = true
        clock = goal = x = y = toX = toY = 0
        u.fill(0, 16)
      } else if (previousPass === 3) paused = !resume
      controls()
      previousPass = study.pass
      prev = 0
    }
    // A scrubbed film owns the approach. Hand over only once the second
    // space is fully exposed. The directed tour keeps its authored cadence.
    const active = (!!study || !reduced || allowed) && !auto
    if (active && frame > 535 && local < 0.16 && !blocked && !engine) void prepare()
    if (!engine) return 0
    const amount = ramp(828, 912, frame) * (1 - ramp(0.004, 0.052, local))
    if (!amount || (!active && !visibility)) {
      if (open) {
        open = false
        layer(0, 0)
        prev = entered = clock = 0
        toX = toY = x = y = goal = 0
        pointer = undefined
        u.fill(0, 16)
        quality.reset()
      }
      return 0
    }
    if (blocked) {
      prev = 0
      return visibility
    }
    const delta = prev ? Math.max(0, now - prev) : 0
    const dt = clamp(delta * 0.001, 0, 0.06)
    prev = now
    if (!open) {
      open = true
      entered = now
    }
    const blend = active ? (reduced ? 1 : ramp(0, 340, now - entered)) : Math.max(0, visibility - dt * 4.8)
    const weight = Math.min(amount, blend)
    layer(weight, local)
    if (weight <= 0) {
      if (active) wake()
      else open = false
      return 0
    }
    const running = canMove()
    if (running) {
      const follow = 1 - Math.exp(-dt * 5.6)
      // The clock advances in real seconds once the dolly stops. During a
      // fast scroll keep the change in time close to the authored approach.
      if (Math.abs(frame - seenFrame) <= 1) clock += dt * 1.42
      const held = pointer !== undefined || now - touch < 1750
      if (!held) goal *= Math.exp(-dt * 1.22)
      x = mix(x, toX * goal, follow)
      y = mix(y, toY * goal, follow)
      for (let k = 16; k < 28; k += 4)
        if (u[k + 3]) {
          u[k + 2] += dt
          if (u[k + 2] > 3.8) u[k + 3] = 0
        }
      if (!study?.samples && !auto && weight === 1 && local === 0 && delta > 0)
        quality.tick(delta, engine.cost)
      wake()
    } else if ((!reduced && blend < 1) || !active) wake()
    gate = state.gate
    seenFrame = frame
    const canvas = engine.canvas
    const [w, h, samples] = quality.size(stage.clientWidth || 1, stage.clientHeight || 1, study?.samples ?? 0)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const sway = compare ? 0 : (1 - goal) * 0.118
    const lateral = (x + sway * Math.sin(clock * 0.27)) * weight
    const rise = (y + 0.78 * sway * Math.sin(clock * 0.664)) * weight
    u[28] = compare ? 0 : (study?.pass ?? 0)
    look(u, gate, frame, lateral, rise, w, h, frame / 60 + clock, samples, rig)
    try {
      engine.draw(u)
    } catch (error) {
      fail(engine.name, attempt, error)
      return 0
    }
    if (report) {
      canvas.dataset.samples = String(samples)
      canvas.dataset.time = String(u[14])
      canvas.dataset.taps = String(taps)
      canvas.dataset.eye = [u[0], u[1], u[2]].join(',')
      canvas.dataset.blend = String(weight)
      canvas.dataset.driver = rig ? 'blood' : 'js'
      canvas.dataset.ms = String(engine.cost ?? '')
      canvas.dataset.rate = String(quality.fps)
    }
    return weight
  }

  function move(a: number, b: number) {
    if (!canMove() || auto || !visibility || study?.pass === 3) return
    touch = performance.now()
    goal = 1
    toX = clamp(2 * a - 1, -1, 1)
    toY = clamp(1 - 2 * b, -1, 1)
    wake()
  }
  function drop(a: number, b: number) {
    if (!engine || !canMove() || auto || visibility < 0.38) return
    const point = waterHit(u, a, b, rig)
    if (!point) return
    const distance = Math.hypot(u[0] - point[0], u[2] - point[1])
    const speed = clamp(distance * 0.153, 0.84, 2.22)
    u.set([point[0], point[1], 0, speed], 16 + 4 * (taps % 3))
    taps++
    onDrop?.(a, b)
    lastDrop = performance.now()
    wake()
  }
  function coordinates(e: PointerEvent): [number, number] {
    const rect = stage.getBoundingClientRect()
    return [(e.clientX - rect.x) / rect.width, (e.clientY - rect.y) / rect.height]
  }
  function overControl(e: PointerEvent) {
    return (e.target as Element).closest('button,input,label,dialog,a,select')
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!visibility || auto || e.button !== 0 || !e.isPrimary || overControl(e) || !canMove()) return
    const [a, b] = coordinates(e)
    pointer = e.pointerId
    stage.setPointerCapture(e.pointerId)
    move(a, b)
    drop(a, b)
  })
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (!visibility || auto || !e.isPrimary || !canMove()) return
      const held = pointer === e.pointerId
      if (!held && (e.pointerType !== 'mouse' || overControl(e))) return
      const [a, b] = coordinates(e)
      move(a, b)
      if (held && performance.now() - lastDrop > 320) drop(a, b)
    },
    { passive: true },
  )
  stage.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === pointer) pointer = undefined
  })
  stage.addEventListener('pointerleave', () => {
    if (pointer === undefined) goal = 0
  })
  tide.onclick = () => {
    pauseTour()
    paused = canMove()
    allowed = true
    if (!paused) void prepare()
    controls()
    prev = 0
    wake()
  }
  ripple.onclick = () => {
    const pos = [
      [0.57, 0.768],
      [0.439, 0.811],
      [0.69, 0.72],
      [0.505, 0.747],
    ][taps % 4]
    drop(pos[0], pos[1])
  }
  ripple.addEventListener('keydown', (e) => {
    const dir = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key)
    if (dir < 0) return
    e.preventDefault()
    move([0, 1, 0.5, 0.5][dir], [0.5, 0.5, 0, 1][dir])
  })
  function snap() {
    if (!engine || visibility < 0.54) return
    // Re-expose the centre 6×7 crop at print resolution, even on a small
    // phone. Preserve the instantaneous wind, camera and all three drops.
    // Copy before returning to the browser, then restore the display pass.
    const { canvas } = engine
    const { width, height } = canvas
    const print = document.createElement('canvas')
    print.width = gate === 'tall' ? 1200 : 1400
    print.height = gate === 'tall' ? 1400 : 1200
    const ctx = print.getContext('2d', { alpha: false })
    if (!ctx) return
    const shot = u.slice()
    const scale = Math.min(width / print.width, height / print.height)
    shot[9] *= (print.width * scale) / width
    shot[10] *= (print.height * scale) / height
    shot[12] = print.width
    shot[13] = print.height
    shot[15] = 8
    try {
      canvas.width = print.width
      canvas.height = print.height
      engine.draw(shot)
      ctx.drawImage(canvas, 0, 0)
      return { canvas: print, frame: seenFrame }
    } catch {
      return
    } finally {
      canvas.width = width
      canvas.height = height
      prev = 0
      try {
        engine.draw(u)
      } catch (error) {
        fail(engine.name, attempt, error)
      }
    }
  }
  function dispose() {
    dead = true
    attempt++
    release()
    rig?.dispose()
    rig = undefined
    plate = undefined
    controls()
  }
  return {
    update,
    snap,
    dispose,
    get moving() {
      return canMove() && !!visibility
    },
    get covering() {
      return !failed && (loading || !!engine)
    },
    get status() {
      return {
        backend: engine?.name,
        playing: canMove(),
        cost: engine?.cost,
        camera: rig ? 'Blood · Wasm' : 'JavaScript',
        width: u[12],
        height: u[13],
        samples: u[15],
        loading,
        unavailable: failed || off,
      }
    },
    switchBackend(name: Backend) {
      return prepare(name)
    },
  }
}
