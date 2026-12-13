import * as T from 'three'
import { clamp, random, smooth } from '../../world/terrain'
import { v3 } from '../../world/craft'

interface Bead {
  a:number
  b:number
  c:number
  uvw:T.Vector3
  radius:number
  life:number
  age:number
  bias:number
}

/** Project one pose, lazily, for all vertical rays in this frame. Indexed
 * runs cover small contiguous patches of the skin. Test each run's bounds
 * before looking for the topmost triangle struck by this drop. */
function rainSurface(root:T.Group,skin:T.Mesh){
  const pos=skin.geometry.getAttribute('position') as T.BufferAttribute
  const tri=skin.geometry.index!.array
  const p=new Float32Array(pos.count*3)
  let version=-1
  const parts:{start:number,end:number,minX:number,maxX:number,minZ:number,maxZ:number}[]=[]
  for(let i=0;i<tri.length;i+=288){
    parts.push({start:i,end:Math.min(i+288,tri.length),minX:0,maxX:0,minZ:0,maxZ:0})
  }
  function project(){
    version=pos.version
    const e=root.matrix.elements,src=pos.array
    for(let i=0;i<p.length;i+=3){
      const x=src[i],y=src[i+1],z=src[i+2]
      p[i]=e[0]*x+e[4]*y+e[8]*z+e[12]
      p[i+1]=e[1]*x+e[5]*y+e[9]*z+e[13]
      p[i+2]=e[2]*x+e[6]*y+e[10]*z+e[14]
    }
    for(const part of parts){
      let ax=Infinity,bx=-Infinity,az=Infinity,bz=-Infinity
      for(let j=part.start;j<part.end;j++){
        const k=3*tri[j]
        ax=Math.min(ax,p[k]);bx=Math.max(bx,p[k])
        az=Math.min(az,p[k+2]);bz=Math.max(bz,p[k+2])
      }
      part.minX=ax;part.maxX=bx;part.minZ=az;part.maxZ=bz
    }
  }
  return (x:number,z:number,from:number,to:number)=>{
    if(pos.version!==version)project()
    let best=-1,u=0,v=0
    for(const part of parts){
      if(x<part.minX||x>part.maxX||z<part.minZ||z>part.maxZ)continue
      for(let j=part.start;j<part.end;j+=3){
        const a=3*tri[j],b=3*tri[j+1],c=3*tri[j+2]
        const ax=p[a],az=p[a+2],dx=x-ax,dz=z-az
        const bx=p[b]-ax,bz=p[b+2]-az,cx=p[c]-ax,cz=p[c+2]-az
        const det=bx*cz-bz*cx
        if(det>=-1e-10)continue
        const s=(dx*cz-dz*cx)/det,t=(bx*dz-bz*dx)/det
        if(s<0||t<0||s+t>1)continue
        const h=p[a+1]*(1-s-t)+p[b+1]*s+p[c+1]*t
        if(h>from||h<to)continue
        to=h;u=s;v=t;best=j
      }
    }
    if(best>=0)return {a:tri[best],b:tri[best+1],c:tri[best+2],uvw:v3(1-u-v,u,v),y:to}
  }
}

/** Rain that passes the canopy meets the animated skin, including the limbs.
 * Keep the triangle and barycentric weights so water follows the breathing
 * animal. Drops flatten and disperse on the first landing after a jump. */
