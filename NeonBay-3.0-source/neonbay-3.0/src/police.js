// Wanted level, police dispatch, pursuit AI, cops on foot, helicopter
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, rng, dist, damp, dampAngle, lerp } from './utils.js';
import { spawnVehicle, removeVehicle, canSpawnVehicle } from './vehicles.js';
import { DriverAI, inView, LANE } from './traffic.js';
import { WEAPONS } from './weapons.js';

const THRESH = [50, 250, 700, 1400, 2400];
const COP_LOOK = { role: 'cop', skin: '#e0ac85', hair: '#1c1410', shirt: '#8fb8de', pants: '#1d2b4a', shoes: '#111111', hairStyle: 'short', cap: '#1d2b4a', sleeves: 'short', vest: '#1f2f52', belt: '#111111', scale: 1.02, wide: 1.06 };
const SKINS = ['#f1c7a1', '#e0ac85', '#c68a62', '#a66d47', '#7a4a2c'];

class CopAI {
  constructor(cop, unit) {
    this.cop = cop; this.unit = unit;
    this.fireCd = rng.range(0.5, 1.5);
    this.arrestT = 0;
    this.strafe = rng.sign();
    this.loseT = 0;
  }
  carjacked() { }
  panic() { }
  update(dt) {
    const c = this.cop, P = G.player, pol = G.police;
    if (!c.alive || c.fall) return;
    const tgt = P.pos;
    const d = dist(c.pos.x, c.pos.z, tgt.x, tgt.z);
    let tx = tgt.x, tz = tgt.z, spd = 5.4;
    if (pol.stars === 0) {
      // go away calmly
      spd = 1.4; tx = c.pos.x + Math.sin(c.yaw) * 5; tz = c.pos.z + Math.cos(c.yaw) * 5;
      c.aim = damp(c.aim, 0, 6, dt);
    } else {
      const los = pol.los(c.pos.x, c.pos.y + 1.5, c.pos.z);
      const shoot = pol.stars >= 2 || pol.copsHostile;
      if (shoot && los && d < 38 && P.state === 'playing') {
        c.aim = damp(c.aim, 1, 8, dt);
        c.yaw = dampAngle(c.yaw, Math.atan2(tgt.x - c.pos.x, tgt.z - c.pos.z), 10, dt);
        c.aimPitch = 0;
        if (d < 13) { spd = 1.6; const sx = Math.cos(c.yaw) * this.strafe, sz = -Math.sin(c.yaw) * this.strafe; tx = c.pos.x + sx * 3; tz = c.pos.z + sz * 3; }
        this.fireCd -= dt;
        if (this.fireCd <= 0) {
          this.fireCd = rng.range(0.6, 1.3) / (1 + pol.stars * 0.12);
          const m = G.weapons.muzzlePos(c, new THREE.Vector3());
          const pv = P.vehicle;
          const ty = pv ? pv.pos.y + 1.0 : P.char.pos.y + 1.1;
          // accuracy
          const sp = P.speed;
          const acc = 4.5 + d * 0.16 + sp * 0.45;
          if (this.reactT === undefined) this.reactT = 0.8;
          if (this.reactT > 0) { this.reactT -= dt; } else
          G.weapons.fireFrom(m.x, m.y, m.z, tgt.x, ty, tgt.z, c.weaponId || 'pistol', c, null, acc, 0.3 + pol.stars * 0.05);
        }
      } else {
        c.aim = damp(c.aim, 0, 6, dt);
        if (d < 1.5) spd = 0;
      }
      // arrest
      if (pol.stars <= 1 && !pol.copsHostile && P.state === 'playing') {
        const pv = P.vehicle;
        const near = pv ? (d < pv.t.l / 2 + 1.5 && Math.abs(pv.speed) < 1.2) : (d < 1.6);
        if (near) { this.arrestT += dt; spd = 0; if (this.arrestT > (pv ? 2.0 : 1.3)) P.bust(); }
        else this.arrestT = Math.max(0, this.arrestT - dt);
      }
    }
    const dx = tx - c.pos.x, dz = tz - c.pos.z, l = Math.hypot(dx, dz);
    if (l > 0.1 && spd > 0) {
      c.vel.x = damp(c.vel.x, (dx / l) * spd, 8, dt); c.vel.z = damp(c.vel.z, (dz / l) * spd, 8, dt);
      if (c.aim < 0.5) c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 8, dt);
    } else { c.vel.x = damp(c.vel.x, 0, 8, dt); c.vel.z = damp(c.vel.z, 0, 8, dt); }
  }
}

