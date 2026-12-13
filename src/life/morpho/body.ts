import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3,
} from 'three'
import { mix, random } from '../../world/terrain'
import { contacts, type Leg } from './grip'
import { compoundEyes } from './eye'

type Section = [z:number, y:number, width:number, height:number, tint:number]
type Joint = [x:number, y:number, z:number, radius:number, tint:number]
const {sin,cos,PI}=Math
const TAU=2*PI
const ink=0x171820, umber=0x362620, biscuit=0xb99c74, pearl=0xecdfba
const color=new Color()

/** Loft through the transverse sections. Extra rings round the shoulders
 * of each abdominal plate without smoothing away the grooves between them. */
function roundSections(input:Section[],steps:number){
  const result:Section[]=[]
  const end=new Color()
  for(let i=0;i<input.length-1;i++){
    const a=input[Math.max(0,i-1)],b=input[i],c=input[i+1],d=input[Math.min(i+2,input.length-1)]
    for(let j=0;j<steps;j++){
      const t=j/steps,q=t*(1-t),dz=c[0]-b[0]
      function curve(k:number){
        const left=(c[k]-a[k])*dz/(c[0]-a[0])
        const right=(d[k]-b[k])*dz/(d[0]-b[0])
        return b[k]+(c[k]-b[k])*t*t*(3-2*t)+q*(left*(1-t)-right*t)
      }
      const pigment=color.setHex(b[4]).lerp(end.setHex(c[4]),t).getHex()
      result.push([b[0]+dz*t,curve(1),curve(2),curve(3),pigment])
    }
  }
  result.push(input[input.length-1])
  return result
}

// Lengths below are in milliworld units, converted once on upload.
class Anatomy {
  private xyz:number[]=[]
  private rgb:number[]=[]
  private triangles:number[]=[]
  get count(){return this.xyz.length/3}
  private point(x:number,y:number,z:number,c:number,shade=1) {
    color.setHex(c).multiplyScalar(shade)
    this.xyz.push(.001*x,.001*y,.001*z)
    this.rgb.push(color.r,color.g,color.b)
  }
  private ring(start:number, n:number) {
    for(let i=0;i<n;i++) {
      const a=start+i,b=start+(i+1)%n
      this.triangles.push(a,b,a+n,a+n,b,b+n)
    }
  }
  shell(sections:Section[], offset=0, sides=18, mottled=false) {
    for (let j=0;j<sections.length;j++) {
      const [z,y,w,h,tint]=sections[j]
      const start=this.xyz.length/3
      for(let i=0;i<sides;i++) {
        const a=i*TAU/sides
        const flank=mottled && Math.abs(sin(a)+.082*cos(z*.11))<.122 && cos(a*13+z*2.7)>.24
        const stripe=mottled?.068*cos(z*1.35+sin(a*25))+.18*cos(a*5+z*.141):0
        const tilt=mottled?sin(a)*(z< -40?1.54:-.59):0
        this.point(offset+w*cos(a),y+h*sin(a),z+tilt,flank ? 0x976f48 : tint,.84+.18*cos(a*3+z*.074)+stripe)
      }
      if(j) this.ring(start-sides,sides)
    }
  }
  chain(joints:Joint[], sides=6) {
    // Parallel-transport the cross-section, including around the tight coil
    // of the resting proboscis.
    const d=new Vector3(),u=new Vector3(1,0,0),v=new Vector3()
    for(let i=0;i<joints.length;i++) {
      const a=joints[Math.max(0,i-1)], b=joints[Math.min(joints.length-1,i+1)]
      const [x,y,z,w,tint]=joints[i]
      const start=this.xyz.length/3
      d.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
      u.addScaledVector(d,-u.dot(d)).normalize()
      v.crossVectors(d,u)
      for(let j=0;j<sides;j++) {
        const dx=w*cos(j*TAU/sides),dy=w*sin(j*TAU/sides)
        this.point(x+dx*u.x+dy*v.x,y+dx*u.y+dy*v.y,z+dx*u.z+dy*v.z,tint)
      }
      if(i) this.ring(start-sides,sides)
    }
  }
  tuft(x:number,y:number,z:number,w:number,dx:number,dy:number,dz:number,tint:number) {
    const start=this.xyz.length/3
    const twist=sin(z*3.1+y*5.7+x*.82)
    this.point(x-w*(dy+.29*dz),y+w*dx,z+w*twist,tint,.51)
    this.point(x+w*(dy+.29*dz),y-w*dx,z-w*twist,tint,.58)
    this.point(x+dx,y+dy,z+dz,tint,1.4)
    this.triangles.push(start,start+1,start+2)
  }
  geometry() {
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.xyz,3))
    g.setAttribute('color',new Float32BufferAttribute(this.rgb,3))
    g.setIndex(this.triangles)
    g.computeVertexNormals()
    return g
  }
}

