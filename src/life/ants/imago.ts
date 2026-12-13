import {
  DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh,
  Matrix4, type PerspectiveCamera, Sphere,
} from 'three'
import { plans, type Plan } from './imago/anatomy'
import { sculptAppendages } from './imago/appendages'
import { cuticle } from './imago/cuticle'
import { sculptBody } from './imago/exoskeleton'
import { armature, individual } from './imago/rig'
import { Surface } from './imago/surface'
import type { AntPose } from './types'

/** Pheidole adults. One articulated instance batch per visible caste and
 * magnification, sharing a palette of local poses and a single material. */
export function createAnts(seed:number,capacity:number) {
  const root=new Group()
  root.name='Pheidole / dealate queen, minor and major workers'
  const finish=cuticle(seed,capacity)
  const rig=armature()
  const lives=new Map<number,ReturnType<typeof individual>>()
  const frustum=new Frustum(), bounds=new Sphere(), clip=new Matrix4()
  const levels=(plan:Plan)=>[0,1,2,3].map(detail=>{
    const sculpt=new Surface(detail,seed^0x519982)
    sculptBody(sculpt,plan)
    sculptAppendages(sculpt,plan)
    const geo=sculpt.build()
    const instinct=new InstancedBufferAttribute(new Float32Array(4*capacity),4)
    instinct.setUsage(DynamicDrawUsage)
    geo.setAttribute('instinct',instinct)
    const mesh=new InstancedMesh(geo,finish.mat,capacity)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.name='Pheidole / '+plan.caste+' / '+['colony','trail','detail','portrait'][detail]
    mesh.count=0
    mesh.receiveShadow=true
    mesh.customDepthMaterial=finish.shadow
    mesh.frustumCulled=false
    mesh.layers.enable(2)
    root.add(mesh)
    return {mesh,instinct}
  })
  const groups={worker:levels(plans.worker),queen:levels(plans.queen),soldier:levels(plans.soldier)}
  const batches=[...groups.worker,...groups.queen,...groups.soldier]

  function update(poses:AntPose[],time:number,day:number,rain:number,camera:PerspectiveCamera) {
    for(const {mesh} of batches) {
      mesh.count=0
      mesh.castShadow=false
    }
    finish.weather.value[0]=day
    finish.weather.value[1]=rain
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const projection=camera.projectionMatrix.elements[5]*428
    let row=0
    for(const p of poses){
      p.dock?.()
      let s=lives.get(p.index)
      if(!s) {
        s=individual(seed,p.index)
        lives.set(p.index,s)
      }
      bounds.set(p.position,p.size*.943)
      const visible=row<capacity&&frustum.intersectsSphere(bounds)
      // Mandibles and ovipositor remain valid when an animal is off camera.
      rig.update(p,s,time,finish.pixels,row,visible)
      if(!visible)continue
      const length=projection*p.size/Math.max(.013,camera.position.distanceTo(p.position))
      const lod=length<23?0:length<94?1:length<255?2:3
      const {mesh,instinct}=groups[p.caste][lod]
      const i=mesh.count++
      mesh.setMatrixAt(i,rig.frame)
      instinct.setXYZW(i,row++,p.inside,p.callow,s.tint)
      if(p.inside<.86)mesh.castShadow=true
    }
    if(lives.size>poses.length){
      for(const id of lives.keys())if(!poses.some(p=>p.index===id))lives.delete(id)
    }
    for(const {mesh,instinct} of batches) {
      mesh.visible=mesh.count>0
      if(!mesh.visible)continue
      mesh.instanceMatrix.needsUpdate=true
      instinct.needsUpdate=true
    }
    if(row>0)finish.palette.needsUpdate=true
  }
  return {root,update}
}
