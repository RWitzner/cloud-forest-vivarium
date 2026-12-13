import { Vector3 } from 'three'
import { clamp, random, smooth } from '../../world/terrain'
import { lip } from '../../world/strata/nest'
import type { Caste, Stage } from './types'
import { ahead, span, type Site, type Warning } from './routes'

export const adultLimit=42,broodLimit=36
export const eggMass=.00068
export const adultMass=(major:boolean)=>major?.0124:.0062
export const royal={x:-2.202,v:.551}
export const nursery={x:-1.689,v:.916}
export const larder={x:-2.463,v:1.079}

// The effort belongs to a single trip. It continues across a detour,
// a new choice of destination, or a worker's flight from a predator.
class Load {
  lifted=0
  carrier?:Ant
  claimed?:Ant
  haul=0
  stalled=0
  private mark?:Site
  lift(a:Ant){
    this.carrier=a
    this.lifted=1
    this.haul=this.stalled=0
    this.mark=undefined
  }
  measure(a:Ant,dt:number){
    this.haul+=dt
    if(!this.mark||span(this.mark,a)>.066){
      this.mark={x:a.x,v:a.v}
      this.stalled=0
    }else this.stalled+=dt
  }
}

export class Pip extends Load implements Site {
  readonly kind='pip'
  source?:number
  thrown?:Site&{height:number,delay:number,duration:number,bounce:number}
  stored=false
  cracked=0
  age=0
  constructor(readonly index:number,public x:number,public v:number,
    public size:number,public heading:number,public mass:number,readonly pulp:boolean){super()}
}

export class Young extends Load implements Site {
  readonly kind='brood'
  readonly id:string
  mass:number
  adult?:Ant
  stageAge=24
  bed=0
  cot?:Site&{heading:number}
  care=0
  cleaned=0
  hunger=0
  transport=0
  age=0
  readonly location=new Vector3()
  readonly center=new Vector3()
  readonly jaw=new Vector3()
  private scale:number
  constructor(readonly index:number,public x:number,public v:number,public heading:number,
      public stage:Stage,public phase:number,public soldier:boolean){
    super()
    this.id='brood-'+index
    this.age=phase*45
    this.mass=stage==='egg'?eggMass:stage==='larva'?eggMass+phase*(adultMass(soldier)-eggMass):adultMass(soldier)
    this.scale=.94+.091*random(Math.imul(7193,index))()
    this.hunger=stage==='larva'?.24+.63*random(index*415)():0
  }
  get y(){return this.location.y}
  get z(){return this.location.z}
  get yaw(){return this.heading+Math.PI*.5}
  get size(){
    const adult=this.soldier?.126:.081
    const l=this.soldier?.09:.061
    if(this.stage==='egg')return this.scale*(.022+.004*this.phase+.005*smooth(.85,1,this.phase))
    if(this.stage==='pupa')return this.scale*(l+(adult-l)*smooth(0,.27,this.phase))
    return this.scale*(.031+(l-.031)*smooth(0,1,this.phase))
  }
  get state(){
    if(this.transport>0)return 'Being laid'
    if(this.carrier||this.lifted>.06)return 'In a nurse’s care'
    if(this.stage==='egg')return this.care>.14?'Being groomed':this.phase>.86?'Close to hatching':'Incubating'
    if(this.stage==='pupa')return this.phase>.84?'Ready to emerge':'Developing'
    return this.claimed?.task==='nourish'&&this.care>.14?'Taking food':this.hunger>.62?'Soliciting food':'Growing'
  }
  get reason(){
    if(this.transport>0)return 'The queen curls her abdomen to release this egg onto the clay.'
    if(this.carrier||this.lifted>.06)return 'A nurse holds the brood gently between her mandibles on the way to a new resting place.'
    if(this.stage==='egg')return this.care>.14?'A nurse cleans the egg with her mouthparts.':'The warmth and humidity of the nest set the pace of development.'
    if(this.stage==='pupa')return 'The outline of a '+(this.soldier?'large-headed soldier':'worker')+' shows through the pale skin. It no longer needs feeding.'
    return this.claimed?.task==='nourish'&&this.care>.14?'A nurse is sharing a small meal from her crop.':'The larva cannot leave its bed. Hungry larvae raise their heads to solicit a meal.'
  }
}

