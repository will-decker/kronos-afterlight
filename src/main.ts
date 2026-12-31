import { examine } from './examine'
import { heroOrbit } from './orbit'
import { transportAudio } from './audio'
import type { createStage } from './stage'
import {
  baseFrame,
  cameraPath,
  caption,
  chapter,
  clamp,
  destinations,
  duration,
  mix,
  names,
  ramp,
  sampleTour,
  stops,
  timeForPosition,
} from './tour'
import { loadProjection, type Projection } from './projection'
import { conserve, flags, media, type Exposure, type Gate } from './assets'
import { makeReel } from './reel'
import { photograph } from './print'
import { makeShore } from './shore/controller'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const stage = byId('stage')
const journey = byId('journey')
const canvas = byId<HTMLCanvasElement>('scene')
const menu = byId<HTMLDialogElement>('menu')
const notes = byId<HTMLDialogElement>('notes')
const print = byId<HTMLDialogElement>('print')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const chapters = [...document.querySelectorAll<HTMLElement>('.chapter')]
const timeline = byId<HTMLInputElement>('timeline')
const spread = byId<HTMLInputElement>('spread')
const aperture = byId<HTMLInputElement>('aperture')
const focus = byId<HTMLInputElement>('focus')
const sound = transportAudio()
const stats = flags.has('stats')
const length = () => Math.max(1, journey.offsetHeight - stage.offsetHeight)
const progress = () => clamp(-journey.getBoundingClientRect().top / length())
const portrait = matchMedia('(orientation: portrait)')
const gate = (): Gate => (portrait.matches ? 'tall' : 'wide')
const place = (p: number) =>
  window.scrollTo({ top: journey.getBoundingClientRect().top + scrollY + p * length(), behavior: 'instant' })
for (let i = 0; i < 65; i++) byId('ticks').append(document.createElement('i'))

let scene: Awaited<ReturnType<typeof createStage>> | undefined
let projection: Projection | undefined
let reel: ReturnType<typeof makeReel> | undefined
let shown: Exposure | undefined
// A lake deep link doesn't need the lens geometry or the camera chassis
// until someone leaves the chapter or explicitly opens the inspector.
const lakeEntry = flags.has('lake')
let parked = lakeEntry
let warming = false,
  idleCamera = false,
  waitingFor = -1
let plain = false,
  position = progress(),
  current = -1,
  last = 0,
  pending = 0
let ring: number | undefined,
  extension: number | undefined,
  lastClick = -1
let yaw = 0,
  pitch = 0,
  fan = 1,
  lastFrame = 0,
  showRays = false
let auto = false,
  tourTime = 0,
  started = 0,
  pausedAt = -1,
  primingUntil = 0
let flight: { from: number; to: number; start: number; ms: number } | undefined
const bench = examine(
  stage,
  requestDraw,
  pause,
  () => scene,
  () => sound.ratchet(1, false),
  () => {
    if (position >= 0.056 || !shown?.tracks?.orbit || shown.frame >= 160 || shown.strip) return
    return { exposure: shown, ...hero.hold() }
  },
  () => startup,
)
const pointer = { x: 0.5, y: 0.5, power: 0 },
  aim = { ...pointer }
const hero = heroOrbit(stage, requestDraw, pause, prepareOrbit)
const shore = makeShore(stage, requestDraw, pause, undefined, sound.splash)
let mounting = false,
  unavailable = false
function prepareOrbit() {
  if (!scene || scene.orbitReady || mounting || plain || unavailable) return
  mounting = true
  scene
    .prepareBench()
    .then(() => {
      document.body.dataset.orbit = 'ready'
      requestDraw()
    })
    .catch((err) => {
      console.warn('Could not prepare the interactive lens', err)
      unavailable = true
      requestDraw()
    })
    .finally(() => {
      mounting = false
    })
}

