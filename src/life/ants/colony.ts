import type { Habitat } from '../../world/habitat'
import { lip, shaft, topV, type Nest } from '../../world/strata/nest'
import { clamp, random, smooth } from '../../world/terrain'
import { angle, approach, type Climate, type Report, type Understory } from '../cycles'
import type { Dart } from '../hunter'
import type { Woodlouse } from '../detritivores'
import { Ant, larder, nursery, Pip, royal, Young } from './animals'
import { feedingSite, Nursery, readyToMove } from './nursery'
import { ahead, direction, entrance, Galleries, span, type Site } from './routes'
import { pantry, Stores } from './stores'
import { Contact } from './contact'
import { Midden } from './midden'
import { dock, stride, visitors, walk } from './stride'

const {abs,min,max}=Math
const mess={x:-2.518,v:1.074}

/** The colony has no master itinerary. Each worker responds to local
 * scent, hunger, touches and its own fading memory of a food source.
 * Returning foragers, larvae and nestmates compete for the same stores. */
export class Colony {
  readonly ants:Ant[]=[]
  readonly queen:Ant
  readonly stores:Stores
  readonly nursery:Nursery
  readonly midden:Midden
  readonly paths:Galleries
  readonly r:()=>number
  private contact=new Contact()
  private next=0
  private interval=0
  private alert=0
  private quiet=new WeakMap<Woodlouse,number>()
  private lastNotice=-9
  private nextDrink=0
  deaths=0
  guards=0
  losses=0
  constructor(readonly seed:number,readonly nest:Nest,habitat:Habitat,
      private litter:Understory,private climate:Climate,private report:Report){
    const r=this.r=random(seed^0x5e756)
    this.paths=new Galleries(habitat)
    this.stores=new Stores(seed,litter,this.paths)
    this.midden=new Midden(seed,this.paths)
    this.nursery=new Nursery(seed,this.paths,report)
    this.queen=new Ant(++this.next,'queen',royal.x,royal.v,.084+r()*.082,819,seed)
    this.queen.reserve=.00891
    this.ants.push(this.queen)
    this.plan()
    for(const [x,v,theta] of [[-2.565,1.284,1.71],[-2.441,1.12,-2.87],[-2.164,.978,-2.66]]){
      const a=new Ant(++this.next,'soldier',x,v,theta,118+r()*613,seed)
      // A mature nest has overlapping generations. The three older
      // soldiers did not all emerge on the same day.
      a.age=Math.max(a.age,a.expiry-(a.index-1)*422+93*Math.sin(a.age))
      this.ants.push(a)
    }
    const here=[
      [-2.338,.454,-.33],[-1.999,.598,-2.42],[-2.38,.641,-1.34],[-2.22,.679,1.9],
      [-1.711,.899,-1.53],[-1.615,.918,-.638],[-1.869,.691,.98],[-2.384,.92,-1.28],
      [-2.551,1.169,1.82],[-2.586,1.426,-1.33],[-2.772,1.623,-2.52],[-2.39,1.777,1.32],
      [-2.944,1.817,2.795],[-3.083,1.982,2.35],[-2.723,1.974,-1.18],[-3.34,1.753,1.56],
      [-2.089,2.017,-.29],[-1.594,2.095,.44],[-1.339,2.167,.72],
    ]
    for(const [i,[x,v,theta]] of here.entries()){
      const a=new Ant(++this.next,'worker',x,v,theta+(r()-.5)*.24,i<8?33+i*22:233+r()*397,seed)
      if(i>=8)a.age=max(a.age,a.expiry-43-56*(i-8)-22*Math.sin(a.age))
      if(this.paths.gap(x,v)<.024){
        for(let j=1;j<94;j++){
          const p=ahead({x,v},.028*Math.sqrt(j),j*2.399963)
          if(this.paths.gap(p.x,p.v)<.053||this.ants.some(b=>span(b,p)<.08))continue
          a.x=p.x;a.v=p.v;break
        }
      }
      this.ants.push(a)
      if(i===9||i===14){
        const pip=this.stores.pips.find(p=>p.source!==undefined&&!p.carrier)
        if(pip){
          a.familiar={x:pip.x,v:pip.v}
          a.locationKnown=28
          a.claim(pip)
          a.load=pip;pip.lift(a)
          this.deliver(a)
        }
      }else if(i===0){
        const egg=this.nursery.young.find(b=>readyToMove(b))
        if(egg)this.attend(a,egg,true)
      }else a.wait=.06+r()*.72
    }
    this.locate()
  }

