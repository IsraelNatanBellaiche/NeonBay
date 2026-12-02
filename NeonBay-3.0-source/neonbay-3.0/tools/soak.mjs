// NEON BAY 3.0 — soak test: 30+ minutes of game time of mixed play driven by a scripted player, sampling memory
// and object counts; checks for leaks (JS heap, GPU geometries / textures, scene objects), NaNs and page errors.
// The loop: walk, drive, fly a helicopter / the saucer / a jet, superhero flight, teleports all over the map,
// wanted levels and police chases, gunfights, crowds swelling and shrinking, weather and day / night changes,
// save + load. usage: node tools/soak.mjs [minutes=32]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const MIN = +(process.argv[2] || 32);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.debug.noLoop = true; });
// samples are taken in the same calm state every time (same street, normal mode, no police, default crowd), so the
// counts compare leaks rather than whatever the last episode happened to leave around
const settle = () => page.evaluate(() => {
  const G = window.__game, P = G.player, D = G.debug;
  if (G.state !== 'playing') D.prep();
  G.powers.setMode('normal'); if (P.vehicle) P.exitVehicle(true); if (P.aircraft) P.exitJet(true);
  G.police.setStars(0, true); D.prep();
  G.pedSys.setDensity(G.quality); G.traffic.setDensity(G.quality);
  G.powers.teleport(-120, -165); D.sim(10);
});
const sample = () => page.evaluate(() => {
  const G = window.__game; if (window.gc) window.gc();
  G.renderer.render(G.scene, G.camera); // keep the GPU side honest (uploads / disposals)
  const m = G.renderer.info.memory;
  let objs = 0; G.scene.traverse(() => objs++);
  const bad = G.pedSys.peds.filter((p) => !Number.isFinite(p.pos.x + p.pos.y + p.pos.z)).length + G.vehicles.filter((v) => !Number.isFinite(v.pos.x + v.pos.y + v.pos.z)).length + (Number.isFinite(G.player.pos.x + G.player.pos.y + G.player.pos.z) ? 0 : 1);
  return { t: Math.round(G.time), heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0, geo: m.geometries, tex: m.textures, progs: G.renderer.info.programs.length,
    objs, peds: G.pedSys.peds.length, veh: G.vehicles.length, air: G.air.jets.length, bad, state: G.state, hp: Math.round(G.player.char.health) };
});
// one scripted episode (~60 s of game time); i picks the activity
const episode = (i) => page.evaluate((i) => {
  const G = window.__game, P = G.player, D = G.debug, r = (a, b) => a + Math.random() * (b - a);
  const ms = [];
  // (a browser collects garbage between real frames; this synchronous loop never yields, so collect it here)
  const hp = [];
  const sim = (s, k, m) => { if (G.state !== 'playing') { G.debug.prep(); if (G.player.state !== 'playing') G.game.respawnAfter && G.game.respawnAfter('dead'); } ms.push(D.sim(s, k, m)); hp.push(Math.round(performance.memory.usedJSHeapSize / 1048576)); if (window.gc) window.gc(); };
  D.prep();
  const spots = [[-120, -165], [-410, -20], [140, -860], [200, 200], [-300, 300], [0, 0], [300, -250], [-60, 0]];
  const sp = spots[i % spots.length];
  G.powers.teleport(sp[0] + r(-10, 10), sp[1] + r(-10, 10)); sim(1);
  switch (i % 9) {
    case 0: for (let k = 0; k < 6; k++) sim(5, ['KeyW', k % 2 ? 'KeyA' : 'KeyD']); break;                     // walk around
    case 1: D.car('sports'); for (let k = 0; k < 8; k++) sim(4, ['KeyW', k % 3 ? 'KeyA' : 'KeyD']); if (P.vehicle) P.exitVehicle(true); break; // drive
    case 2: G.air.spawnFor('heli'); sim(4, ['Space']); sim(10, ['KeyW']); sim(6, ['KeyC']); if (P.aircraft) P.exitJet(true); break;          // helicopter
    case 3: G.air.spawnFor('saucer'); sim(3); sim(4, ['Space']); sim(8, ['KeyW', 'ShiftLeft']); sim(4, ['KeyE']); sim(6, ['KeyC']); D.press('KeyF'); sim(4); break; // the saucer
    case 4: G.powers.setMode('hero'); G.powers.takeOff(); sim(3, ['Space']); sim(10, ['KeyW']); G.powers.land(); G.powers.setMode('normal'); sim(6); break; // superhero flight
    case 5: P.giveWeapon('rifle', 300); P.switchTo('rifle'); G.police.setStars(3, true); for (let k = 0; k < 10; k++) sim(3, ['KeyW'], [0]); G.police.setStars(0, true); D.prep(); break; // gunfight + police
    case 6: G.pedSys.target = 95; G.traffic.target = 40; sim(20); G.pedSys.target = 20; G.traffic.target = 10; sim(20); G.pedSys.setDensity(G.quality); G.traffic.setDensity(G.quality); break; // crowds up and down
    case 7: if (G.weather && G.weather.set) G.weather.set(['clear', 'rain', 'storm', 'fog'][i % 4]); G.gameMinutes = (G.gameMinutes + 300) % 1440; for (let k = 0; k < 12; k++) { G.powers.teleport(r(-400, 400), r(-400, 400)); sim(2); } break; // weather, time, teleports
    case 8: { G.game.saveGame(); sim(5); G.air.spawnFor('fighter'); sim(10, ['KeyW']); if (P.aircraft) P.exitJet(true); sim(8); break; }     // save, jet
  }
  ms.sort((a, b) => a - b);
  return { med: +(ms[ms.length >> 1] || 0).toFixed(2), max: +(ms[ms.length - 1] || 0).toFixed(2), heapMax: Math.max(0, ...hp), kind: i % 9 };
}, i);

