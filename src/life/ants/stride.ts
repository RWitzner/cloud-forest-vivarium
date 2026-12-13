import type { Woodlouse } from '../detritivores'
import type { Dart } from '../hunter'
import { footprint } from '../contacts'
import { angle, approach } from '../cycles'
import { clamp, smooth } from '../../world/terrain'
import { lip, shaft, topV } from '../../world/strata/nest'
import { ahead, direction, span, type Galleries, type Site } from './routes'
import type { Ant } from './animals'

const {cos,sin,abs,min,max}=Math
const clearance=(a:Ant)=>a.caste==='soldier'?.038:.028
const margin=(a:Ant)=>a.caste==='soldier'?.028:.019

export function walk(a:Ant,goal:Site,g:Galleries,face?:Site){
  a.destination=goal
  a.aligning=false
  a.aim=face
  a.time=a.wait=a.pause=a.progress=a.stalled=a.lodged=a.back=0
  a.bearing=face?direction(goal,face):undefined
  a.last.x=a.x;a.last.v=a.v
  if(g.plot(a,goal,clearance(a),a.path,a.warning))return true
  // An adult emerging between two pupae has room for her body
  // before she has room for a full stride. She can fold her legs in.
  return a.v<lip&&g.plot(a,goal,margin(a),a.path,a.warning)
}

// Enter contact from a free side of the object. Preserve the direction
// of approach if possible, testing the feet as well as the centre line.
export function dock(a:Ant,site:Site,g:Galleries,others:Ant[],angle?:number,range=a.reach){
  const yaw=angle??direction(site,a),near=span(a,site)<.38
  let score=-Infinity,spot:Site|undefined
  for(let i=0;i<17;i++){
    const turn=(i%2===0?1:-1)*Math.ceil(i*.5)*.371
    const theta=yaw+turn,u=cos(theta),w=sin(theta)
    const p={x:site.x+u*range,v:site.v+w*range}
    const room=g.gap(p.x,p.v)
    if(room<margin(a)||g.gap(p.x+.31*a.size*u,p.v+.31*a.size*w)<margin(a))continue
    // The occupied side of a larva can change while a nurse approaches.
    // Test the space the two thoraxes and abdomens will actually need.
    let pressure=0
    if(near)for(const b of others){
      if(a===b||b.captive||abs(b.x-p.x)>.197||abs(b.v-p.v)>.197)continue
      const next=b.bearing!==undefined&&b.destination&&span(b,b.destination)<.084
      const pos=next?b.destination!:b
      const h=next?b.bearing!:b.heading
      const r=a.size+b.size
      const d=min(span(pos,p),Math.hypot(pos.x-.319*b.size*cos(h)-p.x-.319*a.size*u,
        pos.v-.319*b.size*sin(h)-p.v-.319*a.size*w))
      const weight=(b.progress&&b.aim)||b.caste==='queen'?5.4:next?3.7:1.75
      pressure=max(pressure,(.394*r-d)*weight)
    }
    const value=min(room,.055)*1.8-abs(turn)*(angle===undefined?.028:.065)-span(p,a)*.23-pressure
    if(value>score){spot=p;score=value}
  }
  return !!spot&&walk(a,spot,g,site)
}

function tryStep(a:Ant,x:number,v:number,g:Galleries,margin:number){
  const gap=g.gap(x,v)
  if(gap+1e-5<margin&&gap<g.gap(a.x,a.v))return false
  if(v<lip+.012&&g.wall(x,v)<.004)return false
  a.x=x;a.v=v
  return true
}

function shift(a:Ant,dx:number,dv:number,g:Galleries,margin=.018){
  if(tryStep(a,a.x+dx,a.v+dv,g,margin))return
  if(abs(dx)>abs(dv)){
    if(!tryStep(a,a.x+dx,a.v,g,margin))tryStep(a,a.x,a.v+dv,g,margin)
  }else if(!tryStep(a,a.x,a.v+dv,g,margin))tryStep(a,a.x+dx,a.v,g,margin)
}

function roomToPass(a:Ant,b:Ant,angle:number,u:number,w:number){
  const dx=b.x-a.x,dv=b.v-a.v
  const forward=dx*u+dv*w,cross=dv*u-dx*w
  const reach=a.size*.81+b.size*.54
  if(forward<0||forward>reach)return 0
  const gap=(a.size+b.size)*.248
  if(abs(cross)>=gap)return 0
  // Prefer one side in a head-on encounter. Two nestmates facing each
  // other make complementary turns instead of mirroring each other.
  const opposed=cos(angle-b.heading)<-.58
  const dir=cross<0||opposed&&cross<gap*.68?1:-1
  return dir*(1-abs(cross)/gap)*smooth(reach,.022,forward)*1.82
}

