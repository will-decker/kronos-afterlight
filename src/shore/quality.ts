// Hold the framing fixed and budget the number of rays. Only change tiers
// after a window of real frames. Leave headroom for the browser compositor.
// Each tuple is [maximum megapixels, rays on glass and water].
const tiers = [
  [0.25, 1],
  [0.45, 1],
  [0.73, 1],
  [0.85, 2],
  [1.25, 2],
  [1.43, 4],
  [1.83, 4],
  [2.25, 4],
]
export function budget() {
  const small = matchMedia('(pointer: coarse)').matches
  let index = small ? 3 : 4,
    limit = small ? 5 : 7
  let total = 0,
    count = 0,
    slow = 0,
    warm = 10,
    steady = 0
  let average = 0
  function reset() {
    warm = 9
    total = count = slow = steady = 0
  }
  function tick(delta: number, cost?: number) {
    if (warm > 0) {
      warm--
      return
    }
    if (delta > 250) {
      reset()
      return
    }
    total += delta
    count++
    if (delta > 23) slow++
    const struggling = slow >= 6 && total > 225
    if (!struggling && count < 40) return
    average = total / count
    const over = cost !== undefined && cost > 15
    const headroom = cost === undefined ? slow < 2 && average <= 17.6 : cost < 7.85 && slow < 3
    if ((struggling || over) && index > 0 && !(cost && cost < 9 && average >= 30 && average < 36)) {
      // A temporary overlap with a compositor or a film decode mustn't
      // cause a permanent resolution drop. Cap only after repeated misses.
      index = Math.max(0, index - (average > 43 ? 2 : 1))
      reset()
    } else if (!struggling && index < limit && headroom) {
      if (++steady >= (cost === undefined ? 3 : 2)) {
        index++
        reset()
      }
    } else steady = 0
    slow = count = total = 0
  }
  function size(width: number, height: number, custom: number) {
    const [max, samples] = tiers[index]
    const scale = Math.min(
      2,
      Math.max(1, devicePixelRatio),
      Math.sqrt(((custom ? 1.6 : max) * 1e6) / (width * height)),
    )
    // Keep exact even heights for the compositor and avoid zero-size frames.
    return [
      Math.max(2, Math.round(width * scale * 0.5) * 2),
      Math.max(2, Math.round(height * scale * 0.5) * 2),
      custom || samples,
    ]
  }
  return {
    tick,
    reset,
    size,
    get tier() {
      return index
    },
    get fps() {
      return average ? 1000 / average : 0
    },
  }
}
