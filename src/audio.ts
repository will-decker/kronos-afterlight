import { media } from './assets'

// A short cloth rush precedes each stop. The two catches excite different metal resonances.
// Schedule the transients on the audio clock so graphics frame rate cannot merge them.
export function transportAudio() {
  let context: AudioContext | undefined, output: GainNode | undefined, noise: AudioBuffer | undefined
  let enabled = false
  let room: AudioBuffer | undefined,
    requested = false
  let voice: { start: number; player: AudioBufferSourceNode; mix: GainNode } | undefined
  let surf: { player: AudioBufferSourceNode; mix: GainNode } | undefined
  let shallows: AudioBuffer | undefined
  let lastTouch = -1
  let lastSplash = -1
  let hand: { yaw: number; tilt: number; time: number; teeth: number } | undefined
  let mark = 0
  function load() {
    if (requested || !context) return
    requested = true
    const ctx = context
    fetch(media('room.m4a'))
      .then((response) => response.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        room = buffer
      })
      .catch(() => {
        /* Keep the mechanical foley if this browser has no AAC. */
      })
  }
  // Continue the film's own foley when the visitor holds at the lake.
  // The two ends overlap with an equal-power fade to avoid a loop click.
  function water(on: boolean) {
    if (!context || !output) return
    const now = context.currentTime
    if (!on || !enabled) {
      if (surf) {
        surf.mix.gain.cancelScheduledValues(now)
        surf.mix.gain.setTargetAtTime(0, now, 0.073)
        surf.player.stop(now + 0.51)
        surf = undefined
      }
      return
    }
    if (surf || !room || room.duration < 16.5) return
    if (!shallows) {
      const hz = room.sampleRate,
        start = Math.round(hz * 13.31)
      const n = Math.round(hz * 2.403),
        overlap = Math.round(hz * 0.702)
      shallows = context.createBuffer(room.numberOfChannels, n, hz)
      for (let k = 0; k < room.numberOfChannels; k++) {
        const field = room.getChannelData(k),
          data = shallows.getChannelData(k)
        data.set(field.subarray(start + overlap, start + overlap + n))
        for (let i = 0; i < overlap; i++) {
          const mix = ((i + 0.5) * Math.PI) / (2 * overlap)
          const index = n - overlap + i
          data[index] = data[index] * Math.cos(mix) + field[start + i] * Math.sin(mix)
        }
      }
    }
    const player = context.createBufferSource(),
      mix = context.createGain()
    player.buffer = shallows
    player.loop = true
    player.playbackRate.value = 0.904
    mix.gain.setValueAtTime(0, now)
    mix.gain.setTargetAtTime(0.82, now, 0.33)
    player.connect(mix).connect(output)
    player.start(now)
    player.onended = () => {
      player.disconnect()
      mix.disconnect()
    }
    surf = { player, mix }
  }
  function stop() {
    water(false)
    if (!context || !voice) return
    const now = context.currentTime
    voice.mix.gain.cancelScheduledValues(now)
    voice.mix.gain.setTargetAtTime(0, now, 0.018)
    voice.player.stop(now + 0.12)
    voice = undefined
  }
  function sync(time: number, rolling: boolean) {
    if (!context || !output || !enabled || !room || !rolling || time >= room.duration - 0.02) return stop()
    const now = context.currentTime
    if (voice && Math.abs(now - voice.start - time) < 0.13) return
    stop()
    const player = context.createBufferSource(),
      mix = context.createGain()
    player.buffer = room
    mix.gain.setValueAtTime(0, now)
    mix.gain.linearRampToValueAtTime(1.34, now + 0.06)
    player.connect(mix).connect(output)
    player.onended = () => {
      player.disconnect()
      mix.disconnect()
    }
    player.start(now, time)
    voice = { start: now - time, player, mix }
  }
  // Short overlapping pieces of the original field sound under the hand
  // on manual travel. Keep the attack and release clear of the edit.
  function scrub(t: number) {
    if (!context || !output || !enabled || !room || voice) return
    const now = context.currentTime
    if (now - lastTouch < 0.107) return
    lastTouch = now
    const part = context.createBufferSource(),
      mix = context.createGain()
    part.buffer = room
    mix.gain.setValueAtTime(0, now)
    mix.gain.linearRampToValueAtTime(0.62, now + 0.058)
    mix.gain.linearRampToValueAtTime(0, now + 0.254)
    part.connect(mix).connect(output)
    part.onended = () => {
      part.disconnect()
      mix.disconnect()
    }
    part.start(now, Math.max(0, Math.min(room.duration - 0.28, t - 0.04)), 0.26)
  }

  function unlock() {
    if (!enabled || !window.AudioContext) return
    if (!context) {
      try {
        context = new AudioContext()
      } catch {
        return
      }
      output = context.createGain()
      output.gain.value = 0.65
      output.connect(context.destination)
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.18), context.sampleRate)
      const samples = noise.getChannelData(0)
      let seed = 701
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        samples[i] = (seed / 4294967296) * 2 - 1
      }
    }
    if (context.state === 'suspended') void context.resume().catch(() => {})
  }
  function burst(at: number, length: number, hz: number, level: number, q: number) {
    if (!context || !noise || !output) return
    const source = context.createBufferSource(),
      filter = context.createBiquadFilter(),
      amp = context.createGain()
    source.buffer = noise
    filter.type = 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = q
    amp.gain.setValueAtTime(0.0001, at)
    amp.gain.exponentialRampToValueAtTime(level, at + 0.0015)
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length)
    source.connect(filter).connect(amp).connect(output)
    source.start(at)
    source.stop(at + length + 0.002)
    source.onended = () => {
      source.disconnect()
      filter.disconnect()
      amp.disconnect()
    }
  }
  function ring(at: number, length: number, hz: number, level: number) {
    if (!context || !output) return
    const source = context.createOscillator(),
      amp = context.createGain()
    source.frequency.setValueAtTime(hz, at)
    source.frequency.exponentialRampToValueAtTime(hz * 0.8, at + length)
    amp.gain.setValueAtTime(0.0001, at)
    amp.gain.exponentialRampToValueAtTime(level, at + 0.0012)
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length)
    source.connect(amp).connect(output)
    source.start(at)
    source.stop(at + length + 0.002)
    source.onended = () => {
      source.disconnect()
      amp.disconnect()
    }
  }
  // The drag is a finger moving over the knurl. A very quiet brush
  // follows travel, with a low catch at equal angular intervals. Use
  // distance instead of event count so 60 and 120 Hz feel the same.
  function turn(pose?: { yaw: number; tilt: number }) {
    if (!pose || !enabled || !context || !noise || !output) {
      hand = undefined
      return
    }
    const now = context.currentTime
    if (!hand || now - hand.time > 0.24) {
      hand = { ...pose, time: now, teeth: 0 }
      return
    }
    const dt = now - hand.time
    if (dt < 0.033) return
    const dx = pose.yaw - hand.yaw
    const swing = Math.atan2(Math.sin(dx), Math.cos(dx))
    const distance = Math.hypot(swing, pose.tilt - hand.tilt)
    const pace = Math.min(1, Math.sqrt(distance / dt) * 0.68)
    const amplitude = pace * 3.55
    hand = { ...pose, time: now, teeth: hand.teeth + distance }
    if (distance < 0.001) return
    const at = now + 0.003
    if (room) {
      // A moving window through the low cloth and bearing sounds of the
      // original take. Limit the range to the interval before the latch.
      const source = context.createBufferSource(),
        envelope = context.createGain()
      source.buffer = room
      source.playbackRate.value = 0.72 + 0.25 * pace
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(0.33 * amplitude, at + 0.036)
      envelope.gain.linearRampToValueAtTime(0, at + 0.105)
      source.connect(envelope).connect(output)
      source.start(at, 0.34 + ((now * 0.9 + 0.049 * Math.cos(now * 2.67)) % 1.01), 0.112)
      source.onended = () => {
        source.disconnect()
        envelope.disconnect()
      }
    }
    if (hand.teeth < Math.PI / 12) return
    hand.teeth %= Math.PI / 12
    const takes = [0.439, 0.605, 0.756, 0.881, 1.038, 1.205]
    mark = (mark + (swing < 0 ? takes.length - 1 : 1)) % takes.length
    if (room) {
      const source = context.createBufferSource(),
        gain = context.createGain()
      source.buffer = room
      source.playbackRate.value = 0.92 + pace * 0.23
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.55 * amplitude, at + 0.016)
      gain.gain.linearRampToValueAtTime(0, at + 0.101)
      source.connect(gain).connect(output)
      source.start(at, takes[mark], 0.125)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
      }
    }
    // The damping grease softens the leading edge of each detent.
    burst(at + 0.006, 0.017, 2567 + mark * 47, 0.14 * amplitude, 1.12)
    ring(at + 0.006, 0.031, 443 + mark * 4, 0.018 * amplitude)
    burst(at + 0.015, 0.024, 1131, 0.086 * amplitude, 1.4)
  }
  // A brief, rising bubble and a little surface hiss. Its position
  // follows the strike, while the larger waves stay in the stereo field.
  function splash(x: number, y: number) {
    if (!context || !output || !enabled) return
    const now = context.currentTime
    if (now - lastSplash < 0.11) return
    lastSplash = now
    const level = Math.min(1.15, 0.4 + 1.85 * Math.max(0, y - 0.6))
    const pitch = 0.93 + 0.14 * Math.sin(11.2 * now + 6.7 * x)
    burst(now, 0.119, 1005 * pitch, 0.173 * level, 1.2)
    burst(now + 0.017, 0.146, 3320 * pitch, 0.088 * level, 0.827)
    burst(now + 0.052, 0.127, 1875, 0.044 * level, 1.125)
    for (const [lag, hz, duration, volume] of [
      [0.006, 278, 0.083, 0.052],
      [0.022, 655, 0.069, 0.037],
      [0.071, 918, 0.047, 0.018],
      [0.14, 1194, 0.032, 0.011],
    ]) {
      const source = context.createOscillator(),
        gain = context.createGain()
      const t = now + lag
      source.frequency.setValueAtTime(hz * pitch, t)
      source.frequency.exponentialRampToValueAtTime(1.81 * hz * pitch, t + duration)
      gain.gain.setValueAtTime(0.00001, t)
      gain.gain.exponentialRampToValueAtTime(volume * level, t + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.00001, t + duration)
      source.connect(gain)
      const pan = context.createStereoPanner?.()
      if (pan) {
        pan.pan.value = Math.max(-0.85, Math.min(0.85, 1.65 * (x - 0.5)))
        gain.connect(pan).connect(output)
      } else gain.connect(output)
      source.start(t)
      source.stop(t + duration + 0.004)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        pan?.disconnect()
      }
    }
  }
  return {
    unlock,
    water,
    splash,
    sync,
    stop,
    scrub,
    turn,
    get enabled() {
      return enabled
    },
    toggle() {
      enabled = !enabled
      hand = undefined
      if (enabled) {
        unlock()
        load()
      } else stop()
      if (context && output) output.gain.setTargetAtTime(enabled ? 0.65 : 0, context.currentTime, 0.003)
      return enabled
    },
    ratchet(count: number, cocked: boolean) {
      if (!enabled || !context) return
      const now = context.currentTime + 0.003
      const n = Math.min(6, count),
        gap = 0.037 / Math.max(1, n)
      for (let i = 0; i < n; i++) burst(now + i * gap, 0.016, 2350 + i * 65, 0.26, 0.85)
      if (cocked) {
        burst(now + 0.012, 0.035, 1620, 0.37, 0.65)
        ring(now + 0.012, 0.028, 465, 0.07)
      }
    },
    fire(exposure: number, traverse: number, lag: number, rate: number) {
      if (!enabled || !context) return
      const now = context.currentTime + 0.006
      burst(now, 0.019, 3100, 0.36, 0.75)
      for (const [delay, frequency, strength] of [
        [0, 1180, 0.82],
        [exposure, 870, 1],
      ]) {
        const start = now + (lag + delay) / rate,
          stop = start + traverse / rate
        burst(start, 0.04, 2100, 0.24, 0.5)
        burst(stop, 0.051, frequency * 1.65, strength, 0.65)
        ring(stop, 0.061, frequency * 0.36, strength * 0.15)
        ring(stop + 0.002, 0.026, frequency * 1.16, strength * 0.052)
      }
    },
  }
}