// memory of the browser processes (renderer + GPU: with SwiftShader the GPU memory lives in system RAM)
const { execSync } = await import('child_process');
const rss = () => { try { return Math.round(execSync("ps -eo rss,comm | awk '/chrome/ {s+=$1} END {print s}'").toString().trim() / 1024); } catch (e) { return -1; } };
await settle();
const S = [await sample()];
S[0].rss = rss();
console.log('start', JSON.stringify(S[0]), new Date().toISOString().slice(11, 19));
const t0 = Date.now();
let i = 0, simMax = 0, simMed = [];
while (true) {
  const e = await episode(i++);
  console.log(`  episode ${i - 1} kind ${e.kind} heapMax ${e.heapMax} MB rss ${rss()} MB`);
  simMax = Math.max(simMax, e.max); simMed.push(e.med);
  if (i % 3 === 0) { await settle(); const s = await sample(); s.rss = rss(); S.push(s); console.log(`ep ${i}`, new Date().toISOString().slice(11, 19), JSON.stringify(s), 'sim', JSON.stringify(e)); if (s.t >= MIN * 60) break; }
  if (Date.now() - t0 > 3.2 * 3600 * 1000) break;
}
const a = S[1] || S[0], z = S[S.length - 1];
const mid = S[Math.floor(S.length / 2)];
console.log('game minutes', (z.t / 60).toFixed(1), 'episodes', i, 'real minutes', ((Date.now() - t0) / 60000).toFixed(1));
ok(z.t >= MIN * 60 * 0.95, `played ${(z.t / 60).toFixed(0)} minutes of game time`);
ok(S.every((s) => s.bad === 0), 'no NaN positions at any sample');
// leaks: compare the second half against the first (warm-up excluded); heap may breathe, but must not climb steadily
const growHeap = z.heap - a.heap, growGeo = z.geo - Math.max(a.geo, mid.geo), growTex = z.tex - Math.max(a.tex, mid.tex);
ok(growHeap < 60, `JS heap stable: ${a.heap} -> ${z.heap} MB (mid ${mid.heap})`);
ok(growGeo < 150, `GPU geometries stable: ${a.geo} -> ${z.geo} (mid ${mid.geo})`);
ok(growTex < 20, `GPU textures stable: ${a.tex} -> ${z.tex} (mid ${mid.tex})`);
ok(z.progs < 140, `shader programs bounded (${z.progs})`);
ok(z.rss - a.rss < 400, `browser memory (RSS) stable: ${a.rss} -> ${z.rss} MB (mid ${mid.rss})`);
const med = simMed.sort((p, q) => p - q)[simMed.length >> 1];
ok(med < 12, `simulation step median ${med} ms (worst episode max ${simMax} ms)`);
console.log('errors', errs.slice(0, 8));
ok(errs.length === 0, 'no page errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
