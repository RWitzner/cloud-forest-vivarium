import type { Director } from '../render/director'
import type { Resident } from '../life/residents'
import { clamp } from '../world/terrain'

type Point={x:number,y:number}
type Input={
  clear:()=>boolean
  hover:(target:Resident|undefined,x:number,y:number)=>void
  tap:()=>boolean
  select:(a:Resident)=>void
}
export function gestures(canvas:HTMLCanvasElement,d:Director,ui:Input){
  const fingers=new Map<number,Point>()
  let hand:Resident|undefined
  let drag=false,pan=false,inhibit=false,hover=false,motion=0
  let startX=0,startY=0,lastX=0,lastY=0,dist=0,hour=0
  function move(x:number,y:number){
    const who=d.pick(x/innerWidth,y/innerHeight)
    ui.hover(who,x,y)
    canvas.style.cursor=who&&d.target!==who?'pointer':'grab'
  }
  function pinch(){
    const [a,b]=Array.from(fingers.values())
    const x=(a.x+b.x)*.5,y=(a.y+b.y)*.5
    const radius=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
    if(dist>0){
      const amount=clamp(Math.log(dist/radius),-.19,.19)
      if(!d.target)d.pan((x-lastX)/innerHeight,(y-lastY)/innerHeight)
      d.zoom(amount,x/innerWidth,y/innerHeight)
    }
    dist=radius;lastX=x;lastY=y
  }
  canvas.addEventListener('pointerdown',e=>{
    e.preventDefault()
    const {clientX:x,clientY:y}=e
    canvas.focus({preventScroll:true})
    hover=false
    fingers.set(e.pointerId,{x,y})
    canvas.setPointerCapture(e.pointerId)
    if(fingers.size>1){drag=true;hand=undefined;pinch();return}
    pan=e.button>0||e.shiftKey
    drag=false;inhibit=ui.clear()
    startX=x;startY=y;lastX=x;lastY=y
    hand=d.pick(x/innerWidth,y/innerHeight,e.pointerType!=='mouse')
    canvas.style.cursor='grabbing'
  })
  canvas.addEventListener('pointermove',e=>{
    const {clientX:x,clientY:y}=e
    if(!fingers.has(e.pointerId)){
      if(e.pointerType==='mouse'&&!fingers.size) {
        hover=true;lastX=x;lastY=y;motion=1.5
        move(x,y)
      }
      return
    }
    fingers.set(e.pointerId,{x,y})
    if(fingers.size>1){pinch();return}
    if(!drag&&Math.hypot(x-startX,y-startY)<(e.pointerType==='mouse'?4:9))return
    drag=true
    const dx=x-lastX,dy=y-lastY
    if(pan)d.pan(dx/innerHeight,dy/innerHeight)
    else d.orbit(dx*3.2/Math.min(innerHeight,innerWidth),dy*2.35/innerHeight)
    lastX=x;lastY=y
  })
  function end(e:PointerEvent){
    if(!fingers.delete(e.pointerId))return
    dist=0
    if(fingers.size>0){
      const {x,y}=Array.from(fingers.values())[0]
      lastX=x;lastY=y;return
    }
    if(!drag&&!inhibit&&!pan&&e.type==='pointerup'&&!ui.tap()){
      if(hand&&hand!==d.target)ui.select(hand)
      else if(d.tour)d.auto(false)
    }
    drag=false;hand=undefined
    canvas.style.cursor='grab'
  }
  canvas.addEventListener('pointerup',end)
  canvas.addEventListener('pointercancel',end)
  canvas.addEventListener('lostpointercapture',end)
  canvas.addEventListener('pointerleave',()=>{hover=false;ui.hover(undefined,0,0)})
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    ui.clear()
    const k=e.deltaMode===0?1:e.deltaMode===1?17:innerHeight
    const step=clamp(e.deltaY*k*(e.ctrlKey?.009:.0025),-.52,.52)
    if(step)d.zoom(step,e.clientX/innerWidth,e.clientY/innerHeight)
  },{passive:false})
  return (dt:number)=>{
    if(!hover)return
    hour+=dt;motion-=dt
    if(hour>.106){
      hour=0
      if(motion>0)move(lastX,lastY)
      else {hover=false;ui.hover(undefined,0,0);canvas.style.cursor='grab'}
    }
  }
}
