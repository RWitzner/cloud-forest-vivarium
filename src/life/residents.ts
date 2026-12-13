import * as T from 'three'
import { createIsopods, type IsopodPose } from './isopod'
import { Ant, Young } from './ants/animals'
import type { AntPose } from './ants/types'
import { formicary } from './ants/display'
import { createFrog } from './frog'
import { createMorphos, type Morpho } from './morpho'
import { fruitPosition, grade } from './cycles'
import { garden } from './garden'
import { footing } from './morpho/grip'
import { lengthOf } from './leaf'
import { capacity, Woodlouse } from './detritivores'
import { Dart } from './hunter'
import { Ecosystem, stepTime } from './ecosystem'
import type { createExhibit } from '../world/exhibit'
import { clamp, floorY, poolEdge, smooth } from '../world/terrain'
import { v3, radialMask } from '../world/craft'
import { lip,surfaceZ } from '../world/strata/nest'

export type Resident=Dart|Woodlouse|Morpho|Ant|Young
export function colonyMember(a?:Resident):a is Ant|Young{return a instanceof Ant||a instanceof Young}
export function cohort(a:Resident){
  if(a instanceof Ant)return a.remains?'remains':a.nurse?'nurse':a.caste
  if(a instanceof Young)return 'brood'
  return species(a).type
}
export function species(a:Resident) {
  if(a instanceof Ant){
    const name=a.remains?'Ant remains':a.caste==='queen'?'Ant queen':a.caste==='soldier'?'Soldier ant':a.nurse?'Nurse ant':'Worker ant'
    return {name,latin:'Pheidole sp.',type:'ant',number:a.index}
  }
  if(a instanceof Young){
    const name=a.stage==='egg'?'Ant egg':a.stage==='larva'?'Ant larva':a.soldier?'Soldier pupa':'Worker pupa'
    return {name,latin:'Pheidole sp.',type:'ant',number:a.index}
  }
  if(a instanceof Dart)return {name:'Dyeing dart frog',latin:'Dendrobates tinctorius',type:'frog',number:a.variant+1}
  if(a instanceof Woodlouse)return {name:'Pill woodlouse',latin:'Armadillidiidae',type:'woodlouse',number:a.index}
  return {name:'Blue morpho',latin:'Morpho',type:'butterfly',number:a.id.endsWith('1')?1:2}
}
export function center(a:Resident,out=v3()){
  if(colonyMember(a))return out.copy(a.center)
  out.set(a.x,a.y,a.z)
  if(a instanceof Dart) {
    out.x+=Math.sin(a.yaw)*a.size*.084
    out.z+=Math.cos(a.yaw)*a.size*.084
    out.y+=a.size*.212
  }else if(a instanceof Woodlouse)out.y+=a.size*.167
  else out.y+=.078*a.scale
  return out
}

function underfoot(){
  const n=19
  const geo=new T.PlaneGeometry(1,1,n,n)
  const pos=geo.getAttribute('position'),uv=geo.getAttribute('uv')
  const mat=new T.MeshBasicMaterial({map:radialMask(),color:0x0d0703,transparent:true,depthWrite:false,side:T.DoubleSide})
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false
  const update=(a:Dart)=>{
    const dx=Math.cos(a.yaw),dz=Math.sin(a.yaw)
    const flight=clamp(a.y-floorY(a.x,a.z))
    for(let i=0;i<pos.count;i++){
      const u=(uv.getX(i)-.5)*(1.077+flight)*a.size,v=(uv.getY(i)-.53)*(1.13+flight)*a.size
      const x=a.x+dx*u+dz*v,z=a.z-dz*u+dx*v
      pos.setXYZ(i,x,floorY(x,z)+.012,z)
    }
    mat.opacity=.86*(1-flight*1.6)
    pos.needsUpdate=true
  }
  return {mesh,update}
}

