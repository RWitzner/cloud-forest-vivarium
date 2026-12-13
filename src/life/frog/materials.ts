import {
  Data3DTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping,
} from 'three'
import { clamp, mix } from './skin'

let glandMap: DataTexture | undefined
let spotMap: Data3DTexture | undefined

// Volumetric flecks remain round as they wrap around a tendon. The three
// remaining channels carry a gradient for the much smaller skin granules.
function makeMaculae() {
  if (spotMap) return spotMap
  const n = 64, m = n-1, data = new Uint8Array(n*n*n*4)
  let state = 813171
  const random = () => {
    state = Math.imul(1664525,state) + 1013904223 | 0
    return (state >>> 0) / 4294967296
  }
  for (let i=0; i<data.length; i+=4) data[i+1]=data[i+2]=data[i+3]=128
  for (let i=0; i<727; i++) {
    const x = random()*n, y = random()*n, z = random()*n
    const rx = 2.45 + random()**1.95 * 3.42
    const ry = rx * (.74+random()*.52), rz = rx * (.81+random()*.47)
    for (let a=Math.floor(x-rx); a<=x+rx; ++a) {
      for (let b=Math.floor(y-ry); b<=y+ry; ++b) {
        for (let c=Math.floor(z-rz); c<=z+rz; ++c) {
          const dx=(a-x)/rx,dy=(b-y)/ry,dz=(c-z)/rz, f=dx*dx+dy*dy+dz*dz
          if (f>=1) continue
          const k=4*((a&m)+n*((b&m)+n*(c&m)))
          if (data[k]>(1-f)*255) continue
          const grad=303*(1-f)
          data[k]=(1-f)*255
          data[k+1]=128-grad*dx
          data[k+2]=128-grad*dy
          data[k+3]=128-grad*dz
        }
      }
    }
  }
  const texture=new Data3DTexture(data,n,n,n)
  texture.wrapS=texture.wrapT=texture.wrapR=RepeatWrapping
  texture.generateMipmaps=true
  texture.minFilter=LinearMipmapLinearFilter
  texture.magFilter=LinearFilter
  texture.name='Maculae | dermal pigment and relief'
  texture.needsUpdate=true
  spotMap=texture
  return texture
}

/** RG carry independent smooth distortions. B is a sheet of pigment cells,
 * A the soft pebbled relief of the epidermis. All four fields are periodic. */
function makeGlands() {
  if (glandMap) return glandMap
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const lattice = new Float32Array(size * size)
  let seed = 53973
  for (let i = 0; i < lattice.length; i++) {
    seed = Math.imul(1664525, seed) + 1013904223 | 0
    lattice[i] = (seed >>> 0) / 4294967296
  }
  function noise(x: number, y: number, count: number, salt: number) {
    x *= count
    y *= count
    const ix = Math.floor(x), iy = Math.floor(y)
    const a = ix | (iy << 8), b = ((ix + 1) & (count - 1)) | (iy << 8)
    const c = ix | (((iy + 1) & (count - 1)) << 8), d = ((ix + 1) & (count - 1)) | (((iy + 1) & (count - 1)) << 8)
    const fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    return mix(mix(lattice[a ^ salt], lattice[b ^ salt], u), mix(lattice[c ^ salt], lattice[d ^ salt], u), v)
  }
  function glands(x: number, y: number, count: number) {
    x *= count
    y *= count
    const ix = Math.floor(x), iy = Math.floor(y), m = count - 1
    let best = 1
    for (let v = iy - 1; v <= iy + 1; ++v) {
      for (let u = ix - 1; u <= ix + 1; ++u) {
        const k = (u & m) | ((v & m) << 8)
        const dx = x - u - .08 - lattice[k ^ 145] * .84
        const dy = y - v - .08 - lattice[k ^ 16875] * .84
        const r = .46 + lattice[k ^ 5173] * 2.8
        best = Math.min(best, (dx * dx + dy * dy) * r)
      }
    }
    return Math.max(0, 1 - Math.sqrt(best))
  }
  for (let i = 0; i < size * size; ++i) {
    const x = (i % size) / size, y = Math.floor(i / size) / size
    const red = .60 * noise(x, y, 8, 934) + .27 * noise(x, y, 16, 4553) + .13 * noise(x, y, 32, 8009)
    const green = .62 * noise(x, y, 8, 2649) + .25 * noise(x, y, 16, 521) + .13 * noise(x, y, 32, 55)
    data[i * 4] = clamp((red - .5) * 1.33 + .5) * 255
    data[i * 4 + 1] = clamp((green - .5) * 1.33 + .5) * 255
    data[i * 4 + 2] = glands(x, y, 8) * 255
    data[i * 4 + 3] = (glands(x, y, 32) * .79 + .21 * lattice[i]) * 255
  }
  const map = new DataTexture(data, size, size)
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.name = 'Epidermis | chromatophores and mucous glands'
  map.needsUpdate = true
  glandMap = map
  return map
}

