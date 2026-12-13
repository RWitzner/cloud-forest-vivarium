import * as T from 'three'
import { clamp, floorY, random, smooth, X, Z } from './terrain'
import { color, grain3, noise, reliefMap, slope, stem, Surface, v3 } from './craft'
import type { Bedding } from './bedding'
import { groundHeight } from './ground'

const {sin,cos,PI}=Math

/** Rough hummocks, individual shoots and copper spore capsules. One builder
 * covers the banks, the mats on exposed timber, and the tops of stones. */
export function mossGarden(seed:number) {
  const rand=random(seed)
  const pillows=new Surface(), capsules=new Surface()
  const shoots:number[]=[]
  const upright=v3(0,1,0)
  let adjust=(_camera:T.Camera)=>{}
  const shadows=color(0x405421),velvet=color(0x86a737),lime=color(0xc9ca57)
  const stalk=color(0xab7335),gold=color(0xe4ac52)
  function shoot(x:number,y:number,z:number,r:number,c:T.Color,axis=upright) {
    if(Math.abs(x)>X-.022||Math.abs(z)>Z-.022||y>6.36)return
    shoots.push(x,y,z,r,c.r,c.g,c.b,axis.x,axis.y,axis.z)
    if(rand()<.004 && y<3.6 && axis.y>.67) {
      const l=r*(1.9+rand()*2.9), a=rand()*6.28, dx=sin(a)*l*.36,dz=cos(a)*l*.36
      stem(capsules,[[x,y,z,.0019],[x+dx*.42,y+l*.67,z+dz*.43,.0014],[x+dx,y+l,z+dz,.0012]],stalk,rand,3,2)
      stem(capsules,[[x+dx,y+l,z+dz,.003],[x+dx*1.17,y+l+.007,z+dz*1.17,.0054],[x+dx*1.31,y+l+.012,z+dz*1.31,.0012]],gold,rand,4,2)
    }
  }
  function turf(x:number,y:number,z:number,vigor:number) {
    const n=noise(x*6,z*6)*.55+.45*rand()
    const c=velvet.clone().lerp(lime,n*n).multiplyScalar(.46+vigor*.62)
    shoot(x,y-.006,z,.016+rand()*.034*vigor,c)
  }
  function cushion(x:number,z:number,rx:number,ry:number,rz:number) {
    if(Math.abs(x)+rx>X+.015 || Math.abs(z)+rz>Z+.015)return
    const sx=rx*(.91+.24*rand()),sz=rz*(.91+.24*rand())
    const rings=Math.max(5,Math.round(rx*39))
    const sides=Math.max(13,Math.round(rx*111))
    const start=pillows.count,first=pillows.i.length
    const a=rand()*6.28,off=rand()*31
    const c=new T.Color(), pos=v3()
    // On peat the low edge follows the grade down to the last few shoots.
    // Radial texture coordinates keep the fibres intact on steep slopes.
    for(let j=0;j<=rings;j++) {
      const t=j/rings,b=t*1.57
      for(let i=0;i<sides;i++){
        const theta=i/sides*2*PI+a
        const dx=cos(theta),dz=sin(theta)
        const n=grain3(off+dx*t*2.9,cos(b)*3,dz*t*2.9)
        const floss=grain3(off+dx*t*8.46,cos(b)*7,dz*t*8.46)
        const edge=noise(off+dx*2.13,dz*2.13)
        const lump=.88+.16*n+.12*floss+(.36*edge-.18)*t
        const px=x+dx*t*sx*lump,pz=z+dz*t*sz*lump
        const tuft=.68*(n-.5)+.28*(floss-.5)
        const rise=Math.pow(1-t*t,1.42)*(.91+tuft*1.67)-.146*smooth(.72,1,t)
        const py=floorY(px,pz)+rise*ry
        pos.set(px,py,pz)
        c.copy(shadows).lerp(velvet,smooth(-.21,.87,rise)).lerp(lime,n*n*.55)
        c.multiplyScalar((.47+.64*n+.29*floss)*(.61+.39*smooth(-.03,.37,rise)))
        const uv=2.1*t
        pillows.vertex(pos,c,off+dx*sx*uv,dz*sz*uv)
      }
      if(j>0)pillows.connect(start+(j-1)*sides,sides,true)
    }
    // Place the rhizoids in the actual exposed surface. Sampling by area
    // avoids a ring of separated tufts around a bald crown.
    const A=v3(),B=v3(),C=v3(),normal=v3(),axis=v3()
    const shade=new T.Color(),branch=new T.Color()
    for(let i=first;i<pillows.i.length;i+=3){
      const ia=pillows.i[i]*3,ib=pillows.i[i+1]*3,ic=pillows.i[i+2]*3
      A.fromArray(pillows.p,ia);B.fromArray(pillows.p,ib).sub(A);C.fromArray(pillows.p,ic).sub(A)
      normal.crossVectors(B,C)
      const area=normal.length()*.5
      if(area<1e-8||normal.y<-area*.34)continue
      normal.normalize()
      const samples=Math.floor(area*2870+rand())
      axis.copy(normal).lerp(upright,.41).normalize()
      for(let k=0;k<samples;k++){
        const r=Math.sqrt(rand()),s=rand()*r
        pos.copy(A).addScaledVector(B,r-s).addScaledVector(C,s)
        const rise=(pos.y-floorY(pos.x,pos.z))/ry
        if(rise<-.036)continue
        const vigor=smooth(-.13,.53,rise)
        const scale=(.014+.037*rand())*(.63+.37*vigor)
        c.fromArray(pillows.c,ia).lerp(shade.fromArray(pillows.c,ib),r)
          .lerp(branch.fromArray(pillows.c,ic),s).multiplyScalar(1.05+.22*rand())
        pos.addScaledVector(axis,-.143*scale)
        shoot(pos.x,pos.y,pos.z,scale,c,axis)
      }
    }
  }
  // Leaf blades spring from successive nodes on a single short stem.
  // Keep the main leaves aligned between the macro and distance meshes.
  function frond(detail:'macro'|'middle'|'distant'){
    const macro=detail==='macro',distant=detail==='distant'
    const s=new Surface()
    const umber=color(0x6d692a),sun=color(0xfffed3),half=color(0xb2c06b)
    for(let i=0;i<(macro?8:distant?3:5);i++){
      const a=i*2.39996
      const b=[.92,.17,.67,.34,.86,.46,.61,.082][i]
      const reach=.68-.46*b, h=.68+.54*b+.17*sin(a*6.28), foot=b*.64-.135
      const x=cos(a),z=sin(a)
      const pinch=.14-.039*b+.023*sin(a*4.38)
      const turn=sin(a*13)
      let prev=-1
      const path=macro?[0,.24,.52,.78,.92,1]:distant?[0,.59,1]:[0,.55,.81,1]
      for(const f of path){
        const u=f*(.17+.83*f)
        const d=reach*u+.127*f*sin(f*PI+a*.68)+.17*turn*f**4
        const l=foot+(h-foot)*(f+.103*sin(PI*f))-.051*turn*f*f
        const w=Math.pow(sin(PI*f),.86)*pinch*(.68+.62*f)*(distant?1.39:1)
        const base=s.count
        const pigment=half.clone().lerp(umber,1-smooth(.03,.61,f+.12*b)).lerp(sun,smooth(.39,1,f+.04*b))
        const curl=.33*d*turn*f
        if(f===0||f===1)s.point(d*x-z*curl,l,d*z+x*curl,pigment,.5,f)
        else for(const sign of macro?[-1,0,1]:[-1,1]){
          const shift=w*sign+curl
          const twist=sign*w*(.26+.84*f*turn)
          const cup=sign===0?w*(.39+.29*turn):0
          s.point((d+cup)*x-z*shift,l+twist-.34*cup,(d+cup)*z+x*shift,
            pigment.clone().multiplyScalar(sign===0?.81:1+sign*.19),.5+sign*.456,f)
        }
        if(prev>=0)for(let k=0;k<=(macro?1:0);k++){
          if(f===1)s.i.push(prev+k,prev+k+1,base)
          else if(base===prev+1)s.i.push(prev,base+k+1,base+k)
          else s.quad(prev+k,prev+k+1,base+k+1,base+k)
        }
        prev=base
      }
    }
    if(macro)stem(s,[[0,-.21,0,.041],[0,.05,0,.031],[0,.36,0,.022],[0,.59,0,.009]],umber,rand,3,2)
    const geo=s.geometry()
    const normals=geo.getAttribute('normal')
    for(let i=0;i<normals.count;i++){
      const n=v3(normals.getX(i),Math.abs(normals.getY(i))+.34,normals.getZ(i)).normalize()
      normals.setXYZ(i,n.x,n.y,n.z)
    }
    return geo
  }
  // A low grazing shot can clear the clay but still bury the subject
  // behind the leaves of a neighbouring hummock. Index their tips in
  // horizontal cells so the camera can look over a bank as it approaches.
  function tips(){
    const scale=53,n=12*scale,m=6*scale
    const heights=new Float32Array(n*m)
    for(let i=0;i<shoots.length;i+=10){
      const size=shoots[i+3]
      const x=(shoots[i]+6+shoots[i+7]*size*.49)*scale
      const z=(shoots[i+2]+3+shoots[i+9]*size*.49)*scale
      const y=shoots[i+1]+size*(.83*shoots[i+8]+.324)
      if(y>2.42||y<1.17)continue
      const u=Math.floor(x),v=Math.floor(z),r=Math.ceil(size*.54*scale)
      for(let j=v-r;j<=v+r;j++)for(let k=u-r;k<=u+r;k++){
        if(j<0||j>=m||k<0||k>=n)continue
        const d=Math.hypot(j+.5-z,k+.5-x)
        heights[j*n+k]=Math.max(heights[j*n+k],y-.018*Math.max(0,d-.61))
      }
    }
    return (x:number,z:number)=>{
      const u=(x+6)*scale-.5,v=(z+3)*scale-.5
      const i=Math.floor(u),j=Math.floor(v)
      if(i<0||j<0||i>=n-1||j>=m-1)return 0
      const a=u-i,b=v-j,k=i+j*n
      return (heights[k]*(1-a)+heights[k+1]*a)*(1-b)+(heights[k+n]*(1-a)+heights[k+n+1]*a)*b
    }
  }
  function build(moss:T.MeshStandardMaterial,bed:Bedding,soil:(x:number,z:number)=>number){
    const group=new T.Group()
    group.name='Mosses'
    let ground=soil
    if(pillows.count){
      const cover=pillows.mesh(moss,false,'Cushion moss')
      bed.shade(moss)
      ground=groundHeight(cover.geometry,soil)
      group.add(cover)
    }
    if(capsules.count)group.add(capsules.mesh(new T.MeshStandardMaterial({vertexColors:true,roughness:.58}),false,'Sporophytes'))
    const far=frond('distant'),middle=frond('middle'),near=frond('macro')
    // Translucent costae and a stippled, wet lamina on the smallest leaves.
    const grain=reliefMap(128,(u,v,r)=>{
      const t=Math.abs(u-.5+.011*sin(v*8))
      const costa=1-smooth(.021,.079,t),edge=smooth(.372,.466,t)
      const cells=.52*noise(u*12,v*51)+.26*noise(u*29,v*97)+.22*r()
      const value=147+132*cells+costa*57+edge*27
      return [value+16,value+20,value-15+39*costa,21+155*cells+costa*77-edge*22]
    })
    const skin=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.51,...grain,normalScale:slope(1.62)})
    bed.apply(skin,'moss')
    // Divide the mats into small parcels. Only the parcels seen at close
    // quarters need the curved blades and the intervening caulidia.
    const parcels=new Map<number,number[]>()
    const tufts:{patch:T.InstancedMesh,parts:T.InstancedMesh[]}[]=[]
    for(let i=0;i<shoots.length;i+=10){
      const cell=Math.floor((shoots[i]+6)/2)+6*Math.floor((shoots[i+2]+3)/2)+18*Math.floor(shoots[i+1]/2.53)
      if(!parcels.has(cell))parcels.set(cell,[])
      parcels.get(cell)!.push(i)
    }
    const t=new T.Object3D(),c=new T.Color(),up=v3(),rotation=new T.Quaternion()
    for(const indices of parcels.values()){
      const patch=new T.InstancedMesh(far,skin,indices.length)
      patch.name='Moss shoots'
      const clusters=new Map<number,number[]>()
      indices.forEach((i,j)=>{
        t.position.fromArray(shoots,i)
        t.rotation.set((rand()-.5)*.86,rand()*6.28,(rand()-.5)*.86)
        t.quaternion.premultiply(rotation.setFromUnitVectors(upright,up.fromArray(shoots,i+7)))
        t.scale.setScalar(shoots[i+3]);t.updateMatrix()
        patch.setMatrixAt(j,t.matrix)
        c.fromArray(shoots,i+4)
        const r=rand()
        c.r*=.77+.47*noise(shoots[i]*11+4.3,shoots[i+2]*11)
        patch.setColorAt(j,c.multiplyScalar(.72+r*.88))
        if(indices.length>630){
          const p=t.position
          const key=Math.floor(p.x*2)+32*Math.floor(p.z*2)+512*Math.floor(p.y*2)
          if(!clusters.has(key))clusters.set(key,[])
          clusters.get(key)!.push(j)
        }
      })
      // At ground level a single parcel can contain thousands of very
      // close but off-screen shoots. Subdivide only the dense mats. These
      // smaller batches reuse exactly the same poses, hues and blade meshes.
      const parts:T.InstancedMesh[]=[]
      for(const rows of clusters.values()){
        const part=new T.InstancedMesh(middle,skin,rows.length)
        part.name=patch.name
        rows.forEach((j,i)=>{
          patch.getMatrixAt(j,t.matrix)
          part.setMatrixAt(i,t.matrix)
          patch.getColorAt(j,c)
          part.setColorAt(i,c)
        })
        parts.push(part)
      }
      for(const m of [patch,...parts]){
        m.receiveShadow=true
        m.computeBoundingSphere()
        m.boundingSphere!.radius+=.042
        group.add(m)
      }
      tufts.push({patch,parts})
    }
    adjust=camera=>{
      skin.roughness=.51-(.87-moss.roughness)*.84
      const projection=3.17/camera.projectionMatrix.elements[5]
      // Use apparent size as the lens changes focal length. Hysteresis
      // stops a patch alternating between two meshes near a boundary.
      function detail(mesh:T.InstancedMesh){
        const bound=mesh.boundingSphere!
        const d=camera.position.distanceTo(bound.center)-bound.radius*.75
        const size=d*projection
        mesh.geometry=size<(mesh.geometry===near?2.45:2.16)?near:
          size<(mesh.geometry===far?7.04:7.89)?middle:far
        return size
      }
      for(const {patch,parts} of tufts) {
        const size=detail(patch)
        const split=parts.length>0&&size<(patch.visible?3.13:3.76)
        patch.visible=!split
        for(const part of parts){
          part.visible=split
          if(split)detail(part)
        }
      }
    }
    return {group,ground,tips:tips()}
  }
  return {cushion,turf,shoot,build,update:(camera:T.Camera)=>adjust(camera)}
}
export type MossGarden=ReturnType<typeof mossGarden>

