// Living city: café terraces, gas stations, beach bars, bike racks and flower beds; people sitting,
// chatting, waiting, sunbathing; waiters and pump customers; ambulances and fire trucks answering calls
import * as THREE from 'three';
import { G, later, WORLD } from './globals.js';
import { RNG, rng, dist, damp, dampAngle, clamp } from './utils.js';
import { col } from './geom.js';
import { inView } from './traffic.js';
import { spawnVehicle, canSpawnVehicle } from './vehicles.js';
import { randomLook } from './character.js';
import { PedAI } from './peds.js';

const CURB = WORLD.CURB;
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const SIDE_IDX = { N: 0, E: 1, S: 2, W: 3 }; // ring side index used by pedestrians


// ------------------------------------------------------------------ helpers for building along a sidewalk
function runsOf(g) {
  const s = g.roadSides || '', runs = [];
  if (s.includes('N')) runs.push({ side: 'N', ax: g.x0, az: g.z0, dx: 1, dz: 0, nx: 0, nz: -1, len: g.x1 - g.x0 });
  if (s.includes('S')) runs.push({ side: 'S', ax: g.x0, az: g.z1, dx: 1, dz: 0, nx: 0, nz: 1, len: g.x1 - g.x0 });
  if (s.includes('W')) runs.push({ side: 'W', ax: g.x0, az: g.z0, dx: 0, dz: 1, nx: -1, nz: 0, len: g.z1 - g.z0 });
  if (s.includes('E')) runs.push({ side: 'E', ax: g.x1, az: g.z0, dx: 0, dz: 1, nx: 1, nz: 0, len: g.z1 - g.z0 });
  return runs;
}
// point at distance s along the run, q metres in from the curb
const at = (r, s, q) => [r.ax + r.dx * s - r.nx * q, r.az + r.dz * s - r.nz * q];
// quad with the winding fixed to face the given normal
function quad(b, p0, p1, p2, p3, n, c, glow = 0) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
  const cx = uy * vz - uz * vy, cyy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * n[0] + cyy * n[1] + cz * n[2] < 0) b.quad(p3, p2, p1, p0, n[0], n[1], n[2], UV, c, glow);
  else b.quad(p0, p1, p2, p3, n[0], n[1], n[2], UV, c, glow);
}
// axis-aligned box from run-space corners
function rbox(b, r, s0, s1, q0, q1, y0, y1, c, glow = 0) {
  const [ax, az] = at(r, s0, q0), [bx2, bz] = at(r, s1, q1);
  b.box(Math.min(ax, bx2), y0, Math.min(az, bz), Math.max(ax, bx2), y1, Math.max(az, bz), c, 2, glow);
}
const clearOf = (list, x, z, r) => { for (const p of list) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) return false; return true; };

const AWN = ['#8c1c2b', '#1f5c3a', '#1d3557', '#b5651d', '#2a6f6f', '#5b2a6f', '#a4161a', '#c79a3a', '#3d405b'];
const CAFE_SLOTS = [2, 3, 13, 11, 28, 29, 0, 7, 17];
const TINTS = ['#ffffff', '#e2d3b8', '#4a4a4a'];

// striped awning along a shop front with a warm string of lights under its edge
function awning(city, r, s0, s1, hex) {
  const so = city.bk.solid, c1 = col(hex), c2 = col('#f3efe6');
  const yb = CURB + 3.25, yf = CURB + 2.72, q0 = 3.98, q1 = 2.2;
  const sl = (yb - yf) / (q0 - q1), L = Math.hypot(1, sl);
  const up = [r.nx * sl / L, 1 / L, r.nz * sl / L], dn = [-up[0], -up[1], -up[2]], out = [r.nx, 0, r.nz];
  const n = Math.max(2, Math.round((s1 - s0) / 0.7));
  for (let k = 0; k < n; k++) {
    const a = s0 + (k / n) * (s1 - s0), b = s0 + ((k + 1) / n) * (s1 - s0), c = k % 2 ? c2 : c1;
    const [ax0, az0] = at(r, a, q0), [bx0, bz0] = at(r, b, q0), [ax1, az1] = at(r, a, q1), [bx1, bz1] = at(r, b, q1);
    quad(so, [ax1, yf, az1], [bx1, yf, bz1], [bx0, yb, bz0], [ax0, yb, az0], up, c);
    quad(so, [ax1, yf - 0.015, az1], [bx1, yf - 0.015, bz1], [bx0, yb - 0.015, bz0], [ax0, yb - 0.015, az0], dn, c.clone().multiplyScalar(0.62));
    quad(so, [ax1, yf - 0.3, az1], [bx1, yf - 0.3, bz1], [bx1, yf, bz1], [ax1, yf, az1], out, c);
    quad(so, [ax1, yf - 0.3, az1], [bx1, yf - 0.3, bz1], [bx1, yf, bz1], [ax1, yf, az1], [-out[0], 0, -out[2]], c.clone().multiplyScalar(0.7));
  }
  // side cheeks
  for (const [s, sg] of [[s0, -1], [s1, 1]]) {
    const [x0, z0] = at(r, s, q0), [x1, z1] = at(r, s, q1);
    const n2 = [r.dx * sg, 0, r.dz * sg];
    so.tri(...(sg > 0 ? [[x1, yf - 0.3, z1], [x0, yb, z0], [x1, yf, z1]] : [[x1, yf - 0.3, z1], [x1, yf, z1], [x0, yb, z0]]), c1);
    void n2;
  }
  // string lights
  const warm = col('#ffcf7a');
  for (let s = s0 + 0.3; s < s1 - 0.1; s += 0.55) {
    const [x, z] = at(r, s, q1 + 0.12);
    so.box(x - 0.045, yf - 0.42, z - 0.045, x + 0.045, yf - 0.33, z + 0.045, warm, 1, 3.2);
  }
}

