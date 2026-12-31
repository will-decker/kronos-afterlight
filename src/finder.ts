import * as T from 'three'
import type { Exposure } from './assets'
import type { landscape } from './landscape'
import { clamp, mix, ramp } from './tour'

export type OrbitView = { exposure: Exposure; yaw: number; tilt: number }

// A single camera moves between the film's physical sensor and the
// visitor's orbit. All dimensions in this pass are the original model cm.
export function finder(optics: ReturnType<typeof landscape>) {
  const { film, fit, shift, tile } = optics.uniforms
  const uniforms = {
    negative: film,
    nativeFit: fit,
    nativeShift: shift,
    nativeTile: tile,
    sourceMatrix: { value: new T.Matrix4() },
    sourceEye: { value: new T.Vector3() },
    match: { value: 0 },
    heroLight: { value: 0 },
    // The unturned eye locates the barrel on the original negative.
    sourceBasis: { value: new T.Matrix3() },
    coatAmount: optics.uniforms.coat,
    uncover: { value: 0 },
  }
  const e = new T.Vector3(),
    f = new T.Vector3(),
    r = new T.Vector3(),
    up = new T.Vector3()
  const vertical = new T.Vector3(0, 1, 0)
  const orient = new T.Matrix4()
  const spin = new T.Quaternion(),
    elevation = new T.Quaternion()
  function frame(
    camera: T.PerspectiveCamera,
    source: Exposure,
    width: number,
    height: number,
    yaw: number,
    tilt: number,
  ) {
    const track = source.tracks!.orbit!
    const k = clamp(source.frame / 6, 0, track.length - 1.001),
      i = Math.floor(k)
    const row = track[i].map((value, j) => mix(value, track[i + 1][j], k - i))
    e.fromArray(row, 0)
    f.fromArray(row, 3).normalize()
    r.fromArray(row, 6)
    up.crossVectors(r, f).normalize()
    r.crossVectors(f, up).normalize()
    const aspect = source.tracks!.width / source.tracks!.height
    const focal = row[9]
    const fitY = fit.value.y
    const fov = (scale: number) => (Math.atan((0.5 * scale) / (aspect * focal)) * 360) / Math.PI
    const basis = uniforms.sourceBasis.value
    basis.set(
      r.x / focal, -up.x / (aspect * focal), f.x,
      r.y / focal, -up.y / (aspect * focal), f.y,
      r.z / focal, -up.z / (aspect * focal), f.z,
    )
    orient.makeBasis(r, up, f.negate())
    uniforms.sourceEye.value.copy(e)
    camera.position.copy(e)
    camera.quaternion.setFromRotationMatrix(orient)
    camera.clearViewOffset()
    camera.aspect = aspect
    camera.fov = fov(1)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    uniforms.sourceMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    // The pivot is the centre of the metal housing. Moving the eye and
    // both axes together preserves the asymmetric framing of the negative.
    spin.setFromAxisAngle(vertical, -yaw)
    elevation.setFromAxisAngle(r, -tilt)
    spin.multiply(elevation)
    const distance = Math.hypot(tilt, 2 * Math.sin(yaw / 2))
    const room = ramp(0, 0.94, distance)
    camera.position
      .applyQuaternion(spin)
      .multiplyScalar(1 + 0.134 * room + 0.069 * ramp(0.22, 1.29, Math.abs(tilt)))
    camera.quaternion.premultiply(spin)
    camera.fov = fov(fitY)
    camera.setViewOffset(width, height, 0, (height * shift.value.y) / fitY, width, height)
    uniforms.heroLight.value = 1
    uniforms.uncover.value = ramp(0, 0.18, distance)
    uniforms.match.value = 1 - ramp(0.009, 0.47, distance)
  }
  function release() {
    uniforms.heroLight.value = 0
    uniforms.match.value = 0
  }
  // Move the very same lens from the visitor's hand onto the inspection
  // stand. Slerp the turn as seen from the camera, then distribute it
  // between the glass and the eye. Even a view from the rear mount takes
  // the shortest arc. Interpolate perspective about the lens centre so the
  // eye never cuts through the housing.
  // Keep the quaternion hemisphere fixed for the duration of each move.
  // Otherwise winding the barrel at a rear view can switch the turn by 360°.
  let reference: OrbitView | undefined
  const rest = new T.Quaternion(),
    driftRotation = new T.Quaternion(),
    correction = new T.Quaternion()
  const target = new T.Quaternion(),
    relative = new T.Quaternion(),
    centre = new T.Vector3()
  function approach(camera: T.PerspectiveCamera, object: T.Group, lens: T.Group, from: OrbitView, t: number) {
    const { fullWidth: w, fullHeight: h, offsetY } = camera.view!
    const destination = camera.position.z
    const focal = Math.tan((camera.fov * Math.PI) / 360)
    target.multiplyQuaternions(object.quaternion, lens.quaternion)
    frame(camera, from.exposure, w, h, from.yaw, from.tilt)
    relative.copy(camera.quaternion).invert()
    centre.copy(camera.position).applyQuaternion(relative)
    if (reference !== from) {
      rest.copy(target)
      reference = from
    }
    relative.slerp(rest, t)
    object.quaternion.identity().slerp(rest, t)
    lens.quaternion.identity()
    camera.quaternion.copy(object.quaternion).multiply(relative.invert())
    driftRotation.copy(rest).invert().multiply(target)
    object.quaternion.multiply(correction.identity().slerp(driftRotation, t))
    const start = Math.tan((camera.fov * Math.PI) / 360)
    const tangent = mix(start, focal, t)
    // Interpolate the visible field at the pivot rather than distance
    // alone. A long portrait lens would otherwise shrink and swell.
    const z = mix(centre.z * start, destination * focal, t) / tangent
    const drift = ((1 - t) * z * tangent) / (centre.z * start)
    // A slight pullback gives the shoulders clearance during the turn.
    const room = 1 + (0.026 + 0.056 * ramp(0.48, 2.51, Math.abs(from.yaw))) * Math.sin(Math.PI * t) ** 2
    camera.position
      .set(centre.x * drift, centre.y * drift, z)
      .multiplyScalar(room)
      .applyQuaternion(camera.quaternion)
    camera.fov = (360 * Math.atan(tangent)) / Math.PI
    camera.setViewOffset(w, h, 0, mix(camera.view!.offsetY, offsetY, t), w, h)
    uniforms.heroLight.value = 1 - ramp(0.04, 0.97, t)
    uniforms.match.value *= 1 - ramp(0, 0.42, t)
    uniforms.uncover.value = Math.max(uniforms.uncover.value, ramp(0, 0.13, t))
  }
  return { frame, approach, release, uniforms }
}

// Reproject the first few degrees of the recorded light onto the solid
// surfaces. Away from that angle the moving studio lights are entirely live.
export const register = `
uniform sampler2D negative;
uniform mat4 sourceMatrix;
uniform vec3 sourceEye;
uniform vec4 nativeTile;
uniform float match;
uniform float heroLight;
vec3 recorded(vec3 p) {
  vec4 ray=sourceMatrix*vec4(p,1.);
  vec2 uv=.5+vec2(.5,-.5)*ray.xy/ray.w;
  vec3 color=texture2D(negative,nativeTile.xy+nativeTile.zw*clamp(uv,0.,1.)).rgb;
  float brass=smoothstep(.019,.136,color.r-color.b);
  color+=(1.-color)*color*vec3(.46,.39,.32)*brass;
  color+=vec3(.014,.011,.006)*smoothstep(.1,.47,color.r);
  return color;
}
`
