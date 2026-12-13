import * as T from 'three'
import { chamberLight } from '../../world/strata/patina'
import { random } from '../../world/terrain'

function shape(seed:number,pulp:boolean){
  const pos:number[]=[],tri:number[]=[],tissue:number[]=[]
  const rand=random(seed)
  const {sin,cos,exp,abs,max,PI}=Math
  // The testa has a rolled seam and a hooked beak. On the softer fruit
  // the individual torn filaments curve out from a pulpy receptacle.
  function lobe(part:number,phase=0){
    const strand=part===2,body=part===1,seed=part===0
    const n=strand?8:body?34:32,rings=strand?9:body?26:32
    const start=pos.length/3,lean=(rand()-.5)*.177,wave=rand()*6.28
    const extent=.47+rand()*.452,vein=.019+.041*rand()
    const warm=rand()
    for(let i=0;i<=rings;i++){
      const t=i/rings,angle=t*PI,bell=max(.002,sin(angle))
      const z=-.5*cos(angle)
      const curve=phase+t*.522+.127*sin(t*4.92+wave)
      const f=bell**.74*(.141+.167*t)
      for(let j=0;j<n;j++){
        const u=j/n*2*PI,c=cos(u),s=sin(u)
        const seam=abs(s+.11*sin(t*7))
        const lip=exp(-((seam-.137)**2)/.0038)
        if(strand){
          const slim=bell**.657*vein*(1+.197*cos(t*16.4+phase))
          const x=cos(curve)*f+lean*t+.032*sin(4*t)+slim*c
          const y=.158+sin(curve)*f*.745+slim*s
          pos.push(x,y,-.374+extent*t+.037*c*bell)
          tissue.push(1.37,.734+.237*rand(),.32+.54*warm+.14*rand())
        }else{
          const r=seed?bell**.87*(.896-.52*z+.139*lip-.037*cos(13.71*t)):
            bell**.67*(.74-.21*z+.087*sin(t*25.6+u*2))
          const lump=seed?.016*cos(8*u+4*t):.188*sin(u*5+17*t)+.104*sin(u*3-8*t)+.04*cos(9*u-3*t)
          const b=r*(1+lump+(seed?.024:.085)*rand())
          const x=(seed?.314:.329)*b*c+.093*z*z+.031*sin(t*7)
          const y=(seed?.239:.243)*b*s+.065*z+(seed?.172:.137)
          const beak=exp(-((.923-t)**2)/.0048)
          pos.push(x+.057*beak,y+.029*beak,z+.021*beak+.028*bell*c)
          tissue.push(seam,.719+.281*rand(),lip*.52+.48*rand())
        }
        if(i){
          const a=start+i*n+j,b=start+i*n+(j+1)%n
          tri.push(a-n,b-n,b,a-n,b,a)
        }
      }
    }
  }
  lobe(pulp?1:0)
  if(pulp)for(let k=0;k<8;k++)lobe(2,k*.78539+.44*rand())
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('tissue',new T.Float32BufferAttribute(tissue,3))
  geo.setIndex(tri)
  geo.computeVertexNormals()
  return geo
}

/** Two sizes of cross section. A warm, pitted achene with a seam, and a
 * softer piece of the red pulp around it. The same seed moves from the
 * moss into a returning worker's jaws, then into the soldier's mandibles. */
