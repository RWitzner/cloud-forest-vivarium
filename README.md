<a href="https://vivarium-12.vercel.app/"><img src="docs/gallery/cloud-forest.webp" width="100%" alt="Cloud Forest · Vivarium N° 12. Enter the live exhibit."></a>

<p align="center">
  <a href="https://vivarium-12.vercel.app/"><strong>Live exhibit</strong></a> ·
  <a href="#short-film">Film (54s)</a> ·
  <a href="https://github.com/RWitzner/cloud-forest-vivarium/releases/download/v1.0.0/Cloud-Forest.html">Offline</a> ·
  <a href="#run-locally">Setup</a>
</p>

**Cloud Forest** is a living montane rainforest built in TypeScript and Three.js.
The glass case has been sealed for 412 days. Drop a ripe fig onto the moss and
watch who gets there first.

<p align="center">
  <a href="https://vivarium-12.vercel.app/?seed=12&amp;follow=morpho-1"><img width="32%" src="docs/gallery/morpho.webp" alt="Follow the blue morpho feeding on a fig"></a>
  <a href="https://vivarium-12.vercel.app/?seed=12&amp;follow=frog-1"><img width="32%" src="docs/gallery/frog.webp" alt="Follow the dyeing dart frog hunting a woodlouse"></a>
  <a href="https://vivarium-12.vercel.app/?seed=12&amp;follow=ant-5"><img width="32%" src="docs/gallery/ant.webp" alt="Follow a nurse ant carrying an egg in the nest"></a>
</p>
<p align="center"><em>Choose a portrait to follow that animal in the live exhibit.</em></p>

## Explore the case

Drag to orbit, scroll or pinch to zoom, and select any animal to see what it is
doing and why. **Auto tour** follows activity as it unfolds. Leave the pointer
still and the controls fade away.