function prepareLive() {
  if (!scene || warming || plain) return
  warming = true
  scene
    .prepareCamera()
    .then(() => {
      document.body.dataset.camera = 'live'
      requestDraw()
    })
    .catch((err) => {
      console.warn('Showing the camera stills', err)
      fallback()
    })
}
function requestDraw() {
  if (!pending && !document.hidden) pending = requestAnimationFrame(draw)
}
function setRays(visible: boolean) {
  if (showRays === visible) return
  showRays = visible
  byId('rays').setAttribute('aria-pressed', String(showRays))
  byId('rays').textContent = showRays ? 'Hide light paths' : 'Show light paths'
}
function hint() {
  const end = current === names.length - 1
  byId('hint').textContent = auto
    ? 'Pause tour'
    : pausedAt >= 0
      ? 'Resume tour'
      : end
        ? 'Back to start'
        : current === 0
          ? 'Scroll to explore'
          : 'Next chapter'
  byId('play-label').textContent = pausedAt >= 0 ? 'Resume tour' : 'Play tour'
  stage.classList.toggle('paused', !auto && pausedAt >= 0)
  document.querySelector<HTMLElement>('#next .circle')!.style.transform = !auto && end ? 'rotate(180deg)' : ''
  stage.classList.toggle('touring', auto)
}
function still(id: number) {
  const path = (view: string) => media(view + '-' + id + '.webp')
  document.querySelector<HTMLSourceElement>('#poster source')!.srcset = path('tall')
  document.querySelector<HTMLImageElement>('#poster img')!.src = path('wide')
}
function select(id: number) {
  if (current !== -1 && (!auto || id > 2)) sound.ratchet(1, true)
  current = id
  chapters.forEach((section, i) => {
    section.classList.toggle('active', i === id)
  })
  byId('name').textContent = names[id]
  byId('num').textContent = String(id + 1).padStart(2, '0') + ' / ' + String(names.length).padStart(2, '0')
  document.querySelectorAll('nav button').forEach((b, i) => b.setAttribute('aria-current', String(i === id)))
  stage.dataset.chapter = String(id)
  if (!scene) still(id)
  hint()
}

function mechanics(id: number, p: number) {
  if (p < 0.115 || p > 0.49) ring = undefined
  if (p < 0.44 || p > 0.9) extension = undefined
  if (p < 0.8) yaw = pitch = 0
  const base = 2.55 * ramp(0.054, 0.34, p) + 2.45 * ramp(0.39, 0.477, p) - 4 * ramp(0.57, 0.87, p)
  const value = mix(base, ring ?? base, ramp(0.115, 0.161, p) * (1 - ramp(0.465, 0.49, p)))
  const lo = Math.min(4, Math.floor(value))
  const f = mix(stops[lo], stops[lo + 1], value - lo)
  const travel = mix(
    9 * ramp(0.53, 0.705, p) * (1 - ramp(0.79, 0.95, p)),
    extension ?? 0,
    extension === undefined ? 0 : ramp(0.44, 0.465, p) * (1 - ramp(0.815, 0.9, p)),
  )
  if (id === 1) {
    spread.value = String(Math.round(fan * 100))
    byId('spread-value').textContent = spread.value + '%'
    spread.setAttribute('aria-valuetext', spread.value + ' percent')
  }
  if (id === 3) {
    aperture.value = String(value)
    byId('stop').textContent = 'f/' + Number(f.toFixed(1))
    aperture.setAttribute('aria-valuetext', 'f/' + Number(f.toFixed(1)))
  }
  if (id === 4) {
    focus.value = String(travel)
    byId('mm').textContent = travel.toFixed(1) + ' mm'
    focus.setAttribute('aria-valuetext', travel.toFixed(1) + ' millimetres')
  }
  const click = id === 1 ? Math.round(fan * 6) : id === 4 ? Math.round(travel) : Math.round(value)
  if (click !== lastClick && lastClick !== -1 && (id >= 3 || (id === 1 && !auto))) sound.ratchet(1, false)
  lastClick = click
  return { f, travel }
}

