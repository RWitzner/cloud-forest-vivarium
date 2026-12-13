import { Box3, BufferAttribute, BufferGeometry, Quaternion, Sphere, Vector3 } from 'three'
import { movingSurface } from '../surfaces'
import { clamp, X, Z } from '../terrain'
import type { Plot } from './mesh'

interface Sweep {
  from:Vector3
  shape:Sphere
  travel:number
}
type Frond=Plot['fronds'][number]
const {sqrt,acos,max,min}=Math
const maxExcursion=.79

/** Petiole, midrib and pinnae move as a unit about the base of each
 * leaf. Its only unconstrained motion is springing back to its rest
 * orientation. Moving it in case space keeps picking, light and the
 * mirrored image on the surface of the pool in agreement. */
function hinge(geometry:BufferGeometry,{root,first,end}:Frond) {
  const pos=geometry.attributes.position as BufferAttribute
  const normal=geometry.attributes.normal as BufferAttribute
  const bounds=new Box3(),v=new Vector3()
  const samples:number[]=[]
  const visited=new Set<number>()
  let reach=0
  for(let i=first;i<end;i++){
    v.fromBufferAttribute(pos,i)
    bounds.expandByPoint(v)
    v.sub(root)
    const length=v.length()
    if(length<.054)continue
    reach=max(reach,length)
    const cell=Math.round(v.y*41)*65536+Math.round(v.x*41)*256+Math.round(v.z*41)
    if(visited.has(cell))continue
    visited.add(cell)
    samples.push(v.x,v.y,v.z,length)
  }
  if(!samples.length||bounds.max.y<1.17||bounds.min.y>3.1)return
  const p=pos.array.slice(first*3,end*3)
  const n=normal.array.slice(first*3,end*3)
  const points=new Float32Array(samples)
  // A weight on the far edge can press a tall frond nearly flat.
  const flex=min(1.36,maxExcursion/reach)
  const contacts:Sweep[]=[]
  const identity=new Quaternion(),turn=new Quaternion(),change=new Quaternion(),inverse=new Quaternion(),previous=new Quaternion()
  const center=new Vector3(),axis=new Vector3(),velocity=new Vector3()
  let refit:(()=>void)|undefined
  let amplitude=0

  // Each sample moves on a sphere about the root. Intersect this sphere
  // with the moving hand, leg or brow, then slip to the nearest free point
  // along a great circle. A jump can push a blade down as well as aside.
  function project(t:number){
    inverse.copy(turn).invert()
    let strongest=0,correction=0
    for(const {shape:touch,from} of contacts){
      center.lerpVectors(from,touch.center,t).sub(root).applyQuaternion(inverse)
      const {x,y,z}=center
      const d2=center.lengthSq(),d=sqrt(d2),r=touch.radius+0.024
      if(d<.02||d>reach+r)continue
      for(let i=0;i<points.length;i+=4){
        const length=points[i+3]
        if(Math.abs(length-d)>r)continue
        const dx=points[i]-x,dy=points[i+1]-y,dz=points[i+2]-z
        const err=r*r-dx*dx-dy*dy-dz*dz
        if(err<.000012||err<=strongest)continue
        const k=1/(2*d*length),limit=(length*length+d2-r*r)*k
        correction=acos(clamp(limit,-1,1))-acos(clamp(limit+err*k,-1,1))
        axis.crossVectors(center,v.fromArray(points,i))
        strongest=err
      }
    }
    if(!strongest||correction<.0002)return false
    turn.multiply(change.setFromAxisAngle(axis.normalize(),min(correction,0.22)))
    return true
  }
  return (touches:Sweep[],dt:number)=>{
    contacts.length=0
    const latitude=amplitude*reach+.026
    let steps=1
    for(const touch of touches){
      const {shape,travel}=touch
      const margin=shape.radius+latitude+travel
      const {x,y,z}=shape.center
      if(x<bounds.min.x-margin||x>bounds.max.x+margin||z<bounds.min.z-margin||z>bounds.max.z+margin||
         y<bounds.min.y-margin||y>bounds.max.y+margin||bounds.distanceToPoint(shape.center)>margin)continue
      contacts.push(touch)
      steps=max(steps,min(6,Math.ceil(travel/(.022+.43*shape.radius))))
    }
    if(!amplitude&&!contacts.length)return
    previous.copy(turn)
    // Damped torsion spring. The free tip of a long frond settles more
    // slowly than the delicate pinnae of a maidenhair.
    const k=15/(.72+.35*reach),phase=k*dt,fall=Math.exp(-phase)
    const a=fall*Math.cos(phase),b=fall*Math.sin(phase)
    v.set(turn.x,turn.y,turn.z)
    center.copy(v).multiplyScalar(a+b).addScaledVector(velocity,b/k)
    velocity.multiplyScalar(a-b).addScaledVector(v,-2*k*b)
    turn.set(center.x,center.y,center.z,sqrt(max(0,1-center.lengthSq())))
    if(contacts.length){
      // A springing foot can travel several toe-widths between frames.
      // Sweep its volume through that interval so it catches the blade
      // on the approaching side and takes it along with the motion.
      for(let i=1;i<=steps;i++){
        for(let j=0;j<5;j++)if(!project(i/steps))break
        const swing=turn.angleTo(identity)
        if(swing>flex)turn.slerp(identity,1-flex/swing)
      }
    }
    amplitude=turn.angleTo(identity)
    if(amplitude<.00026&&velocity.lengthSq()<.000021){
      amplitude=0;turn.identity();velocity.setScalar(0)
    }
    if(turn.angleTo(previous)<.000001)return
    for(let i=0,j=first;i<p.length;i+=3,j++){
      v.fromArray(p,i).sub(root).applyQuaternion(turn).add(root)
      pos.setXYZ(j,clamp(v.x,-X+.01,X-.01),v.y,clamp(v.z,-Z+.01,Z-.01))
      v.fromArray(n,i).applyQuaternion(turn)
      normal.setXYZ(j,v.x,v.y,v.z)
    }
    for(const attr of [pos,normal]){
      if(!attr.updateRanges.some(range=>range.start===first*3))attr.addUpdateRange(first*3,p.length)
      attr.needsUpdate=true
    }
    refit??=movingSurface(geometry,first,end)
    refit?.()
  }
}

export function petioles(){
  const sweeps:Sweep[]=[]
  const blades:((touches:Sweep[],dt:number)=>void)[]=[]
  const register=(geometry:BufferGeometry,joints:Frond[])=>{
    if(joints.length&&geometry.boundingSphere)geometry.boundingSphere.radius+=maxExcursion
    for(const joint of joints){
      const blade=hinge(geometry,joint)
      if(blade)blades.push(blade)
    }
  }
  let last=-1
  const bend=(touches:Sphere[],time:number)=>{
    if(time===last)return
    const dt=time-last
    last=time
    for(let i=0;i<touches.length;i++){
      const shape=touches[i]
      const motion=sweeps[i]??={shape,from:shape.center.clone(),travel:0}
      if(dt>.19)motion.from.copy(shape.center)
      motion.travel=motion.from.distanceTo(shape.center)
    }
    for(const blade of blades)blade(sweeps,dt)
    for(const {shape,from} of sweeps)from.copy(shape.center)
  }
  return {register,bend}
}
