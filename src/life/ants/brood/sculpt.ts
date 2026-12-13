import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { mix } from '../../../world/terrain'

export type Point = [x: number, y: number, z: number]
export type Ring = [x: number, y: number, z: number, radius: number, occlusion?: number]
export type Skin = [x: number, y: number, z: number, occlusion?: number, pigment?: number]

const { cos, sin, PI } = Math
export const part = {
  chorion: 0, larva: 1, capsule: 2, hook: 3, seta: 4, stigma: 5,
  thorax: 6, limb: 7, antenna: 8, eye: 9, mandible: 10, gaster: 11, cranium: 12, food: 13,
}

/** A continuous indexed skin for each organ. The second and third tissue
 * channels record the shelter under folds and the depth of the pigment. */
export class Anatomy {
  private xyz: number[] = []
  private tissues: number[] = []
  private polar: number[] = []
  private triangles: number[] = []
  private sections: { start: number, end: number, sides: number }[] = []
  private seams: number[] = []
  readonly detail: number

  constructor(detail: number) {
    this.detail = detail
  }

  res(lo: number, medium: number, high: number) {
    return this.detail === 0 ? lo : this.detail === 1 ? medium : high
  }

  loft(kind: number, count: number, sides: number, surface: (t: number, angle: number, row: number) => Skin) {
    const start = this.xyz.length / 3
    // The top meridian has two coincident edges with shared shading. They
    // can physically part when the tissue becomes a discarded exuvia.
    const split = kind === part.chorion || kind === part.larva || kind === part.gaster ||
      kind === part.thorax || kind === part.cranium
    const stride = sides + Number(split)
    for (let j = 0; j <= count; j++) {
      if (split) this.seams.push(start + stride*j, start + stride*j + sides)
      for (let i = 0; i < stride; i++) {
        const theta = (split ? PI * .5 : 0) + i * 2 * PI / sides
        const [x, y, z, ao = 1, dye = 0] = surface(j / count, theta, j)
        this.xyz.push(x, y, z)
        this.tissues.push(kind, ao, dye)
        this.polar.push(split && i === 0 ? -.00001 : i === sides ? .00001 : cos(theta), sin(theta), j / count)
        if (j === count || i === sides) continue
        const a = start + stride*j + i, b = start + stride*j + (i+1) % stride
        this.triangles.push(a, b, a + stride, b, b + stride, a + stride)
      }
    }
    if (kind !== part.chorion && kind !== part.seta && kind !== part.food && sides > 3) {
      this.sections.push({ start: start * 3, end: this.xyz.length, sides: stride })
    }
  }

  oval(kind: number, center: Point, radius: Point, ao = 1, dye = 0,
    sides = this.res(6, 8, 12), rings = Math.ceil(sides * .64)) {
    this.loft(kind, rings, sides, (t, a) => {
      const r = Math.max(.002, sin(t * PI))
      return [
        center[0] + r * cos(a) * radius[0], center[1] + r * sin(a) * radius[1],
        center[2] - cos(t * PI) * radius[2], ao, dye,
      ]
    })
  }

