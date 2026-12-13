import type { Woodlouse } from './detritivores'
import type { Dart } from './hunter'
import type { Habitat } from '../world/habitat'
import type { Litter } from './cycles'
import { floorY } from '../world/terrain'

type Body={x:number,z:number,yaw:number,size:number}
// Project the oval footprint onto the separating axis. Rolled animals
// occupy less length but still leave a sphere of armour on the ground.
const width=(b:Body,nx:number,nz:number,wide:number,long:number)=>{
  const dot=Math.sin(b.yaw)*nx+Math.cos(b.yaw)*nz
  return b.size*Math.sqrt(wide*wide+(long*long-wide*wide)*dot*dot)
}
/** Splayed front fingers reach furthest at a diagonal. A continuous
 * outline lets a passing invertebrate slide past a planted foot. */
export function footprint(f:Dart,dx:number,dz:number){
  const d=Math.hypot(dx,dz)||1
  const head=(dx*Math.sin(f.yaw)+dz*Math.cos(f.yaw))/d
  const side=(dx*Math.cos(f.yaw)-dz*Math.sin(f.yaw))/d
  return f.size*(.444+.026*Math.max(0,head)+(.082+.035*head)*(2*side*head)**2)
}
function shift(b:Woodlouse,x:number,z:number,h:Habitat){
  const u=b.x+x,v=b.z+z,r=.35*b.fullSize
  if(h.allows(u,v,r,b.turningRadius)){b.x=u;b.z=v}
  else if(h.allows(u,b.z,r,b.turningRadius))b.x=u
  else if(h.allows(b.x,v,r,b.turningRadius))b.z=v
  b.y=floorY(b.x,b.z)
}
function repel(b:Woodlouse,x:number,z:number,r:number,habitat:Habitat){
  const a=b.x-x,c=b.z-z
  if(a*a+c*c>(r+b.size*.536)**2)return
  const d=Math.sqrt(a*a+c*c)||.00001
  const nx=a/d,nz=c/d
  const room=r+width(b,nx,nz,.262,.481-b.curl*.21)
  if(d<room) {
    const push=Math.min(.019,(room-d)*.91)
    shift(b,nx*push,nz*push,habitat)
  }
}

/** Resolve the remaining contacts after steering. Rigid fruit and the much
 * heavier, planted frogs take precedence over a walking crustacean. */
export function settle(bugs:Woodlouse[],frogs:Dart[],fruit:Litter[],habitat:Habitat){
  for(let i=0;i<bugs.length;i++){
    const a=bugs[i]
    if(a.captive||a.tunnel)continue
    for(let j=0;j<i;j++){
      const b=bugs[j]
      if(b.captive||b.tunnel||a.mother===b||b.mother===a)continue
      const x=a.x-b.x,z=a.z-b.z
      if(x*x+z*z>((a.size+b.size)*.532)**2)continue
      const d=Math.sqrt(x*x+z*z)||.00001
      const nx=x/d,nz=z/d
      const space=width(a,nx,nz,.258,.482-a.curl*.227)+width(b,nx,nz,.258,.482-b.curl*.227)
      if(space<d)continue
      const push=Math.min((space-d)*.903,.0126)
      const portion=(.026+a.speed)/(.052+a.speed+b.speed)
      shift(a,nx*push*portion,nz*push*portion,habitat)
      shift(b,-nx*push*(1-portion),-nz*push*(1-portion),habitat)
    }
    for(const f of fruit)repel(a,f.x,f.z,f.size*(.421+.061*f.amount),habitat)
    for(const f of frogs){
      const size=f.size
      if((f.x-a.x)**2+(f.z-a.z)**2>(.85*size)**2||f.hop>.21&&f.hop<.714)continue
      repel(a,f.x,f.z,footprint(f,a.x-f.x,a.z-f.z)+.009*size,habitat)
    }
  }
}
