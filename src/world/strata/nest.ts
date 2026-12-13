import { Vector3 } from 'three'
import { clamp, floorY, mix, smooth, X, Z } from '../terrain'

/** One continuous walking surface from the nursery, up the wall of the
 * shaft, over its rounded lip and out into the leaf litter. v measures
 * distance up that surface, then distance away from the glass. */
export const lip=1.5
export const shaft=-X+75*X/132
export const rim=Z-.206
export const topV=(z:number)=>lip+rim-z
export const surfaceZ=(v:number)=>rim+lip-v
const neck=1.303
const soilStep=X/132
function smoothToEdge(slope:number,v:number,rolled:number){
  const u=clamp((v-slope)/(lip-slope))
  return mix(u,Math.sin(Math.PI*.5*u),rolled)
}

function edge(i:number){
  const x=shaft+i*soilStep, d=.206*smooth(.157,.059,Math.abs(i*soilStep))
  return {d,y:floorY(x,Z-d)}
}

const edges=Array.from({length:9},(_,i)=>edge(i-4))
function interpolate(x:number,k:'d'|'y'){
  const f=(x-shaft)/soilStep+4
  if(f<0||f>=8)return k==='d'?0:floorY(x,Z)
  const i=Math.floor(f)
  return mix(edges[i][k],edges[i+1][k],f-i)
}
export const notch=(x:number)=>interpolate(x,'d')
export function apron(x:number,z:number){
  if(z<Z-.54||Math.abs(x-shaft)>.19)return z
  return z-notch(x)*smooth(Z-.54,Z,z)
}

type Ellipse=[x:number,v:number,rx:number,rv:number,tilt:number]
type Point=[x:number,v:number,r:number]
// A large basal gallery, a warmer nursery under the roots, and a
// vestibule sheltered behind the shaft. Sizes describe excavated clay.
const cells:Ellipse[]=[
  [-2.197,.562,.342,.218,.019],[-2.035,.541,.226,.175,-.34],
  [-2.352,.519,.176,.154,-.1],
  [-1.688,.92,.289,.173,.185],[-1.816,.85,.187,.134,.56],
  [-2.516,1.108,.238,.127,-.154],[-2.421,1.082,.175,.094,-.119]
]
const runs:Point[][]=[
  [[-2.214,.628,.134],[-2.34,.775,.074],[-2.389,.935,.078],
    [-2.508,1.102,.088],[-2.536,1.207,.085],[shaft,1.293,.089],[shaft,1.526,.101]],
  [[-1.998,.58,.101],[-1.85,.644,.064],[-1.769,.754,.078],[-1.72,.903,.086]],
  [[-2.384,1.061,.077],[-2.233,1.026,.061],[-2.106,.958,.074],
    [-1.958,.996,.065],[-1.818,.948,.08]],
  [[-2.52,1.112,.074],[-2.685,1.042,.061],[-2.832,.981,.037],[-2.901,.983,.004]],
  [[-2.236,.533,.072],[-2.295,.369,.049],[-2.431,.273,.024],[-2.557,.286,.002]],
  [[-1.63,.93,.092],[-1.517,1.04,.053],[-1.472,1.187,.036],[-1.411,1.208,.002]],
]
const cavities=cells.map(([x,v,a,b,theta])=>({x,v,a,b,c:Math.cos(theta),s:Math.sin(theta)}))
function seam(a:number,b:number,k:number){
  const d=k-Math.abs(a-b)
  return Math.max(a,b)+(d>0?d*d/(4*k):0)
}
export function reach(x:number,v:number){
  if(v>=lip)return Math.min(.25,.095-Math.abs(x-shaft)+v-lip)
  let depth=-1
  for(const p of cavities){
    const u=x-p.x,w=v-p.v
    const a=(p.c*u+p.s*w)/p.a,b=(p.c*w-p.s*u)/p.b
    depth=seam(depth,(1-Math.sqrt(a*a+b*b))*p.b,.045)
  }
  for(const tube of runs){
    let d=-1
    for(let i=1;i<tube.length;i++){
      const a=tube[i-1],b=tube[i],dx=b[0]-a[0],dv=b[1]-a[1]
      const u=x-a[0],w=v-a[1],t=clamp((u*dx+w*dv)/(dx*dx+dv*dv))
      d=Math.max(d,mix(a[2],b[2],t)-Math.sqrt((u-t*dx)**2+(w-t*dv)**2))
    }
    depth=seam(depth,d,.047)
  }
  return depth
}

/** The surface samples and the indices of the mesh below share this
 * triangle split. Each contact point sees the same sloping facets. */
