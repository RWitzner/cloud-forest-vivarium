import * as T from 'three'
import { noise } from '../../world/craft'
import { clamp, mix, random, smooth } from '../../world/terrain'
import { chamberLight } from '../../world/strata/patina'

// One atlas row for each of the 14 dorsal shields plus the eyes and jointed limbs.
// The pigmented areas, hard edges and pinpricks share the same relief and gloss.
export const EYE = 14, LIMB = 15
export const atlasV = (plate: number, along: number) => (plate + .072 + .856 * along) / 16

export function lacquer(seed: number) {
  const width = 384, line = 64, height = line * 16
  const paint = new Uint8ClampedArray(width * height * 4)
  const relief = new Uint8ClampedArray(paint.length)
  const rng = random(seed ^ 0x946099)
  const offset = rng() * 200
  for (let y = 0; y < height; ++y) {
    const row = Math.floor(y / line), thorax = row > 0 && row < 8
    const v = clamp(((y % line + .5) / line - .072) / .856)
    const t = y * (row === 0 ? 2.4 : row <= 7 ? 1.24 : .74)
    for (let x = 0; x < width; ++x) {
      const i = 4 * (y * width + x)
      const u = (x + .5) / width, s = u * 2 - 1
      const fleck = noise(x * .15, t * .16 + offset)
      const grit = noise(x * .57 + offset, t * .56)
      const cloud = noise(x * .041, t * .047 + offset)
      const rough = noise(x * .018 + offset, t * .026)
      const salt = rng() - .5
      const pit = smooth(.79, .97, grit + salt * .14)
      const textureValue = 34 * (cloud - .5) + 22 * (fleck - .5) + 17 * (grit - .5) + salt * 12 - 25 * pit
      let r: number, g: number, b: number, gloss: number
      let level = 131 + 46 * (fleck - .5) + 57 * (grit - .5) + salt * 33 - 78 * pit
      if (row === EYE) {
        // Staggered lenses on the compound eye, rather than a painted pupil.
        const cell = u * 14 + (Math.floor(v * 7) % 2) * .5
        const dx = cell - Math.floor(cell) - .5
        const dy = (v * 7) % 1 - .5
        const lens = smooth(.55, 0, Math.sqrt(dx * dx + dy * dy))
        r = 20 - lens * 13; g = 19 - lens * 11; b = 18 - lens * 8
        gloss = 47 - lens * 22; level = 96 + lens * 84
      } else if (row === LIMB) {
        const joint = smooth(.07, .27, v) * smooth(.93, .77, v)
        const tint = .54 + .46 * joint
        r = 182 * tint + textureValue; g = 138 * tint + textureValue; b = 99 * tint + textureValue
        gloss = 107 + 31 * (grit - .5)
      } else {
        const a = Math.abs(s + (cloud - .5) * .041 + (fleck - .5) * .034 + (grit - .5) * .009)
        const bumpyV = v + (fleck - .5) * .22 + (cloud - .5) * .28 + (grit - .5) * .07
        const spot = (h: number, k: number, w: number, l: number) => {
          const ax = (a - h) / w, ay = (bumpyV - k) / l
          return smooth(1.38, .56, ax * ax + ay * ay)
        }
        // Each tergite carries its own broken trio of lichen-yellow dorsal maculae.
        const stripe = .384 + .029 * Math.cos(row * .74) + .008 * Math.cos(row * 2.71)
        const dorsal = spot(.014, .46, .06, .20)
        const flank = spot(stripe, .46 + .036 * Math.sin(row * 1.77), .072, .243)
        const hip = spot(.792, .322, .094, .26)
        const edges = smooth(.873, 1, a) * (.28 + rough * .69)
        const embers = thorax
          ? Math.max(dorsal, flank, hip * .85)
          : row === 0 ? Math.max(spot(.302, .44, .054, .131), spot(.735, .37, .1, .18))
            : Math.max(dorsal * .6, flank * .7, hip * .44)
        const patina = smooth(.68, .99, rough * .34 + cloud * .31 + fleck * .29 + grit * .28)
        const mottling = Math.max(embers, edges, patina * .71)
        const seam = smooth(.13, .02, v + (grit - .5) * .026)
        const exposed = mix(1, .39, smooth(.56, .86, v)) * (.89 + .21 * rough)
        const gold = clamp(.31 + .76 * cloud + .31 * grit - .33 * a)
        r = mix(58 + rough * 24, 176 + 70 * gold, mottling) + (textureValue + 41 * seam)
        g = mix(69 + rough * 20, 84 + 108 * gold, mottling) + (textureValue + 37 * seam)
        b = mix(81 + rough * 16, 36 + 45 * gold, mottling) + (textureValue + 22 * seam)
        r *= exposed; g *= exposed; b *= exposed
        gloss = 87 + rough * 17 + 27 * (grit - .5) + 11 * mottling
        level += 28 * seam + 25 * (rough - .5)
      }
      paint[i] = r; paint[i+1] = g; paint[i+2] = b; paint[i+3] = 255
      relief[i] = level; relief[i+1] = gloss; relief[i+2] = 0; relief[i+3] = 255
    }
  }
  function atlas(pixels: Uint8ClampedArray, srgb: boolean) {
    const t = new T.DataTexture(new Uint8Array(pixels.buffer), width, height)
    if (srgb) t.colorSpace = T.SRGBColorSpace
    t.generateMipmaps = true
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const detail = atlas(relief, false)
  const material = new T.MeshStandardMaterial({
    map: atlas(paint, true), bumpMap: detail, bumpScale: .52, roughnessMap: detail, roughness: 1,
    metalness: .035, vertexColors: true,
  })
  material.onBeforeCompile = shader => {
    // Inside the cutaway the ceiling occludes the daylight, while the same
    // four warm observation lights reach both the soil and its inhabitants.
    shader.vertexShader = 'varying vec3 podPosition; varying float freshShell;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `#include <project_vertex>
        podPosition = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
        freshShell = uv.y < .875 ? 1.-smoothstep(.069,.154,length(instanceMatrix[0].xyz)) : 0.;`,
    )
    shader.fragmentShader = 'varying vec3 podPosition; varying float freshShell;\n' + chamberLight + shader.fragmentShader.replace(
      '#include <map_fragment>', `
        #include <map_fragment>
        // Juveniles have translucent cream plates. The dark lateral eyes
        // are already present when they leave the pouch.
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.239,.20,.153)+.34*diffuseColor.rgb,.89*freshShell);
      `,
    ).replace(
      '#include <opaque_fragment>', `
        if (podPosition.y < 1.12 && podPosition.z > 2.2 && podPosition.x < 1.55) {
          vec3 N = inverseTransformDirection(normal, viewMatrix);
          float flux = chamberLight(podPosition, N);
          vec3 light = vec3(1., .637, .276) * (.16 + 1.87 * flux / (flux + 1.92));
          outgoingLight = outgoingLight * vec3(.53, .42, .34) + diffuseColor.rgb * light;
        }
        #include <opaque_fragment>`,
    )
  }
  return material
}
