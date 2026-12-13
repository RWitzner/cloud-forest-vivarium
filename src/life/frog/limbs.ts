import { type Group, Matrix4, Vector3 as V } from 'three'
import { clamp, ease, mix, Patch, Skin } from './skin'
import type { FrogPose } from '../frog'
import type { Contact, wallContact } from './support'

type Section = [along: number, width: number, depth: number, ambient?: number]

/** Each muscle has its own cross sections, swept around a curved centreline.
 * Their widths don't stretch when the two-bone constraint bends a joint. */
export class Muscle {
  private readonly patch: Patch
  private readonly offsets: Float32Array
  constructor(
    skin: Skin,
    private readonly profile: Section[],
    slices: number,
    from: number,
    to: number,
    private readonly palm = false,
    size = 1,
    tongue = false,
  ) {
    this.patch = skin.patch(profile.length, slices,false,true)
    this.offsets = new Float32Array(profile.length * slices * 2)
    for (let j = 0; j < profile.length; ++j) {
      const [t,w,h,ao = 1] = profile[j]
      for (let i = 0; i < slices; ++i) {
        const a = i * (2 * Math.PI) / slices
        const index = j * slices + i
        this.offsets[index * 2] = w * size * Math.cos(a)
        this.offsets[index * 2 + 1] = h * size * Math.sin(a)
        const pad = from >= .79 ? ease(.73,.88,t) : 0
        skin.annotate(this.patch.start + index, tongue ? 4 : 1, mix(from, to, t), ao * (palm ? .74 + Math.sin(a) * .22 : 1), tongue ? Math.cos(a) : pad)
      }
    }
  }

  soften(point: V, radius: number, end = false) {
    const {skin,start,slices,rows} = this.patch
    const extent = Math.floor(rows*.45)
    const a = end ? rows-extent : 0
    skin.joint(start+a*slices,start+(a+extent)*slices,point,radius)
  }

  move(start: V, end: V, bowX: number, bowY: number, bowZ: number, roll=0) {
    const { skin, slices } = this.patch
    const p = skin.xyz
    const sr=Math.sin(roll), cr=Math.cos(roll)
    let i = this.patch.start * 3, k = 0
    const dx = end.x - start.x, dy = end.y - start.y, dz = end.z - start.z
    for (let j = 0; j < this.profile.length; ++j) {
      const t = this.profile[j][0], f = 4 * t * (1 - t)
      const bow = this.palm ? f * f : f
      const derivative = (4 - 8 * t) * (this.palm ? f * 2 : 1)
      const x = start.x + t * dx + bow * bowX
      const y = start.y + t * dy + bow * bowY
      const z = start.z + t * dz + bow * bowZ
      let tx = dx + derivative * bowX, ty = dy + derivative * bowY, tz = dz + derivative * bowZ
      const length = 1 / Math.sqrt(tx*tx + ty*ty + tz*tz + 1e-14)
      tx *= length
      ty *= length
      tz *= length
      // Width stays transverse to the body for the long bones and parallel
      // to the ground for the adhesive discs and the flat of the palms.
      let ux = this.palm ? tz : 1 - tx * tx
      let uy = this.palm ? 0 : -tx * ty
      let uz = this.palm ? -tx : -tx * tz
      const factor = 1 / Math.sqrt(ux*ux + uy*uy + uz*uz + 1e-14)
      ux *= factor
      uy *= factor
      uz *= factor
      const vx = ty*uz - tz*uy, vy = tz*ux - tx*uz, vz = tx*uy - ty*ux
      for (let a = 0; a < slices; ++a) {
        const x0 = this.offsets[k++], y0 = this.offsets[k++]
        const s = cr*x0-sr*y0, v = sr*x0+cr*y0
        p[i++] = x + s * ux + v * vx
        p[i++] = y + s * uy + v * vy
        p[i++] = z + s * uz + v * vz
      }
    }
  }
}

