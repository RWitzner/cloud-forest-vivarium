import * as T from 'three'
import { clamp, floorY, random, smooth, X, Z } from './terrain'
import { collars } from './collar'
import { buttresses } from './roots'
import { color, grain3, noise, stem, Surface, v3, type Knot } from './craft'
import type { Habitat } from './habitat'
import type { MossGarden } from './moss'
import type { hardscapeMaterials } from './material'
import type { createBotany, PlantKind } from './botany'

const {sin,cos,PI}=Math

/** Driftwood is drawn as limbs, not a random branching fractal. The placement
 * leaves unimpeded routes along the front bank and under the low log. */
const arms:Knot[][]=[
  // The principal snag, with a steep fork and a long lateral.
  [[-4.77,1.52,-.96,.79],[-4.67,2.19,-.84,.85],[-4.17,2.88,-.89,.59],
    [-4.01,3.54,-.58,.611],[-3.63,3.98,-.61,.44],[-3.35,4.49,-.51,.445],
    [-2.64,4.82,-.77,.313],[-2.25,5.1,-.72,.298],[-1.42,5.32,-.48,.23],
    [-.98,5.53,-.42,.156],[-.26,5.69,-.38,.096],[.48,6.12,-.63,.011]],
  [[-4,3.32,-.7,.45],[-4.44,4.09,-.78,.41],[-4.4,4.56,-.92,.309],[-4.62,5.17,-1.12,.228],
    [-4.54,5.81,-1.32,.154],[-4.76,6.23,-1.09,.043],[-4.8,6.29,-1.07,.009]],
  [[-4.41,4.42,-.98,.239],[-4.86,4.73,-.84,.159],[-5.21,4.76,-.55,.139],[-5.43,5.15,.22,.11],
    [-5.64,5.34,.83,.078],[-5.53,5.66,1.61,.042],[-5.26,6.21,1.94,.008]],
  [[-3.54,4.18,-.56,.36],[-3.2,4.48,-.17,.264],[-3.14,4.89,.41,.186],[-2.73,5.34,.52,.163],
    [-2.52,5.76,.86,.109],[-2.59,6.26,1.03,.026]],
  [[-2.69,5.31,.53,.127],[-2.26,5.43,.93,.107],[-1.74,5.52,1.14,.089],
    [-1.36,5.83,1.44,.049],[-.87,6.21,1.84,.01]],
  [[-3.32,4.38,-.55,.22],[-2.86,4.29,-.34,.158],[-2.08,4.49,-.14,.11],
    [-1.44,4.47,-.02,.079],[-.99,4.7,.14,.037],[-.54,4.71,.19,.006]],
  [[-2.21,5.09,-.68,.168],[-2.27,5.44,-1.3,.12],[-1.99,5.99,-1.48,.075],[-1.74,6.35,-1.42,.013]],
  // Buttresses
  [[-4.07,3.56,-.56,.42],[-3.99,2.81,.06,.37],[-3.64,2.43,.43,.26],
    [-3.61,2.07,.88,.204],[-3.33,1.63,1.22,.13],[-3.15,1.34,1.63,.06]],
  [[-4.46,2.53,-.36,.41],[-4.8,2.01,.16,.34],[-4.84,1.75,1.11,.21],
    [-4.54,1.65,1.58,.125],[-4.49,1.42,2.21,.09],[-4.03,1.27,2.59,.015]],
  [[-4.11,3.15,-.71,.5],[-3.62,2.72,-.63,.366],[-3.03,2.43,-.78,.243],
    [-2.46,1.92,-.65,.201],[-2.03,1.72,-.61,.12],[-1.62,1.53,-.43,.02]],
  // Low fallen wood, naturally wedged under a root.
  [[-4.37,2.64,-.84,.43],[-3.78,2.63,-.44,.42],[-3.23,2.56,-.15,.375],
    [-2.82,2.6,.01,.329],[-2.16,2.49,.08,.28],[-1.85,2.42,-.09,.25],
    [-1.37,2.23,-.27,.262],[-.92,2.04,-.35,.181],[-.58,1.62,-.06,.119],[-.27,1.53,.1,.047]],
  [[-2.4,2.53,.06,.11],[-1.98,2.65,.257,.107],[-1.6,2.63,.36,.076],
    [-1.18,2.77,.46,.05],[-1.08,2.82,.53,.03],[-1.036,2.87,.56,.017]],
  // Background trunks and an overhanging bank on the right.
  [[-2.28,1.37,-2.36,.38],[-2.19,3.27,-2.37,.34],[-2.57,3.99,-2.35,.23],
    [-2.38,4.61,-2.35,.18],[-2.93,5.77,-2.26,.135],[-2.86,6.31,-2.21,.061]],
  [[5.27,1.74,-1.61,.49],[5.16,2.66,-1.37,.51],[5.37,3.31,-.99,.41],[5.13,4.28,-.85,.313],
    [5.26,4.73,-.57,.289],[4.99,5.33,-.11,.179],[4.4,5.68,.12,.17],[3.95,6.23,.12,.038]],
  [[5.15,4.18,-.88,.27],[4.89,4.42,-.97,.238],[4.34,4.75,-1.22,.19],
    [4.17,5.17,-1.31,.16],[3.51,5.49,-1.24,.136],[2.93,5.45,-1.06,.093],
    [2.4,5.77,-1.11,.053],[1.84,5.83,-1.21,.007]],
  [[5.21,4.77,-.46,.175],[5.33,5.33,.06,.178],[5.2,5.81,.57,.091],[5.42,6.32,.98,.038]],
  [[5.07,3.15,-1.19,.29],[5.51,2.7,-.32,.32],[5.72,2.4,.15,.19],[5.51,1.86,.75,.19],[5.24,1.32,1.08,.04]],
]

