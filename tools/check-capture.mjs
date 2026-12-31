// Inspect the final recordings, after H.264 color conversion and AAC delay
// compensation. The reference images and stereo mix are produced by the
// same run of walkthrough.mjs and kept off the web server.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const variants = process.argv.slice(2)
const fps = 60,
  rate = 48000
const q = (n) => +n.toFixed(4)
function decode(args, max = 100e6) {
  return execFileSync('ffmpeg', ['-nostdin', '-xerror', '-loglevel', 'error', ...args], { maxBuffer: max })
}
function inspectPicture(file, dir, frameCount, tall) {
  const w = tall ? 90 : 160,
    h = tall ? 160 : 90
  const pixels = w * h
  const raw = [
    '-vf',
    'scale=' + w + ':' + h + ':flags=area,format=gray',
    '-c:v',
    'rawvideo',
    '-f',
    'rawvideo',
    '-',
  ]
  const luma = decode(['-i', file, '-map', '0:v', '-fps_mode', 'passthrough', ...raw])
  assert.equal(luma.length, frameCount * pixels)
  let darkest = 255,
    lightest = 0,
    moved = 0,
    worstStep = 0,
    at = 0
  for (let f = 0; f < frameCount; f++) {
    let total = 0,
      delta = 0
    for (let i = f * pixels; i < (f + 1) * pixels; i++) {
      const y = luma[i]
      total += y
      if (f) delta += Math.abs(y - luma[i - pixels])
    }
    if (delta > worstStep) {
      worstStep = delta
      at = f
    }
    if (delta > pixels * 0.3 && f < 330) moved++
    darkest = Math.min(darkest, total / pixels)
    lightest = Math.max(lightest, total / pixels)
  }
  assert.ok(darkest > 2 && lightest < 254, 'Black or white frame in ' + file)
  assert.ok(moved > 180, 'The lens must turn')
  // Compare the client render to corresponding MP4 frames, at a common
  // resolution. Area averaging leaves the motion and composition intact.
  const images = readdirSync(dir)
    .filter((x) => /^[0-9]{4}\.png$/.test(x))
    .sort()
  assert.ok(images.length > 10)
  const negatives = decode(['-f', 'image2', '-pattern_type', 'glob', '-i', dir + '/*.png', ...raw])
  assert.equal(negatives.length, pixels * images.length)
  let error = 0
  for (let k = 0; k < images.length; k++) {
    const f = parseInt(images[k], 10)
    assert.ok(f >= 0 && f < frameCount)
    let sum = 0
    for (let i = 0; i < pixels; i++) sum += Math.abs(luma[f * pixels + i] - negatives[k * pixels + i])
    error = Math.max(error, sum / pixels)
  }
  console.log('Screen comparison', images.length, 'poses. Maximum mean absolute luma error', q(error))
  assert.ok(error < 4, 'The recording diverges from the browser')
  return {
    frames: frameCount,
    comparisons: images.length,
    worstMeanAbsoluteLumaError: q(error),
    meanLumaRange: [q(darkest), q(lightest)],
    peakStep: q(worstStep / pixels),
    at,
    moved,
  }
}

function inspectAudio(file, dir, seconds) {
  const n = seconds * rate * 2
  const input = readFileSync(dir + '/motion.f32')
  assert.equal(input.length, n * 4)
  const stereo = decode(['-i', file, '-map', '0:a', '-af', 'atrim=end_sample=' + n / 2, '-f', 'f32le', '-'])
  assert.equal(stereo.byteLength, n * 4)
  const pcm = (b) => new Float32Array(b.buffer, b.byteOffset, n)
  const a = pcm(input),
    b = pcm(stereo)
  let aa = 0,
    ab = 0,
    bb = 0
  for (let i = 0; i < n; i++) {
    aa += a[i] * a[i]
    ab += a[i] * b[i]
    bb += b[i] * b[i]
  }
  const correlation = ab / Math.sqrt(aa * bb)
  assert.ok(correlation > 0.96, 'Check audio synchronization')
  const meter = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostdin',
      '-xerror',
      '-nostats',
      '-i',
      file,
      '-map',
      '0:a',
      '-af',
      'ebur128=peak=true:framelog=verbose',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' }
  )
  assert.equal(meter.status, 0)
  const integrated = Number(meter.stderr.match(/I:\s*([-.\d]+) LUFS/)?.[1])
  const peak = Number(meter.stderr.match(/Peak:\s*([-.\d]+) dBFS/)?.[1])
  console.log('Audio', integrated, 'LUFS,', peak, 'dBTP, correlation', q(correlation))
  assert.ok(integrated > -35 && peak <= -0.5, 'Check recording level')
  return { samplesPerChannel: n / 2, correlation: q(correlation), integrated, peak }
}

mkdirSync('proof/captures', { recursive: true })
for (const [flag, suffix, name, seconds] of [
  ['--orbit', 'turn', 'Lens orbit', 6],
  ['--tour', 'site', 'Walkthrough', 42],
  ['--live', 'live', 'Lens to lake', 16],
  ['--journey', 'journey', 'Bloodshot and Blood - 30s', 30],
]) {
  if (variants.length && !variants.includes(flag)) continue
  for (const tall of [false, true]) {
    const key = (tall ? 'tall' : 'wide') + '-' + suffix
    const dir = '.studio/record/' + key
    const folder = suffix === 'journey' ? 'share' : 'output'
    const file = folder + '/KRONOS - ' + name + (tall ? ' - Portrait' : '') + '.mp4'
    console.log(file)
    const { streams } = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file])
    )
    assert.equal(streams.length, 2)
    const [v, a] = streams
    assert.equal(v.codec_name, 'h264')
    assert.equal(v.avg_frame_rate, '60/1')
    assert.equal(v.pix_fmt, 'yuv420p')
    assert.deepEqual(
      [v.color_range, v.color_space, v.color_transfer, v.color_primaries],
      ['tv', 'bt709', 'bt709', 'bt709']
    )
    assert.equal(+v.nb_frames, fps * seconds)
    assert.deepEqual([v.width, v.height], tall ? [1080, 1920] : [1920, 1080])
    assert.equal(+v.duration, seconds)
    assert.equal(a.codec_name, 'aac')
    assert.equal(+a.duration, seconds)
    assert.equal(+a.sample_rate, rate)
    assert.equal(a.channels, 2)
    const picture = inspectPicture(file, dir, seconds * fps, tall)
    const audio = inspectAudio(file, dir, seconds)
    writeFileSync(
      'proof/captures/' + key + '.json',
      JSON.stringify(
        { file, bytes: statSync(file).size, width: v.width, height: v.height, fps, seconds, picture, audio },
        null,
        2
      ) + '\n'
    )
  }
}
