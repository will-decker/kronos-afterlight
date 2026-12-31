import * as THREE from 'three'

type Segment = [number, number] | [number, number, number, number]
type Glyph = { width: number; loops: Segment[][] }

// Engraver's block figures. Each closed contour is a cutting boundary in a
// 100-unit cap height. The second and third loops leave solid brass counters.
const figures: Record<string, Glyph> = {
  '0': { width: 82, loops: [
    [[41,102],[80,102,80,51],[80,-2,41,-2],[2,-2,2,51],[2,102,41,102]],
    [[41,85],[22,85,22,51],[22,15,41,15],[60,15,60,51],[60,85,41,85]],
  ] },
  '1': { width: 57, loops: [
    [[3,73],[27,97],[47,100],[47,0],[27,0],[27,75],[12,62]],
  ] },
  '2': { width: 81, loops: [
    [[3,0],[3,14],[13,34,42,52],[59,63,59,73],[59,85,43,85],[25,86,22,69],
      [3,71],[7,102,43,102],[80,102,80,74],[80,53,52,36],[34,25,27,17],[80,17],[80,0]],
  ] },
  '3': { width: 81, loops: [
    [[2,26],[22,29],[25,14,42,14],[61,14,61,29],[61,43,42,43],[29,43],[29,58],
      [42,58],[58,58,58,72],[58,85,43,85],[28,86,24,72],[4,74],[10,102,43,102],
      [78,102,78,75],[78,59,64,52],[81,45,81,28],[81,-2,42,-2],[8,-2,2,26]],
  ] },
  '4': { width: 85, loops: [
    [[0,23],[0,40],[50,100],[69,100],[69,40],[83,40],[83,23],[69,23],[69,0],[50,0],[50,23]],
    [[21,40],[50,40],[50,76]],
  ] },
  '5': { width: 81, loops: [
    [[4,25],[24,28],[26,14,43,14],[61,14,61,32],[61,50,44,50],[33,50,24,42],
      [7,45],[14,100],[76,100],[76,83],[30,83],[27,61],[36,66,47,66],[81,66,81,32],
      [81,-2,43,-2],[9,-2,4,25]],
  ] },
  '6': { width: 82, loops: [
    [[78,78],[59,75],[56,86,43,86],[23,86,22,56],[30,66,47,66],[81,66,81,33],
      [81,-2,43,-2],[2,-2,2,47],[2,102,44,102],[71,102,78,78]],
    [[43,50],[24,50,24,33],[24,15,43,15],[61,15,61,33],[61,50,43,50]],
  ] },
  '8': { width: 82, loops: [
    [[3,72],[3,102,41,102],[78,102,78,72],[78,58,65,51],[81,42,81,27],[81,-2,41,-2],
      [1,-2,1,27],[1,43,17,51],[3,58,3,72]],
    [[41,86],[23,86,23,73],[23,59,41,59],[59,59,59,73],[59,86,41,86]],
    [[41,43],[21,43,21,28],[21,14,41,14],[61,14,61,28],[61,43,41,43]],
  ] },
  'B': { width: 84, loops: [
    [[4,0],[4,100],[48,100],[77,100,77,75],[77,59,63,52],[82,48,82,28],[82,0,48,0]],
    [[24,84],[24,59],[45,59],[57,59,57,72],[57,84,45,84]],
    [[24,43],[24,16],[46,16],[62,16,62,30],[62,43,46,43]],
  ] },
}

const shutterSpeeds = ['B','1','2','4','8','15','30','60','125','250','500']
const indexAngle = (shutterSpeeds.indexOf('15')-shutterSpeeds.indexOf('30'))*Math.PI*2/shutterSpeeds.length

function sampledContour(segments: Segment[]) {
  const path = new THREE.Path()
  const [x,y] = segments[0]
  path.moveTo(x,y)
  for(const step of segments.slice(1)) {
    if(step.length===2) path.lineTo(step[0],step[1])
    else path.quadraticCurveTo(...step)
  }
  path.closePath()
  const points=path.getPoints(6)
  if(points[0].equals(points[points.length-1])) points.pop()
  if(THREE.ShapeUtils.isClockWise(points)) points.reverse()
  return points
}

