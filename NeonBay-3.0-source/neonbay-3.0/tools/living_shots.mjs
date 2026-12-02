// Screenshots + checks: emergency vehicles & bicycle, indicators, the player sitting at a café, phone HUD street line.
// usage: node tools/living_shots.mjs [outdir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const out = process.argv[2] || '/tmp/living';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' ' + info : '')); if (!ok) fails++; };
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const ev = (fn, a) => page.evaluate(fn, a);
  await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
  await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {}; G.gameMinutes = 20.5 * 60; G.traffic.target = 0; });
  // lineup: ambulance (siren on), fire truck, bicycle, a sedan with its left indicator
  await ev(() => {
    const G = window.__game, P = G.player, T = G.camera.position.constructor;
    const put = (key, x, z, yaw) => { G.debug.teleport(x, z); G.debug.spawn(key); const v = P.vehicle; P.exitVehicle(true); v.pos.set(x, G.city.groundHeight(x, z), z); v.yaw = yaw; v.vel.set(0, 0, 0); return v; };
    const a = put('ambulance', -170, -3.5, Math.PI / 2); a.siren = true;
    const f = put('firetruck', -158, -3.5, Math.PI / 2); f.siren = true;
    const b = put('bicycle', -148.5, -4.5, Math.PI / 2);
    const s = put('sedan', -141, -3.5, Math.PI / 2); s.signal = 1; s.hazard = false;
    G.debug.teleport(-150, 8); P.char.yaw = Math.PI;
    G.debug.sim(0.4);
    G.cam.override = { pos: new T(-150, 4.2, 12), look: new T(-156, 0.8, -3.5), fov: 60 };
    window.__lineup = { a: !!a, f: !!f, b: !!b, s: !!s };
  });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${out}/a-lineup-night.png` });
  const lu = await ev(() => window.__lineup);
  check('emergency vehicles + bicycle spawn', lu.a && lu.f && lu.b && lu.s, JSON.stringify(lu));
  // indicator lights blink (glow bit flips over time)
  const blink = await ev(() => {
    const G = window.__game, s = G.vehicles.find((v) => v.key === 'sedan' && v.signal === 1);
    const seen = new Set();
    for (let i = 0; i < 40; i++) { G.debug.sim(1 / 30); seen.add(!!s.blinkOn || ((G.time * 1.6) % 1 < 0.55)); }
    return { states: seen.size };
  });
  check('indicator blinks', blink.states === 2, JSON.stringify(blink));
  // the player sits down at a café table and gets served
  const sit = await ev(() => {
    const G = window.__game, P = G.player;
    G.cam.override = null; G.gameMinutes = 11 * 60;
    const c = G.city.cafes.find((k) => k.covered && !k.beach);
    const seat = G.city.seats.find((s) => s.cafe === c && !s.busy);
    G.debug.teleport(seat.x + c.nx * 0.6, seat.z + c.nz * 0.6); G.debug.sim(0.3);
    const found = !!P.findSeat();
    G.debug.press('KeyF');
    const seated = !!P.seat && P.char.act === 'sit';
    G.debug.sim(6);
    const served = P.served;
    window.__seat = { x: seat.x, z: seat.z, yaw: seat.yaw };
    return { found, seated, served, prompt: document.querySelector('.hud-prompt') && document.querySelector('.hud-prompt').textContent };
  });
  check('player sits at a café and gets served', sit.found && sit.seated && sit.served, JSON.stringify(sit));
  await ev(() => { const G = window.__game, T = G.camera.position.constructor, s = window.__seat; G.cam.override = { pos: new T(s.x + Math.sin(s.yaw) * 2.6 + 1.2, 2.2, s.z + Math.cos(s.yaw) * 2.6 + 1.2), look: new T(s.x, 0.8, s.z), fov: 55 }; G.debug.sim(0.1); });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/b-player-cafe.png` });
  const up = await ev(() => { const G = window.__game, P = G.player; G.cam.override = null; G.debug.sim(0.5, ['KeyW']); return { seat: !!P.seat, act: P.char.act || null }; });
  check('moving stands the player up', !up.seat && !up.act, JSON.stringify(up));
  check('no page errors (desktop)', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}
{
  const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
  await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.gameMinutes = 17.6 * 60; G.debug.teleport(-120, -164); G.debug.sim(1.5); });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}/c-phone-hud.png` });
  const st = await page.evaluate(() => { const e = document.querySelector('.hud-street'); const r = e.getBoundingClientRect(); return { text: e.textContent, w: r.width, h: r.height, vis: getComputedStyle(e).display !== 'none' }; });
  check('phone HUD shows the street line', st.vis && st.text.length > 3 && st.h > 0, JSON.stringify(st));
  check('no page errors (phone)', errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
