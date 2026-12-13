import {
  BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Mesh,
  MeshStandardMaterial, SRGBColorSpace,
} from 'three'
import { clamp, random } from '../../world/terrain'

type Point = [number, number]
type Cubic = [number, number, number, number, number, number, number]
type Pen = CanvasRenderingContext2D
const { sin, cos, PI, hypot } = Math
const tau = PI * 2

// A pair of independently shaped membranes, drawn in thousandths of a world
// unit. Both the painted pattern and the curved wing mesh use the same outline.
function perimeter(start: Point, arcs: Cubic[]): Point[] {
  const edge: Point[] = []
  let [x, y] = start
  for (const [a,b,c,d,e,f,n] of arcs) {
    for (let i=0; i<n; i++) {
      const t = i/n, s = 1-t
      edge.push([s*s*s*x + 3*s*t*(s*a+t*c) + t*t*t*e, s*s*s*y + 3*s*t*(s*b+t*d) + t*t*t*f])
    }
    x = e; y = f
  }
  return edge
}

const fore = perimeter([9,203], [
  [ 91,116, 199, 37, 339, 13, 24],
  [379,  6, 425,  3, 439,  9, 10],
  [451, 13, 452, 22, 450, 35,  7],
  [448, 44, 443, 48, 442, 59,  5],
  [431, 72, 434, 81, 427, 92,  5],
  [413,105, 416,119, 407,129,  5],
  [392,142, 395,155, 385,166,  5],
  [369,176, 375,191, 362,201,  5],
  [347,207, 351,223, 337,231,  5],
  [324,236, 326,249, 313,255,  5],
  [296,261, 296,269, 281,270,  5],
  [218,268, 155,255,  92,244, 10],
  [ 55,237,  36,233,  10,230,  6],
  [  7,220,   7,211,   9,203,  3],
])
const hind = perimeter([12,223], [
  [100,185, 212,173, 277,207, 18],
  [309,224, 341,271, 336,297,  9],
  [327,309, 340,326, 323,341,  6],
  [310,349, 318,365, 295,380,  6],
  [275,384, 285,400, 257,413,  6],
  [237,414, 238,432, 210,437,  6],
  [189,433, 189,453, 155,451,  7],
  [138,445, 131,464, 101,455,  8],
  [ 86,446,  76,454,  58,445,  7],
  [ 43,437,  51,426,  38,418,  6],
  [ 34,402,  23,403,  23,382,  6],
  [ 19,325,  22,269,  12,240, 10],
  [ 10,233,  10,229,  12,223,  3],
])

const foreVeins = [
  'M9 207 Q195 15 428 7',
  'M10 211 Q124 117 204 82 Q283 45 379 7',
  'M75 162 C128 128 165 114 206 103 Q247 92 305 31',
  'M180 110 C226 103 236 94 269 72 Q324 37 437 10',
  'M269 72 Q330 42 450 35',
  'M205 103 Q269 98 317 78 Q354 64 442 59',
  'M9 218 Q145 185 214 169 Q222 145 236 139 Q236 128 217 104',
  'M227 114 Q287 114 326 108 Q370 98 428 93',
  'M236 139 C311 129 363 126 411 129',
  'M214 169 Q298 154 388 166',
  'M172 178 Q305 184 362 202',
  'M78 201 C126 190 259 206 338 231',
  'M10 222 Q83 214 162 226 Q261 240 315 256',
  'M10 228 Q173 254 281 270',
]
const hindVeins = [
  'M14 226 C118 198 268 205 336 291',
  'M15 230 C108 222 200 239 335 297',
  'M94 235 C188 259 237 290 325 342',
  'M16 238 Q93 308 136 331 Q142 319 157 314 Q158 299 179 289 L195 271',
  'M180 288 Q232 311 296 381',
  'M157 314 Q201 339 257 414',
  'M136 331 Q174 365 211 438',
  'M103 311 Q139 376 157 452',
  'M49 270 Q98 350 102 456',
  'M16 240 Q55 305 58 446',
  'M16 240 Q28 276 35 405',
]

function stroke(ctx: Pen, d: string | Path2D, color: string, width: number) {
  ctx.strokeStyle = color; ctx.lineWidth = width
  ctx.stroke(typeof d === 'string' ? new Path2D(d) : d)
}

function shade(ctx: Pen, d: string, color: string) {
  ctx.fillStyle = color
  ctx.fill(new Path2D(d))
}

