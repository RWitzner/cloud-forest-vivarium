import * as T from 'three'
import { clamp } from './terrain'
import { clayRim } from './strata/patina'
import { footprints } from './footprints'
import type { Moisture } from '../life/moisture'

/** A thin pressure field shared by floor and moss. Fallen material both
 * darkens the ground and presses the tiny shoots down under its weight. */
export function bedding(clay:Record<string,T.IUniform>){
  const scale=78,width=12*scale,height=6*scale
  const cells=new Uint8Array(width*height*2)
  const field=new T.DataTexture(cells,width,height,T.RGFormat)
  field.minFilter=field.magFilter=T.LinearFilter
  const small=footprints()
  const water={value:null as T.DataTexture|null}
  let version=-1
  function wet(moss:Moisture){
    if(!water.value){
      water.value=new T.DataTexture(moss.film,moss.width,moss.height,T.RedFormat)
      water.value.minFilter=water.value.magFilter=T.LinearFilter
    }
    if(version!==moss.revision){
      version=moss.revision
      water.value.needsUpdate=true
    }
  }
  const contact=(x:number,z:number,r:number,w:number,yaw:number,force=1,pad=false)=>{
    const u=(x+6)*scale-.5,v=(z+3)*scale-.5
    const dirX=Math.sin(yaw),dirZ=Math.cos(yaw)
    const bounds=Math.max(r,w)*scale
    const x0=Math.max(0,Math.floor(u-bounds)),x1=Math.min(width-1,u+bounds)
    const z0=Math.max(0,Math.floor(v-bounds)),z1=Math.min(height-1,v+bounds)
    for(let i=z0;i<=z1;i++)for(let j=x0;j<=x1;j++){
      const a=((j-u)*dirX+(i-v)*dirZ)/(r*scale)
      const b=((j-u)*dirZ-(i-v)*dirX)/(w*scale)
      const falloff=1-a*a-b*b
      const weight=(pad?clamp(falloff)**2:clamp(2.84*falloff))*force*255
      const k=2*(i*width+j)
      if(weight>cells[k])cells[k]=weight
      if(pad&&weight>cells[k+1])cells[k+1]=weight
    }
  }
  function apply(material:T.MeshStandardMaterial,kind:'moss'|'soil'|'crumb'|'shred'){
    material.onBeforeCompile=s=>{
      s.uniforms.pressure={value:field}
      const origin=kind==='moss'?'instanceMatrix[3].xz':'position.xz'
      const bend=kind==='moss'?`
        // Thin shoots part where an animal's feet and flanks brush
        // them, even at the edge of its much smaller contact shadow.
        float brush = texture2D(pressure,pos/vec2(12.,6.)+.5).g;
        load = max(load,.925*smoothstep(.011,.278,brush));
        load *= 1.-smoothstep(2.34,2.52,instanceMatrix[3].y);
        float lean=dot(pos,vec2(54.,27.));
        transformed.xz += vec2(sin(lean),cos(lean*1.27))*.19*position.y*position.y;
        transformed.y *= 1. - .985*load;
      `:kind==='crumb'?'transformed.y-=.022*load;':kind==='shred'?`
        // A curled tip and its midrib share the weight on the blade.
        float midrib=texture2D(pressure,fold.xy/vec2(12.,6.)+.5).r;
        load=max(load,.91*midrib);
        transformed.y-=(fold.z+.001)*smoothstep(.012,.71,load);
      `:''
      // Several sizes of wet humus overlap. Large bits retain broken
      // fibres, while water settles in the pores between smaller grains.
      if(kind==='soil'){
        Object.assign(s.uniforms,{rimGrain:clay.grain,rimDay:clay.day,rimRain:clay.rain})
        s.fragmentShader='uniform sampler2D rimGrain; uniform float rimDay,rimRain;\n'+clayRim+s.fragmentShader
          .replace('#include <opaque_fragment>',`
            outgoingLight=rimLight(outgoingLight,contactPoint,rimGrain,rimDay,rimRain);
            #include <opaque_fragment>
          `).replace('#include <normal_fragment_maps>',`
            vec4 clod=texture2D(normalMap,vNormalMapUv);
            vec2 st=mat2(4.137,-2.36,2.36,4.137)*vNormalMapUv+vec2(.31,.463);
            vec4 fines=texture2D(normalMap,st);
            vec4 dust=texture2D(normalMap,st*3.93);
            float relief=.35*clod.a+.49*fines.a+.16*dust.a;
            float pits=1.-smoothstep(.124,.348,relief);
            float film=(.44+.56*saturated)*pits;
            diffuseColor.rgb*=(.55+1.01*fines.a+.53*dust.a)*(.719+.376*smoothstep(.096,.328,relief));
            diffuseColor.rgb+=vec3(.143,.086,.049)*smoothstep(.47,.697,.258*clod.a+.508*fines.a+.234*dust.a);
            vec2 coarse=(clod.xy*2.-1.)*normalScale;
            vec2 slope=coarse*.85+mat2(.868,.496,-.496,.868)*((fines.xy-.5)*5.1+(dust.xy-.5)*3.88);
            normal=normalize(tbn*vec3(slope*(1.-film*.52),1.));
            roughnessFactor=clamp(roughnessFactor*(.91-.294*film-.51*smoothstep(.281,.57,fines.a)),.176,.86);
          `)
      }
      if(kind==='shred'){
        s.vertexShader='attribute vec3 fold;\n'+s.vertexShader
        s.uniforms.fray=clay.grain
        // Damp, crumbling margins wear away before the tougher fibres.
        // Anchor the fine breaks to the soil even as the blades flatten.
        s.fragmentShader='uniform sampler2D fray;\n'+s.fragmentShader.replace(
          '#include <map_fragment>',`
            #include <map_fragment>
            vec2 rim=abs(vMapUv-.5);
            vec4 patchwork=texture2D(fray,contactPoint.xz*1.77);
            vec4 threads=texture2D(fray,contactPoint.xz*4.928);
            float edge=min(.46-rim.x,(.5-rim.y)*3.1);
            float loss=.44*(.625-patchwork.a)+.19*(.6-threads.b);
            float border=edge-max(.006,loss);
            if(border<0.)discard;
            float stain=smoothstep(.22,.57,patchwork.b*.73+threads.a*.27);
            float dry=1.-smoothstep(.0,.046,border);
            diffuseColor.rgb*=mix(vec3(.48,.369,.32),vec3(1.43,1.35,1.29),stain);
            diffuseColor.rgb+=vec3(.118,.058,.017)*dry*(.16+1.23*threads.a);
          `)
      }
      s.vertexShader='uniform sampler2D pressure;\n'+s.vertexShader.replace(
        '#include <begin_vertex>',`
          #include <begin_vertex>
          vec2 pos=${origin};
          float load=texture2D(pressure,pos/vec2(12.,6.)+.5).r;
          ${bend}
          vColor.rgb *= 1.-.56*load;
        `)
    }
    material.customProgramCacheKey=()=>kind+'Pressure'
  }
  // The key light is too broad to resolve the individual toe pads. Project
  // their soft local occlusion onto both the loam and any fallen leaves.
  function shade(material:T.MeshStandardMaterial){
    const before=material.onBeforeCompile,key=material.customProgramCacheKey()
    material.onBeforeCompile=(s,r)=>{
      before.call(material,s,r)
      s.uniforms.soleMask={value:field}
      s.uniforms.fineShade={value:small.map}
      s.uniforms.fineRegion={value:small.region}
      s.uniforms.localWater=water
      s.vertexShader='varying vec3 contactPoint;\n'+s.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\ncontactPoint=position;')
      s.fragmentShader='varying vec3 contactPoint; uniform sampler2D soleMask,localWater,fineShade; uniform vec3 fineRegion;\n'+s.fragmentShader.replace(
        '#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          float saturated=smoothstep(.58,.988,texture2D(localWater,contactPoint.xz/vec2(12.,6.)+.5).r);
          saturated*=1.-smoothstep(2.33,2.77,contactPoint.y);
          diffuseColor.rgb*=1.-.29*saturated;
          float grain=texture2D(normalMap,vNormalMapUv).a;
          roughnessFactor*=1.-(.104+.372*(1.-smoothstep(.181,.531,grain)))*saturated;
        `).replace(
        '#include <opaque_fragment>',`
          float toes=texture2D(soleMask,contactPoint.xz/vec2(12.,6.)+.5).g;
          vec2 pos=(contactPoint.xz-fineRegion.xy)*fineRegion.z;
          vec2 m=min(pos,vec2(1.)-pos);
          float fade=smoothstep(.001,.144,min(m.x,m.y));
          if(fade>0.)toes=max(toes,fade*texture2D(fineShade,pos).r);
          outgoingLight*=1.-.83*toes*(1.-smoothstep(2.32,2.55,contactPoint.y));
          #include <opaque_fragment>
        `)
    }
    material.customProgramCacheKey=()=>key+'-pads'
  }
  return {
    apply,contact,shade,wet,small,
    reset:()=>{cells.fill(0);field.needsUpdate=true}
  }
}
export type Bedding=ReturnType<typeof bedding>