function draw(now: number) {
  pending = 0
  if (scene && bench.draw(scene, now)) {
    sound.water(false)
    if (stats) {
      canvas.dataset.mode = 'bench'
      delete canvas.dataset.orbit
    }
    return
  }
  const reduced = motion.matches || plain
  let target = progress()
  if (auto) {
    if (primingUntil) {
      started = now
      if (reduced || reel?.cue() || now >= primingUntil) primingUntil = 0
    }
    tourTime = clamp((now - started) / 1000, 0, duration)
    const cut = sampleTour(tourTime)
    target = cut.position
    place(target)
    if (!reduced && scene) {
      fan = cut.width
      ring = cut.open > 0 ? 2.514 * (1 - cut.open) : undefined
      extension = cut.rack > 0 ? 6.18 - 5.94 * cut.rack : undefined
      yaw = 0.56 * cut.orbit
      pitch = 0.06 * cut.orbit
      setRays(cut.rays)
    }
    sound.sync(cut.film, !primingUntil && !cut.freeze && cut.film < 19)
  } else if (flight) {
    const t = clamp((now - flight.start) / flight.ms)
    target = mix(flight.from, flight.to, ramp(0, 1, t))
    place(target)
    if (t === 1) flight = undefined
  } else if (pausedAt >= 0 && Math.abs(pausedAt - target) > 0.001) {
    pausedAt = -1
    hint()
  }
  const dt = clamp((now - last) / 1000, 0.001, 0.064)
  last = now
  const moving = Math.abs(target - position) > 0.000095
  position = reduced || !moving || auto || flight ? target : mix(position, target, 1 - Math.exp(-dt * 14))
  const id = chapter(position),
    p = reduced ? destinations[id] : position
  const local = cameraPath(p)
  if (id !== current) select(id)
  const { opacity, offset } = caption(p, id)
  const captionBox = chapters[id]
  const inert = opacity < 0.28
  if (captionBox.inert !== inert || captionBox.getAttribute('aria-hidden') !== String(inert)) {
    chapters.forEach((section, i) => {
      section.inert = i !== id || inert
      section.setAttribute('aria-hidden', String(section.inert))
    })
  }
  captionBox.style.opacity = String(opacity)
  captionBox.style.transform = 'translateY(' + (-50 + offset) + '%)'
  stage.style.setProperty('--progress', position * 100 + '%')
  stage.style.setProperty('--beam-shade', String(ramp(0.08, 0.15, p) * (1 - ramp(0.34, 0.405, p))))
  stage.style.setProperty(
    '--shade',
    String(0.92 * (ramp(0.366, 0.403, p) - ramp(0.499, 0.534, p)) + 0.94 * ramp(0.554, 0.605, p)),
  )
  stage.style.setProperty('--dark', String(0.61 + 0.34 * ramp(0.537, 0.64, p)))
  timeline.value = String(Math.round(position * 10000))
  timeline.setAttribute('aria-valuetext', names[id] + ', ' + Math.round(position * 100) + ' percent')
  if (p < 0.186 || p > 0.308) fan = 1
  const { f, travel } = mechanics(id, local)
  const wanted = baseFrame(p)
  const covered = menu.open || print.open || notes.open || bench.dialog.open || document.hidden
  const water = scene
    ? shore.update({
        now,
        frame: wanted,
        local,
        reduced,
        auto,
        gate: gate(),
        blocked: covered,
      })
    : 0
  sound.water(!covered && !auto && shore.moving && water > 0.79)
  if (scene && reel && local < 0.48) {
    // Avoid requesting the full last roll on a direct visit to the lake.
    const direct = shore.covering && !auto && wanted > 969 && flags.has('lake')
    shown = reel.show(wanted, reduced || water === 1 || direct, auto && !primingUntil) ?? shown
    if (lastFrame !== wanted && !auto && !reduced) {
      if (
        reel.tracks?.strikes.some((t) => Math.min(lastFrame, wanted) < t && Math.max(lastFrame, wanted) >= t)
      )
        sound.ratchet(1, false)
      sound.scrub(wanted / 60)
    }
  } else if (reel && local >= 0.48) {
    // A direct jump to the chassis can skip the last-exposure release.
    reel.sleep()
    shown = undefined
  }
  lastFrame = wanted
  if (scene?.orbitReady && unavailable) {
    unavailable = false
    document.body.dataset.orbit = 'ready'
  }
  // Do not discard a hand-set angle between the two orientation requests.
  const reframing = hero.active && (!shown || !!reel?.loadingTracks)
  const orbit = hero.update(
    now,
    p,
    !!(scene && !unavailable && (shown?.tracks?.orbit || reframing)),
    motion.matches,
    auto || !!flight,
  )
  sound.turn(orbit)
  const factor = 1 - Math.exp(-dt * 10)
  pointer.x = mix(pointer.x, aim.x, factor)
  pointer.y = mix(pointer.y, aim.y, factor)
  pointer.power = mix(pointer.power, reduced || auto ? 0 : aim.power, factor)
  if (pointer.power < 0.00025) pointer.power = 0
  if (orbit) pointer.power = aim.power = 0
  if (local > 0) projection?.seek(local)
  // Give the opening interaction exclusive use of the GPU. Camera
  // assembly can wait until the lens is at rest or the visitor moves on.
  if (parked && (auto || flight || Math.abs(position - destinations[2]) > 0.002)) parked = false
  if (lakeEntry && p < 0.16 && !conserve() && !bench.dialog.open) prepareOrbit()
  if (
    scene &&
    !parked &&
    !scene.cameraReady &&
    (p > 0.072 || (idleCamera && !hero.active && !bench.dialog.open))
  )
    prepareLive()
  const stalled = !!scene && !scene.cameraReady && local > 0.03
  if (stalled && id !== waitingFor) {
    still(id)
    waitingFor = id
  }
  document.body.classList.toggle('waiting', stalled)
  if (scene && !stalled && !(reframing && orbit) && (shown || local >= 0.48)) {
    const more =
      (water < 1 || local > 0) &&
      scene.draw({
        p: local,
        water,
        f,
        travel,
        orbit,
        spin: yaw * ramp(0.8, 0.858, local),
        tilt: pitch * ramp(0.8, 0.858, local),
        rays: showRays,
        frame: shown,
        pointer,
        width: fan,
      })
    if (more) requestDraw()
    document.body.classList.add('ready')
  }
  if (stats) {
    canvas.dataset.p = String(position)
    canvas.dataset.want = String(wanted)
    canvas.dataset.frame = String(water === 1 ? wanted : shown?.frame)
    canvas.dataset.mode =
      plain || stalled
        ? 'poster'
        : local > 0
          ? 'three'
          : water === 1
            ? document.body.dataset.water!
            : orbit && scene?.orbitReady
              ? 'orbit'
              : (shown?.mode ?? 'poster')
    if (orbit) canvas.dataset.orbit = JSON.stringify(orbit)
    else delete canvas.dataset.orbit
    canvas.dataset.gate = reel?.gate ?? 'none'
    if (projection?.video) {
      canvas.dataset.time = String(projection.video.currentTime)
      canvas.dataset.seeking = String(projection.video.seeking)
    }
  }
  const tracking =
    !reduced &&
    !auto &&
    !orbit &&
    (wanted < 220 || (wanted >= 390 && wanted < 558)) &&
    (Math.abs(pointer.power - aim.power) > 0.001 ||
      (pointer.power > 0 && Math.abs(pointer.x - aim.x) + Math.abs(pointer.y - aim.y) > 0.001))
  if (auto && tourTime >= duration) {
    auto = false
    pausedAt = -1
    sound.stop()
    hint()
  }
  if (auto || flight || tracking || (moving && !reduced)) requestDraw()
}

