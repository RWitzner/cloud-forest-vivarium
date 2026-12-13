import { Vector3 } from 'three'
import type { Caste } from '../types'

/** One unit is the length of a standing adult, excluding antennae.
 * The body plan is shared by the sculpt, the pivots and the constraints. */
export interface Plan {
  caste: Caste
  queen: boolean
  major: boolean
  // (base, top, half width, half height, centre height) along local +Z.
  skull: [number, number, number, number, number]
  thorax: [number, number, number, number, number]
  gaster: [number, number, number, number, number]
  scape: number
  funiculus: number
  // (coxa Z, planted X, planted Z, femur, tibia, tarsus).
  legs: [number, number, number, number, number, number][]
  stride: number
}

export const plans: Record<Caste, Plan> = {
  worker: {
    caste:'worker',queen:false,major:false,
    skull:[.194,.446,.117,.103,.207],
    thorax:[-.035,.210,.079,.084,.187],
    gaster:[-.500,-.178,.118,.112,.187],
    scape:.251,funiculus:.299,
    legs:[
      [.167,.246,.349,.165,.178,.105],
      [.085,.365,.039,.192,.192,.118],
      [.016,.282,-.376,.240,.239,.133],
    ],
    stride:.402,
  },
  soldier: {
    caste:'soldier',queen:false,major:true,
    skull:[.087,.436,.154,.134,.211],
    thorax:[-.126,.119,.083,.086,.181],
    gaster:[-.500,-.246,.106,.107,.177],
    scape:.179,funiculus:.266,
    legs:[
      [.079,.255,.287,.167,.172,.095],
      [-.004,.328,-.046,.176,.173,.101],
      [-.075,.266,-.383,.205,.211,.119],
    ],
    stride:.346,
  },
  queen: {
    caste:'queen',queen:true,major:false,
    skull:[.230,.450,.113,.095,.191],
    thorax:[-.010,.255,.108,.107,.180],
    gaster:[-.500,-.116,.150,.138,.169],
    scape:.191,funiculus:.242,
    legs:[
      [.207,.215,.372,.128,.145,.081],
      [.123,.291,.084,.143,.151,.093],
      [.043,.259,-.276,.195,.208,.113],
    ],
    stride:.292,
  },
}

// Single rigid articulations, with a separate chain for each funiculus.
// Left and right have identical topology but are never mirrored at runtime.
export const thorax = 0, head = 1, waist = 2, abdomen = 3
export const jaw = 4, palp = 6, scape = 8, flagellum = 10
export const legBase = 32, legLinks = 5, nectar = legBase + 6*legLinks, boneCount = nectar + 1
export const legIndex = (side: number, pair: number) => legBase + (pair*2+side)*legLinks
export const article = (side: number, n: number) => flagellum + side*11 + n
// Pedicel, seven narrow articles and the characteristic three-segment club.
export const antLengths = [.106,.052,.050,.051,.053,.054,.058,.068,.129,.143,.236]

export function mouthRoot(plan:Plan, side:number, target=new Vector3()) {
  const [,z,w,h,y] = plan.skull
  return target.set(side*w*.525,y-.351*h,z-.020)
}

export const pigment = {
  head:0, pleura:1, gaster:2, edge:3, eye:4, mandible:5,
  leg:6, tarsus:7, antenna:8, hair:9, ocellus:10, tooth:11, nectar:12,
} as const
export const v3 = (x=0,y=0,z=0)=>new Vector3(x,y,z)
export const TAU = Math.PI*2
export const bell = (v:number)=>Math.exp(-v*v)
