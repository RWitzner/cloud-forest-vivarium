import * as T from 'three'
import { noise, texture } from '../world/craft'
import { random, clamp } from '../world/terrain'
import type { Lens } from './camera'
import type { Climate } from '../life/cycles'

/** Normal, depth and lens mask for individual, irregular menisci. */
function condensation() {
  const size=1024, d=new Uint8Array(size*size*4), rand=random(49572)
  for(let i=0;i<d.length;i+=4){d[i]=128;d[i+1]=128}
  for(let j=0;j<12500;j++){
    const cx=rand()*size, cy=rand()*size
    const n=noise(cx*.008,cy*.008)
    const r=(.62+Math.pow(rand(),5.3)*(rand()<.097?7.53:2.57))*(.55+n*.90)
    const ry=r*(.94+rand()*.31+r*.041)
    const drop=r>.8?.28*rand():0
    const i=Math.ceil(ry)+1
    for(let y=-i;y<=i;y++)for(let x=-i;x<=i;x++){
      const xx=Math.floor(cx)+x, yy=Math.floor(cy)+y
      const v=(yy-cy)/ry
      const u=(xx-cx)/r*(1+drop*v)+.12*v*v
      const dist=u*u+v*v
      if(dist>1)continue
      const h=Math.sqrt(1-dist)
      const idx=4*((xx&1023)+(yy&1023)*size)
      if(h*255<d[idx+3])continue
      d[idx]=128+u*125;d[idx+1]=128+v*125;d[idx+2]=clamp(r/8.4)*255
      d[idx+3]=255*Math.sqrt(h)
    }
  }
  return texture(d,size,true)
}

