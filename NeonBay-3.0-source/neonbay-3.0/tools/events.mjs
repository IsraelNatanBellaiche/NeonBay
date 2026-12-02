// NEON BAY 3.0 — random street events and personalities, checked in the running game: each event type is started near
// the hero and played through (incl. the hero stepping in), the crowd's reactions are measured, and events also start
// on their own. Screenshots /tmp/events_*.png
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
await page.evaluate(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.gameMinutes = 13 * 60; if (G.weather) G.weather.set('clear'); G.debug.teleport(-120, -165); G.debug.sim(6); G.player.switchTo('fists'); G.events.cd = 1e9; });
const shot = async (name, at) => {
  await page.evaluate((at) => { const G = window.__game, T = G.camera.position.constructor; G.cam.override = { pos: new T(at.x + 7, 3.2, at.z + 7), look: new T(at.x, 1, at.z), fov: 50 }; }, at);
  await page.waitForTimeout(900); await page.screenshot({ path: `/tmp/events_${name}.png` });
  await page.evaluate(() => { window.__game.cam.override = null; });
};
// personalities in the crowd
const pers = await page.evaluate(() => { const G = window.__game; const ps = G.pedSys.peds.filter((p) => p.ai && p.ai.pers); return { n: ps.length, films: ps.filter((p) => p.ai.pers.films).length, brave: ps.filter((p) => p.ai.pers.courage > 0.75).length, timid: ps.filter((p) => p.ai.pers.courage < 0.3).length }; });
console.log('personalities', JSON.stringify(pers));
ok(pers.n > 10 && pers.films > 0 && pers.brave > 0 && pers.timid > 0, `people differ: ${pers.films} film things, ${pers.brave} brave, ${pers.timid} timid of ${pers.n}`);

// ---- mugging, then the hero stops the thief
const mug = await page.evaluate(() => {
  const G = window.__game, E = G.events, P = G.player;
  const ok = E.start('mugging'); if (!ok) return { err: 'could not start' };
  const e = E.cur; G.debug.sim(2);
  const out = { victimDown: !!e.victim.fall || e.victim.lying > 0, thiefRuns: e.thief.ai.state === 'flee', phase: e.phase, at: { x: e.thief.pos.x, z: e.thief.pos.z } };
  // catch him: right behind him, punch until he drops
  for (let k = 0; k < 12 && E.cur === e; k++) {
    const t = e.thief; P.char.pos.set(t.pos.x - Math.sin(t.yaw) * 0.9, t.pos.y, t.pos.z - Math.cos(t.yaw) * 0.9); P.char.yaw = t.yaw; t.vel.set(0, 0, 0);
    G.debug.click(0); G.debug.sim(0.4);
  }
  out.result = E.log[E.log.length - 1].result; out.money = P.money;
  return out;
});
console.log('mugging', JSON.stringify(mug));
ok(mug.victimDown && mug.thiefRuns, 'mugging: the victim is knocked down, the thief runs');
ok(mug.result === 'hero', `the hero stops the thief: ${mug.result}`);
await page.evaluate(() => window.__game.debug.sim(1));

// ---- street fight, onlookers film it, the hero breaks it up
const fight = await page.evaluate(() => {
  const G = window.__game, E = G.events, P = G.player;
  E.cd = 1e9; if (!E.start('fight')) return { err: 'could not start' };
  const e = E.cur; G.debug.sim(6);
  const watchers = G.pedSys.peds.filter((p) => p.ai && (p.act === 'watch' || p.act === 'film' || (p.ai.after === 'watch' && p.ai.state === 'goto')));
  const out = { hits: e.hits, watchers: watchers.length, filming: watchers.filter((p) => p.ai.filming).length, phones: watchers.filter((p) => p.propKind === 'phone').length, at: { x: e.a.pos.x, z: e.a.pos.z }, angry: e.a.mood === 'anger' };
  return out;
});
console.log('fight', JSON.stringify(fight));
if (fight.at) await shot('fight', fight.at);
const fight2 = await page.evaluate(() => {
  const G = window.__game, E = G.events, P = G.player, e = E.cur;
  if (!e) return { err: 'ended early' };
  for (let k = 0; k < 6 && E.cur === e; k++) { const a = e.a; P.char.pos.set(a.pos.x + 0.9, a.pos.y, a.pos.z); P.char.yaw = Math.atan2(a.pos.x - P.char.pos.x, a.pos.z - P.char.pos.z); G.debug.click(0); G.debug.sim(0.4); }
  // (a tough one the hero punched squares up to him instead — the crowd's usual rule for the tough — and counts as stopped)
  return { result: E.log[E.log.length - 1].result, fled: [e.a, e.b].filter((c) => c.ai.state === 'flee' || c.ai.state === 'duck').length,
    turned: [e.a, e.b].filter((c) => c.ai.state === 'fight' && c.ai.tough).length, states: [e.a, e.b].map((c) => c.ai.state + (c.ai.tough ? '(tough)' : '')) };
});
console.log('fight2', JSON.stringify(fight2));
// a tough one who squared up to the hero keeps at it for a while: walk away from him before the next scene
// (otherwise he follows the hero and punches him through the next steps)
await page.evaluate(() => { const G = window.__game, P = G.player; if (G.pedSys.peds.some((p) => p.ai && p.ai.state === 'fight')) { P.char.pos.x += 40; G.debug.sim(1.5); P.char.pos.x -= 40; } G.debug.prep(); });
ok(fight.hits >= 3 && fight.angry, `street fight: punches traded (${fight.hits}), angry faces`);
ok(fight.watchers >= 1, `onlookers gather (${fight.watchers}, ${fight.filming} filming with ${fight.phones} phones up)`);
ok(fight2.result === 'hero' && fight2.fled + fight2.turned === 2, `the hero breaks it up: they stop fighting each other (${fight2.states.join(', ')})`);

