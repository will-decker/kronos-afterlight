import * as THREE from 'three'
import { circularCrown, engravedDialFace, shutterIndex, toolLay } from './dial'
import { windingHub } from './wind-hub'
import { finderGlass, finderRim } from './finder-glass'
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js'

const TAU = Math.PI * 2
type Point = [number, number]
type Window = { x: number; y: number; w: number; h: number; radius: number }
const finders: Window[] = [
  { x: 22.12, y: 78.85, w: 16.55, h: 10.1, radius: 1.05 },
  { x: 56.03, y: 78.32, w: 25.75, h: 15.3, radius: 1.3 },
]

function seedNoise(x: number, y: number, salt = 0) {
  let a = Math.imul(x + 13261, 374761393) + Math.imul(y + salt * 31, 668265263)
  a = Math.imul(a ^ (a >>> 13), 1274126177)
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296
}

function mapCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, ctx: canvas.getContext('2d')! }
}

function surfaceTexture(canvas: HTMLCanvasElement, color = false) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  if (color) texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Periodic value noise lets fine wrinkles and larger creases cross a tile boundary.
function tileNoise(u:number,v:number,count:number,salt:number) {
  const x=u*count, y=v*count, ix=Math.floor(x), iy=Math.floor(y)
  const sx=(x-ix)**2*(3-2*(x-ix)), sy=(y-iy)**2*(3-2*(y-iy))
  const wrap=(i:number)=>(i%count+count)%count
  const lower=THREE.MathUtils.lerp(seedNoise(wrap(ix),wrap(iy),salt),seedNoise(wrap(ix+1),wrap(iy),salt),sx)
  const upper=THREE.MathUtils.lerp(seedNoise(wrap(ix),wrap(iy+1),salt),seedNoise(wrap(ix+1),wrap(iy+1),salt),sx)
  return THREE.MathUtils.lerp(lower,upper,sy)
}

async function leatherMaterial(rest:()=>Promise<void>) {
  const size=512, cols=22, rows=25
  const field=new Float32Array(size*size)
  const base=mapCanvas(size,size), normal=mapCanvas(size,size), finish=mapCanvas(size,size)
  const color=base.ctx.createImageData(size,size)
  const normals=normal.ctx.createImageData(size,size)
  const rough=finish.ctx.createImageData(size,size)
  const centres=Array.from({length:cols*rows},(_,i)=>{
    const x=i%cols,y=Math.floor(i/cols)
    return [seedNoise(x,y,1),seedNoise(x,y,2),seedNoise(x,y,3)]
  })
  for(let y=0;y<size;y++) {
    if (y%40===0) await rest()
    for(let x=0;x<size;x++) {
    const u=x/size,v=y/size
    // Several scales of warp break the lattice and vary the direction of the grain.
    const broad=tileNoise(u,v,3,15), cross=tileNoise(u,v,5,23)
    const px=u*cols+2.7*(broad-.5)+.82*(tileNoise(u,v,10,12)-.5)
    const py=v*rows+2.2*(cross-.5)+.65*(tileNoise(u,v,12,13)-.5)
    const ix=Math.floor(px),iy=Math.floor(py)
    let nearest=12,second=12,seed=0
    for(let j=-1;j<=1;j++) for(let k=-1;k<=1;k++) {
      const gx=ix+k,gy=iy+j
      const c=centres[((gy+rows)%rows)*cols+(gx+cols)%cols]
      const dx=px-gx-c[0],dy=py-gy-c[1]
      const distance=Math.hypot(dx,dy)+.15*c[2]
      if(distance<nearest) {second=nearest;nearest=distance;seed=c[2]}
      else if(distance<second) second=distance
    }
    const fine=tileNoise(u,v,127,38), speck=seedNoise(x,y,7)
    const ripple=tileNoise(u,v,58,19)
    const dome=1-Math.exp(-5.2*Math.max(0,second-nearest))
    // Intermittent, wider creases interrupt the raised grain across groups of pebbles.
    const seamField=tileNoise(u+.042*(cross-.5),v+.037*(broad-.5),9,26)
    const fissure=(1-THREE.MathUtils.smoothstep(Math.abs(seamField-.49),.005,.07))*
      THREE.MathUtils.smoothstep(broad,.32,.67)
    const relief=dome*(.57+.38*seed)-.14*nearest-.24*fissure+
      (.17*(ripple-.5)+.15*(fine-.5)+.04*(speck-.5))*(.35+.65*dome)
    const i=y*size+x
    field[i]=relief
    const value=24+19*dome+8*(broad-.5)+7*(fine-.5)-6*fissure
    color.data.set([value+1,value,value,255],i*4)
    const gloss=255*(.485+.17*(1-dome)+.10*fissure+.07*(ripple-.5))
    rough.data.set([gloss,gloss,gloss,255],i*4)
    }
  }
  await rest()
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const left=field[y*size+(x+size-1)%size],right=field[y*size+(x+1)%size]
    const up=field[((y+size-1)%size)*size+x],down=field[((y+1)%size)*size+x]
    const nx=(left-right)*3.1,ny=(down-up)*3.1,l=1/Math.hypot(nx,ny,1)
    normals.data.set([(1+nx*l)*127.5,(1+ny*l)*127.5,(1+l)*127.5,255],(y*size+x)*4)
  }
  base.ctx.putImageData(color,0,0)
  normal.ctx.putImageData(normals,0,0)
  finish.ctx.putImageData(rough,0,0)
  return new THREE.MeshStandardMaterial({map:surfaceTexture(base.canvas,true),
    normalMap:surfaceTexture(normal.canvas),roughnessMap:surfaceTexture(finish.canvas),
    roughness:1,metalness:.025})
}

