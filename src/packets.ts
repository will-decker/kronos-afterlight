import type { Reel } from './assets'

type Packet = { offset: number; frame: number; size: number }
export type Batch = {
  reel: Reel
  chunks: Packet[]
  start: number
  end: number
  source?: Uint8Array
  job?: Job
}
type Job = { groups: Batch[]; controller: AbortController }

// Negative lengths mark keyframes. Packet offsets are local to each group,
// so a single HTTP byte range can start on any independently playable image.
export function packets(reels: Reel[], url: (r: Reel) => string, wake: () => void) {
  const at: (Batch | undefined)[] = []
  const tables = new Map<Reel, Batch[]>()
  for (const reel of reels) {
    const groups: Batch[] = []
    let offset = reel.start
    reel.samples.forEach((bytes, i) => {
      if (bytes < 0) groups.push({ reel, chunks: [], start: offset, end: offset })
      const group = groups[groups.length - 1]
      const frame = reel.first + (i * 60) / reel.fps
      group.chunks.push({ offset: offset - group.start, frame, size: bytes })
      for (let j = 0; j < 60 / reel.fps; j++) at[frame + j] = group
      offset += Math.abs(bytes)
      group.end = offset
    })
    tables.set(reel, groups)
  }

  const jobs = new Set<Job>(),
    full = new Set<Reel>(),
    failed = new Set<Reel>()
  let closed = false
  function finish(job: Job) {
    for (const b of job.groups) if (b.job === job) b.job = undefined
    jobs.delete(job)
  }
  function abort(job: Job) {
    finish(job)
    job.controller.abort()
  }

  async function fill(job: Job, path: string, partial: boolean) {
    const { controller } = job,
      { signal } = controller
    const reel = job.groups[0].reel
    let start = job.groups[0].start,
      end = job.groups[job.groups.length - 1].end
    try {
      const headers = partial ? { Range: 'bytes=' + start + '-' + (end - 1) } : undefined
      const res = await fetch(path, { headers, signal })
      if (signal.aborted) return
      if (res.status === 200) {
        // Hosts without ranges and the single-file edition can return the
        // complete MP4. Still publish each group as soon as its bytes arrive.
        full.add(reel)
        for (const other of jobs) if (other !== job && other.groups[0].reel === reel) abort(other)
        job.groups = tables.get(reel)!
        for (const b of job.groups) b.job = job
        start = 0
        end = reel.length
      } else if (
        !partial ||
        res.status !== 206 ||
        res.headers.get('Content-Range') !== 'bytes ' + start + '-' + (end - 1) + '/' + reel.length
      ) {
        await res.body?.cancel()
        throw Error('No support for this video range')
      }
      const bytes = new Uint8Array(end - start)
      let received = 0,
        cursor = 0
      function append(part: Uint8Array) {
        if (signal.aborted) return
        bytes.set(part, received)
        received += part.byteLength
        let more = false
        for (; cursor < job.groups.length; cursor++) {
          const b = job.groups[cursor]
          if (b.end > start + received) break
          if (b.source) continue
          b.source = bytes.subarray(b.start - start, b.end - start)
          more = true
        }
        if (more) wake()
      }
      if (res.body) {
        const reader = res.body.getReader()
        try {
          while (!signal.aborted) {
            const part = await reader.read()
            if (part.done) break
            append(part.value)
          }
        } finally {
          reader.releaseLock()
        }
      } else append(new Uint8Array(await res.arrayBuffer()))
      if (!signal.aborted && (received !== bytes.byteLength || cursor !== job.groups.length))
        throw Error('Incomplete video')
    } catch {
      if (!signal.aborted) {
        if (partial && !full.has(reel)) full.add(reel)
        else failed.add(reel)
      }
    } finally {
      finish(job)
      if (!closed && !signal.aborted) wake()
    }
  }

  function load(batch: Batch, background = false, reverse = false) {
    if (closed || batch.source || batch.job || failed.has(batch.reel)) return
    // Bound traffic on abrupt direction changes. A new interactive request
    // always takes precedence over speculative reads.
    if (jobs.size >= 2) {
      if (background) return
      abort(jobs.values().next().value!)
    }
    const reel = batch.reel
    const path = url(reel)
    const table = tables.get(reel)!
    const partial = !full.has(reel) && !path.startsWith('data:')
    const groups = partial ? [batch] : table
    if (partial) {
      const direction = reverse ? -1 : 1
      const start = table.indexOf(batch)
      for (let i = start + direction; i >= 0 && i < table.length && groups.length < 7; i += direction) {
        const b = table[i]
        if (b.job || b.source || Math.abs(b.end - batch.end) > 1350000) break
        if (reverse) groups.unshift(b)
        else groups.push(b)
      }
    } else {
      for (const other of jobs) if (other.groups[0].reel === reel) abort(other)
    }
    const job = { controller: new AbortController(), groups }
    for (const b of groups) b.job = job
    jobs.add(job)
    void fill(job, path, partial)
  }
  function prime(frame: number, direction: number) {
    // Check only adjacent groups. A skip straight to a later chapter need
    // not fetch the intervening shots, even in reverse.
    let f = frame
    while (Math.abs(f - frame) < 44) {
      const b = at[f]
      if (!b) return
      if (!b.source && !b.job) {
        load(b, true, direction < 0)
        return
      }
      f = direction < 0 ? b.chunks[0].frame - 1 : b.chunks[b.chunks.length - 1].frame + 60 / b.reel.fps
    }
  }
  function close() {
    closed = true
    for (const job of jobs) abort(job)
    for (const groups of tables.values()) for (const b of groups) b.source = undefined
  }
  return { at, load, prime, close, failed }
}
