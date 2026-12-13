import { random, smooth } from '../../../world/terrain'
import { Anatomy, part } from './sculpt'
import { pupa } from './pupa'

const { PI, sin, cos, pow, max } = Math

function egg(g: Anatomy) {
  g.loft(part.chorion, g.res(9, 24, 68), g.res(8, 16, 36), (t, a) => {
    const z = -cos(PI * t) * .5
    const r = .231 * pow(max(.001, sin(PI * t)), .906) * (1 - .164 * z - .084 * z * z)
    const x = .013 - z * z * .102, y = .23 + z * (.019 + .044 * z)
    return [x + cos(a) * r * (1 + .013 * sin(3 * a + z * 9)),
      y + sin(a) * r * .982, z, .98 + .02 * sin(a)]
  })
}

// Thirteen legless segments. The route of each crease varies around the
// girth. Use this same surface to attach setae and the lateral spiracles.
function larva(g: Anatomy, rand: () => number) {
  const segments = 13
  const body = (t: number, a: number): [number, number, number, number, number] => {
    const crest = pow(.5 + .5 * cos(2 * PI * t * segments), 3)
    const shell = max(.0001, 4 * t * (1 - t)) ** .435
    const neck = smooth(.742, .984, t)
    const girth = shell * (.198 - .11*smooth(.28,.744,t) + .041*neck)
    const rumple = .012*sin(a*6 + t*11.4) + .016*sin(3*a - 7*t)
    const pleat = (1-crest) * .026 * cos(7*a-2.9*t) * sin(5.3*t)
    const thick = girth * (1 - crest*(.046+.052*t) + rumple + pleat)
    const x = (.058 * cos(6.91 * t) + .013) * (1 - neck)
    const y = .173 + .052*(1-smooth(.026,.29,t)) - .071*smooth(.31,.742,t) + .13*neck
    const slope = .27 * (1-smooth(.025,.236,t)) - .535*smooth(.7,.91,t)
    const z = -.5 + .943 * t - .034*neck - .023*sin(2*PI*t)
    return [x + thick*cos(a), y + thick*.942*sin(a),
      z + girth*(.082*sin(a + 5.2*t) + .037*sin(a*3 - 10*t) + sin(a)*slope),
      1 - crest * .224 + pleat*1.72, crest]
  }
  g.loft(part.larva, segments * g.res(1, 4, 8), g.res(8, 14, 26),
    (t, a) => body(t, a))

  // The head capsule is partly retracted inside a soft prothoracic hood.
  const sides = g.res(7, 12, 24)
  g.loft(part.capsule, g.res(5, 9, 16), sides, (t, a) => {
    const r = pow(max(.001, sin(PI * t)), .716)
    const x = .076 * cos(a) * r * (1.134 - .285*t)
    const brow = Math.exp(-((x/.019)**2)) * r
    const rim = smooth(.69,.794,t) * (1-smooth(.794,.931,t))
    return [x, .211 + .037*t + .063*sin(a)*r - .004*brow,
      .397 - cos(t * PI) * .068 - .017*sin(a)*r + .004*rim,
      .68+.3*smooth(.08,.5,t) - .11*brow, .18 + .24 * sin(a) + rim * .39]
  })
  g.oval(part.capsule, [0, .224, .461], [.03, .022, .021], .79, .64, g.res(5, 8, 12))
  if (g.detail) {
    g.oval(part.hook, [0, .256, .462], [.023, .013, .011], .58, .36, 8)
    g.oval(part.capsule, [0, .271, .451], [.023, .009, .015], .83, .91, 9)
    g.oval(part.capsule, [0, .236, .48], [.015, .009, .008], .74, .82, 8)
    // A bridge of liquid food forms between the two pairs of mandibles.
    // Its base stays inside the mouth as the larva draws each drop in.
    g.loft(part.food, g.res(0, 9, 20), g.res(0, 7, 14), (t, a) => {
      const z = .457 + .104 * t, y = .253 + .026*smooth(.0,.63,t) - .009*t
      const r = .024 * max(.0001, sin(PI*t)) ** .513 * (1 + .195*sin(PI*t*3))
      return [r*cos(a), y + r*sin(a), z, .71 + .29*smooth(.15,.55,t)]
    })
  }
  for (const sign of [-1, 1]) {
    g.sweep(part.hook, [
      [sign * .035, .257, .437, .009, .59],
      [sign * .033, .262, .452, .018, .85],
      [sign * .031, .266, .462, .016, .89],
      [sign * .026, .268, .473, .012],
      [sign * .017, .271, .481, .007],
      [sign * .003, .273, .487, .0005],
    ], g.res(4, 6, 9), .81, .67)
    if (!g.detail) continue
    g.sweep(part.capsule, [
      [sign * .025, .221, .466, .0085, .61],
      [sign * .033, .225, .476, .008],
      [sign * .031, .234, .485, .005],
      [sign * .03, .235, .488, .0004],
    ], g.res(4, 5, 7), .65)
    // The pair of sensory papillae are much paler than the mouth hooks.
    g.oval(part.capsule, [sign * .046, .278, .422], [.009, .006, .01], .77, .71, 8)
    if (g.detail > 1) {
      g.oval(part.capsule, [sign * .046, .283, .422], [.004, .004, .005], .88, .91, 7)
      for (let i = 0; i < 4; i++) {
        g.hair([sign * (.011 + .0034*i), .275, .45],
          [sign * .002, .008 + .009*rand(), .013], .0009)
      }
      for (let i = 0; i < 8; i++) {
        const a = i * .208 + .18
        g.hair([.065*cos(a)*sign, .227 + sin(a)*.053, .409 + .019*rand()],
          [.023*cos(a)*sign, .024*sin(a), .011 + .015*rand()], .001)
      }
    }
    for (let i = 1; i <= 10; i++) {
      const t = (i + .4) / segments
      const a = .45 + .141 * sin(i * .49)
      const [x, y, z] = body(t, sign > 0 ? a : PI - a)
      const q = .0061 * (1 - .28 * t)
      g.oval(part.stigma, [x, y, z], [q * .62, q * 1.18, q * .83], .72, .62, g.res(4, 5, 8), 4)
      if (g.detail > 1) {
        g.oval(part.stigma, [x + q * .5 * sign, y + q * .29, z],
          [q * .3, q * .77, q * .43], .63, 1, 6, 3)
      }
    }
  }
  if (!g.detail) return
  const tufts = g.res(0, 3, 10)
  for (let segment = 0; segment < segments - 1; segment++) {
    for (let i = 0; i < tufts; i++) {
      const t = (segment + .29 + rand() * .45) / segments
      const a = ((i + rand()) / tufts - .19) * 1.52 * PI
      const [x, y, z] = body(t, a)
      const len = (.025 + .027 * rand()) * (1 - .21 * t)
      g.hair([x - .004 * cos(a), y - .004 * sin(a), z],
        [len * cos(a), len * sin(a), len * (-.68 + rand() * .59)],
        .00124, g.detail === 2 && rand() > .39)
    }
  }
}

export function specimen(form: number, detail: number, seed: number) {
  const g = new Anatomy(detail)
  const rand = random(seed ^ (0x4dc512f + form * 47523))
  if (form === 0) egg(g)
  else if (form === 1) larva(g, rand)
  else pupa(g, form === 3, rand)
  return g.finish()
}
