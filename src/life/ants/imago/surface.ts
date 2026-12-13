import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { clamp, mix, random } from '../../../world/terrain'
import { pigment, TAU, v3 } from './anatomy'

export type Coat = [pigment:number, exposure?:number]
export type Shape = (angle:number,t:number,row:number)=>Vector3
type Shell = {
  bone:number
  sample:(angle:number,t:number,p:Vector3,n:Vector3)=>void
}

export function profile(stations:number[][], t:number, col:number) {
  const x = t * (stations.length-1)
  const i = Math.max(0,Math.min(stations.length-2,Math.floor(x))), f = x-i
  const p = stations[Math.max(0,i-1)][col], a = stations[i][col]
  const b = stations[i+1][col], c = stations[Math.min(stations.length-1,i+2)][col]
  // Shape-preserving cubics keep even very narrow overlapping edges intact.
  const left = (b-a)*(a-p)>0 ? 2*(b-a)*(a-p)/(b-p) : 0
  const right = (c-b)*(b-a)>0 ? 2*(c-b)*(b-a)/(c-a) : 0
  return mix(a,b,f*f*(3-2*f)) + f*(1-f)*mix(left,-right,f)
}

/** A continuous parametrisation, with a duplicated UV meridian underneath.
 * All geometry for an adult goes into a single draw. */
export class Surface {
  private readonly pos: number[] = []
  private readonly normals: number[] = []
  private readonly uv: number[] = []
  private readonly tissue: number[] = []
  private readonly faces: number[] = []
  readonly detail:number
  readonly roll:()=>number

  constructor(detail:number, seed:number) {
    this.detail = detail
    this.roll = random(seed)
  }

  pick(far:number,near:number,close:number,portrait:number) {
    return this.detail===0 ? far : this.detail===1 ? near : this.detail===2 ? close : portrait
  }

  shell(bone:number, kind:number, count:number, bands:number, shape:Shape,
    coat:(a:number,t:number,j:number)=>Coat=()=>[1], flipped=false):Shell {
    const start=this.pos.length/3, stride=count+1, winding=flipped?-1:1
    for(let j=0;j<=bands;j++) {
      const t=j/bands
      for(let i=0;i<=count;i++) {
        const a=(i/count-.5)*TAU
        const p=shape(a,t,j)
        const [hue,exposure=1]=coat(a,t,j)
        this.pos.push(p.x,p.y,p.z)
        this.uv.push(i/count,t)
        this.tissue.push(bone,kind,hue,exposure)
        if(i===count||j===bands)continue
        const k=start+i+j*stride
        if(flipped)this.faces.push(k,k+1,k+stride,k+stride,k+1,k+stride+1)
        else this.faces.push(k,k+stride,k+1,k+1,k+stride,k+stride+1)
      }
    }
    const a=v3(),b=v3(),q=v3()
    for(let j=0;j<=bands;j++) {
      for(let i=0;i<=count;i++) {
        const x=i===count?0:i
        const offset=start+j*stride+x
        const f=offset+(j<bands?stride:0),r=offset-(j>0?stride:0)
        const u=offset+1,v=offset+(x===0?count-1:-1)
        a.fromArray(this.pos,3*f).sub(q.fromArray(this.pos,3*r))
        b.fromArray(this.pos,3*u).sub(q.fromArray(this.pos,3*v))
        const n=a.cross(b).normalize().multiplyScalar(winding)
        this.normals.push(n.x,n.y,n.z)
      }
    }
    const sample=(angle:number,t:number,p:Vector3,n:Vector3)=>{
      const x=(((angle/TAU+.5)%1+1)%1)*count,y=clamp(t,0,.999999)*bands
      const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j
      const k=start+i+j*stride
      const first=u+v<1?k:k+stride+1
      const w=Math.abs(1-u-v)
      const left=u+v<1?u:1-v
      const top=u+v<1?v:1-u
      p.fromArray(this.pos,3*first).multiplyScalar(w)
        .addScaledVector(q.fromArray(this.pos,3*(k+1)),left)
        .addScaledVector(q.fromArray(this.pos,3*(k+stride)),top)
      n.fromArray(this.normals,3*first).multiplyScalar(w)
        .addScaledVector(q.fromArray(this.normals,3*(k+1)),left)
        .addScaledVector(q.fromArray(this.normals,3*(k+stride)),top).normalize()
    }
    return {bone,sample}
  }

