// Pedestrians: sidewalk walking, crossing, fleeing, fighting back; spawning around the player
import * as THREE from 'three';
import { G, later } from './globals.js';
import { Character, randomLook } from './character.js';
import { clamp, rng, dist, damp, dampAngle } from './utils.js';
import { inView } from './traffic.js';
import { DynGrid } from './physics.js';

const SIDE_DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // travel direction on each ring side for dir=+1
const SIDE_OUT = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // outward normal (toward road)
const _pt = { x: 0, z: 0, side: 0 };
const _q = [];
const _near = [];

const c0Umb = (c) => { c.umbrella = false; };
export class PedAI {
  constructor(ped) {
    this.ped = ped;
    this.state = 'walk';
    this.g = null; this.s = 0; this.dir = 1; this.lat = 0;
    this.speed = rng.range(1.1, 1.55);
    this.cross = null;
    this.threat = null; this.fleeT = 0;
    this.fightT = 0; this.punchCd = 0;
    this.tough = rng.chance(0.22);
    // v3 personality: how brave and how curious this person is, and whether they film everything on their phone;
    // a short memory of the hero (what he did, when) colours how they react when he comes by again
    const b = (Math.random() + Math.random()) / 2;
    this.pers = { courage: this.tough ? 0.65 + Math.random() * 0.35 : b, curiosity: Math.random(), films: rng.chance(0.3) };
    this.mem = null; // { kind: 'fear' | 'anger' | 'thanks', t }
    this.idleT = 0;
    this.lastSide = -1;
    this.talkT = 0;
  }
  attach(g, s) {
    this.g = g; this.s = s; this.state = 'walk';
    this.lastSide = G.city.ringPoint(g, s, _pt).side;
  }
  reattach() {
    const p = this.ped.pos, city = G.city;
    let g = city.slabAt(p.x, p.z);
    if (!g) {
      // nearest group by center
      let bd = Infinity;
      for (const gg of city.groups) { const d = Math.max(Math.abs(p.x - gg.cx) - (gg.x1 - gg.x0) / 2, Math.abs(p.z - gg.cz) - (gg.z1 - gg.z0) / 2); if (d < bd) { bd = d; g = gg; } }
    }
    if (g) this.attach(g, city.ringProject(g, p.x, p.z));
  }
  carjacked(by) {
    this.threat = by.char ? by.char.pos : by.pos;
    if (this.tough && !(G.player && G.player.cur !== 'fists')) { this.state = 'fight'; this.fightT = 12; }
    else { this.state = 'flee'; this.fleeT = rng.range(7, 11); }
  }
  // leave a seat / a conversation / a waiting spot (stand up and carry on walking)
  leaveSpot(walk) {
    const c = this.ped;
    if (this.spot && this.spot.busy === c) this.spot.busy = null;
    this.spot = null;
    if (this.state === 'sit') { c.pos.y = G.city.groundHeight(c.pos.x, c.pos.z); c.vel.set(0, 0, 0); }
    if (this.group) { this.group.broken = true; this.group = null; }
    c.act = null; c.actVar = 0; c.lookTarget = null; c.talking = 0;
    if (this.filming) { this.filming = false; if (c.propKind === 'phone') c.setProp(null); }
    if (walk) { this.state = 'walk'; this.speed = rng.range(1.1, 1.5); this.reattach(); }
  }
  // glance at the player close by, jump out of the way of a speeding car, run from a drawn gun
  sense() {
    const c = this.ped, P = G.player;
    if (!P || P.state !== 'playing' || this.state === 'flee' || this.state === 'fight') return;
    // sirens: people turn to watch, and step back from the kerb as it passes
    const sir = G.traffic && G.traffic.sirens;
    if (sir && sir.length && !this.seated) for (const e of sir) {
      const ex = e.pos.x - c.pos.x, ez = e.pos.z - c.pos.z, e2 = ex * ex + ez * ez;
      if (e2 < 900) { c.lookTarget = e.pos; this.sirenT = 3; if (e2 < 120) this.curbT = 2.5; if (e2 < 400 && Math.random() < 0.1) c.setMood('surprise', 1.2); break; }
    }
    if (this.sirenT > 0) { this.sirenT -= 0.25; if (this.sirenT <= 0 && c.lookTarget && sir && sir.some((e) => e.pos === c.lookTarget)) c.lookTarget = null; }
    const pp = P.pos, dx = pp.x - c.pos.x, dz = pp.z - c.pos.z, d2 = dx * dx + dz * dz;
    if (d2 > 900) { if (c.lookTarget && c.lookTarget === P.pos) c.lookTarget = null; return; }
    const v = P.vehicle;
    if (v && !v.t.air) {
      const sp2 = v.vel.x * v.vel.x + v.vel.z * v.vel.z;
      if (sp2 > 64 && d2 < 420) {
        const t = (-dx * v.vel.x - dz * v.vel.z) / sp2; // time until the car passes closest
        if (t > 0 && t < 1.5) {
          const cx = -dx - v.vel.x * t, cz = -dz - v.vel.z * t;
          if (cx * cx + cz * cz < 7) { this.dodge(v); return; }
        }
      }
      if (v.horn && d2 < 220) c.lookTarget = v.pos;
      else if (d2 < 30 && Math.abs(v.speed) < 2 && !c.lookTarget && Math.random() < 0.3) c.lookTarget = v.pos;
      return;
    }
    const pc = P.char;
    if (pc.aim > 0.45 && P.cur && P.cur !== 'fists' && d2 < 260 && !(G.powers && G.powers.invisible)) { this.panic(pp.x, pp.z, pc); return; }
    // remembers him: a frightened person hurries away when the hero comes close again, a brave one glares at him
    if (this.mem && G.time - this.mem.t < 90 && d2 < 64 && !(G.powers && G.powers.invisible)) {
      if (this.mem.kind === 'fear' && this.pers.courage < 0.7) { this.mem.t = G.time; this.panic(pp.x, pp.z, null, true); return; }
      if (this.mem.kind === 'fear' || this.mem.kind === 'anger') { c.lookTarget = pc.pos; c.setMood('anger', 2); }
    }
    if (d2 < 42) { if (!c.lookTarget && Math.random() < 0.65) c.lookTarget = pc.pos; }
    else if (c.lookTarget === pc.pos && d2 > 110) c.lookTarget = null;
  }
  dodge(v) {
    const c = this.ped;
    const sp = Math.hypot(v.vel.x, v.vel.z) || 1, hx = v.vel.x / sp, hz = v.vel.z / sp;
    const side = (c.pos.x - v.pos.x) * -hz + (c.pos.z - v.pos.z) * hx >= 0 ? 1 : -1;
    this.leaveSpot(false);
    this.threat = { x: c.pos.x + hz * side * 6, z: c.pos.z - hx * side * 6 }; // run sideways out of the car's path
    this.state = 'flee'; this.fleeT = rng.range(1.2, 2.2); this.speed = rng.range(5.6, 6.8);
    if (G.audio && rng.chance(0.3)) G.audio.scream(c.pos.x, c.pos.z);
  }
  panic(x, z, by, memory = false) {
    if (this.state === 'dead') return;
    if (this.state === 'fight' && by && by.isPlayer && G.player.cur === 'fists') return;
    const c = this.ped, pr = this.pers, d = dist(c.pos.x, c.pos.z, x, z);
    const byHero = !!(by && (by.isPlayer || (G.player && by === G.player.char)));
    if (byHero) this.mem = { kind: pr.courage > 0.75 ? 'anger' : 'fear', t: G.time };
    // curious people with a phone keep their distance and film it (not when it is right next to them)
    if (!memory && pr.films && pr.curiosity > 0.55 && d > 16 && d < 45 && this.state !== 'sit' && !c.child) {
      if (this.film(x, z, d)) return;
    }
    this.leaveSpot(false);
    c0Umb(c);
    this.threat = { x, z };
    // a few duck down first when it is close (gunfire, explosions), then run
    if (!memory && d < 14 && pr.courage > 0.3 && pr.courage < 0.55 && rng.chance(0.5)) { this.state = 'duck'; this.duckT = rng.range(0.8, 1.6); c.act = 'kneel'; c.setMood('fear', 2); return; }
    this.state = 'flee';
    c.setMood('fear', 1 + (1 - pr.courage) * 2);
    // the nervous run further and faster; the brave only get out of the way
    this.fleeT = rng.range(6, 10) * (1.4 - pr.courage * 0.7);
    this.speed = rng.range(5.2, 6.6) * (1.08 - pr.courage * 0.12);
    if (G.audio && rng.chance(0.08 + (1 - pr.courage) * 0.2)) G.audio.scream(c.pos.x, c.pos.z);
  }
  // stand at a safe distance with the phone up, filming what happens
  film(x, z, d) {
    const c = this.ped;
    this.leaveSpot(false);
    const a = Math.atan2(c.pos.x - x, c.pos.z - z), r = Math.max(16, Math.min(28, d));
    this.state = 'goto'; this.after = 'watch'; this.gotoP = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
    this.watchP = { x, y: 0, z }; this.watchYaw = a + Math.PI; this.filming = true;
    c.setMood('surprise', 1.5);
    if (!c.propKind) c.setProp('phone');
    return true;
  }
  update(dt) {
    const c = this.ped, city = G.city;
    if (!c.alive) { c.vel.x = damp(c.vel.x, 0, 3, dt); c.vel.z = damp(c.vel.z, 0, 3, dt); return; }
    if (c.fall) {
      // knocked off a chair / out of a conversation: get up and hurry away afterwards
      // (not someone in a street scene: a fighter knocked down gets up and goes on — the scene decides when it ends)
      if ((this.state === 'sit' || this.state === 'idle') && !c.inEvent) { this.leaveSpot(false); this.state = 'flee'; this.fleeT = rng.range(4, 7); this.threat = { x: c.pos.x + rng.range(-1, 1), z: c.pos.z + rng.range(-1, 1) }; this.speed = rng.range(4.5, 6); }
      return;
    }
    this.senseT = (this.senseT || Math.random() * 0.3) - dt;
    if (this.senseT <= 0) { this.senseT = 0.22 + Math.random() * 0.12; this.sense(); }
    if (this.state === 'duck') {
      // ducking for cover a moment, then running
      c.vel.x = damp(c.vel.x, 0, 10, dt); c.vel.z = damp(c.vel.z, 0, 10, dt);
      this.duckT -= dt;
      if (this.duckT <= 0) { c.act = null; const t = this.threat || c.pos; this.state = 'flee'; this.fleeT = rng.range(5, 8); this.speed = rng.range(5.4, 6.6); this.threat = t; }
      return;
    }
    if (this.state === 'sit' || this.state === 'idle') {
      // sitting at a café, chatting on the sidewalk, waiting at the bus stop...
      this.holdT -= dt;
      c.vel.x = damp(c.vel.x, 0, 10, dt); c.vel.z = damp(c.vel.z, 0, 10, dt);
      if (this.face !== undefined && this.face !== null) c.yaw = dampAngle(c.yaw, this.face, 5, dt);
      if (this.holdT <= 0) this.leaveSpot(true);
      return;
    }
    let tx = c.pos.x, tz = c.pos.z, spd = 0;
    if (this.state === 'walk') {
      if (!this.g) { this.reattach(); return; }
      if (this.idleT > 0) {
        this.idleT -= dt; spd = 0;
      } else {
        this.s += this.dir * this.speed * dt;
        const r = this.g.ring;
        this.s = ((this.s % r.len) + r.len) % r.len;
        city.ringPoint(this.g, this.s + this.dir * 1.2, _pt);
        const side = _pt.side;
        if (side !== this.lastSide && this.lastSide >= 0) {
          // passed a corner: maybe cross street continuing straight
          const travel = this.dir > 0 ? SIDE_DIR[this.lastSide] : [-SIDE_DIR[this.lastSide][0], -SIDE_DIR[this.lastSide][1]];
          if (rng.chance(0.3)) {
            const cx = c.pos.x + travel[0] * 18, cz = c.pos.z + travel[1] * 18;
            const ng = city.slabAt(cx, cz);
            if (ng && ng !== this.g) { this.state = 'cross'; this.cross = { x: cx, z: cz, g: ng }; this.lastSide = side; return; }
          } else if (rng.chance(0.08)) this.idleT = rng.range(2, 6);
        }
        this.lastSide = side;
        const out = SIDE_OUT[side];
        let lat = this.lat;
        const zs = this.g.cafeZones;
        if (zs && zs.length && lat < -0.3) {
          // keep to the road side of café terraces
          const a = side === 0 || side === 2 ? _pt.x : _pt.z;
          for (let i = 0; i < zs.length; i++) { const zc = zs[i]; if (zc.side === side && a > zc.a0 && a < zc.a1) { lat = -0.3; break; } }
        }
        if (this.curbT > 0) { this.curbT -= dt; lat = Math.min(lat, -1.1); }
        tx = _pt.x + out[0] * lat; tz = _pt.z + out[1] * lat;
        spd = this.speed;
        // the weather: an umbrella, or a quicker step with the head down
        const rain = G.weather ? G.weather.rain : 0;
        if (rain > 0.35 && !c.jogger) { if (this.umbPref === undefined) this.umbPref = Math.random() < 0.62; c.umbrella = this.umbPref; if (!this.umbPref) spd *= 1.3; }
        else if (c.umbrella && rain < 0.2) c.umbrella = false;
        // shopping: walk up to a shop front and go in
        this.shopT = (this.shopT ?? 15 + Math.random() * 60) - dt;
        if (this.shopT <= 0) {
          this.shopT = 25 + Math.random() * 60;
          const d0 = this.g.d;
          if ((d0 === 'M' || d0 === 'D' || d0 === 'O' || d0 === 'N') && Math.random() < 0.35 && !this.mission) {
            const fx = _pt.x - out[0] * 2.05, fz = _pt.z - out[1] * 2.05;
            if (G.city.grid.queryCircle(fx - out[0] * 0.3, fz - out[1] * 0.3, 0.1, _q).some((b) => b.kind === 'building' && b.maxY > 4)) { this.state = 'goto'; this.gotoP = { x: fx, z: fz }; this.after = 'shop'; return; }
          }
        }
      }
    } else if (this.state === 'goto') {
      // walking to a point: a shop door (then gone inside), or a spot to watch something happening
      tx = this.gotoP.x; tz = this.gotoP.z; spd = this.after === 'watch' ? 1.6 : this.speed;
      if (dist(c.pos.x, c.pos.z, tx, tz) < (this.after === 'shop' ? 0.45 : 0.6)) {
        if (this.after === 'shop') { this.state = 'inside'; c.leaveWorld = true; c.vel.set(0, 0, 0); return; }
        this.state = 'idle'; this.holdT = 12 + Math.random() * 25; this.face = this.watchYaw; c.act = this.filming ? 'film' : 'watch'; c.lookTarget = this.watchP || null;
      }
    } else if (this.state === 'cross') {
      tx = this.cross.x; tz = this.cross.z; spd = this.speed * 1.15;
      if (dist(c.pos.x, c.pos.z, tx, tz) < 1.2) { this.attach(this.cross.g, city.ringProject(this.cross.g, c.pos.x, c.pos.z)); }
    } else if (this.state === 'flee') {
      this.fleeT -= dt;
      const th = this.threat || c.pos;
      let ax = c.pos.x - th.x, az = c.pos.z - th.z;
      const l = Math.hypot(ax, az) || 1;
      tx = c.pos.x + (ax / l) * 5; tz = c.pos.z + (az / l) * 5;
      spd = this.speed;
      if (this.fleeT <= 0) { this.state = 'walk'; this.speed = rng.range(1.1, 1.55); this.reattach(); }
    } else if (this.state === 'fight') {
      this.fightT -= dt;
      const P = G.player;
      const tgt = P.vehicle ? null : P.char;
      if (!tgt || !tgt.alive || this.fightT <= 0 || dist(c.pos.x, c.pos.z, tgt.pos.x, tgt.pos.z) > 25 || P.cur !== 'fists') {
        this.state = 'flee'; this.fleeT = 6; this.threat = P.pos.clone ? P.pos.clone() : P.pos; this.speed = 5.5;
      } else {
        const d = dist(c.pos.x, c.pos.z, tgt.pos.x, tgt.pos.z);
        tx = tgt.pos.x; tz = tgt.pos.z; spd = d > 1.2 ? 4.8 : 0;
        this.punchCd -= dt;
        c.yaw = dampAngle(c.yaw, Math.atan2(tgt.pos.x - c.pos.x, tgt.pos.z - c.pos.z), 10, dt);
        if (d < 1.4 && this.punchCd <= 0) {
          this.punchCd = rng.range(0.8, 1.3);
          c.punchT = 0; c.punchN = (c.punchN || 0) + 1;
          later(0.14, () => { if (c.alive && !c.fall && dist(c.pos.x, c.pos.z, tgt.pos.x, tgt.pos.z) < 1.7) { tgt.hurt(rng.range(5, 9), c, 'melee'); if (G.audio) G.audio.punch(tgt.pos.x, tgt.pos.z); } });
        }
      }
    }
    const dx = tx - c.pos.x, dz = tz - c.pos.z, l = Math.hypot(dx, dz);
    if (l > 0.05 && spd > 0) {
      c.vel.x = damp(c.vel.x, (dx / l) * spd, 8, dt); c.vel.z = damp(c.vel.z, (dz / l) * spd, 8, dt);
      if (this.state !== 'fight') c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 8, dt);
    } else { c.vel.x = damp(c.vel.x, 0, 8, dt); c.vel.z = damp(c.vel.z, 0, 8, dt); }
  }
}