// Layer irregular rings with separately shifted centres.
function spot(ctx: Pen, x: number, y: number, w: number, h: number, hue: string, phi: number, ragged=.06) {
  const ring = new Path2D()
  for (let i=0; i<41; i++) {
    const a = i*tau/41
    const r = 1+ragged*(.6*cos(a*3+phi)+.38*sin(a*7-phi)+.22*cos(a*11+phi))
    const dx = w*r*cos(a), dy = h*r*sin(a)
    ring.lineTo(x + dx*cos(phi)-dy*sin(phi), y + dy*cos(phi)+dx*sin(phi))
  }
  ring.closePath()
  ctx.fillStyle = hue; ctx.fill(ring)
}

function eyespot(ctx: Pen, x:number, y:number, r:number, angle:number) {
  ctx.save()
  ctx.translate(x,y); ctx.rotate(angle); ctx.scale(r,r*(.95+.12*sin(x)))
  spot(ctx,0,0,1.21,1.08,'#584026',.14,.095)
  spot(ctx,0,0,1.09,.98,'#e1ba7d',.02)
  spot(ctx,0,0,1.04,.94,'#211d1a',.31)
  spot(ctx,.01,.03,.87,.80,'#af6431',.14)
  spot(ctx,.06,.02,.78,.70,'#e4ad55',.01)
  spot(ctx,.09,.04,.68,.62,'#1b1716',.18)
  spot(ctx,.08,.08,.57,.53,'#392420',.72)
  spot(ctx,.21,.23,.41,.26,'#222023',.54)
  ctx.rotate(.61*sin(r))
  if(r>15) {
    stroke(ctx,'M-.44 .10 Q-.42 .44 -.06 .45','#63808c',.098)
    stroke(ctx,'M-.44 .14 Q-.40 .25 -.26 .31','#b6bdaf',.035)
  }
  spot(ctx,.02,-.11,.22+.06*cos(r),.139,'#e1d7b4',.13,.23)
  spot(ctx,.13+.12*sin(x),-.12,.12,.09,'#fff7dd',-.4)
  if(r>18)spot(ctx,-.23,-.21,.081,.065,'#fffbe7',-.25)
  ctx.restore()
}

function dorsal(ctx: Pen, front: boolean) {
  const blue = ctx.createRadialGradient(9,220,6,9,220,front ? 425 : 318)
  blue.addColorStop(0,'#121629')
  blue.addColorStop(.15,'#11265f')
  blue.addColorStop(.34,'#0e449d')
  blue.addColorStop(.54,'#057adf')
  blue.addColorStop(.72,'#229ce9')
  blue.addColorStop(.88,'#0c54be')
  blue.addColorStop(1,'#2f3270')
  ctx.fillStyle = blue; ctx.fillRect(0,0,500,500)
  if (front) {
    shade(ctx,'M10 203 C88 106 255 20 326 23 C376 27 370 47 340 78 Q349 91 333 101 Q340 129 322 130 Q314 142 317 156 Q310 167 302 173 Q292 196 269 199 Q259 230 215 240 Q118 230 0 220 L0 400 H520 V0 H0Z','#10121a')
    shade(ctx,'M8 200 C105 111 247 22 342 14 Q301 25 297 43 Q223 108 140 134 Q73 171 8 212Z','#18163284')
    shade(ctx,'M30 212 C175 177 298 181 322 163 Q320 180 308 190 Q291 190 285 199 Q275 223 249 226 Q167 244 30 212Z','#17248955')
    shade(ctx,'M15 206 Q180 108 237 117 Q295 134 337 84 Q290 99 190 129Z','#77d1ff44')
    shade(ctx,'M95 203 Q257 166 321 172 Q275 188 95 203Z','#25cbff64')
    const flecks = [
      [298,40,9,4,-.54], [339,26,10,5,-.35], [393,33,12,7,-.26],
      [406,49,12,7,-.42], [395,73,11,6,-.49], [376,108,8,4,-.57],
      [362,139,6,3,-.48], [338,175,5,3,-.30], [313,205,4,2,-.37],
    ]
    for (const [x,y,w,h,ang] of flecks) {
      spot(ctx,x,y,w*1.35,h*1.31,'#64605799',ang,.19)
      spot(ctx,x,y,w,h,'#faedd4',ang,.29)
    }
    for (const [x,y] of [[437,35],[427,55],[412,86],[391,118],[372,148],[350,182],[328,215],[300,239]]) {
      spot(ctx,x,y,2.1,3.8,'#efd39f',.58,.22)
    }
  } else {
    shade(ctx,'M20 250 Q41 333 58 383 Q71 420 96 397 Q115 424 140 392 Q165 413 187 376 Q220 381 221 357 Q254 349 253 324 Q280 307 272 284 Q286 265 272 238 L329 171 L405 179 L405 480 H0 V216Z','#13161e')
    shade(ctx,'M14 226 L40 232 Q80 395 77 400 Q36 365 32 334Z','#152853bf')
    shade(ctx,'M16 222 C181 238 213 254 299 227 Q254 262 220 269 Q116 241 56 246Z','#15113c99')
    shade(ctx,'M36 264 Q122 341 203 367 Q156 325 93 284Z','#53ceff39')
    for (const [x,y,ang] of [[313,302,.8],[301,337,.8],[272,369,.84],[234,399,1],[190,415,1.3],[145,432,1.5],[98,433,1.8],[60,422,2]]) {
      spot(ctx,x,y,3.8,2.6,'#efbf87',ang,.25)
      spot(ctx,x+5,y+5,1.1,1.2,'#be854f',ang)
    }
  }
}

