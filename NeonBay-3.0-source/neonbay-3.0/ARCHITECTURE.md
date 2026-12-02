# NEON BAY 3.0 — architecture

A single-page browser game (three.js r0.187), bundled by esbuild into one self-contained HTML file
(`node build.mjs`, `--dev` for an unminified build). Everything is created in code: the city, vehicles, sounds,
textures. The only binary asset is the realistic-people bundle (`src/assets/humans.bin`, built by `tools/humans/`).

## Runtime shape

`main.js` boots: renderer + post-processing, then creates every system once and hangs it on the shared context
`G` (`globals.js`). Systems talk through `G` (no hidden globals elsewhere). The frame is driven by `Game.update(dt)`
(`game.js`) with a fixed order, so there are no update races:

1. input (`input.js`, `touch.js`) → player (`player.js`) → powers (`powers.js`)
2. world simulation: traffic (`traffic.js`), vehicles step (`vehicles.js`, physics in place), pedestrians
   (`peds.js`), living city (`life.js`), police (`police.js`), air force incl. the saucer (`aircraft.js`, `ufo.js`),
   weapons/projectiles (`weapons.js`), missions/activities (`missions.js`, `activities.js`)
3. presentation: character animation (`character.js` → `humans3/body.js`), effects (`effects.js`), weather/atmosphere
   (`weather.js`, `atmos.js`, `sky.js`, `env.js`), audio (`audio.js`, `soundscape.js`), camera (`camera.js`), HUD (`hud.js`)
4. render (composer with bloom when enabled), then `input.endFrame()`.

Gameplay timers use the game clock (`later(sec, fn)` in `globals.js`, run by `runTimers()` in the update), not
`setTimeout`, so pauses, slow motion and the test simulator all keep them in step.

`G.debug.sim(sec, keys, mouse)` runs the same update loop without rendering (used by all tests).

## Managers (one per entity family)

| Family | Manager | Lifecycle |
|---|---|---|
| People on the street | `PedSystem` (`peds.js`) | spawn ring 16–75 m around the player, despawn > 88 m out of view / > 120 m; `create()` / `remove()` (disposes the body) |
| People with a place (cafés, benches, staff) | `CityLife` (`life.js`) | spot-based, target per quality |
| Police | `Police` (`police.js`) | units created / released with the wanted level |
| Road vehicles | `Traffic` + `G.vehicles` | AI drivers, parked cars sleep (`sleeping`) until touched (`wake()`) |
| Aircraft | `AirForce` (`aircraft.js`) | `make()` picks the class (`AIR_CLASSES` registry: the saucer registers itself in `ufo.js`), `prune()` removes abandoned far ones, wrecks disposed after 30 s |
| Projectiles, pickups | `Weapons` | pooled arrays |
| Particles | `Effects` | fixed pools (`add`, `norm`), no per-shot allocation |

## Characters (v3)

`Character` (`character.js`) is the gameplay body (position, velocity, health, AI hooks, props, weapon). Its look is
a `Body3` (`humans3/body.js`) when the realistic assets are loaded, otherwise the v2 procedural body (`human.js`) —
the fallback path is kept on purpose (old browsers, `settings.humans = 'classic'`).

- Assets (`humans3/assets.js`): 46 people templates + the hero's parts, three levels of detail each, four shared
  texture atlas pages, 91 motion-capture clips; one shared material per kind with a per-person tint copy
  (`customProgramCacheKey` keeps a single compiled program).
- `Body3`: detached skeleton (bones outside the scene graph, evaluated on demand), a proxy rig in the canonical
  skeleton driven by its own clip sampler (fixed-rate tracks, poses blended in place into preallocated arrays — no
  per-frame allocation; it replaced three's AnimationMixer, the largest garbage source in crowds), constant per-bone retarget to each template, an upper-body overlay layer, a state machine
  (`decide()`), look-at, eye saccades, blend-shape faces (blinks, expressions, visemes), hand sockets for weapons
  and props, gear (`humans3/gear.js`: glasses, hats, headphones, chain, bags, the simulated cape), LOD with hysteresis,
  animation rate by distance, far bodies skip finger bones.
- The hero: 12 outfit templates of one identity; hair/beard swaps (`swapPart`), builds (`setBuild`: girth in the
  bind matrices), colours (`applyLook`: skin shift, hair/shoe colorize).

## Persistence

`game.js` saves to `localStorage` (`saveGame()`/`continueGame()`); `achievements.js` keeps the ULTIMATE profile
(outfit, appearance, powers, garage, records). Both survive a page reload (tested in `tools/qa_player.mjs`).

## Resource rules

- Shared geometries/materials are created once (`shared()`, `mats()`, `PROPS`, `WMESH`); anything owned by one
  object is disposed by that object's `dispose()` (vehicles, aircraft incl. the saucer's beam/shadow/own materials,
  bodies: materials + skeletons).
- No dynamic lights at run time (adding a light recompiles every shader): headlight / flash lights are fixed pools.
- Hot paths avoid allocation: module-level temporaries (`_v`, `_q`…); bones and proxy nodes have the
  quaternion→euler sync disabled (`quatOnly`).
- The HUD writes to the DOM only when a value changes (`set()` / `flag()` caches); the minimap redraws at 24 Hz and
  learns its size from a ResizeObserver (no layout reads in the frame).
- Lists that hold characters must drop them when they leave the world: `Character.dispose()` sets `removed`.

## Tests (`tools/`)

Playwright + SwiftShader, all through the real game: `qa_player.mjs` (movement, weapons, people, save/reload, crowd
stress), `qa_vehicles.mjs`, `ufo3.mjs` (the saucer end to end, desktop + phone), `powers.mjs`, `aircraft2.mjs`,
`jets.mjs`, `police2.mjs`, `ultimate.mjs`, `uiflow.mjs`, `mobile*.mjs`, `devices.mjs` (phones and tablets, both
orientations, live rotation), `sim*.mjs`, `chaos.mjs`, `doors.mjs`, `events.mjs`, `soak.mjs` (30+ minutes of
simulated play, leak checks in a fixed calm state), `realtime.mjs` (the real frame loop for 12+ minutes) and the
screenshot tools. `?test` exposes the debug hooks and skips pointer lock (headless Chrome answers a lock with an
endless storm of synthetic mouse moves); `?test&lock` keeps it. Asset pipeline: `tools/humans/build.sh` (ara3d export → pack → gltfpack → bundle).
