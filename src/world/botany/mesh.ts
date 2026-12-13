import {
  BufferGeometry, Color, Euler, Float32BufferAttribute, Mesh, MeshStandardMaterial, Quaternion, Vector3 as V,
} from 'three'
import { CEILING, clamp, floorY, random, smooth, X, Z } from '../terrain'
import { Print } from './surface'

const { abs, sin, cos, PI, pow } = Math
export const UP = new V(0, 1, 0)
export const ZERO = new V(0, 0, 0)
export const GOLDEN = PI * (3 - Math.sqrt(5))

/** Unit direction at azimuth from +Z, inclination above the horizon. */
export function ray(yaw: number, incline = 0) {
  return new V(sin(yaw) * cos(incline), sin(incline), cos(yaw) * cos(incline))
}
export function side(yaw: number) {
  return new V(cos(yaw), 0, -sin(yaw))
}
export function tint(a: number, b: number, t: number) {
  return new Color(a).lerp(new Color(b), t)
}

/** A midrib follows a genuine 3D arc of a given length. The leaf tips curl independently. */
export function arc(base: V, length: number, yaw: number, a: number, b: number, skew = 0) {
  const x = side(yaw), z = ray(yaw)
  const turn = b - a
  return (t: number) => {
    const th = a + t * turn
    const f = abs(turn) < .001 ? cos(a) * t : (sin(th) - sin(a)) / turn
    const h = abs(turn) < .001 ? sin(a) * t : (cos(a) - cos(th)) / turn
    return base.clone().addScaledVector(z, f * length).addScaledVector(UP, h * length)
      .addScaledVector(x, length * skew * sin(t * PI * .86))
  }
}

function inside(x: number, limit: number) {
  const d = abs(x) - (limit - .14)
  return d < 0 ? x : Math.sign(x) * (limit - .022 - .118 * Math.exp(-d / .118))
}

/** One indexed buffer per region, so that a macro shot can cull unseen plants. */
export class Plot {
  positions: number[] = []
  colors: number[] = []
  tex: number[] = []
  drip: number[] = []
  shoot: number[] = []
  triangles: number[] = []
  fronds: {root:V,first:number,end:number}[] = []
  get count() { return this.positions.length / 3 }

  build(material: MeshStandardMaterial) {
    const geo = new BufferGeometry()
    geo.setIndex(this.triangles)
    geo.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(this.tex, 2))
    geo.setAttribute('drip', new Float32BufferAttribute(this.drip, 4))
    geo.setAttribute('shoot', new Float32BufferAttribute(this.shoot, 4))
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    if (geo.boundingSphere) geo.boundingSphere.radius += .035
    const mesh = new Mesh(geo, material)
    mesh.name = 'Foliage'
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}

/**
 * Bake the local leaf-area density once. The soft contact shadow at the base of
 * a rosette and where two overlapping leaves meet survives even at dusk. Direct
 * illumination still uses the exhibit's shadow map.
 */
export function shadeCanopy(plots: Map<number, Plot>) {
  const width = 128, slice = width * 80
  let local = new Float32Array(slice * 64), blur = new Float32Array(local.length)
  for (const {positions:p, triangles:tri} of plots.values()) {
    for (let i=0; i<tri.length; i+=3) {
      const a = tri[i]*3, b = tri[i+1]*3, c = tri[i+2]*3
      const x = p[b]-p[a], y = p[b+1]-p[a+1], z = p[b+2]-p[a+2]
      const u = p[c]-p[a], v = p[c+1]-p[a+1], w = p[c+2]-p[a+2]
      const area = 50 * Math.sqrt((y*w-z*v)**2 + (z*u-x*w)**2 + (x*v-y*u)**2)
      const ix = Math.floor((p[a]+p[b]+p[c])*(10/3)+64)
      const iy = Math.floor((p[a+1]+p[b+1]+p[c+1])*(10/3)+5)
      const iz = Math.floor((p[a+2]+p[b+2]+p[c+2])*(10/3)+32)
      local[ix+iy*width+iz*slice] += area
    }
  }
  for (const step of [1,width,slice]) {
    for (let i=step; i<local.length-step; i++) {
      blur[i] = .25 * (local[i-step] + local[i+step]) + .5 * local[i]
    }
    const tmp = local
    local = blur
    blur = tmp
  }
  const sample = (px:number, py:number, pz:number) => {
    if (Math.abs(px)>6.2 || py<-.3 || py>6.9 || Math.abs(pz)>3.02) return 0
    const x=px*10+63.5, y=py*10+4.5, z=pz*10+31.5
    const ix=Math.floor(x), iy=Math.floor(y), iz=Math.floor(z)
    const dx=x-ix, dy=y-iy, dz=z-iz, k=ix+iy*width+iz*slice
    const a = local[k]*(1-dx) + local[k+1]*dx
    const b = local[k+width]*(1-dx) + local[k+width+1]*dx
    const c = local[k+slice]*(1-dx) + local[k+slice+1]*dx
    const d = local[k+slice+width]*(1-dx) + local[k+slice+width+1]*dx
    return (a*(1-dy)+b*dy)*(1-dz) + (c*(1-dy)+d*dy)*dz
  }
  for (const {positions:p, drip} of plots.values()) {
    for (let i=0, j=3; i<p.length; i+=3, j+=4) {
      const density = sample(p[i],p[i+1],p[i+2])
      drip[j] = 1 / (1 + 1.64*Math.max(0,density-.37))
    }
  }
  return sample
}

