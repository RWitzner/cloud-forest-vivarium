import * as T from 'three'
import { clamp, mix } from '../../world/terrain'
import type { IsopodPose } from '../isopod'

/**
 * The drawn litter is also a walkable surface. Index the active triangles in
 * world XZ only when the leaves move. A broad edge that can support a foot
 * should lift a whole shield gradually, not snap it up by a full leaf height.
 */
export function litterSurface() {
  const cells = new Map<number, number[]>()
  const cell = (x: number) => Math.floor(x * 13)
  let positions: T.BufferAttribute | undefined, revision = -1
  let coords: T.BufferAttribute | undefined, age: T.BufferAttribute | undefined
  let scar: T.BufferAttribute | undefined
  let base: IsopodPose['ground']
  function refresh(leaves?: T.Mesh) {
    const geometry = leaves?.geometry, index = geometry?.index
    const points = geometry?.getAttribute('position')
    if (!geometry || !index || !(points instanceof T.BufferAttribute)) {
      positions = undefined
      return
    }
    if (positions === points && revision === points.version) return
    positions = points
    revision = points.version
    coords = geometry.getAttribute('uv') as T.BufferAttribute | undefined
    age = geometry.getAttribute('age') as T.BufferAttribute | undefined
    scar = geometry.getAttribute('scar') as T.BufferAttribute | undefined
    for (const list of cells.values()) list.length = 0
    const count = Math.min(index.count, geometry.drawRange.count)
    const p = points.array
    const lift = geometry.getAttribute('lift')?.array
    for (let k = 0; k < count; k += 3) {
      const a = 3 * index.array[k], b = 3 * index.array[k + 1], c = 3 * index.array[k + 2]
      // A blade resting on a crawler cannot support that same animal.
      if (lift && lift[a/3] + lift[b/3] + lift[c/3] > .0001) continue
      const left = cell(Math.min(p[a], p[b], p[c])), right = cell(Math.max(p[a], p[b], p[c]))
      const near = cell(Math.min(p[a+2], p[b+2], p[c+2])), far = cell(Math.max(p[a+2], p[b+2], p[c+2]))
      for (let x = left; x <= right; x++) for (let z = near; z <= far; z++) {
        const key = x + 256 * z
        const list = cells.get(key)
        if (list) list.push(a, b, c)
        else cells.set(key, [a, b, c])
      }
    }
  }

  // A leg can hook a curled margin before the thorax crosses it. Project
  // onto the actual nearby edges and let the height each one can support
  // fall off with reach. Claws still land on the unextended triangles.
  function approach(x: number, z: number, y: number, span: number, best: number) {
    if (!positions || best >= .063) return best
    const p = positions.array
    const r2 = span * span, slope = .063 / span
    const right = cell(x + span), far = cell(z + span)
    for (let ix = cell(x - span); ix <= right; ix++) for (let iz = cell(z - span); iz <= far; iz++) {
      const list = cells.get(ix + iz * 256)
      if (!list) continue
      for (let i = 0; i < list.length; i += 3) {
        const a = list[i], b = list[i+1], c = list[i+2]
        if (Math.max(p[a+1], p[b+1], p[c+1]) <= y + best) continue
        for (let j = 0; j < 3; j++) {
          const m = list[i+j], n = j === 2 ? a : list[i+j+1]
          const dx = x - p[m], dz = z - p[m+2]
          const u = p[n] - p[m], v = p[n+2] - p[m+2]
          const t = clamp((dx*u + dz*v) / (u*u + v*v || 1))
          const h = mix(p[m+1], p[n+1], t) - y
          if (h <= best || h >= .063) continue
          const d2 = (dx - t*u)**2 + (dz - t*v)**2
          if (d2 >= r2 || (h - best)**2 <= d2 * slope * slope) continue
          if (scar && mix(scar.getX(m/3), scar.getX(n/3), t) < 0) continue
          if (age && coords && age.getX(m/3) > .58) {
            const s = mix(coords.getX(m/3), coords.getX(n/3), t), loss = age.getX(m/3)
            if (Math.min(s, 1-s) < (loss-.58)*.32 + .44*clamp((loss-.91)/.084)) continue
          }
          best = h - slope * Math.sqrt(d2)
        }
      }
    }
    return best
  }

  function rise(x: number, z: number, y?: number, span = 0) {
    const list = cells.get(cell(x) + cell(z) * 256)
    if (!list?.length) return span ? approach(x, z, y!, span, 0) : 0
    const p = positions!.array
    let best = 0
    for (let i = 0; i < list.length; i += 3) {
      const a = list[i], b = list[i + 1], c = list[i + 2]
      const dx = x - p[a], dz = z - p[a+2]
      const ux = p[b] - p[a], uz = p[b+2] - p[a+2]
      const vx = p[c] - p[a], vz = p[c+2] - p[a+2]
      const det = ux * vz - uz * vx
      if (Math.abs(det) < 1e-10) continue
      const u = (dx * vz - dz * vx) / det, v = (dz * ux - dx * uz) / det
      if (u < 0 || v < 0 || u + v > 1) continue
      if (scar && scar.getX(a / 3) * (1 - u - v) + scar.getX(b / 3) * u + scar.getX(c / 3) * v < 0) continue
      if (age && coords && age.getX(a / 3) > .58) {
        const s = coords.getX(a / 3) * (1 - u - v) + coords.getX(b / 3) * u + coords.getX(c / 3) * v
        const loss = age.getX(a / 3)
        if (Math.min(s, 1 - s) < (loss - .58) * .32 + .44 * clamp((loss - .91) / .084)) continue
      }
      y ??= base!(x, z)
      const delta = p[a+1] * (1 - u - v) + p[b+1] * u + p[c+1] * v - y
      // An airborne leaf only carries weight after landing in the litter.
      if (delta > best && delta < .063) best = delta
    }
    return span ? approach(x, z, y!, span, best) : best
  }

  function floor(x: number, z: number) {
    const y = base!(x, z)
    return y + rise(x, z, y)
  }

  const track = new Float32Array(5)
  let raised = false
  function pose(p: IsopodPose, support: Float32Array, amount: number): IsopodPose {
    base = p.ground
    raised = false
    if (!base || !positions || p.y < 1.12 || Math.abs(base(p.x, p.z) - p.y) > .02) return p
    const dx = Math.sin(p.yaw) * p.size, dz = Math.cos(p.yaw) * p.size
    let side = 0
    for (let j = 0; j < 5; j++) {
      const f = (j - 2) * .216
      const x = p.x + f * dx, z = p.z + f * dz
      const left = rise(x - .19 * dz, z + .19 * dx)
      const middle = rise(x, z)
      const right = rise(x + .19 * dz, z - .19 * dx)
      side += right - left
      const shift = .64 * Math.max(left, middle, right) + .12 * (left + middle + right)
      support[j] = mix(support[j], shift, amount)
      if (support[j] > .0001) raised = true
    }
    support[5] = mix(support[5], clamp(side / (1.9 * p.size), -.128, .128), amount)
    if (!raised) {
      // The antennae can reach a leaf before the first pair of legs does.
      if (!rise(p.x + dx * .7, p.z + dz * .7)) return p
    }
    const limit = p.size * .062
    for (let j = 0; j < 5; j++) {
      const lo = Math.max(0, j - 1), hi = Math.min(4, j + 1)
      track[j] = Math.max(.61 * support[j] + .195 * (support[lo] + support[hi]), support[lo] - limit, support[hi] - limit)
    }
    return { ...p, ground: floor, y: p.y + track[2], roll: p.roll + support[5] }
  }

  function shieldHeight(z: number) {
    if (!raised) return 0
    const k = clamp(z / .216 + 2, 0, 4)
    const a = Math.min(3, Math.floor(k))
    return mix(track[a], track[a + 1], k - a)
  }
  return { refresh, rise, pose, shieldHeight }
}
