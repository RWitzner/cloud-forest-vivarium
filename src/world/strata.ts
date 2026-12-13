import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3, type PerspectiveCamera } from 'three'
import { clamp, floorY, mix, random, smooth, X, Z } from './terrain'
import { caveProfile } from './strata/caves'
import { pockets } from './strata/pellets'
import { Nest, excavate, inset, reach, notch, frontSegments } from './strata/nest'
import { buttresses } from './roots'
import { contactSheet, loam } from './strata/grain'
import { hyphae } from './strata/hyphae'
import { localShadows } from './strata/shadows'
import { patina } from './strata/patina'

/** A continuous soil section under the ground mesh. The earth, stones and
 * roots share one indexed draw. Chambers are carved into the actual surface.
 */
export function createStrata(seed: number) {
  const rand = random(seed ^ 0x370cbd)
  const { noise, texture } = loam(seed ^ 0xa2e1)
  const { map, shadow, strand } = contactSheet()
  const caves = caveProfile()
  const nest = new Nest()
  const root = new Group()
  root.name = 'Soil profile'
  const positions: number[] = [], sections: number[] = [], profiles: number[] = [], indices: number[] = []
  let walks!: ReturnType<typeof caves.walks>
  let profile!: Float32Array, back = Z, face = Z

  function wall(tx: number, tz: number, offset: number, nx: number, ny: number) {
    // Local x runs around the perimeter, d points out towards the glass.
    const front = tx === 1
    const hw = tx ? X : Z
    const hd = tx ? Z : X
    const step = 2 * hw / nx
    const stride = nx + 1
    const relief = new Float32Array(stride * (ny + 1))
    const heights = new Float32Array(stride)
    if (front) profile = heights
    const sill = .021
    offset += hw
    for (let i = 0; i <= nx; i++) {
      const x = step * i - hw
      heights[i] = floorY(tx * x - tz * hd, tz * x + tx * hd)
    }
    function top(x: number) {
      const a = clamp((x + hw) / step, 0, nx - 1e-5)
      const i = Math.floor(a)
      return mix(heights[i], heights[i + 1], a - i)
    }
    function vertex(x: number, y: number, d: number, kind = 0, tint = 0, grain = 0) {
      const topY = top(x)
      const wx = tx * x - tz * (hd + d), wz = tz * x + tx * (hd + d)
      if (kind && y > topY - .24) y = Math.min(y, floorY(wx, wz) - .009)
      positions.push(wx, y, wz)
      sections.push(offset + x, topY, -d)
      profiles.push(kind, tint, grain)
      return positions.length / 3 - 1
    }

    for (let j = 0; j <= ny + 1; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = step * i - hw
        const y = j <= ny ? mix(sill, heights[i], j / ny) : heights[i] - .049
        const s = x + offset
        const grit = noise(s * 14, y * 18) * 1.33 + rand() * .54 - .27
        const cut = front ? caves.depth(x, y, grit) : 0
        const lump = noise(s * 3, y * 3) * .026 + noise(s * 7.5, y * 9.5) * .02
        const roll = smooth(0, .064, hw - Math.abs(x)) * smooth(0, .054, heights[i] - y)
        const detail = 1 - .71 * smooth(.025, .097, cut) * smooth(.26, .176, cut)
        const d = j > ny ? -.044 : roll * Math.min(.025, (grit * .027 + lump) * detail - .012 - cut)
        if (j <= ny) relief[j * stride + i] = d
        if (front) {
          back = Math.min(back, Z + d)
          face = Math.max(face, Z + d)
        }
        const n = vertex(x, y, d)
        if (i > 0 && j > 0 && !(front && (j>ny || i>inset.a && i<=inset.b))) {
          indices.push(n - stride - 1, n - stride, n, n - stride - 1, n, n - 1)
        }
      }
    }

    // Match the triangles above, including the unequal column heights.
    function surface(x: number, y: number) {
      const s = clamp((x + hw) / step, 0, nx - 1e-6)
      const i = Math.floor(s), u = s - i
      const l = heights[i] - sill, r = heights[i + 1] - sill
      const h = clamp((y - sill) / mix(l, r, u), 0, .99999) * ny
      const j = Math.floor(h), k = j * stride + i
      let f = h - j
      if (f < u) {
        f *= mix(l, r, u) / r
        return (1 - u) * relief[k] + (u - f) * relief[k + 1] + f * relief[k + 1 + stride]
      }
      f = u + (f - u) * mix(l, r, u) / l
      return (1 - f) * relief[k] + (f - u) * relief[k + stride] + u * relief[k + 1 + stride]
    }
    if (front) {
      walks = caves.walks(surface, Z)
      excavate(nest,step,ny,noise,surface,top,vertex,indices)
      pockets(nest,seed,vertex,indices,shadow)
    }

    /** Partly buried gravel near the base, fragments of wood above it.
     * Each nodule has its own irregular outline, tilt and eroded crown.
     */
    function fragment(x: number, y: number, r: number, bark: boolean, inside = false) {
      const d = surface(x, y)
      if (front && x>-3 && x< -1.32 && (reach(x,y)>-r-.054 || (notch(x)>0&&y>1.3)))return
      if ((!inside && d < -.042) || Math.abs(x) + r > hw || y < r + .089 || y + r > top(x)) return
      if (inside && (d > -.024 || (d > -.22 && d < -.065))) return
      const angle = bark ? (rand() - .5) * 1.42 : rand() * Math.PI
      const c = Math.cos(angle), s = Math.sin(angle)
      const span = r * (bark ? .085 + .31 * rand() : .44 + .48 * rand())
      const base = bark ? 4 : r < .026 ? 5 : 6
      const polished = front && !bark && r > .027
      const sides = polished ? 9 : base
      const rings = polished && r > .046 ? 3 : 2
      const tint = rand(), variation = rand()
      const dome = Math.min(r * (.37 + .64 * rand()), .027 - d)
      const kind = bark ? 3 : 2
      const sx = inside ? (surface(x + .008, y) - surface(x - .008, y)) / .016 : 0
      const sy = inside ? (surface(x, y + .008) - surface(x, y - .008)) / .016 : 0
      const norm = new Vector3(-sx, -sy, 1).normalize()
      const across = new Vector3(1, 0, sx).normalize()
      const up = new Vector3().crossVectors(norm, across)
      function chip(u: number, v: number, z: number) {
        return vertex(x + across.x * u + up.x * v + norm.x * z, y + up.y * v + norm.y * z,
          d + across.z * u + up.z * v + norm.z * z, kind, tint, variation)
      }
      const pole = chip(r * .27 * (rand() - .5), 0, dome)
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < sides; i++) {
          // Add a rounded shoulder to the larger pebbles, using the
          // existing grain so it stays aligned with all the finer grit.
          const extra = i >= base || j > 1
          const phase = (i + .27 * j) * Math.PI * 2 / sides +
            (extra ? noise(i, x + y) : rand() - .5) * (polished ? .23 : .32)
          const erosion = (extra ? noise(x * 13 + i, y * 18 + j) : rand() - .5)
          const a = (j ? 1 : .59) * (1 + (polished ? .26 : .4) * erosion)
          const u = Math.cos(phase) * a * r, v = Math.sin(phase) * a * span
          const shoulder = j === 1 && rings === 3
          const grain = j ? 0 : (extra ? noise(y * 3, i) : rand() - .5)
          const z = shoulder ? dome * (.02 + .21 * erosion)
            : j ? -r * .89 : dome * (.72 + .26 * grain)
          const n = chip(c * u - s * v, c * v + s * u, z)
          const b = i === sides - 1 ? n - sides + 1 : n + 1
          if (!j) indices.push(pole, n, b)
          else indices.push(n - sides, n, b, n - sides, b, b - sides)
        }
      }
      shadow(x + offset, y, .49 * (span + r), inside ? .64 : .8)
    }

    for (let i = 0, n = hw * (front ? 232 : 54); i < n; i++) {
      const x = (rand() * 2 - 1) * hw
      const bed = .34 + .14 * noise(x * 1.45, offset)
      const y = rand() < .61 ? sill + rand() * bed : rand() * top(x)
      const bark = y > bed && rand() < .52
      const radius = .008 + rand() ** 2.45 * (bark ? .074 : y < bed ? .066 : .035)
      fragment(x, y, radius, bark)
    }
    if (front) {
      for (let i = 0; i < 3730; i++) {
        const x = -5.57 + rand() * 6.72
        const y = .2 + rand() * .94
        fragment(x, y, .006 + .034 * rand() ** 2.4, rand() < .53, true)
      }
    }

    const fibers = random(seed ^ Math.round(offset * 8192))
    function thread(s: number, y: number, angle: number, n: number, tone: number, fork: number) {
      let bend = 0
      for (let i = 0; i < n; i++) {
        if (y < .054 || Math.abs(s) > hw || y > top(s)) break
        strand(offset + s, y, tone * (1 - i / n) ** .54)
        if (fork && fibers() < .067) {
          thread(s, y, angle + (fibers() - .5) * 2.27, n * (.18 + .4 * fibers()), tone * .71, fork - 1)
        }
        bend = bend * .68 + (fibers() - .5) * .23
        angle = angle * .983 + bend
        s += Math.sin(angle) * .006
        y -= Math.cos(angle) * .006
      }
    }
    for (let i = 0; i < hw * 37; i++) {
      const s = (fibers() * 2 - 1) * hw
      const y = top(s) * (.25 + .75 * fibers())
      thread(s, y, (fibers() - .5) * 3.18, 19 + 92 * fibers(), .21 + .69 * fibers(), 2)
    }

    /** Junctions split off from points on a tapered wandering root. The
     * parent and child share a centre so no branch dangles in empty space.
     */
    function radicle(x: number, y: number, direction: number, r: number,
                      length: number, depth: number, startD: number, tint: number) {
      const count = Math.ceil(length / (r > .012 ? .037 : .028))
      const sides = r > .023 ? 7 : r > .011 ? 5 : r > .005 ? 4 : 3
      const ds = length / count
      const branchHue = clamp(tint + (rand() - .45) * .17)
      const spin = rand() * 6.28
      let drift = 0
      let oldRing = 0
      let nextFork = .11 + .16 * rand()
      let side = rand() < .5 ? 1 : -1
      let d = startD
      for (let j = 0; j <= count; j++) {
        const t = j / count
        const grow = (1 - .98 * t) ** .76
        const radius = r * grow * (.89 + .17 * rand() + .09 * Math.cos(t * 18 + spin))
        const dx = Math.sin(direction), dy = -Math.cos(direction)
        const local = surface(x, y)
        const cliff=front&&x>-3&&x< -1.32?reach(x,y):-1
        if(cliff>-.031)break
        const terminal = j === count || Math.abs(x) + r + ds > hw
          || y < sill + ds + r || (j > 0 && y > top(x) - radius)
        if (j > 0) {
          const bed = local < -.065 ? -.036 : local
          d = mix(d, bed + radius * .14 + Math.sin(spin + t * 11) * .008, .29)
        }
        if (terminal && j < count) d -= radius * 2.6
        d = Math.min(d, .029 - radius) - radius * 2.45 * smooth(-.16,-.041,cliff)
        const ring = positions.length / 3
        for (let i = 0; i < sides; i++) {
          const phase = (i / sides + .044 * t) * 2 * Math.PI
          const u = Math.cos(phase) * radius
          const z = Math.sin(phase) * radius
          const n = vertex(x - dy * u, y + dx * u, d + z, 1, branchHue, i / sides)
          if (j) {
            const b = i === sides - 1 ? 0 : i + 1
            indices.push(oldRing + i, oldRing + b, n, oldRing + b, ring + b, n)
          }
        }
        oldRing = ring
        if (local > -.08 && fibers() < .26) {
          thread(x, y, direction + (fibers() - .5) * 2.55, 14 + 63 * fibers(), .62 + fibers() * .3, 1)
        }
        if (d - local < r * 2 + .02) {
          shadow(x + offset, y, radius, .54)
          if (j > 0) shadow(x + offset - dx * ds * .5, y - dy * ds * .5, radius, .47)
        }
        if (terminal) break
        if (depth && t >= nextFork && radius > .005 && local > -.055) {
          side *= rand() < .7 ? -1 : 1
          radicle(x, y, direction + side * (.48 + rand() * .89),
            radius * (.38 + .29 * rand()), length * (.21 + rand() * .37),
            depth - 1, d, branchHue + .13)
          nextFork += .13 + .18 * rand()
        }
        drift = .68 * drift + (rand() - .5) * (r > .014 ? .29 : .45)
        direction = direction * .965 + drift + .043 * Math.sin(spin + t * 12)
        x += Math.sin(direction) * ds
        y -= Math.cos(direction) * ds
      }
    }

    for(const root of buttresses)if(root.tx===tx && root.tz===tz){
      radicle(root.at,root.y,root.bearing,root.r,root.length,2,-.048,.43)
    }
    const roots = Math.round(hw * (front ? 6.75 : 3.49))
    for (let i = 0; i < roots; i++) {
      const x = (((i * .618 + .081 + .065 * rand()) % 1) * 2 - 1) * (hw - .1)
      if (tx && top(x) < 1.12) continue
      const large = i < roots * .26
      const r = large ? .018 + rand() * .021 : .004 + rand() * .014
      const reach = large ? .84 + .68 * rand() : .26 + .74 * rand()
      const y = top(x) - r - rand() ** 2 * .29
      radicle(x, y, (rand() - .5) * 1.98, r, reach, large && front ? 2 : 1,
        -.052 - 1.5 * r, .13 + rand() * (large ? .39 : .84))
    }
  }

  wall(1, 0, 0, frontSegments, 56)
  wall(0, -1, 2 * X, 126, 35)
  wall(-1, 0, 2 * (X + Z), 264, 35)
  wall(0, 1, 4 * X + 2 * Z, 126, 35)

  // Inside a burrow the entire forest can be behind opaque soil. Intersect
  // the four corner rays with the full depth range of the carved face. Only
  // omit the landscape if this footprint fits below every intervening crest.
  const ray = new Vector3()
  function occludes(camera: PerspectiveCamera) {
    const eye = camera.position
    if (eye.z < face + .12 || eye.y < .04 || eye.y > 2.4) return false
    let west = X, east = -X, top = 0
    for (let i = 0; i < 4; i++) {
      ray.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, .5).unproject(camera).sub(eye)
      if (ray.z >= 0) return false
      const t = (back - eye.z) / ray.z, s = (face - eye.z) / ray.z
      west = Math.min(west, eye.x + t * ray.x, eye.x + s * ray.x)
      east = Math.max(east, eye.x + t * ray.x, eye.x + s * ray.x)
      top = Math.max(top, eye.y + t * ray.y, eye.y + s * ray.y)
    }
    if (west < -X + .04 || east > 1.04) return false
    const scale = (profile.length - 1) / (X * 2)
    const end = Math.ceil((east + X) * scale)
    for (let i = Math.floor((west + X) * scale); i <= end; i++) {
      if (top + .037 > profile[i]) return false
    }
    return true
  }

  const geom = new BufferGeometry()
  geom.setIndex(indices)
  geom.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geom.setAttribute('section', new Float32BufferAttribute(sections, 3))
  geom.setAttribute('profile', new Float32BufferAttribute(profiles, 3))
  geom.computeVertexNormals()
  const fungi = hyphae(seed, walks.routes)
  const shadows=localShadows()
  const material = patina(texture(), map, fungi, shadows.map)
  const mesh = new Mesh(geom, material)
  mesh.name = 'Loam, drainage aggregate, roots and tunnels'
  root.add(mesh)
  function update(time: number, day: number, rain: number) {
    material.uniforms.day.value = day
    material.uniforms.rain.value = rain
    fungi.update(time, rain)
  }
  return {
    root, nest, shadows, occludes, clay:material.uniforms, burrows: walks.routes, burrowFloor: walks.ground,
    graze: fungi.graze, mycelium: fungi.mycelium, update,
  }
}
