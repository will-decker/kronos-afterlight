import * as THREE from 'three'

type Section = [number,number]

// Cross sections of the rotating hub. The shorter sector is relieved to accept
// the stamped lever tang. All coordinates are relative to the shared bearing.
export function windingHub(material:THREE.Material) {
  const hub=new THREE.Group()
  hub.name='Slotted bronze winding hub'
  const start=.147, end=.610
  const lower:Section[]=[[3.70,2.445],[13.42,2.445],[13.56,2.55],[13.58,2.62]]
  const upper:Section[]=[[13.49,4.18],[13.32,4.23],[10.52,4.23],[10.42,4.31],
    [10.42,4.56],[3.70,4.56],[3.70,2.445]]
  function sweep(name:string,profile:Section[],from:number,length:number) {
    const geometry=new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),
      Math.ceil(length*24),from,length)
    const part=new THREE.Mesh(geometry,material)
    part.castShadow=part.receiveShadow=true;part.name=name
    hub.add(part)
  }
  sweep('Turned winding drum',[...lower,[13.58,4.10],...upper],
    Math.PI/2-start,Math.PI*2-(end-start))
  sweep('Milled lever socket',[...lower,[11.32,2.62],[11.32,4.18],...upper],
    Math.PI/2-end,end-start)

  const side=new THREE.Shape()
  side.moveTo(13.58,2.62);side.lineTo(13.58,4.10);side.lineTo(13.49,4.18)
  side.lineTo(11.32,4.18);side.lineTo(11.32,2.62);side.closePath()
  for(const angle of [start,end]){
    const geometry=new THREE.ShapeGeometry(side)
    if(angle===end) {
      const index=geometry.getIndex()!
      for(let i=0;i<index.count;i+=3) {
        const b=index.getX(i+1)
        index.setX(i+1,index.getX(i+2));index.setX(i+2,b)
      }
      geometry.computeVertexNormals()
    }
    const wall=new THREE.Mesh(geometry,material)
    wall.rotation.y=-angle;wall.castShadow=wall.receiveShadow=true
    wall.name='Lever socket cheek';hub.add(wall)
  }
  return hub
}
