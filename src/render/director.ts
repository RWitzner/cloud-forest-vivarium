import * as T from 'three'
import { v3 } from '../world/craft'
import { clamp, floorY, mix, random, smooth, WATER, X, Z } from '../world/terrain'
import { center, cohort, colonyMember, species, type Resident, type Residents } from '../life/residents'
import { Ant, Young } from '../life/ants/animals'
import { antAim, antAngle, antPhoto, onFloor } from './antview'
import { Dart, flight } from '../life/hunter'
import { Woodlouse } from '../life/detritivores'
import { figCenter, figRadius, fruitPosition, type Litter } from '../life/cycles'
import { angleDelta, direction, Lens, look, type View } from './camera'

export const locations={
  home:'Full exhibit',canopy:'Canopy',floor:'Forest floor',water:'Waterfall',soil:'Burrows',nest:'Ant colony'
}
export type Place=keyof typeof locations
const closeups:Record<Exclude<Place,'home'>,()=>View>={
  canopy:()=>look(v3(-3.73,4.505,.54),2.43,-.14,-.217,.752),
  floor:()=>look(v3(-1.48,1.951,1.554),5.03,.095,.266,.71),
  water:()=>look(v3(2.73,2.444,-.595),6.48,-.104,.167,.59),
  nest:()=>look(v3(-2.127,.849,2.687),2.447,.036,.082,.347),
  soil:()=>look(v3(-3.941,.548,2.712),2.064,-.046,.072,.63)
}
type Bearing={yaw:number,pitch:number}
const vec=v3()
const ndc=new T.Vector2()

/** The camera only reads simulation state. Its decisions never consume the
 * creatures' random streams or alter an encounter. */
