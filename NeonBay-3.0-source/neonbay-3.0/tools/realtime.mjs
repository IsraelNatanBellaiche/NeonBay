// NEON BAY 3.0 — real-time endurance run: the real frame loop (update + render every animation frame) driven by
// real keyboard input for a long stretch, cycling walking, driving, a helicopter, the saucer, superhero flight,
// a gunfight with the police, the phone, weather / time changes and saving. Samples every minute: frames per second,
// JS heap, GPU geometries / textures, DOM nodes, renderer memory; fails on page errors or anything that keeps growing.
// (SwiftShader renders on the CPU, so the frame rate here says nothing about a real GPU — it is the trend that counts.)
// usage: node tools/realtime.mjs [minutes=12]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { execSync } = await import('child_process');
const MIN = +(process.argv[2] || 12);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const rss = () => { try { return Math.round(+execSync("ps -eo rss,args | grep chrome | grep -- '--type=renderer' | grep -v grep | awk '{if ($1>m) m=$1} END {print m}'").toString().trim() / 1024); } catch (e) { return -1; } };
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
await page.evaluate(() => {
  const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null);
  G.settings.quality = G.settings.quality || 'medium';
  window.__frames = 0; const f = () => { window.__frames++; requestAnimationFrame(f); }; requestAnimationFrame(f);
});
const cdp = await page.context().newCDPSession(page);
const sample = async () => {
  await page.evaluate(() => window.gc && window.gc());
  const s = await page.evaluate(() => { const G = window.__game, m = G.renderer.info.memory; return { t: Math.round(G.time), frames: window.__frames, heap: Math.round(performance.memory.usedJSHeapSize / 1048576), geo: m.geometries, tex: m.textures, progs: G.renderer.info.programs.length, peds: G.pedSys.peds.length, veh: G.vehicles.length, state: G.state, hp: Math.round(G.player.char.health) }; });
  s.dom = (await cdp.send('Memory.getDOMCounters')).nodes; s.rss = rss(); s.at = Date.now();
  return s;
};
const keys = async (list, ms) => { for (const k of list) await page.keyboard.down(k); await page.waitForTimeout(ms); for (const k of list) await page.keyboard.up(k); };
const ev = (fn, a) => page.evaluate(fn, a).catch((e) => errs.push('evaluate: ' + e.message));
const calm = () => ev(() => { const G = window.__game, P = G.player; if (G.state !== 'playing') { if (G.game.resume) G.game.resume(); } G.debug.prep(); G.powers.setMode('normal'); if (P.vehicle) P.exitVehicle(true); if (P.aircraft) P.exitJet(true); G.police.setStars(0, true); });
const acts = [
  ['walk', async () => { await calm(); await ev(() => window.__game.powers.teleport(-120, -165)); for (let i = 0; i < 6; i++) await keys(['KeyW', i % 2 ? 'KeyA' : 'KeyD', ...(i % 3 ? [] : ['ShiftLeft'])], 5000); }],
  ['drive', async () => { await calm(); await ev(() => window.__game.debug.car('sports')); for (let i = 0; i < 6; i++) await keys(['KeyW', i % 2 ? 'KeyA' : 'KeyD'], 5000); await keys(['KeyF'], 200); }],
  ['helicopter', async () => { await calm(); await ev(() => window.__game.air.spawnFor('heli')); await page.waitForTimeout(1500); await keys(['Space'], 6000); await keys(['KeyW'], 10000); await keys(['KeyC'], 8000); await keys(['KeyF'], 200); }],
  ['saucer', async () => { await calm(); await ev(() => window.__game.air.spawnFor('saucer')); await page.waitForTimeout(6000); await keys(['Space'], 5000); await keys(['KeyW', 'ShiftLeft'], 8000); await keys(['KeyG'], 300); await page.waitForTimeout(3000); await keys(['KeyG'], 300); await keys(['KeyC'], 6000); await keys(['KeyF'], 300); await page.waitForTimeout(3000); }],
  ['superhero', async () => { await calm(); await ev(() => { const G = window.__game; G.powers.setMode('hero'); G.powers.takeOff(); }); await keys(['Space'], 3000); await keys(['KeyW'], 12000); await ev(() => { const G = window.__game; G.powers.land(); G.powers.setMode('normal'); }); await page.waitForTimeout(3000); }],
  ['gunfight', async () => { await calm(); await ev(() => { const G = window.__game, P = G.player; P.giveWeapon('rifle', 300); P.switchTo('rifle'); G.police.setStars(2, true); }); for (let i = 0; i < 8; i++) { await page.mouse.move(480, 270); await page.mouse.down(); await keys(['KeyW'], 1500); await page.mouse.up(); await page.waitForTimeout(500); } await calm(); }],
  ['phone + world', async () => { await calm(); await ev(() => { const G = window.__game; G.phone.open('vehicles'); }); await page.waitForTimeout(2500); await ev(() => { const G = window.__game; G.phone.tab = 'city'; G.phone.render(); }); await page.waitForTimeout(2000); await ev(() => { const G = window.__game; G.phone.close(); if (G.weather && G.weather.set) G.weather.set(['rain', 'storm', 'fog', 'clear'][Math.floor(Math.random() * 4)]); G.gameMinutes = (G.gameMinutes + 360) % 1440; G.game.saveGame(); }); for (let i = 0; i < 4; i++) { await ev(() => window.__game.powers.teleport(-400 + Math.random() * 800, -400 + Math.random() * 800)); await keys(['KeyW'], 4000); } }],
];
const S = [await sample()];
console.log('start', JSON.stringify(S[0]));
const t0 = Date.now(); let i = 0, nextSample = Date.now() + 60000;
while (Date.now() - t0 < MIN * 60000) {
  const [name, fn] = acts[i++ % acts.length];
  const ta = Date.now();
  await fn();
  console.log(`  ${name} ${((Date.now() - ta) / 1000).toFixed(0)} s`);
  if (Date.now() >= nextSample) {
    await calm(); await ev(() => window.__game.powers.teleport(-120, -165)); await page.waitForTimeout(4000);
    const s = await sample(), p = S[S.length - 1];
    s.fps = +((s.frames - p.frames) / ((s.at - p.at) / 1000)).toFixed(1);
    S.push(s); console.log(`min ${((Date.now() - t0) / 60000).toFixed(1)}`, JSON.stringify(s));
    nextSample = Date.now() + 60000;
  }
}
const a = S[1] || S[0], z = S[S.length - 1], mid = S[Math.floor(S.length / 2)];
console.log('real minutes', ((Date.now() - t0) / 60000).toFixed(1), 'game seconds', z.t, 'frames', z.frames);
ok((Date.now() - t0) / 60000 >= MIN * 0.98, `ran ${((Date.now() - t0) / 60000).toFixed(1)} real minutes of continuous real-time play`);
ok(z.frames > S[0].frames + 500, `the frame loop kept running (${z.frames - S[0].frames} frames rendered)`);
ok(S.every((s) => s.state === 'playing' || s.state === 'paused'), 'game stayed in play');
ok(z.heap - Math.min(a.heap, mid.heap) < 60, `JS heap stable: ${a.heap} -> ${z.heap} MB (mid ${mid.heap})`);
ok(z.geo - Math.max(a.geo, mid.geo) < 150, `GPU geometries stable: ${a.geo} -> ${z.geo} (mid ${mid.geo})`);
ok(z.tex - Math.max(a.tex, mid.tex) < 25, `GPU textures stable: ${a.tex} -> ${z.tex} (mid ${mid.tex})`);
ok(z.dom - Math.max(a.dom, mid.dom) < 400, `DOM nodes stable: ${a.dom} -> ${z.dom} (mid ${mid.dom})`);
ok(z.rss - Math.max(a.rss, mid.rss) < 300, `renderer memory stable: ${a.rss} -> ${z.rss} MB (mid ${mid.rss})`);
console.log('fps per minute (SwiftShader, CPU rendering):', S.slice(1).map((s) => s.fps).join(' '));
console.log('errors', errs.slice(0, 8));
ok(errs.length === 0, 'no page errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
