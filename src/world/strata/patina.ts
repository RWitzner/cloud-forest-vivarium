import { ShaderMaterial, UniformsLib, UniformsUtils, type Texture } from 'three'
import { atlasHeight, perimeter } from './grain'
import { bedX, bedWidth, bedDepth, scars, type hyphae } from './hyphae'
import { projection } from './shadows'
import { Z } from '../terrain'
import { shaft, rim } from './nest'

/** The pressed clay turns into the litter bed here. Run the same
 * lighting and fine pigment on both sides of the mesh boundary. */
export const clayRim=/* glsl */`
  vec3 rimLight(vec3 light, vec3 point, sampler2D dirt, float daylight, float wetness) {
    vec2 dist = abs(point.xz-vec2(${shaft},${rim}));
    if (dist.x>.092 || dist.y>.067 || point.y<1.383) return light;
    vec2 uv=vec2(dot(point.xz,vec2(4.14,.91)),dot(point.xz,vec2(-1.38,4.27)));
    vec4 loam=texture2D(dirt,uv), sand=texture2D(dirt,uv*4.74);
    float diffuse = (.24 + loam.b * 1.37) * (.5+sand.b*.91) * (.72+loam.a*.58);
    vec3 clay = vec3(.034,.0182,.0094) * diffuse;
    float glint=smoothstep(.71,.95,.6*sand.b+.4*loam.a);
    clay+=vec3(.083,.068,.054)*glint*(.48+wetness);
    clay*=mix(vec3(.29,.393,.541),vec3(1.,.959,.936),daylight);
    float rolled= (1.-smoothstep(.049,.092,dist.x))*(1.-smoothstep(.0012,.046+loam.a*.021,dist.y));
    return mix(light,clay,rolled);
  }
`


/** Concealed exhibit lights shared by the soil and its inhabitants. */
export const chamberLight = /* glsl */ `
  float chamberLamp(vec3 delta, vec3 N, float power) {
    float d2 = dot(delta, delta);
    float diffuse = max(0., dot(N, delta * inversesqrt(d2 + .0005)));
    return power * (.105 + diffuse) / (.036 + d2);
  }
  float chamberLight(vec3 pos, vec3 N) {
    float nest = chamberLamp(vec3(-2.362,.701,2.814)-pos,N,.126)
               + chamberLamp(vec3(-1.655,1.054,2.77)-pos,N,.065)
               + chamberLamp(vec3(-2.563,1.238,2.81)-pos,N,.052);
    return nest * (1.-smoothstep(.75,1.18,abs(pos.x+2.16)))
         + chamberLamp(vec3(-4.143,.735,2.697) - pos, N, .29)
         + chamberLamp(vec3(-3.11,.51,2.747) - pos, N, .078)
         + chamberLamp(vec3(-.428,.842,2.689) - pos, N, .191)
         + chamberLamp(vec3(.715,.878,2.725) - pos, N, .095);
  }
`

