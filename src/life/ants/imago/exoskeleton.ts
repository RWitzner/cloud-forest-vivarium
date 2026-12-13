import { mix, smooth } from '../../../world/terrain'
import { abdomen, bell, head, pigment, type Plan, thorax, v3, waist } from './anatomy'
import { profile, Surface } from './surface'

const {abs, cos, sin} = Math
const skull = [
  [0,.001,.001,0],[.012,.261,.266,.013],[.048,.522,.532,.061],
  [.118,.761,.725,.103],[.214,.908,.889,.114],[.335,.986,.974,.092],
  [.483,.999,1,.05],[.619,.972,.965,-.002],[.735,.912,.866,-.071],
  [.834,.818,.721,-.121],[.913,.703,.536,-.124],[.961,.541,.372,-.095],
  [.990,.268,.181,-.041],[1,.0005,.0005,0],
]

function capsule(plan:Plan, a:number, t:number) {
  const [base,front,w,h,y] = plan.skull
  const side=sin(a), top=cos(a), s=profile(skull,t,0)
  const major=plan.major?1:0
  const width=profile(skull,t,1)*(1+major*(.045-.143*smooth(.28,.99,s)
    +.051*bell((s-.169)/.105)+.047*bell((s-.695)/.171)))
  const height=profile(skull,t,2)
  const x=width*side*(1+(.106+.071*major)*top*top)
  const q=abs(x)
  const dorsal=smooth(-.04,.42,top)
  // Large mandibular muscles give a major its paired occipital lobes.
  const notch=bell(x/.239)*bell(s/.158)
  const furrow=bell(x/.067)*smooth(.75,.31,s)
  const fovea=bell((q-.401)/.14)*bell((s-.849)/.188)
  const carina=bell((q-(.196+.156*(1-s)))/.065)*bell((s-.759)/.197)
  const clypeus=bell(q/.235)*bell((s-.948)/.114)
  const rise=(major*.05*bell((q-.444)/.235)*bell((s-.271)/.32)-
    (.026+.057*major)*furrow-.097*fovea+.091*carina+.049*clypeus)*dorsal
  const arch=top*(1+.127*side*side)*height + profile(skull,t,3) + rise
  return v3(w*x,y+h*arch,mix(base,front,s+(.018+.069*major)*notch)+.003*carina)
}

// Derive the ball centre from the same cheek profile as the surrounding rim.
const sockets = new Map<Plan,ReturnType<typeof v3>>()
export function antennaRoot(plan:Plan,side:number,target=v3()) {
  let socket=sockets.get(plan)
  if(!socket) {
    socket=capsule(plan,plan.major?.525:.446,.728)
    sockets.set(plan,socket)
  }
  return target.set(socket.x*side,socket.y,socket.z)
}