  get biomass(){
    let total=this.stores.food
    for(const a of this.ants)total+=a.biomass
    for(const r of this.midden.items)total+=r.mass
    for(const b of this.nursery.young)total+=b.mass
    for(const p of this.stores.pips)total+=p.mass
    return total
  }

  // The tongue takes the worker while her load tumbles back onto the
  // moss. The seed can be discovered again by the next forager.
  grab(a:Ant){
    const item=a.load??a.charge
    if(a.load?.kind==='pip')this.stores.drop(a,a.load)
    else if(item){
      item.carrier=item.claimed=undefined
      item.lifted=0
      a.load=undefined
    }
    a.finish()
    a.speed=a.turn=0
    this.stores.disturb(a)
    for(const b of this.ants)if(!b.captive&&b.v>lip-.029&&span(a,b)<.347){
      b.brushedBy(a)
      b.retreat=6.7+6*b.rand()
    }
  }
  swallow(a:Ant){
    const i=this.ants.indexOf(a)
    if(i>0){
      this.ants.splice(i,1)
      this.losses++
    }
  }

  private plan(){
    this.paths.clear(this.litter.fruit)
    this.midden.obstacles()
    this.nursery.protected(this.paths,this.queen)
  }
  private locate(){
    for(const a of this.ants){
      this.nest.sample(a.x,a.v,a.location)
      if(a.load&&a.progress===0){
        const p=a.grasp
        a.load.x=p.x;a.load.v=p.v
      }
    }
    for(const b of this.nursery.young)this.nest.sample(b.x,b.v,b.location)
    this.midden.locate(this.nest)
  }
  private birth=(b:Young)=>{
    const a=new Ant(++this.next,b.soldier?'soldier':'worker',b.x,b.v,b.heading,0,this.seed,b.size)
    a.husk=b
    b.adult=a
    a.reserve=b.mass-a.bodyMass
    a.doing('emerge','Unfolding her legs','Newly emerged from the pupal skin, this pale adult will darken as her cuticle hardens.')
    a.wait=1.73
    this.ants.push(a)
    this.report(a.id,'birth',b.soldier?'A pale young soldier unfolds her legs in the ant nursery.':
      'A young worker emerges from its pupal skin in the ant nursery.')
  }
  private returnHome(a:Ant){
    walk(a,{x:-2.411+.29*a.rand(),v:1.034-.058*a.rand()},this.paths)
    if(a.retreat>0)a.doing('return','Retreating to cover','A sharp alarm scent marks the break in the trail. She takes shelter in the galleries.')
    else a.doing('return',this.climate.rain>.48?'Sheltering from rain':'Returning to the nest',
      this.climate.rain>.48?'Raindrops disrupt the scent trails. She heads down to the drier galleries.':
      'She follows her home bearing back to the food store.')
    a.wait=.84+a.rand()*.69
  }
  private drink(a:Ant,source?:number){
    const {bins}=this.stores
    let best=-Infinity,slot=-1
    for(const [i,p] of bins.entries()){
      if(source!==undefined&&i!==source)continue
      if(p.food<.0004||this.ants.some(b=>b!==a&&b.task==='drink'&&b.station===i))continue
      const value=-span(a,p)+min(.006,p.food)*41+(a.nurse&&i>0?.52:0)
      if(value>best){best=value;slot=i}
    }
    if(slot===-1)return false
    const site=bins[slot]
    if(!dock(a,site,this.paths,this.ants))return false
    a.station=slot
    a.doing('drink','Filling her crop',a.nurse?'The larvae depend on food carried from the seed store.':
      'The food store holds the remains of earlier harvests.')
    a.wait=.79+a.rand()*.74
    return true
  }
  private supply(a:Ant){
    const bins=this.stores.bins
    let index=0
    for(const i of [1,2]){
      if(!this.ants.some(b=>b.task==='relay'&&b.station===i)&&
          bins[i].food<min(.0074,bins[index].food))index=i
    }
    if(!index)return false
    if(a.crop<.7)return bins[0].food>.003&&this.drink(a,0)
    if(!dock(a,bins[index],this.paths,this.ants))return false
    a.station=index
    a.doing('relay','Sharing food','Nurses have depleted a store near the brood. She brings crushed food from the entrance.')
    a.wait=1.156
    return true
  }
  private deliver(a:Ant){
    const load=a.load!
    if(load.kind==='remains'){
      const site=this.midden.edge(a)
      if(!dock(a,site,this.paths,this.ants,direction(site,entrance),a.size*.61)){
        walk(a,ahead(site,a.reach,direction(site,entrance)),this.paths,site)
      }
      a.visiting=site
      a.doing('clear','Clearing the nest','She carries a dead nestmate out to the litter, away from the nursery.')
      a.wait=1.3
      return
    }
    const pip=load.kind==='pip'
    const upper=!pip&&!!load.cot
    if(!pip&&load.cot&&load.haul>6.6&&span(a,nursery)<.294)this.nursery.reserve(load,a.grasp)
    const target=pip?this.stores.vacancy():load.cot??this.nursery.cluster(load)
    const approach=load.stalled>.87||load.haul>6.9?undefined:pip?.36:upper?direction(target,nursery):undefined
    if(!dock(a,target,this.paths,this.ants,approach)){
      walk(a,ahead(target,a.reach,direction(target,pip?mess:upper?nursery:royal)),this.paths,target)
    }
    a.visiting=target
    if(pip){
      a.doing('store',a.v>lip?'Carrying food home':'Storing a harvest',
        a.v>lip?'She lays a chemical trail back from the fig. Other workers can follow it to the food.':
        'She takes her load to the seed store beneath the entrance.')
    }else{
      a.doing('bring',upper?'Moving brood':'Gathering eggs',
        upper?'She carries the developing brood to the warmer shelf where the nurses feed the larvae.':
          'She lifts the newly laid egg into the cluster beside the queen.')
    }
    a.wait=.88+a.rand()*.41
  }
  private attend(a:Ant,b:Young,lift:boolean){
    if(lift&&!this.nursery.reserve(b))return false
    const meal=!lift&&b.stage==='larva'
    const aim=lift||b.stage==='egg'?{x:b.x,v:b.v}:feedingSite(b)
    if(!dock(a,aim,this.paths,this.ants,lift?undefined:b.heading)){
      a.destination=undefined
      return false
    }
    a.claim(b)
    if(lift)a.doing('lift','Gathering brood','She feels for a safe grip on the brood before carrying it to the cluster.')
    else if(meal)a.doing('nourish','Feeding a larva','This larva raises its head for food. The nurse can share a meal from her crop.')
    else a.doing('clean','Tending the brood','The nurse uses her antennae and mouthparts to inspect and clean the brood.')
    a.wait=lift?1.06:meal?1.5+a.rand()*.67:1.12+a.rand()*.61
    return true
  }
  private forage(a:Ant){
    const {paths:g,climate:w,stores}=this
    if(a.retreat>0||a.crop<.149&&stores.food>.003&&a.outside>16||a.outside>34+8*a.rand()||w.rain>.56&&a.outside>4&&a.rand()<.82){
      this.returnHome(a);return
    }
    if(a.v<lip+.075){
      const site={x:shaft+(a.rand()-.5)*.257,v:lip+.146+a.rand()*.127}
      if(g.gap(site.x,site.v)<.051)site.x=shaft
      walk(a,site,g)
      a.doing('depart','Leaving the nest','Low stores or a hungry brood draw foragers to the entrance.')
      return
    }
    const pip=stores.smell(a,false,w.rain)
    if(pip&&dock(a,pip,g,this.ants)){
      a.claim(pip)
      a.doing('collect',pip.pulp?'Gathering pulp':'Gathering a fig seed',
        'Her antennae have traced the scent of a split fig to a loose fragment.')
      a.wait=.752+a.rand()*.495
      return
    }
    const trail=stores.sniff(a)
    if(trail&&walk(a,trail,g)){
      a.doing('trail','Following a trail','A returning nestmate left a line of scent on the litter. She tests it with both antennae.')
      return
    }
    if(a.locationKnown>0&&a.familiar&&span(a,a.familiar)>.19&&walk(a,a.familiar,g)){
      a.doing('scout','Revisiting a fig','She remembers picking up food here. Her memory fades if she finds nothing.')
      return
    }
    a.locationKnown=0
    a.clue=undefined
    const radius=span(entrance,a),yaw=radius>2.91?direction(a,entrance):a.heading
    const r=a.rand
    for(let i=0;i<16;i++){
      const target=ahead(a,.21+r()*.461,yaw+(r()-.5)*(i<4?2.54:6.28))
      if(target.v<lip+.084||g.gap(target.x,target.v)<.068||
          span(target,entrance)>3.45||!g.clearLine(a,target,.036))continue
      walk(a,target,g)
      a.doing('scout','Scouting for food',w.rain>.42?'The rain has diluted the trails. She tests the damp litter for fresh scent.':
        'Beyond the trail, she samples a small patch of litter for the scent of ripe fruit.')
      a.wait=.096+r()*.23
      return
    }
    this.returnHome(a)
  }
  private guard(a:Ant){
    const {paths:g,stores}=this
    const milling=this.ants.some(b=>b.task==='open')
    const watch=this.ants.some(b=>b!==a&&b.caste==='soldier'&&(b.v>1.317||b.task==='guard'&&b.destination&&b.destination.v>1.4))
    const pip=stores.smell(a,true,0)
    if((watch||stores.food<.015)&&!milling&&pip&&dock(a,pip,g,this.ants,.157)){
      a.claim(pip)
      a.doing('open',pip.pulp?'Breaking up fruit':'Cracking a seed','Her broad head houses the muscles that close the jaws. Crushed fragments can be shared.')
      a.wait=1.86+a.rand()*1.37
      return
    }
    let post:Site
    const r=a.rand
    if(!watch||this.alert>.81&&a.v>1.214)post={x:shaft+(r()-.5)*.304,v:lip+.068+r()*.147}
    else if(a.v>1.215||r()<.446)post={x:-2.421+r()*.082,v:1.043+r()*.059}
    else post={x:-2.295+r()*.259,v:.683+r()*.051}
    if(g.gap(post.x,post.v)<.044)post={x:-2.333,v:.741}
    walk(a,post,g)
    a.doing('guard',post.v>lip?'Guarding the entrance':'Patrolling the galleries',
      this.alert>.14?'Alarm from the entrance draws her towards the disturbance.':'She samples vibrations and the scent of passing nestmates.')
    a.wait=2.1+4*r()
    a.bearing=post.v>lip?.45+r()*2.2:direction(post,entrance)
  }

