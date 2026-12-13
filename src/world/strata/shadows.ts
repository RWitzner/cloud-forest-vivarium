import { DataTexture, LinearFilter, RedFormat, type Quaternion, Vector3 } from 'three'
import { smooth } from '../terrain'

export const projection=/* glsl */`
  vec2 galleryPlane(vec3 p){
    float h=p.y+smoothstep(1.273,1.411,p.y)*(2.76-p.z)*.77;
    return (vec2(p.x,h)-vec2(-3.02,.16))/vec2(1.8,1.5);
  }
`

/** Project soft contact shade into the curved wall of the galleries.
 * Small enough to resolve an egg at every camera distance. Only the
 * surface actually supporting an animal takes its shadow. */
export function localShadows(){
  const density=600,width=1080,height=900
  const pixels=new Uint8Array(width*height)
  const map=new DataTexture(pixels,width,height,RedFormat)
  map.minFilter=map.magFilter=LinearFilter
  const q=new Vector3()
  function spot(x:number,y:number,d:number,r:number,w:number,u:number,v:number,power:number){
    const a=(x+3.02)*density-.5,b=(y-.16+smooth(1.273,1.411,y)*(2.76-d)*.77)*density-.5
    const radius=Math.max(r,w)*density
    const x0=Math.max(0,Math.floor(a-radius)),x1=Math.min(width-1,a+radius)
    const y0=Math.max(0,Math.floor(b-radius)),y1=Math.min(height-1,b+radius)
    const k=1/(r*density),l=1/(w*density)
    for(let i=y0;i<=y1;i++){
      const dz=(i-b)*v,dv=(i-b)*u
      for(let j=x0;j<=x1;j++){
        const along=((j-a)*u+dz)*k,across=((j-a)*v-dv)*l
        const shade=1-along*along-across*across
        if(shade<0)continue
        const t=i*width+j
        pixels[t]=Math.max(pixels[t],power*shade*shade*255)
      }
    }
  }
  function contact(pos:Vector3,rotation:Quaternion,length:number,amount:number,body=false){
    if(pos.y>1.671||pos.z<2.498||amount<=0)return
    q.set(0,0,1).applyQuaternion(rotation)
    const dv=q.y-.77*q.z*smooth(1.273,1.411,pos.y)
    const scale=1/Math.max(.15,Math.hypot(q.x,dv)),u=q.x*scale,v=dv*scale
    const x=pos.x,y=pos.y,z=pos.z
    if(body){
      spot(x,y,z,length*.676,length*.398,u,v,.716*amount)
      for(let j=-1;j<2;j++){
        const d=length*.302*j
        spot(x+u*d,y+v*d,z,.318*length,.267*length,u,v,.92*amount)
        spot(x+u*d+.044*length,y+v*d-.082*length,z,.381*length,.313*length,u,v,.798*amount)
      }
    }else{
      spot(x,y,z,length*.702,length*.413,u,v,.975*amount)
      spot(x+length*.023,y-.081*length,z,length*.786,length*.528,u,v,.733*amount)
    }
  }
  // Trace the edges of a limb back to the supporting clay. The finite
  // diameter of each lamp produces a broad penumbra under the elbow and
  // a narrow one where a tarsus or the club of an antenna touches down.
  function segment(a:Vector3,b:Vector3,ha:number,hb:number,r:number,amount:number){
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z
    const length=Math.sqrt(dx*dx+dy*dy+dz*dz)
    const n=Math.max(1,Math.min(31,Math.ceil(length/(r*1.12+.00143+Math.min(ha,hb)*.26))))
    for(let i=0;i<=n;i++){
      const t=i/n,h=ha+(hb-ha)*t
      const x=a.x+t*dx,y=a.y+t*dy,z=a.z+t*dz
      const w=.00169+1.63*r+.427*h
      const alpha=amount*r/(r+.106*h+.00015)
      spot(x,y,z,w,w,1,0,alpha*.868)
    }
  }
  function clear(){pixels.fill(0)}
  function finish(){map.needsUpdate=true}
  return {map,contact,segment,clear,finish}
}
