import * as THREE from 'three';

const count = 9;
const turn = 2 * Math.PI;
const sector = turn / count;
const pivotRadius = 24.5;
const edgeRadius = 38;
const edgeCenterY = -36;
const followerOffset = new THREE.Vector2(-1.5, 5.2);
const origin = new THREE.Vector2();
const ringStroke = -Math.PI / 10;

// All nine working edges are circular arcs. In a 40-degree sector the opening
// follows one circle. Its polar area, divided by pi, gives the radius squared
// of an equal-area pupil. The shader's clear central region preserves that hole.
function pupilDiameter(angle: number, radialScale: number) {
  const centerX = pivotRadius * (1 - Math.cos(angle)) - edgeCenterY * Math.sin(angle);
  const centerY = -pivotRadius * Math.sin(angle) + edgeCenterY * Math.cos(angle);
  const centerDistance = Math.hypot(centerX, centerY);
  let sum = 0;
  const samples = 48;
  for (let i = 0; i < samples; i++) {
    const ray = sector * (i + 0.5) / samples - sector / 2;
    const lateral = centerDistance * Math.sin(ray);
    const radius = Math.sqrt(edgeRadius ** 2 - lateral ** 2) - centerDistance * Math.cos(ray);
    sum += radius ** 2;
  }
  return 2 * radialScale * Math.sqrt(sum / samples);
}

function angleForStop(fNumber: number, radialScale: number) {
  const diameter = 90 / fNumber;
  let open = -0.55, closed = 0.04;
  for (let iteration = 0; iteration < 27; iteration++) {
    const middle = (open + closed) / 2;
    if (pupilDiameter(middle, radialScale) > diameter) open = middle;
    else closed = middle;
  }
  return (open + closed) / 2;
}

type EdgePoint = [x: number, y: number];
function edgeY(points: EdgePoint[], x: number) {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    if (x <= bx) return THREE.MathUtils.lerp(ay, by, (x - ax) / (bx - ax));
  }
  return points[points.length - 1][1];
}

