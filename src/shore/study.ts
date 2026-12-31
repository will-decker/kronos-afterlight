import { media, flags } from '../assets'
import { makeShore, type Inspection } from './controller'
import type { Backend } from './surface'
import { lastFrame } from '../tour'

const passes = [
  {
    label: 'Final',
    title: 'Living water',
    note: 'Move across the valley or tap the lake. The ring shifts against the peaks, and each drop disturbs the reflection.',
  },
  {
    label: 'Slopes',
    title: 'The surface',
    note: 'Gold slopes face you. Blue slopes face away. Each tilt changes which part of the landscape you see in a wave.',
  },
  {
    label: 'Reflection',
    title: 'A shifting mirror',
    note: 'Each wave sends a ray back into the valley. Here you see its return before the water color, foam and sun glints are added.',
  },
  {
    label: 'Compare',
    title: 'The handoff',
    note: 'Drag the divider across the same shot. Bloodshot is on the left. Press play to animate the live reflection on the right.',
  },
]
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const standalone = document.documentElement.hasAttribute('data-standalone')
const mark = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.getAttribute('href')!
const options: Inspection = { pass: 0, samples: 0 }
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const portrait = matchMedia('(orientation: portrait)')
const lang: Record<Backend, string> = { webgl: 'WebGL 2 · GLSL', webgpu: 'WebGPU · WGSL' }