const GANG_LOOK = () => ({ role: 'gang', skin: rng.pick(['#e0ac85', '#c68a62', '#a66d47', '#f1c7a1']), hair: '#1c1410', shirt: rng.pick(['#1e4d2b', '#245c33', '#163d22']), pants: '#141414', shoes: '#111111', hairStyle: 'cap', cap: '#27c46a', sleeves: rng.chance(0.5) ? 'short' : 'long', scale: rng.range(0.98, 1.06), wide: rng.range(1.0, 1.12) });

export class GangAI {
  constructor(ped) {
    this.ped = ped;
    this.home = { x: ped.pos.x, z: ped.pos.z };
    this.hostile = false;
    this.fireCd = rng.range(0.8, 1.6);
    this.wanderT = 0; this.tx = ped.pos.x; this.tz = ped.pos.z;
    this.react = 0.9;
    this.state = 'gang';
  }
  carjacked() { this.hostile = true; }
  panic(x, z, by) { if (by && (by.isPlayer || (G.player && by === G.player.char))) this.hostile = true; }
  update(dt) {
    const c = this.ped, P = G.player;
    if (!c.alive || c.fall) return;
    const pp = P.pos;
    const d = dist(c.pos.x, c.pos.z, pp.x, pp.z);
    if (!this.hostile && G.pedSys.snakesHostile && d < 22 && P.state === 'playing') this.hostile = true;
    let tx = this.tx, tz = this.tz, spd = 0;
    if (this.hostile && P.state === 'playing' && d < 55) {
      c.aim = damp(c.aim, 1, 8, dt);
      c.yaw = dampAngle(c.yaw, Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z), 10, dt);
      if (d > 14) { tx = pp.x; tz = pp.z; spd = 4.6; } else spd = 0;
      const los = G.police.los(c.pos.x, c.pos.y + 1.5, c.pos.z);
      this.react -= dt;
      this.fireCd -= dt;
      if (los && d < 35 && this.react <= 0 && this.fireCd <= 0) {
        this.fireCd = rng.range(0.7, 1.5);
        const m = G.weapons.muzzlePos(c, new THREE.Vector3());
        const pv = P.vehicle;
        G.weapons.fireFrom(m.x, m.y, m.z, pp.x, pv ? pv.pos.y + 1 : P.char.pos.y + 1.1, pp.z, c.weaponId || 'pistol', c, null, 5 + d * 0.18 + P.speed * 0.4, 0.32);
      }
    } else {
      c.aim = damp(c.aim, 0, 6, dt);
      this.wanderT -= dt;
      if (this.wanderT <= 0) { this.wanderT = rng.range(3, 8); this.tx = this.home.x + rng.range(-4, 4); this.tz = this.home.z + rng.range(-4, 4); }
      tx = this.tx; tz = this.tz; spd = dist(c.pos.x, c.pos.z, tx, tz) > 0.8 ? 1.2 : 0;
      if (this.hostile && d > 70) this.hostile = false;
    }
    const dx = tx - c.pos.x, dz = tz - c.pos.z, l = Math.hypot(dx, dz);
    if (l > 0.1 && spd > 0) {
      c.vel.x = damp(c.vel.x, (dx / l) * spd, 8, dt); c.vel.z = damp(c.vel.z, (dz / l) * spd, 8, dt);
      if (c.aim < 0.5) c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 8, dt);
    } else { c.vel.x = damp(c.vel.x, 0, 8, dt); c.vel.z = damp(c.vel.z, 0, 8, dt); }
  }
}

