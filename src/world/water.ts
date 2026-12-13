import * as THREE from 'three'
import { buildCliff } from './water/basalt'
import { buildBrook } from './water/brook'
import { makeUniforms } from './water/field'
import { buildPool } from './water/pool'

export function createWater(seed:number,lightPath:THREE.Vector4) {
  const root = new THREE.Group()
  root.name = 'Headwaters'
  const light = makeUniforms(seed^0x7f35,lightPath)
  const {rock,planting} = buildCliff(seed^0x4813,light)
  const {pool,splash,update:advance,setReflection} = buildPool(seed^0x9812,light)
  const brook = buildBrook(seed^0x61ce,light)
  root.add(rock,pool,brook)
  function update(time:number,day:number,rain:number,dt:number,_camera:THREE.PerspectiveCamera) {
    light.uClock.value = time
    light.uDay.value = day
    light.uRain.value = rain
    advance(dt)
  }
  return {root,update,planting,splash,setReflection,pool,brook,rock}
}