export function forest(seed:number,habitat:Habitat,moss:MossGarden,plants:ReturnType<typeof createBotany>,mat:ReturnType<typeof hardscapeMaterials>,ledges:Knot[]){
  const rand=random(seed), root=new T.Group()
  const timber=new Surface(),strings=new Surface()
  const wood=color(0x865337),dark=color(0x553623),silver=color(0x94714a),vine=color(0x725336),green=color(0x627032)
  const {plant}=plants
  function liana(knots:Knot[],sides=6){
    stem(strings,knots,vine.clone().lerp(green,rand()).multiplyScalar(.73+rand()*.63),rand,sides,9,.104)
  }
  function hanging(origin:T.Vector3,length:number,width:number,n:number){
    for(let i=0;i<n;i++){
      const knots:Knot[]=[], phi=rand()*6.28,off=rand()
      const r=width*(.32+.82*rand()), l=length*(i===0?1:.24+.67*rand()),steps=4+Math.floor(l*3)
      for(let j=0;j<=steps;j++){
        const f=j/steps
        const u=(.038+off*.18)*smooth(0,.27,f)+.03*sin(f*16+off)
        const x=origin.x+u*cos(phi+1.23*f)+.03*sin(f*13+off)
        const z=origin.z+u*sin(phi+1.23*f)+.05*sin(f*5+off)
        const y=Math.max(floorY(x,z)-.06,origin.y-f*l)
        knots.push([x,y,z,Math.max(.0008,r*(1-f**1.45))])
      }
      liana(knots,4)
    }
  }
  const colonize=random(seed+93)
  const lichen=color(0x9b9b66),fuzz=color(0x9fb438),deep=color(0x47692d)
  /** Work directly on the transported bark rings. A patch can cross all
   * the furrows of the wood, with every tuft rooted in a real triangle. */
  function epiphylls(start:number,sides:number,axis:{p:T.Vector3,r:number}[]){
    const stride=sides+1
    const s=v3(),n=v3(),grain=new T.Color(),origin=v3(),edge=v3(),next=v3()
    const mass=new Float32Array(stride*axis.length)
    for(let i=0;i<axis.length;i++){
      const {p,r}=axis[i]
      if(r<.055||p.y<1.46)continue
      for(let j=0;j<=sides;j++){
        const k=i*stride+j
        const ptr=(start+k)*3
        s.fromArray(timber.p,ptr)
        const {x,y,z}=s
        n.subVectors(s,p).normalize()
        const a=grain3(2.6*x,2.1*y,2.6*z),b=grain3(7*x,9*y,9*z),c=grain3(x*23,y*27,z*17)
        const film=a*.61+b*.28+c*.11+n.y*.197
        const coverage=smooth(.562,.826,film)*smooth(.057,.188,r)
        mass[k]=coverage
        const l=smooth(.66,.93,b*.57+c*.43)
        grain.fromArray(timber.c,ptr).lerp(lichen,l*.57).lerp(deep,coverage).lerp(fuzz,coverage*coverage*.67)
          .multiplyScalar(.73+.55*c).toArray(timber.c,ptr)
      }
    }
    for(let i=0;i<axis.length-1;i++)for(let j=0;j<sides;j++){
      const k=i*stride+j
      const density=.25*(mass[k]+mass[k+1]+mass[k+stride]+mass[k+stride+1])
      if(density<.13)continue
      for(const flip of [0,1]){
        origin.fromArray(timber.p,3*(start+k+flip*(stride+1)))
        edge.fromArray(timber.p,(start+k+1)*3).sub(origin)
        next.fromArray(timber.p,(start+k+stride)*3).sub(origin)
        const count=Math.floor(n.crossVectors(edge,next).length()*(244+760*density)*density+colonize())
        if(!count)continue
        n.subVectors(origin,axis[i+flip].p).normalize()
        n.y+=.46
        n.normalize()
        for(let l=0;l<count;l++){
          const a=Math.sqrt(colonize()),b=a*colonize()
          s.copy(origin).addScaledVector(edge,b).addScaledVector(next,a-b).addScaledVector(n,-.004)
          grain.copy(deep).lerp(fuzz,density*.7+.38*colonize())
          moss.shoot(s.x,s.y,s.z,(.021+.042*colonize())*(.63+.67*density),grain,n)
        }
      }
    }
  }
  const branches:{start:number,end:number}[]=[]
  function limb(path:Knot[],index:number) {
    const radius=path[0][3]
    const tint=dark.clone().lerp(wood,rand()*.88).lerp(silver,rand()*.41)
    const points:{p:T.Vector3,t:T.Vector3,r:number,u:number}[]=[]
    const initial=timber.i.length
    const start=timber.count, sides=radius>.29?26:14
    stem(timber,path,tint,rand,sides,radius>.29?14:10,.182,
      (p,t,r,u)=>points.push({p:p.clone(),t:t.clone(),r,u}))
    branches.push({start:initial,end:timber.i.length})
    epiphylls(start,sides,points)
    let last=v3(0,200,0)
    for(const {p,t,r} of points){
      if(r>.051&&p.distanceTo(last)>Math.max(.11,r*.8)){
        habitat.obstacle(p.x,p.y,p.z,r*1.04)
        last.copy(p)
      }
      if(rand()<.313&&r>.082&&p.y>1.92){
        // A few tufts carry strands of beard lichen downwards.
        const scale=r*(.54+.62*rand())
        const n=v3(0,-.66,.48+rand()*.5)
        n.addScaledVector(t,-n.dot(t)).normalize()
        const tone=lichen.clone().multiplyScalar(.57+.43*rand())
        if(p.y<2.89||colonize()>.41)continue
        const q=p.clone().addScaledVector(n,r*.79)
        for(let k=0;k<6;k++){
          const x=q.x+colonize()*.15-.058,z=q.z+colonize()*.123,y=q.y
          const l=scale*(.52+1.24*colonize())
          stem(strings,[[x,y,z,.005],[x-.03,y-l*.27,z+.057,.004],
            [x+.028,y-l*.66,z+.079,.0024],[x-.014,y-l,z+.091,.0006]],tone,colonize,3,7,.14)
        }
      }
    }
    // Long directional furrows, lianas, and the separated fibrous edge on a break.
    const n=Math.floor(2+radius*8)
    for(let k=0;k<n;k++){
      const knots:Knot[]=[]
      const phi=k*6.28/n,wrap=(rand()-.5)*8.4
      const ivec=v3(1,.23,0)
      for(let j=0;j<points.length;j+=4){
        const {p,t,r,u}=points[j]
        ivec.addScaledVector(t,-t.dot(ivec)).normalize()
        const ortho=v3().crossVectors(t,ivec).normalize()
        const a=phi+u*wrap+sin(11*u+phi)*.24
        const q=p.clone().addScaledVector(ivec,cos(a)*r*.901).addScaledVector(ortho,sin(a)*r*.892)
        knots.push([q.x,q.y,q.z,r*(.047+rand()*.065)*(.28+.7*sin(u*PI))])
      }
      if(knots.length>2)stem(strings,knots,tint.clone().lerp(silver,rand()*.72),rand,5,8,.123)
    }
    if(index>=7&&index<=9 || index===16)return
    for(let j=0;j<points.length;j+=4){
      const {p,t,r,u}=points[j]
      if(p.y<3||u<.22||p.y>6.36)continue
      if(rand()<.34&&r>.071)hanging(p,.33+rand()*1.63,r*.069,2+Math.floor(rand()*5))
      if(rand()<.2&&r>.081){
        const q=p.clone().addScaledVector(v3(0,-.074,.96),r*.81)
        plant('trailer',q.x,q.y,q.z,.49+rand()*2.2,(rand()-.5)*1.75)
      }
      if(p.y>4.78 && (rand()<.51||u>.92)){
        const len=.74+rand()*1.34
        const a=rand()*6.28
        const q=p.clone().addScaledVector(t,.15*r)
        plant('crown',q.x,q.y,q.z,len,a,-.26+rand()*.8)
        if(rand()<.7)plant('crown',p.x,p.y,p.z,len*.81,a+1.41,.7*rand())
      }
    }
  }
  arms.forEach(limb)
  const forks=[[10,11],[0,10],[0,7],[0,8],[0,1],[0,3],[3,4],[0,5],[13,14]]
  collars(timber,strings,branches,forks)
  // Vines span forks. Their asymmetric hang gives gravity a visible direction.
  liana([[-4.57,5.58,-1.17,.043],[-4.43,5.09,-.75,.035],[-4.28,4.23,-.19,.043],[-3.83,3.91,.176,.039],
    [-3.12,3.79,.25,.048],[-2.63,4.086,.16,.033],[-2.29,4.51,-.14,.046],[-2.22,5.09,-.63,.031]],9)
  liana([[-2.59,5.9,.97,.034],[-2.3,5.41,.95,.034],[-2.07,5.19,.47,.031],[-1.71,5.03,-.39,.026],
    [-.89,4.95,-.52,.024],[-.3,5.27,-.42,.016],[.11,5.89,-.52,.012]],7)
  liana([[5.35,5.8,.67,.031],[5.14,5.09,.83,.034],[4.73,4.61,.8,.025],[4.02,4.39,.14,.025],
    [3.74,4.79,-.67,.019],[3.49,5.5,-1.26,.021]],7)
  for(const [x,y,z,l] of [[-5.3,4.89,-.04,2.24],[-3.28,4.46,.13,1.53],[-2.15,5.12,.72,1.47],[-1.51,5.24,-.3,1.14],[4.31,5.63,.13,1.72],[5.13,4.86,-.23,1.86],[2.99,5.47,-1.04,.92]]){
    hanging(v3(x,y,z),l,.012,8)
    plant('trailer',x,y,z,l*1.15,.7*rand())
  }

  const epiphytes:[PlantKind,number,number,number,number,number,number][]=[
    ['heart',-4.72,4.87,-.57,1.34,-.53,.51],['fern',-5.3,5.08,.194,1.67,.46,.41],
    ['bromeliad',-4.41,3.99,-.122,1.148,-.44,.55],['flower',-4.08,3.96,-.084,1.084,.12,.4],
    ['maidenhair',-3.85,3.48,-.26,1.07,.97,.44],['fern',-3.28,4.62,.02,1.416,1.23,.46],
    ['heart',-2.69,5.41,.59,1.26,1.46,.52],['bromeliad',-2.19,5.28,-.51,1.08,.77,.15],
    ['fern',-1.11,5.51,-.32,1.3,1.0,.22],['maidenhair',-2.78,2.84,.03,1.12,-.20,.27],
    ['bromeliad',-3.29,2.87,-.065,.824,.14,.53],['fern',-5.26,3.46,-1.17,1.55,1.52,.37],
    ['fern',4.53,4.82,-1.21,1.45,-1.51,.43],['calathea',5.04,4.32,-.7,1.42,-.3,.35],
    ['flower',4.74,4.6,-.93,1.11,-.19,.23],['bromeliad',5.19,3.66,-.81,1.19,-.47,.34],
    ['fern',5.32,5.65,.52,1.45,-.66,.47],['heart',4.21,5.71,.09,1.38,-1.38,.69],
    ['fern',3.24,5.52,-1.13,1.4,-1.18,.32],['maidenhair',2.93,5.52,-1.06,.98,-.77,.19],
  ]
  for(const b of epiphytes)plant(...b)
  for(const [x,y,z,s] of ledges){
    const kind:PlantKind=rand()<.44?'fern':rand()<.23?'bromeliad':rand()<.46?'maidenhair':'heart'
    plant(kind,x,y-.045,z,s*(.77+.47*rand())*(x>1.92&&x<3.82?.69:1),(rand()-.5)*3,.31*rand())
    if(s>.45&&rand()<.43)plant('trailer',x,y-.035,z+.052,s*(.91+.8*rand()),rand())
  }
  // The rear bank remains transparent between buttresses. Small epiphytes
  // take root on an actual bark sample, including on the gallery side.
  const baulks:Knot[][]=[
    [[-5.3,1.86,-2.16,.362],[-5.22,2.77,-2.18,.27],[-4.82,3.54,-2.22,.256],
      [-4.94,4.24,-2.33,.16],[-4.38,4.93,-2.09,.12],[-4.54,5.81,-1.32,.08]],
    [[-4.85,3.34,-2.17,.142],[-4.46,3.53,-2.29,.157],[-3.9,3.98,-2.25,.134],
      [-3.02,4.21,-2.24,.146],[-2.57,3.99,-2.35,.098]],
    [[-3.54,1.68,-2.37,.337],[-3.57,2.66,-2.26,.322],[-4.09,3.04,-2.22,.22],[-4.05,3.79,-2.06,.144],
      [-3.76,4.88,-1.43,.074],[-3.18,5.45,-1.05,.011]],
    [[-4.04,3.51,-2.13,.14],[-4.28,3.08,-1.84,.142],[-4.27,2.46,-1.77,.21],[-4.67,1.75,-1.64,.044]],
    [[-2.24,2.91,-2.37,.213],[-1.88,2.48,-2.43,.17],[-1.71,2.33,-2.28,.19],
      [-1.22,2.07,-2.1,.148],[-1.087,1.74,-2.213,.072]],
    [[-2.19,3.05,-2.36,.196],[-2.38,2.52,-2.56,.156],[-2.91,2.21,-2.68,.129],
      [-3.21,1.71,-2.41,.039]],
    [[-2.36,3.87,-2.36,.167],[-1.54,3.58,-2.29,.141],[-1.16,3.633,-2.34,.138],
      [-.77,3.95,-2.31,.098],[-.43,4.62,-2.32,.068],[-.54,5.13,-2.39,.033]],
    [[-1.11,3.71,-2.34,.089],[-.85,3.12,-2.12,.154],[-.36,2.71,-2.33,.11],[.31,2.34,-2.21,.11],
      [.63,2.41,-2.17,.093],[1.16,1.71,-1.91,.068]],
    [[5.07,1.64,-2.19,.374],[4.84,2.78,-2.18,.24],[5.06,3.75,-2.36,.261],
      [4.67,4.25,-2.11,.232],[4.08,4.8,-1.7,.157],[4.15,5.16,-1.31,.12]],
    [[4.89,2.63,-2.2,.23],[5.34,2.41,-2.41,.13],[5.42,2.21,-2.62,.109],[5.74,1.85,-2.63,.022]],
    [[4.63,4.38,-2.04,.214],[3.91,4.16,-2.38,.11],[3.34,3.66,-2.53,.145],[2.98,2.24,-2.23,.156]],
    [[3.31,3.59,-2.5,.095],[2.72,3.79,-2.39,.123],[2.39,4.46,-2.29,.09],[2.28,5.35,-2.32,.052]]
  ]
  const seats:T.Vector3[]=[]
  const trail=random(seed+17)
  for(const path of baulks){
    const along:{p:T.Vector3,r:number}[]=[]
    const start=timber.count, sides=14,initial=timber.i.length
    stem(timber,path,dark.clone().lerp(silver,.1+trail()*.3),trail,sides,11,.17,
      (p,t,r)=>along.push({p:p.clone(),r}))
    branches.push({start:initial,end:timber.i.length})
    epiphylls(start,sides,along)
    for(let i=0;i<along.length;i++){
      const {p,r}=along[i]
      if(i%2===0)habitat.obstacle(p.x,p.y,p.z,r*1.046)
      for(let j=0;j<sides;j+=2){
        const q=v3().fromArray(timber.p,(start+i*(sides+1)+j)*3)
        if(q.y>=p.y&&q.z< -1.84&&q.z> -2.632)seats.push(q.lerp(p,.12))
      }
    }
  }
  const attach=(x:number,y:number)=>{
    const h=floorY(x,-2.4)
    if(y<h+.21)return v3(x,h-.05,-2.4)
    let best=Infinity,anchor=seats[0]
    for(const a of seats){
      const loss=(x-a.x)**2+(y-a.y)**2+(a.z+2.42)**2
      if(loss<best){best=loss;anchor=a}
    }
    return anchor
  }
  for(let i=0;i<48;i++){
    const x=(rand()-.5)*11.5,h=5.81-2.68*Math.exp(-((x-.84)**2)/3.18)+noise(x*1.133,3)*.36
    const y=1.97+rand()*(h-1.97)
    if(x>1.24&&y<4.2&&x<4.85)continue
    const q=attach(x,y)
    if(rand()<.42)plant('trailer',q.x,q.y,q.z,.73+rand()*1.57,rand())
    plant(rand()<.45?'fern':'heart',q.x,q.y,q.z,.49+rand()*1.25,rand()-.42,.71)
  }
  const flank:Knot[][]=[
    [[-5.48,1.39,1.58,.294],[-5.47,2.4,1.29,.302],[-5.63,3.019,1.38,.228],
      [-5.59,3.79,1.36,.16],[-5.48,4.23,1.08,.136],[-5.63,5.34,.83,.097]],
    [[-5.61,3.61,1.37,.114],[-5.41,3.65,1.48,.088],[-5.13,3.76,1.63,.059],
      [-4.84,4.05,1.71,.034],[-4.53,4.19,1.62,.007]],
    [[5.53,1.221,1.68,.319],[5.588,1.682,1.574,.334],[5.46,2.52,1.1,.294],[5.64,3.37,1.36,.21],
      [5.66,4.13,1.55,.168],[5.41,4.46,1.54,.122],[5.29,4.92,1.12,.071],[5.21,5.82,.57,.047]],
    [[-2.37,4.61,-2.36,.15],[-1.81,4.97,-2.26,.136],[-1.41,5.15,-2.34,.099],
      [-.54,5.13,-2.39,.075],[.13,5.33,-2.22,.065],[.62,5.83,-2.48,.024],[.84,6.23,-2.59,.005]],
    [[4.13,5.11,-1.3,.101],[3.73,5.19,-1.56,.095],[2.99,5.19,-1.97,.091],
      [2.28,5.35,-2.32,.066],[1.84,5.14,-2.47,.038],[1.33,4.86,-2.53,.014]],
  ]
  for(const branch of flank){
    const start=timber.i.length
    stem(timber,branch,dark,rand,16,10,.18,(p,t,r)=>{
      if(r>.18&&p.y<2.6)habitat.obstacle(p.x,p.y,p.z,r*1.04)
    })
    branches.push({start,end:timber.i.length})
  }
  for(const b of [
    ['heart',-5.59,3.61,1.36,1.61,.64,.29],['fern',-5.48,4.26,1.05,1.45,.49,.21],
    ['calathea',-5.47,2.36,1.4,1.33,.68,.26],['maidenhair',-5.35,2.51,1.4,1.04,.85,.39],
    ['trailer',-5.56,4.9,1.06,2.34,.43,0],['trailer',-5.14,3.75,1.62,1.68,.22,.02],
    ['bromeliad',5.51,2.51,1.14,1.38,-1.08,.34],['heart',5.64,3.37,1.38,1.46,-1.1,.43],
    ['fern',5.66,4.13,1.56,1.37,-.92,.17],['trailer',5.21,5.61,.74,2.46,-.39,.04],
    ['trailer',5.4,4.48,1.57,2.52,-.72,.05],['maidenhair',5.37,4.58,1.48,1.12,-.91,.37],
    ['fern',-1.42,5.14,-2.34,1.19,.82,.59],['crown',-.58,5.14,-2.39,1.1,1.51,-.47],
    ['crown',-.34,5.16,-2.38,1.32,.31,.3],['trailer',.18,5.4,-2.25,1.38,.31,.3],
    ['trailer',1.8,5.14,-2.44,1.12,-.7,0],['crown',1.87,5.18,-2.43,1.16,-1.41,.7],
    ['fern',2.24,5.36,-2.25,1.14,-1.27,.14],['heart',2.99,5.21,-1.98,1.07,-1.22,.71],
    ['trailer',2.29,5.35,-2.21,1.43,-.69,.06],
    ['heart',-4.91,2.01,.36,1.86,.75,.19],['calathea',-4.49,1.87,.08,1.46,1.15,.42]
  ] as typeof epiphytes)plant(...b)
  // These landing sites are on the top surface of the lateral limbs.
  habitat.perches.push(
    {x:-1.6,y:2.697,z:.347,slopeX:.084,slopeZ:.01},
    {x:-1.24,y:4.617,z:.058,slopeX:.47,slopeZ:.16},
    {x:-.53,y:5.72,z:-.373,slopeX:.1,slopeZ:.06},
    {x:-1.87,y:2.664,z:-.066,slopeX:-.31,slopeZ:.12}
  )
  for(const [x,y,size] of [[-5.27,2.97,1.13],[-4.66,4.21,1.02],[-3.05,4.17,1.32],[-3.33,2.45,.89],
    [-1.84,2.5,.93],[-.74,3.03,1.1],[.08,2.42,.97],[2.8,3.83,1.14],[4.74,3.46,1.55],[5.25,2.47,.84]]){
    const p=attach(x,y)
    plant('maidenhair',p.x,p.y,p.z,size,.721+trail()*3.84,.37)
    if(y>3.1)plant('trailer',p.x,p.y,p.z,size*1.72,PI)
  }
  plant('maidenhair',-2.27,2.68,-2.671,.825,2.12,.47)
  plant('trailer',-2.17,3.35,-2.634,1.424,3.05,.26)
  liana([[-2.64,4.11,-2.38,.026],[-2.44,3.72,-2.63,.036],[-2.15,3.04,-2.731,.053],
    [-2.26,2.72,-2.704,.051],[-2.47,2.51,-2.719,.037],[-2.46,2.03,-2.67,.019],
    [-2.31,1.85,-2.621,.006]],7)
  for(const [x,y,s] of [[2.34,3.86,.87],[3.19,3.94,1.69],[4.18,3.72,1.12]]){
    plant('trailer',x,y,-2.636,s,3.08,.12)
  }
  // Two fruiting side shoots. Keep the actual attachment points for the
  // crop so each new fig grows and detaches at the end of its own stalk.
  const spur:Knot[][]=[
    [[-2.73,5.34,.52,.085],[-2.77,5.44,1.01,.066],[-3.04,5.55,1.36,.051],[-3.24,5.72,1.62,.029],[-3.19,5.9,1.94,.008]],
    [[-1.74,5.52,1.14,.058],[-1.28,5.66,1.42,.056],[-.91,5.59,1.45,.039],[-.64,5.76,1.61,.026],[-.32,5.88,1.63,.011]]
  ]
  const twig=(p:T.Vector3,t:T.Vector3,r:number)=>habitat.obstacle(p.x,p.y,p.z,r+.052)
  for(const path of spur)stem(timber,path,dark,trail,10,6,.108,twig)
  plant('crown',-3.23,5.72,1.61,.749,-.71,.053)
  plant('crown',-.64,5.76,1.61,.578,.13,-.154)
  // Petioles for the deciduous layer start at knots on these branches.
  function whorl(path:Knot[],index:number,...directions:number[]){
    const [x,y,z]=path[index]
    for(const angle of directions)habitat.leafTips.push({x,y,z,angle})
  }
  const high:Knot[]=[[-5.53,5.66,1.61,.039],[-5.161,5.816,1.891,.032],[-4.78,5.751,1.981,.022],
    [-4.47,5.872,2.088,.017],[-4.181,5.83,1.973,.013],[-3.943,5.927,1.913,.005]]
  stem(timber,high,dark,random(seed^0xf354),9,7,.131,twig)
  whorl(high,1,-.314,1.94)
  whorl(high,2,-.12)
  whorl(high,3,.554,2.34)
  whorl(high,4,1.123)
  whorl(high,5,.043,2.194)
  whorl(arms[5],4,.13)
  whorl(arms[5],5,.947,1.82)
  whorl(arms[4],1,-.28)
  whorl(arms[4],4,-1.47)
  whorl(spur[0],3,-1.064)
  whorl(spur[0],4,-.23,1.13)
  whorl(spur[1],1,2.088)
  whorl(spur[1],3,.031)
  whorl(spur[1],4,.714,1.662)
  const stalks:Knot[][]=[
    [[-3.04,5.55,1.36,.023],[-3.13,5.55,1.532,.018],[-3.127,5.415,1.592,.011]],
    [[-3.04,5.55,1.36,.022],[-2.88,5.45,1.469,.018],[-2.785,5.306,1.467,.013]],
    [[-1.74,5.52,1.14,.019],[-1.79,5.313,1.274,.013],[-1.721,5.104,1.288,.01]],
    [[-1.28,5.66,1.42,.021],[-1.413,5.52,1.56,.017],[-1.495,5.337,1.609,.01]],
    [[-.32,5.88,1.63,.023],[-.436,5.79,1.7,.016],[-.433,5.706,1.736,.01]]
  ]
  for(const path of stalks){
    stem(strings,path,color(0x958141),trail,8,7,.051,twig)
    const [x,y,z]=path[path.length-1]
    habitat.figTips.push({x,y,z})
  }
  // The sheltered crevice between the spillway and the rear pane. Roots
  // fork around the basalt and disappear into the litter along its foot.
  const crevice:Knot[][]=[
    [[3.36,3.69,-2.523,.079],[3.33,3.41,-2.586,.096],[3.52,3.13,-2.543,.124],
      [3.69,2.947,-2.54,.101],[3.73,2.587,-2.544,.073],[3.826,2.277,-2.58,.069],
      [3.727,2.046,-2.59,.046],[3.55,1.688,-2.66,.038],[3.26,1.395,-2.72,.012]],
    [[3.682,2.912,-2.537,.064],[3.842,2.7,-2.55,.059],[4.141,2.53,-2.616,.048],
      [4.23,2.277,-2.585,.049],[4.588,1.933,-2.578,.026],[4.691,1.554,-2.663,.009]],
    [[3.78,2.366,-2.58,.035],[3.925,2.176,-2.556,.029],[4.134,2.067,-2.559,.024],
      [4.207,1.93,-2.589,.017],[4.141,1.61,-2.62,.007],[4.32,1.417,-2.66,.001]],
    [[3.33,3.41,-2.588,.043],[3.08,3.271,-2.52,.045],[2.758,3.236,-2.51,.031],
      [2.523,3.128,-2.519,.057],[2.392,2.739,-2.565,.046],[2.218,2.59,-2.518,.037],
      [2.067,2.177,-2.553,.028],[2.106,1.93,-2.646,.019],[2.446,1.541,-2.778,.002]],
    [[2.409,2.751,-2.547,.022],[2.452,2.457,-2.551,.027],[2.607,2.273,-2.542,.014],
      [2.651,2.054,-2.545,.008],[2.582,1.71,-2.52,.001]]
  ]
  for(const roots of crevice){
    const first=timber.count,axis:{p:T.Vector3,r:number}[]=[]
    stem(timber,roots,wood.clone().lerp(dark,.26+.6*trail()),trail,11,18,.15,
      (p,t,r)=>axis.push({p:p.clone(),r}))
    epiphylls(first,11,axis)
    for(let i=3;i<axis.length-4;i+=5+Math.floor(trail()*6)){
      const {p,r}=axis[i]
      const e=trail()>.5?1:-1,s=.06+.207*trail()
      stem(strings,[[p.x,p.y,p.z,r*.22],[p.x+e*s*.52,p.y-.109,p.z-.039,r*.147],
        [p.x+e*s*.76,p.y-.189,p.z-.026,r*.101],[p.x+e*s,p.y-.279,p.z+.078,.001]],
        vine,trail,5,21,.086)
    }
  }
  for(const b of [
    ['fern',3.688,2.94,-2.588,.483,2.1,.42],['maidenhair',4.114,2.55,-2.62,.356,4.14,.36],
    ['bromeliad',3.807,2.27,-2.601,.339,3.32,1.06],['fern',2.52,3.135,-2.535,.466,4.47,.38],
    ['maidenhair',2.22,2.59,-2.518,.58,2.32,.48],['crown',2.431,2.441,-2.57,.352,1.92,.1],
    ['heart',4.61,1.93,-2.59,.412,2.75,.11],['calathea',3.716,1.933,-2.603,.41,1.78,-.13],
    ['trailer',3.651,2.938,-2.596,.863,3.43,.052],
    ['maidenhair',1.731,3.41,-2.367,.442,2.721,.68]
  ] as typeof epiphytes)plant(...b)
  for(let i=0;i<16;i++){
    const x=1.433+i*.23+trail()*.14,z=-2.548-trail()*.145
    const size=.162+trail()**1.21*.54
    plant(i%3===0?'maidenhair':i%4===0?'calathea':'fern',x,floorY(x,z)-.018,z,size,1.54+trail()*2.9,.26)
  }
  // Match each buttress to its supporting limb for the bark at the crown.
  const rear=arms.length,sides=rear+baulks.length
  const support=[rear,0,sides,sides,sides+2,16,13,rear+8,rear,rear+2,12,rear+7,rear+8]
  const joins=support.map((parent,i)=>[parent,branches.length+i])
  for(const {knots,tx,tz} of buttresses){
    const initial=timber.i.length
    const first=timber.count,axis:{p:T.Vector3,r:number}[]=[]
    stem(timber,knots,dark.clone().lerp(wood,.28*trail()),trail,11,19,.144,(p,t,r)=>{
      axis.push({p:p.clone(),r})
      if(p.y+r>floorY(p.x,p.z)+.037)habitat.obstacle(p.x,p.y,p.z,r)
    })
    branches.push({start:initial,end:timber.i.length})
    epiphylls(first,11,axis)
    for(let i=3;i<axis.length-3;i+=3+Math.floor(trail()*4)){
      const {p,r}=axis[i]
      const side=trail()>.5?1:-1
      const u=side*(.14+trail()*.4)
      const hair:Knot[]=[],bend=.05+.17*trail()
      for(let j=0;j<=6;j++){
        const f=j/6
        const reach=f*u,back=f*(bend+.034*sin(8*f)+.015*trail())
        const x=clamp(p.x+tx*reach+tz*back,-X+.057,X-.057)
        const z=clamp(p.z+tz*reach-tx*back,-Z+.067,Z-.067)
        const y=floorY(x,z)+.019*sin(f*11)-f**4*.067
        hair.push([x,p.y+(y-p.y)*smooth(0,.57,f),z,r*.33*(1-.98*f)])
      }
      stem(strings,hair,wood,trail,6,22,.152)
    }
  }
  collars(timber,strings,branches,joins)
  habitat.clearings.trace(timber)
  root.add(timber.mesh(mat.timber,true,'Driftwood and roots'),
    strings.mesh(mat.tendril,true,'Lianas'))
  return root
}
