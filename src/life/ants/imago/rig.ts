import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { clamp, mix, random, smooth } from '../../../world/terrain'
import type { AntPose } from '../types'
import {
  abdomen, antLengths, article, boneCount, head, jaw, legIndex, mouthRoot, nectar,
  palp, type Plan, plans, scape, TAU, thorax, v3, waist,
} from './anatomy'
import { bladePath, coxaLength, footLength } from './appendages'
import { antennaRoot } from './exoskeleton'

const {abs, atan2, cos, exp, max, min, sin, sqrt} = Math

// Mid-article tangents to a gentle arc. Project the polyline onto its
// own chord once, so each joint can rotate freely without stretching the
// shorter segments next to the pedicel as the tip reaches an object.
function arcOfClub() {
  let along=0,u=0,v=0
  const steps=antLengths.map(len=>{
    const theta=1.106*(.5-along-.5*len)
    const a=cos(theta)*len,b=sin(theta)*len
    along+=len
    u+=a;v+=b
    return {a,b}
  })
  const chord=Math.hypot(u,v)
  let x=0,y=0
  const sweep=steps.map(({a,b})=>{
    const dx=(a*u+b*v)/chord,dy=(b*u-a*v)/chord
    x+=dx;y+=dy
    return {u:dx,v:dy,x,y}
  })
  return {chord,steps:sweep}
}
const club=arcOfClub()
const kneeSweep=[.476,-.476,.971,-.971,1.44,-1.44].map(a=>[cos(a),sin(a)])

export function individual(seed:number,index:number) {
  const rand=random(seed^Math.imul(index+1,0xc1b56ae7))
  return {
    tint:rand(), seed:rand()*TAU, tempo:.919+.182*rand(), pace:.943+.114*rand(),
    phase:rand(), activity:0, advance:0, across:0, step:0, spin:0, clock:0, lastTime:-Infinity, lastDistance:0,
    rotation:new Quaternion(), location:v3(),
    feet:Array.from({length:6},()=>({anchor:v3(),direction:v3(),stance:false,
      ankle:v3(),metatarsus:v3(),claw:v3()})),
    scout:[v3(),v3()],
  }
}
type Individual=ReturnType<typeof individual>

/** Reuse the solver for each member of the colony. Only actual contacts,
 * individual variation and the inertia of the sensory tips persist per ant. */