const fullScreen=/*glsl*/`
  varying vec2 coord;
  void main(){
    gl_Position=vec4(position.xy,0.,1.);
    coord=position.xy*.5+.5;
  }
`
const shared=/*glsl*/`
  varying vec2 coord;
  uniform sampler2D picture,zbuffer;
  uniform vec3 eye;
  uniform vec2 inverseSize;
  uniform mat4 worldFromClip;
  uniform float t,day,rain,pnear,pfar,scale,focus,aperture,aspect;
  float linearZ(float z){return pnear*pfar/(pfar+(pnear-pfar)*z);}
  float depth(vec2 p){return linearZ(texture2D(zbuffer,p).r);}
  // Signed radius on the sensor, expressed as a fraction of its height.
  float coc(float z){return clamp(aperture*.034*(focus-z)/max(.093,z),-.016,.032);}
  float rand(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
  vec3 ray(vec2 uv) {
    vec4 farPt=worldFromClip*vec4(uv*2.-1.,0.,1.);
    return (farPt.xyz/farPt.w-eye)/linearZ(.5);
  }
  vec2 hitGlass(vec3 rd,out vec3 normal){
    vec3 lo=(vec3(-6.,.064,-2.899)-eye)/rd;
    vec3 hi=(vec3( 6.,6.505,2.899)-eye)/rd;
    vec3 near=min(lo,hi); vec3 far=max(lo,hi);
    float n=max(max(near.x,near.y),near.z);
    float f=min(min(far.x,far.y),far.z);
    normal=step(n-.00001,near)*(-sign(rd));
    return vec2(n,f);
  }
`
const scatter=/*glsl*/`
  precision highp sampler2DShadow;
  precision highp sampler3D;
  uniform sampler2DShadow sunDepth;
  uniform sampler3D air;
  uniform mat4 sunSpace;
  uniform vec4 path;
  float cloud(vec3 p) {
    return texture(air,p*.021).x*.63+texture(air,p*.045).x*.26+texture(air,p*.102).x*.11;
  }
  void main(){
    vec3 rd=ray(coord);
    vec3 norm;
    vec2 h=hitGlass(rd,norm);
    float start=max(h.x,0.), end=min(h.y,depth(coord));
    if(end<=start){gl_FragColor=vec4(0.,0.,0.,1.);return;}
    float j=rand(gl_FragCoord.xy);
    const int steps=22;
    float ds=(end-start)/float(steps);
    vec3 delta=ds*rd;
    vec3 p=eye+rd*start+delta*j;
    vec3 shadow=(sunSpace*vec4(p,1.)).xyz;
    vec3 inc=(sunSpace*vec4(delta,0.)).xyz;
    float scattered=0., fog=0.;
    vec3 off=vec3(-t*.081,t*.024,t*.017);
    for(int k=0;k<steps;k++){
      float trans=texture(sunDepth,shadow);
      float boundary=smoothstep(.04,.79,min(6.-abs(p.x),6.5-p.y))*smoothstep(.97,1.81,p.y);
      float layer=1.-smoothstep(.15,1.44,abs(p.y-2.09));
      float n=cloud(p*vec3(1.,2.83,1.)+off);
      float whisps=smoothstep(.39,.8,n);
      float density=(.235+.42*n+whisps*layer*(1.46+1.15*path.z))*boundary;
      float spot=1.-smoothstep(1.05,5.9,length(p.xz+vec2(.4,.96)));
      // Project the gaps between higher branches along the key direction.
      vec2 pore=p.xz+(6.5-p.y)*path.xy;
      float window=1.-smoothstep(.15,2.1,length((pore+vec2(.62-.61*path.x,2.12))*vec2(.82,1.3)));
      float broken=texture(air,vec3(pore*vec2(.135,.037),.28)).x;
      float shaft=smoothstep(.33,.79,broken+.16*texture(air,vec3(pore*.36,.57)).x);
      float sunlight=trans*(.047+spot*.16+window*(.19+shaft*2.18))*(.39+2.9*smoothstep(1.81,6.38,p.y));
      fog+=density;
      scattered+=density*sunlight;
      p+=delta;
      shadow+=inc;
    }
    vec3 mistColor=mix(vec3(.04,.137,.165),vec3(.155,.209,.154),day);
    mistColor=mix(mistColor,vec3(.19,.109,.195),path.w);
    mistColor=mix(mistColor,vec3(.265,.2,.129),path.z);
    mistColor=mix(mistColor,vec3(.166,.233,.22),day*rain*.72);
    vec3 lightColor=mix(vec3(.131,.395,.625),vec3(1.,.801,.428),day);
    lightColor=mix(lightColor,vec3(1.35,.592,.142),path.z);
    lightColor=mix(lightColor,vec3(1.18,.343,.215),path.w);
    float volume=fog*ds*(.015+rain*.021+.006*path.z+.005*path.w);
    float beam=scattered*ds*(.033+.016*path.z+.008*path.w)*(1.-rain*.83);
    vec3 ambient=mistColor*volume;
    gl_FragColor=vec4(ambient+lightColor*beam,exp(-volume));
  }
`
const assemble=/*glsl*/`
  uniform sampler2D haze;
  float localOcclusion(float z) {
    if(z>43.)return 1.;
    float radius=clamp(.17*scale/z,3.,54.);
    float angle=rand(gl_FragCoord.xy)*6.283;
    vec2 dir=vec2(cos(angle),sin(angle));
    mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
    float occ=0.;
    for(int i=0;i<6;i++) {
      float r=radius*(.066+.167*float(i));
      vec2 off=dir*inverseSize*r;
      float a=z-depth(coord+off),b=z-depth(coord-off);
      float h=r*z/scale;
      float pair=clamp(a/(h+.0001),-1.,1.)+clamp(b/(h+.0001),-1.,1.);
      occ+=max(0.,pair-.14)*(1.-smoothstep(.068,.42,max(abs(a),abs(b))));
      dir=spin*dir;
    }
    return max(.51,1.-occ*.087);
  }
  void main(){
    float z=depth(coord);
    vec3 col=texture2D(picture,coord).rgb*localOcclusion(z);
    vec4 mist=texture2D(haze,coord)*.44;
    vec2 o=inverseSize*2.1;
    mist+=(texture2D(haze,coord+o)+texture2D(haze,coord-o)
       +texture2D(haze,coord+vec2(-o.x,o.y))+texture2D(haze,coord+vec2(o.x,-o.y)))*.14;
    col=col*mist.w+mist.rgb;
    gl_FragColor=vec4(max(vec3(0.),col),max(0.,coc(z))/.032);
  }
`
// Defocused foreground edges spread over a more distant subject. A
// second, half-resolution integral accumulates just those discs of light
// that reach this pixel. The alpha mip chain contains their radii.
const foreground=/*glsl*/`
  void main(){
    vec2 span=vec2(.032/aspect,.032);
    vec4 layer=vec4(0.);
    float spin=rand(gl_FragCoord.xy)*6.2831853;
    mat2 stepAngle=mat2(-.73737,.67549,-.67549,-.73737);
    vec2 dir=vec2(cos(spin),sin(spin));
    const int taps=32;
    for(int i=0;i<taps;i++) {
      float r=(float(i)+.51)/float(taps);
      float lod=clamp(log2(.0064*r/inverseSize.y),.46,3.8);
      vec4 s=textureLod(picture,coord+dir*span*r,lod);
      float k=smoothstep(.047,.16,s.a)*smoothstep(r*.81,r*1.17+.009,s.a);
      float area=2.*r/float(taps)/max(.009,s.a*s.a);
      layer+=vec4(s.rgb,1.)*k*area;
      dir=stepAngle*dir;
    }
    gl_FragColor=layer;
  }
`
// A separate radiance pyramid keeps bright, sharp edges (a yellow brow
// against deep forest) out of the out-of-focus light behind the subject.
const distant=/*glsl*/`
  vec4 sampleFar(vec2 uv) {
    float disk=-coc(depth(uv))/inverseSize.y;
    float weight=smoothstep(.57,2.52,disk);
    return vec4(textureLod(picture,uv,0.).rgb,1.)*weight;
  }
  void main(){
    vec2 h=inverseSize*.5;
    gl_FragColor=(sampleFar(coord-h)+sampleFar(coord+h)+
      sampleFar(coord+vec2(h.x,-h.y))+sampleFar(coord+vec2(-h.x,h.y)))*.25;
  }
`
const finish=/*glsl*/`
  uniform sampler2D beads,front,background;
  uniform float spread;
  uniform float paneStrength,humidity;
  float radius(float z) {
    // Thin lens: zero on the subject and progressively more diffuse at either side.
    return abs(coc(z))/inverseSize.y;
  }
  vec3 defocus(vec2 uv,float z) {
    float blur=radius(z);
    vec3 center=texture2D(picture,uv).rgb;
    if(blur<.58)return center;
    float rot=rand(gl_FragCoord.xy)*.6;
    vec2 dir=vec2(cos(rot),sin(rot));
    mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
    float lod=clamp(log2(blur*.346),0.,4.);
    if(z>focus&&blur>1.3&&spread>0.){
      vec4 field=vec4(0.);
      float level=max(0.,lod-1.);
      for(int i=0;i<16;i++){
        float r=sqrt((float(i)+.5)/16.);
        vec4 s=textureLod(background,uv+dir*inverseSize*blur*r,level);
        float spark=1.+min(1.35,dot(s.rgb,vec3(.3,.55,.15))*.7/max(s.a,.15));
        field+=s*spark;
        dir=spin*dir;
      }
      if(field.a>.02)return mix(center,field.rgb/field.a,smoothstep(.55,1.76,blur));
    }
    float w=1.;
    vec3 sum=textureLod(picture,uv,lod).rgb;
    for(int i=0;i<16;i++){
      float r=sqrt((float(i)+.5)/16.);
      vec2 q=uv+dir*inverseSize*blur*r;
      float d=depth(q);
      float k=d<z-.035*min(z,1.4)?smoothstep(blur*r*.34-.1,blur*r*.75+.1,radius(d)):1.;
      vec3 s=textureLod(picture,q,lod).rgb;
      float spark=1.+min(1.35,dot(s,vec3(.3,.55,.15))*.7);
      sum+=s*k*spark;w+=k*spark;
      dir=spin*dir;
    }
    return mix(center,sum/w,smoothstep(.55,1.6,blur));
  }
  float band(float a,float point,float width,float soft){
    return 1.-smoothstep(width,width+soft,abs(a-point));
  }
  // Condensate clings to the pane, coalesces, then runs under gravity.
  // Each rivulet has one bulb, a thinning tail and a trail of clear glass.
  vec4 rivulet(vec2 p,float px,inout float wipe,out float film) {
    float line=floor(p.x*3.2);
    float phase=rand(vec2(line,2.7));
    float clock=t*(.049+.135*phase)+rand(vec2(line,5.1));
    vec2 key=vec2(line,floor(clock));
    float age=fract(clock);
    float a=rand(key+vec2(.17,4.73));
    float b=rand(key+vec2(8.35,.61));
    float size=.013+.025*b;
    float path=(line+.5+(a-.5)*.51)/3.2;
    float y0=3.33+3.16*rand(key+.416);
    float slide=smoothstep(.15,.924,age);
    float tip=y0-(y0-.41)*slide*(.343+.66*phase);
    float running=smoothstep(.0,.28,humidity+.167*a-.14)*
      smoothstep(.01,.17,age)*(1.-smoothstep(.82,.996,age));
    float thick=size*(.81+.24*slide);
    float above=p.y-tip;
    float u=p.y*2.35+line;
    float dx=p.x-path+.017*sin(u)+.0065*sin(2.64*u+5.*b)+.0023*sin(7.*u);
    float trail=smoothstep(.005,.09,above)*(1.-smoothstep(y0-.061,y0+.02,p.y));
    wipe=running*trail*(1.-smoothstep(thick*.49,thick*1.41,abs(dx)));
    float tail=thick*(.176+.19*exp(-abs(above)*6.));
    film=running*trail*(1.-smoothstep(tail*.33,tail+px,abs(dx)))*
      exp(-abs(above)*1.44)*(.76+.23*sin(above*31.+line));
    vec2 g=vec2(dx/max(.001,thick),above/(thick*1.46));
    g.x*=1.+.278*clamp(g.y,-1.,1.);
    float cover=1.-smoothstep(.95-px/thick*.56,1.+px/thick*.56,length(g));
    return vec4(clamp(g*.5+.5,0.,1.),b*.56+.41,cover*running);
  }
  vec3 window(vec3 col,float z) {
    vec3 rd=ray(coord);
    vec3 n;
    vec2 h=hitGlass(rd,n);
    if(h.x<.025||h.x>min(h.y,z+.005))return col;
    vec3 hit=eye+rd*h.x;
    vec3 V=normalize(rd);
    vec2 p=abs(n.x)>.5?hit.zy:(abs(n.y)>.5?hit.xz:hit.xy);
    float wallWidth=abs(n.x)>.5?2.9:6.;
    float edge=1.-smoothstep(0.,1.7,wallWidth-abs(p.x));
    float top=1.-smoothstep(0.,1.35,6.51-hit.y);
    float px=h.x/scale;
    float facing=clamp(abs(dot(V,n)),0.,1.);
    float lod=max(0.,log2(149.*px/max(.44,facing)));
    vec2 st=p*.15+vec2(.414,.354);
    st.y+=.038*sin(p.x*1.83);
    vec4 b=textureLod(beads,st,lod);
    float wipe=0.,slide=0.;
    vec4 bulb=vec4(0.);
    if(abs(n.y)<.5&&humidity>.057)bulb=rivulet(p+vec2(9.71,0.),px,wipe,slide);
    b.a*=1.-wipe;
    if(bulb.a>b.a)b=bulb;
    float thick=clamp(.091+top*.834+edge*.852+.37*humidity,0.,1.)*smoothstep(.49,1.96,hit.y);
    float damp=(.565+.326*humidity)*max(thick,bulb.a*.89)*smoothstep(.065,.82,b.a);
    vec2 g=(b.rg-.5)*2.;
    vec3 r=reflect(V,n);
    float glint=exp(-24.*dot(g-vec2(-.36,.41),g-vec2(-.36,.41)))*1.85;
    glint+=smoothstep(.29,.92,-g.y)*.257+smoothstep(.74,1.,length(g))*.044;
    vec3 refractCol=textureLod(picture,coord-g*vec2(1./aspect,1.)*.014*(.4+1.6*b.b),.62).rgb;
    vec3 glintColor=mix(vec3(.207,.385,.527),vec3(.951,1.,.823),day);
    vec3 wet=mix(col,refractCol,.87)*(.64+.36*b.b-.43*g.y)+glintColor*glint*(.093+.914*b.b);
    float spec=pow(1.-facing,4.);
    float s=p.x-.19*p.y+r.x*2.;
    float sheen=band(s,-5.96,.14,.56)*.48+band(s,-5.34,.046,.09)*.15+
       band(s,4.81,.069,.29)*.29+band(s,5.25,.019,.08)*.33;
    sheen*=smoothstep(.1,6.8,hit.y);
    float soft=band(s,-6.47,.5,2.2)*.24;
    float film=thick*(.49+.32*sin(p.x*3.1+sin(p.y*2.3))+.11*sin(p.y*7.))*(1.-wipe);
    float edgeLine=(1.-smoothstep(.012,.036,wallWidth-abs(p.x)))*.33;
    float value=.0013+(.082*sheen+.061*soft+(.019+.017*humidity)*film+.062*spec+.103*edgeLine)*(.26+.74*day);
    float visibility=smoothstep(2.4,11.,focus)*paneStrength;
    vec3 result=mix(col,wet,damp)+vec3(.77,.85,.82)*value+slide*glintColor*.109;
    return mix(col,result,visibility);
  }
  void main(){
    float z=depth(coord);
    vec3 col=defocus(coord,z);
    if(spread>.0){
      vec4 film=texture2D(front,coord);
      float coverage=clamp(film.a,0.,1.)*(1.-smoothstep(.0008,.0048,coc(z)));
      col=mix(col,film.rgb/max(.001,film.a),spread*coverage);
    }
    col=window(col,z);
    vec3 soft=textureLod(picture,coord,3.8).rgb*.42+textureLod(picture,coord,6.).rgb*.58;
    col+=.059*max(soft-.089,vec3(0.))+.019*soft;
    float vignette=dot(coord-.5,coord-.5);
    col*=1.037-.84*vignette;
    // At a short working distance open the lens in moonlight. Let the
    // specular reflections and the warm light in the burrows roll off.
    float lowLight=(1.-day)*(1.-smoothstep(3.,11.,focus));
    col+=col*(.774*lowLight/(1.+max(col.b,col.r)*3.9));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 graded=gl_FragColor.rgb;
    graded=graded*vec3(.99,.993,.971)+vec3(.009,.013,.018);
    graded+=vec3((rand(gl_FragCoord.xy+floor(t*5.))-.5)*.013);
    gl_FragColor.rgb=graded;
  }
`

