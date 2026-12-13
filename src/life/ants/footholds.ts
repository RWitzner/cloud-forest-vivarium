import { Quaternion, Vector3 } from 'three'
import { smooth } from '../../world/terrain'
import type { BroodPose } from './types'

/** Padded ellipsoids in the local axes of the animal underfoot. Unlike
 * a height map this also supports an egg lying across an inclined floor. */
class Support {
  index=0
  center=new Vector3()
  shape=new Vector3()
  orientation=new Quaternion()
  radius=0
  set(p:BroodPose,x:number,y:number,z:number,w:number,h:number,l:number){
    this.index=p.index
    const s=p.size*(1-smooth(.03,.52,p.lifted))
    this.center.set(x,y,z).multiplyScalar(s).applyQuaternion(p.rotation).add(p.position)
    this.orientation.copy(p.rotation).invert()
    this.radius=Math.max(w,h,l)*s
    this.shape.set(1/(w*s),1/(h*s),1/(l*s))
  }
  top(point:Vector3,up:Vector3,height:number){
    const d=offset.subVectors(point,this.center)
    if(d.lengthSq()>(this.radius+.028)**2)return height
    d.applyQuaternion(this.orientation).multiply(this.shape)
    line.copy(up).applyQuaternion(this.orientation).multiply(this.shape)
    const b=d.dot(line),a=line.lengthSq(),det=b*b-a*(d.lengthSq()-1)
    if(det<=0)return height
    // Round off the steepest part of the silhouette so the foot can
    // bear against the flank instead of popping across its centre.
    const edge=smooth(0,.248,det/a)
    const contact=(-b+Math.sqrt(det))/a
    return height+Math.max(0,contact-height)*edge
  }
}
const offset=new Vector3(),line=new Vector3()

export class Footholds {
  all:Support[]=[]
  count=0
  private add(p:BroodPose,x:number,y:number,z:number,w:number,h:number,l:number){
    const shape=this.all[this.count++]??=new Support()
    shape.set(p,x,y,z,w,h,l)
  }
  fit(poses:BroodPose[]){
    this.count=0
    for(const p of poses){
      if(p.lifted>.49||p.shedAge!==undefined)continue
      if(p.stage==='egg')this.add(p,0,.234,0,.338,.271,.616)
      else if(p.stage==='larva'){
        this.add(p,-.012,.171,-.192,.229,.198,.361)
        this.add(p,-.027,.158,.125,.166,.156,.284)
        this.add(p,0,.221,.374,.122,.104,.154)
      }else{
        this.add(p,0,.166,-.303,.193,.165,.231)
        this.add(p,0,.142,0,.166,.168,.261)
        this.add(p,0,.161,p.soldier?.288:.322,p.soldier?.211:.186,.19,.238)
      }
    }
  }
  nearby(at:Vector3,size:number,items:Support[]){
    items.length=0
    for(let i=0;i<this.count;i++){
      const b=this.all[i]
      if(at.distanceToSquared(b.center)<(.93*size+b.radius)**2)items.push(b)
    }
  }
  local(){
    const items:Support[]=[]
    return {
      fit:(at:Vector3,size:number)=>{this.nearby(at,size,items);return items.length>0},
      top:(point:Vector3,up:Vector3,height:number,except?:number)=>{
        for(const item of items)if(item.index!==except)height=item.top(point,up,height)
        return height
      }
    }
  }
}

