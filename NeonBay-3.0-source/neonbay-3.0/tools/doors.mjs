// NEON BAY 3.0 — car doors: walking up and pressing F opens the driver's door while the hero gets in, it shuts
// behind him; getting out opens it again; a dragged-out driver leaves it swinging. Screenshots /tmp/doors_*.png
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {}; G.gameMinutes = 13 * 60; G.debug.teleport(-120, -165); G.debug.sim(1); G.player.switchTo('fists'); });
const cam = (side) => page.evaluate((side) => {
  const G = window.__game, v = G.player.vehicle || G.__doorCar; const T = G.camera.position.constructor; const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
  const lx = side * 4.2, lz = 3.2; G.cam.override = { pos: new T(v.pos.x + lx * c + lz * s, v.pos.y + 1.9, v.pos.z - lx * s + lz * c), look: new T(v.pos.x + side * 0.6 * c, v.pos.y + 0.9, v.pos.z - side * 0.6 * s), fov: 50 };
}, side);
// park a sedan next to the hero, walk up to the driver's door, press F
const r1 = await page.evaluate(() => {
  const G = window.__game, P = G.player, c = P.char;
  const yaw = 0.3; const x = c.pos.x + 4, z = c.pos.z;
  G.debug.car('sedan'); const v = P.vehicle; P.exitVehicle(true); G.debug.sim(1.2);
  G.__doorCar = v; v.doorHoldT = 0; G.debug.sim(1.5);
  const d = v.doorPos(1); c.pos.set(d.x, v.pos.y, d.z); c.yaw = v.yaw - Math.PI / 2; G.debug.sim(0.3);
  const closed = !v.doors;
  G.debug.press('KeyF'); G.debug.sim(0.25);
  const opening = v.doors && v.doors[1] ? +v.doors[1].a.toFixed(2) : 0;
  return { closed, opening, inCar: P.vehicle === v, ang: v.doors && v.doors[1] ? +v.doors[1].g.rotation.y.toFixed(2) : 0 };
});
await cam(1); await page.waitForTimeout(700); await page.screenshot({ path: '/tmp/doors_1_getting_in.png' });
const r2 = await page.evaluate(() => { const G = window.__game, v = G.__doorCar; G.debug.sim(2.0); return { shut: !v.doors, inCar: G.player.vehicle === v }; });
console.log('in', JSON.stringify(r1), JSON.stringify(r2));
ok(r1.closed, 'the door is shut before');
ok(r1.inCar && r1.opening > 0.3 && Math.abs(r1.ang) > 0.25, `F: the driver's door swings open as the hero gets in (open ${r1.opening}, ${r1.ang} rad)`);
ok(r2.shut && r2.inCar, 'and shuts behind him');
// getting out
const r3 = await page.evaluate(() => { const G = window.__game, v = G.__doorCar; G.debug.press('KeyF'); G.debug.sim(0.3); return { out: !G.player.vehicle, open: v.doors && v.doors[1] ? +v.doors[1].a.toFixed(2) : 0 }; });
await cam(1); await page.waitForTimeout(700); await page.screenshot({ path: '/tmp/doors_2_getting_out.png' });
const r4 = await page.evaluate(() => { const G = window.__game, v = G.__doorCar; G.debug.sim(1.6); return { shut: !v.doors }; });
console.log('out', JSON.stringify(r3), JSON.stringify(r4));
ok(r3.out && r3.open > 0.3, `F: getting out opens the door (${r3.open})`);
ok(r4.shut, 'it shuts again');
// stealing a car: the driver is dragged out through the open door
const r5 = await page.evaluate(() => {
  const G = window.__game, c = G.player.char, cars = ['sedan', 'taxi', 'suv', 'van', 'pickup', 'sports', 'muscle', 'luxury', 'jeep', 'limo'];
  let v = null;
  for (let k = 0; k < 12 && !v; k++) { v = G.vehicles.filter((x) => x.driver && x.alive && cars.includes(x.key)).sort((p, q) => p.pos.distanceTo(c.pos) - q.pos.distanceTo(c.pos))[0]; if (!v) G.debug.sim(2); }
  if (!v) return { skip: true };
  c.pos.set(v.pos.x + 8, v.pos.y, v.pos.z); G.debug.sim(1 / 30); // walk up to it (far cars are despawned by the traffic)
  const p = v.ejectDriver(false); G.debug.sim(0.25); const a = v.doors && v.doors[1] ? v.doors[1].a : 0; G.debug.sim(1.6);
  return { a: +a.toFixed(2), shut: !v.doors, ped: !!p, key: v.key, d: Math.round(v.pos.distanceTo(c.pos)), sleeping: v.sleeping };
});
console.log('eject', JSON.stringify(r5));
ok(!r5.skip && r5.a > 0.3 && r5.shut, `a driver pulled out: his door opens and closes (${r5.a}, ${r5.key})`);
// no leaks: open and close 50 times
const r6 = await page.evaluate(() => {
  const G = window.__game, v = G.__doorCar, C = G.counters;
  const m0 = C.doorsMade || 0, f0 = C.doorsFreed || 0;
  for (let i = 0; i < 50; i++) { v.openDoorBriefly(i % 2 ? 1 : -1, 0.5); G.debug.sim(1.2); }
  return { made: (C.doorsMade || 0) - m0, freed: (C.doorsFreed || 0) - f0, doors: !!v.doors, kids: v.mesh.children.length };
});
console.log('cycle', JSON.stringify(r6));
ok(!r6.doors && r6.kids === 0 && r6.made >= 50 && r6.made === r6.freed, `50 open/close cycles: every door made is freed (${r6.made} made, ${r6.freed} freed, ${r6.kids} left on the car)`);
console.log('errors', errs.slice(0, 4));
ok(errs.length === 0, 'no page errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
