import { mix, clamp, ramp } from './tour'
import { media } from './assets'
import type { createStage } from './stage'
import type { OrbitView } from './finder'

type Scene = Awaited<ReturnType<typeof createStage>>
export function examine(
  stage: HTMLElement,
  requestDraw: () => void,
  pause: () => void,
  getScene: () => Scene | undefined,
  catchSound: () => void,
  holdLens: () => OrbitView | undefined,
  waitForStage: () => Promise<void>,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#bench')!
  let session = 0
  let opener: HTMLButtonElement | undefined
  const still = dialog.querySelector<HTMLImageElement>('#still-lens')!
  function showStill() {
    const name = media((matchMedia('(orientation: portrait)').matches ? 'tall' : 'wide') + '-stand.webp')
    if (still.getAttribute('src') !== name) still.src = name
    still.hidden = false
  }
  function toStill(photographic = false) {
    dialog.classList.remove('loaded')
    showStill()
    status.textContent = photographic
      ? 'Still view · Seven optical elements'
      : 'Still view · Close and reopen to retry 3D'
    dialog.setAttribute('aria-describedby', 'loading')
    status.hidden = false
  }
  const slider = dialog.querySelector<HTMLInputElement>('#assembly')!
  const status = dialog.querySelector<HTMLElement>('#loading')!
  const angle = dialog.querySelector<HTMLButtonElement>('#angle')!
  const reset = dialog.querySelector<HTMLButtonElement>('#home-angle')!
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let opening = 0,
    wanted = 0,
    yaw = 0,
    tilt = 0,
    azimuth = 0,
    pitch = 0,
    mark = -1,
    previous = 0
  let drag: { id: number; x: number; y: number } | undefined
  let glide: { from: number; to: number; start: number; duration: number } | undefined
  let from: OrbitView | undefined,
    entered = 0,
    transition = 1
  let leaving:
    { start: number; collapse: number; opening: number; blend: number; duration: number } | undefined
  function interrupt() {
    if (!leaving) return
    leaving = undefined
    from = undefined
    stage.classList.remove('returning')
    stage.style.removeProperty('--caption')
    requestDraw()
  }
  function resize() {
    // Changing camera gates releases the old exposure. The stand itself
    // still resizes freely around the visitor's pose.
    interrupt()
    from = undefined
    if (dialog.open && !still.hidden) showStill()
  }
  // The dialog closes immediately. A new gesture can take over the page
  // on the very first frame of the return to the hero.
  for (const event of ['pointerdown', 'wheel', 'keydown', 'touchstart']) {
    addEventListener(event, interrupt, { capture: true, passive: true })
  }
  const animate = (to: number, duration = 1680) => {
    if (motion.matches) {
      glide = undefined
      opening = wanted = to
    } else glide = { from: opening, to, start: performance.now(), duration }
    requestDraw()
  }
  function draw(scene: Scene, now: number) {
    if (leaving) {
      const elapsed = now - leaving.start
      const progress = clamp((elapsed - leaving.collapse) / leaving.duration)
      if (!from || motion.matches || progress >= 1) {
        interrupt()
        return false
      }
      const k = leaving.blend * (1 - ramp(0, 1, progress))
      const closed = ramp(0, Math.max(1, leaving.collapse + 85), elapsed)
      const amount = leaving.opening * (1 - closed)
      stage.style.setProperty('--caption', String(ramp(0.22, 0.94, progress)))
      try {
        scene.inspect({ opening: amount, yaw, tilt, from, transition: k })
      } catch {
        interrupt()
        return false
      }
      requestDraw()
      return true
    }
    if (!dialog.open || !dialog.classList.contains('loaded')) return false
    const blend = motion.matches ? 1 : 1 - Math.exp(-clamp((now - previous) / 1000, 0.001, 0.066) * 18)
    previous = now
    if (glide) {
      const t = clamp((now - glide.start) / glide.duration)
      wanted = opening = mix(glide.from, glide.to, ramp(0, 1, t))
      if (t >= 1) glide = undefined
    }
    const smooth = (a: number, b: number) => (Math.abs(a - b) < 0.0004 ? b : mix(a, b, blend))
    opening = smooth(opening, wanted)
    yaw = smooth(yaw, azimuth)
    tilt = smooth(tilt, pitch)
    if (glide || document.activeElement !== slider) slider.value = String(Math.round(opening * 1000))
    slider.setAttribute('aria-valuetext', Math.round(opening * 100) + ' percent separated')
    const key = Math.round(opening * 9)
    if (mark !== key && mark >= 0) catchSound()
    mark = key
    transition = from && !motion.matches ? ramp(0, 610 + 82 * Math.abs(from.yaw), now - entered) : 1
    try {
      scene.inspect({ opening, yaw, tilt, from, transition })
    } catch {
      toStill()
      return false
    }
    if (transition < 1 || glide || yaw !== azimuth || tilt !== pitch || opening !== wanted) requestDraw()
    return true
  }
  async function open() {
    if (dialog.open) return
    interrupt()
    pause()
    document.querySelector<HTMLDialogElement>('#menu')?.close()
    dialog.classList.remove('loaded')
    // Closing the index restores its own opener. Remember that button
    // before the full-bleed inspector hides the film's controls.
    opener = document.activeElement instanceof HTMLButtonElement ? document.activeElement : undefined
    stage.classList.add('examining')
    const stamp = ++session
    still.hidden = true
    status.hidden = false
    status.textContent = 'Preparing the lens…'
    dialog.setAttribute('aria-describedby', 'loading')
    dialog.showModal()
    const slow = window.setTimeout(() => {
      if (stamp === session && dialog.open) showStill()
    }, 300)
    try {
      // A tap on the HTML controls can beat the first WebGL import. Wait
      // for that attempt and recheck the dialog before taking over the screen.
      if (!getScene()) await waitForStage()
      if (stamp !== session || !dialog.open) return
      const scene = getScene()
      if (!scene) return toStill(true)
      await scene.prepareBench()
      if (stamp !== session || !dialog.open) return
      opening = wanted = yaw = tilt = azimuth = pitch = 0
      mark = -1
      from = !motion.matches ? holdLens() : undefined
      entered = performance.now()
      transition = from ? 0 : 1
      slider.value = '0'
      still.hidden = true
      status.hidden = true
      dialog.setAttribute('aria-describedby', 'instructions')
      dialog.classList.add('loaded')
      animate(1, 2740)
    } catch {
      if (stamp === session && dialog.open) toStill()
    } finally {
      clearTimeout(slow)
    }
  }
  document.querySelectorAll<HTMLButtonElement>('.inspect').forEach((b) => (b.onclick = open))
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    session++
    still.hidden = true
    stage.classList.remove('examining')
    const restore = opener
    opener = undefined
    if (restore) {
      // The active element may still be inside the closed top layer until
      // the browser has updated visibility. Do not steal a subsequent click.
      requestAnimationFrame(() => {
        if (!dialog.open && (document.activeElement === document.body || dialog.contains(document.activeElement)))
          restore.focus({ preventScroll: true })
      })
    }
    if (from && !motion.matches && dialog.classList.contains('loaded') && getScene()) {
      if (transition >= 1) from = { ...from }
      const collapse = Math.min(345, opening * 425)
      leaving = {
        start: performance.now(),
        collapse,
        opening,
        blend: transition,
        duration: Math.max(110, (445 + 45 * Math.abs(from.yaw)) * Math.sqrt(transition)),
      }
      stage.style.setProperty('--caption', '0')
      stage.classList.add('returning')
    } else from = undefined
    drag = glide = undefined
    requestDraw()
  })
  function suspend() {
    if (glide) slider.value = String(Math.round(opening * 1000))
    glide = undefined
  }
  slider.onpointerdown = suspend
  slider.oninput = () => {
    glide = undefined
    wanted = +slider.value / 1000
    requestDraw()
  }
  dialog.querySelector<HTMLButtonElement>('#assemble')!.onclick = () => animate(0)
  dialog.querySelector<HTMLButtonElement>('#separate')!.onclick = () => animate(1)
  angle.onclick = () => {
    azimuth += Math.PI / 3
    requestDraw()
  }
  reset.onclick = () => {
    azimuth = pitch = 0
    yaw -= Math.round(yaw / (2 * Math.PI)) * Math.PI * 2
    requestDraw()
  }
  dialog.onpointerdown = (e) => {
    if (
      !dialog.classList.contains('loaded') ||
      (e.target as HTMLElement).closest('input,button') ||
      !e.isPrimary ||
      e.button !== 0
    )
      return
    suspend()
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    dialog.setPointerCapture(e.pointerId)
  }
  dialog.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return
    azimuth += ((e.clientX - drag.x) / Math.min(innerWidth, 850)) * 4.2
    pitch = clamp(pitch + ((e.clientY - drag.y) / Math.min(innerHeight, 820)) * 3, -1.35, 1.42)
    drag.x = e.clientX
    drag.y = e.clientY
    requestDraw()
  }
  dialog.onlostpointercapture = () => {
    drag = undefined
  }
  dialog.onkeydown = (e) => {
    if (!dialog.classList.contains('loaded') || e.target === slider || !e.key.startsWith('Arrow')) return
    e.preventDefault()
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      pitch = clamp(pitch + (e.key === 'ArrowUp' ? -0.24 : 0.24), -1.35, 1.42)
    else azimuth += e.key === 'ArrowLeft' ? -0.28 : 0.28
    requestDraw()
  }
  function fallback() {
    interrupt()
    session++
    from = glide = drag = undefined
    if (dialog.open) toStill(true)
  }
  return { draw, dialog, resize, fallback, open }
}
