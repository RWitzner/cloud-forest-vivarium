import { clamp, floorY, mix, poolEdge, random, smooth } from '../world/terrain'
import type { Habitat, Location } from '../world/habitat'
import { angle, approach, bearing, Climate, distance, figCenter, figRadius, grade, type Report, Understory } from './cycles'
import type { Woodlouse } from './detritivores'
import { Ant } from './ants/animals'
import type { Colony } from './ants/colony'

interface Leap {
  from:Location, to:Location, duration:number, elapsed:number, arc:number
}

// The first and last part of the jump are planted. The camera can
// anticipate the same ballistic path without advancing the simulation.
export function flight(jump:Leap,after=0) {
  return clamp(((jump.elapsed+after)/jump.duration-.16)/.64)
}
type Prey=Woodlouse|Ant
interface Strike {
  prey:Prey
  progress:number
  tested:boolean
  site:Location
  grip?:Location
  glance?:Location
}
type Intent='watch'|'stalk'|'strike'|'digest'|'shelter'|'moisten'|'hydrate'|'rest'|'move'
export class Dart {
  readonly id:string
  readonly variant:number
  size:number
  x:number
  y:number
  z:number
  yaw:number
  slope=0
  roll=0
  aim=0
  look=0
  pitch=0
  hop=0
  travel=0
  strike=0
  targetY=.07
  stepDistance=0
  reach=.65
  breath=.5
  alert=.69
  blink=0
  hunger:number
  hydration:number
  energy:number
  eaten=0
  missed=0
  leaps=0
  mass=0
  state='Watching the litter'
  reason='Movement against the dark soil can reveal a hidden meal.'
  intent:Intent='watch'
  prey?:Prey
  leap?:Leap
  private attack?:Strike
  get bite() { return this.attack }
  private rand:()=>number
  private lookAt=0
  private elevation=0
  private respiration=0
  private scan=0
  private eyelid=0
  private turn=0
  private think=0
  private cool=0
  private pace=0
  private memory=0
  private seen:Location={x:0,y:0,z:0}
  private quiet=0
  private callout=0
  private rest=0
  private target?:Location