// ------------------------------------------------------------------ city decoration (runs inside City.build)
export function decorateCity(city) {
  const R = new RNG(424242);
  const P = city.props;
  Object.assign(P, { cafeSet: [], parasol: [], planter: [], flowerBed: [], bikeRack: [], pump: [] });
  city.seats = []; city.cafes = []; city.waitSpots = []; city.sunSpots = []; city.gasStations = [];
  const probe = (x, z) => city.grid.queryCircle(x, z, 0.05, []).some((b) => b.kind === 'building' && b.maxY > CURB + 3.6);
  const tableSeats = (p, x, z, r, cafe, h = 0.49, kind = 'cafe') => {
    // chairs sit at local x = ±0.62 of the set; local x maps to (cos rot, -sin rot)
    const ux = Math.cos(p.rot), uz = -Math.sin(p.rot);
    for (const sd of [1, -1]) {
      const lx = ux * 0.62 * sd, lz = uz * 0.62 * sd;
      const seat = { x: x + lx, z: z + lz, yaw: Math.atan2(-lx, -lz), h, kind, p: 0.72, prop: p, cafe };
      city.seats.push(seat);
      if (cafe) (cafe.seats = cafe.seats || []).push(seat);
    }
  };

  // --- café terraces along shop fronts (awning when the facade is right there, parasols otherwise)
  const CH = { M: 0.34, O: 0.4, D: 0.28, N: 0.14, R: 0.1, B: 0.22 };
  for (const g of city.groups) {
    if (g.kind !== 'block' || !CH[g.d]) continue;
    g.cafeZones = g.cafeZones || [];
    for (const r of runsOf(g)) {
      if (!R.chance(CH[g.d])) continue;
      const L = R.range(8.5, 12.5);
      if (r.len < L + 28) continue;
      const s0 = R.range(13, r.len - 13 - L), s1 = s0 + L;
      const [mx, mz] = at(r, (s0 + s1) / 2, 3.3);
      if (city.nearPlace(mx, mz, L / 2 + 9)) continue;
      if (!clearOf(P.bench, mx, mz, L / 2 + 1.4) || !clearOf(P.busStop, mx, mz, L / 2 + 3.5) || !clearOf(city.cafes, mx, mz, 34)) continue;
      const hasFacade = probe(...at(r, s0 + 0.4, 4.3)) && probe(...at(r, s1 - 0.4, 4.3)) && probe(...at(r, (s0 + s1) / 2, 4.3));
      const hex = AWN[R.int(0, AWN.length - 1)], tint = TINTS[R.int(0, TINTS.length - 1)];
      const cafe = { x: mx, z: mz, side: r.side, nx: r.nx, nz: r.nz, dx: r.dx, dz: r.dz, s0, s1, g, tables: [], covered: hasFacade, blip: R.chance(0.45) };
      const rot = Math.atan2(r.nx, r.nz); // set's local x runs along the sidewalk
      const n = Math.max(2, Math.floor(L / 2.25));
      const pc = R.int(0, 7);
      for (let k = 0; k < n; k++) {
        const s = s0 + (k + 0.5) * (L / n);
        const [x, z] = at(r, s, 3.3);
        const p = { x, z, rot, tint };
        P.cafeSet.push(p);
        if (!hasFacade) P.parasol.push({ x, z, rot: R.next() * 6, c: pc });
        cafe.tables.push({ x, z });
        tableSeats(p, x, z, r, cafe);
      }
      for (const s of [s0 - 0.75, s1 + 0.75]) { const [x, z] = at(r, s, 3.38); P.planter.push({ x, z, rot: rot }); }
      if (hasFacade) {
        awning(city, r, s0 - 0.45, s1 + 0.45, hex);
        const [fx, fz] = at(r, (s0 + s1) / 2, 4.0);
        const w = Math.min(5.4, L - 2.5);
        city.neonSign(fx, CURB + 3.42, fz, r.nx, r.nz, w, w / 4.6, CAFE_SLOTS[R.int(0, CAFE_SLOTS.length - 1)]);
      }
      const a0 = (r.dx ? r.ax : r.az) + s0 - 1.2, a1 = (r.dx ? r.ax : r.az) + s1 + 1.2;
      g.cafeZones.push({ side: SIDE_IDX[r.side], a0, a1 });
      city.cafes.push(cafe);
    }
  }

  // --- flower beds in parks and downtown plazas, bike racks at park edges
  for (const g of city.groups) {
    if (g.kind !== 'block') continue;
    if (g.d === 'P' || g.d === 'D') {
      for (const r of runsOf(g)) {
        for (let s = 16; s < r.len - 16; s += R.range(20, 30)) {
          const [x, z] = at(r, s, g.d === 'P' ? 6.2 : 6.8);
          if (probe(x, z) || city.grid.queryCircle(x, z, 1.6, []).length || !clearOf(P.tree, x, z, 2.2)) continue;
          if (R.chance(g.d === 'P' ? 0.75 : 0.45)) P.flowerBed.push({ x, z, rot: Math.atan2(r.dx, r.dz) + Math.PI / 2 });
        }
      }
    }
    if (g.d === 'P') {
      for (const r of runsOf(g)) {
        if (!R.chance(0.5)) continue;
        const s = R.range(20, r.len - 20);
        const [x, z] = at(r, s, 5.4);
        if (city.grid.queryCircle(x, z, 1.5, []).length) continue;
        const rot = Math.atan2(r.dx, r.dz);
        P.bikeRack.push({ x, z, rot });
        for (const o of [-1.15, 1.15]) { const [bx2, bz] = at(r, s + o, 4.75); city.parking.push({ x: bx2, z: bz, yaw: rot, kind: 'bike', p: 0.7 }); }
      }
    }
  }

  // --- seats on benches and at bus stops; people waiting at the stops
  const rot2 = (p, lx, lz) => { const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; };
  for (const b of P.bench) for (const lx of [-0.45, 0.45]) { const [x, z] = rot2(b, lx, -0.03); city.seats.push({ x, z, yaw: b.rot || 0, h: 0.49, kind: 'bench', p: 0.35, prop: b }); }
  for (const b of P.busStop) {
    for (const lx of [-0.62, 0.62]) { const [x, z] = rot2(b, lx, -0.32); city.seats.push({ x, z, yaw: b.rot || 0, h: 0.55, kind: 'bus', p: 0.45, cover: true }); }
    for (const lx of [-1.0, 1.15]) { const [x, z] = rot2(b, lx, 0.65); city.waitSpots.push({ x, z, yaw: (b.rot || 0) + (lx < 0 ? 0.5 : -0.4), kind: 'bus', act: 'wait', p: 0.5 }); }
  }
  // sunbathers on the towels under beach umbrellas
  for (const u of P.umbrella) { const [x, z] = rot2(u, 0.9, 1.12); city.sunSpots.push({ x, z, yaw: u.rot || 0, p: 0.55 }); }

  // --- beach bars on the sand by the promenade
  for (const zc of [-262, -22, 178]) beachBar(city, R, -421.5, zc, tableSeats);
  // --- gas stations on the waterfront strips
  const quayN = city.strips && city.strips[1], quayE = city.strips && city.strips[3];
  if (quayN) gasStation(city, R, 'gas1', quayN, 'S', [258, 296, 220, 330]);
  if (quayE) gasStation(city, R, 'gas2', quayE, 'W', [505, 470, 545, 430]);
}

