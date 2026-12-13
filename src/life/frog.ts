import {
  Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 as V,
} from 'three'
import { bell, clamp, ease, mix, Skin } from './frog/skin'
import { eyeMaterial, skinMaterial } from './frog/materials'
import { limb, Muscle } from './frog/limbs'
import { supports, wallContact } from './frog/support'
import { beading } from './frog/rain'

/** Root is at ground level midway between nose and pelvis, local +Z forward.
 * Angles are in radians. A positive pitch lifts the snout. */
export type FrogPose = {
  time: number
  hop: number
  breath: number
  look: number
  pitch: number
  blink: number
  /** Pressure from the eyes during the swallowing reflex. */
  swallow?: number
  strike: number
  reach: number
  alert: number
  step: number
  travel?: number
  targetY?: number
  /** Observed prey position in case coordinates, including the point of contact. */
  prey?: {x: number, y: number, z: number}
  grip?: {phase: number, length: number}
  ground?: (x: number, z: number) => number
  press?: (from:V, to:V, width:number) => void
  brush?: (p:V, radius:number) => void
}

type Section = [z: number, width: number, top: number, lip: number, keel: number]

// Axial profiles from the urostyle to the snout. The widest part of each
// cross section meets the corner of the mouth as it approaches the head.
const stations: Section[] = [
  [-.348,.0003,.153,.152,.151],[-.345,.033,.170,.153,.136],
  [-.330,.072,.200,.153,.117],[-.304,.106,.236,.153,.094],
  [-.264,.144,.280,.170,.073],[-.211,.169,.316,.187,.055],
  [-.162,.184,.343,.193,.052],[-.098,.190,.360,.201,.060],
  [-.044,.182,.365,.211,.073],[.003,.176,.362,.224,.091],
  [.049,.176,.357,.236,.113],[.089,.185,.358,.249,.136],
  [.124,.200,.366,.257,.152],[.165,.212,.378,.265,.162],
  [.202,.210,.384,.268,.174],[.230,.204,.384,.268,.186],
  [.268,.188,.378,.267,.198],[.309,.157,.360,.266,.211],
  [.337,.131,.345,.266,.219],[.351,.114,.336,.267,.224],
  [.371,.089,.323,.269,.231],[.385,.062,.309,.271,.239],
  [.393,.036,.296,.272,.251],[.396,.019,.286,.272,.261],
  [.397,.0004,.273,.272,.271],
]

function section(t: number) {
  const i = Math.min(stations.length - 2,Math.floor(t)), f = t - i
  const p = stations[Math.max(i-1,0)], a = stations[i], b = stations[i+1]
  const c = stations[Math.min(i+2,stations.length-1)]
  const out: Section = [mix(a[0],b[0],f),0,0,0,0]
  for (let k=1; k<5; k++) {
    const m = (b[k]-p[k]) / (b[0]-p[0]), n = (c[k]-a[k]) / (c[0]-a[0])
    out[k] = mix(a[k],b[k],f*f*(3-2*f)) + f*(1-f)*(b[0]-a[0])*mix(m,-n,f)
  }
  return out
}

function contour(row: Section, angle: number, variant: number) {
  const [z,w,high,mid,low] = row
  const c = Math.cos(angle), s = Math.sin(angle)
  const x = w * s * (1 + .069*c*c)
  const a = Math.abs(x)
  const dy = c * (c > 0 ? high-mid : mid-low)
  const gape = ease(.095,.182,z)
  const cut = bell(dy/.0034)*gape
  const front = ease(.29,.393,z)
  const top = ease(.015,.42,c)
  // Brow, canthus, paired muscle ridges and the shallow vertebral furrow.
  const orbit = bell((a-.140)/.057) * bell((z-.222)/.070)
  const canthus = bell((a-(.29-.62*z))/.022) * bell((z-.304)/.084)
  const gland = bell((a-.121)/.058) * bell((z-.126)/.067)
  const back = bell((z+.139)/.139)
  const lift = .042*orbit + .012*canthus + .010*gland +
    back * (.007*bell((a-.060)/.047) - .003*bell(a/.013))
  const bulk = 1 + .04 * (variant % 2) * back
  return new V(
    bulk*x - Math.sign(x)*cut*.003*(1-front),
    mid + dy + lift*top,
    z - front*cut*.0029,
  )
}