function face(g:Surface, plan:Plan) {
  const [,,w,h,centre] = plan.skull
  const {queen,major}=plan
  const crown=g.shell(head,pigment.head,g.pick(9,15,30,72),g.pick(8,13,22,42),
    (a,t)=>capsule(plan,a,t),(a,t)=>{
      const x=abs(sin(a)), c=cos(a)
      const brow=bell((t-.725)/.21)*bell((x-.365)/.197)*smooth(0,.61,c)
      const neck=bell(t/.215)*smooth(.04,-.76,c)
      const split=bell(x/.123)*bell(t/.348)*smooth(.19,.68,c)
      const edge=bell((t-.77)/.07)*bell((x-.23)/.119)*smooth(0,.68,c)
      const tint=(queen?.752:major?1.12:1)*(1-.19*neck-.122*brow+.173*edge-.21*split)
      return [tint,.94+.06*c-.38*neck-.24*brow-.12*split-.16*smooth(.85,1,t)]
    })
  g.hairs(crown,387,.021,.00079,-.807,.143,.757,2.1)
  g.hairs(crown,46,.024,.00068,.941,.782,.909,2.667)

  const vertical=v3(0,1,0), fore=v3(0,0,1)
  for(const s of [-1,1]) {
    const t=major?.623:queen?.539:.565, a=s*(major?1.345:1.291)
    const p=capsule(plan,a,t), r=queen?.0325:major?.0239:.0228
    const n=capsule(plan,a,t+.002).sub(capsule(plan,a,t-.002))
      .cross(capsule(plan,a+.005,t).sub(capsule(plan,a-.005,t))).normalize()
    p.addScaledVector(n,-r*.102)
    const sides=g.pick(6,10,19,32)
    if(g.detail>0) {
      // Raised cuticular eye rim, interrupted where the gena joins the cheek.
      g.dome(head,pigment.edge,p,n,fore,r*1.232,r*1.031,sides,[
        [.001,.0001,.24],[.615,.0002,.42],[.771,.0014,.27],
        [.814,.0019,.53],[.883,.0014,.74],[1,-.0048,.61],
      ],.023)
    }
    const lens:number[][]= g.detail===0?[[.002,.57,1],[.72,.38,1],[1,-.1,.63]]:
      [[.001,.59,1],[.234,.571,1],[.461,.511,1],[.663,.412,1],[.825,.298,.99],
        [.935,.174,.97],[.992,.066,.904],[1,-.147,.661]]
    g.dome(head,pigment.eye,p,n,fore,r,r*.859,sides,lens.map(([r0,y0,k])=>[r0,y0*r,k]),.011)
    if(g.detail<1)continue
    // Raised toruli surround the freely rotating scape ball.
    const tip=antennaRoot(plan,s)
    const up=v3(.281*s,.613,.739).normalize()
    const scale=major?1.08:queen?.93:1
    g.dome(head,pigment.edge,tip,up,vertical,.023*scale,.018*scale,g.pick(4,8,15,24),[
      [.001,.001,.241],[.36,.001,.29],[.564,.002,.35],
      [.663,.005,.72],[.769,.004,.849],[.897,.001,.81],[1,-.011,.61],
    ],.062)
  }
  if(queen&&g.detail>0) {
    // Dealate queens retain the three simple eyes used on the nuptial flight.
    for(const s of [-1,0,1]) {
      const t=s===0?.524:.424
      const p=capsule(plan,s*.263,t)
      const normal=v3(s*.23,.975,s===0?.203:-.19)
      g.dome(head,pigment.ocellus,p,normal,fore,.0099,.0099,g.pick(4,7,11,18),[
        [.002,.0056,1],[.42,.005,.94],[.62,.004,.94],[.821,.0022,.881],[1,.0002,.53],[1.27,-.0017,.18],
      ],.026)
    }
  }
  // The median clypeal apron slightly overhangs the moving mandibles.
  if(g.detail>1) {
    const z=plan.skull[1]
    g.dome(head,pigment.mandible,v3(0,centre-h*.198,z-.011),v3(0,-.446,1),
      v3(1,0,0),w*.427,h*.217,g.pick(4,8,14,24),[
        [.002,.009,.921],[.52,.006,.81],[.81,.001,.742],[1,-.012,.485],
      ],.083)
  }
}


// The short pronotum of a worker and its propodeum are separated by a
// metanotal groove. Flight musculature gives a queen a quite different roof.
const mesonotum = [
  [0,.001,.001,-.125],[.035,.417,.41,-.09],[.088,.593,.684,-.049],
  [.17,.694,.773,-.013],[.249,.683,.711,-.062],[.302,.648,.574,-.133],
  [.332,.633,.532,-.166],[.351,.64,.553,-.143],[.391,.689,.697,-.095],
  [.474,.759,.845,.017],[.568,.846,.936,.072],[.626,.89,.953,.064],
  [.665,.871,.941,.063],[.694,.938,.964,.067],[.761,1,.927,.048],
  [.845,.917,.823,.029],[.906,.662,.669,.018],[.942,.427,.459,.023],
  [.987,.325,.353,.054],[1,.001,.001,.098],
]
const alate = [
  [0,.001,.001,-.21],[.044,.459,.415,-.167],[.088,.593,.546,-.074],
  [.152,.65,.713,-.011],[.218,.732,.826,.029],[.266,.824,.883,.077],
  [.295,.862,.884,.081],[.310,.881,.868,.079],[.336,.916,.935,.096],
  [.414,.969,.988,.114],[.501,1,1,.112],[.676,.988,.966,.095],
  [.728,.958,.896,.062],[.744,.939,.848,.049],[.793,.932,.808,.017],
  [.866,.777,.659,.034],[.916,.595,.581,.026],[.959,.405,.395,.018],
  [.984,.303,.326,.032],[1,.003,.003,0],
]

