// Private, frame-by-frame recording harness. The site, its shaders and
// transport audio run unchanged apart from an explicit camera and audio clock.
// Neither the recording API nor the extra development server ships in dist.
import { chromium } from 'playwright'
import { liveTake, liveMarks, journeyMarks, editLive } from './interactions.mjs'
import { createServer } from 'vite'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, renameSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const flags = new Set(process.argv.slice(2))
const portrait = flags.has('--portrait'),
  proof = flags.has('--proof'),
  journey = flags.has('--journey'),
  live = flags.has('--live') || journey,
  orbitOnly = flags.has('--orbit')
assert.ok(!live || !orbitOnly, 'Pick either --live or --orbit.')
const draft = flags.has('--draft')
assert.ok(!draft || proof, 'Draft reels are for proofs only.')
const intro = 6,
  fps = 60,
  gate = portrait ? 'tall' : 'wide'
const file =
  'KRONOS - ' +
  (journey ? 'Bloodshot and Blood - 30s' : live ? 'Lens to lake' : orbitOnly ? 'Lens orbit' : 'Walkthrough') +
  (portrait ? ' - Portrait' : '')
const folder = journey ? 'share' : 'output'
const output = folder + '/' + file + '.mp4'
const work =
  '.studio/record/' + gate + '-' + (journey ? 'journey' : live ? 'live' : orbitOnly ? 'turn' : 'site')
mkdirSync(work, { recursive: true })
mkdirSync(folder, { recursive: true })
const reels = JSON.parse(readFileSync('public/media/' + gate + '.json', 'utf8')).reels
if (!draft && !orbitOnly)
  assert.equal(reels.length, 4, 'Finish the four camera reels before recording the tour.')

function edit(code, pattern, replace) {
  const next = code.replace(pattern, replace)
  assert.notEqual(next, code, 'Missing capture hook ' + pattern)
  return next
}

// Installed by Vite only on the temporary loopback server.
const director = `
window.takeInit = async (seconds, source) => {
  taking=true
  if(pending)cancelAnimationFrame(pending)
  pending=0
  place(0)
  aim.power=pointer.power=0
  window.takeTime=0
  window.takeContext=new OfflineAudioContext(2,48000*seconds,48000)
  const raw=Uint8Array.from(atob(source),c=>c.charCodeAt(0))
  window.takeRoom=await window.takeContext.decodeAudioData(raw.buffer)
  byId('sound').click()
  if(!sound.enabled)throw Error('Silent recording')
  window.motionBars=[...document.querySelectorAll('#sound b')].flatMap(el=>el.getAnimations())
  for(const wave of window.motionBars)wave.pause()
}
window.take = async ([frame, prelude, draft]) => {
  const t=frame/60
  const roll=t>=prelude
  const u=clamp((t-.31)/(prelude-.68)), tau=2*Math.PI
  // An unbroken turn about the actual metal barrel. Slow at the engraved
  // face, faster across the rear mount and ease back to the native plate.
  const phase=u-Math.sin(tau*u)/tau
  const moved=u>0 && u<1
  directedPose=moved?{yaw:-tau*phase,tilt:.276*Math.sin(tau*u)-.156*Math.sin(2*tau*u)}:undefined
  const tourSeconds=Math.max(0,t-prelude)
  const p=sampleTour(tourSeconds).position
  const f=baseFrame(p)
  if(roll && cameraPath(p)<.48) {
    const deadline=performance.now()+9500
    do{
      const frame=reel.show(f,false,true)
      const plate=f===0||f===524||f===1139
      const sharp=frame && frame.frame===f && !frame.strip
        && (!plate || frame.mode==='plate') && (f!==524 || frame.fan)
      if(sharp || draft&&!plate)break
      if(performance.now()>deadline)throw Error('No full exposure at '+f)
      await new Promise(resolve=>requestAnimationFrame(resolve))
    }while(true)
  }
  window.takeTime=t
  for(const wave of window.motionBars)wave.currentTime=t*1000
  if(auto!==roll){
    auto=roll
    hint()
  }
  stage.classList.toggle('holding',moved)
  started=10000+1000*prelude
  primingUntil=0
  draw(10000+1000*t)
  const report=canvas.dataset
  if((report.mode==='poster'||report.mode==='strip')&&!draft)throw Error('Unresolved exposure '+f)
  if(Math.abs(p-position)>.00001)throw Error('Camera out of step at '+t)
  if(moved && report.mode!=='orbit')throw Error('No live orbit at '+t)
  if(roll && !draft && cameraPath(p)===0 && Number(report.frame)!==f)throw Error('Wrong exposure at '+f)
  return [current,report.mode,report.frame,window.visualViewport?.pageTop??scrollY]
}
window.takeSound = async () => {
  const rendered=await window.takeContext.startRendering()
  const samples=new Float32Array(rendered.length*2)
  for(let c=0;c<2;c++){
    const channel=rendered.getChannelData(c)
    for(let i=0;i<channel.length;i++)samples[i*2+c]=channel[i]
  }
  const bytes=new Uint8Array(samples.buffer)
  let base64=''
  for(let i=0;i<bytes.length;i+=24576)base64+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)))
  return base64
}`