const vary = /* glsl */ `
  varying vec3 vPigment;
  varying vec4 vOrgan;
`

const colour = /* glsl */ `
  vec3 p = vPigment;
  vec2 skinA = p.xz + p.y * vec2(.55, -.72);
  vec2 skinB = p.yz + p.x * vec2(-.64, .46);
  vec2 offsetF = frogPattern * vec2(.341, -.174);
  vec4 broad = texture2D(frogGlands, skinA * .83 + offsetF);
  vec4 fold = texture2D(frogGlands, skinB * 1.22 - offsetF);
  vec4 spots = texture2D(frogGlands, skinA * 1.52 + offsetF + (fold.rg - .5) * .034);
  vec4 little = texture2D(frogGlands, skinB * 3.2 + broad.rg * .054);
  vec4 fine = texture2D(frogGlands, skinA * 5.3);
  vec4 grain = texture2D(frogGlands, skinB * 8.1 + skinA * 3.9);

  vec3 skinAt = p * 1.33 + vec3(offsetF,.27) + .019*(vec3(fold.r,broad.g,little.g) - .5);
  vec4 macules = texture(frogCells, skinAt);
  vec4 smallPores = texture(frogCells,p * 10.77);
  vec4 microPores = texture(frogCells,p * 21.64);
  vec4 glands = texture(frogCells,p * 5.3);
  vec4 mist = texture(frogCells,p * 39.4);
  vec3 skinGrain = .287*(smallPores.gba - .502) + .282*(microPores.gba - .502)
                      + .137*(glands.gba - .502) + .194*(mist.gba - .502);
  float moisture = smoothstep(.29,.78,fold.r+.17*fine.g-.10*little.b);
  float granules = .53*smallPores.r + .26*microPores.r + .21*glands.r;
  float mica = smoothstep(.47,.80, microPores.r + .14*glands.r);
  float fleck = smoothstep(.621,.891, .84*smallPores.r + .16*microPores.r + .18*little.r - .114*fold.r);
  float relief = 0.;
  float freckle = (grain.a - .42) * .008 + (fine.a - .40) * .011;
  float rFr = .423 - .106*moisture - .122*granules - .071*mica + (little.g - .5) * .10;
  vec3 jet = mix(vec3(.0019,.0021,.0032), vec3(.0051,.0077,.0132), little.r);
  vec3 pigmentCol;
  if (vOrgan.x < .5 || (vOrgan.x > 1.5 && vOrgan.x < 3.5)) {
    // Dorsolateral yellow, a black saddle of uneven width, then the
    // broken flash of yellow that continues beneath the eye.
    vec3 warp = vec3(broad.r, fold.g, broad.g) - .5;
    vec3 ax = p + warp * vec3(.078,.046,.048)
                + (little.rgb - .5) * vec3(.009,.007,.007) + freckle * .58;
    float x = abs(ax.x);
    float h = ax.y;
    float z = ax.z;
    float ridge = .294 + .142*z + .012*sin(z*31.) + .009*frogPattern;
    float saddle = .071 + .015*sin(z*32. + .53) + .012*cos(z*24.) + .01*frogPattern;
    saddle *= 1. - smoothstep(.072,.177,z);
    saddle *= smoothstep(-.336,-.238,z);
    float back = smoothstep(ridge - .005, ridge + .006, h + .037 * (1.-smoothstep(.02,.14,x)));
    float bars = max(smoothstep(saddle-.004, saddle+.004, x), smoothstep(.12, .161, z));
    float cap = back * bars;
    float stripe = .161 + .239 * z + .009*sin(18.*z) + .021*smoothstep(.30,.40,z);
    float width = .021 + .006*sin(21.*z) + .010*smoothstep(.08,.27,z);
    float lip = (1. - smoothstep(width-.004,width+.004,abs(h-stripe))) * smoothstep(-.24,-.14,z);
    float dEye = length((vec3(abs(p.x),p.yz) - vec3(.152,.346,.229)) * vec3(.95,1.3,.80));
    float mask = 1. - smoothstep(.070,.076,dEye + .015*p.y + .014*(little.r-.5) + .022*(fold.g-.5));
    float blaze = max(cap, lip);
    blaze = max(blaze, smoothstep(.725,.782,fold.b - freckle) * smoothstep(.109,.235,h) *
                      (1.-smoothstep(.051,.132,z)));
    float flecks = max(smoothstep(.655,.737,macules.r), smoothstep(.813,.912,smallPores.r));
    blaze *= 1. - flecks * (1.-smoothstep(.06,.151,z));
    blaze = max(blaze,smoothstep(.363,.381,p.z)) * (1.-mask);
    vec3 lemon = mix(vec3(.73,.348,.0015), vec3(1.,.861,.021), .63*broad.g + .18*fold.g + .19*little.r);
    lemon = mix(lemon, vec3(1.,.885,.144), granules*.44+mica*.26);
    lemon = mix(lemon, vec3(.225,.077,.003),fleck*(.225+.49*broad.r));
    lemon += vec3(.041,.032,.006) * (grain.g-.5);
    vec3 dusk = mix(jet,vec3(.014,.073,.22),smoothstep(.62,.67,little.b) * (1.-smoothstep(.095,.21,h)));
    pigmentCol = mix(dusk,lemon,blaze);
    rFr -= .085 * (1.-smoothstep(.064,.112,dEye));
    rFr -= .047 * (1.-smoothstep(.008,.025,abs(vOrgan.y)));

    // Gently inset circular tympanum just behind each eye.
    float ear = length((p.yz - vec2(.285,.111)) * vec2(1.09,.92));
    float edge = 1. - smoothstep(.001,.004,abs(ear-.029));
    float drum = 1. - smoothstep(.023,.031,ear);
    pigmentCol = mix(pigmentCol,vec3(.013,.010,.008), drum*.32);
    pigmentCol *= 1. - edge * .41;
    relief += edge * .00027 - drum*.00030;
    rFr += drum*.07;
    if(vOrgan.x < .5) {
      float mouth = (1.-smoothstep(.0014,.0038,abs(vOrgan.y))) * min(vOrgan.w,1.);
      float palate = smoothstep(1.,1.069,vOrgan.w);
      vec3 lining = mix(vec3(.005,.0013,.0009),vec3(.132,.019,.018),palate);
      lining *= 1.-.805*smoothstep(1.038,1.35,vOrgan.w);
      skinGrain *= 1.-.78*palate;
      pigmentCol = mix(pigmentCol,lining,max(mouth,palate));
      rFr += mouth*.11-palate*.139;
    } else if(vOrgan.x < 2.5) {
      pigmentCol = mix(jet,pigmentCol,smoothstep(.025,.31,vOrgan.y));
      rFr -= .054;
    } else {
      pigmentCol = mix(pigmentCol,jet * .4,vOrgan.y);
    }
  } else if(vOrgan.x < 1.5) {
    float blue = clamp(.43*broad.r + .39*fold.g + .34*vOrgan.y + .12*frogPattern, .0, 1.);
    vec3 azure = mix(vec3(.007,.018,.193),vec3(.020,.277,.80),blue*blue);
    azure = mix(azure,vec3(.016,.145,.70),little.g*.37);
    azure = mix(azure,vec3(.132,.513,.698),.182*granules+.126*mica);
    azure *= 1.-.53*fleck;
    azure = mix(azure,vec3(.029,.213,.398), vOrgan.w * .58);
    float dark = max(max(macules.r, smallPores.r-.472),texture(frogCells,skinAt*1.72).r-.238);
    float scaleB = .429 + vOrgan.y * .092 - .045*fold.r + .26*vOrgan.w;
    float macula = smoothstep(scaleB-.037,scaleB+.038, dark + freckle + .040*(little.g-.5));
    pigmentCol = mix(azure,jet * vec3(1.,1.,1.4),macula);
    pigmentCol = mix(jet, pigmentCol,smoothstep(.014,.163,vOrgan.y + .10*(broad.g-.5)));
    rFr -= .014 + .126*vOrgan.w;
  } else {
    vec4 fibres = texture2D(frogGlands,vec2(vOrgan.y*.63,vOrgan.w*.16));
    float blush = .22*little.r+.55*fibres.g+.23*fibres.a;
    pigmentCol = mix(vec3(.28,.023,.027),vec3(.665,.154,.143),blush);
    pigmentCol *= .47+.53*smoothstep(.02,.36,vOrgan.y);
    relief += (fibres.r-.5)*.000048;
    rFr = .166+.058*fibres.g;
  }
  float variation = .70 + .32*fine.g + .17*grain.a + .19*granules + (little.g-.5)*.147;
  diffuseColor.rgb *= pigmentCol * variation * vOrgan.z;
`

