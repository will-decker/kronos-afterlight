import * as THREE from 'three';

type ElementDrawing = {
  radius: number;
  frontEdge: number;
  frontSag: number;
  rearEdge: number;
  rearSag: number;
  form: string;
};

// All dimensions are in lens-local millimetres. The group origin for each
// optic is midway between the vertices of its two spherical surfaces.
export const drawings: ElementDrawing[] = [
  {radius:21.55, frontEdge:33.75, frontSag:3.85, rearEdge:33.02, rearSag:-1.10, form:'biconvex crown'},
  {radius:19.5, frontEdge:29.55, frontSag:.52, rearEdge:27.05, rearSag:1.38, form:'negative meniscus'},
  {radius:18.25, frontEdge:24.25, frontSag:1.72, rearEdge:21.90, rearSag:.15, form:'positive meniscus'},
  {radius:17.30, frontEdge:18.23, frontSag:-.62, rearEdge:16.42, rearSag:-1.12, form:'negative-front meniscus'},
  {radius:19.45, frontEdge:12.72, frontSag:1.47, rearEdge:11.72, rearSag:-.91, form:'biconvex relay'},
  {radius:17.75, frontEdge:9.16, frontSag:-.73, rearEdge:6.50, rearSag:1.13, form:'biconcave flint'},
  {radius:20.00, frontEdge:3.39, frontSag:.70, rearEdge:.96, rearSag:.11, form:'field lens'},
];

export function sagAt(y: number, radius: number, sag: number) {
  if (!sag) return 0;
  const curvature = (radius * radius + sag * sag) / (2 * Math.abs(sag));
  const magnitude = Math.sqrt(Math.max(0,curvature * curvature - y * y));
  return Math.sign(sag) * (magnitude - (curvature - Math.abs(sag)));
}

function opticsGeometry(drawing: ElementDrawing, origin: number, half: boolean) {
  const {radius, frontEdge, frontSag, rearEdge, rearSag} = drawing;
  const profile: THREE.Vector2[] = [];
  const steps = 20;
  for (let i=0; i<=steps; i++) {
    const r = radius * i / steps;
    profile.push(new THREE.Vector2(r, rearEdge + sagAt(r,radius,rearSag) - origin));
  }
  for (let i=steps; i>=0; i--) {
    const r = radius * i / steps;
    profile.push(new THREE.Vector2(r, frontEdge + sagAt(r,radius,frontSag) - origin));
  }
  // LatheGeometry starts on +Z and advances toward +X in its native XZ plane.
  // After rotation onto the optical axis this half always retains world-local +X.
  const geometry = new THREE.LatheGeometry(profile, half ? 42 : 72, 0, half ? Math.PI : 2*Math.PI);
  geometry.rotateX(Math.PI/2);
  return geometry;
}

