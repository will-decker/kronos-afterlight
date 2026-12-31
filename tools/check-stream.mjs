// Run against a controlled byte stream. No browser, GPU or network needed.
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { build } from 'esbuild'
const code = await build({
  entryPoints: ['src/packets.ts'],
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
})
const { packets } = await import(
  'data:text/javascript;base64,' + Buffer.from(code.outputFiles[0].contents).toString('base64')
)

// Sixty-four groups. Each begins with an independent keyframe, followed
// by one smaller frame. One byte of header and an unindexed byte of tail.
const samples = Array.from({ length: 64 }, () => [-9, 5]).flat()
const bytes = Uint8Array.from({ length: 2 + 14 * 64 }, (_, i) => (i * 47 + 251) % 256)
const wide = { first: 0, last: 128, fps: 60, length: bytes.length, start: 1, samples }
const preview = { ...wide, first: 128, last: 384, fps: 30 }
const original = globalThis.fetch
const queue = []
let notifications = 0
const open = (path = 'film') =>
  packets(
    [wide, preview],
    () => path,
    () => notifications++,
  )
const same = (batch) => assert.deepEqual(batch.source, bytes.slice(batch.start, batch.end))
globalThis.fetch = (path, options) =>
  new Promise((resolve, reject) => {
    queue.push({ path, ...options, resolve })
    options.signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
  })

try {
  const stream = open()
  assert.equal(stream.at[0], stream.at[1])
  assert.notEqual(stream.at[1], stream.at[2])
  assert.equal(stream.at[128], stream.at[131])
  assert.equal(stream.at[383].chunks.at(-1).frame, 382)
  assert.deepEqual(
    stream.at[130].chunks.map((c) => c.offset),
    [0, 9],
  )
  // A single frozen frame must not wait until all seven groups arrive.
  stream.load(stream.at[14])
  stream.load(stream.at[15])
  assert.equal(queue.length, 1)
  const first = queue.shift()
  assert.equal(first.headers.Range, 'bytes=99-196')
  let controller
  first.resolve(
    new Response(
      new ReadableStream({
        start(c) {
          controller = c
        },
      }),
      {
        status: 206,
        headers: { 'Content-Range': 'bytes 99-196/' + bytes.length },
      },
    ),
  )
  controller.enqueue(bytes.slice(99, 112))
  await tick()
  assert.equal(stream.at[14].source, undefined)
  controller.enqueue(bytes.slice(112, 113))
  await tick()
  same(stream.at[14])
  assert.equal(stream.at[16].source, undefined)
  assert.equal(notifications, 1)
  controller.enqueue(bytes.slice(113, 197))
  controller.close()
  await tick()
  for (let i = 14; i < 28; i++) same(stream.at[i])
  // Reverse prefetch stops at the first cached group.
  stream.load(stream.at[32], false, true)
  assert.equal(queue[0].headers.Range, 'bytes=197-238')
  stream.load(stream.at[50])
  stream.load(stream.at[93], true)
  assert.equal(queue.length, 2)
  stream.load(stream.at[93])
  assert.equal(queue.shift().signal.aborted, true)
  assert.ok(queue.every((q) => !q.signal.aborted))
  stream.close()
  assert.ok(queue.splice(0).every((q) => q.signal.aborted))
  await tick()
  assert.ok(stream.at.every((b) => !b.source && !b.job))
  assert.equal(stream.failed.size, 0)

  for (const status of [200, 416, 206]) {
    const host = open()
    host.load(host.at[29])
    const req = queue.shift()
    if (status !== 200) {
      req.resolve(new Response(bytes, { status }))
      await tick()
      assert.equal(host.at[29].source, undefined)
      host.load(host.at[29])
      const retry = queue.shift()
      assert.equal(retry.headers, undefined)
      retry.resolve(new Response(bytes))
    } else {
      host.load(host.at[72])
      req.resolve(new Response(bytes))
      await tick()
      assert.ok(queue.shift().signal.aborted)
    }
    await tick()
    for (let i = 0; i < 128; i++) same(host.at[i])
    assert.equal(host.failed.size, 0)
    host.close()
  }
  const file = open('data:video/mp4;base64,...')
  file.load(file.at[200])
  assert.equal(queue[0].headers, undefined)
  queue.shift().resolve(new Response(bytes))
  await tick()
  same(file.at[128])
  same(file.at[383])
  file.close()

  const gone = open()
  for (let i = 0; i < 2; i++) {
    gone.load(gone.at[11])
    queue.shift().resolve(new Response(null, { status: 404 }))
    await tick()
  }
  assert.ok(gone.failed.has(wide))
  gone.load(gone.at[11])
  assert.equal(queue.length, 0)
  gone.close()
  console.log(
    'Streaming checked. Progressive delivery, 30/60 Hz indexing, reversal, cancellation, full files and bad ranges passed.',
  )
} finally {
  globalThis.fetch = original
}
