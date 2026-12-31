import * as THREE from 'three'

// A rectangular blank ground on two spherical tools. The curved perimeter joins
// both polished faces in a separate edge band for the ground glass finish.
export function opticalBlank(
  width: number,
  height: number,
  radius: number,
  frontR: number,
  backR: number,
  thickness: number,
  edgeBow = 0,
) {
  const nx = 40,
    ny = 32,
    stride = nx + 1,
    faceSize = stride * (ny + 1)
  const pos: number[] = [],
    normals: number[] = [],
    indices: number[] = []
  const geometry = new THREE.BufferGeometry()
  for (let side = 0; side < 2; side++) {
    const curvature = side === 0 ? frontR : backR
    const start = indices.length
    for (let j = 0; j <= ny; j++) {
      const rowY = height * (j / ny - 0.5)
      const dy = Math.max(Math.abs(rowY) - height * 0.5 + radius, 0)
      const extent = width * 0.5 - radius + Math.sqrt(Math.max(0, radius * radius - dy * dy))
      for (let i = 0; i <= nx; i++) {
        const u = (2 * i) / nx - 1,
          x = extent * u,
          y = rowY * (1 - edgeBow * u ** 4),
          radial2 = x * x + y * y
        const root = Math.sqrt(curvature * curvature - radial2)
        const z =
          (-Math.sign(curvature) * radial2) / (Math.abs(curvature) + root) - (side === 0 ? 0 : thickness)
        pos.push(x, y, z)
        const sign = side === 0 ? 1 : -1
        normals.push((sign * x) / curvature, (sign * y) / curvature, (sign * root) / Math.abs(curvature))
        if (i === nx || j === ny) continue
        const a = side * faceSize + j * stride + i,
          b = a + 1,
          c = a + stride,
          d = c + 1
        if (side === 0) indices.push(a, b, c, b, d, c)
        else indices.push(a, c, b, b, c, d)
      }
    }
    geometry.addGroup(start, indices.length - start, side)
  }
  const rim: number[] = []
  for (let i = 0; i < nx; i++) rim.push(i)
  for (let j = 0; j < ny; j++) rim.push(j * stride + nx)
  for (let i = nx; i > 0; i--) rim.push(ny * stride + i)
  for (let j = ny; j > 0; j--) rim.push(j * stride)
  const start = indices.length
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i],
      b = rim[(i + 1) % rim.length],
      dx = pos[b * 3] - pos[a * 3],
      dy = pos[b * 3 + 1] - pos[a * 3 + 1]
    const len = Math.hypot(dx, dy),
      first = pos.length / 3
    for (const p of [a, a + faceSize, b, b + faceSize]) {
      pos.push(pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2])
      normals.push(dy / len, -dx / len, 0)
    }
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
  }
  geometry.addGroup(start, indices.length - start, 2)
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return geometry
}

type Shoulder = [width: number, height: number, radius: number, z: number, bow?: number]

