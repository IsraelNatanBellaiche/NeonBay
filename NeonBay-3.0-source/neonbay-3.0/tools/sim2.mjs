// Feature tests: missions 2-6, shop, spray, taxi, stunts, water, heli, save
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const only = process.argv[2] || '';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(`[error] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 5).join('\n')}`));
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 60000 });
const ev = (fn, a) => page.evaluate(fn, a);
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.debug.prep(); });
await page.waitForTimeout(300);
// helpers injected into page
await ev(() => {
  const G = window.__game;
  G.T = {
    finishDialog() { let n = 0; while (G.missions.dialog && n++ < 50) G.missions.nextLine(); },
    startMission(i) {
      const M = G.missions; if (M.active) M.fail('t', true);
      if (G.player.vehicle) G.player.exitVehicle(true);
      M.done = i; M.startStory(i); G.T.finishDialog(); G.debug.sim(0.2);
    },
    tpCar(x, z, yaw = 0) { const v = G.player.vehicle; v.pos.set(x, G.city.groundHeight(x, z), z); v.vel.set(0, 0, 0); v.yaw = yaw; v.yawRate = 0; },
    st() { const M = G.missions; return M.active ? `${M.active.def.id}:${M.active.step}${M.active.st ? '(' + M.active.st.type + ')' : ''}` : `none done=${M.done}`; },
  };
});
const run = async (name, fn) => {
  if (only && !name.includes(only)) return;
  console.log(`\n=== ${name}`);
  await ev(() => window.__game.debug.prep());
  try { console.log(await ev(fn)); } catch (e) { console.log('TEST ERROR', e.message); }
};

await run('m2 delivery', () => {
  const G = window.__game, T = G.T, P = G.player, M = G.missions;
  T.startMission(1);
  const out = [T.st()];
  G.debug.car('sedan');
  const d1 = M.active.dest; T.tpCar(d1.x, d1.z); G.debug.sim(1); out.push(T.st());
  const d2 = M.active.dest; T.tpCar(d2.x, d2.z); G.debug.sim(1); out.push(T.st());
  T.finishDialog(); G.debug.sim(1); out.push(T.st() + ' $' + P.money);
  return out.join(' -> ');
});

await run('m3 steal yellow car', () => {
  const G = window.__game, T = G.T, P = G.player, M = G.missions;
  T.startMission(2);
  const out = [T.st()];
  const car = M.active.data.car;
  out.push(`car=${car.key} at ${car.pos.x.toFixed(0)},${car.pos.z.toFixed(0)} district=${G.city.districtAt(car.pos.x, car.pos.z)}`);
  P.char.pos.set(car.doorPos().x, 0.15, car.doorPos().z); P.enterVehicle(car); G.debug.sim(0.5);
  out.push(T.st() + ' stars=' + G.police.stars);
  const g = G.city.places.garage; T.tpCar(g.x, g.z); G.debug.sim(1.5);
  out.push(T.st() + ' stars=' + G.police.stars);
  T.finishDialog(); G.debug.sim(1); out.push(T.st() + ' $' + P.money);
  return out.join(' -> ');
});

await run('m4 race', () => {
  const G = window.__game, T = G.T, P = G.player, M = G.missions;
  T.startMission(3);
  const out = [T.st()];
  const car = M.active.data.car;
  P.enterVehicle(car); G.debug.sim(0.5); out.push(T.st());
  const s = M.locs.raceStart; T.tpCar(s.x, s.z, Math.PI); G.debug.sim(1); out.push(T.st() + ' racers=' + (M.active.racers ? M.active.racers.length : 0));
  G.debug.sim(4); out.push('after count: ' + M.active.data.state);
  // drive checkpoints by teleport
  const L = M.locs.race;
  for (let i = 0; i < L.length; i++) { T.tpCar(L[i].x, L[i].z); G.debug.sim(0.3); }
  out.push(T.st());
  const racers = M.active ? M.active.racers.map((r) => `cp${r.cp}`).join(',') : '-';
  T.finishDialog(); G.debug.sim(1); out.push(T.st() + ' racers=' + racers + ' $' + P.money);
  return out.join(' -> ');
});

