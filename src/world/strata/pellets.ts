import type { Color } from 'three'
import { clamp, random, smooth, X, Z } from '../terrain'
import { type Nest, reach, notch, shaft, rim } from './nest'
import { color, grain3, noise, Surface, v3, type Rand } from '../craft'

/** In an older gallery, flakes of the ceiling accumulate on the lower
 * lip. Smooth areas between them are the well-worn paths of the nurses. */
export function pockets(nest:Nest,seed:number,
    vertex:(x:number,y:number,d:number,kind?:number,tint?:number,grain?:number)=>number,
    indices:number[],shadow:(s:number,y:number,r:number,k:number)=>void){
  const rand=random(seed^239974),edge=random(seed^628197)
  const p=v3(),q=v3(),ax=v3(),ay=v3(),az=v3()
  for(let i=0;i<17100;i++){
    const x=-2.914+rand()*1.512,v=.267+rand()*1.198
    const width=reach(x,v)
    if(width<-.048)continue
    nest.sample(x,v,p)
    if(p.z>Z-.017)continue
    const lip=smooth(.064,-.002,width)
    const loft=noise(x*13,v*16)
    if(width>.052&&rand()>.726*loft)continue
    ax.copy(nest.sample(x+.005,v,q)).sub(p)
    ay.copy(nest.sample(x,v+.005,q)).sub(p)
    az.crossVectors(ax,ay).normalize()
    if(az.y<-.32&&rand()<.61)continue
    ax.normalize()
    ay.crossVectors(az,ax)
    const chip=rand()<.23,facet=rand()<.024
    const thick=.0015+rand()**2.96*(.0042+.013*lip)
    const grit=rand(),tint=rand(),tone=facet?.747+tint*.114:chip?.32*tint**3:.014+.331*tint**1.5
    const a=rand()*6.283,ca=Math.cos(a),sa=Math.sin(a)
    const span=thick*(chip?.3:.54+.51*rand()),w=thick*(chip?1.69:1)
    const height=thick*(.32+.67*rand())*(.63+lip*.48)
    const point=(u:number,z:number,y:number,k:number)=>{
      q.copy(p).addScaledVector(ax,ca*u-sa*z).addScaledVector(ay,sa*u+ca*z).addScaledVector(az,y)
      return vertex(q.x,q.y,q.z-Z,4,clamp(tone*k),grit)
    }
    const n=thick>.008?10:6+(rand()>.48?1:0),broad=thick>.0043&&!chip
    const head=point(w*(rand()-.5)*.548,span*(rand()-.5),height,1.14)
    const stride=broad?3:2
    for(let k=0;k<n;k++){
      const angle=Math.PI*2*(k+.612*rand())/n,r=.648+rand()*.529
      const u=Math.cos(angle)*r*w,z=Math.sin(angle)*r*span
      const a=head+1+k*stride,c=k+1===n?head+1:a+stride
      if(broad)point(u*.636,z*.649,height*(.571+edge()*.31),.957+.27*edge())
      point(u*.891,z*.886,height*(.131+rand()*.385),.663+.372*rand())
      point(u*.874,z*.906,-height*1.14,.167)
      indices.push(head,a,c)
      for(let j=1;j<stride;j++)indices.push(a+j-1,a+j,c+j-1,c+j-1,a+j,c+j)
    }
    shadow(X+p.x,p.y,(w+span)*.48,.65)
  }

  // Branching root hairs emerging from the cut walls. Each end tapers
  // back into the loam, rather than spanning the workers' paths.
  const along=v3(),across=v3(),up=v3(),base=v3()
  const hair=(x:number,v:number,angle:number,l:number,r:number,side=false)=>{
    const count=Math.ceil(l/.0039),ds=l/count,grain=rand(),tint=rand()*.362,sides=r>.0016?6:4
    let yaw=angle,first=0
    for(let j=0;j<=count;j++){
      const t=j/count
      const width=reach(x,v)
      nest.sample(x,v,base)
      if(width>.013||width<-.125||base.z>Z+.02)return
      if(j&&p.distanceTo(base)>.025)return
      p.copy(base)
      const radius=r*(.71+.25*rand())*(1-t*.926)
      yaw+=.36*(rand()-.5)
      const dx=ds*Math.sin(yaw),dy=-ds*Math.cos(yaw)
      along.copy(nest.sample(x+dx,v+dy,q)).sub(p).normalize()
      across.set(along.y,-along.x,0).normalize()
      up.crossVectors(across,along)
      base.z=Math.min(Z+.004,base.z+radius*(.54-1.6*smooth(.28,.019,t)))
      let start=0
      for(let k=0;k<sides;k++){
        const a=6.283*k/sides
        q.copy(base).addScaledVector(across,radius*Math.cos(a)).addScaledVector(up,radius*Math.sin(a))
        const b=vertex(q.x,q.y,q.z-Z,1,.299+tint,.3*k+grain)
        if(!k)start=b
        if(j){
          const c=(k+1)%sides
          indices.push(first+k,first+c,start+k,first+c,start+c,start+k)
        }
      }
      first=start
      shadow(X+x,p.y,radius,.422)
      if(!side&&rand()<.085)hair(x,v,yaw+(rand()<.5?1:-1)*.92,.024+rand()*.048,radius*.57,true)
      x+=dx;v+=dy
    }
  }
  for(let i=0;i<175;i++){
    const x=-2.845+rand()*1.437,v=.332+rand()*.989
    const width=reach(x,v)
    if(width>-.022||width<-.109)continue
    hair(x,v,(rand()-.5)*3.073,.025+rand()**2*.162,.0009+rand()**3*.00246)
  }
}

