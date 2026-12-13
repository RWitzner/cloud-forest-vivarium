import { DataTexture, LinearFilter, RedFormat, Vector3, type PerspectiveCamera,
  type Quaternion } from 'three'

/** In the macro lens even a single claw resolves. This window of the
 * pressure atlas follows the optical axis, snapped to fixed texels so
 * that shadow edges stay put while the camera sweeps over the ground. */
export function footprints(){
  const density=768, n=864
  const pixels=new Uint8Array(n*n)
  const map=new DataTexture(pixels,n,n,RedFormat)
  map.minFilter=map.magFilter=LinearFilter
  const region=new Vector3()
  const direction=new Vector3()
  let x0=0,z0=0
  function begin(camera:PerspectiveCamera){
    region.z=0
    const p=camera.position
    if(p.y<1.368||p.y>3.512||p.x>2.65||p.x< -6.31||p.z< -1.976||p.z>4.382)return
    const point=camera.getWorldDirection(direction).multiplyScalar(.446).add(p)
    x0=Math.floor(point.x*density)-n*.5
    z0=Math.floor(point.z*density)-n*.5
    region.set(x0/density,z0/density,density/n)
    pixels.fill(0)
  }
  function spot(x:number,z:number,r:number,w:number,u:number,v:number,power:number){
    const a=x*density-x0-.5,b=z*density-z0-.5,h=Math.max(r,w)*density
    const left=Math.max(0,Math.floor(a-h)),right=Math.min(n-1,a+h)
    if(left>right)return
    const start=Math.max(0,Math.floor(b-h)),end=Math.min(n-1,b+h)
    const k=1/(r*density),l=1/(w*density)
    for(let i=start;i<=end;i++){
      const dz=(i-b)*v,dv=(i-b)*u
      for(let j=left;j<=right;j++){
        const along=((j-a)*u+dz)*k,across=((j-a)*v-dv)*l
        const shade=1-along*along-across*across
        if(shade<0)continue
        const t=i*n+j
        pixels[t]=Math.max(pixels[t],power*shade*shade*255)
      }
    }
  }
  function contact(pos:Vector3,q:Quaternion,size:number,amount:number,body=false){
    if(region.z===0||size<.0005||amount<.001)return
    direction.set(0,0,1).applyQuaternion(q)
    const w=1/Math.max(.15,Math.hypot(direction.x,direction.z)),u=direction.x*w,v=direction.z*w
    if(body){
      for(const d of [-.325,0,.319]){
        const x=pos.x+d*size*u,z=pos.z+d*size*v
        spot(x,z,.318*size,.242*size,u,v,.953*amount)
        spot(x+size*.088,z-.056*size,.36*size,.297*size,u,v,.826*amount)
      }
    }else{
      spot(pos.x,pos.z,size*.809,size*.524,u,v,.992*amount)
      spot(pos.x+size*.11,pos.z-size*.069,size*.769,size*.539,u,v,.917*amount)
    }
  }
  function segment(a:Vector3,b:Vector3,ha:number,hb:number,r:number,amount:number){
    const dx=b.x-a.x,dz=b.z-a.z
    const count=Math.max(1,Math.min(33,Math.ceil(Math.hypot(dx,dz)/(r+.00094+Math.min(ha,hb)*.25))))
    for(let i=0;i<=count;i++){
      const t=i/count,h=ha+(hb-ha)*t
      const w=.00136+1.89*r+.318*h
      const alpha=amount*r/(r+.077*h+.00015)
      spot(a.x+dx*t,a.z+dz*t,w,w,1,0,alpha*.946)
    }
  }
  const enabled=()=>region.z>0
  const finish=()=>{if(enabled())map.needsUpdate=true}
  return {map,region,enabled,begin,contact,segment,finish}
}

