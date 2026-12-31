// A paired WebGPU experiment. Keep the camera, rays, textures and device fixed.
// Compare two generated shaders with and without the private wave array.
// Measure queue completion in batches. Never use these numbers as presentation FPS.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'

const dir = '.studio/qa/bands'
execFileSync(process.execPath, ['tools/shore.mjs', '--check', '--control'], { stdio: 'inherit' })
const control = readFileSync(dir + '/literal.wgsl', 'utf8')
assert.match(control, /var \w+: array<WaveBand, 22> = wind/)
const { outputFiles } = await build({
  stdin: {
    contents:
      readFileSync('src/shore/gpu.ts', 'utf8') +
      "\nexport {vertex,valley,fragment,bank}; export {look} from './camera';",
    resolveDir: resolve('src/shore'),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Shore',
})
const server = await preview({
  preview: { host: '127.0.0.1', port: 5271, strictPort: true },
  logLevel: 'error',
})
const errors = []
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  })
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/measure', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><head><link rel="icon" href="data:,"></head><body></body></html>',
    }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'measure')
  await page.addScriptTag({ content: outputFiles[0].text })
  const result = await page.evaluate(async (control) => {
    const { vertex, valley, fragment, bank, look } = window.Shore
    const adapter = await navigator.gpu?.requestAdapter()
    if (!adapter || adapter.info?.isFallbackAdapter) throw Error('A hardware WebGPU adapter is required')
    const vendor = adapter.info?.vendor
    const architecture = adapter.info?.architecture
    const device = await adapter.requestDevice()
    const { queue } = device
    const errors = []
    device.onuncapturederror = (e) => errors.push(e.error.message)
    const image = new Image()
    image.src = './media/valley.webp'
    await image.decode()
    const w = 1440,
      h = 900,
      samples = 4,
      frames = 20,
      pairs = 10
    const texture = valley(device, image)
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' })
    const params = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    const wind = device.createBuffer({
      size: bank.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    queue.writeBuffer(wind, 0, bank)
    const format = navigator.gpu.getPreferredCanvasFormat()
    const output = device.createTexture({
      size: [w, h],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    })
    const target = output.createView()
    const vs = device.createShaderModule({ code: vertex })
    const programs = {}
    for (const [name, code] of Object.entries({ literal: control, uniform: fragment })) {
      const module = device.createShaderModule({ code })
      const failures = (await module.getCompilationInfo()).messages.filter((e) => e.type === 'error')
      if (failures.length) throw Error(failures.map((e) => e.message).join('\n'))
      const pipe = await device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module: vs, entryPoint: 'screen' },
        fragment: { module, entryPoint: 'main', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      })
      const entries = [
        { binding: 0, resource: { buffer: params } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: sampler },
      ]
      if (name === 'uniform') entries.push({ binding: 3, resource: { buffer: wind } })
      const group = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries })
      programs[name] = { pipe, group }
    }
    const poses = Array.from({ length: frames }, (_, i) => {
      const p = new Float32Array(32)
      look(p, 'wide', 1139, 0.16, -0.1, w, h, (1139 + i) / 60, samples)
      return p
    })
    function draw({ pipe, group }, i) {
      queue.writeBuffer(params, 0, poses[i])
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      })
      pass.setPipeline(pipe)
      pass.setBindGroup(0, group)
      pass.draw(3)
      pass.end()
      queue.submit([encoder.finish()])
    }
    const elapsed = { literal: [], uniform: [] }
    await queue.onSubmittedWorkDone()
    for (let round = -2; round < pairs; round++) {
      for (const name of round % 2 ? ['uniform', 'literal'] : ['literal', 'uniform']) {
        const program = programs[name]
        const start = performance.now()
        for (let i = 0; i < frames; i++) draw(program, i)
        await queue.onSubmittedWorkDone()
        if (round >= 0) elapsed[name].push((performance.now() - start) / frames)
      }
    }
    const bytesPerRow = Math.ceil((w * 4) / 256) * 256
    const buffer = device.createBuffer({
      size: bytesPerRow * h,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    async function read(program, i) {
      draw(program, i)
      const command = device.createCommandEncoder()
      command.copyTextureToBuffer({ texture: output }, { buffer, bytesPerRow }, [w, h])
      queue.submit([command.finish()])
      await buffer.mapAsync(GPUMapMode.READ)
      const bytes = new Uint8Array(buffer.getMappedRange()).slice()
      buffer.unmap()
      return bytes
    }
    const differences = []
    for (const i of [0, Math.floor(frames / 2), frames - 1]) {
      const a = await read(programs.literal, i),
        b = await read(programs.uniform, i)
      let sum = 0,
        max = 0,
        pixels = 0,
        luma = 0
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const start = y * bytesPerRow + x * 4
          let changed = false
          for (let c = 0; c < 3; c++) {
            const v = Math.abs(a[start + c] - b[start + c])
            sum += v
            max = Math.max(max, v)
            if (v) changed = true
            luma += b[start + c]
          }
          pixels += +changed
        }
      if (luma < w * h * 3 * 4) throw Error('Blank control')
      differences.push({ i, meanRGB: sum / (w * h * 3), maxChannelDifference: max, pixelsChanged: pixels })
    }
    await queue.onSubmittedWorkDone()
    device.destroy()
    return {
      vendor,
      architecture,
      w,
      h,
      samples,
      format,
      framesPerBatch: frames,
      pairs,
      bytes: bank.byteLength,
      elapsed,
      differences,
      errors,
    }
  }, control)
  assert.deepEqual(errors.concat(result.errors), [])
  const median = (a) => {
    const b = a.slice().sort((a, b) => a - b)
    return (b[Math.floor(b.length / 2)] + b[Math.floor((b.length - 1) / 2)]) / 2
  }
  const { uniform, literal } = result.elapsed
  const round = (x) => +x.toFixed(4)
  const stats = {
    browser: browser.version(),
    shader: createHash('sha256')
      .update(readFileSync('src/shore/programs/wgsl.ts'))
      .digest('hex')
      .slice(0, 16),
    control: createHash('sha256').update(control).digest('hex').slice(0, 16),
    metric:
      'Milliseconds per offscreen draw, including submission and batched queue completion. No presentation or readback in timed batches.',
    medianLiteralMs: round(median(literal)),
    medianUniformMs: round(median(uniform)),
    medianPairedReductionPct: round(100 * median(literal.map((v, i) => 1 - uniform[i] / v))),
    uniformFasterPairs: literal.filter((v, i) => v > uniform[i]).length,
    ...result,
    elapsed: { uniform: uniform.map(round), literal: literal.map(round) },
  }
  console.log(stats)
  writeFileSync(dir + '/report.json', JSON.stringify(stats, null, 2) + '\n')
  assert.ok(
    stats.differences.every((d) => d.meanRGB < 0.5),
    'Unexpected image difference',
  )
} finally {
  await browser?.close()
  await server.close()
}