interface Blade {
  base: V
  length: number
  /** Half width as a fraction of length. */
  radius: number
  yaw: number
  rise: number
  fall: number
  color: Color
  tip?: Color
  tile: Print
  fold?: number
  roll?: number
  twist?: number
  curvature?: number
  skew?: number
  rows?: number
  cols?: number
}

/** Plants grow in local coordinates where the longest frond is one unit. */
export class Shoot {
  readonly rng: () => number
  readonly rotation: Quaternion
  readonly detail: number
  private readonly ground: boolean
  private readonly temp = new V()
  private tile = Print.Ovate
  private scattering = 1
  private damage = .3
  private dropX = 0
  private dropY = 0
  private flip = 1
  private shift = 0

  constructor(
    readonly plot: Plot, readonly root: V, readonly size: number,
    yaw: number, tilt: number, seed: number, private readonly plantID:number,
  ) {
    this.rng = random(seed)
    this.rotation = new Quaternion().setFromEuler(new Euler(tilt, yaw, 0, 'YXZ'))
    this.ground = root.y < floorY(root.x,root.z)+.105
    // At the cork wall most shoots are seen through several intervening layers.
    // Preserve the silhouette there but omit the finest pinnae and extra stems.
    this.detail = root.z < -1.78 ? (size > .81 ? 1 : 0)
      : size >= .94 || (size >= .66 && root.z > .65) ? 2 : size > .43 ? 1 : 0
  }
  random(a: number, b: number) {
    return a + this.rng() * (b - a)
  }
  int(a: number, b: number) {
    return Math.floor(this.random(a, b + 1))
  }
  /** Fronds growing over a bank unfurl against the deep layer of litter.
   * Relax the downward bend of the whole midrib, preserving its length
   * and keeping each pinna on the same station along the stem. */
  inclination(base:V,length:number,yaw:number,rise:number,fall:number,skew:number) {
    if(!this.ground || fall>.56)return fall
    const height=Math.min(this.size*.446,.318+.034*sin(3*yaw+this.root.x))
    const span=length*this.size, probe=new V()
    for(let i=0;i<5;i++){
      const axis=arc(base,length,yaw,rise,fall,skew)
      let correction=0
      for(const t of [1,.84,.68,.5]){
        probe.copy(axis(t)).multiplyScalar(this.size).applyQuaternion(this.rotation).add(this.root)
        const distance=Math.hypot(probe.x-this.root.x,probe.z-this.root.z)
        const headroom=height*smooth(.122,.49,distance/this.size)
        const gap=headroom+floorY(probe.x,probe.z)-probe.y
        correction=Math.max(correction,gap/(span*t*t))
      }
      if(correction<.002||fall>=.68)break
      fall=Math.min(.68,fall+Math.min(.54,correction*1.93))
    }
    return fall
  }
  /** Keep each petiole and all of its pinnae together when brushed aside. */
  frond(first:number) {
    if(this.root.x>2.6||this.root.y>3.1)return
    this.plot.fronds.push({root:this.root,first,end:this.plot.count})
  }
  print(tile: Print, scatter: number, damage: number) {
    this.tile = tile
    this.scattering = scatter
    // The sign marks a Calathea's burgundy underside.
    this.damage = tile === Print.Calathea ? -damage : damage
    this.dropX = this.rng()
    this.dropY = this.rng()
    this.flip = this.rng() > .5 ? 1 : -1
    this.shift = this.random(-.019, .019)
  }
  vert(p: V, c: Color, luma: number, u: number, v: number, dx: number, dy: number, margin = 0) {
    const a = this.plot
    const world = this.temp.copy(p).multiplyScalar(this.size).applyQuaternion(this.rotation).add(this.root)
    const n = a.count
    a.positions.push(inside(world.x, X), inside(world.y, CEILING), inside(world.z, Z))
    a.colors.push(c.r*luma, c.g*luma, c.b*luma)
    a.tex.push(((this.tile % 4) + .5 + this.flip * u * .474) / 4,
      ((this.tile >> 2) + .025 + v * .95 + this.shift * (.33 + Math.sin(v * PI) * .67)) / 2)
    a.drip.push(this.dropX + dx * this.size * this.flip * 1.65, this.dropY + dy * this.size * 1.65,
      margin * this.size, 1)
    a.shoot.push(p.lengthSq() * this.size, this.scattering, this.damage, this.plantID)
    return n
  }
  /** Connect consecutive rows along the midrib. */
  bridge(start: number, cols: number) {
    const tri = this.plot.triangles
    for (let i = 0; i < cols; i++) {
      const n = start + i, m = n + cols + 1
      tri.push(n, m, n + 1, n + 1, m, m + 1)
    }
  }

