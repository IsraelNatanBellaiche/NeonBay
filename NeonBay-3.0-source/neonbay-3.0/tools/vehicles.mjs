// Vehicle collection tests: every land vehicle drives, boats sail and stay afloat, the submarine dives,
// the amphibious car crosses from water to the beach, bikes lean, rocket car boosts/jumps, gun boat fires.
// usage: node tools/vehicles.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (fn, a) => page.evaluate(fn, a);
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.police.crime = () => {}; });

const LAND = ['muscle', 'suv', 'jeep', 'limo', 'luxury', 'racecar', 'monster', 'truck', 'rocket', 'bike_sport', 'bike_cruiser', 'bike_dirt', 'amphib', 'sedan', 'super'];
for (const key of LAND) {
  const r = await ev((key) => {
    const G = window.__game, P = G.player;
    G.debug.prep();
    if (P.vehicle) P.exitVehicle(true);
    // keep the test lane clear of parked cars and traffic
    G.traffic.target = 0; G.traffic.parkRadius = -1;
    for (const pv of G.traffic.parked.values()) pv.removeMe = true;
    G.traffic.parked.clear();
    for (const tv of [...G.traffic.cars]) if (Math.abs(tv.pos.z + 6) < 12 && tv.pos.x > -230 && tv.pos.x < -60) { tv.removeMe = true; }
    P.char.pos.set(-200, 0.15, -6); P.char.yaw = Math.PI / 2; // long east-west avenue
    G.debug.sim(0.5);
    const s = G.debug.spawn(key);
    if (!s.ok) return { err: s.msg };
    const v = P.vehicle;
    v.yaw = Math.PI / 2; v.pos.set(-180, G.city.groundHeight(-180, -6), -6); v.vel.set(0, 0, 0);
    const bike = !!v.t.bike;
    G.debug.sim(bike ? 2 : 3, ['KeyW']);
    const sp = v.speed;
    if (bike) G.debug.sim(0.5, ['KeyD']); else G.debug.sim(1.2, ['KeyW', 'KeyD']);
    const bad = [v.pos.x, v.pos.y, v.pos.z, v.yaw, v.pitch, v.roll].some((n) => !isFinite(n));
    return { sp, roll: v.roll, bad, alive: v.alive, inCar: P.vehicle === v, y: v.pos.y, rider: P.char.mesh.visible };
  }, key);
  if (r.err) { ok(false, `${key}: spawn failed (${r.err})`); continue; }
  const isBike = key.startsWith('bike');
  ok(!r.bad && r.alive && r.inCar && r.sp > 8, `${key}: drives (${(r.sp * 3.6).toFixed(0)} km/h)`);
  if (isBike) ok(Math.abs(r.roll) > 0.15 && r.rider, `${key}: leans into the turn (${r.roll.toFixed(2)} rad) with a visible rider`);
}

// rocket car boost and jump
const rk = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(-200, 0.15, -6); P.char.yaw = Math.PI / 2;
  G.debug.spawn('rocket'); const v = P.vehicle; v.yaw = Math.PI / 2; v.pos.set(-250, 0, -6); v.vel.set(0, 0, 0);
  G.debug.sim(2.5, ['KeyW']); const plain = v.speed;
  v.pos.set(-250, 0, -6); v.vel.set(0, 0, 0); v.yaw = Math.PI / 2;
  G.debug.sim(2.5, ['KeyW', 'ShiftLeft']); const boosted = v.speed;
  G.debug.press('KeyG'); G.debug.sim(0.25); const air = v.airborne, y = v.pos.y;
  return { plain, boosted, air, y };
});
ok(rk.boosted > rk.plain * 1.2, `rocket boost (${(rk.plain * 3.6).toFixed(0)} → ${(rk.boosted * 3.6).toFixed(0)} km/h)`);
ok(rk.air && rk.y > 1, `rocket car jumps on G (y ${rk.y.toFixed(1)})`);

// boats
const BOATS = ['speedboat', 'jetski', 'yacht', 'fishing', 'sailboat', 'policeboat', 'gunboat', 'hovercraft', 'submarine'];
for (const key of BOATS) {
  const r = await ev((key) => {
    const G = window.__game, P = G.player, W = -0.45;
    G.debug.prep();
    if (P.vehicle) P.exitVehicle(true);
    P.char.pos.set(470, 0.15, 100); // east quay
    const s = G.debug.spawn(key);
    if (!s.ok) return { err: s.msg };
    const v = P.vehicle;
    const y0 = v.pos.y, x0 = v.pos.x, z0 = v.pos.z;
    G.debug.sim(4, ['KeyW']);
    const sp = v.speed;
    G.debug.sim(1.5, ['KeyW', 'KeyA']);
    const bad = [v.pos.x, v.pos.y, v.pos.z, v.yaw, v.pitch, v.roll].some((n) => !isFinite(n));
    const water = G.city.isWater(v.pos.x, v.pos.z);
    return { sp, bad, alive: v.alive, y: v.pos.y, y0, moved: Math.hypot(v.pos.x - x0, v.pos.z - z0), water, inV: P.vehicle === v, spawnD: s.x - 470, hover: key === 'hovercraft' };
  }, key);
  if (r.err) { ok(false, `${key}: spawn failed (${r.err})`); continue; }
  ok(!r.bad && r.alive && r.inV && r.sp > 4 && r.moved > 15, `${key}: sails (${(r.sp * 3.6).toFixed(0)} km/h, moved ${r.moved.toFixed(0)} m)`);
  ok(r.hover || (r.water && Math.abs(r.y + 0.45) < 0.2), `${key}: afloat on the water line (y ${r.y.toFixed(2)})`);
}

