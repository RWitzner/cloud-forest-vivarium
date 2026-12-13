import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGFormat,
} from 'three'
import { clamp, mix, random, X, Z } from '../terrain'

export const perimeter = (X + Z) * 4
export const atlasHeight = 2.6

/** Seamless compacted-earth grain. The cell edges form depressions between
 * pieces of humus. Heights and gradients come from the same scalar field.
 */
export function loam(seed: number) {
  const rand = random(seed)
  const size = 512
  const hash = Float32Array.from({ length: 256 * 256 }, () => rand())
  function noise(x: number, y: number, mask = 255) {
    const i = Math.floor(x), j = Math.floor(y)
    const a = i & mask, b = (i + 1) & mask
    const l = (j & mask) << 8, h = ((j + 1) & mask) << 8
    let u = x - i, v = y - j
    u = u * u * (3 - 2 * u)
    v = v * v * (3 - 2 * v)
    return mix(mix(hash[l + a], hash[l + b], u), mix(hash[h + a], hash[h + b], u), v) - .5
  }

  let pigment = 0
  function aggregate(x: number, y: number, mask: number) {
    let a = 5, b = 5
    const i = Math.floor(x), j = Math.floor(y)
    for (let m = j - 1; m <= j + 1; m++) {
      for (let n = i - 1; n <= i + 1; n++) {
        const k = ((m & mask) << 8) | (n & mask)
        const dx = n - x + hash[k]
        const dy = m - y + hash[k + 137]
        const f = dx * dx + dy * dy
        if (f < a) {
          b = a
          a = f
          pigment = hash[k + 73]
        } else if (f < b) b = f
      }
    }
    return Math.sqrt(b) - Math.sqrt(a)
  }

  function texture() {
    const data = new Uint8Array(size * size * 4)
    const heights = new Float32Array(size * size)
    for (let y = 0, k = 0; y < size; y++) {
      for (let x = 0; x < size; x++, k++) {
        const cloud = noise(x / 32, y / 32, 15)
        const grit = noise(x / 4, y / 4, 127)
        const sand = noise(x / 2, y / 2, 255)
        const u = x + noise(9 + x / 16, y / 16, 31) * 7 + grit * 3.2
        const v = y + noise(x / 16, 7 + y / 16, 31) * 6 + sand * 2.6
        const p = aggregate(u / 16, v / 16, 31)
        const flake = pigment
        const q = aggregate(u / 4, v / 4, 127)
        const pore = Math.max(0, .21 - p) * (.8 + flake)
        const coarse = cloud * .2 + noise(u / 8, v / 8, 63) * .28 + (flake - .5) * .15
        const fine = (rand() - .5) * .195 + sand * .29 + grit * .24
        const h = .46 + coarse + fine + .17 * p + .19 * q - .79 * pore
        heights[k] = h
        data[k * 4 + 2] = clamp(h) * 255
        data[k * 4 + 3] = clamp(.24 + .42 * pigment + .3 * cloud + .31 * grit + .16 * flake) * 255
      }
    }
    for (let y = 0, k = 0; y < size; y++) {
      for (let x = 0; x < size; x++, k++) {
        const left = y * size + ((x - 1) & (size - 1))
        const right = y * size + ((x + 1) & (size - 1))
        const down = ((y - 1) & (size - 1)) * size + x
        const up = ((y + 1) & (size - 1)) * size + x
        data[k * 4] = clamp(.5 + (heights[left] - heights[right]) * .84) * 255
        data[k * 4 + 1] = clamp(.5 + (heights[down] - heights[up]) * .84) * 255
      }
    }
    const map = new DataTexture(data, size, size)
    map.name = 'Compacted loam and mineral flecks'
    map.wrapS = map.wrapT = RepeatWrapping
    map.minFilter = LinearMipmapLinearFilter
    map.magFilter = LinearFilter
    map.generateMipmaps = true
    map.needsUpdate = true
    return map
  }

  return { noise, texture }
}

/** A thin contact shadow behind roots and gravel. The atlas wraps once
 * around the inside perimeter and stays aligned with all four faces.
 */
export function contactSheet() {
  const w = 4096, h = 320
  const data = new Uint8Array(w * h * 2)
  for (let k = 0; k < data.length; k += 2) data[k] = 255
  function shadow(s: number, y: number, radius: number, strength: number) {
    const x0 = (s + .18 * radius) * w / perimeter
    const y0 = (y - .44 * radius) * h / atlasHeight
    const r = Math.max(1.05, 2.05 * radius * w / perimeter)
    const start = Math.max(0, Math.floor(y0 - r)), stop = Math.min(h, Math.ceil(y0 + r))
    for (let iy = start; iy < stop; iy++) {
      const dy = (iy + .5 - y0) / r
      for (let ix = Math.floor(x0 - r); ix < x0 + r; ix++) {
        const dx = (ix + .5 - x0) / r
        const q = Math.max(0, 1 - dx * dx - dy * dy)
        if (q > 0) data[(iy * w + (ix & (w - 1))) * 2] *= 1 - strength * q * q
      }
    }
  }
  // Fine capillaries are embedded in the soil itself. They occupy a
  // second channel so a rootlet can be sharply outlined in its own shade.
  function strand(s: number, y: number, tone: number) {
    const x0 = s * w / perimeter, y0 = y * h / atlasHeight
    for (let iy = Math.floor(y0) - 1; iy < y0 + 1; iy++) {
      if (iy < 0 || iy >= h) continue
      for (let ix = Math.floor(x0) - 1; ix < x0 + 1; ix++) {
        const k = (iy * w + (ix & (w - 1))) * 2
        const dx = ix + .5 - x0, dy = iy + .5 - y0
        const r = dx * dx + dy * dy
        const fiber = Math.max(0, 1 - r) * tone * 255
        if (fiber > data[k + 1]) data[k + 1] = fiber
        data[k] *= 1 - Math.max(0, 1 - r * .42) * .09
      }
    }
  }
  const map = new DataTexture(data, w, h, RGFormat)
  map.wrapS = RepeatWrapping
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.generateMipmaps = true
  map.name = 'Root and gravel contact shade'
  map.needsUpdate = true
  return { shadow, strand, map }
}
