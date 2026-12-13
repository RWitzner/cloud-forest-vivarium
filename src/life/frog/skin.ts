import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Sphere, Vector3,
} from 'three'

/** One indexed surface for all the soft tissue. The second set of positions
 * stays in the animal's rest pose, so chromatophores never swim as it moves. */
export class Skin {
  readonly geometry = new BufferGeometry()
  private vertices = 0
  private readonly indices: number[] = []
  private readonly patches: Patch[] = []
  private readonly joints: { first: number, last: number, point: Vector3, radius: number }[] = []
  private readonly anatomy: number[] = []
  private position!: BufferAttribute
  private normal!: BufferAttribute
  xyz!: Float32Array

  patch(rows: number, slices: number, inward = false, seal = false) {
    const patch = new Patch(this, this.vertices, rows, slices, inward)
    this.patches.push(patch)
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < slices; i++) {
        const a = this.vertices + i + j * slices
        const b = this.vertices + (i + 1) % slices + j * slices
        const c = a + slices, d = b + slices
        if (inward) this.indices.push(a, c, b, b, c, d)
        else this.indices.push(a, b, c, b, d, c)
      }
    }
    if (seal) {
      const a = this.vertices, b = a + (rows-1)*slices
      for (let i=1; i<slices-1; ++i) {
        if (inward) this.indices.push(a,a+i,a+i+1,b,b+i+1,b+i)
        else this.indices.push(a,a+i+1,a+i,b,b+i,b+i+1)
      }
    }
    this.vertices += rows * slices
    return patch
  }

  annotate(index: number, region: number, tissue: number, ambient: number, detail: number) {
    this.anatomy[index * 4] = region
    this.anatomy[index * 4 + 1] = tissue
    this.anatomy[index * 4 + 2] = ambient
    this.anatomy[index * 4 + 3] = detail
  }

  joint(first: number, last: number, point: Vector3, radius: number) {
    this.joints.push({first:first*3,last:last*3,point,radius})
  }

  build() {
    this.xyz = new Float32Array(this.vertices * 3)
    this.position = new BufferAttribute(this.xyz, 3).setUsage(DynamicDrawUsage)
    this.normal = new BufferAttribute(new Float32Array(this.vertices * 3), 3).setUsage(DynamicDrawUsage)
    this.geometry.setAttribute('position', this.position)
    this.geometry.setAttribute('normal', this.normal)
    this.geometry.setAttribute('organ', new BufferAttribute(new Float32Array(this.anatomy), 4))
    this.geometry.setIndex(this.indices)
    this.geometry.boundingSphere = new Sphere(new Vector3(0, .17, .05), 1.5)
    this.indices.length = this.anatomy.length = 0
  }

  freezePigment() {
    this.geometry.setAttribute('pigment', new BufferAttribute(this.xyz.slice(), 3))
  }

  update() {
    const n = this.normal.array as Float32Array, p = this.xyz
    for (let i = 0; i < this.patches.length; ++i) {
      this.patches[i].normal(n)
    }
    // At tightly folded joints the two swept surfaces meet. Give their
    // exposed ridges one continuous normal field across the capsule.
    for (let j=0; j<this.joints.length; ++j) {
      const {first,last,point,radius} = this.joints[j]
      for (let i=first; i<last; i+=3) {
        const x=p[i]-point.x, y=p[i+1]-point.y, z=p[i+2]-point.z
        const d=Math.sqrt(x*x+y*y+z*z+1e-14)
        const f=ease(radius*1.41,radius*.98,d)
        if(f===0) continue
        const k=f*ease(.24,.69,(n[i]*x+n[i+1]*y+n[i+2]*z)/d)
        const nx=mix(n[i],x/d,k), ny=mix(n[i+1],y/d,k), nz=mix(n[i+2],z/d,k)
        const len=1/Math.sqrt(nx*nx+ny*ny+nz*nz+1e-14)
        n[i]=nx*len
        n[i+1]=ny*len
        n[i+2]=nz*len
      }
    }
    this.position.needsUpdate = this.normal.needsUpdate = true
  }
}

/** A continuous loop of samples per section. Central differences keep normals
 * smooth around the seam, including on the offset folds around the eyes. */
export class Patch {
  constructor(
    readonly skin: Skin,
    readonly start: number,
    readonly rows: number,
    readonly slices: number,
    readonly inward: boolean,
  ) {}

  normal(out: Float32Array) {
    const p = this.skin.xyz, s = this.slices * 3
    let i = this.start * 3
    for (let j = 0; j < this.rows; ++j) {
      const rowA = j === 0 ? 0 : -s
      const rowB = j === this.rows - 1 ? 0 : s
      for (let k = 0; k < this.slices; ++k, i += 3) {
        const a = k === 0 ? i + s - 3 : i - 3
        const b = k === this.slices - 1 ? i - s + 3 : i + 3
        const c = i + rowA, d = i + rowB
        const ax = p[b] - p[a], ay = p[b+1] - p[a+1], az = p[b+2] - p[a+2]
        const bx = p[d] - p[c], by = p[d+1] - p[c+1], bz = p[d+2] - p[c+2]
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
        const v = (this.inward ? -1 : 1) / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-27)
        out[i] = nx * v
        out[i+1] = ny * v
        out[i+2] = nz * v
      }
    }
  }
}

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(x, lo))
export function ease(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const bell = (v: number) => Math.exp(-v * v)