function glassSection(d: ElementDrawing, origin: number, hue: number) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const edges: number[] = [], edgeColors:number[]=[];
  const steps=72;
  let lastRear=0, lastFront=0, lastY=0;
  for (let i=0; i<=steps; i++) {
    const y = d.radius * (2*i/steps-1);
    const rear = d.rearEdge + sagAt(y,d.radius,d.rearSag)-origin;
    const front = d.frontEdge + sagAt(y,d.radius,d.frontSag)-origin;
    for (const [u,z] of [[0,rear],[.52,(front+rear)/2],[1,front]]) {
      positions.push(-.012,y,z);
      uv.push(u,y/d.radius);
    }
    if (i < steps) {
      const a=3*i;
      indices.push(a,a+1,a+3,a+3,a+1,a+4,a+1,a+2,a+4,a+4,a+2,a+5);
    }
    if (i) {
      edges.push(-.035,lastY,lastRear,-.035,y,rear,-.035,lastY,lastFront,-.035,y,front);
    }
    if (!i || i === steps) edges.push(-.035,y,rear,-.035,y,front);
    lastRear=rear; lastFront=front; lastY=y;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const section=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    uniforms:{tint:{value:new THREE.Color().setHSL(hue,.33,.56,THREE.SRGBColorSpace)},offset:{value:origin*.039}},
    vertexShader:`
      varying vec2 point;
      void main(){point=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 point; uniform vec3 tint; uniform float offset;
      void main(){
        float u=point.x, y=point.y;
        float left=1.-smoothstep(0.,.16,u);
        float right=smoothstep(.66,1.,u);
        float polish=exp(-13.*abs(y-.30-.11*sin(offset)));
        float darkBand=exp(-6.*abs(y+.52));
        float crown=smoothstep(.63,1.,abs(y));
        float alpha=.26 + .22*left+.24*right+.19*crown + .11*polish;
        vec3 body=mix(tint*.33,tint*.78,smoothstep(-.75,.75,y))*(1.-.45*darkBand);
        vec3 reflected=vec3(.24,.68,.76)*(.35*left+.49*right) + polish*vec3(.17,.26,.28);
        gl_FragColor=vec4(body+reflected,clamp(alpha,.12,.83));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  section.name='Polished optical section';
  section.renderOrder=3;
  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(edges,3));
  for(let i=0;i<edges.length;i+=3) {
    const y=edges[i+1]/d.radius;
    const c=new THREE.Color().setHSL(.516+.028*Math.sin(hue*12),.37,.50+.23*Math.abs(y),THREE.SRGBColorSpace);
    edgeColors.push(c.r,c.g,c.b);
  }
  edgeGeometry.setAttribute('color',new THREE.Float32BufferAttribute(edgeColors,3));
  const highlights = new THREE.LineSegments(edgeGeometry,
    new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.72,depthWrite:false}));
  highlights.renderOrder=4;
  const curvedBack:number[] = [];
  for(let i=0;i<=steps;i++){
    const t=i/steps*Math.PI;
    const r=d.radius*Math.sin(t)*.61;
    const y=Math.cos(t)*d.radius;
    const radial=Math.hypot(r,y);
    curvedBack.push(r,y,d.rearEdge+sagAt(radial,d.radius,d.rearSag)-origin);
  }
  const curveGeometry=new THREE.BufferGeometry();
  curveGeometry.setAttribute('position',new THREE.Float32BufferAttribute(curvedBack,3));
  const rearGlint=new THREE.Line(curveGeometry,new THREE.LineBasicMaterial({
    color:0xbce8e5,transparent:true,opacity:.22,depthWrite:false,
  }));
  rearGlint.renderOrder=2;
  section.add(rearGlint);
  section.add(highlights);
  return section;
}

export function makeOpticalCell(coating: THREE.Mesh) {
  const elements: THREE.Group[] = [];
  const wholeMeshes: THREE.Mesh[] = [];
  const sectionGroups: THREE.Group[] = [];
  drawings.forEach((d,i)=>{
    const origin = (d.frontEdge+d.frontSag+d.rearEdge+d.rearSag)/2;
    const element = new THREE.Group();
    element.name = 'E'+(i+1)+' · '+d.form;
    element.userData.element = i+1;
    element.position.z = origin;
    const hue = [.435,.53,.42,.52,.43,.60,.455][i];
    const full = new THREE.Mesh(opticsGeometry(d,origin,false),new THREE.MeshPhysicalMaterial({
      color:0xe2f4ef, metalness:0, roughness:.13, ior:1.5, transparent:true,
      opacity: i === 0 ? .014 : .021, depthWrite:false, envMapIntensity:.36,
    }));
    full.name='Closed polished glass solid';
    full.renderOrder=1;
    full.userData.opticalElement=i+1;
    element.add(full);
    wholeMeshes.push(full);
    const section = new THREE.Group();
    const half = new THREE.Mesh(opticsGeometry(d,origin,true),new THREE.MeshPhysicalMaterial({
      color: new THREE.Color().setHSL(hue,.24,.38,THREE.SRGBColorSpace),
      roughness:.115, metalness:.10, clearcoat:1, transparent:true, opacity:.22,
      depthWrite:false, side:THREE.DoubleSide, envMapIntensity:1,
    }));
    half.name='Retained optical half';
    section.add(half,glassSection(d,origin,hue));
    section.visible=false;
    element.add(section);
    sectionGroups.push(section);
    elements.push(element);
  });
  coating.position.z=-elements[0].position.z;
  elements[0].add(coating);
  return {
    elements, drawings,
    setCutaway(cut:boolean) {
      wholeMeshes.forEach(mesh=>{mesh.visible=false;});
      sectionGroups.forEach(group=>{group.visible=cut;});
      coating.visible=!cut;
    },
  };
}

export function leadThread() {
  const coordinates:number[]=[], triangles:number[]=[];
  const lead=20/1.18;
  const zStart=6.6, zEnd=24.05;
  const steps=176;
  for(let start=0; start<4; start++) {
    const offset=coordinates.length/3;
    for(let i=0; i<=steps; i++) {
      const t=i/steps;
      const z = zStart+(zEnd-zStart)*t;
      const angle=2*Math.PI*(z-zStart)/lead+start*Math.PI/2;
      for(const [r,dz] of [[29.87,-.76],[30.61,-.20],[30.61,.16],[29.87,.76]]) {
        coordinates.push(r*Math.cos(angle),r*Math.sin(angle),z+dz);
      }
      if(i===steps) continue;
      for(let k=0;k<3;k++){
        const a=offset+4*i+k;
        triangles.push(a,a+4,a+1,a+1,a+4,a+5);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(coordinates,3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  return g;
}