function metalGrain(color=false) {
  const {canvas,ctx}=mapCanvas(256,256), img=ctx.createImageData(256,256)
  for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
    const n=seedNoise(x,y), line=seedNoise(0,y,4)
    const crystal=seedNoise(x>>1,y>>1,9)
    const v=color ? 222+17*n+12*crystal+4*line : 178+39*n+21*crystal+16*line
    img.data.set([v,v,v,255],(y*256+x)*4)
  }
  ctx.putImageData(img,0,0)
  return surfaceTexture(canvas,color)
}

function roundedPath<P extends THREE.Path>(path:P,x:number,y:number,w:number,h:number,r:number) {
  const l=x-w/2, b=y-h/2, rr=x+w/2, t=y+h/2
  path.moveTo(l+r,b); path.lineTo(rr-r,b); path.quadraticCurveTo(rr,b,rr,b+r)
  path.lineTo(rr,t-r); path.quadraticCurveTo(rr,t,rr-r,t); path.lineTo(l+r,t)
  path.quadraticCurveTo(l,t,l,t-r); path.lineTo(l,b+r); path.quadraticCurveTo(l,b,l+r,b)
  return path
}

// Mill both bearing lands level. Their riser follows the clearance between the
// circular seats and opens into a broader facet where the two collars diverge.
function shoulder(x:number,z:number) {
  const frontLead=1.15*THREE.MathUtils.smoothstep(z,18,24)
  const releaseClearance=Math.hypot(x+frontLead+65.52,z-11.53)-9.93
  const dialClearance=Math.hypot(x+frontLead+40.8,z-8.3)-14.76
  const halfWidth=THREE.MathUtils.clamp((releaseClearance+dialClearance)*.82,.08,2.18)
  const releaseStep=THREE.MathUtils.clamp(.5+(releaseClearance-dialClearance)/(2*halfWidth),0,1)
  const endOfDialLand=-27.75+2.65*Math.cos(Math.min(1,Math.abs(z-8.3)/19)*Math.PI*.5)
  const dialStep=THREE.MathUtils.clamp((x-endOfDialLand)/4.05,0,1)
  return 82.28+1.94*releaseStep+2.78*dialStep
}

function pocketSurface(x:number,z:number,deckHeight:number) {
  const release=Math.hypot(x+65.52,z-11.53)
  const dial=Math.hypot(x+40.8,z-8.3)
  const seat=(distance:number,radius:number)=>
    THREE.MathUtils.clamp((radius+.37-distance)/.29,0,1)
  return deckHeight-.32*seat(release,9.93)-.22*seat(dial,14.76)
}

