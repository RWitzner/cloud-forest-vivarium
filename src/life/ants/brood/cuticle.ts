import {
  Data3DTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, ShaderMaterial,
} from 'three'
import { random } from '../../../world/terrain'
import { chamberLight } from '../../../world/strata/patina'

function corpuscles(seed: number) {
  const size = 64, rng = random(seed ^ 0xc4072015)
  const data = new Uint8Array(size ** 3 * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rng() * 256
    data[i+1] = rng() * 256
    data[i+3] = rng() * 256
  }
  // Soft, irregular granules suspended in a repeating volume. Slice
  // through them at a second scale for the pores of the integument.
  for (let i = 0; i < 2048; i++) {
    const a = rng()*size, b = rng()*size, c = rng()*size, r = 1.16 + 1.71*rng()
    const mask = size - 1
    for (let z = Math.ceil(c-r); z <= c+r; z++)
    for (let y = Math.ceil(b-r); y <= b+r; y++)
    for (let x = Math.ceil(a-r); x <= a+r; x++) {
      const d = 1 - ((x-a)**2 + (y-b)**2 + (z-c)**2)/(r*r)
      const k = 2 + 4*((x & mask) + size*((y & mask) + size*(z & mask)))
      if (d > 0) data[k] = Math.max(data[k], d*d*255)
    }
  }
  const map = new Data3DTexture(data, size, size, size)
  map.wrapS = map.wrapT = map.wrapR = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

export function cuticle(seed: number) {
  const grain = corpuscles(seed)
  const material = new ShaderMaterial({
    name: 'Chorion, larval integument and developing cuticle',
    side: DoubleSide,
    uniforms: { grain: { value: grain }, day: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 tissue, surface, donor;
      attribute vec4 life, motion;
      attribute vec2 condition;
      varying float vShed, vSatiety;
      varying vec3 vTissue, vP, vN, vLocal, vSurface;
      varying vec4 vLife, vRay;

      mat2 tilt(float a) {
        return mat2(cos(a), -sin(a), sin(a), cos(a));
      }
      // The receiving end bulges as the middle of the capillary bridge
      // pinches shut. The pulse then continues down the oesophagus.
      float liquidRadius(float u, float current, float swallow) {
        float centre = .62 - .37 * current;
        float meniscus = .71 + .537 * (1.-smoothstep(.0,.331,abs(u-centre)));
        float waist = 1.-smoothstep(.071,.291,abs(u-.541));
        float r = sqrt(max(.00001,4.*u*(1.-u)));
        return r * meniscus * (1.-swallow*waist) * (1.-.313*swallow);
      }
      void share(inout vec3 p, inout vec3 n) {
        p=vec3(0.,.098,.345);
        p.yz=tilt(motion.x)*p.yz;
        p.xz=tilt(motion.y)*p.xz;
        p+=vec3(0.,.162,.127);
        if(life.y<.684 || dot(donor,donor)<.01)return;
        vec3 span=(donor-p)*.438-vec3(0.,.039,.0);
        float lengthScale=clamp(length(span),.081,.233);
        vec3 z=normalize(span+vec3(0.,0.,.001));
        vec3 x=normalize(cross(vec3(.0,1.,.0),z));
        vec3 y=cross(z,x);
        float exchange=smoothstep(.684,.995,life.y);
        float pulse=sin(motion.w+.414);
        float current=.5+.5*cos(motion.w-1.11);
        float swallow=smoothstep(.581,.962,pulse);
        float u=surface.z;
        float diameter=(.017+.039*lengthScale)*exchange;
        float r=diameter*liquidRadius(u,current,swallow);
        float dr=liquidRadius(u+.015,current,swallow)-liquidRadius(u-.015,current,swallow);
        vec3 radial=x*surface.x+y*surface.y;
        p+=lengthScale*z*mix(1.-exchange,1.,u)+radial*r;
        p.y-=.022*exchange*u*(1.-u);
        n=normalize(radial-z*dr*diameter/(.03*lengthScale));
      }
      // The seam parts at the anterior end. The advancing lip buckles,
      // then folds back underneath the abdomen as the new skin expands.
      void ecdysis(inout vec3 p, inout vec3 n) {
        float progress=abs(condition.x), kind=tissue.x;
        float front=.586-progress*1.245;
        float wobble=sin(39.*p.z+7.*life.z+7.*p.x);
        float opening=smoothstep(front-.113,front+.136,p.z+.013*wobble);
        if(condition.x<0.) {
          float closed=1.-opening;
          if(kind>5.5) {
            float neck=smoothstep(.044,.382,p.z);
            float old=.174-.051*smoothstep(-.21,.16,p.z)+.094*smoothstep(.19,.42,p.z);
            p.x=mix(p.x,p.x*(.564-.36*neck)-.029*sin(6.3*(p.z+.5)),closed);
            p.y=mix(p.y,old+(p.y-.14)*(.536-.31*neck),closed);
          } else {
            p.y=mix(p.y,.228+.65*(p.y-.171),closed);
            p.x*=1.-.311*closed;
          }
          p.z*=1.-.089*closed;
          return;
        }
        bool body=kind<1.5 || abs(kind-6.)<.1 || kind>10.5;
        float lateral=body?sign(surface.x):smoothstep(-.053,.053,p.x)*2.-1.;
        float membrane=smoothstep(.059,.271,p.y);
        float fold=sin(44.*p.z+5.*p.x+7.*progress+16.*life.z);
        float ripple=sin(53.*p.z+21.*p.y+3.1*life.z);
        float upper=body?max(0.,surface.y):membrane*.43;
        float split=(.102*upper + .027*fold - .067*p.x)*smoothstep(.0,.132,progress);
        opening=smoothstep(front-.09,front+.165,p.z+split);
        float pull=smoothstep(-.03,.31,p.z+split-front);
        float crinkle=.41*smoothstep(.0,.71,progress)+.59*opening;
        float side=(kind<.5?.139:.101)*upper*upper*membrane*opening;
        p.x+=lateral*side*(.92+.19*wobble);
        p.x*=(1.-opening*.103-pull*.17) * (1.+.091*fold*crinkle);
        p.y*=1.+crinkle*(.122*fold-.21);
        p.y=mix(p.y,.035+.153*p.y+.013*ripple,opening);
        p.z=mix(p.z,front+.068-.062*upper+.116*p.x+.021*fold+.012*ripple,opening);
        float spent=smoothstep(.618,1.,progress);
        p.x*=1.-spent;
        p.y*=1.-spent;
        p.z=mix(p.z,-.361,spent);
        n.xy=tilt(lateral*opening*1.19)*n.xy;
        n.yz=tilt((.441*ripple+.38*cos(44.*position.z+5.*position.x+7.*progress+16.*life.z))*crinkle)*n.yz;
      }
      void main() {
        vec3 p = position, n = normal;
        vTissue = tissue;
        vSurface = surface;
        vLife = life;
        vShed = max(0.,condition.x);
        vSatiety = condition.y;
        if(tissue.x < .5){
          float cap = smoothstep(.042,.445,p.z);
          p.x += (.011 * motion.x + .019 * (life.z - .5)) * cap;
          p.y += motion.x * .006 * cap;
          p.x *= .95 + .09 * life.z;
        } else if(tissue.x > 12.5) {
          share(p,n);
        } else if(tissue.x < 5.5){
          float neck = smoothstep(.026, .378, p.z);
          mat2 pitch = tilt(neck * motion.x);
          mat2 turn = tilt(neck * motion.y);
          vec3 q = p - vec3(0.,.162,.127);
          q.yz = pitch * q.yz;
          q.xz = turn * q.xz;
          n.yz = pitch * n.yz;
          n.xz = turn * n.xz;
          // A contraction travels down the abdomen. Keep the low points
          // resting on the substrate and the head on the mouth rig.
          float low = smoothstep(.0,.184,p.y) * (1.-neck);
          float squeeze = sin(20.*p.z - motion.z * 3.4);
          // A larva can settle onto either flank. Bend the centre line
          // below the neck without disturbing the mouth or the ground.
          float axis = (p.z+.5)*7.328;
          float curl = smoothstep(.184,.797,life.z) * (1.-neck);
          q.x -= curl * (.026 + .116*cos(axis));
          n.z -= .85 * n.x * curl * sin(axis);
          q.x += (1.-neck) * (.019 * (life.z-.5)*cos(3.+p.z*8.) + .013 * motion.z * squeeze);
          q.y += low * motion.z * (.008 + .008 * squeeze);
          float peristalsis = .5 + .5 * sin(motion.w + 7.143*(p.z-.405));
          float swallow = life.y * peristalsis * peristalsis * peristalsis * peristalsis;
          float bulge = swallow * (1.-smoothstep(.26,.38,p.z)) * smoothstep(-.31,-.1,p.z);
          q.x *= 1. + .066*bulge;
          q.y += .011 * bulge * smoothstep(.032,.14,p.y);
          q.x *= 1. + (1.-neck)*(.094*(life.x-.5) + .062*(life.z-.5));
          p = q + vec3(0.,.162,.127);
          if(tissue.x>2.5 && tissue.x<3.5) p.x += sign(position.x) * .006 * swallow;
        } else {
          float part = tissue.x;
          float skull = smoothstep(.117,.392,p.z);
          p.y += .0085 * motion.x * skull;
          p.x += skull * .005 * motion.y;
          if(part>6.5 && part<8.5) {
            float tip = smoothstep(.035,.366,abs(p.z)) * smoothstep(.01,.14,abs(p.x));
            p.x += .006 * sign(p.x) * motion.y * tip;
            p.y += .012 * motion.x * tip;
          }
          p.x *= .98 + .04 * life.z;
          float lean = (.415 * (life.z-.5) + .043*sin(6.37*p.z+8.*life.z) + .032*motion.y)
            *(1.-smoothstep(.304,.482,p.z));
          p.xy=tilt(lean)*(p.xy-vec2(0.,.132))+vec2(0.,.132);
          n.xy=tilt(lean)*n.xy;
        }
        if (condition.x!=0. && tissue.x<12.5) ecdysis(p,n);
        mat4 pose = modelMatrix * instanceMatrix;
        vLocal = position;
        vP = (pose * vec4(p,1.)).xyz;
        vN = normalize(mat3(pose) * n);
        vRay = vec4(normalize((cameraPosition - vP) * mat3(pose)), length(pose[0].xyz));
        gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform highp sampler3D grain;
      uniform float day;
      varying float vShed, vSatiety;
      varying vec3 vTissue, vP, vN, vLocal, vSurface;
      varying vec4 vLife, vRay;
      ${chamberLight}

      float spot(vec3 n, vec3 v, vec3 l, float power) {
        return pow(max(0., dot(n, normalize(l + v))), power);
      }
      float sockets(vec2 uv) {
        vec2 stepSize=vec2(1.,1.732051);
        vec2 q=mod(uv,stepSize)-stepSize*.5;
        vec2 r=mod(uv+stepSize*.5,stepSize)-stepSize*.5;
        return sqrt(min(dot(q,q),dot(r,r)));
      }
      // Distance of the refracted sight line to a body inside a translucent
      // shell. Its apparent position follows the lens around the animal.
      float core(vec3 p, vec3 v, vec3 centre, vec3 radius) {
        vec3 o = (p-centre)/radius;
        vec3 d = normalize(v/radius);
        return length(o - d * max(0.,dot(o,d)));
      }
      vec3 egg(vec3 p, vec3 v, float age, float id, float cloud, float flecks) {
        vec3 rad = vec3(.23,.23,.5);
        vec3 nn = normalize((p - vec3(.008,.23,0.)) / (rad * rad));
        vec3 ray = -refract(-v, nn, .74);
        float centre = core(p, ray, vec3(.004,.228,-.028), vec3(.16,.154,.353));
        float haze = cloud * .22 + flecks * .043;
        float yolk = 1.-smoothstep(.38,1.14,centre + haze);
        vec3 pearl = mix(vec3(.681,.621,.505),vec3(.737,.687,.601),age);
        vec3 hue = mix(pearl, vec3(.693,.43,.173), yolk*(.76-age*.395));
        // A pale curled germ band resolves late in development.
        vec3 q = p - .174 * ray;
        float bend = (q.z+.033)*(q.z+.033);
        float embryo = core(p,ray,vec3(-.054+.86*bend,.176+.072*id,-.02),vec3(.088,.103,.371));
        float bands = sin((q.z + q.x*.135 + haze*.078)*99.);
        float folds = smoothstep(.42,.93,age) * (1.-smoothstep(.61,1.34,embryo+haze));
        hue = mix(hue,vec3(.894,.772,.51) * (.871+.099*bands), folds*.79);
        float cap = core(p,ray,vec3(.048,.258,.278),vec3(.07,.091,.077));
        hue = mix(hue,vec3(.446,.192,.049), smoothstep(.65,.97,age) * (1.-smoothstep(.26,1.19,cap+haze))*.71);
        return hue * (1.+.19*cloud+.082*flecks);
      }
      vec3 grub(vec3 p, vec3 v, float age, float care, float id, float cloud, float flecks) {
        float rear = 1. - smoothstep(.055,.242,p.z);
        vec3 nn = normalize((p - vec3(-.019,.18,-.086))*vec3(1.,1.,.254));
        vec3 ray = -refract(-v,nn,.795);
        vec3 volume = mix(vec3(.092,.082,.14), vec3(.128,.104,.223), vSatiety);
        float gut = core(p,ray,vec3(-.028,.168,-.171 + .048*id),volume);
        float meal = (1.-smoothstep(.21,1.327,gut+.49*cloud+.156*flecks))*rear;
        float full = .341+.119*id+.47*vSatiety+.079*care;
        float pupation = smoothstep(.859,.988,age);
        vec3 hue = mix(vec3(.747,.674,.521),vec3(.856,.775,.619),pupation);
        vec3 filling = mix(vec3(.317,.166,.057),vec3(.136,.068,.019),age);
        hue = mix(hue,filling,meal*full*(1.-pupation));
        float waste = core(p,normalize(mix(v,ray,.64)),vec3(.058,.223,-.41),vec3(.061,.048,.045));
        float meconium = (1.-smoothstep(.36,1.17,waste+.26*cloud))*rear;
        hue = mix(hue,vec3(.134,.069,.024),meconium*smoothstep(.71,.95,age)*.69);
        return hue * (1. + .22*cloud+.102*flecks);
      }
      void main() {
        vec3 p = vLocal, V = normalize(cameraPosition - vP), v = normalize(vRay.xyz);
        float kind = vTissue.x, ao = vTissue.y, dye = vTissue.z;
        float age = vLife.x, id = vLife.z, nest = vLife.w;
        vec3 coord = p + vec3(id,-id*.23,id*1.7);
        vec4 cells = texture(grain,coord*.241) - .5;
        vec4 fine = texture(grain,coord*1.164) - .5;
        vec4 pores = texture(grain,coord*3.71) - .5;
        vec4 lines = texture(grain,coord*vec3(3.627,3.54,.48)) - .5;
        float cloud = cells.w + .35*cells.g;
        float flecks = fine.a + .67*pores.a;
        float pits = max(0.,fine.b+.456)+.67*max(0.,pores.b+.43);
        float resolution=max(length(dFdx(p)),length(dFdy(p)));
        float details=1.-smoothstep(.0022,.012,resolution);
        float body=vSurface.z;
        float shine=.197, lacquer=.235, scatter=.194, rough=.084;
        float relief=.000331*flecks-.000619*pits+.000224*lines.r;
        float ommatidia=0.;
        vec3 hue;
        if(kind<.5) {
          hue=egg(p,v,age,id,cloud,flecks);
          scatter=.29;
          shine=.179;
          rough=.061;
          lacquer=.409;
          float lon=atan(vSurface.y,vSurface.x)*(35./6.283185);
          float facet=sockets(vec2(lon*2.,p.z*48.)+.461*cells.rg);
          float mesh=smoothstep(.372,.551,facet)*details;
          hue*=1.+.036*mesh+.14*cells.b;
          relief=relief*.58+.000153*mesh;
        } else if(kind<1.5) {
          hue=grub(p,v,age,vLife.y,id,cloud,flecks);
          float flanks = (1.-abs(vSurface.y))*(.74+.26*dye);
          float pockets = cells.b + .674*fine.b;
          hue*=1.076 + .214 * pockets - .128*flanks;
          scatter=.25;
          rough=.079;
          lacquer=.296;
          relief=relief*.603+.000531*cloud;
        } else if(kind<5.5) {
          hue=mix(vec3(.747,.598,.391),vec3(.442,.237,.066),dye);
          scatter=.121;
          if(kind>2.5) hue=vec3(.12,.044,.013);
          if(kind>3.5) hue=vec3(.815,.681,.437);
          if(kind>4.5) hue=mix(vec3(.748,.572,.233),vec3(.109,.041,.013),dye);
          if(kind<2.5) {
            float suture=abs(abs(p.x)-smoothstep(.39,.482,p.z)*.052);
            hue*=1.-.218*(1.-smoothstep(.001,.006,suture));
            hue*=.99+.231*cloud-.149*pits;
          }
        } else if(kind>12.5) {
          float liquid = 1.-abs(dot(normalize(vN),V));
          hue=mix(vec3(.313,.124,.019),vec3(.093,.029,.004),liquid);
          shine=.763;
          lacquer=2.12;
          rough=.006;
          relief=0.;
          scatter=.407;
        } else {
          float pigment=smoothstep(.488,.998,age+.059*(id-.5)+.058*dye);
          vec3 honey=vec3(.676,.412,.154);
          vec3 white=vec3(.716,.652,.523);
          if(kind>6.5 && kind<8.5) {
            honey=vec3(.771,.5,.202);
            pigment=smoothstep(.614,1.,age+.025*id);
            shine=.46;
          }
          if(kind>10.5 && kind<11.5) {
            white*=1.-dye*.052;
            honey=mix(vec3(.751,.451,.151),vec3(.442,.198,.061),dye*dye);
            lacquer=.321;
            relief*=.72;
          }
          if(kind>11.5) {
            float temple=atan(vSurface.y,vSurface.x);
            float ruga=temple*68.+2.06*sin(temple*2.)*body+cloud*4.77+lines.r*2.8;
            float brow=smoothstep(.071,.451,body)*(1.-smoothstep(.787,.982,body));
            float crest=pow(.5+.5*cos(ruga),2.)*details*brow;
            relief+=.000478*crest;
            honey=vec3(.674,.412,.155)*(.969+.091*crest);
            white*=.973+.059*crest;
          }
          hue=mix(white,honey,pigment);
          if(kind>8.5 && kind<9.5) {
            hue=mix(vec3(.602,.492,.383),vec3(.227,.077,.054),smoothstep(.094,.369,age));
            float facets=sockets(vec2(vSurface.x*sin(body*3.141593)*4.41,cos(body*3.141593)*4.96));
            ommatidia=1.-smoothstep(.032,.5,facets);
            float darken=smoothstep(.258,.57,age);
            hue=mix(hue,vec3(.009,.004,.002),darken);
            relief=.00034*ommatidia*details;
            hue+=vec3(.021,.009,.002)*(1.-ommatidia)*details;
            lacquer=.693;
            shine=.259;
            rough=.037;
            scatter=.034;
          }
          if(kind>9.5 && kind<10.5) {
            hue=mix(vec3(.745,.604,.431),mix(vec3(.507,.277,.081),vec3(.158,.059,.012),smoothstep(.65,1.,dye*body)),
                    smoothstep(.393,.988,age+dye*.053));
            scatter=.097;
          }
          hue*=1.+.223*cloud+.112*flecks+.122*lines.r-.22*pits;
        }

        float emptied=smoothstep(.006,.346,vShed);
        vec3 husk=vec3(.596,.497,.357)*(.969+.291*cloud+.11*flecks);
        hue=mix(hue,husk,emptied*(kind<.5?.96:.703));
        if(vShed>.0 && (kind<1.5 || kind>10.5)) {
          // A narrow meniscus follows both torn lips of the drying skin.
          float lip=smoothstep(.957,1.,vSurface.y) * emptied;
          ao*=1.-.19*lip;
          lacquer+=.28*lip;
          hue*=1.+.113*lip;
        }
        lacquer*=1.-.39*emptied;
        vec3 normal = normalize(vN) * (gl_FrontFacing?1.:-1.);
        vec3 du=dFdx(vP), dv=dFdy(vP);
        vec3 tx=cross(dv,normal), ty=cross(normal,du);
        float area=dot(du,tx);
        vec3 grad=tx*dFdx(relief)+ty*dFdy(relief);
        vec3 N = normalize(normal + rough*(fine.xyw + .69*pores.xyw)
          - grad*vRay.w*sign(area)/max(abs(area),1.e-14));
        vec3 outside = normalize(vec3(-.44,.78,.264));
        vec3 bulb = mix(vec3(-2.362,.701,2.814),vec3(-1.655,1.054,2.77),smoothstep(-2.1,-1.88,vP.x));
        bulb=mix(bulb,vec3(-2.563,1.238,2.81),smoothstep(.866,1.162,vP.y)*(1.-smoothstep(-2.56,-2.14,vP.x)));
        vec3 L=normalize(mix(outside, normalize(bulb-vP),nest));
        float key=chamberLight(vP,N);
        float back=chamberLight(vP,-normal);
        float rim=pow(1.-clamp(dot(N,V),0.,1.),2.75);
        float ground=smoothstep(.005,kind<1.5?.254:.185,p.y);
        ao*=.32+.68*ground;
        vec3 ambient = mix(vec3(.029,.058,.103),vec3(.267,.267,.23),day);
        vec3 sky = ambient * (.94+.27*N.y);
        vec3 sun = vec3(1.,.847,.656)*(.066+day*.94) * max(0.,dot(outside,N));
        vec3 lamp = vec3(1.,.725,.463);
        vec3 fill = vec3(.051,.042,.037) + ambient*.211;
        vec3 burrow = lamp * (key*(.779-.74*scatter)+scatter*.214) + fill;
        vec3 light = mix(sky + sun,burrow,nest);
        vec3 transmitted = vec3(1.,.702,.371)*scatter*(.247+rim*.51)*mix(1.,back,nest);
        vec3 color=hue * (light+transmitted) * ao;
        // A broad reflected light source with a sharper wet meniscus.
        float broad=spot(N,V,L,41.)*shine;
        float glint=spot(N,V,L,481.)*lacquer;
        float sheen=(broad + glint*3.39) * (.78+rim*.98) + .051*rim;
        vec3 R=reflect(-V,N);
        float sash=(1.-smoothstep(.021,.095,abs(R.x+.523-.093*R.y))) * smoothstep(.391,.717,R.z)
          *smoothstep(-.233,.134,R.y)*(1.-smoothstep(.54,.83,R.y));
        float edge=(1.-smoothstep(.012,.087,abs(R.x-.711))) * smoothstep(.08,.51,R.z)*smoothstep(-.39,.19,R.y);
        vec3 window=vec3(.633,.821,1.)*sash+vec3(.81,.784,.687)*edge*.591;
        vec3 reflection=mix(vec3(.116+day*.86), vec3(1.,.849,.657)*(.316+.62*key),nest);
        color += reflection * sheen * ao * ao + window * lacquer * (.88+rim+ommatidia) * ao;
        if(kind>12.5) {
          float caustic=pow(max(0.,dot(N,normalize(V-L*.85))),19.);
          color+=vec3(.918,.477,.093)*(.043+caustic*.513)+vec3(.261,.191,.126)*rim;
        }
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  material.addEventListener('dispose', () => grain.dispose())
  return material
}