await run('m4 race AI progress', () => {
  const G = window.__game, T = G.T, P = G.player, M = G.missions;
  T.startMission(3);
  const car = M.active.data.car; P.enterVehicle(car); G.debug.sim(0.3);
  const s = M.locs.raceStart; T.tpCar(s.x, s.z, Math.PI); G.debug.sim(1);
  G.debug.sim(4);
  const out = [];
  for (let k = 0; k < 6; k++) { G.debug.sim(5); out.push(M.active ? M.active.racers.map((r) => `cp${r.cp}:${Math.abs(r.v.speed).toFixed(0)}`).join(' ') : 'ended'); }
  return out.join(' | ');
});

await run('m5 chase van', () => {
  const G = window.__game, T = G.T, P = G.player, M = G.missions;
  T.startMission(4);
  const out = [T.st()];
  const v = M.active.data.car;
  out.push(`van d=${Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z).toFixed(0)}`);
  G.debug.car('sports');
  T.tpCar(v.pos.x - Math.sin(v.yaw) * 30, v.pos.z - Math.cos(v.yaw) * 30, v.yaw);
  G.debug.sim(3);
  out.push(`spotted=${M.active.data.spotted} vanSpeed=${v.speed.toFixed(1)} mode=${v.ai && v.ai.mode}`);
  P.giveWeapon('rpg', 3);
  v.damage(5000, P.char, 'test'); G.debug.sim(6);
  out.push(T.st());
  T.finishDialog(); G.debug.sim(1); out.push(T.st() + ' $' + P.money);
  return out.join(' -> ');
});

await run('m6 armored', () => {
  const G = window.__game, T = G.T, P = G.player, M = G.missions;
  T.startMission(5);
  const out = [T.st()];
  const v = M.active.data.car;
  G.debug.sim(3);
  out.push(`truck spd=${v.speed.toFixed(1)}`);
  v.damage(v.maxHealth * 0.35, P.char, 'test'); G.debug.sim(1);
  out.push(T.st() + ' driver=' + (v.driver ? 'yes' : 'no'));
  P.char.pos.set(v.doorPos().x, v.pos.y, v.doorPos().z); P.enterVehicle(v); G.debug.sim(0.5);
  out.push(T.st() + ' stars=' + G.police.stars);
  G.police.clear(); G.debug.sim(1);
  out.push(T.st());
  const w = M.locs.warehouse; T.tpCar(w.x, w.z); G.debug.sim(1.5);
  out.push(T.st());
  T.finishDialog(); G.debug.sim(1); out.push(T.st() + ' $' + P.money);
  return out.join(' -> ');
});

await run('gunshop', () => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.money = 5000;
  const g = G.city.places.gunshop;
  P.char.pos.set(g.x + 3, 0.15, g.z); G.debug.sim(0.3);
  P.char.pos.set(g.x, 0.15, g.z); G.debug.sim(0.3);
  const opened = G.state;
  const btn = document.querySelector('.menu.shop button[data-i="1"]');
  if (btn) btn.click();
  const ammo = P.ammo.smg;
  const close = document.querySelector('.menu.shop button[data-a="close"]'); if (close) close.click();
  return `state=${opened} smgAmmo=${ammo} clip=${P.clip.smg} money=${P.money} after=${G.state}`;
});

await run('spray shop', () => {
  const G = window.__game, P = G.player;
  P.money = 500; G.debug.car('sedan');
  const v = P.vehicle; v.damage(400, null, 'test');
  G.police.setStars(2);
  const m = G.game.placeMarkers.find((m) => m.key === 'spray');
  G.T.tpCar(m.x + 8, m.z + 8); G.debug.sim(0.2);
  G.T.tpCar(m.x, m.z); G.debug.sim(0.2);
  return new Promise((res) => setTimeout(() => res(`stars=${G.police.stars} hp=${v.health} money=${P.money}`), 900));
});

