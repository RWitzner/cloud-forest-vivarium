import {
  DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping,
  ShaderChunk, FloatType, RedFormat,
} from 'three'
import { random } from '../terrain'

/** One stamp for each venation family. UVs follow the actual folded blade. */
export const enum Print { Heart, Ovate, Calathea, Strap, Pinna, Fan, Petal, Cane }

const clamp = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x
const frac = (x: number) => x - Math.round(x)
const ridge = (x: number) => 1 / (1 + x * x)

function dataTexture(bytes: Uint8Array, width: number, height: number) {
  const tex = new DataTexture(bytes, width, height)
  tex.magFilter = LinearFilter
  tex.minFilter = LinearMipmapLinearFilter
  tex.anisotropy = 4
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

function tissue() {
  const rand = random(49271)
  const pixels = new Float32Array(256 * 256)
  for (let i = 0; i < pixels.length; i++) pixels[i] = rand() - .5
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
    const x0 = ix & 255, x1 = (ix + 1) & 255
    const y0 = (iy & 255) << 8, y1 = ((iy + 1) & 255) << 8
    return (pixels[x0 + y0] * (1 - sx) + pixels[x1 + y0] * sx) * (1 - sy)
      + (pixels[x0 + y1] * (1 - sx) + pixels[x1 + y1] * sx) * sy
  }
}

/**
 * The pigment atlas stores lightness, vein pigment, chlorosis and vein thickness.
 * The relief atlas stores the tangent-space gradient and cuticle smoothness.
 * Neither is a photograph. The raised ribs, folds and pigment boundaries share a field.
 */