const studio = await createServer({
  server: { host: '127.0.0.1', port: 5270, strictPort: true, hmr: false, watch: null },
  cacheDir: 'node_modules/.vite-film',
  logLevel: 'error',
  plugins: [
    {
      name: 'offline-take',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/src/stage.ts'))
          return edit(code, 'renderer.setSize(', 'renderer.setPixelRatio(devicePixelRatio);renderer.setSize(')
        if (id.endsWith('/src/audio.ts')) {
          code = edit(code, 'new AudioContext()', 'window.takeContext')
          code = edit(code, /context\.currentTime/g, 'window.takeTime')
          code = edit(code, /function load\(\)\s*\{/, '$& if(window.takeRoom){room=window.takeRoom;return;}')
          return edit(code, /if\s*\(context\.state\s*===\s*'suspended'\)/, 'if(false)')
        }
        if (live) {
          const adjusted = editLive(code, id, edit)
          if (!id.endsWith('/src/main.ts')) return adjusted
          code = adjusted
        }
        if (!id.endsWith('/src/main.ts')) return
        code = edit(code, /function requestDraw\(\)\s*\{/, '$&if(taking)return;')
        code = edit(code, /const orbit\s*=\s*hero\.update\(/, 'const orbit=directedPose??hero.update(')
        return (
          'let taking=false,directedPose;\n' +
          code +
          '\n' +
          director +
          (live ? '\nconst fullJourney=' + journey + ';\n' + liveTake : '')
        )
      },
    },
  ],
})
let browser, encoder
const run = (...args) =>
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-xerror', ...args], { stdio: 'inherit' })
try {
  await studio.listen()
  const { duration } = await studio.ssrLoadModule('/src/tour.ts')
  const seconds = journey ? 30 : live ? 16 : intro + (orbitOnly ? 0 : duration)
  const length = seconds * fps
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  })
  const page = await browser.newPage({
    viewport: portrait ? { width: 432, height: 768 } : { width: 1920, height: 1080 },
    deviceScaleFactor: portrait ? 2.5 : 1,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(studio.resolvedUrls.local[0] + '?stats', { timeout: 45000 })
  await page.waitForSelector('body.ready[data-orbit=ready][data-camera=live]', { timeout: 45000 })
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(1, 1)
  await page.addStyleTag({
    content:
      '*{transition:none!important} #sound b{animation-play-state:paused!important}' +
      (live
        ? '#bench .bench-controls {animation:none!important}#stage.expose::after{display:none}#print::backdrop{opacity:var(--print-shade,0)}'
        : ''),
  })
  await page.waitForTimeout(650)
  const native = '.studio/bloodshot/target/afterlight-effects.wav'
  const field = readFileSync(existsSync(native) ? native : 'public/media/room.m4a').toString('base64')
  await page.evaluate(([s, b]) => window.takeInit(s, b), [seconds, field])
  const resolution = portrait ? [1080, 1920] : [1920, 1080]
  assert.deepEqual(await page.locator('#scene').evaluate((c) => [c.width, c.height]), resolution)
  console.log('Camera ready', resolution, seconds + ' s', proof ? 'proof' : 'recording')
  const temp = work + '/picture.mp4'
  if (!proof) {
    encoder = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-y',
        '-xerror',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'png',
        '-i',
        'pipe:0',
        '-an',
        '-vf',
        'scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
        '-c:v',
        'libx264',
        '-threads:v',
        '5',
        '-preset',
        'medium',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-profile:v',
        'high',
        '-color_range',
        'tv',
        '-colorspace',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_primaries',
        'bt709',
        '-movflags',
        '+faststart+write_colr',
        temp,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] }
    )
  }
  const done = encoder ? once(encoder, 'exit') : null
  const marks = journey
    ? journeyMarks
    : live
    ? liveMarks
    : [
        0, 33, 60, 90, 119, 147, 180, 204, 233, 257, 283, 316, 340, 359, 360, 378, 494, 578, 720, 874, 906,
        956, 1017, 1140, 1260, 1440, 1533, 1619, 1620, 1655, 1690, 1740, 1829, 1884, 1950, 2095, 2190, 2260,
        2390, 2461, 2519,
      ]
  const session = await page.context().newCDPSession(page)
  const seen = new Set(),
    counts = {}
  const start = Date.now()
  for (let i = 0; i < length; i++) {
    if (proof && !marks.includes(i)) continue
    const [chapter, mode, , top] = await page.evaluate((params) => window.take(params), [i, intro, draft])
    seen.add(chapter)
    counts[mode] = (counts[mode] ?? 0) + 1
    // Chrome's fast, lossless PNG mode avoids recompressing fine grain
    // with an expensive filter on its way to the video encoder.
    const clip = { x: 0, y: top, ...page.viewportSize(), scale: portrait ? 2.5 : 1 }
    const shot = await session.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      clip,
      captureBeyondViewport: false,
      optimizeForSpeed: true,
    })
    const frame = Buffer.from(shot.data, 'base64')
    assert.deepEqual([frame.readUInt32BE(16), frame.readUInt32BE(20)], resolution)
    if (marks.includes(i)) writeFileSync(work + '/' + String(i).padStart(4, '0') + '.png', frame)
    if (encoder && !encoder.stdin.write(frame)) await once(encoder.stdin, 'drain')
    if (errors.length) throw Error(errors[0])
    if (i % 120 === 0 || i === length - 1)
      console.log(i + 1, '/', length, mode, Math.round((Date.now() - start) / 1000) + 's')
  }
  if (encoder) {
    encoder.stdin.end()
    const status = await done
    assert.equal(status[0], 0, 'Encoder stopped')
    encoder = undefined
  }
  assert.equal(seen.size, journey ? 6 : live ? 3 : orbitOnly ? 1 : 6)
  assert.deepEqual(errors, [])
  console.log(counts)
  if (proof) console.log('Inspect', work)
  else {
    const samples = Buffer.from(await page.evaluate(() => window.takeSound()), 'base64')
    assert.equal(samples.length, seconds * 48000 * 8)
    writeFileSync(work + '/motion.f32', samples)
    const complete = work + '/finished.mp4'
    run(
      '-i',
      temp,
      '-f',
      'f32le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      work + '/motion.f32',
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-af',
      live ? 'volume=8dB' : orbitOnly ? 'volume=6dB' : 'volume=1dB',
      '-movflags',
      '+faststart+write_colr',
      '-metadata',
      'title=' + file,
      '-metadata',
      'artist=Will Decker',
      complete
    )
    const data = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', complete])
    ).streams
    assert.equal(+data[0].nb_frames, length)
    assert.deepEqual(
      [data[0].color_range, data[0].color_space, data[0].color_transfer, data[0].color_primaries],
      ['tv', 'bt709', 'bt709', 'bt709']
    )
    assert.equal(data[0].avg_frame_rate, '60/1')
    assert.deepEqual([data[0].width, data[0].height], resolution)
    assert.equal(+data[1].duration, seconds)
    assert.equal(+data[1].sample_rate, 48000)
    renameSync(complete, output)
    console.log(output, (statSync(output).size / 1e6).toFixed(2) + ' MB')
  }
} finally {
  encoder?.kill('SIGTERM')
  await browser?.close()
  await studio.close()
}
