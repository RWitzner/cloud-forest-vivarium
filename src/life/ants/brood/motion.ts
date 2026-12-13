import { Vector3, Vector4 } from 'three'
import { smooth } from '../../../world/terrain'
import type { BroodPose } from '../types'

const { sin, cos, floor, imul } = Math
const phase = (p: number, step: number) => {
  let n = imul(p + 1, 0x7f4a7c15) ^ imul(step + 3, 0x5bd1e995)
  n = imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) * 2.3283064365386963e-10
}

export function depth(p: BroodPose) {
  return p.stage === 'egg' ? .229 : p.stage === 'larva' ? .182 : p.soldier ? .152 : .138
}

/** Each attempt to solicit food has its own onset, intensity, and reach.
 * Contact holds the mouth up, with shorter movements against the nurse.
 * The rig and its feeding partner evaluate this same function on the sim clock. */
export function action(p: BroodPose, time: number, out: Vector4) {
  const personal = phase(p.index, -1), t = time + personal * 19
  const clock = t * (.426 + .211 * personal)
  const k = floor(clock), age = clock - k
  const q = phase(p.index, k), lag = .042 + q * .265
  const attempt = smooth(lag, lag + .146, age) *
    (1 - smooth(lag + .22, lag + .39 + .23 * personal, age))
  if (p.stage === 'egg') {
    const kick = smooth(.79, .988, p.phase) * attempt * sin(age * 21)
    out.set(kick, 0, 0, 0)
  } else if (p.stage === 'pupa') {
    const twitch = attempt * smooth(.77, .98, p.phase) * (1 - .73 * p.lifted)
    out.set(twitch * sin(age * 24), twitch * sin(age * 43), p.care, 0)
  } else {
    const hungry = smooth(.07, .85, p.hunger)
    const seeking = (.19 + .81 * hungry) * attempt * (1 - p.care)
    const active = (1 - smooth(.86, .996, p.phase)) * (1 - .74 * p.lifted)
    const stir = sin(t * 3.63 + 1.77 * sin(t * 1.86))
    const lean = phase(p.index, k + 17) - .5
    const lift = (.297 * seeking + .113 * p.care + .027 * stir) * active
    const turn = (.387 * lean * seeking + .061 * sin(t * 2.29) * (1 - p.care)) * active
    // Phase of a wave travelling from mouth to midgut, in radians.
    const swallow = (t*(8.261 + 1.77*personal) + 1.03*cos(t*3.19 + personal*31)) % (2*Math.PI)
    out.set(lift, turn, active * (stir * .24 + seeking), swallow)
  }
  return out
}

const bend = new Vector4()
export function broodMouth(p: BroodPose, time: number, out = new Vector3()) {
  if (p.stage === 'egg') out.set(0, .246, .478)
  else if (p.stage === 'pupa') out.set(0, p.soldier ? .211 : .186, .485)
  else {
    const { x, y } = action(p, time, bend)
    const z = .36 * cos(x) - .111 * sin(x)
    out.set(z * sin(y), .162 + .111 * cos(x) + .36 * sin(x), .127 + z * cos(y))
  }
  out.y -= depth(p) * p.lifted
  return out.multiplyScalar(p.size).applyQuaternion(p.rotation).add(p.position)
}
