import type { Group, Quaternion, Vector3 } from 'three'
import { X, Z } from '../../world/terrain'
import type { FrogPose } from '../frog'
import type { Habitat } from '../../world/habitat'
import { clamp, ease, mix } from './skin'

export interface Contact {
  angle: number
  lift: number
  stride: number
}

/** Leave space for the foot, not just the centre of the animal. Near a
 * pane the ankle tucks forward and the knee bends instead of letting the
 * toes pass through the glass. Both positions move as one articulated foot. */
export function wallContact(root: Group, crowns:Habitat['crowns']=[]) {
  const e=root.matrix.elements
  let dx=0, dz=0
  function include(x:number,y:number,z:number,r:number) {
    const wx=e[12]+x*e[0]+y*e[4]+z*e[8], wz=e[14]+x*e[2]+y*e[6]+z*e[10]
    // Flexible fronds can yield. The solid crown cannot. Shorten a
    // reaching step toward the body when the ankle or pads would plant
    // on a crown. Use the same offset for the two ends of the foot.
    const wy=e[13]+x*e[1]+y*e[5]+z*e[9]
    for(const c of crowns){
      const vx=wx+dx-c.x,vz=wz+dz-c.z
      const reach=c.r+r*root.scale.x
      if(vx*vx+vz*vz>5*reach*reach||wy>c.y+.37)continue
      const length=Math.max(.001,Math.hypot(e[12]-c.x,e[14]-c.z))
      const ax=(e[12]-c.x)/length,az=(e[14]-c.z)/length
      const cross=Math.abs(vx*az-vz*ax),along=vx*ax+vz*az
      const limit=reach-.418*cross*cross/reach
      const load=ease(.37,.131,wy-c.y)*ease(1.63,.93,cross/reach)*ease(-2.01,-.31,along/reach)
      const pull=clamp(limit-along,0,.186)*load
      dx+=ax*pull
      dz+=az*pull
    }
    const rx=X-r*root.scale.x-Math.abs(e[4])*.069
    const rz=Z-r*root.scale.x-Math.abs(e[6])*.069
    dx+=clamp(wx+dx,-rx,rx)-(wx+dx)
    dz+=clamp(wz+dz,-rz,rz)-(wz+dz)
  }
  return (ankle: Vector3,wrist: Vector3,side: number,angle: number,lift:number) => {
    dx=dz=0
    include(ankle.x,.051-.12*lift,ankle.z,.063)
    include(wrist.x+side*(.018+.122*Math.sin(angle)),.012-.146*lift,wrist.z+.127*Math.cos(angle),.139)
    if (dx||dz) {
      const det=e[0]*e[10]-e[8]*e[2]
      const x=(dx*e[10]-dz*e[8])/det, z=(dz*e[0]-dx*e[2])/det
      ankle.x+=x
      ankle.z+=z
      wrist.x+=x
      wrist.z+=z
    }
  }
}

/** While the body pivots, locked feet counter-rotate by precisely the change
 * in heading. Release one diagonal only when a joint is running out of reach.
 * This is a visual constraint, with no influence on the animal's decisions. */
export function supports(variant: number) {
  const feet: Contact[] = [
    {angle:0,lift:0,stride:0},
    {angle:0,lift:0,stride:0},
  ]
  let lastTime = NaN, lastYaw = 0, lastHop = 0
  let next = variant & 1, moving = -1, age = 0, duration = 0
  let anchor = 0, goal = 0, from = 0, to = 0
  const launch = feet.map(f => ({...f}))
  function reset(distance: number) {
    moving = -1
    for (const f of feet) {
      f.angle = f.lift = 0
      f.stride = distance
    }
  }

  return (pose: FrogPose, q: Quaternion) => {
    const yaw = Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y))
    const turn = Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw))
    const dt = pose.time-lastTime, previousHop = lastHop
    lastTime=pose.time
    lastYaw=yaw
    lastHop=pose.hop
    if (!Number.isFinite(dt) || dt<0 || dt>.26 || Math.abs(turn)>.54) {
      reset(pose.step)
    } else if (pose.hop>=.163) {
      // The next footprint is chosen while the hind legs unfold.
      const k=ease(.163,.342,pose.hop)
      for (let i=0;i<feet.length;++i) {
        const f=feet[i], a=launch[i]
        if (previousHop<.163) Object.assign(a,f)
        f.angle = a.angle*(1-k)
        f.lift = a.lift*(1-k)
        f.stride = mix(a.stride,pose.step+(pose.travel??0),k)
      }
      moving=-1
    } else if (previousHop>0 && !pose.hop) {
      reset(pose.step)
    } else if (dt>0) {
      // Resolve short contact phases even when two turns share a video frame.
      const count = Math.max(1,Math.ceil(dt*120-1e-7))
      const speed = turn/dt, step = dt/count, delta = turn/count
      for(let j=0;j<count;++j) {
        if (moving<0 && !pose.hop && pose.strike<.04) {
          const a = Math.abs(feet[next].angle)
          const b = Math.abs(feet[1-next].angle)
          const threshold = Math.abs(speed)>.48 ? .059 : .119
          if (Math.max(a,b)>threshold) {
            moving = b>a+.007 ? 1-next : next
            anchor = feet[moving].angle
            from = feet[moving].stride
            to = pose.step
            duration = mix(.135,.064,ease(.28,3.3,Math.abs(speed)))
            goal = clamp(speed*(duration+.044),-.368,.368)
            age = 0
          }
        }
        feet[0].angle-=delta
        feet[1].angle-=delta
        if (moving>=0) {
          // Both ends of the step are anchored to the ground. Near landing,
          // commit to the target instead of dragging the toes with the turn.
          age+=step
          const progress = clamp(age/duration)
          anchor -= delta
          goal -= delta
          const predicted = clamp(speed*(duration-age+.044),-.368,.368)
          goal = mix(goal,predicted,clamp(step*68)*ease(.76,.19,progress))
          const swing = feet[moving]
          const f = ease(0,1,progress)
          swing.angle = mix(anchor,goal,f)
          swing.lift = 4*progress*(1-progress)
          swing.stride = mix(from,to,f)
          if (progress>=1) {
            next=1-moving
            moving=-1
          }
        }
      }
    }
    return feet
  }
}
