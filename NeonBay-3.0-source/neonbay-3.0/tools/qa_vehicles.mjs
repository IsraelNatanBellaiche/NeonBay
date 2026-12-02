// End-to-end QA of every vehicle in the phone catalog, the way a player does it:
// open the phone (I) → vehicles → "הזמן" → seated? model visible? sane position? camera on it?
// drive / sail / fly (accelerate, brake, steer, climb, land) → lights at night → exit (F) → re-enter (F).
// usage: node tools/qa_vehicles.mjs [filterRegex]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
// (the test drives long synchronous simulation bursts; a GC between steps keeps the software-rendered browser
// within this machine's memory - it does not change anything that is checked)
const ev = async (fn, a) => { const r = await page.evaluate(fn, a); await page.evaluate(() => { if (window.gc) window.gc(); }).catch(() => {}); return r; };
const waitFor = (fn, ms = 20000, arg) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
let fails = 0, passes = 0;
const bad = [];
const ok = (cond, msg) => { if (cond) passes++; else { fails++; bad.push(msg); } console.log((cond ? 'PASS ' : 'FAIL ') + msg); };
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {}; G.gameMinutes = 12 * 60; });
// a clean test track: no traffic or parked cars (they are tested elsewhere), so a failure here is the vehicle's own
const clearRoad = () => ev(() => {
  const G = window.__game, T = G.traffic, P = G.player;
  T.target = 0; T.parkRadius = -1;
  for (const v of T.parked.values()) v.removeMe = true;
  T.parked.clear();
  for (const v of [...T.cars]) v.removeMe = true;
  // the player's own rides stay where they were left (by design), so the ones from earlier steps are cleared off the track
  for (const v of G.vehicles) if (v !== P.vehicle && !v.policeUnit) v.removeMe = true;
  const A = G.city.places.airbase;
  for (const j of [...G.air.jets]) {
    if (j === P.aircraft || (A && A.stands.some((s) => Math.hypot(j.pos.x - s.x, j.pos.z - s.z) < 8))) continue;
    j.dispose(); G.air.jets.splice(G.air.jets.indexOf(j), 1);
  }
  G.debug.sim(0.5);
});
await clearRoad();
const keys = await ev(() => window.__game.debugCatalog ? window.__game.debugCatalog() : null) || await ev(() => [...document.querySelectorAll('x')].map(() => 0));
const catalog = await ev(async () => { const m = window.__game.phone; m.open('vehicles'); m.cat = 'all'; m.render(); const ks = [...document.querySelectorAll('.phone [data-a="spawn"]')].map((b) => b.dataset.v); m.close(); return ks; });
void keys;
console.log('catalog:', catalog.length, catalog.join(' '));

