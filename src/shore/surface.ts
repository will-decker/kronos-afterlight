export type Backend = 'webgl' | 'webgpu'
export type Uniforms = Float32Array<ArrayBuffer>
export interface Surface {
  readonly name: Backend
  readonly canvas: HTMLCanvasElement
  // Last timing in ms, if the driver exposes GPU timestamps.
  readonly cost: number | undefined
  draw(data: Uniforms): void
  dispose(): void
}
