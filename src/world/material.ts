import * as T from 'three'
import { clamp, mix, random, smooth } from './terrain'
import { noise, reliefMap, slope } from './craft'

// Broken leaf fragments and intact blades share their veins and pores.
let veins:ReturnType<typeof reliefMap>|undefined
export function leafGrain(){
  const {sin,PI}=Math
  return veins??=reliefMap(512,(u,v,r)=>{
    const x=Math.abs(u*2-1)
    const phase=v*10.54-x*(.77+.53*v)-x*x*.31+.14*noise(u*8,v*6)+.026*noise(u*43,v*83)
    const n=noise(u*13,v*21),scar=noise(u*27,v*57),pore=noise(159*u,v*209)
    const band=Math.exp(-((sin(phase*PI)*7)**2))*(1-.48*x)
    const net=Math.exp(-((sin(phase*PI*4-u*6+noise(u*56,v*128)*1.5)*3)**2))
    const rib=1-smooth(.005,.023*(1.41-.76*v),x)
    const veins=.71*band+.31*net+rib*.95
    const speckle=smooth(.59,.79,.38*scar+.27*n+.35*pore)
    const age=.21+.29*scar+.34*n+.14*r()+.21*pore
    const l=58+167*age+veins*91-141*speckle
    return [l+15,l-5-5*speckle,l-22,56*n+86*age+70*veins+39*r()-86*speckle]
  })
}

function woodGrain(){
  return reliefMap(768,(x,y,r)=>{
    const knot=noise(x*6,y*6,6)
    const flake=noise(x*47,y*46,47,46)
    const scab=noise(x*127,y*133,127,133)
    const flow=x+(knot-.5)*.047+.0125*noise(x*32,y*18,32,18)+.003*scab+.008*flake
    const grain=noise(flow*26,y*4,26,4)
    const fibre=noise(flow*114,y*9,114,9)
    const hair=noise(flow*251,y*41,251,41)
    const pore=r()
    // Narrow splits follow the long grain, interrupted by torn-away scales.
    // Their paler rolled edges catch the light even in a wet patch.
    const seam=Math.abs(noise(flow*30,y*3,30,3)-.45+.063*(hair-.5)+.047*(pore-.5))
    const depth=smooth(.25,.68,grain*.56+fibre*.17+flake*.27)
    const fissure=(1-smooth(.008,.066,seam))*depth
    const edge=(1-smooth(.003,.051,Math.abs(seam-.077)))*depth
    const channel=(1-smooth(.09,.26,grain*.72+fibre*.28))
    const spall=smooth(.617,.79,flake*.53+knot*.25+scab*.14+pore*.08)
    const salt=smooth(.65,.756,noise(x*11,y*11,11)*.4+scab*.23+flake*.17+pore*.2)
    const level=clamp(.17+.32*grain+.21*fibre+.19*hair+.24*flake+.17*(pore-.5)-.48*fissure-.27*channel+.15*edge)
    const b=242*level+spall*49
    return [b+17+salt*13,b+7+spall*13+salt*71,b-2+salt*65,level*229+spall*18+salt*20]
  })
}

function graniteGrain(){
  return reliefMap(512,(x,y,r)=>{
    const n=noise(x*7,y*7,7)
    const w=noise(x*15,y*21,15,21)
    const a=noise((x+.056*w)*36,(y+.06*n)*47,36,47)
    const b=noise(x*110,y*110,110)
    const l=clamp(.19*n+.16*a+.37*b+.28*r())
    const m=79+139*l+smooth(.78,.97,a)*46
    return [m+9*w,m+6*n,m,196*l+53*r()]
  })
}

function humus(){
  return reliefMap(512,(x,y,r)=>{
    const n=noise(x*21,y*21,21)
    const w=noise(x*46,y*46,46)
    const clumps=noise(x*103,y*103,103)
    const p=r()
    const b=clamp(.14*n+.23*w+.27*clumps+.21*noise(x*214,y*214,214)+.29*p-.06)
    const pore=255*clamp(.09+1.43*(b-.16))
    return [pore+5,pore+3,pore-9,b*237]
  })
}

/** Crumbled bark, fibres and aggregate in a repeating patch of peat.
 * Deposit the individual fragments on top of one another. Each one has
 * a dark contact margin around a lighter crown that catches grazing light. */
