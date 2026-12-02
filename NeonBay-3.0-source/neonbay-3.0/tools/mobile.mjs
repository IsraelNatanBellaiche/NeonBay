// Phone playthrough with real touch input (CDP touch events) on an emulated device.
// usage: node tools/mobile.mjs ["iPhone 13 landscape"] [shotDir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const devName = process.argv[2] || 'iPhone 13 landscape';
const shots = process.argv[3] || '/tmp/mobile';
fs.mkdirSync(shots, { recursive: true });
const dev = devices[devName];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ ...dev, deviceScaleFactor: Math.min(2, dev.deviceScaleFactor) });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const cdp = await ctx.newCDPSession(page);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (fn, a) => page.evaluate(fn, a);
const waitFor = (fn, ms = 20000, arg) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const shot = (n) => page.screenshot({ path: `${shots}/${n}.png` });
const W = dev.viewport.width, H = dev.viewport.height;
// touch helpers (CDP: every event lists all fingers currently down)
const pts = (list) => list.map((p, i) => ({ x: p[0], y: p[1], id: p[2] ?? i, radiusX: 3, radiusY: 3, force: 1 }));
const tStart = (list) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(list) });
const tMove = (list) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(list) });
const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const tap = async (x, y) => { await tStart([[x, y]]); await page.waitForTimeout(60); await tEnd(); };
const center = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
const tapSel = async (sel) => { const c = await center(sel); if (!c) throw new Error('no element ' + sel); await tap(c[0], c[1]); };
const mode = () => ev(() => document.querySelector('.touch-layer').dataset.mode);

console.log(`device: ${devName} ${W}x${H}`);
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html');
ok(await waitFor(() => document.querySelector('#boot.ready'), 90000), 'gate shown');
ok(await ev(() => document.documentElement.classList.contains('touch') && window.__game.touchMode), 'touch mode detected');
ok(await ev(() => /גע במסך/.test(document.querySelector('#boot .press').textContent)), 'gate says "touch the screen"');
await page.waitForTimeout(400);
await shot('01-gate');
await tap(W / 2, H / 2);
ok(await waitFor(() => document.querySelector('.intro.s1'), 6000), 'intro starts on tap');
await page.waitForTimeout(900);
await shot('02-intro');
await tap(W / 2, H / 2);
ok(await waitFor(() => document.querySelector('.menu.main') && !document.querySelector('.intro'), 8000), 'tap skips intro -> menu');
await page.waitForTimeout(1500);
await shot('03-menu');
const fit = await ev(() => { const bs = [...document.querySelectorAll('.menu.main nav button, .menu.main .logo')]; return bs.every((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }); });
ok(fit, 'main menu fits the screen');

await tapSel('.menu.main button[data-a="controls"]');
ok(await waitFor(() => document.querySelector('.menu.controls'), 4000), 'controls screen');
ok(await ev(() => /ג׳ויסטיק/.test(document.querySelector('.menu.controls').textContent)), 'controls screen explains touch controls');
await page.waitForTimeout(300);
await shot('04-controls');
await tapSel('.menu.controls button[data-a="back"]');
await waitFor(() => document.querySelector('.menu.main'), 4000);
await tapSel('.menu.main button[data-a="settings"]');
ok(await waitFor(() => document.querySelector('.menu.settings'), 4000), 'settings screen');
await page.waitForTimeout(300);
await shot('05-settings');
const setFit = await ev(() => { const r = document.querySelector('.menu.settings nav').getBoundingClientRect(); return r.bottom <= innerHeight + 1; });
ok(setFit, 'settings fit (back button on screen)');
await tapSel('.menu.settings button[data-a="back"]');
await waitFor(() => document.querySelector('.menu.main'), 4000);

