import { clamp, random, smooth } from '../../world/terrain'
import type { Climate, Report, Understory } from '../cycles'
import { Ant, adultLimit, adultMass, broodLimit, eggMass, nursery, Young } from './animals'
import { ahead, direction, span, type Galleries, type Site } from './routes'

const eggs={x:-2.246,v:.436}
// Allow for the width of the full-grown pupa. Neighbouring mouths
// point past each other to leave an exit for a newly eclosed worker.
const nurserySites=[
  [-1.733,.803,1.51],[-1.662,.820,1.61],[-1.599,.841,1.79],[-1.540,.870,2.10],[-1.494,.931,2.916],
  [-1.511,1.009,3.54],[-1.608,1.023,4.35],[-1.678,1.021,4.54],[-1.748,1.009,4.779],
  [-1.819,.983,4.987],[-1.892,.787,.516],[-1.902,.863,.157],
]

export function feedingSite(b:Young){
  return ahead(b,b.size*(b.stage==='larva'?.459:.409),b.heading)
}
function eggSite(queen:Ant){
  const p=ahead(queen,-.578*queen.size,queen.heading)
  p.v-=.008
  return p
}
function upstairs(b:Young){
  return b.bed===1||b.stage!=='egg'||b.phase>.71
}
export function readyToMove(b:Young){
  if(b.transport>0||b.carrier)return false
  if(!b.bed)return true
  return b.bed===1&&(b.stage==='larva'||b.stage==='egg'&&b.phase>.794)
}

