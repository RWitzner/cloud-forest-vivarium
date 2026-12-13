import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { canvasTexture, noise, reliefMap, slope } from './craft'
import { random } from './terrain'

const vs=/*glsl*/`
  varying vec2 vUv;
  varying vec3 wp;
  varying vec3 wn;
  varying vec3 localPos;
  void main() {
    localPos=position;
    vUv=uv;
    vec4 p=modelMatrix*vec4(position,1.);
    wp=p.xyz;
    wn=mat3(modelMatrix)*normal;
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`
const textureNoise=/*glsl*/`
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    q += dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 p) {
    vec2 i=floor(p),f=fract(p);
    vec2 a=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),a.x),mix(hash(i+vec2(0,1)),hash(i+1.),a.x),a.y);
  }
`

function plaqueTexture(days:number){
  const W=2048,H=288
  return canvasTexture(W,H,c=>{
    c.fillStyle='#fff'
    c.fillRect(0,0,W,H)
    c.fillStyle='#100c05'
    c.strokeStyle='#48301a'
    c.lineWidth=2
    c.strokeRect(19,19,W-38,H-38)
    c.lineWidth=1
    c.strokeRect(25,25,W-50,H-50)
    c.textAlign='center'
    c.textBaseline='middle'
    function spaced(text:string,x:number,y:number,space:number){
      const widths=Array.from(text,g=>c.measureText(g).width)
      let pos=x-(widths.reduce((a,b)=>a+b)+(widths.length-1)*space)*.5
      Array.from(text).forEach((g,i)=>{c.fillText(g,pos+widths[i]*.5,y);pos+=space+widths[i]})
    }
    c.font='600 35px "Helvetica Neue",Arial,sans-serif'
    spaced('CASE',256,80,11)
    c.font='normal 106px "Baskerville","Times New Roman",serif'
    c.fillText('N° 12',256,179)
    c.fillRect(440,55,2,178)
    c.font='normal 99px "Baskerville","Times New Roman",serif'
    spaced('Sealed Montane Rainforest',1209,111,1.6)
    c.font='500 43px "Helvetica Neue",Arial,sans-serif'
    spaced('SELF-SUSTAINING   ·   CLOSED '+days+' DAYS',1209,212,7.2)
  },false)
}

