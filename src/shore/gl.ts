import fragment from './programs/glsl'
import type { Surface } from './surface'

const vertex = `#version 300 es
layout(location=0) in vec2 q;
out vec2 st;
void main(){
 gl_Position=vec4(q*2.-1.,0.,1.);
 st=vec2(q.x,1.-q.y);
}`

export async function webgl(plate: HTMLImageElement, onLoss: () => void): Promise<Surface> {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false })
  if (!gl) throw Error('Need WebGL 2 for the water')
  const compile = gl.getExtension('KHR_parallel_shader_compile')
  const program = gl.createProgram()!
  let disposed = false
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    if (!disposed) onLoss()
  })
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  while (compile && !gl.isContextLost() && !gl.getProgramParameter(program, compile.COMPLETION_STATUS_KHR))
    await new Promise(requestAnimationFrame)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s))
    throw Error('Lake shader: ' + (logs ?? []).join(' ') + gl.getProgramInfoLog(program))
  }
  gl.useProgram(program)
  // Supply the full-screen triangle once. Desktop Firefox otherwise emulates
  // a missing vertex attribute at location 0 on each draw.
  const triangle = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.enableVertexAttribArray(0)
  const params = gl.createBuffer()
  gl.bindBuffer(gl.UNIFORM_BUFFER, params)
  gl.bufferData(gl.UNIFORM_BUFFER, 128, gl.DYNAMIC_DRAW)
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, params)
  gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, 'Params'), 0)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.uniform1i(gl.getUniformLocation(program, 'plates'), 0)
  const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let cost: number | undefined,
    frame = 0,
    query: WebGLQuery | null = null
  return {
    name: 'webgl',
    canvas,
    get cost() {
      return cost
    },
    draw(data) {
      if (query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(clock.GPU_DISJOINT_EXT))
          cost = gl.getQueryParameter(query, gl.QUERY_RESULT) * 1e-6
        gl.deleteQuery(query)
        query = null
      }
      const stamp = clock && !query && frame++ % 24 === 0
      if (stamp) {
        query = gl.createQuery()
        if (query) gl.beginQuery(clock.TIME_ELAPSED_EXT, query)
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (stamp && query) gl.endQuery(clock.TIME_ELAPSED_EXT)
    },
    dispose() {
      disposed = true
      if (query) gl.deleteQuery(query)
      gl.deleteTexture(texture)
      gl.deleteBuffer(params)
      gl.deleteBuffer(triangle)
      gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
