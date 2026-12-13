import type { Litter } from './cycles'
import { clamp, smooth } from '../world/terrain'

export interface Bite { x:number,z:number,r:number }
export const lengthOf=(f:Litter)=>f.size*(.74+.26*f.amount)
export const widthAt=(a:number)=>.024+Math.max(0,Math.sin(clamp((a-.084)/.916)*Math.PI))**.74
export const veinAt=(a:number,phase:number)=>.042*Math.sin(a*7+phase)

/** Holes remain in the leaf's own coordinates as the blade shrivels. */
export function tornEdge(f:Litter,x:number,z:number) {
  let edge=.19
  if(f.bites)for(const bite of f.bites){
    const dx=bite.x-x,dz=bite.z-z
    edge=Math.min(edge,Math.sqrt(dx*dx+dz*dz)-bite.r)
  }
  return edge
}

export function bite(f:Litter,mouthX:number,mouthZ:number,amount:number){
  const length=lengthOf(f)
  const x=(mouthX-f.x)/length,z=(mouthZ-f.z)/length
  const holes=f.bites??=[]
  let mark:Bite|undefined
  for(const b of holes){
    if((b.x-x)**2+(b.z-z)**2<.0019){mark=b;break}
  }
  if(!mark){mark={x,z,r:0};holes.push(mark)}
  // Projected area of the piece removed is proportional to dry mass eaten.
  mark.r=Math.sqrt(mark.r*mark.r+.121*amount)
}

/** Positive inside the intact blade. The insect probes with its jaws at
 * the head, not with the centre of its shell. */
export function margin(f:Litter,x:number,z:number) {
  const rx=Math.sin(f.angle),rz=Math.cos(f.angle)
  const a=.5+rx*x+rz*z
  if(a<.05||a>1)return -.5
  const rim=f.width*widthAt(a)*(.962-.21*smooth(.44,.07,f.amount))
  const across=Math.abs(rz*x-rx*z-veinAt(a,f.wind))
  return Math.min(rim-across,1-a,tornEdge(f,x,z))
}

type Forager={x:number,z:number,yaw:number,size:number}

export function withinReach(f:Litter,animal:Forager){
  const length=lengthOf(f),arm=animal.size*.503
  const dx=(animal.x-f.x+arm*Math.sin(animal.yaw))/length
  const dz=(animal.z-f.z+arm*Math.cos(animal.yaw))/length
  // The working width of the moving mandibles is the contact tolerance.
  return margin(f,dx,dz)>=-Math.min(.055,.058*animal.size/length)
}

export function probeLeaf(f:Litter,animal:Forager){
  const length=lengthOf(f),dx=(animal.x-f.x)/length,dz=(animal.z-f.z)/length
  const reach=animal.size*.503/length
  if(dx*dx+dz*dz>(reach+.532)**2)return
  if(withinReach(f,animal))return animal.yaw
  // After taking a bite, work along the fresh edge if another point on
  // that edge is still within reach. Otherwise take a step toward the vein.
  for(let i=1;i<43;i++){
    const turn=(i%2===0?-1:1)*Math.ceil(i*.5)*.148
    const a=animal.yaw+turn
    const x=dx+reach*Math.sin(a),z=dz+reach*Math.cos(a)
    if(margin(f,x,z)>=.003)return a
  }
}