document.title = 'Water study · KRONOS 6×7'
document.body.className = 'ready'
document.body.innerHTML = `<main id="stage" aria-label="Interactive water study">
  <picture id="scene" aria-hidden="true"><source media="(orientation: portrait)"><img alt=""></picture>
  <div class="lab-shade"></div>
  <header>
    <a class="brand"${standalone ? '' : ' href="?lake" aria-label="KRONOS, return to the lake"'}><img alt="">KRONOS<sup>6×7</sup></a>
    <div class="lab-tools">
      <button id="clear-view" aria-label="Hide controls" title="Hide controls (H)">
        <svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" fill="none" aria-hidden="true">
          <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>
        </svg>
      </button>
      ${standalone ? '' : '<a class="lab-back" href="?lake">Back to site <svg class="symbol jump" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 18.5l13-13M6 5.5h12.5V18"/></svg></a>'}
    </div>
  </header>
  <div id="meter" role="group" aria-label="Rendering performance">
    <label><span>Renderer</span>
      <select id="api" disabled aria-label="Renderer">
        <option value="webgpu">WebGPU · WGSL</option>
        <option value="webgl">WebGL 2 · GLSL</option>
      </select>
    </label>
    <label><span>Samples</span><select id="rays-per-pixel" disabled aria-label="Samples per water pixel">
      <option value="0">Auto</option><option value="1">1×</option><option value="2">2×</option>
      <option value="4">4×</option><option value="8">8×</option>
    </select></label>
    <div class="lab-camera"><span>Camera</span><b id="driver">…</b></div>
    <div><span>Speed</span><b id="fps">…</b></div>
    <div id="timing"><span>GPU</span><b id="cost">…</b></div>
  </div>
  <div id="split" hidden>
    <div class="cut" aria-hidden="true"></div>
    <div class="grip"><b>Film</b><i aria-hidden="true"><svg class="symbol pan" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg></i><b>Live</b></div>
    <input id="compare" type="range" min="0" max="100" step=".1" value="50" aria-label="Show more or less of the Bloodshot still">
  </div>
  <section class="lab-copy" aria-live="polite">
    <div class="kicker"><b id="step">01 / 04</b></div>
    <h1></h1><p id="explanation"></p>
  </section>
  <footer>
    <div id="passes" role="group" aria-label="Water view">
      ${passes.map(({ label }, i) => `<button data-pass="${i}" aria-pressed="${!i}">${label}</button>`).join('')}
    </div>
    <div id="lab-play">
      <button class="shore-only" id="ripple" title="Tap the water or use the arrow keys to move the camera"><svg width="25" height="25" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.25" fill="none" aria-hidden="true">
        <ellipse cx="12" cy="15" rx="10" ry="4.5"/><ellipse cx="12" cy="15" rx="5" ry="2.3"/><circle cx="12" cy="7" r="1.2" fill="currentColor"/>
      </svg>Make ripples</button>
      <button class="shore-only" id="tide">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3">
          <circle cx="12" cy="12" r="9.8"/><path class="pause" d="M10 8.5v7m4-7v7" stroke-width="1.7"/>
          <path class="start" d="M10 8.2v7.6l5.7-3.8z" fill="currentColor"/>
        </svg>
      </button>
      <button id="learn" aria-haspopup="dialog" title="How it works">How it works <svg class="symbol add" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5v14"/></svg></button>
    </div>
  </footer>
</main>
<dialog id="water-notes" aria-label="How the water works">
  <div class="row"><span>KRONOS 6×7</span><button class="close">Close <svg class="symbol cross" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M6 18 18 6"/></svg></button></div>
  <h2>Making Afterlight</h2>
  <p>Bloodshot rendered the film offline. Its camera and the equations for the lake also drive this browser scene. Try <strong>Compare</strong> to see both versions of the final frame.</p>
  <h3>The camera</h3>
  <p>Blood runs here as WebAssembly, with JavaScript as a fallback. Moving shifts the camera by a few metres. The brass ring is about 35 metres away, and mountain artwork from ImageGen is projected onto more distant planes. Their different depths create parallax.</p>
  <h3>The water</h3>
  <p>Tap the lake. A ray from the camera finds a spot on the water. A circular wave spreads through 22 wind waves. Each surface angle redirects the sky, the sun and the ring into a reflection.</p>
  <h3>One frame in 16.7 milliseconds</h3>
  <p>That’s the budget at 60 frames per second. Try 1× and 4× samples. More samples smooth the highlights and take more time. Keep the sample count fixed when you switch renderers.</p>
  <p id="reading"></p>
  <h3>Where 704 bytes mattered</h3>
  <p>Every wave uses the same settings across the lake. We stored those settings once in a small shared buffer. On an M1 Max, the median time to draw a 4× frame offscreen with WebGPU fell from 24.08 to 8.57 ms. All three frames we compared matched pixel for pixel.</p>
</dialog>`
const stage = el('stage')
stage.querySelector<HTMLImageElement>('.brand img')!.src = mark
stage.querySelector<HTMLSourceElement>('#scene source')!.srcset = media('tall-2.webp')
stage.querySelector<HTMLImageElement>('#scene img')!.src = media('wide-2.webp')
const meter = el('meter'),
  api = el<HTMLSelectElement>('api'),
  samples = el<HTMLSelectElement>('rays-per-pixel')
const split = el('split'),
  compare = el<HTMLInputElement>('compare')
const note = el<HTMLDialogElement>('water-notes'),
  clear = el<HTMLButtonElement>('clear-view')
let raf = 0,
  last = 0,
  total = 0,
  fps = 0,
  stamp = 0,
  lastApi = '',
  available = true
