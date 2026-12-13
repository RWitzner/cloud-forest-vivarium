import * as THREE from 'three'
import { clamp, floorY, poolEdge, random, WATER, Z } from '../terrain'
import { common, FACE, finish, scatter, surface, type WaterLight } from './field'

const waveSlots = 18, dropLifetime = .315, wakeLifetime = 1.8, dropThreshold = .3

const wave = /* glsl */`
  float lift(vec2 p) {
    vec2 d = p-vec2(2.45,.077);
    float r = length(d*vec2(.72,1.));
    float spray = exp(-3.1*dot(d*vec2(.78,1.53), d*vec2(.78,1.53)));
    float a = uClock*6.37, b = uClock*10.83;
    float height = .0069*sin(17.39*r-a)*exp(-r*.53) + .00275*sin(22.5*p.y+7.13*p.x-b);
    height += .00198*sin(11.6*(p.x+p.y)-a*.42);
    height += spray*(.029+.034*sin(p.x*34.7-b)*sin(32.4*p.y+a*1.41));
    return height*(1.+.38*uRain);
  }
`

const poolVertex = /* glsl */`
  ${common}
  ${wave}
  attribute vec4 details;
  varying vec3 vSurface;
  varying vec2 vDepth;
  void main() {
    vec3 p = position;
    p.y += lift(p.xz)*smoothstep(.0,.143,details.x);
    p.y += (1.-smoothstep(.0,.057,details.x))*.006;
    vSurface = p;
    vDepth = details.xy;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`

