// Automated play-test: node tools/play.mjs <scenario> [outdir]
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const scenario = process.argv[2] || 'basic';
const outDir = process.argv[3] || '/tmp/play';
fs.mkdirSync(outDir, { recursive: true });
const file = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../dist/neon-bay.html');
const W = +(process.env.W || 1280), H = +(process.env.H || 720);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 4).join('\n')}`));
await page.goto('file://' + file + '?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 60000 });
const shot = async (name) => { await page.screenshot({ path: `${outDir}/${name}.png` }); console.log('shot', name); };
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);
const hold = async (key, ms) => { await page.keyboard.down(key); await wait(ms); await page.keyboard.up(key); };
const state = () => ev(() => { const G = window.__game; const P = G.player; return { state: G.state, pos: [P.pos.x.toFixed(1), P.pos.y.toFixed(2), P.pos.z.toFixed(1)], inCar: !!P.vehicle, speed: P.speed.toFixed(1), hp: P.char.health.toFixed(0), money: P.money, vehicles: G.vehicles.length, peds: G.pedSys.peds.length, stars: G.police.stars, mission: G.missions.active ? G.missions.active.def.id + ':' + G.missions.active.step : null, fps: 0 }; });

const t0 = Date.now();
if (scenario === 'menu') {
  await wait(3000);
  await shot('menu');
} else {
  await wait(1500);
  await shot('00-menu');
  await ev(() => (window.__game.debug.newGame(), window.__game.game.endOpening()));
  await wait(2500);
  console.log(await state());
  await shot('01-start');
  // walk forward
  await hold('KeyW', 1500);
  console.log(await state());
  await shot('02-walk');
  if (scenario === 'drive' || scenario === 'basic') {
    // find nearest vehicle and teleport next to its door, then press F
    const info = await ev(() => {
      const G = window.__game, P = G.player;
      let best = null, bd = 1e9;
      for (const v of G.vehicles) { const d = Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z); if (d < bd && v.alive) { bd = d; best = v; } }
      if (!best) return null;
      const d = best.doorPos();
      P.char.pos.set(d.x, best.pos.y, d.z);
      return { key: best.key, d: bd };
    });
    console.log('nearest car', info);
    await wait(300);
    await page.keyboard.press('KeyF');
    await wait(1800);
    console.log(await state());
    await shot('03-incar');
    await hold('KeyW', 3500);
    console.log(await state());
    await shot('04-driving');
    await page.keyboard.down('KeyW'); await hold('KeyD', 900); await page.keyboard.up('KeyW');
    await wait(500);
    console.log(await state());
    await shot('05-turn');
    await page.keyboard.down('KeyW'); await page.keyboard.down('KeyA'); await hold('Space', 1200); await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
    await shot('06-drift');
    console.log(await state());
  }
}
console.log('--- logs ---');
console.log(logs.slice(0, 40).join('\n'));
console.log('elapsed', Date.now() - t0);
await browser.close();