function duff(){
  const n=768,rand=random(604122)
  const profile=new Float32Array(n*n),hue=new Float32Array(n*n)
  for(let i=0;i<9100;i++){
    const x0=rand()*n,y0=rand()*n,a=rand()*6.28,ca=Math.cos(a),sa=Math.sin(a)
    const thin=rand()<.096, len=thin?5+rand()*22:1+9*rand()**2
    const width=thin?.44+rand()*.84:len*(.31+.64*rand())
    const bend=(rand()-.5)*(thin?5.4:.884)
    const warmth=rand()**3, pigment=.06+warmth*.82+rand()*.22
    const lump=.12+.34*rand()+len*.029
    const sx=Math.ceil(len*Math.abs(ca)+width*Math.abs(sa)*(1.24+Math.abs(bend)))
    const sy=Math.ceil(len*Math.abs(sa)+width*Math.abs(ca)*(1.24+Math.abs(bend)))
    for(let y=-sy;y<=sy;y++)for(let x=-sx;x<=sx;x++){
      const u=(x*ca+y*sa)/len
      if(Math.abs(u)>1.12)continue
      const v=(x*sa-y*ca)/width+bend*(u*u-.5)
      const edge=1-u*u-v*v
      if(edge<-.3)continue
      const k=((Math.floor(x0)+x+n)%n)+((Math.floor(y0)+y+n)%n)*n
      const h=clamp(edge+rand()*.36-.18)
      profile[k]=mix(profile[k],lump*h**.61-.116,.82*smooth(-.29,.17,edge))
      hue[k]=mix(hue[k],pigment,smooth(.0,.22,h))
    }
  }
  return reliefMap(n,(x,y,r)=>{
    const index=Math.round(y*n)*n+Math.round(x*n)
    const grit=profile[index],ochre=hue[index]
    const binder=.34*noise(x*21,y*21,21)+.36*noise(x*47,y*47,47)+.30*noise(x*92,y*92,92)
    const pore=r()
    const value=52+125*binder+59*pore+grit*98+31*ochre
    return [value+16*ochre,value-6,value-7-21*ochre,92*binder+138*grit+pore*42]
  })
}

export function hardscapeMaterials(){
  const standard=(maps:ReturnType<typeof reliefMap>,depth:number,roughness:number)=>{
    const mat=new T.MeshStandardMaterial({vertexColors:true,...maps,normalScale:slope(depth),roughness})
    mat.shadowSide=T.DoubleSide
    return mat
  }
  const fibre=woodGrain(),grain=graniteGrain(),hummock=humus()
  const timber=standard(fibre,2.4,.74)
  // Split fibres in a second, finer register follow the grain of each
  // branch. The recessed parts darken and hold a wet film after a shower.
  timber.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      vec4 crest=texture2D(normalMap,vNormalMapUv);
      vec4 threads=texture2D(normalMap,vNormalMapUv*vec2(4.,6.4)+vec2(.33,.31));
      vec4 pores=texture2D(normalMap,vNormalMapUv*vec2(8.,21.3)+vec2(.912,.08));
      float channel=1.-smoothstep(.2,.72,crest.a*.74+threads.a*.26);
      float wet=smoothstep(.285,.61,1.-roughness)*.48+.52*channel;
      float fissure=smoothstep(.12,.48,threads.a);
      diffuseColor.rgb*=clamp(.65+.33*threads.a+.37*pores.a,.57,1.34);
      diffuseColor.rgb*=(.73+.27*fissure)*(1.-wet*.126);
      vec3 slopes=vec3((crest.xy*2.-1.)*normalScale,1.);
      slopes.xy+=((threads.xy-.5)*3.45+(pores.xy-.5)*2.1)*(.46+.49*fissure);
      slopes.xy*=1.-wet*.425;
      normal=normalize(tbn*slopes);
      roughnessFactor=clamp(roughnessFactor*(1.-wet*.44)+.05*(pores.a-.54),.185,.87);
    `)
  }
  const stone=standard(grain,2.7,.55)
  const soil=standard(duff(),3.2,.75)
  const moss=standard(hummock,2.36,.82)
  const tendril=standard(fibre,1.98,.64)
  const update=(rain:number)=>{
    timber.roughness=mix(.69,.42,rain)
    stone.roughness=mix(.5,.31,rain)
    soil.roughness=mix(.83,.607,rain)
    moss.roughness=mix(.87,.64,rain)
    tendril.roughness=mix(.57,.33,rain)
  }
  return {timber,stone,soil,moss,tendril,update}
}