// Sections run around the footprint in the X/Z plane. The large planar front
// has actual apertures so orbital highlights reveal the thickness of each jamb.
function casing(name:string,w:number,d:number,y0:number,y1:number,r:number,
  b:number, mat:THREE.Material, opening?:'finders'|'lens') {
  const sideX=w/2-r, sideZ=d/2-r
  const deck=opening==='finders',jacket=opening==='lens'
  const rings:Point[][]=[]
  const ys=[y0,y0+b*.26,y0+b,y1-b,y1-b*.26,y1]
  const insets=[b,b*.30,0,0,b*.30,b]
  const layerCount=deck ? 10 : ys.length
  // A broad cutter facet sweeps from the left end to the release. It narrows
  // towards the dial so there is material between the collar bore and rim.
  const releaseEnd=(x:number)=>1-THREE.MathUtils.smoothstep(x,-71.5,-53.5)
  const endCorner=(x:number)=>1-THREE.MathUtils.smoothstep(x,-79,-69)
  const cutWidth=(x:number)=>.69+1.61*releaseEnd(x)+1.02*endCorner(x)
  const cutDepth=(x:number)=>.39+2.06*releaseEnd(x)+.82*endCorner(x)
  function insetAt(layer:number,x:number) {
    if (!deck || layer<3) return insets[layer]
    const width=cutWidth(x)
    return [0,0,.045,.16,width-.14,width-.04,width][layer-3]
  }
  function heightAt(layer:number,x:number,z:number) {
    if (!deck || layer<3) return ys[layer]
    const top=shoulder(x,z), depth=cutDepth(x)
    return [top-depth-.22,top-depth-.08,top-depth+.03,top-depth+.16,
      top-.13,top-.026,top][layer-3]
  }
  const stations=deck ? [
    ...Array.from({length:Math.floor((sideX-14)/.65)},(_,i)=>-sideX+(i+1)*.65),
    -12,-8,0,12,23,37,51,62,69
  ] : [-64,-57,-54,-52,-50,-45,-32,-23,-21,-19,-17,-10,0,10,37,50,65]
    .filter(x=>Math.abs(x)<sideX-.1)
  const arcSteps=deck?23:12
  let flatStart=0, flatEnd=0
  for(let layer=0;layer<layerCount;layer++) {
    const half:Point[]=[]
    for(let j=0;j<=arcSteps;j++) {
      const a=Math.PI*.5*j/arcSteps
      const inset=insetAt(layer,-sideX-r*Math.cos(a))
      // At the control end the corner sweeps further in depth and the end wall
      // keeps its own narrower cut. The lower rim still seats on the body rail.
      const sweep=deck && layer>=3 ? 5.4 : 0
      const sideInset=deck && layer>=3 ? inset*.48 : inset
      half.push([-sideX-(r-sideInset)*Math.cos(a),sideZ-sweep+(r+sweep-inset)*Math.sin(a)])
    }
    flatStart=half.length-1
    for(const x of stations) half.push([x,d/2-insetAt(layer,x)])
    flatEnd=half.length
    for(let j=arcSteps;j>=0;j--) {
      const a=Math.PI*.5*j/arcSteps
      const inset=insetAt(layer,sideX+r*Math.cos(a))
      half.push([sideX+(r-inset)*Math.cos(a),sideZ+(r-inset)*Math.sin(a)])
    }
    rings.push([...half,...half.slice().reverse().map(([x,z]):Point=>[x,-z])])
  }
  const verts:number[]=[],uv:number[]=[],indices:number[]=[]
  const N=rings[0].length, H=N/2
  for(let l=0;l<rings.length;l++) {
    let s = 0
    for(let j=0;j<=N;j++) {
      const [x,z]=rings[l][j%N], prev=rings[l][(j+N-1)%N]
      if(j>0) s+=Math.hypot(x-prev[0],z-prev[1])
      const y=heightAt(l,x,z)
      verts.push(x,y,z); uv.push(s/27,y/27)
    }
  }
  const bandStarts:number[]=[]
  for(let l=0;l<rings.length-1;l++) for(let j=0;j<N;j++) {
    if(deck && j===0) bandStarts[l]=indices.length
    if((deck || jacket) && l===2 && j>=flatStart && j<flatEnd) continue
    if(deck && l===2 && j>=N-1-flatEnd && j<N-1-flatStart) continue
    const a=l*(N+1)+j,c=a+N+1
    indices.push(a,a+1,c,a+1,c+1,c)
  }
  const capStart=indices.length
  for(const l of [0,layerCount-1]) {
    const base=verts.length/3
    if (deck && l===layerCount-1) {
      // A continuous milled surface across the top accommodates actual seat
      // wells and the rising terrace behind the advance lever.
      const sections:{x:number;extent:number;frontY:number;backY:number}[]=[]
      for(let j=0;j<H-1;j++) {
        const start=rings[l][j],end=rings[l][j+1]
        const steps=Math.max(1,Math.ceil((end[0]-start[0])/(start[0]<-18?.77:7)))
        const frontA=heightAt(l,start[0],start[1]),frontB=heightAt(l,end[0],end[1])
        const backA=heightAt(l,start[0],-start[1]),backB=heightAt(l,end[0],-end[1])
        const count=j===H-2 ? steps+1 : steps
        for(let k=0;k<count;k++) {
          const t=k/steps
          sections.push({x:THREE.MathUtils.lerp(start[0],end[0],t),extent:THREE.MathUtils.lerp(start[1],end[1],t),
            frontY:THREE.MathUtils.lerp(frontA,frontB,t),backY:THREE.MathUtils.lerp(backA,backB,t)})
        }
      }
      const rows=68
      for(const {x,extent,frontY,backY} of sections) for(let j=0;j<=rows;j++) {
        const z=extent*(1-2*j/rows)
        const deckHeight=pocketSurface(x,z,heightAt(l,x,z))
        const edgeY=z>=0 ? frontY : backY
        const edgeBlend=THREE.MathUtils.smoothstep(extent-Math.abs(z),0,.37)
        const y=THREE.MathUtils.lerp(edgeY,deckHeight,edgeBlend)
        verts.push(x,y,z);uv.push(x/27,z/27)
      }
      for(let i=0;i<sections.length-1;i++) for(let j=0;j<rows;j++) {
        const a=base+i*(rows+1)+j,c=a+rows+1
        indices.push(a,c,a+1,c,c+1,a+1)
      }
      continue
    }
    for(let j=0;j<H;j++) {
      const [x,z]=rings[l][j], y=heightAt(l,x,z)
      verts.push(x,y,z,x,y,-z); uv.push(x/27,z/27,x/27,-z/27)
    }
    for(let j=0;j<H-1;j++) {
      const a=base+j*2
      if(l===layerCount-1) indices.push(a,a+2,a+1,a+2,a+3,a+1)
      else indices.push(a,a+1,a+2,a+2,a+1,a+3)
    }
  }
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(indices); geo.computeVertexNormals()
  let shellMaterial:THREE.Material|THREE.Material[]=mat
  if (deck && mat instanceof THREE.MeshStandardMaterial) {
    const cutMetal=mat.clone()
    cutMetal.defines={...cutMetal.defines,KRONOS_SEAT_OCCLUSION:1}
    const occ:number[]=[]
    for(let i=0;i<verts.length;i+=3) {
      const [x,y,z]=[verts[i],verts[i+1],verts[i+2]]
      const distR=Math.max(0,Math.hypot(x+65.52,z-11.53)-9.76)
      const distD=Math.max(0,Math.hypot(x+40.8,z-8.3)-14.50)
      const proximity=Math.min(distR,distD)
      const contact=(.38*Math.exp(-proximity/.64)+.08*Math.exp(-proximity/3.4))*THREE.MathUtils.smoothstep(y,75,81)
      occ.push(1-contact)
    }
    geo.setAttribute('seatOcclusion',new THREE.Float32BufferAttribute(occ,1))
    cutMetal.onBeforeCompile=(shader)=>{
      shader.vertexShader='attribute float seatOcclusion; varying float pocketShade;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n pocketShade=seatOcclusion;')
      shader.fragmentShader='varying float pocketShade;\n'+shader.fragmentShader.replace(
        '#include <aomap_fragment>','#include <aomap_fragment>\n reflectedLight.indirectSpecular*=pocketShade; reflectedLight.indirectDiffuse*=pocketShade;')
    }
    // The exposed tool face has a finer cut than the bead-blasted top and fascia.
    const bevelMetal=cutMetal.clone()
    bevelMetal.color.setHex(0xbeb8b3)
    bevelMetal.metalness=.94
    bevelMetal.roughness=.30
    bevelMetal.bumpScale=.015
    bevelMetal.envMap=controlEnvironment(.90,true)
    bevelMetal.envMapIntensity=1.12
    bevelMetal.onBeforeCompile=cutMetal.onBeforeCompile
    const brokenEdge=cutMetal.clone()
    brokenEdge.color.setHex(0xe2dcd6)
    brokenEdge.roughness=.28
    brokenEdge.bumpScale=.013
    brokenEdge.onBeforeCompile=cutMetal.onBeforeCompile
    const bands=[0,bandStarts[4],bandStarts[5],bandStarts[7],capStart,indices.length]
    for(const [i,finish] of [0,2,1,2,0].entries()) geo.addGroup(bands[i],bands[i+1]-bands[i],finish)
    shellMaterial=[cutMetal,bevelMetal,brokenEdge]
  }
  const mesh=new THREE.Mesh(geo,shellMaterial)
  mesh.name=name; mesh.castShadow=mesh.receiveShadow=true
  function fascia(rear:boolean) {
    const z=(rear?-1:1)*d/2
    const face=new THREE.Shape()
    face.moveTo(-sideX,heightAt(2,-sideX,z))
    for(const x of [...stations,sideX]) face.lineTo(x,heightAt(2,x,z))
    for(const x of [sideX,...stations.slice().reverse(),-sideX]) face.lineTo(x,heightAt(3,x,z))
    face.closePath()
    if(rear) {
      const ocular=finders[1]
      face.holes.push(roundedPath(new THREE.Path(),ocular.x,ocular.y,17.3,9.55,1.04))
    } else if(deck) {
      for(const f of finders) face.holes.push(roundedPath(new THREE.Path(),f.x,f.y,f.w,f.h,f.radius))
    } else {
      const bore=new THREE.Path()
      bore.absarc(8.3,35.27,19.35,0,TAU,true)
      face.holes.push(bore)
    }
    const faceGeo=new THREE.ShapeGeometry(face,jacket?56:10)
    const coords=faceGeo.attributes.position,faceUV=faceGeo.attributes.uv
    const sideUV=geo.attributes.uv.getX(2*(N+1)+flatStart)+sideX/27
    for(let i=0;i<coords.count;i++) faceUV.setXY(i,coords.getX(i)/27+(jacket?sideUV:0),coords.getY(i)/27)
    if(rear) {
      const index=faceGeo.getIndex()!
      for(let i=0;i<index.count;i+=3) {
        const b=index.getX(i+1); index.setX(i+1,index.getX(i+2)); index.setX(i+2,b)
      }
      faceGeo.computeVertexNormals()
      faceGeo.setAttribute('seatOcclusion',new THREE.BufferAttribute(new Float32Array(coords.count).fill(1),1))
    }
    // Share the rear casting finish so the shutter section cuts the wall and
    // its replacement face at exactly the same height.
    const finish=rear && Array.isArray(shellMaterial)?shellMaterial[0]:mat
    const plate=new THREE.Mesh(faceGeo,finish)
    plate.name=rear?'Pierced eyepiece fascia':jacket?'Lens throat panel':'Pierced front fascia'
    plate.position.z=z;plate.receiveShadow=true;mesh.add(plate)
  }
  if(deck || jacket) fascia(false)
  if(deck) fascia(true)
  return mesh
}