export class Police {
  constructor() {
    this.heat = 0; this.stars = 0;
    this.seenT = 0; this.lastCheck = 0;
    this.units = []; // {v, ai, deployed}
    this.cops = new Set();
    this.dispatchT = 0;
    this.heli = null;
    this.copsHostile = false;
    this.flash = false;
    this.lastCrimeAt = -10;
  }

  get wantedFlash() { return this.stars > 0 && this.seenT > 3; }

  los(x, y, z) {
    const P = G.player.pos;
    const dx = P.x - x, dy = P.y + 1.2 - y, dz = P.z - z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1) return true;
    const h = G.city.grid.raycast(x, y, z, dx / d, dy / d, dz / d, d, (b) => b.kind === 'building' || b.kind === 'container');
    return !h;
  }

  copNear(x, z, r) {
    for (const c of this.cops) if (c.alive && dist(c.pos.x, c.pos.z, x, z) < r) return true;
    for (const u of this.units) if (u.v.alive && dist(u.v.pos.x, u.v.pos.z, x, z) < r) return true;
    for (const v of G.vehicles) if (v.isPolice && v.alive && v.driver && dist(v.pos.x, v.pos.z, x, z) < r) return true;
    return false;
  }

  crime(type, x, z, extra = 0) {
    if (G.player.state !== 'playing' || G.missions && G.missions.noWanted) return;
    if (G.powers && (G.powers.noPolice || G.powers.wantedLock >= 0)) return;
    const copSees = this.copNear(x, z, 55);
    let add = 0, minStars = 0;
    switch (type) {
      case 'gunfire': add = copSees ? 10 : 2.5; if (copSees) minStars = 1; break;
      case 'assault': add = copSees ? 50 : 12; if (copSees) minStars = 1; if (extra === 2) { add = 120; minStars = 2; this.copsHostile = true; } break;
      case 'hitped': add = copSees ? 45 : 18; if (copSees) minStars = 1; break;
      case 'murder': add = copSees ? 120 : 65; if (copSees) minStars = 1; break;
      case 'carjack': add = copSees ? 60 : 8; if (copSees || extra === 2) minStars = 1; break;
      case 'copcar': add = 60; minStars = 1; break;
      case 'cophurt': add = 90; minStars = 2; this.copsHostile = true; break;
      case 'copkill': add = 260; minStars = 2; this.copsHostile = true; break;
      case 'copcarhit': add = 40; minStars = 1; break;
      case 'explosion': add = 70; minStars = copSees ? 2 : 1; break;
      case 'mission': add = extra; break;
    }
    if (G.missions && G.missions.wantedMul !== undefined) add *= G.missions.wantedMul;
    this.heat += add;
    let s = 0; for (const t of THRESH) if (this.heat >= t) s++;
    s = Math.max(s, minStars, this.stars);
    s = Math.min(5, s);
    if (G.missions && G.missions.maxWanted !== undefined) s = Math.min(s, G.missions.maxWanted);
    if (s > this.stars) {
      if (this.stars === 0) this.seenT = 0;
      this.setStars(s);
    }
    if (add > 0) this.lastCrimeAt = G.time;
  }

  setStars(s, quiet) {
    const prev = this.stars;
    this.stars = s;
    if (prev === 0 && s > 0) { this.everSeen = false; this.wantedT = 0; this.seenT = 0; }
    if (s > 0) this.heat = Math.max(this.heat, s === 1 ? 50 : THRESH[s - 1]);
    if (s > prev && G.hud && !quiet) G.hud.wantedUp();
    if (s === 0) { this.heat = 0; this.copsHostile = false; this.endPursuit(); }
    if (G.audio) G.audio.setWanted(s);
  }

  clear() { this.setStars(0); this.seenT = 0; }

  makeCop(c) {
    c.isCop = true;
    c.setWeapon('pistol');
    c.ai = new CopAI(c, null);
    this.cops.add(c);
    return c;
  }

  spawnCopPed(x, z, unit, swat = false) {
    const look = swat ? { ...COP_LOOK, shirt: '#1d1f24', pants: '#1d1f24', vest: '#2b2e33', cap: '#1d1f24', sleeves: 'long', skin: rng.pick(SKINS) } : { ...COP_LOOK, skin: rng.pick(SKINS) };
    const c = G.pedSys.create(look, x, z, { kind: 'cop', health: swat ? 180 : 110 });
    c.isCop = true; c.copUnit = unit;
    c.setWeapon(swat || this.stars >= 5 ? 'rifle' : this.stars >= 4 ? 'smg' : 'pistol');
    c.ai = new CopAI(c, unit);
    this.cops.add(c);
    return c;
  }
  copRemoved(c) { this.cops.delete(c); }

  copHurt(c, attacker, type) {
    if (attacker && attacker.isPlayer) this.crime('cophurt', c.pos.x, c.pos.z);
  }
  copKilled(c, attacker) {
    this.cops.delete(c);
    if (attacker && attacker.isPlayer) this.crime('copkill', c.pos.x, c.pos.z);
  }

  adoptPatrol(v) {
    v.onDamage = (amt, attacker) => { if (attacker && attacker.isPlayer && amt > 5) this.crime('copcarhit', v.pos.x, v.pos.z); };
  }

  // spawn a pursuit car on a road out of view
  dispatchCar() {
    const P = G.player, city = G.city;
    if (!canSpawnVehicle()) return;
    for (let t = 0; t < 12; t++) {
      const e = rng.pick(city.edges);
      const A = city.nodes[e.a], B = city.nodes[e.b];
      const fwd = rng.chance(0.5);
      const a = fwd ? A : B, b = fwd ? B : A;
      const s = rng.range(15, e.len - 15);
      const dx = (b.x - a.x) / e.len, dz = (b.z - a.z) / e.len;
      const x = a.x + dx * s - dz * LANE, z = a.z + dz * s + dx * LANE;
      const d = dist(x, z, P.pos.x, P.pos.z);
      if (d < 70 || d > 150 || inView(x, 1, z, 4)) continue;
      // five stars: SWAT in armoured trucks join the patrol cars
      const swat = this.stars >= 5 && rng.chance(0.45);
      const v = spawnVehicle(swat ? 'armored' : 'police', x, z, Math.atan2(dx, dz), swat ? { color: '#1d1f24' } : {});
      if (!v) return;
      v.swat = swat;
      v.policeUnit = true; v.sleeping = false; v.siren = true;
      const ai = new DriverAI(v, { mode: 'chase', cruise: 28 });
      ai.chaseSpeed = 26 + this.stars * 3;
      v.ai = ai;
      v.driver = { placeholder: true, isPlayer: false, ai, isCop: true, hurt() {}, knockdown() {}, get pos() { return v.pos; } };
      ai.dest = { x: P.pos.x, z: P.pos.z };
      ai.placeOnEdge(a.id, b.id, s);
      ai.path = null;
      const u = { v, ai, deployed: false, replanT: 0, stuck: 0 };
      this.adoptPatrol(v);
      this.units.push(u);
      return u;
    }
  }

  convertPatrols() {
    // nearby traffic police cars join the chase
    if (!G.traffic) return;
    for (const v of [...G.traffic.cars]) {
      if (!v.isPolice || !v.alive || !v.driver || !v.driver.placeholder) continue;
      if (this.units.some((u) => u.v === v)) continue;
      if (dist(v.pos.x, v.pos.z, G.player.pos.x, G.player.pos.z) > 160) continue;
      G.traffic.cars.delete(v);
      v.policeUnit = true; v.siren = true;
      const ai = v.ai; ai.mode = 'chase'; ai.chaseSpeed = 26 + this.stars * 3; ai.dest = { x: G.player.pos.x, z: G.player.pos.z };
      this.units.push({ v, ai, deployed: false, replanT: 0, stuck: 0 });
    }
  }

  deploy(u) {
    if (u.deployed) return;
    u.deployed = true;
    const v = u.v;
    v.siren = true;
    v.input.throttle = 0; v.input.handbrake = true;
    const n = v.swat ? 4 : this.stars >= 3 ? 2 : rng.chance(0.6) ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const p = v.doorPos(i % 2 === 0 ? 1 : -1);
      const c = this.spawnCopPed(p.x + (i > 1 ? Math.sin(v.yaw) * 2 : 0), p.z + (i > 1 ? Math.cos(v.yaw) * 2 : 0), u, !!v.swat);
      c.yaw = v.yaw;
    }
    v.driver = null; v.ai = null;
    v.lastTouched = G.time;
  }

  // three stars and up: two cruisers parked across the road ahead of a driving suspect
  roadblock() {
    const P = G.player, city = G.city, pv = P.vehicle;
    if (!pv || Math.abs(pv.speed) < 8 || !canSpawnVehicle()) return;
    const sp = Math.hypot(pv.vel.x, pv.vel.z) || 1, fx = pv.vel.x / sp, fz = pv.vel.z / sp;
    let best = null, bs = -1;
    for (const e of city.edges) {
      const A = city.nodes[e.a], B = city.nodes[e.b];
      const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, dx = mx - P.pos.x, dz = mz - P.pos.z, d = Math.hypot(dx, dz);
      if (d < 100 || d > 185) continue;
      const ahead = (dx * fx + dz * fz) / d;
      if (ahead < 0.8 || (d < 140 && inView(mx, 1, mz, 6))) continue;
      if (ahead > bs) { bs = ahead; best = { e, A, B, mx, mz }; }
    }
    if (!best) return;
    const ex = (best.B.x - best.A.x) / best.e.len, ez = (best.B.z - best.A.z) / best.e.len;
    const yaw = Math.atan2(ex, ez) + Math.PI / 2;
    for (const s of [-1, 1]) {
      const x = best.mx - ez * LANE * 1.1 * s, z = best.mz + ex * LANE * 1.1 * s;
      const v = spawnVehicle('police', x, z, yaw + (s > 0 ? 0.25 : -0.25), { parked: true });
      if (!v) continue;
      v.policeUnit = true; v.siren = true; v.roadblock = true;
      this.adoptPatrol(v);
      const u = { v, ai: null, deployed: true, replanT: 0, stuck: 0 };
      this.units.push(u);
      const c = this.spawnCopPed(x + ex * 3 * s, z + ez * 3 * s, u, false); c.yaw = Math.atan2(-fx, -fz);
    }
    if (G.hud) G.hud.notify('<b class="r">מחסום משטרה</b> לפניך!', 2500);
  }

  // on the water: police boats give chase
  updateBoats(dt) {
    const P = G.player;
    const wet = !!(P.vehicle && (P.vehicle.t.boat || P.vehicle.swimming)) || P.char.inWater;
    this.boats = (this.boats || []).filter((b) => b.alive && G.vehicles.includes(b));
    if (this.stars >= 2 && wet) {
      this.boatT = (this.boatT || 0) - dt;
      if (this.boatT <= 0 && this.boats.length < Math.min(3, this.stars - 1)) {
        this.boatT = 6;
        const a0 = Math.random() * Math.PI * 2;
        for (let k = 0; k < 24; k++) {
          const a = a0 + (k % 8) * (Math.PI / 4), r = 120 + Math.floor(k / 8) * 50;
          const x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
          if (G.city.groundHeight(x, z) > -2.5 || (r < 170 && inView(x, 1, z, 6))) continue;
          const v = spawnVehicle('policeboat', x, z, Math.atan2(P.pos.x - x, P.pos.z - z));
          if (!v) break;
          v.siren = true; v.policeUnit = true; v.sleeping = false;
          v.driver = { placeholder: true, isPlayer: false, isCop: true, hurt() {}, knockdown() {}, get pos() { return v.pos; } };
          this.adoptPatrol(v);
          this.boats.push(v);
          break;
        }
      }
    }
    for (const b of this.boats) {
      if (!this.stars || !b.driver) { b.siren = false; b.policeUnit = false; b.input.throttle = 0; b.driver = null; continue; }
      const dx = P.pos.x - b.pos.x, dz = P.pos.z - b.pos.z, d = Math.hypot(dx, dz);
      let diff = Math.atan2(dx, dz) - b.yaw;
      diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      b.input.steer = clamp(-diff * 2.2, -1, 1);
      b.input.throttle = d > 14 ? 1 : 0.15;
      b.wake();
      if (d > 420) { b.driver = null; b.policeUnit = false; }
    }
  }

  endPursuit() {
    for (const u of this.units) {
      if (!u.v.alive) continue;
      u.v.siren = false;
      if (u.deployed) u.v.policeUnit = false;
      if (!u.deployed && u.ai) { u.ai.mode = 'wander'; u.ai.dest = null; u.ai.path = null; u.ai.cruise = 12; u.v.policeUnit = false; if (G.traffic) G.traffic.cars.add(u.v); }
    }
    this.units = [];
    if (this.heli) this.heli.leave = true;
  }

  update(dt) {
    const P = G.player;
    if (!P) return;
    // visibility checks
    this.lastCheck -= dt;
    if (this.stars > 0) {
      if (this.lastCheck <= 0) {
        this.lastCheck = 0.4;
        let seen = false;
        const px = P.pos.x, pz = P.pos.z;
        for (const c of this.cops) if (c.alive && dist(c.pos.x, c.pos.z, px, pz) < 70 && this.los(c.pos.x, c.pos.y + 1.6, c.pos.z)) { seen = true; break; }
        if (!seen) for (const u of this.units) if (u.v.alive && dist(u.v.pos.x, u.v.pos.z, px, pz) < 85 && this.los(u.v.pos.x, u.v.pos.y + 1.6, u.v.pos.z)) { seen = true; break; }
        if (!seen && this.heli && this.heli.alive && !this.heli.leave && dist(this.heli.pos.x, this.heli.pos.z, px, pz) < 70) seen = true;
        if (!seen) for (const u of this.units) if (u.v.alive && dist(u.v.pos.x, u.v.pos.z, px, pz) < 35) { seen = true; break; }
        if (seen) { this.seenT = 0; this.everSeen = true; }
      }
      this.wantedT = (this.wantedT || 0) + dt;
      if (this.everSeen || this.wantedT > 30) this.seenT += dt;
      const evade = 10 + this.stars * 4;
      if (this.seenT > evade && G.time - this.lastCrimeAt > 3) { this.clear(); if (G.hud) G.hud.notify('איבדת את המשטרה'); }
    }
    // dispatch
    if (this.stars > 0) {
      this.dispatchT -= dt;
      if (this.dispatchT <= 0) {
        this.dispatchT = 2.5;
        this.convertPatrols();
        const want = [0, 1, 2, 3, 4, 5][this.stars] + (this.stars >= 4 ? 1 : 0);
        const active = this.units.filter((u) => u.v.alive && !u.deployed).length;
        if (active < want) this.dispatchCar();
        if (this.stars >= 4 && !this.heli && G.time > (this.heliCd || 0)) this.heli = new Heli();
        if (this.stars >= 3 && G.time > (this.blockCd || 0)) { this.blockCd = G.time + 28; this.roadblock(); }
      }
    }
    this.updateBoats(dt);
    // unit AI
    const pp = P.pos;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const v = u.v;
      if (!v.alive || v.removeMe || !G.vehicles.includes(v)) { this.units.splice(i, 1); continue; }
      if (u.deployed || !u.ai) continue;
      const ai = u.ai;
      const d = dist(v.pos.x, v.pos.z, pp.x, pp.z);
      ai.dest = { x: pp.x, z: pp.z };
      const pv = P.vehicle;
      const los = d < 50 && this.los(v.pos.x, v.pos.y + 1.4, v.pos.z);
      if (los && d < 45) {
        // direct pursuit with lead
        const lead = pv ? clamp(d / 30, 0, 1) * 0.8 : 0;
        ai.direct = { x: pp.x + (pv ? pv.vel.x * lead : 0), z: pp.z + (pv ? pv.vel.z * lead : 0) };
        ai.chaseVehicle = pv;
        ai.ignoreObstacle = pv;
        ai.chaseSpeed = pv ? clamp(Math.abs(pv.speed) + 8, 12, 50) : clamp(d * 1.2, 2, 22);
      } else {
        ai.direct = null;
        ai.chaseSpeed = 26 + this.stars * 3;
        u.replanT -= dt;
        if (u.replanT <= 0) { u.replanT = 3.5; const tn = G.city.nearestNode(pp.x, pp.z).id; if (tn !== u.lastTarget || ai.stuckT > 1) { u.lastTarget = tn; ai.replan(); } }
      }
      // deploy cops when close and player on foot / stopped
      const stopped = !pv || Math.abs(pv.speed) < 2;
      if (d < (pv ? 14 : 16) && stopped) { if (Math.abs(v.speed) < 3) this.deploy(u); else { v.input.throttle = -1; } }
      // can't get closer by car (player inside a lot/alley): go on foot
      if (!pv && d < 75 && Math.abs(v.speed) < 2.5) { u.slowT = (u.slowT || 0) + dt; if (u.slowT > 2.5) this.deploy(u); } else u.slowT = 0;
      // despawn far away units
      if (d > 260 && !inView(v.pos.x, 1, v.pos.z, 4)) { this.units.splice(i, 1); removeVehicle(v); continue; }
      ai.update(dt);
    }
    // cops: remove far ones when not wanted
    for (const c of [...this.cops]) {
      if (!G.pedSys.peds.includes(c)) { this.cops.delete(c); continue; }
    }
    if (this.heli) { this.heli.update(dt); if (this.heli.gone) { if (!this.heli.alive) this.heliCd = G.time + 60; this.heli.dispose(); this.heli = null; } }
  }
}