export function createGallery(){
  const root=new T.Group()
  root.name='Gallery and vitrine'
  const day={value:1},rain={value:0}
  const wall=new T.ShaderMaterial({
    uniforms:{day,rain},
    side:T.BackSide,vertexShader:vs,
    fragmentShader: /*glsl*/`
    varying vec3 wp; uniform float day,rain;
    ${textureNoise}
    void main(){
      vec3 rd=normalize(wp-cameraPosition);
      float a=atan(wp.x,wp.z);
      float h=wp.y/48.;
      vec2 p=vec2(a*4.,h*3.);
      float stipple=.61*noise(p*6.)+.24*noise(p*17.)+.15*noise(p*61.);
      float falloff=smoothstep(-.7,.095,h)*(1.-smoothstep(.105,.47,h));
      float wash=exp(-3.2*abs(sin(a+.18)))*falloff;
      float shade=pow(.5+.5*cos(a*8.+.5),6.)*.38+pow(.5+.5*cos(a*31.),16.)*.07;
      vec3 plaster=mix(vec3(.006,.011,.016),vec3(.022,.024,.016),day);
      vec3 col=plaster*(.26+stipple*.64)*(.28+shade+wash*.9)*(.72+.28*falloff);
      vec3 horizon=mix(vec3(.006,.011,.017),vec3(.024,.022,.017),day)*.37;
      col=mix(horizon,col,smoothstep(-.021,.17,h));
      gl_FragColor=vec4(col,1.);
    }
    `
  })
  const background=new T.Mesh(new T.SphereGeometry(49,56,28),wall)
  background.name='Darkened gallery'
  root.add(background)
  const ground=new T.Mesh(new T.PlaneGeometry(99,99),new T.ShaderMaterial({
    vertexShader:vs,uniforms:{day,rain},
    fragmentShader:/*glsl*/`
    varying vec3 wp; uniform float day,rain;
    ${textureNoise}
    void main(){
      vec2 p=wp.xz;
      vec2 q=abs(p)-vec2(6.11,3.045);
      float d=max(max(q.x,q.y),0.)+length(max(q,0.))*.3;
      float texture=.29*noise(p*.71)+.24*noise(p*2.9)+.14*noise(p*12.)+.33*hash(gl_FragCoord.xy);
      vec3 stone=mix(vec3(.006,.011,.017),vec3(.024,.022,.017),day);
      float strip=exp(-abs(q.y)*.65)*(1.-smoothstep(4.,8.,abs(p.x)));
      vec3 base=stone*(.24+texture*.8)*(.44+.92*exp(-.10*d));
      base+=vec3(.032,.022,.012)*strip*texture*(.62+.38*day);
      base*=.025+.26*smoothstep(-.09,.2,d)+.73*smoothstep(.03,1.3,d);
      base=mix(base,stone*.37,smoothstep(6.,22.,d));
      gl_FragColor=vec4(base,1.);
    }`
  }))
  ground.rotation.x=-Math.PI*.5; ground.position.y=-1.05
  ground.name='Slate floor'
  root.add(ground)
  function block(name:string,w:number,h:number,d:number,y:number,bevel:number,mat:T.Material,x=0,z=0){
    const box=new T.Mesh(new RoundedBoxGeometry(w,h,d,bevel>.015?3:1,bevel),mat)
    box.position.set(x,y,z);box.name=name;root.add(box)
    return box
  }
  const massive=new T.MeshStandardMaterial({color:0x282620,metalness:.59,roughness:.36})
  const gilt=new T.MeshStandardMaterial({color:0xb29052,metalness:.7,roughness:.33,emissive:0x211309})
  const patina=new T.MeshStandardMaterial({color:0x473b2b,metalness:.67,roughness:.3})
  const ebony=new T.MeshStandardMaterial({
    ...reliefMap(256,(u,v,r)=>{
      const w=v+.008*noise(4*u,5*v,4,5)
      const stripe=noise(4*u,w*130,4,130)*.37+noise(17*u,w*211,17,211)*.31+noise(4*u,13*v,4,13)*.32
      const val=20+stripe*21+r()*4
      return [val+1,val,val-3,105+stripe*75]
    }),normalScale:slope(.32),roughness:.57,metalness:.28,emissive:0x080705
  })
  ebony.map!.repeat.set(3,1);ebony.normalMap!.repeat.set(3,1)
  block('Foot',12.22,.11,6.03,-.991,.026,massive)
  block('Bottom ogee',12.48,.105,6.24,-.899,.028,massive)
  block('Brass fillet',12.415,.019,6.177,-.844,.008,gilt)
  block('Ebony plinth',12.34,.77,6.105,-.485,.022,ebony)
  block('Inside shadow',12.39,.043,6.15,-.111,.012,patina)
  block('Top moulding',12.53,.129,6.255,-.041,.033,massive)
  block('Brass stringing',12.484,.018,6.205,.019,.008,gilt)
  block('Bedding',12.219,.066,5.975,.05,.016,patina)
  block('Plate mount',5.067,.687,.048,-.474,.018,patina,0,3.071)
  block('Polished edge',5.044,.674,.031,-.474,.011,gilt,0,3.093)
  const digits={value:plaqueTexture(412)}
  const plate=new T.Mesh(new T.PlaneGeometry(5.023,.659),new T.ShaderMaterial({
    vertexShader:vs,uniforms:{digits,day},
    fragmentShader:/*glsl*/`
    varying vec2 vUv; varying vec3 wp; uniform sampler2D digits; uniform float day;
    ${textureNoise}
    void main(){
      vec2 p=vUv;
      vec3 view=normalize(cameraPosition-wp);
      float brush=.62*noise(p*vec2(24.,373.))+.38*noise(p*vec2(6.,94.));
      float mark=texture2D(digits,p).r;
      float edge=texture2D(digits,p+vec2(.0007,.005)).r-mark;
      float stain=noise(p*vec2(21.,4.))*.44+noise(p*vec2(61.,8.))*.37+.19*hash(gl_FragCoord.xy);
      float sheen=exp(-28.*pow(abs(p.x-.235+.88*view.x+.18*p.y),2.))+.63*exp(-62.*pow(abs(p.x-.93-.7*view.x+.1*p.y),2.));
      float grad=.31+.23*brush+.28*stain+.19*p.y+.44*sheen;
      vec3 brass=mix(vec3(.315,.177,.067),vec3(.57,.388,.185),p.y*.48+sheen*.44);
      vec3 col=mix(vec3(.012,.008,.003),brass*grad,mark);
      col+=vec3(.1,.085,.044)*edge*mark;
      gl_FragColor=vec4(max(col,.001)*(.64+.36*day),1.);
    }`
  }))
  plate.name='Engraved brass label'
  plate.position.set(0,-.474,3.11)
  root.add(plate)
  const screw=new T.MeshStandardMaterial({color:0xb59056,metalness:.7,roughness:.28,emissive:0x241709})
  const dark=new T.MeshBasicMaterial({color:0x201407})
  const r=random(127)
  for(const a of [-1,1]) for(const b of [-1,1]){
    const x=2.35*a,y=-.474+.197*b
    const cap=new T.Mesh(new T.SphereGeometry(.039,12,8),screw)
    cap.scale.z=.48;cap.position.set(x,y,3.107);root.add(cap)
    const slot=block('Screw head',.061,.009,.006,y,.002,dark,x,3.123)
    slot.rotation.z=(r()-.5)*Math.PI
  }
  const rim=new T.ShaderMaterial({
    transparent:true,depthWrite:true,vertexShader:vs,uniforms:{day},
    fragmentShader:/*glsl*/`
    varying vec3 wn; varying vec3 wp; varying vec3 localPos; uniform float day;
    float stripe(float x,float width,float footprint){
      return 1.-smoothstep(max(.0,width-footprint*.5),width+footprint*.5,abs(x));
    }
    void main(){
      vec3 V=normalize(cameraPosition-wp);
      vec3 n=normalize(wn);
      vec3 R=reflect(-V,n);
      float F=.12+.88*pow(1.-abs(dot(V,n)),4.);
      float l=pow(max(0.,dot(R,normalize(vec3(-.72,.38,.79)))),30.)+
        pow(max(0.,dot(R,normalize(vec3(.7,.29,.71)))),60.);
      float a=.34+.22*cos(wp.x*1.65+wp.y*.75+wp.z*.43)+.13*sin(wp.x*.5+wp.y*2.);
      float ref=exp(-pow(abs(4.*(R.y-.27)),2.));
      // Project both lips of a cut pane on the axis across its edge.
      // Total internal reflection darkens the bond. The two bevels
      // catch thin, offset images of the gallery lights.
      vec3 centre=abs(wp-localPos);
      bool seam=centre.y<5.;
      bool broad=centre.x<1.;
      vec2 pa=seam?localPos.xz:(broad?localPos.yz:localPos.yx);
      vec2 view=seam?V.xz:(broad?V.yz:V.yx);
      vec2 across=vec2(view.y,-view.x);
      float u=dot(pa,across)/max(.0001,dot(abs(across),seam?vec2(.0235,.0225):vec2(.0335,.0355)));
      float px=clamp(fwidth(u),.004,1.7);
      float glint=stripe(u-.777,.091,px)*(.29+.91*a)+stripe(u+.782,.054,px)*.59;
      float joint=stripe(u+.42,.128,px)+.68*stripe(u-.5,.093,px);
      float dust=sin(dot(wp,vec3(3.2,2.1,4.7))+R.x*9.);
      vec3 edge=mix(vec3(.005,.017,.017),vec3(.087,.156,.132),a+.121*dust);
      vec3 light=vec3(.805,.908,.859)*(glint*(.226+.61*ref+.29*a)+.173*F+.043*ref);
      vec3 col=(edge*(1.-joint*.87)+light)*(.35+.65*day)+l*.738;
      gl_FragColor=vec4(col,clamp(.689+.216*joint+.18*glint+.16*F,.0,.98));
    }`
  })
  const channel=new T.MeshStandardMaterial({color:0x244640,metalness:.38,roughness:.15,emissive:0x0e221e,transparent:true,opacity:.63,depthWrite:false})
  const arr:T.Object3D[]=[]
  for(const i of [-1,1]){
    arr.push(block('Polished top',12.021,.067,.071,6.507,.008,rim,0,i*2.89))
    arr.push(block('Glass thickness',11.991,.018,.023,6.531,.004,channel,0,i*2.923))
    arr.push(block('Polished return',.071,.067,5.767,6.507,.008,rim,i*5.979))
    for(const j of [-1,1]){
      arr.push(block('Bonded seam',.047,6.425,.045,3.279,.006,rim,i*5.998,j*2.887))
      arr.push(block('Return',.018,6.414,.024,3.27,.005,channel,i*5.967,j*2.885))
    }
  }
  for(const o of arr)o.renderOrder=10
  let days=412
  function update(sun:number,wet:number,count:number){
    day.value=sun;rain.value=wet
    if(days!==count) {
      days=count;digits.value.dispose();digits.value=plaqueTexture(count)
    }
  }
  return {root,plate,update}
}
