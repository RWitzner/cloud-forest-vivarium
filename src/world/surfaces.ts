import * as T from 'three'
import { v3 } from './craft'

interface Patch {
  box:T.Box3
  start:number
  end:number
}
interface Surface {
  points:T.BufferAttribute
  triangles:T.BufferAttribute
  sections:{box:T.Box3,patches:Patch[]}[]
}

/** The terrarium meshes are baked in world coordinates. */
export function surfaces(parts:T.Object3D[]){
  const geometries:T.BufferGeometry[]=[]
  for(const part of parts)part.traverse(child=>{
    if(!(child instanceof T.Mesh)||child instanceof T.InstancedMesh)return
    const geo=child.geometry as T.BufferGeometry
    if(!(geo instanceof T.InstancedBufferGeometry))geometries.push(geo)
  })
  return triangleIndex(geometries)
}

// Interleave five bits per axis to order triangles along a Morton curve.
// Scattered chips of bark and seeds in the flesh of a fig can be far apart
// even when they're neighbours in the draw buffer. Keep that buffer intact.
const spread=Uint16Array.from({length:32},(_,n)=>
  (n&1)|((n&2)<<2)|((n&4)<<4)|((n&8)<<6)|((n&16)<<8))
function spatialOrder(geo:T.BufferGeometry,points:T.BufferAttribute){
  const index=geo.index!
  if(index.count<3*1024)return index
  if(!geo.boundingBox)geo.computeBoundingBox()
  const {min,max}=geo.boundingBox!
  const sx=31.999/Math.max(.0001,max.x-min.x),sy=31.999/Math.max(.0001,max.y-min.y)
  const sz=31.999/Math.max(.0001,max.z-min.z)
  const ids=new Uint16Array(index.count/3),count=new Uint32Array(1<<15)
  const p=v3(),v=v3()
  for(let i=0;i<index.count;i+=3){
    p.fromBufferAttribute(points,index.getX(i))
      .add(v.fromBufferAttribute(points,index.getX(i+1)))
      .add(v.fromBufferAttribute(points,index.getX(i+2))).multiplyScalar(1/3).sub(min)
    const id=spread[p.x*sx|0]|(spread[p.y*sy|0]<<1)|(spread[p.z*sz|0]<<2)
    ids[i/3]=id
    count[id]+=3
  }
  for(let i=0,base=0;i<count.length;i++){
    const amount=count[i]
    count[i]=base
    base+=amount
  }
  const ordered=new T.BufferAttribute(points.count>65535?
    new Uint32Array(index.count):new Uint16Array(index.count),1)
  for(let i=0;i<index.count;i+=3){
    const id=ids[i/3],j=count[id]
    count[id]+=3
    for(let k=0;k<3;k++)ordered.setX(j+k,index.getX(i+k))
  }
  return ordered
}

// Picking and foot placement share the indices of immobile terrain.
const baked=new WeakMap<T.BufferGeometry,Surface>()
/** Only a handful of patches follow any one frond. Identify those once,
 * then refit their bounds for picking and the camera's focus rays. */
export function movingSurface(geo:T.BufferGeometry,first:number,end:number) {
  const mesh=baked.get(geo)
  if(!mesh)return
  const {triangles:t,points:p}=mesh
  const changes:{parent:Surface['sections'][number], children:Patch[]}[]=[]
  for(const parent of mesh.sections){
    const children=parent.patches.filter(patch=>{
      for(let i=patch.start;i<patch.end;i+=3){
        const index=t.getX(i)
        if(index>=first&&index<end)return true
      }
      return false
    })
    if(children.length)changes.push({parent,children})
  }
  const point=v3()
  return ()=>{
    for(const {parent,children} of changes){
      for(const {box,start,end} of children){
        box.makeEmpty()
        for(let i=start;i<end;i++)box.expandByPoint(point.fromBufferAttribute(p,t.getX(i)))
      }
      parent.box.makeEmpty()
      for(const patch of parent.patches)parent.box.union(patch.box)
    }
  }
}

export function triangleIndex(geometries:T.BufferGeometry[]){
  const all:Surface[]=[]
  const a=v3(),b=v3(),c=v3(),hit=v3()
  for(const geo of geometries){
    if(!geo.index)continue
    const known=baked.get(geo)
    if(known){all.push(known);continue}
    const points=geo.attributes.position as T.BufferAttribute
    const triangles=spatialOrder(geo,points)
    const sections:Surface['sections']=[]
    const size=3*24
    for(let i=0;i<triangles.count;i+=size*24){
      const patches:Patch[]=[],bounds=new T.Box3()
      for(let j=i;j<Math.min(triangles.count,i+size*24);j+=size){
        const box=new T.Box3(),end=Math.min(j+size,triangles.count)
        for(let k=j;k<end;k++)box.expandByPoint(a.fromBufferAttribute(points,triangles.getX(k)))
        bounds.union(box)
        patches.push({box,start:j,end})
      }
      sections.push({box:bounds,patches})
    }
    const surface={points,triangles,sections}
    baked.set(geo,surface)
    all.push(surface)
  }
  return (ray:T.Ray,limit=Infinity)=>{
    let distance=limit*limit
    for(const {points:p,triangles:t,sections} of all){
      for(const section of sections){
        if(!ray.intersectsBox(section.box))continue
        for(const patch of section.patches){
          if(!ray.intersectsBox(patch.box))continue
          for(let i=patch.start;i<patch.end;i+=3){
            a.fromBufferAttribute(p,t.getX(i))
            b.fromBufferAttribute(p,t.getX(i+1))
            c.fromBufferAttribute(p,t.getX(i+2))
            if(ray.intersectTriangle(a,b,c,false,hit))distance=Math.min(distance,ray.origin.distanceToSquared(hit))
          }
        }
      }
    }
    return Math.sqrt(distance)
  }
}
