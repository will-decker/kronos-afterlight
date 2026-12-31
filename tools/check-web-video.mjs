// Optional native finishing test. Compare the delivered scrollable H.264
// with its own original ProRes camera roll at matching frame size and timing.
// Requires FFmpeg built with libvmaf. Running the site does not need FFmpeg.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const root = '.studio/qa/delivery'
mkdirSync(root, { recursive: true })
mkdirSync('proof/film', { recursive: true })
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const scores = {}
const round = (x) => +x.toFixed(3)
for (const gate of ['wide', 'tall']) {
  const data = json('public/media/' + gate + '.json')
  assert.equal(data.reels.length, 4)
  let all = []
  const rows = []
  for (const { first, last, length } of data.reels) {
    const out = root + '/' + gate + '-' + first + '.json'
    const clip = 'public/media/' + gate + '-r' + first + '.mp4'
    const original = '.studio/rolls/' + gate + '-' + first + '.mov'
    const frames = last - first
    const filter =
      '[0:v]setpts=PTS-STARTPTS[dist];[1:v]setpts=PTS-STARTPTS,format=yuv420p[ref];' +
      '[dist][ref]libvmaf=n_threads=1:log_path=' +
      out +
      ':log_fmt=json:feature=name=psnr|name=float_ssim'
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-xerror',
        '-threads',
        '1',
        '-i',
        clip,
        '-threads',
        '1',
        '-i',
        original,
        '-filter_complex_threads',
        '1',
        '-lavfi',
        filter,
        '-f',
        'null',
        '-',
      ],
      { stdio: 'inherit' },
    )
    const report = json(out)
    const values = report.frames.map((f) => f.metrics.vmaf).sort((a, b) => a - b)
    assert.equal(values.length, frames)
    all = all.concat(values)
    const metrics = report.pooled_metrics
    const row = {
      first,
      frames,
      bytes: length,
      vmaf: round(metrics.vmaf.mean),
      p05: round(values[Math.floor(frames * 0.05)]),
      min: round(values[0]),
      psnrY: round(metrics.psnr_y.mean),
      ssim: +metrics.float_ssim.mean.toFixed(5),
    }
    console.log(gate, JSON.stringify(row))
    rows.push(row)
  }
  assert.equal(all.length, 1140)
  all.sort((a, b) => a - b)
  scores[gate] = {
    rolls: rows,
    mean: round(all.reduce((n, v) => n + v, 0) / all.length),
    p05: round(all[Math.floor(all.length * 0.05)]),
  }
}
writeFileSync('proof/film/web.json', JSON.stringify(scores, null, 2) + '\n')
