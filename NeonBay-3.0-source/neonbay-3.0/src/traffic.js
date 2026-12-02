// Traffic: AI drivers following lanes, traffic lights, obstacle avoidance; parked cars
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, rng, dist, angleDiff, damp } from './utils.js';
import { spawnVehicle, removeVehicle, canSpawnVehicle, VTYPES } from './vehicles.js';
import { lightState } from './props.js';
import { DynGrid } from './physics.js';

export const LANE = 1.9;
const _near = [];
const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();

export function inView(x, y, z, r = 3) {
  _sph.center.set(x, y, z); _sph.radius = r;
  return _frustum.intersectsSphere(_sph);
}

export class DriverAI {
  constructor(v, opts = {}) {
    this.v = v;
    this.route = []; this.idx = 0;
    this.mode = opts.mode || 'wander';
    this.cruise = opts.cruise || rng.range(10.5, 14);
    this.lastA = -1; this.lastB = -1;
    this.stuckT = 0; this.panicT = 0; this.honkT = 0;
    this.path = null; this.dest = null; this.onArrive = null;
    this.threat = null;
    this.direct = null; // {x,z} direct steering target
    this.aggr = opts.aggr || 0;
    this.ignoreLights = !!opts.ignoreLights;
    this.blockT = 0;
    this.arrived = false;
  }
  get city() { return G.city; }

  placeOnEdge(a, b, s) {
    this.route = []; this.idx = 0;
    this.appendLane(a, b, s);
    this.extend();
  }

  // re-attach to the road network from current position/heading
  replan() {
    const v = this.v, city = this.city;
    let best = null, bd = Infinity;
    const hx = Math.sin(v.yaw), hz = Math.cos(v.yaw);
    for (const e of city.edges) {
      const A = city.nodes[e.a], B = city.nodes[e.b];
      const abx = B.x - A.x, abz = B.z - A.z, L = e.len;
      let t = ((v.pos.x - A.x) * abx + (v.pos.z - A.z) * abz) / (L * L);
      t = clamp(t, 0, 1);
      const px = A.x + abx * t, pz = A.z + abz * t;
      const d = Math.hypot(v.pos.x - px, v.pos.z - pz);
      if (d < bd) { bd = d; best = { e, t, fwd: (abx * hx + abz * hz) >= 0 }; }
    }
    if (!best) return;
    const { e, t } = best;
    let fwd = best.fwd;
    if (this.mode === 'goto' || this.mode === 'chase') {
      // prefer direction toward destination
      if (this.dest) {
        const A = city.nodes[e.a], B = city.nodes[e.b];
        fwd = dist(B.x, B.z, this.dest.x, this.dest.z) < dist(A.x, A.z, this.dest.x, this.dest.z);
      }
    }
    const a = fwd ? e.a : e.b, b = fwd ? e.b : e.a;
    const s = fwd ? t * e.len : (1 - t) * e.len;
    this.path = null;
    if (this.dest) this.planPathFrom(b);
    this.placeOnEdge(a, b, s + 4);
  }

  planPathFrom(nodeId) {
    const city = this.city;
    const target = city.nearestNode(this.dest.x, this.dest.z);
    const p = city.findPath(nodeId, target.id);
    this.path = p ? p.slice(1) : null;
  }

  appendLane(a, b, sFrom) {
    const N = this.city.nodes, A = N[a], B = N[b];
    const L = Math.hypot(B.x - A.x, B.z - A.z);
    const dx = (B.x - A.x) / L, dz = (B.z - A.z) / L, rx = -dz, rz = dx;
    const start = Math.max(sFrom, 7);
    const stopS = L - (B.light ? 11.8 : 7.5);
    for (let s = start; s < stopS - 3; s += 9) this.route.push({ x: A.x + dx * s + rx * LANE, z: A.z + dz * s + rz * LANE });
    this.route.push({ x: A.x + dx * stopS + rx * LANE, z: A.z + dz * stopS + rz * LANE, stop: B.light ? b : -1, axis: Math.abs(dx) > Math.abs(dz) ? 'EW' : 'NS' });
    this.route.push({ x: A.x + dx * (L - 7) + rx * LANE, z: A.z + dz * (L - 7) + rz * LANE });
    this.lastA = a; this.lastB = b;
  }