  // Choose room at a free edge of the chamber. A short wait near the
  // next job is preferable to a whole room converging on one waypoint.
  private settle(a:Ant,near:Site,radius:number){
    const g=this.paths
    let best=-Infinity,site:Site|undefined
    for(let i=0;i<34;i++){
      const origin=i<19?near:i<29?royal:{x:-2.34,v:.95}
      const p=ahead(origin,(i<19?radius:.269)*Math.sqrt(a.rand()),a.rand()*6.28)
      const room=g.gap(p.x,p.v)
      if(room<.042)continue
      let nearest=.152
      for(const b of this.ants){
        if(b===a)continue
        const occupied=b.destination&&span(b,b.destination)<.33?b.destination:b
        const dist=span(occupied,p)-.284*b.size
        nearest=min(nearest,dist)
      }
      if(nearest<.034)continue
      const value=nearest+.59*min(room,.083)-.064*span(p,a)-.032*span(p,near)
      if(value>best){best=value;site=p}
    }
    if(!site||!walk(a,site,g)){
      a.destination=undefined
      a.path.length=0
    }
  }

  private choose(a:Ant){
    const {paths:g,queen:q,stores,nursery:col}=this
    if(a.load){this.deliver(a);return}
    const busy=this.ants.filter(b=>b!==a&&b.task==='drink').length
    if(a.v<lip+.01&&a.crop<(a.nurse?.421:.193)&&stores.food>.0008&&busy<3&&this.drink(a))return
    if(a.caste==='soldier'){this.guard(a);return}
    const shell=this.midden.find(a)
    if(shell&&dock(a,shell,g,this.ants,shell.heading+Math.PI*.5,.549*a.size)){
      a.claim(shell)
      a.doing('retrieve','Inspecting a nestmate','The scent of a dead nestmate has changed. She feels for a grip around the waist.')
      a.wait=1.41
      return
    }
    if(!a.nurse&&a.v>lip){this.forage(a);return}
    const tending=a.nurse
    if(tending&&a.v<1.203){
      const gift=q.crop<.752&&a.crop>.42&&q.task!=='lay'&&this.nextDrink<=0&&!this.ants.some(b=>b.task==='offer')
      if(gift&&span(a,q)<.56&&dock(a,q.grasp,g,this.ants,q.heading)){
        a.doing('offer','Feeding the queen','The queen spends her reserves laying eggs. A nurse brings food directly to her mouth.')
        a.wait=1.41+a.rand()*.69
        return
      }
      const b=col.choose(a)
      if(b){
        const lift=readyToMove(b)
        if((lift||b.stage!=='larva'||b.hunger>.34&&a.crop>.25)&&this.attend(a,b,lift))return
        if(b.stage==='larva'&&a.crop<.59&&stores.food>.0005&&busy<3&&this.drink(a))return
      }
      const origin=a.x< -1.957?royal:nursery
      for(let j=0;j<12;j++){
        const p=ahead(origin,.081+.178*a.rand(),a.rand()*Math.PI*2)
        if(g.gap(p.x,p.v)<.054||this.ants.some(o=>o!==a&&span(o,p)<.068))continue
        if(walk(a,p,g)){
          a.doing('clean','Inspecting the chamber','She checks the surface near the brood with her antennae.')
          a.wait=.47+a.rand()*1.41
          return
        }
      }
    }
    if(!a.nurse&&this.supply(a))return
    if(!a.nurse&&stores.stock>0&&!this.ants.some(b=>b.caste==='soldier'||b.task==='open')){
      const pip=stores.smell(a,true,0)
      if(pip&&dock(a,pip,g,this.ants,.38)){
        a.claim(pip)
        a.doing('open','Breaking up food','No soldier is available to open the seed. A small worker gnaws through the coat.')
        a.wait=5.61+2.38*a.rand()
        return
      }
    }
    if(a.nurse){
      this.settle(a,a.x> -2.043?nursery:royal,.243)
      a.wait=.869+a.rand()*2.094
      a.doing('rest','Waiting near the brood','Other workers are already tending the brood.')
      return
    }
    const traffic=this.ants.filter(b=>b.v>=lip||b.task==='depart').length
    const rain=this.climate.rain
    const available=this.ants.filter(b=>b.caste==='worker'&&!b.nurse).length
    const limit=min(max(1,Math.ceil(available*.63)),stores.food<.014?9:stores.food<.05?7:4)
    if(!a.retreat&&(traffic<limit||a.locationKnown>0&&traffic<limit+2)&&rain<.58+.29*a.rand()){
      this.forage(a)
      return
    }
    this.settle(a,royal,.316)
    if(a.retreat>0)a.doing('rest','Sheltering inside','She waits for the alarm scent on the trail to fade.')
    else a.doing('rest',rain>.58?'Waiting out the rain':'Resting in the galleries',
      rain>.58?'The rain is washing away the trails to food.':'Other workers are outside. She stays close to the food store.')
    a.wait=1.49+a.rand()*2.57
  }

