import {
  DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh,
  Matrix4, Quaternion, Sphere, Vector3, Vector4, type PerspectiveCamera,
} from 'three'
import type { BroodPose } from './types'
import { action, depth } from './brood/motion'
import { specimen } from './brood/anatomy'
import { cuticle } from './brood/cuticle'

export { broodMouth } from './brood/motion'
export { settleBrood } from './brood/support'

/** One shared optical material and one draw per visible stage and detail level. */
export function createBrood(seed: number, capacity: number) {
  const root = new Group()
  root.name = 'Pheidole | developing brood'
  const material = cuticle(seed)
  const batches = ['Egg', 'Larva', 'Worker pupa', 'Major pupa'].flatMap((name, form) =>
    [0, 1, 2].map(detail => {
      const geometry = specimen(form, detail, seed)
      const mesh = new InstancedMesh(geometry, material, capacity)
      mesh.name = name + ' · ' + detail
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.count = 0
      const attribute = (name: string, stride = 4) => {
        const a = new InstancedBufferAttribute(new Float32Array(stride * capacity), stride)
        a.setUsage(DynamicDrawUsage)
        geometry.setAttribute(name, a)
        return a
      }
      root.add(mesh)
      return { mesh, life: attribute('life'), motion: attribute('motion'),
        condition: attribute('condition', 2), donor: attribute('donor', 3) }
    }))
  const clip = new Matrix4(), frustum = new Frustum(), sphere = new Sphere()
  const transform = new Matrix4(), scale = new Vector3(), position = new Vector3()
  const movement = new Vector4()
  const face = new Vector3(), inverse = new Quaternion()
  // The actual food transfer is an event. Let it spread through the gut
  // over a few contractions before the abdomen darkens fully.
  const gut = new WeakMap<BroodPose, { time: number, fill: number }>()
  function fullness(p: BroodPose, time: number) {
    const target = 1 - p.hunger * (1 - .27 * p.care)
    let m = gut.get(p)
    if (!m || m.time > time) {
      m = { time, fill: target }
      gut.set(p, m)
    }
    m.fill += (target - m.fill) * (1 - Math.exp(-2.31 * (time - m.time)))
    m.time = time
    return m.fill
  }
  function instance(p: BroodPose, form: number, detail: number, shed: number, time: number) {
    const { mesh, life, motion, condition, donor } = batches[form*3 + detail]
    if (mesh.count === capacity) return
    const i = mesh.count++
    const tag = Math.imul((seed ^ (p.index + 1)) >>> 0, 0x9e3779b9) >>> 0
    mesh.setMatrixAt(i, transform)
    if (shed > 0) movement.set(0,0,0,0)
    else action(p, time, movement)
    life.setXYZW(i, shed > 0 ? 1 : p.phase, shed > 0 ? 0 : p.care * (1 - p.lifted), tag / 4294967296, p.inside)
    motion.setXYZW(i, movement.x, movement.y, movement.z, movement.w)
    condition.setXY(i, shed, form === 1 && shed <= 0 ? fullness(p, time) : 0)
    if (form === 1 && p.donor && p.care > .65 && shed === 0) {
      face.subVectors(p.donor, position).applyQuaternion(inverse.copy(p.rotation).invert()).divideScalar(p.size)
      donor.setXYZ(i, face.x, face.y, face.z)
    } else donor.setXYZ(i, 0, 0, 0)
  }
  function update(poses: BroodPose[], time: number, day: number, camera: PerspectiveCamera) {
    for (const b of batches) b.mesh.count = 0
    material.uniforms.day.value = day
    const projection = camera.projectionMatrix
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(projection, camera.matrixWorldInverse))
    const px = projection.elements[5] * .5 * (typeof window === 'undefined' ? 960 :
      window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.6))
    for (const p of poses) {
      if (!(p.size > 0) || !frustum.intersectsSphere(sphere.set(p.position, p.size * .74))) continue
      const span = px * p.size / Math.max(.001, p.position.distanceTo(camera.position))
      const form = p.stage === 'egg' ? 0 : p.stage === 'larva' ? 1 : p.soldier ? 3 : 2
      const detail = span < 25 ? 0 : span < 133 ? 1 : 2
      position.set(0, -depth(p) * p.lifted * p.size, 0).applyQuaternion(p.rotation).add(p.position)
      transform.compose(position, p.rotation, scale.setScalar(p.size))
      // The discarded skin stays on the same patch of clay as its owner.
      // Positive progress is the old skin, negative is the animal inside it.
      if (p.shedAge !== undefined) {
        if (p.shedAge < 1.65) instance(p, form, detail, Math.max(.0001,p.shedAge/1.65),time)
      } else {
        const age = (p.stageAge ?? 24) / (form === 1 ? 2.26 : 2.82)
        if (form > 0 && age < 1) {
          instance(p, form === 1 ? 0 : 1, detail, Math.max(.0001,age),time)
          instance(p, form, detail, -Math.max(.0001,age),time)
        } else instance(p,form,detail,0,time)
      }
    }
    for (const { mesh, life, motion, condition, donor } of batches) {
      mesh.visible = mesh.count > 0
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = life.needsUpdate = motion.needsUpdate = true
        condition.needsUpdate = donor.needsUpdate = true
      }
    }
  }
  return { root, update }
}