export class PedSystem {
  constructor() {
    this.peds = [];
    this.target = 30;
    this.spawnT = 0;
    this.cgrid = new DynGrid(6);
  }
  // v3: busier streets (the realistic people cost little far away: a ~1.5k triangle model, animated every 2nd-3rd frame)
  setDensity(q) { this.target = q === 'low' ? 30 : q === 'high' ? 72 : 52; }

  create(look, x, z, opts = {}) {
    const c = new Character(look || randomLook(), opts);
    c.pos.set(x, G.city.groundHeight(x, z), z);
    c.addTo(G.scene);
    c.ai = opts.ai || new PedAI(c);
    c.onHurt = (amt, attacker, type) => this.onHurt(c, amt, attacker, type);
    c.onDeath = (attacker, type) => this.onDeath(c, attacker, type);
    this.peds.push(c);
    return c;
  }

  fromDriver(v, placeholder) {
    const p = v.doorPos();
    const c = this.create(null, p.x, p.z);
    c.yaw = v.yaw + Math.PI / 2;
    if (v.isPolice && G.police) G.police.makeCop(c);
    return c;
  }

  remove(c) {
    const i = this.peds.indexOf(c);
    if (i >= 0) this.peds.splice(i, 1);
    c.dispose(G.scene);
    if (c.onRemove) c.onRemove();
  }

