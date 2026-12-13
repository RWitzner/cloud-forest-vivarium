import { clamp, floorY, mix, poolEdge, random, smooth } from '../world/terrain'
import type { Habitat, Location } from '../world/habitat'
import { bite, probeLeaf, withinReach } from './leaf'
import { angle, approach, bearing, Climate, distance, grade, type Litter, type Report, Understory } from './cycles'

export const capacity=18
export interface Predator extends Location {id:string,hop:number,yaw:number,travel:number,size:number,intent?:string}
export type Tunnel=[number,number,number][]
export type IsopodMode='explore'|'graze'|'approach'|'bolt'|'curl'|'shelter'|'rest'|'caught'|'tunnel'|'brood'|'emerge'
export class Woodlouse {
  readonly index:number
  readonly id:string
  readonly fullSize:number
  x:number
  y:number
  z:number
  yaw:number
  pitch=0
  roll=0
  distance=0
  speed=0
  hunger:number
  age:number
  size:number
  water:number
  biomass:number
  curl=0
  state='Foraging'
  reason='It samples the leaf litter with its antennae.'
  mode:IsopodMode='explore'
  hidden=0
  covered=false
  tunnel?:Tunnel
  food?:Litter
  eating=false
  intent=0
  heading:number
  wait=0
  guard=0
  fed=0
  warn=0
  captive=0
  position=0
  destination=0
  since=0
  reproduction=0
  brood=0
  mother?:Woodlouse
  alarm=0
  private behavior:()=>number
  private aligning=false
  private facing=0
  private passage=0
  private effort=0
  private pressing=0
  private obstructed?:Litter
  private crowded?:{food?:Litter,rest:number,until:number}
  private turning=0
  private lastX=0
  private lastZ=0

  // Soft ground cover can give way at the sides. Reserve enough space
  // between rocks and roots to turn the full length of a rigid shell.
  get turningRadius(){return this.fullSize*.54}