function beachBar(city, R, x, z, tableSeats) {
  const so = city.bk.solid, P = city.props;
  const y = city.beachHeight(x, z);
  for (let i = P.umbrella.length - 1; i >= 0; i--) { const u = P.umbrella[i]; if (Math.abs(u.z - z) < 9 && u.x > x - 16) P.umbrella.splice(i, 1); }
  const wood = col('#a0703f'), dark = col('#5a3a1e'), thatch = col('#d2b072');
  // open hut: deck, a counter facing the sea (west), back shelf with bottles
  so.box(x - 1.4, y, z - 2.2, x + 1.6, y + 0.12, z + 2.2, dark, 1);
  so.box(x - 1.4, y, z - 2.2, x - 0.95, y + 1.05, z + 2.2, wood, 1);
  so.box(x - 1.7, y + 1.05, z - 2.4, x - 0.9, y + 1.13, z + 2.4, dark, 1);
  for (const [px, pz] of [[-1.35, -2.15], [-1.35, 2.15], [1.5, -2.15], [1.5, 2.15]]) so.box(x + px - 0.08, y, z + pz - 0.08, x + px + 0.08, y + 2.7, z + pz + 0.08, dark, 1);
  so.box(x + 1.3, y + 0.12, z - 2.2, x + 1.6, y + 2.7, z + 2.2, wood, 1);
  city.collider(x - 1.4, z - 2.4, x - 0.95, z + 2.4, y + 1.1, 'building', y - 2);
  city.collider(x + 1.25, z - 2.4, x + 1.6, z + 2.4, y + 2.7, 'building', y - 2);
  // thatched roof
  const ry = y + 2.7, rt = y + 3.55, cx = x + 0.1;
  const corners = [[x - 2.3, z - 3.0], [x + 2.4, z - 3.0], [x + 2.4, z + 3.0], [x - 2.3, z + 3.0]];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    so.tri([a[0], ry, a[1]], [b[0], ry, b[1]], [cx, rt, z], thatch);
    so.tri([b[0], ry - 0.02, b[1]], [a[0], ry - 0.02, a[1]], [cx, ry + 0.05, z], thatch.clone().multiplyScalar(0.6));
  }
  // bottles + a lit menu board
  const bc = ['#2f7d4a', '#b5651d', '#e9c46a', '#3a86ff', '#c1121f'];
  for (let k = 0; k < 9; k++) { const bz = z - 1.8 + k * 0.45; so.box(x + 1.18, y + 1.55, bz - 0.05, x + 1.28, y + 1.83, bz + 0.05, col(bc[k % 5]), 1, 0.4); }
  so.box(x + 1.25, y + 2.0, z - 1.0, x + 1.3, y + 2.55, z + 1.0, col('#1c1c1c'), 1, 0);
  for (let k = 0; k < 4; k++) so.box(x + 1.22, y + 2.1 + k * 0.11, z - 0.8, x + 1.25, y + 2.15 + k * 0.11, z + 0.6 - k * 0.2, col('#ffe7a8'), 1, 2.2);
  // fairy lights along the eaves
  for (let k = 0; k <= 10; k++) { const lz = z - 3 + k * 0.6; so.box(x - 2.35, ry - 0.12, lz - 0.04, x - 2.27, ry - 0.04, lz + 0.04, col(['#ffcf7a', '#ff7ab6', '#7ae0ff'][k % 3]), 1, 3); }
  // bar stools (seats face the counter) and the bartender
  for (let k = 0; k < 4; k++) {
    const sz = z - 1.65 + k * 1.1;
    so.box(x - 2.15, y + 0.7, sz - 0.18, x - 1.8, y + 0.76, sz + 0.18, dark, 1);
    so.box(x - 2.0, y, sz - 0.03, x - 1.95, y + 0.7, sz + 0.03, col('#333'), 1);
    city.seats.push({ x: x - 1.97, z: sz, yaw: Math.PI / 2, h: 0.78, kind: 'bar', p: 0.6 });
  }
  city.waitSpots.push({ x: x + 0.5, z, yaw: -Math.PI / 2, kind: 'vendor', act: 'talk', p: 1, look: 'bartender' });
  // tables on the sand with parasols
  const cafe = { x: x - 6, z, nx: -1, nz: 0, tables: [], covered: false, blip: true, beach: true };
  for (const [tx, tz] of [[x - 6.5, z - 4], [x - 7, z], [x - 6.5, z + 4], [x - 10.5, z - 2], [x - 10.5, z + 2.5]]) {
    const p = { x: tx, z: tz, rot: R.next() * 3, tint: '#e2d3b8' };
    P.cafeSet.push(p);
    P.parasol.push({ x: tx, z: tz, rot: R.next() * 6, c: R.int(0, 7) });
    cafe.tables.push({ x: tx, z: tz });
    tableSeats(p, tx, tz, null, cafe, 0.49, 'beach');
  }
  city.cafes.push(cafe);
}

