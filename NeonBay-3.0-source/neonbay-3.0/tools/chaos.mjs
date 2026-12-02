import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message + ' | ' + (e.stack || '').split('\n')[1]));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 60000 });
await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.debug.prep(); });
const rounds = +(process.argv[2] || 40);
for (let r = 0; r < rounds; r++) {
  const res = await page.evaluate((r) => {
    const G = window.__game, P = G.player, D = G.debug;
    const rnd = Math.random;
    const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft'];
    if (P.state !== 'playing') D.sim(6);
    const act = Math.floor(rnd() * 10);
    try {
      if (act === 0) { if (!P.vehicle) D.car(['sedan', 'sports', 'police', 'van', 'taxi', 'bus', 'super', 'pickup', 'armored'][Math.floor(rnd() * 9)]); }
      else if (act === 1) { if (P.vehicle) D.press('KeyF'); }
      else if (act === 2) { P.giveWeapon(['pistol', 'smg', 'shotgun', 'rpg'][Math.floor(rnd() * 4)], 30); G.cam.yaw = rnd() * 6.28; for (let i = 0; i < 6; i++) D.click(0); }
      else if (act === 3) { G.police.setStars(1 + Math.floor(rnd() * 5)); }
      else if (act === 4) { G.police.clear(); }
      else if (act === 5) { const v = G.vehicles[Math.floor(rnd() * G.vehicles.length)]; if (v && v !== P.vehicle) v.explode(P.char); }
      else if (act === 6) { const x = -450 + rnd() * 880, z = -420 + rnd() * 840; D.teleport(x, z); }
      else if (act === 7) { G.weather.target = rnd() < 0.5 ? 1 : 0; G.gameMinutes = rnd() * 1440; }
      else if (act === 8) { if (G.missions.active) G.missions.fail('x', true); G.missions.done = Math.floor(rnd() * 6); G.missions.startStory(G.missions.done); }
      else { if (P.vehicle && P.vehicle.key === 'taxi') D.press('KeyT'); }
    } catch (e) { return 'ACTION ERROR ' + act + ' ' + e.message; }
    const held = keys.filter(() => rnd() < 0.4);
    const ms = D.sim(4 + rnd() * 6, held, rnd() < 0.3 ? [0] : []);
    // sanity
    let nan = 0;
    for (const v of G.vehicles) if (!isFinite(v.pos.x) || !isFinite(v.pos.y) || !isFinite(v.vel.x)) nan++;
    for (const p of G.pedSys.peds) if (!isFinite(p.pos.x) || !isFinite(p.pos.y)) nan++;
    if (!isFinite(P.pos.x)) nan += 100;
    return `r${r} act${act} ms=${ms.toFixed(2)} veh=${G.vehicles.length} peds=${G.pedSys.peds.length} stars=${G.police.stars} st=${P.state} nan=${nan} hp=${P.char.health.toFixed(0)} m=${G.missions.active ? G.missions.active.def.id : '-'}`;
  }, r);
  if (r % 5 === 0 || res.includes('nan=1') || res.includes('ERROR')) console.log(res);
  if (errs.length) { console.log('ERRORS at round', r, errs.slice(0, 5)); break; }
}
console.log('done; errors:', errs.length);
await browser.close();
