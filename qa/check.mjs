import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium } from 'playwright'

// Exercise the actual browser simulation. The accelerated run uses the
// normal fixed step and omits the intermediate camera and drawing passes.
function observeDay() {
  const { life, sim, freeze } = window.__case
  freeze(true)
  const { bugs, frogs, weather, litter, colony } = sim
  const { nursery, stores } = colony
  const sum = (items, select) => items.reduce((total, item) => total + select(item), 0)
  const mass = () => litter.compost + litter.canopy + sum(litter.shoots, s => s.stage * .14)
    + sum(litter.all, x => x.amount) + sum(frogs, f => f.mass) + sum(bugs, b => b.biomass) + colony.biomass
  const initial = mass(), day = weather.days
  const staff = colony.ants.length, young = nursery.young.length, woodlice = bugs.length
  const encounters = []
  const turns = new WeakMap(), poses = new WeakMap()
  let previous, error = 0
  for (let i = 1; i <= 1440 * 60; i++) {
    life.tick(i === 1440 * 60)
    // The first foragers cross several upturned leaf edges. Sample
    // rendered support as well as the walker's path in the soil plane.
    if (i <= 7 * 60) {
      life.present(window.__case.lens.camera)
      for (const p of life.ants.moving) {
        if (p.inside || p.fold || p.caught) continue
        const { x, y, z } = p.position, last = poses.get(p)
        if (last && last.i === i - 1 && Math.abs(y - last.y) > p.size * .25 &&
            Math.hypot(x - last.x, z - last.z) < p.size * .12) {
          throw new Error('Leaf edge lifted ant ' + p.index + ' in one frame at ' + weather.time)
        }
        poses.set(p, { x, y, z, i })
      }
    }
    // The tight bend between the queen and the eggs used to reverse
    // a nurse's turn at full speed on alternate frames.
    for (const ant of colony.ants) {
      if (ant.captive) continue
      const state = turns.get(ant) || { heading: ant.heading, delta: 0 }
      const delta = ant.heading - state.heading
      if (!Number.isFinite(delta + ant.x + ant.v)) throw new Error('Invalid pose for ' + ant.id)
      if (delta * state.delta < 0 && Math.min(Math.abs(delta), Math.abs(state.delta)) > .055) {
        throw new Error('Abrupt turn reversal by ' + ant.id + ' at ' + weather.time)
      }
      state.heading = ant.heading
      state.delta = delta
      turns.set(ant, state)
    }
    const note = sim.notes[0]
    if (note && note !== previous) {
      previous = note
      if (note.kind === 'capture') encounters.push([note.subject, Math.round(note.time * 10)])
    }
    if (i % 60 === 0) {
      error = Math.max(error, Math.abs(mass() - initial))
      if (staff + nursery.emerged !== colony.ants.length + colony.losses + colony.deaths ||
          young + nursery.eggs !== nursery.young.length + nursery.emerged ||
          woodlice + sim.births !== bugs.length + sum(frogs, f => f.eaten) - colony.losses) {
        throw new Error('Population mismatch after birth, eclosion or predation')
      }
      for (const cargo of [...nursery.young, ...stores.pips, ...colony.midden.items]) {
        if (cargo.thrown && (cargo.claimed || cargo.carrier)) throw new Error('Ant caught airborne food')
        if (cargo.kind === 'remains' && colony.ants.includes(cargo.ant)) throw new Error('Invalid census')
        if (cargo.carrier && cargo.carrier.load !== cargo) throw new Error('Orphaned load')
      }
      for (const a of life.all()) {
        if (!Number.isFinite(a.x + a.y + a.z)) throw new Error('Invalid position for ' + a.id)
      }
    }
  }
  return {
    seed: sim.seed, days: weather.days - day, births: sim.births, meals: sum(frogs, f => f.eaten),
    ants: colony.ants.length, antLosses: colony.losses, eggs: nursery.eggs, newAnts: nursery.emerged,
    larvaeFed: nursery.meals, broodMoved: nursery.relocations, deliveries: stores.deliveries,
    retired: colony.deaths, cleared: colony.midden.cleared,
    trailUses: stores.tracked, openings: stores.openings, population: bugs.length, seedlings: litter.sprouts, decay: litter.turned, error, encounters,
  }
}

