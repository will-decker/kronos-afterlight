import * as THREE from 'three';
import { makeFinderEnvironment } from './finder-glass';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

const fieldSize = 430;
type Point = [number, number];

function convexHull(points: Point[]) {
  const sorted = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (items: Point[]) => {
    const edge: Point[] = [];
    for (const p of items) {
      while (edge.length >= 2) {
        const a = edge[edge.length - 2], b = edge[edge.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        edge.pop();
      }
      edge.push(p);
    }
    edge.pop();
    return edge;
  };
  return half(sorted).concat(half([...sorted].reverse()));
}

// Area-light shadows from the dimensions of the two large stationary assemblies.
// Projecting the footprint for each light sample keeps contacts sharp at the base.
function groundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const project = (x: number, y: number, z: number, dx: number, dz: number): Point =>
    [(0.5 + (x + y * dx) / fieldSize) * 1024, (0.5 + (z + y * dz) / fieldSize) * 1024];
  const draw = (points: Point[]) => {
    const hull = convexHull(points);
    ctx.moveTo(...hull[0]);
    for (const pt of hull.slice(1)) ctx.lineTo(...pt);
    ctx.closePath();
  };
  const samples = 80;
  for (let i = 0; i < samples; i++) {
    const angle = i * 2.39996323;
    const radius = Math.sqrt((i + 0.5) / samples);
    const dx = -0.20 + radius * 0.45 * Math.cos(angle);
    const dz = -0.11 + radius * 0.46 * Math.sin(angle);
    const body: Point[] = [], lens: Point[] = [];
    for (const y of [0.2, 85]) {
      for (let k = 0; k < 36; k++) {
        const a = (k + 0.5) * Math.PI / 18;
        body.push(project(72 * Math.sign(Math.cos(a)) + 7 * Math.cos(a), y,
          16 * Math.sign(Math.sin(a)) + 7 * Math.sin(a), dx, dz));
      }
    }
    for (const z of [24, 69.5]) {
      for (let k = 0; k < 72; k++) {
        const a = k * Math.PI / 36;
        lens.push(project(8.3 + 35.27 * Math.cos(a), 35.27 + 35.27 * Math.sin(a), z, dx, dz));
      }
    }
    ctx.fillStyle = 'rgba(31,22,18,0.035)';
    ctx.beginPath();
    draw(body);
    draw(lens);
    ctx.fill();
  }
  const filtered = document.createElement('canvas');
  filtered.width = filtered.height = canvas.width;
  const smooth = filtered.getContext('2d')!;
  smooth.filter = 'blur(3px)';
  smooth.drawImage(canvas,0,0);
  const texture = new THREE.CanvasTexture(filtered);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeStudioEnvironment(pmrem: THREE.PMREMGenerator) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0.205, 0.20, 0.205);
  const addPanel = (x: number, y: number, z: number, w: number, h: number, color: number[]) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      color: new THREE.Color(color[0], color[1], color[2]), side: THREE.DoubleSide
    }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  };
  addPanel(-35, 65, 45, 85, 55, [3.9, 3.67, 3.43]); // broad silk, above shutter end
  addPanel(56, 43, -24, 19, 78, [3.1, 3.05, 3.0]); // long edge along the right shoulder
  addPanel(5, 74, -42, 107, 24, [1.72, 1.74, 1.88]);
  addPanel(11, -29, 71, 102, 37, [0.67, 0.64, 0.63]); // warm bounce in brushed face
  addPanel(-73, 3, -10, 40, 66, [0.066, 0.059, 0.055]); // dark edge card
  addPanel(32, 0, 75, 6, 62, [1.33, 1.36, 1.41]);
  addPanel(9, 81, 14, 130, 16, [5.5, 5.35, 5.2]);
  addPanel(6, 7, -65, 110, 48, [0.28, 0.27, 0.29]);
  addPanel(40, -12, 67, 28, 65, [1.26, 1.2, 1.16]);
  const target = pmrem.fromScene(studio, 0.035, 0.1, 200);
  for (const panel of studio.children as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[]) {
    panel.geometry.dispose();
    panel.material.dispose();
  }
  return target;
}

