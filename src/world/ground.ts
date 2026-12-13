import type { BufferGeometry } from 'three'
import { floorY } from './terrain'

/** At ant scale a claw is thinner than the difference between the
 * continuous height field and a facet of the rendered soil. Index the
 * actual triangles, including the narrow fan around the gallery. */
export function groundHeight(terrain:BufferGeometry,underlay?:(x:number,z:number)=>number) {
  const pos=terrain.attributes.position.array
  const indices=terrain.index!.array
  const scale=22,cols=12*scale,rows=6*scale
  const cells:number[][]=Array.from({length:cols*rows},()=>[])
  const col=(x:number)=>Math.floor((x+6)*scale)
  const row=(z:number)=>Math.floor((z+3)*scale)
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
    const left=col(Math.min(pos[a],pos[b],pos[c]))
    const right=col(Math.max(pos[a],pos[b],pos[c]))
    const top=row(Math.min(pos[a+2],pos[b+2],pos[c+2]))
    const bottom=row(Math.max(pos[a+2],pos[b+2],pos[c+2]))
    for(let v=Math.max(0,top);v<=Math.min(bottom,rows-1);v++){
      for(let u=Math.max(0,left);u<=Math.min(right,cols-1);u++)cells[u+v*cols].push(i)
    }
  }
  return (x:number,z:number)=>{
    let highest=-Infinity
    const bin=cells[col(x)+cols*row(z)]
    if(bin)for(let k=0;k<bin.length;k++){
      const i=bin[k],a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
      const u=x-pos[a],v=z-pos[a+2]
      const bx=pos[b]-pos[a],bz=pos[b+2]-pos[a+2]
      const cx=pos[c]-pos[a],cz=pos[c+2]-pos[a+2]
      const d=bx*cz-bz*cx
      if(Math.abs(d)<1e-12)continue
      const p=(cz*u-cx*v)/d
      if(p<0||p>1)continue
      const q=(bx*v-bz*u)/d
      if(q>=0&&p+q<=1){
        const y=pos[a+1]*(1-p-q)+pos[b+1]*p+pos[c+1]*q
        if(!underlay)return y
        highest=Math.max(highest,y)
      }
    }
    return underlay?Math.max(underlay(x,z),highest):floorY(x,z)
  }
}