const lobes = /* glsl */ `
  // Microrelief in local units. Derivatives attenuate as the animal recedes,
  // so the wet specular never aliases into a stripe of sparkling pixels.
  vec3 fx = dFdx(-vViewPosition);
  vec3 fy = dFdy(-vViewPosition);
  vec3 rA = cross(fy, normal);
  vec3 rB = cross(normal, fx);
  float fg = dot(fx,rA);
  vec3 gF = (dot(skinGrain,dFdx(p))+dFdx(relief))*rA + (dot(skinGrain,dFdy(p))+dFdy(relief))*rB;
  normal = normalize(normal - gF * (sign(fg)/max(abs(fg),1.e-10)));
`

export function skinMaterial(variant: number,wet:{value:number}) {
  const mat = new MeshStandardMaterial({ roughness: .34, metalness: 0 })
  mat.name = 'Dendrobates | pigments under a wet cuticle'
  mat.onBeforeCompile = shader => {
    shader.uniforms.frogGlands = { value: makeGlands() }
    shader.uniforms.frogCells = { value: makeMaculae() }
    shader.uniforms.frogPattern = { value: variant }
    shader.uniforms.frogWet = wet
    shader.vertexShader = vary + 'attribute vec3 pigment; attribute vec4 organ;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPigment = pigment; vOrgan = organ;')
    shader.fragmentShader = vary + 'uniform highp sampler3D frogCells; uniform sampler2D frogGlands; uniform float frogPattern, frogWet;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', colour)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rFr-frogWet*(.075+.05*moisture), .136, .58);')
      .replace('#include <normal_fragment_maps>', lobes)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= vOrgan.z;')
  }
  mat.customProgramCacheKey = () => 'tinctorius-cuticle-1'
  return mat
}

