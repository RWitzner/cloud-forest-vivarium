import { Group } from 'three'
import { clamp, floorY, mix, poolEdge, random, smooth, WATER } from '../world/terrain'
import type { Habitat, Location } from '../world/habitat'
import { insect } from './morpho/body'
import type { footing } from './morpho/grip'
import { paintWings } from './morpho/wings'

type FallenFruit = Location & { amount:number, ripeness?:number, size?:number, wind?:number }
type Falling = Location & {leaf?:boolean}
type Perch = Habitat['perches'][number]
type Threat = Location & { size?:number, hop?:number }
type Report = (id:string,text:string)=>void
type Blocked = (x:number,y:number,z:number,sight?:boolean)=>boolean
type Mode = 'search' | 'escape' | 'approach' | 'sip' | 'shelter' | 'settled'
const {abs,atan2,cos,exp,hypot,max,min,PI,sin}=Math
const TAU=2*PI
const exits=[
  [0,1,0],[0,.71,.71],[0,-.71,.71],[0,0,1],[0,0,-1],[0,-1,0],
  [1,0,0],[-1,0,0],[.71,0,.71],[-.71,0,.71],[.71,.71,0],[-.71,.71,0],
]
const separation = (a:Location,b:Location)=>hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const wetFloor = (x:number,z:number)=>max(WATER,floorY(x,z))

/**
 * A short-range fruit feeder. It remembers one scent and the last place it
 * was startled. Flight, contact, and feeding advance on the ecosystem clock.
 */
export class Morpho {
  readonly root=new Group()
  readonly id:string
  readonly scale:number
  x:number
  y:number
  z:number
  yaw:number
  pitch=.56
  bank=-.21
  hunger:number
  energy:number
  state='Crossing the clearing'
  reason='A burst of wingbeats carries it between patches of sunlight.'
  mode:Mode='search'
  airborne=1
  drink=0
  wingAngle=.32
  flex=-.14
  turn=0
  beat=0

  private readonly rng:()=>number
  private readonly blocked:Blocked
  private readonly report:Report
  private readonly perches:Perch[]
  private readonly feet:number
  private goal:Perch
  private fruit?:FallenFruit
  private avoid?:Location
  private alarm?:Location
  private sidestep?:{x:number,z:number,duck:number,leaf?:boolean}
  private trampled=0
  private lastAlarm=0
  private meal=0
  private lastSip=0
  private gust=0
  private night=false
  private storm=false
  private exposed=false
  private launch=0
  private wingRoom=1
  private tuck=0
  private dry=0
  private clear=0
  private foothold=0
  private scan=0
  private patience=0
  private still=0
  private free=0
  private bask=0
  private spread=0
  private vx:number
  private vy=.07
  private vz:number
  private glide=0
  private coast=0
  private stamina=0
  private phase=0

  constructor(index:number,seed:number,report:Report,blocked:Blocked,perches:Perch[]) {
    this.id='morpho-'+(index+1)
    this.report=report
    this.blocked=blocked
    this.perches=perches
    this.scale=index ? .805 : 1.034
    this.feet=.06*this.scale
    this.root.scale.setScalar(this.scale)
    this.root.name=this.id
    this.rng=random(seed^(0x3461b5+index*0x2135fa))
    const rand=this.rng
    this.x=.32+rand()*.63
    this.z=1.38+rand()*.45
    this.y=3.63+rand()*.96
    this.yaw=-2.71+(rand()-.5)*.51
    this.vx=sin(this.yaw)*1.32
    this.vz=cos(this.yaw)*1.32
    this.energy=.69+rand()*.29
    this.hunger=.29+rand()*.43
    this.goal={x:-1.22-rand()*.72, y:3.26+rand()*1.08,z:.64+rand()*.52}
    this.patience=3.3
    this.free=1.5+rand()*3.2
    this.scan=.75+rand()*.95
    if(index) {
      this.goal=perches[0] ?? this.findPerch()
      this.mode='settled'
      this.x=this.goal.x; this.y=this.goal.y+this.feet; this.z=this.goal.z
      this.vx=this.vy=this.vz=this.airborne=this.bank=this.pitch=0
      this.yaw=this.foothold=1.17+rand()*.48
      this.pitch=this.slope(this.yaw)
      this.bank=this.slope(this.yaw+PI*.5,cos(this.pitch))
      this.still=3.4+rand()*4.1
      this.wingAngle=1.28
      this.bask=.53+rand()
      this.describe()
    }
    this.align()
  }