// A worker cannot always rotate a load in a doorway. Back out a
// few paces, keeping the jaws steady, to the side with room for both
// the abdomen and the load. Foot planting uses this lateral motion.
function makeRoom(a:Ant,all:Ant[],g:Galleries){
  const length=.68*a.size
  let best=-Infinity
  for(let i=-5;i<=5;i++){
    const theta=a.heading+Math.PI+i*.353,u=cos(theta)*length,w=sin(theta)*length
    const x=a.x+u,v=a.v+w
    let gap=min(g.gap(x,v),g.gap(x-.37*a.size*cos(a.heading),v-.37*a.size*sin(a.heading)))
    if(gap<.012)continue
    for(const b of all){
      if(a===b||b.captive||abs(x-b.x)>.17||abs(v-b.v)>.17)continue
      gap=min(gap,Math.hypot(x-b.x,v-b.v)-b.size*.368)
    }
    const value=min(.094,gap)-.0027*abs(i)
    if(value>best){best=value;a.sidestep=theta}
  }
  if(best>.009)a.back=.42
}

// Angular velocity is a physical state. A worker already turning
// left must brake through zero before it can turn right. Once she is
// close enough to dock she can also sidestep and walk backwards.
function steer(a:Ant,delta:number,limit:number,dt:number){
  if(abs(delta)>2.68&&a.turn*delta<0&&abs(a.turn)>2.3)delta=-delta
  const desired=clamp(delta*13.8,-limit,limit)
  const accel=a.load?49:a.caste==='soldier'?51:67
  a.turn=approach(a.turn,desired,dt*accel)
  a.heading+=a.turn*dt
}
export function stride(a:Ant,all:Ant[],g:Galleries,dt:number){
  if(a.captive||a.caste==='queen')return
  const {path,destination:dest}=a
  const theta=a.heading
  const major=a.caste==='soldier'
  let moving=false
  // A leg carrying pressure yields before trying to push again.
  // Let the other worker or the angle of approach change first.
  a.resistance=max(a.resistance-3.85*dt,smooth(.00044,.00336,a.squeeze))
  const traction=1-.882*a.resistance
  if(a.pause>0)a.pause-=dt
  if(dest){
    const dist=span(a,dest)
    // Pick up with the jaws facing into the clutch. Retrace the last
    // few steps with the egg clear of the floor before pivoting.
    if(a.load?.kind==='brood'&&!a.load.haul)makeRoom(a,all,g)
    if(a.progress||span(a,a.last)>.027){
      a.stalled=a.lodged=0
      a.last.x=a.x;a.last.v=a.v
    }else if(a.pause<=0){
      a.stalled+=dt
      a.lodged+=dt
      if(a.lodged>.603){
        a.lodged=0
        // A carried egg can catch in a gap the worker herself fits
        // through. Remember this particular obstruction long enough
        // to try the other side of the queen or the other passage.
        if(a.load?.kind==='brood'&&!a.warning&&dist>.105&&a.load.haul>2.6){
          const block=ahead(a,a.size*.869,direction(a,path[0]??dest))
          a.warning={...block,radius:a.size*1.35,remaining:4.7}
        }
        g.plot(a,dest,margin(a)+.002,path,a.warning)
        if(!a.back&&(a.load||a.squeeze>.0002||a.resistance>.13))makeRoom(a,all,g)
      }
    }
    // A neighbouring body can push her across the approach threshold.
    // Keep the new bearing until she has actually stepped away.
    a.aligning=!a.back&&a.bearing!==undefined&&dist<(a.aligning?.057:.032)
    const turn=major?7.3:a.load?7.97:10.2
    if(a.back>0&&!a.progress){
      steer(a,0,turn,dt)
      a.back=max(0,a.back-dt)
      a.speed=min(a.size*1.72,approach(a.speed,.156,dt*1.8))
      shift(a,a.speed*dt*cos(a.sidestep),a.speed*dt*sin(a.sidestep),g,margin(a))
      if(!a.back)g.plot(a,dest,clearance(a),path,a.warning)
      moving=true
    }else if(!a.progress&&a.aligning){
      // A few lateral steps at the end of an approach orient the jaws
      // without turning the whole body through the egg being picked up.
      steer(a,angle(theta,a.bearing!),turn,dt)
      const k=min(dt*.088*traction/(dist||1),1)
      shift(a,(dest.x-a.x)*k,(dest.v-a.v)*k,g,margin(a))
      a.speed=min(.088*traction,dist/dt)
      moving=dist>.00016
    }else if(dist>.0068&&!a.progress){
      while(path.length>1&&(span(path[0],a)<.023||g.clearLine(a,path[1],clearance(a)+.006,a.warning)))path.shift()
      const p=path.length?path[0]:dest,theta0=direction(a,p)
      const u=cos(theta0),w=sin(theta0),tight=dist<.061
      let avoid=0
      if(!tight)for(const b of all){
        if(a===b||b.captive||b.caste==='queen'||abs(a.x-b.x)>.204||abs(a.v-b.v)>.204)continue
        const veer=roomToPass(a,b,theta0,u,w)
        if(abs(veer)>abs(avoid))avoid=veer
      }
      let course=theta0+clamp(avoid,-1.34,1.34)
      const test=min(dist,.044)
      // Use the line of scent until a wall forces the antennae to sample
      // along the wall. A loaded animal turns more slowly than a scout.
      if(g.gap(a.x+cos(course)*test,a.v+sin(course)*test)<margin(a)+.002){
        let best=-Infinity
        for(let i=-5;i<=5;i++){
          const dir=theta0+i*.323
          const gap=g.gap(a.x+cos(dir)*test,a.v+sin(dir)*test)
          const merit=min(gap,.056)*40-abs(angle(dir,course))*.61
          if(merit>best){best=merit;course=dir}
        }
      }
      const delta=angle(theta,course)
      steer(a,delta,turn,dt)
      const straight=max(0,cos(delta))
      const haste=a.task==='escape'||a.task==='probe'?1.43:a.load?.801:a.v<lip?.77:1
      const target=min(dist/dt,a.pace*haste*straight*(1-.39*clamp(abs(delta)*1.6)))
      if(a.pause<=0&&dist>.095&&a.alarm<.1&&a.rand()<dt*(a.load?.29:.75))a.pause=.051+a.rand()*.198
      a.speed=min(a.pace*haste*traction,approach(a.speed,a.pause>0?0:target,dt*(a.load?1.72:2.89)))
      const len=min(a.speed*dt,dist)*(.13+.87*straight)
      const x=cos(a.heading),v=sin(a.heading)
      shift(a,len*x,len*v,g,margin(a))
      moving=true
    }else steer(a,a.bearing===undefined?0:angle(theta,a.bearing),turn,dt)
  }else steer(a,a.bearing===undefined?0:angle(theta,a.bearing),4.09,dt)
  if(!moving)a.speed=0
}