// Offset the tool contour to model a narrow cut lip above the enamel bed.
function offsetContour(points: THREE.Vector2[], amount: number) {
  const normals = points.map((v,i) => {
    const edge=points[(i+1)%points.length].clone().sub(v).normalize()
    return new THREE.Vector2(-edge.y,edge.x)
  })
  return points.map((v,i) => {
    const n=normals[i], bisector=normals[(i+points.length-1)%points.length].clone().add(n)
    return v.clone().addScaledVector(bisector,amount/Math.max(.3,bisector.dot(n)))
  })
}

// Keep the fine radial finish at full resolution, and make it in small
// bands while the film is playing. Both crowns and the dial share the maps.
export async function toolLay(size:number, rest:()=>Promise<void>) {
  const directions=new Uint8Array(size*size*4), finish=new Uint8Array(size*size*4)
  for(let row=0;row<size;row++) {
    if(row%48===0) await rest()
    for(let column=0;column<size;column++) {
      const x=(column+.5)/size-.5, y=(row+.5)/size-.5
      const r=Math.hypot(x,y), angle=Math.atan2(y,x), i=(row*size+column)*4
      // RG stores the tangential tooling direction. The blue channel controls
      // the anisotropic lobe strength as the tool crosses successive fine rings.
      const groove=.52+.23*Math.sin(r*1624)+.15*Math.sin(r*937+Math.sin(angle*3)*.10)
        +.10*Math.sin(r*3436+.40*Math.sin(angle))
      directions.set([127.5-127.5*Math.sin(angle),127.5+127.5*Math.cos(angle),226+25*groove,255],i)
      const satin=179+60*groove
      finish.set([satin,satin,satin,255],i)
    }
  }
  return [directions,finish].map(data=>{
    const texture=new THREE.DataTexture(data,size,size)
    texture.generateMipmaps=true;texture.magFilter=THREE.LinearFilter
    texture.minFilter=THREE.LinearMipmapLinearFilter;texture.anisotropy=8
    texture.needsUpdate=true
    return texture
  })
}

function brushed(material:THREE.MeshPhysicalMaterial, anisotropy:number, roughness:number, [direction,finish]:THREE.DataTexture[]) {
  material.anisotropyMap=direction; material.anisotropy=anisotropy; material.anisotropyRotation=0
  material.roughnessMap=finish; material.roughness=roughness
}

export function circularCrown(crown:THREE.Mesh, radius:number, maps:THREE.DataTexture[]) {
  const position=crown.geometry.attributes.position, uv=crown.geometry.attributes.uv
  for(let i=0;i<position.count;i++) {
    uv.setXY(i,.5+position.getX(i)/(2*radius),.5-position.getZ(i)/(2*radius))
  }
  brushed(crown.material as THREE.MeshPhysicalMaterial,.73,.36,maps)
  return crown
}