  /** Subdivide the outline more finely than the interior of a blade. */
  rim(start: number, cols: number) {
    const tri = this.plot.triangles
    const end = start + cols + 3, edge = start + cols + 1
    tri.push(start,edge,start+1, edge,end,end+1, edge,end+1,start+1)
    for (let i=1; i<cols-1; i++) {
      const a = start + i, b = end + i
      tri.push(a,b,a+1, a+1,b,b+1)
    }
    const a = start + cols, b = end + cols
    tri.push(a,a-1,edge+1, edge+1,a-1,b-1, edge+1,b-1,b)
  }

  stem(path: (t: number) => V, radius: number, end: number, base: Color, tip: Color,
       segments = 5, sides = 4, profile?: (t: number) => number) {
    this.print(Print.Cane, .12, .64)
    const first = this.plot.count
    const axis = new V(), dir = new V(), bitangent = new V(), p = new V(), c = new Color()
    const nodes: V[] = []
    let prev = path(0)
    for (let j = 0; j <= segments; j++) {
      const t = j / segments
      const center = j === 0 ? prev : path(t)
      const next = j === segments ? center : path((j + 1) / segments)
      dir.subVectors(next, prev).normalize()
      if (j === 0) {
        if (abs(dir.y) < .86) axis.set(0, 1, 0)
        else axis.set(1, 0, 0)
      }
      axis.addScaledVector(dir, -dir.dot(axis)).normalize()
      bitangent.crossVectors(dir, axis)
      const r = (radius * (1 - t) + end * t) * (profile ? profile(t) : 1)
      c.lerpColors(base, tip, t)
      for (let i = 0; i < sides; i++) {
        const a = i * 2 * PI / sides
        p.copy(center).addScaledVector(axis, cos(a) * r).addScaledVector(bitangent, sin(a) * r)
        this.vert(p, c, .76 + .24 * t, 2 * i / sides - 1, t, i * r, t)
        if (j > 0) {
          const s = first + (j - 1) * sides
          const a0 = s + i, a1 = s + (i + 1) % sides
          this.plot.triangles.push(a0, a1, a0 + sides, a1, a1 + sides, a0 + sides)
        }
      }
      prev = center
      nodes.push(center)
    }
    // A lateral attached at fractional t must meet the drawn stem, even halfway
    // between its rings on the outside of a tightly curved frond.
    return (t: number) => {
      const ft = clamp(t) * segments
      const k = Math.min(segments - 1, Math.floor(ft))
      return nodes[k].clone().lerp(nodes[k+1], ft-k)
    }
  }

