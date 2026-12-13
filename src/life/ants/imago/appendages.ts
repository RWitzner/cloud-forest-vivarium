import { mix } from '../../../world/terrain'
import { antLengths, article, jaw, legIndex, nectar, palp, pigment, type Plan, scape, v3 } from './anatomy'
import { profile, Surface } from './surface'

const {sin, cos, sqrt} = Math

export function bladePath(plan:Plan,sign:number,t:number,out=v3()) {
  const span=plan.skull[2]*.532, run=.52-plan.skull[1]
  return out.set(sign*(.007*sin(t*3.65)-span*t*t*t),
    -.024*t-.0031*sin(t*4.12)+sign*.0019*t,run*(t+.36*t*(1-t)))
}

function bitingEdge(g:Surface, plan:Plan, i:number, sign:number) {
  const b=jaw+i
  const tooth=plan.major?1.216:plan.queen?.89:1
  const path=(t:number)=>bladePath(plan,sign,t)
  // The outer edge is convex. The much straighter inner edge carries teeth.
  const plates=[
    [-.18,.012,.08],[-.139,.014,.39],[-.044,.021,.63],
    [.09,.023,.82],[.254,.021,1.22],[.426,.018,1.137],
    [.564,.018,.936],[.696,.021,.86],[.8,.019,.71],
    [.89,.014,.51],[.949,.009,.46],[.991,.004,.39],[1,.0004,.341],
  ]
  const radius=(t:number)=>(.027-.01*t)*tooth
  const blade=g.shell(b,pigment.mandible,g.pick(4,6,9,15),g.pick(4,8,12,24),(a0,v)=>{
    const t=profile(plates,v,0),x=sin(a0),y=cos(a0)
    const tangent=path(t+.01).sub(path(t-.01)).normalize()
    const offset=x*profile(plates,v,1)*tooth*(x*sign>0?.89:1.04)
    const p=path(t)
    p.x+=tangent.z*offset
    p.y+=y*profile(plates,v,1)*tooth*(1-.44*sqrt(Math.max(0,t)))
    p.z-=tangent.x*offset
    return p
  },(a,v)=>[profile(plates,v,2)*(.91+.117*sign*sin(a)),.874+.126*cos(a)])
  g.hairs(blade,25,.016,.00057,.918,.132,.66)
  if(g.detail>1) {
    for(let j=0;j<6;j++) {
      const t=.254+j*.113
      const root=path(t), bend=path(t+.021).sub(path(t-.021)).normalize()
      const cutting=v3(-sign*bend.z,0,sign*bend.x)
      const width=j===5?.011:.0068
      const length=j===5?.012:.0043
      const tip=root.clone().addScaledVector(cutting,radius(t)+length)
      root.addScaledVector(cutting,radius(t)*.447)
      g.spur(b,pigment.tooth,root,tip,width*tooth,.851)
    }
  }
  // The palps underneath the labrum work independently of the mandibles.
  if(g.detail>0) {
    const rod=g.shell(palp+i,pigment.tarsus,g.pick(3,4,6,8),g.pick(2,4,9,16),(a,t)=>{
      const flow=sin(t*Math.PI*4)
      const r=.0043*tooth*(1-.214*flow)*(t===1?.01:1)
      return v3(r*sin(a)+sign*.007*sin(t*2.9),r*cos(a)-.009*sin(t*2.45),t*.047)
    },(_a,t)=>[1-.43*sin(t*Math.PI*4)])
    g.hairs(rod,5,.008,.00047,.82)
  }
}

function antenna(g:Surface,plan:Plan,i:number) {
  const l=plan.scape
  const radius=plan.major?.0114:plan.queen?.0084:.0094
  const shaft=[
    [-.035,.069,.29],[-.022,1.084,.517],[.009,1.287,.686],
    [.042,.953,.591],[.061,.722,.817],[.105,.671,.919],[.172,.751,1.05],
    [.327,.737,1.13],[.66,.814,.984],[.82,.961,.913],[.926,1.056,.962],
    [.963,1.017,.821],[.989,.769,.587],[1.022,.19,.427],
  ]
  const main=g.shell(scape+i,pigment.antenna,g.pick(3,5,7,10),g.pick(2,5,10,16),(angle,t)=>{
    const f=profile(shaft,t,0)
    const r=radius*(g.detail<1?1.11:profile(shaft,t,1))
    return v3(sin(angle)*r,cos(angle)*r+sin(f*Math.PI)*.009,f*l)
  },(_a,t)=>[profile(shaft,t,2)])
  g.hairs(main,46,.012,.00062,.891)
  for(let n=0;n<11;n++) {
    const id=article(i,n), club=n>=8, terminal=n===10
    const width=radius*(terminal?1.34:n===9?1.28:n===8?1.154:n===0?.81:.768)
    const length=plan.funiculus*antLengths[n]
    const bulb=g.shell(id,pigment.antenna,g.pick(3,4,6,8),g.pick(1,2,4,terminal?11:7),(a,t)=>{
      const profile=(.695+.348*sin(Math.PI*t*.928))*(.891+.152*t)
      const taper=terminal?Math.sqrt(1-.992*t**4.62):1
      const r=width*(g.detail===0?1:profile*taper)
      return v3(sin(a)*r,cos(a)*r,(t*1.092-.064)*length)
    },(_a,t)=>[(club?1.23:.984)*(.62+.52*sin(Math.PI*t*.921)),.779+.22*sin(t*Math.PI)])
    g.hairs(bulb,club?31:6,club?.0092:.0071,.00052,1.21,.061,.942)
  }
}

