# NEON BAY 3.0 "ULTIMATE REALITY" — working plan (kept on disk so work survives context resets)

## Key decisions
- Humans 3.0 = real character assets, not procedural shapes:
  - Source: `ara3d` (MIT, npm 0.20.0) CLI + `ara3d-data` (CC0 MakeHuman data, npm 1.2.0) + CMU mocap clips
    (free incl. commercial; credit line "The data used in this project was obtained from mocap.cs.cmu.edu.
    The database was created with funding from NSF EIA-0196217.").
  - Packages extracted (untrusted data dirs): /tmp/ext/ara3d/package, /tmp/ext/ara3d-data/package/assets.
    CLI: `ARA3D_DATA=/tmp/ext/ara3d-data/package/assets ARA3D_CACHE=/tmp/arawork/cache node /tmp/ext/ara3d/package/dist/cli.js export --params a.json ...`
  - Characters = MakeHuman meshes, PBR skin/cloth textures (+ normal maps), hair cards, eyes, brows, lashes,
    34 face blend shapes (ARKit-style + visemes), 65-bone Mixamo-named rig (+Jaw/Eyes/WeaponR/BagL).
  - Rest poses differ per character (ethnicity/body change joints), so clips are NOT shared raw.
    Retarget trick: q_T = inv(D_parent) * q_S * D_bone with D = inv(G_S_rest) * G_T_rest (constant per bone).
    Mixer animates a light proxy rig in canonical (source) space; corrected values are copied to the real bones.
  - Skeleton evaluated on demand (detached bind, as in v2.2) -> animation LOD without positional lag.
  - Build pipeline: tools/humans/ (roster.json -> ara3d export -> pack_humans.py: merge primitives into
    HEAD(morphs)/BODY/HAIR, global texture atlases (WebP), part ids for tint) -> gltfpack (meshopt) -> bundle.
  - 3 LODs: High (player, detail medium), Medium (NPC near, detail low), Low (simplified, far). 
- Keep the old procedural humans as a fallback path (never delete working features).

## Phases / status
- [ ] P2 Humans 3.0 pipeline + runtime (animator state machine, face morphs, gaze, IK, props, vehicles)
- [ ] P6 UFO rebuild + real-input E2E (desktop+mobile, teleport, reload, multi-summon, water, altitude, collisions)
- [ ] P1 Architecture: Engine/system registry, entity lifecycle + pools, ARCHITECTURE.md, perf overlay
- [ ] P12 QA: soak 30 min, memory, teleports, spawn/destroy stress, mobile sizes + orientation, all suites
- [ ] P3 Living city 4.0 (personality/memory/goals, filming, brave/curious, NPC car use, queues, joggers, sports)
- [ ] P4 Graphics (AO, wet/storm/lightning/fog/wind, PBR ground textures, shop windows/interiors)
- [ ] P5 Vehicles (doors open, suspension feel, bike lean, boats)
- [ ] P7/P8/P9/P10 abilities, events/economy, audio states, UI
- [ ] Publish + report

## Notes / findings log
- (append here)
- [P2] Pipeline done: tools/humans/{roster.py, pack_humans.py, simplify.mjs, bundle.py, build.sh, clips.txt, ref.json}.
  `W=/tmp/arawork tools/humans/build.sh` (full) or `... build.sh pack` (re-pack only). Output src/assets/humans.bin (~10.5 MB),
  embedded by build.mjs as base64 <script id="nb-humans"> (HTML ~15.6 MB). 34 templates, 91 clips, pages S/C/CN/H (webp).
- gltfpack: skinned positions are quantized and the dequantization is folded into the inverse bind matrices ->
  bind SkinnedMesh with IDENTITY (mesh at character origin). Mesh nodes lose names; find by parent node name (hi_head...).
- Runtime: src/humans3/assets.js (loadHumans, materials w/ atlas+tint shader patch, Template w/ retarget L/R quats),
  src/humans3/body.js (Body3: LODs, mixer on proxy rig, overlay layer, look-at, face morphs, anchors, pickTemplate).
  character.js uses Body3 when H3.ready (fallback = old procedural). main.js loadPeople() waits DOMContentLoaded (!).
- Retarget validated vs library's own per-character clips: mean error 0.13-0.4 deg.
- TODO next: player templates (fixed identity/outfits), weapon/prop calibration, state checks, tests update, perf.
- [P2 cont.] roster: separates need outfit='none' (bug: NPCs wore the default casual suit) -> fixed in add().
  Hero: 12 outfit templates hero_* (same body/face, tag 'player', never spawned as NPC) + parts hh_* (hair meshes)
  and hb_* (heads: beard variants, buzz scalp). Pack: 'Skin details' overlays (stubble, buzz, beard shadow) composited
  into the skin when >1% coverage (opacity .6); baseColorFactor now honoured (COLOR_1 per vertex: hair colour, skin
  tint were ignored before!); beard = tint group 8; S and C pages 4096x2048; meta.avg per tint group.
  Bundle deflated in the HTML (DecompressionStream) -> HTML ~15.5 MB with 59 templates.
- Runtime: shader colorize mode (t.x>=2), 10 tint groups, LOW vertex colours decoded sRGB->linear (were too bright).
  Body3.applyLook (skin/hair/shoe colours, swapPart head/hair with own skeleton+IBMs, setBuild via bone-inverse
  girth, gear.js: glasses/hats/headphones/chain/backpack/side bag + simulated Cape). OUTFITS[].tpl in character.js.
- Weapons on the WeaponR socket: gun frame tilted -0.9 rad about x (measured from ara3d's own props), grip centres
  GUNFIT; muzzlePos uses the real muzzle. Phone -> left hand (BagL socket; texting & calls use the left hand).
- Bugs fixed: oneShot clips were stopped in the same frame (no target) -> hits/landing/get-up/sit never played;
  punch trigger by counter (punchN); swim lift so swimmers break the surface.
- Perf: quaternion->euler sync disabled on bones/proxy nodes; far LOD skips finger retarget; overlay weights cached.
  dense (107 peds) anim 14ms -> 2.7ms; normal 48 peds 0.59 ms. Ped density raised (72/52/30), life 24/16/8.
- tools/qa_player.mjs updated for Body3 -> ALL PASSED (incl. save/reload restores hero template + parts + gear).
- [P6] UFO rebuilt: src/ufo.js (class Saucer extends Heli via AIR_CLASSES registry; Heli constructor uses
  this.buildMesh hook). Chrome lathe hull, canopy with visible pilot (tp.seat), 24 instanced chase lights, core,
  thrusters, legs, energy field, beam shader, blob shadow; boarding/leaving by beam (seq / c.levitate), hovering
  saucer boards from below (nearJet), abandoned saucer holds hover while the hero is below then lands; tractor beam
  (G / special) lifts cars/peds (v.abducted / c.abducted); summon: one at a time, beam-up or mid-air pickup.
  BUGS found by tools/ufo3.mjs: this.t clobbered (HUD 'undefined'), sync() from Heli ctor -> NaN pose -> NaN beam
  duration -> controls locked forever for every summoned saucer; car abduction on sleeping cars (wake()).
  tools/ufo3.mjs ALL PASSED desktop (37 checks) + phone (12 checks).
- [P5] Car doors (vehicles.js setDoor/updateDoors/openDoorBriefly): door panel + window + handle swings on its
  hinge while getting in/out or when a driver is pulled out; dark aperture; G.counters accounting.
  tools/doors.mjs ALL PASSED (incl. 50 cycles: made == freed).
- ARCHITECTURE.md written. tools/soak.mjs (32 min mixed play, heap/geo/tex sampling).
- [P3/P8] Living city: PedAI personality (courage / curiosity / films), memory of what a person saw (reacts to the
  hero later), filming with the phone, ducking; random street events (src/events.js: mugging, fight, someone needing
  help, a crash): game-time scheduler `later()` replaced setTimeout for gameplay (timers never fired during tests).
- [P11] Own clip sampler in body.js (clipData/frameAt/sampleInto) replaced three's AnimationMixer: no per-frame
  allocation (mixer was the top allocator in crowds). HUD: DOM writes only on change (set/flag), minimap redrawn at
  24 Hz with its size from a ResizeObserver (reading clientWidth forced a layout of the HUD every frame).
- [P12] Soak OOM root cause: headless Chrome grants pointer lock, then warps its virtual cursor after every
  synthetic move -> ~70k mouse events/s, the page's embedder heap churned ~30 MB/s and the renderer grew to 3.8 GB.
  Test mode no longer requests the lock (?test&lock keeps it). Also found + fixed by the soak: life chat groups kept
  despawned people for ever (leak: bodies, skeletons, materials; Character.removed + filter), flyer achievement
  called a method that does not exist (TypeError every frame after 2 km of superhero flight -> game froze).
  soak 34 min ALL PASSED (heap 154 -> 153 MB, RSS flat), tools/devices.mjs 7 devices / both orientations / live
  rotation ALL PASSED (182 checks), tools/realtime.mjs = real frame loop endurance run.
- [P13 final loop] Repeated runs (up to 8x) found 6 intermittent bugs, all fixed: fender-bender never reached the
  argument on a straight bump (centre-distance test impossible under the collision solver; follower overtook the
  braking car; cars that left the world kept the event alive), F next to a hurt person went to a parked car or a
  bench (events.wantsF), fighters knocked down fled as if knocked off a chair and could be recruited as onlookers
  of their own fight (Character.inEvent), arguing/fighting people drifted to 'happy' (talk fallback mood), the
  saucer could not be re-boarded during the beam-down, CMU/MakeHuman credits missing in-game. Sampler allocations:
  Math.hypot with 4 args, Map iterators and a boxed module `let` cost ~400 KB/step in crowds -> ~200 KB/step total.
  Final full run: 1094/1095 checks (uiflow Esc-map timing under load, 3/3 on rerun); devices 182/182 after the last
  change; soak 34 min heap 147 -> 155 MB. Published 1795969274-6b71.
