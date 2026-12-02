// Police upgrades: roadblocks at 3+ stars, SWAT at 5 stars, police boats at sea, wanted control from the phone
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
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.powers.set('god', true); });
// roadblock ahead of a fast car
const rb = await ev(() => {
  const G = window.__game, P = G.player;
  P.char.pos.set(-300, 0.15, -6); P.char.yaw = Math.PI / 2;
  G.debug.car('super'); const v = P.vehicle; v.yaw = Math.PI / 2; v.pos.set(-380, 0, -6);
  G.powers.setWanted(3); G.police.blockCd = 0;
  let blocks = 0;
  for (let i = 0; i < 12 && !blocks; i++) { v.vel.set(30, 0, 0); v.speed = 30; G.debug.sim(0.5, ['KeyW']); blocks = G.vehicles.filter((c) => c.roadblock).length; }
  return { blocks, stars: G.police.stars };
});
ok(rb.blocks >= 1, `roadblock of ${rb.blocks} cruisers set up ahead at ${rb.stars} stars`);
// SWAT at five stars
const sw = await ev(() => {
  const G = window.__game, P = G.player;
  G.powers.setWanted(5);
  let swat = 0;
  for (let i = 0; i < 30 && !swat; i++) { G.police.dispatchT = 0; G.debug.sim(0.6); swat = G.police.units.filter((u) => u.v.swat).length; }
  return { swat, units: G.police.units.length };
});
ok(sw.swat >= 1, `SWAT armoured trucks join at 5 stars (${sw.swat} of ${sw.units} units)`);
// police boats when the suspect is at sea
const pb = await ev(() => {
  const G = window.__game, P = G.player;
  G.powers.setWanted(0); G.debug.sim(0.5);
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(470, 0.2, 100);
  G.debug.spawn('speedboat');
  G.powers.setWanted(3);
  let n = 0;
  for (let i = 0; i < 20 && !n; i++) { G.debug.sim(0.5); n = (G.police.boats || []).length; }
  const b = (G.police.boats || [])[0];
  const d0 = b ? Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z) : 0;
  G.debug.sim(5);
  const d1 = b ? Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z) : 0;
  G.powers.setWanted(0); G.debug.sim(1);
  return { n, d0, d1, siren: b && b.siren, released: b && !b.driver };
});
ok(pb.n >= 1, 'police boats launch when you flee by sea');
ok(pb.d1 < pb.d0, `police boat closes in (${pb.d0.toFixed(0)} → ${pb.d1.toFixed(0)} m)`);
ok(pb.released, 'boats stand down when the wanted level clears');
console.log('errors:', errs.length ? errs.slice(0, 5) : 'none');
ok(errs.length === 0, 'no page errors');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
