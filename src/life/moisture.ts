import type { Habitat } from '../world/habitat'
import { clamp, floorY, poolEdge, mix, smooth } from '../world/terrain'
import type { Climate } from './cycles'

/** Patches of moss hold on to the last shower. Pool water wicks up at
 * the margin. A patch under a log sees less rain but also dries slowly.
 * Bilinear sampling gives smooth gradients at the scale of a woodlouse. */
export class Moisture {
  readonly width=72
  readonly height=36
  readonly film=new Uint8Array(this.width*this.height)
  private water=new Float32Array(this.film.length)
  private shade=new Float32Array(this.film.length)
  private inlet=new Float32Array(this.film.length)
  private bank=new Float32Array(this.film.length)
  private next=0
  revision=0
  constructor(habitat:Habitat){
    for(let i=0;i<this.water.length;i++){
      const x=(i%this.width+.5)/6-6,z=(Math.floor(i/this.width)+.5)/6-3
      const cover=habitat.canopy(x,z,floorY(x,z)+.036,6.53)
      const shade=this.shade[i]=.74*habitat.shelter(x,z)+.26*cover
      const wick=this.bank[i]=1-smooth(.011,1.14,poolEdge(x,z))
      this.inlet[i]=habitat.throughfall(x,z)
      this.water[i]=clamp(.565+.127*shade+.403*wick)
      this.film[i]=Math.round(this.water[i]*255)
    }
  }
  at(x:number,z:number){
    const u=clamp(x*6+35.5,0,this.width-1.00001)
    const v=clamp(z*6+17.5,0,this.height-1.00001)
    const x0=Math.floor(u),z0=Math.floor(v)
    const a=x0+z0*this.width,b=a+this.width,w=this.water
    return mix(mix(w[a],w[a+1],u-x0),mix(w[b],w[b+1],u-x0),v-z0)
  }
  step(dt:number,{day,rain,humidity}:Climate){
    this.next+=dt
    if(this.next<.25)return
    const elapsed=this.next
    this.next=0
    for(let i=0;i<this.water.length;i++){
      const m=this.water[i],shade=this.shade[i]
      const wick=this.bank[i]
      const exchange=.009+day*(1-shade)*.013+wick*.049
      const base=clamp(.462+.141*shade+.493*wick+.142*(1-day)+.004*(humidity-80))
      const soak=(.011+.191*this.inlet[i])*rain
      const value=clamp(m+elapsed*(exchange*(base-m)+soak*(1-m)))
      this.water[i]=value
      this.film[i]=Math.round(value*255)
    }
    this.revision++
  }
}