function muscles(rest:Anatomy, ...shapes:Anatomy[]) {
  const geo=rest.geometry()
  const targets=shapes.map(shape=>shape.geometry())
  geo.morphAttributes.position=targets.map(target=>target.getAttribute('position'))
  geo.morphAttributes.normal=targets.map(target=>target.getAttribute('normal'))
  return geo
}

// A narrow membrane connects each pair of hardened sections. Radius and
// pigment vary separately, especially at the tibial spurs and tarsal pads.
const chitin=0x49332b, flax=0xdbc69e, ochre=0x876038
const profile:[number,number,number][]=[
  [0,2.77,ink],[.46,2.38,0x293342],[.83,2.29,chitin],[1,1.58,ink],
  [1.11,1.92,ochre],[1.37,2.05,biscuit],[1.61,1.86,chitin],[1.88,1.66,umber],
  [2,1.53,ink],[2.43,1.43,ink],[2.76,1.89,chitin],[3,2.02,biscuit],
  [3.11,1.77,flax],[3.3,1.63,ochre],[3.56,1.47,umber],[3.88,1.51,ink],
  [4,1.64,chitin],[4.13,1.43,ink],[4.28,1.41,umber],[4.73,1.31,biscuit],
  [4.87,1.49,ochre],[5,1.44,chitin],[5.06,.94,ink],[5.18,1.12,ochre],
  [5.66,1.14,biscuit],[5.89,1.13,umber],[6,.82,ink],[6.06,1.06,ochre],
  [6.41,1.01,chitin],[6.49,.72,ink],[6.56,.94,chitin],[6.91,.86,umber],
  [7,.72,ink],[7.12,.93,chitin],[7.36,.77,umber],[7.45,.57,ink],
  [7.54,.73,ochre],[7.79,.62,chitin],[7.94,.39,umber],[8,.075,ink]
]

function supportingLeg(skin:Anatomy,guide:Vector3[],rng:()=>number):Leg {
  const start=skin.count,stations:number[]=[]
  const sides=9,sections:Joint[]=[]
  const p=new Vector3(),tangent=p.clone(),n=p.clone(),out=p.clone(),dir=p.clone()
  function sample(t:number){
    const j=Math.min(7,Math.floor(t))
    return p.lerpVectors(guide[j],guide[j+1],t-j)
  }
  for(const [t,r,c] of profile){
    sample(t)
    sections.push([p.x,p.y,p.z,r,c])
    for(let i=0;i<sides;i++)stations.push(t)
  }
  skin.chain(sections,sides)
  // Fine sensory hairs, swept down the shaft. Two longer paired spurs
  // project from the distal end of the tibia.
  for(let i=0;i<114;i++){
    const spur=i<2
    const t=spur?4.91:1.13+rng()*6.41
    const j=Math.floor(t)
    const index=profile.findIndex(a=>a[0]>=t)
    const [a,r]=profile[index-1], [b,s]=profile[index]
    tangent.subVectors(guide[j+1],guide[j]).normalize()
    n.set(0,0,1).cross(tangent).normalize()
    const angle=spur?PI*(i+.33):TAU*rng()
    out.crossVectors(tangent,n).multiplyScalar(sin(angle)).addScaledVector(n,cos(angle))
    sample(t).addScaledVector(out,mix(r,s,(t-a)/(b-a))*.82)
    const length=spur?4.2:(.79+rng()**2*1.81)*(t<5?1:.64)
    dir.copy(out).multiplyScalar(spur?.53:.63+rng()*.57).add(tangent).multiplyScalar(length)
    skin.tuft(p.x,p.y,p.z,spur?.093:.073+rng()*.053,dir.x,dir.y,dir.z,spur?ochre:rng()>.8?biscuit:chitin)
    stations.push(t,t,t)
  }
  const point=(i:number)=>guide[i].clone().multiplyScalar(.001)
  return {start,stations,heel:point(6),pad:point(7),claw:point(8)}
}