// new game -> opening -> tap to skip
await tapSel('.menu.main button[data-a="new"]');
ok(await waitFor(() => window.__game.state === 'playing' && window.__game.game.cine, 8000), 'new game -> opening');
await waitFor(() => window.__game.game.cine && window.__game.game.cine.t > 1.0, 30000);
await tap(W / 2, H / 2);
ok(await waitFor(() => !window.__game.game.cine, 5000), 'tap skips opening');
// mission 1 intro dialog: tap through cutscene lines if any
for (let i = 0; i < 14 && (await mode()) !== 'foot'; i++) { await tap(W / 2, H * 0.4); await page.waitForTimeout(500); }
ok((await mode()) === 'foot', 'on-foot controls visible');
await page.waitForTimeout(600);
await shot('06-foot');

// stick: walk forward
const p0 = await ev(() => { const P = window.__game.player; return [P.pos.x, P.pos.z]; });
await tStart([[110, H - 90]]);
for (let i = 1; i <= 6; i++) { await tMove([[110, H - 90 - i * 12]]); await page.waitForTimeout(40); }
await page.waitForTimeout(1600);
const run = await ev(() => ({ mx: window.__game.input.touch.mx, my: window.__game.input.touch.my, sprint: !!window.__game.input.touch.btn.sprint }));
await shot('07-stick');
await tEnd();
const p1 = await ev(() => { const P = window.__game.player; return [P.pos.x, P.pos.z]; });
const walked = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
console.log(`  stick my=${run.my.toFixed(2)} sprint=${run.sprint} walked=${walked.toFixed(1)}m`);
ok(run.my > 0.8 && walked > 3, 'joystick moves the hero');
ok(await ev(() => window.__game.input.touch.my === 0 && window.__game.input.touch.mx === 0), 'stick resets on release');

// look: drag on the right side
const y0 = await ev(() => window.__game.cam.yaw);
await tStart([[W * 0.62, H * 0.45]]);
for (let i = 1; i <= 8; i++) { await tMove([[W * 0.62 + i * 14, H * 0.45]]); await page.waitForTimeout(30); }
await tEnd();
await page.waitForTimeout(200);
const y1 = await ev(() => window.__game.cam.yaw);
console.log(`  camera yaw ${y0.toFixed(2)} -> ${y1.toFixed(2)}`);
ok(Math.abs(y1 - y0) > 0.2, 'drag rotates the camera');

// fire button (punch) + weapon icon cycles
await tapSel('.tc-fire');
await page.waitForTimeout(200);
ok(await ev(() => window.__game.player.char.punchT !== undefined), 'fire button punches');
await ev(() => { const P = window.__game.player; P.giveWeapon('pistol', 24); P.giveWeapon('smg', 60); P.switchTo('fists'); });
await page.waitForTimeout(200);
await tapSel('.hud-weapon');
await page.waitForTimeout(200);
ok(await ev(() => window.__game.player.cur !== 'fists'), 'tapping the weapon icon switches weapon');
const clip0 = await ev(() => { const P = window.__game.player; return P.clip[P.cur]; });
await tapSel('.tc-fire');
await page.waitForTimeout(250);
ok(await ev((c) => { const P = window.__game.player; return P.clip[P.cur] < c; }, clip0), 'fire button shoots');

