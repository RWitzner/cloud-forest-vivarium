import * as THREE from 'three'
import type { MossGarden } from '../moss'
import { clamp, floorY, poolEdge, random, smooth, WATER, Z } from '../terrain'
import { common, erosionMap, scatter, type WaterLight } from './field'

type Ledge = [number,number,number,number,number,number,number,number?]
type Planting = [number,number,number,number]
const {sin, cos, abs, sqrt, max, min, pow} = Math

// Bedding crosses the cascade on a slight bias. Dimensions are half-axes.
// Flat lips have fixed pitch so water can skim the crest at all seeds.
const ledges: Ledge[] = [
  [2.83,2.14,-1.92,1.12,1.05,.81,-.05],
  [3.04,3.38,-2.16,.88,.397,.482,.12,.085],
  [2.89,3.99,-2.51,.76,.32,.33,-.12],
  [2.59,2.71,-1.583,.863,.382,.555,.30,.167],
  [2.86,1.65,-1.23,.84,.83,.63,-.1],
  [3.31,2.31,-.82,.48,.43,.472,.39],
  [1.94,2.26,-1.98,.61,.79,.62,.08],
  [1.75,2.98,-2.24,.54,.42,.55,.27],
  [2.13,3.24,-2.02,.46,.49,.47,-.25],
  [2.12,3.77,-2.22,.54,.28,.48,.13],
  [1.59,2.26,-1.61,.39,.61,.55,-.18],
  [1.75,1.59,-1.02,.56,.67,.68,-.19],
  [1.97,2.25,-1.32,.42,.44,.47,.29],
  [1.91,2.81,-1.57,.35,.34,.37,-.3],
  [2.16,1.51,-.89,.44,.51,.51,.45],
  [1.71,1.24,-.45,.42,.51,.46,-.35],
  [1.87,1.05,-.10,.34,.24,.25,.71],
  [4.23,2.47,-2.07,.91,.94,.67,.22],
  [3.78,3.48,-2.19,.47,.77,.48,.18],
  [4.22,3.62,-2.25,.55,.41,.42,.15],
  [3.99,3.14,-1.77,.57,.45,.48,.28],
  [3.89,2.52,-1.32,.52,.71,.42,-.22],
  [4.64,2.26,-1.52,.62,.75,.73,-.24],
  [4.28,1.64,-.97,.77,.64,.67,.33],
  [4.01,1.35,-.67,.43,.65,.59,-.16],
  [3.59,1.37,-.83,.56,.51,.43,.08],
  [4.37,1.28,-.35,.59,.63,.54,-.58],
  [4.33,1.06,.22,.35,.32,.31,.26],
  [4.66,1.03,.46,.37,.29,.26,.59],
  [5.06,1.13,.23,.22,.29,.41,-.03],
  [4.01,.961,.06,.22,.27,.25,-.11],
  [3.24,2.96,-1.298,.213,.325,.247,-.21],
  [3.192,2.16,-.639,.304,.397,.352,-.31],
  [3.26,1.79,-.57,.33,.357,.305,-.11],
  [3.55,1.411,-.389,.424,.29,.33,.52],
  [3.07,1.261,-.335,.363,.333,.319,.54],
  [2.159,2.279,-.777,.32,.282,.312,.448],
  [2.59,3.49,-1.799,.317,.432,.436,-.32],
  [2.362,2.953,-1.345,.246,.226,.221,.754],
  [2.875,3.827,-1.933,.226,.231,.313,.612],
]