export function engravedDialFace(brass: THREE.MeshPhysicalMaterial, maps:THREE.DataTexture[]) {
  brushed(brass,.77,.39,maps)
  const geometry = new THREE.BufferGeometry()
  const positions:number[]=[], uvs:number[]=[], indices:number[]=[]
  const shape=new THREE.Shape()
  shape.absarc(0,0,13.80,0,Math.PI*2,false)
  const disk=shape.getPoints(96).slice(0,-1)
  const openings:THREE.Vector2[][]=[], islands:THREE.Vector2[][]=[]
  const letters:{top:THREE.Vector2[][]; bottom:THREE.Vector2[][]}[]=[]
  const scale=.0215, radialPosition=10.56, tracking=13
  for(const [detent,mark] of shutterSpeeds.entries()) {
    const angle=(detent-shutterSpeeds.indexOf('30'))*Math.PI*2/shutterSpeeds.length
    const glyphs=[...mark].map(character=>figures[character])
    const width=(glyphs.reduce((sum,glyph)=>sum+glyph.width,0)+(glyphs.length-1)*tracking)*scale
    let x=radialPosition*Math.sin(angle)-width/2
    const y=radialPosition*Math.cos(angle)-50*scale
    for(const glyph of glyphs) {
      const top=glyph.loops.map(points=>sampledContour(points).map(p=>new THREE.Vector2(x+p.x*scale,y+(p.y-50)*scale*1.13+50*scale)))
      const bottom=top.map((p,i)=>offsetContour(p,i===0?.045:-.045))
      openings.push(top[0]); islands.push(...top.slice(1)); letters.push({top,bottom})
      x+=(glyph.width+tracking)*scale
    }
  }

  function vertex(p:THREE.Vector2, height:number) {
    // Local XY lettering lies in the wheel's horizontal XZ work plane.
    positions.push(p.x,height,-p.y)
    uvs.push(.5+p.x/27.6,.5+p.y/27.6)
    return positions.length/3-1
  }
  function flat(contour:THREE.Vector2[], holes:THREE.Vector2[][], height:number) {
    const start=positions.length/3
    const triangles=THREE.ShapeUtils.triangulateShape(contour,holes)
    for(const p of [contour,...holes].flat()) vertex(p,height)
    for(const [a,b,c] of triangles) indices.push(start+a,start+b,start+c)
  }
  flat(disk,openings,0)
  for(const island of islands) flat(island,[],0)
  geometry.addGroup(0,indices.length,0)
  let start=indices.length
  for(const {top,bottom} of letters) for(const [k,loop] of top.entries()) {
    const foot=bottom[k]
    for(let i=0;i<loop.length;i++) {
      const j=(i+1)%loop.length
      const a=vertex(loop[i],0), b=vertex(loop[j],0)
      const c=vertex(foot[j],-.115), d=vertex(foot[i],-.115)
      // Positive normals point into the cut. Counters face outward.
      if(k===0) indices.push(a,b,c,a,c,d)
      else indices.push(a,c,b,a,d,c)
    }
  }
  geometry.addGroup(start,indices.length-start,1)
  start=indices.length
  for(const {bottom} of letters) flat(bottom[0],bottom.slice(1),-.115)
  geometry.addGroup(start,indices.length-start,2)
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const wall=new THREE.MeshStandardMaterial({color:0x30231a,roughness:.48,metalness:.45})
  const enamel=new THREE.MeshStandardMaterial({color:0x171412,roughness:.50,metalness:.12})
  const face=new THREE.Mesh(geometry,[brass,wall,enamel])
  face.name='Milled brass face with recessed enamel speed figures'
  face.receiveShadow=true
  return face
}

export function shutterWheelAngle(denominator:number | 'B') {
  const detent=shutterSpeeds.indexOf(String(denominator))
  if(detent===-1) throw new RangeError('Unmarked shutter speed')
  return (detent-shutterSpeeds.indexOf('15'))*Math.PI*2/shutterSpeeds.length
}

export function shutterIndex(material:THREE.Material) {
  // A small fixed tab on the stationary socket carries the witness line past
  // the edge of the wheel, where it can be read from above.
  const group=new THREE.Group()
  group.name='Fixed shutter speed index'
  group.rotation.y=-indexAngle
  const outline=new THREE.Shape()
  outline.moveTo(-.68,-13.95);outline.lineTo(.68,-13.95);outline.lineTo(.58,-15.78)
  outline.quadraticCurveTo(.54,-16.24,0,-16.34)
  outline.quadraticCurveTo(-.54,-16.24,-.58,-15.78);outline.closePath()
  const tab=new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{depth:.30,bevelEnabled:true,
    bevelSize:.065,bevelThickness:.065,bevelSegments:2,curveSegments:5}),material)
  tab.rotation.x=Math.PI/2;tab.position.y=2.19
  const mark=new THREE.Mesh(new THREE.BoxGeometry(.24,.02,.96),
    new THREE.MeshStandardMaterial({color:0x332b24,roughness:.65}))
  mark.position.set(0,2.259,-15.25)
  group.add(tab,mark)
  return group
}
