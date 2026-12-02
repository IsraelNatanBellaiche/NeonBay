// Screenshots of the aircraft collection. usage: node tools/air_shots.mjs [outdir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/air';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
const ev = (fn, a) => page.evaluate(fn, a);
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.show(false); G.police.crime = () => {}; G.gameMinutes = 13 * 60; });
const types = ['heli', 'attackheli', 'saucer', 'drone', 'privatejet', 'airliner', 'vtol', 'fighter'];
for (const t of types) {
  await ev((t) => {
    const G = window.__game, P = G.player;
    if (P.aircraft) P.exitJet(true);
    for (const j of [...G.air.jets]) if (j !== P.aircraft && !j.keep && Math.hypot(j.pos.x + 60, j.pos.z - 60) < 60) { j.dispose(); G.air.jets.splice(G.air.jets.indexOf(j), 1); }
    const a = G.air.make(t, -60, 60, 0.6, {});
    a.pos.y = Math.max(a.pos.y, (G.city.groundHeight(-60, 60)) + a.gearH);
    a.sync(0.016);
    const L = Math.max(4, a.t.l);
    const T = G.camera.position.constructor;
    G.cam.override = { pos: new T(-60 + L * 0.9, a.pos.y + L * 0.35, 60 + L * 0.55), look: new T(-60, a.pos.y, 60), fov: 55 };
    window.__cur = a;
  }, t);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${out}/${t}.png` });
  await ev(() => { const G = window.__game; const a = window.__cur; a.dispose(); G.air.jets.splice(G.air.jets.indexOf(a), 1); });
}
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