  blade(spec: Blade) {
    const { base, length, radius, yaw, rise, tile, color, tip = color } = spec
    const heart = tile === Print.Heart
    const strap = tile === Print.Strap
    const zebra = tile === Print.Calathea
    const floral = tile === Print.Petal
    const fold = spec.fold ?? this.random(.14, .37)
    const twist = spec.twist ?? this.random(-.44, .44)
    const roll = spec.roll ?? this.random(-.38, .38)
    const curve = spec.curvature ?? this.random(.21, .46)
    const rows = spec.rows ?? 7 + 3 * this.detail
    const cols = spec.cols ?? (heart ? 6 : 4) + (this.detail === 2 ? 2 : 0)
    const phase = this.rng() * 2 * PI
    const wave = this.random(12, 31)
    const asymmetry = this.random(-.10, .10)
    const notch = this.rng() < .33 && !floral ? this.random(.08, .83) : -1
    const woundSide = this.rng() < .5 ? 1 : -1
    const awn = this.random(.7, 1.44)
    const ragged = this.random(.019,.084)
    const skew = spec.skew ?? this.random(-.073, .073)
    const fall = heart || strap || zebra ? this.inclination(base,length,yaw,rise,spec.fall,skew) : spec.fall
    const stem = arc(base, length, yaw, rise, fall, skew)
    const x = side(yaw)
    const p = new V(), along = new V(), across = new V(), normal = new V()
    const c = new Color()
    this.print(tile, floral ? .83 : strap ? .68 : 1, this.random(.20, .96))
    for (let j = 0; j <= rows * 2; j++) {
      const s = j / (rows * 2)
      const t = .45*s + .55*(.5 - .5*cos(s*PI))
      const mid = stem(t)
      const a = rise + (fall - rise) * t
      along.copy(ray(yaw, a))
      across.copy(x).applyAxisAngle(along, roll + t * twist)
      normal.crossVectors(along, across)
      let w: number
      if (heart) {
        w = (.79 + .50 * sin(t * PI)) * pow(1 - t, .71)
          * (1 - .52 * pow(t, 6) * awn)
      } else if (strap) {
        w = (.73 + .33 * sin(PI * (t + .07))) * (1 - .977 * pow(t, 5))
      } else if (floral) {
        w = pow(sin(PI * pow(t, 1.38)), .45)
      } else {
        w = pow(sin(PI * pow(t, .88)), zebra ? .57 : .76)
        w *= 1 - awn * (zebra ? .24 : .54) * pow(t, 5)
      }
      w = clamp(w, .013, 1)
      c.lerpColors(color, tip, t)
      const gain = .46 + .57 * Math.sqrt(t)
      const lobeFactor = heart ? (1 - t) ** 2.8 : 0
      for (let i = 0; i <= cols; i += (j%2 === 0 ? 1 : cols)) {
        const u = i/cols * 2 - 1
        const au = abs(u)
        const nick = u * woundSide > .9 ? clamp(1 - abs(t - notch) * 22) : 0
        const wobble = sin(phase + wave*t + 1.86*u)
        const edge = 1 + asymmetry * u + au * (wobble*ragged*.52 - nick*.19)
        const breadth = w * (u + (sin(u*PI*.5) - u) * lobeFactor) * edge
        const dx = radius * length * breadth
        const lobe = lobeFactor * (.16 * pow(au, 7) - .178 * sin(au*PI) - .075*au)
        const off = lobe + .085 * radius * sin(phase+t*PI) * u * w
        const rib = fold * au - curve * u * u
        const riseAtEdge = w * radius * (rib + wobble * ragged * au + .035*sin(8*t + u * PI))
        p.copy(mid).addScaledVector(across, dx)
          .addScaledVector(along, length * off)
          .addScaledVector(normal, length * riseAtEdge)
        const v = heart ? (t + lobe + .232) / 1.232 : t
        const margin = i === 0 || i === cols ? 1.095 : 1
        this.vert(p, c, gain * margin * (1 - nick*.21), clamp(breadth, -1, 1), v,
          dx, (t + off) * length, length * Math.min(t, 1-t, (1-au)*radius*w))
      }
      if (j > 0 && j%2 === 0) this.rim(this.plot.count - (cols+2) * 2, cols)
    }
  }
}