function mesh(name:string,geo:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number) {
  const m=new THREE.Mesh(geo,mat);m.name=name;m.position.set(x,y,z)
  m.castShadow=m.receiveShadow=true;return m
}
function turned(name:string,profile:Point[],material:THREE.Material,x:number,y:number,z:number) {
  const g=new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),56)
  return mesh(name,g,material,x,y,z)
}

function inkMaterial(texture:THREE.Texture) {
  return new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,toneMapped:false})
}
function wordmark() {
  const {canvas,ctx}=mapCanvas(1536,144)
  ctx.fillStyle='#222020';ctx.font='350 106px "Helvetica Neue", Arial, sans-serif'
  ctx.textAlign='left';ctx.textBaseline='middle'
  const label='KRONOS 6×7',tracking=18
  const width=[...label].reduce((w,c)=>w+ctx.measureText(c).width,0)+tracking*(label.length-1)
  let x=(canvas.width-width)/2
  for(const c of label) {ctx.fillText(c,x,76);x+=ctx.measureText(c).width+tracking}
  const g=new THREE.PlaneGeometry(80,6.25)
  const m=mesh('Fascia engraving',g,inkMaterial(surfaceTexture(canvas,true)),-26.2,75.2,24.025)
  m.castShadow=m.receiveShadow=false
  return m
}

