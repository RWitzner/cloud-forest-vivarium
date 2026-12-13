import * as T from 'three'
import { createExhibit } from './world/exhibit'
import { weatherSystem } from './world/weather'
import { residents } from './life/residents'
import { stepTime } from './life/ecosystem'
import { lights } from './render/lighting'
import { optics } from './render/optics'
import { reflection } from './render/reflection'
import { Lens, look } from './render/camera'
import { Director } from './render/director'
import { surfaces } from './world/surfaces'
import { mount } from './ui/exhibit'
import { insignia } from './ui/etching'
import { v3 } from './world/craft'
import { resolution } from './render/resolution'

const qs=new URLSearchParams(location.search)
const canvas=document.querySelector<HTMLCanvasElement>('#scene')!
const intro=document.querySelector<HTMLElement>('#intro')!
intro.innerHTML=`<span>${insignia()}<b>Cloud Forest</b>CASE N° 12</span>`

function run(){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'})
  if(!gl) {
    intro.textContent='This exhibit needs WebGL 2. Enable hardware acceleration and reopen it in a current browser.'
    return
  }
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:false,antialias:false})
  renderer.info.autoReset=false
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.1
  const scene=new T.Scene()
  const key=lights(scene,renderer)
  const lens=new Lens(Math.max(innerWidth,1),Math.max(innerHeight,1))
  const seed=(Number(qs.get('seed')||12)>>>0)||12
  const world=createExhibit(key.path)
  const life=residents(seed,world)
  const {sim}=life
  const {weather}=sim
  const drops=weatherSystem(seed,world.water.splash,key.path,world.surfacesAbove,world.impact,life.rainOnSkin)
  scene.add(world.root,life.root,drops.root)
  const filter=optics(renderer,key.sun,key.path,qs.get('samples')==='0'?0:4)
  const mirror=reflection(renderer,scene,world,life.root)
  // Layer 1 is the pool reflection. Layer 2 shows the cutaway alone.
  // Leave the shadow camera on both so the canopy still tempers sunlight.
  const section=2
  for(const part of [world.gallery,world.strata.root,life.woodlice])part.traverse(o=>o.layers.enable(section))
  scene.traverse(o=>{if(o instanceof T.Light)o.layers.enable(section)})
  key.sun.shadow.camera.layers.enable(section)
  const director=new Director(lens,life,surfaces(world.surfaces),world.plate)
  const display=mount(canvas,director,life)
  let ratio=1,dirty=true
  const quality=resolution()
  function pixels(){
    const w=Math.max(innerWidth,1),h=Math.max(innerHeight,1)
    ratio=Math.max(1/Math.min(w,h),quality.scale*Math.min(1.68,devicePixelRatio,Math.sqrt(2350000/(w*h))))
    renderer.setDrawingBufferSize(w,h,ratio)
    filter.resize(canvas.width,canvas.height)
    dirty=true
  }
  function resize(){
    quality.restart()
    pixels()
    lens.resize(Math.max(innerWidth,1),Math.max(innerHeight,1))
    director.resize()
  }
  resize()
  window.addEventListener('resize',resize)
  let prev=0,carry=0,shadow=-1,frames=0
  let fps=0, cost=0, delta=0, n=0
  let lost=false
  const settled=new T.Matrix4(),pose=new T.Matrix4()
  let depth=0,aperture=0,instant=-1
  function still(){
    // Pausing leaves the camera and interface live. Stop spending GPU
    // cycles on identical frames when the camera also comes to rest.
    const {camera}=lens
    pose.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(!dirty&&instant===weather.time&&Math.abs(depth-lens.focus)<.00001&&Math.abs(aperture-lens.aperture)<.00001&&
      pose.elements.every((v,i)=>Math.abs(v-settled.elements[i])<.000001))return true
    depth=lens.focus;aperture=lens.aperture;instant=weather.time;settled.copy(pose);dirty=false
    return false
  }
  function draw(dt:number) {
    const {day,rain,time,days}=weather
    renderer.info.reset()
    key.update(weather)
    world.update(time,day,rain,dt,days,lens.camera)
    life.present(lens.camera)
    drops.update(weather,dt)
    if(time-shadow>.076){renderer.shadowMap.needsUpdate=true;shadow=time}
    const underground=world.strata.occludes(lens.camera)
    lens.camera.layers.set(underground?section:0)
    if(!underground&&frames>0&&qs.get('mirror')!=='0')mirror(lens.camera,time)
    filter.render(scene,lens,weather)
    frames++
  }
  function frame(ms:number) {
    if(lost)return
    const begin=performance.now()
    const elapsed=prev?Math.max(0,(ms-prev)/1000):0
    prev=ms
    const dt=Math.min(.09,elapsed)
    if(!director.paused){
      // Frame timestamps round to tenths of a millisecond. On a 60 Hz
      // display that can otherwise alternate a double step with a still
      // frame. Keep the fractional debt, but give a near-integer frame
      // its usual number of steps until the drift becomes significant.
      const elapsedSteps=dt/stepTime, due=carry+elapsedSteps
      const whole=Math.round(elapsedSteps)
      const ticks=Math.abs(elapsedSteps-whole)<.075&&Math.abs(due-whole)<.66?
        whole:Math.max(0,Math.floor(due+.4))
      carry=due-ticks
      for(let i=1;i<=ticks;i++)life.tick(i===ticks)
    }
    director.tick(dt)
    display(dt)
    if(director.paused){
      if(!still())draw(0)
    }else{
      if(quality.sample(elapsed))pixels()
      draw(dt)
      dirty=true
    }
    delta+=elapsed;n++;cost+=performance.now()-begin
    if(delta>=1){
      fps=n/delta;cost/=n
      latest={fps:+fps.toFixed(1),cpu:+cost.toFixed(2),frames,ratio,width:canvas.width,height:canvas.height,
        draws:renderer.info.render.calls,tris:renderer.info.render.triangles}
      cost=0;delta=0;n=0
    }
    requestAnimationFrame(frame)
  }
  let latest={}
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    lost=true
    intro.classList.remove('opened');intro.textContent='Restoring the exhibit…'
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    location.reload()
  })
  document.addEventListener('visibilitychange',()=>{prev=0})
  lens.tick(0,true)
  draw(0)
  // With the first shadow atlas available, prime the mirror and the
  // shadow variants of the materials before lifting the cover.
  if(qs.get('mirror')!=='0')mirror(lens.camera,weather.time)
  renderer.shadowMap.needsUpdate=true
  filter.render(scene,lens,weather)
  // After the first pose the camera can use the real positions of the
  // eyes, feet and carried food, just as it does on a click in the case.
  const follow=qs.get('follow')
  const animal=follow&&life.get(follow)
  if(animal)director.select(animal)
  intro.classList.add('opened')
  if(import.meta.env.DEV) {
    Object.assign(window,{ready:true,__case:{sim,life,world,lens,renderer,scene,filter,key,director,
      info:()=>latest,
      freeze:(p:boolean)=>{director.paused=p},
      step:(seconds:number)=>{
        for(let i=0;i<seconds*60;i++)life.tick(i+1>=seconds*60)
        draw(0)
      },
      view:(x:number,y:number,z:number,r:number,yaw:number,pitch:number,a=1)=>{
        lens.set(look(v3(x,y,z),r,yaw,pitch,a),false,true)
      }
    }})
  }
  requestAnimationFrame(()=>requestAnimationFrame(frame))
}

requestAnimationFrame(()=>requestAnimationFrame(run))
