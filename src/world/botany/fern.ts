import { Color, Vector3 as V } from 'three'
import { arc, GOLDEN, ray, Shoot, side, tint, UP, ZERO } from './mesh'
import { Print } from './surface'

const { PI, sin, cos, pow } = Math

/**
 * A single pinna is a folded, recurved blade. The proximal lobe on the leading
 * edge is broader than its opposite, as on a sword fern.
 */
function pinna(s: Shoot, base: V, direction: V, normal: V, length: number, width: number,
               color: Color, sign: number, fine: boolean) {
  const x = new V().crossVectors(normal, direction).normalize()
  const droop = s.random(.09, .27)
  const curl = s.random(.22, .61) * sign
  const p = new V()
  s.print(Print.Pinna, 1.22, s.rng())
  const k = s.vert(base, color, .61, 0, 0, 0, 0)
  // Sample the material on a fixed grid, then let the outer edge turn
  // through a finer set of sections at the basal lobe and the tip.
  const folds = Array.from({length: fine ? 9 : 6}, () => s.random(.14, .30))
  const rows = fine ? 7 : s.root.z > -.4 ? 5 : 3
  for (let j = 0; j < rows; j++) {
    const t = (j + .51) / rows
    const w = (.67 + .389 * sin(t*PI)) * pow(1 - t*t, .822)
    for (let u = -1; u <= 1; u++) {
      const tip = (1-t)**5 * u*sign
      const along = t - .104 * tip
      const breadth = Math.min(1, w + tip*.28 + .059*sin(32*t+curl*13+2*u))
      const f = t * (folds.length / 3 - 1), i = (f|0)*3 + u + 1
      const fold = folds[i] + (folds[i+3]-folds[i])*(f%1)
      const dx = width * (breadth * u + curl * sin(t * PI))
      p.copy(base).addScaledVector(direction, along * length)
        .addScaledVector(x, dx)
        .addScaledVector(normal, length * (.115*sin(t*PI) - droop * t*t)
          - width * Math.abs(u) * fold * w)
      s.vert(p, color, .70 + .32 * t + u * .053, u*breadth, t, dx, t * length, (1-Math.abs(u))*width*w)
    }
    if (j === 0) s.plot.triangles.push(k,k+1,k+2,k,k+2,k+3)
    else s.bridge(s.plot.count - 6, 2)
  }
  p.copy(base).addScaledVector(direction, length).addScaledVector(normal, -droop * length)
  const m = s.vert(p, color, 1.17, 0, 1, 0, length)
  s.plot.triangles.push(m-3,m,m-2,m-2,m,m-1)
}

/** Thin, dark stipes carry pendant, fan-shaped pinnules with notched margins. */
function fan(s: Shoot, base: V, direction: V, normal: V, length: number, color: Color) {
  const x = new V().crossVectors(normal, direction).normalize()
  const spread = length * s.random(.62, .83)
  const p = new V()
  const detail = s.detail === 2 ? 9 : 7
  const skew = s.random(-.29,.29)
  const angle = s.random(-.19,.25)
  const curl = s.random(-.08,.24)
  const leaf = color.clone().multiplyScalar(s.random(.63,1.08))
  s.print(Print.Fan, 1.29, .24)
  const k = s.vert(base,leaf,.48,0,0,0,0)
  p.copy(base).addScaledVector(direction,.63*length).addScaledVector(normal,curl*length)
    .addScaledVector(x,skew*length*.37)
  s.vert(p,leaf,.89,0,.63,0,.63*length,spread*.56)
  for (let i=0; i<=detail; i++) {
    const a = i * 2 / detail - 1
    const u = sin(a*1.35)
    const t = 1 - .51 * a*a - ((i % 2) === 0 ? s.random(.036,.16) : 0)
    p.copy(base).addScaledVector(direction, length*t)
      .addScaledVector(x, spread*u + length*skew*t)
      .addScaledVector(normal, length*(angle*u - .11*u*u - .061*sin(i*1.72)))
    const m = s.vert(p,leaf,1.08 + u*.089,u,t,spread*u,length*t)
    if (i===0) s.plot.triangles.push(k,m,k+1)
    else s.plot.triangles.push(k+1,m-1,m)
    if (i===detail) s.plot.triangles.push(k,k+1,m)
  }
}

