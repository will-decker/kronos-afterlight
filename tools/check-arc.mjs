// Check every decoded frame including the slow opening camera arc. Bloodshot
// compares consecutive frames in linear light. The varnished black barrel
// can read as stationary while its rim and reflections are visibly moving.
// Keep that report and separately measure visible motion after compression.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
const gates = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'tall']
mkdirSync('proof/film', { recursive: true })
for (const gate of gates) {
  assert.ok(gate === 'tall' || gate === 'wide')
  const tall = gate === 'tall'
  const width = tall ? 180 : 320,
    height = tall ? 338 : 200,
    n = width * height
  const name = 'output/film/KRONOS - Afterlight' + (tall ? ' - Portrait' : '') + '.mp4'
  const raw = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-xerror',
      '-threads',
      '2',
      '-i',
      name,
      '-frames:v',
      '1140',
      '-an',
      '-vf',
      'scale=' + width + ':' + height + ':flags=area,format=gray',
      '-c:v',
      'rawvideo',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: 1150 * n },
  )
  assert.equal(raw.length, 1140 * n)
  function delta(from, to) {
    let sum = 0,
      moved = 0
    for (let i = 0; i < n; i++) {
      const d = Math.abs(raw[n * to + i] - raw[n * from + i])
      sum += d
      if (d >= 8) moved++
    }
    return {
      from,
      to,
      meanLumaDifference: +(sum / n).toFixed(4),
      percentChangingByEightOrMore: +((100 * moved) / n).toFixed(4),
    }
  }
  const consecutive = [],
    windows = []
  for (let f = 1; f < 1140; f++) {
    consecutive.push(delta(f - 1, f))
    if (f >= 6) windows.push(delta(f - 6, f))
  }
  const least = (frames) =>
    frames.reduce((a, b) => (a.percentChangingByEightOrMore < b.percentChangingByEightOrMore ? a : b))
  const summary = {
    gate,
    width,
    height,
    frames: 1140,
    studioPortrait: delta(0, 132),
    glassPortrait: delta(359, 404),
    openingPair: least(consecutive.filter((d) => d.to < 216)),
    openingInterval: least(windows.filter((d) => d.to < 216)),
    firstSecond: delta(0, 59),
    approach: delta(0, 70),
    endOfArc: delta(162, 203),
    consecutivePairs: consecutive.length,
    leastActivePair: least(consecutive),
    sixFrameIntervals: windows.length,
    leastActiveInterval: least(windows),
  }
  console.log(gate, summary)
  // At least 1% of the image must shift by eight code values after
  // spatial averaging in every overlapping 100 ms across the entire film.
  assert.ok(consecutive.every((d) => d.percentChangingByEightOrMore > 0 && d.meanLumaDifference > 0.05))
  assert.ok(windows.every((d) => d.percentChangingByEightOrMore >= 1 && d.meanLumaDifference > 0.4))
  // The shot of the glass includes an entering shaft of light. Track its
  // visible movement separately from the dark negative space around it.
  assert.ok(summary.glassPortrait.percentChangingByEightOrMore >= 1)
  writeFileSync('proof/film/' + gate + '-arc.json', JSON.stringify(summary, null, 2) + '\n')
}
