// Vehicle lights QA: headlights at night (off by day), brake lights, reverse lights, indicators, sirens —
// read from the glow state the shader actually uses (aGlow per light part), with the live render loop running.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
// (the test drives long synchronous simulation bursts; a GC between steps keeps the software-rendered browser
// within this machine's memory - it does not change anything that is checked)
const ev = async (fn, a) => { const r = await page.evaluate(fn, a); await page.evaluate(() => { if (window.gc) window.gc(); }).catch(() => {}); return r; };
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => {
  const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {};
  const T = G.traffic; T.target = 0; T.parkRadius = -1; for (const v of T.parked.values()) v.removeMe = true; T.parked.clear(); for (const v of [...T.cars]) v.removeMe = true;
  G.pedSys.target = 0; G.debug.sim(0.5);
});
// the sky (day/night) is advanced by the live render loop, which is slow under software rendering: wait for it, then
// run one game step so the car's lights see the new light level
const glow = async (dark) => {
  await page.waitForFunction((dark) => (dark ? window.__game.night > 0.9 : window.__game.night < 0.1), dark, { timeout: 30000 }).catch(() => {});
  return ev(() => { const G = window.__game, v = G.player.vehicle; G.debug.sim(1 / 30); return { sig: v.glowSig, night: +G.night.toFixed(2), on: v.lightsOn }; });
};
for (const key of ['sedan', 'taxi', 'police', 'ambulance', 'firetruck', 'bus', 'truck', 'bike_sport']) {
  await ev((key) => {
    const G = window.__game, P = G.player;
    if (P.vehicle) P.exitVehicle(true);
    for (const v of G.vehicles) v.removeMe = true;
    G.debug.sim(0.3); G.debug.prep();
    G.gameMinutes = 12 * 60;
    P.char.pos.set(-215, G.city.groundHeight(-215, 1.9), 1.9); P.char.yaw = Math.PI / 2; G.cam.snapBehind();
    G.debug.sim(0.3); G.debug.spawn(key);
  }, key);
  const day = await glow(false);
  // night
  await ev(() => { window.__game.gameMinutes = 22 * 60; });
  const night = await glow(true);
  const r = await ev(() => {
    const G = window.__game, P = G.player, v = P.vehicle, out = {};
    G.debug.sim(1.5, ['KeyW']);
    let brake = 0; for (let i = 0; i < 12; i++) { G.debug.sim(1 / 30, ['KeyS']); if (v.glowSig & 2) brake++; }
    G.debug.sim(1.5, ['KeyS']); // stopped, then reversing
    let rev = 0; for (let i = 0; i < 20; i++) { G.debug.sim(1 / 30, ['KeyS']); if (v.glowSig & 128) rev++; }
    G.debug.sim(1.2, ['Space']);
    // turn signal: steering slowly makes the indicator blink
    let ind = 0, indOff = 0; for (let i = 0; i < 45; i++) { G.debug.sim(1 / 30, ['KeyD']); if (v.glowSig & 96) ind++; else indOff++; }
    out.brake = brake; out.rev = rev; out.ind = ind; out.indOff = indOff;
    out.siren = !!(v.isPolice || v.isEMS);
    if (out.siren) { G.debug.press('KeyH'); let ph = 0; for (let i = 0; i < 30; i++) { G.debug.sim(1 / 30); if (v.glowSig & 12) ph++; } out.sirenPh = ph; G.debug.press('KeyH'); }
    out.bike = !!v.t.bike;
    return out;
  });
  const tag = key;
  ok(!(day.sig & 1) && day.night < 0.35, `${tag}: headlights off at noon (night ${day.night})`);
  ok((night.sig & 1) && night.on, `${tag}: headlights on at night (night ${night.night})`);
  ok(r.brake > 6, `${tag}: brake lights while braking (${r.brake}/12 frames)`);
  if (!r.bike) ok(r.rev > 10, `${tag}: reverse lights while backing up (${r.rev}/20 frames)`);
  if (!r.bike) ok(r.ind > 8 && r.indOff > 8, `${tag}: indicator blinks while turning (${r.ind} on / ${r.indOff} off)`);
  if (r.siren) ok(r.sirenPh > 10, `${tag}: siren lights flash (${r.sirenPh}/30 frames)`);
}
console.log('errors:', errs.length ? errs.slice(0, 6) : 'none');
ok(errs.length === 0, 'no page errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
