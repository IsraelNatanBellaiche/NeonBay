// The flying saucer, end to end: the parked one on treasure island (walk up, F, fly, land, out, back in),
// and on a phone: summon it from the phone menu by touch, take off / climb / fly / land with the touch buttons.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const boot = async (ctxOpts) => {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
  await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {}; G.gameMinutes = 12 * 60; });
  return { ctx, page, errs, ev: (fn, a) => page.evaluate(fn, a) };
};
{
  const { ctx, errs, ev } = await boot({ viewport: { width: 1000, height: 600 } });
  const r = await ev(() => {
    const G = window.__game, P = G.player;
    // arrive like a player does: the phone teleport drops you on the island
    const T = G.world2 && G.world2.isl ? G.world2.isl.treasure : null;
    const spot = G.phone.places().find((p) => /מטמון/.test(p.name || p.n || '')) || null;
    if (spot) G.powers.teleport(spot.x, spot.z, spot.y); else if (T) G.powers.teleport(T.x, T.z);
    G.debug.sim(1.5);
    const u = G.air.jets.find((j) => j.type === 'saucer' && j.keep && !j.driver);
    if (!u) return { err: 'no parked saucer after arriving on the island', spot: !!spot };
    const out = { at: [u.pos.x.toFixed(0), u.pos.y.toFixed(2), u.pos.z.toFixed(0)], ground: G.city.groundHeight(u.pos.x, u.pos.z).toFixed(2), visible: u.mesh.visible && !!u.mesh.parent, grounded: u.grounded };
    // walk up to it
    P.char.pos.set(u.pos.x + 5, G.city.groundHeight(u.pos.x + 5, u.pos.z), u.pos.z); G.debug.sim(0.5);
    out.prompt = !!G.air.nearJet(P.char.pos);
    G.debug.press('KeyF'); G.debug.sim(0.4);
    out.inside = P.aircraft === u;
    if (!out.inside) return out;
    const y0 = u.pos.y; G.debug.sim(3, ['Space']); out.climb = +(u.pos.y - y0).toFixed(1);
    const p1 = u.pos.clone(); G.debug.sim(2, ['KeyW']); out.fwd = +p1.distanceTo(u.pos).toFixed(1);
    const yw = u.yaw; G.debug.sim(1, ['KeyA']); out.turn = +(u.yaw - yw).toFixed(2);
    out.cam = +G.camera.position.distanceTo(u.pos).toFixed(1);
    out.lights = u.m.rotor ? u.m.rotor.children.length : 0;
    for (let i = 0; i < 40 && !u.grounded; i++) G.debug.sim(0.5, ['KeyC']);
    out.landed = u.grounded;
    G.debug.press('KeyF'); G.debug.sim(0.5); out.out = !P.aircraft;
    G.debug.press('KeyF'); G.debug.sim(0.5); out.again = P.aircraft === u;
    return out;
  });
  console.log('island saucer', JSON.stringify(r));
  ok(!r.err && r.visible, 'parked saucer on treasure island exists and is drawn');
  ok(r.prompt && r.inside, 'walking up and pressing F boards it');
  ok(r.climb > 10, `it climbs with Space (${r.climb} m)`);
  ok(r.fwd > 20, `flies forward with W (${r.fwd} m)`);
  ok(Math.abs(r.turn) > 0.5, `turns with A (${r.turn})`);
  ok(r.cam < 40, `camera follows (${r.cam} m)`);
  ok(r.landed && r.out && r.again, 'lands with C, F out, F back in');
  ok(errs.length === 0, 'no page errors (desktop) ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}
{
  const { ctx, page, errs, ev } = await boot({ ...devices['iPhone 13 landscape'] });
  const cdp = await ctx.newCDPSession(page);
  const touch = async (x, y, type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const tap = async (sel, hold = 80) => {
    const c = await ev((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
    if (!c) return false;
    await touch(c[0], c[1], 'touchStart'); await page.waitForTimeout(hold); await touch(c[0], c[1], 'touchEnd'); await page.waitForTimeout(200);
    return true;
  };
  await ev(() => { const G = window.__game; G.debug.teleport(-60, 0); G.debug.sim(0.5); });
  await page.waitForTimeout(1500);
  ok(await tap('.hud-phone'), 'phone button tapped');
  await page.waitForFunction(() => window.__game.state === 'phone', null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
  await tap('.phone .ph-tabs button[data-tab="vehicles"]');
  await page.waitForTimeout(400);
  await tap('.phone [data-a="cat"][data-v="air"]');
  await page.waitForTimeout(400);
  ok(await tap('.phone [data-a="spawn"][data-v="saucer"]'), 'tapped "הזמן" on the saucer');
  const seated = await page.waitForFunction(() => { const P = window.__game.player; return window.__game.state === 'playing' && P.aircraft && P.aircraft.type === 'saucer'; }, null, { timeout: 40000 }).then(() => true, () => false);
  ok(seated, 'phone: the saucer arrives and you are aboard');
  if (seated) {
    await page.waitForTimeout(800);
    const ui = await ev(() => { const L = document.querySelector('.touch-layer'); return { mode: L.dataset.mode, ud: L.dataset.ud, up: !!document.querySelector('.tc-ud [data-b="up"], .tc-ud .up, .tc-ud button'), }; });
    console.log('touch ui', JSON.stringify(ui));
    ok(ui.mode === 'jet' && ui.ud === 'true', 'touch: up / down buttons shown for the saucer');
    // hold "up" with a real touch
    const upSel = await ev(() => { const b = [...document.querySelectorAll('.tc-ud *')].find((e) => /up/.test(e.className) || e.dataset.b === 'up' || e.dataset.btn === 'up'); if (!b) return null; b.id = b.id || 'qa-up'; return '#' + b.id; });
    const y0 = await ev(() => window.__game.player.aircraft.pos.y);
    if (upSel) {
      const c = await ev((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, upSel);
      await touch(c[0], c[1], 'touchStart');
      await ev(() => window.__game.debug.sim(3));
      await touch(c[0], c[1], 'touchEnd');
    }
    const y1 = await ev(() => window.__game.player.aircraft.pos.y);
    ok(y1 - y0 > 10, `touch: holding ▲ makes it climb (${(y1 - y0).toFixed(1)} m)`);
    // joystick forward
    const fwd = await ev(() => { const G = window.__game, a = G.player.aircraft, p = a.pos.clone(); G.input.touch.my = 1; G.debug.sim(2); G.input.touch.my = 0; return p.distanceTo(a.pos); });
    ok(fwd > 20, `touch: stick forward flies (${fwd.toFixed(0)} m)`);
  }
  ok(errs.length === 0, 'no page errors (phone) ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
