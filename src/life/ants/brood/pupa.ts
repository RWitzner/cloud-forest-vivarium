import { mix, smooth } from '../../../world/terrain'
import { Anatomy, part, type Point, type Ring, type Skin } from './sculpt'

const { PI, cos, sin, pow, max, abs } = Math
const broad = (v: number, power: number) => Math.sign(v) * pow(abs(v), power)
const gate = (x: number) => Math.exp(-x * x)

/** Exarate pupa lying on its dorsum. All three pairs of legs fold over
 * the ventral surface, with the funiculi tucked around the cheeks. */
export function pupa(g: Anatomy, major: boolean, rand: () => number) {
  const xHead = major ? .159 : .12
  const yHead = major ? .136 : .112
  const zHead = major ? .262 : .314
  const length = major ? .174 : .13
  const scale = major ? 1.13 : 1
  const zOffset = major ? -.064 : 0
  const yOffset = major ? .016 : 0
  const trunk = (z: number) => z + zOffset

  const ends = major ? -.23 : -.17
  const n = g.res(8, 14, 24)
  g.loft(part.gaster, g.res(10, 25, 45), n, (t, a) => {
    const z = mix(-.5, ends, t)
    const seam = (t ** .784 * 4.92 + .16 * sin(a) + .061 + .057 * sin(a * 2)) * 2 * PI
    const plate = .5 + .5 * cos(seam)
    const joint = plate ** 4
    const radius = pow(max(.0002, 4 * t * (1 - t)), .533) *
      (.95 + .26 * t) * (1 - .042 * joint + .025 * sin(seam))
    return [(major ? .104 : .112) * radius * cos(a),
      .126 + (1 - t) ** 3 * .038 + radius * .117 * sin(a), z, .97 - .229 * joint, plate ** 2]
  })

  // Two distinct waist nodes, followed by the lobes of the mesosoma.
  g.loft(part.thorax, g.res(7, 13, 22), g.res(6, 12, 19), (t, a) => {
    const node = gate((t - .266) * 5.79), stem = gate((t - .69) * 6.05)
    const r = .027 + .041 * node + .023 * stem
    return [r * cos(a), .132 + r * sin(a) - .018 * stem,
      trunk(-.185 + .126 * t - .004 * sin(a)), .57 + .27 * (node + stem), .69]
  })
  g.loft(part.thorax, g.res(9, 15, 24), n, (t, a) => {
    const lobe = .91 + .088 * sin(3.41 * t * PI) + .14 * gate((t - .83) * 11.)
    const joint = .24 * gate((t - .343) * 41) + .28 * gate((t - .684) * 36)
    const r = pow(max(.0002, sin(t * PI)), .303) * lobe * (1 - joint * .27)
    return [.095 * r * cos(a), .118 + .101 * r * sin(a), trunk(-.085 + .297 * t),
      .81 - joint - .24 * smooth(.22, .78, sin(a)), .74]
  })

  // Broad emarginate crown of a major, narrower tapered face of a minor.
  const head = (t: number, a: number): Skin => {
    const r = pow(max(.0004, sin(t * PI)), major ? .675 : .756)
    const x = r * broad(cos(a), .792) * (1.021 - (major ? .232 : .116) * (t - .33))
    const y = r * broad(sin(a), .831)
    const cleft = gate(x * 3.59) * (1 - smooth(.016, .57, t)) * (major ? .033 : .015)
    const lip = (.004 + .014 * gate(x * 3.8)) * smooth(.69, .931, t)
    const middle = gate(x * 11) * y
    const sockets = gate((abs(x)-.412) * 6.8) * gate((t-.754) * 9.2)
    const brow = gate((abs(x)-.268) * 9.4) * gate((t-.689) * 6.54)
    const furrow = .006 * middle + (.018 * sockets - .012 * brow) * y
    return [x * xHead, yHead + y * yHead + .023 * (t * 2 - 1) - cleft * y * .53 - furrow,
      zHead - length * cos(PI * t) - y * .022 + cleft + lip,
      .776 + .21 * smooth(.15, .41, t) - .142 * gate((t - .887) * 25) - .204 * sockets,
      .55 + .3 * gate((t - .43) * 4) + .06 * middle]
  }
  g.loft(part.cranium, g.res(8, 14, 27), g.res(10, 18, 34), head)
  g.oval(part.mandible, [0, .163 + yOffset, .446], [.043 * scale, .022, .027], .73, .22, g.res(6, 10, 14))

  for (const sign of [-1, 1]) {
    const p = (x: number, y: number, z: number): Point => [x * sign, y, z]
    const eye = p(.762 * xHead, yHead * 1.649, zHead + .002)
    const lens = major ? .029 : .026
    const dome = (kind: number, shell: number, height: number) => {
      g.loft(kind, g.res(4, 8, 13), g.res(6, 12, 19), (t, a) => {
        const r = max(.001, sin(t * PI)) * lens
        const u = r * cos(a) * shell, v = r * sin(a) * .68 + height
        return [eye[0] + .684 * u + .729 * sign * v, eye[1] + .729*v - .684 * sign * u,
          eye[2] - cos(t * PI) * lens * (shell + .19),
          .96 - .16 * abs(cos(a)) - .112 * (1 - sin(t * PI)), .91]
      })
    }
    if (g.detail) dome(part.cranium, 1.19, -.006)
    dome(part.eye, 1, -.0009)
    const mandible = (x: number, y: number, z: number, width: number, ao: number): Ring =>
      [sign * x * scale, y + yOffset, z, width * scale, ao]
    g.sweep(part.mandible, [
      mandible(.077, .15, .388, .014, .47),
      mandible(.073, .16, .401, .025, .68),
      mandible(.069, .168, .421, .03, .79),
      mandible(.061, .175, .441, .031, .93),
      mandible(.051, .177, .457, .026, .96),
      mandible(.041, .18, .468, .02, .94),
      mandible(.021, .182, .482, .012, .91),
      mandible(-.003, .186 + sign * .004, .493, .0007, 1),
    ], g.res(5, 9, 12), .69, .57, true)
    if (g.detail) {
      for (let j = 0; j < 3; j++) {
        const x = .017 + j * .012, z = .483 - j * .009
        g.sweep(part.mandible, [
          mandible(x, .18, z, .01, .94),
          mandible(x - .01, .179, z - .012, .006, .85),
          mandible(x - .017, .179, z - .015, .0004, .77),
        ], 5, .99, .62)
      }
      g.sweep(part.limb, [
        mandible(.029, .165, .416, .01, .68),
        mandible(.023, .173, .44, .012, .77),
        mandible(.019, .168, .458, .006, .93),
        mandible(.009, .167, .467, .001, .91),
      ], 6, .39)
      g.oval(part.cranium, p(.045 * scale, .201 + 1.67 * yOffset, .392),
        [.018, .013, .023], .68, .69, g.res(5, 8, 12))
    }

    // One long scape, elbow, then eleven antennomeres with a three-piece club.
    const scape = (x: number, y: number, z: number, r: number, ao: number): Ring =>
      [sign * x, y + yOffset, z, r, ao]
    const rim = xHead + .011
    g.sweep(part.antenna, [
      scape(.043 * scale, .194 + yOffset * .71, .391, .011, .44),
      scape(.052 * scale, .206 + yOffset * .79, .392, .013, .68),
      scape(.067 * scale, .214 + yOffset * .81, .381, .008, .85),
      scape(rim * .683, .209 + yOffset * .95, .363, .008, .92),
      scape(rim * .817, .192 + yOffset * .74, .345 + zOffset * .33, .009, .96),
      scape(rim * .912, .175 + yOffset * .45, .319 + zOffset * .46, .01, .95),
      scape(rim * .984, .153 + yOffset * .29, .278 + zOffset * .58, .013, .93),
      scape(rim * .997, .14, .23 + zOffset * .91, .013, .9),
      scape(rim * .984, .141, .213 + zOffset, .011, .87),
      scape(rim * .969, .14, .206 + zOffset, .006, .68),
    ], g.res(4, 6, 9), .64, 1, true)
    const funiculus = (t: number): Point => p(
      mix(rim * .969, .121, smooth(.014, .748, t)) + sin(t * PI) * .012,
      .14 + yOffset + .013 * sin(t * PI) - .021 * t,
      trunk(.209 - .296 * t))
    chain(g, part.antenna, [.106,.052,.050,.051,.053,.054,.058,.068,.129,.143,.236],
      funiculus, i => i < 8 ? .0089 : .012 + .0015 * (i - 8))

    // The tarsi run down the abdomen in separate folded sheaths.
    const a = (x: number, y: number, z: number) => p(x, y, trunk(z))
    const legs = [
      [a(.027, .203, .125), a(.087, .196, .172), a(.072, .219, .039), a(.012, .218, -.129)],
      [a(.03, .19, .053), a(.102, .172, .073), a(.105, .174, -.097), p(.117, .173, -.317)],
      [a(.026, .18, -.017), a(.055, .204, -.172), p(.087, .214, -.34), p(.034, .224, -.436)],
    ]
    legs.forEach(([base, knee, heel, claw], i) => {
      if (g.detail) g.oval(part.limb, base, [.03, .025, .04], .78, .57, g.res(5, 8, 11))
      const sheath = (from: Point, to: Point, width: number, outward: number, femur: boolean) => {
        const path: Ring[] = []
        const short = Math.hypot(to[0]-from[0], to[1]-from[1], to[2]-from[2])
        const endcap = .67 * width / short
        const key = (t: number, r: number, ao: number) => {
          const arch = t > 0 && t < 1 ? sin(t * PI) : 0
          path.push([mix(from[0], to[0], t) + outward * sign * arch,
            mix(from[1], to[1], t) + arch * .009,
            mix(from[2], to[2], t), r * width, ao])
        }
        key(-endcap, .03, .51)
        key(.0, .591, .684)
        if (g.detail) key(.096, .562, .79)
        key(.28, femur ? .826 : .67, .89)
        key(.512, femur ? 1 : .79, .98)
        if (g.detail) key(.71, femur ? .977 : .89, .96)
        key(.91, femur ? .696 : .806, .936)
        if (g.detail) key(.967, .638, .83)
        key(1, .65, .78)
        if (g.detail) key(1 + .68 * endcap, .503, .87)
        key(1 + endcap, .028, .89)
        g.sweep(part.limb, path, g.res(4, 6, 9), femur ? .53 : .42)
      }
      sheath(base, knee, .021 + i * .004, .002 + i * .004, true)
      sheath(knee, heel, .017 + i * .0014, i < 2 ? .01 : -.006, false)
      chain(g, part.limb, [.437, .181, .126, .105, .151], t => [
        mix(heel[0], claw[0], t) + (i === 0 ? -.011 : .009) * sign * sin(PI * t),
        mix(heel[1], claw[1], t) + (i === 0 ? .022 : .011) * sin(PI * t),
        mix(heel[2], claw[2], t),
      ], j => .0119 - .0011 * j)
      if (g.detail) {
        g.sweep(part.limb, [
          [...claw, .007, .82],
          [claw[0]-.004*sign, claw[1]-.003, claw[2]-.009, .004, .87],
          [claw[0]-.008*sign, claw[1]-.009, claw[2]-.013, .0003, .79],
        ], 5, .82)
      }
    })
    if (g.detail === 2) {
      for (let i = 0; i < 32; i++) {
        const t = .25 + rand()*.59
        const a = PI*.5 - sign * (i < 9 ? 1.51 : .886) * rand()
        const [x,y,z] = head(t, a)
        const len = .012 + .011*rand()
        g.hair([x-.003*cos(a), y-.003*sin(a), z],
          [len*cos(a), len*sin(a), .014 + .009*rand()], .000816, false, part.limb)
      }
    }
  }
}

function chain(g: Anatomy, kind: number, lengths: number[], path: (t: number) => Point, radius: (i: number) => number) {
  const rings: Ring[] = []
  let t = 0
  for (let i = 0; i < lengths.length; i++) {
    const r = radius(i), width = lengths[i]
    if (g.detail) rings.push([...path(t), r*.71, .72])
    if (g.detail === 2) rings.push([...path(t + .27*width), r*.902, .87])
    if (g.detail || i%3===0) rings.push([...path(t + .664*width), r, .968])
    if (g.detail === 2) rings.push([...path(t + .896*width), r*.93, .896])
    t += width
  }
  rings.push([...path(t), radius(lengths.length-1)*.706, .91])
  rings.push([...path(t + .023), .00025, .92])
  g.sweep(kind, rings, g.res(4, 5, 7), .68)
}