function legs(fold:boolean) {
  const l=new Anatomy(),feet:Leg[]=[],rng=random(0xd9536)
  for(const s of [-1,1]) {
    // The true forelegs are little brushes folded against the breast. The
    // other four feet bear the weight and fold back in flight.
    l.chain([
      [6*s,-12,28,2.4,ink],[8*s,-15,33,1.79,umber],[9*s,-18,39,1.5,biscuit],
      [11*s,-19,42,1.5,flax],[12*s,-19,43,1.64,ochre],[15*s,-17,49,2.13,flax],
      [16*s,-16,51,2.2,biscuit],[17*s,-13,50,1.66,chitin],[18*s,-11,48,1.6,flax],
      [16*s,-12,45,1.16,biscuit],[15*s,-13,43,.25,umber],
    ],9)
    for(const dir of [-1,1]) {
      const knee=dir===1 ? 17 : -19
      const w=dir===1 ? 41 : 49
      const t=dir===1 ? 26 : -40
      const joint=(x:number,y:number,z:number)=>new Vector3(s*x,y,knee+z)
      feet.push(supportingLeg(l,[
        joint(6,-11,-3), joint(15,-22,0),
        fold?joint(20,-19,-18):joint(34,-14,3),
        fold?joint(22,-20,-20):joint(36,-15,4),
        fold?joint(19,-26,-37):joint(w,-38,t*.38),
        fold?joint(18,-29,-52):joint(w+2,-48,t*.55),
        fold?joint(17,-29,-59):joint(w+3,-57,t*.75),
        fold?joint(14,-28,-67):joint(w+5,-60,t),
        fold?joint(13,-27,-74):joint(w+6,-60,t*1.17),
      ],rng))
    }
  }
  return {skin:l,feet}
}

function tongue(unfurl:number) {
  const p=new Anatomy(), joints:Joint[]=[]
  let y=-9,z=63
  for(let i=0;i<=52;i++) {
    const t=i/52
    const a=1.27 - 1.05*t - (1-unfurl)*(4.2*t+10*t*t)
    const open=1.28+.58*t+.21*cos(t*TAU)
    joints.push([0,y,z,1.31-.7*t,i<4?biscuit:0x754523])
    const theta=mix(a,open,unfurl)
    z+=1.02*cos(theta); y-=1.02*sin(theta)
  }
  p.chain(joints,6)
  return p
}

function feeler() {
  const spike=new Anatomy(), joints:Joint[]=[]
  for(let i=0;i<=96;i++) {
    const t=i/96
    const w=t>.78 ? .68+1.28*sin((t-.78)*PI/.22)**2 : 1.24-.63*t
    const joint=i%3===0
    const tint=i>89?(joint?ochre:biscuit):(joint?0x573b29:i%2?ink:umber)
    joints.push([67*t+13*t*t,37*t-18*t*t*t,142*t-9*t*t,w*(joint?.86:1),tint])
  }
  spike.chain(joints)
  return spike.geometry()
}

