import type { Surface } from './craft'
import { floorY } from './terrain'

const density=84, width=density*13, depth=density*5
const cell=(x:number,z:number)=>Math.floor((x+6.5)*density)+width*Math.floor((z+2)*density)

/** The bank is sloped, and a rock can overhang the soil at its foot.
 * Trace the hard surfaces twice, at the reach of a shell and the shoulder
 * of a frog. Both maps follow the local height of the peat. */
export class Clearings {
  private low=new Uint16Array(width*depth).fill(60000)
  private high=new Uint16Array(width*depth).fill(60000)

  trace({p,i}:Surface) {
    const h=new Float32Array(p.length/3)
    for(let n=0;n<h.length;n++)h[n]=p[3*n+1]-floorY(p[3*n],p[3*n+2])
    const edge=(a:number,b:number)=>{
      if(h[a]>.445&&h[b]>.445||h[a]<-.012&&h[b]<-.012)return
      const x=p[3*a],z=p[3*a+2],dx=p[3*b]-x,dz=p[3*b+2]-z
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)*density*1.35))
      for(let j=0;j<=steps;j++){
        const s=j/steps,lift=h[a]+(h[b]-h[a])*s
        if(lift<-.008||lift>.428)continue
        const k=cell(x+dx*s,z+dz*s)
        if(lift<.166)this.low[k]=0
        this.high[k]=0
      }
    }
    for(let n=0;n<i.length;n+=3){
      const a=i[n],b=i[n+1],c=i[n+2]
      edge(a,b);edge(b,c);edge(c,a)
    }
  }

  bake() {
    // Chamfer distance in tenths of a cell. Larger obstacles still have
    // a solid core in the 3D index used for jumps and sight lines.
    for(const field of [this.low,this.high]){
      const last=field.length-width-1
      for(const dir of [1,-1]){
        const row=dir*width
        for(let i=dir===1?width+1:last-1;i>width&&i<last;i+=dir){
          field[i]=Math.min(field[i],field[i-dir]+10,field[i-row]+10,
            field[i-row-dir]+14,field[i-row+dir]+14)
        }
      }
    }
  }

  gap(x:number,z:number,tall=false) {
    const k=cell(x,z)
    return ((tall?this.high:this.low)[k]*.095-1.08)/density
  }
}

