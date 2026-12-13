import { Box3, Ray, Triangle, Vector3 } from 'three'
import { color, grain3, Surface, v3 } from './craft'
import { random, smooth } from './terrain'

type Range = {start:number,end:number}

/** At a fork, moisture collects in the actual crease between the limbs.
 * Intersect the secondary limb with the parent, then grow curled lobes
 * from those contact lines. No free-floating particles or decals. */
export function collars(wood:Surface,skin:Surface,branches:Range[],forks:number[][]){
  const rng=random(0xec1f),ray=new Ray(),hit=v3()
  const n=v3(),m=v3(),center=v3(),along=v3(),across=v3(),normal=v3()
  const lichen=color(0xbabe73),walnut=color(0x754528),green=color(0x738b39)
  const tint=color(0),shade=color(0)
  const p=v3(),t=v3(),tip=v3()
  function lobe(radius:number,angle:number,scale:number){
    t.copy(along).multiplyScalar(Math.cos(angle)).addScaledVector(across,Math.sin(angle))
    const grain=rng()*3.4,base=skin.count
    const a=grain3(9*center.x,9*center.y,9*center.z)
    tint.copy(walnut).lerp(green,smooth(.21,.56,a)*(.43+rng()*.57)).lerp(lichen,.34*rng()**2)
    const length=radius*(.54+.63*rng())
    const width=radius*(.18+.28*rng())
    const tall=radius*(.78+.38*rng())
    const stretch=.52+rng()*.73
    const side=tip.crossVectors(t,normal)
    for(let k=0;k<4;k++){
      const u=k/3
      for(let j=-1;j<=1;j++){
        const edge=Math.abs(j)
        const height=tall*(u-.27+edge*u*.15+.246*Math.sin(3.76*u+grain))
        const size=width*[.18,.79,1,.26][k]
        p.copy(center).addScaledVector(t,length*(u-.15*edge)*stretch).addScaledVector(side,(j+.44*Math.sin(grain+4*u))*size)
          .addScaledVector(normal,height*(.8+.23*rng()))
        shade.copy(tint).multiplyScalar((.22+u*1.72)*(1+.51*rng())*scale)
        skin.vertex(p,shade,j*.019+grain,u*.045+grain)
      }
      if(k)skin.connect(base+(k-1)*3,3)
    }
  }
  function grow(a:Vector3,b:Vector3){
    normal.addVectors(n,m).normalize()
    if(normal.y<-.67||Math.abs(n.dot(m))>.979)return
    const len=a.distanceTo(b)
    if(len<.0004)return
    along.subVectors(b,a).divideScalar(len)
    across.crossVectors(along,normal)
    const count=Math.floor(len/.007+rng())
    for(let i=0;i<count;i++){
      center.lerpVectors(a,b,(i+rng())/count)
      const x=center.x,y=center.y,z=center.z
      if(y<1.6||y>6.24)continue
      const damp=grain3(6*x,5*y,7*z)+.21*grain3(22*x,12*y,23*z)+normal.y*.17
      const flush=smooth(.19,.89,damp)
      const size=(.008+.015*flush)*(.51+.95*rng())
      if(rng()<.58+.39*flush)lobe(size,6.28*rng(),.92)
      if(rng()<flush*.74)lobe(size*1.13,6.28*rng(),.68)
    }
  }

  // The new branch emerges within its basal length. Bound the intersection
  // work to that short piece and only to opposing facets in the same box.
  const a=v3(),b=v3()
  let hits=0
  function cut(start:Vector3,end:Vector3,other:Triangle){
    if(hits>=2)return
    ray.origin.copy(start)
    const d=ray.direction.subVectors(end,start).length()
    if(d<1e-8)return
    ray.direction.divideScalar(d)
    if(!ray.intersectTriangle(other.a,other.b,other.c,false,hit)||hit.distanceToSquared(start)>d*d)return
    if(hits===0){a.copy(hit);hits=1}
    else if(hit.distanceToSquared(a)>1e-11){b.copy(hit);hits=2}
  }
  function slice(f:Triangle,g:Triangle){
    cut(f.a,f.b,g);cut(f.b,f.c,g);cut(f.c,f.a,g)
  }
  function read(out:Triangle,i:number){
    out.a.fromArray(wood.p,3*wood.i[i])
    out.b.fromArray(wood.p,3*wood.i[i+1])
    out.c.fromArray(wood.p,3*wood.i[i+2])
  }
  const f=new Triangle(),g=new Triangle(),box=new Box3(),bounds=new Box3()
  for(const [parent,arm] of forks){
    const from=branches[parent],to=branches[arm]
    const end=Math.min(to.end,to.start+6*26*13)
    bounds.makeEmpty()
    for(let i=to.start;i<end;i++)bounds.expandByPoint(p.fromArray(wood.p,3*wood.i[i]))
    for(let i=from.start;i<from.end;i+=3){
      read(f,i)
      box.makeEmpty().expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
      if(!bounds.intersectsBox(box))continue
      f.getNormal(n)
      for(let j=to.start;j<end;j+=3){
        read(g,j)
        if(!box.intersectsTriangle(g))continue
        hits=0;slice(f,g);slice(g,f)
        if(hits<2)continue
        g.getNormal(m)
        grow(a,b)
      }
    }
  }
}