function torso(skin: Skin, variant: number) {
  const rows = (stations.length - 1) * 4 + 1, slices = 96
  const mesh = skin.patch(rows,slices,true,true)
  const buf = new Float32Array(rows*slices*11)
  let k = 0
  for (let j = 0; j < rows; j++) {
    const row = section(j/4)
    for (let i=0; i<slices; ++i) {
      // Eight extra rings on each side become the palate and mouth
      // floor. At rest they fold away along the seam between the lips.
      const side=i%48
      const mouth=side>=20&&side<=28
      const s=mouth?19.68+.08*(side-20):side>28?side-8:side
      const t = s*Math.PI/40+(i<48?0:Math.PI)
      const angle = t + .318 * Math.sin(2*t)
      const {x,y,z} = contour(row,angle,variant)
      const lip = y-row[3]
      const open = ease(.102,.39,z)
      const edge=.5-.5*Math.cos(Math.PI*clamp((side-20)*.125))
      const gape=i<48?edge:1-edge
      const inside=mouth?Math.sin(edge*Math.PI)*ease(.119,.211,z):0
      const throat = bell((z-.208)/.096) * ease(-.18,-.9,Math.cos(angle))
      const lungs = bell((z+.08)/.131)
      const floor = ease(.038,.188,y)
      const hip = bell((z+.185)/.110)*bell((Math.abs(x)-.170)/.066)*bell((y-.154)/.075)
      const axilla = bell((z-.079)/.065)*bell((Math.abs(x)-.16)/.06)*bell((y-.203)/.065)
      // Dense sampling where the lining turns back under the rim stops
      // the outer pigment stretching across the open lower jaw.
      const tissue=mouth?mix(lip,(.5-gape)*.00321,ease(.095,.154,z)):lip
      const ambient=(.36 + .64*floor)*(1-.58*hip-.36*axilla)
      skin.annotate(mesh.start + j*slices+i,0,tissue,ambient*(1-.85*inside),ease(.095,.154,z)+inside)
      buf[k++]=x
      buf[k++]=y
      buf[k++]=z
      buf[k++]=ease(-.035,.13,z)
      buf[k++]=x*.041*lungs
      buf[k++]=.009*lungs*Math.cos(angle) - .024*throat
      buf[k++]=(.013 - .058*ease(.033,.967,gape))*open
      buf[k++]=inside*Math.max(0,z-.151)*.844
      const brow = bell((Math.abs(x)-.137)/.065)*bell((z-.224)/.083)*ease(.027,.088,lip)
      buf[k++]=.016*brow + .019*throat
      buf[k++]=.026*bell((z-.105)/.077)*ease(-.22,-.94,Math.cos(angle))
      buf[k++]=inside*x*.895
    }
  }
  return (base: Matrix4, head: Matrix4, breath: number, strike: number, press: number, gulp: number) => {
    const p = skin.xyz, a = base.elements, b = head.elements
    let i = mesh.start*3
    const recess=ease(0,.82,strike)
    for (let j=0; j<buf.length; j+=11) {
      const x = buf[j]+breath*buf[j+4]-recess*buf[j+10]
      const y = buf[j+1]+breath*buf[j+5]+strike*buf[j+6]-press*buf[j+8]-gulp*buf[j+9]
      const z = buf[j+2]-recess*buf[j+7]
      const h = buf[j+3], f = 1-h
      p[i++] = f*(a[0]*x + a[4]*y + a[8]*z + a[12]) + h*(b[0]*x + b[4]*y + b[8]*z + b[12])
      p[i++] = f*(a[1]*x + a[5]*y + a[9]*z + a[13]) + h*(b[1]*x + b[5]*y + b[9]*z + b[13])
      p[i++] = f*(a[2]*x + a[6]*y + a[10]*z + a[14]) + h*(b[2]*x + b[6]*y + b[10]*z + b[14])
    }
  }
}