export function armature() {
  const frame=new Matrix4(), inverse=new Matrix4(), temp=new Matrix4()
  const euler=new Euler(0,0,0,'YXZ'), turn=new Quaternion()
  const scale=v3(),focus=v3(),q=v3(),direction=v3()
  const joints=Array.from({length:boneCount},()=>new Matrix4())
  const collar=joints[thorax], neck=joints[head], stem=joints[waist], tail=joints[abdomen]
  const x=v3(),y=v3(),z=v3(),up=v3(0,1,0),front=v3(0,0,1)
  const pole=v3(),axis=v3(),normal=v3(),contact=v3(),outward=v3()
  const socket=v3(),elbow=v3(),tip=v3(),linkA=v3(),linkB=v3(),clubBase=v3()
  const hip=v3(),trochanter=v3(),knee=v3(),ankle=v3(),instep=v3(),toe=v3()
  const skull=new Matrix4(),ta=v3(),ka=v3(),aa=v3(),segment=v3()

  function link(id:number,from:Vector3,to:Vector3,length:number) {
    z.subVectors(to,from)
    const d=max(1e-6,z.length())
    z.multiplyScalar(1/d)
    x.crossVectors(abs(z.y)<.998?up:front,z).normalize()
    y.crossVectors(z,x)
    joints[id].makeBasis(x,y,z.multiplyScalar(d/length)).setPosition(from)
  }

  function elbowAt(out:Vector3, base:Vector3, end:Vector3, a:number, b:number) {
    axis.subVectors(end,base)
    const d=max(.001,axis.length())
    axis.multiplyScalar(1/d)
    const h=(d*d+a*a-b*b)/(2*d)
    const arc=sqrt(max(.000018,a*a-h*h))
    normal.copy(pole).addScaledVector(axis,-pole.dot(axis)).normalize()
    out.copy(base).addScaledVector(axis,h).addScaledVector(normal,arc)
  }

  function hinge(out:Matrix4, pivotY:number, pivotZ:number, pitch:number, yaw:number, roll:number) {
    out.makeRotationFromEuler(euler.set(pitch,yaw,roll))
      .setPosition(0,pivotY,pivotZ).multiply(temp.makeTranslation(0,-pivotY,-pivotZ))
  }

  function articulate(p:AntPose, plan:Plan, s:Individual, aim:boolean) {
    const [base,,w,h,eyeY]=plan.skull
    const [rear,,, ,mid]=plan.thorax
    const [tipZ,rootZ,,gHeight,gY]=plan.gaster
    const wave=TAU*s.phase
    const load=p.carrying, forage=p.work*(1-.59*load)
    const recoil=smooth(.008,.634,p.caught??0)+.612*(p.fold??0)
    const gait=s.activity*(1-recoil), t=s.clock, b=s.seed
    const age=p.age??42
    const curled=1-smooth(.291,1.396,age)
    const rising=sin(TAU*.5*curled)
    const touch=aim?(p.touch??0):0
    const stretch=touch*clamp((focus.y-.122)*.341,-.012,.063)
    const nose=max(p.ground(0,.383),p.ground(0,.496)-.05)
    const back=max(p.ground(0,-.332),p.ground(0,-.495)-.047)
    const incline=atan2(nose-back,.716)
    // At an abrupt ridge the two halves can be above the support frame
    // simultaneously. The legs raise the collar; the neck and waist flex
    // independently to keep both ends in contact with the same relief.
    const brace=max(0,nose-.044)+max(0,back-.045)
    const lift=.006*gait*(.481-.77*cos(2*wave))-.014*forage-.006*load
      +.226*brace-.065*curled+.008*rising*sin(age*12.23+b)+.705*stretch
    const roll=.036*gait*cos(wave-.22)+.014*clamp(p.turn,-2,2)+.18*curled*sin(b+age*7.9)
    hinge(collar,mid,.055,clamp(-incline*.661,-.198,.214)+.013*sin(wave*2)*gait-1.11*stretch,
      .025*gait*sin(wave-.44),roll)
    collar.elements[12]+=.009*cos(wave)*gait
    collar.elements[13]+=lift
    const nod=.242*forage*(.928+.19*sin(9.7*t+b)+.083*sin(16.6*t))
    const turnTo=aim?clamp(atan2(focus.x,max(.08,focus.z-base)),-.471,.471):0
    const seek=aim?clamp(atan2(eyeY-focus.y,max(.15,focus.z-base)),-.23,.56):0
    const attention=(1-.81*load)*(.42+.37*p.work+.13*p.alarm)
    const yaw=turnTo*mix(attention,1,touch) + (.057*sin(t*3.1+b)+.022*sin(t*6.9))*(1-load)*(1-.861*touch)
      +.032*clamp(p.turn,-3,3)
    let pitch=clamp(nod+(seek*.221-.027)*attention+.028*sin(3.35*t+b)-.096*load-.064*p.alarm+.106*recoil,
      -.179,plan.major?.186:.299)
    const tilt=.027*sin(t*2.7+.47*b)+roll*.59
    // Both grasp points come from the actual curved blades. Work them out
    // before tipping the head up, so carried eggs follow the final pose.
    contact.setScalar(0)
    for(let i=0;i<2;++i){
      const sign=i===0?-1:1, phase=b+3.173*i
      const lick=plan.major?0:touch*smooth(.031,.091,focus.y)
      const part=(1-load)*(.119+.229*p.alarm+.138*p.work*(1-.59*lick)*(1+sin(t*16.35+phase*.22)))
        +.132*load+.024*sin(t*8.371+phase)
      const open=mix(part,.398+.009*sin(t*5.13+phase),p.eggGrip??0)
      const blade=joints[jaw+i].makeRotationY(sign*open).setPosition(mouthRoot(plan,sign,q))
      contact.addScaledVector(bladePath(plan,sign,.98,q).applyMatrix4(blade),.5)
    }
    // At a food exchange solve the pitch to reach the partner's labrum.
    // In the inclined collar frame height is A cos(pitch) + B sin(pitch)
    // plus the height of the pivot, even when the head has turned.
    if(touch>0){
      const m=collar.elements
      const y0=mid+.007,z0=base+.011
      const x=contact.x*cos(tilt)-(contact.y-y0)*sin(tilt)
      const y=contact.x*sin(tilt)+(contact.y-y0)*cos(tilt),z=contact.z-z0
      const forward=m[1]*sin(yaw)+m[9]*cos(yaw)
      const a=y*m[5]+z*forward,b=y*forward-z*m[5]
      const h0=m[13]+m[5]*y0+m[9]*z0+x*(m[1]*cos(yaw)-m[9]*sin(yaw))
      const aimY=clamp(focus.y+.002,max(-.087,p.ground(focus.x,focus.z)+.011),.325)
      const target=atan2(a,-b)-Math.asin(clamp((aimY-h0)/Math.hypot(a,b),-.914,.914))
      pitch=mix(pitch,clamp(target,-.449,plan.major?.256:.398+.129*smooth(.049,-.062,aimY)),touch)
    }
    hinge(neck,mid+.007,base+.011,pitch,yaw,tilt)
    neck.premultiply(collar)
    p.mouth.copy(contact).applyMatrix4(neck)
    const rest=p.foothold??p.ground
    const caught=p.attending
    let gap=rest(p.mouth.x,p.mouth.z,caught)+.018+.046*load-p.mouth.y
    for(const side of [-1,1]){
      q.set(side*w*.39,eyeY-h*.879,base+(plan.skull[1]-base)*.669).applyMatrix4(neck)
      gap=max(gap,rest(q.x,q.z,caught)+.014-q.y)
      if(!p.foothold)continue
      // Allow the nurse to raise her head over the next egg while
      // bringing just the blades down against the one she has chosen.
      q.set(side*w*.76,eyeY-h*.638,base+(plan.skull[1]-base)*.529).applyMatrix4(neck)
      gap=max(gap,rest(q.x,q.z)+.012-q.y)
      q.set(side*w*.579,eyeY-h*.663,base+(plan.skull[1]-base)*.835).applyMatrix4(neck)
      gap=max(gap,rest(q.x,q.z,caught)+.013-q.y)
      q.set(side*w*.528,eyeY-h*.54,plan.skull[1]+.016).applyMatrix4(neck)
      const floor=rest(q.x,q.z,caught)
      const rim=caught===undefined?floor:mix(rest(q.x,q.z),floor,smooth(0,.82,touch))
      gap=max(gap,rim+.019-q.y)
    }
    if(gap>0){
      hinge(neck,mid+.007,base+.011,pitch-min(.437,.91*gap/(.489-base)),yaw,tilt)
      neck.premultiply(collar)
      p.mouth.copy(contact).applyMatrix4(neck)
      const rise=clamp(p.ground(p.mouth.x,p.mouth.z)+.018+.046*load-p.mouth.y,0,.03)
      neck.elements[13]+=rise
      p.mouth.y+=rise
    }
    joints[jaw].premultiply(neck)
    joints[jaw+1].premultiply(neck)
    if(plan.queen){
      const transfer=aim?smooth(.61,.93,p.work)*smooth(.071,.018,p.mouth.distanceTo(focus)):0
      q.set(0,eyeY-.042,.434).applyMatrix4(neck)
      if(transfer>0){
        const flow=.5+.5*sin(8.81*t+.716*sin(3.47*t+b))
        const swallow=.42+.543*flow
        tip.copy(p.mouth).lerp(focus,.567).lerp(q,1-transfer)
        link(nectar,q,tip,.084)
        joints[nectar].scale(scale.set(transfer*swallow,transfer*(.77+.225*flow),1))
      }else joints[nectar].makeScale(.0001,.0001,.0001).setPosition(q)
    }
    p.face.set(0,eyeY+.656*h,mix(base,plan.skull[1],.599)).applyMatrix4(neck).applyMatrix4(frame)
    p.mouth.applyMatrix4(frame)

    const pressure=.5+.36*sin(t*4.665+b)+.134*sin(t*7.323-.46*b)
    const pump=.027*(pressure-.5)+.047*p.crop
    const sheath=smooth(1.082,.503,age)
    const lay=smooth(.023,.445,p.laying)*smooth(.996,.694,p.laying)
    hinge(stem,mid-.01,rear+.014,-.021*pressure-.057*lay,
      -.038*sin(wave+.68)*gait-.014*clamp(p.turn,-2,2),-roll*.59)
    stem.premultiply(collar)
    const bend=-.017*pressure-.028*p.crop-.156*lay+.019*gait*sin(2*wave+.62)-.224*recoil
    const sway=.017*sin(b+2.01*t)-.059*sin(wave-.29)*gait-.021*clamp(p.turn,-2,2)
    const flutter=.016*sin(t*2.15+b)
    const belly=mix(tipZ,rootZ,.514)
    const lower=gY-.925*gHeight
    const endY=gY-.369*gHeight
    tail.makeRotationFromEuler(euler.set(bend,sway,flutter))
      .scale(scale.set(1+.82*pump-.181*sheath,1+pump-.297*sheath,1+.012*p.crop-.075*sheath))
      .setPosition(0,gY,rootZ).multiply(temp.makeTranslation(0,-gY,-rootZ)).premultiply(stem)
    q.set(0,lower,belly).applyMatrix4(tail)
    p.tip.set(0,endY,tipZ).applyMatrix4(tail)
    const hill=p.ground(q.x,q.z)+.009-q.y
    const ridge=p.ground(p.tip.x,p.tip.z)+.013-p.tip.y
    if(max(hill,ridge)>0){
      const rock=clamp(max(hill/(rootZ-belly),ridge/(rootZ-tipZ)),0,.61)
      tail.makeRotationFromEuler(euler.set(bend+rock,sway,flutter)).scale(scale)
        .setPosition(0,gY,rootZ).multiply(temp.makeTranslation(0,-gY,-rootZ)).premultiply(stem)
      q.set(0,lower,belly).applyMatrix4(tail)
      p.tip.set(0,endY,tipZ).applyMatrix4(tail)
      const support=clamp(max(p.ground(q.x,q.z)+.009-q.y,p.ground(p.tip.x,p.tip.z)+.013-p.tip.y),0,.058)
      tail.elements[13]+=support
      stem.elements[13]+=support*.47
      p.tip.y+=support
    }
    p.tip.applyMatrix4(frame)
  }

  function feel(p:AntPose, plan:Plan, s:Individual, side:number, aim:boolean,dt:number, reset:boolean) {
    const sign=side===0?-1:1, b=s.seed+3.173*side
    const t=s.clock
    const stir=t*(1.093+side*.083)+b
    const phase=stir*5.176+.85*sin(2.954*stir)+.51*sin(1.717*stir)
    const fan=sin(phase)*.64+.238*sin(2.785*stir)+.127*sin(8.47*stir)
    const dip=clamp(.42+.357*sin(phase+.437)+.229*cos(phase*1.728+b))
    const load=p.carrying
    const working=p.work
    const casting=plan.queen?.841:1
    const surface=p.foothold??p.ground
    const point=s.scout[side]
    mouthRoot(plan,sign,q)
    q.set(sign*.026,q.y-.019,q.z-.007)
    joints[palp+side].makeRotationFromEuler(euler.set(.181+.148*sin(stir*9.316),
      sign*(.263+.262*sin(11.234*stir)),0)).setPosition(q).premultiply(neck)
    antennaRoot(plan,sign,socket).applyMatrix4(neck)
    const span=casting*(.231+.175*fan+.051*p.alarm+.045*load)
    const reach=casting*(.728-.047*fan-.028*dip+.063*p.alarm)+.086*(1-casting)
    const skim=.017+(.245-.09*working)*dip+.154*p.alarm+.041*load
    tip.set(sign*span,skim,reach)
    if(aim && focus.z>socket.z-.171) {
      const touch=clamp(.39+.489*working-.293*load+.24*sin(stir*2.612))
      const x0=focus.x+sign*(.029+.057*fan+.088*load)
      const z0=focus.z+sin(phase)*.048
      tip.x=mix(tip.x,x0,touch)
      tip.y=mix(tip.y,focus.y+.027+.058*dip,touch)
      tip.z=mix(tip.z,z0,touch)
    }
    tip.x=sign*clamp(sign*tip.x,.011+.086*load,.491)
    tip.z=max(socket.z+.044,tip.z)
    tip.y=max(surface(tip.x,tip.z)+.016,tip.y)
    if(reset)point.copy(tip)
    else point.lerp(tip,1-exp(-dt*(17+7*p.alarm+5*working)))
    // The scape swings about the torulus. The elbow opens out and the
    // segmented flagellum bows gently as the apical club meets a surface.
    const age=p.age??42
    const free=smooth(.26+side*.096,.851+side*.117,age)
    tip.copy(point)
    if(p.caught||p.fold){
      const fold=smooth(.04+.087*side,.832,p.caught||p.fold!)
      tip.lerp(q.set(sign*(.276+.046*fan),.043+.057*dip,.357+.041*side),fold)
    }
    if(free<1){
      // Initially the tips are laid aft alongside the body. They peel
      // sideways around the cheeks before the first probing stroke.
      const arc=sin(Math.PI*free)
      tip.lerp(q.set(sign*(plan.major?.163:.141),.109,plan.major?-.061:-.018),1-free)
      tip.x+=sign*.282*arc
      tip.y+=.132*arc
    }
    axis.subVectors(tip,socket)
    const d=plan.funiculus*club.chord
    axis.setLength(clamp(axis.length(),.119,plan.scape+d-.007))
    tip.copy(socket).add(axis)
    tip.y=max(tip.y,surface(tip.x,tip.z)+.016)
    pole.set(sign,.464+.211*sin(stir*3.437)+.126*p.alarm+.375*(1-free),.142+.122*fan)
    elbowAt(elbow,socket,tip,plan.scape,d)
    // The scape cannot swing into the frons, even if a sharp turn takes
    // the target behind the socket. The club yields as contact is lost.
    outward.set(.316*sign,.648,.75).transformDirection(neck)
    q.subVectors(elbow,socket)
    const incidence=outward.dot(q)
    if(incidence<.277*plan.scape) {
      q.addScaledVector(outward,.334*plan.scape-incidence).setLength(plan.scape)
      elbow.copy(socket).add(q)
    }
    if(age<.46){
      const start=smooth(.092+.053*side,.407+.053*side,age)
      elbow.lerp(q.set(sign*(plan.major?.159:.128),.162,plan.major?.168:.207),1-start)
    }
    if(elbow.y<.304&&free===1){
      const h=surface(elbow.x,elbow.z)+.018
      if(h>elbow.y){
        const height=min(h-socket.y,plan.scape*.981)
        q.subVectors(elbow,socket).setY(0).setLength(sqrt(plan.scape**2-height**2))
        elbow.copy(socket).add(q).y+=height
      }
    }
    link(scape+side,socket,elbow,plan.scape)
    axis.subVectors(tip,elbow).normalize()
    normal.set(sign*(.551+.319*sin(2.12*stir)),1,.323+.143*sin(3.21*stir))
    normal.addScaledVector(axis,-normal.dot(axis)).normalize()
    // A raised lip may lie between elbow and target. Rotate the whole
    // club above the obstruction while retaining all eleven link lengths.
    if(free===1&&min(elbow.y,tip.y)<.305){
      for(let j=0;j<3;j++){
        let rise=0
        for(const check of club.steps) {
          const offset=check.x*plan.funiculus
          q.copy(elbow).addScaledVector(axis,offset).addScaledVector(normal,check.y*plan.funiculus)
          if(q.y<.305)rise=max(rise,(surface(q.x,q.z)+.016-q.y)/offset)
        }
        if(rise<=0)break
        const height=min(.989,axis.y+rise+.011)
        axis.setY(0).setLength(sqrt(1-height*height)).y=height
        normal.addScaledVector(axis,-normal.dot(axis)).normalize()
      }
    }
    linkA.copy(elbow)
    for(let k=0;k<11;k++) {
      const {u,v}=club.steps[k]
      linkB.copy(linkA).addScaledVector(axis,u*plan.funiculus).addScaledVector(normal,v*plan.funiculus)
      link(article(side,k),linkA,linkB,antLengths[k]*plan.funiculus)
      if(k===7)clubBase.copy(linkB)
      linkA.copy(linkB)
    }
    if(p.cast){
      const r=plan.major?.0114:plan.queen?.0084:.0094
      p.cast(socket,elbow,r)
      p.cast(elbow,clubBase,r*.74)
      p.cast(clubBase,linkB,r*1.23)
    }
  }

  /** Follow the slope back from the claw. Intersect the sampled tangent
   * with the circle swept by a rigid tarsomere, then check any steep step
   * at the shortened reach, where a near-vertical leaf edge may intervene. */
  function tarsus(ground:AntPose['ground'],base:Vector3,end:Vector3,length:number,clear:number,raise:number) {
    const r=sqrt(length*length-raise*raise)
    end.copy(base).addScaledVector(direction,-r)
    const slope=(ground(end.x,end.z)+clear-base.y)/r
    const k=1+slope*slope
    const run=(sqrt(k*length*length-raise*raise)-slope*raise)/k
    end.copy(base).addScaledVector(direction,-run)
    end.y+=raise+slope*run
    if(abs(slope)>.177||raise>.016) {
      const pad=raise>.016?.016:.005
      for(let i=0;i<3;i++) {
        const top=ground(end.x,end.z)+pad
        if(end.y>=top-.0002)return true
        const height=min(length,max(.31*length,top-base.y+.002))
        end.copy(base).addScaledVector(direction,-sqrt(length*length-height*height)).y+=height
      }
      return end.y>=ground(end.x,end.z)+pad-.0002
    }
    return true
  }

  // Minimum separation along the whole femur or tibia, in a frame
  // that turns with the head and scales its cheeks to a unit sphere.
  function clearance(p:Vector3,b:Vector3) {
    segment.subVectors(b,p)
    const f=clamp(-segment.dot(p)/max(.000001,segment.lengthSq()))
    return segment.multiplyScalar(f).add(p).lengthSq()
  }

  function passage(ground:AntPose['ground'],pair:number,k:Vector3){
    const height=k.y<.303?k.y-ground(k.x,k.z):.03
    if(pair>0)return height
    ka.copy(k).applyMatrix4(skull)
    const gap=min(clearance(ta,ka),clearance(ka,aa))-1
    return min(height,.019+.048*gap)
  }

  function support(ground:AntPose['ground'],plan:Plan,pair:number,sign:number,free:number,arc:number,lift:number) {
    const [,,,a,b,len]=plan.legs[pair]
    const meta=len*(1-footLength),reach=toe.distanceTo(trochanter)
    if(reach>len+(a+b)*.744&&free===1){
      q.subVectors(toe,trochanter).setY(0).normalize()
      direction.lerp(q,smooth(.744,1,(reach-len)/(a+b))).normalize()
    }
    // Pivot the tarsus about the fixed claw on tight turns. In particular
    // the front knee must pass outside the deep cheeks of the majors.
    if(pair===0&&free>=.72){
      const flank=plan.major?.181:.145
      const dx=clamp(min(direction.x*sign,(toe.x*sign-flank)/len),-.932,.914)
      direction.lerp(q.set(dx*sign,0,sqrt(1-dx*dx)),smooth(.72,.94,free)).normalize()
    }
    const footClear=tarsus(ground,toe,instep,len*footLength,.0058+lift,.0006+.014*arc)
    const ankleClear=tarsus(ground,instep,ankle,meta,.0064+lift+.014*arc,.028-.005*arc)
    if(ankle.distanceToSquared(trochanter)>(a+b)**2){
      q.subVectors(trochanter,instep).setLength(meta).add(instep)
      if(q.y>ground(q.x,q.z)+.014)ankle.copy(q)
    }
    const outOfReach=ankle.distanceToSquared(trochanter)>(a+b+.001)**2
    elbowAt(knee,trochanter,ankle,a,b)
    if(free===1){
      if(pair===0){
        ta.copy(trochanter).applyMatrix4(skull)
        aa.copy(ankle).applyMatrix4(skull)
      }
      let gap=passage(ground,pair,knee)
      if(gap<.019){
        // The elbow has one remaining degree of freedom about the line
        // between hip and ankle. Search that circle for an open passage.
        const radius=q.subVectors(knee,trochanter).dot(normal)
        linkA.copy(knee).addScaledVector(normal,-radius)
        linkB.crossVectors(axis,normal)
        for(const [c,s] of kneeSweep){
          q.copy(linkA).addScaledVector(normal,c*radius).addScaledVector(linkB,s*radius)
          if(q.x*sign<.1)continue
          const height=passage(ground,pair,q)
          if(height>gap){knee.copy(q);gap=height}
          if(gap>.022)break
        }
        if(gap<.018)return false
      }
    }
    return !outOfReach&&footClear&&ankleClear
  }

  function poseLeg(first:number,a:number,b:number,len:number){
    link(first,hip,trochanter,coxaLength)
    link(first+1,trochanter,knee,a)
    link(first+2,knee,ankle,b)
    link(first+3,ankle,instep,len*(1-footLength))
    link(first+4,instep,toe,len*footLength)
  }

  function walk(p:AntPose,plan:Plan,s:Individual,id:number,reset:boolean,visible:boolean) {
    const side=id%2,pair=id>>1,sign=side===0?-1:1
    const fore=1-pair
    const [cz,x,z,a,b,len]=plan.legs[pair]
    const foot=s.feet[id]
    const ground=p.foothold??p.ground
    if(visible){
      const [,,width,height,y0]=plan.thorax
      hip.set(sign*width*.568,y0-.603*height,cz).applyMatrix4(collar)
      trochanter.set(sign*width*.568+sign*.046,y0-.603*height-.017,cz+.025*fore).applyMatrix4(collar)
      pole.set((pair===0?(plan.major?.808:.518):.272)*sign,1,-.221+.137*fore)
    }
    const first=legIndex(side,pair)
    const meta=len*(1-footLength)
    if((p.caught||p.fold)&&visible){
      // The claws let go at slightly different instants. Start each
      // flexion reflex at its last real foothold. The heel trails first,
      // then the two distal sections curl independently beneath the body.
      const contraction=p.caught||p.fold!
      const reflex=contraction+.042*sin(s.seed+id*2.7)*sin(Math.PI*contraction)
      const curl=smooth(.011+.026*pair,.705+.091*side,reflex)
      const kick=sin(Math.PI*curl)
      const flick=.024*sin(s.seed+id*2.07+reflex*10.51)
      if(!foot.metatarsus.lengthSq()){
        foot.ankle.set(sign*x*.744,.044,z*.781)
        foot.metatarsus.set(sign*.51,-.66,fore*.73)
        foot.claw.set(sign*.49,0,fore*.85)
      }
      ankle.copy(foot.ankle).lerp(
        q.set(sign*(.172+.009*fore+flick),-.039+.57*flick,cz+.136*fore+.69*flick),curl)
      ankle.y+=p.fold?.072*curl:-.088*kick
      q.subVectors(ankle,trochanter)
      if(q.lengthSq()>(a+b-.009)**2)ankle.copy(trochanter).add(q.setLength(a+b-.009))
      pole.lerp(q.set(sign*(1.17-.29*fore),.804,-.127+.249*fore),curl)
      elbowAt(knee,trochanter,ankle,a,b)
      const hook=smooth(.081,.854,reflex)
      instep.copy(foot.metatarsus).normalize().lerp(q.set(-.681*sign,-.746,.264*fore),hook)
        .setLength(meta).add(ankle)
      toe.copy(foot.claw).normalize().lerp(q.set(-.93*sign,.28,-.43*fore),hook)
        .setLength(len*footLength).add(instep)
      foot.stance=false
      return poseLeg(first,a,b,len)
    }
    // Front and rear on each side share the opposite middle leg. A short
    // interval of overlap lets both tripods carry the mass of a load.
    const phase=(s.phase+((pair+side)%2)*.5)%1
    const hold=.57+.032*p.carrying
    const swing=clamp((phase-hold)/(1-hold))
    const landed=phase<hold
    const basisX=sign*(.627+.035*fore)
    const basisZ=.974*fore-.192
    const plant=reset || (landed&&(!foot.stance||phase<s.step||(p.age??42)<1.399))
    if(plant||!landed) {
      // Predict where the body will be at mid-stance, including yaw.
      // On contact store a world-space foothold until this toe lifts.
      const u=landed?.5*hold-phase:reset?-.5*hold:1+.5*hold-phase
      const phi=s.spin*u, stride=s.advance*u
      const x0=sign*x*cos(phi)+z*sin(phi)+stride*sin(.5*phi)+s.across*u*cos(.5*phi)
      const z0=z*cos(phi)-sign*x*sin(phi)+stride*cos(.5*phi)-s.across*u*sin(.5*phi)
      q.set(x0,0,z0)
    }
    if(plant) {
      const {x:x0,z:z0}=q
      foot.anchor.set(x0,ground(x0,z0),z0).applyMatrix4(frame)
      foot.direction.set(basisX,0,basisZ).normalize().applyQuaternion(p.rotation)
    }
    foot.stance=landed
    if(!visible)return
    toe.copy(foot.anchor).applyMatrix4(inverse)
    direction.copy(foot.direction).transformDirection(inverse)
    const arc=4*swing*(1-swing)
    if(!landed) {
      const f=smooth(0,1,swing)
      toe.x=mix(toe.x,q.x,f)+sign*.013*arc
      toe.z=mix(toe.z,q.z,f)+.014*fore*arc
      direction.lerp(q.set(basisX,0,basisZ).normalize(),f)
    }
    const age=p.age??42
    const free=smooth(.281+.152*pair+.057*side,.896+.241*pair+.093*side,age)
    const flail=free===1?0:sin(Math.PI*free)
    if(free<1){
      const tuck=plan.major?-.066:0
      const z0=(pair===0?.077:pair===1?-.169:-.405)+tuck*.57
      toe.x=mix(sign*(.114+.016*pair),toe.x,free)+sign*.114*flail
      toe.z=mix(z0,toe.z,free)
      const turn=mix(2.84,atan2(direction.x*sign,direction.z),free)
      direction.set(sin(turn)*sign,0,cos(turn))
    }
    const lift=(.055+.013*fore-.012*p.carrying)*arc+.036*flail
    if(!landed||!p.land)toe.y=ground(toe.x,toe.z)
    if(p.land)p.land(toe,.0058+lift)
    else toe.y+=.0058+lift
    direction.y=0
    direction.normalize()
    // At a fold in the gallery or the edge of a dry leaf a projected
    // foothold may lie on the far face. Recover the grip on the near
    // slope instead of lengthening the femur to reach through the ledge.
    const limit=plan.queen?.359:plan.major?.421:.459
    let retry=free===1&&(toe.distanceToSquared(trochanter)>(a+b+len*.824)**2||
      toe.x*sign<.141||toe.x*sign>limit)
    for(let i=0;i<(p.land?8:4);i++){
      if(i>0){
        if(i<4){
          toe.x=mix(toe.x,sign*x*(.97-.079*i),.56)
          toe.z=mix(toe.z,z*(.991-.145*i),.56)
          toe.y=ground(toe.x,toe.z)
        }else{
          // Where the blade ends, try hooking the margin itself. Reach
          // from above so the tarsus finds the upper side of the fold.
          if(ankle.distanceToSquared(trochanter)<(a+b)**2)break
          toe.set(sign*(i===4?.209:i===5?.157:i===6?.234:.137),.026,
            cz+fore*(i===4?.027:i===5?.12:i===6?.151:-.056))
        }
        direction.set(basisX,0,basisZ).normalize()
        if(p.land)p.land(toe,.0058+lift)
        if(landed){
          foot.anchor.copy(toe).applyMatrix4(frame)
          foot.direction.copy(direction).applyQuaternion(p.rotation)
        }
        if(!p.land)toe.y+=.0058+lift
      }
      if(!retry&&support(ground,plan,pair,sign,free,arc,lift))break
      if(free<1)break
      retry=false
    }
    if(p.land&&ankle.distanceToSquared(trochanter)>(a+b)**2){
      // A claw held beyond the last point of purchase feels for support
      // while the other tripod bears the load. Keep both long bones rigid.
      q.subVectors(ankle,trochanter).setLength(a+b-.011).add(trochanter).sub(ankle)
      ankle.add(q);instep.add(q);toe.add(q)
      elbowAt(knee,trochanter,ankle,a,b)
      foot.stance=false
    }
    if(free<1){
      // The soft cuticle extends in three stages. The front pair first
      // braces the emerging adult while the last pair leaves its sheaths.
      const depth=pair===0?.146:pair===1?-.045:-.161
      q.set(sign*(.118+.014*pair),.06+.013*pair,cz+depth)
      knee.lerp(q,1-free)
      knee.x+=sign*.046*flail
    }
    foot.ankle.copy(ankle)
    foot.metatarsus.subVectors(instep,ankle)
    foot.claw.subVectors(toe,instep)
    poseLeg(first,a,b,len)
    if(p.cast){
      const r=(plan.queen?.888:1)*(.909+.088*pair)
      p.cast(trochanter,knee,.018*r)
      p.cast(knee,ankle,.012*r)
      p.cast(ankle,toe,.0069*r)
    }
  }

  function update(p:AntPose,s:Individual,time:number,atlas:Float32Array,row:number,visible:boolean) {
    const plan=plans[p.caste]
    // At eclosion the soft cuticle fits just inside the pupal envelope.
    // It expands across the body first while the last sheaths fall away.
    const close=1-smooth(.034,.734,p.age??42)
    frame.compose(p.position,p.rotation,scale.set(1-.207*close,1-.242*close,1-.061*close).multiplyScalar(p.size))
    inverse.copy(frame).invert()
    const delta=time-s.lastTime
    const travelled=p.distance-s.lastDistance
    const dt=clamp(delta,0,.151)
    const reset=delta<0||delta>.216||travelled<-.001||travelled>.342||
      s.location.distanceToSquared(p.position)>.164*p.size*p.size
    const stride=plan.stride*s.pace
    s.step=0
    if(reset) {
      if(p.speed<.013&&abs(p.turn)<.073)s.phase=.5*Math.floor(2*s.phase)+.011
      s.spin=0
      s.across=0
      s.advance=p.speed>.2?stride:0
      s.activity=clamp(p.speed/.45)
      s.clock=time*s.tempo+s.seed
    } else if(dt>0) {
      turn.copy(s.rotation).invert().multiply(p.rotation)
      const yaw=atan2(2*(turn.x*turn.z+turn.y*turn.w),1-2*(turn.x*turn.x+turn.y*turn.y))
      // Include a lateral brace against another animal or a loaded worker
      // leaning to reach a seed. Neither need advance the route odometer.
      q.copy(s.location).applyMatrix4(inverse)
      const travel=Math.hypot(q.x,q.z)
      const load=max(0,travelled,travel>.00329?travel:0)+abs(yaw)*.523
      const moving=clamp(load/dt*4.33)
      const phase=load/(stride*(.603+.397*s.activity))
      const response=1-exp(-dt*29.36)
      s.activity=mix(s.activity,moving,response)
      if(load>1e-5){
        s.spin=yaw/phase
        const step=max(phase,travel/stride)
        s.advance=-q.z/step
        s.across=-q.x/step
        s.step=phase
        s.phase+=s.step
      } else {
        // Finish a step on deceleration. A resting worker really stands still.
        const end=(s.phase%.5)
        if(end>.067)s.phase+=min(.501-end,dt*3.74)
        s.spin*=1-response
        s.advance*=1-response
        s.across*=1-response
      }
      s.clock+=dt*s.tempo*(1+.58*p.alarm+.249*s.activity+.19*p.work)*(1-smooth(0,.79,p.fold??0))
    }
    s.phase%=1
    s.lastTime=time
    s.lastDistance=p.distance
    s.location.copy(p.position)
    s.rotation.copy(p.rotation)
    if(p.focus)focus.copy(p.focus).applyMatrix4(inverse)
    articulate(p,plan,s,!!p.focus)
    if(visible){
      const [base,top,w,h,y]=plan.skull
      skull.makeScale(1/(w+.007),1/(h+.007),1/(.5*(top-base)+.006))
        .multiply(temp.makeTranslation(0,-y,-.5*(base+top))).multiply(temp.copy(neck).invert())
    }
    for(let i=0;i<6;i++)walk(p,plan,s,i,reset,visible)
    if(!visible){
      s.scout[0].setScalar(0)
      s.scout[1].setScalar(0)
      return
    }
    for(let i=0;i<2;++i)feel(p,plan,s,i,!!p.focus,dt,reset||s.scout[i].lengthSq()===0)
    let off=row*boneCount*12
    for(let i=0;i<boneCount;++i) {
      const m=joints[i].elements
      for(let j=0;j<3;j++) {
        atlas[off++]=m[j*4]
        atlas[off++]=m[j*4+1]
        atlas[off++]=m[j*4+2]
        atlas[off++]=m[12+j]
      }
    }
  }
  return {frame,update}
}