  private avoid(a:Ant,frogs:Dart[],bugs:Woodlouse[]){
    if(a.v<lip-.092||a.progress>.042||a.task==='escape')return
    const g=this.paths
    if(a.rethink>0)return
    a.rethink=.061+a.rand()*.112
    const guard=a.caste==='soldier'
    const home=span(a,entrance)
    let target:Site|undefined,near=Infinity,bug:Woodlouse|undefined,risk=.379
    for(const f of frogs){
      const p={x:f.x,v:topV(f.z)},d=span(a,p)-f.size*.459
      const familiar=a.warning&&span(a.warning,p)<.21
      if(d<near&&d<(f.hop>.02?.538:familiar?.057:.131)){
        near=d;target=p;risk=f.size*.459+.188
      }
    }
    if(a.stress>0&&!target&&a.threat)target=a.threat
    if(!guard&&!target&&!a.load&&a.retreat<=0&&a.v>lip+.022){
      const warning=this.stores.warn(a)
      if(warning){
        a.retreat=5.1+warning.strength*11
        a.alarm=.76
        a.finish()
        this.returnHome(a)
        return
      }
    }
    if(!target)for(const b of bugs){
      if(b.captive||b.tunnel||abs(b.x-a.x)>.471||b.mode==='emerge'||b.mode==='brood'||
          guard&&(this.quiet.get(b)??0)>this.climate.time)continue
      const p={x:b.x,v:topV(b.z)},d=span(a,p)-b.size*.413
      if(d<near&&d<(guard&&home<.49?.298:.085)){
        near=d;target=p;bug=b
      }
    }
    if(target&&a.cooldown<=0){
      if(home<.39)this.alert=1
      a.alarm=1
      if(guard&&bug&&home<.463){
        if(a.task!=='probe')a.finish()
        a.victim=bug.id
        const facing=direction(a,target)
        const end=Math.cos(bug.yaw-Math.PI*.5-facing)
        const reach=bug.size*(.274+(.203-.17*bug.curl)*end*end)+a.reach
        if(a.v>lip&&span(a,target)<reach+.036&&Math.cos(a.heading-facing)>.82){
          bug.repulsed(a)
          this.guards++
          this.quiet.set(bug,this.climate.time+6.9+3.06*a.rand())
          a.cooldown=3.56
          a.bearing=direction(a,target)
          a.destination=undefined
          a.aim=target
          a.doing('probe','Defending the entrance','Her antennae touched a woodlouse beside the entrance. She holds her ground with open mandibles.')
          a.wait=.712
          if(this.climate.time-this.lastNotice>19){
            this.report(a.id,'escape','An ant soldier turns a woodlouse away from the entrance.')
            this.lastNotice=this.climate.time
          }
          return
        }
        if(a.task!=='probe'||!a.aim||span(a.aim,target)>.047){
          const p=ahead(target,reach,direction(target,a))
          walk(a,p,g,target)
          a.doing('probe','Investigating a visitor','She feels movement by the entrance and approaches with her jaws open.')
          a.wait=.36
        }
        return
      }
      if(a.load?.kind==='remains'&&a.v>lip+.061){
        // A sudden vibration outside makes her let go before fleeing.
        const b=a.load
        b.carrier=undefined
        b.lifted=0
        b.heading=a.heading+Math.PI*.5
        a.load=undefined
      }
      a.finish()
      if(!bug||!a.warning||a.warning.radius<.43){
        a.warning={x:target.x,v:target.v,radius:bug?bug.size*.413+.121:risk,remaining:bug?2.45:9.2}
      }
      a.cooldown=bug?.617:1.689
      const yaw=direction(target,a)
      for(let i=0;i<14;i++){
        const away=ahead(a,(bug?.119:.281)+a.rand()*.19,yaw+(a.rand()-.5)*(i<7?1.83:5.38))
        if(g.gap(away.x,away.v)<.049||!g.clearLine(a,away,.028))continue
        walk(a,away,g)
        break
      }
      a.wait=.174
      a.doing('escape',bug?'Making way':'Fleeing a frog',
        bug?'She moves away from the footfalls of a much larger animal.':'A sudden movement shakes the litter. She breaks away from the trail.')
      return
    }
    if((a.task==='scout'||a.task==='trail'||a.task==='depart')&&a.v>lip+.082&&
        this.stores.smell(a,false,this.climate.rain)){
      a.finish()
      this.forage(a)
    }
  }

