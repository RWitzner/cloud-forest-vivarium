import * as T from 'three'
import { clamp, mix, random } from './terrain'

const grain = new Float32Array(256 * 256)
const rng = random(63487)
for (let i=0; i<grain.length; ++i) grain[i] = rng()
const fade = (x:number) => x*x*(3-2*x)

/** Tileable value noise; wrap lengths need not be powers of two. */
export function noise(x:number, y:number, w=256, h=w) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const u = fade(x-xi), v = fade(y-yi)
  const a = ((xi%w)+w)%w, b = (((yi%h)+h)%h)*256
  const c = (a+1)%w, d = (b+256)%(h*256)
  return mix(mix(grain[a+b],grain[c+b],u),mix(grain[a+d],grain[c+d],u),v)
}

export function grain3(x:number, y:number, z:number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  const a = fade(x-i), b = fade(y-j), c = fade(z-k)
  const idx = i + j*256 + k*2039
  return mix(
    mix(mix(grain[idx&65535],grain[(idx+1)&65535],a),
      mix(grain[(idx+256)&65535],grain[(idx+257)&65535],a),b),
    mix(mix(grain[(idx+2039)&65535],grain[(idx+2040)&65535],a),
      mix(grain[(idx+2295)&65535],grain[(idx+2296)&65535],a),b),c)
}

export type Point = [number,number,number]
export type Knot = [number,number,number,number]
export const v3 = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
export const color = (n:number) => new T.Color(n)
export type Rand = () => number

export class Surface {
  p:number[] = []
  uv:number[] = []
  c:number[] = []
  i:number[] = []
  get count() { return this.p.length / 3 }
  point(x:number,y:number,z:number, tint:T.Color, u=0,v=0) {
    this.p.push(x,y,z)
    this.c.push(tint.r,tint.g,tint.b)
    this.uv.push(u,v)
  }
  vertex(p:T.Vector3, tint:T.Color, u=0, v=0) {
    this.point(p.x,p.y,p.z,tint,u,v)
  }
  quad(a:number,b:number,c:number,d:number) { this.i.push(a,b,d,b,c,d) }
  connect(start:number, n:number, wrap=false) {
    for(let i=0;i<n-(wrap?0:1);i++) {
      const a=start+i, b=start+(i+1)%n
      this.quad(a,b,b+n,a+n)
    }
  }
  geometry() {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.i)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
  mesh(m:T.Material, shadows=true, name='') {
    const mesh=new T.Mesh(this.geometry(),m)
    mesh.castShadow=shadows
    mesh.receiveShadow=true
    mesh.name=name
    return mesh
  }
}

/** Parallel-transported cross-sections let roots double back without a texture seam. */
export function stem(s:Surface, knots:Knot[], base:T.Color, rng:Rand, sides=8, resolution=9, relief=.08,
                     sample?:(p:T.Vector3, t:T.Vector3, r:number, u:number)=>void) {
  const path = new T.CatmullRomCurve3(knots.map(([x,y,z])=>v3(x,y,z)))
  const total = path.getLength()
  const n = Math.max(knots.length*2, Math.ceil(total*resolution))
  const phase = rng()*40
  const t = v3(), side = v3(1,0,0), up = v3(), p = v3(), q = v3(), c=new T.Color()
  if(Math.abs(path.getTangent(0).x)>.89)side.set(0,0,1)
  const large = relief>.105 && sides>8
  const uvBase = Math.max(.115, 2*Math.PI*knots[0][3])
  let start=s.count
  let zTravel=0, last:T.Vector3|undefined
  for(let j=0;j<=n;j++){
    const u=j/n, f=u*(knots.length-1)
    const a=Math.min(Math.floor(f),knots.length-2)
    const radius=mix(knots[a][3],knots[a+1][3],f-a)
    path.getPoint(u,p)
    path.getTangent(u,t)
    if(last) zTravel+=last.distanceTo(p)
    else last=v3()
    last.copy(p)
    up.crossVectors(t,side).normalize()
    side.crossVectors(up,t).normalize()
    sample?.(p,t,radius,u)
    const h = zTravel/uvBase
    for(let k=0;k<=sides;k++) {
      const v=k/sides
      const angle=Math.PI*2*v+.29*Math.sin(u*6+phase)
      const cs=Math.cos(angle), sn=Math.sin(angle)
      const fold=.48*Math.sin(3*angle+h*.92+phase)+.51*Math.sin(7*angle-h*1.3)+.19*Math.sin(13*angle+phase+h*2.7)
      const chip=large? (grain3(cs*6+phase,sn*6,h*7)*1.32-.65) : 0
      const r=radius*(1+relief*(fold+chip))
      q.copy(p).addScaledVector(side,r*cs).addScaledVector(up,r*sn*.917)
      const light=.76+.14*(side.y*cs+up.y*sn)+.34*noise(cs*2+phase+h*.73,sn*4+h)+(large?.25:.08)*(fold+chip)
      c.copy(base).multiplyScalar(Math.max(.23,light))
      s.vertex(q,c,v*Math.max(1,Math.round(uvBase/.62)),h*Math.max(1,Math.round(uvBase/.62))*.7)
    }
    if(j>0)s.connect(start+(j-1)*(sides+1),sides+1)
  }
}

export function canvasTexture(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void,srgb=true) {
  const canvas=document.createElement('canvas')
  canvas.width=w; canvas.height=h
  paint(canvas.getContext('2d')!)
  const tex=new T.CanvasTexture(canvas)
  if(srgb)tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}

export function texture(data:Uint8Array, size:number, linear=false) {
  const map=new T.DataTexture(data,size,size,T.RGBAFormat)
  if(!linear)map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

/** The grain is fixed to the material even at extreme magnification. Store
 * the central differences and the original height in a single texture.
 * The slopes filter linearly as the camera recedes. The retained height
 * lets the wet film collect around individual grains and veins. */
export function reliefMap(size:number,sample:(u:number,v:number,r:Rand)=>[number,number,number,number]) {
  const rand=random(97531), pigment=new Uint8ClampedArray(size*size*4), relief=new Uint8ClampedArray(size*size*4)
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=4*(x+y*size)
    const p=sample(x/size,y/size,rand)
    pigment[i]=p[0]; pigment[i+1]=p[1]; pigment[i+2]=p[2]; pigment[i+3]=255
    relief[i+3]=p[3]
  }
  const stride=4*size
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=4*x+y*stride,k=i+3
    const up=y===0?k+stride*(size-1):k-stride
    const down=y===size-1?k-stride*(size-1):k+stride
    const l=x===0?stride-4:-4,r=x===size-1?4-stride:4
    const nw=relief[up+l],ne=relief[up+r],sw=relief[down+l],se=relief[down+r]
    relief[i]=127.5+.32*(relief[k+l]-relief[k+r])+.09*(nw+sw-ne-se)
    relief[i+1]=127.5+.32*(relief[up]-relief[down])+.09*(nw+ne-sw-se)
    relief[i+2]=255
  }
  return {map:texture(new Uint8Array(pigment.buffer),size),normalMap:texture(new Uint8Array(relief.buffer),size,true)}
}

export const slope=(strength:number)=>new T.Vector2(strength,strength)

export function radialMask() {
  return canvasTexture(128,128,c=>{
    const fg=c.createRadialGradient(64,64,0,64,64,64)
    fg.addColorStop(0,'#fff')
    fg.addColorStop(.31,'#ffffffaa')
    fg.addColorStop(.68,'#ffffff2e')
    fg.addColorStop(1,'#ffffff00')
    c.fillStyle=fg; c.fillRect(0,0,128,128)
  },false)
}
