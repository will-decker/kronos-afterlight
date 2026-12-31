import * as T from 'three'
import { spectralPath } from './lumen'
import { makeInstrument } from './profile'
import { mix, ramp } from './tour'
import { finder, register, type OrbitView } from './finder'
import type { Exposure } from './assets'
import { plateFinish, type landscape } from './landscape'

const vertexShader = `
varying vec3 point,surface,local;
varying vec2 tex;
void main(){
  vec4 p=vec4(position,1.);
  vec3 n=normal;
  #ifdef USE_INSTANCING
    p=instanceMatrix*p;
    n=mat3(instanceMatrix)*n;
  #endif
  local=p.xyz;
  point=(modelMatrix*p).xyz;
  surface=normalize(mat3(modelMatrix)*n);
  tex=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}
`
const studio =
  register +
  `
varying vec3 point,surface,local;
varying vec2 tex;
uniform vec2 pixels;
uniform float spread;
float noise(vec2 p) {
  return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}
// The cards remain fixed on the light stage as the assembly turns.
float panel(vec3 dir,vec3 light,vec2 size,float angle,float blur) {
  vec3 n=normalize(light);
  vec3 h=normalize(cross(vec3(0.,1.,0.),n));
  vec3 v=cross(n,h);
  float facing=dot(dir,n);
  vec2 uv=vec2(dot(dir,h),dot(dir,v))/max(.14,facing);
  uv=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*uv;
  vec2 q=abs(uv)-size;
  float sd=length(max(q,0.))+min(max(q.x,q.y),0.);
  return (1.-smoothstep(-blur,blur,sd))*smoothstep(.03,.35,facing);
}
vec3 tone(vec3 color) {
  return pow(max(vec3(0.),1.-exp(-color)),vec3(.48));
}
`
const metal =
  studio +
  `
uniform sampler2D label;
uniform float material;
void main(){
  vec3 v=normalize(cameraPosition-point);
  vec3 n=normalize(surface);
  if(!gl_FrontFacing)n=-n;
  vec3 r=reflect(-v,n);
  float edge=pow(1.-max(0.,dot(n,v)),3.);
  float brushed=sin(740.*length(local.xy)+sin(257.*local.z));
  float grain=(noise(gl_FragCoord.xy)-.5)*.11;
  float warm=panel(r,vec3(.93,.77,-.42),vec2(.72,.39),.47,.37);
  float amber=panel(r,vec3(.67,.52,.48),vec2(.18,.92),.82,.28);
  float strip=panel(r,vec3(-.77,.62,-.24),vec2(1.13,.095),-.47,.15);
  float sky=panel(r,vec3(-.26,1.,.7),vec2(.94,.4),-.41,.43);
  float fill=panel(r,vec3(.64,-.71,.07),vec2(1.3,.25),.28,.36);
  float slit=panel(r,vec3(-.94,.01,.56),vec2(.055,1.),-.54,.13);
  vec3 c=vec3(.019,.024,.043)+
    vec3(1.,.473,.154)*(4.8*warm+.98*amber)+vec3(.45,.79,1.)*(.65*sky+3.1*strip)+
    vec3(.11,.32,.51)*.96*fill+vec3(1.,.723,.49)*.93*slit;
  vec3 base=vec3(.115,.132,.158)*(.71+.29*edge);
  if(material==1.) base=vec3(.77,.353,.107);
  if(material==2.) {
    vec3 stamp=texture2D(label,tex).rgb;
    float text=smoothstep(.17,.68,max(stamp.r,stamp.g));
    c=c*.012+vec3(.001,.002,.005)+vec3(1.,.51,.18)*.019*panel(r,vec3(-.8,.2,.62),vec2(.28,.67),-.36,.39);
    c=mix(c,stamp*stamp*(.84+.54*sky+.55*amber),text);
    base=vec3(1.);
  }
  if(material==3.) { base=vec3(1.,.036,.001); c+=.27; }
  if(material==5.) base=vec3(.41,.45,.55);
  if(material==8.) {
    float polish=abs(sin(atan(local.y,local.x)*1.14-.2));
    float rim=abs(length(local.xy+vec2(2.45,3.6))-3.8);
    c=vec3(.013,.016,.022)*(.45+.52*polish)+c*.085;
    c+=vec3(.70,.286,.092)*(.24+.72*polish)*exp(-rim*135.);
    base=vec3(.33,.48,.61);
  }
  float ambient=.54+.46*smoothstep(-2.,1.,dot(n,vec3(-.58,.45,.32)));
  c*=base*(ambient+brushed*.027+grain);
  c+=.013*base*max(0.,dot(n,normalize(vec3(.19,.71,.8))));
  vec3 tint=tone(c)+grain*.084;
  if(heroLight>0.){
    vec3 stand=tint;
    float u=length(local.xy);
    float cosA=dot(n,v);
    if(material==2.){
      vec3 ink=texture2D(label,tex).rgb;
      float letters=smoothstep(.14,.58,max(ink.r,ink.g));
      vec3 metalBase=vec3(.022,.035,.051);
      vec2 pc=local.xy/3.24;
      float cold=exp(-3.2*pow(abs(pc.y+.81+.18*pc.x),2.))*panel(r,vec3(-.35,-.18,1.),vec2(.94,.53),.24,.44);
      float warmBase=exp(-2.95*pow(abs(pc.y+.73-.63*pc.x),2.))*panel(r,vec3(.41,-.21,.88),vec2(.85,.4),.51,.61);
      metalBase+=vec3(.08,.161,.231)*cold+vec3(.244,.067,.021)*warmBase;
      metalBase+=vec3(.115,.177,.186)*sky*max(pc.y,0.);
      metalBase+=vec3(.072,.127,.24)*pow(1.-abs(cosA),2.);
      metalBase+=grain*.123;
      vec3 lettering=tint*(vec3(.75,.787,.823)+vec3(.19,.19,.23)*cold+.14*warmBase);
      tint=mix(metalBase,lettering,letters);
    } else {
      float machining=.51+.49*sin(atan(local.y,local.x)*16.);
      float copper=panel(r,vec3(.83,.53,-.13),vec2(.92,.16),.63,.41);
      float bounce=panel(r,vec3(-.73,.31,.64),vec2(.59,.133),.25,.35);
      tint*=vec3(.896,.929,.96);
      tint+=vec3(.14,.078,.043)*copper*machining+vec3(.063,.123,.16)*bounce;
      if(material==5.){
        float h=cos(atan(local.y,local.x)*3.+r.y*2.15);
        float edgeRing=exp(-pow(abs((u-2.904)*27.),2.))+exp(-pow(abs((u-2.588)*34.),2.));
        tint+=vec3(.151,.179,.208)*(.5+.5*h)*smoothstep(.76,1.,abs(n.z));
        tint+=vec3(.09,.16,.23)*edgeRing;
      }
    }
    tint=mix(stand,tint,heroLight);
  }
  if(match>.0) tint=mix(tint,recorded(point),match);
  gl_FragColor=vec4(tint,1.);
}
`
const glass =
  studio +
  `
uniform sampler2D through;
uniform float eta,coat;
void main(){
  vec3 v=normalize(cameraPosition-point);
  vec3 n=normalize(surface);
  vec3 r=reflect(-v,n);
  float nv=clamp(dot(n,v),.001,1.);
  vec3 transmitted=refract(-v,n,1./eta);
  vec2 shift=(transmitted.xy+v.xy)*.041*vec2(pixels.y/pixels.x,1.);
  vec2 at=gl_FragCoord.xy/pixels;
  vec3 light=vec3(texture2D(through,at+shift*1.08).r,
                  texture2D(through,at+shift).g,
                  texture2D(through,at+shift*.92).b);
  float fresnel=pow(1.-nv,3.);
  float rad=length(local.xy)/2.155;
  float curve=1.-smoothstep(.84,1.,rad);
  float crown=1.-smoothstep(.0,.08,coat);
  float aqua=panel(r,vec3(.21,.52,.86),vec2(.75,.33),.36,.272);
  float blue=panel(r,vec3(-.74,.9,.42),vec2(.78,.098),-.68,.136);
  float gold=panel(r,vec3(.58,.05,.44),vec2(.133,.53),-.62,.23);
  float glint=panel(r,vec3(.41,.18,.97),vec2(.11,.024),.45,.04);
  float violet=panel(r,vec3(1.,-.67,.22),vec2(.8,.19),-.44,.3);
  float cold=panel(r,vec3(-.77,-.31,-.73),vec2(.4,.98),.92,.26);
  float copper=panel(r,vec3(.75,.8,-.95),vec2(.66,.6),-.4,.53);
  vec3 cards=vec3(.028,.37,.49)*aqua+vec3(.46,.91,1.)*(blue+glint*.88)
      +vec3(.44,.143,.065)*gold+vec3(.23,.049,.49)*violet
      +vec3(.055,.22,.43)*cold+vec3(.96,.53,.2)*copper;
  vec3 wave=.5+.5*cos(vec3(1.1,3.4,4.1)+14.*nv+coat*1.5);
  float polished=exp(-9.*pow(abs(rad-.84),2.));
  vec3 tinted=light*mix(vec3(.42,.55,.68),vec3(.94,.988,1.),spread)+vec3(.006,.014,.033)+.043*wave*polished;
  float rim=.81*fresnel+.045+smoothstep(.96,1.,abs(dot(r,n)))*.035;
  float radial=clamp(length(local.xy)/2.,0.,1.);
  vec3 c=mix(tinted,vec3(.36,.53,.78)*(.52+.38*wave),rim*.76);
  c+=cards*(.54+.37*pow(radial,2.)) + rim*cards;
  c+=.23*vec3(1.,.62,.29)*pow(1.-nv,7.);
  float alpha=.2+.41*fresnel+min(.46,max(cards.b,cards.r)*.69)+.17*(1.-coat);
  // The leading crown carries a second, softer reflection of the sky.
  vec2 a=r.xy-vec2(-.85,.57), b=r.xy-vec2(-.44,-.52);
  float mask=curve*crown*(1.-spread)*smoothstep(.12,.52,nv);
  float top=exp(-dot(a*vec2(1.8,3.12),a*vec2(1.8,3.12)));
  float foot=exp(-dot(b*vec2(1.89,3.4),b*vec2(1.89,3.4)));
  float star=panel(r,vec3(-.48,-.49,.86),vec2(.231,.018),-.53,.08);
  vec3 coatColor=vec3(.009,.024,.074)+vec3(.044,.62,.61)*top+vec3(.245,.032,.419)*foot;
  vec2 sun=vec2(r.x+.28,r.y-.22);
  float copperGlow=exp(-dot(sun*vec2(5.8,7.8),sun*vec2(5.8,7.8)));
  vec2 ghost=(r.xy+vec2(.64,.23))*vec2(.74,1.);
  float silk=exp(-pow(abs((ghost.y-.45*ghost.x+ghost.x*ghost.x*.65)*39.),2.)-44.*ghost.x*ghost.x);
  vec2 white=vec2(r.x+.21,r.y-.14);
  float fleck=1.-smoothstep(.024,.031,length(white));
  float coverage=smoothstep(.35,.86,r.z);
  coatColor+=coverage*(vec3(1.,.45,.168)*copperGlow*.48+vec3(.47,.68,1.)*silk*.89+vec3(.94,.975,1.)*fleck);
  c=mix(c,coatColor,mask*.82)+vec3(.29,.46,.59)*star*mask;
  c+=spread*(vec3(.23,.55,.76)*exp(-abs(nv-.42)*14.)+.11*wave)*smoothstep(.55,1.,rad);
  c+=vec3(1.,.73,.35)*.28*smoothstep(.6,1.,rad)*smoothstep(.32,.93,abs(n.y))*spread;
  c+=vec3(.725,.214,.045)*exp(-2.05*dot(local.xy,local.xy))*spread*.43;
  alpha=mix(alpha,.88,mask);
  alpha*=1.-.25*spread;
  vec4 stand=vec4(c,min(alpha,1.));
  if(heroLight>0. && coat<.01 && n.z>.45){
    // A white spot was photographed along (0.04, 0.039, 0.998).
    // Reconstruct the studio softboxes in reflected direction to keep the
    // key, the bevel and the ghost on the same convex surface as it turns.
    vec2 dh=r.xy-vec2(.04,.039);
    float pin=1.-smoothstep(.035,.042,length(dh));
    float strip=panel(r,vec3(-.008,-.071,1.),vec2(.142,.027),.55,.061);
    float rose=panel(r,vec3(-.76,-.406,.508),vec2(.108,.16),.76,.19);
    float key=panel(r,vec3(-.47,.47,.76),vec2(.545,.14),-.2,.245);
    float lamp=panel(r,vec3(-.29,-.434,.853),vec2(.181,.025),-.53,.068);
    vec2 warm=r.xy-vec2(-.075,.235);
    warm.x+=.418*warm.y;
    float flag=exp(-dot(warm*vec2(15.,5.),warm*vec2(15.,5.)));
    vec2 pos=point.xy/2.155;
    vec3 finish=vec3(.008,.028,.089);
    finish+=vec3(.022,.08,.11)*exp(-4.*length(pos-vec2(-.23,.21)));
    finish+=vec3(.019,.19,.233)*panel(r,vec3(-.76,.39,.57),vec2(.76,.29),-.28,.42);
    finish+=vec3(.071,.339,.37)*key+vec3(.234,.121,.093)*rose;
    vec2 qBlue=r.xy-vec2(.591,.437);
    float glow=exp(-dot(qBlue*vec2(2.8,5.),qBlue*vec2(2.8,5.)));
    finish+=vec3(.031,.174,.216)*glow+vec3(.019,.083,.131)*exp(-2.2*dot(r.xy-vec2(-.19,.75),r.xy-vec2(-.19,.75)));
    vec2 qRed=r.xy-vec2(.64,-.13);
    finish+=vec3(.356,.121,.046)*exp(-dot(qRed*vec2(5.,9.),qRed*vec2(5.,9.)));
    finish+=vec3(.142,.039,.311)*exp(-3.71*dot(pos-vec2(.52,-.76),pos-vec2(.52,-.76)));
    finish+=vec3(.094,.113,.254)*violet;
    finish+=vec3(.182,.244,.379)*lamp+vec3(.098,.33,.397)*strip;
    finish+=smoothstep(.67,.94,r.z)*(vec3(.319,.131,.062)*flag+vec3(1.1,.95,.908)*pin);
    finish+=vec3(.08,.193,.265)*exp(-abs(length(pos)-.86)*98.)*smoothstep(.1,1.,pos.y);
    finish+=vec3(.11,.145,.221)*pow(1.-nv,2.);
    // At grazing incidence the main boxes disappear beyond the barrel.
    // Reflect two tall cards at the edge of the set and a smaller ghost
    // from the shallower cemented face behind the front crown.
    float grazing=1.-smoothstep(.26,.89,normalize(cameraPosition-vec3(0.,0.,1.82)).z);
    vec3 under=reflect(-v,normalize(vec3(n.xy*.73,n.z)));
    vec3 left=vec3(-.956,-.119,.239),right=vec3(.848,.32,.285);
    float north=panel(r,left,vec2(.415,.057),-.66,.123);
    float amber=panel(r,right,vec2(.072,.48),.41,.219);
    vec3 reflection=vec3(.064,.405,.501)*north+vec3(.436,.161,.049)*amber;
    reflection+=vec3(.123,.264,.288)*panel(r,vec3(-.938,.182,-.089),vec2(.28,.039),-.28,.064);
    reflection+=vec3(.147,.133,.411)*panel(under,vec3(-.879,-.584,.11),vec2(.5,.081),.78,.225);
    reflection+=vec3(.063,.182,.214)*panel(under,vec3(.897,-.059,.137),vec2(.304,.11),.1,.22);
    float haze=(.34+.66*smoothstep(.05,.95,nv))*grazing;
    finish+=haze*reflection;
    float halo=exp(-95.*abs(length(pos+vec2(.047,.02))-.754));
    finish+=haze*halo*(.6+.4*wave)*vec3(.071,.101,.14);
    float coverage=1.-smoothstep(.79,1.,rad);
    c=mix(c,finish,coverage*.962);
    alpha=mix(alpha,.945,coverage);
    if(match>.0) {
      // Specular mapping on a spherical cap. Solve the
      // half-vector at the original eye, then project that 3D point into
      // the negative. A highlight travels continuously during the handoff.
      vec3 centre=vec3(0.,0.,-4.40377);
      vec3 q=point;
      for(int j=0;j<4;j++)q=centre+6.22377*normalize(r+normalize(sourceEye-q));
      float ok=(1.-smoothstep(1.69,1.948,length(q.xy)))*smoothstep(1.45,1.54,q.z);
      // Split the photographic contribution between the virtual reflection
      // and the contact point. At rest these weights add to exactly one,
      // even in the narrow band where the curved surface meets the rim.
      float reflection=match*ok;
      float contact=(1.-ok)*smoothstep(.969,1.,match);
      float live=1.-reflection-contact;
      c=c*live+recorded(q)*reflection;
      if(contact>0.) c+=recorded(point)*contact;
      alpha=1.-(1.-alpha)*live;
    }
  }
  if(heroLight>0. && coat>.99 && n.z<-.18){
    // The flatter rear element transmits a second, virtual reflection of
    // the adjacent flint surface. The diaphragm stays visible beneath it.
    vec2 pupil=local.xy/2.;
    float z=length(pupil);
    vec3 vn=normalize(vec3(pupil*.39,-1.));
    vec3 ghostRear=reflect(-v,vn);
    float soft=panel(ghostRear,vec3(.53,.66,-.61),vec2(.69,.165),-.16,.34);
    float slit=panel(ghostRear,vec3(-.33,.16,-.91),vec2(.058,.314),.52,.133);
    float sheen=panel(ghostRear,vec3(-.38,-.57,-.71),vec2(.316,.028),-.53,.08);
    float edge=exp(-pow(abs((z-.86)*9.),2.));
    float line=exp(-abs((z-.937)*111.));
    float flare=pow(max(0.,dot(ghostRear,normalize(vec3(-.22,.075,-1.)))),480.);
    vec3 rear=vec3(.006,.017,.051)+soft*vec3(.016,.324,.42)+vec3(.32,.134,.047)*slit;
    rear+=vec3(.36,.427,.694)*sheen+vec3(1.,.883,.77)*flare;
    rear+=vec3(.092,.029,.167)*smoothstep(.09,.95,-pupil.y);
    rear+=vec3(.169,.222,.289)*(.5+.5*wave)*edge+vec3(.225,.294,.311)*line;
    rear+=light*vec3(.476,.518,.723);
    c=mix(c,rear,.916);
    alpha=.827;
  }
  gl_FragColor=mix(stand,vec4(c,min(alpha,1.)),heroLight);
}
`
const backdrop = plateFinish + `
uniform sampler2D negative;
uniform vec4 nativeTile;
uniform vec2 nativeFit,nativeShift;
uniform vec3 sourceEye;
uniform mat3 sourceBasis;
uniform float uncover,coatAmount;
// Distance to the photographed housing, measured along the original ray.
// The four shoulders are from the Bloodshot barrel profiles, in cm.
float barrel(vec2 uv) {
  vec3 ray=sourceBasis*vec3(uv-.5,1.);
  vec2 slope=ray.xy/min(-.001,ray.z);
  vec2 intercept=sourceEye.xy-sourceEye.z*slope;
  float nearZ=-dot(slope,intercept)/max(.000001,dot(slope,slope));
  float lip=length(intercept+slope*clamp(nearZ,1.30,2.19))-3.22;
  float grip=length(intercept+slope*clamp(nearZ,.19,1.31))-3.30;
  float back=length(intercept+slope*clamp(nearZ,-1.38,.2))-3.23;
  float foot=length(intercept+slope*clamp(nearZ,-2.06,-1.35))-2.93;
  return min(min(lip,grip),min(back,foot));
}
uniform float heroLight;
varying vec2 gate;
uniform vec2 pixels;
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
void main(){
  vec2 p=gate*2.-1.;
  float c=exp(-2.78*length((p-vec2(-.34,.32))*vec2(.83,1.12)));
  float w=exp(-4.12*length(p-vec2(.4,-.12)));
  vec3 color=vec3(.006,.013,.032)+vec3(.03,.083,.131)*c+vec3(.129,.052,.012)*w;
  vec2 pos=gate*pixels/min(pixels.x,pixels.y)*22.;
  vec2 cell=floor(pos);
  float seed=hash(cell);
  float dist=length(fract(pos)-.18-vec2(hash(cell+7.),hash(cell+13.))*.64);
  color+=vec3(.41,.19,.065)*exp(-dist*24.)*max(0.,seed-.56);
  color+=.013*(hash(gl_FragCoord.xy)-.5);
  if(heroLight>0.){
    vec2 uv=(vec2(gate.x,1.-gate.y)-.5)*nativeFit+.5+nativeShift;
    vec3 sky=texture2D(negative,nativeTile.xy+nativeTile.zw*clamp(uv,0.,1.)).rgb;
    float d=barrel(uv);
    // Keep the photographed sky fixed. Reveal the studio only where the
    // turning metal exposes an area that was hidden in the original frame.
    // At contact keep the penumbra right up to the rim. Feather outwards
    // during a turn, keeping the highlights on the metal out of the sky.
    float hot=smoothstep(.105,.24,max(sky.r,sky.g));
    float inset=mix(-.135,.0,max(hot,uncover));
    float keep=smoothstep(inset,inset+.034+uncover*.84,d);
    vec3 clean=mix(color*vec3(.89,.91,.965),sky,keep);
    color=mix(color,finishExposure(clean,uv,nativeFit,coatAmount),heroLight);
  }
  gl_FragColor=vec4(color,1.);
}`