const coxa=[
  [-.164,.036,.41],[-.07,1.063,.49],[.09,1.091,.617],
  [.25,1.019,.688],[.43,.852,.761],[.54,.661,.672],[.586,.671,.611],
  [.707,.842,1.02],[.86,.753,.926],[1,.599,.638],[1.116,.153,.483],
]
const femur=[
  [-.039,.174,.47],[-.026,.615,.54],[.004,.669,.606],[.054,.662,.691],
  [.144,.831,.919],[.27,.962,.97],[.48,1,1.067],[.626,.967,1.01],
  [.769,.857,.977],[.862,.819,.861],[.92,.886,.747],[.984,.892,.648],
  [1.035,.512,.531],[1.044,.153,.419],
]
const tibia=[
  [-.029,.073,.464],[.008,.876,.551],[.041,.817,.721],[.088,.697,.917],
  [.162,.649,1.013],[.363,.692,1.152],[.643,.816,1.024],
  [.816,.951,.928],[.909,1,.829],[.979,.934,.873],[1.026,.543,.552],
]
const metatarsus=[
  [-.06,.213,.441],[0,.779,.682],[.068,.69,.937],[.227,.731,1.11],
  [.419,.726,1.26],[.603,.812,1.08],[.84,.876,.94],[.946,.912,.78],[1.07,.551,.516],
]
const fingers=[
  [-.087,.39,.61],[.003,.676,.738],[.138,.893,.997],[.229,.738,1.2],
  [.248,.489,.72],[.322,.812,1.1],[.421,.833,.941],[.46,.492,.616],
  [.53,.648,.947],[.612,.772,1.2],[.668,.496,.716],[.739,.762,.931],
  [.859,.908,1.03],[.966,.767,.818],[1.017,.394,.687],
]
const sections=[coxa,femur,tibia,metatarsus,fingers]
export const coxaLength=.058
export const footLength=.424
function leg(g:Surface,plan:Plan,i:number,pair:number) {
  const [, , ,f,t,k]=plan.legs[pair],first=legIndex(i,pair)
  const lengths=[coxaLength,f,t,k*(1-footLength),k*footLength]
  const scale=(plan.queen?.888:plan.major?.996:1)*(.909+.088*pair)
  const widths=[.023,.018,.0121,.0081,.0062]
  for(let j=0;j<sections.length;++j) {
    const length=lengths[j]
    const profileRows=sections[j]
    const r0=scale*widths[j]
    const bone=first+j
    const mesh=g.shell(bone,j<3?pigment.leg:pigment.tarsus,
      g.pick(3,5,7,j===1?11:9),g.pick(j<3?2:1,4,7,profileRows.length-1),(angle,u)=>{
        const t=profile(profileRows,u,0)
        const r=r0*(g.detail===0?1:profile(profileRows,u,1))
        const arc=j===1?.009:j===2?-.005:j===3?.0025:0
        return v3(sin(angle)*r,cos(angle)*r*(j===1?1.136:.9)+arc*sin(Math.PI*t),t*length)
      },(a,u)=>{
        const tone=g.detail===0?.964:profile(profileRows,u,2)
        return [tone*(j===0?.871:1),.858+.142*cos(a)]
      })
    g.hairs(mesh,j===1?41:j===2?44:j===3?19:8,j<3?.014:.009,.00068,1.333)
  }
  if(g.detail>1){
    // Tibial spur, notably the hooked cleaning comb on the front leg.
    const tip=t+(pair===0?.023:.012), y=pair===0?-.029:-.019
    g.spur(first+2,pigment.tarsus,v3(0,-.006,t-.012),v3(0,y,tip),.0056,1.044)
    if(pair===0&&g.detail>2) {
      for(let j=0;j<6;j++) {
        const a=v3(0,mix(-.008,y,j/7),mix(t-.012,tip,j/7))
        g.spur(first+2,pigment.tarsus,a,a.clone().add(v3(0,.006,.003)),.001,.843)
      }
    }
    const l=k*footLength
    for(const s of [-1,1]){
      g.spur(first+4,pigment.tooth,v3(s*.002,0,l*.887),v3(s*.0071,-.005,l+.007),.0025,1.286)
    }
  }
}

export function sculptAppendages(g:Surface, plan:Plan) {
  for(let i=0;i<2;++i){
    bitingEdge(g,plan,i,i===0?-1:1)
    antenna(g,plan,i)
    for(let pair=0;pair<3;pair++)leg(g,plan,i,pair)
  }
  if(plan.queen&&g.detail>0) {
    // A capillary bridge runs from the labrum to the feeding worker. The
    // concave meniscus narrows between two small wetted contact patches.
    const film=[[0,.001],[.117,.012],[.269,.014],[.392,.015],
      [.489,.013],[.639,.008],[.752,.007],[.862,.010],[.952,.008],[1,.0001]]
    g.shell(nectar,pigment.nectar,g.pick(4,6,9,16),g.pick(3,8,11,21),(a,t)=>{
      const z=profile(film,t,0),r=profile(film,t,1)
      const bow=z*(1-z)
      return v3(r*sin(a)-.009*bow,r*.784*cos(a)-.021*bow,.084*z)
    })
  }
}