function pause() {
  flight = undefined
  if (!auto) return
  auto = false
  pausedAt = position
  reel?.stop()
  sound.stop()
  hint()
  requestDraw()
}
function locate(p: number) {
  pause()
  pausedAt = -1
  hint()
  place(p)
  position = p
  requestDraw()
}
function jump(i: number) {
  menu.close()
  notes.close()
  pause()
  pausedAt = -1
  hint()
  ring = extension = undefined
  yaw = pitch = 0
  const to = destinations[i]
  if (hero.active) hero.settle()
  if (plain || motion.matches || Math.abs(position - to) < 0.002) return locate(to)
  flight = {
    from: position,
    to,
    start: performance.now(),
    ms: Math.min(2370, 420 + 2550 * Math.abs(position - to)),
  }
  requestDraw()
}
function play() {
  // The play control disappears while the tour runs. Keep pause one keystroke away.
  const keyboard = document.activeElement?.matches(':focus-visible')
  menu.close()
  flight = undefined
  if (pausedAt < 0) tourTime = timeForPosition(position)
  pausedAt = -1
  ring = extension = undefined
  yaw = pitch = 0
  if (!tourTime) setRays(false)
  if (hero.active) hero.settle()
  started = performance.now() - tourTime * 1000
  primingUntil = !tourTime && !motion.matches && !plain ? performance.now() + 680 : 0
  auto = true
  sound.unlock()
  hint()
  if (keyboard) byId('next').focus({ preventScroll: true })
  requestDraw()
}
document
  .querySelectorAll<HTMLElement>('[data-to]')
  .forEach((b) => (b.onclick = () => jump(Number(b.dataset.to))))