export function insect(index:number) {
  const rng=random(0x9de67aca+index)
  const front=new Anatomy(), tail=new Anatomy(), lenses=new Anatomy()
  front.shell(roundSections([
    [-43,-2,3,4,ink], [-34,-2,10,14,ink], [-26,0,15,16,0x24334d],
    [-17,1,17,19,0x212733], [-4,0,18,19,0x193452], [12,0,17,18,0x254972],
    [24,-1,15,16,ink], [31,0,13,13,0x314961], [38,0,9,10,ink], [42,0,4,5,ink],
  ],3),0,29,true)
  front.shell(roundSections([
    [34,0,6,6,ink], [42,0,12.6,12.4,ink], [51,1,16,13.7,0x302620],
    [59,1,15,13,0x1e1b21], [66,0,8,8,ink], [68,-.6,4,5.6,umber], [69,-1,.1,.1,ink],
  ],4),0,31,true)
  for(const s of [-1,1]) {
    const facets:Section[]=[]
    for(let i=0;i<=22;i++) {
      const t=i*PI/22
      facets.push([54-10.5*cos(t),1+1.8*cos(t),7.2*sin(t),10.4*sin(t),i<3?0x564738:0x231e21])
    }
    lenses.shell(facets,13.4*s,26)
    front.chain([[5*s,-9,54,2.1,umber],[5*s,-11,62,2.35,biscuit],[5*s,-9,67,2.44,pearl],[4*s,-5,69,2.1,0xa68764],[4*s,-2,70,.66,ink]])
    front.chain([[9*s,9,50,2.5,biscuit],[8*s,10,56,1.8,pearl],[7*s,10,60,1.1,ink]])
    // Downy collar, a cream eye-ring and stiff brushes on the reduced forelegs.
    for(let i=0;i<389;i++){
      const t=rng()*TAU,r=10.4+rng()*1.24
      const x=11.6+1.6*rng(),y=r*sin(t)+1-1.8*cos(t),z=54+r*cos(t)
      const pigment=sin(t)>.74||cos(t)<-.8?(rng()>.41?biscuit:0x80522e):rng()>.87?0x986039:ink
      front.tuft(x*s,y,z,.082+rng()*.071,s*(2.1+rng()),sin(t)*1.24,cos(t)*1.87-1.54,pigment)
    }
    for(let i=0;i<272;i++){
      const t=rng(),a=rng()*TAU
      const r=1.3+rng()*.5
      const x=11+t*5+r*cos(a)
      const y=-19+t*3+r*sin(a)
      front.tuft(x*s,y,42+9*t,.11,s*(cos(a)*1.64+.5),sin(a)*1.66,1.4+rng()*2,rng()<.73?biscuit:pearl)
    }
    for(let i=0;i<226;i++) {
      const theta=rng()*TAU
      const x=cos(theta),y=sin(theta)
      front.tuft(5*s+2*x,-8+3.1*y,62+5*rng(),.13,1.82*x,1.6*y,2.4*rng(),rng()<.73?biscuit:pearl)
    }
  }
  const rings:Section[]=[[-163,2,.08,.08,ink],[-160,2,3,2.4,umber]]
  const segments=[-158,-148,-136,-122,-106,-88,-69,-52,-39]
  for(let j=0;j<segments.length-1;j++){
    const z=segments[j], length=segments[j+1]-z
    const t=(z+158)/119
    const y=2-5*t,w=4.72+7*sin(2.42*t+.22)
    rings.push([z,y,.95*w,.88*w,0x282022],[z+1.8,y,w,w*.946,chitin],
      [z+length*.4,y-.12,w*1.03,w*.98,ink],[z+length*.73,y-.24,w*1.04,w,0x1a2535])
  }
  rings.push([-36,-2,8,9,ink],[-27,0,4,3,ink])
  const plates=roundSections(rings,3)
  tail.shell(plates,0,26,true)
  for(let i=0;i<2200;i++) {
    const a=rng()*TAU, t=rng()*2-1, r=Math.sqrt(1-t*t)
    const x=cos(a), y=sin(a)
    if(Math.abs(x*r)>.57 && t>-.66&&Math.abs(y*r)<.74)continue
    const light=y>.24&&t>.49||t<-.37&&y>.31
    const c=light?(rng()<.31?pearl:0x9a6f45):rng()>.69?0x43312b:ink
    const h=1.4+rng()*1.78
    front.tuft(15.6*x*r,14*y*r+.45,51+t*17,.071+rng()*.07,
      h*x*r+(rng()-.5)*.8,h*y*r,2.6*t-1.54+rng(),c)
  }
  for(let i=0;i<5780;i++) {
    const a=rng()*TAU, t=rng()*2-1, r=Math.sqrt(1-t*t)
    const x=cos(a), y=sin(a), h=1.7+rng()**2*3.35
    const pale=Math.abs(y)<.21 && t>.01
    const c=pale ? (rng()<.35?pearl:umber) :
      y<-.1 ? (rng()<.8?umber:0x795b45) :
      rng()<.45 ? ink : (rng()<.7?0x264470:0x32689a)
    const w=17.4*r**.66
    front.tuft(x*w,y*w*1.06,t*37,.072+rng()*.159,
      x*h+t*rng(),y*h+rng()*.8,-1.7-rng()*3.6,c)
  }
  for(let i=0;i<1080;i++){
    const a=rng()*TAU,z=20+17*rng(),t=(z-20)/17
    const r=15.48-6.2*t*t,x=cos(a),y=sin(a)
    const tint=Math.abs(y)<.21 && rng()>.63?biscuit:y<-.37?umber:rng()>.68?0x2d5079:ink
    front.tuft(x*r,y*r,z,.071+rng()*.086,x*1.82,y*1.87,-1.63-rng()*2.38,tint)
  }
  // Abdominal scales lie flat over each plate, with the longer filaments
  // overlapping the articulation. Follow the slight tilt of the joints.
  for(let i=0;i<4300;i++) {
    const a=rng()*TAU,x=cos(a),y=sin(a)
    const k=2+rng()*(plates.length-10),j=Math.floor(k),f=k-j
    const z=mix(plates[j][0],plates[j+1][0],f)
    const h=mix(plates[j][1],plates[j+1][1],f)
    const w=mix(plates[j][2],plates[j+1][2],f)
    const r=mix(plates[j][3],plates[j+1][3],f)
    const line=Math.abs(y+.14+.08*sin(.164*z))
    const fleck=line<.16 && cos(.42*z+sin(a*14))>.09 && rng()<.5
    const c=fleck?(rng()<.24?biscuit:0x946338):
      y<-.22?(rng()>.7?0x7d5534:umber):(rng()>.61?0x2d4d69:ink)
    const lift=.51+rng()**2*1.54
    tail.tuft(x*w*.983,h+y*r*.983,z+1.54*y,.059+.122*rng(),
      x*lift,y*lift,-1.38-rng()*2.21,c)
  }
  const shell=new MeshStandardMaterial({roughness:.7,vertexColors:true,side:DoubleSide})
  const eyes=compoundEyes()
  const body=new Mesh(front.geometry(),shell), abdomen=new Mesh(tail.geometry(),shell)
  const face=new Mesh(lenses.geometry(),eyes)
  const a=new Mesh(feeler(),shell), b=new Mesh(a.geometry,shell)
  b.scale.x=-1
  a.position.set(.007,.009,.057); b.position.set(-.007,.009,.057)
  const support=legs(false)
  const tarsi=new Mesh(muscles(support.skin,legs(true).skin),shell)
  const straw=new Mesh(muscles(tongue(0),tongue(.38),tongue(1)),shell)
  body.castShadow=abdomen.castShadow=true
  return {
    objects:[body,abdomen,face,a,b,tarsi,straw],
    grip:contacts(tarsi,straw,support.feet,abdomen),
    pose(time:number, airborne:number, drink:number, beat:number, turn:number) {
      const t=time+index*11.3
      const sniff=.5+.5*cos(t*1.03+sin(t*.72)*1.6)
      const twitch=sniff**5*(.1+.12*drink)
      a.rotation.y=.035*sin(t*2.7)+twitch*sin(8*t)+.06*turn
      b.rotation.y=.031*cos(t*2.3)+twitch*cos(8*t)+.06*turn
      a.rotation.x=.21*airborne+.14*drink+.035*cos(t*1.7)
      b.rotation.x=.26*airborne+.13*drink+.039*sin(t*1.57)
      tarsi.morphTargetInfluences![0]=airborne
      straw.morphTargetInfluences![0]=1-Math.abs(2*drink-1)
      straw.morphTargetInfluences![1]=Math.max(0,2*drink-1)
      abdomen.rotation.x=-.044-.13*airborne+.065*beat+.013*sin(2.3*t)
      abdomen.rotation.y=.08*turn+.009*sin(t*3.1)
    }
  }
}
