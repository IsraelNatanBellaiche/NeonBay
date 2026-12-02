// Touch controls for the fighter jet on an emulated phone. usage: node tools/mobile_jet.mjs [device]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const devName = process.argv[2] || 'iPhone 13 landscape';
const dev = devices[devName];
fs.mkdirSync('/tmp/mjet', { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...dev, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const cdp = await ctx.newCDPSession(page);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (fn, a) => page.evaluate(fn, a);
const W = dev.viewport.width, H = dev.viewport.height;
const pts = (list) => list.map((p, i) => ({ x: p[0], y: p[1], id: p[2] ?? i, radiusX: 3, radiusY: 3, force: 1 }));
const tStart = (l) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(l) });
const tMove = (l) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(l) });
const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const tap = async (x, y) => { await tStart([[x, y]]); await page.waitForTimeout(60); await tEnd(); };
const center = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
const tapSel = async (sel) => { const c = await center(sel); if (!c) throw new Error('no element ' + sel); await tap(c[0], c[1]); };
const waitFor = (fn, ms = 10000) => page.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);

await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.clearSubtitle(); });
await waitFor(() => document.querySelector('.touch-layer').dataset.mode === 'foot');
// pause menu -> fighter jet
await tapSel('.tc-pause');
ok(await waitFor(() => window.__game.state === 'paused'), 'pause');
ok(await ev(() => !!document.querySelector('.menu.pause button[data-a="jet"]')), 'pause menu offers a fighter jet');
await tapSel('.menu.pause button[data-a="jet"]');
ok(await waitFor(() => !!window.__game.player.aircraft && document.querySelector('.touch-layer').dataset.mode === 'jet', 8000), 'jet delivered, jet controls shown');
await ev(() => { const j = window.__game.player.aircraft; j.pos.set(-440, 150, 200); j.yaw = Math.PI; j.pitch = 0; j.speed = 60; });
await page.waitForTimeout(800);
await page.screenshot({ path: '/tmp/mjet/jet-touch.png' });
// throttle up with the gas pedal
const thr0 = await ev(() => window.__game.player.aircraft.throttle);
const gas = await center('.tc-jet .tc-gas');
await tStart([[gas[0], gas[1], 1]]);
await page.waitForTimeout(1200);
await tEnd();
const thr1 = await ev(() => window.__game.player.aircraft.throttle);
ok(thr1 > thr0 + 0.05, `gas pedal raises thrust (${thr0.toFixed(2)} -> ${thr1.toFixed(2)})`);
// stick up -> nose up
await tStart([[110, H - 90, 3]]);
for (let i = 1; i <= 5; i++) { await tMove([[110, H - 90 - i * 12, 3]]); await page.waitForTimeout(30); }
await page.waitForTimeout(500);
const pitch = await ev(() => ({ p: window.__game.player.aircraft.pitch, inp: window.__game.player.aircraft.input.pitch }));
await tEnd();
ok(pitch.inp > 0.5 && pitch.p > 0.05, `stick up pitches the nose up (${pitch.p.toFixed(2)})`);
// cannon (hold), missiles, bombs
await ev(() => { const G = window.__game; G.__shots = 0; const f = G.air.fireCannon.bind(G.air); G.air.fireCannon = (j, s) => { if (j.cd.cannon <= 0) G.__shots++; return f(j, s); }; });
const can = await center('.tc-cannon');
await tStart([[can[0], can[1], 4]]);
await page.waitForTimeout(900);
await tEnd();
ok(await ev(() => window.__game.__shots >= 2), 'holding the cannon button fires a burst (' + await ev(() => window.__game.__shots) + ' rounds)');
await tapSel('.tc-missile');
await page.waitForTimeout(200);
ok(await ev(() => window.__game.player.aircraft.m.missiles.some((m) => !m.visible)), 'missile button launches a missile');
await tapSel('.tc-bomb');
await page.waitForTimeout(200);
ok(await ev(() => window.__game.air.bombs.length > 0 || window.__game.player.aircraft.m.bombs.some((m) => !m.visible)), 'bomb button drops a bomb');
// eject
await tapSel('.tc-eject');
ok(await waitFor(() => !window.__game.player.aircraft && window.__game.player.char.chute, 4000), 'eject button bails out with a parachute');
await page.waitForTimeout(600);
await page.screenshot({ path: '/tmp/mjet/chute-touch.png' });
ok(await ev(() => document.querySelector('.touch-layer').dataset.mode === 'foot'), 'back to on-foot controls');
ok(errs.length === 0, 'no errors' + (errs.length ? ':\n  ' + errs.slice(0, 6).join('\n  ') : ''));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
