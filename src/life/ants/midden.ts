import { approach, type Climate, type Understory } from '../cycles'
import { lip, shaft, type Nest } from '../../world/strata/nest'
import { Ant, Remains } from './animals'
import { ahead, direction, entrance, type Galleries, type Site, span } from './routes'

/** After death the cuticle stays where the ant settled. A scout must
 * pass near enough to recognise the change of scent. Decomposition
 * goes on even when no worker comes along to remove it. */
export class Midden {
  readonly items:Remains[]=[]
  cleared=0
  private readonly patch:Site
  constructor(seed:number,private g:Galleries){
    this.patch={x:shaft+(seed%3===0?.518:-.494),v:lip+.333}
  }
  retire(a:Ant){
    a.finish()
    a.speed=a.turn=a.work=a.alarm=0
    const shell=a.remains=new Remains(a)
    this.items.push(shell)
  }
  obstacles(){
    for(const r of this.items){
      if(r.carrier||r.lifted>.21||r.weathered>.56)continue
      // Steer around the heap outside. Leave the waist accessible to
      // a worker coming to collect a nestmate inside a tight passage.
      if(r.v>lip+.178)this.g.exclude(r.x,r.v,r.size*.417)
      else if(this.g.wall(r.x,r.v)>.087)this.g.exclude(r.x,r.v,r.size*.242)
    }
  }
  find(a:Ant){
    if(a.v>lip+.214)return
    let best=0,target:Remains|undefined
    for(const r of this.items){
      if(r.carriedOut||r.carrier||r.claimed||r.v>lip+.178||r.age<Math.max(3.1,r.freeAt)||r.weathered>.62)continue
      const d=span(a.grasp,r)
      const reach=(a.nurse?.248:.477)*Math.min(1,(r.age-2)*.416)
      if(d>=reach||reach-d<=best)continue
      const end=ahead(r,Math.min(span(a,r),r.size*.27+.021),direction(r,a))
      if(this.g.clearLine(a,end,.012)){
        best=reach-d
        target=r
      }
    }
    return target
  }
  ready(a:Ant){
    const r=a.load
    if(!r||r.kind!=='remains'||!a.visiting)return
    const here=a.grasp
    if(r.stalled>5.3||r.haul>22&&r.stalled>1.8){
      // A load can jam against a bend. Put it down on the nearest
      // clear bit of clay for a nestmate approaching from another side.
      for(const delta of [0,.38,-.38,.67,-.67]){
        const p=ahead(a,a.reach,a.heading+delta)
        if(this.g.wall(p.x,p.v)>Math.min(.032,r.size*.216))return p
      }
    }
    if(a.v<lip+.097)return
    const close=span(here,a.visiting)<.074
    // Allow a wider choice as the worker tires or meets traffic.
    const jam=r.haul>13||a.stalled>.49
    const tired=r.haul>19
    if(!close&&(!jam||span(here,entrance)<(tired?.131:.241)))return
    if(this.g.gap(here.x,here.v)>(tired?.021:.036)&&here.v>lip+.148)return here
  }
  outside(site:Site){
    return site.v>lip+.154&&span(site,entrance)>.119
  }
  edge(a:Ant){
    let best=-Infinity,spot=this.patch
    for(let i=0;i<36;i++){
      const angle=i*2.399963+.37*a.index,d=.041*Math.sqrt(i)
      const p={x:this.patch.x+Math.cos(angle)*d,v:this.patch.v+Math.sin(angle)*d}
      if(this.g.gap(p.x,p.v)<.071)continue
      let nearest=.25
      for(const b of this.items)if(b.carriedOut)nearest=Math.min(nearest,span(p,b))
      const score=-d-.64*nearest-3.1*Math.max(0,.096-nearest)
      if(score>best){best=score;spot=p}
    }
    return spot
  }
  step(dt:number,w:Climate,litter:Understory){
    for(let i=this.items.length-1;i>=0;i--){
      const r=this.items[i]
      r.age+=dt
      // The worker rolls her load up on edge between the walls of
      // the shaft. Its wide axis can open out again as she emerges.
      const gap=r.carrier?this.g.wall(r.x,r.v):1
      const tilt=r.carrier&&gap<r.size*.55?Math.min(1.13,1.43-gap/r.size):0
      r.tilt=approach(r.tilt,tilt,dt*4.87)
      if(r.age<4||r.carrier||r.claimed)continue
      const rate=r.v>lip?.008+.007*w.rain:.0042
      const original=r.ant.biomass
      const lost=Math.min(r.mass,original*dt*rate*(.41+.84*w.moisture))
      r.mass-=lost
      r.weathered=1-r.mass/original
      litter.compost+=lost
      if(r.mass<=0)this.items.splice(i,1)
    }
  }
  locate(nest:Nest){
    for(const r of this.items){
      const a=r.ant
      a.x=r.x;a.v=r.v
      a.heading=r.carrier?r.carrier.heading+Math.PI*.5:r.heading
      nest.sample(r.x,r.v,a.location)
    }
  }
}