/** Mycena-like fruiting bodies at different stages. A connected, corrugated
 * surface runs all the way from the umbo around the lip into the gills. */
export function fungi(seed:number) {
  const rand=random(seed)
  type Cluster={stems:Surface,caps:Surface,ribs:Surface,crowns:{tip:T.Vector3,w:number}[]}
  const clusters:Cluster[]=[]
  const n=112,steps=16,folds=10
  const bone=color(0xfce6bc), old=color(0xbc4313),fresh=color(0xf5a83b),baseColor=color(0x93542b)
  const colorAt=new T.Color()
  function flush(x:number,z:number,size:number,count:number,spread=.44,amber=true) {
    const stems=new Surface(),caps=new Surface(),ribs=new Surface()
    const crowns:Cluster['crowns']=[]
    clusters.push({stems,caps,ribs,crowns})
    const angle=rand()*PI*2-.48
    const heads:{x:number,y:number,z:number,r:number}[]=[]
    for(let i=0;i<count;i++){
      const a=angle+i*2.399
      const age=i===0?.97:i===1?.803:.301+.444*rand()**1.17
      const d=Math.sqrt(i/count)*spread
      const u=x+d*cos(a),v=z+d*sin(a),base=floorY(u,v)
      let length=size*age*(.91+.25*rand())
      const lean=length*(.06+rand()*.376)
      let xx=u+lean*cos(a),zz=v+lean*sin(a)
      const w=length*(.179+.164*age)
      // In a crowded flush late arrivals bend into the free space.
      for(const b of heads){
        const dx=xx-b.x,dz=zz-b.z,dh=base+length-b.y
        const d=Math.hypot(dx,dz),span=b.r+w
        if(d>span*1.07||Math.abs(dh)>span*.64)continue
        const side=Math.atan2(dz,dx)
        const shift=Math.min(span*1.076-d,w*.72)
        xx+=shift*cos(side)
        zz+=shift*sin(side)
        if(d+shift<span)length=Math.min(length,Math.max(.63*length,b.y-base-span*.628))
      }
      const h=base+length
      heads.push({x:xx,y:h,z:zz,r:w})
      crowns.push({tip:v3(xx,h,zz),w})
      const neck=w*(.065+.034*rand()),speck=.84+rand()*.24
      const p=[u+.42*(xx-u)+lean*.19*cos(a+.93),base+length*.46,v+.42*(zz-v)+lean*.19*sin(a+.93)]
      const stipe=stems.count
      stem(stems,[[u,base-.018,v,neck*1.67],[u+.044*lean*cos(a),base+.111*length,v+.044*lean*sin(a),neck*1.23],
        [p[0],p[1],p[2],neck*.923],[xx-.01*length,h-.191*length,zz,neck*.91],
        [xx,h+.13*w,zz,neck*1.35]],bone.clone().multiplyScalar(speck),rand,17,26/length,.057)
      for(let j=stipe;j<stems.count;j++){
        const height=(stems.p[j*3+1]-base)/length
        const stain=1-smooth(-.035,.307,height)
        const crown=smooth(.738,.96,height)
        stems.c[j*3]*=1-.46*stain-.16*crown
        stems.c[j*3+1]*=1-.61*stain-.21*crown
        stems.c[j*3+2]*=1-.69*stain-.27*crown
      }
      for(let j=0;j<8;j++){
        const s=j*.785,b=.19+rand()*.47
        const reach=b*w
        const bx=u+reach*cos(s),bz=v+reach*sin(s)
        stem(stems,[[u,base+.33*w,v,neck*.171],[u+.44*reach*cos(s),base+.01,v+.44*reach*sin(s),neck*.107],
          [bx,floorY(bx,bz)+.001,bz,.0002]],baseColor.clone().lerp(bone,.54+rand()*.42),rand,3,6,.086)
      }
      const start=caps.count
      const capH=w*(1.67-1.024*age),tilt=(rand()-.5)*.66
      const tint=(amber?old:color(0xc9a475)).clone().lerp(amber?fresh:color(0xffefd8),.12+rand()*.62)
      const point=(f:number,t:number)=>{
        const p=sin(f*PI*(.511+.037*(1-age)))
        const wav=(.045*cos(5*t+a)+.044*sin(3*t-a)+.018*sin(7*t))*p*p
        const ridges=.019*(sin(28*t+.338*f)+.33*sin(46*t-a))*f*f
        const profile=.66-.816*(1-cos(f*PI*.5))+.083*Math.exp(-f*f*43)
        const r=w*p*(1+wav+ridges)
        return v3(xx+r*cos(t),h+capH*profile+w*(wav+ridges+p*sin(t)*tilt+.026*cos(t*2)*f),zz+r*sin(t))
      }
      const lip:T.Vector3[]=[]
      for(let j=0;j<=steps;j++){
        const f=j/steps
        for(let k=0;k<n;k++){
          const t=k/n*2*PI
          const b=point(f,t)
          colorAt.copy(tint).lerp(bone,smooth(.18,.93,f)*.235+smooth(.827,1,f)*.53)
          const light=.71+.159*rand()+.41*f-.18*(k%4===0?1:0)*smooth(.21,.89,f)
          caps.vertex(b,colorAt.multiplyScalar(light),.5+.47*(b.x-xx)/w,.5+.47*(b.z-zz)/w)
          if(j===steps)lip.push(b)
        }
        if(j)caps.connect(start+(j-1)*n,n,true)
      }
      // The gills reach over the slightly rolled margin. Shorter secondary
      // folds end partway towards the slender stem.
      const g=ribs.count
      for(let j=0;j<=folds;j++){
        const u=j/folds
        for(let k=0;k<n;k++){
          const rim=lip[k]
          const fold=k%4===0?smooth(.045,k%8===0?.35:.68,u):k%4===2?.79*smooth(.51,.87,u):.067
          const dip=sin(PI*u)*w*(.041+.205*fold)
          const rip=w*.061*sin(PI*u)*sin(k*PI/14+a)
          const y=h+.166*w+(rim.y-h-.166*w)*u-dip+rip
          const shade=.29+u*.42+fold*.54
          const curved=u+.034*sin(PI*u)
          ribs.point(xx+(rim.x-xx)*curved,y,zz+(rim.z-zz)*curved,colorAt.copy(bone).multiplyScalar(shade),k/n,u)
        }
        if(j)ribs.connect(g+(j-1)*n,n,true)
      }
    }
  }
  const cap=reliefMap(512,(u,v,r)=>{
    const x=(u-.5)*2,y=(v-.5)*2
    const t=Math.atan2(y,x),d=Math.hypot(x,y)
    const radial=Math.sin(28*t+.26*d+.19*noise(41*u,41*v))
    const fibre=smooth(.129,.94,d)*(.53+.47*radial)**3
    const b=r()*.35+.31*noise(x*32,y*32)+.34*noise(x*12,y*12)
    const stria=noise(t*64,d*4)*smooth(.16,.76,d)
    const dots=smooth(.724,.852,b)
    const c=171+78*b+48*stria-43*fibre+32*dots
    return [c+25,c+13*dots,c-13+31*dots,68*b+83+54*stria-48*fibre+dots*38]
  })
  const stripes=reliefMap(192,(u,v,r)=>{
    const fiber=.6*noise(17*u,4*v,17,4)+.4*noise(41*u,9*v,41,9)
    const l=184+64*fiber+25*r()
    return [l+15,l,l-12,166*fiber+42*r()]
  })
  const capMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.336,side:T.DoubleSide,...cap,normalScale:slope(1.31)})
  const stemsMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,side:T.DoubleSide,...stripes,normalScale:slope(.62)})
  const gillsMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.59,side:T.DoubleSide,...stripes,normalScale:slope(.94)})
  // Thin, translucent flesh picks up part of the light from the far side.
  for(const mat of [capMaterial,stemsMaterial,gillsMaterial]){
    mat.customProgramCacheKey=()=>'fungalTissue'
    mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',/*glsl*/`
        #include <lights_physical_pars_fragment>
        void tissueLight(const in IncidentLight light, const in vec3 point, const in vec3 n,
          const in vec3 eye, const in vec3 nc, const in PhysicalMaterial m, inout ReflectedLight lit){
          RE_Direct_Physical(light,point,n,eye,nc,m,lit);
          float wrap=max(0.,.24-dot(n,light.direction));
          lit.directDiffuse+=light.color*m.diffuseColor*vec3(.39,.256,.14)*wrap*RECIPROCAL_PI;
        }
        #undef RE_Direct
        #define RE_Direct tissueLight
      `)
    }
  }
  const root=new T.Group()
  const regions:{crowns:Cluster['crowns'],detail:boolean,parts:ReturnType<typeof shell>[]}[]=[]
  // Keep the paired rims watertight when the entire cap is only a few
  // pixels across. The distant surface reuses the macro normals and UVs.
  function shell(mesh:T.Mesh,rows:number[]){
    const near=mesh.geometry,far=new T.BufferGeometry()
    for(const [name,attribute] of Object.entries(near.attributes))far.setAttribute(name,attribute)
    const faces:number[]=[]
    const stride=n*(rows[rows.length-1]+1)
    for(let i=0;i<near.attributes.position.count;i+=stride){
      for(let j=1;j<rows.length;j++){
        const base=i+n*rows[j-1],next=i+n*rows[j]
        for(let k=0;k<n;k+=2){
          const l=(k+2)%n
          faces.push(base+k,base+l,next+k,base+l,next+l,next+k)
        }
      }
    }
    far.setIndex(faces)
    far.boundingSphere=near.boundingSphere
    return {mesh,near,far}
  }
  function build(){
    for(const {caps,stems,ribs,crowns} of clusters){
      const cap=shell(caps.mesh(capMaterial,true,'Caps'),[0,2,5,8,11,13,15,steps])
      const gills=shell(ribs.mesh(gillsMaterial,false,'Gills'),[0,3,6,9,folds])
      root.add(cap.mesh,stems.mesh(stemsMaterial,false,'Stipes'),gills.mesh)
      regions.push({crowns,detail:false,parts:[cap,gills]})
    }
    return root
  }
  function update(day:number,camera:T.Camera){
    for(const region of regions){
      const magnification=camera.projectionMatrix.elements[5]/(region.detail?.039:.046)
      region.detail=region.crowns.some(({tip,w})=>tip.distanceToSquared(camera.position)<(magnification*w)**2)
      for(const level of region.parts)level.mesh.geometry=region.detail?level.near:level.far
    }
    const glow=(1-day)*(1-day)
    stemsMaterial.emissive.set(0xa6deb5).multiplyScalar(.114*glow+.008)
    gillsMaterial.emissive.set(0x92e4a8).multiplyScalar(.387*glow+.022)
    capMaterial.emissive.set(0xf8a148).multiplyScalar(.079*glow+.016)
  }
  return {flush,build,update}
}