  private describe() {
    const resting=this.mode==='settled'
    if(this.mode==='escape') {
      this.state='Taking flight'
      this.reason=this.sidestep?.leaf?'A falling leaf crosses its path. It banks away to protect its wings.':
        this.sidestep?'Falling fruit has cut across its path. It banks away to avoid the impact.':
        'A frog has come too close. It beats its wings faster to climb out of reach.'
    } else if(this.mode==='sip') {
      this.state='Drinking fruit juice'
      this.reason='Its proboscis draws sugar from softened fruit to fuel the next flight.'
    } else if(this.mode==='approach') {
      this.state='Following a scent'
      this.reason='Its antennae picked up the scent of fermenting fruit nearby.'
    } else if(resting || this.mode==='shelter') {
      if(this.storm) {
        this.state=resting?'Sheltered from rain':'Seeking shelter'
        this.reason=resting?'Folded wings shed droplets while it waits for the shower to pass.':'Heavy drops make flight difficult. It is looking for a dry foothold.'
      } else if(this.night) {
        this.state=resting?'Roosting':'Finding a roost'
        this.reason=resting?'With its wings closed, the brown markings blend into bark and litter.':'Fading light makes it harder to find food by sight.'
      } else if(resting && this.dry>0) {
        this.state='Warming up'
        this.reason='It needs light and dry wings before it can take off again.'
      } else if(resting) {
        this.state=this.spread>.39?'Basking':'Resting'
        this.reason=this.spread>.39?'It opens its wings in the light to warm its flight muscles.':'Its flight muscles recover as it clings to a sheltered spot.'
      } else {
        this.state='Looking for a perch'
        this.reason='Sustained flight has used up much of its energy.'
      }
    } else if(this.hunger>.48) {
      this.state='Searching for fruit'
      this.reason='Its sugar reserves are low. It samples the air close to the forest floor.'
    } else if(this.coast>.6) {
      this.state='Gliding'
      this.reason='It holds its wings open, letting momentum carry it between wingbeats.'
    } else {
      this.state='Crossing the clearing'
      this.reason='Short bursts of wingbeats carry it between patches of sunlight.'
    }
  }

  // Check a corridor, leaving room at either end for a close landing or a
  // take-off from a real piece of bark, where the body is within a wing's span.
  private open(p:Location,landing=false,sight=false) {
    const length=separation(this,p)
    for(let d=sight?.13:.28;d<length-(sight?.16:landing?.31:0);d+=sight?.12:.22) {
      const t=d/length
      const x=mix(this.x,p.x,t),y=mix(this.y,p.y,t),z=mix(this.z,p.z,t)
      if(this.blocked(x,y,z,sight) || wetFloor(x,z)>y-.08) return false
    }
    return true
  }

  private findPerch(other?:Morpho, danger:Location[]=[]) {
    let pick:Perch|undefined,best=-Infinity
    const rank=(p:Perch,branch:boolean)=>{
      if(other && (separation(other.goal,p)<.73 || separation(other,p)<.65))return
      if(danger.some(f=>separation(f,p)<.98))return
      if(this.blocked(p.x,p.y+.32,p.z))return
      if(this.trampled>0 && this.avoid && separation(this.avoid,p)<.7)return
      const score=(branch?3:0)+this.rng()*1.16-.42*separation(this,p)+(this.open(p,true)?4:0)
      if(score>best) {best=score; pick=p}
    }
    for(const p of this.perches)rank(p,true)
    for(let i=0;i<11 && best<4.2;i++) {
      const x=-2.8+this.rng()*3.86,z=.87+this.rng()*1.34
      const y=floorY(x,z)
      if(poolEdge(x,z)>.38 && !this.blocked(x,y+.08,z))rank({x,y,z},false)
    }
    return pick??{x:-.43,y:floorY(-.43,1.98),z:1.98}
  }

  private explore(other:Morpho,avoid?:Location) {
    const rng=this.rng
    let best=-Infinity, target:Location={x:.16,y:3.45,z:1.53}
    for(let i=0;i<14;i++) {
      const x=-2.54+rng()*5.13,z=.25+rng()*2.01
      const clearance=wetFloor(x,z)+.72
      const y=max(clearance,2.38+rng()*(3.08-1.42*this.hunger))
      const point={x,y,z}
      if(this.blocked(x,y,z) || this.blocked(x+.22,y,z) || this.blocked(x-.22,y,z)) continue
      const dist=separation(this,point)
      const momentum=((x-this.x)*this.vx+(z-this.z)*this.vz)/max(.01,dist)
      const score=rng()*1.35+.48*momentum-.5*abs(dist-2.85)+(this.open(point)?4:0)
        +.22*min(2,separation(point,other))+(avoid?.86*separation(point,avoid):0)
        -(this.hunger>.48 && x>1.17 ? 1:0)
      if(score>best){best=score;target=point}
    }
    this.fruit=undefined
    this.goal=target
    this.mode=avoid?'escape':'search'
    this.patience=avoid?1.26:2.86+rng()*1.81
    this.free=0
  }

