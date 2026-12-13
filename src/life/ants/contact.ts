import type { Ant, Remains, Young } from './animals'
import type { Galleries } from './routes'

const {min,max,sin,cos,abs,sqrt}=Math

// Longitudinal section and radius at each articulation. The petiole
// leaves enough room for nestmates' abdominal tips to brush past.
const profiles={
  worker:[-.353,.147,-.157,.101,.078,.115,.319,.145],
  soldier:[-.378,.132,-.166,.089,.014,.119,.265,.187],
  queen:[-.354,.158,-.201,.134,.004,.119,.149,.124,.345,.122],
  larva:[-.26,.212,-.025,.194,.248,.127],
  pupa:[-.278,.182,-.034,.177,.231,.215],
  egg:[-.228,.241,0,.259,.228,.234]
}
type Body=Ant|Young
class Hull {
  xy=new Float32Array(18)
  last=0
  weight=0
  constructor(readonly body:Body){}
  fit(){
    const a=this.body
    const major=a.kind==='ant'
    const plan=profiles[major?a.caste:a.stage]
    const dx=a.size*cos(a.heading),dv=a.size*sin(a.heading)
    const p=this.xy
    let j=0
    for(let i=0;i<plan.length;i+=2){
      p[j++]=dx*plan[i]
      p[j++]=dv*plan[i]
      p[j++]=a.size*plan[i+1]
    }
    if(major&&a.load&&a.load.lifted>.21){
      p[j++]=dx*.511
      p[j++]=dv*.511
      p[j++]=a.load.kind==='remains'?min(a.size*.325,a.load.size*.29):a.load.size*.424
    }
    this.last=j
    // An animal feeding, a soft callow in the process of unfolding, and
    // the queen have priority over passing traffic.
    this.weight=!major||a.remains||a.caste==='queen'||a.age<1.38||a.progress>0&&a.aim?0:
      a.progress>.03?.41:a.load?.72:a.caste==='soldier'?.83:1
  }
}

function separate(a:Hull,b:Hull){
  const one=a.body,two=b.body
  const dx=one.x-two.x,dv=one.v-two.v
  const extent=.727*(one.size+two.size)
  if(abs(dx)>extent||abs(dv)>extent||!(a.weight+b.weight))return
  const A=a.xy,B=b.xy
  const attending=one.kind==='ant'&&(one.charge===two||
    two.kind==='ant'&&!!two.remains&&one.charge===two.remains)
  let push=0,u=0,v=0
  for(let i=0;i<a.last;i+=3)for(let j=0;j<b.last;j+=3){
    const x=dx+A[i]-B[j],y=dv+A[i+1]-B[j+1]
    const r=(A[i+2]+B[j+2])*(attending&&i===9?.676:1)
    const d=x*x+y*y
    if(d>=r*r)continue
    const len=sqrt(d)||.00001
    if(r-len>push){
      push=r-len
      u=x/len;v=y/len
    }
  }
  if(push<=0)return
  // Once bodies cross at the narrow waist, pushing on the two closest
  // segments alone can lock them together. Find a separating direction
  // for both *whole* silhouettes, including the contents of the jaws.
  if(push>.0024){
    const depth=push,along=u,across=v
    let best=Infinity
    for(let i=0;i<8;i++){
      let m=0,n=0
      if(i<2){
        const body=i===0?one:two
        m=-sin(body.heading);n=cos(body.heading)
      }else if(i===2){m=u;n=v}
      else if(i===3){
        const d=1/max(.000001,sqrt(dx*dx+dv*dv))
        m=dx*d;n=dv*d
      }else{
        m=i===4?1:i===5?0:.70710678
        n=i===4?0:i===5?1:i===6?.70710678:-.70710678
      }
      if(m*m+n*n<.98)continue
      let min1=Infinity,max1=-Infinity,min2=Infinity,max2=-Infinity
      for(let j=0;j<a.last;j+=3){
        const p=A[j]*m+A[j+1]*n,r=A[j+2]*(attending&&j===9?.63:1)
        min1=min(min1,p-r);max1=max(max1,p+r)
      }
      for(let j=0;j<b.last;j+=3){
        const p=B[j]*m+B[j+1]*n,r=B[j+2]
        min2=min(min2,p-r);max2=max(max2,p+r)
      }
      const d=dx*m+dv*n,plus=max2-min1-d,minus=max1-min2+d
      if(plus<best){best=plus;u=m;v=n}
      if(minus<best){best=minus;u=-m;v=-n}
    }
    // Do not jump from the shallowest pair of segments to a
    // whole-body correction at first contact. The two directions
    // differ most when a head brushes a neighbour's narrow waist.
    const blend=min(1,(depth-.0024)/.0048)
    const amount=min(best,depth*1.52)
    u=along*(1-blend)+u*blend
    v=across*(1-blend)+v*blend
    push=depth+(max(0,amount)-depth)*blend
  }
  const k=min(.0049,push*.936)/(a.weight+b.weight)
  one.x+=u*k*a.weight;one.v+=v*k*a.weight
  two.x-=u*k*b.weight;two.v-=v*k*b.weight
  if(one.kind==='ant')one.squeeze=max(one.squeeze,push)
  if(two.kind==='ant')two.squeeze=max(two.squeeze,push)
}

function contain(h:Hull,g:Galleries){
  if(!h.weight)return
  const b=h.body
  const p=h.xy
  for(const i of [0,9,3,12]){
    if(i>=h.last)continue
    const x=b.x+p[i],v=b.v+p[i+1],r=p[i+2]
    const gap=g.wall(x,v)
    if(gap>r+.001)continue
    let u=g.wall(x+.016,v)-g.wall(x-.016,v)
    let w=g.wall(x,v+.016)-g.wall(x,v-.016)
    if(u*u+w*w<1e-8){u=-p[i];w=-p[i+1]}
    const depth=max(0,r+.0027-gap)
    const k=min(.00283,depth*.44)/(sqrt(u*u+w*w)||1)
    b.x+=k*u;b.v+=k*w
  }
}

const hull=new WeakMap<Body,Hull>()
export class Contact {
  private bodies:Hull[]=[]
  private add(a:Body){
    let h=hull.get(a)
    if(!h)hull.set(a,h=new Hull(a))
    h.fit()
    this.bodies.push(h)
  }
  solve(ants:Ant[],young:Young[],remains:Remains[],g:Galleries){
    const q=this.bodies
    q.length=0
    for(const b of young)if(!b.carrier&&b.transport<.91&&b.lifted<.53)this.add(b)
    // The folded cuticle still occupies space until it is lifted or
    // has collapsed far enough into the humus for others to step over.
    for(const r of remains)if(!r.carrier&&r.lifted<.21&&r.weathered<.6)this.add(r.ant)
    const start=q.length
    for(const a of ants)if(!a.captive){a.squeeze=0;this.add(a)}
    for(let pass=0;pass<3;pass++){
      for(let i=start;i<q.length;i++){
        const a=q[i]
        for(let j=0;j<i;j++)separate(a,q[j])
        contain(a,g)
      }
    }
  }
}