export class Nursery {
  young:Young[]=[]
  due:number
  eggs=0
  hatched=0
  emerged=0
  meals=0
  relocations=0
  private next=0
  private r:()=>number
  private laying?:Young
  private interval=0
  private eggAt=0
  constructor(seed:number,private g:Galleries,private report:Report){
    const r=this.r=random(seed^0xf6721)
    this.due=4.5+r()*9
    for(let i=0;i<6;i++){
      const p=this.cluster()
      const egg=new Young(++this.next,p.x,p.v,p.heading,'egg',.041+.905*(i+r())/6,false)
      egg.bed=1;this.young.push(egg)
    }
    const sites=[1,2,3,4,0,9,7,6]
    for(const [i,k] of sites.entries()){
      const [x,v,theta]=nurserySites[k]
      const b=new Young(++this.next,x+r()*.006,v+r()*.006,theta+(r()-.5)*.51,i<5?'larva':'pupa',
        i<5?.117+.65*r():i===5?.862+.078*r():.094+.52*r(),i===7)
      b.bed=2
      b.cot={x:b.x,v:b.v,heading:b.heading}
      this.young.push(b)
    }
  }
  // A nurse chooses an unoccupied place before she lifts an egg.
  // It stays reserved through a detour. In a crowded nursery she can
  // switch to another free recess close to her jaws.
  reserve(b:Young,near?:Site){
    if(!upstairs(b)||b.cot&&!near)return true
    let best=-Infinity
    for(const [x,v,theta] of nurserySites){
      if(this.g.wall(x,v)<.024)continue
      const p={x,v,heading:theta}
      let room=.085
      for(const o of this.young){
        if(b!==o&&o.cot)room=Math.min(room,span(o.cot,p))
      }
      if(room<.027)continue
      const score=room+this.r()*.024-(near?span(p,near)*.46:0)
      if(score>best){
        best=score
        b.cot={x:x+(this.r()-.5)*.006,v:v+(this.r()-.5)*.006,heading:theta+(this.r()-.5)*.348}
      }
    }
    return !!b.cot
  }
  ready(a:Ant,b:Young){
    if(b.stalled<.67&&a.stalled<.36&&b.haul<5.2)return
    if(b.cot){
      if(span(a,b.cot)>.095)return
      // The larva will grow here. Keep the centre of its recess fixed.
      return span(a.grasp,b.cot)<.013?b.cot:undefined
    }
    // The shallow ledge runs along the contour of the chamber.
    // Keep the passage below it open even when the clutch is full.
    const give=smooth(2.4,6.1,b.haul)
    if(span(a,eggs)>.128+.057*give)return
    if(a.visiting&&span(a.grasp,a.visiting)<.011)return a.visiting
    for(const delta of [0,.25,-.25,.408,-.408]){
      const p=ahead(a,a.reach,a.heading+delta)
      if(Math.abs(p.x-eggs.x)>.067+.069*give||Math.abs(p.v-eggs.v)>.024+.008*give||
          this.g.gap(p.x,p.v)<.013||this.g.wall(p.x,p.v)<.061)continue
      if(this.young.every(o=>b===o||span(o.carrier?.visiting??o,p)>.028))
        return {...p,heading:1.55+.47*Math.sin(b.index)}
    }
  }
  cluster(cargo?:Young){
    const r=this.r
    let best={x:eggs.x,v:eggs.v,heading:1.9},value=-Infinity
    const nurse=cargo?.carrier
    for(let k=0;k<(nurse?108:52);k++){
      const angle=r()*6.28,d=Math.sqrt(r())
      const p={x:eggs.x+Math.cos(angle)*(nurse?.081:.058)*d,
        v:eggs.v+Math.sin(angle)*(nurse?.023:.037)*d,heading:.86+r()*1.355}
      if(this.g.wall(p.x,p.v)<.021)continue
      let nearest=1
      for(const b of this.young){
        if(b===cargo||b.carrier&&!b.carrier.visiting)continue
        const occupied=b.carrier?.visiting??b
        const dx=occupied.x-p.x,dv=occupied.v-p.v
        let dist=Math.hypot(dx,dv)
        if(dist<.039){
          // An egg can nestle against a flank much closer than an end.
          // Compare the support of both ovals along the line of contact.
          const radius=(t:number)=>{
            const f=(Math.cos(t)*dx+Math.sin(t)*dv)/(dist||1)
            return .0148*Math.sqrt(.271+.729*f*f)
          }
          dist-=radius(p.heading)+radius(b.heading)
        }else dist-=.024
        nearest=Math.min(nearest,dist)
      }
      let score=Math.min(.00065,nearest)-.0047*d
      if(nurse){
        // Pick an exposed rim of the clutch. A geometrically clear
        // space in its centre may be inaccessible to loaded jaws.
        const yaw=direction(p,nurse)
        let cost=Infinity
        for(const t of [0,.51,-.51,1.02,-1.02]){
          const q=ahead(p,nurse.reach,yaw+t)
          const gap=this.g.gap(q.x,q.v)
          const room=Math.max(0,.039-gap)
          cost=Math.min(cost,room*.38+span(nurse,q)*.029+.0017*Math.abs(t))
        }
        score-=cost
      }
      if(score>value){best=p;value=score}
    }
    return best
  }
  protected(g:Galleries,queen:Ant){
    const tail=ahead(queen,-.271*queen.size,queen.heading),head=ahead(queen,.301*queen.size,queen.heading)
    g.exclude(queen.x,queen.v,.038)
    g.exclude(tail.x,tail.v,.047)
    g.exclude(head.x,head.v,.029)
    // The curling abdomen signals a new egg before it touches down.
    if(queen.task==='lay'){
      const p=eggSite(queen)
      g.exclude(p.x,p.v,.021)
    }
    // Approach the brood from inside the room. Keep the recesses
    // behind the beds clear even between occupants. An egg carried
    // in by a second nurse can close the only way out.
    // The thin spur between the two upper beds is a blind end.
    // In a crowd even a resting nurse needs space to turn around.
    g.exclude(-1.545,1.063,.059)
    for(const [x,v,theta] of nurserySites){
      const back=ahead({x,v},-.05,theta)
      g.exclude(back.x,back.v,.035)
    }
    for(const b of this.young){
      if(b.carrier||b.transport>0)continue
      const r=b.size*(b.stage==='egg'?.27:.283)
      g.exclude(b.x,b.v,r)
      if(b.stage!=='egg'){
        const rear=ahead(b,-b.size*.232,b.heading)
        g.exclude(rear.x,rear.v,r)
        const head=ahead(b,b.size*.229,b.heading)
        g.exclude(head.x,head.v,b.size*(b.stage==='pupa'?.215:.141))
      }
    }
  }
  choose(a:Ant){
    let best=-Infinity,winner:Young|undefined
    const capacity=this.young.filter(b=>b.cot).length
    const here=a.v<.773||a.x> -2.037&&a.v<.955
    for(const b of this.young){
      if(b.claimed||b.transport>0||b.stageAge<3||b.carrier||b.stage==='pupa'&&b.phase>.79)continue
      const d=span(a,b)
      if(d>.59&&!(here||a.v<1.17&&a.x> -2.43))continue
      const move=readyToMove(b)
      if(!move&&(b.stage==='larva'?b.hunger<.34:b.cleaned>0))continue
      if(move&&upstairs(b)&&!b.cot&&capacity>=nurserySites.length)continue
      const need=move?2.16:b.stage==='larva'?b.hunger*2.39:b.stage==='egg'?.223:.096
      const score=need-d*.89-.84*b.care+a.rand()*.29
      if(score>best){best=score;winner=b}
    }
    return winner
  }
  feed(b:Young,nurse:Ant){
    if(b.stage!=='larva')return
    const meal=Math.max(0,Math.min(nurse.reserve-.000081,adultMass(b.soldier)-b.mass,b.soldier?.00186:.00139))
    if(meal<=0)return
    b.mass+=meal
    nurse.reserve-=meal
    b.hunger=0
    this.meals++
  }
  private lay(queen:Ant,adults:Ant[],climate:Climate,dt:number){
    const r=this.r
    const total=adults.length+this.young.length
    const enough=queen.reserve>eggMass+.00162&&this.young.length<broodLimit
    const laying=queen.task==='lay'
    if(!laying){
      if(this.due>0)this.due-=dt*(.58+.46*climate.moisture)
      queen.doing('rest','In the royal chamber','The workers bring her food. She uses those reserves to produce eggs.')
      queen.laying=0
      queen.work=0
      const visitor=adults.find(a=>a.task==='offer'&&a.progress>.012)
      if(visitor){
        queen.doing('rest','Taking food','A nurse shares food from her crop with the queen.')
        queen.work=visitor.work*.96
      }else if(enough&&this.due<=0&&total<39&&this.young.length<18&&
          !this.young.some(b=>!b.bed&&!b.carrier&&span(b,queen)<.19)){
        queen.doing('lay','Laying an egg','Fed by the nurses, the queen curls the tip of her abdomen to lay an egg.')
        queen.time=0
        this.interval=2.93+.97*r()
        this.eggAt=.43+.075*r()
      }
      return
    }
    queen.time+=dt
    const t=queen.time/this.interval
    queen.laying=clamp(t)
    if(t>this.eggAt&&!this.laying){
      const p=eggSite(queen)
      const b=this.laying=new Young(++this.next,p.x,p.v,queen.heading-.22,'egg',0,false)
      queen.reserve-=b.mass
      this.young.push(b)
      this.eggs++
      this.report(queen.id,'birth','The ant queen lays an egg in the lower chamber.')
    }
    if(this.laying)this.laying.transport=1-smooth(this.eggAt,.862,t)
    if(t>=1){
      this.laying=undefined
      queen.laying=0
      queen.finish()
      this.due=(13+r()*18)*(.756+smooth(27,39,total))
    }
  }
  step(dt:number,queen:Ant,ants:Ant[],climate:Climate,litter:Understory,birth:(b:Young)=>void){
    this.lay(queen,ants,climate,dt)
    const rate=(.74+.28*smooth(17,24,climate.temperature))*(.82+.236*climate.moisture)
    for(let i=this.young.length-1;i>=0;i--){
      const b=this.young[i]
      b.age+=dt
      b.stageAge+=dt
      b.care=Math.max(0,b.care-2.37*dt)
      b.cleaned=Math.max(0,b.cleaned-dt)
      if(b.transport>0||b.carrier)continue
      if(b.stage==='egg'){
        b.phase=clamp(b.phase+dt*rate/116)
        if(b.phase>=1&&!b.claimed&&b.bed===2){
          const majors=ants.filter(a=>a.caste==='soldier').length+this.young.filter(o=>o.soldier).length
          b.soldier=majors<3||majors<4&&this.r()<.119
          b.stage='larva'
          b.stageAge=0
          b.phase=0
          b.hunger=.619
          this.hatched++
          this.report(b.id,'growth','An egg hatches. A nurse can now feed the tiny ant larva.')
        }
      }else if(b.stage==='larva'){
        b.hunger=b.mass>=adultMass(b.soldier)-1e-8?0:clamp(b.hunger+dt/24)
        const nourished=clamp((b.mass-eggMass)/(adultMass(b.soldier)-eggMass))
        b.phase=Math.min(nourished,b.phase+dt*rate/(b.soldier?135:91))
        if(b.phase>=.9999&&!b.claimed){
          b.stage='pupa'
          b.stageAge=0
          b.phase=0
          this.report(b.id,'growth','A well-fed ant larva pupates on the nursery shelf.')
        }
      }else{
        b.phase=clamp(b.phase+dt*rate/(b.soldier?145:108))
        if(b.phase>=1&&!b.claimed&&ants.length<adultLimit&&
            !ants.some(a=>span(a,b)<.399*(a.size+b.size))){
          birth(b)
          this.emerged++
          this.young.splice(i,1)
        }
      }
    }
  }
}

