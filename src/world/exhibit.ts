import * as T from 'three'
import { createGallery } from './gallery'
import { Habitat } from './habitat'
import { mossGarden } from './moss'
import { createStrata } from './strata'
import { createBotany } from './botany'
import { createWater } from './water'
import { populateCrags } from './water/basalt'
import { forestFloor, coverage } from './floor'
import { underfelt } from './underfelt'
import { forest } from './forest'
import { hardscapeMaterials } from './material'
import { bedding } from './bedding'
import { catchment } from './throughfall'

export function createExhibit(lightPath:T.Vector4) {
  const root=new T.Group()
  const habitat=new Habitat()
  const gallery=createGallery()
  const strata=createStrata(2954)
  habitat.mycelium=strata.mycelium
  habitat.graze=strata.graze
  const water=createWater(1337,lightPath)
  const plants=createBotany(472)
  const mat=hardscapeMaterials()
  const moss=mossGarden(552)
  const bed=bedding(strata.clay)
  const floor=forestFloor(4355,habitat,moss,plants,mat,water.rock.material)
  bed.apply(mat.soil,'soil')
  bed.shade(mat.soil)
  bed.apply(floor.chaff,'crumb')
  bed.apply(floor.shreds,'shred')
  bed.shade(floor.shreds)
  const driftwood=forest(665,habitat,moss,plants,mat,water.planting)
  habitat.clearings.bake()
  populateCrags(water.rock.geometry,5432,moss)
  const mats=moss.build(mat.moss,bed,floor.ground)
  habitat.mossTips=mats.tips
  strata.nest.ground=mats.ground
  const groundMoss=underfelt(7231,bed,mats.ground,coverage)
  const green=plants.build()
  habitat.foliage=plants.cover
  const surfacesAbove=catchment(green,driftwood,water.rock)
  habitat.canopy=surfacesAbove.cover
  habitat.throughfall=surfacesAbove.throughfall
  // The cutaway and ground are broad, low surfaces baked in case space.
  // Their bounding spheres reach all the way up to the treetops. A second
  // test with the real extents skips the ground in a canopy photograph.
  for(const part of [strata.root,floor.root])part.traverse(mesh=>{
    if(!(mesh instanceof T.Mesh)||mesh instanceof T.InstancedMesh)return
    mesh.geometry.computeBoundingBox()
    const bounds=mesh.geometry.boundingBox!.clone().expandByScalar(.062)
    mesh.intersectsFrustum=f=>f.intersectsObject(mesh)&&f.intersectsBox(bounds)
  })
  root.add(gallery.root,strata.root,water.root,floor.root,driftwood,mats.group,groundMoss.root,green)
  const update=(time:number,day:number,rain:number,dt:number,days:number,camera:T.PerspectiveCamera)=>{
    gallery.update(day,rain,days)
    water.update(time,day,rain,dt,camera)
    plants.update(time,day,rain)
    mat.update(rain)
    moss.update(camera)
    floor.update(day,camera)
    groundMoss.update(camera,rain)
  }
  const common=[green,driftwood,water.brook,water.rock]
  const reflectors=[...common,...floor.reflectors]
  const surfaces=[...common,floor.root,strata.root,water.pool]
  return {root,habitat,strata,water,green,driftwood,floor,bed,reflectors,surfaces,plate:gallery.plate,gallery:gallery.root,
    surfacesAbove,impact:plants.impact,bend:plants.bend,update}
}
