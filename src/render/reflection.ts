import * as T from 'three'
import { WATER } from '../world/terrain'
import type { createExhibit } from '../world/exhibit'

/**
 * A second, cropped view from the apparent position of the viewer in
 * the pool. Reprojecting last frame's reflection in world space keeps
 * the banks attached to the water even during a camera move.
 */
export function reflection(renderer:T.WebGLRenderer, scene:T.Scene, world:ReturnType<typeof createExhibit>, animals:T.Group) {
  const {water}=world
  const camera=new T.PerspectiveCamera()
  const vp=new T.Matrix4(),crop=new T.Matrix4()
  const coordinates=new T.Matrix4()
  const normal=new T.Vector3(0,1,0)
  const plane=new T.Plane()
  const q=new T.Vector4(),clip=new T.Vector4(),rotation=new T.Quaternion()
  const target=new T.WebGLRenderTarget(544,296,{
    minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType
  })
  const bias=new T.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)
  const corners:T.Vector3[]=[]
  for(const x of [1.01,5.51])for(const y of [WATER-.068,WATER+.115])for(const z of [-1.34,2.904]){
    corners.push(new T.Vector3(x,y,z))
  }
  const bank=new T.Box3().setFromPoints(corners)
  const frustum=new T.Frustum()
  // The cutaway, base, water surface and individual moss hairs never
  // enter the reflection pass. The waterfall and the animals do.
  camera.layers.set(1)
  for(const object of [...world.reflectors,animals])object.traverse(o=>o.layers.enable(1))
  scene.traverse(o=>{if(o instanceof T.Light)o.layers.enable(1)})
  let prev=-10
  const v=new T.Vector3()
  function update(view:T.PerspectiveCamera,time:number){
    const p=view.position
    if(p.y<=WATER+.025)return
    vp.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse)
    if(!frustum.setFromProjectionMatrix(vp).intersectsBox(bank))return
    const dist=p.distanceTo(v.set(3.12,WATER,1.22))
    const recent=time-prev<(dist>10?.078:.041)
    const rot=view.quaternion
    v.set(p.x,2*WATER-p.y,p.z)
    const pos=camera.position
    if(recent&&pos.distanceToSquared(v)<.004&&Math.abs(camera.quaternion.dot(rotation.set(-rot.x,rot.y,-rot.z,rot.w)))>.99997)return
    prev=time
    pos.copy(v)
    camera.quaternion.set(-rot.x,rot.y,-rot.z,rot.w)
    camera.updateMatrixWorld()
    const projection=camera.projectionMatrix.copy(view.projectionMatrix)
    projection.elements[9]*=-1
    vp.multiplyMatrices(projection,camera.matrixWorldInverse)
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
    for(const point of corners){
      v.copy(point).applyMatrix4(vp)
      if(v.z>1||v.z< -1){l=b=-1.24;r=t=1.24;break}
      l=Math.min(l,v.x);r=Math.max(r,v.x);b=Math.min(b,v.y);t=Math.max(t,v.y)
    }
    const margin=Math.max(.026,.12*(r-l))
    l=Math.max(-1.22,l-margin);r=Math.min(1.22,r+margin)
    t=Math.min(1.22,t+margin);b=Math.max(-1.22,b-margin)
    if(l>=r||b>=t)return
    const sx=2/(r-l),sy=2/(t-b)
    crop.set(sx,0,0,-(r+l)*sx*.5,0,sy,0,-(t+b)*sy*.5,0,0,1,0,0,0,0,1)
    projection.premultiply(crop)
    coordinates.copy(bias).multiply(projection).multiply(camera.matrixWorldInverse)
    // Tilt the near plane up to the waterline. The virtual viewer below
    // the soil can see through the pool bed, but not the far bank above it.
    plane.set(normal,-WATER+.014).applyMatrix4(camera.matrixWorldInverse)
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
    q.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(camera.projectionMatrixInverse.copy(projection).invert())
    const dot=clip.dot(q)
    if(dot<.00001)return
    clip.multiplyScalar(2/dot)
    const m=projection.elements
    m[2]=clip.x;m[6]=clip.y;m[10]=clip.z+1;m[14]=clip.w
    camera.projectionMatrixInverse.copy(projection).invert()
    const previous=renderer.getRenderTarget()
    const shadow=renderer.shadowMap.needsUpdate
    renderer.shadowMap.needsUpdate=false
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(previous)
    renderer.shadowMap.needsUpdate=shadow
    water.setReflection(target.texture,coordinates)
  }
  return update
}
