// Visual review: node tools/scenes.mjs [outdir] [filter]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const outDir = process.argv[2] || '/tmp/scenes';
const only = process.argv[3] || '';
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 60000 });
const ev = (fn, a) => page.evaluate(fn, a);
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); if (G.missions.active) G.missions.fail('x', true); G.hud.hideBig(); G.hud.clearSubtitle(); G.hud.objective(null); });
const scene = async (name, setup, wait = 2500) => {
  if (only && !new RegExp(only).test(name)) return;
  await ev(setup);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${outDir}/${name}.png` });
  console.log('shot', name);
};

await scene('a-day-foot', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 11 * 60;
  P.char.pos.set(-160, 0.15, -236); P.char.yaw = Math.PI / 2; G.cam.yaw = Math.PI / 2 + 0.3; G.cam.pitch = 0.12;
  G.debug.sim(8);
});
await scene('b-day-drive', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 13 * 60;
  P.char.pos.set(-400 + 1.9, 0, 200); P.char.yaw = Math.PI;
  G.debug.car('sports');
  G.debug.sim(3, ['KeyW']);
});
await scene('c-sunset-drive', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 18 * 60 + 20;
  if (P.vehicle) { P.vehicle.pos.set(0 + 1.9, 0, 300); P.vehicle.yaw = Math.PI; P.vehicle.vel.set(0, 0, -15); }
  G.debug.sim(3, ['KeyW']);
});
await scene('d-night-downtown', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 22 * 60;
  if (P.vehicle) { P.vehicle.pos.set(80 - 1.9, 0, -80); P.vehicle.yaw = Math.PI; P.vehicle.vel.set(0, 0, -12); }
  G.debug.sim(2.5, ['KeyW']);
});
await scene('e-police', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 21 * 60;
  G.police.setStars(3);
  G.debug.sim(14);
}, 3000);
await scene('f-explosion', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 16 * 60;
  if (P.vehicle) P.exitVehicle(true);
  const v = G.vehicles.find((v) => v.alive && Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z) < 60 && v !== P.lastVehicle) || G.vehicles[0];
  P.char.pos.set(v.pos.x + 12, v.pos.y, v.pos.z + 3);
  G.cam.yaw = Math.atan2(v.pos.x - P.char.pos.x, v.pos.z - P.char.pos.z); G.cam.pitch = 0.1;
  G.debug.sim(0.5);
  v.explode(P.char);
  G.debug.sim(0.15);
}, 1200);
await scene('g-beach', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 15 * 60;
  P.char.pos.set(-432, 0.1, 30); P.char.yaw = -Math.PI / 2; G.cam.yaw = -Math.PI / 2 - 0.4; G.cam.pitch = 0.1;
  G.debug.sim(6);
});
await scene('h-oldcity', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 9 * 60;
  P.char.pos.set(-232, 0.15, 160); P.char.yaw = 0; G.cam.yaw = 0.2; G.cam.pitch = 0.05;
  G.debug.sim(6);
});
await scene('i-garage-marker', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 12 * 60;
  G.missions.done = 1; G.missions.refreshGivers();
  const g = G.city.places.garage;
  P.char.pos.set(g.x + g.nx * 8 + 4, 0, g.z + g.nz * 8); P.char.yaw = Math.atan2(-g.nx, -g.nz); G.cam.yaw = P.char.yaw; G.cam.pitch = 0.15;
  G.debug.sim(4);
});
await scene('j-map', () => {
  const G = window.__game; G.game.openMap();
}, 2000);
await ev(() => { const G = window.__game; if (G.state === 'map') G.ui.closeMap(); G.state = 'playing'; });
await scene('k-pause', () => { const G = window.__game; G.game.pause(); }, 1500);
await ev(() => { window.__game.game.resume(); });
await scene('l-aim', () => {
  const G = window.__game, P = G.player; G.debug.prep();
  G.gameMinutes = 14 * 60;
  P.giveWeapon('smg', 90);
  P.char.pos.set(-160, 0.15, -236); G.cam.yaw = 1.3;
  G.input.mb[2] = true;
  G.debug.sim(1);
}, 2000);
await ev(() => { window.__game.input.mb[2] = false; });

console.log('errors:', errs.slice(0, 10).join('\n') || 'none');
await browser.close();