// ---- someone needs help: F next to them
const help = await page.evaluate(() => {
  const G = window.__game, E = G.events, P = G.player;
  G.debug.sim(1); E.cd = 1e9; if (!E.start('help')) return { err: 'could not start' };
  const e = E.cur; G.debug.sim(2);
  const c = e.c; const lying = c.act === 'sunbathe';
  const clip = c.body3 ? [...c.body3.slots.entries()].filter(([k, s]) => s.w > 0.3).map(([k]) => k).join(',') : '';
  P.char.pos.set(c.pos.x + 1.4, c.pos.y, c.pos.z); G.debug.sim(0.3);
  G.debug.press('KeyF'); G.debug.sim(1);
  return { lying, clip, at: { x: c.pos.x, z: c.pos.z }, result: E.log[E.log.length - 1].result, up: c.act !== 'sunbathe', mood: c.mood, mem: c.ai.mem && c.ai.mem.kind };
});
console.log('help', JSON.stringify(help));
ok(help.lying && /sleep/.test(help.clip), `a person lies hurt on the sidewalk (${help.clip})`);
ok(help.result === 'hero' && help.up && help.mood === 'happy' && help.mem === 'thanks', 'F: the hero helps them up, they are grateful (and remember it)');

// ---- fender-bender: two cars bump, the drivers argue
const crash = await page.evaluate(() => {
  const G = window.__game, E = G.events, P = G.player;
  let e = null, bumped = false, tries = 0;
  for (let k = 0; k < 20 && !bumped; k++) {
    G.debug.sim(1.5); E.cd = 1e9;
    if (!E.start('crash')) continue;
    tries++; e = E.cur;
    for (let j = 0; j < 44 && !bumped && E.cur === e; j++) { G.debug.sim(0.25); bumped = e.phase === 1; }
  }
  if (!e) return { err: 'no car to bump' };
  // their faces over the next 3 s (a passing siren may catch an eye for a second: what counts is the argument)
  const ds = [e.d1, e.d2].filter(Boolean), angryN = ds.map(() => 0);
  for (let j = 0; j < 12; j++) { G.debug.sim(0.25); ds.forEach((d, i) => { if (d.mood === 'anger') angryN[i]++; }); }
  return { bumped, tries, out: ds.length, talking: ds.filter((d) => d.act === 'talk').length, angry: angryN.filter((n) => n >= 9).length, angryN, at: { x: e.v.pos.x, z: e.v.pos.z } };
});
console.log('crash', JSON.stringify(crash));
if (crash.at) await shot('crash', crash.at);
ok(crash.err === undefined && crash.bumped, 'fender-bender: the car behind bumps into the one in front');
ok(crash.out === 2 && crash.talking === 2 && crash.angry === 2, `both drivers get out and argue (angry ${crash.angryN} of 12 looks)`);
// ---- events start on their own, and clean up when the hero leaves
const auto = await page.evaluate(() => {
  const G = window.__game, E = G.events;
  if (E.cur) E.end('test', true);
  G.debug.prep(); G.player.exitVehicle && G.player.vehicle && G.player.exitVehicle(true); // (no wanted level left over from the fights)
  E.cd = 3; let t = 0; while (!E.cur && t < 60) { G.debug.sim(1); t++; }
  const kind = E.cur && E.cur.kind;
  G.powers.teleport(350, 350); G.debug.sim(2); G.powers.teleport(-350, -350); G.debug.sim(2);
  return { kind, t, after: !!E.cur, log: E.log.length, last: E.log[E.log.length - 1] };
});
console.log('auto', JSON.stringify(auto));
ok(!!auto.kind, `an event starts on its own (${auto.kind} after ${auto.t} s)`);
ok(!auto.after, 'and is wound up when the hero goes far away');
// ---- memory: someone the hero frightened runs when he comes back
const mem = await page.evaluate(() => {
  const G = window.__game, P = G.player; G.debug.teleport(-120, -165); G.debug.sim(4);
  const p = G.pedSys.peds.find((x) => x.ai && x.ai.pers && x.alive && !x.vehicle && x.ai.state === 'walk');
  if (!p) return { err: 'nobody' };
  // (kept in the world for the test: a timid person runs far, and the crowd recycles anyone 88 m away out of view —
  // a recycled person is frozen mid-flight, which is not what this checks)
  p.mission = true;
  p.ai.pers.courage = 0.2; p.ai.panic(P.pos.x, P.pos.z, P.char); // frightened (the timid run far and long)...
  let k = 0; for (; k < 60 && p.ai.state === 'flee'; k++) G.debug.sim(1); // ...then calm down again
  const calm = p.ai.state !== 'flee';
  P.char.pos.set(p.pos.x + 3, p.pos.y, p.pos.z); G.debug.sim(0.6);
  const r = { calm, calmAfter: k, removed: !!p.removed, fleesAgain: p.ai.state === 'flee', mem: p.ai.mem && p.ai.mem.kind };
  p.mission = false;
  return r;
});
console.log('memory', JSON.stringify(mem));
ok(mem.calm && !mem.removed && mem.fleesAgain && mem.mem === 'fear', `a frightened person calms down (${mem.calmAfter} s), remembers the hero and hurries away when he comes back`);
console.log('errors', errs.slice(0, 5));
ok(errs.length === 0, 'no page errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
