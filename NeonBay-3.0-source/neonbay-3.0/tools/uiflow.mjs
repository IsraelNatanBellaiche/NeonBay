// End-to-end UI flow, exactly as a player sees it (no ?test):
// gate -> studio intro (skip) -> menus -> new game -> opening (Esc skip) -> pause/map/save -> quit -> continue
// usage: node tools/uiflow.mjs [url] [shotDir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] || 'file:///home/claude/neonbay/dist/neon-bay.html';
const shots = process.argv[3] || '/tmp/uiflow';
fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const ev = (fn, a) => page.evaluate(fn, a);
const waitFor = (fn, ms = 20000) => page.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);
const shot = (n) => page.screenshot({ path: `${shots}/${n}.png` });

await page.goto(url);
ok(await waitFor(() => document.querySelector('#boot.ready'), 90000), 'gate shown after loading');
await page.waitForTimeout(500);
await shot('01-gate');
await page.keyboard.press('Space');
ok(await waitFor(() => document.querySelector('.intro.s1'), 5000), 'studio intro starts on key press');
// skip right away: on a software renderer (~1 fps) the whole intro can play out during a screenshot
await page.waitForTimeout(250);
await page.keyboard.press('Space');
await shot('02-intro');
ok(await waitFor(() => !document.querySelector('.intro') && document.querySelector('.menu.main'), 20000), 'intro skippable -> main menu');
ok(await ev(() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none' || b.classList.contains('hide') || +getComputedStyle(b).opacity === 0; }), 'boot screen hidden');
ok(await ev(() => window.__game.state === 'menu' && window.__game.ui.cur === 'main'), 'state=menu ui=main');
await page.waitForTimeout(1500);
ok(await ev(() => window.__game.audio.menuOn === true), 'title theme playing');
await shot('03-menu');

// keyboard navigation
const focused = () => ev(() => { const a = document.querySelector('.menu .focus, .menu button.sel, .menu button:focus'); return a ? a.dataset.a : null; });
const f0 = await focused();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(150);
const f1 = await focused();
ok(f0 !== f1 && f1, `arrow keys move focus (${f0} -> ${f1})`);

// settings: FOV slider + Esc back
await page.click('.menu.main button[data-a="settings"]');
ok(await waitFor(() => document.querySelector('.menu.settings'), 3000), 'settings opens');
await ev(() => { const r = document.querySelector('.menu.settings input[data-k="fov"]'); r.value = '74'; r.dispatchEvent(new Event('input', { bubbles: true })); });
ok(await ev(() => window.__game.settings.fov === 74), 'FOV setting applies');
ok(await ev(() => { const c = document.querySelector('.menu.settings input[data-k="sandbox"]'); return !!c && c.checked; }), 'free-play toggle present and on by default');
await shot('04-settings');
await page.keyboard.press('Escape');
ok(await waitFor(() => document.querySelector('.menu.main'), 3000), 'Esc returns to main menu');

// credits
await page.click('.menu.main button[data-a="credits"]');
ok(await waitFor(() => document.querySelector('.menu.credits'), 3000), 'credits opens');
await page.waitForTimeout(600);
await shot('05-credits');
ok(await ev(() => /ישראל בלעיש/.test(document.querySelector('.menu.credits').textContent) && !!document.querySelector('.menu.credits img')), 'credits show author name + photo');
ok(await ev(() => { const t = document.querySelector('.menu.credits').textContent; return /MakeHuman/.test(t) && /mocap\.cs\.cmu\.edu/.test(t) && /NSF EIA-0196217/.test(t); }), 'credits name the people assets (MakeHuman) and carry the CMU motion-capture acknowledgment');
await page.keyboard.press('Escape');
ok(await waitFor(() => document.querySelector('.menu.main'), 3000), 'credits -> back');

// controls
await page.click('.menu.main button[data-a="controls"]');
ok(await waitFor(() => document.querySelector('.menu.controls'), 3000), 'controls opens');
await page.click('.menu.controls button[data-a="back"]');
ok(await waitFor(() => document.querySelector('.menu.main'), 3000), 'controls -> back');

// new game -> opening cinematic
await page.click('.menu.main button[data-a="new"]');
ok(await waitFor(() => window.__game.state === 'playing' && window.__game.game.cine, 8000), 'new game starts opening cinematic');
ok(await ev(() => window.__game.audio.menuOn === false), 'title theme stops in game');
await waitFor(() => window.__game.game.cine && window.__game.game.cine.t > 1.6, 30000);
await shot('06-opening');
await page.keyboard.press('Escape');
ok(await waitFor(() => !window.__game.game.cine, 4000), 'Esc skips the opening');
await page.waitForTimeout(400);
ok(await ev(() => window.__game.state === 'playing' && window.__game.ui.cur !== 'pause'), 'skipping does not also pause the game');
ok(await waitFor(() => window.__game.missions.active && window.__game.missions.active.def.id === 'm1', 15000), 'mission 1 starts automatically');
await page.waitForTimeout(1200);
await shot('07-ingame');

// pause / resume
await page.keyboard.press('Escape');
ok(await waitFor(() => window.__game.state === 'paused' && window.__game.ui.cur === 'pause', 4000), 'Esc pauses');
await shot('08-pause');
await page.click('.menu.pause button[data-a="resume"]');
ok(await waitFor(() => window.__game.state === 'playing', 4000), 'resume works');

// map
await page.waitForTimeout(300);
await page.keyboard.press('KeyM');
ok(await waitFor(() => window.__game.state === 'map', 4000), 'M opens map');
await page.waitForTimeout(500);
await shot('09-map');
await page.keyboard.press('Escape');
ok(await waitFor(() => window.__game.state === 'playing', 4000), 'Esc closes map');

// save + quit -> continue
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await waitFor(() => window.__game.state === 'paused', 4000);
await page.click('.menu.pause button[data-a="save"]');
await page.waitForTimeout(300);
ok(await ev(() => /נשמר/.test(document.querySelector('.menu.pause button[data-a="save"]').textContent)), 'save game');
await page.click('.menu.pause button[data-a="quit"]');
ok(await waitFor(() => document.querySelector('.menu.confirm'), 3000), 'quit asks for confirmation');
await page.click('.menu.confirm button[data-a="y"]');
ok(await waitFor(() => window.__game.state === 'menu' && document.querySelector('.menu.main button[data-a="continue"]'), 6000), 'back at menu with Continue');
await page.waitForTimeout(800);
ok(await ev(() => window.__game.audio.menuOn === true), 'title theme resumes in menu');
await page.click('.menu.main button[data-a="continue"]');
ok(await waitFor(() => window.__game.state === 'playing', 6000), 'continue loads the save');
ok(await ev(() => !window.__game.game.cine), 'continue skips the opening');
await page.waitForTimeout(1500);
await shot('10-continued');

// reset progress from the in-game settings
await page.keyboard.press('Escape');
await waitFor(() => window.__game.state === 'paused', 4000);
await page.click('.menu.pause button[data-a="settings"]');
await waitFor(() => document.querySelector('.menu.settings'), 3000);
await page.click('.menu.settings button[data-a="reset"]');
ok(await waitFor(() => document.querySelector('.menu.confirm'), 3000), 'reset asks for confirmation');
await page.click('.menu.confirm button[data-a="y"]');
ok(await waitFor(() => document.querySelector('.menu.settings'), 3000) && await ev(() => !window.__game.game.hasSave()), 'reset progress clears the save');
await page.keyboard.press('Escape');
ok(await waitFor(() => window.__game.ui.cur === 'pause', 3000), 'settings -> back to pause');
await page.click('.menu.pause button[data-a="resume"]');
ok(await waitFor(() => window.__game.state === 'playing', 4000), 'resume after reset');

const cleaned = errs.filter((e) => !/pointer ?lock|requestPointerLock|Fullscreen/i.test(e));
ok(cleaned.length === 0, 'no page errors' + (cleaned.length ? ':\n  ' + cleaned.slice(0, 8).join('\n  ') : ''));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