function laminaAtlas() {
  const w = 256, h = 512, stride = w * 4
  const pigment = new Uint8Array(stride * h * 2 * 4)
  const relief = new Uint8Array(pigment.length)
  const elevation = new Float32Array(w * h)
  const noise = tissue()
  const rand = random(9724)
  for (let tile = 0; tile < 8; tile++) {
    const offset = (tile % 4) * w + (tile >> 2) * h * stride
    for (let j = 0; j < h; j++) {
      const t = (j / h - .025) / .95
      const f = j + tile * 361
      for (let i = 0; i < w; i++) {
        const u = (i / w - .5) / .474
        const a = Math.abs(u)
        const p = 4 * (offset + j * stride + i)
        const b = noise(i * .025, f * .021)
        const d = noise(i * .099, f * .09)
        const g = noise(i * .315, f * .258)
        const grain = rand() - .5
        const marble = .55 * b + .26 * d + .17 * g + .07 * grain
        const stain = clamp((marble - .219) * 9)
        const speckle = clamp((d + .72 * g + grain * .34 - .578) * 9)
        let light = .975 + .52 * marble + .065 * grain
        let rib = 0, bleach = 0, height = .51 * marble + .052 * grain
        let rust = stain * .41 + speckle * .68
        const mid = ridge(a / (.022 - .012 * t))
        const warp = .06 * b + .035 * d + .025 * g
        if (tile === Print.Cane || tile === Print.Strap) {
          const fiber = u * 18 + warp + .32 * noise(i * .03, f * .005)
          const line = ridge(frac(fiber) * 10)
          const longGrain = noise(i * .318, f * .009)
          light += .18 * longGrain + .13 * line
          height += .34 * longGrain + .057 * Math.sin(22 * fiber)
          if (tile === Print.Strap) {
            bleach = .13 * line + mid * .12
            light += .16 * (1 - a) + .043 * Math.sin(fiber * 1.4)
            rib = .24 * mid + .16 * line
            rust += clamp((d + g - .47) * 7) * .27
            height += .33 * line + .28 * mid
          }
        } else if (tile === Print.Fan || tile === Print.Petal) {
          const fan = Math.atan(u / (t + .115)) + .014 * b
          const fork = frac(fan * (tile === Print.Fan ? 6.8 : 9.5) + warp)
          const stripe = ridge(fork * 8.5) * clamp(t * 3)
          light += stripe * .14 + .14 * Math.sin(fan * 22)
          rib = .48 * stripe
          height += .56 * stripe + .43 * Math.sin(fan * 21)
          bleach = .23 * stripe + .12 * t
          if (tile === Print.Petal) {
            const freckles = clamp((g + d - .32) * 8)
            light *= 1 - freckles * .65 * clamp(1.45 - t * 2.4)
            bleach = .21 * stripe + .14 * marble
            rust = 0
          }
        } else {
          const folded = tile === Print.Heart
          const zebra = tile === Print.Calathea
          const fern = tile === Print.Pinna
          const pairs = folded ? 8.4 : zebra ? 11.6 : fern ? 12.8 : 9.5
          // Basal veins fan back through each posterior lobe of a heart-shaped blade.
          const slope = folded ? Math.min(1, (t - .245) * 5.3) : 1
          const bend = a * (.132 + .086 * a - .04 * t) * slope
          const phase = pairs * (t - bend) + .20 * Math.sin(t * 17 + tile)
            + (u > 0 ? .25 : 0) + warp
          const r = frac(phase)
          const flank = clamp((1.1 - a) * 1.4) * clamp((1.08 - t) * 5)
          const secondary = ridge(r / (.019 + .014 * flank)) * flank
          const branches = a * 16.3 + .72 * Math.abs(r) - r * .46 + .35 * b + .21 * d
          const tertiary = ridge(frac(branches) * 18) * clamp(1.1 - Math.abs(r) * 2)
          const reticule = ridge(frac(branches * .92 + 2.7*r + .52*d + .19*g)*10)
          const cupped = 1 - ridge(r * 7)
          if (zebra) {
            const stripe = clamp((Math.abs(frac(phase * .5 + .032 * b)) - .18 + .09 * a) * 8)
            const band = stripe * clamp(1.5 - a + 1.1 * b) * clamp(4 * a)
            light *= .41 + .96 * band
            bleach = .33 * band
          } else {
            light *= .92 + .16 * cupped + .063 * Math.sin(phase * 11)
          }
          bleach += .72 * mid + secondary * (folded ? .48 : .34) + tertiary * .124 + .06 * reticule
          rib = mid + secondary * .72 + tertiary * .26
          height += 1.85 * mid + .41 * secondary + .26 * tertiary + .16 * reticule
            + 1.12 * cupped + .18 * Math.sin(phase * 12.56)
        }
        pigment[p] = clamp(light * .51) * 255
        pigment[p + 1] = clamp(bleach) * 255
        pigment[p + 2] = clamp(rust) * 255
        pigment[p + 3] = clamp(rib) * 255
        elevation[i + j * w] = height
        relief[p + 2] = clamp(.51 + .8 * marble + .22 * g + .14 * grain) * 255
        relief[p + 3] = 255
      }
    }
    for (let j = 1; j < h - 1; j++) {
      for (let i = 1; i < w - 1; i++) {
        const s = i + w * j, p = 4 * (offset + j * stride + i)
        const dx = elevation[s - 1] - elevation[s + 1]
        const dy = elevation[s - w] - elevation[s + w]
        relief[p] = clamp(.5 + dx * .248) * 255
        relief[p + 1] = clamp(.5 + dy * .248) * 255
      }
    }
  }
  return {
    map: dataTexture(pigment, stride, h * 2),
    normalMap: dataTexture(relief, stride, h * 2),
  }
}

/** A continuous, tiling field of small spherical caps, sampled in world-scale leaf coordinates. */
function dewMap() {
  const n = 512, bytes = new Uint8Array(n * n * 4)
  const rand = random(546)
  for (let p = 0; p < bytes.length; p += 4) bytes[p] = bytes[p + 1] = 128
  for (let i = 0; i < 520; i++) {
    const x = rand() * n, y = rand() * n
    const r = 1.1 + 9.6 * Math.pow(rand(), 6.8)
    const aspect = .89 + .42 * rand()
    const twist = (rand() - .5) * .42
    const span = r * 2
    for (let v = Math.floor(y - span); v < y + span; v++) {
      for (let u = Math.floor(x - span); u < x + span; u++) {
        const dy = (v - y) / (r * aspect)
        const dx = ((u - x) / r + twist * dy) * (1 + .095 * dy)
        const d = dx * dx + dy * dy
        if (d >= 1.41) continue
        const p = ((v & (n - 1)) * n + (u & (n - 1))) * 4
        if (bytes[p + 2] / 255 > 1 - d * .708) continue
        bytes[p] = clamp(.5 + dx * .44) * 255
        bytes[p + 1] = clamp(.5 + dy * .44) * 255
        bytes[p + 2] = clamp(1 - d * .708) * 255
        bytes[p + 3] = r / 12 * 255
      }
    }
  }
  const tex = dataTexture(bytes, n, n)
  tex.wrapS = tex.wrapT = RepeatWrapping
  return tex
}