// Police helicopter
class Heli {
  constructor() {
    const g = new THREE.Group();
    const mat = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0x000000 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 4.4), mat(0x1d2b4a)); body.position.y = 0;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 1.2), mat(0x203050)); nose.position.set(0, -0.2, 2.6);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.0, 1.0), mat(0x1a2a35)); glass.position.set(0, 0.3, 2.4);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 5.5), mat(0x1d2b4a)); tail.position.set(0, 0.4, -4.6);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.4, 0.8), mat(0xf4f6f8)); fin.position.set(0, 1.0, -7.1);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.3, 4.0), mat(0xf4f6f8)); stripe.position.y = -0.2;
    const skidL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 4.2), mat(0x333333)); skidL.position.set(1.1, -1.4, 0);
    const skidR = skidL.clone(); skidR.position.x = -1.1;
    this.rotor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.08, 0.4), mat(0x222222)); this.rotor.position.y = 1.25;
    this.rotor2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 11), mat(0x222222)); this.rotor2.position.y = 1.25;
    this.trotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.25), mat(0x222222)); this.trotor.position.set(0.2, 1.0, -7.2);
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.3), new THREE.MeshBasicMaterial({ color: 0xff2020 })); light.position.set(0, 1.1, -1.5);
    g.add(body, nose, glass, tail, fin, stripe, skidL, skidR, this.rotor, this.rotor2, this.trotor, light);
    g.traverse((o) => { o.castShadow = true; });
    // search light cone
    const cone = new THREE.Mesh(new THREE.ConeGeometry(7, 38, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.y = -19; this.cone = cone;
    const spotHolder = new THREE.Group(); spotHolder.add(cone); g.add(spotHolder); this.spotHolder = spotHolder;
    this.mesh = g;
    G.scene.add(g);
    const P = G.player.pos;
    const a = rng.range(0, Math.PI * 2);
    this.pos = new THREE.Vector3(P.x + Math.cos(a) * 200, 60, P.z + Math.sin(a) * 200);
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.alive = true; this.health = 650; this.leave = false; this.gone = false;
    this.fireCd = 3; this.burst = 0;
    this.offA = rng.range(0, 6.28);
    this.fallV = 0;
    this.isHeli = true;
  }
  hurt(amt, attacker) {
    if (!this.alive) return;
    this.health -= amt;
    if (this.health <= 0) { this.alive = false; if (attacker && attacker.isPlayer && G.police) G.police.crime('copkill', this.pos.x, this.pos.z); if (G.hud) G.hud.notify('הפלת את המסוק!'); }
  }
  update(dt) {
    const P = G.player.pos;
    this.rotor.rotation.y += dt * 25; this.rotor2.rotation.y = this.rotor.rotation.y;
    this.trotor.rotation.x += dt * 30;
    if (!this.alive) {
      this.fallV += 12 * dt;
      this.pos.y -= this.fallV * dt;
      this.yaw += dt * 4;
      if (G.effects && Math.random() < 0.5) G.effects.smoke(this.pos.x, this.pos.y, this.pos.z, 0.1, 1.5);
      const gy = G.city.groundHeight(this.pos.x, this.pos.z);
      if (this.pos.y < gy + 1) { G.weapons.explosion(this.pos.x, gy + 1, this.pos.z, G.player.char, null, 12, 300); this.gone = true; }
    } else if (this.leave) {
      this.vel.y = 8; this.pos.addScaledVector(this.vel, dt);
      this.pos.x += Math.cos(this.offA) * 20 * dt; this.pos.z += Math.sin(this.offA) * 20 * dt;
      if (this.pos.y > 140) this.gone = true;
    } else {
      this.offA += dt * 0.25;
      const tx = P.x + Math.cos(this.offA) * 22, tz = P.z + Math.sin(this.offA) * 22, ty = Math.max(G.city.groundHeight(P.x, P.z), 0) + 38;
      this.vel.x = damp(this.vel.x, (tx - this.pos.x) * 0.9, 1.5, dt);
      this.vel.z = damp(this.vel.z, (tz - this.pos.z) * 0.9, 1.5, dt);
      this.vel.y = damp(this.vel.y, (ty - this.pos.y) * 0.8, 1.5, dt);
      this.pos.addScaledVector(this.vel, dt);
      this.yaw = dampAngle(this.yaw, Math.atan2(P.x - this.pos.x, P.z - this.pos.z), 1.5, dt);
      // shooting
      if (G.police.stars >= 4 && G.player.state === 'playing') {
        this.fireCd -= dt;
        if (this.fireCd <= 0) {
          this.burst = 6; this.fireCd = rng.range(2.5, 4);
        }
        if (this.burst > 0 && (this._bt = (this._bt || 0) - dt) <= 0) {
          this._bt = 0.1; this.burst--;
          const pv = G.player.vehicle;
          G.weapons.fireFrom(this.pos.x, this.pos.y - 1.5, this.pos.z, P.x, (pv ? pv.pos.y + 1 : P.y + 1), P.z, 'smg', this, null, 5, 0.5);
        }
      }
    }
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.set(clamp(this.vel.z * 0.01, -0.2, 0.2) * 0, this.yaw, 0);
    this.mesh.rotation.x = clamp(Math.hypot(this.vel.x, this.vel.z) * 0.012, 0, 0.25);
    // search light points at player
    const dx = P.x - this.pos.x, dy = P.y - this.pos.y, dz = P.z - this.pos.z;
    this.spotHolder.lookAt(P.x, P.y, P.z);
    this.spotHolder.rotateX(-Math.PI / 2);
    this.cone.visible = G.night > 0.3 && this.alive;
    void dx; void dy; void dz;
    if (G.audio) G.audio.heli(this.pos.x, this.pos.z, this.alive && !this.gone);
  }
  dispose() { G.scene.remove(this.mesh); if (G.audio) G.audio.heli(0, 0, false); }
}