  appendTurn(a, b, c) {
    const N = this.city.nodes, A = N[a], B = N[b], C = N[c];
    const l1 = Math.hypot(B.x - A.x, B.z - A.z), l2 = Math.hypot(C.x - B.x, C.z - B.z);
    const d1x = (B.x - A.x) / l1, d1z = (B.z - A.z) / l1, d2x = (C.x - B.x) / l2, d2z = (C.z - B.z) / l2;
    const r1x = -d1z, r1z = d1x, r2x = -d2z, r2z = d2x;
    const p0x = B.x - d1x * 7 + r1x * LANE, p0z = B.z - d1z * 7 + r1z * LANE;
    const p1x = B.x + d2x * 7 + r2x * LANE, p1z = B.z + d2z * 7 + r2z * LANE;
    const dot = d1x * d2x + d1z * d2z;
    let cx, cz;
    if (dot > 0.5) { cx = (p0x + p1x) / 2; cz = (p0z + p1z) / 2; }
    else if (dot < -0.5) { cx = B.x + d1x * 9; cz = B.z + d1z * 9; }
    else if (Math.abs(d1x) > 0.5) { cx = p1x; cz = p0z; }
    else { cx = p0x; cz = p1z; }
    const turn = dot < 0.5;
    const cr = d1x * d2z - d1z * d2x, sig = !turn || dot < -0.5 ? 0 : cr < 0 ? 1 : -1; // +1 left, -1 right
    for (let i = 1; i <= 5; i++) {
      const t = i / 5, u = 1 - t;
      this.route.push({ x: u * u * p0x + 2 * u * t * cx + t * t * p1x, z: u * u * p0z + 2 * u * t * cz + t * t * p1z, turn, sig });
    }
  }

  chooseNext(a, b) {
    const N = this.city.nodes, B = N[b];
    const opts = [];
    for (const k of ['N', 'S', 'E', 'W']) { const n = B.nb[k]; if (n >= 0 && n !== a) opts.push(n); }
    if (!opts.length) return a;
    if (this.path && this.path.length) {
      const nx = this.path.shift();
      if (opts.includes(nx) || nx === a) return nx;
      this.path = null;
    }
    if (this.mode === 'flee' && this.threat) {
      let best = opts[0], bd = -1;
      for (const o of opts) { const d = dist(N[o].x, N[o].z, this.threat.x, this.threat.z) + rng.range(0, 30); if (d > bd) { bd = d; best = o; } }
      return best;
    }
    if (this.dest && (this.mode === 'goto' || this.mode === 'chase')) {
      let best = opts[0], bd = Infinity;
      for (const o of opts) { const d = dist(N[o].x, N[o].z, this.dest.x, this.dest.z); if (d < bd) { bd = d; best = o; } }
      return best;
    }
    // prefer straight
    const A = N[a];
    const dx = B.x - A.x, dz = B.z - A.z;
    const straight = opts.find((o) => { const ox = N[o].x - B.x, oz = N[o].z - B.z; return ox * dx + oz * dz > 0; });
    if (straight !== undefined && rng.chance(0.55)) return straight;
    return rng.pick(opts);
  }

  aheadLength() {
    let L = 0;
    const v = this.v;
    let px = v.pos.x, pz = v.pos.z;
    for (let i = this.idx; i < this.route.length; i++) { const w = this.route[i]; L += Math.hypot(w.x - px, w.z - pz); px = w.x; pz = w.z; }
    return L;
  }

  extend() {
    let guard = 0;
    while (this.aheadLength() < 80 && guard++ < 6) {
      const c = this.chooseNext(this.lastA, this.lastB);
      const a = this.lastA, b = this.lastB;
      this.appendTurn(a, b, c);
      this.appendLane(b, c, 7);
    }
    if (this.idx > 30) { this.route.splice(0, this.idx); this.idx = 0; }
  }