  private chooseFood(fruits:FallenFruit[],other:Morpho,frogs:Location[]) {
    let pick:FallenFruit|undefined,best=0
    const point={x:0,y:0,z:0}
    for(const fruit of fruits) {
      if(fruit.amount<.042 || fruit===other.fruit || fruit.y<WATER)continue
      if(separation(other,fruit)<.71 || (other.mode!=='search' && separation(other.goal,fruit)<.7))continue
      if(frogs.some(f=>separation(f,fruit)<.94 && this.open(f,true)))continue
      if(this.trampled>0 && this.avoid && separation(this.avoid,fruit)<.89)continue
      const dist=separation(this,fruit)
      // A faint drift from the falls carries scent farther toward the left.
      const plume=clamp(.53+(fruit.x-this.x)*.31)
      const strength=fruit.amount**.38*(.65+.54*(fruit.ripeness??.72))
      const range=1.04+this.hunger*1.12+strength*(1.12+plume*1.04)
      if(dist>range)continue
      this.gripFruit(fruit,point)
      if(abs(point.z)>2.33 || !this.open(point,true) ||
        this.blocked(point.x,point.y+.14,point.z))continue
      const score=(range-dist)*(.4+strength)
      if(score>best){best=score;pick=fruit}
    }
    return pick
  }

  // The cut face of garden.ts's fig sits off-axis. Follow its local normal
  // as the flesh collapses under the feeding insect.
  private gripFruit(f:FallenFruit,point:Perch) {
    if(f.size===undefined || f.wind===undefined) {
      point.x=f.x;point.y=f.y;point.z=f.z
      return
    }
    const height=f.size*(.58+.42*f.amount)
    const tilt=.38+.25*cos(f.wind), azimuth=f.wind*.29, roll=.14*sin(f.wind)
    const x=sin(azimuth)*sin(tilt)*cos(roll)-cos(azimuth)*sin(roll)
    const y=cos(tilt)*cos(roll)
    const z=cos(azimuth)*sin(tilt)*cos(roll)+sin(azimuth)*sin(roll)
    const contact=.248*height+this.feet+.005
    point.x=f.x+x*contact
    point.y=floorY(f.x,f.z)+.011*f.size+.39*height+y*contact-this.feet
    point.z=f.z+z*contact
    point.slopeX=-x/y
    point.slopeZ=-z/y
  }

  private sense(fruits:FallenFruit[],frogs:Threat[],other:Morpho) {
    if(this.mode==='escape' && this.patience>0)return
    const threat=frogs.find(f=>{
      // Ground roosts have no shielding branch. A leaping frog must be
      // noticed during take-off, while its feet are still in the litter.
      const onBranch=this.mode==='settled' && !this.fruit && this.goal.slopeX!==undefined
      const aloft=this.airborne>.46 && !this.fruit
      const jump=(f.hop??0)>0
      const descent=aloft?clamp(-this.vy*.23,0,.27):0
      if(aloft && !jump && (this.y>f.y+.69+descent || this.vy>.23))return false
      const range=onBranch?.69:aloft?(jump?1.18:.84+descent):.88*(f.size??1)+(jump?.51:0)
      const overFruit=this.mode==='approach' && this.fruit && separation(this,this.fruit)<1.18 &&
        separation(f,this.fruit)<(jump?1.21:.81)
      if(!overFruit && (separation(this,f)>range || this.y>f.y+(jump?1.08:.71+descent)))return false
      return this.open({x:f.x,y:f.y+.23*(f.size??1),z:f.z},true)
    })
    if(threat && this.mode!=='escape') {
      const drinking=this.mode==='sip' && this.drink>.88
      const near=separation(this,threat)<.96
      const where=this.fruit??this
      this.avoid={x:where.x,y:where.y,z:where.z}
      this.alarm={x:threat.x,y:threat.y,z:threat.z}
      this.sidestep=undefined
      this.trampled=12+this.rng()*8
      this.lastSip=max(this.lastSip,this.trampled*.41)
      this.explore(other,threat)
      this.goal.y=max(this.y+1.23,this.goal.y)
      this.gust=.86
      this.glide=this.coast=0
      if((drinking || near) && this.lastAlarm<=0 && other.lastAlarm<9) {
        this.report(this.id,drinking?'A blue morpho darted off a fig as a frog approached.':
          'A blue morpho flared its wings and darted away from a frog.')
        this.lastAlarm=12
      }
      return
    }
    if(this.mode==='settled') {
      if(this.storm || this.night) {
        if(!this.fruit)return
        this.still=0
      } else if(this.dry>0 || this.still>0 || this.energy<.63)return
      this.explore(other)
      if(this.exposed && !this.night && !this.storm) {
        this.report(this.id,'A blue morpho unfolded its wings and left its roost.')
        this.exposed=false
      }
    }
    if(this.mode==='sip' && !this.night && !this.storm)return
    if(this.night || this.storm || this.energy<.15) {
      if(this.mode!=='shelter' || this.patience<=0) {
        this.mode='shelter'
        this.fruit=undefined
        this.goal=this.findPerch(other,frogs)
        this.foothold=(sin(this.yaw)>0?1:-1)*PI*.5+(this.rng()-.5)*.25
        this.patience=7.6
      }
      return
    }
    if(this.mode==='approach' && this.fruit && this.fruit.amount>.005 && this.patience>0) return
    if(this.mode==='shelter' && this.energy<.24 && this.patience>0)return
    if(this.mode!=='search' || this.patience<=0 || separation(this,this.goal)<.48)this.explore(other)
    if(this.hunger>.34 && this.lastSip<=0) {
      const food=this.chooseFood(fruits,other,frogs)
      if(food) {
        this.mode='approach';this.fruit=food
        this.goal={x:food.x,y:food.y,z:food.z}
        this.patience=7.3
      }
    }
  }