function gasStation(city, R, key, g, side, tries) {
  const r = runsOf(g).find((q) => q.side === side);
  if (!r) return;
  const W = 34, P = city.props;
  let S0 = -1;
  for (const s of tries) {
    if (s < 6 || s + W > r.len - 6) continue;
    const [cx, cz] = at(r, s + W / 2, 12);
    if (city.nearPlace(cx, cz, 34)) continue;
    let blocked = false;
    for (let k = 0; k <= 6 && !blocked; k++) for (const q of [6, 12, 18]) {
      const [x, z] = at(r, s + (k / 6) * W, q);
      if (city.grid.queryCircle(x, z, 2, []).some((b) => b.kind !== 'prop')) { blocked = true; break; }
    }
    if (!blocked) { S0 = s; break; }
  }
  if (S0 < 0) return;
  const so = city.bk.solid, A = (s, q) => at(r, S0 + s, q);
  // clear the trees / benches in the footprint
  const inside = (p) => { const u = (p.x - r.ax) * r.dx + (p.z - r.az) * r.dz - S0, q = -((p.x - r.ax) * r.nx + (p.z - r.az) * r.nz); return u > -3 && u < W + 3 && q > 3 && q < 24; };
  for (const k of ['tree', 'bench', 'palm', 'lamp', 'bin']) { const L = P[k]; for (let i = L.length - 1; i >= 0; i--) if (inside(L[i])) L.splice(i, 1); }
  // forecourt
  const f0 = A(-1, 4.2), f1 = A(W + 1, 22.2);
  city.bk.concrete.top(Math.min(f0[0], f1[0]), Math.min(f0[1], f1[1]), Math.max(f0[0], f1[0]), Math.max(f0[1], f1[1]), CURB + 0.02, col('#e6e6e2'), 6);
  // painted bays and a yellow stop line toward the road
  for (const s of [10.85, 15.15, 18.85, 23.15]) { const p0 = A(s - 1.2, 8.2), p1 = A(s + 1.2, 13.4); for (const sd of [-1.2, 1.2]) { const a = A(s + sd, 8.2), b = A(s + sd, 13.4); so.box(Math.min(a[0], b[0]) - 0.06, CURB + 0.02, Math.min(a[1], b[1]) - 0.06, Math.max(a[0], b[0]) + 0.06, CURB + 0.035, Math.max(a[1], b[1]) + 0.06, col('#ffffff'), 1); } void p0; void p1; }
  const white = col('#e8e8e8'), green = col('#1b9e4b'), grey = col('#c9cbcf');
  // canopy with lit underside and a glowing fascia
  rbox(so, r, S0 + 6, S0 + 28, 6, 15.5, CURB + 5.05, CURB + 5.8, green, 0.55);
  rbox(so, r, S0 + 6.1, S0 + 27.9, 6.1, 15.4, CURB + 5.8, CURB + 5.86, white);
  {
    const a = A(6.05, 6.05), b = A(27.95, 15.45);
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
    so.quad([x0, CURB + 5.04, z0], [x1, CURB + 5.04, z0], [x1, CURB + 5.04, z1], [x0, CURB + 5.04, z1], 0, -1, 0, UV, col('#f4f4ef'), 0.9);
    for (let s = 8; s < 27; s += 3.5) for (const q of [8, 11, 13.6]) {
      const [lx, lz] = A(s, q);
      so.quad([lx - 0.5, CURB + 5.03, lz - 0.5], [lx + 0.5, CURB + 5.03, lz - 0.5], [lx + 0.5, CURB + 5.03, lz + 0.5], [lx - 0.5, CURB + 5.03, lz + 0.5], 0, -1, 0, UV, col('#ffffff'), 4);
    }
  }
  for (const s of [8, 26]) for (const q of [7.6, 13.9]) { rbox(so, r, S0 + s - 0.25, S0 + s + 0.25, q - 0.25, q + 0.25, CURB, CURB + 5.05, grey); const [cx, cz] = A(s, q); city.collider(cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3, CURB + 5.05); }
  // pump islands + pumps
  const pumps = [];
  const pumpRot = Math.atan2(-r.nx, -r.nz); // local z runs along the island (away from the road)
  for (const s of [13, 21]) {
    rbox(so, r, S0 + s - 0.7, S0 + s + 0.7, 7.4, 14.1, CURB, CURB + 0.2, col('#d7d2c4'));
    for (const q of [7.55, 13.95]) { const [bxx, bzz] = A(s, q); so.box(bxx - 0.12, CURB, bzz - 0.12, bxx + 0.12, CURB + 0.95, bzz + 0.12, col('#ffd23f'), 1); }
    for (const q of [9.3, 12.2]) { const [x, z] = A(s, q); const p = { x, z, rot: pumpRot, station: key }; P.pump.push(p); pumps.push(p); }
  }
  // shop with shop windows, a door and the brand sign
  const a = A(2, 16), b = A(20, 21.6);
  const sx0 = Math.min(a[0], b[0]), sx1 = Math.max(a[0], b[0]), sz0 = Math.min(a[1], b[1]), sz1 = Math.max(a[1], b[1]);
  city.fac.storefront.facadeBox(sx0, CURB, sz0, sx1, CURB + 5, sz1, 24, 5, col('#ffffff'), 0.25, 0);
  city.bk.roof.top(sx0, sz0, sx1, sz1, CURB + 5, col('#8f8f8a'), 4);
  const pc = col('#e3e3e0');
  so.box(sx0, CURB + 5, sz0, sx1, CURB + 5.6, sz0 + 0.25, pc, 2); so.box(sx0, CURB + 5, sz1 - 0.25, sx1, CURB + 5.6, sz1, pc, 2);
  so.box(sx0, CURB + 5, sz0, sx0 + 0.25, CURB + 5.6, sz1, pc, 2); so.box(sx1 - 0.25, CURB + 5, sz0, sx1, CURB + 5.6, sz1, pc, 2);
  { const ac = col('#b9bcbf'); const mx2 = (sx0 + sx1) / 2, mz2 = (sz0 + sz1) / 2; so.box(mx2 - 0.6, CURB + 5, mz2 - 0.5, mx2 + 0.6, CURB + 5.9, mz2 + 0.5, ac, 1); }
  city.collider(sx0, sz0, sx1, sz1, CURB + 5);
  const [fx, fz] = A(11, 16);
  city.neonSign(fx, CURB + 3.55, fz, r.nx, r.nz, 6.2, 1.35, 27);
  // tall price pylon by the road
  const [px, pz] = A(W - 1.5, 4.8);
  so.box(px - 0.25, CURB, pz - 0.25, px + 0.25, CURB + 7.2, pz + 0.25, col('#6b7178'), 1);
  const ux = Math.abs(r.dx), uz = Math.abs(r.dz);
  so.box(px - 0.16 * ux - 1.3 * uz, CURB + 4.2, pz - 0.16 * uz - 1.3 * ux, px + 0.16 * ux + 1.3 * uz, CURB + 7.6, pz + 0.16 * uz + 1.3 * ux, green, 1, 0.5);
  for (const sg of [1, -1]) {
    city.neonSign(px + r.dx * sg * -0.05, CURB + 6.1, pz + r.dz * sg * -0.05, r.dx * sg, r.dz * sg, 2.4, 1.2, 27);
    for (let k = 0; k < 3; k++) {
      const yy = CURB + 4.45 + k * 0.5, ox = px + r.dx * sg * 0.18, oz = pz + r.dz * sg * 0.18;
      so.box(ox - 0.9 * uz - 0.02 * ux, yy, oz - 0.9 * ux - 0.02 * uz, ox + 0.9 * uz + 0.02 * ux, yy + 0.36, oz + 0.9 * ux + 0.02 * uz, col('#fff3b0'), 1, 2.4);
    }
  }
  city.collider(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, CURB + 7.2);
  // air & water post, ice box, bins
  { const [x, z] = A(24, 18.5); so.box(x - 0.3, CURB, z - 0.3, x + 0.3, CURB + 1.3, z + 0.3, col('#c1121f'), 1); }
  { const [x, z] = A(21.5, 16.6); so.box(x - 0.7, CURB, z - 0.35, x + 0.7, CURB + 1.0, z + 0.35, col('#f4f4f4'), 1); so.box(x - 0.65, CURB + 1.0, z - 0.3, x + 0.65, CURB + 1.04, z + 0.3, col('#3a86ff'), 1, 0.6); }
  // cars at the pumps (the parked-car system fills these spots often)
  const spots = [];
  for (const s of [13, 21]) for (const sd of [-1, 1]) {
    const [x, z] = A(s + sd * 2.15, 10.8);
    const yaw = R.chance(0.5) ? pumpRot : pumpRot + Math.PI;
    const spot = { x, z, yaw, p: 0.6, gas: key, side: sd, pump: A(s, 10.8) };
    city.parking.push(spot); spots.push(spot);
  }
  const [mx, mz] = A(W / 2, 2.6);
  city.places[key] = { x: mx, z: mz, nx: r.nx, nz: r.nz, door: { x: fx + r.nx * 0.5, z: fz + r.nz * 0.5 }, key, yaw: Math.atan2(r.nx, r.nz) };
  city.gasStations.push({ key, pumps, spots, x: mx, z: mz });
}

// ------------------------------------------------------------------ runtime
const look = (base) => { const l = randomLook(rng, { age: 'adult' }); l.dress = false; l.shorts = false; l.bag = null; l.backpack = null; l.long = false; return Object.assign(l, base); };
const MEDIC = () => look({ role: 'medic', top: 'hivis', shirt: '#ff6a13', jacket: null, pants: '#2b2f36', bottom: 'pants', shoeStyle: 'boots', shoes: '#111111', sleeves: 'short', hat: null, glasses: null, headphones: null });
const FIREMAN = () => look({ role: 'fireman', top: 'jacket', jacket: '#a8862f', shirt: '#2a2a2a', sleeves: 'long', pants: '#8f7330', bottom: 'pants', shoeStyle: 'boots', shoes: '#1a1a1a', hat: 'cap', cap: '#f2c200', glasses: null, headphones: null, gender: 'm' });
const WAITER = () => look({ role: 'waiter', top: 'shirt', shirt: '#fafafa', pants: '#141414', bottom: 'pants', jacket: null, sleeves: 'long', shoeStyle: 'dress', shoes: '#111111', hat: null, headphones: null, backpack: null, tie: null });
const BARTENDER = () => look({ role: 'waiter', top: 'tee', shirt: '#ff8c42', sleeves: 'short', jacket: null, bottom: 'shorts', pants: '#3d405b', shoeStyle: 'sandals', hat: null });
const BEACH = () => randomLook(rng, { beach: true });

// lane point on the road closest to (x, z), on the side facing it, heading with the traffic
function laneNear(x, z) {
  const city = G.city;
  let best = null, bd = 30;
  for (const e of city.edges) {
    const A = city.nodes[e.a], B = city.nodes[e.b];
    const abx = B.x - A.x, abz = B.z - A.z, L = e.len;
    const t = clamp(((x - A.x) * abx + (z - A.z) * abz) / (L * L), 0.18, 0.82);
    const px = A.x + abx * t, pz = A.z + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bd) {
      bd = d;
      const dx = abx / L, dz = abz / L, side = (x - px) * -dz + (z - pz) * dx >= 0 ? 1 : -1;
      best = { x: px - dz * 1.9 * side, z: pz + dx * 1.9 * side, yaw: Math.atan2(dx * side, dz * side) };
    }
  }
  return best;
}