function finderWindow(f:Window,index:number,outer:THREE.Material,environment?:THREE.Texture) {
  const shell=new THREE.Group();shell.name=index?'Viewfinder':'Rangefinder'
  shell.position.set(f.x,f.y,24)
  const rubber=new THREE.MeshStandardMaterial({color:0x171516,roughness:.43,metalness:.025})
  const blackChrome=new THREE.MeshStandardMaterial({color:0x383032,roughness:.25,metalness:.73})
  const flock=new THREE.MeshStandardMaterial({color:0x191718,roughness:.92})
  const bronze=new THREE.MeshStandardMaterial({color:0x352b28,roughness:.37,metalness:.72})
  const {w,h,radius:r}=f, iw=w-(index?5.1:3.4),ih=h-(index?3.52:2.36)
  shell.add(finderRim('Machined window reveal',[
    [w+.33,h+.33,r+.16,.012],[w+.02,h+.02,r+.01,.025],[w-.34,h-.34,r-.13,-.10],
    [w-.70,h-.70,r-.23,-.52],[w-.74,h-.74,r-.25,-.83]],outer))
  shell.add(finderRim('Recessed finder gasket',[
    [w-.59,h-.59,r-.23,-.52],[w-.86,h-.86,r-.30,-.46],[w-1.24,h-1.24,r-.40,-.43],
    [iw+.48,ih+.48,.55,-.55],[iw+.18,ih+.18,.46,-.68],[iw,ih,.44,-.87],[iw,ih,.44,-1.78]],rubber))
  shell.add(finderRim('Stepped optical cell',[
    [iw+.13,ih+.13,.48,-1.01],[iw-.17,ih-.17,.43,-1.08],[iw-.42,ih-.42,.42,-1.30],
    [iw-.47,ih-.47,.42,-2.74],[iw-.68,ih-.64,.43,-2.84]],blackChrome))
  shell.add(finderRim('Flocked recess',[[iw+.14,ih+.14,.46,-2.72],[iw+.14,ih+.14,.46,-9.3]],flock))
  shell.add(finderRim('Field lens seat',[
    [iw+.13,ih+.13,.46,-4.8],[iw-.40,ih-.37,.60,-5.12,.08],
    [iw*.895,ih*.912,.88,-6.10,.15],[iw*.877,ih*.892,.95,-6.25,.19],
    [iw*.865,ih*.869,.95,-6.55,.21]],bronze))
  shell.add(finderGlass(iw-.33,ih-.32,index===1,environment))
  return shell
}

// A local product-photography rig for polished small parts: vertical reflection
// cards, neighboring black flags, broad upper silk and a warm worktop bounce.
function controlEnvironment(contrast=1,edgeReflector=false) {
  const width=512,height=192, samples=new Float32Array(width*height*4)
  const cards:Point[]=[[0,.22],[.055,.13],[.115,.31],[.16,.045],[.23,.036],
    [.29,.09],[.40,.28],[.47,.13],[.51,.065],[.58,.29],[.665,1.64],
    [.74,1.26],[.79,.43],[.85,.13],[.93,.17],[1,.22]]
  // The azimuth and elevation tables are independent. Compute expensive
  // angles, card interpolation and Gaussian falloff once per row or column.
  const columns=Array.from({length:width},(_,x)=>{
    const phi=(x+.5)/width*TAU-Math.PI
    const angle=Math.atan2(Math.sin(phi-1.85),Math.cos(phi-1.85))
    const at=.5-.5*Math.sin(angle*.5)
    const index=cards.findIndex(stop=>stop[0]>=at)
    const [a,low]=cards[Math.max(0,index-1)],[b,high]=cards[Math.max(0,index)]
    const t=a===b ? 0 : THREE.MathUtils.smoothstep(at,a,b)
    const strip=THREE.MathUtils.lerp(low,high,t)
    const sweep=Math.max(.13,.54+.37*Math.cos(phi+1.1)+.16*Math.cos(2*phi))
    const silk=edgeReflector?Math.exp(-(((phi+2.32)/.115)**2)):0
    const flag=edgeReflector?Math.exp(-(((phi+2.78)/.32)**2)):0
    return {strip,sweep,silk,flag}
  })
  for(let y=0;y<height;y++){
    const elevation=((y+.5)/height-.5)*Math.PI
    const ceiling=THREE.MathUtils.smoothstep(elevation,.17,1.02)
    const floor=THREE.MathUtils.smoothstep(-elevation,.6,1.34)
    const falloff=1-THREE.MathUtils.smoothstep(Math.abs(elevation-.15),.29,.72)
    for(let x=0;x<width;x++){
      const {strip,sweep,silk,flag}=columns[x]
      const value=THREE.MathUtils.lerp(THREE.MathUtils.lerp(strip,sweep,ceiling),.22,floor)
      const i=(y*width+x)*4
      let radiance=THREE.MathUtils.lerp(.43,value,contrast)
      if(edgeReflector) radiance=radiance*(1-.64*flag)+2.1*silk*falloff+.025
      samples[i]=radiance*1.06;samples[i+1]=radiance*.98;samples[i+2]=radiance*.94;samples[i+3]=1
    }
  }
  const texture=new THREE.DataTexture(samples,width,height,THREE.RGBAFormat,THREE.FloatType)
  texture.mapping=THREE.EquirectangularReflectionMapping
  texture.minFilter=texture.magFilter=THREE.LinearFilter
  texture.needsUpdate=true
  return texture
}