export function eyeMaterial() {
  const mat = new MeshStandardMaterial({ roughness: .076, metalness: 0 })
  mat.name = 'Dendrobates | bronze iris and cornea'
  mat.onBeforeCompile = shader => {
    shader.uniforms.frogGlands = { value: makeGlands() }
    shader.vertexShader = 'varying vec3 vIris;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vIris = position;')
    shader.fragmentShader = 'varying vec3 vIris; uniform sampler2D frogGlands;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 irisDir = normalize(vIris);
        float ir = length(irisDir.xy);
        float pupil = length(irisDir.xy * vec2(.90,1.10));
        float angle = atan(irisDir.y, irisDir.x);
        vec4 tissues = texture2D(frogGlands, vec2(angle * 2.864789, ir*1.6));
        vec4 fluff = texture2D(frogGlands, irisDir.xy * 2.);
        float iris = smoothstep(.638,.691,pupil + .024*(tissues.r-.5))
                       * (1. - smoothstep(.859,.956,ir)) * step(0.,irisDir.z);
        vec3 bronze = mix(vec3(.012,.006,.003),vec3(.15,.077,.028), pow(tissues.g,1.88));
        bronze += vec3(.115,.091,.029)*smoothstep(.668,.79,fluff.b);
        diffuseColor.rgb *= mix(vec3(.00042,.00064,.0011), bronze, iris);
      `)
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 rDir = transformDirectionByInverseViewMatrix(reflect(-normalize(vViewPosition), normal), viewMatrix);
        float panel = dot(rDir,normalize(vec3(-.69,.75,.49)));
        float spot = dot(rDir,normalize(vec3(.52,.79,-.08)));
        float irisLight = clamp(length(reflectedLight.indirectDiffuse)*120. + .35,.34,1.);
        vec3 glint = vec3(1.,.92,.74)*smoothstep(.974,.989,panel)
                 + vec3(.73,.88,.94)*smoothstep(.993,.999,spot)*.63;
        outgoingLight += glint * irisLight * 1.6;
        #include <opaque_fragment>
      `)
  }
  mat.customProgramCacheKey = () => 'tinctorius-iris-1'
  return mat
}
