import * as T from 'three'
import { clamp, floorY, mix, smooth, WATER, X, Z } from '../world/terrain'
import { v3 } from '../world/craft'

export interface View {
  at: T.Vector3
  yaw: number
  pitch: number
  radius: number
  fov: number
  focus?:number
  aperture?:number
}
function copyView(v:View) { return {...v,at:v.at.clone()} }
export function look(at:T.Vector3, radius:number, yaw:number, pitch:number, aperture=1, fov=35):View {
  return {at,radius,yaw,pitch,fov,aperture}
}
export const angleDelta = (a:number,b:number) => Math.atan2(Math.sin(b-a),Math.cos(b-a))
export function direction(yaw:number,pitch:number,out=v3()) {
  const c=Math.cos(pitch)
  return out.set(c*Math.sin(yaw),Math.sin(pitch),c*Math.cos(yaw))
}

function frame(width:number,height:number):View {
  const aspect=width/height
  const fov=360/Math.PI*Math.atan(Math.tan(11*Math.PI/180)*clamp(1.34/aspect,1,3.8))
  const compact=width<=680
  const h=height<=610?clamp(1-(height<410?116:139)/height,.555,.756):
    compact?.72:clamp(1-190/height,.735,.832)
  const w=compact?.967:.902
  const pitch=aspect<.79?.283:.179, yaw=0
  const cy=2.39
  const aim=v3(0,cy,0)
  const up=v3(-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),-Math.cos(yaw)*Math.sin(pitch))
  const right=v3(Math.cos(yaw),0,-Math.sin(yaw))
  const back=direction(yaw,pitch)
  const slope=Math.tan(fov*Math.PI/360)
  let r=0
  for(const x of [-6.25,6.25])for(const y of [-1.05,6.555])for(const z of [-3.13,3.13]){
    const p=v3(x,y,z).sub(aim)
    r=Math.max(r,p.dot(back)+Math.max(Math.abs(p.dot(up))/h,Math.abs(p.dot(right))/aspect/w)/slope)
  }
  aim.y+=r*slope*(height<476?-.036:compact?-.016:.003)
  return {...look(aim,r,yaw,pitch,.2,fov),focus:r-1.42}
}

