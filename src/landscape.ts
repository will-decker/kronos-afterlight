import * as T from 'three'
import { clamp, mix, ramp } from './tour'
import type { Asset, Exposure } from './assets'

// Both views of the objective must extend and grade the negative identically,
// including the overscan at the top of the frame on a wide screen.
export const plateFinish = `
vec3 finishExposure(vec3 color,vec2 uv,vec2 fit,float coat) {
  // Extend the black velvet only where the viewport is wider or
  // taller than the film. The lake fills the frame on every screen.
  vec2 space=min(uv,1.-uv);
  // The velvet has more room to fade on a square tablet. Keep the
  // light pass and the edge of the barrel clear of the extension.
  vec2 pad=smoothstep(vec2(1.18),vec2(1.62),fit)*coat;
  vec2 mask=mix(vec2(1.),smoothstep(-.002-.117*pad,.046+.025*pad,space),smoothstep(vec2(.999),vec2(1.025),fit));
  float glow=exp(-4.7*distance(uv,vec2(.38,.06)));
  vec3 velvet=vec3(.006,.012,.033)+vec3(.02,.066,.104)*glow;
  color=mix(velvet,color,mask.x*mask.y);
  // Preserve black point while lifting the shallow copper highlights.
  if(coat>0.) {
    float brass=smoothstep(.019,.136,color.r-color.b);
    color+=coat*(1.-color)*color*vec3(.46,.39,.32)*brass;
    color+=coat*vec3(.014,.011,.006)*smoothstep(.1,.47,color.r);
  }
  return color;
}
`

// One WebGL texture survives the switch between an HTML image, a VideoFrame
// and a movie element. The decoder, never the RAF clock, invalidates it.
class FilmTexture extends T.Texture {
  readonly isVideoTexture = true
  private mark = -1
  constructor() {
    super()
    this.generateMipmaps = false
    this.minFilter = this.magFilter = T.LinearFilter
    this.flipY = false
    this.colorSpace = T.NoColorSpace
  }
  update() {}
  present(image: Asset, mark: number) {
    if (image !== this.image || mark !== this.mark) {
      this.image = image
      this.mark = mark
      this.needsUpdate = true
    }
  }
}

