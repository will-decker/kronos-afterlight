import { clamp, mix, ramp } from './tour'

// Drag the actual objective. The page keeps vertical pan and pinch zoom on
// touch screens. A horizontal swipe can carry its momentum past the rim.
export function heroOrbit(stage: HTMLElement, requestDraw: () => void, pause: () => void, warm: () => void) {
  const hit = document.querySelector<HTMLElement>('#orbit-surface')!
  const control = document.querySelector<HTMLButtonElement>('#orbit-home')!
  const caption = control.querySelector('span')!
  const tau = 2 * Math.PI
  let yaw = 0,
    tilt = 0,
    want = 0,
    lift = 0,
    last = 0,
    anchor = 0,
    current = 0
  let ready = false,
    reduced = false,
    shown = false
  let drag:
    | {
        id: number
        x: number
        y: number
        px: number
        py: number
        time: number
        vx: number
        vy: number
        moved: boolean
      }
    | undefined
  let ease: { from: number; up: number; to: number; start: number; duration: number } | undefined

  function touched() {
    pause()
    warm()
    anchor = current
    ease = undefined
    requestDraw()
  }
  function nearby(angle: number) {
    return angle - tau * Math.round(angle / tau)
  }
  function settle() {
    stop()
    want = yaw = nearby(yaw)
    lift = tilt
    const distance = Math.hypot(yaw, tilt)
    if (reduced || distance < 0.003) {
      want = lift = yaw = tilt = 0
      ease = undefined
    } else {
      ease = {
        from: yaw,
        up: tilt,
        to: 0,
        start: performance.now(),
        duration: 320 + 270 * Math.min(1, distance / 2),
      }
    }
    requestDraw()
  }
  function stop() {
    const id = drag?.id
    drag = undefined
    if (id !== undefined && hit.hasPointerCapture(id)) hit.releasePointerCapture(id)
    stage.classList.remove('holding')
  }
  function step(angle: number, up = 0) {
    touched()
    want += angle
    lift = clamp(lift + up, -1.28, 1.32)
    requestDraw()
  }
  hit.onpointerenter = warm
  hit.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || drag) return
    touched()
    want = yaw
    lift = tilt
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      px: e.clientX,
      py: e.clientY,
      time: e.timeStamp,
      vx: 0,
      vy: 0,
      moved: false,
    }
    hit.setPointerCapture(e.pointerId)
    stage.classList.add('holding')
    e.stopPropagation()
  }
  hit.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    if (!drag.moved && Math.hypot(e.clientX - drag.px, e.clientY - drag.py) < 3) return
    drag.moved = true
    const dt = Math.max(7, e.timeStamp - drag.time)
    const u = (4.64 * (e.clientX - drag.x)) / Math.max(270, Math.min(945, hit.clientWidth))
    const v = (2.89 * (e.clientY - drag.y)) / Math.max(265, Math.min(805, hit.clientHeight))
    want += u
    lift = clamp(lift + v, -1.28, 1.32)
    drag.vx = mix(drag.vx, u / dt, 0.5)
    drag.vy = mix(drag.vy, v / dt, 0.5)
    drag.time = e.timeStamp
    drag.x = e.clientX
    drag.y = e.clientY
    requestDraw()
  }
  hit.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const tap = !drag.moved
    if (!tap && !reduced && e.timeStamp - drag.time < 69) {
      want += clamp(drag.vx * 62, -0.46, 0.46)
      lift = clamp(lift + drag.vy * 44, -1.28, 1.32)
    }
    stop()
    if (tap) {
      if (e.detail > 1) settle()
      else step(0.598)
    }
    requestDraw()
  }
  hit.onpointercancel = hit.onlostpointercapture = stop
  hit.ondblclick = settle
  control.onclick = () => (shown ? settle() : step(0.599))
  control.onfocus = warm
  control.onkeydown = (e) => {
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-0.27, 0],
      ArrowRight: [0.27, 0],
      ArrowDown: [0, 0.2],
      ArrowUp: [0, -0.2],
    }
    if (e.key === 'Escape' || e.key === 'Home') settle()
    else if (arrows[e.key]) step(...arrows[e.key])
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  function update(now: number, p: number, enabled: boolean, motionLimited: boolean, playing: boolean) {
    current = p
    ready = enabled && p < 0.084 && (p < 0.056 || !!drag || !!ease || shown)
    reduced = motionLimited
    const dt = clamp(now - last, 1, 52)
    last = now
    const offset = Math.abs(p - anchor)
    if (!ready) {
      if (drag) stop()
      want = lift = yaw = tilt = 0
      ease = undefined
    } else if ((playing || offset > 0.0003) && !ease && (drag || want || lift || yaw || tilt)) settle()
    if (ease) {
      const t = clamp((now - ease.start) / ease.duration)
      const f = reduced ? 1 : ramp(0, 1, t)
      want = yaw = mix(ease.from, ease.to, f)
      lift = tilt = mix(ease.up, 0, f)
      if (f >= 1) ease = undefined
    } else {
      const k = reduced ? 1 : 1 - Math.exp(-dt * (drag?.moved ? 0.038 : 0.017))
      yaw = Math.abs(want - yaw) < 0.0003 ? want : mix(yaw, want, k)
      tilt = Math.abs(lift - tilt) < 0.0003 ? lift : mix(tilt, lift, k)
      if (!drag && Math.abs(want) > tau) {
        const short = nearby(want)
        yaw += short - want
        want = short
      }
    }
    const turned = Math.hypot(nearby(yaw), tilt) > 0.00035
    if (shown !== turned) {
      shown = turned
      caption.textContent = shown ? 'Reset view' : 'Drag to orbit'
      control.setAttribute('aria-label', caption.textContent)
      stage.classList.toggle('turned', shown)
    }
    stage.classList.toggle('orbitable', ready && !playing)
    if (ease || want !== yaw || lift !== tilt) requestDraw()
    if (!turned) return
    const fade = 1 - ramp(0.056, 0.084, p)
    return { yaw: nearby(yaw) * fade, tilt: tilt * fade }
  }
  return {
    update,
    settle,
    // Inspection must start at the visible angle, even if the user just
    // released a flick. Stop the residual velocity without recentering.
    hold() {
      stop()
      ease = undefined
      want = yaw = nearby(yaw)
      lift = tilt
      return { yaw, tilt }
    },
    get active() {
      return shown || !!drag
    },
  }
}
