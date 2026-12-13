import * as T from 'three'
import { color, noise, reliefMap, slope, Surface, v3 } from './craft'
import { poolEdge, random, smooth, WATER, Z } from './terrain'
import { notch, shaft } from './strata/nest'
import type { Bedding } from './bedding'

/** In the spaces between taller moss shoots there are small tufts of
 * new growth. The nearest leaves are concave and their tips curl back.
 * Their stems give under the weight of an ant. */
function blades(){
  const s=new Surface(),r=random(774)
  const fresh=color(0xfffbc3),mature=color(0xb3b668),root=color(0x754421),tint=color(0)
  for(let i=0;i<5;i++){
    const a=2.3999*i,ca=Math.cos(a),sa=Math.sin(a)
    const length=.669+r()*.426,reach=.737-r()*.56
    const width=.107+r()*.081,turn=(r()-.5)*.484
    // Spend the triangles at the shoulder and reflexed tip. A single
    // vertex at either end keeps the same budget as a four-step strip.
    const curve=Math.sin(a*8.15)
    let previous=-1
    for(const t of [0,.205,.484,.722,.902,1]){
      const w=width*Math.sin(Math.PI*t)**(.68+.149*curve)*(.76+.43*t)
      const u=t*reach*(.23+.98*t)+.082*Math.sin(t*4.74+i*.68)+.147*curve*t**4
      const h=length*(t-.051+.164*Math.sin(t*4.283))-.05-.232*reach*t
      const base=s.count
      const twist=turn*t*t+.052*Math.sin(5.43*t+2.67*i)
      for(const j of t===0||t===1?[0]:[-1,0,1]){
        const taper=1+j*.162*curve
        const cup=j===0?w*(.47+.169*curve):0
        const d=u+cup
        const v=w*j*taper+twist
        const rise=h+w*j*(t-.46+.56*curve)-u*.067-.28*cup
        tint.copy(root).lerp(mature,smooth(.067,.51,t)).lerp(fresh,smooth(.4,1.02,t))
        tint.multiplyScalar((j===0?.89:1+.16*j*curve)*(.91+.134*curve))
        s.point(ca*d-sa*v,rise,sa*d+ca*v,tint,.5+j*.476,.034+t*.932)
      }
      if(previous>=0)for(let k=0;k<2;k++){
        if(t===1)s.i.push(previous+k,previous+k+1,base)
        else if(base===previous+1)s.i.push(previous,base+k+1,base+k)
        else s.quad(previous+k,previous+k+1,base+k+1,base+k)
      }
      previous=base
    }
  }
  const geo=s.geometry(),n=geo.getAttribute('normal'),q=v3()
  for(let i=0;i<n.count;i++){
    q.set(n.getX(i),Math.abs(n.getY(i))+.514,n.getZ(i)).normalize()
    n.setXYZ(i,q.x,q.y,q.z)
  }
  return geo
}