// walk/run toward a point (same steering as pedestrians)
function steer(c, tx, tz, spd, dt) {
  const dx = tx - c.pos.x, dz = tz - c.pos.z, l = Math.hypot(dx, dz);
  if (l > 0.08 && spd > 0) {
    c.vel.x = damp(c.vel.x, (dx / l) * spd, 8, dt); c.vel.z = damp(c.vel.z, (dz / l) * spd, 8, dt);
    c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 8, dt);
  } else { c.vel.x = damp(c.vel.x, 0, 8, dt); c.vel.z = damp(c.vel.z, 0, 8, dt); }
  return l;
}

// waiter walking between the tables of a café
class WaiterAI extends PedAI {
  constructor(c, cafe) { super(c); this.cafe = cafe; this.state = 'serve'; this.tgt = null; this.waitT = 0; }
  update(dt) {
    const c = this.ped;
    if (this.state !== 'serve' || !c.alive || c.fall) return super.update(dt);
    this.senseT = (this.senseT || 0) - dt;
    if (this.senseT <= 0) { this.senseT = 0.3; this.sense(); if (this.state !== 'serve') return; }
    const cf = this.cafe;
    if (!this.tgt) {
      const t = rng.pick(cf.tables);
      this.tgt = { x: t.x + cf.nx * 0.95, z: t.z + cf.nz * 0.95, fx: t.x, fz: t.z };
    }
    if (this.waitT <= 0) {
      if (steer(c, this.tgt.x, this.tgt.z, 1.35, dt) < 0.3) { this.waitT = rng.range(2.5, 6.5); c.act = rng.chance(0.65) ? 'talk' : null; }
    } else {
      steer(c, c.pos.x, c.pos.z, 0, dt);
      c.yaw = dampAngle(c.yaw, Math.atan2(this.tgt.fx - c.pos.x, this.tgt.fz - c.pos.z), 6, dt);
      this.waitT -= dt;
      if (this.waitT <= 0) { this.tgt = null; c.act = null; }
    }
  }
}

// paramedics and firefighters
class CrewAI extends PedAI {
  constructor(c, call, k) { super(c); this.call = call; this.k = k; this.state = 'go'; this.workT = 0; }
  update(dt) {
    const c = this.ped, k = this.call;
    if (!c.alive || c.fall || (this.state !== 'go' && this.state !== 'work' && this.state !== 'back')) return super.update(dt);
    const v = k.v, sd = this.k ? 1 : -1;
    if (this.state === 'go') {
      let tx, tz;
      if (k.kind === 'amb') {
        const b = k.body.pos, s = Math.sin(k.body.yaw || 0), co = Math.cos(k.body.yaw || 0);
        tx = b.x + co * 0.75 * sd + s * 0.5; tz = b.z - s * 0.75 * sd + co * 0.5;
      } else {
        const w = k.wreck.pos, ax = v.pos.x - w.x, az = v.pos.z - w.z, l = Math.hypot(ax, az) || 1;
        tx = w.x + (ax / l) * 5.2 + (-az / l) * 1.8 * sd; tz = w.z + (az / l) * 5.2 + (ax / l) * 1.8 * sd;
      }
      if (steer(c, tx, tz, 3.3, dt) < 0.45) { this.state = 'work'; this.workT = k.kind === 'amb' ? rng.range(6.5, 8.5) : rng.range(6, 8); c.act = k.kind === 'amb' ? 'kneel' : 'spray'; }
    } else if (this.state === 'work') {
      steer(c, c.pos.x, c.pos.z, 0, dt);
      const T = k.kind === 'amb' ? k.body.pos : k.wreck.pos;
      c.yaw = dampAngle(c.yaw, Math.atan2(T.x - c.pos.x, T.z - c.pos.z), 6, dt);
      if (k.kind === 'fire' && G.effects) {
        // water jet arcing onto the wreck
        const s = Math.sin(c.yaw), co = Math.cos(c.yaw);
        const ox = c.pos.x + s * 0.7, oy = c.pos.y + 1.15, oz = c.pos.z + co * 0.7;
        const dx = T.x - ox, dz = T.z - oz, d = Math.hypot(dx, dz) || 1, tf = 0.55;
        for (let i = 0; i < 3; i++) {
          const j = (Math.random() - 0.5) * 0.6;
          G.effects.norm.add(ox, oy, oz, (dx / tf) + j, (T.y + 1 - oy) / tf + 4.9 * tf + j, (dz / tf) + j, 0.65, 0.12, 0.55, 0.78, 0.86, 1.0, 0.92, 0.95, 1.0, 0.55, 9.8, 0.1);
        }
        if (Math.random() < 0.3) G.effects.smoke(T.x + (Math.random() - 0.5) * 2, T.y + 1, T.z + (Math.random() - 0.5) * 2, 0.85, 1.1);
        void d;
      }
      this.workT -= dt;
      if (this.workT <= 0) { c.act = null; this.state = 'back'; G.life.workDone(k); }
    } else if (this.state === 'back') {
      if (!v || !v.alive) { this.toCivilian(); return; }
      const d = v.doorPos(sd);
      if (steer(c, d.x, d.z, 2.6, dt) < 0.9) { this.state = 'boarded'; c.leaveWorld = true; }
    }
  }
  toCivilian() { const c = this.ped; c.act = null; const ai = new PedAI(c); c.ai = ai; ai.reattach(); }
}

export class CityLife {
  constructor() {
    const city = G.city;
    this.seats = city.seats || []; this.waits = city.waitSpots || []; this.suns = city.sunSpots || [];
    this.cafes = city.cafes || [];
    this.cells = new Map();
    const put = (o, type) => { o.type = type; const k = Math.floor(o.x / 50) + ',' + Math.floor(o.z / 50); let a = this.cells.get(k); if (!a) { a = []; this.cells.set(k, a); } a.push(o); };
    for (const s of this.seats) put(s, 'seat');
    for (const w of this.waits) put(w, 'wait');
    for (const s of this.suns) put(s, 'sun');
    this.peds = []; this.groups = []; this.calls = []; this.waiters = new Map(); this.fires = [];
    this.scanT = 0; this.ambCd = 0; this.fireCd = 0; this.target = 15;
    this._near = [];
  }
  setDensity(q) { this.target = q === 'low' ? 8 : q === 'high' ? 24 : 16; }