await mkdir('qa/output', { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    args: process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : [],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()) })
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', r => errors.push(r.url()))
  const open = async (seed, follow = '') => {
    await page.goto(url + '?seed=' + seed + (follow ? '&follow=' + follow : ''))
    await page.waitForFunction(() => window.ready)
  }
  const photograph = async name => {
    await page.waitForFunction(() => !window.__case || !window.__case.lens.travelling)
    await page.waitForTimeout(600)
    await page.screenshot({ path: `qa/output/${name}.jpg`, scale: 'css', quality: 95 })
  }
  const click = selector => page.locator(selector).click()
  const change = async selector => {
    await click('nav [data-act="habitat"]')
    await click(selector)
  }
  // Inspect the case and its inhabitants in sunshine, rain and moonlight.
  await open(12)
  await photograph('wide')
  await click('[data-act="pause"]')
  const [x, y] = await page.evaluate(() => {
    const { lens, life } = window.__case
    const a = life.get('frog-1')
    const p = lens.back.clone().set(a.x, a.y + .22, a.z).project(lens.camera)
    return [(.5 + p.x / 2) * innerWidth, (.5 - p.y / 2) * innerHeight]
  })
  await page.mouse.click(x, y)
  await page.waitForFunction(() => window.__case.director.target?.id === 'frog-1')
  await photograph('macro')
  await change('[data-act="rain"]')
  await page.waitForFunction(() => window.__case.sim.weather.rain > .97)
  await photograph('rain-macro')
  await click('.brand')
  await photograph('rain')
  await change('[data-act="rain"]')
  await change('[data-light="Night"]')
  await page.waitForFunction(() => window.__case.sim.weather.day < .03)
  await photograph('night')
  await click('nav [data-act="views"]')
  await click('[data-place="soil"]')
  await photograph('night-macro')
  await click('nav [data-act="journal"]')
  await page.locator('#journal [data-follow]').first().waitFor()
  await open(12, 'ant-3')
  await page.waitForFunction(() => window.__case.director.target?.id === 'ant-3' && !window.__case.lens.travelling)
  await click('[data-act="pause"]')
  await click('nav [data-act="views"]')
  await click('[data-place="nest"]')
  await photograph('ant-colony')
  const [u, v] = await page.evaluate(() => {
    const { lens, sim } = window.__case
    const p = sim.colony.queen.center.clone().project(lens.camera)
    return [(.5 + p.x / 2) * innerWidth, (.5 - p.y / 2) * innerHeight]
  })
  await page.mouse.click(u, v)
  await page.waitForFunction(() => window.__case.director.target?.caste === 'queen')
  await photograph('queen')
  for (const role of ['nurse', 'worker', 'soldier', 'brood']) {
    await click('[data-role="' + role + '"]')
    await page.waitForFunction(role => {
      const t = window.__case.director.target
      return (t?.nurse ? 'nurse' : t?.caste || t?.kind) === role
    }, role)
    await photograph(role)
  }
  const stories = []
  for (const seed of [12, 309]) {
    await open(seed)
    const { encounters, ...result } = await page.evaluate(observeDay)
    console.log(result)
    assert.equal(result.days, 1)
    assert(result.births && result.meals && result.population && result.seedlings && result.decay)
    assert(result.ants > 1 && result.newAnts && result.eggs && result.larvaeFed && result.broodMoved)
    assert(result.deliveries && result.openings && result.trailUses)
    assert(result.retired && result.cleared && result.cleared <= result.retired)
    assert(result.error < 1e-6, 'Organic matter lost during a transfer')
    assert(encounters.length)
    stories.push(encounters)
  }
  assert.notDeepEqual(...stories)
  await page.context().setOffline(true)
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('Online request in portable copy ' + r.url()) })
  await page.goto(new URL('../dist/Cloud-Forest.html', import.meta.url).href)
  await click('[data-act="tour"]')
  await page.locator('[data-act="tour"][aria-pressed="true"]').waitFor()
  await page.waitForTimeout(2500)
  await photograph('offline-tour')
  assert.deepEqual(errors, [])
  console.log('Exhibit checked. See the live captures in qa/output/.')
} finally {
  await browser?.close()
  await server.close()
}
