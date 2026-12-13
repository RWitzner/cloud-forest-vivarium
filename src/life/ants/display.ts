import { Group, Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three'
import { clamp, smooth } from '../../world/terrain'
import { lip } from '../../world/strata/nest'
import type { createExhibit } from '../../world/exhibit'
import { adultLimit, Ant, broodLimit, type Cargo, type Young } from './animals'
import { createBrood, broodMouth, settleBrood } from './brood'
import type { Colony } from './colony'
import { harvest } from './harvest'
import { Footholds } from './footholds'
import { createAnts } from './imago'
import type { AntPose, BroodPose } from './types'
import type { Site } from './routes'

const v3=()=>new Vector3()
const {min,max,sin,cos}=Math
const underground=(v:number)=>1-smooth(1.256,1.595,v)

type Exhibit=ReturnType<typeof createExhibit>
type Rise=(x:number,z:number,y:number,span?:number)=>number

/** Differentiate the real excavated face and its rolled edge. The upper
 * side of the same domain runs over the curved leaves on the forest
 * floor. The tip of each tarsus is solved in this local tangent frame. */
export function formicary(colony:Colony,world:Exhibit,rise:Rise){
  const root=new Group()
  const {nest,seed,stores}=colony
  const shadows=world.strata.shadows
  const small=world.bed.small
  const adults=createAnts(seed,adultLimit+16)
  const brood=createBrood(seed,broodLimit)
  const seeds=harvest(seed)
  const footholds=new Footholds()
  root.add(adults.root,brood.root,seeds.root)
  root.traverse(o=>o.layers.enable(2))
  const u=v3(),v=v3(),up=v3(),right=v3(),forward=v3(),test=v3(),basis=new Matrix4()
  const trunk=new Quaternion(),bend=new Quaternion(),twist=new Quaternion(),axis=v3().set(0,1,0)
  const sample=(x:number,h:number,p:Vector3,span=0)=>{
    nest.sample(x,h,p)
    if(h>=lip)p.y+=rise(x,p.z,p.y,span)
    return p
  }
  function frame(site:Site,angle:number,length:number,pos:Vector3,rotation:Quaternion,span=0){
    const {x,v:h}=site
    const radius=length*.272
    sample(x,h,pos,span)
    sample(x+radius,h,u,span)
    sample(x-radius,h,test,span)
    const lateral=u.y+test.y
    u.sub(test).multiplyScalar(.5/radius)
    sample(x,h+radius,v,span)
    sample(x,h-radius,test,span)
    if(span&&h>lip+radius){
      // Fold the legs nearest the crest, letting the opposite pair
      // reach lower ground while leaving room below the thorax.
      const crest=pos.y-.25*(lateral+v.y+test.y)
      pos.y-=clamp(.83*crest,0,.068*length)
    }
    v.sub(test).multiplyScalar(.5/radius)
    up.crossVectors(u,v).normalize()
    forward.copy(u).multiplyScalar(cos(angle)).addScaledVector(v,sin(angle)).normalize()
    right.crossVectors(up,forward).normalize()
    rotation.setFromRotationMatrix(basis.makeBasis(right,up,forward))
    pos.addScaledVector(up,min(.00182,length*.022))
  }

  const table=new WeakMap<Ant,ReturnType<typeof newBody>>()
  const back=v3().set(0,0,1),turnedNormal=v3(),sag=new Quaternion()
  const foot=v3(),surface=v3(),delta=v3(),start=v3(),end=v3()
  function newBody(a:Ant){
    const X=v3(),Y=v3(),Z=v3(),du=v3(),dv=v3()
    const position=v3(),rotation=new Quaternion(),smoothed=new Quaternion()
    const focus=v3(),origin=v3(),turn=new Quaternion()
    let last=-Infinity,len=1
    const reach=min(.06,a.size*.646)
    const ground=(x:number,z:number)=>height(x,z,0)
    const support=(x:number,z:number)=>height(x,z,reach)
    function height(x:number,z:number,span:number){
      if((p.caught??0)>.17||(p.fold??0)>.312)return -.203
      foot.copy(position).addScaledVector(X,x*a.size).addScaledVector(Z,z*a.size)
      // Reproject on each new triangle instead of relying on the
      // tangent at the thorax, particularly over the rolled entrance.
      delta.copy(foot).sub(origin)
      let y=0,k=delta.addScaledVector(du,-delta.x).dot(dv)*len
      const steps=a.v>1.22&&a.v<1.6?5:3
      for(let j=0;j<steps;j++){
        const i=foot.x+Y.x*y-origin.x
        sample(a.x+i,a.v+k,surface,span).sub(foot)
        y=surface.dot(Y)
        surface.addScaledVector(Y,-y)
        const err=surface.addScaledVector(du,-surface.x).dot(dv)*len
        if(Math.abs(err)<.00015)break
        k-=err
      }
      return clamp(y/a.size-1.11*(p.caught??0),a.v>lip?-.367:-.203,.282)
    }
    // Where a leaf overhangs moss, a ray along the ant's tilted normal
    // can alternate between two surfaces. Retain the planted point in
    // world XZ and set down on the upper surface below that exact point.
    function land(toe:Vector3,lift:number){
      foot.copy(toe).multiplyScalar(a.size).applyQuaternion(rotation).add(position)
      const y=nest.ground(foot.x,foot.z)
      const amount=(y+rise(foot.x,foot.z,y)-foot.y)/a.size+lift
      toe.x+=amount*X.y
      toe.y+=amount*Y.y
      toe.z+=amount*Z.y
    }
    const underfoot=footholds.local()
    function foothold(x:number,z:number,except?:number){
      const y=ground(x,z)
      return min(.373,underfoot.top(foot,Y,y*a.size,except)/a.size)
    }
    // Work in the tangent plane of the patch under the feet. The queen
    // articulates first, so a nurse meets the mouth in its current pose.
    // Keep the visual adjustment bounded and leave the planted feet to
    // the leg solver. Distances and routes are independent of rendering.
    function dock(){
      if(a.remains){
        const r=a.remains
        const carrier=r.carrier??r.claimed
        const t=r.lifted
        if(carrier&&t){
          const q=table.get(carrier)!.p.rotation
          load.set(0,.026*p.size,.163*p.size).applyQuaternion(q).add(carrier.jaw)
          position.lerp(load,t)
          transport.copy(q).multiply(sag.setFromAxisAngle(back,r.tilt)).multiply(twist.setFromAxisAngle(axis,Math.PI*.5))
          rotation.slerp(transport,t)
        }
        const fall=smooth(.207,1.35,r.age)
        const sign=a.index%2?1:-1
        const turnAngle=fall*sign*(2.529+.445*sin(a.index*7.42))
        const height=(.18+(a.caste==='soldier'?.025:-.036)*fall+.069*sin(fall*Math.PI)
          -.362*smooth(.423,1,r.weathered))*(1-t)
        turnedNormal.set(0,height*p.size,0).applyQuaternion(rotation)
        rotation.multiply(sag.setFromAxisAngle(back,turnAngle))
        position.add(turnedNormal)
        a.center.copy(position)
        position.sub(turnedNormal.set(0,.18*p.size,0).applyQuaternion(rotation))
        return
      }
      const w=p.touch
      if(!p.focus||!w)return
      delta.subVectors(p.focus,position)
      const yaw=w*clamp(Math.atan2(delta.dot(X),max(.01,delta.dot(Z))),-.233,.233)
      rotation.multiply(turn.setFromAxisAngle(axis,yaw))
      X.set(1,0,0).applyQuaternion(rotation)
      Z.set(0,0,1).applyQuaternion(rotation)
      const x=w*clamp(delta.dot(X)/a.size,-.16,.16)
      // On a descending shelf the neck folds down, shortening the
      // horizontal reach. The worker takes a final half step to compensate.
      const dip=a.task==='nourish'?.069*smooth(.134,-.088,delta.dot(Y)/a.size):0
      const z=w*clamp(delta.dot(Z)/a.size-(a.caste==='soldier'?.499:.507)+dip,-.193,a.task==='nourish'?.251:.193)
      const y=support(x,z)-support(0,0)
      position.addScaledVector(X,a.size*x).addScaledVector(Z,a.size*z).addScaledVector(Y,a.size*y)
      a.center.copy(position).addScaledVector(Y,a.size*.142)
    }
    const light=v3()
    function project(point:Vector3,at:Vector3){
      const offset=ground(point.x,point.z)
      const h=max(0,(point.y-offset)*p.size)
      at.copy(position).addScaledVector(X,p.size*point.x).addScaledVector(Z,p.size*point.z)
        .addScaledVector(Y,p.size*offset).addScaledVector(light,h)
      return h
    }
    function cast(from:Vector3,to:Vector3,r:number){
      const ha=project(from,start),hb=project(to,end)
      if(p.inside>.09)shadows.segment(start,end,ha,hb,r*p.size,p.inside)
      else small.segment(start,end,ha,hb,r*p.size,1-p.inside)
    }
    const p:AntPose={index:a.index,position,rotation,size:a.size,inside:1,
      caste:a.caste,distance:0,speed:0,turn:0,callow:0,alarm:0,crop:0,carrying:0,work:0,laying:0,ground,dock,
      mouth:a.jaw,tip:a.tip,face:a.eyes}
    return {
      p,
      set(time:number,camera:PerspectiveCamera){
        frame(a,a.heading,a.size,position,trunk,reach)
        origin.copy(position)
        const dt=time-last
        const k=dt>.116||dt<0?1:1-Math.exp(-dt*63)
        rotation.copy(smoothed.slerp(trunk,a.remains?1:k))
        last=time
        du.copy(u);dv.copy(v)
        len=1/max(.085,dv.lengthSq())
        X.set(1,0,0).applyQuaternion(rotation)
        Y.set(0,1,0).applyQuaternion(rotation)
        Z.set(0,0,1).applyQuaternion(rotation)
        p.caught=0
        p.fold=a.remains?smooth(0,1.21,a.remains.age):0
        p.inside=underground(a.v)
        p.land=a.v>lip+a.size*.79?land:undefined
        p.foothold=a.v<1.17&&underfoot.fit(position,p.size)?foothold:undefined
        if(p.inside>.09&&camera.position.distanceToSquared(position)<7.79){
          if(a.v<.809)light.set(-2.362,.701,2.814)
          else if(a.x> -2.153)light.set(-1.655,1.054,2.77)
          else light.set(-2.563,1.238,2.81)
          light.subVectors(position,light)
          light.addScaledVector(Y,-light.dot(Y)).multiplyScalar(.77/max(.133,light.length()))
          p.cast=cast
        }else if(!a.captive&&small.enabled()&&camera.position.distanceToSquared(position)<2.83){
          light.set(.591,0,-.434)
          p.cast=cast
        }else p.cast=undefined
        p.distance=a.distance/a.size;p.speed=a.speed/a.size;p.turn=a.turn
        p.age=a.age;p.callow=a.callow;p.alarm=a.alarm;p.crop=a.crop
        if(a.remains){
          p.callow=-a.remains.weathered
          p.cast=undefined
          p.foothold=undefined
        }
        const b=a.charge??a.load
        p.carrying=b?.lifted??0
        p.attending=b?.kind==='brood'?b.index:undefined
        p.eggGrip=b?.kind==='brood'&&b.stage==='egg'&&a.task!=='clean'?max(a.work,p.carrying):0
        p.work=a.work;p.laying=a.laying
        p.focus=undefined
        p.touch=0
        if(a.charge?.kind==='brood'&&a.task==='nourish')p.focus=a.charge.jaw
        else if(a.task==='offer')p.focus=colony.queen.jaw
        else if(a.aim&&(!a.load||a.progress)){
          const shell=b?.kind==='brood'&&b.stage==='egg'?egg.get(b):undefined
          if(shell){
            // Meet the near face of the shell. Its apparent radius varies
            // from one half of its length at the poles to .23 at the waist.
            delta.subVectors(position,shell.position).applyQuaternion(sag.copy(shell.rotation).invert())
            delta.setY(0).normalize()
            const edge=1/Math.hypot(delta.x/.231,delta.z/.5)
            const wash=a.task==='clean'
            delta.multiplyScalar(edge*(wash?.416:.937))
            delta.y=wash?.451:.319
            focus.copy(delta).multiplyScalar(shell.size).applyQuaternion(shell.rotation).add(shell.position)
          }else{
            sample(a.aim.x,a.aim.v,focus)
            const height=b?b.size*(b.kind==='pip'?.156:b.kind==='remains'?.146:.21):.0048
            focus.addScaledVector(Y,height+(a.task==='open'?a.size*.05*(b?.lifted??0):0))
          }
          p.focus=focus
        }else if(a.caste==='queen'){
          const attendant=colony.ants.find(b=>b.task==='offer'&&b.progress>.03)
          if(attendant)p.focus=attendant.jaw
        }
        if(p.focus&&a.progress>0&&a.caste!=='queen'&&a.task!=='probe'){
          const grip=a.task==='lift'||a.task==='collect'||a.task==='retrieve'?1-p.carrying:1
          p.touch=smooth(.018,.928,a.work)*grip
        }
        a.center.copy(position).addScaledVector(Y,a.size*(a.caste==='queen'?.168:.142))
      },
    }
  }

  const egg=new WeakMap<Young,BroodPose>()
  const moving:AntPose[]=[],growing:BroodPose[]=[]
  const grain=v3(),pit=new Quaternion(),load=v3(),transport=new Quaternion()
  function grasp(b:Cargo,p:Vector3,r:Quaternion){
    const a=b.carrier??b.claimed
    if(a&&b.lifted>0){
      const worker=table.get(a)!
      const angle=b.kind==='pip'?1.079+(b.index%7)*.109:1.526
      twist.setFromAxisAngle(axis,angle)
      transport.copy(worker.p.rotation).multiply(twist)
      r.slerp(transport,b.lifted)
      if(b.kind==='brood'&&b.stage==='egg'){
        // Keep the jaws near the tangent plane while the nurse turns
        // the egg crosswise. A polar grip has a longer lever arm.
        delta.copy(back).applyQuaternion(r).applyQuaternion(sag.copy(worker.p.rotation).invert())
        const radius=Math.sqrt(.247**2+(.461**2-.247**2)*delta.z**2)
        load.set(0,-.021,radius-.088*b.lifted*(1-b.lifted))
      }else load.set(0,.026,.055)
      load.multiplyScalar(b.size).applyQuaternion(worker.p.rotation).add(a.jaw)
      p.lerp(load,b.lifted)
    }
  }
  function prepare(b:Young,time:number,shedAge?:number){
    let p=egg.get(b)
    if(!p){
      p={index:b.index,stage:b.stage,soldier:b.soldier,phase:0,care:0,hunger:0,lifted:0,inside:1,
        position:v3(),rotation:new Quaternion(),size:b.size}
      egg.set(b,p)
    }
    p.size=b.size;p.phase=b.phase;p.stage=b.stage;p.soldier=b.soldier
    p.care=b.care;p.hunger=b.hunger;p.stageAge=b.stageAge;p.shedAge=shedAge
    p.lifted=max(b.lifted,b.transport)
    frame(b,b.heading,b.size,p.position,p.rotation)
    settleBrood(p,nest)
    broodMouth(p,time,b.jaw)
    growing.push(p)
  }

  function pose(b:Young,time:number){
    const p=egg.get(b)!
    if(b.transport>0){
      const q=colony.queen
      const end=table.get(q)!.p.rotation
      load.set(0,0,-.224*b.size).applyQuaternion(end).add(q.tip)
      p.position.lerp(load,b.transport)
      p.rotation.slerp(end,b.transport)
    }
    p.donor=b.claimed?.task==='nourish'?b.claimed.eyes:undefined
    grasp(b,p.position,p.rotation)
    b.center.set(0,b.size*(1-p.lifted)*.17,0).applyQuaternion(p.rotation).add(p.position)
    if(p.lifted>0)broodMouth(p,time,b.jaw)
    shadows.contact(p.position,p.rotation,b.size,1-p.lifted*.82)
  }
  const origin=v3(),rolling=new Quaternion()
  function provisions(day:number){
    seeds.begin(day)
    for(const b of stores.pips){
      let flight=0
      if(b.thrown){
        const {x,v,height,duration,bounce}=b.thrown
        const elapsed=b.age-b.thrown.delay,after=elapsed-duration
        if(elapsed<0)continue
        const t=min(1,elapsed/duration)
        const u=(.922-.479*t)*(1-t)+.058*(1-smooth(0,bounce,after))
        const place={x:b.x+(x-b.x)*u,v:b.v+(v-b.v)*u}
        frame(place,b.heading,b.size,grain,pit)
        sample(x,v,origin)
        // Gravity is the same as for the fig. A much shorter second
        // arc loses almost all its energy in the wet litter.
        const first=(origin.y+height-grain.y)*(1-t)+6.8*elapsed*(duration-elapsed)
        const y=max(0,after<=0?first:6.8*after*(bounce-after))
        grain.y+=y
        flight=smooth(0,.033,y)
        pit.multiply(rolling.setFromAxisAngle(back,(t-1)*(4.6+sin(b.index)*2.3)+u*1.35))
      }else{
        frame(b,b.heading,b.size,grain,pit)
        grasp(b,grain,pit)
      }
      const inside=underground(b.v)
      const size=b.size*smooth(0,.00127,b.mass)**.42*(1-.846*smooth(.48,1,b.cracked))
      seeds.put(grain,pit,size,b.index,b.pulp,inside,b.lifted,b.cracked)
      if(inside<.86)small.contact(grain,pit,size,(1-.9*b.lifted)*(1-inside)*(1-flight))
      if(inside>.03)shadows.contact(grain,pit,size,(1-.76*b.lifted)*inside)
    }
    // Crumbs at the three food-sharing sites. Their number follows the
    // mass of milled seed and fruit available to the colony.
    let index=201
    for(const s of stores.bins){
      const n=min(15,s.food*1080)
      for(let j=0;j<n;j++,index++){
        const w=j*2.39996,r=.0069*Math.sqrt(j)
        const size=(.009+.004*sin(j+1.12))*min(1,(n-j)*2.65)
        frame({x:s.x+cos(w)*r,v:s.v+sin(w)*r*.69},w*1.336,size,grain,pit)
        seeds.put(grain,pit,size,index,j%5===3,1,0,1)
        shadows.contact(grain,pit,size,.78)
      }
    }
    seeds.end()
  }
  const update=(time:number,day:number,rain:number,camera:PerspectiveCamera,carry?:(a:Ant,p:AntPose)=>void)=>{
    shadows.clear()
    small.begin(camera)
    growing.length=0
    for(const b of colony.nursery.young)prepare(b,time)
    footholds.fit(growing)
    moving.length=0
    for(const a of colony.ants){
      if(a.husk)prepare(a.husk,time,a.age)
      let body=table.get(a)
      if(!body)table.set(a,body=newBody(a))
      body.set(time,camera)
      if(a.captive)carry?.(a,body.p)
      moving.push(body.p)
    }
    // The carrier must solve her mandibles first. A dead adult keeps
    // the same rig and pigmentation while the worker moves it.
    for(const r of colony.midden.items){
      let body=table.get(r.ant)
      if(!body)table.set(r.ant,body=newBody(r.ant))
      body.set(time,camera)
      moving.push(body.p)
    }
    adults.update(moving,time,day,rain,camera)
    for(const p of moving){
      if(p.inside>.03)shadows.contact(p.position,p.rotation,p.size,p.inside,true)
      if(p.inside<.86&&!p.caught)small.contact(p.position,p.rotation,p.size,1-p.inside,true)
    }
    for(const b of colony.nursery.young)pose(b,time)
    brood.update(growing,time,day,camera)
    provisions(day)
    shadows.finish()
    small.finish()
  }
  return {root,update,adults,brood,moving,growing}
}
