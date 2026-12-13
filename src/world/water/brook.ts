import * as THREE from 'three'
import { random, smooth, WATER } from '../terrain'
import { common, finish, scatter, surface, type WaterLight } from './field'

type Spill = {
  x:number, y:number, z:number, endX:number, endY:number, endZ:number,
  width:number, flight:number, runIn:number, tail:number, volume:number, pitch:number
}

// Flight is elapsed time, not distance down the rock. Currents passing over
// each lip accelerate, narrow and split before striking the pool below.
const spring:Spill = {
  x:3.229, y:3.809, z:-1.706, endX:2.842, endY:3.171, endZ:-1.266,
  width:.529, flight:.282, runIn:.39, tail:1.04, volume:.9, pitch:.137
}
const veil:Spill = {
  x:2.724, y:3.143, z:-1.034, endX:2.444, endY:WATER, endZ:.141,
  width:.968, flight:.492, runIn:.498, tail:.813, volume:1, pitch:.192
}
const split:Spill = {
  x:3.094, y:3.175, z:-1.043, endX:3.236, endY:2.745, endZ:-.746,
  width:.151, flight:.224, runIn:.28, tail:.72, volume:.51, pitch:-.24
}
const side:Spill = {
  x:3.234, y:2.744, z:-.627, endX:3.553, endY:1.705, endZ:-.097,
  width:.281, flight:.357, runIn:.225, tail:.734, volume:.495, pitch:-.208
}
const runoff:Spill = {
  x:3.541, y:1.712, z:.001, endX:3.414, endY:WATER, endZ:.289,
  width:.294, flight:.258, runIn:.172, tail:.764, volume:.64, pitch:-.186
}
const flick:Spill = {
  x:2.397, y:3.071, z:-.985, endX:2.28, endY:2.573, endZ:-.726,
  width:.22, flight:.25, runIn:.281, tail:.669, volume:.6, pitch:.27
}
const fan:Spill = {
  x:2.21, y:2.57, z:-.588, endX:2.113, endY:WATER, endZ:.129,
  width:.311, flight:.412, runIn:.248, tail:1.032, volume:.61, pitch:.21
}

const ribbonVertex = /* glsl */`
  ${common}
  attribute vec4 details;
  varying vec2 vFlow;
  varying vec4 vFlux;
  varying vec3 vSurface, vFace;
  void main() {
    vFlow = uv;
    vFlux = details;
    vFace = normal;
    vec3 p = position;
    float fall = smoothstep(-.16,1.04,uv.y);
    float t = uClock - uv.y*details.y;
    float phase = details.z + uv.x*details.w*5.03;
    vec4 whorl = texture2D(uField,vec2(phase*.127,t*.394));
    float wind = .48*sin(t*9.51+phase) + .25*sin(t*16.946-2.19*phase) + 2.4*(whorl.a-.5);
    p.x += (.009 + .036*fall)*wind + (uv.x-.5)*details.w*.123*uRain;
    p.y += .014*uRain + .006*sin(t*21.302+phase*1.52);
    p.z += (.008+.024*fall)*sin(t*14.312+phase*2.166)
         + .014*sin(phase*7.32+t*5.339) + .068*uRain*fall + .048*(whorl.r-.5);
    vSurface = p;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`