function ventral(ctx: Pen, front: boolean) {
  const wash = ctx.createLinearGradient(0,160,368,303)
  wash.addColorStop(0,'#3b2b1f')
  wash.addColorStop(.22,'#674127')
  wash.addColorStop(.65,'#805131')
  wash.addColorStop(1,'#452e25')
  ctx.fillStyle = wash; ctx.fillRect(0,0,500,500)
  if (front) {
    shade(ctx,'M23 189 Q180 65 303 25 L283 50 L257 62 Q221 112 186 112 L171 123 Q144 138 119 141 Q86 167 23 189Z','#915a31')
    shade(ctx,'M262 37 Q300 54 268 78 L275 83 Q232 110 223 127 L207 138 Q202 176 163 203 Q156 225 136 250 L177 259 Q177 223 213 215 Q222 167 243 161 Q249 128 286 112 Q282 103 321 76 L344 28Z','#493329')
    stroke(ctx,'M298 26 Q299 59 258 77 L262 86 Q202 124 201 137 Q191 145 183 170 Q182 185 128 253','#c0955f',6)
    stroke(ctx,'M310 16 Q317 42 260 91 Q225 119 207 138 Q195 156 185 187 Q167 202 140 251','#e8c799',2)
    stroke(ctx,'M345 21 Q343 49 360 59 L355 81 Q364 100 328 118 Q326 158 286 180 Q271 229 216 268','#dfbd85',8)
    stroke(ctx,'M353 16 Q349 49 368 58 L362 84 Q372 103 335 123 Q341 153 291 185 Q274 230 230 267','#d4ab72',2)
    eyespot(ctx,310,88,17,-.37)
    eyespot(ctx,279,139,29,-.71)
    eyespot(ctx,243,191,19,-.72)
    eyespot(ctx,210,229,12,-.75)
    for (const [x,y,w,h,a] of [[410,33,13,9,-.3],[410,52,10,6,-.45],[394,82,9,5,-.56],[374,110,7,5,-.61],[355,142,5,3,-.59],[335,179,4,3,-.57]]) {
      spot(ctx,x,y,w,h,'#d7cfa7',a,.23)
    }
  } else {
    shade(ctx,'M24 229 Q69 284 52 330 Q65 382 121 357 Q221 309 236 248 L248 217 L300 246 Q266 323 170 393 L60 429 Q34 385 24 229Z','#3a2b21')
    stroke(ctx,'M38 265 Q63 297 67 326 Q90 315 108 317 Q117 301 160 296 Q171 277 199 265 Q206 241 244 231','#b98048',6)
    stroke(ctx,'M60 252 Q98 269 106 276 Q146 259 151 244 Q176 236 208 201','#9f6b3d',5)
    stroke(ctx,'M47 417 Q53 379 76 377 Q80 360 124 369 Q140 341 170 337 Q205 285 240 286 Q279 249 312 226','#d9be85',10)
    stroke(ctx,'M31 396 Q48 375 66 367 Q83 350 119 357 Q141 331 161 325 Q191 280 233 275 Q261 246 309 217','#ddc298',2)
    stroke(ctx,'M31 358 Q63 343 96 345 Q128 313 141 311 Q155 298 180 295 Q203 253 239 255 Q255 221 288 228','#3f2a1e',13)
    stroke(ctx,'M31 356 Q63 341 96 343 Q128 311 141 309 Q155 296 180 293 Q203 251 239 253 Q255 219 288 226','#b9905e',4)
    eyespot(ctx,82,407,13,1.39)
    eyespot(ctx,110,400,9,1.88)
    eyespot(ctx,163,379,28,1.03)
    eyespot(ctx,231,338,24,.82)
    eyespot(ctx,282,296,16,.47)
  }
}

