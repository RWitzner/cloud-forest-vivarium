import * as T from 'three'
import { clamp, mix } from '../world/terrain'
import type { Climate } from '../life/cycles'

/** A small linear HDR probe. Long strips mimic the gallery windows, with a
 * bright, broken backlight and dark leaf shapes for glossy subjects. */
function makeProbe(renderer:T.WebGLRenderer) {
  const w=256, h=128, data=new Uint16Array(w*h*4)
  const { cos,sin,PI,exp }=Math
  for(let j=0;j<h;j++) for(let i=0;i<w;i++){
    const a=2*PI*((i+.5)/w-.5), b=PI*((j+.5)/h-.5)
    const x=cos(b)*cos(a), y=sin(b), z=cos(b)*sin(a)
    const soft=.08+.21*clamp(y) + .05*sin(x*17+y*3+sin(z*13))*cos(z*11-y*13)
    const pane=clamp(48*(.095-Math.abs(x+.55-.1*y)))*clamp(36*(.41-Math.abs(y-.34)))*clamp(z*7)
    const rim=clamp(66*(.042-Math.abs(x-.63)))*clamp(18*(.54-Math.abs(y-.17)))*clamp(z*7)
    const key=exp(-19*((x+.28)**2+(z+.6)**2))*clamp(3*y) * (9+4*sin(44*x)*sin(31*z))
    const strip=clamp(38*(.12-Math.abs(z-.06))) * clamp(6*(.84-Math.abs(x))) * clamp(y*6)
    const sky=exp(-5*((x-.07)**2+(y-.34)**2))*clamp(z*5)
    const k=4*(i+j*w)
    const f=T.DataUtils.toHalfFloat
    data[k]=f(soft*.62+pane*4+rim*3+key*1.35+strip*3.4+sky*.19)
    data[k+1]=f(soft*.78+pane*4.4+rim*2.7+key+strip*3+sky*.22)
    data[k+2]=f(soft*.49+pane*4.6+rim*2.2+key*.52+strip*2+sky*.26)
    data[k+3]=f(1)
  }
  const eq=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType)
  eq.mapping=T.EquirectangularReflectionMapping
  eq.needsUpdate=true
  const pmrem=new T.PMREMGenerator(renderer)
  const env=pmrem.fromEquirectangular(eq)
  pmrem.dispose();eq.dispose()
  return env.texture
}

export function lights(scene:T.Scene,renderer:T.WebGLRenderer) {
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  scene.environment=makeProbe(renderer)
  const sun=new T.DirectionalLight(0xffe6af,3.8)
  sun.position.set(-4.3,11.6,-5.7)
  sun.target.position.set(.54,2.1,1.3)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.camera.left=-7.65;sun.shadow.camera.right=7.65
  sun.shadow.camera.top=6.7;sun.shadow.camera.bottom=-6.7
  sun.shadow.camera.near=1;sun.shadow.camera.far=23
  sun.shadow.normalBias=.007
  sun.shadow.bias=-.000115
  sun.shadow.radius=2.8
  const ambient=new T.HemisphereLight(0xfffbda,0xa27b56,.85)
  const fill=new T.DirectionalLight(0xc1dffc,.6)
  fill.position.set(3.1,4,8)
  // Low side light on the foreground, kept off the glass by the optics pass.
  const glint=new T.PointLight(0xffe7ac,6.8,7.8,2)
  glint.position.set(-2.2,5.25,2.1)
  scene.add(sun,sun.target,fill,ambient,glint)
  const warm=new T.Color(0xffdfa1),moon=new T.Color(0x8bcaff)
  const blue=new T.Color(0x75b5fb),white=new T.Color(0xfffddc)
  const shine=new T.Color(0xffdea6),window=new T.Color(0xd0e4fa)
  const apricot=new T.Color(0xffae5f),rose=new T.Color(0xff8a66)
  const haze=new T.Color(0xd2e6fb),evening=new T.Color(0xb5b3ff)
  const path=new T.Vector4()
  function update({day,rain,gold,azimuth}:Climate){
    const dawn=gold*(.5+.5*azimuth),dusk=gold-dawn
    // The top aperture, reflected glints and volume use the same moving
    // light. The first pair stores the horizontal distance per metre up.
    const solar=clamp(day+gold*.95)
    path.set(mix(.29,-.805*azimuth-.048,solar),
      mix(-.635,-.536-.354*Math.abs(azimuth)-.083*gold,solar),dawn,dusk)
    sun.position.set(path.x,1,path.y).setLength(13.65).add(sun.target.position)
    sun.color.copy(moon).lerp(warm,day).lerp(apricot,dawn).lerp(rose,dusk).lerp(haze,rain*.53*day)
    sun.intensity=(mix(2.06,6.97,day)+2.17*dawn+1.01*dusk)*(1-rain*.724)
    ambient.color.copy(blue).lerp(white,day).lerp(evening,dusk*.84).lerp(haze,rain*.38)
    ambient.intensity=mix(.27,.456,day)+rain*.09
    fill.intensity=mix(.205,.325,day)
    fill.color.copy(blue).lerp(window,day).lerp(evening,dusk)
    glint.color.copy(moon).lerp(shine,day).lerp(apricot,dawn*.83).lerp(evening,dusk*.81)
    glint.intensity=(mix(2.66,5.15,day)+dawn*.45)*(1-rain*.24)
    scene.environmentIntensity=mix(.131,.34,day)*(1-rain*.115)
  }
  return {sun,path,update}
}
