// A local projection is cropped to a square before it reaches the circular
// opening. The small staging canvas also preserves the last complete video
// frame during a seek. The 3D scene never has to wait for the decoder.
export type Projection = {
  image: HTMLCanvasElement
  video?: HTMLVideoElement
  seek: (p: number) => void
  dispose: () => void
}

export async function loadProjection(
  file: File,
  onFrame: () => void,
  onFailure: () => void,
): Promise<Projection> {
  const isMovie = /^video\/(mp4|webm)$/.test(file.type)
  if (!isMovie && !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Unsupported format')
  const url = URL.createObjectURL(file)
  const image = document.createElement('canvas')
  const video = isMovie ? document.createElement('video') : undefined
  let dead = false
  const dispose = () => {
    if (dead) return
    dead = true
    if (video) {
      video.onseeked = video.onerror = video.onloadeddata = null
      video.removeAttribute('src')
      video.load()
    }
    URL.revokeObjectURL(url)
    image.width = image.height = 1
  }

  try {
    const source = video ?? new Image()
    if (video) {
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('No first frame')), 12000)
        video.onloadeddata = () => {
          clearTimeout(timer)
          resolve()
        }
        video.onerror = () => {
          clearTimeout(timer)
          reject(new Error('Decode failed'))
        }
        video.src = url
        video.load()
      })
      if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('No duration')
    } else if (source instanceof HTMLImageElement) {
      source.src = url
      await source.decode()
    }
    const w = source instanceof HTMLImageElement ? source.naturalWidth : source.videoWidth
    const h = source instanceof HTMLImageElement ? source.naturalHeight : source.videoHeight
    const size = Math.min(w, h)
    if (!size) throw new Error('Empty frame')
    image.width = image.height = Math.min(size, video ? 1080 : 2048)
    const context = image.getContext('2d', { alpha: false })!
    const paint = () =>
      context.drawImage(source, (w - size) / 2, (h - size) / 2, size, size, 0, 0, image.width, image.height)
    paint()
    // Only one seek may be in flight. Direction changes replace the target.
    let desired = 0,
      requested = 0
    function pump() {
      if (!video || dead || video.seeking || Math.abs(desired - requested) < 0.008) return
      requested = desired
      video.currentTime = requested
    }
    if (video) {
      video.onloadeddata = null
      video.onerror = () => {
        if (!dead) onFailure()
      }
      video.onseeked = () => {
        if (dead) return
        if (video.readyState >= 2) {
          paint()
          onFrame()
        }
        pump()
      }
    }
    function seek(position: number) {
      if (!video || position > 0.47) return
      desired = Math.min(1, position / 0.34) * Math.max(0, video.duration - 0.018)
      pump()
    }
    return { image, video, seek, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