function knurledDial(radius:number,height:number,mat:THREE.Material) {
  const teeth=96,segments=teeth*5,rows=15,positions:number[]=[],indices:number[]=[],uv:number[]=[],colors:number[]=[]
  for(let j=0;j<=rows;j++) for(let i=0;i<=segments;i++) {
    const a=TAU*i/segments,h=j/rows,phase=a*teeth
    // The primary cut runs axially. Shallower angled nicks interrupt its bright crest.
    const flute=1-Math.abs(2*((i/8)%1)-1)
    const cross=Math.max(0,Math.cos(phase+h*Math.PI*7.6))
    const r=radius-.55*flute-.13*cross*cross
    const valley=1-.33*flute*flute-.17*cross*cross
    colors.push(valley,valley,valley)
    positions.push(r*Math.sin(a),height*h,r*Math.cos(a));uv.push(i/segments,h)
  }
  for(let j=0;j<rows;j++) for(let i=0;i<segments;i++) {
    const a=j*(segments+1)+i,c=a+segments+1;indices.push(a,a+1,c,a+1,c+1,c)
  }
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices)
  const cut=geo.toNonIndexed();cut.computeVertexNormals();geo.dispose()
  return mesh('Axial diamond-cut grip',cut,mat,0,-height-.18,0)
}

