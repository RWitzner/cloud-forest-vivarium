import {
  DataTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial,
  MeshStandardMaterial, RepeatWrapping, RGBADepthPacking, RGBAFormat,
} from 'three'
import { chamberLight } from '../../../world/strata/patina'
import { clamp, mix, random } from '../../../world/terrain'
import { boneCount } from './anatomy'

/** Tileable microstructure. Independent fields for the wandering ridges,
 * close stipple, the pits where setae emerge, and fine abrasion marks. */
function lacquer(seed:number) {
  const size=256,n=size*size, out=new Uint8Array(n*4)
  const table=new Float32Array(n), rand=random(seed^0x6da682e1)
  for(let i=0;i<n;++i)table[i]=rand()
  function field(x:number,y:number,d:number,key:number) {
    const m=d-1
    x*=d;y*=d
    const ix=Math.floor(x),iy=Math.floor(y),a=ix&m,b=(ix+1)&m,c=(iy&m)<<8,e=((iy+1)&m)<<8
    const u=x-ix,v=y-iy,t=u*u*(3-2*u),s=v*v*(3-2*v)
    return mix(mix(table[(a+c)^key],table[(b+c)^key],t),mix(table[(a+e)^key],table[(b+e)^key],t),s)
  }
  for(let i=0;i<n;++i) {
    const x=(i%size)/size,y=Math.floor(i/size)/size
    const broad=.68*field(x,y,8,5262)+.32*field(x,y,16,4539)
    const fine=.51*field(x,y,64,76)+.32*field(x,y,32,5709)+.17*table[i]
    const tx=x*24, ty=y*24
    let best=2
    for(let cy=Math.floor(ty)-1;cy<=Math.floor(ty)+1;cy++) {
      for(let cx=Math.floor(tx)-1;cx<=Math.floor(tx)+1;cx++) {
        const j=(cx+24)%24+((cy+24)%24)*256
        const dx=tx-cx-.08-table[j^23]*.84,dy=ty-cy-.08-table[j^28394]*.84
        best=Math.min(best,(dx*dx+dy*dy)*(.73+table[j^45384]*2.2))
      }
    }
    const scour=.52*field(x,y*.125,128,2457)+.33*field(x,y*.25,64,16719)+.15*table[i]
    out[i*4]=(broad*255)|0
    out[i*4+1]=(fine*255)|0
    out[i*4+2]=clamp(1-best*11)**2*255
    out[i*4+3]=scour*255
  }
  const map=new DataTexture(out,size,size)
  map.wrapS=map.wrapT=RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=LinearMipmapLinearFilter
  map.magFilter=LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

// The pose palette stores three affine columns. Their alpha channels hold
// the translation, so the shadow and colour passes use the same three reads.
const skeleton=/* glsl */ `
  uniform highp sampler2D antBones;
  attribute vec4 tissue;
  attribute vec4 instinct;
`
const joint=/* glsl */ `
  ivec2 at=ivec2(int(tissue.x)*3, int(instinct.x));
  vec4 bx=texelFetch(antBones,at,0);
  vec4 by=texelFetch(antBones,at+ivec2(1,0),0);
  vec4 bz=texelFetch(antBones,at+ivec2(2,0),0);
  mat3 jointBasis=mat3(bx.xyz,by.xyz,bz.xyz);
`
const transform=/* glsl */ `
  vec3 transformed=jointBasis*position+vec3(bx.w,by.w,bz.w);
`
const surface=/* glsl */ `
  varying vec2 antST;
  varying vec3 antPos;
  varying vec3 antSurface;
  varying vec4 antLife;
`

const colour=/* glsl */ `
  float casteKind=antSurface.x;
  float tone=antSurface.y;
  float cavity=antSurface.z;
  float indoors=antLife.x;
  float newborn=max(0.,antLife.y);
  float age=max(0.,-antLife.y);
  float tint=antLife.z;
  float queen=smoothstep(.157,.215,antLife.w);
  float rainFilm=antWeather.y*(1.-indoors);
  vec2 seedUV=vec2(1.43,-.54)*tint;
  vec2 st=antST;
  float grainScale=casteKind<3.5?1.:.357;
  vec4 clouds=texture2D(antGrain,st*vec2(1.,.673)*grainScale+seedUV);
  vec4 small=texture2D(antGrain,st*vec2(3.,1.3)*grainScale-seedUV);
  vec4 dust=texture2D(antGrain,st*vec2(7.,3.)*grainScale+seedUV*.33);
  float etch=clouds.g*.26+small.g*.53+dust.g*.21;
  float pits=small.b+.57*dust.b;
  float abrasion=.54*small.a+.46*clouds.a;
  vec2 bumpST=st;
  vec2 relief=(dust.gr-.5)*.147+(small.ga-.5)*.088+vec2(abrasion-.5,small.r-.5)*.121;
  float rugosity=.348+.197*(clouds.r-.5)+.236*(etch-.5)+.15*pits-.064*rainFilm;
  float horn=.23;
  float lens=0.;
  float bristle=0.;
  float chroma=clamp((tint-.5)*.421+.931*clouds.r+.252*(small.r-.5),.01,.99);
  float wrinkle=0.;
  vec3 resin;
  if(casteKind<2.5) {
    if(casteKind<1.5) {
      // The grooves on the frons diverge around the antennal fossae.
      float temple=sin((st.x-.5)*6.283185);
      float fan=temple*(2.7+4.4*st.y*st.y);
      float ridges=st.x*93.+2.12*clouds.r+.402*clouds.g+fan+.13*sin(temple*39.);
      float raised=.5+.5*cos(ridges*6.28318);
      float resolve=1.-smoothstep(.122,.63,fwidth(ridges));
      float brow=smoothstep(.174,.431,st.y)*(1.-smoothstep(.732,.896,st.y));
      float sculpture=brow*(.299+.784*clouds.r)*smoothstep(.032,.223,st.x)
                       *(1.-smoothstep(.752,.97,st.x));
      if(casteKind>.5)sculpture*=.26;
      wrinkle=raised*raised*sculpture*resolve;
      relief-=vec2(1.,.139*temple)*sin(ridges*6.28318)*raised*sculpture*resolve*.188;
      rugosity+=.031*sculpture;
      resin=casteKind<.5?mix(vec3(.051,.0083,.0041),vec3(.326,.081,.017),chroma)
                        :mix(vec3(.093,.016,.0052),vec3(.372,.103,.026),chroma);
      resin*=.858+.184*wrinkle+.081*brow+.139*small.r;
      resin*=vec3(1.,.992+.114*clouds.r,1.+.247*small.r);
    } else {
      // Darker, smoother tergites overlap a film of pale extensible cuticle.
      resin=mix(vec3(.012,.0034,.0032),vec3(.098,.024,.011),chroma);
      resin=mix(resin,vec3(.309,.112,.027),smoothstep(1.07,1.93,tone)*.826);
      // Faint longitudinal wear where the plates slide over one another.
      float patina=(.54*small.a+.46*clouds.a-.5);
      resin*=1.+patina*.377;
      rugosity-=.042+.084*patina;
      relief*=.917;
      horn=.135;
    }
  } else if(casteKind<3.5) {
    resin=mix(vec3(.047,.009,.002),vec3(.196,.054,.013),chroma);
    relief*=.491;
  } else if(casteKind<4.5) {
    // Ommatidia on a domed field. A triangular lattice catches the strip
    // lighting in dozens of tiny individual convex lenses.
    float theta=(st.x-.5)*6.283185;
    vec2 grid=vec2(sin(theta),cos(theta))*(sin(st.y*1.656)*vec2(5.41,4.76))*(1.+.43*queen);
    vec2 period=vec2(1.,1.73205);
    vec2 a=mod(grid,period)-period*.5, b=mod(grid+period*.5,period)-period*.5;
    vec2 nearest=dot(a,a)<dot(b,b)?a:b;
    float d=length(nearest);
    float resolved=1.-smoothstep(.19,.97,length(fwidth(grid)));
    float dome=(1.-smoothstep(.13,.55,d))*resolved;
    bumpST=grid;
    relief=-nearest*resolved*.633;
    resin=vec3(.003,.0015,.0012)+vec3(.012,.006,.003)*resolved*(1.-dome);
    rugosity=.132+.076*(1.-dome);
    lens=1.;
  } else if(casteKind<5.5) {
    resin=mix(vec3(.049,.007,.003),vec3(.296,.062,.012),chroma);
    rugosity-=.046;
  } else if(casteKind<8.5) {
    resin=mix(vec3(.071,.018,.006),vec3(.442,.151,.039),chroma);
    float rim=smoothstep(.69,.972,st.y+.052*(small.r-.5));
    float amber=smoothstep(.491,.928,.63*clouds.r+.29*small.r+.26*st.y);
    resin*=mix(vec3(.739,.589,.527),vec3(1.023,1.12,1.239),smoothstep(.161,.42,st.y));
    resin*=1.-.313*rim;
    resin+=vec3(.041,.032,.006)*amber;
    if(casteKind>6.5&&casteKind<7.5)resin*=vec3(1.21,1.38,1.45);
    rugosity-=.027+.046*amber-.043*rim;
    relief*=.868;
    horn=.81;
  } else if(casteKind<9.5) {
    resin=vec3(.496,.268,.116);
    relief=vec2(0.);
    rugosity=.53;
    bristle=1.;
    horn=1.;
  } else if(casteKind<10.5) {
    resin=vec3(.004,.0019,.0015);
    rugosity=.091;
    lens=1.;
    relief=vec2(0.);
  } else if(casteKind<11.5) {
    resin=vec3(.046,.009,.002);
    rugosity=.217;
    relief*=.45;
  } else {
    resin=vec3(.313,.124,.019);
    rugosity=.09;
    relief=vec2(0.);
    lens=1.;
  }
  float patina=.637+.349*etch+.392*small.r+.137*(dust.a-.5)-.366*pits;
  resin*=mix(patina,1.,lens);
  resin*=vec3(.934+.194*tint,.881+.224*tint,1.073-.181*tint);
  float stain=step(4.5,casteKind)*(1.-step(5.5,casteKind))*.317+step(10.5,casteKind)*.63;
  vec3 pale=vec3(.646,.401,.168)*(.637+.461*clouds.r+.117*small.r);
  resin=mix(resin,pale*mix(.81,1.106,horn),newborn*(1.-lens)*(1.-stain));
  if(age>0.){
    float dry=clamp(2.46*age+.624*(clouds.g-.5),0.,1.);
    resin*=1.-dry*vec3(.581,.339,.244);
    float dirt=smoothstep(.71,1.33,age+.373*small.r+.218*dust.g);
    resin=mix(resin,vec3(.068,.034,.014)*(.66+etch*.714),dirt);
    rugosity+=.282*dry;
  }
  diffuseColor.rgb*=resin*clamp(tone,.1,1.38)*cavity;
`

const normal=/* glsl */ `
  vec3 xp=dFdx(-vViewPosition), yp=dFdy(-vViewPosition);
  vec3 tangentX=cross(yp,normal), tangentY=cross(normal,xp);
  vec2 du=dFdx(bumpST), dv=dFdy(bumpST);
  vec3 tangent=du.x*tangentX+dv.x*tangentY;
  vec3 bitangent=du.y*tangentX+dv.y*tangentY;
  vec3 engrave=(relief.x/max(length(tangent),1.e-14))*tangent
              +(relief.y/max(length(bitangent),1.e-14))*bitangent;
  normal=normalize(normal-engrave*sign(dot(xp,tangentX)));
`

const lacquerLight=/* glsl */ `
  vec3 N=transformDirectionByInverseViewMatrix(normal,viewMatrix);
  vec3 V=normalize(cameraPosition-antPos);
  vec3 R=reflect(-V,N);
  float grazing=pow(1.-clamp(dot(N,V),0.,1.),3.);
  vec3 lamp=normalize(vec3(-.413,.795,.546));
  float flux=chamberLight(antPos,N);
  float localKey=.094+1.64*flux/(flux+1.81);
  float baseLight=clamp(.53+.37*dot(N,lamp)+.114*N.z,.119,1.);
  vec3 warm=vec3(1.,.717,.443);
  vec3 inner=diffuseColor.rgb*(vec3(.082,.069,.061)+warm*(baseLight*.273+localKey));
  inner+=totalSpecular*vec3(.482,.407,.323)*cavity;
  outgoingLight=mix(outgoingLight,inner,indoors);
  float gloss=max(.06,rugosity);
  // A broad warm diffuser and two cool slits on the glass. Their highlights
  // follow the reflected direction, including as the head scans a target.
  float soft=pow(max(0.,dot(R,lamp)),3.6/(.073+gloss*gloss));
  float x=R.x+.46-.12*R.y;
  float pane=(1.-smoothstep(.014,.059+.31*gloss,abs(x)))*smoothstep(.39,.73,R.z)
             *smoothstep(-.302,.137,R.y)*(1.-smoothstep(.591,.856,R.y));
  float edge=(1.-smoothstep(.007,.047+.163*gloss,abs(R.x-.76)))
             *smoothstep(.07,.55,R.z)*smoothstep(-.485,.09,R.y);
  float strength=mix(.062+.138*antWeather.x,.411+.39*localKey,indoors);
  float wet=(1.-smoothstep(.094,.613,gloss))*(1.+.62*grazing);
  outgoingLight+=(vec3(1.,.803,.519)*soft*.506
      +vec3(.823,.927,1.)*pane*.374+vec3(1.,.865,.681)*edge*.19)
      *wet*cavity*strength*(1.+.96*lens);
  // The cuticle also reflects the long, low blue-grey edge of the case.
  // Broad return at glancing angles separates the dark gaster from wet soil.
  float window=smoothstep(-.37,.64,R.y+.184*R.x);
  float side=smoothstep(.042,.701,abs(R.x))*(1.-smoothstep(.42,.91,abs(R.y)));
  float bevel=(.113+grazing+.059*(1.-gloss))*(.136+.741*window+.318*side);
  outgoingLight+=vec3(.087,.104,.121)*bevel*cavity*strength*(1.-bristle*.69);
  vec3 backlight=mix(vec3(.253,.373,.713),vec3(1.,.729,.326),max(indoors,antWeather.x));
  outgoingLight+=backlight*diffuseColor.rgb*(grazing+.312*bristle)
      *(.031+.496*horn+.197*newborn)*(.27+.91*baseLight);
  if(casteKind>11.5){
    vec3 L=normalize(vec3(-2.362,.701,2.814)-antPos);
    float glint=pow(max(0.,dot(N,normalize(V+L))),441.);
    float through=pow(max(0.,dot(N,normalize(V-.85*L))),19.);
    outgoingLight+=vec3(.918,.477,.093)*(.048+.51*through)
      +vec3(3.81,3.21,2.19)*glint+vec3(.28,.217,.141)*grazing;
  }
  #include <opaque_fragment>
`

export function cuticle(seed:number,capacity:number) {
  const width=boneCount*3
  const pixels=new Float32Array(width*4*capacity)
  const palette=new DataTexture(pixels,width,capacity,RGBAFormat,FloatType)
  palette.name='Pheidole / rigid articulations'
  palette.needsUpdate=true
  const weather={value:[1,0]}
  const grain=lacquer(seed)
  const mat=new MeshStandardMaterial({roughness:.31,metalness:0})
  mat.name='Pheidole / amber chitin'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.antBones={value:palette}
    shader.uniforms.antGrain={value:grain}
    shader.uniforms.antWeather=weather
    shader.vertexShader=skeleton+surface+shader.vertexShader
      .replace('#include <beginnormal_vertex>',joint+`
        vec3 normalizedN=normal/max(vec3(1.e-7),vec3(dot(bx.xyz,bx.xyz),dot(by.xyz,by.xyz),dot(bz.xyz,bz.xyz)));
        vec3 objectNormal=jointBasis*normalizedN;
      `)
      .replace('#include <begin_vertex>',transform+`
        antST=uv;
        antLife=vec4(instinct.yzw,length(instanceMatrix[0].xyz));
        antPos=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
        antSurface=tissue.yzw;
        antSurface.z*=.62+.38*smoothstep(.001,.117,transformed.y);
      `)
    shader.fragmentShader=surface+chamberLight+
      'uniform sampler2D antGrain; uniform vec2 antWeather;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',colour)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(rugosity,.089,.641);')
      .replace('#include <normal_fragment_maps>',normal)
      .replace('#include <aomap_fragment>','reflectedLight.indirectSpecular*=cavity;')
      .replace('#include <opaque_fragment>',lacquerLight)
  }
  mat.customProgramCacheKey=()=> 'pheidole-articulated'
  const shadow=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
  shadow.onBeforeCompile=shader=>{
    shader.uniforms.antBones={value:palette}
    shader.vertexShader=skeleton+shader.vertexShader.replace('#include <begin_vertex>',joint+transform)
  }
  shadow.customProgramCacheKey=()=> 'pheidole-articulated-shadow'
  mat.addEventListener('dispose',()=>{
    grain.dispose()
    palette.dispose()
    shadow.dispose()
  })
  return {mat,shadow,pixels,palette,weather}
}
