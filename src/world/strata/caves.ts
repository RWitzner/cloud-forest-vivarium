import { CatmullRomCurve3, Vector3 } from 'three'
import { clamp, mix, smooth } from '../terrain'

type Section = [number, number, number]

/** Sections through the network where it touches the viewing glass.
 * The third coordinate is the local radius, not a second height.
 */
const sections: Section[][] = [
  [
    [-5.59, .93, .013], [-5.46, .855, .088], [-5.25, .825, .113],
    [-4.94, .827, .119], [-4.71, .736, .114], [-4.44, .633, .156],
    [-4.21, .586, .222], [-3.982, .624, .252], [-3.79, .585, .192],
    [-3.53, .525, .129], [-3.24, .446, .108], [-2.96, .443, .104],
    [-2.73, .564, .093], [-2.565, .663, .037], [-2.48, .68, .01],
  ],
  [
    [-3.423, .51, .084], [-3.29, .617, .089], [-3.28, .789, .073],
    [-3.21, .919, .076], [-3.047, .983, .064], [-2.981, 1.089, .041],
    [-2.966, 1.221, .01],
  ],
  [
    [-1.646, .398, .014], [-1.498, .469, .077], [-1.319, .517, .113],
    [-1.154, .572, .119], [-.962, .618, .108], [-.739, .644, .139],
    [-.527, .734, .191], [-.32, .705, .171], [-.115, .737, .103],
    [.124, .822, .113], [.252, .881, .117], [.415, .9, .107],
    [.644, .849, .126], [.806, .827, .143], [.958, .888, .108],
    [1.01, .98, .037], [1.074, 1.04, .01],
  ],
  [
    [1.01, .882, .054], [1.097, .765, .071], [1.059, .61, .095],
    [.901, .483, .067], [.68, .47, .061], [.482, .368, .014],
  ],
]

export function caveProfile() {
  // Spatial lookup keeps the cost local even in the finer front mesh.
  const bins: Vector3[][] = Array.from({ length: 128 }, () => [])
  const bin = (x: number) => Math.floor((x + 6) * 10)
  const paths = sections.map(rows => {
    const curve = new CatmullRomCurve3(rows.map(([x, y, r]) => new Vector3(x, y, r)))
    const points = curve.getSpacedPoints(Math.ceil(curve.getLength() / .013))
    for (const p of points) {
      for (let i = bin(p.x - p.z - .09); i <= bin(p.x + p.z + .09); i++) {
        bins[i].push(p)
      }
    }
    return points
  })

  function depth(x: number, y: number, grit: number) {
    if (x > 1.35 || y > 1.36) return 0
    const px = x + .008 * Math.cos(30 * y + x * 5.2)
    const py = y + .006 * Math.sin(17 * x + y * 1.1) + .006 * Math.cos(27 * y - 10 * x)
    const roof = .945 + .083 * Math.sin(13 * px + 1.08) + .057 * Math.sin(23 * px - 7 * py)
    let cut = 0
    for (const p of bins[bin(x)]) {
      const dx = (px - p.x) * .85
      const dy = (py - p.y) * (y < p.y ? 1.07 : roof)
      const r = p.z + .0035 * grit
      const side = r - Math.sqrt(dx * dx + dy * dy)
      if (side > -.048) {
        // A rounded lip instead of a vertical step at the edge of a cell.
        // Radii overlap, so the narrow runs blend into the chambers.
        const ramp = smooth(-.043, .048, side)
        const vault = .67 + .33 * smooth(-.03, r, side)
        const d = (.183 + r * .98) * vault * ramp * smooth(.006, .085, r)
        if (d > cut) cut = d
      }
    }
    return cut
  }

  /** Intersect the actual relief with vertical slices inside each tunnel.
   * Cache a narrow, two-dimensional strip for the feet and contact shadows.
   */
  function walks(surface: (x: number, y: number) => number, glassZ: number) {
    const routes: Section[][] = []
    const minDepth = .05, depthStep = .0125, width = 17
    const runs: { x: number, y: Float32Array }[][] = []
    for (const i of [0, 2]) {
      const line: Section[] = []
      const strip = []
      const xmin = i === 0 ? -5.23 : -1.31
      const xmax = i === 0 ? -2.96 : .706
      for (const p of paths[i]) {
        if (p.x < xmin - .13 || p.x > xmax + .13) continue
        function floor(inside: number) {
          let y = p.y
          while (y > .15 && surface(p.x, y) < -inside) y -= .012
          let r = .006
          for (let k = 0; k < 7; k++) {
            if (surface(p.x, y + r) > -inside) y += r
            r *= .5
          }
          return y + .0014
        }
        strip.push({ x: p.x, y: Float32Array.from({ length: width }, (_, j) => floor(minDepth + j * depthStep)) })
        if (p.x < xmin || p.x > xmax) continue
        const inside = .128 + .015 * Math.sin(p.x * 6.46) + .024 * clamp((p.z - .1) / .16)
        line.push([p.x, floor(inside), glassZ - inside])
      }
      runs.push(strip)
      routes.push(line)
    }
    function ground(x: number, z: number) {
      const run = runs[x < -2 ? 0 : 1]
      let a = 0, b = run.length - 1
      while (b - a > 1) {
        const i = (a + b) >> 1
        if (run[i].x <= x) a = i
        else b = i
      }
      const u = clamp((x - run[a].x) / (run[b].x - run[a].x))
      const v = clamp((glassZ - z - minDepth) / depthStep, 0, width - 1.00001)
      const j = Math.floor(v)
      return mix(
        mix(run[a].y[j], run[a].y[j + 1], v - j),
        mix(run[b].y[j], run[b].y[j + 1], v - j), u)
    }
    return { routes, ground }
  }

  return { depth, walks }
}
