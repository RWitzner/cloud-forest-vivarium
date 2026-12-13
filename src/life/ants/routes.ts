import type { Habitat } from '../../world/habitat'
import { lip, reach, shaft, surfaceZ, topV } from '../../world/strata/nest'
import type { Litter } from '../cycles'

export interface Site {x:number,v:number}
export interface Warning extends Site { radius:number, remaining:number }
export const span=(a:Site,b:Site)=>Math.hypot(a.x-b.x,a.v-b.v)
export const direction=(a:Site,b:Site)=>Math.atan2(b.v-a.v,b.x-a.x)
export const ahead=(a:Site,r:number,angle:number)=>({x:a.x+Math.cos(angle)*r,v:a.v+Math.sin(angle)*r})
export const entrance={x:shaft,v:lip+.084}

const dx=.015,cols=424,rows=306,n=cols*rows,left=shaft-dx*148
const xAt=(i:number)=>left+i%cols*dx
const vAt=(i:number)=>Math.floor(i/cols)*dx
const index=(x:number,v:number)=>Math.round((x-left)/dx)+cols*Math.round(v/dx)
const neighbors=[1,cols,-1,-cols,1+cols,-1+cols,-1-cols,1-cols]
const offsets=neighbors.map(d=>({d,u:d===1||d===1+cols||d===1-cols?1:d===-1||d===-1+cols||d===-1-cols?-1:0,w:Math.round(d/cols)}))

/** The gallery walls, the roots and the stone bank are fixed. The
 * navigable floor of the nest unrolls over the entrance onto the moss.
 * A short visibility pass over a weighted grid path rounds the corners.
 * Paths lead to specific, sensed aims. They carry no information about
 * where the food is, who else is visiting it, or how fresh it is. */
