import { Color, Vector3 as V } from 'three'
import { clamp } from '../terrain'
import { arc, GOLDEN, ray, Shoot, side, tint, UP, ZERO } from './mesh'
import { Print } from './surface'

const { PI, sin, cos } = Math

/** Imbricated leaf sheaths around a deep central rain cup. */
export function bromeliad(s: Shoot) {
  const count = s.int(11,14) + s.detail*2
  const shade = tint(0x1b5b39, 0x64792a, s.rng())
  const blush = tint(0xc34118, 0xa9181d, s.rng())
  const red = s.random(.58,.88)
  for (let i=0; i<count; i++) {
    const first = s.plot.count
    const age = i/(count-1)
    const length = i===2 ? 1 : s.random(.80,.98) * (1 - .61 * age**2.25)
    const yaw = GOLDEN*i + s.random(-.24,.24)
    const rise = .88 + age*.56 + s.random(-.23,.15)
    const base = shade.clone().multiplyScalar(.71+.56*age)
    const warm = base.clone().lerp(blush,clamp((age-red+.17)*4))
    const tip = base.clone().lerp(blush,clamp((age-red)*5))
    const offset = ray(yaw).multiplyScalar(.035 * (1-age))
    s.blade({
      base:offset, tile:Print.Strap, color:warm, tip, length, yaw, rise,
      fall:s.random(-1.65,-1.23) + 2.31*age**1.32,
      radius:s.random(.065,.098)+.051*age, roll:s.random(-.19,.19),
      skew:s.random(-.042,.042), fold:s.random(.42,.75), curvature:.14,
      rows:8+s.detail*2, cols:4,
    })
    s.frond(first)
  }
}

/** A resupinate orchid flower: three sepals, paired petals, a folded lip and column. */
function bloom(s: Shoot, origin: V, direction: V, radius: number, red: Color) {
  const roll = s.random(-.37,.37)
  const y = UP.clone().addScaledVector(direction,-direction.y).normalize()
    .applyAxisAngle(direction,roll)
  const x = new V().crossVectors(y,direction).normalize()
  const petal = new V(), side = new V(), p = new V()
  const palette = new Color()
  for (let j = 0; j < 6; j++) {
    const lip = j===5
    const rear = j < 3
    const a = (rear ? j*2*PI/3 : lip ? PI : (j===3 ? 1 : -1)*1.17) + s.random(-.088,.088)
    petal.copy(y).multiplyScalar(cos(a)).addScaledVector(x,sin(a))
    side.crossVectors(direction,petal)
    const l = radius * (rear ? 1 : lip ? .77 : .89) * s.random(.87,1.08)
    const w = l * (rear ? .283 : lip ? .594 : .471)
    const shade = red.clone().multiplyScalar(s.random(.76,1.1) * (rear ? .76 : 1))
    const center = new Color(lip ? 0xffcd48 : 0xff8327)
    const curl = s.random(.17,.34)
    const rows = 12+s.detail*2
    const cols = lip ? 26 : rear ? 8 : 14
    s.print(Print.Petal,.87,0)
    for (let n=0; n<=rows*2; n++) {
      const t = .5-.5*cos(n*PI/(2*rows))
      const fw = lip ? .089 + .85*t**1.32 + .22*sin(PI*t*2)**2 : Math.max(.014, sin(PI*t**1.04)**(rear ? .75 : .46))
      for (let i=0; i<=cols; i+=(n%2===0 ? 1 : cols)) {
        const u = i/cols*2-1
        const rib = sin(t*19+u*5+a)*.012 + cos(t*27-u*4-a*3)*.008
        const frill = .047*cos(u*9) + .014*sin(u*26+a) - .014*cos(u*31)
        const reach = lip ? t*(.98-.19*u*u + frill*t*t)
          : t - .106*u*u*fw + rib*u*u*fw
        const bowl = sin(t*PI)*curl
        // The lower lip cups the pollen column and folds back at its margin.
        // Set the three sepals behind the fleshy, ruffled lateral petals.
        const height = lip ? 1.18*t - .66*t**2 + (.236*u*u+.037*cos(u*11)+frill*t**4)*fw
          : rear ? .36*bowl - .17*t + (rib+.092*u*u+.035*sin(4*u+2*t))*fw
          : bowl + (.145*u*u-.059*sin(5*u+t*4)+rib*(1+u*u)) * fw + .16*t
        const change = lip ? .81*t**2 + .76*u*u+.15*sin(11*u)*t : 1.97*t
        palette.lerpColors(center,shade,clamp(change))
        if(lip){
          const fleck=sin(u*24.7+3*sin(6*t))*.53+.47*sin(t*47+cos(u*33)+.41*sin(u*85))
          palette.multiplyScalar(1-.73*clamp((fleck-.49)*3.1)*sin(PI*t)**2)
        }
        if(t>.79)palette.lerp(center,.26*((t-.79)/.21)**3)
        p.copy(origin).addScaledVector(petal,l*reach)
          .addScaledVector(side,w*fw*(lip ? sin(u*1.44) : u*(1.+rib))).addScaledVector(direction,l*height)
        s.vert(p,palette, .51+.55*t, clamp(fw*u*.5+.5)*2-1, t, w*fw*u, l*t,
          Math.min(l*t,l*(1-t),w*fw*(1-Math.abs(u))))
      }
      if(n>0 && n%2===0) s.rim(s.plot.count-(cols+2)*2,cols)
    }
  }
  const column = (t: number) => origin.clone().addScaledVector(direction,radius*.40*t)
    .addScaledVector(y,radius*(.40*t-.45*t*t))
  s.stem(column,.047*radius,.109*radius,new Color(0xae2817),new Color(0xffebad),15,16,
    t=>Math.max(.02,Math.sqrt(Math.max(0,1-t**7))))
  for (const sign of [-1,1]) {
    const point = column(.797).addScaledVector(x,sign*.046*radius)
    s.stem(t=>point.clone().addScaledVector(direction,radius*t*.138)
      .addScaledVector(y,-radius*t*.048),radius*.026,radius*.047,
      new Color(0xff9511),new Color(0xffd564),12,11,t=>Math.max(.017,sin(PI*t**1.54)**.56))
  }
}