/** A piece of clay or shale has a chipped shoulder, fine fissures and a
 * compacted, darker underside. Map in specimen space to break up streaks
 * on the vertical faces and give the wet lip a rough, continuous edge. */
export function grit(s:Surface,rand:Rand,x:number,y:number,z:number,r:number,w:number,h:number,tint:Color,packed=false){
  const n=packed?7:r>.006?11:7,steps=packed?2:r>.006?5:3
  const phi=rand()*6.283,ca=Math.cos(phi),sa=Math.sin(phi),seed=rand()*13
  const tilt=(rand()-.5)*.546,slant=(rand()-.5)*.391,shear=(rand()-.5)*.561
  const top=s.count
  function dot(u:number,v:number,t:number){
    const relief=grain3(1.58*u+seed,1.63*t,2.1*v)
    const f=.756+relief*.493+.11*(rand()-.5)
    const a=f*r*(u+t*shear),b=f*w*v
    const xx=ca*a-sa*b,zz=ca*b+sa*a,yy=h*f*(t+tilt*u+slant*v)
    const k=(.649+relief*.756)*(.173+1.174*smooth(-.32,.81,t))*(.701+.61*rand())
    s.point(x+xx,y+yy,z+zz,glaze.copy(tint).multiplyScalar(k),(xx+.28*yy)*9.13+seed,(zz-.51*yy)*8.71+seed)
  }
  dot(0,0,1)
  for(let j=1;j<=steps;j++){
    const start=s.count
    for(let i=0;i<n;i++){
      const angle=6.2832*(i+.33*rand()+.17*j)/n
      const a=(j-.23+.35*rand())*2.206/steps
      const b=Math.sin(a)
      dot(Math.cos(angle)*b,Math.sin(angle)*b,Math.cos(a))
      if(j===1)s.i.push(top,start+(i+1)%n,start+i)
    }
    if(j>1)s.connect(start-n,n,true)
  }
}
const glaze=color(0)

/** Crumbs carried up from below weather into a broken collar around the
 * entrance. Leave a bare channel through the middle for returning ants. */
export function spoil(seed:number,ground:(x:number,z:number)=>number){
  const rand=random(seed^293475),s=new Surface()
  const loam=color(0x653924),rust=color(0xae673a),clay=color(0xcf9970),basalt=color(0x544238)
  const quartz=color(0xffe6c6),tint=loam.clone()
  for(let i=0;i<3826;i++){
    const dx=(rand()-.5)*.562,x=shaft+dx
    const cut=Z-notch(x),z=cut-(rand()**1.59)*.278
    if(z<rim-.183)continue
    const side=smooth(.227,.117,Math.abs(dx))*smooth(.031,.094,Math.abs(dx))
    const mound=side*smooth(.163,.035,cut-z)+.166*smooth(.129,0,Math.abs(z-rim))
    const traffic=smooth(.069,.024,Math.abs(dx))*smooth(.135,.039,Math.abs(z-rim))
    if(rand()>mound+.129-.075*traffic)continue
    const vein=noise(x*32.1,z*29.84)
    const chip=rand()<.136,spark=rand()<.039
    const r=(.0013+rand()**2.98*.01)*(.57+.612*mound+.36*vein)*(1-.68*traffic)*(spark?.662:1)
    const w=chip?r*.31:r*(.48+.472*rand())
    const h=(.42+.59*rand())*w
    const y=ground(x,z)
    tint.copy(loam).lerp(rand()>.36?rust:basalt,rand())
      .lerp(clay,rand()**2.607*.83).multiplyScalar(.73+1.05*rand())
    if(spark)tint.lerp(quartz,rand())
    grit(s,rand,x,y,z,r,w,h,tint.multiplyScalar(.743))
  }
  return s
}