  /** Respond to a moving silhouette overhead. The insect knows the current
   * bearing, not the fruit's final landing point. Break sideways before
   * climbing, so the first stroke doesn't meet the falling fruit. */
  private evade(drop:Falling,other:Morpho,frogs:Threat[]){
    if(drop.leaf&&drop.y-this.y>1.31)return
    // A heavier object can overtake a drifting leaf. Interrupt that
    // manoeuvre if a new fruit enters the projected path.
    if(this.mode==='escape' && this.sidestep && (!this.sidestep.leaf || drop.leaf))return
    const h=drop.y-this.y
    if(h<.08||h>2.42)return
    const x=this.x-drop.x,z=this.z-drop.z
    // A roosting morpho ignores distant flutter, but leaves crossing its
    // narrow field overhead can dislodge it even when the light is low.
    const reach=drop.leaf&&this.mode==='settled'?.482:.81
    if(hypot(x+.19*this.vx,z+.19*this.vz)>reach || !this.open(drop,true,true))return
    // Check where the burst will carry both wings. A fruit may fall
    // between an insect and the glass, leaving only one lateral opening.
    const nearby=frogs.filter(f=>separation(f,this)<1.76 && this.y<f.y+.83 && this.open(f,true))
    let best=-Infinity,tx=0,tz=1
    for(let i=0;i<12;i++){
      const a=i*TAU/12,u=sin(a),v=cos(a)
      const q=this.x+u*.58,s=this.z+v*.58
      if(s>2.35||this.blocked(q,this.y+.13,s))continue
      let score=x*u+z*v+.14*(this.vx*u+this.vz*v)+min(.93,hypot(q-other.x,s-other.z))*.23
      for(const f of nearby){
        const dx=f.x-this.x,dz=f.z-this.z
        const reach=clamp(dx*u+dz*v,0,1.08)
        score-=1.31*smooth(1.09,.34,hypot(dx-u*reach,dz-v*reach))
      }
      if(score>best){best=score;tx=u;tz=v}
    }
    this.explore(other,drop)
    // A close, heavy silhouette directly overhead needs an immediate
    // loss of lift. With ground clearance, bank under it instead of
    // spending the first few strokes climbing towards it.
    const duck=drop.leaf?0:smooth(1.91,.96,h)*smooth(.86,.43,hypot(x+.19*this.vx,z+.19*this.vz))*
      smooth(.82,1.53,this.y-wetFloor(this.x,this.z))
    this.sidestep={x:tx,z:tz,duck,leaf:drop.leaf}
    this.gust=.93
    this.coast=this.glide=0
    this.alarm=undefined
    this.describe()
    if(this.lastAlarm<=0){
      this.report(this.id,drop.leaf?'A blue morpho darted around a falling leaf.':'A blue morpho darted aside to avoid a falling fig.')
      this.lastAlarm=8
    }
  }

  private land() {
    this.vx=this.vy=this.vz=0
    this.x=this.goal.x; this.y=this.goal.y+this.feet; this.z=this.goal.z
    this.still=3.1+this.rng()*4.4
    this.glide=this.gust=0
    if(this.fruit) {
      this.mode='sip'
      this.meal=min(this.fruit.amount,.065+this.rng()*.027)
      this.report(this.id,'A blue morpho landed on fallen fruit and began to uncoil its proboscis.')
    } else {
      this.mode='settled'
      if(this.storm || this.night)this.report(this.id,this.storm?
        'A blue morpho folded its wings out of the rain.':'A blue morpho settled on its night roost.')
    }
    this.describe()
  }