  constructor(index:number,p:{x:number,z:number},seed:number,young=false,tunnel?:Tunnel){
    this.index=index
    this.id='isopod-'+index
    const r=this.behavior=random(seed+Math.imul(index,150377))
    this.tunnel=tunnel
    this.x=p.x;this.z=p.z;this.y=floorY(p.x,p.z)
    this.yaw=this.heading=r()*Math.PI*2
    this.age=young?0:29+r()*116
    this.hunger=.29+r()*.52
    this.water=.47+r()*.49
    this.fullSize=tunnel?.221+r()*.023:.233+r()*.078
    this.size=this.fullSize*(young?.212:1)
    this.biomass=young?.053:.103+r()*.071
    this.reproduction=young?46:10+r()*28
    if(tunnel){
      this.mode='tunnel'; this.position=.23+r()*.53
      this.destination=this.position<.5?.7:.28
      this.yaw=Math.sign(this.destination-this.position)*Math.PI/2
      this.at(this.position)
    }
  }
  private set(mode:IsopodMode,state:string,reason:string){
    this.mode=mode; this.state=state; this.reason=reason
  }
  brace(){
    this.set('brood','Raising her abdomen','With food in reserve and space behind her, she braces her legs to let a young woodlouse out.')
    this.heading=this.yaw
    this.wait=2.23
    this.food=undefined
    this.passage=0
    this.eating=this.aligning=false
  }
  emerge(mother:Woodlouse,yaw:number) {
    this.mother=mother
    this.yaw=this.heading=yaw
    this.set('emerge','Leaving the brood pouch','The young woodlouse feels for the ground between its mother’s hind legs. Its new shell is pale and soft.')
  }
  repulsed(guard:{x:number,z:number}){
    if(this.captive||this.tunnel||this.mode==='emerge'||this.mode==='brood')return
    this.food=undefined
    this.eating=this.aligning=false
    this.passage=0
    if(this.curl>.05||this.guard<=0&&Math.abs(angle(this.yaw,bearing(guard,this)))>1.82){
      this.guard=1.073+this.behavior()
      this.speed=0
      this.set('curl','Closing its armour','An ant soldier touched its shell. It tucks its soft legs and antennae away.')
    }else{
      this.heading=bearing(guard,this)+.397*(this.behavior()-.5)
      this.wait=.856+this.behavior()*.56
      this.intent=.24
      this.set('bolt','Retreating','An ant soldier at the entrance blocked its path.')
    }
  }
  /** Tactile alarm bypasses the slower antenna and scent sampling. */
  brushedBy(frog:Predator){
    this.food=undefined
    this.eating=this.aligning=false
    this.warn=12
    this.passage=0
    const away=bearing(frog,this)
    if(this.curl>.05||this.guard<=0&&Math.abs(angle(this.yaw,away))>1.17){
      this.guard=1.42+this.behavior()*1.24
      this.speed=0
      this.set('curl','Closing its armour','The tongue glanced off its plates. It tucks its legs and antennae inside the shell.')
      return true
    }
    this.heading=away+.56*(this.behavior()-.5)
    this.wait=1.24+this.behavior()*.56
    this.intent=.29
    this.set('bolt','Escaping a strike','The tongue slipped on its shell. It runs for cover.')
    return false
  }
  /** After touching bark or an impassable cluster of shells, test for
   * space within antenna range. Remember that turn until the legs have
   * advanced or scent will pull the animal straight back into the wall. */
  private feel(life:Understory,habitat:Habitat,predators:Predator[],all:Woodlouse[]){
    const tip=this.fullSize*.35
    let best=-Infinity,course=this.yaw+Math.PI
    for(let i=0;i<16;i++){
      const a=this.yaw+Math.PI/8*i
      const dx=Math.sin(a),dz=Math.cos(a)
      let value=.41*Math.cos(a-this.heading)+.25*Math.cos(a-this.yaw)
      // A tight root can obstruct the very first step even when the
      // space on its far side is clear to the tips of the antennae.
      if(!habitat.allows(this.x+.002*dx,this.z+.002*dz,tip,this.turningRadius)||
          !habitat.allows(this.x+dx*tip,this.z+dz*tip,.44*tip))continue
      for(const depth of [.14,.39,.74]){
        const x=this.x+this.size*dx*depth,z=this.z+this.size*dz*depth
        if(!habitat.allows(x,z,tip,this.turningRadius)||!habitat.allows(x+dx*tip,z+dz*tip,tip*.44)){
          value-=depth<.2?18:depth<.5?7:2
          break
        }
        const avoid=(b:Location,r:number,weight:number)=>{
          const d=Math.hypot(x-b.x,z-b.z)
          value-=weight*smooth(r+this.size*.28,r-this.size*.03,d)
        }
        for(const b of all)if(b!==this&&!b.tunnel&&!b.captive)avoid(b,.41*(b.size+this.size),2.1)
        for(const f of life.fruit)avoid(f,.47*f.size+.482*this.size,3.8)
        for(const f of predators)if(f.hop<=0)avoid(f,.429*f.size+.41*this.size,3.1)
      }
      if(value>best){best=value;course=a}
    }
    const bolt=this.mode==='bolt'
    if(this.food)this.obstructed=this.food
    this.food=undefined
    this.facing=course
    this.passage=(bolt?.31:.57)+Math.abs(angle(this.yaw,course))/(bolt?5.7:3.58)
    this.effort=0
    this.speed=0
    if(!bolt&&!this.covered)this.set('explore','Feeling for a path','Its antennae met resistance. It turns towards an opening in the litter.')
  }
  /** Several strokes without progress mean a physical obstruction. A
   * displaced forager remembers the crowded food source after turning
   * around. A frog's toes on its shell trigger immediate withdrawal. */
  private yieldSpace(predators:Predator[],all:Woodlouse[]){
    const danger=predators.find(f=>f.hop<=0 && distance(f,this)<.664*f.size)
    const crowded=all.some(b=>b!==this&&!b.tunnel&&!b.captive&&distance(b,this)<.586*(b.size+this.size))
    const rest=(danger?1.35:crowded?.96:.44)*(.79+.43*this.behavior())*(this.crowded?1.73:1)
    this.crowded={food:this.food??this.obstructed,rest:this.age+rest,until:this.age+rest+4.3}
    this.speed=this.effort=this.passage=this.pressing=0
    this.food=undefined
    this.heading=this.yaw
    this.wait=0
    if(danger){
      this.guard=rest
      this.set('curl','Rolled up','Pinned close to a frog, it tucks its legs under the shell until the pressure eases.')
    }else{
      this.set('rest',crowded?'Waiting for room':'Testing the way',
        crowded?'Other woodlice block the way. It waits for space to open up.':
          'Its legs met resistance. It pauses to feel around the obstacle with its antennae.')
    }
  }
  private at(u:number) {
    const path=this.tunnel!
    const f=clamp(u)*(path.length-1)
    const i=Math.min(Math.floor(f),path.length-2)
    const a=path[i],b=path[i+1],t=f-i
    this.x=mix(a[0],b[0],t);this.y=mix(a[1],b[1],t);this.z=mix(a[2],b[2],t)
    const left=path[Math.max(0,i-5)],right=path[Math.min(path.length-1,i+5)]
    const dx=right[0]-left[0],dy=right[1]-left[1],dz=right[2]-left[2]
    const df=Math.cos(this.yaw-Math.atan2(dx,dz))
    this.pitch=-Math.atan2(dy*df,Math.hypot(dx,dz))
    this.roll=0
  }
  private underground(dt:number,life:Understory,weather:Climate,habitat:Habitat) {
    const rand=this.behavior
    const route=this.tunnel!,span=route[route.length-1][0]-route[0][0]
    const mouthX=this.x+Math.sin(this.yaw)*this.size*.48
    const mouthZ=this.z+Math.cos(this.yaw)*this.size*.48
    const threads=habitat.mycelium(mouthX,mouthZ)
    this.wait-=dt
    if(this.wait<0&&Math.abs(this.position-this.destination)<.013){
      const swallow=this.hunger>.38&&life.compost>.02&&threads>.14
      this.wait=swallow?2.45+rand()*4:.8+rand()*2.9
      this.eating=swallow
      this.set('tunnel',swallow?'Grazing on mycelium':'Under cover',
        swallow?'Fungal growth is soft enough to scrape from the walls of this damp passage.':'Moist air protects the gills under its abdomen.')
      let best=-Infinity
      for(let j=0;j<6;j++){
        const d=.087+rand()*.82
        const sample=route[Math.floor(d*(route.length-1))]
        const score=habitat.mycelium(sample[0],sample[2])*.27-sample[1]*.3+rand()*.42+Math.abs(d-this.position)*.53+weather.moisture*sample[2]
        if(score>best&&Math.abs(d-this.position)>.078){best=score;this.destination=d}
      }
    }
    const sign=Math.sign(this.destination-this.position)
    if(this.wait<=0) {
      this.eating=false
      this.set('tunnel','Exploring a burrow','It follows damp pockets between the roots, searching for fungi.')
      this.heading=sign*Math.PI*.5
    } else if(this.eating&&threads<.075){
      this.wait=0; this.eating=false
    } else if(this.eating) {
      habitat.graze(mouthX,mouthZ,dt)
      const eaten=Math.min(life.compost,.0035*dt)
      life.compost-=eaten;this.biomass+=eaten
      this.hunger=clamp(this.hunger-eaten*19)
    }
    const turn=angle(this.yaw,this.heading)
    this.yaw+=clamp(turn,-dt*3.71,dt*3.71)
    const walking=this.wait<=0&&Math.abs(turn)<.5
    this.speed=approach(this.speed,walking?.066+.092*this.hunger:0,dt*.81)
    const step=this.speed*dt
    this.position=clamp(this.position+step/Math.max(.5,span)*sign,.075,.94)
    this.distance+=step
    this.at(this.position)
    const recycled=Math.min(dt*.00058,Math.max(0,this.biomass-.086))
    this.biomass-=recycled
    life.compost+=recycled
  }
  private choose(life:Understory,habitat:Habitat,predators:Predator[],all:Woodlouse[],report:Report) {
    const rand=this.behavior
    if(this.mother)return
    this.aligning=false
    const risk=habitat.shelter(this.x,this.z)
    this.hidden=risk
    let predator:Predator|undefined,near=Infinity
    for(const f of predators){
      const d=distance(this,f)/f.size
      if(d<near&&d<.81+f.hop*.56){
        const vibrating=f.hop>.13 && f.hop<.97
        const active=f.intent==='stalk'||f.intent==='strike'
        if(vibrating||d<.437+.201*this.size/f.size||Math.abs(angle(this.yaw,bearing(this,f)))<1.46&&d<(active?.69:.51)) {
          near=d;predator=f
        }
      }
    }
    let fear=0,stale=-1,lastAlarm=0,fruitImpact=false
    for(const t of life.traces) {
      if(t.type!=='alarm')continue
      const d=distance(t,this)
      if(d<.89&&t.strength*(.94-d)>fear){
        fear=t.strength*(.94-d);stale=t.time;lastAlarm=bearing(t,this);fruitImpact=t.source<0
      }
    }
    if(this.mode==='curl'&&this.guard>0)return
    if(this.covered){
      this.hidden=1
      this.food=undefined
      this.heading=this.yaw
      this.set('explore','Under a leaf','A fallen leaf hides it from view. Its legs push forward until it clears the edge.')
      return
    }
    if(predator&&near<.51&&this.guard<-.36&&this.mode!=='bolt'&&rand()<.48){
      this.food=undefined;this.guard=.75+rand()*1.37
      this.set('curl','Rolled up','It senses the frog close by and closes its armour around its legs.')
      return
    }
    // Even in deep cover a frog close enough to touch outranks a scent
    // behind it. Once the shell opens, give the legs time to escape.
    if((predator&&(near<.51||near<.94&&risk<.74))||fear>.17&&stale>this.alarm){
      if(this.mode!=='bolt'&&this.warn<=0){
        this.warn=19
        if(near<.7&&predator&&(predator.hop>0||predator.intent==='stalk'))report(this.id,'escape','A woodlouse breaks for cover as a frog approaches.')
      }
      this.alarm=stale
      this.wait=.49+rand()*.95
      this.food=undefined
      this.heading=(predator?bearing(predator,this):lastAlarm)+.72*(rand()-.5)
      this.set('bolt','Scurrying away',!predator&&fruitImpact?'A fig struck the ground close by. The jolt made it scatter.':
        predator&&predator.hop===0?'A frog is within reach. It turns away to find cover.':'Vibrations in the litter signal a nearby predator.')
      return
    }
    if(this.mode==='rest'&&this.crowded&&this.crowded.rest>this.age)return
    if(this.mode==='brood'&&this.wait>0)return
    if(this.passage>0)return
    if(this.mode==='bolt'&&this.wait>0)return
    if(this.mode==='rest'&&this.wait>0&&this.hunger<.61)return
    // Start a meal only after working up an appetite. Once at a food
    // source, keep eating down to the lower threshold in step(). Younger
    // animals and those losing water return to wet litter sooner.
    const appetite=.438-.057*smooth(32,4,this.age)-.045*smooth(.45,.22,this.water)
    if(this.mode==='approach'||this.mode==='graze'||this.hunger>appetite) {
      let best=-Infinity,target:Litter|undefined
      for(const f of life.all) {
        if(f.height>0||f.amount<.024||f===this.crowded?.food)continue
        const d=distance(this,f)
        const scent=f.kind==='fruit'?1.29:.81
        if(d> (.58+.75*this.hunger)*scent || Math.abs(angle(this.yaw,bearing(this,f)))>2.37&&d>.29) continue
        let strength=scent*(.28+f.ripeness*.4+.48*f.amount)/(d+.24)
        if(f===this.food)strength*=1.34
        for(const other of all)if(other!==this&&other.food===f)strength*=.62
        if(strength>best){best=strength;target=f}
      }
      if(target){
        const working=target===this.food&&this.mode==='graze'
        this.food=target
        this.heading=bearing(this,target)
        const leaf=target.kind==='leaf'
        const jaw=leaf?probeLeaf(target,this):undefined
        if(jaw!==undefined){
          this.aligning=true
          this.heading=jaw
        }else if(leaf&&distance(this,target)<this.size*.505){
          // A narrow blade straight under the abdomen is out of reach.
          // Step over it before facing back towards its edge.
          this.heading=this.yaw
        }
        const reach=this.size*.49+target.size*(.43+.06*target.amount)
        const close=leaf?jaw!==undefined:distance(this,target)<reach+.005
        if(close&&Math.abs(angle(this.yaw,this.heading))<(leaf?(working?.85:.069):.58)) {
          if(this.mode!=='graze'&&this.since>22){
            this.since=0
            report(this.id,'feeding',target.kind==='fruit'?'A woodlouse bites into a soft fig.':'A woodlouse begins shredding a fallen leaf.')
          }
          this.set('graze',target.kind==='fruit'?'Eating a fig':'Shredding litter',
            target.kind==='fruit'?'The torn skin exposes soft flesh and water.':'Microbes have softened this leaf enough for its mouthparts to tear.')
          return
        }
        this.set('approach','Tracking food',target.kind==='fruit'?'Its antennae have picked up the scent of a ripe fig.':'It has detected a decaying leaf within reach.')
        return
      }
    }
    this.food=undefined
    if(this.hunger<.32&&risk>.38&&rand()<.44){
      this.wait=1.6+rand()*4.6
      this.set('rest','Hiding','It has eaten and can rest in the shade of nearby roots.')
      return
    }
    if(this.wait<=0 || this.mode!=='explore'&&this.mode!=='shelter'){
      let best=-Infinity
      for(let k=0;k<8;k++){
        const h=this.yaw+(rand()-.5)*4.9
        const x=this.x+Math.sin(h)*.28,z=this.z+Math.cos(h)*.28
        if(!habitat.allows(x,z,this.size*.39))continue
        let score=habitat.shelter(x,z)*(.62-this.water)+rand()*.34
        if(this.water<.37)score+=2.53*life.moss.at(x,z)-.23*poolEdge(x,z)
        for(const t of life.traces)if(t.type==='scent'&&t.source!==this.index&&Math.hypot(t.x-x,t.z-z)<.31)score+=.16*t.strength
        if(score>best){this.heading=h;best=score}
      }
      this.wait=.87+rand()*2.01
    }
    if(this.water<.37)this.set('shelter','Seeking moisture','Its gills need a film of water. It tests the damp side of each obstacle.')
    else this.set('explore','Foraging','It sweeps its antennae over the litter for food and traces left by other woodlice.')
  }
  step(dt:number,life:Understory,weather:Climate,habitat:Habitat,predators:Predator[],all:Woodlouse[],report:Report) {
    if(this.captive)return
    const rand=this.behavior
    this.age+=dt
    this.size=this.fullSize*(mix(.47,1,smooth(0,32,this.age))-.258*smooth(8,0,this.age))
    this.hunger=clamp(this.hunger+dt*(.008+.015*this.speed))
    this.since+=dt
    if(this.tunnel){this.underground(dt,life,weather,habitat);return}
    this.warn-=dt;this.guard-=dt;this.wait-=dt
    if(this.crowded&&this.age>=this.crowded.until)this.crowded=undefined
    if(this.mother){
      const m=this.mother
      if(m.captive||m.mode!=='brood'||this.age>1.73||distance(this,m)>.545*m.size+.591*this.size){
        if(m.mode==='brood'){m.wait=0;m.intent=0}
        this.mother=undefined
        this.intent=0
      }
    }
    this.reproduction-=dt
    const film=life.moss.at(this.x,this.z)
    this.water=clamp(this.water+dt*(.079*smooth(.659,.934,film)+.016*this.hidden-.015*weather.day))
    this.intent-=dt;this.passage-=dt
    if(this.intent<=0){
      this.intent=.102+rand()*.14
      this.choose(life,habitat,predators,all,report)
    }
    this.brood=approach(this.brood,this.mode==='brood'&&this.wait>0?1:0,dt*2.69)
    if(this.mode==='curl'||this.mode==='rest'||this.aligning||this.mode==='graze')this.passage=0
    this.curl=approach(this.curl,this.mode==='curl'?1:0,dt*(this.mode==='curl'?4.36:2.61))
    this.eating=this.mode==='graze' && !!this.food && this.food.amount>.004 &&
      (this.food.kind==='fruit'||withinReach(this.food,this))
    if(this.eating){
      const f=this.food!, amount=Math.min(f.amount,dt*.018*(.72+f.ripeness*.58))
      if(f.kind==='leaf')bite(f,this.x+Math.sin(this.yaw)*this.size*.503,this.z+Math.cos(this.yaw)*this.size*.503,amount)
      f.amount-=amount;this.fed+=amount
      this.biomass+=amount*.33;life.compost+=amount*.67
      this.hunger=clamp(this.hunger-amount*3.94)
      this.water=clamp(this.water+amount*1.14)
      if(this.fed>.031){
        this.fed-=.031
        life.deposit('casting',{x:this.x-Math.sin(this.yaw)*this.size*.5,y:this.y,z:this.z-Math.cos(this.yaw)*this.size*.5},1,this.index)
      }
      if(this.hunger<.28){
        this.wait=1.3+rand()*3.04
        this.set('rest','Digesting','After eating it stays still, conserving moisture.')
      }
    }
    const bolt=this.mode==='bolt'
    let move=this.curl>.013||this.eating||this.aligning||this.mode==='rest'||this.mode==='brood'?0:
      this.mother?.175:bolt?.43:.15+.108*this.hunger
    let steer=0
    for(const b of all){
      if(this===b||this.mother===b||b.tunnel||b.captive)continue
      const d=distance(this,b),width=(b.size+this.size)*.4
      if(d<width*1.52&&move>0){
        const a=angle(this.heading,bearing(this,b))
        if(Math.abs(a)<1.61){
          steer-=Math.sign(a||.2)*(1.52-d/width)*2.7*smooth(1.61,.14,Math.abs(a))
          if(d<width*.91)move*=.24
        }
      }
    }
    // Keep the jaws on the food even when another forager joins the meal.
    const face=this.eating&&this.food?.kind==='fruit'?bearing(this,this.food):this.heading
    const difference=angle(this.yaw,this.passage>0?this.facing:face+(move?clamp(steer,-1.69,1.69):0))
    const turn=(bolt?5.7:this.aligning&&this.mode==='graze'?1.64:3.58)*dt
    const twist=this.curl<.06?clamp(difference,-turn,turn):0
    this.yaw+=twist
    if(!move||Math.hypot(this.x-this.lastX,this.z-this.lastZ)>.295*this.size){
      this.lastX=this.x;this.lastZ=this.z
      this.effort=this.pressing=this.turning=0
      this.obstructed=undefined
    }else{
      if(this.passage<=0)this.effort+=dt
      this.pressing+=dt
      this.turning+=Math.abs(twist)
    }
    move*=smooth(this.passage>0?.34:1.47,.14,Math.abs(difference))*(.63+.37*this.size/.286)
    this.speed=approach(this.speed,move,dt*(bolt?1.89:1.04))
    let speed=this.speed*dt
    for(const fruit of life.fruit){
      const offset=angle(this.yaw,bearing(this,fruit))
      const face=Math.cos(offset)
      if(face<.01)continue
      const contact=this.size*(.25+.24*face)+fruit.size*(.43+.06*fruit.amount)
      const gap=distance(this,fruit)-contact
      if(gap<speed){
        speed=Math.max(0,gap)
        // A fig can obscure a scented leaf. Probe for a path around it
        // once. Hold the course across subsequent antenna contacts.
        if(this.food!==fruit&&move>0&&this.passage<=0&&Math.abs(angle(this.heading,bearing(this,fruit)))<1.53) {
          this.feel(life,habitat,predators,all)
          speed=0
          break
        }
      }
    }
    const x=this.x+Math.sin(this.yaw)*speed,z=this.z+Math.cos(this.yaw)*speed
    // Keep room for growth beneath logs. Walking, contact resolution and
    // recruitment must all leave a passage that still fits an adult.
    const tip=this.fullSize*.35
    if(speed>0&&habitat.allows(x,z,tip,this.turningRadius)&&habitat.allows(x+Math.sin(this.yaw)*tip,z+Math.cos(this.yaw)*tip,tip*.44)){
      this.x=x;this.z=z;this.y=floorY(x,z)
      this.distance+=speed
      if(this.distance%.38<speed)life.deposit('scent',this,.57,this.index)
    }else if(speed>0){
      this.speed=0
      if(move>0&&this.passage<=0)this.feel(life,habitat,predators,all)
    }
    // A turn through most of a circle without a step is another sign
    // that the gap is too tight. Fold up or wait for a neighbour to pass.
    const jammed=this.pressing>(bolt?1.26:1.92)||this.turning>4.65
    if(jammed&&!this.covered&&!this.mother)this.yieldSpace(predators,all)
    else if(this.effort>(bolt?.794:1.047))this.feel(life,habitat,predators,all)
    this.pitch=mix(this.pitch,-grade(this.x,this.z,this.yaw,this.size*.31),1-Math.exp(-dt*17))
    this.roll=mix(this.roll,grade(this.x,this.z,this.yaw+Math.PI*.5,this.size*.22),1-Math.exp(-dt*17))
    const spent=Math.min(Math.max(0,this.biomass-.053),dt*.00043)
    this.biomass-=spent;life.compost+=spent
  }
}