async function buildTopControls(rough:THREE.Texture,rest:()=>Promise<void>) {
  const maps=await toolLay(512,rest)
  await rest()
  const controls=new THREE.Group()
  controls.name='Top controls'
  const env=controlEnvironment(), softCards=controlEnvironment(.34)
  const metal=(color:number,roughness:number) => new THREE.MeshStandardMaterial({
    color,metalness:.985,roughness,envMap:env,envMapIntensity:1.08,roughnessMap:rough
  })
  const chrome=metal(0xd9d3d0,.135), satin=metal(0xc7c0bb,.26)
  const brass=metal(0xe7b780,.255), brightBrass=metal(0xe9b577,.18)
  const oxide=new THREE.MeshStandardMaterial({color:0x1d1917,metalness:.60,roughness:.32,envMap:env})
  const grooves=metal(0x544a44,.36)
  const turnedFace=(color:number,roughness:number)=>new THREE.MeshPhysicalMaterial({
    color,roughness:roughness+.14,metalness:.92,anisotropy:.30,anisotropyRotation:.20,envMap:softCards,
    envMapIntensity:1.0,roughnessMap:rough,side:THREE.DoubleSide
  })

  const release=new THREE.Group()
  release.position.set(-65.52,81.96,11.53);release.rotation.y=-.28
  release.name='Mounted shutter release';controls.add(release)
  release.add(turned('Release pocket edge',[[9.76,0],[10.03,0],[10.03,.045],[9.76,.045]],oxide,0,.103,0))
  release.add(turned('Release black seat',[[0,0],[9.47,0],[9.65,.10],[9.66,.25],[9.55,.30],[0,.30]],oxide,0,0,0))
  release.add(turned('Release socket outer collar',[[0,0],[9.55,0],[9.89,.35],[9.90,1.90],
    [9.69,2.13],[8.78,2.28],[7.54,2.30],[7.42,2.20],[0,2.20]],satin,0,.19,0))
  release.add(turned('Release concentric black reveal',[[0,0],[7.52,0],[7.49,.34],[0,.38]],oxide,0,2.65,0))
  release.add(turned('Polished plunger seat',[[0,0],[7.25,0],[7.27,.56],[7.12,.75],[6.47,.75],[0,.72]],chrome,0,2.81,0))
  release.add(turned('Release plunger seal',[[0,0],[6.5,0],[6.64,.17],[6.64,.5],[6.53,.68],[0,.69]],oxide,0,3.51,0))
  const plunger=new THREE.Group()
  plunger.position.y=4.03
  plunger.name='Shutter release plunger'
  release.add(plunger)
  plunger.add(turned('Shutter plunger',( [[0,0],[6.08,0],[6.38,.22],[6.40,4.02],
    [6.30,4.19],[6.12,4.28],[4.88,4.28],[4.74,4.17],[0,4.17]] as Point[]),chrome,0,0,0))
  plunger.add(turned('Dark concentric crown groove',[[4.45,0],[4.69,0],[4.66,.08],[4.43,.08]],grooves,0,4.18,0))
  plunger.add(circularCrown(turned('Circular brushed crown',[[0,0],[4.30,0],[4.40,.06],[4.39,.12],
    [4.15,.165],[2.0,.195],[0,.2]],turnedFace(0xccc5c1,.28),0,4.20,0),4.40,maps))
  await rest()

  const dial=new THREE.Group()
  dial.name='Mounted shutter speed dial';dial.position.set(-40.8,84.0,8.3);dial.rotation.y=-.28
  controls.add(dial)
  dial.add(turned('Dial pocket edge',[[14.45,0],[14.81,0],[14.81,.047],[14.45,.047]],oxide,0,-.042,0))
  dial.add(turned('Machined dial seat',[[0,0],[14.30,0],[14.70,.23],[14.72,2.07],
    [14.53,2.28],[13.53,2.42],[12.59,2.41],[0,2.35]],satin,0,0,0))
  dial.add(shutterIndex(satin))
  dial.add(turned('Stationary dial spindle',[[0,2.35],[3.50,2.35],[3.50,4.65],
    [3.10,4.76],[3.10,5.17],[0,5.17]],satin,0,0,0))
  const head=new THREE.Group();head.name='Shutter speed wheel'
  head.position.y=9.24
  dial.add(head)
  head.add(turned('Brass wheel rim',[[0,-3.95],[3.36,-3.95],[3.36,-4.33],[10.65,-4.33],
    [10.65,-4.90],[13.75,-4.90],[14.24,-4.65],[13.65,-4.49],
    [13.64,-.40],[14.23,-.24],[14.09,-.05],[13.80,0],[13.57,-.22],[0,-.24]],brass,0,0,0))
  const cutBrass=metal(0xdaa66e,.285);cutBrass.vertexColors=true
  head.add(knurledDial(14.42,4.46,cutBrass))
  head.add(engravedDialFace(turnedFace(0xe5bd8a,.29),maps))
  head.add(turned('Axle black reveal',[[0,0],[3.51,0],[3.55,.16],[3.46,.25],[0,.25]],oxide,0,.035,0))
  head.add(circularCrown(turned('Speed wheel axle',[[0,0],[3.46,0],[3.53,.14],[3.49,.42],[3.26,.65],[0,.70]],turnedFace(0xdbd4ca,.22),0,.23,0),3.53,maps))
  await rest()
  const leverPivot=new THREE.Group()
  leverPivot.name='Film advance pivot'
  dial.add(leverPivot)
  leverPivot.add(windingHub(metal(0x81664c,.28)))
  const armOutline=new THREE.Shape()
  armOutline.moveTo(11.794,-2.322)
  // Both edges of the stamping change height at radii 14.65 and 19.50.
  armOutline.lineTo(14.254,-3.381);armOutline.lineTo(16.516,-4.355)
  armOutline.lineTo(18.760,-5.321);armOutline.lineTo(21.50,-6.5)
  armOutline.quadraticCurveTo(23.10,-7.16,22.67,-8.77)
  armOutline.quadraticCurveTo(22.13,-10.29,20.46,-9.78)
  armOutline.lineTo(17.435,-8.733);armOutline.lineTo(15.125,-7.934)
  armOutline.lineTo(12.798,-7.129);armOutline.lineTo(10.265,-6.253);armOutline.closePath()
  const blank=new THREE.ExtrudeGeometry(armOutline,{depth:2.95,
    bevelSize:.33,bevelThickness:.34,bevelSegments:4,curveSegments:16})
  // Subdivide the planar caps as well: long diagonal triangles would bridge the
  // bend and lift the portion directly underneath the wheel.
  const stamping=new TessellateModifier(1.15,8).modify(blank)
  blank.dispose()
  const handle=mesh('Brass advance lever',stamping,brass,0,0,0)
  const leverSurface=stamping.attributes.position, leverNormals=stamping.attributes.normal
  const normal=new THREE.Vector3()
  for(let i=0;i<leverSurface.count;i++) {
    const x=leverSurface.getX(i), y=leverSurface.getY(i), z=leverSurface.getZ(i), radius=Math.hypot(x,y)
    const t=THREE.MathUtils.clamp((radius-14.65)/4.85,0,1), lift=t*t*(3-2*t)
    const thickness=THREE.MathUtils.lerp(.38,1,lift)
    leverSurface.setZ(i,THREE.MathUtils.lerp(2.84,3.50,lift)+z*thickness)
    // Transform the stamped surface normal through the bend so the continuous
    // machined face carries one highlight across its tessellated triangles.
    const slope=(.66+.62*z)*6*t*(1-t)/4.85
    const nz=leverNormals.getZ(i)/thickness
    normal.set(leverNormals.getX(i)-nz*slope*x/radius,leverNormals.getY(i)-nz*slope*y/radius,nz).normalize()
    leverNormals.setXYZ(i,normal.x,normal.y,normal.z)
  }
  handle.rotation.x=-Math.PI/2;leverPivot.add(handle)
  leverPivot.add(turned('Rounded advance lever tip',[[0,0],[1.91,0],[2.23,.23],[2.25,2.97],
    [2.19,3.26],[2.04,3.43],[0,3.50]],brightBrass,20.80,3.25,7.93))
  leverPivot.add(turned('Satin lever end cap',[[0,0],[1.91,0],[2.01,.14],[1.92,.28],[1.72,.34],[0,.36]],
    turnedFace(0xf6d6a5,.23),20.80,6.68,7.93))
  return controls
}

