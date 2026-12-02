// Fighter jet + free-play logic tests (fast simulation, no rendering in the loop)
// usage: node tools/jets.mjs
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
await ev(() => { const G = window.__game; G.debug.newGame(); G.game.endOpening(); G.game.autoStory = 0; G.debug.prep(); });

// ---- free play
const fp = await ev(() => { const G = window.__game, P = G.player; G.hud.update(0.016); return { money: P.money, hud: document.querySelector('.hud-money').textContent, w: ['pistol', 'smg', 'shotgun', 'rpg'].map((id) => P.ammo[id] + '+' + P.clip[id]).join(' '), cur: P.cur }; });
console.log('  free play:', JSON.stringify(fp));
ok(fp.money === Infinity && fp.hud === '$∞', 'unlimited money');
ok(!/undefined|NaN/.test(fp.w) && fp.cur === 'smg', 'all weapons loaded (smg equipped)');
const shop = await ev(() => { const G = window.__game, P = G.player; P.addMoney(-3000); return P.money; });
ok(shop === Infinity, 'spending keeps the money unlimited');

// ---- airbase + boarding
const base = await ev(() => { const G = window.__game; return { n: G.air.jets.length, stands: G.city.places.airbase.stands.length, grounded: G.air.jets.every((j) => j.grounded && j.alive) }; });
ok(base.n === 2 && base.grounded, 'two jets parked at the airbase');
await ev(() => { const G = window.__game, P = G.player, j = G.air.jets[0]; const s = Math.sin(j.yaw), c = Math.cos(j.yaw); P.char.pos.set(j.pos.x + c * 4.2, 0.2, j.pos.z - s * 4.2); P.char.vel.set(0, 0, 0); G.debug.sim(0.3); });
const prompt = await ev(() => { const G = window.__game; G.hud.update(0.016); return document.querySelector('.hud-prompt').textContent; });
ok(/מטוס/.test(prompt), 'prompt offers to board the jet: ' + prompt.trim());
await ev(() => window.__game.debug.press('KeyF'));
ok(await ev(() => !!window.__game.player.aircraft), 'F boards the jet');

// ---- take off
const to = await ev(() => {
  const G = window.__game, j = G.player.aircraft, out = [];
  for (let i = 0; i < 8; i++) { G.debug.sim(1, ['KeyW']); out.push(`${j.speed.toFixed(0)}m/s y=${j.pos.y.toFixed(1)}${j.grounded ? 'G' : 'A'}`); }
  return { log: out.join(' | '), grounded: j.grounded, alt: j.agl(), alive: j.alive, thr: j.throttle };
});
console.log('  take-off:', to.log);
ok(to.alive && !to.grounded && to.alt > 8, `takes off from the runway (alt ${to.alt.toFixed(0)} m)`);
// climb
const climb = await ev(() => { const G = window.__game, j = G.player.aircraft; const a0 = j.agl(); G.debug.sim(3, ['ArrowUp']); return { d: j.agl() - a0, alive: j.alive, pitch: j.pitch }; });
ok(climb.alive && climb.d > 25, `climbs with pitch up (+${climb.d.toFixed(0)} m)`);
// level out at a safe height, then bank right
await ev(() => { const G = window.__game, j = G.player.aircraft; j.pos.y = 160; j.pitch = 0; j.yaw = Math.PI; j.pos.x = -300; j.pos.z = 300; });
const turn = await ev(() => { const G = window.__game, j = G.player.aircraft; const y0 = j.yaw; G.debug.sim(2, ['KeyD']); return { dy: j.yaw - y0, roll: j.roll, alive: j.alive }; });
ok(turn.alive && turn.dy < -0.4 && turn.roll > 0.4, `banks and turns right (yaw ${turn.dy.toFixed(2)}, roll ${turn.roll.toFixed(2)})`);
await ev(() => window.__game.debug.sim(1.5));

