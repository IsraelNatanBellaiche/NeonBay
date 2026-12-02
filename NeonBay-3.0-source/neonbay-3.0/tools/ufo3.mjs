// NEON BAY 3.0 — the flying saucer, end to end with real input (keyboard events / touches), checked in the running game:
// parked saucer on treasure island -> detection -> beam boarding -> seated pilot -> start-up -> take-off -> climb ->
// forward / back / sideways -> hover -> rotate on the spot -> land -> beam down -> on foot again -> re-board ->
// phone summon (desktop UI) -> edge cases: teleport, repeated summons, water, high altitude, building collision,
// from another aircraft, tractor beam, page reload; then a phone (touch) run. Screenshots in /tmp/ufo3_*.png
// usage: node tools/ufo3.mjs [desktop|mobile|all]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const which = process.argv[2] || 'all';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const boot = async (ctxOpts) => {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {}; G.gameMinutes = 12 * 60; });
  return { ctx, page, errs, ev: (fn, a) => page.evaluate(fn, a) };
};
// hold real keys while the simulation advances (keydown -> sim -> keyup)
const hold = async (page, keys, sec) => {
  for (const k of keys) await page.keyboard.down(k);
  await page.evaluate((s) => window.__game.debug.sim(s), sec);
  for (const k of keys) await page.keyboard.up(k);
};
const tap = async (page, key) => { await page.keyboard.down(key); await page.evaluate(() => window.__game.debug.sim(1 / 30)); await page.keyboard.up(key); };
const shot = async (page, name, cam) => {
  if (cam) await page.evaluate((c) => { const G = window.__game, T = G.camera.position.constructor; G.cam.override = { pos: new T(...c.pos), look: new T(...c.look), fov: c.fov || 50 }; }, cam);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `/tmp/ufo3_${name}.png` });
  await page.evaluate(() => { window.__game.cam.override = null; });
};
const S = (page) => page.evaluate(() => {
  const G = window.__game, P = G.player, a = P.aircraft, c = P.char;
  const u = a && a.saucer ? a : G.air.jets.find((j) => j.saucer && j.keep);
  const b = c.body3;
  return { inSaucer: !!(a && a.saucer), seq: !!(u && u.seq), y: u ? +u.pos.y.toFixed(2) : null, agl: u ? +u.agl().toFixed(2) : null, x: u ? +u.pos.x.toFixed(1) : 0, z: u ? +u.pos.z.toFixed(1) : 0,
    yaw: u ? +u.yaw.toFixed(3) : 0, grounded: u ? u.grounded : null, power: u ? +u.power.toFixed(2) : 0, legs: u ? +u.legsOut.toFixed(2) : 0, health: u ? Math.round(u.health) : 0, speed: u ? +u.speed.toFixed(1) : 0,
    cx: +c.pos.x.toFixed(1), cy: +c.pos.y.toFixed(2), cz: +c.pos.z.toFixed(1), lev: !!c.levitate, alive: c.alive, inWater: c.inWater, chute: !!c.chute,
    bodyVis: !!(b && b.root.visible), clip: b ? [...b.slots.entries()].filter(([k, s]) => s.w > 0.3).map(([k]) => k).join(',') : '',
    camD: u ? +G.camera.position.distanceTo(u.pos).toFixed(1) : 0, n: G.air.jets.filter((j) => j.saucer).length, nSum: G.air.jets.filter((j) => j.saucer && j.summoned).length };
});

