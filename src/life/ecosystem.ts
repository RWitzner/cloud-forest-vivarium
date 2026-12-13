import { Climate, distance, type Note, type Report, Understory } from './cycles'
import { capacity, type Tunnel, Woodlouse } from './detritivores'
import { Dart } from './hunter'
import { settle } from './contacts'
import { random } from '../world/terrain'
import { Colony } from './ants/colony'
import type { Nest } from '../world/strata/nest'
import type { Habitat } from '../world/habitat'

export const stepTime=1/60

export class Ecosystem {
  readonly weather:Climate
  readonly habitat:Habitat
  readonly litter:Understory
  readonly notes:Note[]=[]
  readonly frogs:Dart[]
  readonly bugs:Woodlouse[]=[]
  readonly colony:Colony
  readonly seed:number
  births=0
  private next=1
  private rand:()=>number
  private broodDue=0
  private nesting?:Woodlouse
  report:Report=(subject,kind,text)=>{
    const {days,time,minute}=this.weather
    if(kind!=='weather'&&kind!=='capture'&&kind!=='birth'){
      const recent=this.notes.find(n=>n.text===text)
      if(recent&&time-recent.time<(kind==='escape'?15:kind==='feeding'?7:4.7))return
    }
    this.notes.unshift({subject,kind,text,day:days,time,minute})
    if(this.notes.length>80)this.notes.pop()
  }
  constructor(seed:number,habitat:Habitat,burrows:Tunnel[],nest:Nest){
    this.seed=seed
    this.habitat=habitat
    const r=this.rand=random(seed^0x55268)
    this.weather=new Climate(this.report,seed)
    this.litter=new Understory(seed,habitat,this.weather,this.report)
    this.colony=new Colony(seed,nest,habitat,this.litter,this.weather,this.report)
    this.frogs=[new Dart(seed,0,this.colony),new Dart(seed,1,this.colony)]
    // Reserve room on the moss for a heavy fig, including the first
    // stride of a moving forager. Light leaves can ride over a shell.
    this.litter.occupied=(x,z,r=0)=>this.frogs.some(f=>distance(f.leap?.to??f,{x,z})<.47*f.size+.19)||
      r>0&&this.colony.ants.some(a=>!a.tunnel&&!a.captive&&distance(a,{x,z})<r+a.size*.47+.059)||
      r>0&&this.bugs.some(b=>{
        if(b.tunnel||b.captive)return false
        const range=r+.54*b.size+.043
        if(distance(b,{x,z})<range)return true
        const step=b.speed*.58
        return Math.hypot(x-b.x-Math.sin(b.yaw)*step,z-b.z-Math.cos(b.yaw)*step)<range
      })
    for(const path of burrows)this.bugs.push(new Woodlouse(this.next++,{x:0,z:0},seed,false,path))
    for(let i=0;i<11;i++){
      const target=this.litter.all[Math.floor(r()*this.litter.all.length)]
      for(let j=0;j<90;j++){
        const p=j===0?{x:target.x+.17,z:target.z-.068}:{x:-4.38+5.73*r(),z:.28+r()*2.27}
        if(!habitat.allows(p.x,p.z,.137,.17)||this.frogs.some(b=>distance(b,p)<.649*b.size)||
          this.bugs.some(b=>!b.tunnel&&distance(b,p)<.36)||this.litter.fruit.some(f=>distance(f,p)<f.size*.5+.146))continue
        this.bugs.push(new Woodlouse(this.next++,p,seed));break
      }
    }
  }
  // Follow the corridor between the last two pairs of legs to open ground.
  // Check again after she has raised the rear plates. A frog, drifting leaf
  // or another forager can interrupt a delivery.
  private clearBehind(mother:Woodlouse){
    if(mother.captive||mother.tunnel||mother.covered||mother.curl>.04||mother.mode==='bolt')return false
    const a=mother.yaw
    for(const d of [mother.size*.24,mother.size*.48,.245]){
      const p={x:mother.x-d*Math.sin(a),z:mother.z-d*Math.cos(a)}
      if(!this.habitat.allows(p.x,p.z,.111,.18)||this.frogs.some(f=>distance(f,p)<.554*f.size)||
        this.bugs.some(b=>b!==mother&&!b.tunnel&&distance(b,p)<.5*b.size+.055)||
        this.litter.fruit.some(f=>distance(f,p)<.5*f.size+.069))return false
    }
    return true
  }
  /** A well-fed female takes the cost of a new juvenile out of her own
   * reserves. Shelter and moisture set the recruitment rate. */
  private recruit() {
    this.broodDue=.91+this.rand()*1.23
    if(this.nesting){
      const mother=this.nesting
      this.nesting=undefined
      if(mother.mode!=='brood')return
      if(!this.clearBehind(mother)){
        mother.wait=mother.intent=0
        return
      }
      const a=mother.yaw+Math.PI+(this.rand()-.5)*.084
      const x=mother.x+Math.sin(a)*.237*mother.size,z=mother.z+Math.cos(a)*.237*mother.size
      const baby=new Woodlouse(this.next++,{x,z},this.seed,true)
      baby.emerge(mother,a)
      mother.wait=2
      this.bugs.push(baby)
      mother.biomass-=baby.biomass
      mother.reproduction=34+this.rand()*27
      this.broodDue=3.3+this.rand()*4.18
      this.births++
      this.report(baby.id,'birth','A young woodlouse emerges from its mother’s brood pouch.')
      return
    }
    if(this.bugs.length>=capacity||this.weather.moisture<.43)return
    const density=this.bugs.length/capacity
    if(this.rand()<(density**3)*1.31)return
    const pool=this.bugs.filter(b=>b.age>32&&b.biomass>.113&&b.reproduction<=0&&b.hunger<.62&&this.clearBehind(b))
    const mother=pool[Math.floor(this.rand()*pool.length)]
    if(!mother)return
    this.nesting=mother
    mother.brace()
    this.broodDue=.229
  }
  release(){
    return this.litter.release(this.bugs.filter(b=>!b.tunnel&&!b.captive))
  }
  tick(dt=stepTime) {
    this.weather.step(dt)
    this.litter.step(dt,this.bugs)
    const {litter,weather,habitat,frogs,bugs}=this
    for(const b of bugs)b.step(dt,litter,weather,habitat,frogs,bugs,this.report)
    for(let i=0;i<frogs.length;i++)frogs[i].step(dt,litter,weather,habitat,bugs,frogs[1-i],this.report)
    settle(bugs,frogs,litter.fruit,habitat)
    this.colony.step(dt,bugs,frogs)
    this.broodDue-=dt
    if(this.broodDue<=0)this.recruit()
  }
}
