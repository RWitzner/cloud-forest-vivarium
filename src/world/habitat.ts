import { clamp, floorY, poolEdge, X, Z } from './terrain'
import { Clearings } from './clearings'

export type Location = {x:number,y:number,z:number}
type Mass = Location & { r:number }

/** Coarse spatial index shared by line of sight, take-off, landing and flight. */
export class Habitat {
  readonly clearings=new Clearings()
  foliage=(x:number,y:number,z:number)=>0
  mossTips=(x:number,z:number)=>0
  canopy=(x:number,z:number,lo:number,hi:number)=>0
  throughfall=(x:number,z:number)=>1
  mycelium=(x:number,z:number)=>1
  graze=(x:number,z:number,dt:number)=>{}
  perches: (Location & {slopeX?:number,slopeZ?:number})[]=[]
  crowns:Mass[]=[]
  figTips:Location[]=[]
  leafTips:(Location & {angle:number})[]=[]
  protected cells=new Map<number,Mass[]>()
  protected index(x:number,z:number) {return Math.floor(x*1.65)+64*Math.floor(z*1.65)}
  obstacle(x:number,y:number,z:number,r:number){
    const body={x,y,z,r}
    for(let i=Math.floor((x-r-.5)*1.65);i<=Math.floor((x+r+.5)*1.65);i++)
      for(let j=Math.floor((z-r-.5)*1.65);j<=Math.floor((z+r+.5)*1.65);j++){
        const key=i+64*j
        let group=this.cells.get(key)
        if(!group) this.cells.set(key,group=[])
        group.push(body)
      }
  }
  intersects(x:number,y:number,z:number,r:number){
    const group=this.cells.get(this.index(x,z))
    if(group) for(const b of group) {
      if((x-b.x)**2+(z-b.z)**2+(y-b.y)**2 < (r+b.r)**2)return true
    }
    return false
  }
  blocked=(x:number,y:number,z:number) =>
    this.intersects(x,y,z,.135) || (x>1.3 && z<-.44 && y<3.93 && x<5.4) || this.foliage(x,y,z)>.01

  // Bank, roots, side walls and the foot of the falls. The damp margin can
  // be approached, but the tiny forest-floor animals cannot cross open water.
  allows(x:number,z:number,r:number,extent=r) {
    if(Math.abs(x)>X-r-.057 || z>Z-r-.044 || z< -1.58+r || (x>1.12-r&&z<-.06+r))return false
    if(this.clearings.gap(x,z,extent>.235)<extent)return false
    if(poolEdge(x,z)<r*.7+.053)return false
    return !this.intersects(x,floorY(x,z)+r*.55,z,r)
  }
  canSee(a:Location,b:Location,lift=0){
    const n=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)*7)
    for(let i=1;i<n;i++) {
      const t=i/n,x=a.x+(b.x-a.x)*t, z=a.z+(b.z-a.z)*t
      const y=a.y+(b.y+lift-a.y)*t
      if(y<floorY(x,z)-.014 || this.intersects(x,y,z,.006))return false
    }
    return true
  }
  shelter(x:number,z:number){
    let proximity=clamp((-z+1)*.39)+.32*clamp((-x-3.1)*.6)
    const group=this.cells.get(this.index(x,z))
    if(group){
      const y=floorY(x,z)+.14
      for(const b of group) {
        const d=(x-b.x)**2+(z-b.z)**2
        if(b.y<y-.3 || b.y>y+1.6)continue
        proximity=Math.max(proximity,1-clamp((d-b.r*b.r)*1.57)*.9)
      }
    }
    return clamp(proximity)
  }
}