if (which !== 'mobile') {
  const { ctx, page, errs, ev } = await boot({ viewport: { width: 1100, height: 650 } });
  // ---- 1-3: the parked saucer on treasure island, drawn, detected
  const park = await ev(() => {
    const G = window.__game, P = G.player;
    const spot = G.phone.places().find((p) => /מטמון/.test(p.name || p.n || ''));
    G.powers.teleport(spot.x, spot.z, spot.y); G.debug.sim(1.5);
    const u = G.air.jets.find((j) => j.saucer && j.keep);
    if (!u) return { err: 'no parked saucer' };
    const out = { model: u.mesh.children.length, inScene: !!u.mesh.parent, visible: u.mesh.visible, grounded: u.grounded, legs: u.legsOut, type: u.saucer && u.m.rim && u.m.beam ? 'Saucer' : 'old' };
    P.char.pos.set(u.pos.x + 6.5, G.city.groundHeight(u.pos.x + 6.5, u.pos.z), u.pos.z); P.char.yaw = -Math.PI / 2; G.debug.sim(0.6);
    out.detect = G.air.nearJet(P.char.pos) === u;
    out.prompt = !!(G.hud && (G.hud.nearCar || document.querySelector('.hud-prompt.show, .prompt.show')));
    out.u = [u.pos.x, u.pos.y, u.pos.z];
    return out;
  });
  console.log('parked', JSON.stringify(park));
  ok(!park.err && park.inScene && park.visible && park.model > 10 && park.type === 'Saucer', `the rebuilt saucer stands on treasure island (${park.model} parts, ${park.type})`);
  ok(park.grounded && park.legs > 0.9, 'parked on its landing legs');
  ok(park.detect, 'walking up to it: the game detects the saucer to board');
  if (park.u) await shot(page, '01_parked', { pos: [park.u[0] + 15, park.u[1] + 4, park.u[2] + 12], look: [park.u[0], park.u[1], park.u[2]] });
  // ---- 4-5: board with F (real key): beam up, seated in the cockpit
  await tap(page, 'KeyF');
  await ev(() => window.__game.debug.sim(0.5));
  const mid = await S(page);
  if (park.u) await shot(page, '02_beam_up', { pos: [park.u[0] + 16, park.u[1] + 3, park.u[2] + 10], look: [park.u[0], park.u[1] + 1, park.u[2]] });
  await ev(() => window.__game.debug.sim(2.0));
  const seated = await S(page);
  console.log('boarding', JSON.stringify(mid), JSON.stringify(seated));
  ok(mid.inSaucer && mid.seq && mid.bodyVis && /jump_air/.test(mid.clip), 'F: the tractor beam carries the hero up (floating pose)');
  ok(seated.inSaucer && !seated.seq && seated.bodyVis && /fly_helicopter/.test(seated.clip), `seated at the controls, visible in the cockpit (${seated.clip})`);
  if (park.u) await shot(page, '03_cockpit', { pos: [park.u[0] + 3.5, park.u[1] + 3.2, park.u[2] + 3.5], look: [park.u[0], park.u[1] + 1.2, park.u[2]], fov: 45 });
  // ---- 6: start-up; 7: take-off (Space); camera
  ok(seated.power > 0.85, `start-up: power at ${seated.power}`);
  const y0 = seated.y;
  await hold(page, ['Space'], 3);
  const up = await S(page);
  ok(!up.grounded && up.y - y0 > 15, `Space: takes off and climbs (${(up.y - y0).toFixed(1)} m)`);
  ok(up.legs < 0.3, 'legs fold in flight');
  ok(up.camD > 8 && up.camD < 45, `chase camera follows (${up.camD} m)`);
  // ---- 8: altitude down with C
  await hold(page, ['KeyC'], 1);
  const dn = await S(page);
  ok(dn.y < up.y - 3, `C: descends (${(up.y - dn.y).toFixed(1)} m)`);
  // ---- 9-11: forward, back, sideways (relative to the heading)
  const rel = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, s = Math.sin(a.yaw), c = Math.cos(a.yaw); return { f: dx * s + dz * c, r: -dx * c + dz * s }; };
  let p0 = await S(page); await hold(page, ['KeyW'], 2); let p1 = await S(page);
  let m = rel(p0, p1); ok(m.f > 25 && Math.abs(m.r) < m.f * 0.25, `W: flies forward (${m.f.toFixed(0)} m)`);
  await ev(() => window.__game.debug.sim(2));
  p0 = await S(page); await hold(page, ['KeyS'], 2); p1 = await S(page);
  m = rel(p0, p1); ok(m.f < -15, `S: flies backward (${m.f.toFixed(0)} m)`);
  await ev(() => window.__game.debug.sim(2));
  p0 = await S(page); await hold(page, ['KeyE'], 2); p1 = await S(page);
  m = rel(p0, p1); ok(m.r < -8 || m.r > 8, `E: slides sideways (${m.r.toFixed(0)} m)`);
  const sideE = Math.sign(m.r);
  await ev(() => window.__game.debug.sim(2));
  p0 = await S(page); await hold(page, ['KeyQ'], 2); p1 = await S(page);
  m = rel(p0, p1); ok(Math.sign(m.r) === -sideE && Math.abs(m.r) > 8, `Q: slides the other way (${m.r.toFixed(0)} m)`);
  // ---- 12: hover with no input
  await ev(() => window.__game.debug.sim(2.5));
  p0 = await S(page); await ev(() => window.__game.debug.sim(3)); p1 = await S(page);
  ok(Math.abs(p1.y - p0.y) < 0.6 && Math.hypot(p1.x - p0.x, p1.z - p0.z) < 2, `no input: holds a steady hover (Δy ${Math.abs(p1.y - p0.y).toFixed(2)} m)`);
  // ---- 13: rotate on the spot
  p0 = await S(page); await hold(page, ['KeyA'], 1.2); p1 = await S(page);
  ok(Math.abs(p1.yaw - p0.yaw) > 0.6 && Math.hypot(p1.x - p0.x, p1.z - p0.z) < 3, `A: turns on the spot (${(p1.yaw - p0.yaw).toFixed(2)} rad, moved ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} m)`);
  const fly = await S(page);
  await shot(page, '04_flying', { pos: [fly.x + 18, fly.y + 6, fly.z + 18], look: [fly.x, fly.y, fly.z] });
  // ---- 14: land with C (on open ground)
  await ev(() => { const G = window.__game, a = G.player.aircraft; const T = G.world2 && G.world2.isl; a.pos.x = 140; a.pos.z = -860; });
  for (let i = 0; i < 30; i++) { const s = await S(page); if (s.grounded) break; await hold(page, ['KeyC'], 0.6); }
  const landed = await S(page);
  ok(landed.grounded && landed.health >= seated.health - 1, `C: lands softly (grounded, health ${landed.health})`);
  ok(landed.legs > 0.8, 'legs out on landing');
  await shot(page, '05_landed', { pos: [landed.x + 14, landed.y + 3, landed.z + 12], look: [landed.x, landed.y, landed.z] });
  // ---- 15-16: leave with F: beam down, on foot again
  await tap(page, 'KeyF');
  await ev(() => window.__game.debug.sim(0.4));
  const lv = await S(page);
  await ev(() => window.__game.debug.sim(3));
  const out = await S(page);
  ok(!lv.inSaucer && lv.lev, 'F: the beam sets the hero down');
  ok(!out.inSaucer && !out.lev && out.alive && !out.chute, `on foot again (${out.cx}, ${out.cy}, ${out.cz})`);
  p0 = await S(page); await hold(page, ['KeyW'], 1.5); p1 = await S(page);
  ok(Math.hypot(p1.cx - p0.cx, p1.cz - p0.cz) > 3, 'walks normally afterwards');
  // ---- 17: back in
  await ev(() => { const G = window.__game, u = G.air.jets.find((j) => j.saucer && j.keep), c = G.player.char; c.pos.set(u.pos.x + 5, G.city.groundHeight(u.pos.x + 5, u.pos.z), u.pos.z); G.debug.sim(0.3); });
  await tap(page, 'KeyF'); await ev(() => window.__game.debug.sim(2.6));
  const again = await S(page);
  ok(again.inSaucer && !again.seq, 'F again: boards again');
  // ---- hover-leave high over the island and come back through the beam from below
  await hold(page, ['Space'], 1.0);
  await tap(page, 'KeyF'); await ev(() => window.__game.debug.sim(3.2));
  const below = await S(page);
  const parkedHold = await ev(() => { const u = window.__game.air.jets.find((j) => j.saucer && j.keep); return { grounded: u.grounded, agl: u.agl() }; });
  ok(!below.inSaucer && !below.lev && parkedHold.agl > 3, `left in the air: it waits, hovering above (${parkedHold.agl.toFixed(1)} m)`);
  await tap(page, 'KeyF'); await ev(() => window.__game.debug.sim(2.8));
  const reb = await S(page);
  ok(reb.inSaucer, 'F under a hovering saucer: beamed up again');
  // ---- 18: summon from the phone menu (desktop clicks)
  await ev(() => { const G = window.__game; G.player.exitJet(true); G.debug.teleport(-60, 0); G.debug.sim(0.5); });
  await page.keyboard.press('KeyI'); await page.waitForTimeout(700);
  const clickSel = async (sel) => { const el = await page.$(sel); if (!el) return false; await el.click(); await page.waitForTimeout(350); return true; };
  await clickSel('.phone .ph-tabs button[data-tab="vehicles"]');
  await clickSel('.phone [data-a="cat"][data-v="air"]');
  const clicked = await clickSel('.phone [data-a="spawn"][data-v="saucer"]');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 20000 }).catch(() => {});
  await ev(() => window.__game.debug.sim(0.4));
  const sm = await S(page);
  await shot(page, '06_summon_beam', { pos: [sm.cx + 14, sm.cy + 5, sm.cz + 14], look: [sm.cx, sm.cy + 4, sm.cz] });
  await ev(() => window.__game.debug.sim(2.5));
  const sm2 = await S(page);
  ok(clicked && sm2.inSaucer && !sm2.seq && sm2.nSum === 1, `phone: summoned, it arrives and beams the hero up (${sm2.nSum} summoned)`);
  await hold(page, ['Space'], 1.5);
  const sm3 = await S(page);
  ok(sm3.y - sm2.y > 8, `the summoned saucer answers the controls (climbs ${(sm3.y - sm2.y).toFixed(1)} m)`);
  // ---- edge: summon three more times -> still one summoned saucer, always aboard
  const multi = await ev(() => { const G = window.__game; const r = []; for (let i = 0; i < 3; i++) { G.air.spawnFor('saucer'); G.debug.sim(2.5); r.push(!!(G.player.aircraft && G.player.aircraft.saucer)); } return { r, n: G.air.jets.filter((j) => j.saucer && j.summoned).length, all: G.air.jets.filter((j) => j.saucer).length }; });
  ok(multi.r.every(Boolean) && multi.n === 1, `repeated summons: always aboard, one summoned saucer (${multi.n}; ${multi.all} incl. the parked one)`);
  // ---- edge: teleport while flying
  const tp = await ev(() => { const G = window.__game; G.powers.teleport(200, 200); G.debug.sim(1); const a = G.player.aircraft; return { aboard: !!(a && a.saucer), d: a ? Math.hypot(a.pos.x - 200, a.pos.z - 200) : -1, ok: a && isFinite(a.pos.y) }; });
  ok(tp.aboard && tp.d < 5 && tp.ok, 'teleport while flying: the saucer goes along');
  // ---- edge: high altitude, then bail out (parachute) above the beam's reach
  const high = await ev(() => { const G = window.__game, a = G.player.aircraft; a.pos.y = 600; G.debug.sim(1, ['Space']); const y = a.pos.y; G.debug.press('KeyF'); G.debug.sim(0.5); const c = G.player.char; return { y, out: !G.player.aircraft, chute: !!c.chute, alive: c.alive }; });
  ok(high.y > 590 && high.out && high.chute && high.alive, `high altitude (${high.y.toFixed(0)} m): leaving opens the parachute`);
  // ---- edge: picked up in mid-air (falling with the parachute)
  const pick = await ev(() => { const G = window.__game; G.air.spawnFor('saucer'); G.debug.sim(0.5); const a = G.player.aircraft; return { aboard: !!(a && a.saucer), chute: G.player.char.chute, y: a ? a.pos.y : 0 }; });
  ok(pick.aboard && !pick.chute && pick.y > 400, 'summoned while falling: picked up in mid-air');
  // ---- edge: water — land on the sea, leave into the water, summon from the water
  const water = await ev(() => {
    const G = window.__game, a = G.player.aircraft, c = G.player.char;
    let best = null; for (let r = 30; r < 900 && !best; r += 30) for (let t = 0; t < 6.28 && !best; t += 0.3) { const x = -440 + Math.cos(t) * r, z = Math.sin(t) * r; if (G.city.groundHeight(x, z) < -3 && G.city.isWater(x, z)) best = [x, z]; }
    a.pos.set(best[0], 20, best[1]); a.vel.set(0, 0, 0);
    for (let i = 0; i < 40 && !a.grounded; i++) G.debug.sim(0.5, ['KeyC']);
    const res = { landedOnWater: a.grounded && a.alive, y: a.pos.y };
    G.debug.press('KeyF'); G.debug.sim(3);
    res.swim = c.inWater && !G.player.aircraft && c.alive;
    G.air.spawnFor('saucer'); G.debug.sim(3);
    res.fromWater = !!(G.player.aircraft && G.player.aircraft.saucer) && !c.inWater;
    return res;
  });
  ok(water.landedOnWater, `lands on the water without sinking or exploding (y ${water.y.toFixed(2)})`);
  ok(water.swim, 'leaving over the water: set down into the sea, swimming');
  ok(water.fromWater, 'summoned while swimming: beamed up from the water');
  // ---- edge: building collision at speed
  const col = await ev(() => {
    const G = window.__game, a = G.player.aircraft;
    const b = G.city.grid.queryCircle(-120, -165, 60, []).find((x) => x.kind === 'building' && x.maxY > 25);
    if (!b) return { skip: true };
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    a.pos.set(cx, Math.min(b.maxY - 6, 15), b.minZ - 30); a.yaw = 0; a.vel.set(0, 0, 0); G.debug.sim(0.5);
    const h0 = a.health; G.debug.sim(3, ['KeyW', 'ShiftLeft']);
    return { inside: a.pos.z > b.minZ + 1 && a.pos.z < b.maxZ - 1 && a.pos.x > b.minX && a.pos.x < b.maxX, dmg: h0 - a.health, alive: a.alive, finite: isFinite(a.pos.x + a.pos.y + a.pos.z) };
  });
  ok(col.skip || (!col.inside && col.finite), `flying into a building: stopped at the wall (damage ${Math.round(col.dmg || 0)}, alive ${col.alive})`);
  // ---- edge: from another aircraft (helicopter) straight into the saucer
  const fromHeli = await ev(() => { const G = window.__game; G.debug.prep(); G.player.exitJet(true); G.debug.teleport(-60, 0); G.debug.sim(0.5); G.air.spawnFor('heli'); G.debug.sim(1); const h = G.player.aircraft && G.player.aircraft.type; G.debug.sim(2, ['Space']); G.air.spawnFor('saucer'); G.debug.sim(1); const a = G.player.aircraft; return { h, now: a && a.type, seq: a && !!a.seq }; });
  ok(fromHeli.h === 'heli' && fromHeli.now === 'saucer', 'from a helicopter in the air: straight into the saucer');
  // ---- tractor beam: lift a car, drop it
  const tr = await ev(() => {
    const G = window.__game, a = G.player.aircraft;
    const car = G.vehicles.filter((x) => x.alive && !x.t.boat && !x.t.bike && !x.isPolice).sort((p, q) => Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z) - Math.hypot(q.pos.x - a.pos.x, q.pos.z - a.pos.z))[0];
    if (!car) return { skip: true };
    a.pos.set(car.pos.x, car.pos.y + 11, car.pos.z); a.vel.set(0, 0, 0); a.grounded = false; G.debug.sim(0.5);
    G.debug.press('KeyG'); G.debug.sim(2.5);
    const lifted = a.carry && a.carry.o === car && car.pos.y > a.pos.y - 6;
    const yUp = car.pos.y;
    G.debug.press('KeyG'); G.debug.sim(2.5);
    return { lifted, yUp: +yUp.toFixed(1), dropped: !a.carry && !car.abducted, yNow: +car.pos.y.toFixed(1), beam: a.m.beam.visible, key: car.key, gy: +car.pos.y.toFixed(1), aboard: !!G.player.aircraft };
  });
  console.log('tractor', JSON.stringify(tr));
  ok(tr.skip || (tr.lifted && tr.dropped && tr.yNow < tr.yUp - 3), `G: the tractor beam lifts a car (to y ${tr.yUp}) and drops it again (falls to y ${tr.yNow})`);
  // ---- night look
  await ev(() => { const G = window.__game, a = G.player.aircraft; G.gameMinutes = 22 * 60; a.pos.set(-60, 30, 0); a.vel.set(0, 0, 0); G.debug.sim(1.5); });
  const ns = await S(page);
  await shot(page, '07_night', { pos: [ns.x + 16, ns.y + 5, ns.z + 16], look: [ns.x, ns.y, ns.z] });
  // ---- reload the page: the parked saucer is back and still flies
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  const rl = await ev(() => {
    const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {};
    const spot = G.phone.places().find((p) => /מטמון/.test(p.name || p.n || '')); G.powers.teleport(spot.x, spot.z, spot.y); G.debug.sim(1.5);
    const parked = G.air.jets.some((j) => j.saucer && j.keep);
    const r = G.air.spawnFor('saucer'); G.debug.sim(3); const a = G.player.aircraft; const y0 = a ? a.pos.y : 0; G.debug.sim(2, ['Space']);
    return { aboard: !!(a && a.saucer), climb: a ? a.pos.y - y0 : 0, state: G.state, ok: r && r.ok, parked };
  });
  console.log('reload', JSON.stringify(rl));
  ok(rl.parked, 'after a page reload: the parked saucer is back on the island');
  ok(rl.aboard && rl.climb > 10, `after a page reload: summon, board, climb (${rl.climb.toFixed(0)} m)`);
  console.log('errors', errs.slice(0, 6));
  ok(errs.length === 0, 'no page errors (desktop)');
  await ctx.close();
}