function nostril(skin: Skin, side: number, variant: number) {
  const rings = [
    [.0001,.0011,1],[.0038,.0014,1],[.0058,.0023,.99],[.0066,.0036,.77],
    [.0078,.0048,.21],[.0096,.0046,0],[.0129,.0026,0],[.017,-.004,0],
  ]
  const n = 20, patch = skin.patch(rings.length,n,true)
  const phi = .681*side
  const center = contour(section(19),phi,variant)
  const across = contour(section(19),phi+.012,variant).sub(center).normalize()
  const front = contour(section(19.05),phi,variant).sub(center).normalize()
  const axis = new V().crossVectors(front,across).normalize()
  across.crossVectors(axis,front).normalize()
  const rest: V[] = []
  for (const [radius,height,depth] of rings) {
    for (let i=0; i<n; i++) {
      const a = i * Math.PI*2/n
      skin.annotate(patch.start+rest.length,3,depth,1,0)
      rest.push(center.clone().addScaledVector(across,Math.cos(a)*radius*.85)
        .addScaledVector(front,-Math.sin(a)*radius*1.23).addScaledVector(axis,height))
    }
  }
  const q = new V()
  return (head: Matrix4, strike: number) => {
    let k = patch.start*3
    for (let i=0; i<rest.length; ++i) {
      q.copy(rest[i])
      q.y += .010*ease(.102,.39,q.z)*strike
      q.applyMatrix4(head)
      skin.xyz[k++] = q.x
      skin.xyz[k++] = q.y
      skin.xyz[k++] = q.z
    }
  }
}

/** The inner edge of the lid travels over the globe, so blinks close from
 * below and do not squash or scale the eye. */
function orbit(skin: Skin, side: number, globe: SphereGeometry, material: MeshStandardMaterial, root: Group) {
  const eye = new Mesh(globe,material)
  eye.name = side === 1 ? 'Right cornea' : 'Left cornea'
  eye.castShadow = true
  eye.receiveShadow = true
  root.add(eye)
  const center = new V(side*.150,.346,.226)
  const gaze = new V(.839*side,.207,.506).normalize()
  const across = new V().crossVectors(new V(0,1,0),gaze).normalize()
  const up = new V().crossVectors(gaze,across)
  const socket = new Matrix4().makeBasis(across,up,gaze).setPosition(center)
  const frame = new Matrix4()
  const rings = [
    [0,.0609,0],[.052,.0625,0],[.113,.0635,0],[.168,.063,0],
    [.226,.0628,0],[.310,.0649,0],[.420,.067,0],[.534,.0678,0],
    [.636,.068,0],[.703,.068,.07],[.795,.067,.25],[.880,.067,.49],
    [.946,.067,.75],[1,.067,1],
  ]
  const n = 48, patch=skin.patch(rings.length,n,true)
  const circum = new Float32Array(n*5)
  const core = new V(side*.084,.304,.212)
  for (let i=0; i<n; ++i) {
    const angle = i * 2*Math.PI/n, u = Math.cos(angle), v = Math.sin(angle)
    const outer = core.clone().addScaledVector(across,u*.122).addScaledVector(up,v*.082)
    circum[i*5]=u
    circum[i*5+1]=v
    circum[i*5+2]=outer.x
    circum[i*5+3]=outer.y
    circum[i*5+4]=outer.z
    for (let j=0; j<rings.length; ++j) {
      skin.annotate(patch.start + j*n+i,2,rings[j][0],j<2 ? .54 : j===3 ? .72 : 1,0)
    }
  }
  const v = new V()
  return (head: Matrix4, blink: number, focus: number, press: number) => {
    socket.setPosition(center.x-side*.009*press,center.y-.021*press,center.z-.004*press)
    frame.multiplyMatrices(head,socket)
    eye.position.setFromMatrixPosition(frame)
    eye.quaternion.setFromRotationMatrix(frame)
    eye.rotateY(-side * focus*.075)
    eye.rotateX(focus*.041)
    const p = skin.xyz
    for (let i = 0; i<n; ++i) {
      const x = circum[i*5], y = circum[i*5+1]
      const a = x*.930, b = y*.790*(1 - blink) + blink*.04 + .02*x*side
      const d = Math.sqrt(Math.max(.0001,1-a*a-b*b))
      let off = (patch.start+i)*3
      for (let j=0; j<rings.length; ++j) {
        const ring = rings[j], t = ring[0] / .833
        v.set(mix(a,x,t),mix(b,y,t),mix(d,-.29,t)).setLength(ring[1])
        v.applyMatrix4(socket)
        v.x = mix(v.x,circum[i*5+2],ring[2])
        v.y = mix(v.y,circum[i*5+3],ring[2])
        v.z = mix(v.z,circum[i*5+4],ring[2])
        v.applyMatrix4(head)
        p[off] = v.x
        p[off+1] = v.y
        p[off+2] = v.z
        off += n*3
      }
    }
  }
}

