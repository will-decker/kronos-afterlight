// All positions are relative to this sticky section. The optical hold lasts
// from 23% to 27%. Both ends must rejoin the same exposure on reverse.
export const stops = [4, 5.6, 8, 11, 16, 22]
export const names = ['The Lens', 'The Spectrum', 'Afterlight', 'The Iris', 'The Glass', 'The Camera']
export const destinations = [0, 0.25, 0.486, 0.647, 0.813, 1]
export const boundaries = [-0.15, 0.139, 0.338, 0.545, 0.724, 0.904, 1.13]
export const hold = 524,
  lastFrame = 1139,
  handoff = 0.516
export const duration = 36
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const mix = (x: number, y: number, p: number) => x + (y - x) * p
export const ratio = (a: number, b: number, x: number) => clamp((x - a) / (b - a))
export const ramp = (a: number, b: number, x: number) => {
  const k = ratio(a, b, x)
  return k * k * (3 - 2 * k)
}
export const chapter = (p: number) => boundaries.findIndex((n) => p < n) - 1
export const baseFrame = (p: number) =>
  Math.round(hold * ratio(0, 0.23, p) + (lastFrame - hold) * ratio(0.27, handoff, p))
export const cameraPath = (p: number) =>
  p <= 0.647
    ? 0.32 * ratio(handoff, 0.647, p)
    : p <= 0.813
      ? 0.32 + 0.32 * ratio(0.647, 0.813, p)
      : 0.64 + 0.36 * ratio(0.813, 1, p)
export function caption(p: number, id: number) {
  const range = [
    [0, 0.047, 0.093],
    [0.172, 0.264, 0.302],
    [0.39, 0.503, 0.539],
    [0.573, 0.688, 0.724],
    [0.741, 0.864, 0.899],
    [0.911, 1.07, 1.12],
  ][id]
  const intro = id === 0 ? 1 : ramp(range[0], range[0] + 0.028, p)
  const exit = ramp(range[1], range[2], p)
  return { opacity: intro - exit, offset: (1 - intro - exit) * 14 }
}
const mark = hold / 60
// A full second of real time is a second of Bloodshot, except at the
// spectrum freeze where we show an example of the visitor's own gesture.
export function sampleTour(seconds: number) {
  const t = clamp(seconds, 0, duration)
  const move = (a: number, b: number) => ramp(a, b, t)
  const film = clamp(t - clamp(t - mark, 0, 2), 0, 19)
  const before =
    0.23 * ratio(0, mark, t) + 0.04 * ratio(mark, mark + 2, t) + (handoff - 0.27) * ratio(mark + 2, 21, t)
  const position =
    before + (0.647 - handoff) * move(21, 24.48) + 0.166 * move(26.9, 29.78) + 0.187 * move(31.86, 34.45)
  const width =
    1 -
    0.62 * move(mark, mark + 0.46) +
    1.19 * move(mark + 0.46, mark + 1.37) -
    0.57 * move(mark + 1.37, mark + 2)
  const open = move(24.48, 25.42) - move(25.76, 26.9)
  const rack = move(29.78, 30.7) - move(30.73, 31.86)
  const orbit = move(33.75, 35.06) - move(35.08, 36)
  return {
    position: clamp(position),
    film,
    freeze: t >= mark && t < mark + 2,
    width,
    open,
    rack,
    orbit,
    rays: t >= 28.82 && t < 32.2,
  }
}
export function timeForPosition(p: number) {
  if (p <= 0.0001 || p >= 0.9995) return 0
  let a = 0,
    b = duration
  for (let i = 0; i < 25; i++) {
    const t = (a + b) / 2
    if (sampleTour(t).position < p) a = t
    else b = t
  }
  return b
}