Start a shower under **Habitat** and watch the butterflies seek cover.
The **Journal** records recent events and lets you follow the animals involved.
To start underground, visit the [queen](https://vivarium-12.vercel.app/?seed=12&follow=ant-1)
or a [soldier](https://vivarium-12.vercel.app/?seed=12&follow=ant-3).

<details>
<summary><strong>Controls and keyboard shortcuts</strong></summary>

- Drag to orbit. Zoom toward the pointer with the wheel or pinch with two fingers.
  Pan with a right drag, Shift-drag or a two-finger drag.
- Select an animal in the case to follow it. The arrows on its label cycle
  through living individuals of the same kind.
- **Views** opens the canopy, waterfall, forest floor and lit burrows. Use the
  species list to find small animals hidden by foliage.
- **Views** → **Ant colony** brings the three connected chambers into view. Select
  the queen, a soldier, a worker, an egg, a larva or a pupa to follow it. The
  buttons on the label switch between roles. Tap **Brood** again to move
  between eggs, larvae and pupae. **Big-headed ant**
  in the list of inhabitants goes directly to the queen.
- **Auto tour** watches for pursuits, feeding and other activity. Leave the
  pointer still to let the controls fade.
- **Habitat** shifts the light, recirculates water as rain or shakes a ripe
  fig from a branch. Fruit must ripen again before that branch can release more.
- **Journal** records events as they happen. Rows with an arrow follow the
  animal involved. **New seed** restarts the case on confirmation.
- The pause button freezes the simulation while the camera remains available.

| Keys | Action |
| --- | --- |
| Arrows, Shift + arrows | Orbit, pan |
| + / - | Zoom |
| Space or P | Pause or resume |
| T | Start or end the tour |
| V, C, J | Views, habitat, journal |
| H | Hide or reveal the controls |
| F | Full screen where supported |
| Escape, 0 | Dismiss a panel or return to the full case |

</details>

## Short film

https://github.com/user-attachments/assets/8796347c-418f-4548-ac5d-5b47c7ad90b9

<p align="center">
  Download the film in <a href="https://github.com/RWitzner/cloud-forest-vivarium/releases/download/v1.0.0/Cloud-Forest.mp4">widescreen</a>
  or <a href="https://github.com/RWitzner/cloud-forest-vivarium/releases/download/v1.0.0/Cloud-Forest-Mobile.mp4">portrait</a>.
</p>

## How the forest lives

The plants, animals, glass and water are generated in code, down to the veins
in a leaf and the joints in an ant's legs. The simulation runs at 60 steps per
second. One second advances the exhibit clock by one minute.

Compare [seed 12](https://vivarium-12.vercel.app/?seed=12) and
[seed 309](https://vivarium-12.vercel.app/?seed=309). The planting and terrain
stay in place, but the animals start in different states. Reloading restarts
the same seed. **Journal → New seed** starts another ecosystem.

<details>
<summary><strong>Predators, prey and the forest floor</strong></summary>

The dart frogs use a limited sight cone, movement and short-term memory. Their
prey can scatter, curl into a ball or disappear under a leaf. Woodlice sample
local moisture and food, follow traces, deposit castings and raise young. The
blue morphos search for fruit, refuel, avoid collisions and shelter from rain.
Water returning from the lid wets individual patches of moss. Leaves and figs
move organic matter from the canopy into the food web. Decomposition makes
nutrients available to the roots again.

Growth and decomposition run on compressed timescales. The model tracks food
and nutrient transfers, with humidity and local wetness approximated separately.
It cannot predict how long real animals would survive in a sealed tank.

</details>

<details>
<summary><strong>Inside the ant colony</strong></summary>

The *Pheidole* colony occupies the cutaway behind the front glass. Carriers
leave trails that other workers can sense nearby. Rain washes the trails away.
Dart frogs can catch a forager and interrupt a delivery. Soldiers investigate
disturbances at the entrance and crack seeds. Nurses share food with the queen
and larvae. A worker can take a newly laid egg into the cluster and move it up
to the nursery as it develops. Food reserves and the local climate affect how
quickly an egg can become an adult. Workers can take over seed processing
when the last soldier dies. Nearby workers can detect an older nestmate’s
remains, carry them out of the nest and leave them in the litter to decompose.

The ants are labelled *Pheidole* sp. The design combines proportions from
two described major workers. The model's head is 0.94 times as wide as it is
long, close to the [*P. eowilsoni* holotype](https://antwiki.org/wiki/Pheidole_eowilsoni).
Its width is 1.95 times that of the pronotum, close to the
[*P. monteverdensis* holotype](https://antwiki.org/wiki/Pheidole_monteverdensis).
These ratios use the head capsule, excluding eyes and mandibles. The
[measurement guide](https://ants.biology.utah.edu/pheidoleworkinggroup/characters/characters.htm)
shows how the dimensions are defined.

</details>

## Run locally

Use Node.js 22.12 or newer, npm and a browser with WebGL 2 and hardware acceleration.

```sh
git clone https://github.com/RWitzner/cloud-forest-vivarium.git
cd cloud-forest-vivarium
npm ci
npm run dev
```

Open the address printed by Vite. Add `?seed=12&follow=ant-5` to start with a
nurse, or replace `ant-5` with `frog-1`, `morpho-1` or `ant-1`.

For a single file you can open without a server, download the
[offline edition](https://github.com/RWitzner/cloud-forest-vivarium/releases/download/v1.0.0/Cloud-Forest.html)
and open it in your browser. The exhibit makes no network requests in this edition.

<details>
<summary><strong>Build, test and navigate the source</strong></summary>

`npm run build` checks TypeScript and creates the website in `dist/` and the
standalone file `dist/Cloud-Forest.html`. Use `npm run preview` to serve the build locally.

With Chrome installed, `npm test` rebuilds the exhibit and captures live views
in `qa/output/`. It runs two seeds for a full simulated day, checks nutrient
transfers, colony development and distinct catches, then opens the portable
copy offline. Set `BROWSER_CHANNEL=chromium` to use an installed Playwright
Chromium instead.

- [World](src/world) builds the glass case, terrain, canopy, rain, water and substrate.
- [Life](src/life) models the food web, animal behaviour, anatomy and movement.
- [Rendering](src/render) handles light, reflections, focus, camera movement and the tour.
- [Interface](src/ui) draws the controls and presents live simulation events.
- [Build script](scripts/build.mjs) packages both editions with their license notices.

</details>

## License and credits

Cloud Forest is released under the [MIT License](LICENSE) by Robin Witzner.
The exhibit uses [Three.js](https://threejs.org/). The previews above are
from the [short film](https://github.com/RWitzner/cloud-forest-vivarium/releases/tag/v1.0.0),
which uses a dedicated camera and slow motion. The film's soundtrack includes
rain and waterfall sounds generated with ElevenLabs. The soundtrack is separate
from the MIT-licensed project.