const ribbonFragment = /* glsl */`
  ${common}
  ${scatter}
  varying vec2 vFlow;
  varying vec4 vFlux;
  varying vec3 vSurface, vFace;
  void main() {
    float u = vFlow.x, v = vFlow.y;
    float spread = smoothstep(-.11,1.,v);
    float s = v*vFlux.y-uClock;
    float w = vFlux.w;
    float q = vFlux.z + u*w;
    vec4 billows = texture2D(uField,vec2(q*.574,s*.371));
    float path = q + .039*(billows.r-.5) + .052*(billows.a-.5)*spread;
    vec4 waves = texture2D(uField,vec2(path*1.382,s*1.087+q*.17));
    path += .018*(waves.g-.49) + .014*(waves.a-.5);
    vec4 threads = texture2D(uField,vec2(path*3.365,s*1.09)+waves.ra*.022);
    vec4 lace = texture2D(uField,vec2(path*4.22,s*3.48)+waves.rg*.035);
    vec4 spindrift = texture2D(uField,vec2(path*6.66,s*5.89)+threads.rg*.038);
    float strand = 1.-smoothstep(.12,.48,w);
    float fade = smoothstep(0.,.144+.31*strand,min(u,1.-u));
    float edge = (min(u,1.-u)-.052)*w + ((waves.g-.54)*.133+(lace.g-.5)*.046)*(.67+spread);
    float core = smoothstep(-.036,.138,edge);
    float flux = .39*billows.g + .31*waves.a + .30*threads.g;
    float ropes = .25*waves.r + .31*threads.g + .27*threads.a + .17*lace.g;
    float breakup = smoothstep(.361,.554,flux+.093*core-.061*spread+.048*strand);
    float incidence = abs(dot(normalize(vFace),normalize(cameraPosition-vSurface)));
    float edgeFade = fade * (1.-smoothstep(.989,1.061,v));
    edgeFade *= mix(.18,1.,smoothstep(.0,.41,incidence));
    float white = smoothstep(.313,.667,ropes + .22*(billows.r-.5) + .27*(spindrift.g-.51));
    float air = .58*smoothstep(-.372,-.142,v)*(1.-smoothstep(-.145,.187,v))
              + .96*smoothstep(.63,.998,v);
    float churn = clamp(.063+white*.89+.35*air+.109*uRain, .04,1.);
    float spark = pow(max(.0,threads.r*.48 + spindrift.r*.26 + lace.a*.26),8.);
    float seam = pow(smoothstep(.55,.817,threads.g*.73+waves.a*.27),4.);
    float glint = min(1.92, spark*3.58 + seam*.79);
    float bulk = (.198+.714*churn + .097*spread) * (.52 + .48*core + .274*strand);
    vec3 tint = mix(vec3(.18,.37,.31),vec3(.84,.941,.97),churn);
    vec3 outgoing = skysheen() * tint * bulk + sunglint() * glint*.73;
    float alpha = (.156 + .49*churn + .27*glint + .117*air) * (.41+.59*core+.098*strand);
    alpha *= mix(.103+.22*air,1.,breakup)*edgeFade*vFlux.x;
    alpha *= mix(1.,.61+.28*threads.g,strand);
    alpha *= smoothstep(-.45,-.12,v) + .1*uRain;
    gl_FragColor = vec4(outgoing,min(.94,alpha));
    ${finish}
  }
`

