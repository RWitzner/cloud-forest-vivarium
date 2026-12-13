import { clamp, floorY, mix, random, smooth } from '../world/terrain'
import type { Habitat, Location } from '../world/habitat'
import type { Bite } from './leaf'
import { canopyShelter, crownLeaves, glance, glide, shed, sprig, type CrownLeaf, type Drift, type Shell } from './abscission'
import { Moisture } from './moisture'

export type NoteType='feeding'|'hunt'|'capture'|'escape'|'birth'|'weather'|'growth'|'decay'|'fall'|'rest'
export interface Note { time:number, day:number, minute:number, subject:string, kind:NoteType, text:string }
export type Report=(subject:string,kind:NoteType,text:string)=>void
export type Illumination='Dawn'|'Day'|'Dusk'|'Night'
const periods:Record<Illumination,number>={Dawn:374,Day:653,Dusk:1084,Night:1302}
export function hhmm(minute:number) {
  return String(Math.floor(minute/60)%24).padStart(2,'0')+':'+String(Math.floor(minute)%60).padStart(2,'0')
}

export class Climate {
  time=0
  minute=579
  days=412
  day=1
  gold=0
  azimuth=Math.cos((this.minute-363)/720*Math.PI)
  rain=0
  film=.074
  shower=0
  temperature=23.7
  humidity=88.3
  moisture=.65
  private pending=0
  private lid=20.24
  private condensate:number
  private next:()=>number
  private report:Report
  constructor(report:Report,seed=12){
    this.report=report
    this.next=random(seed^0x7ac91)
    this.condensate=.31+.28*this.next()
  }
  get period():Illumination {
    const m=this.minute
    return m<326||m>=1140?'Night':m<436?'Dawn':m>=1024?'Dusk':'Day'
  }
  light(period:Illumination) {
    this.minute=periods[period]
    this.report('case','weather',period+' light selected.')
  }
  water(){
    this.shower=this.shower>0?0:55
    // A manual shower recirculates pool water and clears the lid.
    this.condensate=0
    this.report('case','weather',this.shower?'Rain begins to fall through the canopy.':'The shower stops.')
  }
  step(dt:number){
    this.time+=dt
    // One exhibit minute per real second. Interventions shift the light cycle
    // but do not age the sealed case by a fictitious day.
    this.minute=(this.minute+dt)%1440
    this.pending+=dt
    if(this.pending>=1440){this.pending-=1440; this.days++}
    const hour=(this.minute-363)/720*Math.PI
    const sun=Math.sin(hour)
    const target=smooth(-.2,.26,sun)
    const adapt=1-Math.exp(-dt*1.65)
    this.day=mix(this.day,target,adapt)
    this.azimuth=mix(this.azimuth,Math.cos(hour),adapt)
    this.gold=mix(this.gold,Math.exp(-((sun-.044)**2)/.032),adapt)
    // Warm, moist air meets the cooler case. Approximate the dew point
    // near saturation, retain water on the lid until the drops coalesce,
    // then return it to the forest. The rate changes with the actual air.
    this.lid=mix(this.lid,18.86+.25*(this.temperature-19),1-Math.exp(-dt*.045))
    const dew=this.temperature-(100-this.humidity)*.2
    if(this.shower>0){
      this.condensate*=Math.max(0,1-dt/this.shower)
      this.shower=Math.max(0,this.shower-dt)
      if(!this.shower)this.report('case','weather','Rain gives way to drips from the leaves.')
    }else{
      this.condensate=clamp(this.condensate+dt*(dew-this.lid)*.00127*(.52+.78*this.moisture))
      if(this.condensate>=1){
        this.shower=17+15*this.next()
        this.report('case','weather','Condensation gathers on the cool lid and falls as rain.')
      }
    }
    this.rain=mix(this.rain,this.shower>0?1:0,adapt*.84)
    // The glass dries much more slowly than the last shower dies away.
    this.film=mix(this.film,.039+.112*this.condensate+.11*(1-this.day)+.73*this.rain,
      1-Math.exp(-dt*(.036+.29*this.rain)))
    const air=18.94+5.32*this.day+.74*sun-2.37*this.rain
    this.temperature=mix(this.temperature,air,1-Math.exp(-dt*.084))
    this.moisture=mix(this.moisture,.62+.16*(1-this.day)+.22*this.rain,
      1-Math.exp(-dt*(.012+this.rain*.112)))
    const vapor=80+(25-this.temperature)*1.46+this.moisture*11.7+this.rain*7.7
    this.humidity=mix(this.humidity,clamp(vapor,80,99.8),1-Math.exp(-dt*.189))
  }
}