// ---- weapons
const aimAt = `(function aim(G, j, t) { const dx = t.x - j.pos.x, dz = t.z - j.pos.z, h = Math.hypot(dx, dz); j.yaw = Math.atan2(dx, dz); j.pitch = Math.atan2((t.y + 1) - j.pos.y, h); j.roll = 0; })`;
const cannon = await ev((aimSrc) => {
  const G = window.__game, j = G.player.aircraft, aim = eval(aimSrc);
  j.pos.set(-100, 90, 250); j.speed = 50;
  const v = G.debug.spawnAt ? null : null; void v;
  // a parked car the cannon can actually see (nothing in the line of fire)
  const los = (c) => { const dx = c.pos.x - j.pos.x, dy = c.pos.y + 1 - j.pos.y, dz = c.pos.z - j.pos.z, L = Math.hypot(dx, dy, dz); return !G.city.grid.raycast(j.pos.x, j.pos.y, j.pos.z, dx / L, dy / L, dz / L, L - 3, (b) => b.kind !== 'hedge'); };
  const car = G.vehicles.find((c) => c.alive && !c.driver && !c.t.pedal && Math.hypot(c.pos.x - j.pos.x, c.pos.z - j.pos.z) < 400 && los(c)) || G.vehicles.find((c) => c.alive && !c.driver && Math.hypot(c.pos.x - j.pos.x, c.pos.z - j.pos.z) < 400) || G.vehicles.find((c) => c.alive);
  // park the target on the open runway so the line of fire is clear whatever car was picked
  car.pos.set(-437, G.city.groundHeight(-437, 250), 250); car.vel.set(0, 0, 0); car.yaw = 0; if (car.ai) car.ai = null;
  j.pos.set(-437, 60, 370); j.yaw = Math.PI; j.speed = 50;
  car.sleeping = true;
  const h0 = car.health;
  let shots = 0;
  for (let i = 0; i < 45; i++) { aim(G, j, car.pos); j.input.pitch = 0; G.debug.sim(1 / 30, [], [0]); shots++; }
  return { h0, h1: car.health, alive: car.alive, dist: Math.hypot(car.pos.x - j.pos.x, car.pos.z - j.pos.z) };
}, aimAt);
console.log('  cannon:', JSON.stringify(cannon));
ok(cannon.h1 < cannon.h0 - 100 || !cannon.alive, 'cannon shreds a car');

const missile = await ev(() => {
  const G = window.__game, j = G.player.aircraft;
  // over the beach, heading north; a target car 260 m ahead on the open sand
  j.pos.set(-440, 120, 160); j.yaw = Math.PI; j.pitch = 0; j.speed = 60; j.roll = 0;
  const car = G.vehicles.find((c) => c.alive && !c.driver && c !== G.player.lastVehicle);
  car.pos.set(-440, G.city.groundHeight(-440, -100), -100); car.vel.set(0, 0, 0); car.sleeping = false; car.mission = true; // keep it from despawning
  j.pitch = Math.atan2(car.pos.y + 1 - j.pos.y, 260);
  const tgt = G.air.pickTarget(j);
  G.debug.sim(1 / 30, [], [2]);
  const fired = G.weapons.rockets.length;
  const homing = !!(G.weapons.rockets[0] && G.weapons.rockets[0].target);
  j.pitch = 0.1;
  G.debug.sim(3.5, ['ArrowUp']);
  return { picked: tgt === car, fired, homing, alive: car.alive, wreck: car.wreck };
});
console.log('  missile:', JSON.stringify(missile));
ok(missile.fired >= 1 && missile.homing, 'missile launches and locks on');
ok(!missile.alive || missile.wreck, 'missile destroys the target car');

const bomb = await ev(() => {
  const G = window.__game;
  if (!G.player.aircraft) { G.debug.prep(); G.air.callJet(); }
  const j = G.player.aircraft;
  j.pos.set(80, 110, 80); j.yaw = 0; j.pitch = 0; j.roll = 0; j.speed = 55; j.throttle = 0.6;
  j.forward(new (j.pos.constructor)()); j.vel.set(0, 0, 55);
  const p = G.air.bombImpact(j, new (j.pos.constructor)());
  const car = G.vehicles.find((c) => c.alive && !c.driver && c !== G.player.lastVehicle);
  car.pos.set(p.x, G.city.groundHeight(p.x, p.z), p.z); car.vel.set(0, 0, 0); car.sleeping = false; car.mission = true;
  G.debug.sim(1 / 30, ['KeyB']);
  const dropped = G.air.bombs.length;
  G.debug.sim(6);
  return { dropped, alive: car.alive, key: car.key, hp: Math.round(car.health), impact: [p.x.toFixed(0), p.z.toFixed(0)], d: Math.hypot(car.pos.x - p.x, car.pos.z - p.z).toFixed(1), bombs: G.air.bombs.length };
});
console.log('  bomb:', JSON.stringify(bomb));
ok(bomb.dropped >= 1, 'bomb drops');
ok(!bomb.alive, 'bomb lands on the predicted point and destroys the car');
const stars = await ev(() => window.__game.police.stars);
ok(stars >= 1, `attacks raise the wanted level (${stars} stars)`);
await ev(() => { const G = window.__game; G.debug.prep(); });

