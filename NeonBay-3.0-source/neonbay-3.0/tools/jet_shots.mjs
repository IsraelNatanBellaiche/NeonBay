// Screenshots of the fighter jet in action. usage: node tools/jet_shots.mjs [outdir] [filter]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/jets';
const only = process.argv[3] || '';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const ev = (fn, a) => page.evaluate(fn, a);
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.clearSubtitle(); G.hud.objective(null); });
const fly = `(G, x, y, z, yaw, pitch, speed, thr) => { const P = G.player; G.debug.prep(); if (!P.aircraft) G.air.callJet(); const j = P.aircraft; j.pos.set(x, y, z); j.yaw = yaw; j.pitch = pitch; j.roll = 0; j.speed = speed; j.throttle = thr; j.grounded = false; G.cam.jet = null; return j; }`;
const scene = async (name, setup, wait = 2200) => {
  if (only && !new RegExp(only).test(name)) return;
  await ev(setup, fly);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
};

await scene('a-airbase', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 15 * 60;
  const s = G.city.places.airbase.stands;
  P.char.pos.set(-418, 0.2, 372); P.char.yaw = Math.atan2(s[0].x - -418, s[0].z - 372);
  G.cam.yaw = P.char.yaw + 0.25; G.cam.pitch = 0.12;
  G.debug.sim(1.5);
}, 2600);
await scene('b-takeoff', () => {
  const G = window.__game, P = G.player;
  const j = G.air.nearJet(P.char.pos, 60) || G.air.jets.find((a) => a.alive && a.grounded);
  P.enterJet(j);
  G.debug.sim(3.4, ['KeyW']);
}, 1800);
await scene('c-city-sunset', (src) => {
  const G = window.__game, f = eval(src);
  G.gameMinutes = 18 * 60 + 25;
  f(G, -360, 130, 260, Math.PI * 0.82, -0.06, 70, 0.8);
  G.debug.sim(1.2);
}, 2400);
await scene('d-cannon', (src) => {
  const G = window.__game, f = eval(src);
  G.gameMinutes = 13 * 60;
  const j = f(G, -440, 70, 150, Math.PI, -0.28, 58, 0.6);
  G.input.mb[0] = true;
  G.debug.sim(0.4, [], [0]);
}, 900);
await ev(() => { window.__game.input.mb[0] = false; });
await scene('e-missiles', (src) => {
  const G = window.__game, f = eval(src);
  G.gameMinutes = 14 * 60;
  const j = f(G, -440, 90, 200, Math.PI, -0.25, 60, 0.6);
  G.debug.sim(0.05);
  G.air.fireMissile(j, G.player.char); G.debug.sim(0.4); G.air.fireMissile(j, G.player.char); G.debug.sim(0.5);
  const r = G.weapons.rockets[0];
  if (r) G.cam.override = { pos: new j.pos.constructor(r.x - 30, r.y + 8, r.z + 25), look: new j.pos.constructor(r.x, r.y - 6, r.z - 15), fov: 55 };
}, 400);
await ev(() => { window.__game.cam.override = null; });
await scene('f-bombs', (src) => {
  const G = window.__game, f = eval(src);
  G.gameMinutes = 14 * 60 + 30;
  const j = f(G, -437, 90, 330, Math.PI, 0, 55, 0.5);
  const p = G.air.bombImpact(j, new j.pos.constructor());
  G.air.dropBomb(j, G.player.char); G.debug.sim(0.35); G.air.dropBomb(j, G.player.char);
  G.debug.sim(3.95);
  G.cam.override = { pos: new j.pos.constructor(p.x - 75, 30, p.z + 35), look: new j.pos.constructor(p.x, 5, p.z - 8), fov: 55 };
}, 350);
await ev(() => { window.__game.cam.override = null; });
await scene('g-night', (src) => {
  const G = window.__game, f = eval(src);
  G.gameMinutes = 22 * 60;
  f(G, 60, 95, 320, Math.PI, 0.05, 80, 1);
  G.debug.sim(1.0, ['KeyA']);
}, 2600);
await scene('h-parachute', (src) => {
  const G = window.__game, f = eval(src), P = G.player;
  G.gameMinutes = 16 * 60;
  f(G, -200, 120, 100, Math.PI, 0, 60, 0.6);
  G.debug.sim(0.3);
  G.debug.press('KeyF');
  G.debug.sim(3.5);
  G.cam.yaw = P.char.yaw + 2.6; G.cam.pitch = -0.25;
}, 1600);
console.log('errors:', errs.slice(0, 6).join('\n') || 'none');
await browser.close();
