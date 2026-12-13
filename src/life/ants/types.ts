import type { Quaternion, Vector3 } from 'three'

export type Caste='queen'|'worker'|'soldier'
export type Stage='egg'|'larva'|'pupa'

/** Pose in body lengths. The origin touches the ground below the centre
 * of the animal. Local +Z points towards the mandibles, +Y away from
 * the supporting surface. All world transforms are rigid before scaling. */
interface BodyFrame {
  index:number
  position:Vector3
  rotation:Quaternion
  size:number
  inside:number // 1 in the nest, 0 in daylight
}

export interface AntPose extends BodyFrame {
  caste:Caste
  age?:number
  distance:number // accumulated travel in body lengths
  speed:number // body lengths per second
  turn:number // signed angular speed radians per second
  callow:number // 0 fully pigmented, 1 freshly emerged
  alarm:number
  crop:number // 0 empty, 1 replete
  carrying:number // 0..1, keep jaws together around a load
  eggGrip?:number // 0..1 spread the blades against the curved shell
  attending?:number // brood under the mouth, excluded from the cheek support
  work:number // 0..1 attending brood, grooming or feeding
  laying:number // queen only, egg extrusion 0..1
  fold?:number // 0..1, contraction of the legs at the end of life
  caught?:number // 0..1, released from support and drawn in by a predator
  touch?:number // 0..1, meet the sensory target with the mandibles
  focus?:Vector3 // optional sensory target in world coordinates
  ground:(x:number,z:number)=>number // local Y in body lengths at local X,Z
  foothold?:(x:number,z:number,except?:number)=>number // includes brood and cargo underfoot
  land?:(toe:Vector3,lift:number)=>void // ground a claw vertically on a folded leaf
  dock?:()=>void // match the current position of a feeding partner
  cast?:(a:Vector3,b:Vector3,r:number)=>void // segments in body lengths, vectors reused
  mouth:Vector3 // rig writes actual world grasp point for cargo
  tip:Vector3 // rig writes actual world tip of gaster
  face:Vector3 // rig writes world focus spot between eyes
}

export interface BroodPose extends BodyFrame {
  stage:Stage
  shedAge?:number // seconds after adult eclosion
  stageAge?:number // seconds after the last moult
  phase:number // 0..1 progress within current stage
  donor?:Vector3 // nurse face, for the meniscus of a shared meal
  care:number // 0..1 physical tending or feeding
  hunger:number // 0..1, rising while a larva waits for food
  soldier:boolean
  lifted:number // raised by a worker, 0..1, origin is centre at 1
}