function adiantum(s: Shoot, origin: V, outward: V, tangent: V, normal: V,
                  span: number, length: number, green: Color) {
  const axis = outward.clone().lerp(tangent, .20).normalize()
  const x = new V().crossVectors(normal, axis).normalize()
  const curve = s.random(.10,.24)
  const path = (u: number) => origin.clone().addScaledVector(axis,span*u)
    .addScaledVector(normal,span*(curve*u - .34*u*u))
    .addScaledVector(tangent, span * .15 * u*u)
  const rachis = s.stem(path, .0025, .0008, new Color(0x3f261c), new Color(0x795b27), 3, 3)
  const n = Math.max(2, Math.round(2 + 14 * span / length))
  for (let i = 0; i < n; i++) {
    const u = .14 + .79*i/n
    const base = rachis(u)
    const side = i%2 === 0 ? -1 : 1
    const direction = x.clone().multiplyScalar(side).lerp(axis, .32 + .39*u).normalize()
    const size = length * s.random(.061, .080) * (1 - .29 * u*u)
    fan(s, base, direction, normal, size, green)
  }
  fan(s,rachis(.95),axis,normal,.054*length,green)
}

function fiddlehead(s: Shoot, green: Color) {
  const yaw = s.random(-PI,PI)
  const dir = ray(yaw), lateral=side(yaw)
  const length = s.random(.43, .69)
  const split=.217, span=14.32
  const path = (t: number) => {
    if(t<split){
      const u=t/split
      return new V(0,u*length,0).addScaledVector(dir,.031*sin(6.283*u)*(1-u*u))
    }
    const a=span*(t-split)/(1-split)
    const r=.083-.00514*a+.0016*sin(a*2.675)
    return new V(0,length+sin(a)*r,0)
      .addScaledVector(dir,.083-cos(a)*r)
      .addScaledVector(lateral,.0036*sin(.857*a))
  }
  const tau=(t:number)=>Math.max(0,span*(t-split)/(1-split))
  const profile=(t:number)=>(1+.064*sin(t*53)+.036*sin(t*122))*
    (1-.985*Math.max(0,(t-.987)/.013)**2)
  const shaft = tint(0x5b661f,0x85482a,s.random(.09,.34))
  const coil = s.stem(path,.0105,.0054,shaft,green,148,9,profile)
  // Two ranks of folded, immature pinnae follow the inside of the
  // circinate rachis. Only the lowest pairs have begun to spread.
  const bud = green.clone().lerp(new Color(0x759845),.66)
  const lime = green.clone().lerp(new Color(0xd0da78),.46)
  const out=new V()
  for(let i=0;i<58;i++){
    const u=i/58,sign=i%2===0?-1:1
    const t=.194+.752*(1-Math.sqrt(1-u))*.451+.407*u
    const a=tau(t), d=.0098-.0042*t
    const p=coil(t),tip=coil(t+.003).sub(p).normalize()
    out.copy(dir).multiplyScalar(cos(a)).addScaledVector(UP,-sin(a))
    const h=(.016+.044*Math.exp(-u*16))*s.random(.81,1.19)*(1-.4*u)
    const start=p.clone().addScaledVector(lateral,d*.37*sign)
    const force=s.random(.83,1.12)
    const fin=(v:number)=>start.clone()
      .addScaledVector(lateral,sign*h*(sin(v*1.83)+v*.163))
      .addScaledVector(tip,h*(v*.8-.253*v*v))
      .addScaledVector(out,h*force*(v-.947*v**3))
    const width=d*s.random(.595,.956)
    s.print(Print.Pinna,1.22,.485)
    const base=s.plot.count,rib=new V(),span=new V(),normal=new V()
    const shade=bud.clone().lerp(lime,s.rng()*.27)
    for(let j=0;j<=9;j++){
      const v=j/9
      const w=width*(.026+.856*pow(sin(v*PI),.64)+.139*sin(v*6.28))
      const q=fin(v)
      rib.subVectors(fin(v+.019),fin(v-.019)).normalize()
      span.crossVectors(rib,out).normalize()
      normal.crossVectors(span,rib)
      const pigment=shade.clone().lerp(lime,.012+.77*v*v)
      for(let k=0;k<=8;k++){
        const side=k*.25-1,mag=Math.abs(side)
        const r=side*(1.17+.59*u+.26*sin(v*5.61+u))
        const x=sin(r)*w*.71
        const y=w*(.992-cos(r)+.042*sin(27*v+side))*.727
        const pos=q.clone().addScaledVector(span,x)
          .addScaledVector(normal,y).addScaledVector(rib,mag*w*(-.176+.077*sin(16*v)))
        s.vert(pos,pigment,.64+.73*mag+.17*v,side,v,x,h*v)
      }
      if(j)s.bridge(base+(j-1)*9,8)
    }
  }
  // Wisps of ramenta along the outer curve catch the backlight.
  const papery=new Color(0xc4934e)
  const n=s.root.z<-.6?57:254
  for(let i=0;i<n;i++){
    const t=.069+.85*s.rng()**1.51,a=tau(t)
    const p=coil(t)
    const tilt=s.random(-2.16,2.16)
    out.copy(dir).multiplyScalar(-cos(a)).addScaledVector(UP,sin(a))
      .multiplyScalar(cos(tilt)).addScaledVector(lateral,sin(tilt))
    const base=p.addScaledVector(out,.0083-.0042*t)
    const h=s.random(.004,.013)*(1-.427*t)
    const tip=coil(t+.002).sub(coil(t)).normalize()
    const stalk=(v:number)=>base.clone().addScaledVector(out,h*v)
      .addScaledVector(tip,h*(.78*v*v-.22*v))
    s.stem(stalk,s.random(.0004,.00113),.000073,papery,lime,3,3)
  }
}