const neutral: FrogPose = {
  time:0, hop:0, breath:.5, look:0, pitch:0, blink:0, strike:0, reach:.62, alert:.5,step:0,
}

export function createFrog(variant = 0,crowns?:Parameters<typeof wallContact>[1]) {
  const root = new Group()
  root.name = 'Dendrobates tinctorius'
  const skin = new Skin()
  const body = torso(skin,variant)
  const iris = eyeMaterial(), globe = new SphereGeometry(.060,36,26)
  const sides = [-1,1].map(side => ({
    side,
    eye: orbit(skin,side,globe,iris,root),
    nose: nostril(skin,side,variant),
    front: limb(skin,side,true,variant,root),
    hind: limb(skin,side,false,variant,root),
  }))
  const tongue = new Muscle(skin,[
    [0,.008,.006],[.07,.017,.009],[.16,.016,.009],[.24,.014,.008],[.33,.012,.008],
    [.42,.011,.008],[.51,.011,.008],[.60,.011,.008],[.69,.012,.009],[.77,.013,.010],
    [.83,.016,.013],[.89,.020,.014],[.93,.021,.015],[.97,.018,.012],[.995,.011,.007],[1,.001,.001],
  ],22,0,1,false,1,true)
  skin.build()
  const wet={value:0}
  const cuticle = new Mesh(skin.geometry,skinMaterial(variant,wet))
  cuticle.name = 'Mottled mantle, limbs and finger pads'
  cuticle.castShadow = cuticle.receiveShadow = true
  root.add(cuticle)

  const euler = new Euler(0,0,0,'YXZ')
  const base = new Matrix4(), head = new Matrix4(), shift = new Matrix4()
  const anchor = new V(), stickyTip = new V(), target = new V()
  const tip = new V(), jaw = new Quaternion()
  const inverse = new Matrix4()
  const placeFeet = supports(variant)
  const leaveRoom = wallContact(root,crowns)
  let gulp = 0, lastTime = 0

  function pose(p: FrogPose) {
    root.updateMatrix()
    const feet = placeFeet(p,root.quaternion)
    const t = p.hop, breath = p.breath - .5, alert = p.alert - .5
    const blink = clamp(p.blink,0,.998), strike = clamp(p.strike)
    const bite = p.grip?.phase ?? 0
    const pull = ease(.464,.903,bite)
    const width = (p.grip?.length ?? 0)/root.scale.x
    const loaded = ease(.39,.61,bite)*(1-ease(.805,.994,bite))
    const gape = Math.max(strike,loaded*(.39+width*4.29))
    // Pressure starts behind the eyes and passes back along the throat.
    const press = clamp(p.swallow ?? 0)
    const dt = p.time-lastTime
    gulp = dt<0 || dt>.37 ? press : mix(gulp,press,1-Math.exp(-dt*8.6))
    lastTime = p.time
    const preload = ease(0,.097,t)*(1-ease(.10,.18,t))
    const rise = ease(.117,.265,t)*(1-ease(.31,.53,t))
    const descent = ease(.41,.686,t)*(1-ease(.715,.854,t))
    const absorb = ease(.766,.834,t)*(1-ease(.834,1,t))
    const yaw = clamp(p.look,-.62,.62)
    const elevation = clamp(p.pitch,-.39,.38)
    const pitch = .17*rise - .173*descent - .065*preload - .072*absorb + .076*alert + .24*elevation - .110*strike + .068*loaded
    const crouch = -.037*preload + .022*rise - .041*absorb + .013*alert + .003*breath
    // Let the belly take the load early if the landing is on a raised bank.
    const support = p.ground ? Math.max(p.ground(0,-.191),p.ground(.076,-.182)-.012,
      p.ground(-.076,-.182)-.012,p.ground(0,-.23)-.009) : 0
    const lift = Math.max(crouch,support-.043+.10*pitch)
    const thrust = -.032*preload + .022*rise + .016*absorb + .051*strike
    const balance = feet[0].lift-feet[1].lift
    const sway = .004*breath*Math.sin(p.time*.91+variant*3.1)+.004*balance
    base.makeRotationFromEuler(euler.set(-pitch,yaw*.22,-yaw*.04+sway-.019*balance))
    base.setPosition(sway,.19+lift,-.09+thrust).multiply(shift.makeTranslation(0,-.19,.09))
    let nod=-.76*elevation+.189*strike
    if (p.prey && (strike>0 || bite>0)) {
      // Aim from the hinge in the body's frame. On an uphill strike the
      // frog may need to lift its snout even though the body pitches down.
      target.set(p.prey.x,p.prey.y,p.prey.z).applyMatrix4(inverse.copy(root.matrix).invert())
      stickyTip.copy(target).applyMatrix4(inverse.copy(base).invert())
      const bearing=Math.atan2(.237+.111*width-stickyTip.y,Math.max(.13,stickyTip.z-.034))
      nod=mix(nod,clamp(bearing,-.254,.724),Math.max(strike,loaded*(1-pull)))
    }
    head.makeRotationFromEuler(euler.set(nod,yaw*.69,-.054*yaw))
    head.setPosition(0,.237,.034).multiply(shift.makeTranslation(0,-.237,-.034)).premultiply(base)

    body(base,head,breath,gape,press,gulp)
    // The brow and snout turn independently of the chest. Let foliage
    // slide over them as the animal looks up and as it lowers its head.
    if(p.brush){
      p.brush(anchor.set(0,.204,-.052).applyMatrix4(base),.191)
      p.brush(anchor.set(0,.178,-.196).applyMatrix4(base),.173)
      p.brush(anchor.set(0,.269,.299).applyMatrix4(head),.124)
      for(const {side} of sides){
        p.brush(anchor.set(side*.072,.263,.165).applyMatrix4(head),.152)
        p.brush(anchor.set(side*.139,.354,.217).applyMatrix4(head),.083)
        p.brush(anchor.set(side*.106,.268,.252).applyMatrix4(head),.109)
      }
    }
    for (let i=0; i<sides.length; ++i) {
      const pair = sides[i]
      pair.nose(head,gape)
      pair.eye(head,blink,p.alert,press)
      anchor.set(pair.side*.145,.207 + .005*breath,.112).applyMatrix4(head)
      pair.front(p,anchor,feet[i],leaveRoom)
      anchor.set(pair.side*.119,.163,-.247).applyMatrix4(base)
      pair.hind(p,anchor,feet[1-i],leaveRoom)
    }
    anchor.set(0,.239-.038*gape,.254-.12*pull).applyMatrix4(head)
    stickyTip.set(0,.257,.351).applyMatrix4(head)
    if (!p.prey) target.set(0,p.targetY ?? .062,Math.max(.39,p.reach))
    if (bite>0) {
      // Draw the shell in along the gape. The muscular pad is attached
      // to the carapace until it passes behind the lips.
      const guide=ease(.463,.642,bite)
      stickyTip.copy(target).applyMatrix4(inverse.copy(head).invert())
      stickyTip.x*=1-guide
      stickyTip.y=mix(stickyTip.y,.268-.016*gape+.11*width,guide)
      stickyTip.z=mix(stickyTip.z,.119,pull)
      stickyTip.applyMatrix4(head)
      tip.copy(stickyTip).applyMatrix4(root.matrix)
      jaw.setFromRotationMatrix(head).premultiply(root.quaternion)
    } else stickyTip.lerp(target,ease(.061,.974,strike))
    const curl = ease(.576,.358,target.z)
    tongue.move(anchor,stickyTip,0,(.025+.016*curl)*strike,(.026+.070*curl)*strike)
    skin.update()
  }
  pose(neutral)
  skin.freezePigment()
  const dew=beading(root,cuticle,variant,wet)
  return {root,pose,dew,tip,jaw}
}