  constructor(seed:number,index:number,private colony:Colony) {
    this.variant=index
    this.id='frog-'+(index+1)
    const r=this.rand=random(seed^Math.imul(index+1,0x19559))
    this.size=index?.874:1.123
    this.x=index?.088+r()*.238:-2.57+r()*.32
    this.z=index?1.19+r()*.46:1.4+r()*.22
    this.y=floorY(this.x,this.z)
    this.yaw=index?-.81-r()*.62:.55+r()*.51
    this.aim=this.yaw
    this.hunger=index?.27+r()*.32:.49+r()*.34
    this.hydration=index?.41+r()*.29:.59+r()*.33
    this.energy=.76+r()*.18
    this.respiration=r()*Math.PI*2
    this.eyelid=1.23+r()*5
    this.pace=(index?1.25:1.97)+r()*3.24
  }
  private set(intent:Intent,state:string,reason:string) {
    this.intent=intent;this.state=state;this.reason=reason
  }
  /** Fruit can hide prey. The lower line from the mouth must also be
   * open so a tongue cannot pass through the peel on its way down. */
  private behindFruit(from:Location,to:Prey,life:Understory,pad:number){
    const dx=to.x-from.x,dy=to.y+.21*to.size-from.y,dz=to.z-from.z
    const span=dx*dx+dy*dy+dz*dz
    for(const f of life.fruit){
      const x=f.x-from.x,y=figCenter(f)-from.y,z=f.z-from.z
      const t=clamp((x*dx+y*dy+z*dz)/span)
      if((x-dx*t)**2+(y-dy*t)**2+(z-dz*t)**2<(figRadius(f)+pad)**2)return true
    }
    return false
  }
  private eyes(habitat:Habitat,bugs:Woodlouse[],weather:Climate,life:Understory,dt:number) {
    const eye={x:this.x+.211*this.size*Math.sin(this.yaw),y:this.y+.36*this.size,z:this.z+.211*this.size*Math.cos(this.yaw)}
    const view=1.27+.76*weather.day+.45*this.hunger-.34*weather.rain
    const gaze=this.yaw+this.look
    let best=-Infinity,prey:Prey|undefined
    for(const b of [...bugs,...this.colony.ants]) {
      if(b.tunnel||b.captive||b.covered||b.curl>.65)continue
      const ant=b instanceof Ant
      if(ant?b.caste!=='worker':b.size<.169)continue
      const d=distance(eye,b)
      const cone=Math.abs(angle(gaze,bearing(eye,b)))
      const moving=clamp(b.speed/.23)
      const reach=view*(.48+.55*moving+.12*(this.prey===b?1:0))*(1-b.hidden*.32)*(ant?.59:1)
      if(d>reach||cone>1.49+.37*moving||distance(this,b)<.317*this.size)continue
      // Small moving prey disappear against the litter at a distance.
      // A watchful eye can still track the last speck as it pauses.
      if(ant&&this.prey!==b&&moving<.176&&d>.35)continue
      if(!habitat.canSee(eye,b,b.size*.21)||this.behindFruit(eye,b,life,.004))continue
      const score=(1.61+moving*.42-cone*.31-d*.53-b.hidden*.48)+(b===this.prey?.74:0)-(ant?.475:0)
      if(score>best){best=score;prey=b}
    }
    if(prey) {
      this.seen={x:prey.x,y:prey.y,z:prey.z}
      if(this.prey!==prey)this.quiet=.27+this.rand()*.43
      this.prey=prey
      this.memory=.68+this.rand()*.44
    } else {
      this.memory-=dt
      if(this.memory<0||this.prey?.captive)this.prey=undefined
    }
    return prey
  }
  private landing(habitat:Habitat,other:Dart,goal:Location,stalk:boolean,life:Understory,bugs:Woodlouse[]){
    const a=bearing(this,goal), d=distance(this,goal)
    const r=this.size*.369
    const stride=clamp(d-(stalk?.616*this.size:0),.22,1.22*this.size)
    const from={x:this.x,y:this.y,z:this.z}
    let best=-Infinity
    let candidate:Leap|undefined
    for(let i=0;i<16;i++){
      const deviation=i===0?0:(i%2===0?-1:1)*(.083+Math.floor(i/2)*.135)
      const t=a+deviation, amount=i===0?stride:stride*(.64+.41*this.rand())
      const x=this.x+amount*Math.sin(t),z=this.z+amount*Math.cos(t)
      const y=floorY(x,z)
      const to={x,y,z}
      if(!habitat.allows(x,z,r,.426*this.size)||Math.abs(y-this.y)>.41)continue
      if(distance(other.leap?.to??other,to)<.5*(this.size+other.size))continue
      if(life.all.some(f=>f.kind==='fruit'?distance(f,to)<.422*this.size+.485*f.size:
        f.height>0&&f.motion?.landing&&distance(f.motion.landing,to)<.42*this.size+.41*f.size))continue
      if(this.prey&&stalk&&distance(to,this.seen)<.436*this.size)continue
      // Set down on exposed moss. A short approach keeps moving prey
      // in front of the mouth instead of landing on it with both hands.
      if(this.colony.ants.some(b=>!b.tunnel&&!b.captive&&
        distance(b,to)<.548*this.size+.52*b.size))continue
      if(bugs.some(b=>!b.tunnel&&!b.captive&&distance(b,to)<.504*this.size+.354*b.size))continue
      const arc=clamp(.092+amount*.243+Math.abs(y-this.y)*.17,.146,.49)
      let clear=true
      for(let k=1;k<7;k++){
        const f=k/7, px=mix(this.x,x,f),pz=mix(this.z,z,f)
        const py=mix(this.y,y,f)+4*f*(1-f)*arc
        if(py<floorY(px,pz)-.01 || habitat.intersects(px,py+r*.58,pz,r*.87) ||
            Math.hypot(px-other.x,pz-other.z)<(this.size+other.size)*.407){clear=false;break}
      }
      if(!clear)continue
      const pitch=Math.abs(grade(x,z,t,.301*this.size))+Math.abs(grade(x,z,t+Math.PI*.5,.246*this.size))
      if(pitch>.82)continue
      const score=-Math.abs(distance(to,goal)-(stalk?.605*this.size:0))-.26*Math.abs(deviation)-.22*pitch
      if(score>best){
        best=score
        candidate={from,to,elapsed:0,duration:Math.sqrt(8*arc/16.8)/.64,arc}
      }
    }
    return candidate
  }
  private choosePatch(habitat:Habitat,other:Dart,why:Intent,life:Understory){
    let high=-Infinity,best:Location|undefined
    const r=this.rand
    for(let i=0;i<22;i++){
      const a=this.yaw+(r()-.5)*(i<7?2.45:6.28),d=.42+1.15*r()
      const x=this.x+d*Math.sin(a),z=this.z+d*Math.cos(a)
      if(!habitat.allows(x,z,this.size*.38))continue
      const p={x,y:floorY(x,z),z}
      const space=distance(other,p)
      if(space<.55*(this.size+other.size))continue
      const dark=habitat.shelter(x,z)
      let score=r()*.55-.069*Math.abs(angle(this.yaw,a))+.145*clamp(space)
      if(why==='moisten')score+=life.moss.at(x,z)*3.31-.63*poolEdge(x,z)
      else if(why==='shelter')score+=dark-.27*z
      else {
        score+=.16*smooth(-.2,.82,z)+.24*p.y-.25*dark
        // A frog revisits patches disturbed by previous movements.
        for(const t of life.traces)if(t.type==='alarm'&&distance(t,p)<.65)score-=t.strength*.64
      }
      if(score>high){high=score;best=p}
    }
    return best
  }
  private decide(dt:number,life:Understory,weather:Climate,habitat:Habitat,bugs:Woodlouse[],other:Dart,report:Report){
    const r=this.rand
    if(this.cool>0){
      this.set('digest','Swallowing','The last catch has relieved its hunger. It presses its eyes down to help swallow.')
      this.lookAt=0;this.elevation=.04;return
    }
    const moisture=life.moss.at(this.x,this.z)
    const damp=moisture>.764||this.intent==='hydrate'&&moisture>.64
    const sleep=weather.day<.27||this.energy<.15||this.rest>0
    const thirsty=this.hydration<.28||(this.intent==='hydrate'&&this.hydration<.73)
    const moving=!sleep&&!thirsty&&this.hunger>.379?this.eyes(habitat,bugs,weather,life,dt):undefined
    const old=this.intent, previous=this.target
    this.target=undefined
    const patch=(why:Intent)=>old===why&&previous?previous:this.choosePatch(habitat,other,why,life)
    if(sleep){
      this.prey=undefined
      if(habitat.shelter(this.x,this.z)<.435&&this.energy>.056&&this.rest<=0){
        this.set('shelter','Seeking shelter',weather.day<.27?'Fading daylight sends it towards the cover of roots.':'After several jumps it needs a sheltered pause.')
        this.target=patch('shelter')
      }else{
        this.set('rest','Resting',weather.day<.27?'In dim light it is harder to track prey. It rests under cover.':'A quiet interval lets its hind legs recover.')
        this.elevation=-.12;this.lookAt=0
        if(this.energy<.15&&this.rest<=0)this.rest=4+r()*5
        return
      }
    }else if(thirsty){
      this.prey=undefined
      if(damp||moisture>.641&&this.hydration<.1) {
        const bank=poolEdge(this.x,this.z)<.72
        this.set('hydrate','Taking up water',weather.rain>.31?
          'Rain has soaked the litter. Water passes through the thin skin of its belly.':bank?
          'Wet moss at the pool margin lets it absorb water through its skin.':
          'This patch of moss is holding enough water for the frog to absorb it through its skin.')
        if(old!=='hydrate')report(this.id,'rest',bank?'A dart frog settles on the wet bank.':'A dart frog stops to absorb water from the moss.')
        this.elevation=-.17
        return
      }
      this.set('moisten','Seeking wet moss','Warm air is drying its skin. It searches for a wetter patch of ground.')
      this.target=patch('moisten')
    }else if(this.prey&&this.hunger>.379){
      const d=distance(this,this.seen)
      const ant=this.prey instanceof Ant
      const animal=ant?'ant':'woodlouse'
      this.set('stalk',moving?(ant?'Stalking an ant':'Stalking a woodlouse'):'Watching the last movement',moving?
        'A moving speck is inside its field of view. It turns to line up a strike.':
        'The '+animal+' stopped or slipped out of sight. Its last position is still fresh.')
      if(this.callout<=0&&moving&&d<1.78){
        this.callout=6.6;report(this.id,'hunt',ant?'A dart frog fixes its gaze on a foraging ant.':'A dart frog turns towards a moving woodlouse.')
      }
      this.aim=bearing(this,this.seen)
      this.lookAt=clamp(angle(this.yaw,this.aim),-.49,.49)
      this.elevation=clamp(Math.atan2(this.seen.y-this.y-.16,d)*.51,-.26,.12)
      if(d<this.size*.81){
        if(moving&&this.quiet<0&&Math.abs(angle(this.yaw,this.aim))<.082&&d>=.323*this.size&&this.pace<.47){
          const lip={x:this.x+.32*this.size*Math.sin(this.yaw),y:this.y+.18*this.size,z:this.z+.32*this.size*Math.cos(this.yaw)}
          if(this.behindFruit(lip,moving,life,.026)){
            this.set('stalk','Watching the fig','The fruit blocks a direct strike. It waits for the '+animal+' to move into the open.')
            return
          }
          this.attack={prey:this.prey,progress:0,tested:false,site:{...this.seen}}
          this.reach=d/this.size
          this.targetY=(this.seen.y+.045-this.y)/this.size
          this.set('strike','Striking','The '+animal+' is close enough for a snap of the tongue.')
        }else if(d<this.size*.323&&this.quiet<0) {
          this.prey=undefined;this.memory=0;this.pace=-.01
          this.target=patch('move')
        }
        if(!this.target)return
      }else this.target=this.seen
    }else {
      this.prey=undefined
      if(this.pace<0){
        this.set('move','Changing perch',this.hunger>.379?'No prey is moving within view. It searches from a different angle.':'It moves away from its last landing and tests a new patch of moss.')
        this.target=patch('move')
      }else {
        this.set('watch',this.hunger>.379?'Watching the litter':'On the moss',this.hunger>.379?'It waits for movement. A still woodlouse can escape its notice.':'It has enough food for now. The damp ground slows water loss.')
        if(this.scan<0){
          this.scan=.77+r()*2.9
          this.lookAt=(r()-.5)*.84
          this.elevation=-.19+r()*.32
          if(r()<.37)this.aim=this.yaw+this.lookAt*.78
        }
        return
      }
    }
    if(!this.target||this.pace>.04||this.quiet>0)return
    const jump=this.landing(habitat,other,this.target,this.intent==='stalk',life,bugs)
    if(!jump){this.target=undefined;this.pace=.37+r()*.58;this.prey=undefined;return}
    this.aim=bearing(this,jump.to)
    if(Math.abs(angle(this.yaw,this.aim))>.39) {
      // Grounded turns are made in small, planted steps.
      this.target=jump.to
      return
    }
    this.target=undefined
    this.leap=jump
    this.travel=distance(jump.to,this)/this.size
    this.lookAt=0
    this.leaps++
  }