export class Lens {
  camera=new T.PerspectiveCamera(22,1,.04,160)
  home: View
  current: View
  target: View
  readonly back=v3()
  // Off-axis framing leaves room for the label without moving the eye
  // through the canopy or changing the distance to the focal plane.
  readonly shift=new T.Vector2()
  private readonly offset=new T.Vector2()
  // The requested zoom and the real working distance are independent.
  // Compress the arm among leaves, widening the field to hold image size.
  extension=1
  private plane=1
  private clearanceSlope=0
  isHome=true
  instant=false
  private flight?:{from:View,aim:T.Vector3,span:number,arc:number,time:number}
  get travelling(){return !!this.flight}
  constructor(w:number,h:number){
    this.home=frame(w,h)
    this.camera.aspect=w/h
    this.current=copyView(this.home)
    this.target=copyView(this.home)
    this.tick(0,true)
  }
  resize(w:number,h:number) {
    this.camera.aspect=w/h
    this.home=frame(w,h)
    if(this.isHome) {this.target=copyView(this.home);this.tick(0,true)}
    this.camera.updateProjectionMatrix()
  }
  set(view:View,home=false,snap=false,tour=false){
    this.clearanceSlope=0
    this.target=copyView(view)
    this.isHome=home
    if(snap || this.instant){this.tick(0,true);return}
    const from=copyView(this.current)
    const offset=from.at.distanceTo(view.at)
    const turn=Math.abs(angleDelta(from.yaw,view.yaw))
    const magnification=Math.abs(Math.log(view.radius/from.radius))
    const far=Math.max(view.radius,from.radius)
    // Draw the lens away from the animals before crossing the case.
    // A long traversing shot passes in front of the glass, climbing gently
    // above the bank instead of moving through wood or soil.
    const arc=clamp(offset*.93+turn*.47-.22,0,6.2)*(1-smooth(5,16,far))
    const span=clamp(.65+.09*offset+.13*magnification+.18*turn,.67,1.36)*(tour?1.82:1)
    this.flight={from,aim:view.at.clone(),time:0,span,arc}
  }
  interrupt(){
    if(!this.flight)return
    this.flight=undefined
    this.target=copyView(this.current)
  }
  /** Begin a dolly or pan at the physical eye, including a retracted arm.
   * Restoring the previous distance here would jump back through the leaf
   * that caused the retraction, losing both the subject and focal plane. */
  settle(){
    if(this.extension===1)return
    const p=this.current
    p.focus=this.focus
    p.radius*=this.extension
    p.fov=this.camera.fov
    this.clearanceSlope=Math.tan(p.fov*Math.PI/360)
    this.extension=1
    this.target=copyView(p)
  }
  reset(tour=false) {this.set(this.home,true,false,tour)}
  get focus() {return this.plane}
  set focus(depth:number){this.plane=Math.max(.045,depth)}
  get aperture() {return (this.current.aperture??1)*(.59+.41*this.extension)}
  tick(dt:number,snap=false,follow=false) {
    const t=this.target,p=this.current,c=this.camera
    if(snap)this.flight=undefined
    if(this.flight){
      const path=this.flight
      path.time+=dt
      const u=clamp(path.time/path.span),from=path.from
      const slide=smooth(.08,.92,u)
      const phase=smooth(0,1,u)
      const lift=Math.sin(u*Math.PI)**2
      const pull=lift*path.arc
      path.aim.lerp(t.at,1-Math.exp(-dt*9))
      p.at.lerpVectors(from.at,path.aim,slide)
      p.yaw=from.yaw+angleDelta(from.yaw,t.yaw)*phase
      p.pitch=mix(from.pitch,t.pitch,phase)+Math.min(.168,pull*.066)
      p.radius=from.radius*(t.radius/from.radius)**phase+pull
      p.focus=p.radius+mix((from.focus??from.radius)-from.radius,(t.focus??t.radius)-t.radius,phase)
      p.fov=mix(from.fov,t.fov,phase)
      p.aperture=mix(from.aperture??1,t.aperture??1,phase)*(1-.59*lift)
      if(u>=1)this.flight=undefined
    }else{
      const a=snap?1:1-Math.exp(-dt*(follow?9.5:8))
      p.at.lerp(t.at,a)
      p.yaw+=angleDelta(p.yaw,t.yaw)*a
      p.pitch=mix(p.pitch,t.pitch,a)
      p.focus=mix(p.focus??p.radius,t.focus??t.radius,a)
      p.radius=mix(p.radius,t.radius,a)
      p.fov=mix(p.fov,t.fov,a)
      p.aperture=mix(p.aperture??1,t.aperture??1,a)
    }
    if(snap)this.extension=1
    const r=p.radius*this.extension
    this.focus=r+((p.focus??p.radius)-p.radius)
    c.position.copy(p.at).addScaledVector(direction(p.yaw,p.pitch,this.back),r)
    // Pan down to the burrows from the gallery, never below the floor.
    const eye=c.position
    const wall=Math.max(Math.abs(eye.x)-X,Math.abs(eye.z)-Z)
    const lo=wall<.38?mix(-.84,Math.max(floorY(eye.x,eye.z),WATER)+.138,1-smooth(.015,.38,wall)):-.84
    if(eye.y<lo) {
      if(p.at.y<1.32&&p.at.z>2.42){
        eye.z=Math.max(eye.z,3.09)
        eye.y=Math.max(eye.y,-.79)
      }else eye.y=lo
      this.focus=this.back.subVectors(eye,p.at).length()
      this.back.normalize()
    }
    const halfAngle=Math.tan(p.fov*Math.PI/360)
    c.fov=Math.min(Math.max(74,p.fov),360/Math.PI*Math.atan(halfAngle/this.extension))
    c.near=clamp(.004*r,.009,.1)
    c.lookAt(p.at)
    c.updateProjectionMatrix()
    this.offset.lerp(this.shift,snap?1:1-Math.exp(-dt*5.2))
    if(this.offset.lengthSq()>1e-10){
      c.projectionMatrix.elements[8]-=2*this.offset.x/c.aspect
      c.projectionMatrix.elements[9]-=2*this.offset.y
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    }
    c.updateMatrixWorld()
  }
  orbit(dx:number,dy:number){
    this.isHome=false
    const t=this.target
    if(t.radius<5.4&&t.at.y<1.32&&t.at.z>2.42){
      // The visible burrow is a section in the front pane. Its sides are
      // solid loam, so keep the eye in the open gallery along this face.
      t.yaw=clamp(angleDelta(0,t.yaw)-dx,-1.272,1.272)
    }else t.yaw-=dx
    t.pitch=clamp(t.pitch+dy,Math.max(-.28,Math.asin(clamp((-.79-t.at.y)/t.radius,-1,1))),1.52)
  }
  pan(dx:number,dy:number) {
    this.isHome=false
    const t=this.target, span=2*t.radius*Math.tan(t.fov*Math.PI/360)
    const p=t.at
    p.addScaledVector(v3().setFromMatrixColumn(this.camera.matrixWorld,0),-dx*span)
     .addScaledVector(v3().setFromMatrixColumn(this.camera.matrixWorld,1),dy*span)
    p.clamp(v3(-5.95,.36,-2.8),v3(5.95,6.26,2.88))
    t.focus=t.radius
  }
  zoom(amount:number,anchor?:T.Vector3){
    this.isHome=false
    const t=this.target
    const far=Math.max(31,this.home.radius*1.12)
    const k=Math.exp(amount), slope=Math.tan(t.fov*Math.PI/360)
    let r=clamp(t.radius*k,Math.min(.68,t.radius),far)
    if(anchor&&amount<0){
      // Move the pivot to the plane through the hit without moving the
      // observer, then scale about that hit. This keeps the pointer fixed
      // even during quick trackpad events before the previous dolly ends.
      const back=direction(t.yaw,t.pitch)
      const shift=v3().subVectors(anchor,t.at).dot(back)
      const depth=t.radius-shift
      if(depth<.05)return
      // When the eye is already tucked into a crevice, use the wider
      // lens's remaining optical zoom before moving it any closer.
      const zoom=Math.max(Math.min(slope,Math.tan(35*Math.PI/360)),slope*k)
      r=clamp(depth*k*slope/zoom,Math.min(.68,depth),far)
      t.fov=360/Math.PI*Math.atan(zoom)
      t.at.addScaledVector(back,shift).lerp(anchor,1-r*zoom/(depth*slope))
    }else if(amount>0){
      // Reverse directly along the ray while in macro. Ease back to the
      // middle of the case only as the whole exhibit comes into view.
      const fit=this.home.radius*Math.tan(this.home.fov*Math.PI/360)
      // Unwind any optical zoom in the gap before pulling back into the
      // canopy. During a larger retreat let the field narrow as usual.
      const gap=this.clearanceSlope>slope && t.radius*slope<fit*.225
      const zoom=gap?Math.min(this.clearanceSlope,slope*k):
        Math.max(Math.min(slope,Math.tan(35*Math.PI/360)),slope*Math.exp(-amount*smooth(.12,.48,t.radius*slope/fit)))
      if(!gap)this.clearanceSlope=0
      t.fov=360/Math.PI*Math.atan(zoom)
      r=Math.min(far,r*slope/zoom)
      const from=smooth(.38,1,t.radius*slope/fit),to=smooth(.38,1,r*zoom/fit)
      if(anchor)t.at.lerp(anchor,1-r*zoom/(t.radius*slope))
      t.at.lerp(this.home.at,to>=1?1:(to-from)/(1-from))
      t.at.clamp(v3(-6,-.81,-2.87),v3(6,6.52,3.125))
    }
    t.radius=r
    t.focus=anchor&&amount<0?r:r-1.25*clamp((r-5)/18)
    t.aperture=mix(1,.16,clamp((r-3)/16))
  }
}