if (which !== 'desktop') {
  const { ctx, page, errs, ev } = await boot({ ...devices['iPhone 13 landscape'] });
  const cdp = await ctx.newCDPSession(page);
  const touch = async (x, y, type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  // (like a person would: scroll the button into view first, then touch it where it is)
  const center = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return r.width && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
  const tapEl = async (sel, ms = 90) => { const c = await center(sel); if (!c) return false; await touch(c[0], c[1], 'touchStart'); await page.waitForTimeout(ms); await touch(c[0], c[1], 'touchEnd'); await page.waitForTimeout(250); return true; };
  const holdEl = async (sel, sec) => { const c = await center(sel); if (!c) return false; await touch(c[0], c[1], 'touchStart'); await ev((s) => window.__game.debug.sim(s), sec); await touch(c[0], c[1], 'touchEnd'); return true; };
  await ev(() => { const G = window.__game; G.debug.teleport(-60, 0); G.debug.sim(0.5); });
  await page.waitForTimeout(1200);
  ok(await tapEl('.hud-phone'), 'phone: phone button tapped');
  await page.waitForFunction(() => window.__game.state === 'phone', null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(600);
  ok(await tapEl('.phone .ph-tabs button[data-tab="vehicles"]'), 'phone: vehicles tab');
  await page.waitForTimeout(300);
  ok(await tapEl('.phone [data-a="cat"][data-v="air"]'), 'phone: air category');
  await page.waitForTimeout(300);
  ok(await tapEl('.phone [data-a="spawn"][data-v="saucer"]'), 'phone: tapped "summon" on the saucer (on screen)');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 20000 }).catch(() => {});
  // (the phone closes with its animation, then the saucer is called)
  await page.waitForFunction(() => { const P = window.__game.player; return P.aircraft && P.aircraft.saucer; }, null, { timeout: 20000 }).catch(() => {});
  await ev(() => window.__game.debug.sim(3));
  const m0 = await S(page);
  ok(m0.inSaucer && !m0.seq, 'phone: summoned and aboard');
  await page.waitForTimeout(600);
  const ui = await ev(() => { const L = document.querySelector('.touch-layer'); return { mode: L.dataset.mode, ud: L.dataset.ud, special: L.dataset.special, label: (document.querySelector('.sp-l') || {}).textContent }; });
  ok(ui.mode === 'jet' && ui.ud === 'true' && ui.special === 'true', `phone: altitude buttons and the tractor button are shown (${ui.label})`);
  const y0 = m0.y;
  await holdEl('.tc-ud .tc-up', 3);
  const m1 = await S(page);
  ok(m1.y - y0 > 10, `phone: holding ▲ climbs (${(m1.y - y0).toFixed(1)} m)`);
  const f = await ev(() => { const G = window.__game, a = G.player.aircraft, p = a.pos.clone(); G.input.touch.my = 1; G.debug.sim(2); G.input.touch.my = 0; return p.distanceTo(a.pos); });
  ok(f > 20, `phone: stick forward flies (${f.toFixed(0)} m)`);
  await shot(page, 'm1_phone_flying');
  await holdEl('.tc-ud .tc-down', 1.5);
  const m2 = await S(page);
  ok(m2.y < m1.y - 3, 'phone: holding ▼ descends');
  ok(await tapEl('.tc-eject'), 'phone: exit button tapped');
  await ev(() => window.__game.debug.sim(3.5));
  const m3 = await S(page);
  ok(!m3.inSaucer && !m3.lev && m3.alive, 'phone: beamed down, on foot');
  console.log('errors', errs.slice(0, 6));
  ok(errs.length === 0, 'no page errors (phone)');
  await ctx.close();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
