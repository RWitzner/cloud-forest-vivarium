import * as T from 'three'
import { clamp, mix, random, smooth } from '../world/terrain'
import { contactPatch } from './isopod/contact'
import { lacquer } from './isopod/cuticle'
import { litterSurface } from './isopod/litter'
import { curlRadius, limb, sections, shield } from './isopod/shell'

export type IsopodPose = {
  id: number
  x: number; y: number; z: number
  yaw: number; pitch: number; roll: number
  size: number; distance: number; speed: number
  curl: number; eating: boolean; brood?: number
  // Absent while airborne on a frog's tongue.
  ground?: (x: number, z: number) => number
  food?: { x: number; z: number; size: number; amount: number; kind: string; wind?: number }
}

const { abs, sin, cos, sqrt, atan2, PI } = Math
const TAU = 2 * PI
const v = () => new T.Vector3()
const zAxis = new T.Vector3(0, 0, 1)
const sides = [-1, 1]
const jawReach = .035

function individual(seed: number, id: number) {
  const rng = random(Math.imul(id, 0x7f4a7c15) ^ seed)
  const warmth = rng()
  return {
    color: new T.Color(.85 + warmth * .59, .93 + .22 * rng(), 1.36 - warmth * .49),
    offset: rng() * TAU, stride: .162 + .033 * rng(),
    startPhase: rng(), phase: 0, turn: 0, effort: 0, feeding: 0, paleness: 0,
    lean: 0, rise: 0,
    lastTime: -Infinity, lastDistance: 0, lastYaw: 0,
    feet: Array.from({ length: 14 }, () => ({ plant: v(), standing: false })),
    support: new Float32Array(6),
    epoch: 0,
  }
}
type Individual = ReturnType<typeof individual>