function lithology(light: WaterLight) {
  const stone = new THREE.MeshStandardMaterial({roughness: .8})
  const relief = erosionMap(light.uField.value)
  stone.name = 'Ferruginous stone · seep and liverwort'
  stone.customProgramCacheKey = () => 'montane-basalt'
  stone.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,light,{uErosion:{value:relief}})
    shader.vertexShader = /* glsl */`
      attribute vec4 stratum;
      varying vec4 vRock;
      varying vec3 vSite, vFace;
    ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      vSite = position;
      vFace = normal;
      vRock = stratum;
    `)
    shader.fragmentShader = /* glsl */`
      ${common}
      ${scatter}
      uniform sampler2D uErosion;
      varying vec4 vRock;
      varying vec3 vSite, vFace;

      vec4 weathered(vec3 p) {
        vec3 w = vFace*vFace;
        w *= w;
        return (w.x*texture2D(uField,p.zy) + w.y*texture2D(uField,p.xz)
             + w.z*texture2D(uField,p.xy)) / max(.001,w.x+w.y+w.z);
      }
      vec3 eroded(vec3 p, float grain) {
        vec3 w = vFace*vFace;
        w *= w;
        vec4 tx = texture2D(uErosion,p.zy)*2.-1.;
        vec4 ty = texture2D(uErosion,p.xz)*2.-1.;
        vec4 tz = texture2D(uErosion,p.xy)*2.-1.;
        vec2 x = mix(tx.yx,tx.wz,grain);
        vec2 y = mix(ty.xy,ty.zw,grain);
        vec2 z = mix(tz.xy,tz.zw,grain);
        return (w.x*vec3(0.,x) + w.y*vec3(y.x,0.,y.y) + w.z*vec3(z,0.)) / max(.001,w.x+w.y+w.z);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      vec3 site = vSite;
      site.y += .14*site.x - .075*site.z;
      vec4 folds = weathered(site*vec3(.55,1.32,.61));
      vec4 veins = weathered(site*1.74 + folds.arg*.033);
      vec4 grit = weathered(site*4.8 + veins.rag*.021);
      float crack = 1.0 - smoothstep(.001,.043+fwidth(veins.g)*.3,
                         abs(folds.r + .27*(veins.g-.48) + .21*(folds.g-.45) - .473));
      float speck = max(grit.b,veins.b);
      float fissure = smoothstep(.28,.65,folds.g*.75 + veins.g*.25);
      float peat = smoothstep(.25,.57,vRock.g + (folds.g-.5)*.81 + (veins.g-.5)*.62 + (grit.b-.5)*.33);
      float wet = min(1., vRock.b + uRain*.46);
      float oxidized = smoothstep(.23,.94,folds.a*.58 + folds.g*.34 + vRock.a*.34-.1);
      vec3 cliff = mix(vec3(.052,.057,.058), vec3(.115,.075,.046), oxidized);
      cliff *= (.38 + fissure*.6 + (speck-.5)*.63 + (grit.g-.5)*.35);
      cliff *= (1.0-.65*wet) * (1.-.55*crack);
      cliff += vec3(.128,.134,.12) * smoothstep(.897,.992,speck) * (.3+veins.r) * (1.-wet*.57);
      vec3 lichen = mix(vec3(.015,.034,.006), vec3(.117,.204,.031),
                         smoothstep(.16,.95,grit.g*.51+veins.a*.65+.12*(grit.b-.5)));
      lichen *= .24 + .7*grit.b + .33*(folds.a+veins.g-.42);
      diffuseColor.rgb = vRock.r * mix(cliff, lichen, peat);
    `).replace('#include <roughnessmap_fragment>', /* glsl */`
      float roughnessFactor = clamp(mix(.81,.346,wet) + (folds.g-.5)*.22 + (veins.g-.5)*.21
          + (speck-.5)*.09 + peat*.35, .253, .97);
    `).replace('#include <normal_fragment_maps>', /* glsl */`
      vec3 slopes = .53*eroded(site*vec3(.55,1.32,.61),.02);
      slopes += (.26+peat*.42)*eroded(site*1.74+folds.arg*.033,.36);
      slopes += (.13+peat*.29)*eroded(site*4.8+veins.rag*.021,.71);
      vec3 N = normalize(vFace);
      normal = mat3(viewMatrix)*normalize(N + slopes - N*dot(slopes,N));
    `).replace('#include <opaque_fragment>', /* glsl */`
      outgoingLight *= .18+.82*vRock.r;
      // The bright sheets of water are also soft local light sources. Their
      // reflection in the thin film over the rock ripples as the seep drains.
      float slot = 1.-smoothstep(.34,1.31,length((vSite.xz-vec2(2.84,-.56))*vec2(.91,.8)));
      float bounce = slot*wet*smoothstep(1.09,1.31,vSite.y)*(1.-smoothstep(3.,3.45,vSite.y));
      if (bounce>.001) {
        vec2 st = vec2(vSite.x + vSite.z*.43, vSite.y);
        st.x += .048*(folds.g-.5)+.019*(veins.a-.5);
        vec4 runnel = texture2D(uField, st*vec2(1.86,.52)+vec2(.0,.167*uClock));
        float ripple = (runnel.g-.5)*.49 + (runnel.r-.5)*.27;
        vec3 n = normalize(N + slopes - N*dot(slopes,N) + vec3(ripple*.29,ripple,0.));
        vec3 view = normalize(cameraPosition-vSite);
        vec3 refl = reflect(-view,n);
        float shine = smoothstep(.47,.96,refl.z+.22*ripple);
        float glint = (1.-smoothstep(.0,.036,abs(abs(refl.x+.24*ripple)-.58))) * shine;
        float scatterGain = (.005 + .01*grit.b + shine*.022 + glint*.205)*(.57+.86*runnel.g);
        outgoingLight += bounce * (.2+.8*vRock.r) * skysheen() *
            (cliff*.48 + (1.-.55*crack)*(1.-.86*peat)*scatterGain);
      }
      #include <opaque_fragment>
    `)
  }
  return stone
}