export function patina(grain: Texture, shade: Texture, fungi: ReturnType<typeof hyphae>, local: Texture) {
  const material = new ShaderMaterial({
    name: 'Stratified earth / observation lights',
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      grain: { value: grain },
      shade: { value: shade },
      localShade: { value: local },
      mycelium: { value: fungi.map },
      bites: { value: fungi.bites },
      day: { value: 1 },
      rain: { value: 0 },
    },
    fog: true,
    vertexShader: /* glsl */ `
      attribute vec3 section;
      attribute vec3 profile;
      varying vec3 vP, vN, vS, vKind;
      #include <fog_pars_vertex>
      void main() {
        vP = (modelMatrix * vec4(position, 1.)).xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vS = section;
        vKind = profile;
        vec4 mvPosition = viewMatrix * vec4(vP, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D grain, shade, mycelium, localShade;
      uniform vec3 bites[${scars}];
      uniform float day, rain;
      varying vec3 vP, vN, vS, vKind;
      #include <fog_pars_fragment>

      ${clayRim}
      ${chamberLight}
      ${projection}

      void main() {
        vec3 normal = normalize(vN);
        vec3 blend = normal * normal;
        blend *= blend;
        blend /= dot(blend, vec3(1.));
        vec3 p = vP * .89;
        vec4 xy = texture2D(grain, p.xy);
        vec4 zy = texture2D(grain, p.zy);
        vec4 xz = texture2D(grain, p.xz);
        vec4 lump = blend.z * xy + blend.x * zy + blend.y * xz;
        vec3 bump = blend.z * vec3(xy.rg - .5, 0.) +
                    blend.x * vec3(0., zy.gr - .5) +
                    blend.y * vec3(xz.r - .5, 0., xz.g - .5);
        // Keep the longer seams aligned to the bedding plane.
        vec2 st = vec2(vS.x, vP.y);
        vec2 bed = texture2D(grain, st * vec2(.118, .255) + .073).ba;
        vec2 mica = texture2D(grain, st * vec2(2.07, 3.04) - vS.z * .7).ba;
        float altitude = vP.y;
        float below = vS.y - altitude;
        float cave = smoothstep(.025, .146, vS.z);
        vec2 contact = texture2D(shade, st / vec2(${perimeter}, ${atlasHeight})).rg;
        float occlusion = contact.r;
        float grainHeight = lump.b * .65 + mica.r * .22 + bed.r * .13;
        float warm = smoothstep(.18, .8, lump.a + .5 * bed.g - .23);
        float bottom = 1. - smoothstep(.24, .45, altitude + (bed.r - .5) * .27 + .048 * sin(st.x * 5.));
        float litter = 1. - smoothstep(.05, .34, below + .2 * (bed.g - .5));
        float relief = 1.83;
        float gleam = .072;
        vec3 hue = mix(vec3(.066, .035, .019), vec3(.111, .049, .021), warm);
        hue = mix(hue, vec3(.051, .043, .035), .71 * bottom);
        hue = mix(hue, vec3(.041, .023, .013), litter);
        float inclusion = smoothstep(.78, .92, .76 * lump.a + .24 * mica.g);
        hue += vec3(.15, .12, .085) * inclusion;
        float shape = vKind.x;
        if (shape > .5) {
          occlusion = 1.;
          if (shape < 1.5) {
            // Fibrous root skin.
            float ridges = texture2D(grain, vec2(vKind.z, st.y * .57)).a;
            hue = mix(vec3(.151,.073,.026), vec3(.426,.226,.103), vKind.y);
            hue *= .53 + .93 * ridges;
            relief = .91;
            gleam = .12;
          } else if (shape < 2.5) {
            hue = mix(vec3(.03,.025,.02), vec3(.201,.164,.128), vKind.y * vKind.y);
            hue *= mix(vec3(.75,.82,.95), vec3(1.3,1.,.75), vKind.z);
            relief = 1.07;
            gleam = .18;
          } else if (shape < 3.5) {
            // Partially decomposed flakes of bark.
            hue = mix(vec3(.04,.023,.013), vec3(.25,.095,.03), vKind.y * vKind.y);
            relief = 1.52;
          } else {
            float quartz=smoothstep(.86,.95,vKind.y);
            hue=mix(vec3(.023,.014,.009),vec3(.39,.228,.119),vKind.y);
            hue=mix(hue,vec3(.414,.337,.256),quartz);
            hue*=.408+.571*vKind.z;
            relief=1.175;
            gleam=.058+quartz*.22;
          }
        }
        float intensity = .087 + 3.68 * grainHeight * grainHeight;
        intensity *= .59 + .8 * bed.r;
        hue *= mix(intensity, 1., shape > .5 ? .39 : .0);
        if (shape < .5) {
          float fiber = contact.g * smoothstep(.16, .6, grainHeight) * (1. - cave * .75);
          hue += vec3(.3,.185,.092) * fiber;
          occlusion += (1. - occlusion) * fiber;
          if (vS.z > .04 && vP.z > 2.37 && normal.y > .05) {
            vec2 uv = vec2((vP.x - (${bedX})) / ${bedWidth}, (${Z} - vP.z) / ${bedDepth});
            float web = texture2D(mycelium, uv).r;
            float cropped = 0.;
            for (int i = 0; i < ${scars}; ++i) {
              vec2 d = vP.xz - bites[i].xy;
              float proximity = 1. - smoothstep(.0008, .009, dot(d,d));
              cropped = max(cropped, bites[i].z * proximity);
            }
            web *= smoothstep(.05, .6, normal.y) * smoothstep(.04, .072, vS.z);
            web *= 1. - smoothstep(.018, .86, cropped);
            hue = mix(hue, vec3(.44,.364,.26), web * .79);
          }
        }
        // A worker's chamber is lined with compressed pellets of clay.
        // Fine quartz and fibres only resolve inside the macro lens.
        float dug = shape < .5 ? vKind.y : 0.;
        if(dug>0.||shape>3.5){
          vec2 uv=vec2(dot(vP,vec3(3.43,1.41,.63)),dot(vP,vec3(-1.07,3.98,2.1)));
          vec4 grit=texture2D(grain,uv);
          vec4 pores=texture2D(grain,uv*4.74);
          // The face turns upwards, through almost a right angle, at the
          // rim. Continue the small grains in the plane of the new slope.
          vec3 slope=vec3(0.);
          if(altitude>1.246){
            vec2 top=vec2(dot(vP.xz,vec2(4.14,.91)),dot(vP.xz,vec2(-1.38,4.27)));
            vec2 side=vec2(dot(vP.zy,vec2(4.311,-.89)),dot(vP.zy,vec2(.763,4.574)));
            float mixAt=smoothstep(1.246,1.372,altitude);
            float across=mixAt*blend.x,over=mixAt*(blend.y+.311*blend.z);
            vec4 rolled=texture2D(grain,top),wall=texture2D(grain,side);
            vec4 fine=texture2D(grain,top*4.74),dust=texture2D(grain,side*4.74);
            grit=grit*(1.-across-over)+rolled*over+wall*across;
            pores=pores*(1.-across-over)+fine*over+dust*across;
            slope=vec3((rolled.x-.5)*over,(wall.y-.5)*across,(rolled.y-.5)*over+(wall.x-.5)*across);
            float sky=smoothstep(1.348,1.53,altitude);
            hue*=1.+sky*.33;
            occlusion=mix(occlusion,1.,sky*.71);
            cave*=1.-sky*.54;
          }
          vec2 ridge=(grit.xy-.5)*.81+(pores.xy-.5)*.43;
          vec3 clay=mix(vec3(.084,.049,.032),vec3(.219,.123,.068),.29*grit.b+.31*grit.a+.4*bed.y);
          float detail=mix(.22,1.31,grit.b)*(.55+.84*pores.b);
          clay*=.47+detail*.76;
          clay+=vec3(.327,.254,.178)*smoothstep(.795,.918,.49*grit.a+.51*pores.b);
          hue=mix(hue,clay,dug*(.611+.122*smoothstep(1.27,1.52,altitude)));
          if(shape>3.5)hue*=.402+.871*detail;
          bump=mix(bump,bump*.437+vec3(ridge,.0)+slope*.96,shape>3.5?.7:dug);
          relief=mix(relief,1.61,dug);
          gleam+=.168*dug*smoothstep(.28,.733,grit.b);
          gleam*=1.-.753*dug*smoothstep(1.298,1.52,altitude);
          float lip = smoothstep(.49,1.,vKind.z);
          occlusion *= 1.-dug*.64*(1.-lip);
        }
        vec3 N = normalize(normal + relief * bump);
        vec3 V = normalize(cameraPosition - vP);
        vec3 L = normalize(vec3(-.54,.87,.49));
        vec3 H = normalize(L + V);
        float ndl = max(0., dot(N, L));
        float spec = pow(max(0., dot(N, H)), 58.);
        float shine = spec * gleam * (.56 + .75 * rain + .26 * litter);
        float ambient = (.187 + .39 * ndl + .086 * N.y) * (1. - .83 * cave);
        float gradient = .86 + .14 * smoothstep(.05, 1.5, altitude);
        vec3 bounce = mix(vec3(.174,.291,.53), vec3(1.,.991,.934), day) * gradient;
        vec3 color = (hue * ambient + vec3(shine) * (1. - cave)) * bounce;

        if (vP.z > 2.2 && vP.x < 1.55 && vS.z > .001) {
          float light = chamberLight(vP, N);
          float reveal = smoothstep(.009, .116, ${Z} - vP.z);
          float wet = pow(max(0., dot(N, normalize(V + vec3(-.25,.84,.13)))), 48.);
          vec3 diffuse = hue * (1. + normal.y * .21);
          float amber = 1.+.117*dug;
          light *= 1.-dug*(.246-.274*normal.y);
          color += (diffuse + gleam * wet * .575) * vec3(1., .637*amber, .276*amber*amber) * light * reveal;
        }
        color *= (.067 + .933 * occlusion) * smoothstep(.0, .135, altitude);
        if(dug>0.)color=rimLight(color,vP,grain,day,rain);
        if(vP.z>2.42 && vP.x< -1.226 && vP.x> -3.015) color*=1.-.906*texture2D(localShade,galleryPlane(vP)).r;
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  return material
}