  onHurt(c, amt, attacker, type) {
    if (!c.alive) return;
    const byPlayer = attacker && attacker.isPlayer;
    if (c.isCop) { if (G.police) G.police.copHurt(c, attacker, type); return; }
    if (c.isGang) {
      if (byPlayer) for (const p of this.peds) if (p.isGang && p.alive && dist(p.pos.x, p.pos.z, c.pos.x, c.pos.z) < 40) p.ai.hostile = true;
      if (byPlayer && G.police && G.police.copNear(c.pos.x, c.pos.z, 50)) G.police.crime('assault', c.pos.x, c.pos.z);
      return;
    }
    if (byPlayer && G.police) G.police.crime(type === 'vehicle' ? 'hitped' : 'assault', c.pos.x, c.pos.z);
    if (c.ai instanceof PedAI) {
      const ap = (attacker && attacker.pos) || c.pos;
      if (c.ai.tough && type === 'melee' && byPlayer && G.player.cur === 'fists') { c.ai.state = 'fight'; c.ai.fightT = 15; }
      else c.ai.panic(ap.x, ap.z, attacker);
    }
    if (c.missionHurt) c.missionHurt(amt, attacker);
  }
  onDeath(c, attacker, type) {
    const byPlayer = attacker && attacker.isPlayer;
    if (c.isCop) { if (G.police) G.police.copKilled(c, attacker); }
    else if (c.isGang) { if (byPlayer && G.police && G.police.copNear(c.pos.x, c.pos.z, 50)) G.police.crime('murder', c.pos.x, c.pos.z); }
    else if (byPlayer && G.police) G.police.crime('murder', c.pos.x, c.pos.z);
    if (byPlayer) G.stats.kills++;
    if (!c.isCop && rng.chance(c.isGang ? 0.8 : 0.45) && G.weapons) G.weapons.dropMoney(c.pos.x, c.pos.z, c.isGang ? rng.int(30, 90) : rng.int(5, 45));
    if (c.isGang && G.weapons && rng.chance(0.35)) { const p = G.weapons.addPickup(c.weaponId || 'pistol', c.weaponId === 'smg' ? 30 : 12, c.pos.x + 0.6, c.pos.z, -1); p.expire = G.time + 30; }
    if (c.isCop && G.weapons && rng.chance(0.5)) { const p = G.weapons.addPickup('pistol', 12, c.pos.x + 0.5, c.pos.z, -1); p.expire = G.time + 30; }
    this.panicAt(c.pos.x, c.pos.z, 25, attacker);
    if (c.missionDeath) c.missionDeath(attacker);
    if (G.life && !c.isCop && !c.isGang && !c.mission) G.life.reportDeath(c);
  }