function slottedScrew(x:number,y:number,z:number,r:number,angle:number,
  rim:THREE.Material,metal:THREE.Material,slot:THREE.Material) {
  const group=new THREE.Group();group.position.set(x,y,z);group.rotation.z=angle
  group.name='Countersunk slotted fastener'
  const disk=(rad:number,depth:number,m:THREE.Material) => {
    const s=mesh('Countersink',new THREE.CylinderGeometry(rad,rad,.09,32),m,0,0,depth)
    s.rotation.x=Math.PI*.5;s.castShadow=false;group.add(s)
  }
  disk(r+.13,0,rim);disk(r,.055,slot)
  for(const flip of [0,Math.PI]) {
    const head=new THREE.Shape()
    const halfSlot=.10*r, rad=r*.96
    const alpha=Math.asin(halfSlot/rad)
    head.absarc(0,0,rad,alpha,Math.PI-alpha,false)
    head.closePath()
    const face=new THREE.ExtrudeGeometry(head,{depth:.048,bevelSize:.035,bevelThickness:.035,bevelSegments:2,curveSegments:18})
    const half=mesh('Bevelled screw head',face,metal,0,0,.101)
    half.castShadow=false;half.rotation.z=flip;group.add(half)
  }
  return group
}

export async function buildChassis(finderEnvironment:THREE.Texture,rest:()=>Promise<void>):Promise<THREE.Group> {
  const group=new THREE.Group();group.name='KRONOS · exterior'
  const rough=metalGrain(), satin=metalGrain(true)
  const silver=new THREE.MeshStandardMaterial({color:0xc7c2bf,metalness:.85,roughness:.41,roughnessMap:rough,map:satin,bumpMap:rough,bumpScale:.045})
  const trim=new THREE.MeshStandardMaterial({color:0xcac5c0,metalness:.87,roughness:.37,roughnessMap:rough,map:satin,bumpMap:rough,bumpScale:.035})
  const polished=new THREE.MeshStandardMaterial({color:0xe2d9d1,metalness:.98,roughness:.20,roughnessMap:rough})
  const black=new THREE.MeshStandardMaterial({color:0x282626,metalness:.25,roughness:.39})
  const slot=new THREE.MeshStandardMaterial({color:0x100e0d,roughness:.92})
  const leather=await leatherMaterial(rest)
  await rest()
  group.add(casing('Aluminium sole',160,48,.3,7.3,7.1,.95,trim))
  group.add(casing('Leatherette jacket',159.6,47.8,7.07,61.3,7.0,.65,leather,'lens'))
  group.add(casing('Upper chassis rail',160,48,60.8,64.2,7.1,.37,trim))
  group.add(casing('Top-deck seam',160.0,47.98,64.04,64.57,7.1,.045,black))
  await rest()
  group.add(casing('Stepped aluminium top deck',160,48,64.32,87,7.1,1.05,silver,'finders'))
  await rest()
  group.add(wordmark())
  finders.forEach((f,i)=>group.add(finderWindow(f,i,polished,finderEnvironment)))

  for(const [x,y] of [[-66,3.9],[70,3.9],[-66,62.45],[70,62.45]]) {
    group.add(slottedScrew(x,y,24.035,1.24, .82+ .3*Math.cos(x),slot,polished,slot))
  }
  const sidePlate=mesh('Recessed end plate',new THREE.BoxGeometry(.22,45,10),black,-79.79,34.5,1)
  group.add(sidePlate)
  for(const y of [12.7,56.3]) {
    const s=slottedScrew(-80.04,y,1,1.26,.79,slot,trim,slot);s.rotation.y=-Math.PI*.5;group.add(s)
  }
  await rest()
  group.add(await buildTopControls(rough,rest))
  for(const x of [-9,67]) {
    const screw=slottedScrew(x,86.99,-11.5,1.1,.45,slot,polished,slot)
    screw.rotation.x=-Math.PI/2;group.add(screw)
  }
  // Rear gate is closed on the assembled exhibit.
  const rear=mesh('Closed back frame',new THREE.BoxGeometry(136,48,.40),black,0,34.7,-23.86)
  group.add(rear)
  const rearLeather=mesh('Rear leatherette panel',new THREE.BoxGeometry(134,46,.45),leather,0,34.7,-24.09)
  const rearuv=rearLeather.geometry.attributes.uv
  for(let i=0;i<rearuv.count;i++) rearuv.setXY(i,rearuv.getX(i)*4.95,rearuv.getY(i)*1.7)
  group.add(rearLeather)
  return group
}
