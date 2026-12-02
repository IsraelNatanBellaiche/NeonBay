// End-to-end QA of the player and the people: movement, swimming, every weapon, sitting, the human models
// (LOD, blinking, expressions, children protected), save → real page reload → continue, and a crowd stress test.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
// (the test drives long synchronous simulation bursts; a GC between steps keeps the software-rendered browser
// within this machine's memory - it does not change anything that is checked)
const ev = async (fn, a) => { const r = await page.evaluate(fn, a); await page.evaluate(() => { if (window.gc) window.gc(); }).catch(() => {}); return r; };
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const URL = 'file:///home/claude/neonbay/dist/neon-bay.html?test';
await page.goto(URL);
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); G.hud.hideBig(); G.hud.objective(null); G.police.crime = () => {}; G.gameMinutes = 12 * 60; G.debug.teleport(-200, -12); G.debug.sim(1); });

// ---- movement
const mv = await ev(() => {
  const G = window.__game, P = G.player, c = P.char;
  G.cam.yaw = c.yaw; const p0 = c.pos.clone();
  G.debug.sim(2, ['KeyW']); const walk = p0.distanceTo(c.pos);
  const p1 = c.pos.clone(); G.debug.sim(2, ['KeyW', 'ShiftLeft']); const sprint = p1.distanceTo(c.pos);
  G.debug.sim(0.5);
  const y0 = c.pos.y; G.debug.press('Space'); let peak = 0; for (let i = 0; i < 20; i++) { G.debug.sim(1 / 30); peak = Math.max(peak, c.pos.y - y0); }
  G.debug.sim(1);
  return { walk, sprint, peak, grounded: c.grounded };
});
ok(mv.walk > 5, `walks (${mv.walk.toFixed(1)} m in 2 s)`);
ok(mv.sprint > mv.walk * 1.3, `sprints faster (${mv.sprint.toFixed(1)} m)`);
ok(mv.peak > 0.6 && mv.grounded, `jumps (${mv.peak.toFixed(2)} m) and lands`);
const sw = await ev(() => { const G = window.__game, c = G.player.char; c.pos.set(-560, 0, 0); c.vel.set(0, 0, 0); G.debug.sim(1.5); const p0 = c.pos.clone(); G.debug.sim(2, ['KeyW']); return { water: c.inWater, moved: p0.distanceTo(c.pos), hp: c.health }; });
ok(sw.water && sw.moved > 2, `swims (${sw.moved.toFixed(1)} m)`);
await ev(() => { const G = window.__game; G.debug.teleport(-200, -12); G.debug.sim(1); });

// ---- every weapon fires and hurts: aim like a player (right button, crosshair on the target), then shoot —
// automatics by holding the trigger, the rest one click per shot
const wres = await ev(() => {
  const G = window.__game, P = G.player, out = {};
  const W = { pistol: 0, smg: 1, shotgun: 0, rifle: 1, sniper: 0, minigun: 1, laser: 1, rpg: 0, grenade: 0 };
  const d = new G.camera.position.constructor();
  const aim = (t) => {
    // nudge the camera until the crosshair sits on the target's chest
    for (let i = 0; i < 10; i++) {
      G.debug.sim(1 / 30, [], [2]);
      const cam = G.camera; cam.getWorldDirection(d);
      const tx = t.pos.x - cam.position.x, ty = t.pos.y + 1.25 - cam.position.y, tz = t.pos.z - cam.position.z;
      let dy = Math.atan2(tx, tz) - Math.atan2(d.x, d.z); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      G.cam.yaw += dy; G.cam.pitch += -Math.atan2(ty, Math.hypot(tx, tz)) + Math.asin(d.y);
    }
  };
  for (const id of Object.keys(W)) {
    G.debug.prep(); G.debug.teleport(-200, -12); G.debug.sim(0.3);
    P.giveWeapon(id, 200); P.switchTo(id); G.debug.sim(0.2);
    const c = P.char, far = id === 'rpg' || id === 'grenade' ? 16 : 9;
    const t = G.pedSys.create(null, c.pos.x + Math.sin(c.yaw) * far, c.pos.z + Math.cos(c.yaw) * far);
    t.ai.state = 'idle'; t.ai.holdT = 99; t.ai.panic = () => {}; t.health = 400; t.maxHealth = 400;
    const a0 = (P.clip[id] || 0) + (P.ammo[id] || 0), h0 = t.health;
    aim(t);
    for (let i = 0; i < (W[id] ? 1 : 3); i++) {
      if (W[id]) { for (let f = 0; f < 24; f++) { aim(t); G.debug.sim(1 / 30, [], [0, 2]); } }
      else { aim(t); G.input.mb[2] = true; G.debug.click(0); G.debug.sim(1 / WEAPONS_RATE(id), [], [2]); }
    }
    G.debug.sim(1.5);
    out[id] = { ammo: a0 - ((P.clip[id] || 0) + (P.ammo[id] || 0)), dmg: h0 - t.health, cur: P.cur };
    G.pedSys.remove(t);
  }
  function WEAPONS_RATE(id) { return { pistol: 4.2, shotgun: 1.15, sniper: 0.85, rpg: 0.7, grenade: 1.25 }[id] * 0.9; }
  return out;
});
for (const [id, r] of Object.entries(wres)) ok(r.ammo > 0 && r.dmg > 0, `weapon ${id}: fires (−${r.ammo} rounds) and hurts the target (−${Math.round(r.dmg)} hp)`);

