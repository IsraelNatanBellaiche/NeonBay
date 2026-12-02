// NEON BAY 3.0 — device matrix: small and large phones, tablets, both orientations and a live rotation mid-game.
// For every device, with real touch input: gate -> intro -> menu -> new game -> skip the opening, then checks that
//  · the 3D canvas fills the viewport (and follows a rotation),
//  · every visible touch button sits fully on screen and no two buttons overlap,
//  · the HUD (minimap, money, clock, health) is on screen,
//  · the joystick walks the hero and a drag turns the camera,
//  · driving controls appear in a car and fit too,
//  · the phone opens, fits the screen, and closes,
//  · portrait shows the rotate hint (and pauses); turning the device to landscape hides it and play continues,
//  · no page errors.
// usage: node tools/devices.mjs [shotDir]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const shots = process.argv[2] || '/tmp/devices';
fs.mkdirSync(shots, { recursive: true });
const LIST = ['iPhone SE landscape', 'Galaxy S9+ landscape', 'iPhone 15 Pro Max landscape', 'Pixel 7 landscape', 'iPad Mini landscape', 'iPad Pro 11 landscape', 'Pixel 7'];
const only = process.argv[3];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

for (const devName of LIST) {
  if (only && devName !== only) continue;
  const dev = devices[devName];
  const ctx = await browser.newContext({ ...dev, deviceScaleFactor: Math.min(2, dev.deviceScaleFactor) });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const cdp = await ctx.newCDPSession(page);
  const ev = (fn, a) => page.evaluate(fn, a);
  const waitFor = (fn, ms = 20000, arg) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  let W = dev.viewport.width, H = dev.viewport.height;
  const tag = devName.replace(/[^a-z0-9]+/gi, '_');
  const shot = (n) => page.screenshot({ path: `${shots}/${tag}-${n}.png` });
  const pts = (list) => list.map((p, i) => ({ x: p[0], y: p[1], id: p[2] ?? i, radiusX: 3, radiusY: 3, force: 1 }));
  const tStart = (list) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(list) });
  const tMove = (list) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(list) });
  const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const tap = async (x, y) => { await tStart([[x, y]]); await page.waitForTimeout(60); await tEnd(); };
  const tapSel = async (sel) => {
    const c = await ev((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getBoundingClientRect().width > 0); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    if (!c) throw new Error('no element ' + sel);
    await tap(c[0], c[1]);
  };
  // layout audit: visible touch buttons on screen and not overlapping; HUD pieces on screen
  const audit = () => ev(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return null; } return r; };
    const W = innerWidth, H = innerHeight, off = [], over = [];
    const btns = [...document.querySelectorAll('.touch-layer .tc-btn')].map((e) => [e, vis(e)]).filter((x) => x[1]);
    for (const [e, r] of btns) if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) off.push(e.className + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(','));
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      const a = btns[i][1], b = btns[j][1];
      const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ix > 4 && iy > 4) over.push(btns[i][0].className + ' x ' + btns[j][0].className);
    }
    const hud = {};
    for (const [k, s] of [['minimap', '.mm-wrap'], ['money', '.hud-money'], ['clock', '.hud-clock'], ['bars', '.hud-bars']]) {
      const e = document.querySelector(s); const r = e && vis(e);
      hud[k] = !r ? 'hidden' : r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1 ? 'ok' : 'off ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',');
    }
    const cv = window.__game.canvas.getBoundingClientRect();
    return { n: btns.length, off, over, hud, canvas: [Math.round(cv.width), Math.round(cv.height)], view: [W, H], mode: document.querySelector('.touch-layer').dataset.mode };
  });
  const checkLayout = async (label) => {
    const a = await audit();
    console.log(`  [${label}] ${a.view.join('x')} mode=${a.mode} buttons=${a.n} hud=${JSON.stringify(a.hud)}`);
    ok(Math.abs(a.canvas[0] - a.view[0]) <= 2 && Math.abs(a.canvas[1] - a.view[1]) <= 2, `${devName} ${label}: canvas fills the screen (${a.canvas.join('x')})`);
    ok(a.n >= 3 && a.off.length === 0, `${devName} ${label}: all ${a.n} touch buttons on screen` + (a.off.length ? ' — off: ' + a.off.slice(0, 3).join(' | ') : ''));
    ok(a.over.length === 0, `${devName} ${label}: no overlapping buttons` + (a.over.length ? ' — ' + a.over.slice(0, 3).join(' | ') : ''));
    ok(Object.values(a.hud).every((v) => v === 'ok' || v === 'hidden') && a.hud.minimap === 'ok', `${devName} ${label}: HUD on screen`);
    return a;
  };

  console.log(`\n=== ${devName} ${W}x${H}`);
  await page.goto('file:///home/claude/neonbay/dist/neon-bay.html');
  ok(await waitFor(() => document.querySelector('#boot.ready'), 120000), `${devName}: gate shown`);
  ok(await ev(() => window.__game.touchMode), `${devName}: touch mode`);
  const portrait = H > W;
  await tap(W / 2, H / 2);
  await waitFor(() => document.querySelector('.intro'), 6000);
  await page.waitForTimeout(700);
  if (portrait) {
    ok(await ev(() => document.querySelector('.rotate-hint').classList.contains('on')), `${devName}: portrait shows the rotate hint`);
    await shot('rotate');
    await tapSel('.rotate-hint button');
    await page.waitForTimeout(300);
    ok(await ev(() => !document.querySelector('.rotate-hint').classList.contains('on')), `${devName}: "continue anyway" dismisses it`);
  }
  if (await ev(() => !!document.querySelector('.intro'))) await tap(W / 2, H / 2);
  ok(await waitFor(() => document.querySelector('.menu.main') && !document.querySelector('.intro'), 9000), `${devName}: menu`);
  await page.waitForTimeout(800);
  ok(await ev(() => [...document.querySelectorAll('.menu.main nav button')].every((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1; })), `${devName}: main menu fits`);
  await tapSel('.menu.main button[data-a="new"]');
  ok(await waitFor(() => window.__game.state === 'playing', 9000), `${devName}: new game`);
  await waitFor(() => window.__game.game.cine && window.__game.game.cine.t > 0.8, 30000);
  await ev(() => { const G = window.__game; if (G.game.cine) G.game.endOpening(); G.game.autoStory = 0; if (G.missions.dialog) G.missions.dialog = null; G.hud.hideBig(); G.police.crime = () => {}; G.debug.teleport(-120, -165); });
  await waitFor(() => document.querySelector('.touch-layer').dataset.mode === 'foot', 8000);
  await page.waitForTimeout(900);
  await shot('foot');
  await checkLayout('on foot');

  // joystick + camera drag
  const st = await ev(() => { const r = document.querySelector('.tc-stick').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  const p0 = await ev(() => [window.__game.player.pos.x, window.__game.player.pos.z]);
  await tStart([[st[0], st[1]]]);
  for (let i = 1; i <= 6; i++) { await tMove([[st[0], st[1] - i * 10]]); await page.waitForTimeout(40); }
  // hold for 1.5 s of GAME time: software rendering of a big tablet screen can be so slow that the game's
  // per-frame time step cap turns a fixed real-time wait into a fraction of a second of walking
  const g0 = await ev(() => window.__game.time);
  await waitFor((g0) => window.__game.time - g0 >= 1.5, 30000, g0);
  await tEnd();
  const p1 = await ev(() => [window.__game.player.pos.x, window.__game.player.pos.z]);
  ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 2, `${devName}: joystick walks (${Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(1)} m)`);
  const y0 = await ev(() => window.__game.cam.yaw);
  await tStart([[W * 0.62, H * 0.42]]);
  for (let i = 1; i <= 8; i++) { await tMove([[W * 0.62 + i * Math.max(8, W * 0.02), H * 0.42]]); await page.waitForTimeout(30); }
  await tEnd();
  await page.waitForTimeout(200);
  ok(Math.abs((await ev(() => window.__game.cam.yaw)) - y0) > 0.15, `${devName}: drag turns the camera`);

  // driving layout
  await ev(() => window.__game.debug.car('sedan'));
  await waitFor(() => document.querySelector('.touch-layer').dataset.mode === 'car', 5000);
  await page.waitForTimeout(500);
  await shot('car');
  await checkLayout('in a car');
  await ev(() => { const P = window.__game.player; if (P.vehicle) P.exitVehicle(true); });
  await waitFor(() => document.querySelector('.touch-layer').dataset.mode === 'foot', 5000);

  // the phone
  await tapSel('.hud-phone');
  ok(await waitFor(() => document.querySelector('.phone') && getComputedStyle(document.querySelector('.phone')).display !== 'none' && window.__game.state === 'phone', 5000), `${devName}: phone opens`);
  await page.waitForTimeout(500);
  const pf = await ev(() => { const r = document.querySelector('.phone .ph-card').getBoundingClientRect(); return { fits: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, r: [r.left, r.top, r.right, r.bottom].map(Math.round) }; });
  ok(pf.fits, `${devName}: phone fits the screen ${JSON.stringify(pf.r)}`);
  await shot('phone');
  await tapSel('.phone .ph-x');
  ok(await waitFor(() => window.__game.state === 'playing', 5000), `${devName}: phone closes back to the game`);

  // live rotation (portrait device turned to landscape, landscape phones turned to portrait and back)
  const rot = [H, W];
  // (the game went fullscreen on the first tap, as on Android; the emulator only resizes a normal window)
  await ev(() => { try { if (document.fullscreenElement) return document.exitFullscreen(); } catch (e) { /* ignore */ } });
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: rot[0], height: rot[1] });
  await page.waitForTimeout(900);
  const nowPortrait = rot[1] > rot[0];
  if (nowPortrait) {
    // the hint was dismissed earlier only on the portrait device; a landscape phone turned upright shows it and pauses
    if (!portrait) {
      ok(await ev(() => document.querySelector('.rotate-hint').classList.contains('on') && window.__game.state === 'paused'), `${devName}: turned upright -> rotate hint + pause`);
      await ev(() => { try { if (document.fullscreenElement) return document.exitFullscreen(); } catch (e) { /* ignore */ } });
      await page.setViewportSize({ width: W, height: H });
      await page.waitForTimeout(900);
      ok(await ev(() => !document.querySelector('.rotate-hint').classList.contains('on')), `${devName}: back to landscape -> hint gone`);
      await tapSel('.menu.pause button[data-a="resume"]');
      ok(await waitFor(() => window.__game.state === 'playing', 5000), `${devName}: resume after rotating back`);
      await page.waitForTimeout(600);
      await checkLayout('after rotating back');
    }
  } else {
    W = rot[0]; H = rot[1];
    ok(await ev(() => !document.querySelector('.rotate-hint').classList.contains('on')), `${devName}: landscape -> no rotate hint`);
    await page.waitForTimeout(400);
    await shot('rotated');
    await checkLayout('rotated to landscape');
  }
  ok(errs.length === 0, `${devName}: no page errors` + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