// submarine dives and surfaces
const sub = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(470, 0.15, 100);
  G.debug.spawn('submarine'); const v = P.vehicle;
  const bed = G.city.groundHeight(v.pos.x, v.pos.z);
  G.debug.sim(4, ['KeyC']); const deep = v.depth;
  G.debug.sim(5, ['Space']); const up = v.depth;
  return { deep, up, bed, max: -0.45 - bed - 3.2 };
});
ok(sub.deep > 0.3 || sub.max < 0.4, `submarine dives (depth ${sub.deep.toFixed(1)} m, room ${sub.max.toFixed(1)} m)`);
ok(sub.up < 0.2, 'submarine surfaces on Space');

// amphibious: from the sea onto the beach
const am = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(-430, 0.2, -100);
  G.debug.spawn('amphib'); const v = P.vehicle;
  v.pos.set(-540, -0.45, -100); v.yaw = Math.PI / 2; v.swimming = true; v.vel.set(0, 0, 0); // facing +x, toward the beach
  G.debug.sim(1, ['KeyW']); const swim1 = v.swimming;
  let t = 0; while (v.swimming && t < 30) { G.debug.sim(1, ['KeyW']); t++; }
  G.debug.sim(2, ['KeyW']);
  const land = !v.swimming, x = v.pos.x, y = v.pos.y;
  // and back into the water from the sand
  v.pos.set(-445, 0.1, -100); v.yaw = -Math.PI / 2; v.vel.set(0, 0, 0); v.swimming = false; v.airborne = false;
  let k = 0; while (!v.swimming && k < 30) { G.debug.sim(1, ['KeyW']); k++; }
  return { swim1, land, x, y, back: v.swimming, alive: v.alive, sinking: v.sinking };
});
ok(am.swim1, 'amphibious car floats');
ok(am.land && am.x > -470, `drives up onto the beach (x ${am.x.toFixed(0)})`);
ok(am.back && am.alive && am.sinking === 0, 'drives back into the sea without sinking');

// boarding a boat from the water
const board = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(470, 0.15, 100);
  G.debug.spawn('speedboat'); const v = P.vehicle;
  G.debug.sim(0.2);
  P.exitVehicle(true); G.debug.sim(1);
  const swim = P.char.inWater;
  G.debug.press('KeyF'); G.debug.sim(1.5);
  return { swim, back: P.vehicle === v };
});
ok(board.swim, 'exiting a boat leaves you swimming');
ok(board.back, 'F boards the boat again from the water');

// gun boat cannon
const gun = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(470, 0.15, 100);
  G.debug.spawn('gunboat');
  const n0 = G.weapons.rockets.length;
  G.input.mb[0] = true; G.debug.sim(0.1); G.input.mb[0] = false;
  return { fired: G.weapons.rockets.length > n0 || G.weapons.rockets.some((r) => r.dmg === 320) };
});
ok(gun.fired, 'gun boat fires its deck cannon');

// bike crash throws the rider
const crash = await ev(() => {
  const G = window.__game, P = G.player;
  G.debug.prep();
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(-200, 0.15, -6); P.char.yaw = Math.PI / 2;
  G.debug.spawn('bike_sport'); const v = P.vehicle;
  // aim at a building
  const b = G.city.grid.queryCircle(-60, -40, 30, []).find((b) => b.kind === 'building');
  if (!b) return { skip: true };
  const cx = (b.minX + b.maxX) / 2, cz = b.minZ - 25;
  v.pos.set(cx, 0.15, cz); v.yaw = 0; v.vel.set(0, 0, 30); v.speed = 30;
  G.debug.sim(2.5, ['KeyW']);
  return { off: !P.vehicle, down: !!P.char.fall || P.char.lying > 0 };
});
if (!crash.skip) ok(crash.off, 'a hard crash throws the rider off the bike');

console.log('errors:', errs.length ? errs.slice(0, 5) : 'none');
ok(errs.length === 0, 'no page errors');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