function deflect(a:Ant,x:number,v:number,r:number,g:Galleries){
  const u=a.x-x,w=a.v-v
  const d2=u*u+w*w
  if(d2>(r+a.size*.6)**2)return
  const d=Math.sqrt(d2)||.0001,nx=u/d,nv=w/d
  const reach=r+a.size*(.235+.257*abs(nx*cos(a.heading)+nv*sin(a.heading)))
  if(d>=reach)return
  const amount=min(.014,reach-d)
  shift(a,amount*nx,amount*nv,g)
}

export function visitors(a:Ant,bugs:Woodlouse[],frogs:Dart[],g:Galleries){
  if(a.v<lip||a.captive)return
  for(const b of bugs){
    if(b.tunnel||b.captive||abs(b.x-a.x)>.294)continue
    const v=topV(b.z),d=Math.hypot(a.x-b.x,a.v-v)
    if(d>.278)continue
    const dot=((a.x-b.x)*sin(b.yaw)-(a.v-v)*cos(b.yaw))/(d||1)
    deflect(a,b.x,v,b.size*(.275+(.206-.185*b.curl)*dot*dot),g)
  }
  for(const b of frogs){
    if(abs(b.x-a.x)>.77||b.hop>.21&&b.hop<.726)continue
    const v=topV(b.z),x=b.x
    if(abs(v-a.v)>.77)continue
    deflect(a,x,v,footprint(b,a.x-x,v-a.v),g)
  }
}