function ribbons(seed:number, light:WaterLight) {
  const rand = random(seed)
  const pos:number[] = [], uv:number[] = [], info:number[] = [], idx:number[] = []
  function add(p:Spill,cols:number,rows:number,phase:number) {
    const origin = pos.length/3, shift = rand()*6.28
    const before = Math.max(3,Math.floor(rows*.24))
    for (let j=-before;j<=rows;j++) {
      const t = j<0 ? j/before*.45 : j/rows*1.08
      const falling = Math.max(0,t), gathered = smooth(0, .66, falling)
      const width = p.width*(1+(p.tail-1)*gathered + Math.min(0,t)*.79 + .18*smooth(.62,.95,falling))
      const downstream = t<0 ? p.runIn*t/.45 : falling*(p.endZ-p.z)
        + (p===side?.107:.039)*Math.sin(falling*Math.PI)
      const speed = (.13+.87*gathered)
      for (let i=0;i<=cols;i++) {
        const u = i/cols
        const a = u*8.15*Math.min(1,p.width*1.72) + shift
        const braid = Math.sin(a*1.813)*.54 + .23*Math.cos(4.015*a) + .23*Math.sin(6.31*a)
        const bend = .071*Math.sin(a*.91)*p.width + .049*braid
        const x = p.x + falling*(p.endX-p.x) + width*(u-.5) + .028*braid*speed
        const y = p.y + (p.endY-p.y)*falling*falling + p.pitch*width*(u-.5)*(1-falling)
          + (1.-falling)*.021*braid + .013*Math.cos(u*6.4+t*2.3) - .056*smooth(-.04,-.43,t)
        const z = p.z + downstream + bend*(.45 + falling*.62) - .315*width*(u-.5)*(1.-falling*.73)
          + .029*speed*Math.sin(a*2.4+falling*1.16)
        pos.push(x,y,z)
        uv.push(u,t)
        info.push(p.volume,p.flight,phase,p.width)
        if (j<rows && i<cols) {
          const k = origin + (j+before)*(cols+1)+i
          idx.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2)
        }
      }
    }
  }
  add(spring,25,19,1.91)
  add(split,9,13,2.4)
  add(side,12,16,1.28)
  add(runoff,12,16,2.133)
  add(flick,9,13,.64)
  add(fan,17,19,1.7)
  add({...veil,x:2.742,z:-1.096,endX:2.409,endZ:-.051,width:.628,tail:1.04,volume:.529},24,27,.317)
  add(veil,48,35,1.418)
  const coreCount = idx.length
  // Secondary transparent filaments carry a different cadence than the film.
  for(let i=0;i<20;i++) {
    const sheet = i<4 ? spring : i<6 ? side : i<8 ? runoff : i<11 ? fan : veil
    const x = (rand()-.5)*sheet.width
    const width = .021 + sheet.width*(.043 + rand()**2*.094)
    add({...sheet,
      x:sheet.x+x, endX:sheet.endX+x*sheet.tail+(rand()-.5)*.223,
      y:sheet.y+sheet.pitch*x, z:sheet.z+.024-.315*x, endZ:sheet.endZ-.073+rand()*.233,
      width, tail:.61+rand()*.77, volume:.276+rand()*.33, flight:sheet.flight*(.91+rand()*.12)
    },4,13,rand()*4)
  }
  const material = new THREE.ShaderMaterial({
    uniforms: light, vertexShader:ribbonVertex, fragmentShader:ribbonFragment,
    transparent:true, depthWrite:false, side:THREE.DoubleSide
  })
  const flow = surface(pos,uv,info,idx,material,'The spring · split veil',4)
  flow.geometry.computeVertexNormals()
  // Resolve only the coherent flow into the depth buffer after blending.
  // This gives the lens a physical focal distance instead of that of the
  // underlying cliff, while the mist and wet edge remain fully transparent.
  const depth = new THREE.ShaderMaterial({
    uniforms: light,vertexShader: /* glsl */`
      ${common}
      attribute vec4 details;
      void main() {
        vec3 p = position;
        float fall = smoothstep(-.16,1.04,uv.y);
        p.z += uRain*.068*fall;
        p.x += (uv.x-.5)*(.057+.13*fall+.109*uRain*details.w);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
        // A broken edge carries less water. Let the effective focal plane
        // recede into the cliff through the spray instead of cutting it out.
        float side = min(uv.x,1.-uv.x)*details.w;
        float rim = 1.-smoothstep(.0,min(.141,.44*details.w),side);
        float foot = 1.-smoothstep(-.45,-.151,uv.y);
        float offset = max(rim*.309,foot*.52)-.027;
        gl_Position.z -= projectionMatrix[3][2]*offset/max(.05,gl_Position.w+offset);
      }
    `,transparent:true,colorWrite:false,
    side:THREE.DoubleSide,
    fragmentShader: /* glsl */`
      void main() {
        gl_FragColor = vec4(0.);
      }
    `
  })
  depth.forceSinglePass = true
  const volume = new THREE.BufferGeometry()
  // The lens resolves the mean phase of each stream, not the microripples.
  const mean = pos.slice()
  for(let i=0;i<pos.length/3;i++) {
    let sum=0, weight=0
    for(let j=Math.max(0,i-4);j<=i+4;j++) if(info[j*4+2]===info[i*4+2] && uv[i*2+1]===uv[j*2+1]) {
      const a=5-Math.abs(j-i)
      sum+=a*pos[j*3+2]; weight+=a
    }
    mean[i*3+2]=sum/weight
  }
  volume.setAttribute('position',new THREE.Float32BufferAttribute(mean,3))
  volume.setAttribute('uv',flow.geometry.attributes.uv)
  volume.setAttribute('details',flow.geometry.attributes.details)
  volume.setIndex(idx.slice(0,coreCount))
  const mask = new THREE.Mesh(volume,depth)
  mask.renderOrder = 7
  mask.name = 'Focal surface'
  flow.add(mask)
  return flow
}