  /** Parallel transport keeps a leg's cross section continuous around an
   * elbow. Non-circular sections also make the blades of the mandibles. */
  sweep(kind: number, path: Ring[], sides: number, dye = 0, flatten = 1, smooth = false) {
    if (smooth && this.detail > 1) {
      const refined: Ring[] = [path[0]]
      for (let i = 1; i < path.length; i++) {
        const a = path[i-2] || path[i-1], b = path[i-1], c = path[i], d = path[i+1] || path[i]
        const mid = (j: 0|1|2) => (9*(b[j]+c[j]) - a[j] - d[j]) / 16
        refined.push([mid(0), mid(1), mid(2), (b[3]+c[3])*.5, ((b[4]??1)+(c[4]??1))*.5], c)
      }
      path = refined
    }
    const u = new Vector3(1, 0, 0), v = new Vector3(), tangent = new Vector3()
    const frame = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(i + 1, path.length - 1)]
      tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      if (Math.abs(tangent.dot(u)) > .98) {
        if (Math.abs(tangent.y) > .84) u.set(0, 0, 1)
        else u.set(0, 1, 0)
      }
      u.addScaledVector(tangent, -u.dot(tangent)).normalize()
      v.crossVectors(tangent, u)
      return [u.clone(), v.clone()]
    })
    this.loft(kind, path.length - 1, sides, (_t, a, i) => {
      const [x, y, z, radius, ao] = path[i], [u, v] = frame[i]
      const du = cos(a) * radius, dv = sin(a) * radius * flatten
      return [x + u.x * du + v.x * dv, y + u.y * du + v.y * dv,
        z + u.z * du + v.z * dv, ao, dye]
    })
  }

  hair(start: Point, dir: Point, r: number, fork = false, tissue = part.seta) {
    const [x, y, z] = start, [dx, dy, dz] = dir
    const a: Ring = [x, y, z, r, .63]
    const b: Ring = [x + dx * .56, y + dy * .66, z + dz * .48, .71 * r, .91]
    const c: Ring = [x + dx, y + dy, z + dz, .025 * r, 1]
    this.sweep(tissue, [a, b, c], 3)
    if (fork) this.sweep(tissue, [
      [b[0], b[1], b[2], r * .55, .91],
      [mix(b[0], c[0], .74), c[1] + r, b[2] - dz * .38, r * .025],
    ], 3)
  }

  /** Bake occlusion from neighbouring organs in the folded resting pose.
   * Each cross section subtends a disc in the local hemisphere. Keep the
   * largest obstruction from each organ so density is independent of LOD. */
  private occlude(normals: ArrayLike<number>) {
    const xyz = this.xyz
    for (const {start, end, sides} of this.sections) {
      const step = sides * 3
      const discs: number[] = []
      for (let k = start; k < end; k += step) {
        let x = 0, y = 0, z = 0
        for (let i = k; i < k + step; i += 3) {
          x += xyz[i]; y += xyz[i + 1]; z += xyz[i + 2]
        }
        x /= sides; y /= sides; z /= sides
        let r = 0
        for (let i = k; i < k + step; i += 3) {
          r += (xyz[i] - x)**2 + (xyz[i + 1] - y)**2 + (xyz[i + 2] - z)**2
        }
        r /= sides
        if (r > .000062) discs.push(x, y, z, r)
      }
      if (!discs.length) continue
      for (const section of this.sections) {
        if (section.start === start) continue
        for (let i = section.start; i < section.end; i += 3) {
          let visibility = 0
          for (let j = 0; j < discs.length; j += 4) {
            const x = discs[j]-xyz[i], y = discs[j+1]-xyz[i+1], z = discs[j+2]-xyz[i+2]
            const d = x*x + y*y + z*z, r = discs[j+3]
            if (d > 30*r || d > .077) continue
            const facing = x*normals[i] + y*normals[i+1] + z*normals[i+2]
            if (facing < 0 && facing*facing > r*.73) continue
            const cover = Math.min(1, r / (d + .000006))
            const horizon = Math.min(1, .14 + .42*cover + .87*facing / Math.sqrt(d + .000005))
            visibility = Math.max(visibility, cover * horizon * (1 - 11*d))
          }
          this.tissues[i+1] *= 1 - .67*visibility
        }
      }
    }
  }

  finish() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3))
    g.setIndex(this.triangles)
    g.computeVertexNormals()
    const normals = g.getAttribute('normal'), a = new Vector3(), b = new Vector3()
    for (let i = 0; i < this.seams.length; i += 2) {
      const s = this.seams[i], t = this.seams[i+1]
      a.fromBufferAttribute(normals,s).add(b.fromBufferAttribute(normals,t)).normalize()
      normals.setXYZ(s,a.x,a.y,a.z)
      normals.setXYZ(t,a.x,a.y,a.z)
    }
    this.occlude(normals.array)
    g.setAttribute('tissue', new Float32BufferAttribute(this.tissues, 3))
    g.setAttribute('surface', new Float32BufferAttribute(this.polar, 3))
    g.computeBoundingSphere()
    return g
  }
}