  panicAt(x, z, r, by) {
    for (const p of this.peds) {
      if (!p.alive || p.isCop || p.vehicle || p.mission) continue;
      if (p.isGang) { if (by && by.isPlayer && Math.abs(p.pos.x - x) < 25 && Math.abs(p.pos.z - z) < 25) p.ai.hostile = true; continue; }
      if (Math.abs(p.pos.x - x) > r || Math.abs(p.pos.z - z) > r) continue;
      if (p.ai instanceof PedAI) p.ai.panic(x, z, by);
    }
    // nearby traffic panics too
    if (G.traffic && r > 20) for (const v of G.traffic.cars) {
      if (v.ai && v.driver && v.driver.placeholder && !v.isPolice && Math.abs(v.pos.x - x) < r && Math.abs(v.pos.z - z) < r && rng.chance(0.5)) v.ai.shotAt({ pos: { x, z } });
    }
  }

  gangCount() { let n = 0; for (const p of this.peds) if (p.isGang && p.alive) n++; return n; }

  // onlookers: some passers-by come over to watch an accident from a few metres away, most just carry on
  gatherAt(x, z, max = 5) {
    let n = 0;
    for (const p of this.peds) {
      if (n >= max) break;
      const ai = p.ai;
      if (!(ai instanceof PedAI) || ai.state !== 'walk' || !p.alive || p.mission || p.protected || p.inEvent) continue;
      const d = dist(p.pos.x, p.pos.z, x, z);
      // the curious come to look (personality), the rest walk on
      if (d > 35 || d < 4 || Math.random() > (ai.pers ? 0.15 + ai.pers.curiosity * 0.55 : 0.4)) continue;
      const a = Math.atan2(p.pos.x - x, p.pos.z - z) + (Math.random() - 0.5) * 0.8, r = 6 + Math.random() * 3;
      ai.state = 'goto'; ai.after = 'watch'; ai.gotoP = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
      ai.watchP = { x, y: 0, z }; ai.watchYaw = a + Math.PI;
      if (ai.pers && ai.pers.films && !p.propKind) { ai.filming = true; p.setProp('phone'); }
      n++;
    }
    return n;
  }