  setDestination(x, z, onArrive) {
    this.dest = { x, z }; this.onArrive = onArrive || null; this.arrived = false;
    if (this.mode === 'wander') this.mode = 'goto';
    this.replan();
  }

  carjacked() { }
  shotAt(by) { this.panicT = 12; this.threat = by ? by.pos : null; if (this.mode === 'wander') this.mode = 'flee'; }

  update(dt) {
    const v = this.v;
    if (!v.alive || v.sinking > 0) { v.input.throttle = 0; return; }
    if (this.hold) { v.input.throttle = 0; v.input.steer = 0; v.input.handbrake = true; v.signal = 0; return; } // parked at an emergency scene
    if (this.panicT > 0) { this.panicT -= dt; if (this.panicT <= 0 && this.mode === 'flee') this.mode = 'wander'; }
    // advance waypoints
    const R = this.route;
    if (!R.length) { this.replan(); return; }
    while (this.idx < R.length - 1) {
      const w = R[this.idx], n = R[this.idx + 1];
      const sx = n.x - w.x, sz = n.z - w.z;
      const px = v.pos.x - w.x, pz = v.pos.z - w.z;
      if (px * sx + pz * sz > 0 || Math.hypot(px, pz) < 3) this.idx++;
      else break;
    }
    const cur = R[this.idx];
    if (Math.hypot(cur.x - v.pos.x, cur.z - v.pos.z) > 28) { this.replan(); return; }
    this.extend();

    // lookahead point
    const sp = Math.abs(v.speed);
    const Ld = clamp(4.5 + sp * 0.55, 6, 18);
    let tx = cur.x, tz = cur.z, acc = 0, prevx = v.pos.x, prevz = v.pos.z, found = false;
    let turnAhead = false, stopNode = -1, stopDist = Infinity, stopAxis = null, sigSet = false;
    for (let i = this.idx; i < R.length; i++) {
      const w = R[i];
      const seg = Math.hypot(w.x - prevx, w.z - prevz);
      if (!found && acc + seg >= Ld) {
        const f = (Ld - acc) / (seg || 1);
        tx = prevx + (w.x - prevx) * f; tz = prevz + (w.z - prevz) * f; found = true;
      }
      acc += seg;
      if (w.turn && acc < 10 + sp * 1.2) turnAhead = true;
      if (w.sig && acc < 42 && !sigSet) { sigSet = true; v.signal = w.sig; }
      if (w.stop >= 0 && stopNode < 0 && acc < 60) { stopNode = w.stop; stopDist = acc; stopAxis = w.axis; }
      prevx = w.x; prevz = w.z;
      if (acc > Math.max(Ld, 60)) break;
    }
    if (!found) { tx = prevx; tz = prevz; }
    if (!sigSet) v.signal = 0;
    v.hazard = v.health < v.maxHealth * 0.3 || (this.panicT > 0 && sp < 2);
    if (this.direct) { tx = this.direct.x; tz = this.direct.z; turnAhead = false; stopNode = -1; }
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    // overtaking: shift target to the left (toward road center)
    if (this.passT > 0) {
      this.passT -= dt;
      const lxv = c, lzv = -s; // left vector = -right
      tx += lxv * 3.9 * this.passSide; tz += lzv * 3.9 * this.passSide;
    }
    // pull over to the right for an emergency vehicle coming up behind with its siren on
    const sirens = G.traffic.sirens;
    if (sirens && sirens.length && !v.siren && this.mode !== 'chase' && !this.urgent) {
      for (const e of sirens) {
        if (e === v) continue;
        const ex = e.pos.x - v.pos.x, ez = e.pos.z - v.pos.z;
        if (ex * ex + ez * ez > 1000) continue;
        const ahead = ex * s + ez * c;
        if (ahead < -3 && ahead > -32 && Math.abs(ex * -c + ez * s) < 6 && (e.vel.x * s + e.vel.z * c) > 3) { this.yieldT = 2.2; break; }
      }
    }
    if (this.yieldT > 0) { this.yieldT -= dt; tx += -c * 1.8; tz += s * 1.8; }
    const lx = (tx - v.pos.x) * -c + (tz - v.pos.z) * s; // right
    const lz = (tx - v.pos.x) * s + (tz - v.pos.z) * c; // fwd
    const alpha = Math.atan2(lx, Math.max(0.1, lz));
    const Lt = Math.hypot(lx, lz);
    let steer = Math.atan2(2 * v.t.wb * Math.sin(alpha), Math.max(3, Lt)) / (v.t.steer * Math.max(0.35, 1 - sp / 70));
    if (lz < 0) steer = Math.sign(lx || 1) * 1;
    // desired speed
    let want = this.panicT > 0 || this.mode === 'flee' ? Math.max(this.cruise, 20) : this.cruise;
    if (this.mode === 'chase') want = this.chaseSpeed || 30;
    if (turnAhead) want = Math.min(want, this.turnSpeed || (this.mode === 'chase' || this.panicT > 0 ? 13 : 7.5));
    if (Math.abs(alpha) > 0.5) want = Math.min(want, 9);
    if (this.yieldT > 0) want = Math.min(want, 2.5);
    if (stopNode >= 0 && !this.ignoreLights && this.panicT <= 0 && this.mode !== 'chase') {
      const st = lightState(G.city.nodes[stopNode], G.time, stopAxis);
      if (st === 'R' || (st === 'Y' && stopDist > 9)) want = Math.min(want, Math.sqrt(Math.max(0, stopDist - 1.5) * 2 * 5));
    }
    // obstacles
    const look = 6 + sp * 1.3;
    let blocked = false, blocker = null;
    const shift = this.passT > 0 ? 3.9 * this.passSide : 0;
    const grid = G.traffic.vgrid;
    grid.query(v.pos.x + s * look * 0.5, v.pos.z + c * look * 0.5, look * 0.6 + 3, _near);
    const ax = Math.sin(v.yaw + clamp(alpha, -0.6, 0.6)), az = Math.cos(v.yaw + clamp(alpha, -0.6, 0.6));
    for (const o of _near) {
      if (o === v || o === this.ignoreObstacle) continue;
      const isCar = !!o.t;
      const ox = o.pos.x - v.pos.x, oz = o.pos.z - v.pos.z;
      const f = ox * ax + oz * az;
      if (f <= 0) continue;
      const latS = ox * -az + oz * ax; // positive = left side
      const lat = Math.abs(latS - shift);
      const halfW = isCar ? 2.1 : 1.5;
      if (lat > halfW) continue;
      const gap = f - (isCar ? (o.t.l / 2 + v.t.l / 2) : v.t.l / 2 + 0.5);
      if (gap > look) continue;
      if (this.mode === 'chase' && o === this.chaseVehicle) continue;
      const ov = isCar ? (o.vel.x * ax + o.vel.z * az) : 0;
      const lim = Math.max(0, gap - 2.5) * 0.9 + Math.max(0, ov * 0.8);
      if (lim < want) { want = lim; blocked = true; blocker = o; }
      if (!isCar && gap < 6 && sp > 2 && G.audio && G.time - this.honkT > 3 && o.isPlayer) { this.honkT = G.time; G.audio.horn(v.pos.x, v.pos.z, 0.6); }
    }
    // control
    const err = want - v.speed;
    let thr = clamp(err * 0.45, -1, 1);
    if (want < 0.3 && sp < 0.6) thr = 0;
    v.input.throttle = thr;
    v.input.steer = clamp(steer, -1, 1);
    v.input.handbrake = want < 0.3 && sp < 1.5;
    // stuck handling + overtaking decision
    if (blocked && blocker && blocker.t && (Math.abs(blocker.speed) < 3 || this.raceMode || this.urgent || this.mode === 'chase' || this.panicT > 0)) {
      this.slowT = (this.slowT || 0) + dt;
      if (this.slowT > (this.raceMode || this.urgent || this.mode === 'chase' || this.panicT > 0 ? 0.25 : 2.5) && !(this.passT > 0)) { this.passT = 3.2; this.passSide = 1; this.slowT = 0; }
    } else this.slowT = 0;
    if (sp < 0.6 && blocked) { this.blockT += dt; } else this.blockT = 0;
    if (sp < 0.4 && !blocked && want > 3) { this.stuckT += dt; } else this.stuckT = Math.max(0, this.stuckT - dt);
    if (this.stuckT > 2.5) {
      // reverse a bit then replan
      v.input.throttle = -1; v.input.steer = -v.input.steer;
      if (this.stuckT > 4) { this.stuckT = 0; this.replan(); }
    }
    // arrival
    if (this.dest && !this.arrived && dist(v.pos.x, v.pos.z, this.dest.x, this.dest.z) < (this.arriveDist || 12)) {
      this.arrived = true;
      if (this.onArrive) this.onArrive(v);
    }
  }
}