const poolFragment = /* glsl */`
  ${common}
  ${scatter}
  varying vec3 vSurface;
  varying vec2 vDepth;
  uniform vec4 uWake[${waveSlots}];
  uniform int uActive;
  uniform mat4 uMatrix;
  uniform sampler2D uReflection;
  uniform float uHasMirror;

  vec3 hash23(vec2 p) {
    vec3 h = fract(p.xyx * vec3(.1031,.1123,.0973));
    h += dot(h,h.yzx+33.33);
    return fract((h.xxy+h.yzz)*h.zyx);
  }

  // A sparse field of expanding wave packets. Each drop has its own origin,
  // impact time and wavelength. The inner trough darkens after the first ring.
  vec3 raindrop(vec2 st, float speed) {
    vec3 cell = hash23(floor(st));
    float clock = uClock*speed*(.67+.75*cell.x)+cell.z;
    vec3 h = hash23(floor(st)+vec2(1.751,2.127)*mod(floor(clock),769.));
    vec2 off = fract(st)-.5-(h.xy-.5)*.284;
    float d = length(off);
    float t = fract(clock);
    float x = d - sqrt(t)*.393;
    float spread = (1.-smoothstep(.15,.80,t))*(1.-smoothstep(.29,.357,d));
    float n = sin(x*(83.+h.y*28.))*exp(-491.*x*x)*spread*(.29+.79*h.z);
    float bead = (1.-smoothstep(.0,.048,d)) * (1.-smoothstep(.02,.16,t));
    return vec3(n*off/max(.001,d),bead);
  }

  // Scattered light from the broken canopy, plus a reflection of the
  // waterfall where the reflected ray crosses the face of the cliff.
  vec3 grove(vec3 p, vec3 r) {
    vec2 uv = r.xz/max(.38,r.y+.26) + p.xz*.127;
    vec4 leaves = texture2D(uField,uv*.43);
    vec4 boughs = texture2D(uField,uv*.173+leaves.ga*.022);
    float sky = smoothstep(.47,.725,leaves.g*.58+leaves.a*.12+boughs.r*.30);
    float opening = clamp(r.y*1.41+.36,0.,1.);
    vec3 grove = skysheen()*mix(vec3(.005,.011,.008),vec3(.078,.106,.037),leaves.r*boughs.a);
    grove += opening * sky * mix(vec3(.046,.089,.092),vec3(.41,.44,.28),boughs.r)*skysheen();
    float t = (p.z+.48)/max(.001,-r.z);
    vec3 q = p + r*t;
    float side = abs(q.x-2.51-.16*(q.y-1.6));
    float spill = (1.-smoothstep(.20,.55,side)) * (1.-smoothstep(2.94,3.37,q.y));
    spill += .29*(1.-smoothstep(.06,.22,abs(q.x-3.397)))*(1.-smoothstep(1.59,2.1,q.y));
    spill *= smoothstep(.91,1.27,q.y)*smoothstep(.08,.51,-r.z)*step(0.,t);
    vec4 lines = texture2D(uField,vec2(q.x*1.82,q.y*.16+uClock*.39));
    return mix(grove,skysheen()*(.07+.45*lines.g+.27*lines.r),spill*.86);
  }

  void main() {
    vec2 p = vSurface.xz;
    float depth = max(.001,vDepth.x);
    vec3 V = normalize(cameraPosition-vSurface);
    vec2 d = p-vec2(2.451,.077);
    vec2 branch = p-vec2(3.414,.289);
    vec2 fan = p-vec2(2.054,.036);
    d.y -= .062*uRain;
    float r = length(d*vec2(.73,1.));
    vec2 drift = d/max(length(d),.001);
    float current = exp(-r*.82);
    vec4 broad = texture2D(uField,p*.44 + uClock*vec2(-.031,-.059));
    vec4 small = texture2D(uField,p*.97 + uClock*vec2(.066,-.129) + broad.ga*.057);
    vec4 grain = texture2D(uField,p*2.35 + uClock*vec2(.092,-.421) + broad.ag*.175);
    float dist = r + .067*(broad.g-.47) + .021*(small.g-.47);
    vec2 wave = drift * (.074*cos(17.39*dist-uClock*6.37) + .036*sin(36.16*dist-uClock*9.41));
    wave += vec2(.15,1.)*.016*cos(p.y*22.5+p.x*7.13-uClock*10.83);
    float mist = exp(-dot(d*d,vec2(3.74,9.3))) + .71*exp(-dot(branch*branch,vec2(31.,31.)))
                + .51*exp(-dot(fan*fan,vec2(19.,23.)));
    vec2 slopes = (broad.ra-.5)*.056 + (small.ag-.5)*.037 + wave*current;
    slopes += (grain.ra-.5)*(.017+mist*.37+.028*uRain);
    float bead=0.;
    if (uRain>.001) {
      vec2 rainCoord = p + .0034*small.rg + .005*broad.ga;
      vec3 rain = raindrop(rainCoord*2.05,.96) + raindrop(rainCoord.yx*2.814+.416,1.3).yxz
                + raindrop(rainCoord*3.13+vec2(.071,.519),1.11);
      slopes += rain.xy*.146*uRain;
      bead = rain.z*uRain;
    }
    for (int i=0;i<${waveSlots};i++) {
      if(i>=uActive) break;
      vec4 event = uWake[i];
      vec2 off = p-event.xy;
      float rr = dot(off,off);
      if (event.w<=${dropThreshold}) {
        // The small capillary rings disperse before they can reach the far bank.
        if (rr>.051) continue;
        float radius = sqrt(rr);
        float x = radius - event.z*.57;
        float a = 1.-smoothstep(.056,${dropLifetime},event.z);
        float front = cos(164.*x)*exp(-1248.*x*x)*event.w*a;
        slopes += off/max(.001,radius)*front*.42;
        bead += (1.-smoothstep(.0,.00083,rr))*(1.-smoothstep(.0,.059,event.z));
      } else {
        float radius = sqrt(rr);
        float x = radius-event.z*.93;
        float a = 1.-smoothstep(.91,${wakeLifetime},event.z);
        slopes += off/max(.001,radius)*cos(51.*x)*exp(-42.*x*x-1.5*event.z)*event.w*.36*a;
      }
    }
    slopes *= smoothstep(.0,.053,depth);
    vec3 N = normalize(vec3(-slopes.x,1.,-slopes.y));
    vec3 R = reflect(-V,N);
    float angle = clamp(abs(dot(V,N)),0.,1.);
    float reflection = .037+.896*pow(1.-angle,4.27);
    vec3 image = grove(vSurface,R);
    if(uHasMirror>.5) {
      // Project in world units so that the distortion rotates with the viewer.
      vec4 clip = uMatrix*vec4(vSurface-vec3(slopes.x*.71,slopes.y*1.15,slopes.y*.41),1.);
      vec2 uv = clip.xy/max(1e-5,clip.w);
      vec2 edge = smoothstep(vec2(.0),vec2(.036),min(uv,1.-uv));
      image = mix(image,texture2D(uReflection,uv).rgb,edge.x*edge.y*.91);
    }
    float shade = mix(.21,1.,uDay)*(1.-.33*uRain);
    float column = depth / max(.53,abs(V.y));
    vec3 tannin = mix(vec3(.055,.027,.008),vec3(.004,.016,.013),smoothstep(.03,.61,column));
    tannin *= shade*(.61+.52*broad.a);
    vec3 body = mix(tannin,image,clamp(.065+.976*reflection,0.,.99));
    vec3 ray = normalize(vec3(uPath.x,1.,uPath.y));
    float streak = max(0.,dot(ray,R));
    float glow = pow(streak,17.)*(.018+.12*broad.g);
    float sparkle = 1.53*pow(streak,318.)*(.13+.87*small.r);
    body += sunglint()*(glow+sparkle)*(.66+reflection);
    body += skysheen()*(bead*.57+.12*min(1.,mist));

    // Air is entrained in two plumes, then breaks up into drifting patches.
    vec2 path = vec2(p.x+.17*sin(p.y*5.7),p.y-uClock*.173);
    vec4 curls = texture2D(uField,path*.81 + broad.rg*.164);
    vec4 bubbles = texture2D(uField,path*1.82 + curls.ga*.142 + vec2(0.,-uClock*.13));
    float fizz = smoothstep(.21,.968,mist+.87*(curls.g-.47)+.41*(bubbles.b-.5));
    float raft = smoothstep(.61,.85,bubbles.g*.47+curls.a*.28+curls.g*.25);
    float fleck = raft * smoothstep(.34,.85,bubbles.b) * min(1.,current*1.67);
    float foam = clamp(fizz*(.63+.59*bubbles.g)+fleck,0.,.97);
    body = mix(body,skysheen()*(.193+.39*curls.r+.26*grain.b),foam);

    float transmittance = exp(-2.78*column);
    float alpha = 1. - transmittance*(1.-foam)*(1.-reflection);
    alpha = max(alpha,min(.98,.15+glow*1.91+sparkle+bead));
    gl_FragColor = vec4(body,alpha);
    ${finish}
  }
`