export function harvest(seed:number){
  const root=new T.Group()
  root.name='Fig harvest'
  const mat=new T.ShaderMaterial({
    uniforms:{day:{value:1}},
    vertexShader:/* glsl */`
      attribute vec3 tissue;
      attribute vec4 grain;
      varying vec3 vN,vP,vLocal,vTissue;
      varying vec4 vGrain;
      void main(){
        vec3 p=position;
        float lobe=sin(p.z*18.1+grain.z*31.7);
        p.xy*=1.+grain.x*.147*lobe;
        p.x+=grain.x*grain.z*(.251*p.z+.044*sin(p.z*9.));
        p.z+=grain.x*.028*sin(p.x*19.+grain.z*52.);
        p.x+=smoothstep(-.046,.046,p.x-.017*lobe)*grain.w*.064*max(0.,p.z+.28);
        vP=(instanceMatrix*vec4(p,1.)).xyz;
        vN=normalize(mat3(instanceMatrix)*normal);
        vTissue=tissue;vGrain=grain;vLocal=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
      }
    `,
    fragmentShader:/* glsl */`
      uniform float day;
      varying vec3 vN,vP,vLocal,vTissue;
      varying vec4 vGrain;
      ${chamberLight}
      float noise3(vec3 p){
        vec3 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        vec4 n=dot(i,vec3(3.017,91.37,47.211))+vec4(0.,3.017,91.37,94.387);
        vec4 a=mix(fract(sin(n)*43137.345),fract(sin(n+47.211)*43137.345),f.z);
        vec2 b=mix(a.xz,a.yw,f.x);
        return mix(b.x,b.y,f.y);
      }
      void main(){
        vec3 V=normalize(cameraPosition-vP);
        float fleshy=vGrain.x;
        float id=vGrain.z;
        vec3 at=vLocal+id*57.17;
        float grain=noise3(at*34.);
        float vein=noise3(at*vec3(21.,22.,5.)+grain*.22);
        float freckle=noise3(at*61.);
        float fibre=smoothstep(.35,.76,vein+.159*grain);
        vec3 Q=at*92.;
        vec3 N=normalize(vN+.053*sin(Q.yzx+grain*5.)+.058*sin(Q*.56+vein*6.2));
        vec3 L=normalize(vec3(-.5,.87,.47));
        float furrow=sin(21.*vLocal.z+id*4.72)+.55*cos(42.*vLocal.z+.27*grain);
        float mid=abs(vLocal.x-.049*furrow-.035*grain);
        float fissure=(1.-smoothstep(.007,.032,mid))*smoothstep(-.46,.01,vLocal.z);
        float pith=1.-smoothstep(.052,.154,mid);
        float edge=smoothstep(.14,.46,vTissue.x);
        float papilla=smoothstep(.41,.749,freckle);
        float hilum=1.-smoothstep(.362,.489,vLocal.z);
        vec3 hull=mix(vec3(.248,.085,.023),vec3(.62,.346,.107),id);
        hull*=.43+.58*edge;
        hull+=vec3(.231,.135,.052)*vTissue.z;
        hull*=.089+.911*hilum;
        hull*=.669+.35*fibre+.131*papilla;
        vec3 flesh=mix(vec3(.101,.016,.009),vec3(.488,.072,.031),fibre);
        flesh*=mix(.647,1.04,id);
        flesh+=vec3(.381,.182,.047)*smoothstep(.47,1.14,vTissue.z)*(.71+.69*papilla);
        flesh=mix(flesh,vec3(.598,.232,.066)*(.593+.416*grain),
          smoothstep(1.05,1.31,vTissue.x)*smoothstep(.46,.79,vTissue.z+fibre*.26));
        vec3 base=mix(hull,flesh,fleshy)*vTissue.y*(.77+.468*grain);
        vec3 broken=vec3(.471,.267,.096)*(.86+.267*freckle+.24*grain);
        base=mix(base,broken,vGrain.w*pith*(.227+.64*fibre));
        base*=1.-.86*vGrain.w*fissure;
        float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
        vec3 daylight=mix(vec3(.069,.145,.284),vec3(1.,.959,.751),day);
        vec3 sun=(.201+.555*max(0.,dot(N,L)))*daylight;
        float lamp=chamberLight(vP,N);
        vec3 light=mix(sun,vec3(1.,.711,.469)*(.14+.659*lamp),vGrain.y);
        float ao=.616+.384*smoothstep(-.03,.22,vLocal.y);
        vec3 col=light*(base+.055*fresnel)*ao;
        float h=max(0.,dot(N,normalize(L+V)));
        float bloom=.091*pow(h,27.);
        float spec=pow(h,67.+fleshy*87.);
        col+=light*(spec*(.207+.78*fleshy)*(.441+.754*freckle)+bloom);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const variants=[0,1].map(pulp=>{
    const mesh=new T.InstancedMesh(shape(seed+pulp,!!pulp),mat,215)
    const update=new T.InstancedBufferAttribute(new Float32Array(4*215),4)
    update.setUsage(T.DynamicDrawUsage)
    mesh.geometry.setAttribute('grain',update)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count=0;mesh.frustumCulled=false
    mesh.name=pulp?'Ripe fig pulp':'Seeds from split figs'
    root.add(mesh)
    return {mesh,update}
  })
  const scale=new T.Vector3(),offset=new T.Vector3(),transform=new T.Matrix4()
  function begin(day:number){
    mat.uniforms.day.value=day
    for(const {mesh} of variants)mesh.count=0
  }
  function put(pos:T.Vector3,q:T.Quaternion,size:number,id:number,skin:boolean,inside:number,lift:number,cracked=0){
    const {mesh,update}=variants[skin?1:0],i=mesh.count++
    if(i>=215){mesh.count=215;return}
    const k=(id*.61803)%1
    scale.set(size*(.88+.264*k),size,size)
    offset.set(0,-size*.164*lift,0).applyQuaternion(q).add(pos)
    mesh.setMatrixAt(i,transform.compose(offset,q,scale))
    update.setXYZW(i,+skin,inside,k,cracked)
  }
  function end(){
    for(const {mesh,update} of variants){
      mesh.visible=mesh.count>0
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=update.needsUpdate=true
    }
  }
  return {root,begin,put,end}
}
