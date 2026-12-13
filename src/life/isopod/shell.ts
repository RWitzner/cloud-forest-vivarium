import * as T from 'three'
import { Surface } from '../../world/craft'
import { clamp, mix, smooth } from '../../world/terrain'
import { EYE, LIMB, atlasV } from './cuticle'

// Longitudinal section, in body lengths. The 7 walking segments broaden
// into the shoulders. The 5 narrow pleonites end in a shielded telson.
const z = [ .5,.393,.25,.132,.023,-.079,-.174,-.26,-.335,-.363,-.389,-.414,-.438,-.461,-.5 ]
const w = [ .074,.181,.22,.24,.25,.249,.241,.229,.207,.19,.175,.158,.138,.117,.042 ]
const h = [ .089,.243,.277,.295,.303,.302,.294,.283,.264,.247,.228,.208,.184,.158,.111 ]
export const sections = z.slice(1).map((back, j) => ({
  center: (back + z[j]) / 2,
  height: j === 0 ? .227 : (h[j] + h[j + 1]) / 2,
  width: j === 0 ? .166 : (w[j] + w[j + 1]) / 2,
}))
const { PI, sin, cos, abs, pow } = Math
const tone = (value: number) => new T.Color(value, value, value)

function lens(s: Surface, row: number, x: number, y: number, z: number,
              rx: number, ry: number, rz: number, shade: number, steps: number) {
  const tint = tone(shade)
  const rings = Math.ceil(steps * .5)
  for (let j = 0; j <= rings; ++j) {
    const v = j / rings, b = (v - .5) * PI
    const base = s.count
    for (let i = 0; i < steps; ++i) {
      const u = i / steps, a = u * PI * 2
      s.point(x + rx * sin(a) * cos(b), y + ry * sin(b), z + rz * cos(a) * cos(b),
        tint, u, atlasV(row, v))
    }
    if (j) s.connect(base - steps, steps, true)
  }
}

function seal(s: Surface, start: number, count: number, reverse: boolean) {
  // A separate rim keeps the lip's smooth normals out of the recessed joint.
  const ring = s.count, tint = tone(.19)
  for (let i = 0; i < count; ++i) {
    const k = start + i
    s.point(s.p[3*k], s.p[3*k+1], s.p[3*k+2], tint, .414, atlasV(1, .812))
  }
  for (let i = 1; i < count - 1; ++i) {
    const k = ring + i
    if (reverse) s.i.push(ring, k + 1, k)
    else s.i.push(ring, k, k + 1)
  }
}

export const curlRadius = .217