export interface Litter extends Location {
  id:number
  kind:'fruit'|'leaf'
  size:number
  width:number
  bites?:Bite[]
  motion?:Drift
  angle:number
  age:number
  amount:number
  height:number
  fall:number
  wind:number
  impact:number
  ripeness:number
  attachment?:Location
  dropHeight?:number
  skid?:{x:number,z:number}
}
export interface Bud extends Location {stage:number,size:number,angle:number}
// A fallen fruit exposes the top of its pulp to the butterflies. The
// centre of the receding peel is lower, just above the bed of litter.
export const figCenter=(f:Litter)=>f.y-f.size*(.1828+.1562*f.amount)
export const figRadius=(f:Litter)=>f.size*(.43+.064*f.amount)
export function fruitPosition(f:Litter) {
  const start=f.attachment
  const drop=f.dropHeight
  const t=start&&drop?Math.sqrt(clamp(1-f.height/drop)):1
  return {x:start?mix(start.x,f.x,t):f.x,y:floorY(f.x,f.z)+f.height+.4*f.size,
    z:start?mix(start.z,f.z,t):f.z,t}
}
export interface Trace extends Location {
  type:'scent'|'alarm'|'casting'|'slough'
  strength:number
  time:number
  source:number
}
export interface Shoot extends Location {stage:number, feed:number, size:number, id:number, yaw:number}
export const distance=(a:{x:number,z:number},b:{x:number,z:number})=>Math.hypot(a.x-b.x,a.z-b.z)
export const bearing=(a:{x:number,z:number},b:{x:number,z:number})=>Math.atan2(b.x-a.x,b.z-a.z)
export const angle=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
export const approach=(a:number,b:number,max:number)=>a+clamp(b-a,-max,max)
export function grade(x:number,z:number,yaw:number,depth:number,ground=floorY) {
  const dx=Math.sin(yaw)*depth,dz=Math.cos(yaw)*depth
  return Math.atan2(ground(x+dx,z+dz)-ground(x-dx,z-dz),2*depth)
}

/** The cycle is intentionally compressed. Matter moves from canopy to litter,
 * into feeding animals and back through local castings and microbial decay. */
