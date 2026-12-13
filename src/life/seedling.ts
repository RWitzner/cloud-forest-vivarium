import * as T from 'three'
import { color, noise, reliefMap, slope, Surface, v3 } from '../world/craft'
import { transmission } from '../world/botany/surface'
import { clamp, mix, smooth } from '../world/terrain'
import type { Shoot } from './cycles'

const {cos,sin,PI,abs}=Math

/** A blade in two states. Its halves unfold around the central rib and
 * the tip uncurls while the two margins still touch at the base. */
function blade(folded:boolean){
  const s=new Surface()
  const pale=color(0xf5edbd),deep=color(0xa6c179),shine=color(0xffeb93)
  const tint=new T.Color()
  const m=28,n=16
  for(let i=0;i<=m;i++){
    const u=i/m,c=sin(PI*u)
    const p=smooth(.054,.254,u)
    const taper=sin(clamp((u-.086)/.914)*PI)**.754
    for(let j=0;j<=n;j++){
      const v=2*j/n-1,r=abs(v)
      const wave=sin(u*37+v*2+sin(u*17+2.6*v))*.012+sin(u*151+v*4.68)*.012
      const w=.017*(1-p)+.275*(1.243-.574*u)*taper*(1+wave)
      const vein=.009*(1-smooth(0,.19,r))*(1-u*.89)
      const flute=.019*c*sin(u*PI*11.54-v*v*1.72+v*.54)*r
      const fold=folded?1.32-.33*u:-.181-.35*r+.16*sin(1+u*5)
      const side=-v*w*cos(fold)+.038*sin(u*4)*u*u
      const bulge=folded?.072:.241
      const along=folded?u*(1-.304*u**4):u
      const h=bulge*c+(folded?.391*u**4:.116*u)+w*r*sin(fold)
        +(.147*v*Math.sqrt(u*(1-u))*.48*sin(2.31+5*u)+flute)*p+vein
      tint.copy(deep).lerp(pale,.264+.33*u).lerp(shine,(1-p+vein*63)*.71)
      tint.multiplyScalar((.89+.152*noise(u*8,v*6))*(.91+.18*r**3+.2*c))
      s.point(side,h,along,tint,j/n,u)
    }
    if(i)s.connect((i-1)*(n+1),n+1)
  }
  return s.geometry()
}

export function blades(){
  const leaves=blade(false),folded=blade(true)
  leaves.morphAttributes.position=[folded.attributes.position]
  leaves.morphAttributes.normal=[folded.attributes.normal]
  const coat=reliefMap(384,(x,y,r)=>{
    const u=abs(2*x-1)
    const costa=1-smooth(.003,.018+.032*(1-y),u)
    const offset=.036*noise(17*x,25*y)
    const a=PI*(6.7*y-.281*u-.411*u*u+.48*offset+.11*x)
    const veins=(1-smooth(.01,.136,abs(sin(a))))*(1-u*.52)
    const net=1-smooth(.01,.327,abs(sin(6*a+2.76*noise(x*32,y*50)+19*x)))
    const speckle=noise(41*x,88*y)*.68+r()*.32
    const tissue=noise(15*x,24*y)*(.26+.23*u)+.47*speckle+.156*r()
    const freckles=smooth(.736,.835,speckle)*smooth(.33,.86,u)
    const halo=.42*smooth(.87,1,u)
    const g=148+14*halo+102*tissue+33*veins+13*net+72*costa
    return [g+27*veins+24*costa+29*halo,g+5-67*freckles,g-14-61*freckles,
      42*tissue+62*speckle+47*veins+108*costa+16*net+28*r()]
  })
  const mat=new T.MeshStandardMaterial({vertexColors:true,...coat,normalScale:slope(1.47),
    roughness:.374,side:T.DoubleSide})
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',`
      #include <lights_physical_pars_fragment>
      const vec3 vTissue=vec3(1.06,0.,0.);
      const float thinLeaf=.81;
      ${transmission}
    `)
  }
  const growth=new T.Mesh(leaves,mat)
  const living=new T.InstancedMesh(leaves,mat,64)
  // Three allocates the texture with the current draw count on first use.
  // Reserve every row before an empty or sparse generation changes the count.
  living.setMorphAt(0,growth)
  living.setColorAt(0,new T.Color())
  living.frustumCulled=false;living.receiveShadow=living.castShadow=true
  living.name='Unfolding seedlings'
  const tint=new T.Color(),bladeObj=new T.Object3D()
  const flush=color(0xcc622a),gold=color(0xc9e350),leaf=color(0x84b43e),lime=color(0xaab93d)
  const umber=color(0x94613c),straw=color(0xcc9d42)
  const nodes=[v3(.036,.4,-.052),v3(0,.777,0)]
  const addPair=(i:number,shoot:Shoot,parent:T.Matrix4)=>{
    for(let k=0;k<4;k++){
      const upper=k>>1,side=k%2
      const phase=shoot.id*93.176+k*16.59
      const age=shoot.stage-.014*(side+sin(phase))-(upper?.29:0)
      const open=smooth(.045,.427,age)
      const growthRate=smooth(.009,.551,age)
      const vigor=.935+.109*sin(phase)
      const size=(upper?.19:.134)+growthRate*(upper?.35:.51)
      bladeObj.position.copy(nodes[upper])
      const reach=size*vigor
      const azimuth=side*PI+upper*1.68+.082*sin(phase)
      const relax=upper?.203+.186*sin(phase*1.21):-.03+.16*cos(phase)
      const spent=smooth(.99,1.326,age+upper*.23)
      const elevation=mix(1.119+.084*side,relax,open)-spent*(upper?.85:.468)
      bladeObj.rotation.set(-elevation,azimuth,.16*open*cos(phase*1.48),'YXZ')
      bladeObj.scale.set(reach*(.44+.51*open)*(upper?.85:1.04),reach*.89,reach)
      bladeObj.updateMatrix()
      bladeObj.matrix.premultiply(parent)
      growth.morphTargetInfluences![0]=1-open+spent*.35
      const index=i*4+k
      living.setMorphAt(index,growth)
      living.setMatrixAt(index,bladeObj.matrix)
      tint.copy(upper?flush:gold).lerp(upper?gold:lime,smooth(.08,.38,age))
        .lerp(leaf,smooth(.35,.91,age)).lerp(straw,smooth(0,.64,spent))
        .lerp(umber,smooth(.65,1,spent)).multiplyScalar(vigor+.123)
      living.setColorAt(index,tint)
    }
  }
  function finish(count:number){
    living.count=count*4
    living.instanceMatrix.needsUpdate=true
    living.instanceColor!.needsUpdate=true
    living.morphTexture!.needsUpdate=true
  }
  return {living,addPair,finish}
}

