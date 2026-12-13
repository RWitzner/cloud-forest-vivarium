import type { Habitat, Location } from '../world/habitat'
import { clamp, floorY, random, smooth } from '../world/terrain'
import type { Litter } from './cycles'
import { lengthOf, margin, veinAt } from './leaf'

const {sin,cos}=Math

export interface Drift {
  pitch:number, roll:number, phase:number, twist:number, weight:number, maturity:number,
  vx:number, vz:number, breezeX:number, breezeZ:number
  landing?:Location
  tilt?:{pitch:number,roll:number}
  supports?:Shell[]
}

export interface CrownLeaf extends Litter {
  site:Location
  stage:number
  growth:number
  motion:Drift
}

export function crownLeaves(habitat:Habitat,seed:number){
  const r=random(seed^0x93ce1)
  return habitat.leafTips.map((p,i):CrownLeaf=>{
    const f:CrownLeaf={
      site:p,id:-i-1,kind:'leaf',angle:p.angle,wind:r()*6.28,stage:.07+.908*r(),growth:.79+.54*r(),
      x:p.x,y:p.y,z:p.z,width:.19+.113*r(),size:.32+.235*r(),
      age:0,amount:1,height:0,fall:0,impact:-1,ripeness:.24,
      motion:{pitch:0,roll:0,phase:0,twist:0,weight:0,maturity:0,vx:0,vz:0,breezeX:0,breezeZ:0}
    }
    sprig(f,0)
    return f
  })
}

export const expansion=(f:CrownLeaf)=>.014+.986*smooth(0,.61,f.stage)

/** Work backwards from the petiole. The leaf can change length and hang
 * lower under the weight of rain while the joint stays on the branch. */
export function sprig(f:CrownLeaf,rain:number){
  const size=f.size*expansion(f),a=f.angle,m=f.motion
  const side=size*veinAt(0,f.wind),length=size*.5
  m.maturity=f.stage
  m.pitch=.31-.253*sin(f.wind)+.402*smooth(.684,.91,f.stage)+.137*rain
  m.roll=.324*sin(a+f.wind)
  const reach=length*cos(m.pitch)-side*sin(m.pitch)*sin(m.roll)
  f.x=f.site.x+sin(a)*reach-cos(a)*side*cos(m.roll)
  f.z=f.site.z+cos(a)*reach+sin(a)*side*cos(m.roll)
  f.y=f.site.y-length*sin(m.pitch)-side*cos(m.pitch)*sin(m.roll)-.092*size
}

/** Drag on a broad blade damps vertical speed. As it rocks from one
 * shoulder to the other, the lateral component of lift changes sign. */
export function glide(f:Litter,dt:number){
  const m=f.motion!
  const torque=sin(m.phase),curl=cos(.47*m.phase+f.wind)
  m.phase+=dt*(4.44+2.17*m.weight+.86*f.fall)
  m.roll+=m.tilt?dt*18*(m.tilt.roll-m.roll):(torque*.885-m.roll)*dt*7
  m.pitch+=m.tilt?dt*18*(m.tilt.pitch-m.pitch):dt*4*(.316*curl+.216*sin(m.phase)-m.pitch)
  m.twist+=dt*(3.74*curl+torque*1.6-.99*m.twist)
  f.angle+=dt*m.twist
  f.fall+=dt*(6.5*m.weight-(4.31-1.719*Math.abs(m.roll))*f.fall)
  const a=f.angle,rx=sin(a),rz=cos(a)
  const push=3.36*sin(m.roll),drift=2.96*sin(m.pitch)
  m.vx+=dt*(rz*push+rx*drift+2.39*(m.breezeX-m.vx))
  m.vz+=dt*(rx*-push+rz*drift+2.39*(m.breezeZ-m.vz))
  const y=f.y+f.height-f.fall*dt
  f.x+=m.vx*dt; f.z+=m.vz*dt
  f.y=floorY(f.x,f.z)
  f.height=Math.max(0,y-f.y)
}

/** A gust can free several senescent blades. Only commit the first one
 * with a path past the wood and room to settle on exposed damp ground. */
