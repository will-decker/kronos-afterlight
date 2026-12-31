import { conserve, media, photo, type Still, type Exposure, type Gate, type Tracks } from './assets'
import { decode } from './decode'
import { hold, lastFrame } from './tour'

// Three high-resolution stops. A single 76-tile contact sheet covers
// fast flings, a slow connection, or a browser with no H.264 support.
export function makeReel(gate: Gate, requestDraw: () => void, first: '0' | '2' = '0') {
  let dead = false,
    sleeping = false,
    loadingTracks = true
  let tracks: Tracks | undefined, player: ReturnType<typeof decode> | undefined
  const assets = new Map<string, Still | undefined>()
  const failed = new Set<string>()
  const wake = () => {
    if (!dead) requestDraw()
  }
  const name = (key: string) => media(gate + '-' + key + '.webp')
  const preload = (key: string) => {
    if (assets.has(key)) return
    assets.set(key, undefined)
    photo(name(key))
      .then((img) => {
        if (dead) return
        assets.set(key, img)
        wake()
      })
      .catch(() => {
        if (dead) return
        failed.add(key)
        if (key === 'fan') document.body.classList.add('no-fan')
        wake()
      })
  }
  // Decode the poster already on screen. A direct visit to the lake must
  // never paint the opening lens while waiting for a water shader.
  const ready = photo(name(first)).then((img) => {
    if (!dead) assets.set(first, img)
  })
  document.body.classList.remove('no-fan')
  const abort = new AbortController()
  fetch(media(gate + '.json'), { signal: abort.signal })
    .then(async (response) => {
      const next: Tracks = await response.json()
      if (dead) return
      tracks = next
      player = decode(tracks.reels, (r) => media(gate + '-r' + r.first + '.mp4'), wake)
      wake()
    })
    .catch(() => {
      /* Stills also work without the camera track. */
    })
    .finally(() => {
      loadingTracks = false
      wake()
    })
  function prepare(f: number, still: boolean) {
    // Orbit, inspection and restored top-of-page loads only need the
    // opening plate. Delay the seek sheet until the film actually moves.
    if (f < 220) preload('0')
    if (!still && f > 0) preload('strip')
    if ((f > 240 && f < 605) || f === hold) {
      preload('1')
      preload('fan')
    }
    if (f > 608) preload('2')
  }
  function sleep() {
    if (!sleeping) player?.free()
    sleeping = true
  }
  function show(f: number, still: boolean, running: boolean): Exposure | undefined {
    prepare(f, still)
    const base = { gate, tracks, fan: assets.get('fan'), strip: false }
    const high = !still && !conserve()
    let roll
    if (!high || (f === lastFrame && !failed.has('2'))) {
      sleep()
    } else if (running || f > 0) {
      sleeping = false
      roll = player?.read(f, running && f !== hold)
    } else player?.stop()
    // In Data Saver and on devices without either video decoder, give
    // the final chapter the sharp lake plate when the framing has settled.
    const lake =
      f === lastFrame || (f > 963 && !roll && (!high || !player || player.missing(f))) || (still && f > 830)
    const stop = f === 0 ? '0' : f === hold ? '1' : lake ? '2' : ''
    if (stop && assets.get(stop))
      return { ...base, frame: stop === '2' ? lastFrame : f, source: assets.get(stop)!, mode: 'plate' }
    if (roll) return { ...base, ...roll }
    if (f < 18 && assets.get('0')) return { ...base, frame: 0, source: assets.get('0')!, mode: 'plate' }
    const strip = assets.get('strip')
    if (!still && strip) {
      return {
        ...base,
        frame: Math.min(75, Math.round(f / 15)) * 15,
        source: strip,
        strip: true,
        mode: 'strip',
      }
    }
    // During the very first request keep the current photograph in view.
    const nearest = [0, hold, lastFrame]
      .map((frame, i) => ({ frame, source: assets.get(String(i)) }))
      .filter((entry) => entry.source)
      .sort((a, b) => Math.abs(a.frame - f) - Math.abs(b.frame - f))[0]
    if (nearest) return { ...base, frame: nearest.frame, source: nearest.source!, mode: 'plate' }
  }
  function dispose() {
    dead = true
    abort.abort()
    player?.close()
    assets.clear()
  }
  function cue() {
    if (conserve()) return true
    if (loadingTracks) return false
    if (!tracks?.reels.length) return true
    sleeping = false
    return !!player?.read(0)
  }
  return {
    gate,
    ready,
    show,
    dispose,
    cue,
    sleep,
    stop: () => player?.stop(),
    get tracks() {
      return tracks
    },
    get loadingTracks() {
      return loadingTracks
    },
  }
}
