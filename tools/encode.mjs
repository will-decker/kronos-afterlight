// An MP4 remains directly playable. A tiny index lets WebCodecs decode just
// one short group in either scroll direction without carrying a demux library.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, statSync, existsSync, renameSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const media = 'public/media',
  rolls = '.studio/rolls',
  target = '.studio/bloodshot/target'
const stops = [0, 216, 396, 648, 1140]
const flags = process.argv.slice(2)
const build = (name) => flags.includes(name) || flags.includes('all')
mkdirSync(media, { recursive: true })
function encode(args) {
  execFileSync('ffmpeg', ['-nostdin', '-y', '-xerror', '-hide_banner', '-loglevel', 'error', ...args], {
    stdio: 'inherit',
  })
}
function inspect(path, width, height, first, last) {
  const data = readFileSync(path)
  const offset = data.indexOf('avcC')
  assert.ok(offset > 4 && offset < 8192)
  const desc = data.subarray(offset + 4, offset - 4 + data.readUInt32BE(offset - 4))
  assert.equal(desc[0], 1)
  const probe = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,width,height,nb_frames,avg_frame_rate,pix_fmt,duration,color_range,color_space,color_transfer,color_primaries:packet=pts_time,pos,size,flags',
      '-of',
      'json',
      path,
    ]),
  )
  const { packets, streams } = probe
  assert.equal(streams.length, 1)
  const s = streams[0]
  assert.equal(s.codec_name, 'h264')
  assert.equal(s.width, width)
  assert.equal(s.height, height)
  assert.equal(s.pix_fmt, 'yuv420p')
  assert.deepEqual(
    [s.color_range, s.color_space, s.color_transfer, s.color_primaries],
    ['tv', 'bt709', 'bt709', 'bt709'],
  )
  const fps = Number(s.avg_frame_rate.split('/')[0]) / Number(s.avg_frame_rate.split('/')[1])
  assert.ok(fps === 60 || fps === 30)
  assert.equal(packets.length, ((last - first) * fps) / 60)
  let prev = Number(packets[0].pos),
    key = -1,
    longest = 0
  const samples = packets.map((packet, i) => {
    assert.equal(Number(packet.pos), prev)
    assert.ok(Math.abs(Number(packet.pts_time) - i / fps) < 0.000005)
    prev += Number(packet.size)
    if (packet.flags.includes('K')) key = i
    const count = i - key + 1
    longest = Math.max(longest, count)
    assert.ok(key >= 0 && count <= 16)
    return (i === key ? -1 : 1) * Number(packet.size)
  })
  console.log(
    path,
    s.avg_frame_rate,
    packets.length,
    'frames, longest GOP',
    longest,
    '—',
    (data.length / 1000000).toFixed(2),
    'MB',
  )
  return {
    first,
    last,
    fps,
    start: Number(packets[0].pos),
    samples,
    length: data.length,
    config: desc.toString('base64'),
    codec: 'avc1.' + desc.subarray(1, 4).toString('hex'),
  }
}
function buildRoll(gate, first) {
  const input = rolls + '/' + gate + '-' + first + '.mov'
  const out = media + '/' + gate + '-r' + first + '.mp4'
  if (!existsSync(input)) throw new Error('Expose the reel first: ' + input)
  if (existsSync(out) && statSync(input).mtimeMs <= statSync(out).mtimeMs && !flags.includes('force')) return
  const temp = rolls + '/' + gate + '-tmp.mp4'
  const fps = Number(process.env.KR_FPS ?? 60)
  // Independent H.264 cost / image-quality decisions per take. The finely
  // spaced engraving gets a shorter interval to keep the first drag quick.
  const budget = {
    wide: [
      [19, 12],
      [20, 14],
      [20, 14],
      [20, 14],
    ],
    tall: [
      [20, 14],
      [20, 12],
      [19, 10],
      [20, 14],
    ],
  }
  const [crf, interval] = budget[gate][stops.indexOf(first)]
  const gop = Number(process.env.KR_GOP ?? interval)
  const q = Number(process.env.KR_CRF ?? crf)
  // The ffmpeg backend produces 4:4:4 studio-range Rec.709 ProRes.
  const scale =
    'scale=in_range=tv:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int'
  encode([
    '-i',
    input,
    '-an',
    '-vf',
    'setpts=N/(60*TB),fps=' +
      fps +
      ',' +
      scale +
      ',format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
    '-c:v',
    'libx264',
    '-threads:v',
    '5',
    '-preset',
    'slow',
    '-crf',
    String(q),
    '-tune',
    'film',
    '-bf',
    '0',
    '-g',
    String(gop),
    '-keyint_min',
    String(gop),
    '-sc_threshold',
    '0',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-movflags',
    '+faststart+write_colr',
    temp,
  ])
  renameSync(temp, out)
}
if (build('sound')) {
  encode([
    '-i',
    target + '/afterlight-effects.wav',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    media + '/room.m4a',
  ])
}
for (const gate of ['wide', 'tall']) {
  if (process.env.GATE && process.env.GATE !== gate) continue
  const width = gate === 'wide' ? 1600 : 720,
    height = gate === 'wide' ? 1000 : 1350
  const camera = JSON.parse(readFileSync(target + '/' + gate + '.json', 'utf8'))
  assert.ok(Math.abs(camera.aspect - width / height) < 0.00001)
  // The first two pairs are the centre and near edge of the front glass.
  // Then come all seven light contacts and the spectral emission point.
  const raw = camera.marks
  function compact(pairs) {
    return pairs.map((n) => Math.round(n * 10000) / 10000)
  }
  const rim = raw
    .slice(0, 245)
    .filter((_, f) => f % 6 === 0)
    .map((a) => compact(a.slice(0, 4)))
  const hits = raw
    .slice(390, 559)
    .filter((_, f) => f % 4 === 0)
    .map((a) => compact(a.slice(4)))
  const orbit = raw
    .slice(0, 247)
    .filter((_, f) => f % 6 === 0)
    .map((a) => a.slice(20, 30).map((n) => Math.round(n * 1e6) / 1e6))
  assert.ok(orbit.length === 42 && orbit.every((a) => a.length === 10))
  const info = { width, height, rim, hits, orbit, strikes: compact(camera.strikes), reels: [] }
  for (const [i, first] of stops.slice(0, -1).entries()) {
    if (build('film') || flags.includes(String(first))) buildRoll(gate, first)
    const path = media + '/' + gate + '-r' + first + '.mp4'
    if (existsSync(path)) info.reels.push(inspect(path, width, height, first, stops[i + 1]))
  }
  if (build('film') || build('final')) assert.equal(info.reels.length, 4)
  const name = media + '/' + gate + '.json'
  writeFileSync(name, JSON.stringify(info))
  console.log(name, statSync(name).size, 'bytes')
}
