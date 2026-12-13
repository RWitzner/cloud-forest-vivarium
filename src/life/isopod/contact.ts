import * as T from 'three'
import type { IsopodPose } from '../isopod'

// A low, curved penumbra follows the soil samples under each animal. The same
// facing transform also handles corridors whose floors have a local slope.
export function contactPatch(capacity: number) {
  const spokes = 16, toes = spokes / 2, footSize = toes + 1, feet = 16, bodySize = 1 + spokes * 3
  const stride = bodySize + feet * footSize
  const position = new T.BufferAttribute(new Float32Array(3 * stride * capacity), 3)
  const tint = new T.BufferAttribute(new Float32Array(4 * stride * capacity), 4)
  const geometry = new T.BufferGeometry()
  const indices: number[] = []
  const u: number[] = [0], v: number[] = [0]
  for (const radius of [.37, .68, 1]) {
    for (let k = 0; k < spokes; k++) {
      const a = k * Math.PI * 2 / spokes
      u.push(radius * Math.sin(a))
      v.push(radius * Math.cos(a))
    }
  }
  for (let i = 0; i < capacity; ++i) {
    const base = i * stride
    tint.setXYZW(base, .006, .004, .002, .84)
    for (let ring = 0; ring < 3; ++ring) {
      const index = base + 1 + ring * spokes
      for (let j = 0; j < spokes; ++j) {
        const a = index + j, b = index + (j + 1) % spokes
        tint.setXYZW(a, .006, .004, .002, [.69, .209, 0][ring])
        if (ring) indices.push(a - spokes, a, b, b, b - spokes, a - spokes)
        else indices.push(base, a, b)
      }
    }
    for (let j = 0; j < feet; j++) {
      const start = base + bodySize + j * footSize
      for (let k = 0; k < toes; k++) indices.push(start, start + 1 + k, start + 1 + (k + 1) % toes)
    }
  }
  position.setUsage(T.DynamicDrawUsage)
  tint.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('color', tint)
  geometry.setIndex(indices)
  const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
  const mesh = new T.Mesh(geometry, mat)
  mesh.name = 'Soil beneath the pereopods'
  mesh.frustumCulled = false
  const p = new T.Vector3()
  let base = 0
  function point(index: number, pose: IsopodPose, frame: T.Matrix4,
                 x: number, z: number, radius: number, opacity: number) {
    const start = base + bodySize + index * footSize
    tint.setW(start, opacity)
    if (opacity < .001) return
    p.set(x, 0, z).applyMatrix4(frame)
    if (pose.ground) p.y = pose.ground(p.x, p.z)
    p.y += pose.size * .005
    position.setXYZ(start, p.x, p.y, p.z)
    const m = frame.elements
    for (let k = 0; k < toes; k++) {
      const ray = 1 + 2 * spokes + k * 2
      const a = u[ray] * radius, b = v[ray] * radius
      const x = p.x + m[0] * a + m[8] * b, z = p.z + m[2] * a + m[10] * b
      const y = index >= 14 && pose.ground ? pose.ground(x, z) + pose.size * .005 : p.y + m[1] * a + m[9] * b
      position.setXYZ(start + 1 + k, x, y, z)
    }
  }
  function set(i: number, pose: IsopodPose, frame: T.Matrix4, q: number) {
    base = i * stride
    const radius = .63 - q * .286, bridge = Math.sin(q * Math.PI) ** 2
    for (let j = 0; j < bodySize; ++j) {
      p.set(u[j] * .366, 0, v[j] * radius).applyMatrix4(frame)
      if (pose.ground) p.y = pose.ground(p.x, p.z)
      position.setXYZ(base + j, p.x, p.y + pose.size * .007, p.z)
      const weight = j === 0 ? .84 : j <= spokes ? .69 : j <= spokes * 2 ? .209 : 0
      tint.setW(base + j, weight * (1 - .68 * bridge))
    }
    for (let j = 0; j < feet; j++) tint.setW(base + bodySize + j * footSize, 0)
  }
  function finish(count: number) {
    position.needsUpdate = tint.needsUpdate = true
    geometry.setDrawRange(0, count * (spokes * 15 + feet * toes * 3))
    mesh.visible = count > 0
  }
  return { mesh, set, point, finish }
}