const windowVertex = /* glsl */`
  ${common}
  ${wave}
  attribute vec4 details;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vec3 p = position;
    p.y += (lift(p.xz)*smoothstep(.0,.143,details.x)+.006*(1.-smoothstep(.0,.057,details.x)))*uv.y;
    vUv = uv;
    vDepth = details.x;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`

const windowFragment = /* glsl */`
  ${common}
  ${scatter}
  uniform sampler2D uMeniscus;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    float depth = (1.-vUv.y)*vDepth;
    vec2 p = vec2(vUv.x,depth);
    vec4 swirls = texture2D(uField,p*vec2(.82,1.36)+vec2(.047,-.053)*uClock);
    vec4 silt = texture2D(uField,p*vec2(1.43,2.4)+vec2(-.008,.021)*uClock+swirls.ga*.046);
    vec2 air = texture2D(uMeniscus,vec2((p.x-2.)/3.,p.y*3.555556)).rg;
    float film = 1.-smoothstep(.00,.061,depth);
    float glow = (.56*swirls.g+.44*silt.g)*film;
    vec3 color = mix(vec3(.022,.038,.023),vec3(.067,.041,.013),swirls.a);
    color *= (.27+.99*exp(-8.*depth)) * (.52+.6*silt.g);
    color += vec3(.115,.19,.181)*glow*.42;
    float speck = smoothstep(.93,.99,silt.b) * smoothstep(.58,.8,silt.g);
    color *= 1.-air.r*.72;
    color += vec3(.48,.57,.45)*(.18*speck+.84*air.g);
    color += vec3(.28,.31,.26)*(1.-smoothstep(.001,.009,depth))*(.21+swirls.r);
    float alpha = min(.98,.59+.29*exp(-2.98*depth)+air.r*.26);
    gl_FragColor = vec4(color*skysheen(),alpha);
    ${finish}
  }
`

