import { flags, type Asset, type Reel } from './assets'
import { nativeReader } from './native'
import { packets, type Batch } from './packets'

type Display = { source: Asset; frame: number; mode: 'native' | 'codecs' }
const first = (batch: Batch) => batch.chunks[0].frame
const last = (batch: Batch) => batch.chunks[batch.chunks.length - 1].frame

export function decode(reels: Reel[], url: (r: Reel) => string, wake: () => void) {
  const source = packets(reels, url, wake)
  const { at } = source
  const native = nativeReader(reels, url, wake)
  // At most two complete groups plus the incoming one, even after reversing.
  const cache = new Map<Batch, VideoFrame[]>()
  let decoder: VideoDecoder | undefined,
    config = ''
  let busy: Batch | undefined,
    target = -1,
    direction = 1,
    epoch = 0
  let fallback = flags.has('native') || typeof VideoDecoder === 'undefined'
  function free() {
    epoch++
    if (decoder && decoder.state !== 'closed') decoder.close()
    config = ''
    decoder = busy = undefined
    cache.forEach((frames) => frames.forEach((frame) => frame.close()))
    cache.clear()
    native.release()
    target = -1
  }
  function useNative() {
    if (fallback) return
    fallback = true
    source.close()
    free()
    wake()
  }
  function queue(batch: Batch) {
    if (busy || fallback || cache.has(batch)) return
    const bytes = batch.source
    if (!bytes) return source.load(batch)
    const ticket = epoch
    busy = batch
    const frames: VideoFrame[] = []
    try {
      if (!decoder) {
        decoder = new VideoDecoder({
          error: () => {
            if (epoch === ticket) useNative()
          },
          output: (frame) => {
            if (epoch !== ticket || !busy) return frame.close()
            cache.get(busy)!.push(frame)
          },
        })
      }
      if (config !== batch.reel.config) {
        config = batch.reel.config
        decoder.configure({
          codec: batch.reel.codec,
          description: Uint8Array.from(atob(config), (c) => c.charCodeAt(0)),
          optimizeForLatency: true,
        })
      }
      cache.set(batch, frames)
      for (const { frame, offset, size } of batch.chunks) {
        decoder.decode(
          new EncodedVideoChunk({
            type: size < 0 ? 'key' : 'delta',
            timestamp: frame * 1000,
            data: bytes.subarray(offset, offset + Math.abs(size)),
          }),
        )
      }
      decoder
        .flush()
        .then(() => {
          if (epoch !== ticket) return
          busy = undefined
          if (frames.length !== batch.chunks.length) return useNative()
          const distance = (b: Batch) =>
            b === at[target] ? -2 : b === batch ? -1 : Math.max(first(b) - target, target - last(b), 0)
          const sorted = [...cache.keys()].sort((a, b) => distance(a) - distance(b))
          for (const old of sorted.slice(2)) {
            cache.get(old)!.forEach((frame) => frame.close())
            cache.delete(old)
          }
          wake()
        })
        .catch(() => {
          if (epoch === ticket) useNative()
        })
    } catch {
      useNative()
    }
  }
  function read(frame: number, playing = false): Display | undefined {
    const batch = at[frame]
    if (!batch) return
    const { reel } = batch
    frame -= (frame - reel.first) % (60 / reel.fps)
    if (fallback) return native.read(reel, frame, playing)
    if (source.failed.has(reel) && !batch.source) return
    if (target !== frame && target >= 0) direction = Math.sign(frame - target)
    target = frame
    if (batch.source) source.prime(target, direction)
    if (!cache.has(batch)) queue(batch)
    else if (!busy) {
      const ahead = at[target + direction * 6]
      if (ahead && ahead !== batch) queue(ahead)
    }
    let nearest: VideoFrame | undefined,
      delta = 16
    for (const frames of cache.values()) {
      for (const image of frames) {
        const d = Math.abs(image.timestamp / 1000 - target)
        if (d < delta) {
          nearest = image
          delta = d
        }
      }
    }
    if (nearest) return { source: nearest, frame: nearest.timestamp / 1000, mode: 'codecs' }
  }
  function close() {
    free()
    source.close()
  }
  function missing(frame: number) {
    const batch = at[frame]
    if (!batch) return true
    return fallback ? native.failed.has(batch.reel) : source.failed.has(batch.reel) && !batch.source
  }
  return { read, free, close, stop: native.stop, missing }
}