const humerus: Section[] = [
  [-.19,.001,.001,.4],[-.16,.038,.033,.52],[-.09,.053,.043,.6],[.01,.058,.053,.68],
  [.085,.059,.055,.78],[.16,.057,.055,.85],[.23,.052,.050,.9],[.31,.048,.045,.93],
  [.41,.046,.043,.96],[.51,.045,.044],[.59,.044,.044],[.7,.043,.043],
  [.82,.042,.043],[.93,.041,.043],[1,.041,.042],[1.08,.037,.039],
  [1.14,.033,.034],[1.19,.023,.024],[1.22,.013,.013],[1.23,.001,.001],
]
const forearm: Section[] = [
  [-.17,.001,.001],[-.15,.016,.018],[-.10,.032,.031],[-.04,.041,.039],
  [.015,.044,.042],[.1,.048,.043],[.18,.049,.043],[.26,.048,.042],
  [.33,.045,.040],[.43,.040,.037],[.56,.034,.033],[.68,.030,.030],
  [.79,.026,.028],[.91,.026,.026,.94],[.96,.025,.025,.91],[1,.025,.025,.84],
  [1.06,.023,.022,.8],[1.10,.016,.016,.72],[1.12,.001,.001,.64],
]
const femur: Section[] = [
  [-.20,.001,.001,.33],[-.17,.040,.042,.49],[-.13,.061,.067,.56],[-.095,.071,.077,.63],
  [-.04,.079,.087,.67],[0,.085,.092,.73],[.09,.088,.096,.76],[.18,.09,.099,.83],
  [.28,.091,.102,.9],[.38,.092,.104,.98],[.47,.091,.102],[.57,.087,.097],
  [.65,.081,.090],[.72,.073,.082],[.80,.067,.074],[.89,.062,.068],
  [.96,.060,.064],[1,.058,.061],[1.05,.054,.056],[1.10,.049,.049],
  [1.145,.040,.039],[1.171,.029,.028],[1.185,.020,.019],[1.20,.001,.001],
]
const shin: Section[] = [
  [-.15,.001,.001],[-.14,.022,.024],[-.113,.037,.040],[-.08,.047,.05],
  [-.034,.052,.054],[.023,.053,.056],[.08,.055,.056],[.16,.059,.060],
  [.24,.063,.065],[.32,.064,.067],[.4,.063,.067],[.48,.06,.065],
  [.53,.056,.060],[.60,.052,.054],[.68,.046,.046],[.76,.042,.042],
  [.82,.04,.038],[.90,.037,.035],[.96,.036,.034],[1,.036,.034],
  [1.04,.032,.030],[1.07,.024,.022],[1.09,.016,.014],[1.096,.001,.001],
]
const tarsal: Section[] = [
  [-.141,.001,.001,.78],[-.108,.020,.020,.82],[-.08,.029,.028,.84],[-.04,.034,.031,.89],
  [.04,.037,.034,.92],[.13,.038,.035,.94],[.22,.037,.034,.96],[.31,.035,.034],
  [.42,.033,.032],[.55,.031,.03],[.66,.029,.027,.95],[.81,.026,.024,.91],
  [.93,.026,.023,.86],[1.01,.026,.022,.84],[1.065,.022,.018,.77],[1.09,.014,.014,.7],[1.1,.001,.001,.6],
]
const palmProfile: Section[] = [
  [-.26,.001,.001,.6],[-.19,.018,.016,.63],[-.10,.023,.020,.7],[.02,.025,.022,.82],
  [.16,.026,.022,.89],[.24,.028,.021,.9],[.39,.033,.021],[.54,.038,.02],
  [.67,.041,.018],[.78,.040,.016],[.89,.035,.014],[.97,.024,.01],
  [1.015,.013,.006],[1.03,.001,.001],
]
const toe: Section[] = [
  [-.09,.001,.001,.47],[-.035,.010,.009,.59],[.04,.012,.011,.79],[.13,.011,.010,.84],
  [.24,.009,.009,.94],[.34,.009,.009],[.39,.010,.01],[.46,.009,.009],
  [.57,.007,.007],[.66,.0066,.0065],[.71,.0079,.0074],[.76,.007,.0066],
  [.804,.006,.005],[.845,.008,.0053],[.874,.011,.0064],[.903,.013,.0067],
  [.941,.0135,.0067],[.97,.0118,.0058],[.989,.0083,.0045],[1,.001,.001],
]

