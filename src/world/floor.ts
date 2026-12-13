import * as T from 'three'
import { clamp, floorY, mix, poolEdge, random, smooth, WATER, X, Z } from './terrain'
import { color, grain3, noise, slope, stem, Surface, v3 } from './craft'
import { fungi, type MossGarden } from './moss'
import { populateCrags } from './water/basalt'
import { apron, notch, shaft, frontRim } from './strata/nest'
import { groundHeight } from './ground'
import { grit, spoil } from './strata/pellets'
import type { Habitat } from './habitat'
import { leafGrain, type hardscapeMaterials } from './material'
import type { createBotany, PlantKind } from './botany'

export function coverage(x:number,z:number) {
  const edge=poolEdge(x,z)
  const patch=noise(1.7*x,z*1.83)*.6+.27*noise(x*5.2,z*5.2)+noise(x*18,z*18)*.13
  const soft=.08*Math.sin(z*1.87-x*1.99)+.12*noise(x*.58,z*.6)
  return smooth(.37,.68,patch+soft)*smooth(-.03,.22,edge)
}

/** Broken scales of bark and compacted crumbs on the paths. The shoulder
 * of each fragment is cut at a different angle. Its perimeter begins
 * slightly below the ground, so the slope itself clips the outline. */
function scatter(seed:number,ground:(x:number,z:number)=>number) {
  const rand=random(seed),s=new Surface()
  const peat=color(0x482714),bark=color(0xb17943),shale=color(0x836757),mould=color(0x708338)
  const tint=new T.Color(),surface=random(seed^719241)
  for(let i=0;i<5900;i++){
    const x0=-5.66+7.13*rand(),z0=-.9+3.68*rand()
    const land=coverage(x0,z0)
    if(poolEdge(x0,z0)<.021||rand()<.52*land)continue
    if(z0>Z-notch(x0)-.014)continue
    const count=1+Math.floor(rand()**2*5)
    const spread=.016+.103*rand()
    const size=.004+.018*rand()**1.74
    const grey=rand()<.17
    for(let j=0;j<count;j++){
      const x=x0+(rand()-.5)*spread,z=z0+(rand()-.5)*spread
      const r=size*(.35+.81*rand()),w=r*(.24+.73*rand()),h=w*(.46+.47*rand())
      if(z>Z-notch(x)-.006||Math.abs(x-shaft)<.066&&z>2.546)continue
      tint.copy(peat).lerp(grey?shale:bark,.16+rand()**2*.72).lerp(mould,land*.47)
        .multiplyScalar(.56+rand()*1.14)
      grit(s,surface,x,ground(x,z)-.00031,z,r,w,h,tint,r<.012)
    }
  }
  return s
}