/** A single articulated rig is reused while filling a set of instanced meshes. */
export function createIsopods(seed: number, capacity: number) {
  const root = new T.Group()
  root.name = 'Leaf litter | terrestrial isopods'
  const material = lacquer(seed)
  const shadow = contactPatch(capacity)
  const litter = litterSurface()
  root.add(shadow.mesh)
  const individuals = new Map<number, Individual>()
  const curlLevels = new Float32Array(capacity).fill(-1)
  const curlWeight = new T.Mesh()
  curlWeight.morphTargetInfluences = [0]
  const batch = (name: string, count: number, shape: (macro: boolean) => T.BufferGeometry) => {
    const normal = shape(false), fine = shape(true)
    const mesh = new T.InstancedMesh(normal, material, count * capacity)
    mesh.name = name
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    // Allocate before mesh.count becomes the number currently in the frustum.
    if (normal.morphAttributes.position) mesh.setMorphAt(0, curlWeight)
    mesh.count = 0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0, new T.Color())
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
    root.add(mesh)
    return { normal, fine, mesh }
  }
  const armour = sections.map((_, i) => batch(
    i === 0 ? 'Cephalon' : i <= 7 ? 'Pereonite ' + i : i < 13 ? 'Pleonite ' + (i - 7) : 'Telson',
    1, high => shield(i, high)))
  const links = batch('Jointed limbs and antennae', 42, high => limb(high))
  const claws = batch('Flagella, dactyli and palps', 20, high => limb(high, true))
  const batches = [...armour, links, claws]
  const bones = sections.map(() => new T.Matrix4())
  const arch = new T.Matrix4()
  const supportPoints = sections.map(() => [v(), v(), v()])
  const relief = new Float32Array(sections.length)
  const countFine = batches.reduce((total, b) => total + b.fine.index!.count / 3 *
    (b.mesh.instanceMatrix.count / capacity), shadow.mesh.geometry.index!.count / (3 * capacity))
  const frame = new T.Matrix4(), inverse = new T.Matrix4(), tempMatrix = new T.Matrix4()
  const rotation = new T.Quaternion(), euler = new T.Euler(0, 0, 0, 'YXZ')
  const location = v(), scales = v(), probe = v()
  const axis = v(), legScale = v(), legQ = new T.Quaternion()
  const hip = v(), knee = v(), ankle = v(), toe = v(), pole = v()
  const fruitCenter = v(), fruitAxis = v()
  let fruitRadius = 0, fruitHalfHeight = 0
  const tint = new T.Color()
  const juvenile = new T.Color(1.55, 1.64, 1.8)
  const active: IsopodPose[] = []
  const frustum = new T.Frustum(), bounds = new T.Sphere()
  let epoch = 0

  function segment(part: typeof links, a: T.Vector3, b: T.Vector3, radius: number, shade: number) {
    axis.subVectors(b, a)
    const length = axis.length()
    if (length < .0001) return
    legQ.setFromUnitVectors(zAxis, axis.multiplyScalar(1 / length))
    tempMatrix.compose(a, legQ, legScale.set(radius, radius, length)).premultiply(frame)
    const mesh = part.mesh, index = mesh.count++
    mesh.setMatrixAt(index, tempMatrix)
    mesh.setColorAt(index, tint.setScalar(shade))
  }

  function floor(p: IsopodPose, x: number, z: number, extra = 0) {
    if (!p.ground) return 0
    probe.set(x, 0, z).applyMatrix4(frame)
    return clamp((p.ground(probe.x, probe.z) + extra - probe.y) / p.size, -.192, .192)
  }

  function bend(p: IsopodPose, body: Individual, time: number, q: number, contact: IsopodPose) {
    const rollAngle = q * TAU
    const stretch = mix(1, TAU * curlRadius, q)
    const radius = q > 1e-5 ? stretch / rollAngle : 0
    const phase = TAU * body.phase
    const motion = body.effort * (1 - q)
    const feeding = body.feeding * ((fruitRadius ? -.66 : .73) + .17 * sin(time * 16 + body.offset) + .1 * sin(time * 24))
    // Pivot about the front legs. Hind feet stay planted as the soft
    // body clears the substrate and makes room for the juvenile.
    const brace = smooth(0, 1, p.brood ?? 0) * (1 - smooth(0, .1, q))
    if (brace) arch.makeRotationX(.151 * brace).setPosition(0, .043 * brace, -.012 * brace)
    for (let i = 0; i < sections.length; ++i) {
      const z = sections[i].center
      relief[i] = floor(p, 0, z, litter.shieldHeight(z + body.lean)) * (1 - q)
    }
    let lowest = Infinity
    for (let i = 0; i < sections.length; ++i) {
      const { center: s, height: h } = sections[i]
      const theta = rollAngle * s
      const left = Math.max(0, i - 1), right = Math.min(sections.length - 1, i + 1)
      const flex = clamp((relief[right] - relief[left]) /
        (sections[left].center - sections[right].center), -.17, .17)
      const wave = sin(phase - 5.2 * s)
      const head = smooth(.22, .45, s) * feeding * (1 - q)
      const reach = clamp((s + .133) / .599), rise = body.rise * (1 - q)
      const sway = motion * wave
      const bow = body.turn * (1 - q)
      const yaw = bow * (s - .19) + sway * .016
      const pitch = theta + flex + head * .148 + motion * .009 * sin(phase * 2 + s * 4)
        - rise * (10 * reach * (1 - reach) + 1.08 * reach)
      rotation.setFromEuler(euler.set(pitch, yaw, sway * .017))
      // Carry the dorsal apex along the outside of an arc. As the animal
      // rolls up, hidden parts of overlapping plates slide into view.
      location.set(0, -h, 0).applyQuaternion(rotation)
      location.x += .5 * bow * (s - .19) ** 2 + sway * .004
      location.y += mix(h, curlRadius, q) + radius * (cos(theta) - 1) + relief[i]
        + .006 * motion * (1 + sin(phase * 2 + 5.2 * s)) - head * .026
        + rise * (reach * reach * (3 - 2 * reach) - .07 * reach)
      location.z += radius ? radius * sin(theta) : s
      const bone = bones[i].makeRotationFromQuaternion(rotation).setPosition(location)
      if (brace) bone.premultiply(arch)
      if (q > 0) {
        // Find support on the actual curved shell, even during half-rolls.
        const m = bone.elements, geometry = armour[i].normal
        const points = geometry.attributes.position.array, roll = geometry.morphAttributes.position![0].array
        const row = supportPoints[i]
        row[0].y = row[1].y = row[2].y = Infinity
        for (let j = 0; j < points.length; j += 3) {
          const x = mix(points[j], roll[j], q), y = mix(points[j+1], roll[j+1], q), z = mix(points[j+2], roll[j+2], q)
          const height = x * m[1] + y * m[5] + z * m[9] + m[13]
          const point = row[x < -.06 ? 0 : x > .06 ? 2 : 1]
          if (height < point.y) {
            lowest = Math.min(lowest, height)
            point.set(x * m[0] + y * m[4] + z * m[8] + m[12], height, x * m[2] + y * m[6] + z * m[10] + m[14])
          }
        }
      }
    }
    if (q > 0 && contact.ground) {
      // On uneven soil the extremities may meet the ground at different times.
      // Test the three lowest regions of each shield against that same surface.
      let frontY = Infinity, rearY = Infinity, frontZ = 0, rearZ = 0
      const vertical = frame.elements[5] / (p.size * p.size)
      for (let i = 0; i < sections.length; ++i) for (const point of supportPoints[i]) {
        if (point.y > lowest + .15) continue
        probe.set(point.x, point.y - lowest, point.z).applyMatrix4(frame)
        const gap = (probe.y - contact.ground(probe.x, probe.z)) * vertical
        if (sections[i].center >= 0 && gap < frontY) {
          frontY = gap
          frontZ = point.z
        } else if (sections[i].center < 0 && gap < rearY) {
          rearY = gap
          rearZ = point.z
        }
      }
      const clearance = Math.min(frontY, rearY)
      lowest += clearance
      const shade = .91 * sin(PI * q) ** .91
      shadow.point(14, contact, frame, 0, frontZ, .177, shade / (1 + 6 * (frontY - clearance)))
      shadow.point(15, contact, frame, 0, rearZ, .177, shade / (1 + 6 * (rearY - clearance)))
    }
    const lift = q > 0 ? (.036 * (1 - smooth(.012, .094, q)) - lowest) * smooth(0, .017, q) : 0
    curlWeight.morphTargetInfluences![0] = q
    const changed = curlLevels[armour[0].mesh.count] !== Math.fround(q)
    curlLevels[armour[0].mesh.count] = q
    // The brood has paler shields until it reaches adult size.
    if (p.ground) body.paleness = smooth(.22, .134, p.size)
    tint.copy(body.color).lerp(juvenile, body.paleness)
    for (let i = 0; i < sections.length; ++i) {
      bones[i].elements[13] += lift
      const mesh = armour[i].mesh, index = mesh.count++
      mesh.setMatrixAt(index, tempMatrix.multiplyMatrices(frame, bones[i]))
      mesh.setColorAt(index, tint)
      if (changed) {
        mesh.setMorphAt(index, curlWeight)
        mesh.morphTexture!.needsUpdate = true
      }
    }
  }

  function walk(p: IsopodPose, body: Individual, q: number, reset: boolean) {
    const folded = smooth(.091, .4, q)
    if (folded >= .999) {
      for (const foot of body.feet) foot.standing = false
      return
    }
    const stance = .614
    let index = 0
    for (let j = 0; j < 7; ++j) {
      const joint = sections[j + 1]
      const fore = (3 - j) / 3
      for (const side of sides) {
        const foot = body.feet[index++]
        // A metachronal wave runs from the hind legs to the head. Opposite
        // sides work in antiphase, and footfalls depend on distance travelled.
        const step = (body.phase + j * .283 + (side < 0 ? .5 : 0)) % 1
        const swing = clamp((step - stance) / (1 - stance))
        const land = step < stance
        const x = side * (joint.width + .049 - .013 * fore * fore)
        const z = joint.center + fore * .089
        const reach = z + body.stride * (stance * .5 - (land ? step : 0))
        if (reset || (land && !foot.standing)) {
          const start = land ? reach : z - body.stride * .5 * stance
          foot.plant.set(x, 0, start).applyMatrix4(frame)
        }
        if (p.ground && (land || reset)) foot.plant.y = p.ground(foot.plant.x, foot.plant.z)
        // The stored foot stays fixed in world coordinates during stance.
        toe.copy(foot.plant).applyMatrix4(inverse)
        if (!land) {
          const t = smooth(0, 1, swing), lift = sin(PI * swing) * body.effort
          toe.x = mix(toe.x, x, t) + side * .019 * lift
          toe.y = mix(toe.y, floor(p, x, reach), t) + .049 * lift
          toe.z = mix(toe.z, reach, t)
        }
        foot.standing = land
        toe.x = clamp(toe.x, x - .078, x + .078)
        toe.y = clamp(toe.y, -.172, .191)
        toe.z = clamp(toe.z, z - .109, z + .109)
        hip.set(side * joint.width * .6, .055, -.012 * fore).applyMatrix4(bones[j+1])
        toe.lerp(hip, folded)
        if (p.ground) {
          const separation = folded > 0 ? smooth(.005, .045, toe.y - floor(p, toe.x, toe.z)) : 0
          shadow.point(index - 1, p, frame, toe.x, toe.z, .053,
            (1 - separation) * (1 - folded) * .63 * (1 - sin(PI * swing) * body.effort))
        }
        ankle.copy(toe)
        ankle.x -= side * .026 * (1 - folded)
        ankle.y += .02 * (1 - folded)
        ankle.z -= fore * .027 * (1 - folded)
        // Two-link inverse kinematics with a lateral knee pole.
        axis.subVectors(ankle, hip)
        const d = axis.length()
        if (d < .001) continue
        axis.multiplyScalar(1 / d)
        pole.set(side * .68, .14, .26 * fore - .71)
        pole.addScaledVector(axis, -pole.dot(axis)).normalize()
        const bend = sqrt(Math.max(.00037, .0076 - d * d * .25)) * (1 - folded)
        knee.copy(hip).lerp(ankle, .56).addScaledVector(pole, bend)
        knee.y = Math.min(knee.y, hip.y - .004)
        segment(links, hip, knee, .014, .59)
        segment(links, knee, ankle, .0106, .92)
        segment(claws, ankle, toe, .0072, 1.04)
      }
    }
  }

  // The cut fig is an obstacle as well as a meal. The distal joints slide
  // over the curved peel while the mouthparts move up to meet the flesh.
  function foodSurface(p: IsopodPose) {
    fruitRadius = 0
    const fruit = p.food
    if (!fruit || fruit.kind !== 'fruit' || fruit.amount <= 0) return
    const radius = fruit.size * .494 * (.87 + .13 * fruit.amount)
    if ((p.x - fruit.x) ** 2 + (p.z - fruit.z) ** 2 > (radius + .92 * p.size) ** 2) return
    fruitRadius = radius / p.size
    const stretch = fruit.size * (.58 + .42 * fruit.amount)
    fruitHalfHeight = .46 * stretch / p.size
    const wind = fruit.wind ?? 0
    fruitAxis.set(0, 1, 0).applyEuler(euler.set(.38 + .25 * cos(wind), wind * .29, .14 * sin(wind)))
      .transformDirection(inverse)
    fruitCenter.set(fruit.x, (p.ground?.(fruit.x, fruit.z) ?? p.y) + stretch * .39 + fruit.size * .011,
      fruit.z).applyMatrix4(inverse)
    fruitCenter.addScaledVector(fruitAxis, .009 * stretch / p.size)
  }

  // The target in the simulation is the fruit's widest outline. The lower
  // peel recedes below that rim, especially on a bank. Advance the feet and
  // arch the anterior shields until the mouth can work against the peel.
  function meetFruit(p: IsopodPose, body: Individual, amount: number) {
    let lean = 0, rise = 0
    if (fruitRadius && p.eating && fruitCenter.z > 0) {
      const shape = (fruitRadius / fruitHalfHeight) ** 2 - 1
      const head = sections[0].center, shoulder = sections[1].center
      let a = -.065, b = .36
      // Intersect a trial mandible position with the tilted fruit ellipsoid.
      for (let i = 0; i < 6; i++) {
        lean = .5 * (a + b)
        const ground = floor(p, 0, head + lean)
        const slope = clamp((floor(p, 0, shoulder + lean) - ground) / (head - shoulder), -.17, .17)
        rise = clamp((fruitCenter.y - ground - .074) * .35, 0, .142)
        const pitch = slope - .098 - 1.36 * rise
        const x = -fruitCenter.x
        const jaw = .059 + jawReach
        const y = ground + .244 + .93 * rise - .196 * cos(pitch) - jaw * sin(pitch) - fruitCenter.y
        const z = head + lean + jaw * cos(pitch) - .196 * sin(pitch) - fruitCenter.z
        const axial = x * fruitAxis.x + y * fruitAxis.y + z * fruitAxis.z
        if (x*x + y*y + z*z + shape * axial * axial > fruitRadius * fruitRadius) a = lean
        else b = lean
      }
    }
    const prior = body.lean
    body.rise = mix(body.rise, rise, amount)
    body.lean = mix(prior, lean, amount)
    if (abs(body.lean) > .0001) {
      frame.multiply(tempMatrix.makeTranslation(0, 0, body.lean))
      inverse.copy(frame).invert()
      fruitCenter.z -= body.lean
    }
    const travel = abs(body.lean - prior)
    if (amount < 1 && travel > .0001) {
      body.phase += travel / body.stride
      body.effort = Math.max(body.effort, smooth(.0002, .009, travel))
    }
  }

  function feelSkin(point: T.Vector3, side: number) {
    if (!fruitRadius) return
    const rise = (point.y - fruitCenter.y) / fruitHalfHeight
    const rim = fruitRadius * sqrt(Math.max(.52, 1 - rise * rise)) + .014
    const x = point.x - fruitCenter.x, z = point.z - fruitCenter.z
    const distance = sqrt(x * x + z * z)
    if (distance >= rim) return
    const around = atan2(x, z) - side * .78 * (rim - distance)
    point.x = fruitCenter.x + sin(around) * rim
    point.z = fruitCenter.z + cos(around) * rim
    point.y += (rim - distance) * .22
  }

  function feel(p: IsopodPose, body: Individual, q: number, time: number) {
    const fold = smooth(.012, .36, q)
    if (fold > .996) return
    const head = bones[0], z = sections[0].center
    for (const side of sides) {
      const t = time * (side < 0 ? 1.13 : .97) + body.offset + side * .81
      const seek = .6 * sin(t * 3.1) + .24 * sin(t * 6.97) + .16 * sin(t * 1.19)
      const scan = .49 + .34 * seek + .13 * sin(t * 2.61) - body.feeding * .18
      const activity = .51 + .49 * sin(t * 4.85 + .59 * sin(1.7 * t))
      const feeler = turnPoint(head, hip, side * .078, .102, .485 - z)
      turnPoint(head, knee, side * (.105 + .021 * seek), .114 + .021 * activity, .536 - z).lerp(feeler, fold)
      turnPoint(head, ankle, side * (.132 + .036 * seek), .139 + .035 * activity, .604 - z).lerp(feeler, fold)
      turnPoint(head, toe, side * (.145 + .212 * sin(scan)), 0, .588 + .163 * cos(scan) - z)
      const clearance = fruitRadius
        ? .127 + .115 * activity
        : .012 + .074 * activity * (1 - .89 * body.feeding)
      toe.y = floor(p, toe.x, toe.z) + clearance
      feelSkin(knee, side)
      feelSkin(ankle, side)
      feelSkin(toe, side)
      toe.lerp(feeler, fold)
      pole.copy(ankle).lerp(toe, .62)
      pole.x += side * .019 * (1 - fold)
      pole.y += .018 * (1 - fold)
      feelSkin(pole, side)
      segment(links, hip, knee, .0127, .48)
      segment(links, knee, ankle, .0093, .73)
      segment(links, ankle, pole, .0068, .61)
      segment(claws, pole, toe, .0052, .75)
      const nibble = sin(time * 29 + body.offset + side * .65) * body.feeding
      const bite = fruitRadius ? jawReach * body.feeding : 0
      turnPoint(head, hip, side * .042, .072, .482 - z)
      turnPoint(head, knee, side * (.053 + nibble * .009), .039, .503 + .57 * bite - z).lerp(hip, fold)
      turnPoint(head, toe, side * (.016 + nibble * .008), .026, .503 + bite - z + .009 * nibble).lerp(hip, fold)
      segment(links, hip, knee, .0123, .97)
      segment(claws, knee, toe, .009, .97)
    }
  }

  function update(poses: IsopodPose[], time: number, camera?: T.Camera, leaves?: T.Mesh) {
    ++epoch
    litter.refresh(leaves)
    let nearest = Infinity
    active.length = 0
    if (camera) {
      camera.updateWorldMatrix(true, false)
      frustum.setFromProjectionMatrix(tempMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      location.setFromMatrixPosition(camera.matrixWorld)
    }
    for (const p of poses) {
      if (active.length === capacity) break
      if (!(p.size > 0)) continue
      if (camera) {
        bounds.center.set(p.x, p.y, p.z)
        bounds.radius = p.size * .99
        if (!frustum.intersectsSphere(bounds)) continue
        nearest = Math.min(nearest, location.distanceToSquared(bounds.center) / (p.size * p.size))
      }
      active.push(p)
    }
    const macro = nearest < 14 ** 2 && active.length * countFine < 104000
    for (const b of batches) {
      b.mesh.geometry = macro ? b.fine : b.normal
      b.mesh.count = 0
    }
    let grounded = 0
    for (let i = 0; i < active.length; ++i) {
      const p = active[i]
      let body = individuals.get(p.id)
      if (!body) {
        body = individual(seed, p.id)
        individuals.set(p.id, body)
      }
      body.epoch = epoch
      const dt = time - body.lastTime, distance = (p.distance - body.lastDistance) / p.size
      const reset = dt < 0 || dt > .21 || distance < -.01 || distance > .31
      const turn = reset ? 0 : atan2(sin(p.yaw - body.lastYaw), cos(p.yaw - body.lastYaw))
      const effort = smooth(.009, .265, p.speed / p.size + abs(turn) * .17 / Math.max(dt, .005))
      const transition = reset ? 1 : 1 - Math.exp(-14 * dt)
      body.effort = mix(body.effort, effort, transition)
      body.feeding = mix(body.feeding, Number(p.eating), transition)
      body.turn = mix(body.turn, clamp(turn * .136 / Math.max(dt, .005), -.32, .32), transition)
      if (reset) body.phase = body.startPhase + p.distance / p.size / body.stride
      else body.phase += (Math.max(0, distance) + abs(turn) * .182) / body.stride
      body.lastTime = time; body.lastDistance = p.distance; body.lastYaw = p.yaw
      const contact = litter.pose(p, body.support, reset ? 1 : 1 - Math.exp(-dt * 38))
      frame.compose(location.set(p.x, contact.y, p.z), rotation.setFromEuler(euler.set(p.pitch, p.yaw, contact.roll)), scales.setScalar(p.size))
      inverse.copy(frame).invert()
      const q = smooth(0, 1, p.curl)
      foodSurface(p)
      meetFruit(contact, body, reset ? 1 : 1 - Math.exp(-dt * 9))
      if (contact.ground) shadow.set(grounded++, contact, frame, q)
      bend(p, body, time, q, contact)
      walk(contact, body, q, reset || !contact.ground)
      feel(contact, body, q, time)
    }
    for (const [id, body] of individuals) if (body.epoch !== epoch) individuals.delete(id)
    for (const { mesh } of batches) {
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
    shadow.finish(grounded)
  }
  return { root, update, litter }
}

function turnPoint(frame: T.Matrix4, result: T.Vector3, x: number, y: number, z: number) {
  return result.set(x, y, z).applyMatrix4(frame)
}
