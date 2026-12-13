import { MeshStandardMaterial } from 'three'

/** Individual lenses on the curved surface of a compound eye. The dark
 * pseudopupil follows the observer as different facets face the camera. */
export function compoundEyes(){
  const eyes=new MeshStandardMaterial({roughness:.258,metalness:.118,vertexColors:true})
  eyes.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 cornea;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        cornea=vec3((position.x-.0134*sign(position.x))/.0072,
                    (position.y-.001+(position.z-.054)*.1714)/.0104,(position.z-.054)/.0105);
      `)
    shader.fragmentShader='varying vec3 cornea;\n'+shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 shell=normalize(cornea);
        // Two offset lattices describe one honeycomb of optical axes.
        vec2 p=shell.yz*(24./(1.+abs(shell.x)));
        const vec2 pitch=vec2(1.,1.73205);
        vec2 a=mod(p,pitch)-.5*pitch;
        vec2 b=mod(p+.5*pitch,pitch)-.5*pitch;
        vec2 cell=dot(a,a)<dot(b,b)?a:b;
        float gain=fract(52.9829*fract(dot(p-cell,vec2(.06711056,.00583715))));
        float detail=1.-smoothstep(.27,.95,max(length(dFdx(p)),length(dFdy(p))));
        float iris=dot(normal,normalize(vViewPosition));
        float crown=max(abs(cell.x),dot(abs(cell),vec2(.5,.866025)));
        float ring=smoothstep(.363,.519,crown);
        float night=smoothstep(.261,.83,-shell.y);
        vec3 bronze=mix(vec3(.157,.081,.037),vec3(.041,.032,.029),night);
        float dark=smoothstep(.79,.981,iris);
        diffuseColor.rgb=mix(bronze,vec3(.003,.004,.006),dark)
          *mix(.81,1.01+.44*(gain-.5)-.57*ring,detail);
        roughnessFactor+=.077*detail*(gain-.5);
        // Small highlights resolve into dots on the individual facets.
        normal=normalize(normal+vec3(cell.y,cell.x,0.)*.078*detail);
      `)
  }
  return eyes
}