const dropsVertex = /* glsl */`
  ${common}
  attribute vec4 launch, velocity, grain;
  varying vec2 vUv, vPatch;
  varying vec3 vLight;
  varying float vClose;
  void main() {
    float cycle = uClock / velocity.w + launch.w;
    float age = fract(cycle);
    float fall = age*velocity.w;
    vec3 p = launch.xyz + velocity.xyz*fall;
    float wind = floor(cycle)*1.726 + grain.y*18.57;
    if (grain.w<-3.5) {
      // Sample the state of the stream when this packet crossed the crest.
      // Neighbouring filaments share a pressure fluctuation but drift apart.
      float release = uClock-fall;
      float pressure = sin(11.37*release + launch.x*6.847 + launch.z*2.88);
      float eddy = sin(23.61*release + launch.x*31.61 - launch.z*6.99);
      p.x += (.012+.023*age)*pressure + .015*eddy + .006*sin(wind);
      p.z += .023*eddy + .037*age*cos(17.321*release+launch.x*24.82);
      p.z += (launch.y>2.66 && launch.y<2.86 ? .11:.04)*sin(3.14159265*age);
    } else {
      p.xz += .043*vec2(sin(wind),cos(wind*1.752));
    }
    p.y -= 8.4*fall*fall;
    p.z += .059*uRain;
    vec4 mv = modelViewMatrix*vec4(p,1.);
    vec3 direction = mat3(modelViewMatrix)*(velocity.xyz-vec3(0.,16.8*fall,0.));
    float speed = length(direction.xy);
    vec2 axis = direction.xy/max(.001,speed);
    vec2 across = vec2(axis.y,-axis.x);
    float radius = grain.x;
    float stretch = min(speed*.0032,6.*radius);
    vClose = 1.-smoothstep(.72,4.7,-mv.z);
    if(grain.w<-3.5) {
      radius *= .78 + .34*age;
      stretch = speed*(.011+.0036*grain.y);
    } else if(grain.w<0.) {
      radius *= .76+age*.71;
      stretch = min(speed*(grain.w<-2.5?.012:.009),4.*radius);
    } else {
      radius *= max(1.,-.074*mv.z);
      stretch *= 1.-vClose*(.70+.17*grain.y);
    }
    mv.xy += across*radius*position.x + axis*(radius+stretch)*position.y;
    vUv = uv-.5;
    float life = smoothstep(0.,.143,age)*(1.-smoothstep(.675,1.,age));
    if (grain.w<-3.5) life = smoothstep(0.,.059,age)*(1.-smoothstep(.927,1.,age));
    float sparkle = .8+.46*sin(age*12.7+grain.y*16.);
    vLight = vec3(life*grain.z,sparkle,grain.w);
    // Orient highlights toward the lid, independently of droplet velocity.
    vPatch = grain.w>=0. ? across*vUv.x+axis*vUv.y : vec2(grain.y, age*.15 + launch.w);
    gl_Position = projectionMatrix*mv;
  }
`