// ---- landing on the runway
const land = await ev(() => {
  const G = window.__game;
  if (!G.player.aircraft) { G.debug.prep(); G.air.callJet(); }
  const j = G.player.aircraft, A = G.city.places.airbase;
  j.pos.set(A.stands[0].x + 7, 24, 425); j.yaw = Math.PI; j.pitch = -0.08; j.roll = 0; j.speed = 44; j.throttle = 0.2; j.grounded = false;
  let t = 0;
  while (!j.grounded && j.alive && t < 20) { G.debug.sim(0.25); t += 0.25; }
  const landed = j.grounded && j.alive;
  G.debug.sim(6, ['KeyS']);
  return { landed, alive: j.alive, speed: j.speed, t };
});
console.log('  landing:', JSON.stringify(land));
ok(land.landed, 'lands softly on the runway');
ok(land.speed < 3, 'brakes to a stop');
await ev(() => window.__game.debug.press('KeyF'));
const out = await ev(() => { const G = window.__game, P = G.player; G.debug.sim(0.5); return { inJet: !!P.aircraft, y: P.char.pos.y, vis: P.char.mesh.visible, alive: P.char.alive }; });
ok(!out.inJet && out.alive && out.y < 1, 'climbs out of the parked jet');

// ---- call a jet + eject with parachute
const ej = await ev(() => {
  const G = window.__game, P = G.player;
  const ok1 = G.air.callJet();
  const j = P.aircraft;
  G.debug.sim(1);
  G.debug.press('KeyF');
  const chute = P.char.chute, inJet = !!P.aircraft;
  let t = 0;
  while (P.char.chute && t < 60) { G.debug.sim(0.5); t += 0.5; }
  G.debug.sim(4);
  return { ok1, chute, inJet, t, alive: P.char.alive, grounded: P.char.grounded, jetAlive: j.alive, hp: P.char.health };
});
console.log('  eject:', JSON.stringify(ej));
ok(ej.ok1, 'a jet can be called into the sky');
ok(ej.chute && !ej.inJet, 'F in the air ejects with a parachute');
ok(ej.alive && ej.grounded, `parachute lands the pilot safely (${ej.t}s, hp ${ej.hp})`);
ok(!ej.jetAlive, 'the abandoned jet crashes');

// ---- crash into a building kills the pilot
const crash = await ev(() => {
  const G = window.__game, P = G.player;
  G.debug.prep();
  G.air.callJet();
  const j = P.aircraft;
  const b = G.city.grid.items.find((x) => x.kind === 'building' && x.maxY > 40);
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  j.pos.set(cx - 120, b.maxY * 0.5, cz); j.yaw = Math.PI / 2; j.pitch = 0; j.speed = 70;
  G.debug.sim(3);
  return { jet: j.alive, state: P.state };
});
console.log('  crash:', JSON.stringify(crash));
ok(!crash.jet && crash.state === 'dead', 'flying into a tower destroys the jet and the pilot');
await ev(() => { const G = window.__game; G.debug.sim(6); });
await page.waitForFunction(() => window.__game.player.state === 'playing', null, { timeout: 20000 }).catch(() => {}); // respawn runs on a real-time fade
const resp = await ev(() => { const G = window.__game, P = G.player; return { state: P.state, money: P.money, smg: P.ammo.smg, respawning: G.game.respawning, stateT: P.stateT, gstate: G.state }; });
console.log('  respawn:', JSON.stringify(resp));
ok(resp.state === 'playing' && resp.money === Infinity && resp.smg > 0, 'respawn keeps free play (money + weapons)');

// ---- enemy fire damages the jet
const hit = await ev(() => {
  const G = window.__game, P = G.player;
  G.debug.prep();
  G.air.callJet();
  const j = P.aircraft;
  const h0 = j.health;
  for (let i = 0; i < 10; i++) G.weapons.fireFrom(j.pos.x + 30, j.pos.y - 5, j.pos.z, j.pos.x, j.pos.y, j.pos.z, 'smg', null, null, 0.1);
  return { h0, h1: j.health };
});
ok(hit.h1 < hit.h0, 'bullets damage the jet');
ok(errs.length === 0, 'no errors' + (errs.length ? ':\n  ' + errs.slice(0, 8).join('\n  ') : ''));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