const flex = /* glsl */`
  attribute vec4 shoot;
  uniform highp sampler2D flexure;
  uniform vec4 weather;
  // The key may illuminate either side of a blade. Align the shadow offset
  // to the illuminated side, even when a leaf curls back through the light.
  vec3 leafBias(vec3 n, mat4 projection) {
    vec3 incoming = normalize(vec3(projection[0].z, projection[1].z, projection[2].z));
    #ifdef USE_REVERSED_DEPTH_BUFFER
      incoming = -incoming;
    #endif
    return 1.31*faceforward(n,incoming,n) - .56*incoming;
  }
  vec3 bendLeaf(vec3 p) {
    float t = weather.x;
    float a = dot(p,vec3(1.5, 0.53, -0.78));
    float b = dot(p,vec3(-2.2, 0.75, 1.45));
    float drift = sin(0.65*t + a) + .56 * sin(1.08*t + b);
    float hit = texelFetch(flexure,ivec2(int(shoot.w),0),0).r;
    vec3 travel = vec3(.0055 * drift,
      .003*sin(.98*t + a-b) - .006*weather.w - hit,
      .0035 * sin(.43*t+b));
    return p + travel * shoot.x;
  }
`

export const transmission = /* glsl */`
  // Scatter light through the lamina after shadow, cookie and distance attenuation.
  void leafDirect(const in IncidentLight light, const in vec3 point, const in vec3 n,
    const in vec3 eye, const in vec3 nc, const in PhysicalMaterial m, inout ReflectedLight lit) {
    RE_Direct_Physical(light,point,n,eye,nc,m,lit);
    float lambert = saturate(.12 - dot(n,light.direction));
    float scatter = saturate(.22-dot(light.direction,eye));
    float strength = lambert * (.32 + .55 * scatter*scatter) * vTissue.x * thinLeaf;
    lit.directDiffuse += light.color * m.diffuseColor * vec3(1.38,1.10,.54)
      * (strength * RECIPROCAL_PI);
  }
  #undef RE_Direct
  #define RE_Direct leafDirect
`