/** The colony no longer counts this adult as alive. Its cuticle,
 * identity and remaining nutrients stay in the exhibit. */
export class Remains extends Load implements Site {
  readonly kind='remains'
  age=0
  weathered=0
  freeAt=0
  tilt=0
  carriedOut=false
  mass:number
  x:number
  v:number
  heading:number
  constructor(readonly ant:Ant){
    super()
    this.x=ant.x;this.v=ant.v;this.heading=ant.heading
    this.mass=ant.biomass
  }
  get size(){return this.ant.size}
  get index(){return this.ant.index}
}
export type Cargo=Pip|Young|Remains
export type Task='lay'|'guard'|'probe'|'scout'|'trail'|'emerge'|'rest'|'withdraw'|'escape'|
  'retrieve'|'clear'|'relay'|'depart'|'collect'|'store'|'open'|'drink'|'return'|'bring'|'clean'|'lift'|'nourish'|'offer'

/** One mind per adult. Positions, beliefs and loads belong to the simulation,
 * independent of the camera and of the frame rate of the renderer. */
export class Ant implements Site {
  readonly kind='ant'
  readonly id:string
  readonly rand:()=>number
  readonly size:number
  readonly expiry:number
  readonly location=new Vector3()
  readonly center=new Vector3()
  readonly jaw=new Vector3()
  readonly eyes=new Vector3()
  readonly tip=new Vector3()
  readonly path:Site[]=[]
  readonly bodyMass:number
  readonly capacity:number
  readonly pace:number
  age:number
  reserve:number
  task:Task='rest'
  private action='At rest'
  private motive='She sweeps her antennae between bouts of work.'
  load?:Cargo
  charge?:Cargo
  visiting?:Site
  threat?:Site
  warning?:Warning
  victim?:string
  destination?:Site
  aim?:Site
  bearing?:number
  time=0
  cooldown=0
  work=0
  progress=0
  wait=0
  rethink=0
  pause=0
  back=0
  sidestep=0
  aligning=false
  speed=0
  distance=0
  turn=0
  alarm=0
  laying=0
  stress=0
  retreat=0
  squeeze=0
  resistance=0
  station=0
  lastStep=0
  lastTurn=0
  trail=0
  mark?:Site
  clue?:number
  familiar?:Site
  locationKnown=0
  outside=0
  stalled=0
  lodged=0
  captive=0
  covered=false
  fade=0
  blink=0
  serial=0
  readonly last={x:0,v:0}
  constructor(readonly index:number,readonly caste:Caste,public x:number,public v:number,
    public heading:number,age:number,seed:number,size?:number){
    this.id='ant-'+index
    const r=this.rand=random((seed^0x173ff)+Math.imul(index,79621))
    const major=caste==='soldier',queen=caste==='queen'
    this.bodyMass=queen?.059:adultMass(major)
    this.capacity=queen?.013:major?.0061:.0038
    this.size=size??(queen?.247:major?.134+.012*r():.08+.014*r())
    this.age=age
    this.nurse=caste==='worker'&&age<232
    this.expiry=(major?1620:828)*(1+r()*.53)
    this.reserve=this.capacity*(.37+.59*r())
    this.pace=(major?.221:.258)*(.89+.23*r())
    this.rethink=r()*.21
    this.wait=.15+r()*.75
    this.last.x=x;this.last.v=v
  }
  get y(){return this.location.y}
  get z(){return this.location.z}
  get yaw(){return Math.PI*.5+this.heading}
  get biomass(){return this.bodyMass+this.reserve}
  get tunnel(){return this.v<lip+.045}
  get hidden(){return this.tunnel?1:0}
  get curl(){return 0}
  get crop(){return clamp(this.reserve/this.capacity)}
  husk?:Young
  remains?:Remains
  nurse=false
  get callow(){return 1-smooth(1,36,this.age)}
  get reach(){return this.size*.498}
  get grasp(){return ahead(this,this.reach,this.heading)}
  get active(){return this.task==='offer'||this.task==='nourish'||this.task==='lay'||this.task==='probe'||
      this.task==='collect'||this.task==='open'||this.task==='store'||this.task==='lift'||this.task==='bring'}
  get state(){
    if(this.captive)return 'Caught'
    if(this.remains){
      if(this.remains.carrier)return 'Being carried out'
      if(this.remains.carriedOut)return 'On the refuse pile'
      return this.remains.age<4?'End of life':this.tunnel?'In the gallery':'Among the litter'
    }
    if(this.task==='store'&&this.v>lip)return 'Carrying food home'
    if(this.task==='store'&&this.progress<.14)return 'Returning to the store'
    if(this.task==='store')return 'Setting down food'
    if(this.destination&&this.progress<.09){
      switch(this.task){
        case 'offer':return 'Approaching the queen'
        case 'nourish':return 'Seeking a hungry larva'
        case 'open':return 'Approaching the harvest'
        case 'collect':return 'Following the scent of fig'
        case 'drink':return 'Seeking food'
        case 'clean':return this.charge?'Checking the brood':'Inspecting the chamber'
        case 'lift':return 'Approaching the brood'
        case 'rest':return 'Finding room to rest'
        case 'guard':if(this.destination.v>lip)return 'Going to the entrance'
      }
    }
    return this.action
  }
  get reason(){
    if(this.captive)return 'A dart frog has caught her on the sticky tip of its tongue.'
    if(this.remains){
      if(this.remains.carrier)return 'A worker carries the dead ant away from the nursery.'
      if(this.remains.age<4)return 'This adult has died of old age. Her legs fold as the muscles relax.'
      return this.tunnel?'A worker can detect a change in her scent and carry her out of the colony.':
        'Moisture and decay return the remains to the soil.'
    }
    if(this.task==='store'){
      if(this.v>lip)return 'She leaves a scent trail as she carries food from the fig. Other workers can follow it.'
      if(this.progress>.14)return 'She lowers the fragment into the cache where a soldier can break it apart.'
      return 'She carries food down to the cache just beneath the entrance.'
    }
    if(this.task==='lift'&&!this.progress)return 'A nurse moves newly laid eggs into the cluster and older eggs to the nursery.'
    if(this.task==='nourish'&&!this.progress)return 'A hungry larva is signalling for food. The nurse has a meal stored in her crop.'
    if(this.task==='offer'&&!this.progress)return 'The queen needs food to lay more eggs. The nurse is carrying a meal in her crop.'
    return this.motive
  }
  doing(key:Task,state:string,reason:string){
    this.task=key;this.action=state;this.motive=reason
  }
  claim(c:Cargo){
    this.charge=c;c.claimed=this
  }
  release(){
    if(this.charge){
      this.charge.claimed=undefined
      if(!this.charge.carrier)this.charge.lifted=0
    }
    this.charge=undefined
  }
  finish(){
    this.release()
    this.destination=this.aim=this.visiting=this.victim=this.bearing=undefined
    this.time=this.progress=this.wait=this.stalled=this.lodged=this.pause=this.back=0
    this.path.length=0
    this.aligning=false
    this.rethink=0
    this.doing('rest','Pausing','She sweeps her antennae for the next scent or vibration.')
  }
  brushedBy(p:{x:number,z:number}){
    this.threat={x:p.x,v:this.v+this.z-p.z}
    this.alarm=1;this.stress=1.65
  }
}