  private complete(a:Ant){
    const {stores,queen:q}=this
    const c=a.charge
    if(c&&(a.task==='lift'||a.task==='collect'||a.task==='retrieve')){
      if(c.kind==='pip'){
        a.familiar={x:c.x,v:c.v}
        a.locationKnown=25+a.rand()*33
        a.mark=undefined
      }
      a.load=c
      c.lift(a)
      this.deliver(a)
      return
    }else if(a.load&&a.visiting&&(a.task==='store'||a.task==='bring'||a.task==='clear')){
      const b=a.load,p=a.visiting
      b.x=p.x;b.v=p.v
      b.lifted=0
      b.carrier=undefined
      if(b.kind==='pip'){
        b.stored=true
        stores.deliveries++
        a.mark=undefined
        if(this.climate.time-this.lastNotice>15){
          this.report(a.id,'feeding',b.pulp?'An ant carries a piece of fig into the nest.':'A worker brings a fig seed down to the food store.')
          this.lastNotice=this.climate.time
        }
      }else if(b.kind==='remains'){
        b.carriedOut=this.midden.outside(b)
        b.heading=a.heading+Math.PI*.5
        if(b.carriedOut){
          this.midden.cleared++
          this.report(a.id,'decay','A worker leaves a dead nestmate in the litter outside the nest.')
        }else b.freeAt=b.age+3.46
      }else{
        this.nursery.relocations++
        b.bed=p.v>.73?2:1
        b.heading=(p as Site&{heading:number}).heading??direction(b,nursery)
        if(b.bed===2&&this.climate.time-this.lastNotice>11){
          this.report(a.id,'rest','A nurse settles the developing brood on the upper shelf.')
          this.lastNotice=this.climate.time
        }
      }
      a.load=undefined
    }else if(a.task==='open'&&c?.kind==='pip')stores.open(c)
    else if(a.task==='clean'&&c?.kind==='brood')c.cleaned=6.4+5.7*a.rand()
    else if(a.task==='nourish'&&c?.kind==='brood')this.nursery.feed(c,a)
    else if(a.task==='offer'){
      const meal=max(0,min(q.capacity-q.reserve,a.reserve-.00012,.00231))
      q.reserve+=meal;a.reserve-=meal
      this.nextDrink=6
    }else if(a.task==='drink'){
      const bin=stores.bins[a.station]
      const meal=min(bin.food,a.capacity-a.reserve)
      bin.food-=meal
      a.reserve+=meal
    }else if(a.task==='relay'){
      const meal=max(0,a.reserve-.00086)
      stores.bins[a.station].food+=meal
      a.reserve-=meal
    }
    a.finish()
    a.wait=.094+a.rand()*.326
  }