function wake() {
  if (!raf && !document.hidden) raf = requestAnimationFrame(update)
}
const lake = makeShore(stage, wake, () => {}, options)
function select(value: Inspection['pass']) {
  const pass = passes[value]
  options.pass = value
  const number = (value + 1 + '').padStart(2, '0')
  el('step').textContent = number + ' / 04'
  stage.querySelector('h1')!.textContent = pass.title
  el('explanation').textContent = pass.note
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-pass]')) {
    b.setAttribute('aria-pressed', String(value === Number(b.dataset.pass)))
  }
  stage.classList.toggle('comparing', value === 3)
  split.hidden = value !== 3
  if (value === 3) {
    compare.value = '50'
    wipe()
  }
  wake()
}
function wipe() {
  stage.style.setProperty('--split', compare.value + '%')
  compare.setAttribute('aria-valuetext', Math.round(+compare.value) + ' percent film')
}
function toggle() {
  const clean = stage.classList.toggle('unframed')
  const title = clean ? 'Show controls' : 'Hide controls'
  clear.title = title + ' (H)'
  clear.setAttribute('aria-label', title)
  clear.setAttribute('aria-pressed', String(clean))
}
clear.onclick = toggle
compare.oninput = wipe
samples.onchange = () => {
  options.samples = Number(samples.value)
  last = total = fps = stamp = 0
  wake()
}
api.value = flags.get('water') === 'webgl' || !navigator.gpu ? 'webgl' : 'webgpu'
api.onchange = () => {
  api.disabled = true
  lastApi = ''
  void lake.switchBackend(api.value as Backend).finally(wake)
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-pass]')) {
  b.onclick = () => select(+b.dataset.pass! as Inspection['pass'])
}
el('learn').onclick = () => {
  const { width, height, camera, backend } = lake.status
  el('reading').textContent = backend
    ? `Your view uses ${lang[backend]} at ${width} × ${height} with ${camera}. The speed shows browser frames. GPU time, where available, covers the water render pass only.`
    : 'The photographic view is active. Enable graphics acceleration and turn off Data Saver to try live rendering.'
  note.showModal()
}
note.querySelector<HTMLButtonElement>('.close')!.onclick = () => note.close()
note.onclose = () => {
  last = 0
  wake()
}
function update(now: number) {
  raf = 0
  if (note.open || document.hidden) return
  const image = lake.update({
    frame: lastFrame,
    gate: portrait.matches ? 'tall' : 'wide',
    now,
    local: 0,
    reduced: motion.matches,
    auto: false,
    blocked: false,
  })
  const { playing, backend, loading, cost, camera, unavailable, samples: count } = lake.status
  if (unavailable && available) {
    available = false
    meter.hidden = split.hidden = el('passes').hidden = true
    stage.classList.remove('comparing')
    el('step').textContent = 'Photographic view'
    el('explanation').textContent =
      'This is the final Bloodshot frame. Live reflections need graphics acceleration and Data Saver turned off.'
    return
  }
  if (!backend) return
  if (!loading && lastApi !== backend) {
    lastApi = api.value = backend
    api.disabled = samples.disabled = false
    api.options[0].disabled = !navigator.gpu
    last = total = fps = stamp = 0
  }
  if (playing && image === 1) {
    if (!last) {
      last = now
      total = 0
    } else {
      total++
      if (now - last > 624) {
        fps = Math.round((1000 * total) / (now - last))
        total = 0
        last = now
      }
    }
  } else last = total = fps = 0
  if (now - stamp > 325 || !stamp || !playing) {
    el('fps').textContent = playing ? (fps ? fps + ' fps' : '…') : 'Paused'
    el('timing').hidden = !cost
    el('cost').textContent = cost && playing ? cost.toFixed(1) + ' ms' : '—'
    el('driver').textContent = camera
    samples.options[0].textContent = !options.samples ? 'Auto ' + count + '×' : 'Auto'
    stamp = now
  }
}
document.addEventListener('keydown', (e) => {
  if (note.open || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.key.toLowerCase() === 'h' || (e.key === 'Escape' && stage.classList.contains('unframed'))) toggle()
  if (
    e.target instanceof HTMLSelectElement ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLButtonElement
  )
    return
  if (e.key === ' ') {
    e.preventDefault()
    el('tide').click()
  }
  if (available && /^[1-4]$/.test(e.key)) select((+e.key - 1) as Inspection['pass'])
})
addEventListener('resize', wake)
motion.onchange = wake
document.addEventListener('visibilitychange', () => {
  last = 0
  wake()
})
addEventListener('pagehide', (e) => {
  if (!e.persisted) lake.dispose()
})
select(0)
