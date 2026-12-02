// The phone menu and the weapon wheel with REAL touch input on an emulated phone (hit-testing included).
// usage: node tools/mobile_phone.mjs ["iPhone 13 landscape"]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const devName = process.argv[2] || 'iPhone 13 landscape';
const dev = devices[devName];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...dev, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const cdp = await ctx.newCDPSession(page);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (fn, a) => page.evaluate(fn, a);
const waitFor = (fn, ms = 15000, arg) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const pts = (list) => list.map((p, i) => ({ x: p[0], y: p[1], id: i, radiusX: 3, radiusY: 3, force: 1 }));
const tStart = (list) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(list) });
const tMove = (list) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(list) });
const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const tap = async (x, y, hold = 60) => { await tStart([[x, y]]); await page.waitForTimeout(hold); await tEnd(); await page.waitForTimeout(120); };
const rect = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
const tapSel = async (sel, hold) => { const c = await rect(sel); if (!c) throw new Error('no element ' + sel); await tap(c[0], c[1], hold); };
// what the finger would actually hit at the centre of an element
const hits = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return false; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === e || e.contains(h)); }, sel);

console.log(`device: ${devName} ${dev.viewport.width}x${dev.viewport.height}`);
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.touch.setEnabled(true); G.police.crime = () => {}; });
await page.waitForTimeout(1500);

// open the phone from the HUD button
await tapSel('.hud-phone');
ok(await waitFor(() => window.__game.state === 'phone'), 'HUD phone button opens the phone');
ok(await hits('[data-a="mode"][data-v="hero"]'), 'mode buttons receive touches (not blocked by the overlay)');
// game modes
await tapSel('[data-a="mode"][data-v="hero"]');
ok(await waitFor(() => { const p = window.__game.powers; return p.god && p.superSpeed && p.superJump; }), 'tap "גיבור־על": hero mode on');
await tapSel('[data-a="mode"][data-v="normal"]');
ok(await waitFor(() => { const p = window.__game.powers; return !p.god && !p.superSpeed; }), 'tap "רגיל": back to normal');
// a power toggle
await tapSel('[data-a="power"][data-v="god"]');
ok(await waitFor(() => window.__game.powers.god), 'tap GOD MODE toggle');
await tapSel('[data-a="power"][data-v="god"]');
ok(await waitFor(() => !window.__game.powers.god), 'tap GOD MODE again turns it off');
// wanted level stars
await tapSel('[data-a="wanted"][data-v="2"]');
ok(await waitFor(() => window.__game.police.stars === 2), 'tap wanted ★★');
await tapSel('[data-a="wanted"][data-v="0"]');
// settings tab (display / camera)
await tapSel('.ph-tabs [data-tab="settings"]');
ok(await waitFor(() => document.querySelector('[data-a="hudscale"]') !== null), 'tab switch by touch (תצוגה)');
await tapSel('[data-a="hudscale"][data-v="1.15"]');
ok(await waitFor(() => window.__game.settings.hudScale === 1.15), 'HUD size "גדול"');
await tapSel('[data-a="mmsize"][data-v="1.3"]');
ok(await waitFor(() => window.__game.settings.mmSize === 1.3), 'minimap size "גדולה"');
await tapSel('[data-a="touchsize"][data-v="1.2"]');
ok(await waitFor(() => window.__game.settings.touchSize === 1.2), 'touch buttons "גדולים"');
await tapSel('[data-a="fp"]');
ok(await waitFor(() => window.__game.settings.firstPerson === true), 'first-person toggle');
await tapSel('[data-a="fp"]');
await tapSel('[data-a="cine"]');
ok(await waitFor(() => window.__game.cam.cine === true), 'cinematic camera toggle');
await tapSel('[data-a="cine"]');
for (const [k, v] of [['hudscale', '1'], ['mmsize', '1'], ['touchsize', '1']]) await tapSel(`[data-a="${k}"][data-v="${v}"]`);
// world tab: weather + time slider by finger
await tapSel('.ph-tabs [data-tab="world"]');
await tapSel('[data-a="weather"][data-v="rain"]');
ok(await waitFor(() => window.__game.weather.mode === 'rain' && window.__game.weather.manual), 'weather "גשם" by touch');
await tapSel('[data-a="weather"][data-v="auto"]');
// scroll the vehicle list with a finger, then order a car
await tapSel('.ph-tabs [data-tab="vehicles"]');
await page.waitForTimeout(1500);
const sc = await ev(() => { const b = document.querySelector('.ph-body'); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.75, b.scrollTop]; });
await tStart([[sc[0], sc[1]]]);
for (let i = 1; i <= 8; i++) { await tMove([[sc[0], sc[1] - i * 22]]); await page.waitForTimeout(16); }
await tEnd();
await page.waitForTimeout(500);
const scrolled = await ev(() => document.querySelector('.ph-body').scrollTop);
ok(scrolled > sc[2] + 40, `vehicle list scrolls with a finger (${sc[2]} → ${scrolled})`);
await tapSel('[data-a="spawn"][data-v="muscle"]');
ok(await waitFor(() => window.__game.player.vehicle && window.__game.player.vehicle.key === 'muscle', 40000), 'tap "הזמן" spawns the car and seats you');
// close by the X
await waitFor(() => window.__game.state === 'playing');
await tapSel('.hud-phone');
await waitFor(() => window.__game.state === 'phone');
await page.waitForTimeout(700); // let the phone finish sliding in before aiming at its X
await tapSel('.ph-x');
ok(await waitFor(() => window.__game.state === 'playing'), 'X closes the phone');
// weapon wheel: long-press the weapon icon, tap a slice
await ev(() => { const G = window.__game; if (G.player.vehicle) G.player.exitVehicle(true); G.debug.sim(0.3); });
await page.waitForTimeout(400);
const wi = await rect('.hud-weapon');
await tap(wi[0], wi[1], 650);
ok(await waitFor(() => window.__game.wheel.on), 'long-press on the weapon icon opens the wheel');
ok(await hits('.ww-s[data-i="5"]'), 'wheel slices receive touches');
await tapSel('.ww-s[data-i="5"]');
ok(await waitFor(() => !window.__game.wheel.on && window.__game.player.cur === 'sniper' && window.__game.timeScale === 1), 'tap a slice equips it and closes the wheel (sniper)');
// pause › settings (the classic settings page)
await tapSel('.tc-pause');
ok(await waitFor(() => window.__game.state === 'paused'), 'pause');
await tapSel('.menu.pause button[data-a="settings"]');
ok(await waitFor(() => document.querySelector('.menu.settings') !== null), 'settings page opens');
const fps0 = await ev(() => window.__game.settings.showFps);
await tapSel('.menu.settings input[data-k="showFps"]');
ok(await waitFor((f) => window.__game.settings.showFps === !f, 5000, fps0), 'settings checkbox toggles by touch');
await tapSel('.menu.settings input[data-k="showFps"]');
await tapSel('.menu.settings button[data-a="back"]');
await tapSel('.menu.pause button[data-a="phone"]');
ok(await waitFor(() => window.__game.state === 'phone'), 'pause › "הטלפון" opens the phone');
await tapSel('.ph-x');
console.log('errors:', errs.length ? errs.slice(0, 5) : 'none');
ok(errs.length === 0, 'no page errors');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
