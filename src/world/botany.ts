import { Color, Group, Vector3 as V } from 'three'
import { random } from './terrain'
import { bromeliad, orchid, trailer } from './botany/epiphytes'
import { fern } from './botany/fern'
import { petioles } from './botany/pressure'
import { arc, GOLDEN, Plot, shadeCanopy, Shoot, tint, ZERO } from './botany/mesh'
import { foliageMaterial, Print } from './botany/surface'

export type PlantKind = 'fern' | 'maidenhair' | 'heart' | 'calathea'
  | 'bromeliad' | 'flower' | 'trailer' | 'crown'

function broadleaf(s: Shoot, zebra: boolean) {
  const count = s.int(4,5) + s.detail
  const shade = zebra ? tint(0x2d7642,0x4c8839,s.rng()) : tint(0x125637,0x50852c,s.rng())
  const stipe = new Color(zebra ? 0x733c24 : 0x42552a)
  for (let i=0; i<count; i++) {
    const first = s.plot.count
    const youth = i/(count-1)
    const yaw = i * GOLDEN + s.random(-.28,.28)
    const length = i===1 ? 1 : s.random(.78,.97)
    const petiole = length * s.random(.28,.39) * (1+.27*youth)
    const pitch = .87 + s.random(-.11,.16) + .54*youth
    const stalk = arc(ZERO,petiole,yaw,1.17 + .53*youth,pitch,s.random(-.13,.14))
    const color = shade.clone().multiplyScalar(s.random(.61,1.02) + .30*youth)
    if(i===count-1) color.lerp(new Color(0x9bae3d),s.random(.06,.37))
    s.stem(stalk,.014,.006,stipe,color,5,4)
    s.blade({
      tile:zebra ? Print.Calathea : Print.Heart, base:stalk(1), length:length-petiole,
      radius:zebra ? s.random(.218,.29) : s.random(.32,.43),
      yaw:yaw+s.random(-.21,.21),
      rise:s.random(.16,.54) + .74*youth + (zebra ? .28 : 0),
      fall:s.random(-1.61,-1.26) + (zebra ? .48 : 0) + 1.53 * youth**1.82,
      color, roll:s.random(-.56,.56),
    })
    s.frond(first)
  }
}

function crown(s: Shoot) {
  const shade = tint(0x245d2c, 0x829c2d, s.rng())
  const path = arc(ZERO,.84,0,s.random(.33,1.01),s.random(-.53,.04),s.random(-.12,.12))
  const count = 7+s.detail
  const twig = s.stem(path,.017,.003,new Color(0x4c351a),new Color(0x787129),9,5)
  for (let i=0; i<count; i++) {
    const t = i === count-1 ? 1 : (i+s.random(.22,.68))/count
    const yaw = (i%2===0 ? -1 : 1) * (1-t*.58) * s.random(1.11,2.1)
    const len = s.random(.24,.42) * (1-.52*t**3)
    const base = arc(twig(t), len*.16, yaw,.39,.18)
    s.stem(base,.004,.002,new Color(0x654519),shade,2,3)
    const color = shade.clone().multiplyScalar(s.random(.58,1.05)+t*.29)
    s.blade({
      base:base(1), length:len, radius:s.random(.17,.28), yaw,
      tile:Print.Ovate, rise:s.random(-.2,.96),fall:s.random(-1.26,-.32),
      color, roll:s.random(-.76,.66), rows:6+s.detail,cols:4,
    })
  }
}

/**
 * Positions are in case coordinates. Size is the longest frond, shoot or hanging
 * tendril. The default growing axis is +Y, with the leading leaf towards +Z.
 * Tilt tips it towards +Z before yaw about +Y. Angles are in radians.
 */
export function createBotany(seed: number) {
  const rng = random(seed)
  const plots = new Map<number, Plot>()
  const flex = petioles()
  const { surface, update, impact, roots } = foliageMaterial()
  let count=0
  let sample: ReturnType<typeof shadeCanopy> | undefined
  /** Smoothed leaf area in case coordinates. Zero in open space, >1 in dense foliage. */
  const cover = (x:number, y:number, z:number) => sample?.(x,y,z) ?? 0
  function plant(kind: PlantKind, x:number, y:number, z:number, size:number, yaw=0, tilt=0) {
    const key = Math.floor((x+6)/3) + (y>3.7 ? 4 : 0) + (z>0 ? 8 : 0)
    let plot = plots.get(key)
    if (!plot) {
      plot = new Plot()
      plots.set(key,plot)
    }
    const s = new Shoot(plot,new V(x,y,z),size,yaw,tilt,Math.floor(rng()*0x100000000),++count)
    switch(kind) {
      case 'maidenhair': return fern(s,true)
      case 'fern': return fern(s,false)
      case 'heart': return broadleaf(s,false)
      case 'calathea': return broadleaf(s,true)
      case 'bromeliad': return bromeliad(s)
      case 'flower': return orchid(s)
      case 'trailer': return trailer(s)
      case 'crown': return crown(s)
    }
  }
  function build() {
    roots(count)
    const group = new Group()
    group.name = 'Cloud forest understory'
    if (plots.size) sample = shadeCanopy(plots)
    for (const plot of plots.values()) {
      const mesh = plot.build(surface)
      flex.register(mesh.geometry,plot.fronds)
      group.add(mesh)
    }
    plots.clear()
    return group
  }
  return { plant, build, update, cover, impact, bend:flex.bend }
}