function pattern(ctx: Pen, front: boolean, top: boolean, rng: ()=>number) {
  const rim = new Path2D()
  const outline = front ? fore : hind
  for (const [x,y] of outline) rim.lineTo(x,y)
  rim.closePath()
  ctx.save()
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'
  ctx.strokeStyle = '#141415'; ctx.lineWidth = 9; ctx.stroke(rim)
  ctx.clip(rim)
  if (top) dorsal(ctx,front)
  else {
    ventral(ctx,front)
    stroke(ctx,rim,'#241918',44)
    stroke(ctx,rim,'#d29d5e',34)
    stroke(ctx,rim,'#674635',29)
    stroke(ctx,rim,'#2a221c',18)
    stroke(ctx,rim,'#c28748',10)
  }
  // Narrow, tapering vein highlights and an adjacent shadow in each cell.
  const veins = front ? foreVeins : hindVeins
  for (const d of veins) {
    const path = new Path2D(d)
    const w = 1 + rng()*.63
    stroke(ctx,path,top?'#100e4385':'#3b211984',w*3)
    ctx.save(); ctx.translate(.5,1)
    stroke(ctx,path,top?'#79cfff64':'#ecc9979b',w)
    ctx.restore()
    stroke(ctx,path,top?'#0c173cdb':'#2f1e17c2',w)
  }
  for(let i=0;i<1550;i++) {
    const angle = front ? -.88+rng()*1.04 : .06+rng()*1.46
    const radius = 7+rng()*(front ? 400 : 293)
    const x = 14+radius*cos(angle), y=(front?220:233)+radius*sin(angle)
    ctx.lineWidth = rng()*.76+.22
    ctx.strokeStyle = rng()<.46 ? (top?'#b8daff2c':'#fffadd32') : '#100e2639'
    ctx.beginPath(); ctx.moveTo(x,y)
    const len = 2+rng()*26
    ctx.lineTo(x+len*cos(angle),y+len*sin(angle)); ctx.stroke()
  }
  stroke(ctx,rim,'#110f13',4)
  ctx.lineWidth=.53
  for(let i=0;i<outline.length;i++) {
    const [a,b] = outline[i], [c,d] = outline[(i+1)%outline.length]
    const len = hypot(c-a,d-b) || 1
    for(let s=0; s<len; s+=.55+rng()*.52) {
      const x = a+(c-a)*s/len, y=b+(d-b)*s/len
      const length = (.8 + rng()*1.9) / len
      ctx.strokeStyle = sin((i+s/len)*.6)>-.1 ? '#efdaacb1' : '#975e395e'
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x-length*(d-b),y+length*(c-a)); ctx.stroke()
    }
  }
  ctx.restore()
}

function atlas(top:boolean) {
  const c=document.createElement('canvas')
  c.width=1024; c.height=1024
  const ctx=c.getContext('2d',{willReadFrequently:true})!
  ctx.fillStyle='#141417'; ctx.fillRect(0,0,c.width,c.height)
  const rng=random(top? 220157 : 43111)
  ctx.scale(2,512/320)
  pattern(ctx,true,top,rng)
  ctx.translate(0,160)
  pattern(ctx,false,top,rng)

  // Break the painted fields into irregular, overlapping ranks of scales.
  const pixels=ctx.getImageData(0,0,c.width,c.height), dst=pixels.data
  const src=new Uint8ClampedArray(dst)
  for(let y=4; y<1020; y++) {
    for(let x=3; x<1019; x++) {
      const i=(y*1024+x)*4
      if(src[i]===20 && src[i+1]===20 && src[i+2]===23) continue
      const grain = rng()
      const jitter = Math.floor(rng()*6 - 2.5) * 4096 + Math.floor(rng()*6-2.5)*4
      const sample = i+jitter
      const scattered = grain>.82 ? 1 : .25
      const scale = 1 + (.5-rng())*.54 + (grain>.96 ? .34 : -.02)
      const glint = grain>.972 ? 29 : 0
      for(let j=0;j<3;j++) dst[i+j] = (src[i+j]*(1-scattered)+scattered*src[sample+j])*scale+glint
    }
  }
  ctx.putImageData(pixels,0,0)
  const tex=new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy=4
  return tex
}