  private flight(dt:number,other:Morpho,frogs:Threat[]) {
    const landing=this.mode==='shelter'||this.mode==='approach'
    const dx=this.goal.x-this.x, dz=this.goal.z-this.z
    const flat=hypot(dx,dz)
    const liftOff=landing?.62*smooth(.018,.83,flat):0
    const dy=min(5.87,this.goal.y+(landing?this.feet:0)+liftOff)-this.y
    const dist=max(.001,hypot(dx,dy,dz))
    const speed=hypot(this.vx,this.vy,this.vz)
    if(landing && flat<.006 && abs(dy)<.007 && speed<.085) {
      this.land()
      return
    }

    // Steer with finite acceleration. A last flare trades speed for lift,
    // keeping the tarsi clear of leaf litter until the final descent.
    const maxSpeed=(1.34+this.energy*.45+this.gust*1.39)
    const targetSpeed=landing?min(maxSpeed,dist*(2.82+2.42*smooth(.17,.015,dist))):maxSpeed
    let targetX=dx*targetSpeed/dist, targetZ=dz*targetSpeed/dist
    let targetY=dy*min(landing?5.27:3.13,targetSpeed/dist)
    const closing=landing && flat<.43 && this.y>this.goal.y-.06
    if(landing && flat>.15) targetY=max(targetY,clamp((flat-.35)*.6-1,-1.2,-.55))
    if(this.mode==='shelter' && flat<1 && this.goal.slopeX!==undefined) {
      // Climb to the height of the landing site before crossing a branch.
      // Keep space for a high stroke under the canopy during the flare.
      const height=min(5.83,this.goal.y+.36)
      const approach=smooth(height-.27,height,this.y)
      const margin=smooth(.3,.66,flat)*(1-approach)
      targetX*=1-margin
      targetZ*=1-margin
      if(this.goal.y>4 && this.y>this.goal.y+.16 && this.z<this.goal.z+.22)
        targetZ=max(targetZ,smooth(.23,.04,this.z-this.goal.z)*.89)
    }
    const passing=separation(this,other)
    if(passing<1.04 && !closing) {
      const away=8.31*(1.04-passing)/max(.15,passing)
      targetX+=(this.x-other.x)*away;targetZ+=(this.z-other.z)*away;targetY+=(this.y-other.y)*away
    }
    if(this.launch>0) {
      // Push off with the four long legs before banking away from a perch.
      this.launch-=dt
      const high=smooth(5.4,5.86,this.y)
      targetY=max(targetY,1.63-1.79*high)
      targetX*=.21+.67*high;targetZ*=.21+.67*high
      if(this.z<.74)targetZ=max(targetZ,1.27)
    } else if(!closing) {
      const aheadX=this.x+this.vx*.22,aheadZ=this.z+this.vz*.22
      const y=this.y+this.vy*.22
      const rise=wetFloor(aheadX,aheadZ)-y+.47
      if(rise>0)targetY=max(targetY,min(2,rise*5))
      if(!landing && aheadZ<1.17 && this.vz<1.03 &&
        (this.blocked(aheadX,y,aheadZ-.39) || this.blocked(aheadX,y+.24,aheadZ-.31)
          || this.blocked(aheadX,y-.24,aheadZ-.31)
          || this.blocked(aheadX-.28,y,aheadZ-.31) || this.blocked(aheadX+.28,y,aheadZ-.31))) {
        targetZ=max(1.05+.68*smooth(1,.46,this.z),targetZ)
        if(this.mode==='search')this.patience=0
      }
      if(this.blocked(aheadX,y,aheadZ) || this.clear>0) {
        this.clear-=dt
        // Avoidance chooses an unoccupied sector in front of the antennae.
        // Back out toward the glass if the obvious way over a branch is blocked.
        let score=-Infinity, sx=0, sy=0, sz=1
        for(const [u,v,w] of exits) {
          if(abs(this.z+w*.16)>2.34 || this.y+v*.16>5.92)continue
          if(v<0 && wetFloor(this.x+u*.16,this.z+w*.16)+.09>this.y+v*.16)continue
          if(this.blocked(this.x+u*.046,this.y+v*.046,this.z+w*.046))continue
          if(this.blocked(this.x+u*.16,this.y+v*.16,this.z+w*.16))continue
          if(this.blocked(this.x+u*.39,this.y+v*.39,this.z+w*.39))continue
          const value=.82*w+.64*v+.4*(u*targetX+v*targetY+w*targetZ)
          if(value>score){score=value;sx=u;sy=v;sz=w}
        }
        targetX=sx*1.58;targetZ=sz*1.58;targetY=sy*1.58
        if(this.mode==='search')this.patience=0
      }
    }
    if(this.gust>.36 && this.sidestep && this.clear<=0){
      const force=smooth(.36,.64,this.gust)
      targetY=mix(targetY,.72-2.36*this.sidestep.duck,force)
      targetX=mix(targetX,2.77*this.sidestep.x,force)
      targetZ=mix(targetZ,2.77*this.sidestep.z,force)
    }else if(this.gust>.43 && this.alarm && this.clear<=0) {
      // The first strokes on a flush are nearly vertical. A slower climb can
      // take the insect directly through the arc of a jumping frog.
      const fx=this.x-this.alarm.x,fz=this.z-this.alarm.z
      const distance=max(.2,hypot(fx,fz))
      const force=smooth(.43,.73,this.gust)
      targetY=mix(targetY,2.61,force)
      targetX=mix(targetX,fx/distance,force)
      targetZ=mix(targetZ,fz/distance,force)
    }
    // After clearing the falling object, trade forward thrust for height
    // if the frog is still growing in the field of view.
    let flare=0
    if(this.mode==='escape' && this.sidestep && this.gust<.81){
      for(const f of frogs){
        const height=this.y-f.y
        if(height>.97 || separation(f,this)>1.47)continue
        const d=hypot(this.x+.23*this.vx-f.x,this.z+.23*this.vz-f.z)
        flare=max(flare,smooth(1.11,.57,d)*smooth(.97,.56,height)*smooth(.81,.64,this.gust))
      }
      if(flare>0){
        targetX*=1-.76*flare;targetZ*=1-.76*flare
        targetY=max(targetY,2.54*flare)
      }
    }
    const turn=atan2(targetX,targetZ)-this.yaw
    let yawError=atan2(sin(turn),cos(turn))
    if(this.mode==='shelter') {
      // Align along the grain so the four tarsi straddle a slender twig.
      const aim=this.foothold-this.yaw
      yawError=mix(yawError,atan2(sin(aim),cos(aim)),smooth(1.02,.16,dist))
    }
    const steering=clamp(yawError*2.41,-3.9,3.9)
    const burst=this.sidestep?this.sidestep.duck*smooth(.57,.71,this.gust):0
    const brake=landing?7.31:3.52+2.01*burst
    this.yaw+=steering*dt*(this.mode==='shelter'?1:smooth(.025,.31,flat))
    this.turn=mix(this.turn,steering/3.9,1-exp(-8*dt))

    // Alternate force-producing strokes with opportunistic glides. Integrate
    // vertical motion from lift and weight.
    this.free+=dt
    if(!landing && this.free>1.11 && speed>1.23 && abs(yawError)<.58 && targetY<.3 && this.gust<=0) {
      this.glide=.28+this.rng()*.63
      this.free=-this.rng()*1.57
    }
    if(closing || this.gust>.1 || targetY>.41 || speed<.93)this.glide=0
    this.glide-=dt
    this.coast=mix(this.coast,this.glide>0?1:0,1-exp(-10*dt))
    this.stamina=mix(this.stamina,clamp(.3+targetY*.53+abs(this.turn)*.47+this.gust*.55),1-exp(-5*dt))
    const hz=(4.17+this.stamina*1.69+(this.scale<1?.52:0))
    this.phase=(this.phase+dt*TAU*hz*(1-this.coast*.76))%TAU
    const stroke=-cos(this.phase)*(1-this.coast)
    const ground=wetFloor(this.x,this.z)
    let space=this.y-ground
    // A downstroke can reach a frog's back well after the body clears
    // its head. Shorten it on a low pass, including while climbing.
    for(const f of frogs){
      const size=f.size??1
      if(this.y-f.y>1.08*size)continue
      const d=hypot(this.x-f.x,this.z-f.z)
      const reach=.482*size+.407*this.scale
      if(d<reach+.17)space=min(space,this.y-f.y-.429*size+1.16*smooth(reach-.129,reach+.17,d))
    }
    const low=landing?smooth(.02,.48,dist):1
    const thrust=1+stroke*.16*low
    const gravity=10.6
    const lift=clamp(gravity+(targetY-this.vy)*brake,0,gravity+9.3+this.gust*6.2)
    const plunge=lift*(1+.79*stroke*low)-gravity-this.coast*.98
    this.vy+=plunge*dt
    this.vx+=clamp((targetX*thrust-this.vx)*brake,-8,8)*dt
    this.vz+=clamp((targetZ*thrust-this.vz)*brake,-8,8)*dt
    this.gust=max(0,this.gust-dt)
    const px=clamp(this.x+this.vx*dt,-5.43,5.43)
    const pz=clamp(this.z+this.vz*dt,-2.34,2.34)
    const py=clamp(this.y+this.vy*dt,wetFloor(px,pz)+this.feet,5.92)
    if(!closing && this.blocked(px,py,pz) && !this.blocked(this.x,this.y,this.z)) {
      // Retain tangential momentum along a leaf or branch on contact.
      if(!this.blocked(this.x,py,this.z)) {
        this.y=py;this.vx*=-.3;this.vz*=-.3
      } else {
        this.vy*=-.3
        if(!this.blocked(px,this.y,pz) && this.y>wetFloor(px,pz)+this.feet) {
          this.x=px;this.z=pz
        }else {
          this.vx*=-.3;this.vz*=-.3
        }
      }
      this.clear=.27
      if(this.mode!=='escape')this.patience=0
    } else {
      this.x=px;this.y=py;this.z=pz
    }

    this.airborne=mix(this.airborne,low,1-exp(-10*dt))
    this.beat=sin(this.phase)*this.airborne*(1-this.coast)
    // Keep the first strokes high over bark and fruit. Probe under both
    // wings so a pass along a twig also shortens the downstroke.
    const wx=.31*this.scale*cos(this.yaw),wz=-.31*this.scale*sin(this.yaw)
    const under=this.y-.234*this.scale
    const amongBranches=this.z<1.04 || this.y>4.16
    const narrow=amongBranches && (this.blocked(this.x+wx,this.y,this.z+wz)
      || this.blocked(this.x-wx,this.y,this.z-wz)
      || this.blocked(this.x+.21,this.y+.13,this.z-.31)
      || this.blocked(this.x-.21,this.y+.13,this.z-.31))
    const nearBranch=amongBranches && (this.blocked(this.x+wx,under,this.z+wz)
      || this.blocked(this.x-wx,under,this.z-wz) || this.blocked(this.x,under,this.z))
    this.tuck=narrow?1:max(0,this.tuck-5.3*dt)
    this.wingRoom=flare>.1 || this.tuck>0 || nearBranch || this.launch>0 || this.gust>.51 || (this.mode==='shelter' && flat<.58) ?
      0 : min(1,this.wingRoom+dt*4.8)
    const clearance=min(this.wingRoom,clamp((space-.09)/(.45*this.scale)))
    const targetPitch=.40+.23*this.stamina+clamp(this.vy*.21,-.37,.32)-.23*this.coast
    const tilt=low<1 ? this.slope(this.yaw):0
    const lean=low<1 ? this.slope(this.yaw+PI*.5,cos(tilt)):0
    this.pitch=mix(this.pitch,mix(tilt,targetPitch+.078*this.beat,low),1-exp(-9*dt))
    this.bank=mix(this.bank,mix(lean,-this.turn*.65*clearance,low),1-exp(-7*dt))
    const lowerLimit=.47+.64*this.tuck-1.43*clearance+.62*abs(this.bank)
    const strokeAngle=.31+sin(this.phase)*(1.02+this.stamina*.106)
    const soaring=.17+.13*abs(this.turn)+.08*sin(this.phase)
    const angle=mix(1.33,mix(strokeAngle,soaring,this.coast),low)
    this.wingAngle+=clamp(clamp(max(lowerLimit,angle),-.95,1.456)-this.wingAngle,-40*dt,40*dt)
    this.flex=stroke*.79*low
    this.energy=clamp(this.energy-dt*(.014+.019*this.stamina)*(1-.69*this.coast))
  }