type Pointer = { x: number; y: number; power: number }
export function landscape() {
  const film = new FilmTexture()
  const fan = new FilmTexture()
  const uniforms = {
    film: { value: film },
    fan: { value: fan },
    slide: { value: film as T.Texture },
    res: { value: new T.Vector2() },
    fit: { value: new T.Vector2() },
    shift: { value: new T.Vector2() },
    center: { value: new T.Vector2(0.5, 0.5) },
    tile: { value: new T.Vector4(0, 0, 1, 1) },
    lens: { value: new T.Vector4() },
    contacts: { value: Array.from({ length: 7 }, () => new T.Vector3()) },
    pointer: { value: new T.Vector3() },
    coat: { value: 0 },
    light: { value: false },
    spread: { value: 10 },
    swing: { value: 0 },
    portrait: { value: false },
    brightness: { value: 1 },
    attach: { value: 0 },
    visibleLake: { value: 0 },
    custom: { value: false },
  }
  // Every coordinate in the camera export, the atlases and DOM space starts
  // at the upper left. Keep the entire photographic path in display RGB.
  const common = `
    uniform sampler2D film;
    uniform vec2 res,fit,shift;
    uniform vec4 tile;
    uniform bool portrait;
    vec2 displayUV(){
      return vec2(gl_FragCoord.x/res.x, 1.-gl_FragCoord.y/res.y);
    }
    vec2 plateUV(vec2 q){
      return (q-.5)*fit+.5+shift;
    }
    vec3 paper(vec2 st){
      return texture2D(film, tile.xy+tile.zw*clamp(st,0.,1.)).rgb;
    }
  `
  const projector = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `void main(){ gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader:
      common +
      plateFinish +
      `
      uniform sampler2D fan;
      uniform vec4 lens;
      uniform float coat, spread, swing;
      uniform vec3 pointer;
      uniform bool light;
      uniform vec3 contacts[7];
      // Pixel centers are inset half a texel to avoid a seam between tiles.
      vec3 exposure(float k,vec2 d) {
        vec2 size=portrait?vec2(504.,630.):vec2(504.,702.);
        vec2 cell=vec2(mod(k,7.),floor(k/7.));
        vec2 uv=(clamp(d,0.,1.)*(size-1.)+.5)/size;
        return texture2D(fan,(cell+uv)/vec2(7.,3.)).rgb;
      }
      vec3 reflection(vec2 q, vec2 cursor, float aspect) {
        vec2 axis=vec2(aspect,1.);
        vec2 pos=(q-lens.xy)*axis, dir=(lens.zw-lens.xy)*axis;
        float radius=length(dir);
        vec2 u=dir/max(radius,.001);
        vec2 d=vec2(dot(pos,u),dot(pos,vec2(-u.y,u.x))*.82)/radius;
        float e=dot(d,d);
        // A moving softbox sweeps over the convex front coating. Its travel
        // is relative to the glass, even during the initial dolly.
        vec2 v=(cursor-lens.xy)*axis/radius;
        float fade=1.-smoothstep(.54,.94,e);
        vec2 spec=d+v*vec2(.26,.31);
        spec.x+=spec.y*.39;
        float streak=exp(-1.75*spec.x*spec.x-119.*pow(abs(spec.y-.31+.22*e),2.));
        float warm=exp(-7.*dot(d-.38*v,d-.38*v));
        float edge=exp(-39.*abs(e-.74))*smoothstep(.15,.9,d.x);
        return ((vec3(.055,.171,.24)*streak+vec3(.075,.034,.017)*warm)*fade+
          edge*vec3(.14,.085,.046))*pointer.z*coat;
      }
      void main(){
        vec2 uv=plateUV(displayUV());
        vec2 pixel=plateUV(pointer.xy);
        vec3 color=paper(uv);
        float aspect=portrait?.53333333:1.6;
        if(swing>0.) {
          vec2 start=portrait?vec2(.25,.5):vec2(.65,.22);
          vec2 d=(uv-start)/(1.-start);
          float blend=smoothstep(0.,.085,min(d.x,d.y))*swing;
          if(blend>0.) {
            float lo=floor(spread);
            vec3 varied=mix(exposure(lo,d),exposure(min(lo+1.,20.),d),fract(spread));
            color=mix(color,varied,blend);
          }
        }
        if(coat>0. && pointer.z>0.) color+=reflection(uv,pixel,aspect);
        if(light) {
          vec2 axis=vec2(aspect,1.);
          for(int i=0;i<7;i++) {
            vec2 pt=contacts[i].xy;
            float hover=1.-smoothstep(.012,.13,length((pixel-pt)*axis));
            float size=(contacts[i].z+hover*pointer.z*.88);
            vec2 p=(uv-pt)*axis;
            float r=length(p);
            color+=vec3(.92,.56,.23)*size*(.6*exp(-84.*r)+.28*exp(-75.*abs(p.x)-700.*abs(p.y)));
          }
        }
        gl_FragColor=vec4(finishExposure(color,uv,fit,coat),1.);
      }
    `,
  })
  const plate = new T.Scene()
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), projector)
  quad.frustumCulled = false
  plate.add(quad)

  // A second surface physically sits half a millimeter behind the leaves.
  // It starts in screen coordinates and then locks to the moving carriage.
  const material = new T.ShaderMaterial({
    uniforms,
    toneMapped: false,
    vertexShader: `varying vec2 v;
    void main(){ v=vec2(uv.x,1.-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:
      common +
      `
    uniform sampler2D slide;
    uniform float brightness,attach,visibleLake;
    uniform vec2 center;
    uniform bool custom;
    varying vec2 v;
    void main(){
      vec2 onGlass=.5+(v-.5)*(portrait?vec2(.987,.5264):vec2(.617,.987));
      vec2 q=mix(plateUV(displayUV()-center+.5),onGlass,attach);
      vec3 c=paper(q);
      if(custom) c=mix(c,texture2D(slide,v).rgb,smoothstep(.0,.88,attach));
      // A premultiplied opening for the live water behind this canvas.
      // The actual iris geometry still occludes it as the camera pulls back.
      float opacity=1.-visibleLake;
      gl_FragColor=vec4(c*brightness*opacity,opacity);
    }`,
  })
  const screen = new T.Mesh(new T.PlaneGeometry(24, 24), material)
  screen.position.z = 19.45

  function present(frame: Exposure, viewport: HTMLCanvasElement, bias: number, pointer: Pointer) {
    const { gate, source, tracks, strip, frame: f } = frame
    const portrait = gate === 'tall'
    film.present(source, strip ? -1 : f)
    uniforms.portrait.value = portrait
    uniforms.res.value.set(viewport.width, viewport.height)
    const a = viewport.width / viewport.height / (portrait ? 8 / 15 : 1.6)
    const cover = ramp(553, 693, f)
    const scale = mix(Math.max(1, 1 / a), Math.min(1, 1 / a), cover)
    const open = 1 - ramp(0, 204, f)
    const trim = 1 + (portrait ? 0.021 : 0.044) * open
    uniforms.fit.value.set(scale * a * trim, scale * trim)
    uniforms.shift.value.set(0, (portrait ? 0.028 : 0.02) * open)
    if (strip) {
      const index = Math.round(f / 15),
        cols = portrait ? 10 : 8,
        rows = portrait ? 8 : 10
      const dx = 0.5 / (portrait ? 1920 : 2560),
        dy = 0.5 / (portrait ? 2880 : 2000)
      uniforms.tile.value.set(
        (index % cols) / cols + dx,
        Math.floor(index / cols) / rows + dy,
        1 / cols - 2 * dx,
        1 / rows - 2 * dy,
      )
    } else uniforms.tile.value.set(0, 0, 1, 1)
    const fan = frame.fan
    const ratio = clamp((bias - 0.2) / 0.08, 0, 20)
    uniforms.spread.value = ratio
    uniforms.swing.value = fan ? (1 - ramp(0, 18, Math.abs(f - 524))) * ramp(0, 1.2, Math.abs(ratio - 10)) : 0
    if (fan) uniforms.fan.value.present(fan, 0)
    uniforms.pointer.value.set(pointer.x, pointer.y, pointer.power)
    uniforms.coat.value = tracks ? 1 - ramp(159, 220, f) : 0
    uniforms.light.value = !!tracks && f >= 390 && f < 558
    if (tracks && uniforms.coat.value > 0) {
      const t = f / 6,
        i = Math.floor(t)
      const [x, y, u, v] = tracks.rim[i].map((n, j) => mix(n, tracks.rim[i + 1][j], t - i))
      uniforms.lens.value.set(x, y, u, v)
    }
    if (tracks && uniforms.light.value) {
      const t = (f - 390) / 4,
        k = Math.floor(t)
      const at = (j: number) => mix(tracks.hits[k][j], tracks.hits[k + 1][j], t - k)
      uniforms.contacts.value.forEach((point, i) => {
        point.set(at(i * 2), at(i * 2 + 1), Math.exp(-0.034 * (f - tracks.strikes[i]) ** 2))
      })
    }
  }
  let projection: T.CanvasTexture | undefined
  function setProjection(image?: HTMLCanvasElement) {
    projection?.dispose()
    projection = image ? new T.CanvasTexture(image) : undefined
    if (projection) projection.flipY = false
    uniforms.custom.value = !!projection
    uniforms.slide.value = projection ?? film
  }
  function updateProjection() {
    if (projection) projection.needsUpdate = true
  }
  return { screen, plate, uniforms, present, setProjection, updateProjection }
}