export type Pose = { opening: number; yaw: number; tilt: number; from?: OrbitView; transition?: number }
export async function opticalBench(renderer: T.WebGLRenderer, optics: ReturnType<typeof landscape>) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(19, 1, 0.4, 300)
  const canvas = renderer.domElement
  const spin = new T.Group()
  let copy: T.FramebufferTexture | undefined
  const pixels = new T.Vector2()
  const sensor = finder(optics)
  const common = {
    ...sensor.uniforms,
    spread: { value: 0 },
    pixels: { value: pixels },
    through: { value: null as T.Texture | null },
  }
  const { root, nodes, pose } = await makeInstrument((label) =>
    Array.from({ length: 16 }, (_, i) => {
      const optical = i >= 9
      return new T.ShaderMaterial({
        uniforms: {
          ...common,
          label: { value: label },
          material: { value: i },
          eta: { value: optical ? [1.59, 1.66, 1.52, 1.68, 1.56, 1.62, 1.51][i - 9] : 1 },
          coat: { value: optical ? (i - 9) / 6 : 0 },
        },
        transparent: optical,
        depthWrite: !optical,
        vertexShader,
        fragmentShader: optical ? glass : metal,
        side: optical ? T.FrontSide : T.DoubleSide,
        toneMapped: false,
      })
    }),
  )
  const field = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      uniforms: common,
      vertexShader: 'varying vec2 gate; void main(){gate=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: backdrop,
    }),
  )
  field.frustumCulled = false
  field.renderOrder = -10
  const beam = spectralPath(root, nodes)
  spin.add(root)
  scene.add(field, spin)
  const v = new T.Vector3()
  function view({ opening, yaw, tilt, from, transition = 1 }: Pose, source?: Exposure) {
    if (source?.tracks?.orbit) {
      beam(0, 0)
      pose(source.frame / 420)
      root.quaternion.identity()
      spin.quaternion.identity()
      common.spread.value = 0
      sensor.frame(camera, source, canvas.width, canvas.height, yaw, tilt)
    } else {
      sensor.release()
      camera.quaternion.identity()
      camera.fov = 19
      const a = canvas.width / canvas.height
      const portrait = a <= 1
      // The original seven-second take starts by winding the diaphragm.
      // Give its first turn 16% of the control and retain the whole motion.
      const phase = opening < 0.16 ? (0.46 * opening) / 0.16 : 0.46 + ((opening - 0.16) / 0.84) * 0.54
      const widen = ramp(0.05, 0.92, opening)
      pose(from && transition < 1 ? mix(from.exposure.frame / 420, phase, transition) : phase)
      common.spread.value = ramp(0.27, 0.79, opening)
      const incline = Math.abs(Math.sin(yaw - (0.44 + 0.78 * widen)))
      beam(opening, ramp(0.52, 0.9, opening) * (0.21 + 0.79 * incline))
      spin.rotation.set(tilt, yaw, (portrait ? -1.04 : -0.09) * widen - 0.055, 'ZXY')
      spin.updateMatrixWorld(true)
      const tangent = Math.tan((19 * Math.PI) / 360)
      let distance = 0
      const usableHeight = portrait ? 0.545 : canvas.clientHeight < 534 ? 0.56 : 0.692
      const usableWidth = portrait ? 0.91 : 0.88
      // Exact moving shoulders define fit, even when turning the optic end-on.
      for (const z of [
        -2.09 + nodes[25].position.z,
        -0.17 + nodes[25].position.z,
        0,
        0.2 + nodes[24].position.z,
        2.22 + nodes[24].position.z,
      ]) {
        for (let i = 0; i < 32; i++) {
          const phi = (i * Math.PI) / 16
          v.set(Math.cos(phi) * 3.289, Math.sin(phi) * 3.289, z).applyMatrix4(root.matrixWorld)
          distance = Math.max(
            distance,
            v.z + Math.abs(v.x) / (a * tangent * usableWidth),
            v.z + Math.abs(v.y) / (tangent * usableHeight),
          )
        }
      }
      camera.position.set(0, 0, distance)
      camera.setViewOffset(
        canvas.width,
        canvas.height,
        0,
        canvas.height * (portrait ? 0.085 : 0.051),
        canvas.width,
        canvas.height,
      )
      if (from && transition < 1) sensor.approach(camera, spin, root, from, transition)
    }
    if (!copy || canvas.width !== pixels.x || canvas.height !== pixels.y) {
      copy?.dispose()
      copy = new T.FramebufferTexture(canvas.width, canvas.height)
      copy.minFilter = copy.magFilter = T.LinearFilter
      common.through.value = copy
      pixels.set(canvas.width, canvas.height)
    }
    // Capture all opaque work once. The seven curved faces sample that
    // same field at wavelength-dependent offsets and share its depth test.
    camera.layers.set(0)
    renderer.render(scene, camera)
    const tri = renderer.info.render.triangles,
      calls = renderer.info.render.calls
    renderer.copyFramebufferToTexture(copy)
    camera.layers.set(1)
    renderer.autoClear = false
    renderer.render(scene, camera)
    renderer.autoClear = true
    return { triangles: tri + renderer.info.render.triangles, calls: calls + renderer.info.render.calls }
  }
  camera.layers.enableAll()
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera)
  return { view }
}
