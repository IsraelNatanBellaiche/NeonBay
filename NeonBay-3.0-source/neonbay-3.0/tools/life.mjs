// Living city: cafés, gas stations, beach bar, seated / chatting people, waiters, EMS calls, pump explosions.
// usage: node tools/life.mjs [outdir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/life';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const ev = (fn, a) => page.evaluate(fn, a);
let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' ' + info : '')); if (!ok) fails++; };
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.clearSubtitle(); G.hud.objective(null); G.police.crime = () => {}; G.gameMinutes = 13 * 60; G.weather.set && G.weather.set('clear'); });

const stats = await ev(() => { const G = window.__game, c = G.city; return { cafes: c.cafes.length, covered: c.cafes.filter((k) => k.covered).length, seats: c.seats.length, waits: c.waitSpots.length, suns: c.sunSpots.length, gas: c.gasStations.length, gas1: !!c.places.gas1, gas2: !!c.places.gas2, pumps: c.props.pump.length, sets: c.props.cafeSet.length, beds: c.props.flowerBed.length, racks: c.props.bikeRack.length }; });
console.log('world', JSON.stringify(stats));
check('cafés placed', stats.cafes > 25 && stats.covered > 8, stats.cafes + '/' + stats.covered);
check('gas stations', stats.gas === 2 && stats.gas1 && stats.gas2 && stats.pumps === 8);
check('seats', stats.seats > 300);