export function fern(s: Shoot, maiden: boolean) {
  const count = s.int(3,4) + (s.detail === 2 ? 1 : 0) + (maiden ? 0 : 1)
  const hue = s.rng()
  const shade = maiden ? tint(0x288344,0x71a439,hue) : tint(0x2b753b,0x80a431,hue)
  const stipe = new Color(maiden ? 0x452a17 : 0x7e9434)
  for (let j = 0; j < count; j++) {
    const first = s.plot.count
    const youth = j/(count-1)
    const color = shade.clone().multiplyScalar(s.random(.51, .93) + .34*youth)
    if (j === count - 1) color.lerp(new Color(0xacc649),s.random(.09,.50))
    const yaw = j * GOLDEN + s.random(-.34,.34)
    const length = (j===1 ? 1 : s.random(.81, .99)) * (1 - .37*youth**4)
    const rise = s.random(.92,1.27) + .42*youth
    const bend = s.random(-1.24,-.63) + 1.48*youth**2
    const skew = s.random(-.095,.095)
    const fall = s.inclination(ZERO,length,yaw,rise,bend,skew)
    const arch = arc(ZERO,length,yaw,rise,fall,skew)
    const stalk = maiden ? .0036 : .0065
    const pairs = maiden ? 3 + s.detail : s.int(8,11) + 4*s.detail
    const rachis = s.stem(arch,stalk,.0009,stipe,color,maiden ? 7 : pairs,3)
    const x = side(yaw)
    const twist = s.random(-.58,.58)
    const roll = s.random(-.72,.72)
    const spacing = s.random(.86,1.19)
    const offset = maiden ? .33 : .16
    for (let i=0; i<2*pairs; i++) {
      const f = (i + s.random(0,.43)) / (2*pairs)
      const t = offset + f*(.994-offset)
      const sign = i%2 === 0 ? 1 : -1
      const angle = rise + t * (fall-rise)
      const mid = rachis(t)
      const tangent = ray(yaw,angle)
      const lateral = x.clone().applyAxisAngle(tangent,roll + twist*t + .11*sin(13*t))
      const normal = new V().crossVectors(tangent,lateral)
      lateral.multiplyScalar(sign)
      const spread = (.50 + .61*pow(sin(PI * (f + .015)),.52)) * pow(1-f,.53)
      const blade = color.clone().multiplyScalar(s.random(.83,1.08) + .21*f)
      if (maiden) {
        adiantum(s,mid,lateral,tangent,normal,length*(.024+.24*spread),length,blade)
      } else {
        const dir = lateral.lerp(tangent, .17 + .48*f + s.random(-.09,.09))
          .addScaledVector(normal,s.random(.023,.22)).normalize()
        const len = length * (.019 + .153*spread*spacing) * s.random(.85,1.10)
        const width = length * (.39/pairs) * (1 - f*f*.72) * s.random(.87,1.12)
        pinna(s,mid,dir,normal,len,width,blade,sign,s.detail===2 && f<.73)
      }
    }
    s.frond(first)
  }
  if (!maiden && s.detail > 0 && s.rng() < .28) fiddlehead(s,shade.clone().lerp(new Color(0xc5c641),.58))
}
