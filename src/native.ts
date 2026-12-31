import type { Reel } from './assets'

// HTML video path for browsers without H.264 in WebCodecs. During the tour
// let the hardware clock play frames continuously. Scroll seeks coalesce,
// keeping a complete image on screen even as a new frame seeks.
export function nativeReader(reels: Reel[], url: (reel: Reel) => string, wake: () => void) {
  const failed = new Set<Reel>()
  const still = document.createElement('canvas')
  const context = still.getContext('2d', { alpha: false })
  let copy = -1,
    blocked = false
  type Head = ReturnType<typeof open>
  let active: Head | undefined, next: Head | undefined

  function open(reel: Reel) {
    const video = document.createElement('video')
    const head = {
      reel,
      video,
      rolling: false,
      seeking: -1,
      locked: -1,
      dead: false,
      request: 0,
      local: '',
      buffering: false,
      abort: new AbortController(),
    }
    video.muted = video.defaultMuted = video.playsInline = true
    video.preload = 'auto'
    video.onloadeddata = () => {
      if (head.dead) return
      if (head.seeking < 0 && !head.rolling) head.locked = reel.first
      wake()
    }
    video.onseeked = () => {
      if (head.dead || head.seeking < 0) return
      // A few static hosts accept playback but silently reset any seek to
      // zero. Check the actual clock before tagging the pixels as a match.
      const delta = video.currentTime - (head.seeking - reel.first) / 60
      if (Math.abs(delta) > 2 / reel.fps && (!head.rolling || video.currentTime < 0.01)) {
        void buffer(head)
        return
      }
      head.locked = head.seeking
      head.seeking = -1
      wake()
    }
    video.oncanplay = wake
    video.onerror = () => {
      if (!head.dead) void buffer(head)
    }
    video.src = url(reel)
    video.load()
    return head
  }

  // Only use a local blob if the native transport cannot seek this URL.
  // Keep the current still visible until the replacement video is ready.
  async function buffer(head: Head) {
    if (head.buffering || head.dead) return
    const { video, reel } = head
    head.rolling = false
    head.request++
    head.seeking = head.locked = -1
    video.pause()
    if (head.local) {
      failed.add(reel)
      wake()
      return
    }
    head.buffering = true
    try {
      const response = await fetch(url(reel), { signal: head.abort.signal })
      if (!response.ok) throw Error('Cannot read this film')
      const data = await response.blob()
      if (head.dead) return
      if (data.size !== reel.length) throw Error('Incomplete film')
      head.local = URL.createObjectURL(data.slice(0, data.size, 'video/mp4'))
      video.src = head.local
      video.load()
    } catch {
      if (!head.dead) failed.add(reel)
    } finally {
      head.buffering = false
      if (!head.dead) wake()
    }
  }

  function close(head?: Head) {
    if (!head || head.dead) return
    head.dead = true
    head.abort.abort()
    if (head.local) URL.revokeObjectURL(head.local)
    const v = head.video
    v.onloadeddata = v.onseeked = v.oncanplay = v.onerror = null
    v.pause()
    v.removeAttribute('src')
    v.load()
  }

  function play(head: Head) {
    if (head.rolling || blocked) return
    head.rolling = true
    head.locked = -1
    const attempt = ++head.request
    void head.video.play().catch((error) => {
      if (head.rolling && !head.dead && attempt === head.request) {
        if (error?.name === 'NotAllowedError') blocked = true
        head.rolling = false
        wake()
      }
    })
  }
  function stop() {
    if (!active || !active.rolling) return
    active.rolling = false
    active.request++
    active.video.pause()
    active.video.playbackRate = 1
    active.locked = -1
  }
  function capture(video: HTMLVideoElement, f: number) {
    if (!context || f < 0 || f === copy) return
    if (still.width !== video.videoWidth || still.height !== video.videoHeight) {
      still.width = video.videoWidth
      still.height = video.videoHeight
    }
    context.drawImage(video, 0, 0)
    copy = f
  }
  function seek(head: Head, frame: number) {
    const { video, reel } = head
    if (video.seeking || head.seeking >= 0 || video.readyState < 1) return
    head.seeking = frame
    video.currentTime = (frame - reel.first) / 60 + 0.12 / reel.fps
  }

  function read(reel: Reel, frame: number, playing: boolean) {
    if (failed.has(reel)) return
    if (active?.reel !== reel) {
      close(active)
      if (next?.reel !== reel) close(next)
      active = next?.reel === reel ? next : open(reel)
      next = undefined
      copy = -1
    }
    const head = active,
      v = head.video
    const rolling = playing && !blocked
    if (rolling && !next && reel.last - frame < 87) {
      const after = reels.find((r) => r.first === reel.last)
      if (after && !failed.has(after)) next = open(after)
    }
    const shown =
      reel.first +
      (Math.min(reel.samples.length - 1, Math.max(0, Math.floor(v.currentTime * reel.fps + 0.045))) * 60) /
        reel.fps
    const available = !v.seeking && head.seeking < 0 && v.readyState >= 2
    const mode = 'native' as const
    if (rolling && !head.buffering) {
      play(head)
      if (available) {
        const delta = frame - shown
        if (Math.abs(delta) > 9) {
          capture(v, shown)
          seek(head, frame)
        } else {
          const rate = Math.abs(delta) < 2 ? 1 : 1 + Math.sign(delta) * 0.06
          if (v.playbackRate !== rate) v.playbackRate = rate
          return { source: v, frame: shown, mode }
        }
      }
    } else if (!head.buffering) {
      stop()
      if (available) {
        capture(v, head.locked >= 0 ? head.locked : shown)
        if (head.locked !== frame) seek(head, frame)
        else if (!context) return { source: v, frame, mode }
      }
    }
    if (copy >= reel.first && copy < reel.last && Math.abs(copy - frame) <= 20)
      return { source: still, frame: copy, mode }
  }
  function release() {
    close(active)
    close(next)
    next = active = undefined
    copy = -1
    if (still.width > 1) still.width = still.height = 1
  }
  return { read, stop, release, failed }
}