  private slope(a:number,projection=1) {
    if(this.goal.slopeX!==undefined || this.goal.slopeZ!==undefined) {
      return atan2(((this.goal.slopeX??0)*sin(a)+(this.goal.slopeZ??0)*cos(a))*projection,1)
    }
    if(abs(this.goal.y-floorY(this.goal.x,this.goal.z))>.021)return 0
    const dx=.042*sin(a), dz=.042*cos(a)
    return clamp(atan2(floorY(this.x+dx,this.z+dz)-floorY(this.x-dx,this.z-dz),.084),-.42,.42)
  }

  private grip(dt:number,time:number,day:number) {
    this.x=this.goal.x;this.z=this.goal.z;this.y=this.goal.y+this.feet
    const easing=1-exp(-12*dt)
    this.pitch=mix(this.pitch,this.slope(this.yaw),easing)
    this.bank=mix(this.bank,this.slope(this.yaw+PI*.5,cos(this.pitch)),easing)
    this.airborne*=1-easing
    this.beat*=1-easing
    this.turn*=1-easing
    this.flex*=1-easing
    this.coast=0
    this.energy=clamp(this.energy+dt*(this.mode==='sip'?.068:.035))
    this.still-=dt
    this.bask-=dt
    if(this.bask<0) {
      this.spread=this.spread>.12?0:.65+this.rng()*.35
      this.bask=this.spread>0?1.4+this.rng()*3:2.8+this.rng()*6.3
    }
    if(this.night || this.storm)this.spread=0
    const open=this.spread*day*(this.mode==='sip'?.62:1)
    const settled=mix(1.444,.26,open)+.024*sin(time*2.36+this.yaw)
    this.wingAngle=mix(this.wingAngle,settled,1-exp(-3.2*dt))
  }