export class Galleries {
  private clay=new Float32Array(n)
  private room=new Float32Array(n)
  private seen=new Int32Array(n)
  private cost=new Float32Array(n)
  private back=new Int32Array(n)
  private open=new Int32Array(2*n)
  private weight=new Float32Array(2*n)
  private serial=0
  private count=0
  private dirty:number[]=[]
  constructor(habitat:Habitat){
    const floor=this.clay
    for(let i=cols;i<n-cols;i++){
      const x=xAt(i),v=vAt(i),d=Math.abs(x-shaft)
      if(i%cols===0||i%cols===cols-1)continue
      if(v<lip){
        if(x> -1.32||x< -2.91||v<.235)continue
        floor[i]=Math.max(0,Math.min(v>1.31?.078-d:1,reach(x,v)))
      }else if(d<.106&&v-lip<.117 || habitat.allows(x,surfaceZ(v),.014,.017)){
        floor[i]=Math.min(.33,Math.max(v-lip,.078-d))
      }
    }
    for(const dir of [-1,1]){
      const row=dir*cols
      for(let i=dir===1?cols+1:n-cols-2;i>cols&&i<n-cols-1;i+=dir){
        floor[i]=Math.min(floor[i],floor[i-dir]+dx,floor[i-row]+dx,
          floor[i-dir-row]+1.414*dx,floor[i+dir-row]+1.414*dx)
      }
    }
    // A hollow between roots can be roomy yet have no entrance wide
    // enough for a forager and her load. Trace the connected ground
    // from the shaft once, retaining a soft margin along its edges.
    const queue=this.open,mark=this.seen,first=cols*Math.round(lip/dx)
    let end=1
    queue[0]=index(entrance.x,entrance.v)
    mark[queue[0]]=3
    for(let i=0;i<end;i++){
      const at=queue[i]
      for(const d of neighbors){
        const j=at+d
        if(j>=first&&!mark[j]&&floor[j]>=.043){
          queue[end++]=j
          mark[j]=3
        }
      }
    }
    let from=0
    for(const rim of [2,1]){
      const to=end
      for(;from<to;from++)for(const d of neighbors){
        const j=queue[from]+d
        if(j>=first&&!mark[j]&&floor[j]){
          queue[end++]=j
          mark[j]=rim
        }
      }
    }
    for(let i=first;i<n;i++)if(mark[i]<3)floor[i]=Math.min(floor[i],dx*mark[i])
    mark.fill(0)
    this.room.set(floor)
  }
  wall(x:number,v:number){
    if(x<=left||x>=left+(cols-1)*dx)return 0
    const q=(x-left)/dx,w=v/dx,i=Math.floor(q),j=Math.floor(w)
    if(j<0||j>=rows-1)return 0
    const a=q-i,b=w-j,k=i+j*cols,g=this.clay
    return (g[k]*(1-a)+g[k+1]*a)*(1-b)+(g[k+cols]*(1-a)+g[k+cols+1]*a)*b
  }
  gap(x:number,v:number){
    if(x<=left||x>=left+(cols-1)*dx)return 0
    return this.room[index(x,v)]||0
  }
  // Strong negative space around the queen's abdomen, stacks of
  // brood, and real fallen fruit. The field contracts as fruit decays.
  exclude(x:number,v:number,r:number){
    const rad=r+.076,k=index(x,v),m=Math.ceil(rad/dx)
    const field=this.room
    for(let row=-m;row<=m;row++){
      const dv=(vAt(k)+row*dx-v)**2
      for(let u=-m;u<=m;u++){
        const i=k+u+row*cols
        if(!field[i])continue
        const d=(xAt(i)-x)**2+dv
        if(d>rad*rad)continue
        if(field[i]===this.clay[i])this.dirty.push(i)
        field[i]=Math.min(field[i],Math.max(0,Math.sqrt(d)-r))
      }
    }
  }
  clear(fruits:Litter[]){
    for(const i of this.dirty)this.room[i]=this.clay[i]
    this.dirty.length=0
    for(const f of fruits)this.exclude(f.x,topV(f.z),f.size*(.416+.084*f.amount))
  }
  clearLine(from:Site,to:Site,margin:number,warning?:Warning){
    if(warning){
      // A frightened ant remembers only the last disturbance she felt.
      // Permit a retreat out of the circle, never a shortcut across it.
      const u=to.x-from.x,w=to.v-from.v
      const t=((warning.x-from.x)*u+(warning.v-from.v)*w)/(u*u+w*w||1)
      if(t>0&&t<1&&(from.x+u*t-warning.x)**2+(from.v+w*t-warning.v)**2<warning.radius**2)return false
    }
    const steps=Math.ceil(span(from,to)/dx),u=(to.x-from.x)/steps,w=(to.v-from.v)/steps
    for(let i=1;i<=steps;i++)if(this.gap(from.x+u*i,from.v+w*i)<margin)return false
    return true
  }
  private offer(cell:number,estimate:number){
    let k=this.count++
    while(k>0) {
      const up=(k-1)>>1
      if(this.weight[up]<=estimate)break
      this.weight[k]=this.weight[up]
      this.open[k]=this.open[up]
      k=up
    }
    this.weight[k]=estimate
    this.open[k]=cell
  }
  private take(){
    const cell=this.open[0],last=--this.count
    const weight=this.weight[last]
    let i=0
    while(i*2+1<last){
      let next=i*2+1
      if(next+1<last&&this.weight[next+1]<this.weight[next])next++
      if(this.weight[next]>=weight)break
      this.weight[i]=this.weight[next]
      this.open[i]=this.open[next]
      i=next
    }
    this.weight[i]=weight
    this.open[i]=this.open[last]
    return cell
  }
  plot(start:Site,target:Site,r:number,path:Site[],warning?:Warning){
    path.length=0
    if(this.clearLine(start,target,r+.005,warning)){
      path.push(target)
      return true
    }
    const here=index(start.x,start.v),end=index(target.x,target.v),marker=++this.serial
    if(end<0||end>=n)return false
    const {seen,cost,back,room}=this
    // A wide detour may be necessary if the known entrance is on
    // the far side of a wet stone or a recently sensed predator.
    const max=start.v>lip+.01&&target.v<lip+.14?8520:Math.min(4800,Math.round(227+span(start,target)*1460))
    let best=here,nearest=Infinity
    seen[here]=marker
    cost[here]=0
    this.count=0
    this.offer(here,0)
    const xEnd=end%cols,zEnd=(end/cols)|0
    const cx=warning?(warning.x-left)/dx-xEnd:0,cz=warning?warning.v/dx-zEnd:0
    const radius=warning?warning.radius/dx:0
    for(let visits=0;this.count&&visits<max;visits++){
      const cell=this.take()
      if(seen[cell]===-marker)continue
      seen[cell]=-marker
      const x=cell%cols-xEnd,z=((cell/cols)|0)-zEnd,dist=x*x+z*z
      if(dist<nearest){nearest=dist;best=cell}
      if(!dist)break
      for(const {d,u,w} of offsets){
        const i=cell+d,gap=room[i]
        if(seen[i]===-marker||gap<r&&gap<=room[cell]||!gap)continue
        const edge=Math.max(0,.067-gap)/.043
        let risk=0
        if(warning){
          const near=(x+u-cx)**2+(z+w-cz)**2
          if(near<radius*radius)risk=Math.min(9,(radius-Math.sqrt(near))*.86)
        }
        const expense=cost[cell]+(u*w?1.414:1)*(1+edge*edge*.73+risk)
        if(seen[i]===marker&&cost[i]<=expense)continue
        cost[i]=expense
        back[i]=cell
        seen[i]=marker
        const a=Math.abs(x+u),b=Math.abs(z+w)
        this.offer(i,expense+(Math.max(a,b)+.414*Math.min(a,b))*1.13)
      }
    }
    if(best===here)return nearest<3
    const markers:Site[]=[]
    for(let cell=best;cell!==here;cell=back[cell]){
      markers.push(cell===end?target:{x:xAt(cell),v:vAt(cell)})
    }
    let from=start,i=markers.length-1
    while(i>=0){
      let next=i
      const pad=Math.min(r+.01,Math.max(r,this.gap(from.x,from.v)-.004))
      for(let t=i-2;t>=Math.max(0,i-73);t-=2){
        if(!this.clearLine(from,markers[t],pad,warning))break
        next=t
      }
      from=markers[next]
      path.push(from)
      i=next-1
    }
    return nearest<5
  }
}