export function forestFloor(seed:number,habitat:Habitat,moss:MossGarden,plants:ReturnType<typeof createBotany>,mat:ReturnType<typeof hardscapeMaterials>,basalt:T.Material){
  const rand=random(seed),root=new T.Group()
  const soil=new Surface(),rock=new Surface(),twig=new Surface(),bits=new Surface()
  const mud=color(0x392215),loam=color(0x875531), green=color(0x5d7928),fern=color(0x98a33d)
  const sand=color(0xa18562), silt=color(0x3e3025)
  const stone=color(0x665c4d),slate=color(0x8e896e),tannin=color(0x652e12), red=color(0xb6702a)
  const c=new T.Color()
  const cols=264,rows=126
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const x=(i/cols*2-1)*X,z=apron(x,(1-j/rows*2)*Z)
    const edge=poolEdge(x,z),y=floorY(x,z)
    const n=coverage(x,z)
    const stain=noise(x*6.18,z*6.18)
    c.copy(mud).lerp(loam,stain).lerp(green,n).lerp(fern,n*noise(z*3.17,x*4.12))
    if(edge<.1) c.copy(sand).lerp(silt,smooth(.21,-1.47,edge)*.87+.13*rand()).multiplyScalar(.42+.75*stain)
    c.multiplyScalar((.72+rand()*.45)*(.57+.43*smooth(-2.87,.47,z)))
    soil.point(x,y,z,c,x*1.04+.013*stain,z*1.04+.015*stain)
    if(i>0&&j>1){
      const b=j*(cols+1)+i
      soil.quad(b-cols-2,b-cols-1,b,b-1)
    }
  }

  // Stitch the irregular top of the cutaway into the first complete row
  // of the forest floor. Share every edge so no grazing ray can see the
  // brass plate through a sub-millimetre gap between the two surfaces.
  const rim=frontRim(),base=soil.count
  for(const p of rim){
    const f=clamp((p.x/X+1)*cols*.5,0,cols-.00001)
    const i=Math.floor(f),t=f-i
    const shade=(k:number)=>mix(soil.c[3*i+k],soil.c[3*i+3+k],t)
    const stain=noise(p.x*6.18,p.z*6.18)
    soil.vertex(p,c.setRGB(shade(0),shade(1),shade(2)),p.x*1.04+.013*stain,p.z*1.04+.015*stain)
  }
  for(let i=0,j=0;i<cols||j<rim.length-1;){
    const floor=cols+1+i,edge=base+j
    if(i<cols&&(j===rim.length-1||soil.p[(floor+1)*3]<rim[j+1].x)){
      soil.i.push(edge,floor+1,floor)
      i++
    }else{
      soil.i.push(edge,edge+1,floor)
      j++
    }
  }

  function pebble(x:number,y:number,z:number,r:number,height:number,aspect:number,pigment:T.Color){
    const phi=rand()*6.28,ca=Math.cos(phi),sa=Math.sin(phi)
    const nx=r>.057?8:5,ny=r>.057?5:3
    const start=rock.count,offset=rand()*17
    function round(a:number){return Math.sign(a)*Math.pow(Math.abs(a),.89)}
    for(let j=0;j<=ny;j++){
      const b=j/ny*Math.PI
      for(let i=0;i<nx;i++){
        const a=i/nx*Math.PI*2
        const u=round(Math.cos(a)*Math.sin(b)),v=round(Math.sin(a)*Math.sin(b)),w=round(Math.cos(b))
        const relief=grain3(1.72*u+offset,3.54*w,1.8*v)
        const f=.84+relief*.28+.032*Math.sin(11*w+offset)
        const xx=(ca*u-sa*v*aspect)*r*f,zz=(ca*v*aspect+sa*u)*r*f
        const yy=height*(w*f+.16*xx/r+.035*Math.sin(u*11+offset))
        c.copy(pigment).multiplyScalar((.78+relief*.43)*(.33+.67*smooth(-.13,.91,w))*(.84+.37*rand()))
        rock.point(x+xx,y+yy,z+zz,c,(xx+.33*yy)*1.8,(zz-.64*yy)*1.4)
      }
      if(j>0)rock.connect(start+(j-1)*nx,nx,true)
    }
  }
  // Outlying blocks are the same rock as the cascade. Frost has broken
  // up the rim, exposing mineral bands under an irregular coat of moss.
  const blocks=new Surface(),bedsOfStone:number[]=[]
  function boulder(x:number,z:number,r:number,h:number,aspect=1){
    const y=floorY(x,z)
    const ochre=rand(),phi=rand()*6.28,ca=Math.cos(phi),sa=Math.sin(phi),offset=rand()*17
    // A continuous field of weathering over the curved stone. Share the
    // seam and poles so reflected light does not catch separate normals.
    const grid=Float32Array.from({length:17*11},rand)
    const nests:{x:number,z:number,r:number,height:number}[]=[]
    if(y>WATER+.06)for(let k=0;k<6;k++){
      const u=(rand()-.5)*1.37,v=(rand()-.5)*1.38, scale=r*(.18+rand()*.31)
      nests.push({x:x+u*r,z:z+v*r*aspect,r:scale,height:.48+rand()*.32})
    }
    const nx=r>.41?44:r>.29?33:23,ny=Math.round(nx*.58)
    const start=blocks.count
    const round=(a:number)=>a*Math.pow(.031+a*a,-.112)
    const id=(i:number,j:number)=>j===0?start:j===ny?start+1+nx*(ny-1):start+1+(j-1)*nx+i%nx
    for(let j=0;j<=ny;j++)for(let i=0;i<((j===0||j===ny)?1:nx);i++){
      const a=i/nx*Math.PI*2,b=j/ny*Math.PI
      const u=round(Math.cos(a)*Math.sin(b)),v=round(Math.sin(a)*Math.sin(b)),w=round(Math.cos(b))
      const q=17*i/nx,l=10*j/ny,Q=Math.floor(q),L=Math.floor(l)
      const band=(k:number)=>mix(grid[17*k+Q],grid[17*k+((Q+1)%17)],q-Q)
      const grain=mix(band(L),band(Math.min(L+1,10)),l-L)
      const relief=grain3(1.72*u+offset,3.54*w,1.8*v)
      const breakage=grain3(3.83*u,4.32*w+offset,3.67*v)
      const nick=grain3(13.71*u+offset,8.36*w,9.3*v)
      const seam=1-smooth(.011,.123,Math.abs(.63*w+u*.36+v*.28+.18*(nick-.5)-.28))
      const f=.811+relief*.18+.098*breakage+.082*grain+.049*nick-.058*seam
      const dx=(ca*u-sa*v*aspect)*r*f,dz=(ca*v*aspect+sa*u)*r*f
      const px=clamp(x+dx,-X+.019,X-.019),pz=clamp(z+dz,-Z+.019,Z-.019)
      const py=y+h*(w*f+.16*dx/r+.028*Math.sin(u*11+offset)-.073)
      const above=py-floorY(px,pz)
      const damp=clamp(.27+.6*smooth(WATER+.52,WATER,py)+.19*breakage)
      const light=(.73+.27*smooth(-.23,.81,w))*(.36+.64*smooth(-.081,.129,above))*(.94+.14*grain-.24*seam)
      let mantle=0
      for(const bed of nests)mantle=Math.max(mantle,bed.height*smooth(1.21,.38,Math.hypot(px-bed.x,pz-bed.z)/bed.r))
      const plant=smooth(WATER+.026,WATER+.31,py)*(.27*relief+.24*breakage+.14*grain+
        (mantle-.047)*smooth(-.2,.62,w)+.23*smooth(.28,.92,w)-.14)
      bedsOfStone.push(light,plant,damp,ochre)
      blocks.point(px,py,pz,stone)
    }
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const a=id(i,j),b=id(i+1,j),c=id(i+1,j+1),d=id(i,j+1)
      if(j>0)blocks.i.push(a,b,d)
      if(j<ny-1)blocks.i.push(b,c,d)
    }
    habitat.obstacle(x,y+h*.38,z,Math.max(r,r*aspect)*.93)
  }
  for(const [x,z,r,h,ratio] of [
    [-5.13,.49,.79,.69,.79],[-4.37,.66,.48,.45,.87],[-5.34,1.7,.41,.29,1.19],
    [-3.61,-.48,.57,.45,1.13],[-2.64,-.69,.75,.49,.92],[-1.88,-1.08,.43,.45,.75],
    [-.87,-1.81,.58,.67,.95],[.81,-.74,.56,.45,.85],[.99,-.01,.24,.25,.76],
    [1.32,.37,.31,.25,.72],[1.53,.61,.163,.136,1.2],[1.57,2.24,.39,.255,.72],
    [1.96,2.36,.18,.16,.71],[1.22,2.54,.22,.186,.96],[5.41,1.92,.47,.49,.83],
    [5.06,1.39,.31,.286,.87],[5.43,.67,.44,.353,.74],[5.44,-.13,.48,.371,.68],
    [4.57,2.37,.328,.231,.83],[4.92,2.56,.199,.15,.86],
  ]) boulder(x,z,r,h,ratio)
  for(let i=0;i<1670;i++){
    const x=(rand()*2-1)*(X-.078),z=(rand()*2-1)*(Z-.079)
    const e=poolEdge(x,z), shore=Math.abs(e)<.28
    if(!shore && e>.46&&rand()<.66)continue
    const r=(shore?.018:.007)+rand()**3*(e<0?.108:shore?.065:.03)
    if(Math.abs(x)+r>X || Math.abs(z)+r>Z)continue
    pebble(x,floorY(x,z),z,r,r*(.39+rand()*.38),.53+.47*rand(),
      stone.clone().lerp(slate,rand()).multiplyScalar(.58+.92*rand()))
  }

  habitat.obstacle(shaft,floorY(shaft,Z)+.073,Z-.035,.167)
  const fungus=fungi(seed^9043)
  const colonies=[
    [-4.02,1.79,.477,7,.31],[-3.89,2.24,.19,4,.17],[-.44,2.43,.25,5,.207],
    [.99,.367,.258,6,.17],[4.98,1.874,.375,5,.24],[-1.33,-.77,.35,4,.16],
  ]
  for(const [x,z,size,count,spread] of colonies){
    fungus.flush(x,z,size,count,spread,x<0)
    habitat.obstacle(x,floorY(x,z)+.1,z,spread*.83)
  }
  const cover=(k:PlantKind,x:number,z:number,s:number,yaw:number,tilt:number)=>{
    const y=floorY(x,z)
    plants.plant(k,x,y-.029,z,s,yaw,tilt)
    if(s>.335){
      habitat.obstacle(x,y+.13*s,z,.26*s)
      habitat.crowns.push({x,y,z,r:.208*s})
    }
  }
  // Divide the floor into clearings. A few leading fronds spill out of each bank.
  const beds:[PlantKind,number,number,number,number,number][]=[
    ['heart',-5.3,-.66,1.77,.46,.16],['calathea',-4.97,1.24,1.36,1.1,.04],
    ['fern',-4.36,1.03,1.22,1.46,.21],['bromeliad',-4.91,1.93,.711,-1.55,.47],
    ['heart',-5.39,2.04,.87,.82,.16],['maidenhair',-4.79,2.44,.68,1.61,.12],
    ['heart',-3.1,-.28,1.21,.85,.39],['fern',-2.55,-.51,1.45,1.28,.13],
    ['flower',-2.02,-.58,.88,.34,.16],['calathea',-1.6,-1.33,1.15,-1.31,.1],
    ['bromeliad',-.75,-.98,1.05,.21,.23],['fern',.43,-1.06,1.84,-.63,.37],
    ['calathea',.8,-.4,1.07,-1.32,.05],['maidenhair',.81,.12,.87,-.37,.12],
    ['heart',1.33,2.39,.55,2.54,.1],['maidenhair',1.66,2.52,.451,-1.35,.1],
    ['fern',5.32,-.57,1.91,-1.32,.17],['heart',5.35,.14,1.58,-.59,.07],
    ['bromeliad',5.1,.74,1.3,-.53,.1],['calathea',5.46,1.22,1.5,-1.4,.15],
    ['fern',5.22,1.64,1.11,-.95,.09],['maidenhair',5.46,2.32,.76,-1.19,.07],
    ['heart',4.79,2.34,.66,-1.66,.25],['flower',5.69,2.18,.738,-1.9,.05]
  ]
  for(const b of beds)cover(...b)
  for(let i=0;i<45;i++){
    const x=(rand()-.5)*11.61,z=rand()*5.28-2.6
    const clearing=x>-3.79&&x<1.24&&z>-.19&&z<2.39
    if(clearing||poolEdge(x,z)<.06 || (z<0&&x>1&&x<5.12))continue
    const k:PlantKind=rand()<.41?'maidenhair':rand()<.5?'fern':'heart'
    cover(k,x,z,(.26+rand()*.52)*(z<0?1.45:1),rand()*6.28,rand()*.39)
  }

  for(let i=0;i<220;i++){
    const x=(rand()-.5)*11.78,z=(rand()-.5)*5.56
    const y=floorY(x,z)
    if(y<WATER+.12||z>Z-notch(x)||coverage(x,z)<.37||x>-3.95&&x<1.22&&z>.06&&z<2.43)continue
    const s=.044+rand()**2*.18
    moss.cushion(x,z,s,s*(.42+.3*rand()),s*(.68+rand()*.6))
    if(s>.117)habitat.obstacle(x,y,z,s*.8)
  }
  for(let i=0;i<27900;i++){
    const x=(rand()*2-1)*X,z=(rand()*2-1)*Z
    const land=coverage(x,z)
    if(land>.23 && rand()<land*1.1&&z<Z-notch(x)) moss.turf(x,floorY(x,z),z,land)
  }
  for(let i=0;i<91;i++){
    const x=(rand()-.5)*10.19,z=(rand()-.5)*4.46
    const a=rand()*6.28,s=.09+.48*rand()
    if(poolEdge(x,z)<0)continue
    const dx=Math.cos(a)*s,dz=Math.sin(a)*s
    const y=(f:number)=>floorY(x+dx*f,z+dz*f)+.008
    const r=s*(.014+rand()*.024)
    stem(twig,[[x,y(0),z,r],[x+dx*.44,y(.51)+rand()*.016,z+dz*.48,r*.76],
      [x+dx,y(1),z+dz,r*.43]],tannin.clone().lerp(slate,rand()*.5),rand,5,7)
  }
  // Shreds of cuticle. The midrib retains its stiffness after the edges
  // have split and curled. Both the outline and tilt vary through each piece.
  const humus=soil.mesh(mat.soil,false,'Humus')
  const ground=groundHeight(humus.geometry)
  const fold:number[]=[]
  for(let i=0;i<4400;i++){
    const x=(rand()*2-1)*(X-.14),z=(rand()*2-1)*(Z-.139),land=coverage(x,z)
    if(rand()<land*.82||poolEdge(x,z)<-.21||z>Z-notch(x)-.025)continue
    const a=rand()*6.28,s=.008+.101*rand()**2.25
    const tint=tannin.clone().lerp(red,rand()**1.48).lerp(green,land*.35).multiplyScalar(.46+rand()*.79)
    const w=s*(.11+.42*rand()), n=s>.057?8:4
    const bend=(rand()-.5)*.49,lean=(rand()-.5)*.84
    const dx=Math.cos(a),dz=Math.sin(a),phase=rand()*5.17
    const wide=w>.006,columns=wide?5:3
    for(let j=0;j<=n;j++){
      const f=2*j/n-1,tip=Math.abs(f+.22*Math.sin(phase))
      const torn=Math.sqrt(.048+Math.max(0,1-f*f))
      const side=w*.31*Math.sin(phase+f*3.1)
      const ridge=w*(.083+.066*Math.sin(phase+f*4.27))
      const lift=.0004+s*(Math.abs(bend)*.58*tip*tip+.013*Math.sin(phase+f*7))
      const row=bits.count
      for(let k=-1;k<=1;k++){
        const u=f*s+(.133*rand()-.064)*w
        const v=side+k*w*torn*(.446+.657*rand())
        const xx=x+dx*u-dz*v,zz=z+dz*u+dx*v
        const curl=k*w*(.163*k+lean*.67+.096*Math.sin(phase+f*9.85))*(.45+rand()*.73)
        const height=Math.max(.00021,lift+curl+.083*rand()*w+(k===0?ridge:0))
        const strength=(k===0?1.18:.82)*(.74+.57*rand())
        const midX=x+dx*u-dz*side,midZ=z+dz*u+dx*side
        // The soft blade sags between the raised central vein and the
        // curling margin. Keep the low points embedded in the actual mesh.
        if(wide&&k>-1){
          const p=bits.count-1
          const a=mix(bits.p[3*p],xx,.5),b=mix(bits.p[3*p+2],zz,.5)
          const dip=Math.max(.00017,(fold[3*p+2]+height)*.5-ridge*.78)
          fold.push(midX,midZ,dip)
          c.copy(tint).lerp(sand,.064).multiplyScalar(.82+.21*strength)
          bits.point(a,ground(a,b)+dip,b,c,.5+.46*(k-.5),j/n)
        }
        fold.push(midX,midZ,height)
        c.copy(tint).lerp(sand,.072).multiplyScalar(strength)
        bits.point(xx,ground(xx,zz)+height,zz,c,.5+.46*k,j/n)
      }
      if(j)bits.connect(row-columns,columns)
    }
  }
  const shreds=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,...leafGrain(),normalScale:slope(1.231)})
  const chaff=mat.soil.clone()
  chaff.normalScale.setScalar(1.66)
  habitat.clearings.trace(blocks)
  const boulders=blocks.mesh(basalt,true,'Fallen basalt')
  boulders.geometry.setAttribute('stratum',new T.Float32BufferAttribute(bedsOfStone,4))
  populateCrags(boulders.geometry,seed^457,moss)
  const reflectors=[boulders,humus,rock.mesh(mat.stone,true,'Scree'),
    twig.mesh(mat.tendril,false,'Shed twigs'),fungus.build()]
  const scraps=bits.mesh(shreds,false,'Leaf fragments')
  scraps.geometry.setAttribute('fold',new T.Float32BufferAttribute(fold,3))
  root.add(...reflectors,scraps,scatter(seed^7947,ground).mesh(chaff,false,'Bark scales'),spoil(seed,ground).mesh(chaff,true,'Excavated soil'))
  return {root,reflectors,shreds,chaff,ground,update:(day:number,camera:T.Camera)=>{
    fungus.update(day,camera)
    shreds.roughness=mat.soil.roughness*.89
    chaff.roughness=mat.soil.roughness*.71
  }}
}