// A single irregular meniscus spans the whole window. Air gets trapped in
// clusters under the glass; two channels hold extinction and rim light.
function airPockets(seed:number) {
  const rand = random(seed)
  const w = 1536, h = 144, data = new Uint8Array(w*h*2)
  for(let cluster=0;cluster<113;cluster++) {
    const cx = rand()*w, cy = 1+rand()**3*23, spread = 3+rand()**2*46
    const count = 6+rand()**2*68
    for(let b=0;b<count;b++) {
      const x = cx + (rand()-.5)*spread
      const y = cy - Math.log(Math.max(.001,rand()))*spread*.213
      const radius = .43+rand()**5*3.35+(rand()<.012 ? 2.61 : 0)
      const x0 = Math.max(0,Math.floor(x-radius-1)), x1 = Math.min(w,Math.ceil(x+radius+1))
      const y0 = Math.max(0,Math.floor(y-radius-1)), y1 = Math.min(h,Math.ceil(y+radius+1))
      for(let j=y0;j<y1;j++) for(let i=x0;i<x1;i++) {
        const u=(i+.5-x)/radius, v=(j+.5-y)/radius
        const r = Math.sqrt(u*u+v*v), coverage = clamp((1-r)*radius+.5)
        const rim = Math.exp(-19*(r-.844)**2)
        const flare = Math.exp(-9*((u+.34)**2+(v+.397)**2))+.28*rim*(1+v)
        const k = (j*w+i)*2
        data[k] = Math.max(data[k],coverage*254)
        data[k+1] = Math.max(data[k+1],clamp(coverage*flare)*254)
      }
    }
  }
  const tex = new THREE.DataTexture(data,w,h,THREE.RGFormat)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

function cutaway(light:WaterLight,seed:number) {
  const pos:number[] = [], idx:number[] = [], uv:number[] = [], info:number[] = []
  for(let i=0;i<=190;i++) {
    const x = 1.9+i*.018
    const base = floorY(x,Z)
    const depth = WATER-base
    pos.push(x,Math.min(WATER,base-.009),FACE,x,WATER,FACE)
    uv.push(x,0,x,1)
    info.push(depth,0,0,0,depth,0,0,0)
    if(i>0 && depth>-.022) {
      const k = i*2
      idx.push(k-2,k,k+1,k-2,k+1,k-1)
    }
  }
  const material = new THREE.ShaderMaterial({
    uniforms: {...light,uMeniscus:{value:airPockets(seed)}},
    vertexShader:windowVertex,fragmentShader:windowFragment,transparent:true
  })
  return surface(pos,uv,info,idx,material,'Blackwater · waterline',3)
}

function duckweed(seed:number,light:WaterLight) {
  const rand = random(seed)
  const pos:number[] = [], color:number[] = [], index:number[] = []
  const green = new THREE.Color(0x334614), yellow = new THREE.Color(0x938231)
  const pigment = new THREE.Color()
  // Small rafts trapped in quiet eddies near the two banks.
  const clusters = [
    [1.587,1.205,.151,18],[1.349,1.487,.104,10],[4.51,1.78,.154,16],
    [4.705,2.032,.094,8],[4.34,2.13,.14,9],[4.67,.67,.141,21],[2.25,2.472,.15,9]
  ]
  for (const [cx,cz,size,count] of clusters) {
    const centers:number[][] = []
    for (let i=0;i<count;i++) {
      const angle = rand()*6.28, r = size*Math.sqrt(rand())
      const x = cx+Math.cos(angle)*r, z = cz+Math.sin(angle)*r
      const length = .011+rand()**1.6*.027
      if (poolEdge(x,z)>-.04 || centers.some(([a,b,h])=>(x-a)**2+(z-b)**2<(.64*(length+h))**2)) continue
      centers.push([x,z,length])
      pigment.copy(green).lerp(yellow,rand()**2*.79).multiplyScalar(.56+rand()*.65)
      const yaw = rand()*6.28, sx = Math.cos(yaw), sz = Math.sin(yaw)
      const origin = pos.length/3, base = WATER+.0028
      const notch = .42+rand()*.65
      pos.push(x,base,z)
      color.push(pigment.r*.59,pigment.g*.52,pigment.b*.3)
      for(let j=0;j<12;j++) {
        const a = j*Math.PI/6, v = Math.cos(a), w = Math.sin(a)
        const u = v*length*(j===0?notch:1), l = w*length*(.71+v*.11)
        pos.push(x+sx*u-sz*l,base+length*(.15+.094*v+.042*rand()),z+sz*u+sx*l)
        const tone = .86+(j%2)*.28+.3*v
        color.push(pigment.r*tone,pigment.g*tone,pigment.b*tone)
        index.push(origin,origin+1+(j+1)%12,origin+1+j)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3))
  g.setIndex(index)
  g.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({roughness:.36,vertexColors:true,side:THREE.DoubleSide})
  mat.customProgramCacheKey = ()=>'water-leaves'
  mat.onBeforeCompile = shader=>{
    Object.assign(shader.uniforms,light)
    shader.vertexShader = common + wave + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      transformed.y += lift(position.xz);
      transformed.xz += vec2(.004*sin(uClock+position.z),.006*cos(uClock*.68+position.x));
    `)
  }
  const mesh = new THREE.Mesh(g,mat)
  mesh.receiveShadow = true
  mesh.name = 'Duckweed'
  return mesh
}

export function buildPool(seed:number,light:WaterLight) {
  const pos:number[] = [], idx:number[] = [], uv:number[] = [], info:number[] = []
  // Concentrate the grid where the jets hit. The long quiet ripples at the
  // window can use a much larger spacing than the irregular boils upstream.
  const nx = 100, nz = 89
  function spacing(frac:number, min:number, center:number, max:number) {
    const delta = min + frac*(max-min) - center
    const side = delta<0 ? center-min : max-center
    return center + delta*(.46+.54*Math.abs(delta)/side)
  }
  for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++) {
    const x = spacing(i/nx,.91,2.619,5.63), z = spacing(j/nz,-1.65,.149,FACE)
    const depth = WATER-floorY(x,Math.min(Z,z)), edge = poolEdge(x,z)
    pos.push(x,WATER,z)
    uv.push(x,z)
    info.push(depth,edge,0,0)
    if(j>0 && i>0) {
      const k = i+(nx+1)*j, a = k-nx-2
      if(Math.max(info[4*a],info[4*a+4],depth,info[4*k-4])>-.021) {
        idx.push(a,k-1,a+1,a+1,k-1,k)
      }
    }
  }
  const active = {value:0}
  const waves = Array.from({length:waveSlots},()=>new THREE.Vector4())
  const uniforms = {
    ...light, uWake:{value:waves}, uActive:active, uMatrix:{value:new THREE.Matrix4()},
    uReflection:{value:null as THREE.Texture | null},uHasMirror:{value:0}
  }
  const material = new THREE.ShaderMaterial({
    uniforms,vertexShader:poolVertex,fragmentShader:poolFragment,
    transparent:true, side:THREE.DoubleSide
  })
  const pool = surface(pos,uv,info,idx,material,'Blackwater · plunge pool',2)
  pool.add(cutaway(light,seed^0x7d1),duckweed(seed,light))
  function splash(x:number,z:number,strength=1) {
    if (poolEdge(x,z)>.183 || strength<=0) return
    // Reserve room for animal wakes even in a downpour. The finer spray is
    // already represented by the distributed capillary field in the shader.
    if (strength<=dropThreshold && active.value>=waveSlots-2) return
    if (active.value>=waveSlots) return
    waves[active.value++].set(x,z,0,Math.min(strength,2.5))
  }
  function update(dt:number) {
    for(let i=0;i<active.value;) {
      const ripple=waves[i]
      ripple.z+=dt
      if(ripple.z >= (ripple.w<=dropThreshold ? dropLifetime : wakeLifetime)) {
        waves[i]=waves[--active.value]
        waves[active.value]=ripple
      } else i++
    }
  }
  function setReflection(texture:THREE.Texture | null,matrix:THREE.Matrix4) {
    uniforms.uReflection.value = texture
    uniforms.uHasMirror.value = texture ? 1:0
    uniforms.uMatrix.value.copy(matrix)
  }
  return {pool,splash,update,setReflection}
}