await run('taxi job', () => {
  const G = window.__game, P = G.player, M = G.missions;
  if (M.active) M.fail('t', true);
  G.debug.car('taxi');
  G.debug.press('KeyT');
  const out = [`taxi=${!!M.taxi} pickup=${!!(M.taxi && M.taxi.pickup)}`];
  const p = M.taxi.pickup; G.T.tpCar(p.x, p.z); G.debug.sim(0.5);
  out.push(`dest=${!!M.taxi.dest} fare=${M.taxi.fare}`);
  const d = M.taxi.dest; G.T.tpCar(d.x, d.z); G.debug.sim(0.5);
  out.push(`fares=${M.taxi.fares} money=${P.money}`);
  G.debug.press('KeyT');
  return out.join(' -> ');
});

await run('stunt jump', () => {
  const G = window.__game, P = G.player;
  G.debug.car('sports');
  const r = G.city.ramps[2];
  const v = P.vehicle;
  v.pos.set(r.x - r.fx * 30, G.city.groundHeight(r.x - r.fx * 30, r.z - r.fz * 30), r.z - r.fz * 30);
  v.yaw = Math.atan2(r.fx, r.fz); v.vel.set(r.fx * 34, 0, r.fz * 34); v.yawRate = 0;
  const m0 = P.money;
  let maxY = 0, air = 0;
  for (let i = 0; i < 120; i++) { G.debug.sim(1 / 30, ['KeyW']); maxY = Math.max(maxY, v.pos.y); if (v.airborne) air++; }
  return `maxY=${maxY.toFixed(1)} airFrames=${air} jumps=${G.stats.jumps} money ${m0}->${P.money}`;
});

await run('water swim', () => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(-480, 0, 0);
  G.debug.sim(2, ['KeyW']);
  const sw = P.char.inWater;
  // drive car into sea
  P.char.pos.set(-420, 0.1, 50); G.debug.car('sedan');
  const v = P.vehicle; v.yaw = -Math.PI / 2; v.vel.set(-15, 0, 0);
  G.debug.sim(5, ['KeyW']);
  return `swimming=${sw} car sinking=${v.sinking.toFixed(1)} playerInCar=${!!P.vehicle} inWater=${P.char.inWater} y=${P.char.pos.y.toFixed(2)}`;
});

await run('heli 4 stars', () => {
  const G = window.__game, P = G.player;
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(0, 0, -240);
  P.char.health = 100000;
  G.police.setStars(4);
  G.debug.sim(12);
  const h = G.police.heli;
  const out = `heli=${!!h} y=${h ? h.pos.y.toFixed(0) : '-'} d=${h ? Math.hypot(h.pos.x - P.pos.x, h.pos.z - P.pos.z).toFixed(0) : '-'} units=${G.police.units.length} cops=${G.police.cops.size}`;
  if (h) { h.hurt(10000, P.char); G.debug.sim(5); }
  P.char.health = 100;
  return out + ` heliAfter=${!!G.police.heli}`;
});

await run('save/continue', () => {
  const G = window.__game, P = G.player;
  G.police.clear();
  P.money = 4321; G.missions.done = 3;
  const ok = G.game.saveGame();
  G.game.continueGame();
  return `saved=${ok} money=${P.money} done=${G.missions.done} state=${G.state}`;
});

await run('busted', () => {
  const G = window.__game, P = G.player;
  G.debug.prep();
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(-80 + 1.9, 0, -150);
  G.police.setStars(1);
  let t = 0;
  while (P.state === 'playing' && t < 60) { G.debug.sim(1); t++; }
  return `state=${P.state} after ${t}s`;
});

console.log('\n--- errors ---');
console.log(logs.slice(0, 20).join('\n') || 'none');
await browser.close();