// Attachment offset, tip location relative to bulb of the hand, and width.
// Long second and third fingers in front, elongated fourth toe on hind feet.
const fingers = [
  [-.033,-.020, -.104,.056,.89],[-.014,-.010,-.041,.121,1.04],
  [.006,-.007,.043,.127,1.08],[.027,-.019,.113,.057,.92],
]
const toes = [
  [-.034,-.017,-.071,.054,.78],[-.021,-.007,-.029,.102,.89],
  [-.007,-.004,.024,.137,.97],[.011,-.008,.099,.118,1.05],[.031,-.018,.133,.029,.83],
]

export function limb(skin: Skin, side: number, front: boolean, variant: number,root:Group) {
  const upper = new Muscle(skin,front ? humerus : femur,front ? 18 : 24,0,.37)
  const lower = new Muscle(skin,front ? forearm : shin,front ? 18 : 20,.33,.68)
  const heel = front ? undefined : new Muscle(skin,tarsal,16,.61,.80)
  const palm = new Muscle(skin,palmProfile,16,.725,.85,true)
  const digits = front ? fingers : toes
  const muscles = digits.map(d => new Muscle(skin,toe,12,.79,1,true,d[4]))
  const pole = front ? new V(.59 * side,-.12,-.91) : new V(.489 * side,.432,.95)
  const a = front ? .184 : .287, b = front ? .214 : .367
  const axis = new V(), bend = new V(), middle = new V(), joint = new V()
  const up = new V(), tangent = new V()
  const footprint=new V(),anchor=new V(),inverse=new Matrix4()
  const pads=front?[]:digits.map(()=>new V())
  let placed=-1
  const wrist = new V(), tip = new V(), origin = new V(), point = new V()
  upper.soften(middle,front ? .044 : .063,true)
  lower.soften(middle,front ? .044 : .063)
  lower.soften(joint,front ? .026 : .036,true)
  heel?.soften(joint,.036)
  heel?.soften(wrist,.026,true)
  palm.soften(wrist,.026)
  const asymmetry = .013 * side * (variant % 2 === 0 ? 1 : -1)
  const floor = (p: FrogPose, x: number, z: number) =>
    p.ground ? clamp(p.ground(x,z),-1.6,.165) : 0

  return (pose: FrogPose, start: V, contact: Contact, leaveRoom: ReturnType<typeof wallContact>) => {
    const t = pose.hop, strength = clamp((pose.travel ?? .76) * .66 + .42, .53, 1)
    const shift = Math.sin(contact.stride * 1.77 + side * .76 + variant) * .014
    const s = Math.sin(contact.angle), c = Math.cos(contact.angle)
    const step = contact.lift * (front ? .042 : .034)
    const extension = .393+.607*ease(.16,1.13,pose.travel??.89)
    const push = extension * ease(.176,.415,t) * (1 - ease(.489,.787,t))
    const airborne = ease(.147,.241,t) * (1 - ease(.694,.80,t))
    const lift = ease(.214,.309,t) * (1 - ease(.718,.807,t))
    const reach = ease(.34,.667,t)
    let angle = 0, adherence=0
    if (front) {
      const x = side * mix(.269 + shift * .64,.235 + .05 * reach,airborne)
      const z = mix(.206 + asymmetry + shift, -.006 + reach * .379,airborne)
      joint.x = x*c + z*s
      joint.z = z*c - x*s
      angle = airborne * (.22 - .17 * reach)
      wrist.copy(joint)
      leaveRoom(joint,wrist,side,angle+side*contact.angle,airborne)
      const g = floor(pose,joint.x,joint.z)
      joint.y = Math.max(g+.029,mix(g+.036,.123-.170*reach,airborne))+step
      wrist.copy(joint)
    } else {
      // The tarsus extends after the hip and knee. A planted pad is a
      // point on the moss, even as the pelvis rises and turns above it.
      const planted=t<=.16,release=ease(.223,.448,t)
      const loaded=!planted&&release<1&&pose.time-placed<.273
      const x=side*mix(.252-shift*.54,.23,push)
      const z=mix(-.378+asymmetry,start.z-.543-strength*.056,push)
      const heelTurn=.43*contact.angle
      joint.x=x*Math.cos(heelTurn)+z*Math.sin(heelTurn)
      joint.z=z*Math.cos(heelTurn)-x*Math.sin(heelTurn)
      const q=extension*2.99*ease(.228,.472,t)*(1-ease(.481,.784,t))
      const turn=Math.sin(q)
      const wx=side*(-.022+turn*.102),wz=Math.cos(q)*.224
      wrist.x=(x+wx)*c+(z+wz)*s
      wrist.z=(z+wz)*c-(x+wx)*s
      leaveRoom(joint,wrist,side,q+side*contact.angle,lift)
      if(loaded){
        // The soft discs peel away last. Until that instant their load
        // stays over the same contacts, even if the ankle pitches.
        adherence=1-ease(.218,.279,t)
        anchor.copy(footprint).applyMatrix4(inverse.copy(root.matrix).invert())
        const dx=(anchor.x-wrist.x)*(1-release),dz=(anchor.z-wrist.z)*(1-release)
        wrist.x+=dx;wrist.z+=dz
        joint.x+=dx;joint.z+=dz
      }
      const g=floor(pose,joint.x,joint.z),ground=floor(pose,wrist.x,wrist.z)
      const height=.025+turn*.185
      const extensionY=mix(.071,start.y-.17-.016*strength,push)
      const ankle=mix(g+.057,extensionY,lift)+step+.021*Math.abs(s)
      wrist.y=Math.max(ground+.032+.088*lift+step,mix(ground+.032,ankle-height,lift))
      joint.y=Math.max(g+.041,mix(ankle,wrist.y+height,lift))
      angle=q
      if(planted){
        placed=pose.time
        footprint.copy(wrist).applyMatrix4(root.matrix)
      }
      heel!.move(joint,wrist,-side*.009, .004, .002)
      pose.press?.(joint,wrist,.069)
    }

    // Two-bone solve. The pole holds the stifle forward and the elbow back.
    // On the last part of the launch, the shin and thigh nearly straighten.
    axis.subVectors(joint,start)
    const d = Math.max(axis.length(),.001)
    axis.multiplyScalar(1/d)
    const along = (a*a - b*b + d*d) / (2*d)
    const radius = Math.sqrt(Math.max(a*a - along*along,.000012))
    bend.copy(pole).addScaledVector(axis,-pole.dot(axis)).normalize()
    middle.copy(start).addScaledVector(axis,along).addScaledVector(bend,radius)
    if (front) {
      // On a cross slope the hand may be below a little ridge of moss.
      // Move the elbow around its IK circle so the forearm clears the ridge.
      const required = Math.max(
        floor(pose,middle.x,middle.z)+.051,
        floor(pose,middle.x+.031*side,middle.z)+.041,
        (floor(pose,mix(middle.x,joint.x,.31),mix(middle.z,joint.z,.31))+.052-joint.y*.31)/.69,
        (floor(pose,mix(middle.x,joint.x,.61),mix(middle.z,joint.z,.61))+.040-joint.y*.61)/.39,
      )
      if (middle.y<required) {
        up.set(0,1,0).addScaledVector(axis,-axis.y).normalize()
        tangent.crossVectors(up,axis)
        const sign = tangent.dot(bend)<0 ? -1 : 1
        const h = clamp((required-start.y-axis.y*along) / Math.max(1e-5,radius*up.y),-.999,.999)
        middle.copy(start).addScaledVector(axis,along).addScaledVector(up,radius*h)
          .addScaledVector(tangent,sign*radius*Math.sqrt(1-h*h))
      }
      upper.move(start,middle,-.008*side,.008,-.006)
      lower.move(middle,joint, .009*side, -.003, .005)
    } else {
      upper.move(start,middle,-.022*side,.010,.014)
      lower.move(middle,joint, (.050-.042*push)*side,-.020+.016*push,-.004)
    }

    if(pose.brush){
      const offset=front?.009:.05-.042*push
      pose.brush(middle,front?.053:.072)
      point.lerpVectors(start,middle,.46).add(up.set(-.017*side,.01,.01))
      pose.brush(point,front?.06:.11)
      pose.brush(point.lerpVectors(start,middle,.205),front?.057:.099)
      pose.brush(point.lerpVectors(start,middle,.791),front?.054:.085)
      for(const f of [.178,.391,.61,.824]){
        point.lerpVectors(middle,joint,f)
        point.x+=side*offset*4*f*(1-f)
        pose.brush(point,front?.049:.072)
      }
      pose.brush(joint,front?.036:.046)
      if(!front){
        pose.brush(point.lerpVectors(joint,wrist,.32),.053)
        pose.brush(point.lerpVectors(joint,wrist,.68),.044)
        pose.brush(wrist,.043)
      }
    }

    // Distal segments turn around the ankle as the hind foot leaves the
    // ground. Each disc samples the actual ground independently of the palm.
    const sin = Math.sin(angle+contact.angle*side), cos = Math.cos(angle+contact.angle*side)
    const tx = side*(.018+.051*Math.sin(angle)), tz = (front ? .068 : .063)*Math.cos(angle)
    tip.x = wrist.x + tx*c + tz*s
    tip.z = wrist.z + tz*c - tx*s
    const g = floor(pose,tip.x,tip.z)
    const tipFlight = front ? airborne : lift
    tip.y = Math.max(g+.015,mix(g+.021+step,wrist.y-.017,tipFlight))
    const across = .032*cos, fore = -.032*sin*side
    const rise = floor(pose,tip.x+across,tip.z+fore)-floor(pose,tip.x-across,tip.z-fore)
    const roll = Math.atan2(rise,.064)*(1-tipFlight)
    palm.move(wrist,tip,side*.004,.005,0,roll)
    pose.press?.(wrist,tip,.074)
    pose.brush?.(tip,.053)
    for (let i=0; i<digits.length; ++i) {
      const [x0,z0,x1,z1,f] = digits[i]
      origin.set(tip.x + side*(x0*cos + z0*sin), tip.y, tip.z + z0*cos - x0*sin)
      origin.y = Math.max(floor(pose,origin.x,origin.z)+.013,tip.y+x0*side*Math.sin(roll))
      const splay = 1 - tipFlight * (front ? .23 : .50)
      const dx = x1*splay
      point.x = tip.x + side*(dx*cos + z1*sin)
      point.z = tip.z + z1*cos - dx*sin
      if(adherence){
        anchor.copy(pads[i]).applyMatrix4(inverse)
        point.x=mix(point.x,anchor.x,adherence)
        point.z=mix(point.z,anchor.z,adherence)
      }
      const yTip = floor(pose,point.x,point.z) + .0067*f + step*.87 + (front?0:.045*lift)
      point.y = Math.max(yTip,mix(yTip,tip.y-.018-z1*(front ? .27 : .168),tipFlight))
      if(!front&&t<=.16)pads[i].copy(point).applyMatrix4(root.matrix)
      const hump = floor(pose,(origin.x+point.x)*.5,(origin.z+point.z)*.5) + .009
      const arch = Math.max(.010*f + .004*Math.cos(i*4.8 + side),hump-.5*(origin.y+point.y))
      muscles[i].move(origin,point,side*.005 * Math.sin(i*1.6+asymmetry),arch,.003)
      pose.press?.(origin,point,.037*f)
      pose.brush?.(point,.021*f)
      pose.brush?.(up.lerpVectors(origin,point,.51),.019*f)
    }
  }
}