function makeLeaf() {
  const arc = (x: number) => edgeCenterY + Math.sqrt(edgeRadius ** 2 - x ** 2);
  const left: EdgePoint[] = [[-18,.6],[-17,-2],[-16.99,arc(-16.99)]];
  const right: EdgePoint[] = [[23.5,arc(23.5)],[24.7,-4.4],[25.8,-2.1],[25.9,1.3]];
  const back: EdgePoint[] = [[-18,.6],[-17.9,4.1],[-16.7,8.7],[-14,12.8],[-10,16],[-3.4,17.3],
    [4,16.7],[11,14.6],[16,12.1],[20.8,8.4],[24.2,4.1],[25.9,1.3]];
  const across = [0,.006,.015,.029,.05,.08,.12,.18,.25,.33,.42,.51,.60,.69,.78,.86,.93,1];
  const stations = new Set<number>([...left, ...right, ...back].map(p => p[0]));
  for (let i = 1; i < 84; i++) stations.add(-18 + 43.9 * i / 84);

  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = [];
  const rowLength = across.length;
  const xs = [...stations].sort((a,b) => a-b);
  for (const [row, x] of xs.entries()) {
    const edge = x < -16.99 ? edgeY(left, x) : x > 23.5 ? edgeY(right, x) : arc(x);
    const outer = edgeY(back, x);
    for (const [column, t] of across.entries()) {
      const y = THREE.MathUtils.lerp(edge, outer, t);
      // A shallow twist lets each working edge pass over its neighbour. The
      // entire formed leaf rotates rigidly about its pin, including this twist.
      const winding = THREE.MathUtils.euclideanModulo(Math.atan2(y,x) + 0.9, turn) - 0.9;
      positions.push(x - pivotRadius, y, 0.20 - 0.12 * winding);
      uv.push(x / 7, y / 7);
      const edgeLight = column === 0 ? 0.28 : column === 1 ? .65 : column === 2 ? 1.06 : .91 + .07*t;
      colors.push(edgeLight, edgeLight, edgeLight);
      if (row + 1 < xs.length && column + 1 < rowLength) {
        const a = row * rowLength + column;
        indices.push(a, a + rowLength, a + 1, a + 1, a + rowLength, a + rowLength + 1);
      }
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

function steelGrain() {
  const size = 128, rgba = new Uint8Array(size * size * 4);
  let state = 61729;
  for (let i = 0; i < rgba.length; i += 4) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const level = 185 + ((state >>> 24) % 71);
    rgba.set([level, level, level, 255], i);
  }
  const texture = new THREE.DataTexture(rgba,size,size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function annulus(inner: number, outer: number) {
  const face = new THREE.Shape();
  face.absarc(0,0,outer,0,turn,false);
  const bore = new THREE.Path();
  bore.absarc(0,0,inner,0,turn,true);
  face.holes.push(bore);
  return face;
}

function pinAt(bladeAngle: number) {
  return followerOffset.clone().rotateAround(origin, bladeAngle).add(new THREE.Vector2(pivotRadius,0));
}

// Each slot is the swept follower path in the rotating ring's own frame.
// The slot is slightly wider than the follower shaft and has rounded ends.
function makeSlot(index: number, closed: number, open: number) {
  const path: THREE.Vector2[] = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const point = pinAt(THREE.MathUtils.lerp(closed,open,t));
    path.push(point.rotateAround(origin, index * sector - ringStroke*t));
  }
  const halfWidth = .61;
  const normals = path.map((_, i) => {
    const tangent = path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(i-1,0)]).normalize();
    return new THREE.Vector2(-tangent.y,tangent.x).multiplyScalar(halfWidth);
  });
  const outline = path.map((p, i) => p.clone().add(normals[i]));
  const last = path.length-1;
  for (let i = 1; i < 10; i++) {
    outline.push(normals[last].clone().rotateAround(origin,-i*Math.PI/10).add(path[last]));
  }
  for (let i = last; i >= 0; i--) outline.push(path[i].clone().sub(normals[i]));
  for (let i = 1; i < 10; i++) {
    outline.push(normals[0].clone().negate().rotateAround(origin,-i*Math.PI/10).add(path[0]));
  }
  const slot = new THREE.Path(outline);
  slot.closePath();
  return slot;
}

function pinGeometry(points: EdgePoint[]) {
  const geometry = new THREE.LatheGeometry(points.map(([r,z]) => new THREE.Vector2(r,z)),24);
  return geometry.rotateX(Math.PI/2);
}

export function buildIris(radialScale = 1.02) {
  const group = new THREE.Group();
  group.name = 'Nine-blade mechanical diaphragm';
  const closed = angleForStop(22, radialScale), open = angleForStop(4, radialScale);
  const bladeGeometry = makeLeaf();
  const roughnessMap = steelGrain();
  const steel = new THREE.MeshStandardMaterial({ color:0x534f50, metalness:.34, roughness:.53,
    roughnessMap, vertexColors:true, side:THREE.DoubleSide });
  const carrierMaterial = new THREE.MeshStandardMaterial({color:0x36383a,metalness:.74,roughness:.37});
  const driveMaterial = new THREE.MeshStandardMaterial({color:0x9f8059,metalness:.88,roughness:.35});
  const polished = new THREE.MeshStandardMaterial({color:0xbcbcc0,metalness:.87,roughness:.27});
  const plateGeometry = (shape: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(shape,{
    depth, bevelEnabled:false, curveSegments:32,
  });
  const carrier = new THREE.Mesh(plateGeometry(annulus(21.9,28.5),.29),carrierMaterial);
  carrier.name = 'Fixed iris carrier';
  carrier.position.z = -.84;
  const ringFace = annulus(22.6,28.25);
  for (let i=0; i<count; i++) ringFace.holes.push(makeSlot(i, closed, open));
  const driveRing = new THREE.Mesh(plateGeometry(ringFace,.25),driveMaterial);
  driveRing.name = 'Aperture drive ring with nine cam slots';
  driveRing.position.z = .50;
  group.add(carrier,driveRing);

  const pivotPin = pinGeometry([[0,-.64],[.61,-.64],[.61,.12],[.85,.15],[.88,.23],[.72,.30],[0,.30]]);
  const followerPin = pinGeometry([[0,.0],[.46,.0],[.46,.76],[.75,.78],[.78,.88],[.67,.97],[0,.97]]);
  const blades: THREE.Mesh[] = [], pivots: THREE.Mesh[] = [], followers: THREE.Mesh[] = [];
  const tints = [1,.96,1.025,.92,.99,1.02,.955,1.015,.975];
  for (let i=0; i<count; i++) {
    const a = i*sector;
    const surface = steel.clone();
    surface.color.multiplyScalar(tints[i]);
    const blade = new THREE.Mesh(bladeGeometry,surface);
    blade.name = 'Iris leaf ' + (i+1);
    blade.position.set(pivotRadius*Math.cos(a),pivotRadius*Math.sin(a),0);
    const pivot = new THREE.Mesh(pivotPin,polished);
    pivot.name = 'Iris pivot ' + (i+1);
    pivot.position.copy(blade.position);
    const follower = new THREE.Mesh(followerPin,polished);
    follower.name = 'Iris follower ' + (i+1);
    follower.position.set(followerOffset.x,followerOffset.y,0);
    blade.add(follower);
    group.add(blade,pivot);
    blades.push(blade); pivots.push(pivot); followers.push(follower);
  }
  function setAperture(fNumber: number) {
    const angle = angleForStop(THREE.MathUtils.clamp(fNumber,4,22),radialScale);
    for (let i=0; i<count; i++) blades[i].rotation.z = i*sector + angle;
    driveRing.rotation.z = ringStroke * (angle-closed)/(open-closed);
  }
  setAperture(16);
  return {group, blades, pivots, followers, carrier, driveRing, setAperture,
    pupilDiameter: () => pupilDiameter(blades[0].rotation.z,radialScale)};
}
