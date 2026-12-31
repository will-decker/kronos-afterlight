import { media, photo, type Exposure, type Gate } from './assets'

// Freeze the actual presented frame before yielding. A decoded image may
// be returned to the browser's frame pool on the very next animation tick.
export async function photograph(
  gate: Gate,
  exposure?: Exposure,
  live?: { canvas: HTMLCanvasElement; frame: number },
) {
  const portrait = gate === 'tall'
  const full = exposure && !exposure.strip && exposure.frame > 790
  const image = live?.canvas ?? (full ? exposure.source : await photo(media(gate + '-2.webp')))
  const number = live?.frame ?? (full ? exposure.frame : 1139)
  const w =
    'displayWidth' in image
      ? image.displayWidth
      : 'videoWidth' in image
        ? image.videoWidth
        : 'naturalWidth' in image
          ? image.naturalWidth
          : image.width
  const h =
    'displayHeight' in image
      ? image.displayHeight
      : 'videoHeight' in image
        ? image.videoHeight
        : 'naturalHeight' in image
          ? image.naturalHeight
          : image.height
  const W = portrait ? 1200 : 1400,
    H = portrait ? 1400 : 1200
  const negative = document.createElement('canvas')
  negative.width = W + 112
  negative.height = H + 212
  const ctx = negative.getContext('2d', { alpha: false })!
  ctx.fillStyle = '#f4efe3'
  ctx.fillRect(0, 0, negative.width, negative.height)
  const scale = Math.min(w / W, h / H)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, (w - W * scale) / 2, (h - H * scale) / 2, W * scale, H * scale, 56, 56, W, H)
  // The caption follows the same spaced lettering as the lens housing.
  await document.fonts.load('500 48px Manrope').catch(() => {})
  ctx.fillStyle = '#16191e'
  ctx.font = '500 48px Manrope, Arial, sans-serif'
  ctx.letterSpacing = '6px'
  ctx.fillText('AFTERLIGHT', 56, H + 153)
  ctx.textAlign = 'right'
  ctx.font = '500 27px Manrope, sans-serif'
  ctx.letterSpacing = '5px'
  ctx.fillText('KRONOS  6×7', W + 58, H + 128)
  ctx.letterSpacing = '3px'
  ctx.font = '500 20px Manrope, sans-serif'
  ctx.fillStyle = '#655b51'
  ctx.fillText('FRAME  ' + String(number).padStart(4, '0'), W + 58, H + 165)
  return { image: negative.toDataURL('image/jpeg', 0.96), number }
}
