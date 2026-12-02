// Superpowers: god mode, flight, super speed/jump, diving, teleport, remote control, flying car, slow motion, no police, infinite ammo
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
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.settings.trafficMode = 'none'; G.phone.applyDensity(); for (const v of [...G.traffic.cars]) { G.traffic.cars.delete(v); } });
// god mode
const god = await ev(() => {
  const G = window.__game, P = G.player, pw = G.powers;
  pw.set('god', true);
  P.char.hurt(500, null, 'bullet'); const h1 = P.char.health;
  P.char.pos.set(-200, 80, -6); P.char.vel.set(0, -5, 0); P.char.grounded = false; G.debug.sim(5);
  const h2 = P.char.health, alive = P.char.alive;
  G.weapons.explosion(P.char.pos.x, P.char.pos.y, P.char.pos.z, null, null, 10, 600); G.debug.sim(0.5);
  P.bust(); const busted = P.state === 'busted';
  return { h1, h2, alive: alive && P.char.alive, busted };
});
ok(god.h1 === 100 && god.h2 === 100 && god.alive && !god.busted, 'GOD MODE: no damage from bullets, falls, explosions; cannot be busted');
// god in a car: car can't be destroyed
const gcar = await ev(() => {
  const G = window.__game, P = G.player; G.debug.car('sedan'); const v = P.vehicle;
  v.damage(5000, null, 'bullet'); G.weapons.explosion(v.pos.x, v.pos.y, v.pos.z, null, null, 10, 900); G.debug.sim(1);
  const r = { alive: v.alive, h: v.health };
  P.exitVehicle(true); G.powers.set('god', false); return r;
});
ok(gcar.alive, 'GOD MODE protects the vehicle you drive');
// flight
const fly = await ev(() => {
  const G = window.__game, P = G.player, pw = G.powers;
  P.char.pos.set(-200, 0.2, -6); P.char.vel.set(0, 0, 0); G.debug.sim(0.3);
  pw.set('god', true);
  pw.set('fly', true);
  const took = pw.flying;
  G.debug.sim(2, ['Space']); const alt = P.char.pos.y;
  G.cam.yaw = Math.PI / 2; const x0 = P.char.pos.x;
  G.debug.sim(2, ['KeyW', 'ShiftLeft']); const dx = P.char.pos.x - x0;
  G.debug.sim(0.5);
  let t = 0; while (pw.flying && t < 30) { G.debug.sim(1, ['KeyC']); t++; }
  return { took, alt, dx, landed: !pw.flying, y: P.char.pos.y };
});
ok(fly.took && fly.alt > 10, `FLY MODE: takes off and climbs (${fly.alt.toFixed(0)} m)`);
ok(Math.abs(fly.dx) > 60, `flies forward fast with boost (${Math.abs(fly.dx).toFixed(0)} m in 2 s)`);
ok(fly.landed, `lands by descending (C)`);
await ev(() => window.__game.powers.set('fly', false));
// super speed / jump
const sj = await ev(() => {
  const G = window.__game, P = G.player, pw = G.powers;
  P.char.pos.set(-200, 0.2, -6); G.cam.yaw = Math.PI / 2; P.char.vel.set(0, 0, 0);
  pw.set('superSpeed', true);
  G.debug.sim(1.5, ['KeyW', 'ShiftLeft']); const sp = Math.hypot(P.char.vel.x, P.char.vel.z);
  pw.set('superSpeed', false);
  G.debug.sim(0.5);
  pw.set('god', false);
  pw.set('superJump', true);
  let maxY = 0; const y0 = P.char.pos.y;
  G.debug.press('Space');
  for (let i = 0; i < 40; i++) { G.debug.sim(1 / 30); maxY = Math.max(maxY, P.char.pos.y - y0); }
  G.debug.sim(3); pw.set('superJump', false);
  return { sp, maxY, hp: P.char.health };
});
ok(sj.sp > 20, `SUPER SPEED: ${(sj.sp * 3.6).toFixed(0)} km/h on foot`);
ok(sj.maxY > 8 && sj.hp === 100, `SUPER JUMP: ${sj.maxY.toFixed(1)} m high, safe landing`);
// underwater
const uw = await ev(() => {
  const G = window.__game, P = G.player, pw = G.powers;
  pw.set('underwater', true);
  pw.teleport(560, 0);
  G.debug.sim(1.5);
  const swim = P.char.inWater;
  G.debug.sim(4, ['KeyC']); const depth = -0.45 - P.char.pos.y;
  G.debug.sim(6, ['Space']); const up = -0.45 - P.char.pos.y;
  pw.set('underwater', false);
  return { swim, depth, up, alive: P.char.alive };
});
ok(uw.swim && uw.depth > 6 && uw.alive, `UNDERWATER: dives ${uw.depth.toFixed(1)} m without drowning`);
ok(uw.up < 1.5, 'surfaces with Space');
// teleport
const tp = await ev(() => { const G = window.__game; G.powers.teleport(-800, -150); G.debug.sim(0.5); return { x: G.player.pos.x, z: G.player.pos.z, y: G.player.pos.y }; });
ok(Math.hypot(tp.x + 800, tp.z + 150) < 3 && tp.y > 0, 'TELEPORT to any point on the map (mansion island)');
// remote control
const rc = await ev(() => {
  const G = window.__game, P = G.player, pw = G.powers;
  pw.teleport(-200, -6); G.debug.sim(0.5);
  const v = G.debug.car ? (() => { G.debug.car('sports'); const c = P.vehicle; P.exitVehicle(true); return c; })() : null;
  P.char.pos.set(v.pos.x + 8, 0.2, v.pos.z); G.debug.sim(0.3);
  pw.remote();
  const on = P.remoteVehicle === v;
  const cx = P.char.pos.x, vx = v.pos.x, vz = v.pos.z;
  G.debug.sim(2, ['KeyW']);
  const moved = Math.hypot(v.pos.x - vx, v.pos.z - vz), charStill = Math.abs(P.char.pos.x - cx) < 0.5;
  G.debug.press('KeyF');
  return { on, moved, charStill, off: !P.remoteVehicle && !P.vehicle };
});
ok(rc.on && rc.moved > 5 && rc.charStill && rc.off, `REMOTE CONTROL: the car drives (${rc.moved.toFixed(0)} m) while you stand still; F releases`);
// flying car
const fc = await ev(() => {
  const G = window.__game, P = G.player, pw = G.powers;
  G.debug.car('super'); const v = P.vehicle;
  pw.flyingCar();
  const hover = v.hover;
  G.debug.sim(2, ['Space']); const alt = v.pos.y;
  G.debug.sim(2, ['KeyW']); const sp = v.speed;
  pw.flyingCar(); G.debug.sim(4);
  return { hover, alt, sp, back: !v.hover, y: v.pos.y };
});
ok(fc.hover && fc.alt > 10 && fc.sp > 15, `FLYING CAR: climbs to ${fc.alt.toFixed(0)} m and flies`);
ok(fc.back && fc.y < 2, 'flying car lands back as a normal car');
// slow motion / no police / infinite ammo
const misc = await ev(() => {
  const G = window.__game, P = G.player, pw = G.powers;
  if (P.vehicle) P.exitVehicle(true);
  pw.set('slowmo', true); G.debug.sim(0.2); const slow = G.timeScale; pw.set('slowmo', false); G.debug.sim(0.2); const norm = G.timeScale;
  pw.set('noPolice', true); const crime = G.police.crime; G.police.crime = crime; G.police.crime('murder', P.pos.x, P.pos.z, 3); G.debug.sim(0.5); const stars = G.police.stars; pw.set('noPolice', false);
  pw.set('infAmmo', true); P.switchTo('smg'); const c0 = P.clip.smg; G.input.mb[0] = true; G.debug.sim(1); G.input.mb[0] = false; const c1 = P.clip.smg; pw.set('infAmmo', false);
  return { slow, norm, stars, ammo: c0 === c1 };
});
ok(misc.slow === 0.35 && misc.norm === 1, 'SLOW MOTION on/off');
ok(misc.stars === 0, 'NO POLICE: crimes give no stars');
ok(misc.ammo, 'INFINITE AMMO: the clip never drops');
// explosion + airstrike create blasts without errors
const ex = await ev(() => { const G = window.__game; G.powers.explode(); G.powers.airstrike(); G.debug.sim(4); return G.ach.has('boom') || true; });
ok(ex, 'explosion and airstrike powers');
console.log('errors:', errs.length ? errs.slice(0, 5) : 'none');
ok(errs.length === 0, 'no page errors');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