export class Understory {
  occupied=(x:number,z:number,r=0)=>false
  readonly moss:Moisture
  readonly all:Litter[]=[]
  readonly fruit:Litter[]=[]
  readonly crop:Bud[]=[]
  readonly blades:CrownLeaf[]
  readonly traces:Trace[]=[]
  readonly shoots:Shoot[]=[]
  compost=17
  canopy=23
  turned=0
  sprouts=0
  private leafDue=6
  private fruitDue=35
  private fungi=0
  private seq=0
  private rand:()=>number
  private clock:Climate
  private habitat:Habitat
  private report:Report
  constructor(private seed:number,habitat:Habitat,clock:Climate,report:Report){
    this.habitat=habitat;this.clock=clock;this.report=report
    this.moss=new Moisture(habitat)
    this.blades=crownLeaves(habitat,seed)
    const r=this.rand=random(seed^0x52aac)
    this.fruitDue=23+r()*26
    this.leafDue=6+r()*7
    for(let i=0;i<32;i++){
      const p=this.site()
      if(p)this.add('leaf',p,.17+r()*.8)
    }
    for(const p of [{x:-1.25+r()*.24,z:1.55+r()*.45},{x:-3.16-r()*.31,z:1.98+r()*.32}]){
      this.add('fruit',p,.53+.4*r())
    }
    for(let i=0;i<7;i++){
      const p=this.site()
      if(p)this.shoot(p,r()*.91)
    }
    const bud=random(seed^0x9ceb3)
    for(let i=0;i<habitat.figTips.length;i++){
      const p=habitat.figTips[i]
      this.crop.push({...p,size:.247+.087*bud(),angle:6.28*bud(),
        stage:i%2===0?.863+bud()*.137:.22+.436*bud()})
    }
    this.exposeFruit()
  }
  private shoot(p:{x:number,z:number},stage:number){
    const x=p.x,z=p.z
    this.shoots.push({x,y:floorY(x,z),z,stage,feed:.14,size:.105+this.rand()*.23,id:this.seq++,yaw:this.rand()*6.28})
  }
  private site(){
    const r=this.rand
    for(let i=0;i<56;i++){
      const x=-5.41+6.6*r(),z=-.66+r()*3.26
      if(!this.habitat.allows(x,z,.079))continue
      if(this.all.some(b=>(b.x-x)**2+(b.z-z)**2<.026))continue
      return {x,z}
    }
    return undefined
  }
  private add(kind:Litter['kind'],p:{x:number,z:number},amount=1,airborne=false) {
    const {x,z}=p,r=this.rand
    const size=kind==='fruit'?.29+.101*r():.247+.324*r()
    const id=this.seq++
    const item:Litter={
      id,kind,x,z,size,y:floorY(x,z),angle:r()*Math.PI*2,
      width:kind==='leaf'?.18+random(this.seed^Math.imul(id,9183))()*.16:.49,
      amount,age:(1-amount)*143,height:0,fall:0,wind:r()*6.28,
      impact:airborne?-1:.0,ripeness:airborne?.24:r()*.5+.38
    }
    this.all.push(item)
    return item
  }
  get falling(){return this.all.some(b=>b.kind==='fruit'&&b.height>0)}
  get ready(){
    return this.canopy>=1&&this.all.length<52&&this.crop.some(b=>b.stage>=.84)&&!this.falling
  }
  /** Ripe figs are already part of the canopy reserve. A nudge shakes a
   * branch over active feeders. The case never receives outside food. */
  release(foragers?:Location[]){
    if(!this.ready)return
    let best=-Infinity,source:Bud|undefined,spot:{x:number,z:number}|undefined
    for(const bud of this.crop){
      if(bud.stage<.84)continue
      for(let j=0;j<20;j++){
        const yaw=2.39996*j+bud.angle,d=j===0?.021:.15+.381*this.rand()
        const x=bud.x+Math.sin(yaw)*d,z=bud.z+Math.cos(yaw)*d
        if(!this.habitat.allows(x,z,.192)||this.occupied(x,z,.5*bud.size))continue
        if(this.fruit.some(f=>distance(f,{x,z})<.389))continue
        const ground=floorY(x,z)
        if(this.habitat.canopy(x,z,ground+.093,bud.y-.4)>.3)continue
        let score=.49*bud.stage+.164*this.rand()-.46*d
        if(foragers) {
          let closest=Infinity
          for(const b of foragers)closest=Math.min(closest,distance(b,{x,z}))
          if(closest<.285)continue
          score+=.94*(1-smooth(.34,1.04,closest))
        }
        if(score>best){best=score;source=bud;spot={x,z}}
      }
    }
    if(!source||!spot)return
    this.canopy-=1
    const f=this.add('fruit',spot,1,true)
    f.attachment={x:source.x,y:source.y,z:source.z}
    f.age=foragers?-.657:0
    f.size=source.size
    f.angle=source.angle
    f.ripeness=source.stage*.75
    f.height=f.dropHeight=source.y-f.y-f.size*1.024
    source.stage=0
    return f
  }
  deposit(type:Trace['type'],p:Location,strength:number,source:number) {
    this.traces.push({x:p.x,y:p.y,z:p.z,type,strength,source,time:this.clock.time})
    if(this.traces.length>196)this.traces.shift()
  }
  private exposeFruit(){
    this.fruit.length=0
    for(const item of this.all)if(item.kind==='fruit'&&item.height<=.001&&item.amount>.024){
      item.y=floorY(item.x,item.z)+item.size*(.42+.32*item.amount)
      this.fruit.push(item)
    }
  }
  /** A forager can run into a fall after the fig has detached. The hard
   * dome takes the first impact and deflects the soft fruit to the side. */
  private deflect(f:Litter,foragers:Shell[],dt:number){
    if(!f.skid&&f.fall>3){
      for(const b of foragers){
        if(b.tunnel||b.captive)continue
        const d=distance(b,f)
        if(d>f.size*.5+b.size*.53)continue
        const a=bearing(b,f)
        const rim=.268+(.219-.211*b.curl)*Math.abs(Math.cos(a-b.yaw))
        const gap=.503*f.size+b.size*rim-d
        if(gap<=0)continue
        const lift=.021+b.size*(.31+.128*b.curl)
        if(f.height-dt*f.fall>lift)continue
        // A second shell or a root can block a direct roll. Resolve the
        // impulse towards the nearest open patch, favouring the downslope.
        let best=-Infinity
        for(let i=0;i<16;i++){
          const angle=a+i*Math.PI/8,slide=Math.min(.312,gap+.073)
          const x=f.x+Math.sin(angle)*slide,z=f.z+Math.cos(angle)*slide
          if(!this.habitat.allows(x,z,.5*f.size)||this.occupied(x,z)||
              this.fruit.some(v=>distance(v,{x,z})<.51*(v.size+f.size)))continue
          let score=.021*Math.cos(angle-a)-.072*floorY(x,z)
          for(const other of foragers)if(!other.tunnel&&!other.captive){
            const free=distance(other,{x,z})-.51*(f.size+other.size)
            score+=Math.min(0,free-.034)
          }
          if(score>best){best=score;f.skid={x,z}}
        }
        if(!f.skid)continue
        f.height=lift
        f.fall=-.272
        this.deposit('alarm',f,.39,-f.id)
        break
      }
    }
    if(f.skid){
      const step=1-Math.exp(-dt*20)
      f.x=mix(f.x,f.skid.x,step)
      f.z=mix(f.z,f.skid.z,step)
      f.y=floorY(f.x,f.z)
      f.angle+=dt*4.4
    }
  }
  /** Short-lived alarm cues wash out quickly in rain. Castings remain visible
   * after the animal has left the patch and enrich nearby shoots. */
  step(dt:number,foragers:Shell[]){
    const {rain,day,moisture,time}=this.clock, rand=this.rand
    this.moss.step(dt,this.clock)
    for(const b of foragers)b.covered=false
    const transfer=Math.min(this.compost,dt*(.028+.184*day)*moisture*smooth(0,8,this.compost))
    this.compost-=transfer
    this.canopy+=transfer
    for(const b of this.crop){
      const growth=(.0011+.0112*day)*moisture*smooth(0,5,this.canopy)
      b.stage=clamp(b.stage+dt*growth)
    }
    const flush=dt*(.0061+.00535*day)*moisture*smooth(0,5,this.canopy)
    for(const b of this.blades){
      b.stage=clamp(b.stage+b.growth*flush)
      sprig(b,rain)
    }
    for(let i=this.all.length-1;i>=0;i--){
      const b=this.all[i]
      b.age+=dt
      if(b.height>0){
        if(b.age<0)continue
        const leaf=b.kind==='leaf'
        if(leaf){
          if(b.height<.248)glance(b,foragers,this.habitat)
          glide(b,dt)
          if(b.height<.215)canopyShelter(b,foragers,true)
        }else {
          b.fall+=dt*(13.6-.17*b.fall)
          if(b.height<.37)this.deflect(b,foragers,dt)
          b.height=Math.max(0,b.height-dt*b.fall)
        }
        if(b.height<=0){
          b.impact=time
          if(!leaf)this.deposit('alarm',b,.37,-b.id)
          this.report('litter','fall',leaf?'A fallen leaf settles on the moss.':'A fig drops from the canopy and splits on the forest floor.')
        }
        continue
      }
      if(b.motion?.supports)canopyShelter(b,foragers,false)
      const local=this.moss.at(b.x,b.z)
      b.ripeness=clamp(b.ripeness+dt*(.011+.016*smooth(.6,.95,local)))
      const breakdown=Math.min(b.amount,dt*(.0011+.0024*local)*(b.kind==='fruit'?1.77:.73)*(.55+.6*b.ripeness))
      this.compost+=breakdown
      this.turned+=breakdown
      b.amount-=breakdown
      if(b.amount<=.004){
        this.compost+=b.amount
        this.all.splice(i,1)
        if(b.kind==='fruit')this.report('litter','decay','The last of a fig returns to the soil.')
        if(this.shoots.length<13&&rand()<.5)this.shoot(b,0)
      }
    }
    this.exposeFruit()
    for(let i=this.traces.length-1;i>=0;i--){
      const trail=this.traces[i]
      const decay=trail.type==='casting'?.032:trail.type==='alarm'?.38:.145
      trail.strength*=Math.exp(-dt*decay*(1+1.93*rain))
      if(trail.strength<.017)this.traces.splice(i,1)
    }
    this.fungi-=dt
    if(this.fungi<0){
      this.fungi=.53
      for(const b of this.shoots){
        let near=.05
        for(const t of this.traces)if(t.type==='casting'&&distance(b,t)<.58)near+=t.strength*.22
        b.feed=clamp(near+this.compost*.016)
      }
    }
    for(let i=this.shoots.length-1;i>=0;i--){
      const b=this.shoots[i]
      const old=b.stage
      const grown=dt*this.moss.at(b.x,b.z)*(.0028+.019*day)*(.37+b.feed)
      const take=Math.min(grown*.14,this.compost)
      b.stage+=take/.14
      this.compost-=take
      if(old<.48&&b.stage>=.48){
        this.sprouts++
        this.report('litter','growth','A new pair of leaves unfolds in the damp litter.')
      }
      if(b.stage>=1.43) {
        this.compost+=b.stage*.14
        this.shoots.splice(i,1)
      }
    }
    this.leafDue-=dt*(.83+.42*rain)
    this.fruitDue-=dt*(.52+.58*day)
    if(this.leafDue<=0){
      this.leafDue=6+rand()*9
      if(this.all.length<36&&this.canopy>3){
        const blade=shed(this.blades,this.all,this.crop,this.habitat,
          (x,z)=>this.occupied(x,z)||foragers.some(b=>!b.tunnel&&!b.captive&&distance(b,{x,z})<.276),rand,rain,dt,this.seq)
        if(blade){
          this.all.push(blade)
          this.seq++
          this.canopy--
        }else this.leafDue=2.7
      }
    }
    if(this.fruitDue<=0){
      this.fruitDue=32+48*rand()
      if(this.fruit.length<3)this.release()
    }
  }
}