  nearSpots(px, pz) {
    const out = this._near; out.length = 0;
    const cx = Math.floor(px / 50), cz = Math.floor(pz / 50);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const a = this.cells.get((cx + i) + ',' + (cz + j)); if (a) for (const o of a) out.push(o); }
    return out;
  }
  // a fresh life ped (does not count toward the walking crowd)
  make(lk, x, z) {
    const c = G.pedSys.create(lk, x, z);
    c.life = true;
    c.onRemove = () => { const i = this.peds.indexOf(c); if (i >= 0) this.peds.splice(i, 1); if (c.ai && c.ai.spot && c.ai.spot.busy === c) c.ai.spot.busy = null; };
    this.peds.push(c);
    return c;
  }
  okSpot(o, px, pz, minD = 14) {
    const d = dist(o.x, o.z, px, pz);
    if (d < minD || d > 88) return false;
    if (d < 55 && inView(o.x, 1, o.z, 1.2)) return false;
    return true;
  }

  sit(s) {
    const lk = s.kind === 'beach' || s.kind === 'bar' ? BEACH() : null;
    const c = this.make(lk, s.x, s.z);
    c.pos.y = G.city.groundHeight(s.x, s.z) + (s.h - 0.46);
    if (s.kind === 'bar' || s.kind === 'beach') c.pos.y = G.city.beachHeight(s.x, s.z) + (s.h - 0.46);
    c.yaw = s.yaw;
    c.act = 'sit'; c.actVar = s.kind === 'cafe' || s.kind === 'beach' || s.kind === 'bar' ? rng.pick([0, 1, 2, 2, 3, 3, 4]) : rng.pick([0, 0, 1, 3]);
    const ai = c.ai; ai.state = 'sit'; ai.spot = s; ai.face = s.yaw; ai.holdT = rng.range(30, 140);
    s.busy = c;
    return c;
  }
  sunbathe(s) {
    const c = this.make(BEACH(), s.x, s.z);
    c.pos.y = G.city.beachHeight(s.x, s.z);
    c.yaw = s.yaw; c.act = 'sunbathe'; c.actVar = rng.chance(0.5) ? 1 : 0;
    const ai = c.ai; ai.state = 'sit'; ai.spot = s; ai.face = s.yaw; ai.holdT = rng.range(60, 200);
    s.busy = c;
    return c;
  }
  stand(w) {
    const lk = w.look === 'bartender' ? BARTENDER() : null;
    const c = this.make(lk, w.x, w.z);
    c.yaw = w.yaw; c.act = w.act || 'wait';
    const ai = c.ai; ai.state = 'idle'; ai.spot = w; ai.face = w.yaw; ai.holdT = w.kind === 'vendor' ? 1e9 : rng.range(20, 70);
    w.busy = c;
    return c;
  }
  // two or three people talking on the sidewalk (or on the beach)
  chat(px, pz) {
    const city = G.city;
    let cx, cz, ok = false;
    const beach = px < -360 && rng.chance(0.5);
    for (let t = 0; t < 8 && !ok; t++) {
      if (beach) { cx = rng.range(-446, -430); cz = pz + rng.range(-80, 80); if (Math.abs(cz) > 400 || cz > 205) continue; }
      else {
        const near = city.groups.filter((g) => g.kind === 'block' && Math.abs(g.cx - px) < 120 && Math.abs(g.cz - pz) < 120);
        if (!near.length) return;
        const g = rng.pick(near), s = rng.range(0, g.ring.len), p = city.ringPoint(g, s, {});
        const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.side];
        cx = p.x - out[0] * 1.05; cz = p.z - out[1] * 1.05;
        const a = p.side === 0 || p.side === 2 ? p.x : p.z;
        if (g.cafeZones && g.cafeZones.some((zc) => zc.side === p.side && a > zc.a0 - 2 && a < zc.a1 + 2)) continue;
        if (city.grid.queryCircle(cx, cz, 1.2, []).length) continue;
      }
      ok = this.okSpot({ x: cx, z: cz }, px, pz, 18);
    }
    if (!ok) return;
    const n = rng.chance(0.65) ? 2 : 3, base = rng.range(0, 6.28);
    const grp = { members: [], speaker: 0, swapT: rng.range(2, 5), t: rng.range(25, 80), x: cx, z: cz };
    for (let k = 0; k < n; k++) {
      const a = base + (k / n) * Math.PI * 2, x = cx + Math.sin(a) * 0.62, z = cz + Math.cos(a) * 0.62;
      const c = this.make(beach ? BEACH() : null, x, z);
      const ai = c.ai; ai.state = 'idle'; ai.face = Math.atan2(cx - x, cz - z); ai.holdT = grp.t + rng.range(0, 4); ai.group = grp;
      c.yaw = ai.face;
      grp.members.push(c);
    }
    this.groups.push(grp);
  }
  updateGroups(dt) {
    for (let i = this.groups.length - 1; i >= 0; i--) {
      const g = this.groups[i];
      // (members recycled by the crowd stay 'alive' objects: without the removed check a group of despawned people
      // lived on for ever, holding their bodies, skeletons and materials — the slow leak the soak test found)
      const live = g.members.filter((c) => !c.removed && c.alive && c.ai && c.ai.group === g && c.ai.state === 'idle');
      if (g.broken || live.length < 2) {
        for (const c of live) c.ai.leaveSpot(true);
        this.groups.splice(i, 1); continue;
      }
      g.swapT -= dt;
      if (g.swapT <= 0) { g.swapT = rng.range(1.8, 5.5); g.speaker = (g.speaker + 1 + rng.int(0, live.length - 2)) % live.length; }
      const sp = live[g.speaker % live.length];
      for (const c of live) {
        if (c === sp) { c.act = 'talk'; c.lookTarget = live[(live.indexOf(c) + 1) % live.length].pos; }
        else { c.act = null; c.lookTarget = sp.pos; }
      }
    }
  }

  update(dt) {
    const P = G.player;
    if (!P || !G.pedSys) return;
    this.updateCalls(dt);
    this.updateGroups(dt);
    this.updateFires(dt);
    this.scanT -= dt;
    if (this.scanT > 0) return;
    this.scanT = 0.4;
    const px = P.pos.x, pz = P.pos.z;
    // recycle far away life peds; seated people get up when their chair is knocked over
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const c = this.peds[i];
      if (c.ems || (c.ai instanceof CrewAI)) continue;
      const d = dist(c.pos.x, c.pos.z, px, pz);
      if (d > 105 && !inView(c.pos.x, 1, c.pos.z, 1.5)) { G.pedSys.remove(c); continue; }
      const s = c.ai && c.ai.spot;
      if (s && s.prop && s.prop.item && !s.prop.item.alive && c.ai.state === 'sit') c.ai.panic(c.pos.x, c.pos.z, null);
      else if (s && c.ai.state === 'sit' && (G.weather && G.weather.rain > 0.4) && !s.cover && !(s.cafe && s.cafe.covered) && Math.random() < 0.3) c.ai.leaveSpot(true);
    }
    // waiters for busy cafés close by
    for (const [cf, w] of this.waiters) if (!w.alive || !G.pedSys.peds.includes(w) || !(w.ai instanceof WaiterAI) || dist(cf.x, cf.z, px, pz) > 95) { if (G.pedSys.peds.includes(w) && w.ai instanceof WaiterAI) G.pedSys.remove(w); this.waiters.delete(cf); }
    if (this.target <= 0) return;
    const night = G.night || 0, rain = G.weather ? G.weather.rain || 0 : 0;
    const spots = this.nearSpots(px, pz);
    // bartenders and other staff are always at work
    for (const o of spots) if (o.type === 'wait' && o.kind === 'vendor' && !o.busy && this.okSpot(o, px, pz, 8)) this.stand(o);
    let budget = this.peds.length < this.target * 0.5 ? (G.isMobile ? 1 : 2) : 1; // spread character creation over time
    for (let tries = 0; tries < 14 && budget > 0 && this.peds.length < this.target && spots.length; tries++) {
      const o = spots[(Math.random() * spots.length) | 0];
      if (o.busy || !this.okSpot(o, px, pz)) continue;
      if (o.type === 'seat') {
        if (o.prop && o.prop.item && !o.prop.item.alive) continue;
        if (rain > 0.3 && !o.cover && !(o.cafe && o.cafe.covered)) continue;
        if (!rng.chance(o.p * (o.kind === 'bench' && night > 0.5 ? 0.4 : 1) * (o.kind === 'beach' && night > 0.6 ? 0.3 : 1))) continue;
        this.sit(o); budget--;
      } else if (o.type === 'sun') {
        if (night > 0.25 || rain > 0.1 || !rng.chance(o.p)) continue;
        this.sunbathe(o); budget--;
      } else if (o.type === 'wait') {
        if (o.kind !== 'vendor' && !rng.chance(o.p)) continue;
        this.stand(o); budget--;
      }
    }
    if (budget > 0 && this.peds.length < this.target && rng.chance(0.35) && rain < 0.4) this.chat(px, pz);
    // the waiter: a café with customers gets one
    for (const cf of this.cafes) {
      if (this.waiters.has(cf) || cf.beach) continue;
      const d = dist(cf.x, cf.z, px, pz);
      if (d > 70 || d < 12) continue;
      let busy = 0; for (const s of cf.seats || []) if (s.busy) busy++;
      if (busy < 2) continue;
      const t = cf.tables[0], x = t.x + cf.nx * 0.95, z = t.z + cf.nz * 0.95;
      if (d < 50 && inView(x, 1, z, 1.2)) continue;
      const w = this.make(WAITER(), x, z);
      w.ai = new WaiterAI(w, cf);
      this.waiters.set(cf, w);
      break;
    }
    this.pumpCustomers(px, pz);
  }

  // drivers filling up next to cars parked at a pump
  pumpCustomers(px, pz) {
    const T = G.traffic; if (!T) return;
    const spots = G.city.parking;
    for (const [i, v] of T.parked) {
      const sp = spots[i];
      if (!sp || !sp.gas || sp.busy || !v.alive) continue;
      if (!this.okSpot(sp, px, pz, 12)) continue;
      // stand between the car and the pump, facing the car
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      const side = (sp.pump[0] - v.pos.x) * c - (sp.pump[1] - v.pos.z) * s > 0 ? 1 : -1; // pump on the car's left (+x local)?
      const x = v.pos.x + c * 1.25 * side - s * 0.9, z = v.pos.z - s * 1.25 * side - c * 0.9;
      const ped = this.make(null, x, z);
      ped.yaw = Math.atan2(v.pos.x - x, v.pos.z - z); ped.act = 'pump';
      const ai = ped.ai; ai.state = 'idle'; ai.spot = sp; ai.face = ped.yaw; ai.holdT = rng.range(25, 60);
      sp.busy = ped;
      return;
    }
  }

  // ---------------------------------------------------------------- emergencies
  reportDeath(c) {
    if (this.ambCd > 0 || this.calls.some((k) => k.kind === 'amb')) return;
    if (G.police && G.police.stars >= 3) return;
    if (c.inWater || G.city.isWater(c.pos.x, c.pos.z)) return;
    this.ambCd = 20;
    c.emsPending = true;
    this.calls.push({ kind: 'amb', body: c, x: c.pos.x, z: c.pos.z, t: 0, st: 'wait', delay: rng.range(5, 9), crew: [] });
    if (G.police && G.police.stars < 2) G.pedSys.gatherAt(c.pos.x, c.pos.z, 4);
  }
  reportFire(v) {
    if (this.fireCd > 0 || this.calls.some((k) => k.kind === 'fire')) return;
    if (G.police && G.police.stars >= 4) return;
    if (G.city.isWater(v.pos.x, v.pos.z) || v.t.boat || v.t.air) return;
    v.fireLeft = 120;
    this.fires.push(v);
    this.fireCd = 25;
    this.calls.push({ kind: 'fire', wreck: v, x: v.pos.x, z: v.pos.z, t: 0, st: 'wait', delay: rng.range(3, 5), crew: [] });
    if (G.police && G.police.stars < 2) G.pedSys.gatherAt(v.pos.x, v.pos.z, 5);
  }
  dispatch(k) {
    const city = G.city, P = G.player;
    if (!canSpawnVehicle()) return false;
    for (let t = 0; t < 40; t++) {
      const e = rng.pick(city.edges);
      const A = city.nodes[e.a], B = city.nodes[e.b];
      const fwd = rng.chance(0.5), a = fwd ? A : B, b = fwd ? B : A;
      const s = rng.range(12, e.len - 18);
      const dx = (b.x - a.x) / e.len, dz = (b.z - a.z) / e.len;
      const x = a.x + dx * s - dz * 1.9, z = a.z + dz * s + dx * 1.9;
      const d = dist(x, z, k.x, k.z), dp = dist(x, z, P.pos.x, P.pos.z);
      if (d < 60 || d > 150 || dp < 50 || (dp < 150 && inView(x, 1, z, 4))) continue;
      const v = spawnVehicle(k.kind === 'amb' ? 'ambulance' : 'firetruck', x, z, Math.atan2(dx, dz));
      if (!v) return false;
      v.sleeping = false;
      const ai = G.traffic.makeDriver(v, { cruise: 15.5, ignoreLights: true });
      ai.placeOnEdge(a.id, b.id, s);
      ai.urgent = true; ai.turnSpeed = k.kind === 'fire' ? 6.5 : 8.5; ai.arriveDist = 22;
      v.siren = true; v.emsCall = k;
      G.traffic.cars.add(v);
      k.v = v; k.st = 'drive'; k.t = 0;
      ai.setDestination(k.x, k.z, () => this.arrive(k));
      return true;
    }
    return false;
  }
  arrive(k) {
    if (k.st !== 'drive') return;
    const v = k.v; if (!v || !v.alive) return;
    v.ai.hold = true; v.hazard = true;
    k.st = 'work'; k.t = 0; k.left = 2;
    for (let i = 0; i < 2; i++) {
      const p = v.doorPos(i ? -1 : 1);
      const c = this.make(k.kind === 'amb' ? MEDIC() : FIREMAN(), p.x, p.z);
      c.ems = true;
      c.ai = new CrewAI(c, k, i);
      k.crew.push(c);
    }
  }
  workDone(k) {
    if (k.kind === 'amb') {
      const b = k.body;
      if (b && !b.alive && G.pedSys.peds.includes(b) && !k.revived) {
        // back on their feet
        k.revived = true;
        b.alive = true; b.health = 55; b.deadTime = 0;
        if (b.fall) { b.fall.air = false; b.fall.landT = G.time - 0.4; }
        const ai = new PedAI(b); b.ai = ai; ai.reattach(); b.act = null;
        if (G.hud && dist(b.pos.x, b.pos.z, G.player.pos.x, G.player.pos.z) < 40) G.hud.notify('הפרמדיקים החזירו את הנפגע לחיים', 2200);
      }
    } else if (k.wreck) { k.wreck.fireLeft = 0; k.wreck.wreckTime = G.time - 60; }
  }
  endCall(k) {
    const v = k.v;
    if (k.body) k.body.emsPending = false;
    if (v && v.ai) { v.ai.hold = false; v.ai.dest = null; v.ai.onArrive = null; v.ai.mode = 'wander'; v.ai.urgent = false; v.ai.cruise = 11; v.ai.ignoreLights = false; }
    if (v) { v.siren = false; v.hazard = false; v.emsCall = null; }
    for (const c of k.crew) if (c.alive && c.ai instanceof CrewAI && G.pedSys.peds.includes(c)) c.ai.toCivilian();
  }
  updateCalls(dt) {
    this.ambCd = Math.max(0, this.ambCd - dt); this.fireCd = Math.max(0, this.fireCd - dt);
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const k = this.calls[i];
      k.t += dt;
      if (k.st === 'wait') {
        const gone = k.kind === 'amb' ? !G.pedSys.peds.includes(k.body) || k.body.alive : !G.vehicles.includes(k.wreck);
        if (gone) { this.calls.splice(i, 1); continue; }
        if (k.t > k.delay && !this.dispatch(k) && k.t > k.delay + 15) this.calls.splice(i, 1);
        continue;
      }
      const v = k.v;
      const lost = !v || !v.alive || !G.vehicles.includes(v) || G.player.vehicle === v || !v.driver || !v.driver.placeholder;
      if (lost || k.t > 160) { this.endCall(k); this.calls.splice(i, 1); continue; }
      if (k.st === 'drive') {
        const gone = k.kind === 'amb' ? !G.pedSys.peds.includes(k.body) || k.body.alive : !G.vehicles.includes(k.wreck);
        if (gone) { this.endCall(k); this.calls.splice(i, 1); continue; }
        const d = dist(v.pos.x, v.pos.z, k.x, k.z);
        k.slowT = Math.abs(v.speed) < 1.5 ? (k.slowT || 0) + dt : 0;
        if (d < (k.bestD ?? 1e9) - 3) { k.bestD = d; k.bestT = k.t; }
        const stalled = k.t - (k.bestT ?? 0) > 8; // circling or stuck: no real progress for a while
        // close enough (the crew covers the rest on foot), or held up near the scene
        if ((d < 24 && Math.abs(v.speed) < 16) || (k.slowT > 5 && d < 45)) this.arrive(k);
        else if ((stalled || k.t > 45) && G.time - (k.hopT || -99) > 6) {
          // lost its way / stuck: while nobody is looking, put it back on a lane near the scene and let it drive in
          k.hopT = G.time;
          if (!inView(v.pos.x, 1, v.pos.z, 6)) {
            let spot = null;
            for (let i = 0; i < 12 && !spot; i++) {
              const a = (i / 12) * Math.PI * 2, r = i < 8 ? 45 : 25;
              const c = laneNear(k.x + Math.sin(a) * r, k.z + Math.cos(a) * r);
              if (c && !inView(c.x, 1, c.z, 6) && dist(c.x, c.z, k.x, k.z) > 12) spot = c;
            }
            if (!spot) { const c = laneNear(k.x, k.z); if (c && !inView(c.x, 1, c.z, 6)) spot = c; }
            if (spot) {
              v.pos.set(spot.x, G.city.groundHeight(spot.x, spot.z), spot.z); v.yaw = spot.yaw; v.vel.set(0, 0, 0); v.speed = 0;
              k.bestD = dist(spot.x, spot.z, k.x, k.z); k.bestT = k.t;
              v.ai.replan(); v.ai.setDestination(k.x, k.z, () => this.arrive(k));
              if (k.bestD < 24) this.arrive(k);
            }
          }
          if (k.t > 80 && d < 60) this.arrive(k);
        }
      } else if (k.st === 'work') {
        const active = k.crew.filter((c) => c.alive && c.ai instanceof CrewAI && (c.ai.state === 'go' || c.ai.state === 'work' || c.ai.state === 'back') && G.pedSys.peds.includes(c));
        if (!active.length) { this.endCall(k); this.calls.splice(i, 1); }
      }
    }
  }
  updateFires(dt) {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const v = this.fires[i];
      if (!(v.fireLeft > 0) || !G.vehicles.includes(v)) { this.fires.splice(i, 1); continue; }
      v.fireLeft -= dt;
      if (G.effects && Math.random() < dt * 22) G.effects.fire(v.pos.x + (Math.random() - 0.5) * v.t.w, v.pos.y + 0.9, v.pos.z + (Math.random() - 0.5) * v.t.l * 0.6, 0.9);
      if (G.effects && Math.random() < dt * 6) G.effects.smoke(v.pos.x, v.pos.y + 1.6, v.pos.z, 0.08, 1.4);
    }
    // burning fuel at destroyed pumps
    for (let i = this.pumpFires ? this.pumpFires.length - 1 : -1; i >= 0; i--) {
      const f = this.pumpFires[i];
      f.t -= dt;
      if (f.t <= 0) { this.pumpFires.splice(i, 1); continue; }
      if (G.effects && Math.random() < dt * 16) G.effects.fire(f.x + (Math.random() - 0.5) * 1.2, f.y + 0.4, f.z + (Math.random() - 0.5) * 1.2, 1.1);
    }
  }
  // explosions knock street furniture over and set off fuel pumps
  blast(x, y, z, radius, attacker) {
    const props = G.props; if (!props) return;
    for (const it of props.items) {
      if (!it.alive) continue;
      const dx = it.x - x, dz = it.z - z;
      if (Math.abs(dx) > radius || Math.abs(dz) > radius) continue;
      const d = Math.hypot(dx, dz);
      if (it.type === 'pump') { if (d < radius * 0.8) later(0.25 + Math.random() * 0.4, () => this.pumpBoom(it, attacker)); continue; }
      if (it.knock && d < radius * 0.75) props.knock(it, dx / (d || 1), dz / (d || 1), 14);
    }
  }
  pumpBoom(it, attacker) {
    if (!it.alive) return;
    it.alive = false;
    const M = new THREE.Matrix4().makeScale(0, 0, 0);
    it.mesh.setMatrixAt(it.index, M); it.mesh.instanceMatrix.needsUpdate = true;
    if (it.box) G.city.grid.remove(it.box);
    it.downTime = G.time;
    G.weapons.explosion(it.x, it.y + 1, it.z, attacker, null, 10, 300);
    (this.pumpFires = this.pumpFires || []).push({ x: it.x, y: it.y, z: it.z, t: 30 });
    if (G.police && attacker && attacker.isPlayer) G.police.crime('assault', it.x, it.z);
  }
  // shooting a pump sets it off after a few hits
  initPumps() {
    for (const it of G.props.items) {
      if (it.type !== 'pump' || !it.box) continue;
      it.hp = 60;
      it.box.onShot = (dmg, shooter) => { if (!it.alive) return; it.hp -= dmg; if (G.effects) G.effects.sparks(it.x, it.y + 1, it.z, 4); if (it.hp <= 0) this.pumpBoom(it, shooter); };
    }
  }
  blips(out) {
    for (const k of this.calls) if (k.v && k.v.alive && k.st !== 'wait') out.push({ x: k.v.pos.x, z: k.v.pos.z, type: k.kind === 'amb' ? 'ems' : 'fire', edge: false });
  }
  reset() {
    for (const k of this.calls) this.endCall(k);
    this.calls.length = 0; this.fires.length = 0; this.groups.length = 0;
    for (const c of [...this.peds]) G.pedSys.remove(c);
    this.waiters.clear();
    for (const s of this.seats) s.busy = null;
    for (const w of this.waits) w.busy = null;
    for (const s of this.suns) s.busy = null;
  }
}