  // An insect leaving a branch or fruit folds its feet from their last grip.
  // Search for a fresh foothold only as the legs come within reach.
  get reaching(){
    return this.mode==='settled'||this.mode==='sip'||
      ((this.mode==='approach'||this.mode==='shelter')&&
        abs(this.y-this.goal.y-this.feet)<.03*this.scale&&
        hypot(this.x-this.goal.x,this.z-this.goal.z)<.06*this.scale)
  }

  get restingOn(){
    if(this.fruit)return this.fruit
    if(this.goal.slopeX!==undefined)return 'branch'
  }

  align() {
    this.root.position.set(this.x,this.y,this.z)
    this.root.rotation.set(-this.pitch,this.yaw,this.bank,'YXZ')
  }

  tick(dt:number,time:number,day:number,rain:number,fruits:FallenFruit[],frogs:Threat[],other:Morpho,drop?:Falling) {
    const holding=this.mode==='settled' || this.mode==='sip'
    this.patience-=dt;this.trampled-=dt;this.scan-=dt;this.lastSip-=dt;this.lastAlarm-=dt
    this.storm=rain>(this.storm?.18:.37)
    this.night=day<(this.night?.4:.23)
    if(!this.exposed && (this.night || this.storm)) {
      this.exposed=true
      this.dry=.7+this.rng()*3.72
    }
    if(!this.storm && !this.night) {
      this.dry=max(0,this.dry-dt*(.22+day*.78))
      if(!holding)this.exposed=false
    }
    this.hunger=clamp(this.hunger+dt*(.0025+.0042*this.airborne))
    if(this.fruit && (!fruits.includes(this.fruit) || this.fruit.amount<=.001 || this.fruit.y<WATER)) {
      this.explore(other)
      this.describe()
    }
    // A rapid expansion in the visual field interrupts the slower olfactory scan.
    const looming=this.mode!=='escape' && frogs.some(f=>
      (f.hop??0)>0 && this.y<f.y+1.12 && abs(f.x-this.x)<1.07 && abs(f.z-this.z)<1.07)
    if(this.scan<=0 || looming) {
      this.sense(fruits,frogs,other)
      this.describe()
      this.scan=this.fruit?.041+this.rng()*.048:.091+this.rng()*.085
    }
    if(drop)this.evade(drop,other,frogs)
    if(this.fruit)this.gripFruit(this.fruit,this.goal)
    if(this.mode==='settled' || this.mode==='sip')this.grip(dt,time,day)
    else {
      if(holding) {
        this.phase=PI-Math.asin(clamp((this.wingAngle-.31)/1.07,-1,1))
        this.launch=.23
        this.vy=this.mode==='escape'&&this.sidestep ? .72 : this.gust>.4?1.91:.56
      }
      this.flight(dt,other,frogs)
    }
    this.drink=mix(this.drink,this.mode==='sip'?1:0,1-exp(-5.3*dt))
    if(this.mode==='sip' && this.fruit && this.drink>.88) {
      const amount=min(this.meal,this.fruit.amount,.0108*dt)
      this.fruit.amount-=amount
      this.hunger=clamp(this.hunger-amount*5.8)
      this.meal-=amount
      if(this.meal<=.0001 || this.fruit.amount<.001) {
        this.mode='settled'
        this.lastSip=14+this.rng()*12
        this.still=1.28+this.rng()*1.87
        this.describe()
      }
    }
  }
}