export class Nest {
  ground=floorY
  private Y!:Float32Array
  private Z!:Float32Array
  private left=0
  private sx=1
  private rows=0
  private cols=0
  form(left:number,dx:number,nx:number,ny:number){
    this.left=left
    this.sx=1/dx
    this.rows=ny
    this.cols=nx
    this.Y=new Float32Array((nx+1)*(ny+1))
    this.Z=new Float32Array(this.Y.length)
  }
  put(i:number,y:number,d:number){
    this.Y[i]=y;this.Z[i]=Z+d
  }
  sample(x:number,v:number,p:Vector3){
    if(v>=lip){const z=surfaceZ(v);return p.set(x,this.ground(x,z),z)}
    const u=clamp((x-this.left)*this.sx,0,this.cols-1e-5),h=clamp(v*this.rows/lip,0,this.rows-1e-5)
    const col=Math.floor(u),row=Math.floor(h),a=u-col,b=h-row
    const i=col+row*(this.cols+1),j=i+this.cols+2
    const m=Math.min(a,b),mid=b<a?i+1:j-1,k=Math.abs(a-b)
    const f=1-m-k
    return p.set(x,this.Y[i]*f+this.Y[j]*m+this.Y[mid]*k,
      this.Z[i]*f+this.Z[j]*m+this.Z[mid]*k)
  }
}

export const inset={a:114,b:179}
export const frontSegments=447
const fine=4
// The soil wall is denser than the moss, especially along the cutaway.
// Both meshes end at these very same points, including the turns of the
// little scoop made by the workers at the rim.
export function frontRim(){
  const step=2*X/frontSegments
  const line:Vector3[]=[]
  for(let i=0;i<=frontSegments;i++){
    const n=i>=inset.a&&i<inset.b?fine:1
    for(let j=0;j<n;j++){
      const x=-X+step*(i+j/n),z=Z-notch(x)
      line.push(new Vector3(x,floorY(x,z),z))
    }
  }
  return line
}
type Noise=(a:number,b:number)=>number

/** Replace a patch of the front section with denser, stitched triangles.
 * The lips of the cut keep the original mineral layers. The hollow
 * changes inclination with depth, giving the eggs a broad sloping shelf. */
export function excavate(nest:Nest,step:number,ny:number,noise:Noise,
    raw:(x:number,y:number)=>number,top:(x:number)=>number,
    vertex:(x:number,y:number,d:number,kind?:number,tint?:number,grain?:number)=>number,
    indices:number[]) {
  const dx=step/fine,nx=fine*(inset.b-inset.a),rows=ny*fine
  const west=-X+step*inset.a
  nest.form(west,dx,nx,rows)
  const bound=west+dx*nx
  const offset=.021
  for(let j=0;j<=rows;j++){
    const t=Math.min(1,j/rows),v=t*lip
    for(let i=0;i<=nx;i++){
      const x=west+i*dx,s=x+X
      const oldY=mix(offset,top(x),t)
      const lipHeight=interpolate(x,'y'),rimCut=notch(x)
      const shoulder=smooth(.008,.184,rimCut)
      const slope=mix(1.19,neck,shoulder)
      let y=mix(oldY,Math.min(v,slope)+offset*(1-smooth(0,.27,v))+
        (lipHeight-slope)*smoothToEdge(slope,v,shoulder),
        smooth(0,.039,Math.min(x-west,bound-x)))
      let d=raw(x,y)
      const h=noise(s*18+1.31,v*17),grain=noise(x*61,v*64)
      const uneven=.016*noise(x*7,v*8)+.012*h+.011*grain
      const envelope=reach(x,v)
      // A low shelf of compacted clay supports the clutch. Round its
      // lip outwards to leave a foothold outside the walking boundary.
      const shelf=smooth(.207,.119,Math.abs(x+2.214))*smooth(.491,.38,v)
      const width=envelope+uneven+.039*shelf
      const opening=smooth(-.035,.042,width)
      const inner=smooth(-.02,.054,width)
      const tilt=(u:number,w:number,r:number,b:number)=>
        smooth(-.04,.071,r-Math.abs(x-u))*smooth(-.015,.082,b-Math.abs(v-w))
      const brood=tilt(-1.704,.904,.321,.198)
      const royal=Math.max(shelf,tilt(-2.187,.551,.36,.25))
      const balcony=tilt(-2.5,1.11,.279,.158)
      const facets=noise(x*6,v*6)*.015+h*.006+grain*.0021
      const grade=(a:number)=>.063*Math.tanh((v-a)*6.92)
      let deep=.138+facets+noise(x*3.1,v*3.43)*.048
      deep+=royal*(.078+grade(.593))+brood*(.053+grade(.928))+balcony*(.016+.46*grade(1.11))
      deep+=smooth(0,.141,envelope)*.016
      deep=mix(deep,.182+.273*(v-.438)+facets*.16,shelf*.83)
      deep=mix(deep,.105+facets*.42,smooth(1.15,neck,v))
      d=mix(d,-deep+(1-inner)*(noise(s*42,v*51)*.014+.012),opening)
      if(v>1.205){
        // The ascent rolls into the top surface without a vertical seam.
        const q=clamp((v-neck)/(lip-neck)),a=q*Math.PI*.5
        const contour=-rimCut+(.206-.105)*Math.cos(a)
        const flat=smooth(1.205,neck,v)*smooth(.005,.193,rimCut)
        d=mix(d,contour,flat)
        d=mix(d,-rimCut+(.206-.105)*Math.cos(a)*flat,smooth(1.445,lip,v))
        y=mix(y,floorY(x,Z-rimCut),smooth(1.46,lip,v))
      }
      nest.put(j*(nx+1)+i,y,d)
      const id=vertex(x,y,d,0,opening,inner)
      if(i&&j)indices.push(id-nx-2,id-nx-1,id,id-nx-2,id,id-1)
    }
  }
}