  private advanceLeap(dt:number,life:Understory) {
    const jump=this.leap!
    jump.elapsed+=dt
    const h=this.hop=clamp(jump.elapsed/jump.duration)
    const f=flight(jump)
    const a=jump.from,b=jump.to
    this.x=mix(a.x,b.x,f);this.z=mix(a.z,b.z,f)
    this.y=mix(a.y,b.y,f)+4*f*(1-f)*jump.arc
    if(h>=1){
      this.stepDistance+=this.travel
      this.energy=clamp(this.energy-.046*this.travel-.022)
      this.hunger=clamp(this.hunger+.019*this.travel)
      life.deposit('alarm',this,.49+.41*this.travel,this.variant)
      this.pace=this.intent==='stalk'?.33+this.rand()*.47:this.intent==='move'?3.57+this.rand()*6.67:.66+this.rand()*1.23
      this.hop=0
      this.leap=undefined
      this.think=.041
    }
  }

  private snap(dt:number,life:Understory,bugs:Woodlouse[],report:Report) {
    const a=this.attack!,b=a.prey
    const ant=b instanceof Ant
    const alive=ant?this.colony.ants.includes(b):bugs.includes(b)
    const t=a.progress+=dt/.284
    this.strike=smooth(0,.42,t)*(1-smooth(.46,.93,t))
    if(t>=.387&&!a.tested){
      a.tested=true
      // The tip travels to the last observed position. An escaping animal
      // can move beyond the sticky pad or close its armour before impact.
      const pad=((ant?.021:.011)*this.size+.078*b.size)*(.91+.09*this.energy)
      if(!b.captive&&!b.covered&&!b.tunnel&&alive&&distance(b,a.site)<pad&&b.curl<.41&&distance(this,b)<.87*this.size){
        a.grip={x:b.x,y:b.y,z:b.z}
        b.captive=this.variant+1
        if(ant)this.colony.grab(b)
        else{
          b.state='Caught';b.reason='A dart frog has caught it on the tip of its tongue.'
          b.mode='caught';b.speed=0;b.eating=false
        }
      }else{
        this.missed++
        life.deposit('alarm',a.site,.545,this.variant)
        if(ant){
          if(!b.captive&&alive)b.brushedBy(this)
          report(this.id,'escape','A foraging ant slips past the frog’s tongue.')
        }else if(b.covered)report(b.id,'escape','A falling leaf hides a woodlouse as a frog strikes.')
        else if(!b.captive&&alive&&distance(b,a.site)<b.size*.241){
          const v=bearing(b,a.site),s=b.size
          a.glance={x:a.site.x+Math.sin(v)*s*.247,y:a.site.y+s*.105,z:a.site.z+Math.cos(v)*s*.247}
          const closed=b.brushedBy(this)
          report(b.id,'escape',closed?'A woodlouse rolls up as a frog’s tongue slips off its shell.':'A woodlouse slips free and runs for cover.')
        }else report(this.id,'escape','A woodlouse evades the frog’s tongue.')
      }
    }
    if(a.grip&&!ant) {
      // Transport, never resize, the captured animal. The pose solver
      // pins this trajectory to the tongue and the moving jaw.
      const swallowed=smooth(.464,.903,t)
      b.x=mix(a.grip.x,this.x+Math.sin(this.yaw)*.142*this.size,swallowed)
      b.z=mix(a.grip.z,this.z+Math.cos(this.yaw)*.142*this.size,swallowed)
      b.y=mix(a.grip.y,this.y+this.size*.195,swallowed)+.152*swallowed*(1-swallowed)
    }
    if(t>=1){
      if(b.captive===this.variant+1&&alive){
        if(ant)this.colony.swallow(b)
        else bugs.splice(bugs.indexOf(b),1)
        this.eaten++
        this.mass+=b.biomass
        this.hunger=clamp(this.hunger-(ant?.098*b.size/.089:.49*b.fullSize/.27))
        this.hydration=clamp(this.hydration+(ant?.019:.084))
        this.cool=ant?1.87:2.16
        report(this.id,'capture',ant?'A dart frog snatches a worker from the ant trail.':'A dart frog catches and swallows a woodlouse.')
      }
      this.strike=0;this.attack=undefined;this.prey=undefined;this.memory=0
      this.pace=3.18+this.rand()*4.19;this.think=0
    }
  }