  private act(a:Ant,dt:number){
    a.time+=dt
    a.cooldown-=dt
    a.rethink-=dt
    a.stress=max(0,a.stress-dt)
    if(a.warning&&(a.warning.remaining-=dt)<=0)a.warning=undefined
    a.retreat=max(0,a.retreat-dt)
    a.locationKnown=max(0,a.locationKnown-dt)
    a.outside=a.v>lip?a.outside+dt:0
    a.alarm=max(0,a.alarm-dt*.467)
    a.work=approach(a.work,0,dt*4.86)
    if(a.load){
      a.load.measure(a,dt)
      const b=a.load
      if(b.kind==='pip'){
        this.stores.deposit(a)
        if(a.v>lip+.047&&(b.stalled>4.1||b.haul>23||a.task==='escape'&&b.haul>9.6)){
          this.stores.drop(a,b)
          a.finish()
          a.retreat=6.7
          this.returnHome(a)
          a.doing('return','Leaving food behind','She has lost time on the way home. She drops her load to reach cover more quickly.')
          return
        }
      }
      if(!a.progress&&a.task!=='escape'){
        const site=b.kind==='remains'?this.midden.ready(a):
          b.kind==='pip'?this.stores.ready(a,b):this.nursery.ready(a,b)
        if(site){
          a.destination=a.bearing=undefined
          a.path.length=0
          a.visiting=a.aim=site
          if(b.kind==='remains'&&!this.midden.outside(site))a.doing('clear','Setting down her load',
            'She cannot get through the passage. Another worker can take over once the way is clear.')
        }
      }
      if(a.task!=='escape'&&a.task!=='bring'&&a.task!=='store'&&a.task!=='clear'){
        this.deliver(a);return
      }
    }
    const dest=a.destination
    if(dest&&a.progress===0){
      const d=span(a,dest)
      const aligned=a.bearing===undefined||abs(angle(a.heading,a.bearing))<.137&&abs(a.turn)<2.57
      if(d>.0094||!aligned||a.squeeze>.004){
        if(a.stalled>1.31||a.time>(a.task==='escape'?1.82:9.6+7.86*d)){
          if(a.load)this.deliver(a)
          else {a.finish();a.wait=.21+a.rand()*.47}
        }
        return
      }
    }
    if(a.task==='rest'&&!dest){
      a.wait-=dt
      if(a.wait<=0)this.choose(a)
      return
    }
    if(a.wait<=0){
      a.finish()
      this.choose(a)
      return
    }
    a.progress=clamp(a.progress+dt/a.wait)
    const p=a.progress
    const c=a.charge
    if(c||a.aim||a.task==='offer'){
      a.work=smooth(0,.29,p)*smooth(1,.79,p)
      if(c?.kind==='brood')c.care=max(c.care,a.work)
      if(c&&(a.task==='lift'||a.task==='collect'||a.task==='retrieve'))c.lifted=smooth(.377,.95,p)
      if(a.load&&a.visiting&&(a.task==='bring'||a.task==='store'||a.task==='clear')){
        a.load.x=a.visiting.x;a.load.v=a.visiting.v
        a.load.lifted=1-smooth(.16,.76,p)
        if(a.load.kind==='brood')a.load.heading=(a.visiting as Site&{heading:number}).heading??a.heading
        if(a.load.kind==='remains')a.load.heading=a.heading+Math.PI*.5
      }
      if(a.task==='open'&&c?.kind==='pip'){
        c.lifted=smooth(.18,.37,p)
        c.cracked=smooth(.434,.993,p)
      }
    }
    if(p>=1)this.complete(a)
  }

