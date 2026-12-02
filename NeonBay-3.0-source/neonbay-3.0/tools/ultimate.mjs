// ULTIMATE phone + features tests: every tab renders, every toggle works, spawning from the menu,
// weapons/wheel, weather, time, teleports, activities, outfits, achievements, persistence.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (fn, a) => page.evaluate(fn, a);
await page.goto('file:///home/claude/neonbay/dist/neon-bay.html?test');
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.police.crime = () => {}; });

// open with the I key
await ev(() => window.__game.debug.press('KeyI'));
ok(await ev(() => window.__game.state === 'phone' && document.querySelector('.phone').classList.contains('on')), 'I opens the phone (game paused)');
// every tab renders content
const tabs = await ev(() => {
  const out = {};
  for (const b of document.querySelectorAll('.ph-tabs button')) { b.click(); out[b.dataset.tab] = document.querySelector('.ph-body').children.length; }
  return out;
});
ok(Object.values(tabs).every((n) => n > 0), 'all 9 tabs render: ' + JSON.stringify(tabs));
// powers: each toggle changes the real state
const pw = await ev(() => {
  const G = window.__game, click = (sel) => document.querySelector(sel).click();
  document.querySelector('[data-tab="powers"]').click();
  const res = {};
  for (const id of ['god', 'superSpeed', 'superJump', 'infAmmo', 'underwater', 'noPolice']) {
    click(`[data-a="power"][data-v="${id}"]`); const on = G.powers[id];
    click(`[data-a="power"][data-v="${id}"]`); const off = G.powers[id];
    res[id] = on === true && off === false;
  }
  click('[data-a="mode"][data-v="hero"]'); res.hero = G.powers.god && G.powers.superSpeed && G.powers.superJump;
  click('[data-a="mode"][data-v="normal"]'); res.normal = !G.powers.god && !G.powers.superSpeed;
  click('[data-a="wanted"][data-v="3"]'); res.wanted3 = G.police.stars === 3;
  click('[data-a="lockwanted"]'); res.lock = G.powers.wantedLock >= 0;
  click('[data-a="lockwanted"]'); click('[data-a="wanted"][data-v="0"]'); res.wanted0 = G.police.stars === 0;
  return res;
});
ok(Object.values(pw).every(Boolean), 'power toggles, presets and wanted control are live: ' + JSON.stringify(pw));
// vehicles tab: thumbnails + spawn from the menu
const vt = await ev(() => {
  document.querySelector('[data-tab="vehicles"]').click();
  const imgs = [...document.querySelectorAll('.vcard img')].filter((i) => i.src.startsWith('data:image/png')).length;
  const cards = document.querySelectorAll('.vcard').length;
  document.querySelector('[data-a="cat"][data-v="boat"]').click();
  const boats = document.querySelectorAll('.vcard').length;
  document.querySelector('[data-a="cat"][data-v="air"]').click();
  const air = document.querySelectorAll('.vcard').length;
  document.querySelector('[data-a="fav"][data-v="saucer"]').click();
  return { imgs, cards, boats, air, fav: window.__game.ach.p.favs.includes('saucer') };
});
ok(vt.cards >= 38 && vt.imgs >= 30, `vehicle menu: ${vt.cards} vehicles, ${vt.imgs} rendered thumbnails`);
ok(vt.boats === 9 && vt.air === 8, `categories filter (boats ${vt.boats}, aircraft ${vt.air})`);
ok(vt.fav, 'favourite star saved');
await ev(() => { document.querySelector('[data-a="cat"][data-v="all"]').click(); document.querySelector('[data-a="spawn"][data-v="muscle"]').click(); });
await page.waitForFunction(() => window.__game.player.vehicle && window.__game.player.vehicle.key === 'muscle', null, { timeout: 40000 }).catch(() => {});
const sp = await ev(() => { const G = window.__game; G.debug.sim(0.2); return { state: G.state, v: G.player.vehicle && G.player.vehicle.key, recent: (G.ach.p.recent || [])[0] }; });
ok(sp.state === 'playing' && sp.v === 'muscle' && sp.recent === 'muscle', 'spawn from the menu puts you in the car (and in "recent")');
// garage: paint + upgrade + save
const gar = await ev(() => {
  const G = window.__game; G.phone.open('vehicles');
  const v = G.player.vehicle, c0 = v.color.getHexString();
  document.querySelector('[data-a="paint"][data-v="#39ff14"]').click();
  const s0 = v.mod.speed;
  document.querySelector('[data-a="upg"][data-v="speed"][data-d="1"]').click();
  document.querySelector('[data-a="savecar"]').click();
  return { painted: v.color.getHexString() !== c0, up: v.mod.speed > s0, saved: (G.ach.p.garage || []).length > 0 };
});
ok(gar.painted && gar.up && gar.saved, 'garage: paint, engine upgrade, save to my garage');
// weapons tab
const wp = await ev(() => {
  const G = window.__game, P = G.player;
  document.querySelector('[data-tab="weapons"]').click();
  document.querySelector('[data-a="wup"][data-v="rifle"]').click();
  document.querySelector('[data-a="tint"][data-w="rifle"][data-v="gold"]').click();
  document.querySelector('[data-a="armor"]').click();
  document.querySelector('[data-a="equip"][data-v="sniper"]').click();
  return { lvl: G.ach.p.wlvl.rifle, tint: G.ach.p.wtint.rifle, armor: P.char.armor, cur: P.cur, rows: document.querySelectorAll('.wrow').length };
});
ok(wp.lvl === 2 && wp.tint === '#d4af37' && wp.armor === 100 && wp.cur === 'sniper' && wp.rows === 9, 'weapons: upgrade, tint, armor, equip (' + JSON.stringify(wp) + ')');
// world tab: weather, time, freeze, traffic, lights
const wo = await ev(() => {
  const G = window.__game;
  document.querySelector('[data-tab="world"]').click();
  document.querySelector('[data-a="weather"][data-v="storm"]').click();
  const storm = G.weather.mode === 'storm' && G.weather.manual;
  document.querySelector('[data-a="hour"][data-v="22"]').click();
  const night = Math.floor(G.gameMinutes / 60) === 22;
  document.querySelector('[data-a="freeze"]').click();
  document.querySelector('[data-a="traffic"][data-v="none"]').click();
  document.querySelector('[data-a="lights"][data-v="off"]').click();
  return { storm, night, frozen: G.timeFrozen, traffic: G.traffic.target === 0, lights: G.lightsMode === 'off' };
});
ok(Object.values(wo).every(Boolean), 'world control: weather, time, freeze, traffic, lights ' + JSON.stringify(wo));
const close1 = await ev(() => { const G = window.__game; G.phone.close(); const m0 = G.gameMinutes; G.debug.sim(3); for (let i = 0; i < 90; i++) G.weather.update(1 / 30); return { frozen: G.gameMinutes === m0, rain: G.weather.rain > 0.2, storm: G.weather.storm > 0.2 }; });
ok(close1.frozen && close1.rain, 'time stays frozen; the storm rolls in');
await ev(() => { const G = window.__game; G.timeFrozen = false; G.lightsMode = 'auto'; G.settings.trafficMode = 'normal'; G.phone.applyDensity(); G.weather.set('clear'); G.gameMinutes = 13 * 60; });
// teleport
const tp = await ev(() => {
  const G = window.__game; G.phone.open('teleport');
  const btn = [...document.querySelectorAll('[data-a="tp"]')].find((b) => b.textContent.includes('האחוזה'));
  btn.click();
  return !!btn;
});
await page.waitForFunction(() => Math.hypot(window.__game.player.pos.x + 775, window.__game.player.pos.z + 150) < 40, null, { timeout: 40000 }).catch(() => {});
const tp2 = await ev(() => { const G = window.__game; G.debug.sim(0.3); return { x: G.player.pos.x, z: G.player.pos.z, area: G.city.districtName(G.player.pos.x, G.player.pos.z) }; });
ok(tp && Math.hypot(tp2.x + 775, tp2.z + 150) < 30, `teleport to the mansion (${tp2.area})`);
// outfit with cape
const of = await ev(() => { const G = window.__game; G.phone.open('char'); document.querySelector('[data-a="outfit"][data-v="hero"]').click(); const c = G.player.char, b3 = c.body3; return { cape: b3 ? !!(b3.cape && b3.cape.mesh && b3.cape.mesh.parent && b3.cape.mesh.visible) : !!c.cape, saved: G.ach.p.outfit, ach: G.ach.has('hero') }; }); // (v3 bodies wear the simulated cape on the chest bone: body3.cape)
ok(of.cape && of.saved === 'hero' && of.ach, 'superhero outfit with a cape (achievement unlocked)');
// achievements tab shows progress
const ac = await ev(() => { document.querySelector('[data-tab="ach"]').click(); return { done: document.querySelectorAll('.ach.done').length, all: document.querySelectorAll('.ach').length }; });
ok(ac.done >= 2 && ac.all >= 25, `achievements: ${ac.done}/${ac.all} unlocked so far`);
// HUD settings
const hs = await ev(() => { const G = window.__game; document.querySelector('[data-tab="settings"]').click(); document.querySelector('[data-a="hudscale"][data-v="1.15"]').click(); document.querySelector('[data-a="mmsize"][data-v="1.3"]').click(); return getComputedStyle(document.querySelector('.mm-wrap')).width; });
ok(parseFloat(hs) > 280, 'HUD settings resize the minimap (' + hs + ')');
await ev(() => { const G = window.__game; document.querySelector('[data-a="hudscale"][data-v="1"]').click(); document.querySelector('[data-a="mmsize"][data-v="1"]').click(); G.phone.close(); });
// weapon wheel: Tab
const wh = await ev(() => {
  const G = window.__game, inp = G.input;
  if (G.player.vehicle) G.player.exitVehicle(true);
  inp.keys.add('Tab'); G.game.update(1 / 30);
  const open = G.wheel.on, slow = G.timeScale < 0.5;
  inp.mdx = -200; inp.mdy = 0; G.game.update(1 / 30);
  inp.keys.delete('Tab'); G.game.update(1 / 30); G.input.endFrame();
  return { open, slow, closed: !G.wheel.on, cur: G.player.cur, scale: G.timeScale };
});
ok(wh.open && wh.slow && wh.closed && wh.scale === 1, `weapon wheel opens with Tab in slow motion and equips (${wh.cur})`);
// new weapons fire
const nw = await ev(() => {
  const G = window.__game, P = G.player; const out = {};
  for (const id of ['rifle', 'sniper', 'minigun', 'grenade', 'laser']) {
    P.switchTo(id); P.fireCd = 0; const c0 = P.clip[id];
    G.input.mbPressed[0] = true; G.input.mb[0] = true; G.game.update(1 / 30); G.input.endFrame(); G.input.mb[0] = false; G.debug.sim(0.2);
    out[id] = P.clip[id] < c0 || (G.powers.infAmmo);
  }
  return out;
});
ok(Object.values(nw).every(Boolean), 'new weapons fire: ' + JSON.stringify(nw));
// activities: race starts with countdown and checkpoints
await ev(() => { const G = window.__game; G.phone.open('acts'); document.querySelector('[data-a="startact"][data-v="street"]').click(); });
await page.waitForFunction(() => !!window.__game.acts.cur, null, { timeout: 40000 }).catch(() => {});
const ra = await ev(() => { const G = window.__game; G.debug.sim(0.5); const c = G.acts.cur; return { kind: c && c.kind, n: c && c.def.pts.length, car: G.player.vehicle && G.player.vehicle.key, t: c && c.t }; });
ok(ra.kind === 'race' && ra.n >= 6 && ra.car === 'super' && ra.t < 0, `street race: ${ra.n} checkpoints, countdown, supercar at the start`);
const ra2 = await ev(() => {
  const G = window.__game, P = G.player, c = G.acts.cur;
  G.debug.sim(3.2);
  // drive through every checkpoint by teleporting the car onto them
  for (let k = 0; k < c.def.pts.length; k++) { const p = c.def.pts[c.i]; if (!p) break; P.vehicle.pos.set(p.x, 0, p.z); G.debug.sim(0.15); }
  return { done: !G.acts.cur, best: G.ach.p.best.street, ach: G.ach.has('race') };
});
ok(ra2.done && ra2.best > 0 && ra2.ach, `race finishes with a record (${ra2.best && ra2.best.toFixed(1)} s)`);
// treasure hunt: collecting a chest
const th = await ev(() => {
  const G = window.__game, P = G.player;
  G.acts.start('hunt');
  const c = G.acts.chests.find((x) => !x.found && x.y < 40 && x.y > -1);
  if (P.vehicle) P.exitVehicle(true);
  P.char.pos.set(c.x, c.y, c.z); G.debug.sim(0.3);
  return { found: c.found, n: G.ach.p.treasures.length, ach: G.ach.has('treasure'), blips: (() => { const out = []; G.acts.blips(out); return out.filter((b) => b.type === 'chest').length; })() };
});
ok(th.found && th.n >= 1 && th.ach && th.blips >= 10, `treasure hunt: chest collected (${th.n}/12), hints on the map`);
// survive activity starts the chase
const sv = await ev(() => { const G = window.__game; G.acts.start('survive'); G.debug.sim(4); const s = G.police.stars; G.acts.cancel(); return s; });
ok(sv === 5, 'police survival raises the wanted level to 5 stars');
// fireworks + storm achievements
const fw = await ev(() => { const G = window.__game; G.acts.fireworks(4); G.debug.sim(4); return G.ach.has('fireworks') && G.acts.fw.length === 0; });
ok(fw, 'fireworks show plays out');
// persistence
const pers = await ev(() => { const G = window.__game; G.ach.flush(); const raw = localStorage.getItem('neonbay_ultimate_v1'); const p = JSON.parse(raw || '{}'); return { favs: p.favs && p.favs.includes('saucer'), outfit: p.outfit, garage: (p.garage || []).length, ach: Object.keys(p.ach || {}).length }; });
ok(pers.favs && pers.outfit === 'hero' && pers.garage >= 1 && pers.ach >= 3, 'profile saved: ' + JSON.stringify(pers));
// mansion marker opens the garage page of the phone
const mk = await ev(() => { const G = window.__game, P = G.player; G.phone.close(); P.char.pos.set(-735, 0.6, -196); G.debug.sim(0.3); P.char.pos.set(-730, 0.6, -196); G.debug.sim(0.3); return { st: G.state, tab: G.phone.tab }; });
ok(mk.st === 'phone' && mk.tab === 'vehicles', 'walking into the mansion garage opens the vehicle/garage page');
await ev(() => window.__game.phone.close());
console.log('errors:', errs.length ? errs.slice(0, 6) : 'none');
ok(errs.length === 0, 'no page errors');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