function plateGeometry(section: number, macro: boolean, folded: boolean) {
  const s = new Surface()
  const head = section === 0, narrow = section > 7, last = section === 13
  const across = macro ? (head ? 44 : narrow ? 24 : 36) : (head ? 20 : narrow ? 10 : 16)
  const along = macro ? (head ? 18 : narrow ? 7 : 12) : (head ? 8 : narrow ? 4 : 6)
  const ventral = macro ? 6 : 2
  const n = across + 1 + ventral, center = sections[section].center
  const baseHeight = head ? .078 : mix(.078, .059, smooth(7, 13, section))
  const pivot = sections[section].height - curlRadius
  for (let j = 0; j <= along; ++j) {
    const v = j / along
    const start = s.count
    const f = -.079 + v * (last ? 1.24 : 1.275)
    const back = z[section + 1], front = z[section]
    let width = mix(w[section + 1], w[section], f)
    let top = mix(h[section + 1], h[section], f)
    let pz = mix(back, front, f) - center
    if (head) {
      width = .183 - .061 * v * v + .005 * sin(v * 3 * PI)
      top = baseHeight + .165 * cos(v * 1.608) - .007 * v
      pz = .384 + .119 * sin(v * 1.73) - center
    }
    const factor = narrow ? .54 : 1
    const crease = .026 * smooth(.67, 1, v) + .009 * smooth(.15, 0, v)
    const m = atlasV(section, v)
    for (let i = 0; i <= across; ++i) {
      const u = i / across
      const angle = (.5 - u) * 3.21
      const outer = abs(sin(angle)), corner = pow(outer, 9)
      const ridge = Math.exp(-((outer - .811) ** 2) * 245)
      const draped = 1 - smooth(.02, .87, v)
      // The epimera sweep backward to overlap the next pair of legs.
      let tip = (.014 * outer * outer + corner * (.036 * draped + .01) + .004 * ridge) * factor
      let relief = factor * (-crease + .007 * sin(PI * v) + .003 * ridge)
      if (head) {
        tip = .037 * outer * outer + .021 * corner - .004 * sin(angle * 5) ** 2
        relief = .009 * smooth(.35, .58, v) * smooth(.91, .73, v) - .007 * smooth(.08, 0, v)
      } else if (last) tip = -.008 * corner * draped
      const taper = (w[section] - w[section + 1]) / (front - back)
      const lateral = width + (head ? 0 : factor * (.003 * corner * draped + .003 * ridge - .008 * smooth(.62, 1, v))
        - clamp(taper * tip, -.003, .026))
      const y = baseHeight + (top - baseHeight + relief) * cos(angle)
        + (head ? 0 : factor * (.012 * v - .012 * draped) * corner)
      const shade = (1.13 - .28 * outer * outer + .15 * ridge) * (1 - smooth(.75, 1, v) * (head ? .3 : .59))
      if (folded) {
        // The soft margins slide under their neighbours. A spherical longitudinal
        // section keeps the exposed dorsal face continuous as the body closes.
        const phi = (.5 - u) * (2.76 + .123 * draped + .071 * sin(2.5 * section))
        const displacement = (f - .5) * (front - back) - .018 * outer ** 3 - .019 * corner * draped
        const delta = 2 * PI * displacement
        const r = curlRadius + factor * (.004 * sin(v * PI) - .51 * crease)
        // A narrow lateral cleft where the pointed epimera interleave.
        const bearing = 2 * PI * center
        const cleft = -.64 * r * cos(phi) * sin(bearing + delta) * corner
        s.point(r * sin(phi), pivot + r * cos(phi) * cos(delta) + sin(bearing) * cleft,
          r * cos(phi) * sin(delta) + cos(bearing) * cleft,
          tone(shade), .012 + .976 * u, m)
      } else {
        s.point(lateral * sin(angle), y, pz - tip, tone(shade), .012 + .976 * u, m)
      }
    }
    // The amber margin on each side continues to the recessed ventral plates.
    // Their UVs follow the opposite direction to the outer sweep.
    for (let k = 0; k < ventral; ++k) {
      const side = 2 * k / (ventral - 1) - 1
      const arch = 1 - side * side
      const underside = tone(.113 + .097 * arch)
      const uv = .5 - side * .464
      const floor = (head ? .057 : baseHeight - .022) - arch * (.006 + .004 * sin(v * PI))
      if (folded) s.point(.145 * side, pivot - .012 - .006 * arch, .012 * (v - .5), underside, uv, m)
      else s.point(side * width * .73, floor, pz - .011 * factor, underside, uv, m)
    }
    if (j) s.connect(start - n, n, true)
  }
  seal(s, 0, n, true)
  seal(s, along * n, n, false)
  const details = s.count
  for (const sign of [-1, 1]) {
    if (head) {
      const eyeZ = .42 - center
      lens(s, LIMB, .138 * sign, .163, eyeZ - .002, .0238, .023, .034, .44, macro ? 14 : 6)
      lens(s, EYE, .143 * sign, .165, eyeZ + .002, .023, .020, .032, 1, macro ? 22 : 9)
      lens(s, 0, .04 * sign, .068, .472 - center, .052, .034, .032, .6, macro ? 12 : 6)
    }
    if (last) {
      lens(s, section, sign * .065, .082, -.472 - center, .029, .017, .03, .57, macro ? 12 : 6)
    }
  }
  if (folded) for (let i = 3 * details; i < s.p.length; i += 3) {
    s.p[i] *= .83
    s.p[i + 1] = pivot + s.p[i + 1] * .53
    s.p[i + 2] *= .43
  }
  return s.geometry()
}

export function shield(section: number, macro: boolean) {
  const g = plateGeometry(section, macro, false)
  const tucked = plateGeometry(section, macro, true)
  g.morphAttributes.position = [tucked.getAttribute('position')]
  g.morphAttributes.normal = [tucked.getAttribute('normal')]
  return g
}

// Each tapered segment is aligned along +Z and can be placed between two IK joints.
export function limb(macro: boolean, claw = false) {
  const s = new Surface()
  const profile = macro
    ? [[-.046,.08],[.005,.77],[.097,1.02],[.3,.96],[.58,.81],[.766,.65],[.889,.66],[.942,.575],[1.013,.09]]
    : [[-.028,.65],[.205,1],[.85,.61],[1.017,.09]]
  const sides = macro ? 9 : 5
  for (const [t, r] of profile) {
    const start = s.count
    const radius = r * (claw ? 1 - .66 * t : 1)
    const tint = tone(claw ? .84 - .52 * t : 1)
    for (let i = 0; i < sides; ++i) {
      const u = i / sides, a = u * PI * 2
      s.point(radius * cos(a), radius * sin(a), t, tint, u, atlasV(LIMB, clamp(t)))
    }
    if (start) s.connect(start - sides, sides, true)
  }
  // Fine sensory setae emerge from the distal side of each chitinous joint.
  if (macro) for (let i = 0; i < (claw ? 4 : 9); ++i) {
    const a = i * 2.4, u = cos(a), v = sin(a)
    const start = s.count, t = .19 + i * (claw ? .19 : .084)
    const r = (1 - .53 * t) * (claw ? 1 - .74 * t : 1)
    const length = r + .52 + .29 * cos(i * 3.47)
    const toneRoot = tone(.47)
    for (let j = 0; j < 3; j++) {
      const b = j * 2 * PI / 3
      s.point((r - .13) * u + .071 * cos(b), (r - .13) * v + .071 * sin(b), t, toneRoot, .52, atlasV(LIMB, .27))
    }
    s.point(length * u, length * v, t + .13, tone(.74), .51, atlasV(LIMB, .39))
    for (let j = 0; j < 3; j++) s.i.push(start + j, start + (j + 1) % 3, start + 3)
  }
  return s.geometry()
}
