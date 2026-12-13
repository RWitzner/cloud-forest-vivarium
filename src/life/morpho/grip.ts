import { Matrix4, Mesh, Ray, Vector3, type BufferGeometry, type Object3D } from 'three'
import { clamp, smooth } from '../../world/terrain'
import { surfaces } from '../../world/surfaces'
import type { garden } from '../garden'
import type { Morpho } from '../morpho'

type Height = (x:number,z:number,start?:number)=>number

/** A ray in butterfly coordinates can pass through an arbitrarily tilted fruit
 * instance. The inverse scale converts distance on the fruit back to leg length. */
export function footing(wood:Object3D,fruit:ReturnType<typeof garden>['perch'],floor:Object3D,
                        rise:(x:number,z:number,y:number)=>number) {
  const branch=surfaces([wood]),toSurface=new Matrix4()
  const ray=new Ray(),ground=surfaces([floor])
  const spot=new Vector3()
  let probe:typeof branch|undefined,scale=1
  const touch:Height=(x,z,start=.008)=>{
    ray.origin.set(x,start,z).applyMatrix4(toSurface)
    if(probe)return start-probe(ray,scale*.138)/scale
    const d0=ground(ray,scale*.138)
    let d=d0
    const base=ray.at(d,spot).y
    // A curled leaf can sit above the humus or a chipping. Its cutouts
    // can expose a different surface to each individual claw.
    for(let i=0;i<3;i++){
      const delta=rise(spot.x,spot.z,base)
      if(!delta){d=d0;break}
      d=d0+delta/ray.direction.y
      ray.at(d,spot)
    }
    return start-d/scale
  }
  return (a:Morpho)=>{
    if(!a.reaching)return
    const f=a.restingOn
    a.root.updateMatrix()
    if(f && f!=='branch'){
      probe=fruit(f,toSurface)
      if(!probe)return
      toSurface.invert().multiply(a.root.matrix)
    }else{
      probe=f==='branch'?branch:undefined
      toSurface.copy(a.root.matrix)
    }
    const e=toSurface.elements
    scale=ray.direction.set(-e[4],-e[5],-e[6]).length()
    ray.direction.divideScalar(scale)
    return touch
  }
}

// The mouth tube has six vertices around each cross section.
function axis(pos:BufferGeometry['attributes'][string],ring:number){
  const center=new Vector3()
  for(let i=ring*6;i<ring*6+6;i++){
    center.x+=pos.getX(i);center.y+=pos.getY(i);center.z+=pos.getZ(i)
  }
  return center.multiplyScalar(1/6)
}

// Stations along each of the four supporting legs are numbered from
// the hip (0) to the end of the last claw (8). Intermediate points on
// the cuticle and its bristles are bound to the two neighbouring joints.
export type Leg={
  start:number
  stations:number[]
  heel:Vector3
  pad:Vector3
  claw:Vector3
}

/** The last two joints grip the bark independently. On a thin twig the claws
 * have to reach in toward the grain, with the knees left out for stability. */
export function contacts(tarsi:Mesh<BufferGeometry>,straw:Mesh<BufferGeometry>,feet:Leg[],abdomen:Mesh){
  const geo=tarsi.geometry,pos=geo.attributes.position,rest=pos.array.slice()
  const mouth=straw.geometry
  const tips=mouth.morphAttributes.position!.map(shape=>axis(shape,mouth.attributes.position.count/6-1))
  const tip=new Vector3()
  const stretch=[0,0,.135,.18,.52,.755,.923,1,1]
  const offsets=stretch.map(()=>new Vector3()),delta=new Vector3()
  function bend({start,stations}:Leg){
    for(let i=0;i<stations.length;i++){
      const joint=Math.min(7,Math.floor(stations[i]))
      delta.lerpVectors(offsets[joint],offsets[joint+1],stations[i]-joint)
      const k=start+i
      pos.setXYZ(k,rest[3*k]+delta.x,rest[3*k+1]+delta.y,rest[3*k+2]+delta.z)
    }
  }
  let clearance=-.38
  return (touch:Height|undefined,drink:number)=>{
    // A twist in a twig can rise behind the hind feet. Estimate the
    // tangent needed under three abdominal plates until the feet lift.
    if(touch){
      const slope=Math.max(
        (touch(-.0055,-.156,.047)+.008)/.156,
        (touch( .0055,-.156,.047)+.008)/.156,
        (touch(0,-.143,.047)+.0105)/.143,
        (touch(0,-.115,.047)+.014)/.115
      )
      clearance=Math.min(.21,Math.atan(slope))
    }
    const release=touch?0:tarsi.morphTargetInfluences![0]
    abdomen.rotation.x=Math.max(abdomen.rotation.x,clearance-.82*release)
    if(!touch){
      straw.scale.y=1
      straw.position.y=0
      return
    }
    for(const leg of feet){
      const {heel,pad,claw}=leg
      let reach=1,dy=touch(pad.x,pad.z)-pad.y
      // Probe for a ledge within reach rather than stretching across air.
      while(dy<-.017 && reach>.35){
        reach-=.09
        dy=touch(pad.x*reach,pad.z*reach)-pad.y
      }
      const dx=pad.x*(reach-1),dz=pad.z*(reach-1)
      dy=clamp(dy,-.032,.036)+.00039
      for(let j=2;j<=5;j++){
        const w=stretch[j]
        offsets[j].set(dx*w,dy*w,dz*w)
      }
      // Keep the penultimate segment from crossing a high ridge.
      const rise=touch(heel.x+dx,heel.z+dz)-heel.y
      offsets[6].set(dx,Math.max(dy*stretch[6],Math.min(.037,rise+.001)),dz)
      offsets[7].set(dx,dy,dz)
      const point=touch(claw.x+dx,claw.z+dz)-claw.y
      offsets[8].set(dx,clamp(point,dy-.009,dy+.009),dz)
      bend(leg)
    }
    pos.needsUpdate=true
    const lip=-.009
    tip.lerpVectors(tips[0],tips[1],clamp(2*drink-1))
    const target=drink>.72?touch(tip.x,tip.z):tip.y
    const length=1+smooth(.72,.906,drink)*(clamp((target-.0004-lip)/(tip.y-lip),.53,1.53)-1)
    straw.scale.y=length
    straw.position.y=lip*(1-length)
  }
}
