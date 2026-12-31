import * as T from 'three'

type Vector = [number, number, number]
type Lobe = [number, number, number, number, number]

// Screen-space thickness, world-space endpoints. The shader integrates
// a bright filament and two softer lobes inside one strip. Opaque parts
// keep their original depth, so the front barrel still occludes the shaft.
export function strands(group: T.Group, capacity: number, layer = 0) {
  const geometry = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(capacity * 12), 3)
  const other = new T.BufferAttribute(new Float32Array(capacity * 12), 3)
  const rgb = new T.BufferAttribute(new Float32Array(capacity * 12), 3)
  const metrics = new T.BufferAttribute(new Float32Array(capacity * 16), 4)
  for (const [name, a] of Object.entries({ position: positions, other, rgb, metrics })) {
    geometry.setAttribute(name, a.setUsage(T.DynamicDrawUsage))
  }
  const ix: number[] = []
  for (let i = 0; i < capacity * 4; i += 4) ix.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
  geometry.setIndex(ix)
  const opacity = { value: 1 },
    resolution = { value: new T.Vector2() }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
    uniforms: { opacity, resolution },
    vertexShader: `
      uniform vec2 resolution;
      attribute vec3 other,rgb;
      attribute vec4 metrics;
      varying vec3 light; varying vec2 p; varying float radius;
      void main(){
        vec4 a=projectionMatrix*modelViewMatrix*vec4(position,1.);
        vec4 b=projectionMatrix*modelViewMatrix*vec4(other,1.);
        vec2 line=(b.xy/b.w-a.xy/a.w)*resolution;
        vec2 dir=length(line)>.001?normalize(line):vec2(1.,0.);
        float size=clamp(min(resolution.x,resolution.y)/850.,.62,2.5);
        radius=metrics.z*size;
        vec2 offset=vec2(-dir.y,dir.x)*metrics.x*radius;
        // A zero-length strand is a small lens contact, facing the eye.
        if(metrics.w>.5)offset=vec2(metrics.x,metrics.y)*radius;
        a.xy+=2.*offset*a.w/resolution;
        p=vec2(metrics.x*(metrics.w>.5?1.:metrics.y),metrics.y*metrics.w);
        light=rgb;
        gl_Position=a;
      }`,
    fragmentShader: `
      varying vec3 light; varying vec2 p; varying float radius;
      uniform float opacity;
      void main(){
        float d=length(p);
        float glint=exp(-.84*pow(d*radius,2.));
        float glow=.22*exp(-12.*d*d)+.062*exp(-4.4*d*d);
        gl_FragColor=vec4(light,opacity*(glint+glow)*(1.-smoothstep(.82,1.,d)));
      }`,
  })
  const ribbon = new T.Mesh(geometry, material)
  ribbon.renderOrder = 12
  ribbon.frustumCulled = false
  ribbon.layers.set(layer)
  group.add(ribbon)
  let head = 0
  function clear() {
    head = 0
  }
  function segment(a: Vector, b: Vector, left: Lobe, right: Lobe, spot = false) {
    // Lobes hold RGB, intensity, and the radius in pixels at 850 px.
    for (let v = 0; v < 4; v++) {
      const end = v >= 2
      const [r, g, blue, energy, width] = end ? right : left
      positions.setXYZ(head, ...(end ? b : a))
      other.setXYZ(head, ...(end ? a : b))
      rgb.setXYZ(head, r * energy, g * energy, blue * energy)
      const direction = end ? 1 : -1
      metrics.setXYZW(head, (v % 2 ? 1 : -1) * (spot ? 1 : direction), direction, width, spot ? 1 : 0)
      head++
    }
  }
  function spark(p: Vector, lobe: Lobe) {
    segment(p, p, lobe, lobe, true)
  }
  function commit() {
    geometry.setDrawRange(0, (head / 4) * 6)
    for (const a of [positions, other, rgb, metrics]) a.needsUpdate = true
  }
  function show(amount: number) {
    opacity.value = amount
    ribbon.visible = amount > 0.002
  }
  ribbon.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(resolution.value)
  }
  return { clear, segment, spark, commit, show }
}

const spectrum: Vector[] = [
  [1, 0.075, 0.008],
  [1, 0.28, 0.025],
  [1, 0.72, 0.126],
  [0.11, 1, 0.26],
  [0.018, 0.84, 1],
  [0.11, 0.29, 1],
  [0.53, 0.047, 1],
]
const tau = 2 * Math.PI
export function spectralPath(root: T.Group, nodes: T.Group[]) {
  const rays = strands(root, 192, 1)
  const glass = [1.63, 0.91, 0.43, -0.27, -0.68, -1.15, -1.65]
  let previous = -1
  return function update(open: number, power: number) {
    rays.show(power)
    if (previous === open || power < 0.002) return
    previous = open
    rays.clear()
    const z = glass.map((r, i) => nodes[17 + i].position.z + r)
    const front = nodes[24].position.z + 4.5
    const rear = nodes[25].position.z - 4.7
    const boundary = [front, front - 3, ...z]
    const shape = [0.4, 0.4, 0.335, 0.25, 0.193, 0.162, 0.112, 0.077, 0.028]
    // One fan of seven white strands converges at the last piece of
    // glass. Behind it the spectrum spreads along two independent axes.
    for (let k = -3; k <= 3; k++) {
      const profile: Vector[] = boundary.map((t, j) => [k * 0.013, (k * shape[j]) / 3, t])
      const water: Lobe = [1, 0.67, 0.34, k === 0 ? 0.84 : 0.42, k === 0 ? 29 : 11]
      for (let j = 1; j < profile.length; j++) {
        rays.segment(profile[j - 1], profile[j], j === 1 ? [1, 0.68, 0.38, 0, 16] : water, water)
      }
    }
    for (let i = 0; i < z.length; i++) {
      rays.spark([0, 0, z[i]], [1, 0.48, 0.133, 1.71, 43])
      rays.spark([0, 0, z[i] + 0.03], [1, 0.96, 0.81, 1.24, 9])
    }
    for (let k = 0; k < 49; k++) {
      const hue = (k / 48) * 6,
        i = Math.min(5, Math.floor(hue)),
        f = hue - i
      const [r, g, b] = spectrum[i].map((v, j) => v + (spectrum[i + 1][j] - v) * f)
      const angle = 0.01 * Math.sin(27.634 * k)
      const extent = rear - z[6]
      const dx = 0.058 * Math.sin((hue / 6) * tau) + angle
      const dy = 0.133 * (1 - hue / 3) + 0.005 * Math.sin(k * 3.11)
      const point = (t: number): Vector => [-dx * t * extent, -dy * t * extent, z[6] + t * extent]
      const power = 0.24 + 0.056 * Math.cos(5.68 * k)
      rays.segment(point(0), point(0.72), [r, g, b, 0.057, 6], [r, g, b, power, 10])
      rays.segment(point(0.72), point(1), [r, g, b, power, 10], [r, g, b, 0, 5])
    }
    rays.commit()
  }
}
