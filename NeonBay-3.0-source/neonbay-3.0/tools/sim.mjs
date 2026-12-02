// Logic tests via fast simulation: node tools/sim.mjs [outdir]
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const outDir = process.argv[2] || '/tmp/sim';
const only = process.argv[3] || '';
fs.mkdirSync(outDir, { recursive: true });
const file = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../dist/neon-bay.html');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(`[error] ${m.text()}`); else if (m.type() === 'log' && m.text().startsWith('T:')) console.log(m.text()); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 5).join('\n')}`));
await page.goto('file://' + file + '?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 60000 });
const ev = (fn, arg) => page.evaluate(fn, arg);
const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${outDir}/${name}.png` }); };
const st = () => ev(() => { const G = window.__game, P = G.player; return `pos=(${P.pos.x.toFixed(1)},${P.pos.y.toFixed(2)},${P.pos.z.toFixed(1)}) car=${P.vehicle ? P.vehicle.key : '-'} spd=${P.speed.toFixed(1)} hp=${P.char.health.toFixed(0)} $${P.money} veh=${G.vehicles.length} peds=${G.pedSys.peds.length} stars=${G.police.stars} units=${G.police.units.length} cops=${G.police.cops.size} mission=${G.missions.active ? G.missions.active.def.id + ':' + G.missions.active.step : '-'} done=${G.missions.done} state=${P.state}`; });
const run = async (name, fn) => {
  if (only && !name.includes(only)) return;
  console.log(`\n=== ${name}`);
  await ev(() => window.__game.debug.prep());
  try { await fn(); } catch (e) { console.log('TEST ERROR', e.message); }
  console.log(await st());
};

await ev(() => (window.__game.debug.newGame(), window.__game.game.endOpening()));
await page.waitForTimeout(500);

await run('walk', async () => {
  const ms = await ev(() => window.__game.debug.sim(3, ['KeyW']));
  console.log('ms/frame (update only):', ms.toFixed(2));
  const ms2 = await ev(() => window.__game.debug.sim(2, ['KeyW', 'ShiftLeft']));
  console.log('sprint ms/frame:', ms2.toFixed(2));
});

await run('dialog+getcar mission1', async () => {
  await ev(() => window.__game.debug.sim(14));
  console.log(await st());
  // enter nearest car
  await ev(() => {
    const G = window.__game, P = G.player;
    let best = null, bd = 1e9;
    for (const v of G.vehicles) { const d = Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z); if (d < bd && v.alive && !v.wreck) { bd = d; best = v; } }
    const d = best.doorPos(); P.char.pos.set(d.x, best.pos.y, d.z);
  });
  await ev(() => window.__game.debug.press('KeyF'));
  await ev(() => window.__game.debug.sim(1.5));
});

await run('drive straight', async () => {
  const r = await ev(() => {
    const G = window.__game, P = G.player;
    // put player on the long beach road heading north
    if (P.vehicle) P.exitVehicle(true);
    P.char.pos.set(-400 + 1.9, 0, 300); P.char.yaw = Math.PI;
    G.debug.car('sports');
    const v = P.vehicle;
    if (!v) return 'no car';
    const out = [];
    for (let i = 0; i < 6; i++) { G.debug.sim(1, ['KeyW']); out.push(`${v.speed.toFixed(1)}m/s y=${v.pos.y.toFixed(2)} hp=${v.health.toFixed(0)}`); }
    return out.join(' | ');
  });
  console.log(r);
});

await run('steer + handbrake drift', async () => {
  const r = await ev(() => {
    const G = window.__game; if (!G.player.vehicle) G.debug.car('sedan'); const v = G.player.vehicle; if (!v) return 'no car';
    const y0 = v.yaw;
    G.debug.sim(1.0, ['KeyW', 'KeyD']);
    const y1 = v.yaw;
    G.debug.sim(0.8, ['KeyW', 'KeyA', 'Space']);
    return `yaw change right=${(y1 - y0).toFixed(2)} skid=${v.skid.toFixed(2)} spd=${v.speed.toFixed(1)} vel=(${v.vel.x.toFixed(1)},${v.vel.z.toFixed(1)})`;
  });
  console.log(r);
  await ev(() => window.__game.debug.sim(2, ['KeyS']));
});

await run('crash into building', async () => {
  const r = await ev(() => {
    const G = window.__game; if (!G.player.vehicle) G.debug.car('sedan'); const v = G.player.vehicle; if (!v) return 'no car';
    // place facing a building
    const b = G.city.grid.items.find((b) => b.kind === 'building' && (b.maxX - b.minX) > 10);
    const cx = (b.minX + b.maxX) / 2, z = b.maxZ + 18;
    v.pos.set(cx, 0.15, z); v.yaw = Math.PI; v.vel.set(0, 0, -25); v.yawRate = 0;
    const h0 = v.health;
    G.debug.sim(2, ['KeyW']);
    return `building maxZ=${b.maxZ.toFixed(1)} carZ=${v.pos.z.toFixed(2)} penetrates=${v.pos.z < b.maxZ} hp ${h0}->${v.health.toFixed(0)} spd=${v.speed.toFixed(1)}`;
  });
  console.log(r);
});

await run('world sim 20s traffic+peds', async () => {
  const ms = await ev(() => window.__game.debug.sim(20, ['KeyW']));
  console.log('ms/frame:', ms.toFixed(2));
  const r = await ev(() => {
    const G = window.__game;
    let moving = 0, nan = 0;
    for (const v of G.traffic.cars) { if (Math.abs(v.speed) > 2) moving++; if (!isFinite(v.pos.x) || !isFinite(v.pos.z)) nan++; }
    let pedsMoving = 0; for (const p of G.pedSys.peds) if (Math.hypot(p.vel.x, p.vel.z) > 0.5) pedsMoving++;
    return `traffic=${G.traffic.cars.size} moving=${moving} nan=${nan} parked=${G.traffic.parked.size} pedsMoving=${pedsMoving}/${G.pedSys.peds.length}`;
  });
  console.log(r);
});

await run('exit car + shoot ped', async () => {
  await ev(() => { const G = window.__game; G.debug.press('KeyF'); G.debug.sim(1); });
  const r = await ev(() => {
    const G = window.__game, P = G.player;
    P.giveWeapon('pistol', 60);
    // put a ped in front of player
    const ped = G.pedSys.peds.find((p) => p.alive && !p.isCop);
    if (!ped) return 'no ped';
    ped.pos.set(P.char.pos.x + Math.sin(P.char.yaw) * 6, P.char.pos.y, P.char.pos.z + Math.cos(P.char.yaw) * 6);
    ped.ai.state = 'walk'; ped.ai.idleT = 10;
    G.cam.yaw = P.char.yaw;
    const h0 = ped.health;
    for (let i = 0; i < 8; i++) { G.debug.click(0); G.debug.sim(0.3); }
    return `ped hp ${h0}->${ped.health.toFixed(0)} alive=${ped.alive} clip=${P.clip.pistol} stars=${G.police.stars} heat=${G.police.heat.toFixed(0)}`;
  });
  console.log(r);
});

await run('police chase 3 stars', async () => {
  const r = await ev(() => {
    const G = window.__game;
    G.police.setStars(3);
    const res = [];
    for (let i = 0; i < 6; i++) { G.debug.sim(4); res.push(`u${G.police.units.length}/c${G.police.cops.size}/hp${G.player.char.health.toFixed(0)}/${G.player.state}`); }
    return res.join(' ');
  });
  console.log(r);
});

await run('respawn after death/bust', async () => {
  const r = await ev(() => {
    const G = window.__game;
    if (G.player.state === 'playing') G.player.char.hurt(500, null, 'test');
    G.debug.sim(6);
    return `state=${G.player.state} stars=${G.police.stars}`;
  });
  console.log(r);
  await page.waitForTimeout(2500);
  await ev(() => window.__game.debug.sim(1));
});

await run('explosion + car fire', async () => {
  const r = await ev(() => {
    const G = window.__game, P = G.player;
    const v = G.vehicles.find((v) => v.alive && !v.mission);
    if (!v) return 'no vehicle';
    v.damage(950, P.char, 'test');
    G.debug.sim(6);
    return `vehicle alive=${v.alive} wreck=${v.wreck} burning=${v.burning.toFixed(1)}`;
  });
  console.log(r);
});

await run('mission 1 complete', async () => {
  const r = await ev(() => {
    const G = window.__game, P = G.player, M = G.missions;
    if (P.vehicle) P.exitVehicle(true);
    if (M.active) M.fail('test', true);
    M.done = 0; M.startStory(0);
    G.debug.sim(14);
    // get car
    let best = null, bd = 1e9;
    for (const v of G.vehicles) { const d = Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z); if (d < bd && v.alive && !v.wreck) { bd = d; best = v; } }
    if (!P.vehicle) P.enterVehicle(best);
    G.debug.sim(0.5);
    const step1 = M.active ? M.active.step : 'none';
    const g = G.city.places.garage;
    P.vehicle.pos.set(g.x, 0.15, g.z); P.vehicle.vel.set(0, 0, 0);
    G.debug.sim(1);
    G.debug.sim(16);
    return `step after car=${step1} done=${M.done} active=${!!M.active} money=${P.money}`;
  });
  console.log(r);
});

await run('mission 2 start at garage', async () => {
  const r = await ev(() => {
    const G = window.__game, P = G.player, M = G.missions;
    if (P.vehicle) G.debug.press('KeyF');
    G.debug.sim(0.5);
    const g = G.city.places.garage;
    P.char.pos.set(g.x, 0.15, g.z);
    G.debug.sim(1);
    const started = !!M.active;
    G.debug.sim(12);
    return `started=${started} step=${M.active ? M.active.step : '-'} dest=${M.active && M.active.dest ? M.active.dest.x.toFixed(0) + ',' + M.active.dest.z.toFixed(0) : '-'}`;
  });
  console.log(r);
});

await run('traffic audit', async () => {
  const r = await ev(() => {
    const G = window.__game, P = G.player;
    if (P.vehicle) P.exitVehicle(true);
    P.char.pos.set(0, 0, -240);
    G.debug.sim(10);
    const samples = { onRoad: 0, offRoad: 0, damaged: 0, stuck: 0, total: 0, avgSpeed: 0 };
    for (let k = 0; k < 15; k++) {
      G.debug.sim(2);
      for (const v of G.traffic.cars) {
        if (!v.ai) continue;
        samples.total++;
        if (G.city.onRoad(v.pos.x, v.pos.z)) samples.onRoad++; else samples.offRoad++;
        if (v.health < v.maxHealth * 0.9) samples.damaged++;
        if (Math.abs(v.speed) < 0.5 && v.ai.blockT > 6) samples.stuck++;
        samples.avgSpeed += Math.abs(v.speed);
      }
    }
    samples.avgSpeed = (samples.avgSpeed / samples.total).toFixed(1);
    return JSON.stringify(samples);
  });
  console.log(r);
});

await run('police chase on street', async () => {
  const r = await ev(() => {
    const G = window.__game, P = G.player;
    if (P.vehicle) P.exitVehicle(true);
    P.char.pos.set(-80 + 1.9, 0, -150);
    G.police.setStars(2);
    const res = [];
    for (let i = 0; i < 8; i++) {
      G.debug.sim(3);
      const ds = G.police.units.map((u) => Math.hypot(u.v.pos.x - P.pos.x, u.v.pos.z - P.pos.z).toFixed(0) + (u.deployed ? 'D' : ''));
      res.push(`[${ds.join(',')}] cops=${G.police.cops.size} hp=${P.char.health.toFixed(0)} ${P.state}`);
      if (P.state !== 'playing') break;
    }
    return res.join('\n');
  });
  console.log(r);
});

await run('render perf info', async () => {
  await page.waitForTimeout(1500);
  console.log(JSON.stringify(await ev(() => window.__game.debug.info())));
  await shot('render');
});

console.log('\n--- errors ---');
console.log(logs.slice(0, 30).join('\n') || 'none');
await browser.close();