// pick a covered café in midtown and fill the street around it
const cafe = await ev(() => { const G = window.__game; const c = G.city.cafes.filter((k) => k.covered && !k.beach).sort((a, b) => Math.hypot(a.x + 100, a.z + 150) - Math.hypot(b.x + 100, b.z + 150))[0]; return { x: c.x, z: c.z, nx: c.nx, nz: c.nz, dx: c.dx, dz: c.dz }; });
console.log('cafe', JSON.stringify(cafe));
await ev((c) => { const G = window.__game; G.debug.teleport(c.x + c.nx * 9 + c.dx * 30, c.z + c.nz * 9 + c.dz * 30); G.player.char.yaw = Math.atan2(-c.dx, -c.dz); G.cam.snapBehind(); }, cafe);
// look away while the café fills (spawns happen out of view), then come back
await ev((c) => { const G = window.__game, T = G.camera.position.constructor; G.cam.override = { pos: new T(c.x + c.nx * 60, 80, c.z + c.nz * 60), look: new T(c.x + c.nx * 120, 80, c.z + c.nz * 120), fov: 60 }; for (let i = 0; i < 6; i++) G.debug.sim(2); }, cafe);
const life = await ev((c) => {
  const G = window.__game, L = G.life;
  const near = L.peds.filter((p) => Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 40);
  return { n: L.peds.length, sit: L.peds.filter((p) => p.ai && p.ai.state === 'sit').length, idle: L.peds.filter((p) => p.ai && p.ai.state === 'idle').length, near: near.length, waiters: L.waiters.size, groups: L.groups.length, civ: G.pedSys.peds.length };
}, cafe);
console.log('life', JSON.stringify(life));
check('people sitting', life.sit >= 3, JSON.stringify(life));
const shot = async (name, setup, a, wait = 2500) => { await ev(setup, a); await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
await shot("a-cafe-day", (c) => { const G = window.__game, T = G.camera.position.constructor; G.cam.override = { pos: new T(c.x + c.nx * 7 + c.dx * 7, 2.6, c.z + c.nz * 7 + c.dz * 7), look: new T(c.x - c.dx * 2, 1.4, c.z - c.dz * 2), fov: 55 }; G.debug.sim(0.3); }, cafe);
await shot('b-cafe-night', (c) => { const G = window.__game; G.gameMinutes = 21.5 * 60; G.debug.sim(0.3); }, cafe, 3500);
await ev(() => { window.__game.gameMinutes = 13 * 60; });
// gas station
await shot('c-gas', () => { const G = window.__game, g = G.city.places.gas1, T = G.camera.position.constructor; G.debug.teleport(g.x + 10, g.z + 14); G.debug.sim(4); G.cam.override = { pos: new T(g.x + g.nx * 16 + 14, 7, g.z + g.nz * 16 + 6), look: new T(g.x - g.nx * 9, 2, g.z - g.nz * 9), fov: 60 }; G.debug.sim(0.5); });
await shot('d-gas-night', () => { const G = window.__game; G.gameMinutes = 22 * 60; G.debug.sim(0.3); }, null, 3500);
await ev(() => { window.__game.gameMinutes = 12 * 60; });
// beach bar and sunbathers
await ev(() => { const G = window.__game, T = G.camera.position.constructor; G.debug.teleport(-409, -40); G.cam.override = { pos: new T(-380, 60, -30), look: new T(-300, 60, -30), fov: 60 }; for (let i = 0; i < 6; i++) G.debug.sim(2); });
const beach = await ev(() => { const L = window.__game.life; return { sun: L.peds.filter((p) => p.act === 'sunbathe').length, bar: L.peds.filter((p) => p.ai && p.ai.spot && (p.ai.spot.kind === 'bar' || p.ai.spot.kind === 'beach')).length, vendor: L.peds.filter((p) => p.ai && p.ai.spot && p.ai.spot.kind === 'vendor').length }; });
console.log('beach', JSON.stringify(beach));
check('beach life', beach.sun + beach.bar >= 2 && beach.vendor >= 1, JSON.stringify(beach));
await shot('e-beachbar', () => { const G = window.__game, T = G.camera.position.constructor; G.cam.override = { pos: new T(-436, 4.5, -12), look: new T(-421, 1.2, -24), fov: 58 }; G.debug.sim(0.3); });
await shot('f-sunbathers', () => { const G = window.__game, L = G.life, T = G.camera.position.constructor; const s = L.peds.find((p) => p.act === 'sunbathe'); if (s) G.cam.override = { pos: new T(s.pos.x + 3.5, 2.6, s.pos.z + 3), look: new T(s.pos.x, 0.3, s.pos.z - 0.4), fov: 55 }; G.debug.sim(0.3); });

// ambulance: a civilian is killed; paramedics arrive and bring them back
await ev(() => { const G = window.__game; G.cam.override = null; G.debug.teleport(-120, -165); G.debug.sim(1); });
const amb = await ev(() => {
  const G = window.__game, P = G.player, L = G.life;
  const c = G.pedSys.create(null, P.pos.x + 9, P.pos.z + 2);
  c.ai.reattach();
  c.hurt(500, null, 'bullet');
  const start = { alive: c.alive, calls: L.calls.length };
  let dispatched = false, arrived = false, kneel = false, t = 0;
  for (; t < 90; t += 1) {
    G.debug.sim(1);
    const k = L.calls[0];
    if (k && k.v) dispatched = true;
    if (k && k.st === 'work') arrived = true;
    if (k && k.crew.some((m) => m.act === 'kneel')) kneel = true;
    if (c.alive) break;
  }
  return { start, dispatched, arrived, kneel, revived: c.alive, t };
});
console.log('ambulance', JSON.stringify(amb));
check('ambulance dispatched and revived', amb.dispatched && amb.arrived && amb.kneel && amb.revived, JSON.stringify(amb));

// fire truck: a car explodes; firefighters put it out
const fire = await ev(() => {
  const G = window.__game, P = G.player, L = G.life;
  L.fireCd = 0;
  G.debug.teleport(-60, -165); G.debug.sim(0.5);
  G.debug.car('sedan'); const v = G.player.vehicle; G.player.exitVehicle(true);
  G.debug.teleport(-60, -150); G.debug.sim(0.3);
  v.explode(null);
  let dispatched = false, spray = false, out = false, t = 0;
  for (; t < 100; t++) {
    G.debug.sim(1);
    const k = L.calls.find((q) => q.kind === 'fire');
    if (k && k.v) dispatched = true;
    if (k && k.crew.some((m) => m.act === 'spray')) spray = true;
    if (!(v.fireLeft > 0)) { out = true; break; }
  }
  return { dispatched, spray, out, t };
});
console.log('fire', JSON.stringify(fire));
check('fire truck put the fire out', fire.dispatched && fire.spray && fire.out && fire.t < 88, JSON.stringify(fire));
await shot('g-fire', () => { const G = window.__game; G.debug.sim(0.2); });

// shoot a fuel pump until it blows
const pump = await ev(() => {
  const G = window.__game; G.player.char.health = 100;
  const it = G.props.items.find((i) => i.type === 'pump');
  G.debug.teleport(it.x + 20, it.z + 20); G.debug.sim(0.2);
  for (let k = 0; k < 6 && it.alive; k++) it.box.onShot(15, G.player.char, it.x, it.y + 1, it.z);
  const fires = (G.life.pumpFires || []).length;
  return { blown: !it.alive, fires };
});
console.log('pump', JSON.stringify(pump));
check('fuel pump explodes', pump.blown && pump.fires >= 1);

// a speeding car makes pedestrians jump aside
const dodge = await ev(() => {
  const G = window.__game, P = G.player;
  G.debug.teleport(-200, -6); G.debug.car('sports'); const v = P.vehicle; v.yaw = Math.PI / 2;
  const c = G.pedSys.create(null, -200 + 25, -6.5); c.ai.state = 'idle'; c.ai.holdT = 99; c.ai.face = 0;
  v.vel.set(22, 0, 0); v.speed = 22;
  let fled = false;
  for (let i = 0; i < 40; i++) { G.debug.sim(1 / 30, ['KeyW']); if (c.ai.state === 'flee') { fled = true; break; } }
  return { fled, st: c.ai.state };
});
check('pedestrian dodges a speeding car', dodge.fled, JSON.stringify(dodge));
console.log('errors:', errs.length ? errs.slice(0, 6) : 'none');
check('no page errors', errs.length === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
