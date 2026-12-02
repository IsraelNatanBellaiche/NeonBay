// Atmosphere screenshots: rain at night (wet streets, puddles), golden hour, speed streaks, low health.
// usage: node tools/atmos_shots.mjs [outdir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/atmos';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const ev = (fn, a) => page.evaluate(fn, a);
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.clearSubtitle(); G.hud.objective(null); G.police.crime = () => {}; });
const shot = async (name, setup, wait = 3000) => { await ev(setup); await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
await shot('a-golden', () => { const G = window.__game; G.gameMinutes = 18.1 * 60; G.debug.teleport(-120, -164); G.player.char.yaw = Math.PI / 2; G.cam.snapBehind(); G.cam.yaw = -Math.PI / 2; G.debug.sim(2); });
await shot('b-rain-night', () => {
  const G = window.__game; G.gameMinutes = 22 * 60; G.weather.set('rain'); G.weather.rain = 0.9; G.weather.cloud = 1; G.atmos.wet = 1;
  G.debug.teleport(-120, -164); G.debug.sim(2);
});
await shot('c-rain-day', () => { const G = window.__game; G.gameMinutes = 12 * 60; G.debug.sim(1); });
await shot('d-speed', () => {
  const G = window.__game; G.weather.set('clear'); G.weather.rain = 0; G.atmos.wet = 0; G.weather.cloud = 0; G.gameMinutes = 15 * 60;
  G.traffic.target = 0; for (const v of [...G.traffic.cars]) { G.traffic.cars.delete(v); }
  G.debug.teleport(-300, -6); G.debug.spawn('super'); const v = G.player.vehicle; if (v) { v.pos.set(-300, G.city.groundHeight(-300, -6), -6); v.yaw = Math.PI / 2; v.vel.set(44, 0, 0); v.speed = 44; } G.debug.sim(0.6, ['KeyW']); G.cam.snapBehind(); G.timeScale = 0.02; window.__spd = v ? v.speed : 0;
}, 2500);
console.log('speed', await ev(() => ({ v: window.__spd, u: window.__game.atmos.grade.uniforms.uSpeed.value })));
await shot('e-hurt', () => { const G = window.__game; G.timeScale = 1; if (G.player.vehicle) G.player.exitVehicle(true); G.debug.sim(0.5); G.player.char.health = 12; G.debug.sim(0.5); });
const info = await ev(() => { const G = window.__game; return { wet: G.atmos.wet, grade: !!(G.atmos.grade && G.atmos.grade.enabled), bloom: G.useBloom, mats: G.atmos.mats.length, env: !!G.atmos.envOn, envOK: !!G.atmos.envOK, attached: !!G.atmos.envAttached }; });
console.log('info', JSON.stringify(info));
console.log('errors:', errs.length ? errs.slice(0, 6) : 'none');
await browser.close();