const WEIGHTS = [['sedan', 32], ['taxi', 11], ['van', 10], ['pickup', 9], ['sports', 9], ['super', 2], ['bus', 3], ['police', 6], ['suv', 7], ['muscle', 4], ['jeep', 3], ['luxury', 3], ['limo', 1], ['truck', 2], ['ambulance', 1]];
function pickType() {
  let tot = 0; for (const w of WEIGHTS) tot += w[1];
  let r = rng.next() * tot;
  for (const [k, w] of WEIGHTS) { r -= w; if (r <= 0) return k; }
  return 'sedan';
}

export class Traffic {
  constructor() {
    this.cars = new Set();
    this.parked = new Map(); // spotIndex -> vehicle
    this.spawnT = 0;
    this.vgrid = new DynGrid(10);
    this.target = 24;
    this.parkRadius = 115;
    this.parkSeed = 1;
  }

  setDensity(q) { this.target = q === 'low' ? 14 : q === 'high' ? 28 : 22; }

  makeDriver(v, opts = {}) {
    const ai = new DriverAI(v, opts);
    v.ai = ai;
    v.driver = { placeholder: true, isPlayer: false, ai, isCop: v.isPolice, hurt() {}, knockdown() {}, get pos() { return v.pos; } };
    return ai;
  }

