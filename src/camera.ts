import { lightPaths } from './light'
import type { landscape } from './landscape'
import type { Shot } from './stage'
import * as T from 'three'
import { batch, retainingRing } from './finish'
import { buildChassis } from './model/chassis'
import { lensAssembly, macro } from './model/lens'
import { addAssemblyOcclusion, setUpStudio } from './model/studio'

const { lerp, smoothstep } = T.MathUtils

// Yield between unrelated CPU jobs. In the first shot primary interaction
// and decoding always have precedence over building the later hardware.
function yieldFrame() {
  return new Promise<void>((r) => requestAnimationFrame(() => r()))
}

export async function makeCamera(renderer: T.WebGLRenderer, optics: ReturnType<typeof landscape>) {
  const scene = new T.Scene(),
    eye = new T.PerspectiveCamera(10, 1, 2, 12000)

  const studio = await setUpStudio(scene, renderer, yieldFrame)
  await yieldFrame()
  const assembly = lensAssembly()
  let step = assembly.next()
  while (!step.done) {
    await yieldFrame()
    step = assembly.next()
  }
  const lens = step.value
  lens.group.position.set(8.3, 35.27, 24)
  lens.group.scale.set(1.02, 1.02, 1.18)
  addAssemblyOcclusion(lens.group)
  await yieldFrame()
  const camera = await buildChassis(studio.finderEnvironment, yieldFrame)
  await yieldFrame()
  batch(camera, true)
  await yieldFrame()
  addAssemblyOcclusion(camera)
  scene.add(camera, lens.group)
  // A luminous image physically behind the leaves, on the same moving carriage.
  const { screen, uniforms } = optics
  const light = lightPaths(lens.carriage)
  lens.carriage.add(screen)
  const glint = new T.PointLight(0xff9e46, 240)
  glint.position.set(-13, 52, 76)
  scene.add(glint)
  // Use the curved edge in the leaf's original machining coordinates for rim light.
  for (const [index, blade] of lens.iris.blades.entries()) {
    blade.material = new T.ShaderMaterial({
      side: T.DoubleSide,
      clipping: true,
      uniforms: { macro, seed: { value: index } },
      vertexShader: `
      #include <clipping_planes_pars_vertex>
      varying vec2 q; varying vec2 center;
      void main(){
        q=uv*7.;
        center=(modelMatrix*vec4(position,1.)).xy-vec2(8.3,35.27);
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <clipping_planes_vertex>
      }`,
      fragmentShader: `
      #include <clipping_planes_pars_fragment>
      varying vec2 q; varying vec2 center; uniform float macro,seed;
      void main(){
        #include <clipping_planes_fragment>
        float d=abs(length(q+vec2(0.,36.))-38.);
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
        float patina=.44+.56*pow(abs(sin(seed*2.6+center.x*.059+center.y*.082)),2.);
        float sheen=exp(-d*.48);
        vec3 c=mix(vec3(.192,.225,.26),vec3(.048,.064,.092),macro)*(.68+patina*.54);
        c+=vec3(.195,.095,.037)*sheen*patina*macro;
        c+=vec3(1.,.59,.21)*(.24+.68*macro)*exp(-d*24.);
        c+=.112*(grain-.5)*(.45+sheen);
        gl_FragColor=vec4(c,1.);
      }`,
    })
    blade.material.clippingPlanes = lens.iris.carrier.material.clippingPlanes
  }
  // Chamfered concentric baffles create fine highlights in the macro view.
  const ribs = new T.MeshStandardMaterial({ color: 0x796254, metalness: 0.87, roughness: 0.28 })
  const profile: T.Vector2[] = []
  for (let i = 0; i < 17; i++) {
    const r = 15.15 + i * 0.251
    profile.push(
      new T.Vector2(r, 32 + i * 0.075),
      new T.Vector2(r + 0.13, 32.21 + i * 0.075),
      new T.Vector2(r + 0.27, 32.23 + i * 0.075),
    )
  }
  ribs.side = T.DoubleSide
  ribs.clippingPlanes = lens.iris.carrier.material.clippingPlanes
  const rings = new T.Mesh(new T.LatheGeometry(profile, 192).rotateX(Math.PI / 2), ribs)
  lens.carriage.add(rings)
  await yieldFrame()
  retainingRing(lens.carriage, ribs.clippingPlanes!)
  batch(lens.carriage)
  lens.group.children.forEach((child) => batch(child))
  batch(lens.iris.group)
  for (const parent of [lens.carriage, ...lens.group.children]) {
    for (const child of parent.children) if (!child.visible && child.type === 'Group') batch(child)
  }
  const look = new T.Vector3()

  let prevF = -1,
    prevTravel = -1
  function position({ p, f, travel, spin, tilt, rays }: Shot, w: number, h: number) {
    const mobile = matchMedia('(orientation: portrait)').matches,
      a = w / h
    const t = (lo: number, hi: number) => smoothstep(p, lo, hi)
    const emerge = t(0, 0.145),
      iris = t(0.094, 0.319),
      side = t(0.385, 0.59),
      out = t(0.7, 0.97)
    const cut = t(0.47, 0.565) - t(0.71, 0.79)
    const early = 1 - t(0.37, 0.47)
    if (prevF !== f) {
      lens.setAperture(f)
      prevF = f
    }
    lens.section(cut)
    if (prevTravel !== travel) {
      lens.setFocusTravel(travel)
      studio.extension.value = travel
      prevTravel = travel
    }
    camera.visible = p > 0.007
    studio.floor.visible = p > 0.007
    macro.value = 1 - t(0.36, 0.51)
    glint.intensity = macro.value * 750
    glint.position.x = -8 + iris * 33
    scene.environmentIntensity = 0.14 + 0.72 * (1 - macro.value)
    renderer.toneMappingExposure = 0.38 + 0.6 * (1 - macro.value)
    screen.visible = early > 0
    uniforms.brightness.value = early * early
    uniforms.attach.value = t(0.018, 0.194)
    light(rays ? t(0.548, 0.573) - t(0.71, 0.74) : 0)
    const initial = mobile
      ? Math.max(22.5 / (a * 0.76), 22.5 / 0.389)
      : Math.max(22.5 / 0.69, 22.5 / (a * 0.47))
    const front = mobile ? Math.max(78 / a, 161) : Math.max(91, 127 / a)
    const section = mobile ? Math.max(86 / a, 197) : Math.max(102, 135 / a)
    const finish = mobile ? Math.max(192 / a, 242) : Math.max(152, 282 / a)
    // Start inside the open aperture, showing the entire last frame of
    // the lake. Neither rotation nor pan precedes the first visible blade.
    const inside = 17.4 / Math.hypot(a, 1)
    const span = lerp(lerp(lerp(lerp(inside, initial, emerge), front, iris), section, side), finish, out)
    const track = t(0.04, 0.166)
    const x = mobile ? 0.5 : lerp(0.5, lerp(0.64, 0.688, iris), track) - 0.025 * out - 0.016 * Math.abs(spin)
    const y = mobile
      ? lerp(0.5, lerp(0.309, 0.318, out), track) - 0.013 * side * (1 - out)
      : lerp(0.5, 0.49, track)
    uniforms.center.value.set(x, y)
    const yaw = -1.444 * side + 1.115 * out + spin,
      pitch = 0.12 * side + 0.109 * out + tilt
    look.set(8.3 - 11 * out, 35.27 + 10.7 * out, 47.6 + 5 * side - 42 * out + travel * 0.55)
    const distance = span / (2 * Math.tan(Math.PI / 36))
    eye.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(distance)
      .add(look)
    eye.lookAt(look)
    eye.setViewOffset(w, h, w * (0.5 - x), h * (0.5 - y), w, h)
    eye.updateMatrixWorld()
  }
  // Texture uploads and program linking happen once behind the moving film.
  // Do not render a work-in-progress camera onto the visitor's surface.
  const textures = new Set<T.Texture>()
  const cards = new Map<T.Texture, Set<T.MeshStandardMaterial>>()
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
      if (
        mat instanceof T.MeshStandardMaterial &&
        mat.envMap?.mapping === T.EquirectangularReflectionMapping
      ) {
        let faces = cards.get(mat.envMap)
        if (!faces) cards.set(mat.envMap, (faces = new Set()))
        faces.add(mat)
      }
      for (const value of Object.values(mat)) {
        if (value instanceof T.Texture && !value.isRenderTargetTexture) textures.add(value)
      }
    }
  })
  let then = performance.now()
  for (const texture of textures) {
    renderer.initTexture(texture)
    if (performance.now() - then > 4) {
      await yieldFrame()
      then = performance.now()
    }
  }
  // Filter the reflected studio lights before compiling the materials.
  // The body and the dials share the studio generator. Release their three
  // source images once the filtered textures have reached the GPU.
  try {
    for (const [source, faces] of cards) {
      await yieldFrame()
      const filtered = studio.pmrem.fromEquirectangular(source)
      for (const face of faces) face.envMap = filtered.texture
      source.dispose()
      textures.delete(source)
    }
  } finally {
    cards.clear()
    studio.pmrem.dispose()
  }
  await yieldFrame()
  const pointer = { x: 0.5, y: 0.5, power: 0 }
  for (const p of [1, 0.64, 0.15]) {
    position({ p, f: 4, travel: 0, spin: 0, tilt: 0, rays: true, width: 1, pointer }, 1600, 1000)
    if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, eye)
    else renderer.compile(scene, eye)
    await yieldFrame()
  }
  function render(shot: Shot, w: number, h: number) {
    position(shot, w, h)
    renderer.render(scene, eye)
  }
  // ANGLE may defer work until the first actual draw on a multisampled
  // canvas. Warm a few materials behind each photograph using a one-pixel
  // scissor. Reset the mask before the transport paints the final frame.
  function* warm() {
    const seen = new Set<T.Mesh>()
    for (const p of [1, 0.64, 0.15]) {
      position({ p, f: 5.6, travel: 0, spin: 0, tilt: 0, rays: true, width: 1, pointer }, 1600, 1000)
      const objects: T.Mesh[] = []
      scene.traverseVisible((o) => {
        if (o instanceof T.Mesh) objects.push(o)
      })
      const items = objects.filter((o) => !seen.has(o))
      // Ordering by material limits how many new programs one frame asks for.
      const key = (o: T.Mesh) => (Array.isArray(o.material) ? o.material[0].id : o.material.id)
      items.sort((a, b) => key(a) - key(b))
      const masks = objects.map((item) => item.layers.mask)
      const culling = objects.map((item) => item.frustumCulled)
      try {
        objects.forEach((item) => {
          item.layers.disable(0)
          item.frustumCulled = false
        })
        for (let i = 0; i < items.length; i += 7) {
          const run = items.slice(i, i + 7)
          for (const item of run) {
            item.layers.enable(0)
            seen.add(item)
          }
          renderer.setScissorTest(true)
          renderer.setScissor(0, 0, 1, 1)
          try {
            renderer.render(scene, eye)
          } finally {
            renderer.setScissorTest(false)
            run.forEach((o) => o.layers.disable(0))
          }
          yield
        }
      } finally {
        objects.forEach((item, i) => {
          item.layers.mask = masks[i]
          item.frustumCulled = culling[i]
        })
      }
    }
  }
  const steps = warm()
  let busy = true
  return {
    render(shot: Shot, w: number, h: number) {
      if (busy) {
        steps.return()
        busy = false
      }
      render(shot, w, h)
    },
    prime() {
      if (busy) busy = !steps.next().done
      return busy
    },
  }
}