document
  .querySelectorAll<HTMLElement>('.close')
  .forEach((b) => (b.onclick = () => b.closest('dialog')!.close()))
byId('index').onclick = document.querySelector<HTMLButtonElement>('.count')!.onclick = () => {
  pause()
  byId('tour-label').textContent =
    pausedAt >= 0
      ? 'Resume tour'
      : position > 0.996
        ? 'Replay tour'
        : position > 0.004
          ? 'Continue tour'
          : 'Play tour'
  menu.showModal()
}
byId('study').onclick = document.querySelector<HTMLButtonElement>('.about')!.onclick = () => {
  pause()
  menu.close()
  notes.showModal()
}
for (const dialog of [notes, print, menu]) {
  dialog.addEventListener('close', requestDraw)
  dialog.addEventListener('click', (e) => {
    const bounds = dialog.getBoundingClientRect()
    if (
      e.target === dialog &&
      (e.clientX < bounds.left ||
        e.clientX > bounds.right ||
        e.clientY < bounds.top ||
        e.clientY > bounds.bottom)
    )
      dialog.close()
  })
}
byId('open-water-study').onclick = () => {
  location.search = '?lab=lake'
}
const picker = byId<HTMLInputElement>('file'),
  choose = byId<HTMLButtonElement>('choose')
const restore = byId<HTMLButtonElement>('restore'),
  status = byId('upload-status')
const defaultStatus = status.textContent
function clearProjection() {
  scene?.setProjection()
  projection?.dispose()
  projection = undefined
  delete canvas.dataset.time
  delete canvas.dataset.seeking
  restore.hidden = true
  status.textContent = defaultStatus
  requestDraw()
}
function inspectImage() {
  notes.close()
  ring = extension = undefined
  locate(0.593)
}
choose.onclick = () => picker.click()
restore.onclick = () => {
  clearProjection()
  inspectImage()
}
picker.onchange = async () => {
  const file = picker.files?.[0]
  if (!scene || !file) return
  picker.value = ''
  choose.disabled = restore.disabled = true
  status.textContent = 'Preparing the first frame…'
  try {
    const next = await loadProjection(
      file,
      () => {
        scene?.updateProjection()
        requestDraw()
      },
      () => {
        clearProjection()
        status.textContent = 'This film stopped decoding. The lake has been restored.'
      },
    )
    if (!scene || !notes.open) {
      next.dispose()
      status.textContent = defaultStatus
      return
    }
    scene.setProjection(next.image)
    projection?.dispose()
    projection = next
    restore.hidden = false
    status.textContent = next.video
      ? 'Scroll through The Iris to advance your film.'
      : 'Your photo is in the lens.'
    inspectImage()
  } catch {
    status.textContent = 'Couldn’t open that file. Try a JPG, PNG, WebP, H.264 MP4 or WebM.'
  } finally {
    choose.disabled = restore.disabled = false
  }
}

