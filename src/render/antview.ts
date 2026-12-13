import type { Vector3 } from 'three'
import { Ant, Young } from '../life/ants/animals'
import { v3 } from '../world/craft'
import { clamp, mix, smooth } from '../world/terrain'
import { lip } from '../world/strata/nest'
import { direction, look, type View } from './camera'

type Subject=Ant|Young
export function onFloor(a:Subject){return a instanceof Ant?smooth(lip-.159,lip+.126,a.v):0}

export function antAngle(a:Subject) {
  const high=onFloor(a)
  if(a instanceof Young)return {yaw:-.258,pitch:-.112}
  if(a.caste==='queen')return {yaw:.397,pitch:-.171}
  const angle=a.caste==='soldier'?-.164:.172
  const side=Math.sin(a.yaw)>0?.422:-.422
  return {yaw:mix(angle,side,high),pitch:mix(-.058,.649,high)}
}

export function antAim(a:Subject){
  const pos=a.center.clone()
  if(a instanceof Young){
    if(a.carrier)pos.lerp(a.carrier.eyes,.23)
  }else if(a.caste==='queen'){
    pos.lerp(a.eyes,.114)
    pos.y-=.036
  }else{
    pos.lerp(a.eyes,a.load||a.work>.04?.356:.195)
  }
  return pos
}

/** Move the virtual entrance pupil as well as the focal length. Even
 * when examining the translucence of a single egg, the eye stays on
 * the open side of the glass, in front of the projecting soil margins. */
export function antPhoto(a:Subject,p:Vector3,yaw:number,pitch:number,aspect:number,
  zoom:number,tour:boolean,clock:number,previous:View,dt:number){
  const high=onFloor(a)
  const queen=a instanceof Ant&&a.caste==='queen'
  const young=a instanceof Young
  const soldier=a instanceof Ant&&a.caste==='soldier'
  let span=queen?.36:young?Math.max(.077,a.size*1.824):a.size*(soldier?1.872:2.33)
  if(young&&a.carrier)span=Math.max(span,.157)
  if(!young&&!queen){
    span+=.047*high+.029*a.alarm
    if(a.task==='probe')span+=.093
  }
  if(tour)span*=1.162+.036*Math.cos(clock*.53)
  span*=Math.max(1,1.293/aspect)*zoom
  const aim=direction(yaw,pitch)
  const eye=young?a.jaw:a.eyes
  const d=eye.distanceToSquared(p)<a.size*a.size?v3().subVectors(eye,p).dot(aim):0
  const depth=young&&a.stage==='egg'?0:clamp(d*.78,-a.size*.043,a.size*.231)
  const near=young?.531:queen?.668:soldier?.53:.479
  let r=Math.max(span*.984,mix(near,.347,high))
  const fov=360/Math.PI*Math.atan(span/(r*2))
  const a0=(young?2.16:queen?.967:soldier?1.27:1.55)
  const iris=mix(a0,.74,high)
  const v=look(p,r,yaw,pitch,iris,fov)
  if(dt>0){
    const t=1-Math.exp(-dt*5.42)
    v.radius=r=mix(previous.radius,r,t)
    v.fov=mix(previous.fov,fov,t)
    v.aperture=mix(previous.aperture??iris,iris,t)
  }
  v.focus=r-depth
  return v
}