export function beading(root:T.Group,skin:T.Mesh,variant:number,film:{value:number}){
  const n=86
  const mesh=new T.InstancedMesh(
    new T.SphereGeometry(1,18,10,0,Math.PI*2,0,Math.PI*.591),
    new T.ShaderMaterial({
      depthWrite:false,transparent:true,
      uniforms:{day:{value:1}},
      vertexShader:/*glsl*/`
        varying vec3 eye,n;
        varying float lip;
        void main(){
          mat3 basis=mat3(instanceMatrix);
          vec3 slope=normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
          vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
          n=normalize(mat3(modelMatrix)*basis*slope);
          eye=cameraPosition-p.xyz;
          lip=position.y;
          gl_Position=projectionMatrix*viewMatrix*p;
        }
      `,
      fragmentShader:/*glsl*/`
        uniform float day;
        varying vec3 eye,n;
        varying float lip;
        void main(){
          vec3 N=normalize(n),v=normalize(eye);
          vec3 R=reflect(-v,N);
          float angle=1.-clamp(dot(N,v),0.,1.);
          float rim=pow(angle,3.8);
          float panel=smoothstep(.932,.985,dot(R,normalize(vec3(-.69,.75,.49))));
          float point=smoothstep(.98,.998,dot(R,normalize(vec3(.33,.87,-.37))));
          float strip=smoothstep(.88,.97,R.y)*smoothstep(.72,.93,1.-abs(R.z));
          float curve=1.-smoothstep(.033,.22,abs(R.y+.49));
          float reflection=(1.54*panel+3.36*point+.49*strip+.29*curve)*(.24+.76*day);
          float dark=.061+.37*(1.-smoothstep(.09,.49,lip))+.19*angle;
          vec3 tint=mix(vec3(.45,.83,1.),vec3(1.,.96,.81),day);
          vec3 light=tint*(reflection+rim*.31)+vec3(.014,.02,.025);
          float alpha=clamp(dark+rim*.4+1.6*reflection,0.,.97);
          gl_FragColor=vec4(light,alpha*smoothstep(-.266,-.035,lip));
        }
      `,
    }),n)
  mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=6
  mesh.name='Rain clinging to the skin'
  root.add(mesh)
  const list:Bead[]=[]
  const rand=random(0x33c091+variant)
  const hitSkin=rainSurface(root,skin)
  const temp=v3(),normal=v3(),up=v3(0,1,0),joint=new T.Object3D()
  let last=0,first=true
  function intercept(x:number,z:number,from:number,to:number,size:number){
    const p=root.position,s=root.scale.x
    if(from<p.y-.012||to>p.y+.57*s||(x-p.x)**2+(z-p.z)**2>.388*s*s)return
    const hit=hitSkin(x,z,from,to)
    if(!hit)return
    const {a,b,c,uvw}=hit
    const tissue=skin.geometry.getAttribute('organ').getX(a)
    if(tissue<1.5){
      const radius=.0037+.0107*size**1.84+.0038*rand()
      const life=1.6+rand()*6.8
      if(list.length===n)list.shift()
      list.push({a,b,c,radius,life,age:0,uvw,bias:rand()-.5})
      film.value=clamp(film.value+.08+size*.095)
    }
    return hit.y
  }
  function update(time:number,day:number,hop:number){
    const dt=Math.max(0,time-last)
    last=time
    film.value*=Math.exp(-dt*.072)
    mesh.material.uniforms.day.value=day
    // Let the first dry frame compile the wet shader with no instances.
    if(!list.length){mesh.count=0;mesh.visible=first;first=false;return}
    const {position:p,normal:g}=skin.geometry.attributes
    let j=0
    for(let i=list.length-1;i>=0;i--){
      const b=list[i],s=b.uvw
      const centre=joint.position
      centre.fromBufferAttribute(p,b.a).multiplyScalar(s.x)
        .addScaledVector(temp.fromBufferAttribute(p,b.b),s.y)
        .addScaledVector(temp.fromBufferAttribute(p,b.c),s.z)
      normal.fromBufferAttribute(g,b.a).multiplyScalar(s.x)
        .addScaledVector(temp.fromBufferAttribute(g,b.b),s.y)
        .addScaledVector(temp.fromBufferAttribute(g,b.c),s.z).normalize()
      const vertical=temp.copy(normal).applyQuaternion(root.quaternion).y
      const landing=smooth(.68,.81,hop)*(1-smooth(.86,.95,hop))
      b.age+=dt*(1+4*clamp(.65-vertical)+54*landing)
      if(b.age>=b.life){list.splice(i,1);continue}
      const q=1-smooth(.37,1,b.age/b.life),r=b.radius*(.32+.68*q)
      const squash=.57+.19*q-.26*Math.exp(-b.age*30)+b.bias*.24
      centre.addScaledVector(normal,-r*.049)
      joint.quaternion.setFromUnitVectors(up,normal)
      joint.scale.set(r,r*squash,r*(1.13-.13*vertical+.33*b.bias))
      joint.updateMatrix()
      mesh.setMatrixAt(j++,joint.matrix)
    }
    mesh.count=j;mesh.visible=j>0
    mesh.instanceMatrix.needsUpdate=true
  }
  return {mesh,intercept,update}
}
