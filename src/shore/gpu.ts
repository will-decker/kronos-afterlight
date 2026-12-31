/// <reference types="@webgpu/types" />
import fragment, { bank } from './programs/wgsl'
import type { Surface } from './surface'

const vertex = `
struct Vertex { @builtin(position) position:vec4f, @location(0) st:vec2f }
@vertex fn screen(@builtin(vertex_index) index:u32)->Vertex{
  let q=vec2f(f32((index<<1u)&2u), f32(index&2u));
  return Vertex(vec4f(q*2.-1.,0.,1.), vec2f(q.x,1.-q.y));
}
`

// Our far wall is a single surveyed plate. Only its reflected rays use mips.
// Build them once, without a runtime dependency or a full-resolution readback.
function valley(device: GPUDevice, image: HTMLImageElement) {
  const width = image.naturalWidth,
    height = image.naturalHeight
  const mipLevelCount = 5
  const t = device.createTexture({
    label: 'KRONOS • Alpine light',
    size: [width, height],
    mipLevelCount,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  device.queue.copyExternalImageToTexture({ source: image }, { texture: t }, [width, height])
  const reduced = document.createElement('canvas')
  const g = reduced.getContext('2d', { alpha: false })!
  for (let level = 1; level < mipLevelCount; level++) {
    reduced.width = width >> level
    reduced.height = height >> level
    g.imageSmoothingQuality = 'high'
    g.drawImage(image, 0, 0, reduced.width, reduced.height)
    device.queue.copyExternalImageToTexture({ source: reduced }, { texture: t, mipLevel: level }, [
      reduced.width,
      reduced.height,
    ])
  }
  return t
}

export async function webgpu(plate: HTMLImageElement, onLoss: () => void): Promise<Surface> {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter || adapter.info?.isFallbackAdapter) throw Error('WebGPU adapter unavailable')
  const timed = adapter.features.has('timestamp-query')
  const device = await adapter.requestDevice({
    label: 'KRONOS • Afterlight',
    requiredFeatures: timed ? ['timestamp-query'] : [],
  })
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgpu')
  let disposed = false
  function failed(reason: unknown) {
    if (disposed) return
    console.warn('WebGPU lake unavailable', reason)
    onLoss()
  }
  void device.lost.then((info) => failed(info.message))
  device.onuncapturederror = (e) => failed(e.error.message)
  try {
    if (!context) throw Error('Missing WebGPU context')
    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device, format, alphaMode: 'opaque' })
    const program = device.createShaderModule({ label: 'KRONOS • Water', code: fragment })
    const pipeline = await device
      .createRenderPipelineAsync({
        label: 'KRONOS • Reflections',
        layout: 'auto',
        vertex: { module: device.createShaderModule({ code: vertex }), entryPoint: 'screen' },
        fragment: { module: program, entryPoint: 'main', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      })
      .catch(async (error) => {
        const info = await program.getCompilationInfo?.()
        const logs = info?.messages
          .filter((m) => m.type === 'error')
          .map((m) => m.lineNum + ' ' + m.message)
          .join('\n')
        throw Error(logs || error.message)
      })
    const params = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    const wind = device.createBuffer({
      size: bank.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    device.queue.writeBuffer(wind, 0, bank)
    const texture = valley(device, plate)
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' })
    const resources = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: params } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: sampler },
        { binding: 3, resource: { buffer: wind } },
      ],
    })
    const time = timed ? device.createQuerySet({ type: 'timestamp', count: 2 }) : undefined
    const result = time
      ? device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
      : undefined
    const probe = time
      ? device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
      : undefined
    let cost: number | undefined,
      frame = 0
    return {
      name: 'webgpu',
      canvas,
      get cost() {
        return cost
      },
      draw(data) {
        device.queue.writeBuffer(params, 0, data)
        const encoder = device.createCommandEncoder()
        const stamp = time && frame++ % 24 === 0 && probe!.mapState === 'unmapped'
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: context.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0, 0, 0, 1],
            },
          ],
          ...(stamp
            ? { timestampWrites: { querySet: time, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }
            : {}),
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, resources)
        pass.draw(3)
        pass.end()
        if (stamp) {
          encoder.resolveQuerySet(time, 0, 2, result!, 0)
          encoder.copyBufferToBuffer(result!, 0, probe!, 0, 16)
        }
        device.queue.submit([encoder.finish()])
        if (stamp)
          void probe!
            .mapAsync(GPUMapMode.READ)
            .then(() => {
              const ns = new BigUint64Array(probe!.getMappedRange())
              const ms = Number(ns[1] - ns[0]) * 1e-6
              if (ms > 0 && ms < 1000) cost = ms
              probe!.unmap()
            })
            .catch(() => {})
      },
      dispose() {
        disposed = true
        context.unconfigure()
        device.destroy()
      },
    }
  } catch (error) {
    disposed = true
    context?.unconfigure()
    device.destroy()
    throw error
  }
}