export class Director {
  private lens:Lens
  private life:Residents
  private next:()=>number
  private ray=new T.Raycaster()
  private boom=new T.Ray()
  place:Place|''='home'
  target?:Resident
  tour=false
  paused=false
  labels=true
  private seconds=0
  private arrival=0
  private elapsed=0
  private framed=0
  private reconsider=0
  private duration=0
  private until=0
  private held=new Map<string,number>()
  private seen=new Map<string,number>()
  private last=''
  private sight:Bearing={pitch:0,yaw:0}
  private manual=false
  private pivot=false
  private meter=1
  private zoomFactor=1
  private origin?:View
  private fruit?:Litter
  private drifting=0
  private pursuit?:{frog:Dart, side:number, weight:number}
  notify=(text:string)=>{}
  constructor(lens:Lens,life:Residents,private distanceToSurface:(ray:T.Ray,limit?:number)=>number,
    private plate:T.Mesh) {
    this.lens=lens
    this.life=life
    this.next=random(life.sim.seed^0x77289)
  }
  get home(){return this.lens.isHome}
  private get aspect(){return this.lens.camera.aspect}
  private get widthFactor(){return Math.max(1,1.15/this.aspect)}
  private reset() {
    this.target=undefined
    this.place=''
    this.elapsed=0
    this.framed=0
    this.arrival=0
    this.manual=false
    this.pivot=false
    this.meter=1
    this.zoomFactor=1
    this.fruit=undefined
    this.pursuit=undefined
    this.origin=undefined
    this.drifting=0
  }
  visit(place:Place,auto=false) {
    this.reset()
    this.place=place
    this.tour=auto
    if(place==='home'){this.lens.reset(auto);return}
    const v=closeups[place]()
    v.radius*=Math.min(1.38,this.widthFactor)
    if(place==='nest')v.radius=2.447*Math.max(1,1.076/this.aspect)
    if(place==='canopy')v.at.x-=.218*(1-smooth(.53,1.28,this.aspect))
    if(place==='soil')v.at.x=this.passage()
    this.origin={...v,at:v.at.clone()}
    this.lens.set(v,false,false,auto)
  }
  // Keep the tunnel walls in the composition even on a narrow phone.
  private passage(){
    const grazer=this.life.sim.bugs.find(b=>b.tunnel)
    return grazer?mix(-3.941,grazer.x,.28+.69*(1-smooth(.59,1.56,this.aspect))):-3.941
  }
  select(animal:Resident,auto=false) {
    const handoff=animal instanceof Dart&&this.pursuit?.frog===animal&&this.pursuit.weight>.19
    this.reset()
    this.tour=auto
    this.target=animal
    if(handoff){
      // Stay on this side of the hunt as focus passes from prey to hunter.
      const current=this.lens.current
      const yaw=current.yaw+clamp(angleDelta(current.yaw,animal.yaw),-.278,.278)
      const pitch=clamp(current.pitch,.236,.459)
      this.sight={yaw:angleDelta(0,yaw),pitch}
      if(this.clearLine(animal,yaw,pitch,2.1*animal.size)>.91)this.sight=this.findAngle(animal,true)
    }else this.sight=this.findAngle(animal)
    this.reconsider=.48
    this.lens.set(this.portrait(animal,0),false,false,auto)
  }
  cycle(dir:number){
    const a=this.target
    if(!a)return
    const list=this.life.inspect().filter(b=>cohort(a)===cohort(b))
    this.select(list[(list.indexOf(a)+dir+list.length)%list.length])
  }
  drop(fig:Litter){
    this.reset()
    this.tour=false
    this.fruit=fig
    const height=fig.dropHeight??3.6
    this.lens.set(look(v3(fig.x,fig.y+height*.51,fig.z),(height+.98)/.59,.08,.154,.51))
  }
  resize(){
    if(this.place&&!this.home) this.visit(this.place,this.tour)
  }
  private aim(a:Resident) {
    if(colonyMember(a))return antAim(a)
    const p=center(a)
    if(a instanceof Dart){
      const chase=a.intent==='stalk'||a.intent==='strike'
      const gaze=chase?.148:.026
      p.x+=Math.sin(a.yaw)*a.size*gaze
      p.z+=Math.cos(a.yaw)*a.size*gaze
      p.y+=a.size*(chase?-.04:.017)
    }else if(a instanceof Woodlouse)p.y+=a.tunnel?.006:.008
    else p.y+=.038
    return p
  }
  private clearLine(a: Resident,yaw:number,pitch:number,r:number){
    const {habitat,frogs,litter,bugs}=this.life.sim
    const d=direction(yaw,pitch),start=this.aim(a)
    let score=0
    // At a high perch a stalk clear of the body can still obscure the
    // folded wings, especially during the slight drift of a long take.
    const roost=!(a instanceof Woodlouse||a instanceof Dart||colonyMember(a))&&a.airborne<.31&&a.y>2
    if(roost)for(const b of litter.crop){
      const size=b.size*smooth(0,.833,b.stage)
      const dx=b.x-start.x,dy=b.y-.624*size-start.y,dz=b.z-start.z
      const t=clamp(dx*d.x+dy*d.y+dz*d.z,0,r)
      const gap=Math.hypot(dx-t*d.x,dy-t*d.y,dz-t*d.z)-.477*size
      score+=3.14*smooth(.28,.047,gap)
    }
    if(a instanceof Woodlouse||colonyMember(a)){
      // The centre of a shell may be visible while the mouth and eyes
      // are hidden by the near rim of a fig. Frame both across the meal.
      const cover=(x:number,y:number,z:number,radius:number,reach:number)=>{
        const ahead=reach*a.size
        const dx=x-start.x-ahead*Math.sin(a.yaw)
        const dy=y-start.y,dz=z-start.z-ahead*Math.cos(a.yaw)
        const t=dx*d.x+dy*d.y+dz*d.z
        if(t<=0||t>r+radius)return 0
        const gap=Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-t*t))-radius
        return smooth(.122*a.size,-.04*a.size,gap)*smooth(.015,.056,t)
      }
      for(const f of litter.fruit){
        const radius=figRadius(f),y=figCenter(f)
        score+=3.1*cover(f.x,y,f.z,radius,0)+1.62*cover(f.x,y,f.z,radius,.368)
      }
      for(const b of bugs)if(b!==a&&!b.captive&&!b.tunnel){
        score+=1.36*cover(b.x,b.y+b.size*.157,b.z,b.size*.194,0)
      }
      if(score>4)return score
    }
    const first=a instanceof Dart?.353*a.size:a instanceof Woodlouse?.072:colonyMember(a)?.18*a.size:.146
    const length=Math.min(r,3.8)
    for(let i=first;i<length;i+=.085){
      const x=start.x+d.x*i,y=start.y+d.y*i,z=start.z+d.z*i
      if(z>Z || x>X || x< -X || y>6.48)break
      const clearance=roost?.055+.128*smooth(.28,.69,i):.055
      if(y<Math.max(floorY(x,z),WATER)+(a instanceof Ant?.005:.018) || habitat.intersects(x,y,z,clearance))score+=2.6
      const mass=habitat.foliage(x,y,z)
      score+=Math.min(.83,mass*(i>r-.25?6:2.1))
      for(const frog of frogs)if(frog!==a && (x-frog.x)**2+(z-frog.z)**2+
        (y-frog.y-.202*frog.size)**2<(.335*frog.size)**2)score+=1.17
      if(score>4)break
    }
    // Test the actual triangles for promising directions. A broad stem
    // can arch over a walkable spot, leaving only a low view from its side.
    if(score<3.42){
      const pad=a instanceof Dart?.161*a.size:a instanceof Woodlouse?.123*a.size:colonyMember(a)?.128*a.size:.058*a.scale
      const ray=this.boom
      ray.origin.copy(start).addScaledVector(d,pad)
      ray.direction.copy(d)
      const gap=pad+this.distanceToSurface(ray,r-pad)
      if(gap<r-.003)score+=.94+4.41*smooth(.762,.196,gap/r)
    }
    return score
  }
  private findAngle(a:Resident,keep=false):Bearing {
    if(a instanceof Young||a instanceof Ant&&onFloor(a)<.947)return antAngle(a)
    if(a instanceof Woodlouse && a.tunnel)return {yaw:Math.sin(a.yaw)*.192,pitch:.115}
    const frog=a instanceof Dart,bug=a instanceof Woodlouse,ant=a instanceof Ant
    const heading=angleDelta(0,a.yaw),side=heading>0?1:-1
    const ideal=frog?.81:bug||ant?1.13:a.airborne>.25?1.44:1.04
    const end=ant?2.16:1.34
    const preferred=clamp(heading-side*ideal,-end,end)
    const pitch=frog?.248:bug?.342:ant?.536:a.airborne>.25?.34:.29
    const radius=frog?2.36:bug?1.01:ant?Math.max(.388,this.widthFactor*a.size*2.52):2.31
    let best=Infinity,angle=0,elevation=pitch
    const tests=[preferred,0,.485,-.485,.907,-.907,1.29,-1.29,1.55,-1.55,2.18,-2.18,2.82,-2.82]
    if(ant)tests.splice(1,0,angleDelta(0,heading+side*ideal))
    if(keep)tests.unshift(this.sight.yaw)
    for(const yaw of tests){
      const off=Math.abs(angleDelta(yaw,heading))
      const face=Math.abs(off-ideal)*.415+Math.max(0,off-1.6)*.61
      const continuity=keep?(ant?.279:.39)*Math.abs(angleDelta(this.sight.yaw,yaw)):0
      for(const up of [pitch,pitch+.241,pitch+.494,.128,1.151]){
        const price=Math.abs(up-pitch)*.67+Math.abs(yaw)*(ant?.092:.187)+face+continuity+
          (Math.abs(yaw)>1.6?(ant?.152:1.09):0)+(up>1?.526:0)
        if(price>=best)continue
        const score=price+this.clearLine(a,yaw,up,radius)
        if(score<best){best=score;angle=yaw;elevation=up}
      }
    }
    return {yaw:angle,pitch:elevation}
  }
  private portrait(a:Resident,dt:number):View {
    const {yaw,pitch}=this.sight
    const p=this.aim(a), dir=direction(yaw,pitch)
    if(colonyMember(a))return antPhoto(a,p,yaw,pitch,this.aspect,this.zoomFactor,this.tour,this.elapsed,this.lens.target,dt)
    let r:number,depth=0,iris=.81
    if(a instanceof Dart){
      const chase=a.intent==='stalk'||a.intent==='strike'
      const anticipation=a.leap?smooth(.0,.14,a.hop)*(1-smooth(.6,1,a.hop)):0
      if(a.leap){
        const {from,to,arc}=a.leap
        p.x+=anticipation*(to.x-from.x)*.175
        p.z+=anticipation*(to.z-from.z)*.175
        p.y-=anticipation*arc*.19
      }
      r=a.size*(2.047+(chase?.44:0)+anticipation*.608)
      const eye=v3(Math.sin(yaw-a.yaw)>0?.156:-.156,.335,.216)
        .multiplyScalar(a.size).applyEuler(new T.Euler(a.slope,a.yaw,a.roll,'YXZ'))
        .add(vec.set(a.x,a.y,a.z))
      // When looking from behind, bring focus back to the shoulder.
      depth=Math.max(eye.sub(p).dot(dir)*.94,.04*a.size)
      iris=chase?.54:.86
    }else if(a instanceof Woodlouse){
      r=a.tunnel?.925:Math.max(.411+.31*smooth(.063,.177,a.size),a.size*3.415)+.361*smooth(1.81,.71,a.age)
      depth=a.size*(.121+.233*Math.max(0,Math.cos(a.yaw-yaw)))
      iris=a.tunnel?.85:.69
      if(!this.manual&&(a.mode==='bolt'||a.mode==='curl'||a.captive)){
        // Leave enough frame for the reason a grazing animal took flight.
        r*=1.41
        iris=.49
      }
    }else{
      r=a.scale*(1.85+.609*a.airborne)
      iris=mix(.78,.51,a.airborne)
    }
    r*=this.widthFactor*this.zoomFactor
    if(this.tour)r*=1.08+.035*Math.cos(this.elapsed*.46)
    if(dt>0){
      const prev=this.lens.target
      const weight=1-Math.exp(-dt*2.88)
      r=mix(prev.radius,r,weight)
    }
    return {...look(p,r,yaw,pitch,iris),focus:r-depth}
  }
  /** A clear destination is insufficient when the pan itself crosses a
   * frog. Find the upper tangent of the head, back and haunches in the
   * current vertical plane, including a short lead on a moving frog. */
  private overhead(a:Resident,at:T.Vector3,yaw:number,reach:number){
    const sx=Math.sin(yaw),sz=Math.cos(yaw)
    let up=0
    const low=a instanceof Woodlouse||a instanceof Ant
    const lead=low?Math.min(.051,a.speed*.153):0
    const dx=Math.sin(a.yaw)*lead,dz=Math.cos(a.yaw)*lead
    const measure=(x:number,y:number,z:number,radius:number)=>{
      const along=x*sx+z*sz,across=Math.abs(z*sx-x*sz)
      const edge=across-radius
      if(along<-.05||along>reach+radius+.214||edge>.154||y< -radius) return
      const section=Math.sqrt(Math.max(0,radius*radius-across*across))
      const horizon=Math.hypot(y,along)
      const arc=Math.atan2(y,along)+Math.asin(Math.min(1,section/Math.max(.001,horizon)))
      const band=Math.min(.154,radius*1.12)
      const weight=smooth(band,-.109*band,edge)*smooth(reach+radius+.214,reach+radius,horizon)
      up=Math.max(up,Math.min(1.43,arc+.067)*weight)
    }
    if(a instanceof Ant&&a.v>1.527&&!this.manual){
      const tops=this.life.sim.habitat.mossTips
      const from=Math.max(.035,.41*a.size)
      // Sample the cone ahead of the worker too. Pitch starts changing
      // before a clump reaches the line from lens to mandibles.
      for(let s=from;s<Math.min(reach,.254);s+=.017){
        const x=at.x+sx*s,z=at.z+sz*s
        const high=Math.max(tops(x,z),lead?tops(x+dx,z+dz)-.007:0)
        if(high>at.y-.012)up=Math.max(up,Math.min(1.39,Math.atan2(high-at.y+.014,s)+.127))
      }
    }
    if(low)for(const f of this.life.sim.litter.fruit){
      const x=f.x-at.x,z=f.z-at.z,y=figCenter(f)-at.y
      const r=figRadius(f)+a.size*.084
      measure(x,y,z,r)
      if(lead)measure(x-dx,y,z-dz,r)
    }
    if(a instanceof Ant)for(const b of this.life.sim.bugs){
      if(b.tunnel||b.captive||Math.abs(b.x-at.x)>reach+.225||Math.abs(b.z-at.z)>reach+.225)continue
      const u=Math.sin(b.yaw),v=Math.cos(b.yaw)
      const y=b.y+b.size*(.157+.125*b.curl)-at.y
      for(const end of [-1,0,1]){
        const segment=end*.238*b.size*(1-b.curl)
        const x=b.x-at.x+u*segment,z=b.z-at.z+v*segment
        const radius=b.size*(end?.207:.235)+a.size*.109
        measure(x,y,z,radius)
        measure(x-dx+u*b.speed*.144,y,z-dz+v*b.speed*.144,radius)
      }
    }
    for(const f of this.life.sim.frogs){
      if(a===f)continue
      const {size:s,leap}=f
      const fx=Math.sin(f.yaw),fz=Math.cos(f.yaw)
      const silhouette=(x:number,y:number,z:number)=>{
        x-=at.x;z-=at.z;y-=at.y
        if(x*x+z*z>(reach+.78)**2||y<-.59*s)return
        measure(x+.212*fx*s,y+.26*s,z+.212*fz*s,(low?.275:.258)*s)
        measure(x-.114*fx*s,y+.191*s,z-.114*fz*s,(low?.282:.268)*s)
        for(const k of [-.224,.224]){
          measure(x+(k*fz-.174*fx)*s,y+.146*s,z-(k*fx+.174*fz)*s,.191*s)
          if(low){
            // In an ant portrait the eye can fit between the forearm
            // and the tucked hind foot even if the body clears the frame.
            measure(x+(k*1.29*fz+.012*fx)*s,y+.176*s,z+(.012*fz-k*1.29*fx)*s,.129*s)
            measure(x+(k*1.223*fz+.231*fx)*s,y+.068*s,z+(.231*fz-k*1.223*fx)*s,.11*s)
          }
          measure(x+(k*fz-.359*fx)*s,y+.089*s,z-(k*fx+.359*fz)*s,.144*s)
        }
      }
      silhouette(f.x,f.y,f.z)
      if(lead)silhouette(f.x-dx,f.y,f.z-dz)
      if(leap){
        const {from,to,arc}=leap
        const u=flight(leap,.184)
        silhouette(mix(from.x,to.x,u),mix(from.y,to.y,u)+4*u*(1-u)*arc,mix(from.z,to.z,u))
      }
    }
    return up
  }
  /** Keep a forager and the mouth of a nearby hunter in the same take.
   * Widen only as the frog turns towards this particular animal. Retain
   * one side of the sight line even if the worker suddenly doubles back. */
  private encounter(a:Ant|Woodlouse,dt:number){
    const f=this.life.sim.frogs.find(f=>{
      if(f.bite?.prey===a)return true
      if(f.prey!==a||f.intent!=='stalk'||a.tunnel)return false
      const end=f.leap?.to??f
      return Math.hypot(a.x-end.x,a.z-end.z)<1.041*f.size
    })
    if(f&&this.pursuit?.frog!==f){
      const cost=(side:number)=>{
        const yaw=f.yaw+side*1.14
        return this.clearLine(a,yaw,.443,1.14*f.size)
          +.732*Math.abs(angleDelta(this.lens.target.yaw,yaw))
      }
      this.pursuit={frog:f,side:cost(-1)<cost(1)?-1:1,weight:0}
    }
    const chase=this.pursuit
    if(!chase)return
    const {frog,side}=chase,s=frog.size
    const bite=frog.bite?.prey===a?frog.bite:undefined
    const point=bite?.grip??a
    // Ease back while a stalking frog is in the air. Use the landing
    // site to anticipate the shot without chasing the arc of its jump.
    const end=frog.leap?.to??frog
    const x=point.x-end.x,z=point.z-end.z
    const range=Math.hypot(x,z)
    const gap=Math.abs(angleDelta(frog.yaw,Math.atan2(x,z)))
    const ready=bite?1:!f?0:smooth(1.041,.78,range/s)*smooth(.817,.154,gap)
    chase.weight=mix(chase.weight,ready,1-Math.exp(-dt*(bite?12:ready>chase.weight?4.7:2.52)))
    const w=chase.weight*(a instanceof Ant?smooth(.537,.796,onFloor(a)):1)
    if(w<.001&&!f)this.pursuit=undefined
    if(w<.001)return
    const v=this.portrait(a,0)
    const mouth=v3(end.x+.326*s*Math.sin(frog.yaw),end.y+.231*s,end.z+.326*s*Math.cos(frog.yaw))
    if(bite?.grip)v.at.set(point.x,point.y+.137*a.size,point.z)
    const near=v.at.clone()
    const draw=bite?.grip?smooth(.49,.95,bite.progress):0
    v.at.lerp(mouth,(.419+.258*draw)*w)
    v.yaw+=angleDelta(v.yaw,frog.yaw+side*1.14)*w
    v.pitch=mix(v.pitch,.391,w)
    const headOn=1-smooth(.24,1.15,Math.abs(angleDelta(this.lens.current.yaw,frog.yaw)))
    const span=Math.max((.464+.264*headOn)*s+.28*range,(range+.294*s)/this.aspect)
    const portraitOffset=(v.focus??v.radius)-v.radius
    const radius=Math.max(v.radius,1.46*span)
    v.radius=mix(v.radius,radius,w)
    v.fov=mix(v.fov,360/Math.PI*Math.atan(span/(2*radius)),w)
    // Keep focus on an escaping animal if the tongue misses. Use the
    // actual viewing axis while the lens swings over the frog's shoulder.
    const eye=near.lerp(mouth,(.084+.881*draw)*w).sub(v.at)
    v.focus=v.radius-eye.dot(this.lens.back)+portraitOffset*(1-w)
    v.aperture=mix(v.aperture??.74,.368,w)
    return v
  }
  private track(dt:number){
    const a=this.target!
    if(a instanceof Woodlouse&&!this.life.sim.bugs.includes(a)){
      const owner=this.life.sim.frogs[a.captive-1]
      if(owner) {
        if(!this.tour)this.notify('The woodlouse was eaten. Following the frog.')
        this.select(owner,this.tour)
      }else this.visit('floor',this.tour)
      return
    }
    if(a instanceof Young&&a.adult){
      this.target=a.adult
      if(!this.tour)this.notify('A new adult emerges from the pupal skin.')
      return
    }
    if(a instanceof Ant&&a.remains&&a.remains.weathered>.86){
      if(!this.tour)this.notify('The remains have broken down into the soil.')
      this.visit(a.tunnel?'nest':'floor',this.tour)
      return
    }
    if(a instanceof Ant&&!a.remains&&!this.life.sim.colony.ants.includes(a)){
      const owner=this.life.sim.frogs[a.captive-1]
      if(owner){
        if(!this.tour)this.notify('The ant was eaten. Following the frog.')
        this.select(owner,this.tour)
      }else{
        if(!this.tour)this.notify('This ant has died. Returning to the colony.')
        this.visit('nest',this.tour)
      }
      return
    }
    this.reconsider-=dt
    if(colonyMember(a)){
      const floor=onFloor(a)
      if(!this.manual){
        if(floor<.947){
          this.sight=antAngle(a)
          this.reconsider=0
        }else if(this.reconsider<=0){
          this.reconsider=.23
          const {yaw,pitch}=this.sight
          const obstruction=this.clearLine(a,yaw,pitch,this.lens.target.radius)
          if(obstruction>.56||this.elapsed-this.arrival>3.1&&Math.abs(angleDelta(yaw,a.yaw))>1.96){
            this.sight=this.findAngle(a,true)
            this.arrival=this.elapsed
          }
        }
      }
      this.sight.yaw=clamp(this.sight.yaw,-.66-5.67*floor,.66+5.67*floor)
      this.sight.pitch=clamp(this.sight.pitch,mix(-.373,.27,floor),mix(.415,1.461,floor))
    }else if(!this.manual&&this.reconsider<=0){
      this.reconsider=.369
      if(!(a instanceof Woodlouse&&a.tunnel)){
        const {yaw,pitch}=this.sight
        const obstacle=this.clearLine(a,yaw,pitch,this.lens.target.radius)
        if(obstacle>.74 || (this.elapsed-this.arrival>3.1&&Math.abs(angleDelta(yaw,a.yaw))>1.92)){
          this.sight=this.findAngle(a,true)
          this.arrival=this.elapsed
        }
      }
    }
    const hunting=!this.manual&&(a instanceof Ant&&onFloor(a)>.537||a instanceof Woodlouse&&!a.tunnel)
    if(!hunting)this.pursuit=undefined
    const v=(hunting&&this.encounter(a,dt))||this.portrait(a,dt)
    const t=this.lens.target
    t.at.copy(v.at)
    t.focus=v.focus
    t.radius=v.radius
    t.fov=v.fov
    t.aperture=v.aperture
    const drift=this.tour?.1*Math.sin(this.elapsed*.39)*smooth(0,2,this.elapsed):0
    const follow=this.manual?1:1-Math.exp(-dt*(colonyMember(a)?4.9:1.67))
    const delta=angleDelta(t.yaw,v.yaw+drift)*follow
    const limit=dt*(a instanceof Dart?.973:a instanceof Woodlouse?.696:colonyMember(a)?1.178:.784)
    t.yaw+=this.manual?delta:clamp(delta,-limit,limit)
    let pitch=mix(t.pitch,v.pitch,follow)
    if(!(a instanceof Woodlouse&&a.tunnel)&&(!colonyMember(a)||onFloor(a)>.58)){
      const p=this.lens.current
      const roof=this.overhead(a,t.at,t.yaw,t.radius)
      const sweep=this.lens.travelling?0:this.overhead(a,p.at,p.yaw,p.radius)
      const raised=Math.max(roof,sweep)
      if(raised>pitch)pitch=this.manual?raised:Math.max(pitch,mix(t.pitch,raised,1-Math.exp(-dt*15)))
    }
    t.pitch=pitch
  }
  /** When the visitor turns around a subject, slide the lens into a gap
   * before the arm can swing behind a trunk. The outer two rays feel for
   * leaves just beyond the centre of the frame. Recover more slowly. */
  private clearance(dt:number){
    const {target:a,lens}=this
    const t=lens.target,p=lens.current
    let extension=1
    const terrain=this.pivot&&p.at.y>1.29&&p.radius<7.7
    if((a||this.manual&&terrain)&&!lens.travelling&&!(a instanceof Woodlouse&&a.tunnel)&&(!colonyMember(a)||onFloor(a)>.87)){
      const start=a instanceof Dart?.23*a.size:a instanceof Woodlouse?.106*a.size:colonyMember(a)?.17*a.size:a?.082*a.scale:.072
      const minimum=a instanceof Dart?.836*a.size:a instanceof Woodlouse?.807*a.size:colonyMember(a)?.92*a.size:a?.54*a.scale:.37
      const r=p.radius, trim=.025+.078*Math.min(1,r)
      const ray=this.boom
      const predict=clamp(angleDelta(p.yaw,t.yaw)*.6,-.19,.19)
      const vertical=clamp((t.pitch-p.pitch)*.47,-.15,.15)
      for(const delta of [0,-.093,.093]){
        const yaw=delta?p.yaw+delta+predict:p.yaw
        const pitch=delta?p.pitch+vertical:p.pitch
        direction(yaw,pitch,ray.direction)
        ray.origin.copy(p.at).addScaledVector(ray.direction,start)
        const hit=start+this.distanceToSurface(ray,r+trim-start)
        // A surface right at a free pivot is the subject itself, as on
        // the far side of the spring. Keep the eye outside that surface.
        if(!a&&hit<Math.max(.35,r*.18)){extension=1;break}
        extension=Math.min(extension,Math.max(minimum,hit-trim)/r)
      }
    }
    lens.extension=mix(lens.extension,extension,1-Math.exp(-dt*(extension<lens.extension?15:3.7)))
    if(lens.extension>.9997)lens.extension=1
  }
  private refocus(dt:number){
    const {lens}=this
    let m=1
    if(this.pivot&&lens.current.radius<10&&!lens.travelling){
      const r=this.boom
      r.origin.copy(lens.camera.position)
      r.direction.copy(lens.back).negate()
      const depth=this.distanceToSurface(r,lens.focus)
      if(depth<lens.focus*.882)m=Math.max(.086,depth)/lens.focus
    }
    this.meter=mix(this.meter,m,1-Math.exp(-dt*11))
    lens.focus*=this.meter
  }
  /** Give extra weight to feeding, hunting and recent events. Time since
   * the previous shot of a species keeps the rest of the forest in view. */
  private cut(){
    let picked:Resident|Place='water',high=-Infinity,key=''
    const {sim}=this.life
    for(const [id,t] of this.seen)if(this.seconds-t>128)this.seen.delete(id)
    const consider=(what:Resident|Place,family:string,appeal:number)=>{
      // Remember the end of each take. The two most recent families give
      // way to new subjects, even during a succession of quick hunts.
      const gap=this.seconds-(this.held.get(family)??-39)
      const fresh=.054+.946*smooth(14,48,gap)
      const variation=.32*this.next()
      const age=typeof what==='string'?130:this.seconds-(this.seen.get(what.id)??-130)
      const score=(appeal+variation)*fresh*(.54+.46*smooth(50,128,age))+.24*smooth(47,108,gap)
      if(high<score&&this.last!==family){high=score;picked=what;key=family}
    }
    for(const a of this.life.all()){
      const recent=sim.notes.find(n=>n.subject===a.id&&sim.weather.time-n.time<2.8)
      let value=0,group=''
      if(a instanceof Dart){
        group='frog'
        value=a.intent==='stalk'?3.09:a.leap?2.1:a.intent==='rest'?.66:1.45
      }else if(a instanceof Woodlouse){
        if(a.captive)continue
        group=a.tunnel?'burrow':'woodlouse'
        // A nearly full animal may finish chewing before the camera
        // arrives. Prefer a hungry one about to reach a leaf or fig.
        const feeding=a.eating?.68+1.01*smooth(.28,.62,a.hunger):a.mode==='approach'?1.26:.476
        value=a.tunnel?1.11:a.mode==='brood'?2.37:a.mode==='bolt'?1.56:feeding
        if(a.size<.217)value*=.49
      }else if(colonyMember(a)){
        group='ant'
        if(a instanceof Young){
          if(a.stage==='pupa'&&a.phase>.898&&a.phase<.974)value=2.517
          else if(a.carrier)value=1.537
          else continue
        }else{
          if(a.captive)continue
          if(a.caste==='queen')value=sim.colony.nursery.due<7||a.laying?2.283:1.13
          else if(a.task==='lift'||a.task==='bring')value=1.786
          else if(a.task==='clear'&&a.time<5)value=1.497
          else if(a.task==='offer'||a.task==='nourish')value=1.665
          else if(a.task==='probe'||a.task==='store')value=1.541
          else if(a.task==='open'||a.task==='collect')value=1.225
          else continue
        }
      }else{
        group='butterfly'
        value=a.drink>.13?1.924:a.mode==='approach'?2.14:a.airborne>.31?1.7:1.2
      }
      if(recent)value+=.47
      consider(a,group,value)
    }
    consider('water','water',1.33+sim.weather.rain*.73)
    consider('canopy','canopy',1.066)
    consider('floor','floor',1.008)
    consider('home','home',.975)
    consider('nest','ant',1.356)
    const show=(a:Resident|Place)=>typeof a==='string'?this.visit(a,true):this.select(a,true)
    show(picked)
    this.until=this.duration=9.14+this.next()*4.25
    if(this.target)this.seen.set(this.target.id,this.seconds+this.duration)
    this.held.set(key,this.seconds+this.duration);this.last=key
    this.drifting=this.next()<.5?1:-1
  }
  auto(enable=!this.tour){
    if(enable){
      this.last=this.target instanceof Woodlouse&&this.target.tunnel?'burrow':this.target?species(this.target).type:this.place
      this.cut()
    }else this.visit('home')
  }
  tick(dt:number){
    if(!this.paused){
      this.seconds+=dt
      this.elapsed+=dt
      if(this.tour){
        const a=this.target
        // Stay through a landing, tongue strike or the end of an approach.
        // A long pursuit still gives way to another part of the exhibit.
        if(a && this.elapsed>this.duration-1.6){
          const action=a instanceof Dart?a.leap||a.intent==='stalk'||a.intent==='strike':
            a instanceof Woodlouse?a.mode==='bolt'||a.captive:a instanceof Ant?a.active:a instanceof Young?a.phase>.935:a.mode==='approach'||a.mode==='escape'
          if(action)this.until=Math.min(this.duration+5.2,this.elapsed+1.6)
        }
        if(this.elapsed>this.until)this.cut()
      }
    }
    if(this.place==='soil')this.lens.target.at.x=this.passage()
    if(this.target)this.track(dt)
    else if(this.fruit){
      const fig=this.fruit
      const t=this.lens.target
      const height=fig.dropHeight??3.6
      const close=smooth(.14,1.72,fig.age)
      const motion=fruitPosition(fig)
      t.at.set(motion.x,motion.y-fig.height+.486*height*(1-smooth(.06,.85,fig.age)),motion.z)
      t.pitch=mix(.088,.336,close)
      t.aperture=mix(.41,.72,close)
      t.focus=t.radius=mix((height+.98)/.59,2.46*Math.min(1.72,this.widthFactor),close)
    } else if(this.tour&&this.origin&&this.place!=='home') {
      const t=this.lens.target,o=this.origin
      const s=smooth(0,this.duration,this.elapsed)
      t.yaw=o.yaw+this.drifting*s*.251
      t.radius=t.focus=o.radius*(1-.12*s)
    }
    const w=innerWidth,h=innerHeight
    const offset=this.lens.shift
    offset.set(0,0)
    if(this.target&&this.labels&&!this.tour){
      if(w<=680&&h>475)offset.y=clamp(82/h,.068,.174)
      else if(w<1211)offset.x=clamp(Math.min((w<=680?110:137)/h,(w<=680?255:396)/h-.237*this.aspect),0,.35)
    }
    this.clearance(dt)
    this.lens.tick(dt,false,!!this.target)
    if(!this.lens.travelling)this.framed+=dt
    const {back,camera}=this.lens
    if(this.target){
      // A quick hop can cross the entire depth of field between viewfinder
      // updates. Meter on the near eye, even while the tripod catches up.
      const t=this.lens.target
      const correct=vec.copy(camera.position).sub(t.at).dot(back)+(t.focus??t.radius)-t.radius
      this.lens.focus=mix(this.lens.focus,Math.max(.058,correct),smooth(0,.27,this.framed))
    }else if(this.pivot||this.meter<.999)this.refocus(dt)
  }
  private freedom(follow=false){
    if(!follow||!this.target)this.lens.interrupt()
    else if(this.pursuit){
      const p=this.lens.current
      this.sight={yaw:angleDelta(0,p.yaw),pitch:p.pitch}
      const original=this.portrait(this.target,0)
      const scale=p.radius*Math.tan(p.fov*Math.PI/360)/(original.radius*Math.tan(original.fov*Math.PI/360))
      this.zoomFactor=clamp(this.zoomFactor*scale,.575,3.33)
    }
    this.pursuit=undefined
    this.tour=false
    this.place=''
    this.fruit=undefined
    this.manual=true
    this.pivot=false
    if(!follow)this.target=undefined
  }
  orbit(dx:number,dy:number){
    this.freedom(true)
    if(this.target){
      const cave=this.target instanceof Woodlouse&&this.target.tunnel||colonyMember(this.target)&&onFloor(this.target)<.4
      this.sight.yaw-=dx
      if(cave)this.sight.yaw=clamp(this.sight.yaw,-.66,.66)
      this.sight.pitch=clamp(this.sight.pitch+dy,cave?colonyMember(this.target)?-.359:-.07:.027,cave?.42:1.42)
    }else {
      this.pivot=true
      this.lens.orbit(dx,dy)
    }
  }
  pan(dx:number,dy:number){
    this.freedom()
    this.lens.settle()
    this.lens.pan(dx,dy)
  }
  zoom(amount:number,x:number,y:number){
    this.freedom(true)
    if(this.target){
      this.zoomFactor=clamp(this.zoomFactor*Math.exp(amount),.575,3.33)
      return
    }
    const p=this.surfaceAt(x,y)
    this.lens.settle()
    this.meter=1
    this.lens.zoom(amount,p)
  }
  /** Use the front surface even when the subject is a moving wing, a loose
   * fig or a thin branch. The lens can then retain the chosen point. */
  private surfaceAt(x:number,y:number){
    const {depth}=this.probe(x,y,false,true)
    const r=this.ray.ray
    const d=Math.min(depth,this.ray.intersectObject(this.plate,false)[0]?.distance??Infinity)
    if(isFinite(d))return r.at(d,v3())
    const anchor=r.at(this.lens.focus/Math.max(.5,-r.direction.dot(this.lens.back)),v3())
    if(Math.abs(anchor.x)<X&&Math.abs(anchor.z)<Z&&anchor.y>0&&anchor.y<6.51)return anchor
  }
  pick(x:number,y:number,touch=false){
    return this.probe(x,y,touch,false).found
  }
  private probe(x:number,y:number,touch:boolean,zoom:boolean){
    const {camera}=this.lens
    const px=innerHeight*.5*camera.projectionMatrix.elements[5]
    let best=Infinity,front=Infinity,found:Resident|undefined
    this.ray.setFromCamera(ndc.set(2*x-1,1-2*y),camera)
    const r=this.ray.ray
    const hit=(a:Resident,p:T.Vector3,span:number)=>{
      const depth=r.direction.dot(vec.copy(p).sub(r.origin))
      if(depth<camera.near)return
      const s=Math.max(span,(touch?16:8)*depth/px)
      const d2=r.distanceSqToPoint(p)
      if(d2>s*s)return
      const edge=Math.max(0,Math.sqrt(d2)-span)
      const dist=depth-Math.sqrt(Math.max(0,span*span-d2))
      const cost=dist+edge*8
      if(cost<best) {found=a;best=cost;front=dist}
    }
    for(const a of this.life.inspect()){
      const p=center(a)
      if(colonyMember(a)){
        hit(a,p,a.size*(a instanceof Young?.252:.191))
        if(a instanceof Ant){
          hit(a,a.eyes,a.size*(a.caste==='soldier'?.191:.164))
          hit(a,p.clone().lerp(a.tip,.66),a.size*.166)
          hit(a,a.jaw,a.size*.086)
        }else{
          hit(a,p.clone().lerp(a.jaw,.721),a.size*.183)
          hit(a,p.clone().lerp(a.jaw,-.624),a.size*.199)
        }
      }else if(a instanceof Woodlouse){
        hit(a,p,.301*a.size)
        const f=direction(a.yaw,0)
        for(const s of [-1,1])hit(a,p.clone().addScaledVector(f,s*.318*a.size),.242*a.size)
        if(a.eating&&a.food?.kind==='fruit')hit(a,p.clone().addScaledVector(f,.56*a.size),.264*a.size)
      }else{
        const frog=a instanceof Dart
        const broad=frog?.89*a.size:.73*a.scale
        if(r.distanceSqToPoint(p)>broad*broad)continue
        const mesh=frog?this.life.frogRigs[a.variant].body:a.root
        const where=this.ray.intersectObject(mesh,true)[0]
        if(where&&where.distance<best){best=front=where.distance;found=a}
        else if(!where&&(touch||!frog))hit(a,p,frog?.31*a.size:.072*a.scale)
      }
    }
    if(!found&&!zoom)return {found,depth:Infinity}
    let depth=this.distanceToSurface(r,front)
    for(const bud of this.life.sim.litter.crop){
      const size=bud.size*smooth(0,.833,bud.stage)
      const sphere=new T.Sphere(vec.set(bud.x,bud.y-.624*size,bud.z),size*.477)
      const h=r.intersectSphere(sphere,v3())
      if(h)depth=Math.min(depth,h.distanceTo(r.origin))
    }
    for(const fruit of this.life.sim.litter.fruit){
      const sphere=new T.Sphere(vec.set(fruit.x,figCenter(fruit),fruit.z),figRadius(fruit)*.93)
      const h=r.intersectSphere(sphere,v3())
      if(h)depth=Math.min(depth,h.distanceTo(r.origin))
    }
    if(depth+(colonyMember(found)?.006:.022)<front)found=undefined
    return {found,depth}
  }
}