  release(v) { this.cars.delete(v); for (const [k, pv] of this.parked) if (pv === v) this.parked.delete(k); }

  spawnTraffic(px, pz) {
    const city = G.city;
    for (let tries = 0; tries < 8; tries++) {
      const e = rng.pick(city.edges);
      const A = city.nodes[e.a], B = city.nodes[e.b];
      const fwd = rng.chance(0.5);
      const a = fwd ? A : B, b = fwd ? B : A;
      const s = rng.range(14, e.len - 20);
      const dx = (b.x - a.x) / e.len, dz = (b.z - a.z) / e.len;
      const x = a.x + dx * s - dz * LANE, z = a.z + dz * s + dx * LANE;
      const d = dist(x, z, px, pz);
      if (d < 70 || d > 190) continue;
      if (d < 150 && inView(x, 1, z, 4)) continue;
      // clearance
      this.vgrid.query(x, z, 12, _near);
      if (_near.some((o) => o.t)) continue;
      let key = pickType();
      if (key === 'bus' && (city.districtAt(x, z) === 'R' || city.districtAt(x, z) === 'O')) key = 'sedan';
      const v = spawnVehicle(key, x, z, Math.atan2(dx, dz));
      if (!v) return;
      v.sleeping = false;
      const ai = this.makeDriver(v, { cruise: key === 'bus' ? 9 : key === 'super' || key === 'sports' ? rng.range(13, 16) : undefined });
      ai.placeOnEdge(a.id, b.id, s);
      v.vel.set(dx * ai.cruise * 0.8, 0, dz * ai.cruise * 0.8);
      this.cars.add(v);
      if (v.isPolice && G.police) G.police.adoptPatrol(v);
      return v;
    }
    return null;
  }