const dropsFragment = /* glsl */`
  ${common}
  ${scatter}
  varying vec2 vUv, vPatch;
  varying vec3 vLight;
  varying float vClose;
  void main() {
    float r = dot(vUv,vUv)*4.;
    float alpha;
    vec3 outgoing;
    if (vLight.z < -3.5) {
      vec4 eddy = texture2D(uField,vec2(vPatch.x*13.8,vPatch.y)+vUv*vec2(.085,.123));
      float tint = vPatch.x*vPatch.x;
      float glint = 1.-smoothstep(.01,.181,abs(vUv.x+eddy.g*.23));
      alpha = (1.-smoothstep(.0,.929,r+.17*(eddy.g-.5)))*vLight.x;
      outgoing = skysheen()*mix(vec3(.019,.059,.055),vec3(.69,.768,.797),tint)
               * (.76+.51*eddy.r) + sunglint()*(glint*glint*tint*.541);
    } else if (vLight.z < 0.) {
      vec4 eddy = texture2D(uField,vec2(vPatch.x*13.8,vPatch.y)+vUv*.184);
      float billow = eddy.g-.52;
      alpha = (1.-smoothstep(.0,.981,r+.43*billow)) * vLight.x;
      alpha *= vLight.z < -2.5 ? (.68+.63*eddy.a)*(1.-vClose*.67) : .82+.51*eddy.g;
      outgoing = skysheen()*(.239+.36*eddy.g+.09*eddy.r) + sunglint()*.052;
    } else {
      float glint = 1.-smoothstep(.001,.12,dot(vUv+vec2(.13,-.1),vUv+vec2(.13,-.1)));
      alpha = (1.-smoothstep(.18,.93,r))*vLight.x;
      outgoing = skysheen()*(.19+vLight.z*.29) + sunglint()*vLight.y*(.18+glint*1.74);
      // At macro distance the spray resolves into beads. Their upper arc
      // catches the skylight and a tiny caustic shows below the meniscus.
      vec2 uv = vPatch * 2.;
      float edge = 1.-smoothstep(.76,1.,r);
      float rim = smoothstep(.45,.94,r);
      float top = 1.-smoothstep(.04,.31,length(uv+vec2(.31,-.42)));
      float arc = (1.-smoothstep(.0,.22,abs(r-.47))) * smoothstep(.28,.65,-uv.y);
      vec3 bead = skysheen()*(.024+.33*rim+.14*max(uv.y,0.)) +
                  sunglint()*(.06+vLight.y)*(.74*arc+3.45*top);
      alpha = mix(alpha,edge*vLight.x*(.47+.36*rim+top+.92*arc),vClose);
      outgoing = mix(outgoing,bead,vClose);
    }
    gl_FragColor = vec4(outgoing,alpha);
    ${finish}
  }
`

