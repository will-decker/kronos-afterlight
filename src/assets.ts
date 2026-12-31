export type Gate = 'wide' | 'tall'
declare global {
  interface Window {
    __krMedia?: Record<string, string>
  }
}
export const media = (name: string) => window.__krMedia?.[name] ?? './media/' + name
export const flags = new URLSearchParams(location.search)
export const conserve = () =>
  flags.has('lite') ||
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
export async function photo(src: string) {
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  await img.decode()
  return img
}
// Upload the decoded element directly. In WebKit an intermediate
// ImageBitmap sometimes uploaded as transparent black without a GL error.
export type Still = HTMLImageElement
export type Asset = Still | HTMLVideoElement | HTMLCanvasElement | VideoFrame
export type Reel = {
  first: number
  last: number
  fps: number
  start: number
  length: number
  codec: string
  config: string
  samples: number[]
}
export type Tracks = {
  width: number
  height: number
  rim: number[][]
  orbit?: number[][]
  hits: number[][]
  strikes: number[]
  reels: Reel[]
}
export type Exposure = {
  source: Asset
  gate: Gate
  frame: number
  tracks?: Tracks
  fan?: Still
  strip: boolean
  mode: 'plate' | 'strip' | 'native' | 'codecs'
}
