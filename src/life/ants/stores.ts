import type { Litter, Understory } from '../cycles'
import { random } from '../../world/terrain'
import { lip, topV } from '../../world/strata/nest'
import { Ant, Pip } from './animals'
import { ahead, direction, span, type Galleries, type Site } from './routes'

interface Scent extends Site {
  source:number
  strength:number
  towards:Site
  path:number
}
export const shelf={x:-2.623,v:1.074}
export const pantry={x:-2.432,v:1.066}

/** Small fruit fragments have their own position, freshness and mass.
 * A spent fig can leave seeds long after its skin has decomposed. */
export class Stores {
  pips:Pip[]=[]
  trails:Scent[]=[]
  private hazards:(Site&{strength:number})[]=[]
  bins=[
    {...pantry,food:.017},
    {x:-1.951,v:.514,food:.011},
    {x:-2.052,v:.991,food:.009},
  ]
  get food(){return this.bins[0].food+this.bins[1].food+this.bins[2].food}
  deliveries=0
  openings=0
  tracked=0
  private next=0
  private r:()=>number
  private scattered=new WeakSet<Litter>()
  constructor(seed:number,private litter:Understory,private g:Galleries){
    this.r=random(seed^0x9a641)
    for(let i=0;i<6;i++) {
      const p=this.vacancy()
      const item=new Pip(++this.next,p.x,p.v,.021+this.r()*.011,this.r()*6.28,.0029,this.r()>.72)
      item.stored=true
      this.pips.push(item)
    }
    for(const f of litter.fruit)this.split(f)
  }
  split(f:Litter){
    this.scattered.add(f)
    const r=this.r,k=12+Math.floor(r()*11)
    const v=topV(f.z)
    for(let i=0;i<k&&f.amount>.113&&this.pips.length<152;i++){
      const angle=2.399963*i+f.angle+.54*r()
      const d=(.5+r()**2*.291)*f.size+.031
      const x=f.x+d*Math.cos(angle),w=v+d*Math.sin(angle)
      if(w<lip+.041||this.g.gap(x,w)<.043||
          this.pips.some(p=>(p.x-x)**2+(p.v-w)**2<.00108))continue
      const pulp=r()>.69,size=(.021+.009*r())*(pulp?1.175:1)
      const pip=new Pip(++this.next,x,w,size,6.28*r(),size*.171,pulp)
      pip.source=f.id
      // The blow splits the fruit. The distance each seed is thrown
      // determines its airtime. Sticky pulp loses more on first impact.
      if(f.impact>0){
        const pitch=.38+.25*Math.cos(f.wind),yaw=.29*f.wind,roll=.14*Math.sin(f.wind)
        const forward=.323*f.size*Math.sin(pitch)*Math.cos(roll),side=-.323*f.size*Math.sin(roll)
        // The seeds emerge from the opening on the tilted upper face.
        pip.thrown={
          x:f.x+forward*Math.sin(yaw)+side*Math.cos(yaw),
          v:v-forward*Math.cos(yaw)+side*Math.sin(yaw),
          height:f.size*(.421+.327*Math.cos(pitch))+.029,delay:.077+.013*Math.sin(i*2.7),
          duration:.261+.199*d+.027*Math.sin(i),bounce:pulp?.046:.085
        }
      }
      this.pips.push(pip)
      f.amount-=pip.mass
    }
  }
  get stock(){
    let n=0
    for(const p of this.pips)if(p.stored)n++
    return n
  }
  vacancy(){
    const r=this.r
    let best=shelf,value=-100
    for(let j=0;j<52;j++){
      const a=6.28*r(),d=Math.sqrt(r())
      const p={x:shelf.x+Math.cos(a)*d*.079,v:shelf.v+Math.sin(a)*d*.049}
      if(this.g.gap(p.x,p.v)<.036)continue
      let nearest=.042
      for(const b of this.pips)if(b.stored||b.carrier&&b.carrier.visiting){
        nearest=Math.min(nearest,span(p,b.carrier?.visiting??b))
      }
      const score=nearest-.007*d
      if(score>value){best=p;value=score}
    }
    return best
  }
  // A crowded cache is not a single destination. Try the reachable
  // edge of the pile before insisting on a particular gap in its centre.
  ready(a:Ant,pip:Pip){
    if(pip.stalled<.71&&a.stalled<.39&&pip.haul<10)return
    if(span(a,shelf)>.172)return
    for(const delta of [0,.23,-.23,.43,-.43]){
      const p=ahead(a,a.reach,a.heading+delta)
      if(Math.abs(p.x-shelf.x)>.106||Math.abs(p.v-shelf.v)>.081||this.g.gap(p.x,p.v)<.019)continue
      const clear=this.pips.every(b=>b===pip||!b.stored||span(p,b)>.419*(b.size+pip.size))
      if(clear)return p
    }
  }
  // Release the physical pip when the worker is caught or has to run
  // for shelter. It falls from the jaws, then becomes available to others.
  drop(a:Ant,pip:Pip){
    const from=a.grasp
    let best:Site=a,room=-1
    for(const turn of [0,.86,-.86,1.66,-1.66,2.4,-2.4,Math.PI]){
      const p=ahead(from,.019,a.heading+turn)
      if(p.v<lip+.012)continue
      const score=Math.min(.043,this.g.gap(p.x,p.v))-.004*Math.abs(turn)
      if(score>room){room=score;best=p}
    }
    pip.x=best.x;pip.v=best.v
    pip.age=0
    pip.heading=a.heading+1.079+(pip.index%7)*.109
    pip.thrown={...from,height:.012,delay:0,duration:.056,bounce:pip.pulp?.016:.035}
    pip.lifted=0
    pip.carrier=pip.claimed=undefined
    a.load=a.mark=undefined
  }
  smell(a:Ant,stored:boolean,rain:number){
    const limit=stored?1.9:.774-.29*rain
    let best=0,result:Pip|undefined
    for(const p of this.pips){
      if(p.thrown||p.claimed||p.carrier||p.stored!==stored||p.mass<.00091||
          !stored&&(p.v<lip+.01||a.v<lip+.013))continue
      const d=span(a,p)
      if(d>limit)continue
      const scent=p.pulp?1.26:1
      const value=scent*(limit-d)*(.811+.15*Math.cos(direction(a,p)-a.heading)+.075*a.rand())
      if(value>best){best=value;result=p}
    }
    return result
  }
  // A disturbance spoils the edible scent at a crossing. Wind and
  // throughfall disperse this shorter, more volatile signal.
  disturb(a:Ant){
    this.hazards.push({x:a.x,v:a.v,strength:1})
    for(const t of this.trails)if(span(t,a)<.315)t.strength*=.097
  }
  warn(a:Ant){
    if(!this.hazards.length)return
    const front=a.grasp
    return this.hazards.find(p=>span(front,p)<.182+.19*p.strength)
  }
  deposit(a:Ant){
    if(a.v<lip||!a.load||a.load.kind!=='pip')return
    const here={x:a.x,v:a.v}
    if(!a.mark){a.mark=here;a.trail=0;return}
    const d=span(a.mark,here)
    if(d<.047)return
    a.trail+=d
    this.trails.push({...here,towards:a.mark,source:a.load.source??-1,path:a.trail,strength:1})
    a.mark=here
    if(this.trails.length>420)this.trails.shift()
  }
  // Sample only the arc within range of the two antennae. At a fork,
  // follow the gradient towards the source. A fresh returning nestmate
  // can reinforce a faint trail or pull a scout onto another one.
  sniff(a:Ant){
    const edge=a.grasp
    let winner:Scent|undefined,value=.043
    for(const b of this.trails){
      const dx=b.x-edge.x,dv=b.v-edge.v
      if(Math.abs(dx)>.17||Math.abs(dv)>.17)continue
      const distance2=dx*dx+dv*dv
      if(distance2>.028)continue
      const continuing=a.clue===b.source
      if(continuing&&b.path>a.trail+.045)continue
      const towards=direction(b,b.towards)
      const agree=.51+.49*Math.cos(towards-a.heading)
      const front=(dx*Math.cos(towards)+dv*Math.sin(towards))/.17
      const score=b.strength*(.72+front*.55-distance2*16)*(.31+agree*.69)*
        (continuing?1.42:1)*(.73+.34*a.rand())
      if(score>value){value=score;winner=b}
    }
    if(!winner)return
    const target=ahead(winner.towards,.073,direction(winner,winner.towards))
    if(this.g.gap(target.x,target.v)<.039)return
    if(a.clue!==winner.source)this.tracked++
    a.clue=winner.source
    a.trail=winner.path
    return target
  }
  open(p:Pip){
    const index=this.pips.indexOf(p)
    if(index<0)return
    this.pips.splice(index,1)
    this.openings++
    this.bins[0].food+=.84*p.mass
    this.litter.compost+=.16*p.mass
  }
  step(dt:number,rain:number){
    for(const f of this.litter.fruit)if(!this.scattered.has(f))this.split(f)
    for(let i=this.hazards.length-1;i>=0;i--){
      if((this.hazards[i].strength-=dt*(.054+.13*rain))<=0)this.hazards.splice(i,1)
    }
    const wash=1-dt*(.078+rain*.355)
    let i=0
    for(const s of this.trails){
      s.strength*=wash
      if(s.strength>.062)this.trails[i++]=s
    }
    this.trails.length=i
    for(let j=this.pips.length-1;j>=0;j--){
      const p=this.pips[j]
      if(p.carrier||p.claimed)continue
      p.age+=dt
      if(p.thrown&&p.age>=p.thrown.delay+p.thrown.duration+p.thrown.bounce)p.thrown=undefined
      const waste=Math.min(p.mass,p.mass*dt*(p.stored?.0013:p.pulp?.016:.0048)*(1+.83*rain))
      p.mass-=waste
      this.litter.compost+=waste
      if(p.mass<.00072){
        this.litter.compost+=p.mass
        this.pips.splice(j,1)
      }
    }
  }
}