  step(dt:number,life:Understory,weather:Climate,habitat:Habitat,bugs:Woodlouse[],other:Dart,report:Report) {
    this.hunger=clamp(this.hunger+dt*(.0031+.0083*weather.day))
    const wet=life.moss.at(this.x,this.z)
    const intake=this.hop===0?.064*smooth(this.intent==='hydrate'?.562:.741,.836,wet):0
    this.hydration=clamp(this.hydration+dt*(intake+.0026*habitat.shelter(this.x,this.z)-weather.day*.0051))
    this.energy=clamp(this.energy+dt*(this.intent==='rest'?.057:.018))
    const waste=Math.min(this.mass,dt*.0033)
    life.compost+=waste;this.mass-=waste
    this.cool-=dt;this.callout-=dt;this.quiet-=dt;this.rest-=dt;this.pace-=dt;this.think-=dt;this.scan-=dt
    if(this.attack)this.snap(dt,life,bugs,report)
    else if(this.leap)this.advanceLeap(dt,life)
    else if(this.think<=0){
      const interval=.068+this.rand()*.052
      this.decide(interval,life,weather,habitat,bugs,other,report)
      this.think=interval
    }
    const error=angle(this.yaw,this.aim)
    this.turn=approach(this.turn,clamp(error*6.66,-3.35,3.35),dt*16)
    const change=clamp(this.turn*dt,-Math.abs(error),Math.abs(error))
    this.yaw+=change
    if(!this.leap)this.stepDistance+=Math.abs(change)*.209
    const ease=1-Math.exp(-dt*12.7)
    this.slope=mix(this.slope,-grade(this.x,this.z,this.yaw,.28*this.size)*(1-smooth(.04,.18,this.y-floorY(this.x,this.z))),ease)
    this.roll=mix(this.roll,grade(this.x,this.z,this.yaw+Math.PI*.5,.235*this.size)*(1-smooth(.04,.2,this.y-floorY(this.x,this.z))),ease)
    this.look=mix(this.look,this.attack?0:this.lookAt,ease)
    this.pitch=mix(this.pitch,this.attack?-.161:this.elevation,ease)
    this.alert=mix(this.alert,this.prey?.93:this.intent==='rest'?.11:this.intent==='watch'?.46:.59,ease)
    this.respiration+=dt*(4.31+3.06*this.alert+1.26*Math.sin(weather.time*.71+this.variant)+this.hop*3.1)
    this.breath=.53+.36*Math.sin(this.respiration)+.095*Math.sin(2.07*this.respiration)
    this.eyelid-=dt
    if(this.eyelid<-.18)this.eyelid=2.81+this.rand()*6.1
    this.blink=Math.max(smooth(.063,0,Math.abs(this.eyelid)),
      smooth(.29,.01,Math.abs(this.cool-1.63)),this.intent==='rest'?.61:0)
  }
}