  update(dt) {
    const P = G.player;
    if (!P) return;
    const cam = G.camera;
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    // rebuild vehicle+char grid for obstacle checks
    this.vgrid.clear();
    for (const v of G.vehicles) this.vgrid.insert(v, v.pos.x, v.pos.z, v.t.l / 2);
    if (G.pedSys) for (const p of G.pedSys.peds) if (!p.vehicle && p.alive) this.vgrid.insert(p, p.pos.x, p.pos.z, 0.5);
    if (!P.vehicle) this.vgrid.insert(P.char, P.char.pos.x, P.char.pos.z, 0.5);

    this.sirens = this.sirens || [];
    this.sirens.length = 0;
    for (const v of G.vehicles) if (v.siren && v.alive && !v.t.boat && !v.t.air) this.sirens.push(v);
    for (const v of this.cars) { if (v.ai && v.driver && v.driver.placeholder) v.ai.update(dt); }

    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 0.4;
    const px = P.pos.x, pz = P.pos.z;
    // despawn
    for (const v of [...this.cars]) {
      const d = dist(v.pos.x, v.pos.z, px, pz);
      const dead = !v.alive || v.wreck;
      if ((d > 230 && !v.mission) || (d > 120 && !inView(v.pos.x, v.pos.y + 1, v.pos.z, 5) && !v.mission && (dead || (v.ai && v.ai.blockT > 25))) || v.removeMe) {
        this.cars.delete(v);
        if (P.vehicle !== v) removeVehicle(v);
      }
      if (v.driver && !v.driver.placeholder && v.driver !== P.char && !v.mission) { /* driver replaced */ }
      if (!v.driver) { this.cars.delete(v); }
    }
    // abandoned & wrecked vehicles cleanup
    for (const v of [...G.vehicles]) {
      if (this.cars.has(v) || v.mission || P.vehicle === v || v.policeUnit) continue;
      if ([...this.parked.values()].includes(v)) continue;
      const d = dist(v.pos.x, v.pos.z, px, pz);
      if (v.personal && !v.removeMe && !v.wreck && d < 700) continue; // the player's own rides stay put
      if (v.removeMe || (d > 200) || (d > 110 && (v.wreck || G.time - v.lastTouched > 60) && !inView(v.pos.x, v.pos.y + 1, v.pos.z, 5))) removeVehicle(v);
    }
    // spawn
    let n = 0; for (const v of this.cars) if (v.alive) n++;
    if (n < this.target && canSpawnVehicle()) this.spawnTraffic(px, pz);
    this.updateParked(px, pz);
  }

  updateParked(px, pz) {
    const spots = G.city.parking;
    const R = this.parkRadius;
    // despawn far parked
    for (const [i, v] of this.parked) {
      if (v.parked === false || v.mission || G.player.vehicle === v) { this.parked.delete(i); continue; }
      const d = dist(v.pos.x, v.pos.z, px, pz);
      if (d > R + 40 && !inView(v.pos.x, 1, v.pos.z, 4)) { this.parked.delete(i); removeVehicle(v); }
    }
    if (!canSpawnVehicle()) return;
    let budget = 3;
    // scan subset of spots each tick
    const start = (this._scan || 0);
    const step = 400;
    for (let k = 0; k < step && budget > 0; k++) {
      const i = (start + k) % spots.length;
      if (this.parked.has(i)) continue;
      const sp = spots[i];
      const d = dist(sp.x, sp.z, px, pz);
      if (d > R || d < 25) continue;
      const h = ((i * 2654435761) >>> 0) % 1000;
      if (h > (sp.p !== undefined ? sp.p * 1000 : 125)) continue;
      if (d < 90 && inView(sp.x, 1, sp.z, 4)) continue;
      this.vgrid.query(sp.x, sp.z, 6, _near);
      if (_near.some((o) => o.t)) continue;
      const types = ['sedan', 'sedan', 'suv', 'sports', 'van', 'pickup', 'muscle', 'super', 'jeep', 'luxury'];
      const key = sp.kind === 'bike' ? 'bicycle' : types[h % types.length] === 'super' && h % 3 ? 'sedan' : types[h % types.length];
      const v = spawnVehicle(key, sp.x, sp.z, sp.yaw, { parked: true });
      if (!v) return;
      this.parked.set(i, v);
      budget--;
    }
    this._scan = (start + step) % spots.length;
  }
}