function spray(seed:number, light:WaterLight) {
  const rand = random(seed)
  const launch:number[] = [], velocity:number[] = [], grain:number[] = []
  const pressure = random(seed^0xf193)
  // Dense filaments are proper ballistic trajectories with depth, separate
  // from the continuous film and elongated by their velocity at exposure.
  for(const p of [spring,veil,split,side,runoff,flick,fan]) {
    const ropes = p===veil ? 77 : p===spring ? 33 : p===fan ? 21 : 16
    for(let i=0;i<ropes;i++) {
      const offset = (pressure()-.5)*p.width*.918
      const x = p.x+offset
      const y = p.y+offset*p.pitch+.012
      const z = p.z-.315*offset+.016+(pressure()-.5)*.136
      const flight = Math.sqrt((y-p.endY+.008)/8.4)
      const drift = (p.endX+offset*p.tail-x)/flight + .24*(pressure()-.5)
      const speed = (p.endZ-z+.034)/flight + .56*(pressure()-.5)
      const lightness = pressure(), spread = .007+pressure()*.014
      const opacity = (.184+pressure()*.207)*p.volume
      const count = 4+Math.floor(flight*33)
      for (let j=0;j<count;j++) {
        launch.push(x,y,z,(j+pressure()*.67)/count)
        velocity.push(drift,-.019,speed,flight)
        grain.push(spread*(.71+pressure()*.53),lightness,opacity,-4)
      }
    }
  }
  function eject(x:number,y:number,z:number,dx:number,dy:number,dz:number,span:number,scale:number,
      medium=0, opacity=0) {
    launch.push(x,y,z,rand())
    velocity.push(dx,dy,dz,span)
    if (medium===0) grain.push(scale*(.0017+rand()**2*.0057),rand(),.16+rand()*.51,rand())
    else grain.push(scale,rand(),opacity,medium)
  }
  for(const p of [spring,veil,split,side,runoff,flick,fan]) {
    const count = p===veil ? 795 : p===spring ? 182 : 85
    // At impact coherent jets entrain air. Froth stays close to the slab,
    // finer aerosol tumbles away and the heavier beads hit the pool again.
    for(let i=0;i<count*.29;i++) {
      const mist = i%6===0
      const x = p.endX+(rand()-.5)*p.width*p.tail
      const z = p.endZ+(rand()-.45)*.212
      const a = rand()*6.28, speed = .24+rand()*.81
      const kick = (mist?1.36+rand()*1.93:.53+rand()*1.48)*(p===veil?1:.73)
      const radius = (mist?.091+rand()*.219:.014+rand()*.054)*(p===veil?1:.62)
      eject(x,p.endY+.025,z,Math.sin(a)*speed,kick,.24+Math.cos(a)*speed,kick/8.4,
        radius,mist?-2:-1,mist?.021+rand()*.033:.057+rand()*.16)
    }
    for(let i=0;i<count*.22;i++) {
      const t=.14+rand()*.65, span=p.flight*(1-t), offset=(rand()-.5)*p.width
      const x=p.x+(p.endX-p.x)*t+offset*(1.-t*.21)
      const y=p.y+(p.endY-p.y)*t*t
      const z=p.z+(p.endZ-p.z)*t+(rand()-.43)*.23
      eject(x,y,z,(p.endX-p.x)/p.flight+(rand()-.5)*.81,-16.8*t*p.flight,
        (p.endZ-p.z)/p.flight+.33*(rand()-.34),span,.014+rand()*.024,-3,.046+rand()*.11)
    }
    for(let i=0;i<count;i++) {
      const drift=(rand()-.5)*p.width*p.tail
      const rz = (rand()-.5)*.32
      const angle = rand()*6.28318, speed = .31+rand()**2*1.61
      const kick = (.58+rand()**2*2.68)*(p===veil?1:.75)
      eject(p.endX+drift,p.endY+.005,p.endZ+rz,Math.cos(angle)*speed,kick,
        .33+Math.sin(angle)*speed,kick/8.4,1)
    }
    for(let i=0;i<count*.45;i++) {
      const t=.1+rand()*.61, offset=(rand()-.5)*p.width
      const x=p.x+(p.endX-p.x)*t+offset*(1.-t*.21)
      const y=p.y+(p.endY-p.y)*t*t
      const z=p.z+(p.endZ-p.z)*t+(rand()-.5)*.27
      eject(x,y,z,(p.endX-p.x)/p.flight+(rand()-.5)*1.17,
        -16.8*t*p.flight, (p.endZ-p.z)/p.flight+.86*(rand()-.26),p.flight*(1.-t),.83)
    }
  }
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2))
  geo.setAttribute('launch',new THREE.InstancedBufferAttribute(new Float32Array(launch),4))
  geo.setAttribute('velocity',new THREE.InstancedBufferAttribute(new Float32Array(velocity),4))
  geo.setAttribute('grain',new THREE.InstancedBufferAttribute(new Float32Array(grain),4))
  geo.setIndex([0,1,2,0,2,3])
  geo.instanceCount = launch.length/4
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(2.84,2.48,-.77),2.65)
  const material = new THREE.ShaderMaterial({
    uniforms:light, vertexShader:dropsVertex,fragmentShader:dropsFragment,
    transparent:true, depthWrite:false,side:THREE.DoubleSide
  })
  material.forceSinglePass = true
  const mesh = new THREE.Mesh(geo,material)
  mesh.name = 'Mist and spray'
  mesh.renderOrder = 6
  return mesh
}

export function buildBrook(seed:number,light:WaterLight) {
  const group = new THREE.Group()
  group.name = 'Seep'
  group.add(ribbons(seed,light),spray(seed*3,light))
  return group
}