function mesosoma(g:Surface,plan:Plan) {
  const [rear,front,w,h,mid]=plan.thorax
  const rows=plan.queen?alate:mesonotum
  const end=plan.skull[0]+(plan.major?.082:.045)
  g.shell(thorax,pigment.tooth,g.pick(5,9,13,21),g.pick(2,3,5,8),(a,t)=>{
    const r=.027+.006*cos(t*13.4)
    return v3(sin(a)*r,mix(mid,plan.skull[4],t)+cos(a)*r,mix(front-.039,end,t))
  },()=>[1.23,.751])
  const shape=(a:number,t:number)=>{
    const u=profile(rows,t,0),c=cos(a),x=sin(a)
    const pleura=bell((t-.515)/.171)*bell((c+.149)/.358)
    const side=1-.109*pleura
    const width=profile(rows,t,1)*side*(1+.124*c*c)
    const rise=profile(rows,t,2)*(1+.153*x*x)
    const seam=plan.queen?bell((t-.618)/.196)*bell((abs(x)-.489)/.049)*smooth(.05,.4,c):0
    return v3(w*width*x,mid+h*(rise*c+profile(rows,t,3)-.034*seam),mix(rear,front,u))
  }
  const main=g.shell(thorax,pigment.pleura,g.pick(7,12,23,39),g.pick(8,15,19,38),shape,(a,t)=>{
    const c=cos(a), flank=bell((t-.513)/.167)*bell((c+.17)/.406)
    const seam=bell((t-.347)/.032)+bell((t-(plan.queen?.687:.632))/.019)
    const tint=plan.queen?.687:1.013
    return [tint*(1-.19*flank-.257*seam),.873+.127*c-.184*flank-.182*seam-.36*bell((t-1)/.144)]
  })
  g.hairs(main,183,.023,.00086,-.719,.08,.891)
  for(const s of [-1,1]) {
    const root=shape(s*.857,.171)
    const tip=root.clone().add(v3(s*.012,plan.queen?.012:.028,plan.queen?-.036:-.048))
    g.spur(thorax,pigment.pleura,root.add(v3(-s*.005,-.006,.006)),tip,.016,.947)
    if(g.detail<2)continue
    const normal=v3(.916*s,.269,-.173)
    // The spiracle is an inset oval behind the propodeal tooth.
    g.dome(thorax,pigment.tooth,shape(s*1.412,.191),normal,v3(0,0,1),.012,.007,11,[
      [.002,.0008,.19],[.469,.0009,.298],[.666,.0029,.826],[1,-.001,.737],
    ])
    if(plan.queen) {
      // Rough, interrupted tegula and two empty wing sockets on the side.
      for(let j=0;j<2;j++) {
        const c=shape(s*1.01,.387+j*.177)
        const r=j===0?.022:.032
        g.dome(thorax,pigment.mandible,c,v3(s*.867,.605,0),v3(0,.176,1),r,r*.389,22,[
          [.002,.0021,.284],[.322,.002,.311],[.437,.0028,.514],
          [.513,.0034,.961],[.691,.0042,.671],[.823,.0033,.952],[1,-.006,.62],
        ],.183)
      }
    }
  }
}

const pedicle=[
  [0,.0001,.001,0],[.056,.541,.487,0],[.121,.897,.81,.116],
  [.212,1,.957,.178],[.283,.827,.829,.111],[.33,.589,.527,-.029],
  [.355,.447,.444,-.117],[.404,.512,.592,-.093],[.477,.71,.979,.112],
  [.533,.717,1,.154],[.602,.643,.773,.046],[.686,.517,.571,-.103],
  [.782,.411,.421,-.139],[.916,.401,.423,-.145],[1,.119,.172,-.083],
]