for (const key of catalog) {
  if (only && !only.test(key)) continue;
  // start each vehicle from a known street spot, on foot
  const start = await ev((key) => {
    const G = window.__game, P = G.player;
    if (P.aircraft) P.exitJet(true);
    if (P.vehicle) P.exitVehicle(true);
    G.debug.prep();
    const boat = /boat|jetski|yacht|fishing|sail|sub|hover|gunboat/.test(key);
    const at = boat ? [-410, 40] : /^(fighter|vtol|privatejet|airliner)$/.test(key) ? [-437, 330] : [-215, 1.9]; // eastbound lane of a long avenue
    P.char.pos.set(at[0], G.city.groundHeight(at[0], at[1]), at[1]); P.char.yaw = Math.PI / 2; G.cam.snapBehind(); G.cam.yaw = Math.PI / 2;
    G.debug.sim(0.5);
    return { st: G.state };
  }, key);
  await clearRoad();
  // the real UI: I → vehicles tab → all → "הזמן"
  await page.keyboard.press('KeyI');
  const opened = await waitFor(() => window.__game.state === 'phone', 8000);
  if (!opened) { ok(false, `${key}: phone opens with I`); continue; }
  await page.click('.phone .ph-tabs button[data-tab="vehicles"]');
  await page.waitForTimeout(150);
  await ev(() => { const b = document.querySelector('.phone [data-a="cat"][data-v="all"]'); if (b) b.click(); });
  await page.waitForTimeout(150);
  const clicked = await ev((key) => { const b = document.querySelector(`.phone [data-a="spawn"][data-v="${key}"]`); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; }, key);
  if (!clicked) { ok(false, `${key}: spawn button present`); await page.keyboard.press('Escape'); continue; }
  const seated = await waitFor((key) => { const P = window.__game.player; const v = P.vehicle || P.aircraft; return window.__game.state === 'playing' && v && (v.key === key || v.type === key); }, 45000, key);
  const r = await ev((key) => {
    const G = window.__game, P = G.player, v = P.vehicle || P.aircraft;
    if (!v) return { err: 'not seated', note: G.hud && document.querySelector('.hud-notify') ? document.querySelector('.hud-notify').textContent : '' };
    const air = !!P.aircraft, boat = !!(v.t && v.t.boat);
    const inScene = !!v.mesh && !!v.mesh.parent && v.mesh.visible !== false;
    const box = new v.mesh.position.constructor(); const B = new (Object.getPrototypeOf(G.scene.position).constructor)();
    void box; void B;
    const g = G.city.groundHeight(v.pos.x, v.pos.z);
    const sane = isFinite(v.pos.x + v.pos.y + v.pos.z) && Math.abs(v.pos.x) < 1700 && Math.abs(v.pos.z) < 1700;
    const camD = G.camera.position.distanceTo(v.pos);
    // is the spawn point inside a building?
    const inside = G.city.grid.queryCircle(v.pos.x, v.pos.z, 0.3, []).some((b) => b.kind === 'building' && b.maxY > v.pos.y + 1.2 && b.minY < v.pos.y + 0.5);
    const out = { air, boat, inScene, sane, camD: +camD.toFixed(1), inside, y: +v.pos.y.toFixed(2), g: +g.toFixed(2), kind: v.kind || (boat ? 'boat' : 'land') };
    // drive / fly
    const p0 = v.pos.clone();
    if (air) {
      const jet = v.kind !== 'heli' && !v.hover;
      if (jet) {
        // fixed wing: full throttle down the runway until it lifts off (auto-rotation), then climb (↑) and fly on
        let roll = 0; while (v.grounded && v.alive && roll < 24) { G.debug.sim(0.5, ['KeyW']); roll += 0.5; }
        out.roll = roll; G.debug.sim(3, ['KeyW', 'ArrowUp']); G.debug.sim(2, ['KeyW']);
      } else {
        G.debug.sim(3.5, ['Space']); out.climb = +(v.pos.y - p0.y).toFixed(1);
        const p1 = v.pos.clone(); G.debug.sim(2.5, ['KeyW']); out.fwd = +p1.distanceTo(v.pos).toFixed(1);
        const y0 = v.yaw; G.debug.sim(1.2, ['KeyD']); out.turn = +(v.yaw - y0).toFixed(2);
      }
      out.agl = +(v.agl ? v.agl() : v.pos.y - g).toFixed(1);
      out.moved = +p0.distanceTo(v.pos).toFixed(1);
      out.alive = v.alive;
      out.camD2 = +G.camera.position.distanceTo(v.pos).toFixed(1);
      if (!jet) {
        // land with C, step out, step back in
        const hp0 = v.health;
        for (let i = 0; i < 30 && !v.grounded && v.alive; i++) G.debug.sim(0.5, ['KeyC']);
        out.landed = !!v.grounded && v.alive; out.landDmg = Math.round(hp0 - v.health); out.maxHp = v.maxHealth || v.spec.health;
        G.debug.sim(1.5);
        G.debug.press('KeyF'); G.debug.sim(0.5);
        out.exited = !P.aircraft && P.state === 'playing';
        const c = P.char;
        out.remote = !!(v.spec && v.spec.remote);
        // a remote drone: the pilot stood on the street all along; walk over to the landed drone to pick up the controls again
        if (out.remote) { c.pos.set(v.pos.x + 1.2, G.city.groundHeight(v.pos.x + 1.2, v.pos.z), v.pos.z); G.debug.sim(0.3); }
        out.exitD = +Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z).toFixed(1);
        G.debug.sim(0.3);
        G.debug.press('KeyF'); G.debug.sim(1);
        out.reenter = P.aircraft === v;
        if (P.aircraft) { G.debug.press('KeyF'); G.debug.sim(0.4); }
      }
    } else {
      G.debug.sim(3, ['KeyW']);
      out.speed = +(Math.abs(v.speed) * 3.6).toFixed(0);
      out.moved = +p0.distanceTo(v.pos).toFixed(1);
      const s0 = Math.abs(v.speed); G.debug.sim(1.2, ['KeyS', 'Space']); out.brake = +(s0 - Math.abs(v.speed)).toFixed(1);
      // (a bike held at full throttle through a 90° turn reaches the wall of the corner building, 9 m from the lane,
      // at ~55 km/h and throws its rider — correct, but not what this step checks: bikes turn for 0.6 s)
      const y0 = v.yaw; G.debug.sim(v.t.bike ? 0.6 : 1.5, ['KeyW', 'KeyD']); out.turn = +(v.yaw - y0).toFixed(2);
      if (v.t.bike) { G.debug.sim(1.0, ['KeyS']); G.debug.sim(1.5); } else G.debug.sim(2.5, ['Space']); // a rider brakes before the kerb
      out.alive = v.alive; out.stillIn = P.vehicle === v;
      out.camD2 = +G.camera.position.distanceTo(v.pos).toFixed(1);
      // indicators while steering slowly, reverse lights when backing up (cars only)
      if (!v.t.bike && !boat && !v.t.pedal) {
        G.debug.sim(0.5, ['KeyD']); out.signal = v.signal;
        let back = 0; for (let i = 0; i < 12; i++) { G.debug.sim(0.1, ['KeyS']); back = Math.min(back, v.speed); } out.reverse = back < -0.5; out.back = +back.toFixed(1); // (a long vehicle may then back into a kerbside pole: what counts is that it drives backwards)
        G.debug.sim(1.0, ['Space']);
      }
      G.debug.sim(0.5);
      // like a player: bring a boat (it has no brakes, it drifts) almost to a stop before jumping off
      if (boat) for (let i = 0; i < 24 && Math.abs(v.speed) > 1.5; i++) G.debug.sim(0.25, [v.speed > 0 ? 'KeyS' : 'KeyW']);
      G.debug.press('KeyF'); G.debug.sim(0.6);
      out.exited = !P.vehicle;
      const c = P.char;
      out.exitD = +Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z).toFixed(1);
      out.charInside = G.city.grid.queryCircle(c.pos.x, c.pos.z, 0.2, []).some((b) => b.kind === 'building' && b.maxY > c.pos.y + 1);
      G.debug.press('KeyF'); G.debug.sim(2.2);
      out.reenter = P.vehicle === v;
      if (P.vehicle) { G.debug.press('KeyF'); G.debug.sim(0.4); }
    }
    return out;
  }, key);
  if (r.err) { ok(false, `${key}: seated after "הזמן" (${r.err} ${r.note || ''})`); continue; }
  const tag = `${key} [${r.kind}]`;
  ok(seated, `${tag}: "הזמן" seats the player`);
  ok(r.inScene && r.sane && !r.inside, `${tag}: model in the scene at a sane spot (y ${r.y}, ground ${r.g}${r.inside ? ', INSIDE A BUILDING' : ''})`);
  ok(r.camD > 1.5 && r.camD < 60, `${tag}: camera follows (${r.camD} m)`);
  if (r.air) {
    if (r.climb !== undefined) {
      ok(r.climb > 4, `${tag}: takes off / climbs (${r.climb} m)`);
      ok(r.fwd > 8, `${tag}: flies forward (${r.fwd} m)`);
      ok(Math.abs(r.turn) > 0.3, `${tag}: turns (${r.turn} rad)`);
      ok(r.landed && r.landDmg < r.maxHp * 0.05, `${tag}: holding C lands it softly (damage ${r.landDmg} of ${r.maxHp})`);
      ok(r.exited && r.exitD < 12, r.remote ? `${tag}: F hands back control (pilot ${r.exitD} m from the drone after walking over)` : `${tag}: F gets out (${r.exitD} m from it)`);
      ok(r.reenter, `${tag}: F gets back in`);
    } else ok(r.alive && r.agl > 8 && r.moved > 100, `${tag}: takes off and flies (runway roll ${r.roll} s, agl ${r.agl} m, moved ${r.moved} m)`);
    ok(r.camD2 < 80, `${tag}: camera stays with it in flight (${r.camD2} m)`);
  } else {
    ok(r.moved > 6 && r.speed > 10, `${tag}: accelerates (${r.speed} km/h, ${r.moved} m)`);
    ok(r.brake > 1, `${tag}: brakes (−${r.brake} m/s)`);
    ok(Math.abs(r.turn) > 0.15, `${tag}: steers (${r.turn} rad)`);
    ok(r.alive && r.stillIn, `${tag}: still alive and seated after the drive`);
    if (r.signal !== undefined) { ok(r.signal !== 0, `${tag}: indicator on when turning slowly (${r.signal})`); ok(r.reverse, `${tag}: reverses (${r.back} m/s)`); }
    ok(r.exited && r.exitD < 6 && !r.charInside, `${tag}: F gets out beside it (${r.exitD} m)`);
    ok(r.reenter, `${tag}: F gets back in`);
    ok(r.camD2 < 40, `${tag}: camera follows while driving (${r.camD2} m)`);
  }
}
console.log('errors:', errs.length ? errs.slice(0, 8) : 'none');
ok(errs.length === 0, 'no page errors');
console.log(`\n${passes} passed, ${fails} failed`);
if (bad.length) console.log('FAILED:\n  ' + bad.join('\n  '));
await browser.close();
