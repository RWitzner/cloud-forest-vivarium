import { Quaternion, Vector3 } from 'three'
import { clamp, smooth } from '../../../world/terrain'
import type { Nest } from '../../../world/strata/nest'
import type { BroodPose } from '../types'

// On its back the pupa bridges two contact patches. A plane tangent at
// the waist can cut straight through the head or leave the gaster in air.
// Probe the low points on each tergite and the two lobes of the head.
const samples = [false, true].map(major => {
  const z = major ? .286 : .33
  const shoulder = major ? .047 : .036
  const points = [
    [0, .079, -.475], [0, .044, -.445], [0, major ? .012 : .025, -.4],
    [0, 0, major ? -.341 : -.302], [0, .026, .078], [0, .061, .437],
  ]
  for (const side of [-1, 1]) {
    points.push([.045*side, .017, major ? -.365 : -.334],
      [.021*side, .12, -.491], [.045*side, .126, -.482], [.036*side, .059, -.446],
      [.064*side, major ? .024 : .033, -.392],
      [shoulder*side, .001, z], [shoulder*side, .007, z+.062],
      [shoulder*side, .007, z-.054], [shoulder*side, .028, .392],
      [(major ? .092 : .084)*side, .021, z])
  }
  return points
})

const pos = new Vector3(), up = new Vector3(), soil = new Vector3()
const axis = new Vector3(1,0,0), incline = new Quaternion()
const height = new Float32Array(samples[0].length)

/** Fit the two supporting ends to the actual facets of the nursery.
 * Called once, after the common surface frame, before either mouth or
 * shadow is placed. Coordinates in this gallery are world x and y. */
export function settleBrood(p: BroodPose, nest: Nest) {
  if (p.stage !== 'pupa' || !(p.size > 0)) return
  const weight = (1-p.lifted) * smooth(.11,1.42,p.stageAge ?? 24)
    * (1-smooth(.03,.812,p.shedAge ?? 0))
  if (weight <= 0) return
  const points = samples[+p.soldier]
  up.set(0,1,0).applyQuaternion(p.rotation)
  for (let i=0; i<points.length; i++) {
    pos.fromArray(points[i]).multiplyScalar(p.size).applyQuaternion(p.rotation).add(p.position)
    nest.sample(pos.x, pos.y, soil)
    height[i] = (soil.z - pos.z) * up.z / p.size
  }
  // With a given pitch, the two highest obstructions supply the new
  // supports. Balance their heights about the centre of mass.
  let pitch = 0, lift = 0
  for (let k=0; k<3; k++) {
    let high = -1, low = -1, head = .31, rear = -.32
    for (let i=0; i<points.length; i++) {
      const z=points[i][2], h=height[i]-pitch*z
      if (z>0 && h>high) { high=h; head=z }
      if (z<0 && h>low) { low=h; rear=z }
    }
    lift = Math.max(high,low)
    if (k<2) pitch=clamp(pitch+(high-low)/(head-rear),-.17,.17)
  }
  incline.setFromAxisAngle(axis,-Math.atan(pitch))
  // At a steep lip, rotating the animal moves the tip sideways onto
  // another facet. Check those new contacts before settling the weight.
  const edge = smooth(.019,.046, Math.max(Math.abs(pitch),2*lift))
  if (edge>0) {
    let gap = -1
    for (const point of points) {
      pos.fromArray(point).applyQuaternion(incline).multiplyScalar(p.size)
        .applyQuaternion(p.rotation).add(p.position).addScaledVector(up,lift*p.size)
      nest.sample(pos.x, pos.y, soil)
      gap = Math.max(gap, (soil.z - pos.z) * up.z / p.size)
    }
    lift += edge * clamp(gap,-.018,.06)
  }
  p.position.addScaledVector(up, clamp(lift+.011,-.014,.133)*weight*p.size)
  p.rotation.multiply(incline.setFromAxisAngle(axis,-Math.atan(pitch)*weight))
}