function stoneData(seed: number) {
  const rand = random(seed)
  const outcrops = ledges.slice()
  // A scree fan rather than an even necklace of pebbles.
  for (let i=0; i<151; i++) {
    const x = .9 + rand()*4.6, z = -.87 + rand()*3.65
    const edge = poolEdge(x,z)
    if (edge>.015 || edge<-.51 || z>2.66 || (z>1.3 && rand()>.56)) continue
    const r = .043 + rand()**2*.162
    outcrops.push([x,floorY(x,z)+.017,z,r,r*(.6+rand()*.36),r*(.58+rand()*.47),rand()*6.28])
  }
  for (let i=0;i<34;i++) {
    const side = i%2===0
    const x = side ? 1.4+rand()*.68 : 3.63+rand()*.97
    const z = rand()*.59 - .37, r = .044+rand()**2*.17
    outcrops.push([x,floorY(x,z)+.044,z,r,r*.86,r*.91,rand()*3])
  }
  // Thin, water-polished shelves beneath the convex lips of the individual
  // streams. The last coordinate fixes the dip of each shelf.
  outcrops.push(
    [2.738,3.002,-1.224,.542,.114,.221,.287,.18],
    [2.822,3.016,-1.423,.461,.119,.265,.321,.17],
    [2.246,2.459,-.728,.196,.092,.183,.334,.19],
    [3.253,2.63,-.849,.296,.092,.214,.24,-.191],
    [3.616,1.584,-.206,.321,.115,.248,-.15,-.099]
  )
  const pos:number[] = [], idx:number[] = [], owners:number[] = []
  const proxies = outcrops.map(([x,y,z,rx,ry,rz,yaw]) =>
    ({x,y,z,rx,ry,rz,c:cos(yaw),s:sin(yaw),bound:max(rx,ry,rz)}))
  for (let id=0;id<outcrops.length;id++) {
    const {x,y,z,rx,ry,rz,c,s,bound} = proxies[id]
    const ledge = outcrops[id][7] !== undefined
    // Narrow splash-polished cleft visible between the two lower falls.
    const seep = x>2.21 && x<3.31 && y>1.3 && z>-.76 && bound>.29
    const step = seep ? 22 : bound>.69 ? 10 : bound>.32 ? 8 : bound>.21 ? 6 : 3
    const hard = ledge ? 7 : 3.1+rand()*2.2
    const skew = (rand()-.5)*.25
    const shear = rand()*.31-.12
    const dip = -.09 + rand()*.19
    const lift = rand()*.28-.16
    const phase = rand()*19
    const scale = min(1,bound*2)
    const grid = new Int32Array((step+1)**3)
    const planes = Array.from({length:8},(_,j) => {
      const a = (j%4)*1.57 + rand()*1.37
      const k = .74+rand()*.2
      return [cos(a)*k, sin(a)*k, sqrt(1-k*k)*(j<4 ? -1:1), .97+rand()*.22]
    })
    function vertex(i:number,j:number,k:number) {
      const slot = ((i*(step+1))+j)*(step+1)+k
      if (grid[slot]!==0) return grid[slot]-1
      let u = i/step*2-1, v = j/step*2-1, w = k/step*2-1
      // An eroded block is the intersection of several fracture planes
      // and a rounded anisotropic hull, sampled continuously across all faces.
      let h = pow(pow(abs(u),hard)+pow(abs(v),hard)+pow(abs(w),hard),1/hard)
      for (const [a,b,d,f] of planes) h = max(h,(a*u+b*w+d*v)/f)
      const fracture = sin(17*u+phase*.6+3*w)*sin(13*v+9*w+phase) +
        sin(6*w+5*v)*sin(4*u-2.7*v+phase)*1.12 + .51*sin(19*v+phase+8*w+4*u)
      const l = (1 + fracture*(ledge?.022:.033))/h
      u *= l; v *= l; w *= l
      const a = rx*(u+skew*v+.044*sin(w*3+phase)), b = rz*(w+shear*v*.55)
      const terrain = .029*sin(12*u+phase+4*w)*sin(7*w+phase+3*u) + .013*sin(23*w+phase-7*v)
      const pitch = outcrops[id][7] ?? 0
      const py = y+ry*v + pitch*a + (ledge ? .18:1)*(dip*a+lift*b+terrain*scale)
      const px = x+a*c+b*s, pz = z+b*c-a*s
      pos.push(px,py,max(-Z+.015,pz))
      const owner = owners.push(id)
      grid[slot] = owner
      return owner-1
    }
    for (let face=0;face<6;face++) {
      const edge = face%2===1 ? step:0
      const p = (i:number,j:number) => face<2 ? vertex(edge,i,j) : face<4 ? vertex(j,edge,i) : vertex(i,j,edge)
      for (let i=0;i<step;i++) for (let j=0;j<step;j++) {
        const a=p(i,j),b=p(i+1,j),c=p(i+1,j+1),d=p(i,j+1)
        if (edge===step) idx.push(a,b,d,b,c,d)
        else idx.push(a,d,b,b,d,c)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal')
  const strata = new Float32Array(owners.length*4)
  const foliage: Array<[number,number,number,number,number]> = []
  const tones = outcrops.map(()=>rand())
  for(let i=0; i<owners.length; i++) {
    const x = pos[i*3], y = pos[i*3+1], z = pos[i*3+2], ny = normals.getY(i)
    let occlusion = 1
    // Bake indirect occlusion between adjoining pieces before adding moss.
    for(let id=0; id<proxies.length; id++) {
      if (owners[i]===id) continue
      const b = proxies[id]
      const dx = x-b.x, dy = y-b.y, dz = z-b.z
      if (abs(dx)>b.bound*1.58+.18 || abs(dy)>b.ry+.23 || abs(dz)>b.bound*1.58+.18) continue
      const qx = (dx*b.c-dz*b.s)/b.rx, qy = dy/b.ry, qz = (dz*b.c+dx*b.s)/b.rz
      const r = (sqrt(sqrt(qx**4 + qy**4 + qz**4))-1)*b.bound
      occlusion *= .36 + .64*smooth(-.11,.195,r)
    }
    const proximity = sqrt(((x-2.74)/.96)**2 + (max(0,z+.31)*1.32)**2)
    const exposure = clamp((ny+.5)*.65 + .182*sin(z*11+x*13)*cos(y*8+x) + .16*sin(x*5-z*12+y*9))
    const splash = (1-smooth(.26,1.43,proximity))*smooth(-2.51,-1.47,z)
    const wet = .23+.74*max(splash,1-smooth(WATER-.02,WATER+.72,y)) + .11*cos(5.5*x+3*y+z)
    const moss = exposure*smooth(WATER+.024,WATER+.37,y)*(1-splash*.87)
    const ao = clamp(occlusion*(.67+.33*smooth(-.49,.22,ny))*(.4+.6*smooth(-.03,.21,y-floorY(x,z))),.06,1)
    strata.set([ao, moss, clamp(wet), tones[owners[i]]],i*4)
    if (ny>.43 && ao>.47 && y>WATER+.26 && proximity>.91 && z>-2.37 && z<.21) {
      const importance = (.58+rand()*.42)*(.51+exposure*.5)*ao
      foliage.push([x,y-.025,z,clamp(.24+rand()*.49,.15,.7),importance])
    }
  }
  geometry.setAttribute('stratum',new THREE.BufferAttribute(strata,4))
  const planting: Planting[] = []
  foliage.sort((a,b)=>b[4]-a[4])
  for (const [x,y,z,r] of foliage) {
    if (planting.length>=33) break
    if (planting.some(([cx,cy,cz,cr])=> (x-cx)**2+(y-cy)**2+(z-cz)**2 < (.155+(cr+r)*.23)**2)) continue
    planting.push([x,y,z,r])
  }
  // Carry the ledges away from the back glass to leave a cool, narrow
  // crevice. A single continuous warp keeps the joints between rocks.
  const points=geometry.getAttribute('position')
  for(let i=0;i<points.count;i++){
    const z=-points.getZ(i)-2.11
    if(z>0)points.setZ(i,-2.11-z/(1+.916*z))
  }
  geometry.computeVertexNormals()
  return {geometry, planting}
}

export function populateCrags(rocks: THREE.BufferGeometry,seed:number,moss:MossGarden) {
  const rand = random(seed)
  const attrs = rocks.attributes, idx = rocks.index!.array
  const p = attrs.position, n = attrs.normal, f = attrs.stratum
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const start = new THREE.Vector3(), dir = new THREE.Vector3(), tangent = new THREE.Vector3()
  const dark = new THREE.Color(0x638825), gold = new THREE.Color(0xadbf4b)
  const tone = new THREE.Color()
  for(let j=0;j<idx.length;j+=3) {
    const i=idx[j], u=idx[j+1], v=idx[j+2]
    const rear = n.getZ(i)<-.24 && p.getZ(i)<-2.1
    const strength = (f.getY(i)+f.getY(u)+f.getY(v))/3+(rear?.134:0)
    if (strength<.31 || (!rear && n.getZ(i)<-.62) || f.getX(i)<.53) continue
    a.fromBufferAttribute(p,i); b.fromBufferAttribute(p,u).sub(a); c.fromBufferAttribute(p,v).sub(a)
    const area = tangent.crossVectors(b,c).length()*.5
    const count = Math.floor(area*810*smooth(.365,.84,strength) + rand())
    for(let k=0;k<count;k++) {
      const w = sqrt(rand()), l = w*rand()
      start.copy(a).addScaledVector(b,w-l).addScaledVector(c,l)
      // The second chute scours its landing shelf bare.
      if((start.x-3.54)**2+(start.z+.07)**2+(.71*(start.y-1.7))**2<.234**2)continue
      dir.fromBufferAttribute(n,i).multiplyScalar(1-w)
      dir.addScaledVector(tangent.fromBufferAttribute(n,u),w-l)
      dir.addScaledVector(tangent.fromBufferAttribute(n,v),l)
      dir.y += .41
      dir.normalize()
      const lum = (.58+.49*rand())*f.getX(i)*smooth(.24,.56,dir.y+.21)
      if(lum<.12)continue
      tone.copy(dark).lerp(gold,rand()**2*.84).multiplyScalar(lum)
      start.addScaledVector(dir,-.006)
      moss.shoot(start.x,start.y,start.z,.015+rand()**2*.029,tone,dir)
    }
  }
}

export function buildCliff(seed:number, light:WaterLight) {
  const {geometry,planting} = stoneData(seed)
  const rock = new THREE.Mesh(geometry,lithology(light))
  rock.receiveShadow = rock.castShadow = true
  rock.name = 'The hanging spring'
  return {rock,planting}
}