export async function setUpStudio(scene: THREE.Scene, renderer: THREE.WebGLRenderer, rest: () => Promise<void>) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = makeStudioEnvironment(pmrem);
  await rest();
  const finderEnvironment = makeFinderEnvironment(pmrem);
  await rest();
  pmrem.compileEquirectangularShader();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.92;
  scene.background = new THREE.Color('#040811');

  const key = new THREE.DirectionalLight(0xfff4e9, 0.42);
  key.position.set(-95, 180, 140);
  key.target.position.set(0, 35, 10);
  key.castShadow = true;
  const camera = key.shadow.camera;
  Object.assign(camera, { left: -118, right: 118, top: 105, bottom: -105, near: 10, far: 410 });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.12;
  key.shadow.bias = -0.00013;
  scene.add(key, key.target);
  const softbox = new THREE.DirectionalLight(0xfff7f0, 1.13);
  softbox.position.copy(key.position);
  softbox.target.position.copy(key.target.position);
  scene.add(softbox, softbox.target);
  const fill = new THREE.DirectionalLight(0x98dbff, 0.69);
  fill.position.set(95, 80, -90);
  scene.add(fill, new THREE.HemisphereLight(0xe0f1ff, 0x867d82, 0.43));

  // Local variation on satin metal from the nearby white card reflected in its face.
  const bounce = new THREE.PointLight(0xffeee0, 1600, 0, 2);
  bounce.position.set(-58, 22, 114);
  const edgeGlint = new THREE.PointLight(0x7ad7ff, 710, 0, 2);
  edgeGlint.position.set(38, 134, -109);
  scene.add(bounce, edgeGlint);
  RectAreaLightUniformsLib.init();
  const reflector = new THREE.RectAreaLight(0xffdfb8, 1.58, 80, 36);
  reflector.position.set(62, 18, 146);
  reflector.lookAt(9, 38, 42);
  const rimLight = new THREE.RectAreaLight(0xbddff8, 2.58, 138, 11);
  rimLight.position.set(-15, 133, 54);
  rimLight.lookAt(0, 72, 16);
  scene.add(reflector, rimLight);

  // Neutral textile-free photographic sweep. Fixed world-space grain stays put during orbit.
  const extension = {value:0};
  await rest();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.ShaderMaterial({
    uniforms: {
      edge: { value: new THREE.Color('#040815') }, center: { value: new THREE.Color('#30485d') },
      contact: { value: groundTexture() }, extension
    },
    vertexShader: `
      varying vec3 world;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); world=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }
    `,
    fragmentShader: `
      uniform vec3 edge,center; uniform sampler2D contact; uniform float extension; varying vec3 world;
      float random(vec2 p){ return fract(52.9829189 * fract(dot(p,vec2(0.06711056,0.00583715)))); }
      float mottling(vec2 p) {
        vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
        return mix(mix(random(a),random(a+vec2(1.,0.)),b.x),
          mix(random(a+vec2(0.,1.)),random(a+vec2(1.)),b.x),b.y)-.5;
      }
      void main(){
        vec2 p=world.xz;
        vec3 c=mix(edge,center,exp(-length((p-vec2(-10.,15.))*vec2(.0035,.0023))));
        float noise=random(floor(p*8.0));
        c*=1.0+(noise-.5)*.079+.021*mottling(p*.12)+.018*mottling(p*.037);
        vec2 uv=vec2(.5+p.x/430.,.5-p.y/430.);
        vec4 shadow=texture2D(contact,uv+vec2(0.,extension*smoothstep(24.,68.,p.y)/430.));
        c=mix(c,vec3(.001,.0006,.0004),shadow.a*.98);
        vec2 corner=abs(p)-vec2(73.,17.);
        float soleDistance=max(0.,length(max(corner,vec2(0.)))+min(max(corner.x,corner.y),0.)-7.);
        float soleAO=.63*exp(-soleDistance/1.35)+.22*exp(-soleDistance/6.5);
        vec2 barrelDelta=vec2(p.x-8.3, p.y-clamp(p.y,24.,71.+extension));
        float barrelDistance=length(barrelDelta/vec2(2.3,1.));
        float barrelAO=.69*exp(-barrelDistance/4.8)+.29*exp(-barrelDistance/14.);
        c=mix(c,vec3(.001,.0008,.0006),clamp(max(soleAO,barrelAO),0.,.98));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }
    `
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.25;
  scene.add(floor);
  return {extension, finderEnvironment, floor, environment, pmrem};
}

// Occlusion of the studio's broad indirect fill at the flange, sole and top controls.
// Model dimensions are in mm. Direct highlights remain independent of this term.
export function addAssemblyOcclusion(root: THREE.Object3D) {
  const patched = new Set<THREE.Material>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(mat instanceof THREE.MeshStandardMaterial) || patched.has(mat)) continue;
      patched.add(mat);
      const baseKey = mat.customProgramCacheKey();
      const original = mat.onBeforeCompile;
      mat.onBeforeCompile = function (shader, renderer) {
        original.call(this, shader, renderer);
        shader.vertexShader = 'varying vec3 studioPoint;\n' + shader.vertexShader.replace(
          '#include <project_vertex>', '#include <project_vertex>\n studioPoint = (modelMatrix * vec4(transformed,1.)).xyz;');
        shader.fragmentShader = 'varying vec3 studioPoint;\n' + shader.fragmentShader.replace('#include <aomap_fragment>', `
          #include <aomap_fragment>
          float distFlange = max(0.,length(studioPoint.xy - vec2(8.3,35.27)) - 34.);
          float contactFlange = .46 * exp(-distFlange/5.) * exp(-abs(studioPoint.z-24.)/1.8);
          float contactSole = .48*exp(-max(0.,studioPoint.y)/3.5);
          float occlusion = (1.-contactFlange)*(1.-contactSole);
          reflectedLight.indirectSpecular *= occlusion;
          reflectedLight.indirectDiffuse *= occlusion;
        `);
      };
      mat.customProgramCacheKey = () => baseKey + '-studio-contact';
    }
  });
}
