import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, Vector3 } from 'three'
import { clamp, mix, random, smooth, Z } from '../terrain'

export const bedX = -5.68
export const bedWidth = 7.04
export const bedDepth = .495
export const scars = 8

/** The white fans spread along the damp floor, under the animals' feet.
 * One strand can bifurcate several times before it runs out of energy.
 */
export function hyphae(seed: number, routes: [number, number, number][][]) {
  const rand = random(seed ^ 0x518f8)
  const width = 3072, height = 216
  const cells = new Uint8Array(width * height)
  const write = (x: number, y: number, v: number) => {
    const k = y * width + x
    cells[k] = Math.min(255, cells[k] + v)
  }
  function grow(x: number, y: number, angle: number, len: number, vigor: number) {
    let curve = 0
    for (let i = 0; i < len; i++) {
      const px = Math.floor(x), py = Math.floor(y)
      if (px < 1 || py < 1 || px >= width - 2 || py >= height - 2) break
      const u = x - px, v = y - py
      const density = vigor * (1 - i / len) ** .42 * (203 + 107 * rand())
      write(px, py, (1 - u) * (1 - v) * density)
      write(px + 1, py, u * (1 - v) * density)
      write(px, py + 1, (1 - u) * v * density)
      write(px + 1, py + 1, u * v * density)
      angle += curve
      curve = .58 * curve + (rand() - .5) * .34
      x += Math.cos(angle) * .88
      y += Math.sin(angle) * .88
      if (vigor > .28 && rand() < .091) {
        const branch = angle + (rand() < .5 ? 1 : -1) * (.28 + .63 * rand())
        grow(x, y, branch, (len - i) * (.37 + .31 * rand()), vigor * .67)
      }
    }
  }
  for (const route of routes) {
    for (let i = 0; i < 114; i++) {
      const p = route[Math.floor(rand() * route.length)]
      const x = (p[0] - bedX + (rand() - .5) * .31) * width / bedWidth
      const y = (Z - p[2] + (rand() - .25) * .175) * height / bedDepth
      const size = .15 + rand() ** 2 * .85
      const heading = rand() * Math.PI * 2
      for (let j = 0; j < 3 + size * 9; j++) {
        const length = (23 + 43 * rand()) * size
        grow(x, y, heading + (rand() - .5) * 3.9, length, .32 + .44 * size)
      }
    }
  }
  const map = new DataTexture(cells, width, height, RedFormat)
  map.name = 'Fungal hyphae on the burrow floors'
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true

  // Sample an area the size of the mouth and palps, not a single texel.
  // Average the same white filaments visible through the glass.
  const cols = width >> 3, rows = height >> 3
  const food = new Float32Array(cols * rows)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) food[(y >> 3) * cols + (x >> 3)] += cells[y * width + x] / 64
  }
  const bites = Array.from({ length: scars }, () => new Vector3())
  function mycelium(x: number, z: number) {
    const u = (x - bedX) / bedWidth * cols - .5
    const v = (Z - z) / bedDepth * rows - .5
    if (u < 1 || v < 1 || u >= cols - 2 || v >= rows - 2) return 0
    const i = Math.floor(u), j = Math.floor(v)
    let web = 0
    for (let iy = -1; iy <= 1; iy++) for (let ix = -1; ix <= 1; ix++) {
      const k = (j + iy) * cols + i + ix
      web += mix(mix(food[k], food[k + 1], u - i), mix(food[k + cols], food[k + cols + 1], u - i), v - j)
    }
    let cropped = 0
    for (const p of bites) {
      const distance2 = (p.x - x) ** 2 + (p.y - z) ** 2
      cropped = Math.max(cropped, p.z * (1 - smooth(.0008, .009, distance2)))
    }
    return (1 - Math.exp(-web * .005)) * (1 - smooth(.018, .86, cropped))
  }

  // Individual feeding patches fade as the mycelium recolonises bare soil.
  let previous: number | undefined
  function graze(x: number, z: number, dt: number) {
    let patch = bites[0]
    for (const p of bites) {
      if ((x - p.x) ** 2 + (z - p.y) ** 2 < .0016) {
        patch = p
        break
      }
      if (p.z < patch.z) patch = p
    }
    const age = Math.abs(x - patch.x) + Math.abs(z - patch.y) < .06 ? patch.z : 0
    patch.set(x, z, clamp(age + .49 * dt))
  }
  function update(time: number, rain: number) {
    const elapsed = previous === undefined ? 0 : time < previous ? Infinity : time - previous
    const growth = elapsed * (.014 + rain * .016)
    for (const p of bites) p.z = Math.max(0, p.z - growth)
    previous = time
  }
  return { map, bites, graze, update, mycelium }
}