export function foliageMaterial() {
  const weather = { value: [0, 0, 0, 0] }
  const flexure={value:new DataTexture()}
  let velocity:Float32Array, displacement:Float32Array, activeUntil=0
  let last = 0
  const dew = { value: dewMap() }
  const surface = new MeshStandardMaterial({
    ...laminaAtlas(), vertexColors: true, side: DoubleSide, roughness: .48,
  })
  surface.name = 'Rainforest | wax and mesophyll'
  surface.customProgramCacheKey = () => 'leaf-cuticle-1'
  surface.onBeforeCompile = shader => {
    shader.uniforms.flexure = flexure
    shader.uniforms.weather = weather
    shader.uniforms.dew = dew
    shader.vertexShader = flex + /* glsl */`
      attribute vec4 drip;
      varying vec4 vDrip;
      varying vec3 vTissue;
    ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      vec3 transformed = bendLeaf(position);
      vDrip = drip;
      vTissue = vec3(shoot.y, abs(shoot.z), shoot.z < 0. ? .93 : 0.);
    `)
      .replace('#include <shadowmap_vertex>', ShaderChunk.shadowmap_vertex.replace(
        'shadowWorldNormal * directionalLightShadows',
        'leafBias(shadowWorldNormal, directionalShadowMatrix[ i ]) * directionalLightShadows'))
    shader.fragmentShader = /* glsl */`
      varying vec4 vDrip;
      varying vec3 vTissue;
      uniform sampler2D dew;
      uniform vec4 weather;
      float thinLeaf;
    ` + shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + transmission)
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(
        'directionalShadow.shadowRadius', 'min(directionalShadow.shadowRadius, 1.3)'))
      .replace('#include <map_fragment>', /* glsl */`
        vec4 tissue = texture2D(map, vMapUv);
        vec4 relief = texture2D(normalMap, vNormalMapUv);
        vec4 bead = texture2D(dew, vDrip.xy);
        float margin = .003 + bead.a*.018;
        float phase = fract(bead.a*6.4 + weather.y + dot(vDrip.xy,vec2(.31,.22)));
        float film = smoothstep(.0,.56,phase) * (1.-smoothstep(.88,1.,phase));
        float crown = weather.z * (1.-film);
        float condensation = smoothstep(.13+.34*crown,.33+.38*crown,bead.b)
          * smoothstep(.0,margin,vDrip.z) * (.72 + weather.w*.28);
        float drop = smoothstep(.23,.41,bead.b)*condensation;
        thinLeaf = 1. - tissue.a*.61;
      `)
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        vec3 pigment = diffuseColor.rgb * tissue.r * 1.96;
        if(!gl_FrontFacing){
          pigment *= mix(vec3(1.04,1.02,.91),vec3(1.13,.37,1.03),vTissue.z);
        }
        vec3 rib = .68 * pigment + sqrt(pigment) * vec3(.98,.88,.40);
        pigment = mix(pigment, rib, tissue.g);
        pigment = mix(pigment, dot(pigment,vec3(.39,.55,.06))*vec3(1.18,.54,.11), tissue.b*vTissue.y);
        diffuseColor.rgb = pigment * (1. - .095*weather.w - .37*condensation + .29*drop*bead.b);
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        float roughnessFactor = mix(roughness + (relief.b-.5)*.24 - .12*weather.w, .135, drop);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        vec2 grad = (relief.xy*2.-1.) * .62;
        vec2 cap = (bead.rg*2.-1.) * drop;
        vec2 sg = grad * (1. - .89*drop) + cap;
        vec3 mapN = vec3(sg, sqrt(max(.01, 1.-dot(sg,sg))));
        normal = normalize(tbn * mapN);
      `)
      .replace('#include <aomap_fragment>', /* glsl */`
        reflectedLight.indirectDiffuse *= vDrip.w;
        reflectedLight.indirectSpecular *= vDrip.w;
        reflectedLight.directSpecular *= mix(.47, 1., vDrip.w);
      `)
  }
  surface.addEventListener('dispose', () => {dew.value.dispose();flexure.value.dispose()})
  return {
    surface,
    roots(count:number){
      displacement=new Float32Array(count+1)
      velocity=new Float32Array(count+1)
      flexure.value=new DataTexture(displacement,count+1,1,RedFormat,FloatType)
      flexure.value.needsUpdate=true
    },
    impact(id:number,force:number){
      velocity[id]=Math.min(.77,velocity[id]+force)
      activeUntil=last+1.6
    },
    update(time: number, day: number, rain: number) {
      // Retained moisture keeps the cuticle glossy after a shower. It dries
      // more slowly under the cool blue night light.
      const dt = Math.max(0, time-last)
      if(dt>0&&last<activeUntil){
        // A drop tugs on just the shoot that it met. Solve the elastic
        // return in small steps and send one displacement per plant.
        const n=Math.ceil(Math.min(dt,.1)*90)
        const h=Math.min(dt,.1)/n
        for(let i=1;i<velocity.length;i++){
          const stiffness=515+((i*71)%347)
          let u=displacement[i],v=velocity[i]
          for(let k=0;k<n;k++){
            v-=h*(stiffness*u+14*v)
            u+=h*v
          }
          displacement[i]=time<activeUntil?u:0
          velocity[i]=time<activeUntil?v:0
        }
        flexure.value.needsUpdate=true
      }
      const water = weather.value[3]
      const decay = Math.exp(-dt * (.021 + .061*day))
      weather.value[3] = time<last ? rain : Math.max(rain, water * decay)
      last = time
      weather.value[0] = time
      weather.value[1] = (weather.value[1] + rain * dt * (.064 + .007*day)) % 1
      weather.value[2] = rain
    },
  }
}