  spawnOne(px, pz) {
    const city = G.city;
    const near = city.groups.filter((g) => Math.abs(g.cx - px) < 130 && Math.abs(g.cz - pz) < 130);
    if (!near.length) return null;
    for (let t = 0; t < 10; t++) {
      const g = rng.pick(near);
      const s = rng.range(0, g.ring.len);
      city.ringPoint(g, s, _pt);
      const d = dist(_pt.x, _pt.z, px, pz);
      if (d < 16 || d > 75) continue;
      if (d < 50 && inView(_pt.x, 1, _pt.z, 1.5)) continue;
      if ((g.d === 'PORT' || g.d === 'I') && rng.chance(0.4) && this.gangCount() < 8) {
        // gang members hang out in groups inside the lot edge
        const n = rng.int(2, 3);
        let first = null;
        for (let k = 0; k < n; k++) {
          const gx = _pt.x + rng.range(-2, 2), gz = _pt.z + rng.range(-2, 2);
          const c = this.create(GANG_LOOK(), gx, gz, { kind: 'gang', health: 110 });
          c.isGang = true; c.ai = new GangAI(c); c.setWeapon(rng.chance(0.25) ? 'smg' : 'pistol'); c.aim = 0;
          c.yaw = rng.range(0, 6.28);
          first = first || c;
        }
        return first;
      }
      // a few joggers and people talking on the phone among the walkers
      const night = (G.night || 0) > 0.5, rain = G.weather && G.weather.rain > 0.3;
      const r = rng.next(), jog = r < 0.07 && !night;
      const look = randomLook(rng, { district: g.d, night, rain, sport: jog, beach: g.d === 'promenade' && !night && rng.chance(0.4), business: (g.d === 'D' || g.d === 'M') && !night, kids: (g.d === 'P' || g.d === 'R' || g.d === 'promenade') && (G.night || 0) < 0.3 });
      const out = SIDE_OUT[_pt.side];
      const door = (g.d === 'M' || g.d === 'D' || g.d === 'O') && rng.chance(0.18) && G.city.grid.queryCircle(_pt.x - out[0] * 2.35, _pt.z - out[1] * 2.35, 0.1, _q).some((b) => b.kind === 'building' && b.maxY > 4);
      const c = this.create(look, door ? _pt.x - out[0] * 1.9 : _pt.x, door ? _pt.z - out[1] * 1.9 : _pt.z);
      if (door) c.yaw = Math.atan2(out[0], out[1]); // stepping out of a shop
      c.ai.attach(g, s);
      c.ai.dir = rng.chance(0.5) ? 1 : -1;
      c.ai.lat = rng.range(-1.3, 0.7);
      if (jog) { c.ai.speed = rng.range(2.9, 3.4); c.ai.lat = rng.range(0, 0.6); c.jogger = true; }
      else if (r < 0.2) { c.act = 'phone'; c.ai.speed *= 0.85; }
      return c;
    }
    return null;
  }