  /** Warped ellipse along a chosen normal. The footprint can be flattened
   * to form an inset wing scar, or raised to form the compound eye. */
  dome(bone:number, kind:number, centre:Vector3, normal:Vector3, long:Vector3,
    width:number, height:number, count:number, rings:number[][], irregularity=0) {
    const n=normal.clone().normalize(), y=n.clone().cross(long).normalize()
    const x=y.clone().cross(n).normalize()
    return this.shell(bone,kind,count,rings.length-1,(a,_t,j)=>{
      const [radius,h] = rings[j]
      const r=radius*(1+irregularity*(Math.sin(a*3+1.35)+.5*Math.sin(a*5-.12)))
      return centre.clone().addScaledVector(x,width*r*Math.sin(a))
        .addScaledVector(y,height*r*Math.cos(a)).addScaledVector(n,h+
          height*irregularity*r*(Math.sin(4*a-.39)+.56*Math.cos(a*7)))
    },(_a,_t,j)=>[rings[j][2],rings[j][3]??1],true)
  }

  spur(bone:number, kind:number, a:Vector3, b:Vector3, width:number, colour:number) {
    const axis=b.clone().sub(a).normalize()
    const x=axis.clone().cross(Math.abs(axis.y)>.9?v3(0,0,1):v3(0,1,0)).normalize()
    const y=axis.clone().cross(x)
    return this.shell(bone,kind,this.pick(3,4,6,9),this.pick(1,2,3,5),(p,t)=>{
      const r=width*(1.001-t**1.4)
      return a.clone().lerp(b,t).addScaledVector(x,Math.sin(p)*r)
        .addScaledVector(y,Math.cos(p)*r*.78).addScaledVector(y,t*(1-t)*width)
    },(_p,t)=>[colour*(1-.38*t),.77+.23*t])
  }

  /** Stiff, tapered sensory bristles and finer appressed pubescence.
   * Each hair grows from a point on an actual triangle, even on a flexing
   * appendage. Its bulb starts slightly beneath the chitin. */
  hairs(shell:Shell, count:number, length:number, thickness:number,
    sweep:number, low=.12, high=.88, limit=Math.PI) {
    if(this.detail<2)return
    if(this.detail===2)count=Math.floor(count*.168)
    const p=v3(),n=v3(),d=v3(),x=v3(),y=v3(),q=v3(),tip=v3(),base=v3()
    const rng=this.roll
    for(let i=0;i<count;i++) {
      shell.sample((rng()*2-1)*limit,mix(low,high,rng()),p,n)
      if(n.lengthSq()<.8)continue
      const fine=rng()<.57&&this.detail===3
      const l=length*(.52+rng()*.83)*(fine?.57:.97)
      const r=thickness*(.49+.331*rng())*(fine?.42:1)
      d.set((rng()-.5)*.49,(rng()-.5)*.33,sweep*(fine?1.42:.72))
      d.addScaledVector(n,-n.dot(d)).addScaledVector(n,fine?.39:1).setLength(l)
      tip.copy(p).add(d)
      base.copy(p).addScaledVector(n,-r*.92)
      x.crossVectors(d,n)
      if(x.lengthSq()<1e-10)x.crossVectors(d,q.set(1,0,0))
      x.normalize()
      y.crossVectors(d,x).normalize()
      const start=this.pos.length/3
      const brightness=.53+.67*rng()
      const rows=fine||this.detail===2?1:2
      for(let j=0;j<rows;j++){
        for(let k=0;k<3;k++) {
          q.copy(x).multiplyScalar(Math.cos(k*TAU/3)).addScaledVector(y,Math.sin(k*TAU/3))
          const rr=r*(j===0?1:.64)
          const k0=start+3*j+k, k1=start+3*j+(k+1)%3
          const t=j*.547, arch=j*.112*l
          this.pos.push(base.x+d.x*t+n.x*arch+q.x*rr,
            base.y+d.y*t+n.y*arch+q.y*rr,base.z+d.z*t+n.z*arch+q.z*rr)
          this.normals.push(q.x,q.y,q.z)
          this.uv.push(k*.5,t)
          this.tissue.push(shell.bone,pigment.hair,brightness,j===0?.37:.89)
          if(j+1===rows)this.faces.push(k0,k1,start+rows*3)
          else this.faces.push(k0,k1,k0+3,k0+3,k1,k1+3)
        }
      }
      this.pos.push(tip.x,tip.y,tip.z)
      this.normals.push(n.x,n.y,n.z)
      this.uv.push(.5,1)
      this.tissue.push(shell.bone,pigment.hair,brightness,1)
    }
  }

  build() {
    const geo=new BufferGeometry()
    geo.setIndex(this.faces)
    geo.setAttribute('position',new Float32BufferAttribute(this.pos,3))
    geo.setAttribute('normal',new Float32BufferAttribute(this.normals,3))
    geo.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    geo.setAttribute('tissue',new Float32BufferAttribute(this.tissue,4))
    return geo
  }
}