// car: stand next to one and use the car button
await ev(() => {
  const G = window.__game, P = G.player;
  let best = null, bd = 1e9;
  for (const v of G.vehicles) { if (!v.alive || v.wreck || v.driver) continue; const d = Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z); if (d < bd) { bd = d; best = v; } }
  const d = best.doorPos(); P.char.pos.set(d.x, best.pos.y, d.z);
});
ok(await waitFor(() => document.querySelector('.tc-enter.near'), 4000), 'car button lights up next to a car');
await page.waitForTimeout(300);
await shot('08-near-car');
await tapSel('.tc-enter');
ok(await waitFor(() => window.__game.player.vehicle && document.querySelector('.touch-layer').dataset.mode === 'car', 6000), 'car button enters the car');
await page.waitForTimeout(700);
await shot('09-car');
// gas + steer together (two fingers)
const gas = await center('.tc-gas');
await ev(() => { const P = window.__game.player; const v = P.vehicle; v.yaw = Math.atan2(-v.pos.x, -v.pos.z); });
await tStart([[gas[0], gas[1], 1]]);
await tStart([[gas[0], gas[1], 1], [110, H - 90, 2]]);
await tMove([[gas[0], gas[1], 1], [140, H - 90, 2]]);
await page.waitForTimeout(2500);
const drive = await ev(() => { const v = window.__game.player.vehicle; return { spd: v.speed, steer: v.input.steer, thr: v.input.throttle }; });
await shot('10-driving');
await tEnd();
console.log(`  driving speed=${drive.spd.toFixed(1)}m/s steer=${drive.steer.toFixed(2)} throttle=${drive.thr}`);
ok(drive.spd > 4 && drive.thr > 0.5, 'gas pedal drives');
ok(drive.steer > 0.2, 'stick steers while the gas is held');
// brake pedal slows down
await tStart([[...(await center('.tc-brake'))]]);
await page.waitForTimeout(1200);
const brakeThr = await ev(() => window.__game.player.vehicle.input.throttle);
await tEnd();
ok(brakeThr < 0, 'brake pedal brakes / reverses');
// exit
await tapSel('.tc-exit');
ok(await waitFor(() => !window.__game.player.vehicle && document.querySelector('.touch-layer').dataset.mode === 'foot', 5000), 'exit button leaves the car');

// minimap -> map, pinch zoom, close
await page.waitForTimeout(400);
await tapSel('.mm-wrap');
ok(await waitFor(() => window.__game.state === 'map', 4000), 'tapping the minimap opens the map');
await page.waitForTimeout(600);
const mc = await center('.bigmap canvas');
await tStart([[mc[0] - 30, mc[1], 1], [mc[0] + 30, mc[1], 2]]);
for (let i = 1; i <= 5; i++) { await tMove([[mc[0] - 30 - i * 12, mc[1], 1], [mc[0] + 30 + i * 12, mc[1], 2]]); await page.waitForTimeout(30); }
await tEnd();
await tap(mc[0] + 20, mc[1] - 20);
await page.waitForTimeout(300);
ok(await ev(() => !!window.__game.waypoint), 'tap on the map sets a waypoint');
await shot('11-map');
await tapSel('.map-close');
ok(await waitFor(() => window.__game.state === 'playing', 4000), 'close button returns to the game');

// pause button
await page.waitForTimeout(300);
await tapSel('.tc-pause');
ok(await waitFor(() => window.__game.state === 'paused', 4000), 'pause button pauses');
await page.waitForTimeout(300);
await shot('12-pause');
const pauseFit = await ev(() => { const bs = [...document.querySelectorAll('.menu.pause button')]; return bs.every((b) => { const r = b.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= -1; }); });
ok(pauseFit, 'pause menu fits');
await tapSel('.menu.pause button[data-a="resume"]');
ok(await waitFor(() => window.__game.state === 'playing', 4000), 'resume');

// portrait warning (leave the fullscreen the first tap requested, or the window cannot be resized)
await ev(() => document.fullscreenElement && document.exitFullscreen());
await page.waitForTimeout(300);
await page.setViewportSize({ width: H, height: W });
ok(await waitFor(() => document.querySelector('.rotate-hint.on'), 4000), 'portrait shows the rotate hint');
ok(await ev(() => window.__game.state === 'paused'), 'game pauses in portrait');
await page.waitForTimeout(400);
await shot('13-portrait');
await page.setViewportSize({ width: W, height: H });
ok(await waitFor(() => !document.querySelector('.rotate-hint.on'), 4000), 'landscape hides the rotate hint');
await page.waitForTimeout(300);
await tapSel('.menu.pause button[data-a="resume"]');
await waitFor(() => window.__game.state === 'playing', 4000);

const q = await ev(() => ({ q: window.__game.activeQuality, pr: window.__game.pixelRatio, shadows: window.__game.sky.sun.castShadow, bloom: window.__game.useBloom }));
console.log('  quality:', JSON.stringify(q));
const bad = errs.filter((e) => !/pointer ?lock|Fullscreen|orientation/i.test(e));
ok(bad.length === 0, 'no errors' + (bad.length ? ':\n   ' + bad.slice(0, 8).join('\n   ') : ''));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