byId('sound').onclick = () => {
  const on = sound.toggle()
  byId('sound').setAttribute('aria-pressed', String(on))
  byId('sound').querySelector('span')!.textContent = on ? 'Sound On' : 'Sound Off'
  if (on) sound.ratchet(2, true)
}
byId('next').onclick = () => (auto ? pause() : pausedAt >= 0 ? play() : jump((current + 1) % names.length))
byId('play').onclick = byId('tour').onclick = play
function cue() {
  if (!motion.matches && position < 0.005) reel?.cue()
}
byId('play').onpointerenter = byId('play').onfocus = cue
timeline.oninput = () => locate(+timeline.value / 10000)
for (const input of [timeline, spread, focus, aperture]) input.onpointerdown = pause
function adjustSpectrum(value: number) {
  pause()
  if (!motion.matches && (position < 0.23 || position > 0.27)) locate(0.25)
  fan = clamp(value, 0.2, 1.8)
  requestDraw()
}
spread.oninput = () => adjustSpectrum(+spread.value / 100)
aperture.oninput = () => {
  pause()
  ring = +aperture.value
  requestDraw()
}
focus.oninput = () => {
  pause()
  extension = +focus.value
  requestDraw()
}
byId('rays').onclick = () => {
  pause()
  setRays(!showRays)
  if (showRays && (cameraPath(position) < 0.573 || cameraPath(position) > 0.71)) jump(4)
  requestDraw()
}
byId('rotate').onclick = () => {
  pause()
  yaw = yaw > 0.5 ? -0.52 : yaw < -0.3 ? 0 : 0.75
  pitch = 0
  requestDraw()
}
const shutter = byId<HTMLButtonElement>('take')
const save = byId<HTMLAnchorElement>('save')
const negative = byId<HTMLImageElement>('negative')
shutter.onclick = async () => {
  pause()
  if (shutter.getAttribute('aria-disabled') === 'true') return
  // Native disabled would drop keyboard focus before the photo dialog can save it.
  shutter.setAttribute('aria-disabled', 'true')
  if (!motion.matches) stage.classList.add('expose')
  sound.fire(0.046, 0.021, 0.03, 1)
  try {
    const picture = await photograph(gate(), shown, shore.snap())
    save.download = 'KRONOS-Afterlight-' + picture.number + '.jpg'
    negative.src = save.href = picture.image
    await negative.decode()
    print.showModal()
  } catch {
    shutter.firstChild!.textContent = 'Try again '
  } finally {
    shutter.removeAttribute('aria-disabled')
    setTimeout(() => stage.classList.remove('expose'), 320)
  }
}
byId('retake').onclick = () => print.close()
print.onclose = () => {
  negative.removeAttribute('src')
  save.removeAttribute('href')
}

let drag: { id: number; x: number; y: number; pointer: number } | undefined
stage.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0 || (e.target as HTMLElement).closest('button,input,dialog,label')) return
  pause()
  if (current === 0 || current === 2 || !scene) return
  drag = { id: current, x: e.clientX, y: e.clientY, pointer: e.pointerId }
  stage.setPointerCapture(e.pointerId)
})
stage.addEventListener('pointermove', (e) => {
  if (drag && drag.pointer === e.pointerId && drag.id === current) {
    const dx = (e.clientX - drag.x) / Math.min(650, stage.clientWidth)
    const dy = (e.clientY - drag.y) / stage.clientHeight
    if (current === 1) adjustSpectrum(fan + dx * 2.75)
    if (current === 3) ring = clamp((ring ?? +aperture.value) + dx * 9, 0, 5)
    if (current === 4) extension = clamp((extension ?? +focus.value) + dx * 18, 0, 10)
    if (current === 5) {
      yaw = clamp(yaw + dx * 3, -0.9, 1.5)
      pitch = clamp(pitch + dy * 2, -0.17, 0.46)
      stage.classList.add('dragging')
    }
    drag.x = e.clientX
    drag.y = e.clientY
    requestDraw()
  } else if (
    (current === 0 || current === 1) &&
    !hero.active &&
    !auto &&
    e.pointerType === 'mouse' &&
    !motion.matches
  ) {
    aim.x = e.clientX / stage.clientWidth
    aim.y = e.clientY / stage.clientHeight
    aim.power = 1
    requestDraw()
  }
})
stage.onlostpointercapture = () => {
  drag = undefined
  stage.classList.remove('dragging')
}
stage.onpointerleave = () => {
  aim.power = 0
  requestDraw()
}
addEventListener('wheel', pause, { passive: true })
addEventListener(
  'touchstart',
  (e) => {
    if (!(e.target as HTMLElement).closest('button')) pause()
  },
  { passive: true },
)
addEventListener('keydown', (e) => {
  if (
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLButtonElement ||
    document.querySelector('dialog[open]')
  )
    return
  if (e.key === 'Escape' && hero.active) {
    hero.settle()
  } else if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    jump(clamp(current + (e.key === 'ArrowRight' ? 1 : -1), 0, 5))
  } else if (e.key === ' ' && (auto || pausedAt >= 0)) {
    e.preventDefault()
    if (auto) pause()
    else play()
  } else if (['Home', 'End', 'PageUp', 'PageDown', 'Escape', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key))
    pause()
})
addEventListener('scroll', requestDraw, { passive: true })
let orientation = gate(),
  span = length(),
  viewportWidth = innerWidth
