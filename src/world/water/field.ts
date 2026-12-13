import * as THREE from 'three'
import { clamp, mix, random, WATER } from '../terrain'

export const FACE = 2.885

// One periodic field supplies long undulations, branching veins, fine grit and
// an independent low frequency channel. Its mip chain matters at exhibit scale.
function makeField(seed: number) {
  const rand = random(seed)
  const n = 384
  const pixels = new Uint8Array(n * n * 4)
  const ease = (x: number) => x*x*(3-2*x)
  function lattice(period: number) {
    const row = period + 1
    const values = new Float32Array(row * row)
    for (let j = 0; j < period; j++) {
      for (let i = 0; i < period; i++) values[j*row+i] = rand()
      values[j*row+period] = values[j*row]
    }
    values.set(values.subarray(0, row), period*row)
    return (u: number, v: number) => {
      const px = (u - Math.floor(u)) * period, x = Math.floor(px)
      const py = (v - Math.floor(v)) * period, y = Math.floor(py)
      const a = y*row+x, b = a + row
      const t = ease(px-x)
      return mix(mix(values[a], values[a+1], t), mix(values[b], values[b+1], t), ease(py-y))
    }
  }
  const swell = lattice(7), current = lattice(10)
  const middle = lattice(17), small = lattice(43), fine = lattice(102), dust = lattice(229)
  for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const x = k/n, y = j/n
    const a = swell(x,y), b = current(x,y)
    const u = x + a*.037, v = y + b*.037
    const c = middle(u,v), d = small(u+.021*c,v), e = fine(u,v+.009*d), f = dust(x,y)
    pixels[i++] = 255 * a
    pixels[i++] = 255 * (.54*c + .26*d + .14*e + .06*f)
    pixels[i++] = 255 * clamp(.5 + .91*(e-.5) + .58*(f-.5))
    pixels[i++] = 255 * b
  }
  const texture = new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  texture.name = 'Riparian noise'
  return texture
}

export function makeUniforms(seed: number, lightPath:THREE.Vector4) {
  return {
    uField: {value: makeField(seed)},
    uClock: {value: 0},
    uDay: {value: 1},
    uRain: {value: 0},
    uLevel: {value: WATER},
    uPath: {value: lightPath}
  }
}

export type WaterLight = ReturnType<typeof makeUniforms>

/** Gradients are taken at texel scale, then filtered as the camera moves.
 * Screen derivatives of the grit produce a visible 2x2 checker in the glints. */
export function erosionMap(field: THREE.DataTexture) {
  const {width:n, data} = field.image
  const input = data as Uint8Array
  const out = new Uint8Array(input.length)
  const slope = (d:number) => 128 + (d * 125) / Math.sqrt(1 + d*d)
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const here = 4*(y*n+x)
    const left = 4*(y*n+(x+n-1)%n), right = 4*(y*n+(x+1)%n)
    const top = 4*(((y+n-1)%n)*n+x), bottom = 4*(((y+1)%n)*n+x)
    const grade = (a:number,b:number) => {
      const base = input[a+1]-input[b+1]
      const fine = input[a+2]-input[b+2]
      return .012*base + .0021*fine
    }
    out[here] = slope(grade(left,right))
    out[here+1] = slope(grade(top,bottom))
    out[here+2] = slope((input[left+2]-input[right+2])*.0061)
    out[here+3] = slope((input[top+2]-input[bottom+2])*.0061)
  }
  const tex = new THREE.DataTexture(out,n,n)
  tex.name = 'Erosion relief'
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export const common = /* glsl */`
  uniform sampler2D uField;
  uniform float uClock, uDay, uRain, uLevel;
  uniform vec4 uPath;
`

export const scatter = /* glsl */`
  vec3 skysheen() {
    vec3 skylight=mix(vec3(.103,.222,.339), vec3(.96,1.02,.92) - uRain*vec3(.39,.39,.27), uDay);
    return skylight * (1.+uPath.z*vec3(.12,-.07,-.19)+uPath.w*vec3(-.1,-.28,.036));
  }
  vec3 sunglint() {
    vec3 glint=mix(vec3(.20,.42,.71), vec3(1.48,1.33,.96) - uRain*vec3(.79,.65,.27), uDay);
    return glint * (1.+uPath.z*vec3(.38,-.01,-.37)+uPath.w*vec3(.52,-.39,-.30));
  }
`

export const finish = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

/** Allocate one indexed surface per optical layer. */
export function surface(
  points: number[], uv: number[], info: number[], indices: number[],
  material: THREE.ShaderMaterial, name: string, order: number
) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setAttribute('details',new THREE.Float32BufferAttribute(info,4))
  geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry,material)
  mesh.name = name
  mesh.renderOrder = order
  mesh.material.forceSinglePass = true
  return mesh
}