export function underfelt(seed:number,bed:Bedding,ground:(x:number,z:number)=>number,
    coverage:(x:number,z:number)=>number){
  const root=new T.Group()
  const blade=blades(),r=random(seed^4342993)
  const pattern=reliefMap(96,(u,v,r)=>{
    const x=Math.abs(u-.5+.017*Math.sin(v*5.84))
    const pole=1-smooth(.015,.083,x),rim=smooth(.392,.461,x)
    const grain=.26*r()+.44*noise(u*16,v*31)+.3*noise(u*29,v*52)
    const stain=smooth(.66,.84,grain)
    const tone=137+142*grain+pole*86+rim*37-stain*101
    return [tone+17*stain,tone+17,tone-21+pole*48,157*grain+79*pole-49*stain]
  })
  const skin=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.5,...pattern,normalScale:slope(1.2)})
  bed.apply(skin,'moss')
  const before=skin.onBeforeCompile
  skin.onBeforeCompile=(s,r)=>{
    before.call(skin,s,r)
    s.vertexShader=s.vertexShader.replace('#include <project_vertex>',`
      float distanceOnFilm=distance(cameraPosition,instanceMatrix[3].xyz)*3.17/projectionMatrix[1].y;
      float dissolve=1.-smoothstep(.648,1.247,distanceOnFilm);
      float twist=dot(instanceMatrix[3].xz,vec2(171.3,124.9));
      float phase=twist+dot(position.xz,vec2(2.385,3.8));
      transformed.xz += vec2(position.z,-position.x)*position.y*.247*cos(phase);
      transformed.y *= 1.+.167*sin(phase);
      transformed *= dissolve;
      transformed.y *= 1.-smoothstep(.119,.72,load);
      transformed.xz += vec2(position.x,position.z)*.313*load*dissolve;
      #include <project_vertex>
    `)
  }
  skin.customProgramCacheKey=()=>'groundRosettes'
  const m=new T.Object3D(),tint=color(0)
  const bright=color(0xccda62),shade=color(0x445618),young=color(0x849f38),straw=color(0xc89144)
  const parcels:T.InstancedMesh[]=[]
  const cache=new T.InstancedMesh(blade,skin,2800)
  for(let i=-10;i<4;i++)for(let j=-2;j<6;j++){
    let count=0
    for(let k=0;k<436;k++){
      const u=(i+r())*.5,v=(j+r())*.5
      if(v>Z-notch(u)||poolEdge(u,v)<.024)continue
      const land=coverage(u,v)
      const n=.67*noise(u*14,v*15)+.33*noise(v*31+22,u*29)
      const rich=smooth(.15,.83,land*.71+n*.56-.215)
      const worn=smooth(.211,.036,Math.abs(u-shaft))*smooth(.242,0,Z-notch(u)-v)
      if(r()>rich*(1-worn))continue
      const dots=1+Math.floor((1+r()**1.63*5)*rich)
      const wide=.006+.027*r(),length=(.006+rich*.008)*(.53+.72*n)
      for(let q=0;q<dots;q++){
        const x=u+wide*(r()-.5),z=v+wide*(r()-.5)
        if(z>Z-notch(x)-.006)continue
        const y=ground(x,z)
        if(y<WATER+.026)continue
        const scale=length*(.38+.871*r())
        m.rotation.set((r()-.5)*.946,r()*6.283,(r()-.5)*.902)
        m.position.set(x,y-.00037,z)
        m.scale.set(scale,scale*(.827+.34*r()),scale)
        m.updateMatrix()
        tint.copy(shade).lerp(young,.31+.641*n).lerp(bright,r()**3*.89)
        if(r()<.106)tint.lerp(straw,r())
        cache.setMatrixAt(count,m.matrix)
        cache.setColorAt(count++,tint.multiplyScalar((.51+.91*rich)*(.68+.86*r())))
      }
    }
    if(!count)continue
    const patch=new T.InstancedMesh(blade,skin,count)
    patch.name='Young moss'
    patch.instanceMatrix.array.set(cache.instanceMatrix.array.subarray(0,16*count))
    patch.instanceColor=new T.InstancedBufferAttribute(cache.instanceColor!.array.slice(0,count*3),3)
    patch.computeBoundingSphere()
    patch.boundingSphere!.radius+=.027
    patch.receiveShadow=true
    root.add(patch)
    parcels.push(patch)
  }
  function update(camera:T.Camera,rain:number){
    const p=camera.position
    skin.roughness=.446-.174*rain
    const far=1.249*camera.projectionMatrix.elements[5]/3.17
    root.visible=p.y>1.306&&p.y<2.58+far&&p.z<3.12+far&&p.x<2.1+far&&p.x> -5.15-far
    if(!root.visible)return
    for(const patch of parcels){
      const b=patch.boundingSphere!
      patch.visible=b.center.distanceToSquared(p)<(far+b.radius)**2
    }
  }
  return {root,update}
}
