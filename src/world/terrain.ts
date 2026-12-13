/** The inner face of the glass is 12 × 6.5 × 5.8. The viewing window faces +Z. */
export const X = 5.965, Z = 2.865, WATER = 1.16, CEILING = 6.5

export function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => {
  const x = clamp((v - a) / (b - a))
  return x*x*(3-2*x)
}

const { sin, cos, exp, sqrt } = Math
const bell = (x: number, z: number) => exp(-x*x-z*z)

/** Approximate signed distance to the waterline in the xz plane. */
export function poolEdge(x: number, z: number): number {
  const u = (x - 3.06 - .28*sin(2.07*z + .98) - .13*z) * .922
  const v = (z - 1.05) * .777
  return sqrt(u*u+v*v) - 1.826
    + .076*sin(3.13*x + z*2.4) + .038*cos(7.43*z + x*6.28)
    + .027*sin(13.13*x - z*3.4) + .012*cos(24.8*z + x*12.7)
}

/** The same continuous ground is sampled by the mesh, leaf litter, legs and eyes. */
export function floorY(x: number, z: number): number {
  const d = poolEdge(x, z)
  const hummocks = .068*sin(x*2.16 + z*1.35) + .048*cos(z*4.06 - x*1.28)
    + .018*sin(8.13*x+z*2.8) * sin(7.97*z-x)
    + .009*cos(x*15.3-z*18.6) + .004*sin(39*x+z*19)
  if (d < 0) return WATER + (.55 - hummocks) * (exp(1.71*d)-1)
  const back = smooth(.92, -2.95, z)
  const upland = .286 + .49*back
    + .53*bell((x+4.62)/1.92,(z+.94)/1.98)
    + .42*bell((x+2.35)/1.22,(z-1.42)/.92)
    + .18*bell((x-.13)/.85,(z-.28)/1.34)
    + .47*bell((x-5.62)/.79,(z+.33)/1.91)
    + .089*sin(x*3.28+z*.91)*back + hummocks
  return WATER + (1 - exp(-d*2.72)) * Math.max(.15,upland)
}