  update(dt) {
    const P = G.player;
    if (!P) return;
    const camPos = G.camera.position;
    // AI + physics + anim
    for (let i = 0; i < this.peds.length; i++) {
      const c = this.peds[i];
      if (c.vehicle || c.leaveWorld) continue;
      if (c.ai) c.ai.update(dt);
      if (c.leaveWorld) continue;
      if (c.ai && c.ai.state === 'sit' && c.alive && !c.fall) { c.animate(dt, Math.hypot(c.pos.x - camPos.x, c.pos.z - camPos.z)); continue; } // seated: no physics
      c.physics(dt);
      const cd = Math.hypot(c.pos.x - camPos.x, c.pos.z - camPos.z);
      c.animate(dt, cd);
    }
    // people who went into a shop / got back into their ambulance leave the world now (not mid-loop)
    for (let i = this.peds.length - 1; i >= 0; i--) if (this.peds[i].leaveWorld) this.remove(this.peds[i]);
    // player-ped separation
    if (!P.vehicle) {
      const pc = P.char;
      for (const c of this.peds) {
        if (!c.alive || c.isDown || c.vehicle) continue;
        const dx = c.pos.x - pc.pos.x, dz = c.pos.z - pc.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.42 && d2 > 1e-6) { const d = Math.sqrt(d2), push = (0.65 - d) * 0.5; c.pos.x += (dx / d) * push; c.pos.z += (dz / d) * push; pc.pos.x -= (dx / d) * push * 0.6; pc.pos.z -= (dz / d) * push * 0.6; }
      }
    }
    // spawn / despawn
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 0.3;
    const px = P.pos.x, pz = P.pos.z;
    let civ = 0;
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const c = this.peds[i];
      if (c.mission || c.vehicle) { continue; }
      const d = dist(c.pos.x, c.pos.z, px, pz);
      const deadOld = !c.alive && G.time - c.deadTime > 40 && !c.emsPending;
      if (d > 120 || (deadOld && !inView(c.pos.x, 1, c.pos.z, 1.5)) || (d > 88 && !inView(c.pos.x, 1, c.pos.z, 1.5) && !c.isCop)) {
        if (c.isCop && c.copUnit && G.police) G.police.copRemoved(c);
        this.remove(c);
        continue;
      }
      if (!c.isCop && !c.isGang && !c.life) civ++;
    }
    const h = ((G.gameMinutes || 720) / 60) % 24, tf = h >= 1 && h < 5 ? 0.45 : h >= 23 || h < 1 || (h >= 5 && h < 6.5) ? 0.7 : 1;
    const want = this.target * tf;
    if (civ < want) { this.spawnOne(px, pz); if (civ < want * 0.6) this.spawnOne(px, pz); }
  }

  buildGrid() {
    const g = this.cgrid; g.clear();
    for (const c of this.peds) if (!c.vehicle) g.insert(c, c.pos.x, c.pos.z, 0.5);
    const P = G.player;
    if (P && !P.vehicle) g.insert(P.char, P.char.pos.x, P.char.pos.z, 0.5);
    return g;
  }
}