function membrane() {
  const vertices:number[]=[], bent:number[]=[], uv:number[]=[], indices:number[]=[]
  function section(front:boolean, edge:Point[], cx:number, cy:number) {
    const first = vertices.length/3, n=11
    function add(x:number,y:number) {
      const u=x*.001, v=(223-y)*.001
      const d=clamp(x/190)
      const corrugation=.0018*d*sin(28*Math.atan2(v,u))*(x/450)
      const h=(front?.005:0)+.011*sin(u*7.4)*d+corrugation+.063*v*d-.004*d
      vertices.push(u-.009,h,v)
      // The trailing edge twists as the leading veins change direction.
      bent.push(u-.009,h-(v-.14)*(.16+.27*u)*d,v)
      uv.push(x/512,1-(y+(front?0:160))/640)
    }
    add(cx,cy)
    for (let ring=1;ring<=n;ring++) {
      const t=ring/n
      for (let i=0;i<edge.length;i++) {
        const [x,y]=edge[i]
        add(cx+(x-cx)*t,cy+(y-cy)*t)
        const a=first+1+(ring-1)*edge.length, b=a+i, c=a+(i+1)%edge.length
        if(ring===1) indices.push(first,b,c)
        else indices.push(b-edge.length,b,c,c,c-edge.length,b-edge.length)
      }
    }
  }
  section(true,fore,209,154)
  section(false,hind,157,301)
  const geometry=new BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geometry.setAttribute('position',new Float32BufferAttribute(bent,3))
  geometry.computeVertexNormals()
  geometry.morphAttributes.position=[geometry.getAttribute('position')]
  geometry.morphAttributes.normal=[geometry.getAttribute('normal').clone()]
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

export function paintWings() {
  const top=atlas(true), bottom=atlas(false), geometry=membrane()
  return (variant:number) => {
    const material=new MeshStandardMaterial({map:top,side:DoubleSide,roughness:.73,metalness:.09})
    const warmth={value:1}
    material.onBeforeCompile=shader=>{
      shader.uniforms.uVentral = {value:bottom}
      shader.uniforms.uSun = warmth
      shader.uniforms.uMorph = {value:variant}
      shader.fragmentShader='uniform sampler2D uVentral; uniform float uSun; uniform float uMorph;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          vec3 scales = gl_FrontFacing ? texture2D(map, vMapUv).rgb : texture2D(uVentral, vMapUv).rgb;
          float blue = smoothstep(.015,.16, scales.b - scales.r*.82 - scales.g*.28);
          diffuseColor.rgb *= scales;
        `)
        .replace('#include <emissivemap_fragment>',`
          // A flash of turquoise normal to the scale ridges shifts towards
          // cobalt/violet as a wing turns away from the gallery lighting.
          float incidence = abs(dot(normal,normalize(vViewPosition)));
          float flash = smoothstep(.18,.94,incidence);
          vec3 shift = mix(vec3(.65,.22,.71),vec3(.62,.95-uMorph*.24,1.1), flash);
          diffuseColor.rgb *= mix(vec3(1.),shift,blue);
          totalEmissiveRadiance += diffuseColor.rgb * (blue*(.07+.36*flash)+.052)*(.045+.955*uSun);
        `)
    }
    const a=new Mesh(geometry,material), b=new Mesh(geometry,material)
    b.scale.x=-1
    a.position.set(.011,.005,0); b.position.set(-.011,.005,0)
    a.castShadow=b.castShadow=a.receiveShadow=b.receiveShadow=true
    return {
      objects:[a,b],
      pose(angle:number,bank:number,bend:number,day:number) {
        warmth.value=day
        a.rotation.z=angle+bank
        b.rotation.z=-angle+bank
        a.morphTargetInfluences![0]=bend
        b.morphTargetInfluences![0]=bend
      }
    }
  }
}