addEventListener('resize', () => {
  // The page height is expressed in small viewport units. After a turn
  // the old scroll offset can be halfway across another chapter. Preserve
  // the viewed exposure and hand-set controls, ignoring URL-bar motion.
  bench.resize()
  const depth = length(),
    nextGate = gate()
  const reframed =
    orientation !== nextGate ||
    (innerWidth !== viewportWidth && depth !== span) ||
    Math.abs(depth - span) > 145
  if (reframed) place(position)
  orientation = nextGate
  span = depth
  viewportWidth = innerWidth
  if (reel && reel.gate !== nextGate) {
    const old = reel
    const next = makeReel(nextGate, requestDraw, current === 2 ? '2' : '0')
    reel = next
    shown = undefined
    old.dispose()
    next.ready.then(requestDraw).catch(fallback)
  }
  requestDraw()
})
motion.onchange = () => {
  pause()
  place(position)
  requestDraw()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause()
    sound.water(false)
  } else requestDraw()
})
addEventListener('pagehide', (e) => {
  if (!e.persisted) {
    reel?.dispose()
    projection?.dispose()
    shore.dispose()
  }
})
function fallback() {
  pause()
  bench.fallback()
  shore.dispose()
  plain = true
  clearProjection()
  document.body.classList.remove('ready', 'waiting')
  document.body.classList.add('plain')
  document.querySelector('#iris p')!.textContent =
    'Nine overlapping leaves control the amount of light that enters the lens.'
  document.querySelector('#glass p')!.textContent =
    'The brass carriage moves seven pieces of glass together to adjust focus.'
  document.querySelector('#notes p')!.textContent =
    'You’re viewing stills of the mechanical study. A WebGL 2 browser with graphics acceleration enables the live aperture and focus controls.'
  byId('iris-action').textContent = 'See the iris'
  scene = shown = undefined
  reel?.dispose()
  reel = undefined
  place(position)
  still(chapter(position))
  requestDraw()
}
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  fallback()
})
canvas.addEventListener('webglcontextrestored', () => location.reload())
async function init() {
  try {
    if (
      !window.WebGL2RenderingContext ||
      !canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' })
    )
      return fallback()
    reel = makeReel(gate(), requestDraw, lakeEntry ? '2' : '0')
    const [setup] = await Promise.all([import('./stage'), reel.ready])
    const ready = await setup.createStage(canvas)
    if (plain) return
    scene = ready
    if (pending) cancelAnimationFrame(pending)
    draw(performance.now())
    if (!conserve() && !lakeEntry) {
      if ('requestIdleCallback' in window) {
        requestIdleCallback(prepareOrbit, { timeout: 460 })
      } else {
        setTimeout(prepareOrbit, 75)
      }
      // An idle callback alone can fire during the very first drag.
      setTimeout(() => {
        idleCamera = true
        if (!hero.active && !bench.dialog.open) requestDraw()
      }, 1100)
    }
  } catch (e) {
    console.warn('Using the photographic edition', e)
    fallback()
  }
}
if (lakeEntry) locate(destinations[2])
requestDraw()
const startup = init()
if (flags.has('inspect')) void bench.open()