function pedicel(g:Surface,plan:Plan) {
  const a=plan.gaster[1]-.018,b=plan.thorax[0]+.021
  const y0=plan.gaster[4]+.004, y1=plan.thorax[4]-.012
  const r=plan.queen?.049:plan.major?.039:.037
  const stem=g.shell(waist,pigment.head,g.pick(5,9,16,25),g.pick(7,14,20,28),(angle,t)=>{
    const s=profile(pedicle,t,0)
    return v3(sin(angle)*r*profile(pedicle,t,1),
      mix(y0,y1,s)+r*(cos(angle)*profile(pedicle,t,2)+profile(pedicle,t,3)),mix(a,b,s))
  },(a,t)=>[.711+.282*bell((t-.613)/.075),.61+.28*cos(a)+.11*sin(t*16)])
  g.hairs(stem,28,.02,.00072,-.83)
}

const abdomenScale = [
  [0,.001,.001,-.369],[.017,.143,.151,-.316],[.052,.317,.347,-.229],
  [.108,.511,.532,-.145],[.193,.688,.716,-.061],[.319,.861,.881,.019],
  [.481,.984,.989,.073],[.607,1,1,.093],[.733,.922,.908,.101],
  [.840,.782,.744,.091],[.922,.573,.507,.064],[.968,.361,.362,.033],
  [.994,.186,.166,.012],[1,.002,.002,0],
]

function gaster(g:Surface,plan:Plan) {
  const [rear,front,w,h,mid]=plan.gaster
  const {queen}=plan
  // Arc lengths at the margins of the overlapping tergites. The first
  // tergite forms most of the upper dome. Sternites are shorter underneath.
  const seam=queen?[.113,.232,.387,.562]:[.104,.219,.369,.517]
  const segments=[0,...seam,1]
  type Cut=[along:number,scale:number,shade:number,exposure:number]
  const stations:Cut[]=[]
  for(let j=0;j<segments.length-1;j++){
    const a=segments[j],b=segments[j+1]
    if(a>0&&g.detail>0){
      stations.push([a-.020,.988,.732,.569])
      if(g.detail>1)stations.push([a-.012,.985,queen?2.54:1.47,.861])
      stations.push([a-.004,.985,1.1,.607],[a+.001,1.013,1.23,.942])
      if(g.detail>1)stations.push([a+.008,1.014,.998,.99])
    }
    const n=j===4?g.pick(3,5,8,15):g.pick(1,1,2,4)
    for(let i=0;i<n;++i){
      stations.push([mix(a===0?0:a+(g.detail?.028:0),b-(g.detail?.021:0),i/n),1,.981,1])
    }
  }
  stations.push([1,1,.644,.661])
  const cuticle=g.shell(abdomen,pigment.gaster,g.pick(8,14,26,48),stations.length-1,(a,_t,j)=>{
    const [u,r]=stations[j],c=cos(a),x=sin(a)
    const k=u*4*(1-u), v=u-k*(.048*(1-c)+.009*cos(3*a+.161))
    const h0=profile(abdomenScale,v,2),w0=profile(abdomenScale,v,1)
    const slender=queen?1+.055*bell((v-.333)/.186):1
    const soft=smooth(-.25,-.614,c)
    return v3(w*x*w0*slender*r*(1+.038*c),mid+h*(c*h0*r*(1-.067*soft)+profile(abdomenScale,v,3)),
      mix(rear,front,profile(abdomenScale,v,0)))
  },(a,_t,j)=>{
    const [u,,tint,ao]=stations[j]
    const c=cos(a)
    const lustre=.769+.154*(1-c)+.232*bell((u-.83)/.085)+.116*bell((u-.14)/.098)
    return [lustre*tint*(queen?.86:1),ao*(.948+.052*c-.24*bell((u-.972)/.114))]
  })
  g.hairs(cuticle,queen?411:302,.022,.00079,-1.194,.036,.962)
  if(g.detail>1) {
    // Short, dark terminal valves frame the tip where eggs appear.
    const p=v3(0,mid-.369*h,rear+.001)
    g.dome(abdomen,pigment.tooth,p,v3(0,-.382,-.924),v3(1,0,0),.013,.009,g.pick(4,6,9,14),[
      [.001,.001,.473],[.421,.002,.832],[.687,.0024,1.22],[1,-.006,.529],
    ])
  }
}

export function sculptBody(g:Surface, plan:Plan) {
  face(g,plan)
  mesosoma(g,plan)
  pedicel(g,plan)
  gaster(g,plan)
}