export function residents(seed:number,world:ReturnType<typeof createExhibit>){
  const root=new T.Group()
  const sim=new Ecosystem(seed,world.habitat,world.strata.burrows,world.strata.nest)
  const {weather,litter,frogs,bugs}=sim
  const wild=garden(seed,litter.blades.length)
  const {bed}=world
  bed.shade(wild.leaves.material)
  const isopods=createIsopods(seed,capacity)
  const ants=formicary(sim.colony,world,isopods.litter.rise)
  // Both animals stand on the same curled triangles. The heavier frog
  // presses the curled edge partway into the underlying springy moss.
  const support=(x:number,z:number)=>{
    const y=floorY(x,z)
    return y+isopods.litter.rise(x,z,y)*.84
  }
  // The curled underside of each fig enters the flight corridor as it
  // grows. Leave space for a high upstroke under ripe fruit.
  const blocked=(x:number,y:number,z:number,sight=false)=>{
    if(y>4.16 && z>.5)for(const b of litter.crop){
      const size=b.size*smooth(0,.833,b.stage)
      if(size<.012)continue
      if((x-b.x)**2+(y-b.y+.624*size)**2+(z-b.z)**2 < ((sight?.01:.524)+.5*size)**2)return true
    }
    // The butterfly can see through a gap narrower than its span.
    if(sight)return world.habitat.intersects(x,y,z,.008)||world.habitat.foliage(x,y,z)>.26
    return world.habitat.blocked(x,y,z)
  }
  const butterflies=createMorphos(seed,(id,text)=>{
    sim.report(id,text.includes('fruit')?'feeding':text.includes('darted')?'escape':'rest',text)
  },blocked,world.habitat.perches)
  const footholds=footing(world.driftwood,wild.perch,world.floor.root,isopods.litter.rise)
  root.add(wild.root,isopods.root,butterflies.root,ants.root)
  const touches:T.Sphere[]=[]
  let count=0
  const frogRigs=frogs.map(a=>{
    const frog=createFrog(a.variant,world.habitat.crowns)
    const shade=underfoot()
    const {root:body}=frog
    root.add(body,shade.mesh)
    body.scale.setScalar(a.size)
    const temp=v3()
    // The tips of the hind toes sweep back over the moss at take-off.
    // Sample the shell below each pad as it passes a moving woodlouse.
    const shells:Woodlouse[]=[]
    function stance(x:number,z:number){
      const base=support(x,z)
      let y=base
      for(const b of shells){
        const dx=(x-b.x)/b.size,dz=(z-b.z)/b.size
        if(dx*dx+dz*dz>.381)continue
        const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw)
        const side=(dx*cs-dz*sn)/(.335+.026*b.curl)
        const along=(dz*cs+dx*sn)/(.58-.216*b.curl)
        const d=along*along+side*side
        if(d>1)continue
        y=Math.max(y,base+b.size*(.342+.165*b.curl)*Math.sqrt(1-d))
      }
      return y
    }
    // Body yaw and local slopes matter to every contact pad. Invert the
    // tangent plane's height at the actual world-space x/z of each foot.
    const ground=(x:number,z:number)=>{
      temp.set(x,0,z).applyMatrix4(body.matrix)
      const e=body.matrix.elements
      let h=(stance(temp.x,temp.z)-temp.y)/e[5]
      h=(stance(temp.x+e[4]*h,temp.z+e[6]*h)-temp.y)/e[5]
      return h
    }
    const heel=v3(),toe=v3()
    const press=(from:T.Vector3,to:T.Vector3,width:number)=>{
      heel.copy(from).applyMatrix4(body.matrix)
      toe.copy(to).applyMatrix4(body.matrix)
      const size=width*a.size
      const dx=toe.x-heel.x,dz=toe.z-heel.z
      const yaw=Math.atan2(dx,dz)
      const load=1-smooth(.009,size*1.17,toe.y-support(toe.x,toe.z))
      if(!load)return
      const l=Math.hypot(dx,dz)
      bed.contact(heel.x+.5*dx,heel.z+.5*dz,l*.61+size,size,yaw,load*.79,true)
      if(width<.05)bed.contact(toe.x-.06*dx,toe.z-.06*dz,size*1.25,size,yaw,load,true)
    }
    const brush=(p:T.Vector3,r:number)=>{
      const contact=touches[count]??=new T.Sphere()
      contact.center.copy(p).applyMatrix4(body.matrix)
      contact.radius=r*a.size
      count++
    }
    function pose(weight=false,gather=false){
      shells.length=0
      const range=a.size*(a.hop>0?1.39:.713)+.19
      for(const b of bugs)if(!b.tunnel&&!b.captive&&(a.x-b.x)**2+(a.z-b.z)**2<range*range)shells.push(b)
      body.position.set(a.x,a.y+.009,a.z)
      body.rotation.set(a.slope,a.yaw,a.roll,'YXZ')
      body.updateMatrix()
      const bite=a.bite
      let prey:ReturnType<typeof v3>|undefined
      if(bite){
        const {site,glance,progress}=bite
        const depth=bite.prey instanceof Ant?.292:.258
        prey=v3(site.x,support(site.x,site.z)+depth*bite.prey.size,site.z)
        if(glance){
          const slip=smooth(.411,.674,progress)
          prey.x+=(glance.x-site.x)*slip
          prey.y+=(glance.y-site.y)*slip
          prey.z+=(glance.z-site.z)*slip
        }
      }
      frog.pose({time:weather.time,hop:a.hop,step:a.stepDistance,breath:a.breath,look:a.look,pitch:a.pitch,
        prey,
        grip:bite?.grip&&{phase:bite.progress,length:bite.prey.size},
        travel:a.travel,blink:a.blink,swallow:a.intent==='digest'?a.blink:0,strike:a.strike,targetY:a.targetY,reach:a.reach,alert:a.alert,ground,
        brush:gather?brush:undefined,press:weight?press:undefined})
      shade.update(a)
      frog.dew.update(weather.time,weather.day,a.hop)
    }
    const turn=new T.Quaternion(),attitude=new T.Quaternion(),euler=new T.Euler(0,0,0,'YXZ')
    const reverse=new T.Quaternion(0,1,0,0),pivot=v3()
    function carry(p:IsopodPose){
      const {grip,progress,site}=a.bite!
      if(!grip)return
      const lifted=smooth(.464,.664,progress)
      // The end nearest the frog enters first. Rotate around the contact
      // point as the tongue retracts, keeping the animal at its actual size.
      turn.copy(frog.jaw)
      if(Math.cos(p.yaw-a.yaw)<0)turn.multiply(reverse)
      attitude.setFromEuler(euler.set(p.pitch,p.yaw,p.roll)).slerp(turn,lifted)
      euler.setFromQuaternion(attitude)
      pivot.set(0,-.258*p.size,0).applyQuaternion(attitude).add(frog.tip)
      p.x=pivot.x+(grip.x-site.x)*(1-lifted)
      p.y=pivot.y+.002
      p.z=pivot.z+(grip.z-site.z)*(1-lifted)
      p.pitch=euler.x;p.yaw=euler.y;p.roll=euler.z
      p.curl*=1-lifted
      p.food=undefined
    }
    function carryAnt(b:Ant,p:AntPose){
      const {grip,progress,site}=a.bite!
      if(!grip)return
      const lifted=p.caught=smooth(.462,.665,progress)
      turn.copy(frog.jaw)
      if(Math.cos(b.yaw-a.yaw)<0)turn.multiply(reverse)
      p.rotation.slerp(turn,lifted)
      // Let the tarsi release from their own patch before the tongue
      // turns the thorax in line with the opening of the mouth.
      pivot.set(0,-.292*p.size-.0046*lifted,0).applyQuaternion(p.rotation).add(frog.tip)
      pivot.x+=(grip.x-site.x)*(1-lifted)
      pivot.z+=(grip.z-site.z)*(1-lifted)
      p.position.lerp(pivot,smooth(.427,.495,progress))
      b.center.set(0,b.size*.14,0).applyQuaternion(p.rotation).add(p.position)
    }
    return {body,pose,ground,carry,carryAnt,dew:frog.dew}
  })
  const carryAnt=(b:Ant,p:AntPose)=>frogRigs[b.captive-1].carryAnt(b,p)
  const rainOnSkin=(x:number,z:number,from:number,to:number,size:number)=>{
    for(const f of frogRigs){
      const y=f.dew.intercept(x,z,from,to,size)
      if(y!==undefined)return y
    }
  }
  const all=():Resident[]=>[...frogs,...butterflies.animals,...bugs,...sim.colony.ants,...sim.colony.nursery.young]
  function inspect():Resident[]{return [...all(),...sim.colony.midden.items.filter(r=>r.weathered<.86).map(r=>r.ant)]}
  function get(id:string) {return all().find(b=>b.id===id)}
  const poses:IsopodPose[]=[]
  let pressed=-1
  function present(camera:T.PerspectiveCamera) {
    bed.wet(litter.moss)
    const weight=weather.time-pressed>=.033
    if(weight){
      pressed=weather.time
      bed.reset()
      for(const b of litter.all)if(b.height<.067){
        const w=b.kind==='leaf'?lengthOf(b):b.size*.78
        const force=smooth(.004,b.kind==='leaf'?.077:.024,b.amount)
        bed.contact(b.x,b.z,w*.563,b.kind==='leaf'?w*.341:w*.56,b.angle,(1-b.height/.067)*force)
      }
      for(const a of frogs)if(a.hop<.09||a.hop>.91)bed.contact(a.x,a.z,.479*a.size,.341*a.size,a.yaw,.9)
      for(const a of sim.colony.ants)if(!a.tunnel&&!a.captive)bed.contact(a.x,a.z,a.size*.818,a.size*.599,a.yaw,.76,true)
      for(const b of sim.colony.midden.items)if(b.v>lip){
        const weight=(1-.52*b.lifted)*(1-smooth(.62,.95,b.weathered))
        bed.contact(b.x,surfaceZ(b.v),b.size*.842,b.size*.631,b.ant.yaw,.829*weight,true)
      }
      for(const b of sim.colony.stores.pips)if(!b.thrown&&b.v>lip&&b.lifted<.77){
        bed.contact(b.x,surfaceZ(b.v),b.size*.816,b.size*.573,b.heading+Math.PI*.5,(1-b.lifted)*.832,true)
      }
      for(const b of bugs)if(!b.tunnel&&!b.captive)bed.contact(b.x,b.z,b.size*.607,b.size*.296,b.yaw,.88)
    }
    wild.update(litter,weather)
    isopods.litter.refresh(wild.leaves)
    wild.underfoot(litter,[...frogs,...bugs],support)
    butterflies.plant(footholds)
    count=0
    for(const f of frogRigs)f.pose(weight,true)
    touches.length=count
    world.bend(touches,weather.time)
    poses.length=0
    for(const b of bugs){
      const inSoil=!!b.tunnel
      const ground=inSoil?world.strata.burrowFloor:floorY
      const pitch=inSoil?-grade(b.x,b.z,b.yaw,b.size*.31,ground):b.pitch
      const roll=inSoil?grade(b.x,b.z,b.yaw+Math.PI*.5,b.size*.22,ground):b.roll
      const body={id:b.index,x:b.x,y:b.y+.002,z:b.z,yaw:b.yaw,size:b.size,pitch,roll,
        distance:b.distance,speed:b.speed,curl:b.curl,brood:b.brood,eating:b.eating,ground:b.captive?undefined:ground,food:b.food}
      if(b.captive)frogRigs[b.captive-1].carry(body)
      poses.push(body)
    }
    isopods.update(poses,weather.time,camera,wild.leaves)
    ants.update(weather.time,weather.day,weather.rain,camera,carryAnt)
  }
  function tick(pose=true){
    sim.tick()
    const {time,day,rain}=weather
    world.strata.update(time,day,rain)
    const prior=litter.fruit.reduce((s,f)=>s+f.amount,0)
    const drop=litter.all.find(f=>f.kind==='fruit'&&f.height>0&&f.fall>.76)
    const leaf=!drop&&litter.all.find(f=>f.motion&&f.height>.26&&f.fall>.76)
    const obstacle=drop?fruitPosition(drop):leaf?{x:leaf.x,y:leaf.y+leaf.height,z:leaf.z,leaf:true}:undefined
    butterflies.update(stepTime,time,day,rain,litter.fruit,frogs,pose,obstacle)
    litter.compost+=prior-litter.fruit.reduce((s,f)=>s+f.amount,0)
    for(const a of frogs){
      if(a.hop>.8 && a.hop<.8+stepTime/(a.leap?.duration??1)&&poolEdge(a.x,a.z)<.62){
        world.water.splash(a.x+.38,a.z,.78)
      }
    }
  }
  for(let i=0;i<37;i++)tick(i===36)
  return {root,sim,tick,present,all,inspect,get,frogRigs,butterflies,ants,rainOnSkin,woodlice:isopods.root}
}
export type Residents=ReturnType<typeof residents>
