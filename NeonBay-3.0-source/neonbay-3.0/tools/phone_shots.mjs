// Screenshots of the phone UI tabs (desktop + phone). usage: node tools/phone_shots.mjs [outdir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const out = process.argv[2] || '/tmp/phone';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [name, opts, tabs] of [['d', { viewport: { width: 1280, height: 720 } }, ['powers', 'vehicles', 'weapons', 'world', 'teleport', 'acts', 'char', 'ach', 'settings']], ['m', { ...devices['iPhone 13 landscape'], deviceScaleFactor: 1 }, ['powers', 'vehicles']]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
  await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.gameMinutes = 13 * 60; G.hud.hideBig(); });
  await page.waitForTimeout(2500);
  if (name === 'm') { await page.screenshot({ path: `${out}/${name}-hud.png` }); }
  for (const t of tabs) {
    await page.evaluate((t) => { const G = window.__game; if (G.state !== 'phone') G.phone.open(t); else { G.phone.tab = t; G.phone.render(); } }, t);
    await page.waitForTimeout(t === 'vehicles' ? 2500 : 900);
    await page.screenshot({ path: `${out}/${name}-${t}.png` });
  }
  await page.evaluate(() => window.__game.phone.close());
  // weapon wheel
  await page.evaluate(() => { const G = window.__game; G.wheel.open(); });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${name}-wheel.png` });
  await page.evaluate(() => window.__game.wheel.close(false));
  console.log(name, 'errors:', errs.length ? errs : 'none');
  await ctx.close();
}
await browser.close();