export function createMorphos(seed:number,emit:Report,blocked:Blocked,perches:Perch[]=[]) {
  const root=new Group()
  root.name='Blue morphos'
  const makeWings=paintWings()
  const animals=[0,1].map(index=>new Morpho(index,seed,emit,blocked,perches))
  const rigs=animals.map((a,i)=>{
    const wings=makeWings(i),body=insect(i)
    a.root.add(...wings.objects,...body.objects)
    root.add(a.root)
    const pose=(time:number,day:number)=>{
      wings.pose(a.wingAngle,.057*a.turn*a.airborne,a.flex,day)
      body.pose(time,a.airborne,a.drink,a.beat,a.turn)
    }
    pose(0,1)
    return {pose,grip:body.grip}
  })
  function plant(test:ReturnType<typeof footing>){
    for(let i=0;i<animals.length;i++)rigs[i].grip(test(animals[i]),animals[i].drink)
  }
  return {root,animals,plant,update(dt:number,time:number,day:number,rain:number,fruits:FallenFruit[],frogs:Threat[],pose=true,drop?:Falling) {
    for(let i=0;i<animals.length;i++) {
      animals[i].tick(dt,time,day,rain,fruits,frogs,animals[1-i],drop)
      if(pose) {
        animals[i].align()
        rigs[i].pose(time,day)
      }
    }
  }}
}