export function optics(r:T.WebGLRenderer, sun:T.DirectionalLight,path:T.Vector4,samples=4){
  const tri=new T.BufferGeometry()
  tri.setAttribute('position',new T.Float32BufferAttribute([-1,-1,.5,3,-1,.5,-1,3,.5],3))
  const cam=new T.Camera()
  const makeTarget=(z:boolean,msaa=0,mips=false)=>{
    const target=new T.WebGLRenderTarget(1,1,{
      type:r.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
      depthBuffer:z,...(z?{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)}:{}),
      samples:msaa,generateMipmaps:mips,
      minFilter:mips?T.LinearMipmapLinearFilter:T.LinearFilter
    })
    return target
  }
  const main=makeTarget(true,samples), haze=makeTarget(false), color=makeTarget(false,0,true)
  const front=makeTarget(false), background=makeTarget(false,0,true)
  const field=new Uint8Array(32*32*32), rand=random(7049)
  for(let i=0;i<field.length;i++)field[i]=rand()*255
  const air=new T.Data3DTexture(field,32,32,32)
  air.format=T.RedFormat
  air.minFilter=air.magFilter=T.LinearFilter
  air.wrapS=air.wrapT=air.wrapR=T.RepeatWrapping
  air.needsUpdate=true
  const u={
    worldFromClip:{value:new T.Matrix4()},eye:{value:new T.Vector3()},path:{value:path},
    sunDepth:{value:null as T.DepthTexture|null},sunSpace:{value:sun.shadow.matrix},
    inverseSize:{value:new T.Vector2()},picture:{value:main.texture},zbuffer:{value:main.depthTexture},
    haze:{value:haze.texture},air:{value:air},beads:{value:condensation()},front:{value:front.texture},background:{value:background.texture},spread:{value:1},
    t:{value:0},day:{value:1},rain:{value:0},pnear:{value:0},pfar:{value:0},
    focus:{value:0},aperture:{value:1},aspect:{value:1},scale:{value:1},paneStrength:{value:1},humidity:{value:0}
  }
  function pass(frag:string,final=false){
    const material=new T.ShaderMaterial({
      vertexShader:fullScreen,fragmentShader:shared+frag,uniforms:u,depthWrite:false,depthTest:false,
      toneMapped:final
    })
    const mesh=new T.Mesh(tri,material)
    mesh.frustumCulled=false
    return (to:T.WebGLRenderTarget|null)=>{
      r.setRenderTarget(to);r.render(mesh,cam)
    }
  }
  const volume=pass(scatter), combine=pass(assemble), gather=pass(foreground), soften=pass(distant), develop=pass(finish,true)
  let first=true
  function resize(w:number,h:number){
    main.setSize(w,h)
    color.setSize(w,h)
    haze.setSize(Math.ceil(w/3),Math.ceil(h/3))
    front.setSize(Math.ceil(w/2),Math.ceil(h/2))
    background.setSize(Math.ceil(w/2),Math.ceil(h/2))
    u.inverseSize.value.set(1/w,1/h)
  }
  function render(scene:T.Scene,lens:Lens,{time,day,rain,film}:Climate) {
    const camera=lens.camera
    r.setRenderTarget(main)
    r.render(scene,camera)
    u.sunDepth.value=sun.shadow.map!.depthTexture
    u.worldFromClip.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
    u.eye.value.copy(camera.position)
    u.t.value=time;u.day.value=day;u.rain.value=rain;u.humidity.value=film
    u.focus.value=lens.focus;u.aperture.value=lens.aperture
    u.pnear.value=camera.near;u.pfar.value=camera.far
    u.aspect.value=camera.aspect;u.scale.value=main.height*camera.projectionMatrix.elements[5]*.5
    u.picture.value=main.texture
    volume(haze)
    combine(color)
    u.picture.value=color.texture
    u.spread.value=clamp((lens.aperture-.225)*5)
    // Warm both macro passes behind the title so the first dolly toward
    // an animal does not have to stop to compile them.
    if(first||u.spread.value>0){gather(front);soften(background);first=false}
    develop(null)
  }
  return {resize,render,depth:main.depthTexture,uniforms:u}
}
