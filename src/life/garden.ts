import * as T from 'three'
import { color, grain3, noise, radialMask, reliefMap, slope, stem, Surface, v3 } from '../world/craft'
import { clamp, floorY, mix, random, smooth } from '../world/terrain'
import { fruitPosition, type Climate, type Litter, type Understory } from './cycles'
import { transmission } from '../world/botany/surface'
import { drape, expansion, type CrownLeaf } from './abscission'
import { blades } from './seedling'
import { triangleIndex } from '../world/surfaces'
import { leafGrain } from '../world/material'
import { lengthOf, tornEdge, veinAt, widthAt } from './leaf'

const {sin,cos,PI}=Math

function leafSkin(){
  const grain=leafGrain()
  const material=new T.MeshStandardMaterial({...grain,normalScale:slope(1.96),roughness:.65,vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float age,scar; varying float consumption,tear;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nconsumption=age;tear=scar;')
    shader.fragmentShader='varying float consumption,tear;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`
        #include <map_fragment>
        float d = min(vMapUv.x,1.-vMapUv.x);
        float ink=texture2D(map,vMapUv).g;
        float damage = ink*.456+.67*d+.036;
        float boundary=damage-consumption*.295-.55*smoothstep(.907,.997,consumption);
        float edge=tear+.039*(ink-.371);
        // Even fresh margins have fine teeth and fibres between the veins.
        float tooth=sin(vMapUv.y*136.1+ink*2.7)*.006+.012*(1.-ink);
        if(d<tooth || boundary<0. || edge<0.) discard;
        diffuseColor.rgb*=mix(vec3(.44,.26,.12),vec3(1.),smoothstep(0.,.062,boundary));
        diffuseColor.rgb*=mix(vec3(2.35,1.76,1.09),vec3(1.),smoothstep(.0,.014,edge));
      `).replace('#include <lights_physical_pars_fragment>',`
        #include <lights_physical_pars_fragment>
        const vec3 vTissue=vec3(.813,0.,0.);
        const float thinLeaf=.79;
        ${transmission}
      `)
  }
  return material
}

function foliageLayer(seed:number,capacity:number,material:T.MeshStandardMaterial,canopy=false) {
  const geo=new T.BufferGeometry()
  const leaves=new T.Mesh(geo,material)
  leaves.name=canopy?'Leaves on the branch':'Fallen leaves'
  leaves.castShadow=canopy
  leaves.receiveShadow=true
  leaves.frustumCulled=false
  const nr=29,nc=13,n=capacity*nr*nc
  const pos=new T.BufferAttribute(new Float32Array(n*3),3)
  const tint=new T.BufferAttribute(new Float32Array(n*3),3)
  const age=new T.BufferAttribute(new Float32Array(n),1)
  const lift=new T.BufferAttribute(new Float32Array(n),1)
  const scar=new T.BufferAttribute(new Float32Array(n),1)
  const uv=new T.BufferAttribute(new Float32Array(n*2),2)
  const triangles:number[]=[]
  for(let i=0;i<capacity;i++)for(let j=0;j<nr;j++)for(let k=0;k<nc;k++){
    const a=i*nr*nc+j*nc+k
    uv.setXY(a,k/(nc-1),j/(nr-1))
    if(j&&k)triangles.push(a-nc-1,a-nc,a,a-nc-1,a,a-1)
  }
  geo.setAttribute('position',pos);geo.setAttribute('color',tint)
  geo.setAttribute('uv',uv);geo.setAttribute('age',age);geo.setIndex(triangles)
  geo.setAttribute('scar',scar);geo.setAttribute('lift',lift)
  // The draw buffer is shared, but each leaf owns its patch of normals.
  // A single fluttering blade should not rebuild all of the litter.
  const normal=new T.BufferAttribute(new Float32Array(n*3),3)
  geo.setAttribute('normal',normal)
  const faces=new T.Uint16BufferAttribute(triangles.slice(0,6*(nr-1)*(nc-1)),1)
  const slots=Array.from({length:capacity},(_,i)=>{
    const shape=new T.BufferGeometry(),a=3*i*nr*nc,b=a+3*nr*nc
    shape.setAttribute('position',new T.BufferAttribute(pos.array.subarray(a,b),3))
    shape.setAttribute('normal',new T.BufferAttribute(normal.array.subarray(a,b),3))
    shape.setIndex(faces)
    return {shape,item:undefined as Litter|undefined,revision:-1}
  })
  const rust=color(0xd56316),dry=color(0xd89a42),dark=color(0x522e19),bright=color(0x97a443)
  const leaf=new T.Color(),local=new T.Color()
  const bronze=color(0xcb5b22),sap=color(0x9abb46),straw=color(0xbdb14a)
  function update(items:Litter[],rain:number,time:number) {
    let m=0,dirty=false
    material.roughness=.71-rain*.36
    for(const f of items) {
      if(f.kind!=='leaf')continue
      const attached=canopy?f as CrownLeaf:undefined
      if(attached&&attached.stage<.032)continue
      const slot=slots[m]
      // Stagger slow changes in pigment and shrinkage. Track a falling
      // blade or one lifted by a passing woodlouse on every frame.
      const moving=!canopy&&(f.height>0||f.motion?.supports)
      const revision=Math.floor(time*5+Math.abs(f.id)%5*.2)
      if(!moving&&slot.item===f&&slot.revision===revision){m++;continue}
      slot.item=f
      slot.revision=moving?-1:revision
      dirty=true
      const rand=random(seed^Math.imul(f.motion?Math.floor(f.wind*91739):f.id,9183))
      const size=lengthOf(f)*(attached?expansion(attached):1)
      const w=size*f.width
      const rx=sin(f.angle),rz=cos(f.angle),phase=f.wind
      const down=attached?1:smooth(0,.16,f.height)
      const xx=f.x,zz=f.z
      const p=down*(f.motion?.pitch??0),r=down*(f.motion?.roll??0)
      const cp=cos(p),sp=sin(p),cr=cos(r),sr=sin(r)
      const curl=rand()*.061+.023
      const sink=smooth(.087,.004,f.amount)*size*.089
      leaf.copy(rust).lerp(dry,rand()).lerp(dark,smooth(1,.17,f.amount)).lerp(bright,clamp(.68-f.ripeness))
      if(f.motion&&f.age<19){
        const spent=leaf.clone()
        const maturity=f.motion.maturity
        // Some blades detach while they still hold chlorophyll. It takes
        // several moist minutes on the ground to leach out the last green.
        const dry=smooth(.55,1,maturity)*(.55+.43*sin(phase*8.3))
        leaf.copy(bronze).lerp(sap,smooth(.06,.38,maturity))
          .lerp(straw,smooth(.19,.62,dry)).lerp(spent,smooth(.38,.91,dry))
          .lerp(spent,smooth(1.7,19,f.age))
      }
      for(let j=0;j<nr;j++) {
        const a=j/(nr-1)
        const weight=widthAt(a)
        const along=size*(a-.5)
        for(let k=0;k<nc;k++) {
          const u=k/(nc-1)*2-1
          const rim=.937+.064*sin(a*12+u*3+phase)+.032*sin(a*35-2.7*u+phase)+.047*rand()
          const s=u*weight*w*rim+size*veinAt(a,phase)
          const reach=along*cp+sp*sr*s
          const x=xx+rx*reach+rz*s*cr,z=zz+rz*reach-rx*s*cr
          const y=(down===1?f.y:mix(floorY(x,z),f.y,down))+f.height+.006
            +size*(.024*(1-Math.abs(u)**.72)+curl*Math.pow(2*a-1,4)+.034*(1+sin(a*17+phase))*u*u*weight)
            +weight*size*.013*(.6+.4*sin(PI*20*a+u*5))*u*u
            +s*sr*cp-along*sp
          local.copy(leaf).multiplyScalar((.59+.42*rand())*(1-.43*u*u))
          const i=m*nr*nc+j*nc+k
          const rest=y-sink,shells=f.motion?.supports
          const raised=shells?drape(shells,x,z,rest):rest
          pos.setXYZ(i,x,raised,z)
          lift.setX(i,raised-rest)
          tint.setXYZ(i,local.r,local.g,local.b)
          age.setX(i,1-f.amount)
          scar.setX(i,f.bites?tornEdge(f,(x-xx)/size,(z-zz)/size):.19)
        }
      }
      slot.shape.computeVertexNormals()
      m++
    }
    const count=6*m*(nr-1)*(nc-1)
    if(!dirty&&geo.drawRange.count===count)return
    geo.setDrawRange(0,count)
    pos.needsUpdate=tint.needsUpdate=age.needsUpdate=scar.needsUpdate=normal.needsUpdate=true
  }
  return {leaves,update}
}

/** A split fig. The seed-bearing surface curves into the fruit and each
 * pale pip protrudes separately from the irregular pulp. */
function fig(seed:number) {
  const shell=new Surface(), flesh=new Surface(),r=random(seed)
  const amber=color(0xffad39),plum=color(0x82203d),mahogany=color(0x411c2b)
  const green=color(0x879234),russet=color(0xe08738)
  function peel(a:number,t:number,c:T.Color){
    const m=noise(7*cos(a),5*t+sin(a))
    const blush=.31+.4*smooth(.16,.76,t)+.144*m+.177*sin(3*a+4*t)
    return c.copy(russet).lerp(plum,blush).lerp(mahogany,.157+.27*m+.28*t*t)
      .lerp(green,1-smooth(.019,.181,t)).multiplyScalar(.976+.26*m+.096*sin(9*a+.69*t))
  }
  const pulp=color(0xe44427),pith=color(0xffce8a),seedCoat=color(0xffde90)
  const n=112,rows=27
  const rip=(a:number)=>.828+.097*sin(a*3)+.018*sin(a*9)+.015*sin(a*15+.72)
    +.19*Math.pow(.5+.5*cos(a*3+.97),18)+.068*(noise(13*cos(a),13*sin(a))-.5)
  const outline=(a:number,t:number)=>{
    const angle=.88+(PI-.88)*t+(rip(a)-.88)*(1-t)**4
    const fold=grain3(9*cos(a),9*sin(a),t*11)-.5
    const rad=.494*sin(angle)*(1+.032*sin(9*a+.61*t)+.013*sin(a*19+t*7)+.033*fold)
    return v3(rad*cos(a),.399+.46*cos(angle)+.016*sin(a*3)*(1-t),rad*sin(a))
  }
  const muscle=(a:number,u:number)=>{
    const q=outline(a,0)
    q.x=q.x*u+.022*(1-u);q.z=q.z*u-.013*(1-u)
    const curl=grain3(q.x*29,q.z*29,u*2)
    const fibre=sin(23*a+3*u+.63*sin(a*9+u*5))
    const capillary=sin(32*a-4*u+.7*sin(a*8))
    const edge=smooth(.779,1,u)
    q.y=mix(.638,q.y,u*u*.37+.63*edge)+sin(PI*u)*((.009*fibre+.006*capillary)*smooth(.08,.31,u)+.046*(curl-.56))
    return q
  }
  const pigment=new T.Color()
  for(let j=0;j<=rows;j++){
    const t=(j/rows)**1.37
    for(let i=0;i<=n;i++){
      const a=i/n*2*PI,p=outline(a,t)
      const m=noise(p.x*6+4*t,p.z*6)
      peel(a,.187+.813*t,pigment).multiplyScalar((.956+.117*r())*(1.173-.31*t))
      pigment.lerp(pith,(1-smooth(.003,.051,t))*(.67+.29*m))
      shell.vertex(p,pigment,i/n,t)
    }
    if(j)shell.connect((j-1)*(n+1),n+1)
  }
  for(let j=0;j<=32;j++){
    const u=j/32
    for(let i=0;i<=n;i++){
      const a=i/n*2*PI,p=muscle(a,u)
      const rib=.5+.5*sin(a*23+3*u+.63*sin(a*9+u*5))*smooth(.08,.25,u)
      const density=.53*r()+.47*noise(p.x*51,p.z*51)
      const cream=.14*rib+.157*density+smooth(.764,.955,u)*.621
      pigment.copy(pulp).lerp(pith,cream).lerp(plum,(.63-.48*rib)*(1-u)+.51*(1-smooth(.03,.24,u)))
      flesh.vertex(p,pigment.multiplyScalar(.58+.67*density+.24*rib),p.x+.5,p.z+.5)
    }
    if(j)flesh.connect((j-1)*(n+1),n+1)
  }
  // Sunken seeds, the translucent red hairs around them and wet pinpricks
  // of juice. Their attachment follows the ridged receptacle underneath.
  for(let i=0;i<314;i++){
    const a=i*2.3999632+.126*r(),u=.079+.787*Math.sqrt(r())
    const p=muscle(a,u),w=.005+.013*r(),pip=r()<.64
    const c=pip?seedCoat.clone().lerp(amber,r()*.71):pulp.clone().lerp(plum,r()*.64)
    const dir=a+.41*(r()-.5),glaze=.73+.63*r()
    const start=flesh.count
    for(let j=0;j<=3;j++) {
      const t=j/3*1.92
      for(let k=0;k<6;k++) {
        const phi=k*PI/3,along=cos(phi)*sin(t)*w*(pip?1.14:1.88),across=sin(phi)*sin(t)*w*.77
        const x=p.x+cos(dir)*along-sin(dir)*across,z=p.z+sin(dir)*along+cos(dir)*across
        const y=p.y+w*(cos(t)*.98+.088)+.124*along
        flesh.point(x,y,z,pigment.copy(c).multiplyScalar((1.21-.193*j)*glaze),.5+x,.5+z)
      }
      if(j)flesh.connect(start+(j-1)*6,6,true)
    }
  }
  const rough=reliefMap(512,(u,v,r)=>{
    const hue=noise(12*u,7*v,12,7),grit=noise(104*u+2*hue,v*46,104,46)
    const bloom=noise(42*u,21*v,42,21)
    const pit=noise(119*u,80*v,119,80)
    const fold=Math.abs(sin(72*PI*u+3.1*hue+bloom*1.4+grit*.493))
    const crease=(1-smooth(.003,.27,fold))*smooth(.25,.68,.67*bloom+.33*grit)
    const spot=smooth(.784,.862,pit*.83+.17*hue)
    const tint=162+51*hue+29*bloom+24*grit+16*r()+.6*spot-76*crease
    return [tint+23*spot,tint-11+48*spot,tint-17+46*spot,79*hue+48*grit+46*r()+30*spot-68*crease]
  })
  const pulpMap=reliefMap(384,(u,v,r)=>{
    const x=u-.5,z=v-.5,a=Math.atan2(z,x),t=Math.hypot(x,z)
    const grain=noise(x*122,z*122)
    const streak=.5+.5*sin(68*a+t*6+2.6*noise(u*24,v*24)+grain)
    const tint=140+34*r()+64*grain+57*streak
    return [tint+18,tint-13,tint-11,149*grain+79*streak+33*r()]
  })
  // Whole fruit taper into the stalk. A small dimple and a crown of
  // bracts close the eye on the downward-facing end of the fig.
  const whole=new Surface()
  // Match each vertex to the torn skin. After contact the neck
  // opens out around the pulp while the side walls take the impact.
  const bands=n,steps=rows
  for(let j=0;j<=steps;j++){
    const t=(j/steps)**1.37,phi=PI*t
    for(let i=0;i<=bands;i++){
      const a=i/bands*PI*2
      const ridge=sin(9*a+.69*t)+.43*sin(19*a+.51*t)
      const neck=smooth(.12,.694,t),eye=smooth(.891,1,t)
      const rad=.458*sin(phi)*(.62+.51*neck)*(1+.029*ridge+.043*cos(3*a+1.6*t))
        +.038*(1-smooth(.056,.16,t))
      const y=.462+.56*cos(phi)-.115*sin(PI*t)*(1-neck)+.043*eye
        +.007*ridge-.014*sin(7*a)*sin(PI*eye)
      peel(a,t,pigment).multiplyScalar(.963+.082*r())
      whole.point(rad*cos(a)+.042*t,y,rad*sin(a)-.036*t*t,pigment,i/bands,t)
    }
    if(j)whole.connect((j-1)*(bands+1),bands+1)
  }
  const rind=shell.geometry(),fruit=flesh.geometry(),intact=whole.geometry()
  rind.morphAttributes.position=[intact.attributes.position]
  rind.morphAttributes.normal=[intact.attributes.normal]
  rind.morphAttributes.color=[intact.attributes.color]
  const skin=new T.InstancedMesh(rind,new T.MeshStandardMaterial({vertexColors:true,roughness:.35,...rough,normalScale:slope(1.92)}),54)
  const harvest=new T.InstancedMesh(intact,skin.material,60)
  const opening=new T.Mesh(rind,skin.material)
  const center=new T.InstancedMesh(fruit,new T.MeshStandardMaterial({vertexColors:true,roughness:.19,...pulpMap,normalScale:slope(1.35)}),54)
  const projection=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({transparent:true,map:radialMask(),opacity:.93,color:0x100902,depthWrite:false}),54)
  const obj=new T.Object3D()
  for(const item of [skin,center,projection,harvest]){
    item.castShadow=item.receiveShadow=item!==projection
    item.frustumCulled=false
    item.name='Wild fig'
  }
  // Probe the same rippled pulp, seeds and collapsing rind that are drawn.
  const fleshSurface=triangleIndex([rind,fruit])
  const fallen=new Map<object,number>()
  function perch(f:object,out:T.Matrix4){
    const i=fallen.get(f)
    if(i===undefined)return
    skin.getMatrixAt(i,out)
    return fleshSurface
  }
  const bruise=new T.Color()
  const ripen=new T.Color(),young=new T.Color(.261,2.1,.42),mature=color(0xece3de)
  function update(litter:Understory,time:number){
    let k=0,m=0
    fallen.clear()
    for(const b of litter.crop){
      const r=b.size*smooth(.0,.833,b.stage)
      if(r<.012)continue
      obj.position.set(b.x,b.y-1.024*r,b.z)
      obj.rotation.set(0,b.angle,0)
      obj.scale.setScalar(r);obj.updateMatrix()
      harvest.setMatrixAt(m,obj.matrix)
      harvest.setColorAt(m++,ripen.copy(young).lerp(mature,smooth(.352,.84,b.stage)))
    }
    for(const b of litter.all){
      if(b.kind!=='fruit')continue
      const r=b.size, fall=b.height
      if(fall>0){
        const {x,y,z,t}=fruitPosition(b)
        const turn=b.wind*.29-b.angle
        obj.rotation.set(t*(.38+.25*cos(b.wind)),b.angle+t*Math.atan2(sin(turn),cos(turn)),t*.14*sin(b.wind),'YXZ')
        obj.scale.setScalar(r)
        obj.position.set(x,y,z).sub(v3(0,.4*r,0).applyQuaternion(obj.quaternion))
        obj.updateMatrix();harvest.setMatrixAt(m,obj.matrix);harvest.setColorAt(m++,mature)
        continue
      }
      const elapsed=time-b.impact
      const bounce=b.impact>0?Math.exp(-elapsed*10)*.087*Math.abs(sin(elapsed*14)):0
      const split=b.impact>0?smooth(0,.122,elapsed):1
      const flatten=.142*sin(PI*split)
      // When the last edible pulp has gone the skin collapses into the moss.
      const residue=smooth(.004,.024,b.amount)
      const y=floorY(b.x,b.z)-r*.078*(1-residue)
      const tilt=.38+.25*cos(b.wind)
      obj.position.set(b.x,y+bounce+r*.011,b.z)
      obj.rotation.set(tilt,b.wind*.29,.14*sin(b.wind),'YXZ')
      const w=r*(.87+.13*b.amount)*(.28+.72*residue)
      obj.scale.set(w*(1+.45*flatten),r*(.58+.42*b.amount)*(.038+.962*residue)*(1-flatten),w*(1+.45*flatten))
      obj.position.add(v3(0,.39*obj.scale.y,0).sub(v3(0,.39*obj.scale.y,0).applyQuaternion(obj.quaternion)))
      obj.updateMatrix()
      fallen.set(b,k)
      opening.morphTargetInfluences![0]=1-split
      skin.setMorphAt(k,opening)
      skin.setMatrixAt(k,obj.matrix)
      if(split<1){
        obj.scale.x*=.486+.514*split
        obj.scale.z*=.486+.514*split
        obj.scale.y*=1+.14*(1-split)
        obj.updateMatrix()
      }
      center.setMatrixAt(k,obj.matrix)
      bruise.setRGB(1,.79+.21*b.amount,.73+.27*b.amount).multiplyScalar(.17+b.amount*.87)
      skin.setColorAt(k,bruise);center.setColorAt(k,bruise)
      obj.position.set(b.x,y+.012,b.z)
      obj.rotation.set(-PI/2,0,0)
      obj.scale.setScalar(1.71*w);obj.updateMatrix()
      projection.setMatrixAt(k++,obj.matrix)
    }
    if(skin.morphTexture)skin.morphTexture.needsUpdate=true
    for(const f of [skin,center,projection,harvest]){
      f.count=f===harvest?m:k
      f.instanceMatrix.needsUpdate=true
      if(f.instanceColor)f.instanceColor.needsUpdate=true
    }
  }
  return {skin,center,projection,harvest,update,perch}
}

/** Compact fragments return to the litter. Fold the long axis and break
 * up the ends into the individual crumbs of damp soil held together. */
function pellet(){
  const s=new Surface(),r=random(91344)
  const umber=color(0x392012), fibre=color(0x996039), dark=color(0x211c11)
  for(let i=0;i<18;i++){
    const n=i?5:12,rows=i?4:11
    const x=i?r()*1.47-.74:0, a=r()*PI*2
    const y=i?cos(a)*(.34-.15*Math.abs(x)):0,z=i?sin(a)*.416:0
    const w=i?.072+.18*r():1
    const c=umber.clone().lerp(fibre,i?r()**3*.67:.23).lerp(dark,r()*.58)
    const start=s.count
    for(let j=0;j<=rows;j++){
      const b=j/rows*PI,dc=cos(b)
      const aX=x+w*dc
      for(let k=0;k<n;k++){
        const f=-k*PI*2/n
        const thick=w*(.78+.38*r())*sin(b)**.72
        const top=y+.48*cos(f)*thick+.051*sin(aX*7)
        const side=z+.57*sin(f)*thick+.123*sin(aX*3)
        const pigment=c.clone().multiplyScalar((.51+.96*r())*(.63+.58*smooth(-.04,.42,top)))
        s.point(aX,top,side,pigment,aX+side,top+side)
      }
      if(j)s.connect(start+(j-1)*n,n,true)
    }
  }
  const dust=reliefMap(64,(u,v,r)=>{
    const k=107+148*r()
    return [k,k-14,k-30,237*r()]
  })
  return new T.InstancedMesh(s.geometry(),new T.MeshStandardMaterial({...dust,vertexColors:true,roughness:.827,normalScale:slope(1.56)}),200)
}

interface Visitor {x:number,y:number,z:number,size:number}
type Support=(x:number,z:number)=>number
function sprouts(seed:number) {
  const s=new Surface(),r=random(seed),stalk=color(0x81963e)
  stem(s,[[0,-.013,0,.026],[.036,.4,-.052,.017],[0,.777,0,.011],[-.008,.819,.012,.001]],stalk,r,7,13)
  const living=new T.Group(), foliage=blades()
  const stems=new T.InstancedMesh(s.geometry(),new T.MeshStandardMaterial({vertexColors:true,roughness:.47}),16)
  stems.name='New stems'
  stems.frustumCulled=false;stems.receiveShadow=stems.castShadow=true
  living.add(stems,foliage.living)
  const castings=pellet()
  castings.receiveShadow=true
  castings.frustumCulled=false
  const obj=new T.Object3D()
  const axis=v3(),rot=new T.Quaternion()
  function update(litter:Understory,visitors:Visitor[],support:Support){
    let k=0
    for(const shoot of litter.shoots){
      obj.position.copy(shoot)
      const growth=.47*smooth(.02,.38,shoot.stage)+.53*smooth(.28,.83,shoot.stage)
      const wilt=smooth(1.198,1.422,shoot.stage)
      const f=shoot.size*growth*(1-smooth(1.32,1.43,shoot.stage))
      if(f<.001)continue
      let bend=0
      for(const b of visitors){
        const dx=shoot.x-b.x,dz=shoot.z-b.z
        if(b.y>shoot.y+f+.035||b.y<shoot.y-.48)continue
        const width=b.size*.39+f*.42
        const pressure=1-smooth(width*.36,width*1.35,Math.hypot(dx,dz))
        if(pressure>bend){
          axis.set(dz,0,-dx).normalize()
          bend=pressure
        }
      }
      obj.rotation.set(.06+wilt*.23,shoot.yaw,wilt*.178,'YXZ')
      if(bend>0)obj.quaternion.premultiply(rot.setFromAxisAngle(axis,1.18*bend))
      const stretch=mix(.86,1,smooth(.17,.48,shoot.stage))
      obj.scale.set(f*stretch,f*(1-bend*.51)*(1-wilt*.23),f*stretch);obj.updateMatrix()
      foliage.addPair(k,shoot,obj.matrix)
      stems.setMatrixAt(k++,obj.matrix)
    }
    stems.count=k;stems.instanceMatrix.needsUpdate=true
    foliage.finish(k)
    k=0
    for(const t of litter.traces)if(t.type==='casting'){
      const r=(.015+.0027*sin(73*t.time))*Math.sqrt(t.strength)
      obj.position.set(t.x,support(t.x,t.z)+r*.203,t.z)
      obj.rotation.set(t.time*5.2,t.time*13,.217*sin(t.time),'YXZ')
      obj.scale.set(r,r*(.77+.22*sin(t.time)),r)
      obj.updateMatrix();castings.setMatrixAt(k++,obj.matrix)
    }
    castings.count=k;castings.instanceMatrix.needsUpdate=true
  }
  return {living,castings,update}
}

export function garden(seed:number,branchCount:number){
  const root=new T.Group()
  const litter=foliageLayer(seed,54,leafSkin()), figs=fig(seed),newGrowth=sprouts(seed)
  const crown=foliageLayer(seed,branchCount,litter.leaves.material,true)
  root.add(crown.leaves,litter.leaves,figs.skin,figs.center,figs.projection,figs.harvest,newGrowth.living,newGrowth.castings)
  function update(ecology:Understory,weather:Climate){
    litter.update(ecology.all,weather.rain,weather.time)
    crown.update(ecology.blades,weather.rain,weather.time)
    figs.update(ecology,weather.time)
  }
  return {root,leaves:litter.leaves,update,underfoot:newGrowth.update,perch:figs.perch}
}