export function orchid(s: Shoot) {
  const green = tint(0x205832,0x54812f,s.rng())
  const leaves = 5+s.detail
  for (let i=0; i<leaves; i++) {
    const first = s.plot.count
    const d = i/(leaves-1)
    s.blade({
      base:ZERO, tile:Print.Ovate, color:green.clone().multiplyScalar(.67+.56*d),
      length:s.random(.44,.60), radius:s.random(.094,.151),
      yaw:GOLDEN*i+s.random(-.29,.29), rise:.86+.53*d,
      fall:s.random(-.87,-.48)+1.2*d, fold:.48, curvature:.23,
      roll:s.random(-.27,.27), rows:7+s.detail,cols:4,
    })
    s.frond(first)
  }
  const stem = arc(ZERO,.965,s.random(-1.06,1.06),1.69,s.random(.42,.95),s.random(-.14,.14))
  const stalk = s.stem(stem,.0105,.0044,new Color(0x486026),new Color(0xaf6427),10,5)
  const red = tint(0xdd1619,0xff5609,s.rng())
  const count = s.int(2,3)
  for (let i=0; i<count; i++) {
    // The lower flowers clear the leaf sheaths. Pedicels shorten towards the buds.
    const fraction = i/(count-1)
    const t = .612 + fraction * (count === 2 ? .17 : .25)
    const origin = stalk(t)
    const yaw = (i%2===0 ? -1 : 1) * s.random(.23,1.02)
    const branch = arc(origin,s.random(.128,.173)*(1-.32*fraction),yaw,.72,-.16)
    s.stem(branch,.006,.003,new Color(0x696333),new Color(0xc7662f),4,4)
    const point = ray(yaw*.68,s.random(-.26,.28))
    bloom(s,branch(1),point,s.random(.117,.153)*(1-.13*i),red)
  }
  for (let i=0; i<3; i++) {
    const yaw = (i%2===0 ? -1 : 1) * s.random(.87,1.48)
    const l = .093 - .019*i
    const bud = arc(stalk(.898+i*.051),l+.041,yaw,.86,-.2)
    const r = .017-i*.0034
    s.stem(bud,r,r,new Color(0x87963f),red,19,12,
      t=>.31*(1-t) + 1.03*sin(PI*t**1.83)**.655)
  }
}

export function trailer(s: Shoot) {
  const phase = s.random(0,PI*2)
  const sway = s.random(.74, 1.39)
  const path = (t:number) => new V(
    .039*(sin(t*12*sway+phase)-sin(phase)) + .014*sin(t*21),
    -.91*t, .038*sin(t*4.1)+.023*sin(t*13.4) + .043*t,
  )
  const count = Math.max(4,Math.min(27,Math.round(s.size * s.random(7.6,11.3))))
  const r = clamp(.008/s.size,.002,.013)
  const vine = s.stem(path,r,r*.44,new Color(0x614123),new Color(0x77963b),count+2,4)
  const color = tint(0x225d34,0x78a637,s.rng())
  const baseLen = clamp(.17/s.size,.048,.24)
  for (let i=0; i<count; i++) {
    const t = (i + s.random(.18,.84))/count
    const sign = i%2===0 ? 1 : -1
    const yaw = sign * s.random(.53,1.75)
    const len = baseLen * s.random(.86,1.29)*(1-.53*t**3)
    const peduncle = arc(vine(t),len*.51,yaw,s.random(.16,1.15),s.random(-1.0,0))
    s.stem(peduncle, .026*len,.014*len,new Color(0x68822d),color,2,3)
    s.blade({
      base:peduncle(1), length:len, yaw:yaw*s.random(.34,.83), tile:Print.Heart,
      color:color.clone().multiplyScalar(s.random(.63,1.27)), radius:s.random(.34,.51),
      rise:s.random(-1.05,-.21), fall:s.random(-1.83,-1.19),
      roll:sign * s.random(-.23,.44), rows:s.root.z < -1.78 ? 5 : 6, cols:s.root.z < .0 ? 4 : 6,
    })
    if (s.rng()>.78) {
      // Wiry adventitious roots follow gravity past the leaf stalk.
      const initial = vine(t)
      const length = s.random(.12,.40)*(1-t)
      const axis = side(yaw)
      const root = (u:number) => initial.clone().addScaledVector(axis,.013*sin(u*9) + .018*u)
        .addScaledVector(UP,-length*u).addScaledVector(ray(yaw),.015*sin(u*4))
      s.stem(root,r*.42,.0004,new Color(0x86552c),new Color(0xbfa56c),8,3)
    }
  }
}