// ---- the people: realistic models (v3: MakeHuman bodies + motion capture), LOD, faces, children are never harmed
const hm = await ev(() => {
  const G = window.__game, P = G.player, c = P.char;
  G.debug.sim(3);
  const peds = G.pedSys.peds.filter((p) => p.alive);
  const b = c.body3;
  const hiVerts = b ? b.lodMeshes[0].filter((m) => m.visible).reduce((a, m) => a + m.geometry.attributes.position.count, 0) : 0;
  const bones = b ? b.skeleton.bones.length : 0;
  const far = peds.filter((p) => p.body3 && Math.hypot(p.pos.x - G.camera.position.x, p.pos.z - G.camera.position.z) > 45);
  const farLod = far.length ? far.filter((p) => p.body3.lod === 2).length / far.length : 1;
  // the detailed level is built on demand: a person spawned far away has only the light model, and gets the
  // detailed one when coming close
  const lz = G.pedSys.create(null, c.pos.x + 70, c.pos.z + 70); lz.ai.state = 'idle'; lz.ai.holdT = 99;
  G.debug.sim(0.2); const lazyFar = !!lz.body3 && !lz.body3.lodMeshes[0] && lz.body3.lod === 2;
  lz.pos.set(c.pos.x + Math.sin(c.yaw) * 4, c.pos.y, c.pos.z + Math.cos(c.yaw) * 4); G.debug.sim(0.3);
  const lazyNear = !!lz.body3 && !!lz.body3.lodMeshes[0] && lz.body3.lod === 0 && lz.body3.lodMeshes[0].some((m) => m.visible);
  G.pedSys.remove(lz);
  // blinking and mood, on a person right in front of the hero (faces animate up close): blend shapes on the head
  const p0 = G.pedSys.create(null, c.pos.x + Math.sin(c.yaw) * 3, c.pos.z + Math.cos(c.yaw) * 3);
  p0.ai.state = 'idle'; p0.ai.holdT = 99; G.cam.yaw = c.yaw;
  let blinked = false, open = 0, n = 0;
  for (let i = 0; i < 240; i++) {
    G.debug.sim(1 / 30);
    const M = p0.body3 && p0.body3.morph; const l = M ? M.mesh.morphTargetInfluences[M.dict.eyeBlinkLeft] : 0;
    if (l > 0.6) blinked = true; else open++; n++;
  }
  p0.ai.panic(p0.pos.x + 3, p0.pos.z, null); G.debug.sim(0.5);
  const M = p0.body3.morph, wideV = M ? M.mesh.morphTargetInfluences[M.dict.eyeWideLeft] : 0;
  const mood = p0.mood, wide = wideV > 0.3;
  G.pedSys.remove(p0);
  // variety: different people (body templates) and both genders
  const tpls = new Set(peds.map((p) => p.body3 && p.body3.id));
  const genders = new Set(peds.map((p) => (p.body3 && p.body3.tpl.female ? 'f' : 'm'))), ages = new Set(peds.map((p) => p.look.age));
  // a child is never harmed
  const kid = G.pedSys.create(G.debug.look({ age: 'child' }), c.pos.x + 2, c.pos.z + 2);
  kid.hurt(500, c, 'bullet'); kid.knockdown(8, 3, 0);
  const kidOk = kid.alive && !kid.fall && !G.weapons.allChars().includes(kid);
  G.pedSys.remove(kid);
  return { tpl: b && b.id, hiVerts, bones, farLod, far: far.length, lazyFar, lazyNear, blinked, openFrac: open / n, mood, wide, wideV, variety: tpls.size, n: peds.length, genders: genders.size, ages: [...ages].join(','), kidOk };
});
console.log('people', JSON.stringify(hm));
ok(hm.tpl && /^hero_/.test(hm.tpl) && hm.hiVerts > 8000 && hm.bones >= 60, `the player is a realistic human model (${hm.tpl}: ${hm.hiVerts} vertices, ${hm.bones} bones)`);
ok(hm.farLod > 0.9, `distant people switch to the light model (${Math.round(hm.farLod * 100)}% of ${hm.far})`);
ok(hm.lazyFar && hm.lazyNear, 'a person spawned far away carries only the light model and gets the detailed one on coming close');
ok(hm.blinked && hm.openFrac > 0.8, `people blink (blend shapes), eyes open most of the time (${Math.round(hm.openFrac * 100)}% open)`);
ok(hm.mood === 'fear' && hm.wide, `a frightened person shows fear (${hm.mood}, eyes wide ${hm.wideV.toFixed(2)})`);
ok(hm.variety >= Math.min(10, hm.n * 0.3) && hm.genders === 2, `a varied crowd (${hm.variety} different people among ${hm.n}; ages ${hm.ages})`);
ok(hm.kidOk, 'children cannot be hurt, knocked down or targeted');