  step(dt:number,bugs:Woodlouse[],frogs:Dart[]){
    this.interval-=dt
    this.nextDrink-=dt
    this.alert=max(0,this.alert-dt*.37)
    const {ants,stores,paths:g,climate:w,litter}=this
    stores.step(dt,w.rain)
    this.midden.step(dt,w,litter)
    this.nursery.step(dt,this.queen,ants,w,litter,this.birth)
    if(this.interval<=0){
      this.interval=.247
      this.plan()
      // Young adults usually nurse. Older minors can return to the nursery
      // if recruitment falls, while a minimum of scouts continue outdoors.
      const workers=ants.filter(a=>a.caste==='worker').sort((a,b)=>a.age-b.age)
      const need=clamp(workers.filter(a=>a.age<221).length,5,min(8,Math.floor(workers.length*.52)))
      for(const [i,b] of workers.entries())b.nurse=i<need
    }
    for(let i=ants.length-1;i>=0;i--){
      const a=ants[i]
      a.age+=dt
      if(a.age>1.65)a.husk=undefined
      if(a.captive)continue
      const queen=i===0
      const cost=min(a.reserve,dt*(queen?.000009:a.speed>.02?.00000231:.0000013))
      a.reserve-=cost;litter.compost+=cost
      if(queen)continue
      if(a.age>a.expiry&&!a.load&&!a.charge&&ants.length>15&&a.speed<.013&&a.task!=='open'){
        this.midden.retire(a)
        ants.splice(i,1)
        this.deaths++
        continue
      }
      this.avoid(a,frogs,bugs)
      this.act(a,dt)
      stride(a,ants,g,dt)
      visitors(a,bugs,frogs,g)
    }
    this.contact.solve(ants,this.nursery.young,this.midden.items,g)
    this.locate()
    for(const a of ants){
      const len=a.lastStep?Math.hypot(a.x-a.lastStep,a.v-a.lastTurn):0
      if(!a.captive)a.distance+=len
      a.lastStep=a.x;a.lastTurn=a.v
    }
  }
}

