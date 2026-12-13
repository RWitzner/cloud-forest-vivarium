import * as T from 'three'
import { clamp, floorY, random, WATER, X, Z } from './terrain'
import type { Climate } from '../life/cycles'
import type { Catchment } from './throughfall'

/** Rain has a source, speed, and impact. Recycled drops leave the waterline
 * with a short spray; the waves themselves live in the pool material. */
export function weatherSystem(seed:number,splash:(x:number,z:number,strength:number)=>void,path:T.Vector4,
  canopy:Catchment,impact:(id:number,force:number)=>void,
  intercept:(x:number,z:number,from:number,to:number,size:number)=>number|undefined){
  const root=new T.Group()
  const rand=random(seed^0x832bb3a)
  const day={value:1},rain={value:0},time={value:0}
  const capacity=1680
  function newDrop(first=false,drip?:{x:number,z:number,y:number,steps:number}) {
    const x=drip?.x??(rand()*2-1)*(X-.073),z=drip?.z??(rand()*2-1)*(Z-.075)
    const y0=drip?drip.y-.009:6.48
    const floor=Math.max(floorY(x,z),WATER)
    const k=canopy.below(x,z,y0-.046)
    const leaf=k>=0&&canopy.top[k]>floor+.036?k:-1
    const end=leaf>=0?canopy.top[leaf]:floor
    const emit=first?rand():0
    const wait=drip?.steps===undefined?0:.057+rand()*.16+drip.steps*.01
    return {x,z,end,leaf,wait,y:y0-(y0-end)*emit,v:drip?.08:1.12+emit*5.7+rand(),
      size:drip?.53+.47*rand():rand(),hit:-1,vx:(rand()-.5)*.5,vz:(rand()-.5)*.35}
  }
  const drops=Array.from({length:capacity},()=>newDrop(true))
  const geom=new T.BufferGeometry(),idx:number[]=[]
  const positions=new T.BufferAttribute(new Float32Array(capacity*4*3),3)
  const uv=new T.BufferAttribute(new Float32Array(capacity*4*2),2)
  const radii=new T.BufferAttribute(new Float32Array(capacity*4*2),2)
  for(let i=0;i<capacity;i++){
    const j=i*4
    idx.push(j,j+1,j+2,j+2,j+1,j+3)
    uv.setXY(j,-1,0);uv.setXY(j+1,1,0);uv.setXY(j+2,-1,1);uv.setXY(j+3,1,1)
  }
  geom.setIndex(idx)
  geom.setAttribute('position',positions);geom.setAttribute('uv',uv);geom.setAttribute('widthAlpha',radii)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    uniforms:{day,rain},
    vertexShader:/*glsl*/`
      attribute vec2 widthAlpha;
      varying vec3 v;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.x+=uv.x*(.0046+.00021*abs(p.z))*widthAlpha.x;
        v=vec3(uv,widthAlpha.y);
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:/*glsl*/`
      varying vec3 v;uniform float day,rain;
      void main(){
        float light=(1.-v.x*v.x)*pow(1.-v.y,1.22)*smoothstep(0.,.11,v.y);
        vec3 col=mix(vec3(.26,.65,.95),vec3(.85,.96,.96),day);
        gl_FragColor=vec4(col,light*v.z*(.145+.176*day)*sqrt(rain));
      }
    `
  })
  const streaks=new T.Mesh(geom,material)
  streaks.name='Canopy throughfall';streaks.frustumCulled=false;streaks.renderOrder=8
  root.add(streaks)
  const air=new T.BufferGeometry()
  const ps=new Float32Array(540*3),org=new Float32Array(540*3)
  for(let i=0;i<ps.length;i+=3){
    ps[i]=(rand()*2-1)*5.52;ps[i+1]=1.74+rand()*4.43;ps[i+2]=(rand()*2-1)*2.46
    org[i]=rand()*6.28;org[i+1]=rand();org[i+2]=rand()
  }
  air.setAttribute('position',new T.BufferAttribute(ps,3))
  air.setAttribute('drift',new T.BufferAttribute(org,3))
  const particles=new T.Points(air,new T.ShaderMaterial({
    uniforms:{day,rain,time,path:{value:path}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:/*glsl*/`
      attribute vec3 drift;
      uniform float time,day,rain;uniform vec4 path;varying float strength;
      void main(){
        float t=time*(.21+drift.z*.3)+drift.x;
        vec3 pos=position+.177*vec3(sin(t+position.y),cos(t*.53+position.z)+.49*sin(.23*t),sin(.62*t+position.x));
        vec4 p=modelViewMatrix*vec4(pos,1.);
        float phase=.5+.5*sin(2.24*t+position.x);
        float beam=exp(-.82*abs(pos.x+path.x*(6.5-pos.y)+.93));
        strength=(.013+.36*beam)*(.26+drift.z)*(.25+.75*phase)*(.28+.72*day)*(1.-rain*.91);
        gl_PointSize=clamp((.59+drift.y)*52./max(.7,-p.z),1.,12.);
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:/*glsl*/`
      varying float strength; uniform float day;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float shape=1.-smoothstep(.0,1.,dot(p,p));
        gl_FragColor=vec4(mix(vec3(.23,.66,.82),vec3(1.,.844,.44),day),shape*strength);
      }
    `
  }))
  particles.name='Drifting spores';particles.renderOrder=7;root.add(particles)
  let first=true
  function update(climate:Climate,dt:number){
    time.value=climate.time;day.value=climate.day;rain.value=climate.rain
    const n=Math.floor(capacity*climate.rain)
    streaks.visible=first||n>0
    first=false
    geom.setDrawRange(0,n*6)
    for(let i=0;i<n;i++) {
      let d=drops[i]
      const b=i*4
      if(d.wait>0)d.wait-=dt
      else {
        const from=d.y
        d.v+=dt*14.63;d.y-=dt*d.v
        if(d.y<3.41&&d.hit<0&&dt>0){
          const skin=intercept(d.x,d.z,from,Math.max(d.end,d.y),d.size)
          if(skin!==undefined){d.end=skin;d.leaf=-1}
        }
      }
      if(d.y<=d.end){
        if(d.hit<0){
          d.y=d.end+.004
          d.hit=0
          if(d.end===WATER&&d.size>.83)splash(d.x,d.z,.12+.17*rand())
          if(d.leaf>=0&&canopy.owner[d.leaf])impact(canopy.owner[d.leaf],d.size*d.size*d.v*.087)
          d.v=-.49-rand()*.72
        }else{
          const carry=d.leaf>=0&&canopy.owner[d.leaf]&&d.size>.28&&d.end>1.41
          d=drops[i]=newDrop(false,carry?canopy.runoff(d.leaf):undefined)
        }
      }
      const hit=d.hit>=0
      if(hit){d.hit+=dt;d.x+=dt*d.vx;d.z+=dt*d.vz}
      const bead=d.wait>0
      const h=hit?.017:bead?.019:clamp(d.v*.021,.017,.24)
      const scale=hit?.61:bead?1.84:.56+d.size*.75
      const value=hit?clamp(1-7*d.hit):bead?.94:(.052+.63*d.size**2)*clamp((6.49-d.y)*2.7)
      for(let j=0;j<4;j++) {
        const f=j>1?h:0
        positions.setXYZ(b+j,d.x+f*.048,d.y+f,d.z)
        radii.setXY(b+j,scale,value)
      }
    }
    positions.needsUpdate=radii.needsUpdate=true
  }
  return {root,update}
}