// ---- sitting down
const sit = await ev(() => { const G = window.__game, P = G.player; const b = G.city.seats.find((s) => s.kind === 'bench' && !s.busy && Math.hypot(s.x + 200, s.z + 12) < 400); G.debug.teleport(b.x + Math.sin(b.yaw) * 0.7, b.z + Math.cos(b.yaw) * 0.7); G.debug.sim(0.3); G.debug.press('KeyF'); G.debug.sim(1); const s1 = !!P.seat; G.debug.sim(0.5, ['KeyW']); return { s1, up: !P.seat }; });
ok(sit.s1 && sit.up, 'F sits on a bench, moving gets up');

// ---- save, really reload the page, continue (by design the hero wakes up at the safehouse, like GTA)
const saved = await ev(() => {
  const G = window.__game, P = G.player;
  G.gameMinutes = 9 * 60 + 30;
  const tok = G.city.tokens[0].id; if (!G.save.tokens.includes(tok)) G.save.tokens.push(tok);
  G.ach.p.app = { hairStyle: 'curly', beardStyle: 'full', glasses: 'sun', hat: 'cap', shoes: 'boots' }; P.setOutfit('suit'); G.ach.flush();
  G.stats.kills = (G.stats.kills || 0) + 7;
  const ok = G.game.saveGame();
  return { ok, has: G.game.hasSave(), min: G.gameMinutes, tok, kills: G.stats.kills, hair: P.char.look.hairStyle, outfit: P.outfit, sh: P.hasAmmo('shotgun') };
});
ok(saved.ok && saved.has, 'game saved');
await page.reload();
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
const loaded = await ev((tok) => {
  const G = window.__game; const has = G.game.hasSave(); G.game.continueGame(); G.game.endOpening && G.game.endOpening(); G.debug.sim(0.5); const P = G.player;
  const sh = G.city.places.safehouse;
  return { has, st: G.state, min: G.gameMinutes, tokGone: !G.weapons.pickups.some((p) => p.id === 'token' && p.amount === tok) && G.save.tokens.includes(tok), kills: G.stats.kills,
    hair: P.char.look.hairStyle, glasses: P.char.look.glassesStyle, shoes: P.char.look.shoeStyle, outfit: P.outfit, sh: P.hasAmmo('shotgun'), dSafe: Math.hypot(P.pos.x - sh.x, P.pos.z - sh.z), alive: P.char.alive,
    tpl: P.char.body3 && P.char.body3.id, swaps: P.char.body3 && Object.fromEntries(Object.entries(P.char.body3.swaps).map(([k, v]) => [k, v.id])), gear: P.char.body3 && P.char.body3.gear.map((a) => a.children[0].name) };
}, saved.tok);
console.log('saved', JSON.stringify(saved), 'loaded', JSON.stringify(loaded));
ok(loaded.has && loaded.st === 'playing' && loaded.alive, 'after a real page reload the save is there and Continue starts the game');
ok(Math.abs(loaded.min - saved.min) < 2 && loaded.kills === saved.kills && loaded.tokGone, `clock, stats and collected tokens restored (${Math.floor(loaded.min / 60)}:${String(loaded.min % 60).padStart(2, '0')})`);
ok(loaded.hair === 'curly' && loaded.glasses === 'sun' && loaded.shoes === 'boots' && loaded.outfit === 'suit', `outfit and appearance restored (${loaded.outfit}, ${loaded.hair}, ${loaded.glasses} glasses, ${loaded.shoes})`);
ok(loaded.tpl === 'hero_suit' && loaded.swaps.hi_head === 'hb_full_beard' && loaded.gear.includes('gear:glasses'), `the realistic hero wears it: ${loaded.tpl}, head ${loaded.swaps.hi_head}, gear ${loaded.gear.join(' ')}`);
ok(loaded.sh, 'weapons restored');
ok(loaded.dSafe < 12, `respawned at the safehouse (${loaded.dSafe.toFixed(1)} m)`);

// ---- crowd stress: many people and vehicles at once
const stress = await ev(() => {
  const G = window.__game, P = G.player;
  G.debug.prep(); G.debug.teleport(-120, -165); G.debug.sim(1);
  G.pedSys.target = 90; G.traffic.target = 40; if (G.life) G.life.target = 26;
  for (let i = 0; i < 30; i++) G.debug.sim(1);
  const ms = G.debug.sim(4);
  const bad = G.pedSys.peds.filter((p) => !isFinite(p.pos.x + p.pos.y + p.pos.z)).length + G.vehicles.filter((v) => !isFinite(v.pos.x + v.pos.y + v.pos.z)).length;
  return { ms, peds: G.pedSys.peds.length, veh: G.vehicles.length, bad };
});
console.log('stress', JSON.stringify(stress));
ok(stress.peds > 70 && stress.bad === 0, `crowd of ${stress.peds} people and ${stress.veh} vehicles simulates cleanly`);
ok(stress.ms < 20, `simulation cost stays low under load (${stress.ms.toFixed(2)} ms per step)`);
console.log('errors:', errs.length ? errs.slice(0, 6) : 'none');
ok(errs.length === 0, 'no page errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
