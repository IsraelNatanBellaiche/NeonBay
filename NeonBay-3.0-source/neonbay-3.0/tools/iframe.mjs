// Runs the game inside sandboxed iframes (like an embedded artifact viewer) and plays through the
// gate -> intro -> menu -> new game -> driving, checking for errors.
// usage: node tools/iframe.mjs   (serves dist/ on :8765)
import { createRequire } from 'module';
import fs from 'fs';
import { spawn } from 'child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dir = '/tmp/sbx';
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync('/home/claude/neonbay/dist/neon-bay.html', `${dir}/game.html`);
const variants = {
  strict: 'allow-scripts',
  viewer: 'allow-scripts allow-same-origin allow-pointer-lock allow-popups allow-forms',
};
for (const [k, sb] of Object.entries(variants)) {
  fs.writeFileSync(`${dir}/${k}.html`, `<!doctype html><html><body style="margin:0;background:#000"><iframe id="f" src="game.html" sandbox="${sb}" allow="fullscreen; gamepad; autoplay" style="border:0;width:100vw;height:100vh"></iframe></body></html>`);
}
const srv = spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
for (const k of Object.keys(variants)) {
  console.log(`\n=== sandbox: ${k} (${variants[k]})`);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`http://127.0.0.1:8765/${k}.html`);
  const fr = page.frameLocator('#f');
  const frame = () => page.frames().find((f) => f.url().includes('game.html'));
  const waitIn = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await frame().evaluate(fn)) return true; } catch (e) { /* not ready */ } await page.waitForTimeout(250); } return false; };
  ok(await waitIn(() => !!document.querySelector('#boot.ready'), 90000), 'gate shown');
  await fr.locator('body').click({ position: { x: 640, y: 360 } });
  ok(await waitIn(() => !!document.querySelector('.intro'), 5000), 'intro starts on click');
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter');
  ok(await waitIn(() => !!document.querySelector('.menu.main') && !document.querySelector('.intro'), 8000), 'intro skipped with Enter -> menu (no accidental new game)');
  ok(await frame().evaluate(() => window.__game.state === 'menu'), 'still in menu');
  await fr.locator('.menu.main button[data-a="new"]').click();
  ok(await waitIn(() => window.__game.state === 'playing', 8000), 'new game starts');
  await waitIn(() => window.__game.game.cine && window.__game.game.cine.t > 0.9, 20000);
  await page.keyboard.press('Space');
  ok(await waitIn(() => !window.__game.game.cine, 5000), 'opening skipped with Space');
  // click into the game (pointer lock may be refused by the sandbox -> must degrade gracefully)
  await page.mouse.click(640, 360);
  await page.waitForTimeout(500);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const moved = await frame().evaluate(() => { const P = window.__game.player; return P.char.vel ? `${P.pos.x.toFixed(1)},${P.pos.z.toFixed(1)}` : '?'; });
  console.log('  player pos after walking:', moved);
  await page.keyboard.press('Escape');
  ok(await waitIn(() => window.__game.state === 'paused', 4000), 'Esc pauses inside iframe');
  await fr.locator('.menu.pause button[data-a="save"]').click();
  await page.waitForTimeout(300);
  const saveTxt = await frame().evaluate(() => document.querySelector('.menu.pause button[data-a="save"]').textContent);
  console.log('  save button says:', saveTxt);
  await fr.locator('.menu.pause button[data-a="resume"]').click();
  ok(await waitIn(() => window.__game.state === 'playing', 4000), 'resume');
  await page.screenshot({ path: `/tmp/sbx/${k}.png` });
  const bad = errs.filter((e) => !/pointer ?lock|requestPointerLock|Fullscreen|Permissions policy/i.test(e));
  ok(bad.length === 0, 'no errors' + (bad.length ? ':\n   ' + bad.slice(0, 6).join('\n   ') : ''));
  await page.close();
}
await browser.close();
srv.kill();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
