// Aircraft collection tests: every type spawns, flies and lands without errors; heli roof landing; VTOL mode switch; drone remote.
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

// fixed wing: spawned in the air away from the airbase, keep flying
for (const key of ['privatejet', 'airliner', 'vtol', 'fighter']) {
  const r = await ev((key) => {
    const G = window.__game, P = G.player;
    G.debug.prep();
    if (P.aircraft) P.exitJet(true);
    P.char.pos.set(0, 0.2, 0);
    const s = G.debug.spawn(key);
    const a = P.aircraft;
    if (!a) return { err: JSON.stringify(s) };
    const y0 = a.pos.y;
    G.debug.sim(4, ['KeyW']);
    G.debug.sim(2, ['KeyW', 'KeyD']);
    return { y0, y: a.pos.y, alive: a.alive, sp: a.speed, name: a.t.name, bad: [a.pos.x, a.pos.y, a.pos.z, a.pitch, a.roll].some((n) => !isFinite(n)), grounded: a.grounded, hover: a.hover };
  }, key);
  if (r.err) { ok(false, key + ' spawn ' + r.err); continue; }
  ok(r.alive && !r.bad && r.y > 60 && r.sp > 20, `${key} (${r.name}) flies: ${(r.sp * 3.6).toFixed(0)} km/h at ${r.y.toFixed(0)} m`);
}
// planes take off from the runway near the airbase
const rw = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.aircraft) P.exitJet(true);
  G.debug.prep();
  P.char.pos.set(-437, 0.2, 330);
  G.debug.spawn('privatejet'); const a = P.aircraft;
  const g0 = a.grounded;
  const out = [];
  for (let i = 0; i < 12 && a.grounded; i++) { G.debug.sim(1, ['KeyW']); out.push(a.speed.toFixed(0)); }
  G.debug.sim(3, ['KeyW']);
  return { g0, air: !a.grounded, alt: a.agl(), alive: a.alive, log: out.join(',') };
});
ok(rw.g0 && rw.air && rw.alive && rw.alt > 5, `private jet takes off from the runway (alt ${rw.alt.toFixed(0)} m; ${rw.log})`);

// helicopters: lift off, fly, land
for (const key of ['heli', 'attackheli', 'saucer']) {
  const r = await ev((key) => {
    const G = window.__game, P = G.player;
    if (P.aircraft) P.exitJet(true);
    G.debug.prep();
    P.char.pos.set(-40, 0.2, 80); P.char.yaw = 0; G.cam.yaw = 0;
    G.debug.spawn(key); const a = P.aircraft;
    const g0 = a.grounded;
    G.debug.sim(3, ['Space']);
    const up = a.agl();
    G.debug.sim(3, ['KeyW', 'Space']);
    const sp = a.speed, alive1 = a.alive;
    G.debug.sim(2, ['KeyA']);
    const yaw = a.yaw;
    let t = 0; while (!a.grounded && t < 25) { G.debug.sim(1, ['KeyC']); t++; }
    return { g0, up, sp, alive: a.alive && alive1, landed: a.grounded, t, bad: [a.pos.x, a.pos.y, a.pos.z].some((n) => !isFinite(n)), yaw };
  }, key);
  ok(r.alive && !r.bad && r.up > 8, `${key}: lifts off (${r.up.toFixed(1)} m in 3 s)`);
  ok(r.sp > 10, `${key}: flies forward (${(r.sp * 3.6).toFixed(0)} km/h)`);
  ok(r.landed, `${key}: lands with C (${r.t} s)`);
}
// attack heli weapons
const atk = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.aircraft) P.exitJet(true);
  P.char.pos.set(-40, 0.2, 80); G.debug.spawn('attackheli'); const a = P.aircraft;
  G.debug.sim(2, ['Space']);
  const r0 = a.rockets;
  G.input.mb[2] = true; G.debug.sim(0.1); G.input.mb[2] = false;
  G.input.mb[0] = true; G.debug.sim(0.3); G.input.mb[0] = false;
  return { fired: a.rockets < r0, txt: a.weaponText().join(' | ') };
});
ok(atk.fired, `attack helicopter fires rockets (${atk.txt})`);
// heli lands on a roof
const roof = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.aircraft) P.exitJet(true);
  const b = G.city.grid.items.find((b) => b.kind === 'building' && b.maxY > 20 && b.maxX - b.minX > 16 && b.maxZ - b.minZ > 16);
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  P.char.pos.set(cx, b.maxY + 20, cz);
  const s = G.debug.spawn('heli'); const a = P.aircraft;
  a.pos.set(cx, b.maxY + 15, cz); a.grounded = false; a.rotor = 1; a.vel.set(0, 0, 0);
  let t = 0; while (!a.grounded && t < 20) { G.debug.sim(1, ['KeyC']); t++; }
  G.debug.sim(1);
  return { landed: a.grounded, y: a.pos.y, roof: b.maxY, alive: a.alive };
});
ok(roof.landed && roof.alive && Math.abs(roof.y - roof.roof - 1.62) < 0.3, `helicopter lands on a rooftop (y ${roof.y.toFixed(1)}, roof ${roof.roof.toFixed(1)})`);
// VTOL: hover -> jet -> hover
const vt = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.aircraft) P.exitJet(true);
  P.char.pos.set(-40, 0.2, 80); P.char.yaw = 0; G.cam.yaw = 0;
  G.debug.spawn('vtol'); const a = P.aircraft;
  a.pos.set(-40, 120, 80); a.hover = true; a.grounded = false; a.hvel.set(0, 0, 0);
  G.debug.sim(1, ['KeyW']);
  const h1 = a.hover;
  G.debug.press('KeyG'); const jet = !a.hover;
  G.debug.sim(3, ['KeyW']);
  const sp = a.speed, alive = a.alive;
  G.debug.press('KeyG'); const h2 = a.hover;
  G.debug.sim(3);
  return { h1, jet, sp, alive: alive && a.alive, h2, y: a.pos.y };
});
ok(vt.h1 && vt.jet && vt.h2 && vt.alive, `VTOL switches hover ↔ jet with G (jet speed ${(vt.sp * 3.6).toFixed(0)} km/h)`);
// drone: player stays on the ground
const dr = await ev(() => {
  const G = window.__game, P = G.player;
  if (P.aircraft) P.exitJet(true);
  P.char.pos.set(-40, 0.2, 80); G.debug.sim(0.5);
  const cy = P.char.pos.y;
  G.debug.spawn('drone'); const a = P.aircraft;
  G.debug.sim(3, ['Space', 'KeyW']);
  const charStill = Math.hypot(P.char.pos.x + 40, P.char.pos.z - 80) < 1 && Math.abs(P.char.pos.y - cy) < 0.5;
  const far = Math.hypot(a.pos.x - P.char.pos.x, a.pos.z - P.char.pos.z);
  G.debug.press('KeyF');
  return { charStill, far, back: !P.aircraft, vis: P.char.mesh.visible };
});
ok(dr.charStill && dr.far > 20, `drone flies away (${dr.far.toFixed(0)} m) while the player stays put`);
ok(dr.back && dr.vis, 'F returns control from the drone');
console.log('errors:', errs.length ? errs.slice(0, 5) : 'none');
ok(errs.length === 0, 'no page errors');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
