import * as THREE from 'three';
import { buildIris } from './iris';
import { makeOpticalCell, leadThread } from './optics';

const TAU = Math.PI * 2;
const segments = 144;
type Profile = readonly (readonly [radius: number, z: number])[];

function turned(profile: Profile): THREE.BufferGeometry {
  const geometry = new THREE.LatheGeometry(
    profile.map(([radius, z]) => new THREE.Vector2(radius, z)), segments,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function canvasSurface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 6;
  return { ctx, texture };
}

function makeLettering(texture: THREE.Texture) {
  return new THREE.MeshStandardMaterial({
    map: texture, color: 0xfff4df, roughness: 0.64, metalness: 0.07,
    transparent: true, alphaTest: 0.035, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
}

// Letters follow the machined nameplate and remain attached during an orbit.
function makeNameplate() {
  const side = 1536;
  const { ctx, texture } = canvasSurface(side, side);
  const pxPerMm = side / (2 * 32.6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f6e6c9';
  function engrave(text: string, r: number, fontSize: number, tracking: number, lower: boolean) {
    ctx.font = '400 ' + fontSize * pxPerMm + 'px "Helvetica Neue", Arial, sans-serif';
    const glyphs = [...text];
    const widths = glyphs.map((glyph) => ctx.measureText(glyph).width + tracking * pxPerMm);
    const radius = r * pxPerMm;
    let cursor = -widths.reduce((sum, width) => sum + width, 0) / (2 * radius);
    glyphs.forEach((glyph, i) => {
      const step = widths[i] / radius;
      const angle = cursor + step / 2;
      ctx.save();
      ctx.translate(side / 2 + Math.sin(angle) * radius,
        side / 2 + (lower ? 1 : -1) * Math.cos(angle) * radius);
      ctx.rotate(lower ? -angle : angle);
      ctx.fillText(glyph, 0, 0);
      ctx.restore();
      cursor += step;
    });
  }
  engrave('KRONOS   90mm   f/4', 28.2, 2.77, 0.72, false);
  engrave('No. 000427', 29.15, 2.54, 0.73, true);
  ctx.save(); ctx.translate(side/2,side/2);ctx.rotate(.86);
  ctx.beginPath();ctx.moveTo(0,-31.9*pxPerMm);ctx.lineTo(.37*pxPerMm,-31.06*pxPerMm);
  ctx.lineTo(-.37*pxPerMm,-31.06*pxPerMm);ctx.closePath();ctx.fill();ctx.restore();
  const mesh = new THREE.Mesh(new THREE.RingGeometry(24, 32.6, segments), makeLettering(texture));
  mesh.name = 'Lens name and serial engravings';
  mesh.position.z = 38.775;
  return mesh;
}

function barrelBand(rearRadius: number, frontRadius: number, startZ: number, endZ: number) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const angle = TAU * (u - 0.5);
    for (const [v, z, radius] of [[0, endZ, frontRadius], [1, startZ, rearRadius]]) {
      positions.push(radius * Math.sin(angle), radius * Math.cos(angle), z);
      uvs.push(u, v);
    }
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function focusScale() {
  const { ctx, texture } = canvasSurface(4096, 192);
  const labels = ['0.9', '1', '1.2', '1.5', '2', '3', '5', '10', '∞', 'm'];
  const distances = [.9,1,1.2,1.5,2,3,5,10,Infinity];
  const degrees = distances.map(m => Number.isFinite(m) ? -18 * 8100/(1000*m-90) : 0);
  degrees.push(9);
  const width = ctx.canvas.width;
  const xFromDegrees = (deg: number) => (deg / 360 + 0.5) * width;
  ctx.strokeStyle = ctx.fillStyle = '#f2dfb7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '400 66px "Helvetica Neue", Arial, sans-serif';
  labels.forEach((label, index) => {
    const x = xFromDegrees(degrees[index]);
    ctx.fillText(label, x, 77);
    if (index === 0) ctx.fillText(label,x+width,77);
    if (label === 'm') return;
    ctx.fillRect(x - 1.7, 126, 3.4, 45);
    const later = degrees[index + 1];
    if (index < degrees.length - 2) {
      ctx.fillRect(xFromDegrees((later + degrees[index]) / 2), 149, 2.4, 22);
    }
  });
  const mesh = new THREE.Mesh(barrelBand(33.075,30.795,6.1,16.9), makeLettering(texture));
  mesh.name = 'Engraved distance scale';
  return mesh;
}

// A small aperture scale travels on the selector's outside diameter.
function apertureScale() {
  const {ctx,texture}=canvasSurface(4096,80);
  ctx.fillStyle='#e8d9ba';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='400 43px Arial,sans-serif';
  for(const value of [4,5.6,8,11,16,22]) {
    const angle = -.19*2*Math.log2(value/4) + .86;
    const x = (angle/TAU+.5)*4096;
    ctx.fillText(String(value),x,43);
    ctx.fillRect(x-1.4,3,2.8,11);
  }
  const mesh=new THREE.Mesh(barrelBand(34.596,34.596,34.0,37.55),makeLettering(texture));
  mesh.name='Engraved aperture scale';
  return mesh;
}

// Cross-section of one milled flute, repeated around the full circumference.
function gripGeometry() {
  const count = 140;
  const phases = [0, 0.13, 0.23, 0.66, 0.77, 0.9];
  const lift = [0, 0, 0.92, 1, 0.14, 0];
  const rows = [[24.15, 0], [24.66, 0.70], [25.15, 1], [31.6, 1], [32.3, 0.72], [32.8, 0]];
  const positions: number[] = [], indices: number[] = [];
  const stride = count * phases.length;
  rows.forEach(([z, weight], row) => {
    for (let tooth = 0; tooth < count; tooth++) {
      phases.forEach((phase, step) => {
        const theta = TAU * (tooth + phase) / count + 0.009 * (z - 22.25) / 10.55;
        const shoulder = THREE.MathUtils.smoothstep(z, 24.7, 32.8);
        const radius = 32.0 + 0.98 * shoulder + weight * (0.18 + 0.89 * lift[step]);
        positions.push(radius * Math.sin(theta), radius * Math.cos(theta), z);
        if (row === rows.length - 1) return;
        const j = tooth * phases.length + step;
        const current = row * stride + j, next = row * stride + ((j + 1) % stride);
        indices.push(current, current + stride, next, current + stride, next + stride, next);
      });
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export const macro = { value: 1 };
function frontGlass() {
  const radius = 21.55, sag = 3.85;
  const curvature = (radius * radius + sag * sag) / (2 * sag);
  const edgeZ = 33.75;
  const profile: [number, number][] = [];
  for (let i = 0; i <= 32; i++) {
    const r = radius * (1 - i / 32);
    profile.push([r, edgeZ + sag - curvature + Math.sqrt(curvature * curvature - r * r)]);
  }
  // The front element is an anti-reflection-coated dielectric. Two broad
  // studio cards reflect in its curved surface; the leaves remain visible
  // through the quiet centre. All reflection vectors are in world space.
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide, uniforms: { macro },
    vertexShader: `
      varying vec3 worldPosition;
      varying vec3 worldNormal;
      varying vec2 lensXY;
      void main() {
        lensXY = position.xy;
        vec4 p = modelMatrix * vec4(position, 1.);
        worldPosition = p.xyz;
        worldNormal = normalize((vec4(normalize(normalMatrix * normal),0.) * viewMatrix).xyz);
        gl_Position = projectionMatrix * viewMatrix * p;
      }
    `,
    fragmentShader: `
      varying vec3 worldPosition;
      varying vec3 worldNormal;
      varying vec2 lensXY;
      uniform float macro;
      float card(vec3 ray, vec3 direction, vec2 size, float turn, float softness) {
        vec3 center = normalize(direction);
        vec3 h = normalize(cross(vec3(0.,1.,0.), center));
        vec3 v = cross(center, h);
        vec2 p = vec2(dot(ray,h),dot(ray,v)) / max(.25,dot(ray,center));
        p = mat2(cos(turn),sin(turn),-sin(turn),cos(turn)) * p;
        vec2 q = p / size;
        float footprint = 1. - smoothstep(.83, 1.015, length(q));
        float falloff = pow(smoothstep(-.83, .77, q.y), 1.55);
        return footprint * (.012 + .988 * falloff) * smoothstep(.25,.7,dot(ray,center)) * softness;
      }
      void main() {
        vec3 V = normalize(cameraPosition - worldPosition);
        vec3 N = normalize(worldNormal);
        vec3 R = reflect(-V, N);
        float fresnel = .035 + .965 * pow(1.-max(dot(V,N),0.),5.);
        float teal = card(R,vec3(.40,.39,.90),vec2(.47,.34),-.42,.98);
        float purple = card(R,vec3(.64,.33,.86),vec2(.29,.32),-.70,.76);
        float lower = card(R,vec3(-.19,-.69,.84),vec2(.43,.26),1.83,.44);
        float radius = length(lensXY) / 21.55;
        float rim = smoothstep(.80, .94, radius) * (1.-smoothstep(.975,1.,radius));
        float rimCard = smoothstep(.80,.984,dot(R,normalize(vec3(.72,-.59,.39))));
        float cyanEdge = rim * (.18 + .82*rimCard) *
          smoothstep(.22,.58,R.x) * smoothstep(.28,.72,-R.y);
        float ghost = card(R,vec3(-.08,-.76,.82),vec2(.32,.20),1.57,.45) *
          smoothstep(.42,.86,radius);
        float ghostViolet = card(R,vec3(-.28,-.64,.85),vec2(.35,.20),1.80,.28);
        float minuteRing = (1.-smoothstep(.001,.004,abs(radius-.956))) * (.15 + .85*cyanEdge);
        float edge = 1. - smoothstep(.0,.32,dot(V,N));
        vec3 reflections = teal*vec3(.012,.52,.40) + purple*vec3(.28,.09,.39)
                         + lower*vec3(.16,.071,.21) + cyanEdge*vec3(.007,.16,.14)
                         + ghost*vec3(.029,.20,.17) + ghostViolet*vec3(.15,.065,.19)
                         + minuteRing*vec3(.21,.25,.26);
        float a = clamp(.028 + fresnel + .63*smoothstep(.52,1.,radius) + .64*max(max(teal,purple),max(max(lower,cyanEdge),max(ghost,ghostViolet))) + .25*edge,0.,.84);
        vec3 glass = (vec3(.0018,.0032,.004) + reflections) / max(.14,a);
        gl_FragColor = vec4(mix(glass,glass.bgr*vec3(1.,.56,.36),macro),a*(1.-.90*macro));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(turned(profile), material);
  mesh.name = 'Convex coated front surface';
  mesh.renderOrder = 3;
  return mesh;
}

// A tiled seed texture modulates fine tool marks. Local millimetres keep the
// grain in scale on both the bezel and the individual diaphragm leaves.
function toolingGrain() {
  const size = 256;
  const values = new Uint8Array(size * size * 4);
  let seed = 810447;
  for (let k = 0; k < values.length; k += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    values[k] = values[k+1] = values[k+2] = seed >>> 24;
    values[k+3] = 255;
  }
  const texture = new THREE.DataTexture(values, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function applyTooling(material: THREE.MeshStandardMaterial, texture: THREE.Texture, amplitude: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.microTooling = { value: texture };
    shader.uniforms.grainAmount = { value: amplitude };
    shader.vertexShader = 'varying vec3 toolPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n toolPosition = position;',
    );
    shader.fragmentShader = 'varying vec3 toolPosition; uniform sampler2D microTooling; uniform float grainAmount;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        float toolNoise = texture2D(microTooling,(toolPosition.xy + toolPosition.z * vec2(.46,.31)) / 24.).r - .5;
        float radial = length(toolPosition.xy);
        float latheFrequency = 23.1;
        float movingAverage = 1.-smoothstep(.4,2.8,latheFrequency*fwidth(radial));
        float toolRings = sin(radial*latheFrequency + toolNoise*.4) * movingAverage;
        diffuseColor.rgb *= 1. + (toolNoise * .54 + toolRings *.12)*grainAmount;
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (toolNoise*.11 + toolRings*.025)*grainAmount, .04, 1.);
      `);
  };
}

function sectionCaps(profile: Profile, bore: number, material: THREE.Material) {
  const result = new THREE.Group();
  for (const sign of [-1,1]) {
    const shape = new THREE.Shape();
    const [first, last] = [profile[0], profile[profile.length-1]];
    shape.moveTo(first[1],sign*bore);
    for(const [r,z] of profile) shape.lineTo(z,sign*r);
    shape.lineTo(last[1],sign*bore);
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape);
    geometry.rotateY(-Math.PI/2);
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name = 'Exposed turned wall';
    mesh.position.x = -.025;
    result.add(mesh);
  }
  return result;
}

function inspectionRule() {
  const {ctx, texture}=canvasSurface(1024,228);
  ctx.fillStyle='#222829'; ctx.fillRect(0,0,1024,228);
  ctx.strokeStyle=ctx.fillStyle='#dfd7c8';
  ctx.lineWidth=3;
  ctx.font='400 65px Arial,sans-serif'; ctx.textAlign='center';
  for(let i=0;i<=10;i++){
    const x=128+i*72;
    ctx.beginPath();ctx.moveTo(x,10);ctx.lineTo(x,i%5===0?106:66);ctx.stroke();
    if(i%5===0)ctx.fillText(String(i),x,184);
  }
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1024/(72*1.18),3.75),
    new THREE.MeshStandardMaterial({map:texture,metalness:.22,roughness:.55}));
  mesh.rotation.y=-Math.PI/2;
  mesh.position.set(-.32,-27.4, 10+(512-128)/(72*1.18));
  mesh.name='Fixed focus travel gauge in millimetres';
  return mesh;
}

// The camera can be assembled between film frames. Other consumers can
// still request the synchronous version below.
export function* lensAssembly() {
  const group = new THREE.Group();
  group.name = '90 mm lens assembly';
  const black = new THREE.MeshStandardMaterial({ color: 0x343335, roughness: 0.31, metalness: 0.70 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x737271, roughness: 0.23, metalness: 0.87 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x434247, roughness: 0.40, metalness: 0.62 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xdebb81, roughness: 0.22, metalness: 0.79 });
  const dullBrass = new THREE.MeshStandardMaterial({ color: 0x906e43, roughness: 0.37, metalness: 0.88 });
  const blackened = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.5, metalness: 0.53 });
  const thread = new THREE.MeshStandardMaterial({ color: 0x3b3a39, roughness: 0.38, metalness: 0.81 });
  const face = new THREE.MeshStandardMaterial({ color: 0x3b3938, roughness: 0.43, metalness: 0.62 });
  const grain = toolingGrain();
  for (const material of [black, rim, grip, brass, thread, face]) applyTooling(material, grain, 0.8);
  const fixed = new THREE.Group(), carriage = new THREE.Group();
  const rotaryScale = new THREE.Group(), rotaryGrip = new THREE.Group(), selector = new THREE.Group();
  fixed.name='Fixed mount and focus index'; carriage.name='Keyed optical carriage';
  rotaryScale.name='Rotary distance index'; rotaryGrip.name='Rotary focus grip';
  selector.name='Aperture selector';
  group.add(fixed,carriage);fixed.add(rotaryScale);carriage.add(rotaryGrip,selector);
  const fixedCross = new THREE.Group(), movingCross = new THREE.Group();
  fixedCross.visible = movingCross.visible = false;
  fixed.add(fixedCross); carriage.add(movingCross);
  const steelFace=new THREE.MeshStandardMaterial({color:0x76746a,metalness:.67,roughness:.37,side:THREE.DoubleSide});
  const brassFace=new THREE.MeshStandardMaterial({color:0xd0b07c,metalness:.64,roughness:.32,side:THREE.DoubleSide});
  applyTooling(steelFace,grain,.50);applyTooling(brassFace,grain,.50);
  const plane=new THREE.Plane(new THREE.Vector3(1,0,0),0);
  const clipMaterials = new Set<THREE.Material>();
  let assembly=fixed, cross=fixedCross, cut=false;
  function registerMesh(mesh: THREE.Mesh) {
    const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    for (const mat of materials) clipMaterials.add(mat);
    assembly.add(mesh);
    return mesh;
  }
  function part(name: string, geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true;
    return registerMesh(mesh);
  }
  function lathe(name: string, profile: Profile, material: THREE.Material, bore?: number) {
    if (bore === undefined) return part(name,turned(profile),material);
    const [first,last]=[profile[0],profile[profile.length-1]];
    const closed: Profile=[...profile,[bore,last[1]],[bore,first[1]],first];
    const cap=sectionCaps(profile,bore,material===brass || material===dullBrass?brassFace:steelFace);
    cap.name=name+' section faces';cross.add(cap);
    return part(name,turned(closed),material);
  }
  lathe('Black bayonet flange', [[28,-.55],[33.3,-.55],[34.38,.05],[34.58,.65],
    [34.58,1.65],[34.35,2.02],[33.76,2.45],[32.92,2.45],[32.92,2.98],
    [32.65,3.22],[30.9,3.22]],black,26.1);
  lathe('Mount chamfer', [[34.55,.65],[34.61,.78],[34.61,1.05],[34.55,1.14]],rim);
  lathe('Index collar', [[31.9,2.7],[33.05,3.05],[33.15,3.4],[33.15,5.36],
    [32.7,5.82],[31.72,5.82]],black,29.7);
  yield;
  assembly=rotaryScale;
  const scaleHit=lathe('Distance scale drum', [[32.75,5.45],[33.16,5.6],[33.06,6.1],[30.78,16.9],[30.72,17.3]],black,30.66);
  registerMesh(focusScale());
  assembly=carriage;cross=movingCross;
  lathe('Male helicoid sleeve', [[29.8,6.15],[29.96,6.52],[29.96,24.15],[29.75,24.40]],dullBrass,28.85);
  part('Four-start brass helicoid',leadThread(),brass);
  lathe('Exposed brass helicoid', [[30.65,16.9],[31.0,16.98],[32.35,17.08],[32.63,17.3],
    [32.71,17.58],[32.79,22.94],[32.90,23.14],[32.91,23.56],[32.65,24.1],[32.0,24.2]],brass,30.22);
  for (const z of [18.0,18.28,22.96]) {
    lathe('Fine brass turning line', [[32.72,z],[32.79,z+.05],[32.72,z+.1]],dullBrass);
  }
  yield;
  assembly=rotaryGrip;
  lathe('Grip undercut', [[31.6,23.95],[32.05,24.07],[32.05,33.01],[31.5,33.2]],blackened,30.72);
  const gripHit=part('Fluted focus grip',gripGeometry(),grip);
  movingCross.add(sectionCaps([[32,24.15],[33,25.15],[34.0,31.6],[32.98,32.8]],31.92,steelFace));
  yield;
  assembly=selector;
  const apertureHit=lathe('Front barrel outer shoulder', [[32.42,32.48],[33.22,32.68],[33.92,32.99],
    [34.49,33.48],[34.58,33.82],[34.58,37.72],[34.46,38.05],[34.11,38.39],
    [33.28,39.15],[33.00,39.26],[32.55,39.26],[32.37,39.09],[32.37,38.44]],black,31.72);
  registerMesh(apertureScale());
  lathe('Polished front turning', [[33.48,38.98],[33.26,39.16],[33.02,39.275],[32.87,39.275]],rim);
  assembly=carriage;
  lathe('Engraved retaining bezel', [[32.43,38.32],[32.29,38.54],[32.12,38.76],
    [23.87,38.76],[23.65,38.63],[23.45,38.41],[23.32,38.24]], face,22.99);
  lathe('Inner bezel bright bevel', [[23.89,38.76],[23.77,38.72],[23.64,38.61]],thread);
  registerMesh(makeNameplate());
  lathe('Optical well', [[23.37,38.32],[23.03,38.23],[22.92,37.54],
    [22.36,37.22],[22.17,36.5],[21.77,36.23],[21.56,35.36],
    [21.5,33.1],[21.66,32.95]],blackened);
  const bevelGlass = new THREE.MeshPhysicalMaterial({color: 0x302d34, roughness: 0.19,
    metalness: 0.52, iridescence: 0.32, iridescenceThicknessRange: [180,380]});
  lathe('Ground outer edge of optical element', [[22.39,36.81],[22.22,36.3],[21.54,34.74],[21.52,33.73]],bevelGlass).receiveShadow = false;
  for (const [r,z] of [[23.0,37.92],[22.56,37.30],[21.96,36.45],[21.55,35.40]]) {
    lathe('Machined optical baffle', [[r+.17,z+.12],[r,z+.12],[r-.05,z],[r,z-.1]],thread).receiveShadow = false;
  }
  yield;
  const optics=makeOpticalCell(frontGlass());
  carriage.add(...optics.elements);
  const iris=buildIris();
  iris.group.position.z=20;
  carriage.add(iris.group);
  iris.group.traverse(o=>{
    if(o instanceof THREE.Mesh)for(const material of Array.isArray(o.material)?o.material:[o.material])clipMaterials.add(material);
  });
  // Keep razor-thin blade faces legible under the front coating.
  for (const blade of iris.blades) {
    if (blade.material instanceof THREE.MeshStandardMaterial) applyTooling(blade.material,grain,.82);
  }

  // Four pilots and their stepped shoulders locate the ground glass rims.
  const sections=[
    [21.65,25.15,31.85,33.38],[19.6,23.60,26.86,27.51],
    [18.38,22.45,21.80,22.36],[17.42,22.45,16.18,16.74],
    [19.57,23.48,11.47,12.02],[17.88,22.58,6.40,6.96],
    [20.12,24.10,.81,1.48],
  ];
  sections.forEach(([inside,outside,z1,z2], i)=>{
    lathe('E'+(i+1)+' locating seat',[[inside,z1],[outside-.23,z1],
      [outside,z1+.15],[outside,z2],[outside-.24,z2+.17],[inside,z2+.17]],i%3===1?dullBrass:blackened,inside);
  });
  assembly=fixed; cross=fixedCross;
  const backing=part('Film gate light trap',new THREE.CircleGeometry(26,96),
    new THREE.MeshStandardMaterial({color:0x0a0a0b,roughness:.92}));
  backing.position.z=.02;
  const index=part('Vermilion lens index',new THREE.SphereGeometry(.95,24,16),
    new THREE.MeshStandardMaterial({color:0xae3322,roughness:.3,metalness:.12}));
  index.scale.set(1,.72,1);index.position.set(0,33.11,4.11);

  // The scribed rule stays bolted to the mount; the brass carriage key
  // moves above it. Their relative separation reads correctly in section.
  fixedCross.add(inspectionRule());
  const bed=new THREE.Mesh(new THREE.BoxGeometry(2.70,4.2,14.6),blackened);
  bed.position.set(1.1,-27.35,14.0);bed.name='Mount guide and scale bed';fixedCross.add(bed);
  const key=new THREE.Mesh(new THREE.BoxGeometry(3.3,1.45,3.40),brassFace);
  key.name='Travelling anti-rotation key';key.position.set(1.09,-24.68,10);
  movingCross.add(key);
  const pointerShape=new THREE.Shape();
  pointerShape.moveTo(-.60,.55);pointerShape.lineTo(.60,.55);pointerShape.lineTo(0,-.86);pointerShape.closePath();
  const pointer=new THREE.Mesh(new THREE.ShapeGeometry(pointerShape),new THREE.MeshBasicMaterial({color:0xdc7451,side:THREE.DoubleSide}));
  pointer.name='Carriage travel index';pointer.rotation.y=-Math.PI/2;pointer.position.set(-.64,-25.07,10);
  movingCross.add(pointer);

  const focusHitTargets: THREE.Object3D[]=[scaleHit,gripHit];
  const apertureHitTargets: THREE.Object3D[]=[apertureHit];
  for(const handle of [scaleHit,gripHit,apertureHit]) {
    const pick=handle.raycast.bind(handle);
    handle.raycast=(ray, hits)=>{
      const count=hits.length;
      pick(ray,hits);
      if(cut) {
        for(let i=hits.length-1;i>=count;i--)if(plane.distanceToPoint(hits[i].point)<-.001)hits.splice(i,1);
      }
    };
  }
  function setCutaway(enabled:boolean) {
    cut=enabled;
    group.updateWorldMatrix(true,false);
    plane.set(new THREE.Vector3(1,0,0),0).applyMatrix4(group.matrixWorld);
    for(const mat of clipMaterials){
      mat.clippingPlanes=[plane]; mat.clipShadows=true;
    }
    fixedCross.visible=movingCross.visible=enabled;
    optics.setCutaway(enabled);
  }
  function setFocusTravel(mm:number) {
    if(!Number.isFinite(mm))return;
    const travel=THREE.MathUtils.clamp(mm,0,10);
    group.updateWorldMatrix(true,false);
    const axisScale=new THREE.Vector3().setFromMatrixColumn(group.matrixWorld,2).length() || 1;
    carriage.position.z=travel/axisScale;
    rotaryScale.rotation.z=rotaryGrip.rotation.z=-Math.PI*travel/10;
  }
  function setAperture(fNumber:number) {
    if(!Number.isFinite(fNumber))return;
    const f=THREE.MathUtils.clamp(fNumber,4,22);
    iris.setAperture(f);
    selector.rotation.z=-.19*2*Math.log2(f/4);
  }
  setAperture(16);
  function section(amount:number) {
    if ((amount>0)!==cut) setCutaway(amount>0);
    plane.constant=36*(1-amount)-group.position.x;
    fixedCross.visible=movingCross.visible=amount>.997;
  }
  setCutaway(false);
  return {carriage,iris,section,group,elements:optics.elements as readonly THREE.Object3D[],
    setAperture,setFocusTravel,setCutaway,focusHitTargets,apertureHitTargets};
}

export function buildLensMechanism() {
  const parts=lensAssembly();
  let step=parts.next();
  while(!step.done) step=parts.next();
  return step.value;
}

export function buildLens(): THREE.Group {
  return buildLensMechanism().group;
}
