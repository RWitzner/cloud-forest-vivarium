import * as T from 'three'
import { clamp } from './terrain'

/** Project the real branch, leaf and ledge triangles into a stack of rain
 * collectors. A drop can meet a leaf, run to its rim, then fall onto another
 * surface below it. A collector also knows which shoot flexes on impact. */
export function catchment(...parts:T.Object3D[]){
  const scale=36,width=12*scale,depth=6*scale,area=width*depth,levels=5
  const top=new Float32Array(area*levels)
  const owner=new Uint16Array(top.length)
  const cell=(x:number,z:number)=>Math.floor((x+6)*scale)+width*Math.floor((z+3)*scale)
  for(const root of parts)root.traverse(o=>{
    if(!(o instanceof T.Mesh)||o instanceof T.InstancedMesh)return
    const g=o.geometry as T.BufferGeometry
    if(!g.index)return
    const pos=g.attributes.position.array
    const shoots=g.attributes.shoot?.array
    const ix=g.index.array
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
      const x=(6+pos[a])*scale-.5,z=(3+pos[a+2])*scale-.5,y=pos[a+1]
      const bx=(pos[b]-pos[a])*scale,bz=(pos[b+2]-pos[a+2])*scale,by=pos[b+1]-y
      const cx=(pos[c]-pos[a])*scale,cz=(pos[c+2]-pos[a+2])*scale,cy=pos[c+1]-y
      const det=bx*cz-bz*cx
      if(Math.abs(det)<.001)continue
      const x0=Math.max(0,Math.ceil(x+Math.min(0,bx,cx)))
      const x1=Math.min(width-1,Math.floor(x+Math.max(0,bx,cx)))
      if(x0>x1)continue
      const z0=Math.max(0,Math.ceil(z+Math.min(0,bz,cz)))
      const z1=Math.min(depth-1,Math.floor(z+Math.max(0,bz,cz)))
      for(let v=z0;v<=z1;v++)for(let u=x0;u<=x1;u++){
        const s=((u-x)*cz-(v-z)*cx)/det
        const t=((v-z)*bx-(u-x)*bz)/det
        if(s<0||t<0||s+t>1)continue
        const h=y+s*by+t*cy
        if(h<1.17)continue
        const k=u+width*v+area*Math.min(levels-1,Math.floor((h-1)/1.12))
        if(top[k]<h){top[k]=h;owner[k]=shoots?shoots[ix[i]*4+3]:0}
      }
    }
  })
  function below(x:number,z:number,from:number){
    const c=cell(x,z)
    for(let k=c+area*(levels-1);k>=c;k-=area)if(top[k]&&top[k]<from)return k
    return -1
  }
  // The drop follows the local gradient until the next point is over
  // free air. Curled blades hold water longer than steeply sloping ones.
  const neighbors=[-width,width,-1,1,-1-width,-1+width,1-width,1+width]
  function runoff(index:number){
    let k=index,steps=0
    const shoot=owner[index]
    for(;steps<15;steps++){
      let m=k
      for(const d of neighbors){
        const j=k+d
        if(owner[j]===shoot&&top[j]<top[m]&&top[k]-top[j]<.076)m=j
      }
      if(k===m)break
      k=m
    }
    const p=k%area
    return {x:(p%width+.5)/scale-6,z:(Math.floor(p/width)+.5)/scale-3,y:top[k],steps}
  }
  const cover=(x:number,z:number,lo:number,hi:number)=>{
    const start=cell(x,z)
    let shade=0
    for(let k=start;k<top.length;k+=area)if(top[k]>lo&&top[k]<hi)shade+=owner[k]?.4:1
    return clamp(shade)
  }
  // Integrate an even shower over the lid. Follow the same routes as
  // visible drops so that water collects below the overhanging leaf tips.
  // This map is independent of the number of frames actually rendered.
  const irrigation=new Float32Array(72*36)
  for(let i=0;i<area;i++){
    let x=(i%width+.5)/scale-6,z=(Math.floor(i/width)+.5)/scale-3
    let fraction=1,h=6.48
    for(let j=0;j<levels;j++){
      const k=below(x,z,h-.046)
      if(k<0)break
      if(!owner[k]){fraction=.067;break}
      const end=runoff(k)
      fraction*=.72
      x=end.x;z=end.z;h=end.y-.009
    }
    irrigation[Math.floor((x+6)*6)+72*Math.floor((z+3)*6)]+=fraction/36
  }
  const throughfall=(x:number,z:number)=>irrigation[Math.floor((x+6)*6)+72*Math.floor((z+3)*6)]??0
  return {top,owner,below,runoff,cover,throughfall}
}
export type Catchment=ReturnType<typeof catchment>

