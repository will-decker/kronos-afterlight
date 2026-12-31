import * as T from 'three'
import { strands } from './lumen'
import { drawings, sagAt } from './model/optics'

// Meridional section in mm. Intersect the curved face by solving its sag
// along the ray, then refract at its local normal. Illustrative glass indices.
export function trace(y0: number) {
  const points = [[54, y0]]
  let z = 54,
    y = y0,
    angle = 0,
    ior = 1
  const indices = [1.59, 1.66, 1.52, 1.68, 1.56, 1.62, 1.51]
  for (const [i, d] of drawings.entries()) {
    for (const front of [true, false]) {
      const sag = front ? d.frontSag : d.rearSag
      const edge = front ? d.frontEdge : d.rearEdge
      const next = front ? indices[i] : 1
      const slope = Math.tan(angle)
      let hit = edge
      for (let j = 0; j < 6; j++) hit = edge + sagAt(y + (z - hit) * slope, d.radius, sag)
      y += (z - hit) * slope
      z = hit
      const normal = Math.atan2(sagAt(y + 0.001, d.radius, sag) - sagAt(y - 0.001, d.radius, sag), 0.002)
      angle = normal + Math.asin((Math.sin(angle - normal) * ior) / next)
      points.push([z, y])
      ior = next
    }
  }
  points.push([-12, y + (z + 12) * Math.tan(angle)])
  return points
}
export function lightPaths(root: T.Group) {
  const rays = strands(root, 102)
  for (const start of [-4, -2, 0, 2, 4]) {
    const points = trace(start)
    for (let i = 1; i < points.length; i++) {
      const [za, ya] = points[i - 1],
        [zb, yb] = points[i]
      const peak = start === 0 ? 1.1 : 0.75
      const size = start === 0 ? 26 : 11
      rays.segment(
        [-0.26, ya, za],
        [-0.26, yb, zb],
        [1, 0.61, 0.171, i === 1 ? 0 : peak, size],
        [1, 0.67, 0.22, i === points.length - 1 ? 0 : peak, size],
      )
      if (start === 0 && i % 2 === 1 && i < points.length - 1) {
        rays.spark([-0.28, yb, zb], [1, 0.41, 0.096, 1.24, 37])
        rays.spark([-0.28, yb, zb], [1, 0.86, 0.51, 1.43, 8])
      }
    }
  }
  rays.commit()
  return rays.show
}