// Sweep a measured section around a rounded rectangular port. Adjacent faces
// share the tangent of the rounded corners and keep each machined break sharp.
export function finderRim(name: string, profile: Shoulder[], material: THREE.Material) {
  function contour([w, h, r, z, bow = 0]: Shoulder) {
    const centers = [
      [w / 2 - r, h / 2 - r],
      [-w / 2 + r, h / 2 - r],
      [-w / 2 + r, -h / 2 + r],
      [w / 2 - r, -h / 2 + r],
    ]
    const row: number[][] = []
    function point(x: number, y: number) {
      row.push([x, y * (1 - bow * ((2 * x) / w) ** 4), z])
    }
    for (let side = 0; side < 4; side++) {
      const c = centers[side],
        next = centers[(side + 1) % 4],
        end = ((side + 1) * Math.PI) / 2
      for (let i = 0; i < 10; i++) {
        const angle = ((side + i / 10) * Math.PI) / 2
        point(c[0] + r * Math.cos(angle), c[1] + r * Math.sin(angle))
      }
      for (let i = 0; i < 20; i++) {
        const t = i / 20
        point(
          c[0] + (next[0] - c[0]) * t + r * Math.cos(end),
          c[1] + (next[1] - c[1]) * t + r * Math.sin(end),
        )
      }
    }
    return row
  }
  const rows = profile.map(contour),
    n = rows[0].length,
    positions: number[] = [],
    indices: number[] = []
  for (let band = 0; band < rows.length - 1; band++) {
    const start = positions.length / 3
    for (const row of [rows[band], rows[band + 1]]) for (const p of row) positions.push(...p)
    for (let j = 0; j < n; j++) {
      const a = start + j,
        b = start + ((j + 1) % n)
      indices.push(a, b, a + n, b, b + n, a + n)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

// Passive diffusion screens and black flags at the optical bench. Their radiance
// is captured once in world directions; both finders reflect the same environment.
export function makeFinderEnvironment(pmrem: THREE.PMREMGenerator) {
  const room = new THREE.Scene()
  room.background = new THREE.Color(0.095, 0.083, 0.092)
  const screen = (
    position: THREE.Vector3,
    width: number,
    height: number,
    lower: number[],
    upper: number[],
  ) => {
    const geometry = new THREE.PlaneGeometry(width, height)
    const colors: number[] = []
    for (let i = 0; i < 4; i++) colors.push(...(geometry.attributes.position.getY(i) > 0 ? upper : lower))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    )
    mesh.position.copy(position)
    mesh.lookAt(0, 0, 0)
    room.add(mesh)
  }
  screen(new THREE.Vector3(88, -6, 240), 167, 125, [1.2, 2.0, 1.95], [7.65, 5.92, 6.58])
  screen(new THREE.Vector3(-65, 6, 145), 96, 136, [0.23, 0.21, 0.18], [0.6, 0.52, 0.45])
  screen(new THREE.Vector3(68, -95, 100), 165, 18, [0.07, 0.06, 0.06], [0.25, 0.17, 0.14])
  screen(new THREE.Vector3(148, 16, 99), 98, 172, [0.24, 0.16, 0.2], [0.7, 0.42, 0.59])
  screen(new THREE.Vector3(-65, 56, -160), 110, 64, [0.22, 0.29, 0.34], [1.4, 1.36, 1.22])
  const target = pmrem.fromScene(room, 0.009, 0.1, 500)
  for (const obj of room.children as THREE.Mesh<THREE.PlaneGeometry, THREE.Material>[]) {
    obj.material.dispose()
    obj.geometry.dispose()
  }
  return target.texture
}

export function finderGlass(width: number, height: number, viewfinder: boolean, environment?: THREE.Texture) {
  const cell = new THREE.Group(),
    thickness = width * 0.09
  const edge = new THREE.MeshStandardMaterial({ color: 0x302526, metalness: 0.39, roughness: 0.28 })
  const coating = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.042,
    transmission: 1,
    thickness,
    ior: 1.52,
    attenuationColor: viewfinder ? 0xf5ebf2 : 0xe5eee9,
    attenuationDistance: 30,
    specularIntensity: 0.44,
    specularColor: viewfinder ? 0xf2d6ee : 0xe1f0e4,
    iridescence: 0.13,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: viewfinder ? [285, 285] : [365, 365],
    envMap: environment ?? null,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  })
  // The optical probe already captures all five studio emitters. Refract
  // into the fixed black tunnel and field stop directly in lens space. The
  // two windows no longer require an extra full-screen transmission pass.
  const probeLight = (material: THREE.MeshPhysicalMaterial) => {
    if (!environment) return material
    material.transmission = 0
    material.onBeforeCompile = (shader) => {
      shader.uniforms.finderSize = { value: new THREE.Vector2(width, height) }
      shader.uniforms.finderTone = {
        value: viewfinder
          ? new THREE.Vector3(0.0065, 0.013, 0.024)
          : new THREE.Vector3(0.0065, 0.0165, 0.0245),
      }
      shader.vertexShader =
        'varying vec3 finderAt;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n finderAt=position;')
      shader.fragmentShader =
        'varying vec3 finderAt; uniform vec2 finderSize; uniform vec3 finderTone;\n' +
        shader.fragmentShader.replace(
          '#include <lights_fragment_end>',
          `
        #include <lights_fragment_end>
        vec3 sight=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
        vec3 axis=inverseTransformDirection(normal,viewMatrix);
        vec3 inside=refract(-sight,axis,1.0/material.ior);
        vec2 path=(finderAt.xy+inside.xy*(6.3+finderAt.z)/max(.25,-inside.z))/finderSize;
        float clearField=1.-smoothstep(.341,.426,max(abs(path.x),abs(path.y)));
        float foot=1.-smoothstep(.01,.106,abs(path.y+.422));
        reflectedLight.directSpecular=vec3(0.);
        reflectedLight.directDiffuse=vec3(0.);
        reflectedLight.indirectDiffuse=finderTone*(.34+.75*clearField)+
            vec3(.010,.006,.005)*foot*(1.-smoothstep(.402,.56,abs(path.x)));
        `,
        )
    }
    return material
  }
  const backSurface = coating.clone()
  backSurface.roughness = 0.055
  backSurface.specularIntensity = 0.15
  const front = new THREE.Mesh(opticalBlank(width, height, 0.85, width * 1.38, width * 2.8, thickness), [
    probeLight(coating),
    probeLight(backSurface),
    edge,
  ])
  front.name = viewfinder ? 'Crown viewfinder objective' : 'Rangefinder entrance meniscus'
  front.position.z = -1.05
  cell.add(front)

  const crown = new THREE.MeshPhysicalMaterial({
    color: viewfinder ? 0xe6dce7 : 0xdde9df,
    metalness: 0,
    roughness: 0.048,
    ior: 1.68,
    specularIntensity: 1,
    transmission: 1,
    thickness: width * 0.14,
    attenuationColor: viewfinder ? 0xaf9da9 : 0xa7b7ae,
    attenuationDistance: 4,
    specularColor: viewfinder ? 0xf3e2ed : 0xddebe1,
    iridescence: 0.16,
    iridescenceIOR: 1.39,
    iridescenceThicknessRange: viewfinder ? [260, 260] : [328, 328],
    envMap: environment ?? null,
  })
  const inner = new THREE.Mesh(
    opticalBlank(width * 0.88, height * 0.88, 1.1, width * 1.32, width * 2.2, width * 0.14, 0.21),
    [probeLight(crown), probeLight(crown), edge],
  )
  inner.name = viewfinder ? 'Recessed finder field lens' : 'Recessed rangefinder collector'
  inner.position.set(0.15, 0.12, -1.05 - thickness - 1.2)
  cell.add(inner)
  return cell
}