export function shed(branches:CrownLeaf[],items:Litter[],fruit:{x:number,y:number,z:number,size:number}[],habitat:Habitat,occupied:(x:number,z:number)=>boolean,
  r:()=>number,rain:number,dt:number,id:number){
  const ready=branches.filter(b=>b.stage>=.86)
  if(!ready.length)return
  const offset=Math.floor(r()*ready.length)
  for(let i=0;i<Math.min(38,ready.length*5);i++){
    const b=ready[(i+offset)%ready.length]
    const theta=r()*6.28,strength=.083+.483*r()
    const {x,z,wind,angle,width,size}=b,y=floorY(x,z)
    const f:Litter={x,y,z,kind:'leaf',id,size,width,wind,angle,age:0,amount:1,fall:0,impact:-1,
      height:b.y-y,attachment:b.site,ripeness:b.ripeness,
      motion:{...b.motion,phase:r()*6.28,twist:1.55*sin(wind),weight:.837+.27*r()+.23*rain,
        breezeX:sin(theta)*strength,breezeZ:cos(theta)*strength}}
    const test={...f,motion:{...f.motion!}}
    let t=0,blocked=false
    while(test.height>0&&t<5){
      glide(test,dt)
      t+=dt
      const {x,y,z,height:h}=test
      if(Math.abs(x)>5.946-.51*size||Math.abs(z)>2.859-.51*size)break
      if(t>.18&&(habitat.intersects(x,y+h,z,size*.27)||h>.26&&habitat.foliage(x,y+h,z)>.069))break
      if(y+h>4.39)for(const p of fruit){
        if((x-p.x)**2+(z-p.z)**2+(y+h-p.y+p.size*.62)**2<(.5*p.size+.313*size)**2){blocked=true;break}
      }
      if(blocked)break
    }
    if(blocked||test.height>0||!habitat.allows(test.x,test.z,.314*size)||occupied(test.x,test.z))continue
    if(items.some(p=>(test.x-p.x)**2+(test.z-p.z)**2<(p.kind==='fruit'?size*.44+p.size*.42:.165)**2))continue
    f.motion!.landing={x:test.x,y:test.y,z:test.z}
    b.stage=0
    return f
  }
}


export type Shell=Pick<import('./detritivores').Woodlouse,'x'|'y'|'z'|'yaw'|'size'|'tunnel'|'captive'|'covered'|'curl'>

/** A woodlouse can walk under a falling leaf after it breaks away.
 * Resolve a glancing blow on the rounded tergites before it reaches
 * the moss. The slight rebound converts descent into a lateral slide. */
export function glance(f:Litter,crawlers:Shell[],habitat:Habitat){
  const m=f.motion!
  if(m.tilt)return
  const rx=sin(f.angle),rz=cos(f.angle)
  for(const b of crawlers){
    if(b.tunnel||b.captive)continue
    const dx=f.x-b.x,dz=f.z-b.z
    const y=f.y+f.height-b.y
    if(y>.393*b.size+.023||dx*dx+dz*dz>.28)continue
    const offset=b.yaw-f.angle
    const across=dx*rz-dz*rx,along=dx*rx+dz*rz
    const dl=f.size*.465+b.size*(.238+.23*Math.abs(cos(offset)))-Math.abs(along)
    const dw=f.width*f.size+b.size*(.237+.209*Math.abs(sin(offset)))-Math.abs(across)
    if(dw<0||dl<0)continue
    const end=dl<dw,s=Math.sign((end?along:across)||1)
    const u=s*(end?rx:rz),v=s*(end?rz:-rx)
    const length=clamp(.035+Math.min(dl,dw),.055,.248)
    if(!habitat.allows(f.x+length*u,f.z+length*v,f.size*.253))continue
    const impulse=length*7.68
    const speed=m.vx*u+m.vz*v
    m.vx+=u*(impulse-speed); m.vz+=v*(impulse-speed)
    m.twist*=.22
    f.fall*=-.053
    m.tilt={pitch:end?s*.52:0,roll:end?0:-s*.69}
    return
  }
}


/** A crowded patch can arrest the slide. Remember only animals already
 * below the blade on arrival. Later visitors can walk across its top. */
export function canopyShelter(f:Litter,foragers:Shell[],falling:boolean){
  const m=f.motion!
  const shell=(m.supports??=[])
  if(falling)shell.length=0
  const list=falling?foragers:shell
  const length=lengthOf(f)
  for(let i=list.length-1;i>=0;i--){
    const b=list[i]
    const x=(b.x-f.x)/length,z=(b.z-f.z)/length
    const d=margin(f,x,z),arm=.78*b.size/length
    const a=sin(f.angle),c=cos(f.angle)
    if(b.tunnel||b.captive||Math.abs(x*c-z*a)>f.width+.081+arm||
        Math.abs(x*a+z*c)>.533+arm||f.amount<.17){
      if(!falling)shell.splice(i,1)
      continue
    }
    if(falling)shell.push(b)
    if(d>.009&&f.height<.125)b.covered=true
  }
  if(!shell.length)m.supports=undefined
}

/** A soft, oriented support under the flexible blade. Leave space for
 * the shell and for its legs standing on the layer of litter below. */
export function drape(shells:Shell[],x:number,z:number,ground:number){
  let y=ground
  for(const b of shells){
    const dx=(x-b.x)/b.size,dz=(z-b.z)/b.size
    const c=cos(b.yaw),s=sin(b.yaw)
    const r=((dx*c-dz*s)/.527)**2+((dz*c+dx*s)/.793)**2
    const lift=smooth(1.11,.044,r)
    const shellY=Math.max(b.y-.012,floorY(x,z))+b.size*(.345+.144*b.curl)+.011
    y=Math.max(y,ground+Math.max(0,shellY-ground)*lift)
  }
  return y
}

