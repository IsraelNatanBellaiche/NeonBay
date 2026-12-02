// Spatial structures & collision helpers
import { clamp } from './utils.js';

// Static axis-aligned boxes in a uniform grid
export class StaticGrid {
  constructor(minX, minZ, maxX, maxZ, cell = 16) {
    this.minX = minX; this.minZ = minZ; this.cell = cell;
    this.nx = Math.ceil((maxX - minX) / cell); this.nz = Math.ceil((maxZ - minZ) / cell);
    this.cells = new Array(this.nx * this.nz);
    for (let i = 0; i < this.cells.length; i++) this.cells[i] = [];
    this.items = [];
    this.stamp = 1;
  }
  cx(x) { return clamp(Math.floor((x - this.minX) / this.cell), 0, this.nx - 1); }
  cz(z) { return clamp(Math.floor((z - this.minZ) / this.cell), 0, this.nz - 1); }
  add(b) {
    // b: {minX,minZ,maxX,maxZ,minY,maxY,kind}
    if (b.minY === undefined) b.minY = -10;
    b._s = 0;
    this.items.push(b);
    const x0 = this.cx(b.minX), x1 = this.cx(b.maxX), z0 = this.cz(b.minZ), z1 = this.cz(b.maxZ);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.cells[z * this.nx + x].push(b);
    return b;
  }
  remove(b) {
    const x0 = this.cx(b.minX), x1 = this.cx(b.maxX), z0 = this.cz(b.minZ), z1 = this.cz(b.maxZ);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const c = this.cells[z * this.nx + x]; const i = c.indexOf(b); if (i >= 0) c.splice(i, 1);
    }
  }
  queryRect(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    const s = ++this.stamp;
    const x0 = this.cx(minX), x1 = this.cx(maxX), z0 = this.cz(minZ), z1 = this.cz(maxZ);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const c = this.cells[z * this.nx + x];
      for (let i = 0; i < c.length; i++) {
        const b = c[i];
        if (b._s === s) continue; b._s = s;
        if (b.maxX < minX || b.minX > maxX || b.maxZ < minZ || b.minZ > maxZ) continue;
        out.push(b);
      }
    }
    return out;
  }
  queryCircle(x, z, r, out) { return this.queryRect(x - r, z - r, x + r, z + r, out); }

  // 3D ray vs boxes. dir must be normalized. Returns hit object (shared) or null
  raycast(ox, oy, oz, dx, dy, dz, maxDist, filter) {
    const cell = this.cell;
    let best = maxDist, bestBox = null, bnx = 0, bny = 0, bnz = 0;
    const s = ++this.stamp;
    // DDA over XZ cells
    let ix = Math.floor((ox - this.minX) / cell), iz = Math.floor((oz - this.minZ) / cell);
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(cell / dx) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(cell / dz) : Infinity;
    const nextBX = this.minX + (ix + (stepX > 0 ? 1 : 0)) * cell;
    const nextBZ = this.minZ + (iz + (stepZ > 0 ? 1 : 0)) * cell;
    let tMaxX = dx !== 0 ? (nextBX - ox) / dx : Infinity;
    let tMaxZ = dz !== 0 ? (nextBZ - oz) / dz : Infinity;
    let t = 0;
    let guard = 0;
    while (t <= best && guard++ < 400) {
      if (ix >= 0 && iz >= 0 && ix < this.nx && iz < this.nz) {
        const c = this.cells[iz * this.nx + ix];
        for (let i = 0; i < c.length; i++) {
          const b = c[i];
          if (b._s === s) continue; b._s = s;
          if (filter && !filter(b)) continue;
          // slab test
          let tmin = 0, tmax = best, nx = 0, ny = 0, nz = 0;
          // X
          if (Math.abs(dx) < 1e-9) { if (ox < b.minX || ox > b.maxX) continue; }
          else {
            let t1 = (b.minX - ox) / dx, t2 = (b.maxX - ox) / dx, n = -1;
            if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; n = 1; }
            if (t1 > tmin) { tmin = t1; nx = n; ny = 0; nz = 0; }
            if (t2 < tmax) tmax = t2;
            if (tmin > tmax) continue;
          }
          if (Math.abs(dy) < 1e-9) { if (oy < b.minY || oy > b.maxY) continue; }
          else {
            let t1 = (b.minY - oy) / dy, t2 = (b.maxY - oy) / dy, n = -1;
            if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; n = 1; }
            if (t1 > tmin) { tmin = t1; nx = 0; ny = n; nz = 0; }
            if (t2 < tmax) tmax = t2;
            if (tmin > tmax) continue;
          }
          if (Math.abs(dz) < 1e-9) { if (oz < b.minZ || oz > b.maxZ) continue; }
          else {
            let t1 = (b.minZ - oz) / dz, t2 = (b.maxZ - oz) / dz, n = -1;
            if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; n = 1; }
            if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = n; }
            if (t2 < tmax) tmax = t2;
            if (tmin > tmax) continue;
          }
          if (tmin < best && tmin >= 0) { best = tmin; bestBox = b; bnx = nx; bny = ny; bnz = nz; }
        }
      }
      // advance
      if (tMaxX < tMaxZ) { t = tMaxX; tMaxX += tDeltaX; ix += stepX; }
      else { t = tMaxZ; tMaxZ += tDeltaZ; iz += stepZ; }
      if ((ix < -1 || iz < -1 || ix > this.nx || iz > this.nz)) break;
    }
    if (!bestBox) return null;
    HIT.t = best; HIT.box = bestBox; HIT.nx = bnx; HIT.ny = bny; HIT.nz = bnz;
    HIT.x = ox + dx * best; HIT.y = oy + dy * best; HIT.z = oz + dz * best;
    return HIT;
  }
}
const HIT = { t: 0, box: null, nx: 0, ny: 0, nz: 0, x: 0, y: 0, z: 0 };

// circle (xz) vs AABB penetration. Returns shared result or null
const CR = { nx: 0, nz: 0, depth: 0, px: 0, pz: 0 };
export function circleAABB(x, z, r, b) {
  const cx = x < b.minX ? b.minX : x > b.maxX ? b.maxX : x;
  const cz = z < b.minZ ? b.minZ : z > b.maxZ ? b.maxZ : z;
  const dx = x - cx, dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    CR.nx = dx / d; CR.nz = dz / d; CR.depth = r - d; CR.px = cx; CR.pz = cz;
    return CR;
  }
  const l = x - b.minX, rr = b.maxX - x, t = z - b.minZ, bt = b.maxZ - z;
  const m = Math.min(l, rr, t, bt);
  CR.px = x; CR.pz = z;
  if (m === l) { CR.nx = -1; CR.nz = 0; CR.depth = l + r; }
  else if (m === rr) { CR.nx = 1; CR.nz = 0; CR.depth = rr + r; }
  else if (m === t) { CR.nx = 0; CR.nz = -1; CR.depth = t + r; }
  else { CR.nx = 0; CR.nz = 1; CR.depth = bt + r; }
  return CR;
}

// Dynamic objects hash, rebuilt every frame
export class DynGrid {
  // Cells stay in the table from frame to frame and keep their capacity: a cell is { n, a } and clearing only
  // resets the counts (and drops the references), so the per-frame rebuild allocates nothing.
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); this.live = []; }
  clear() {
    const L = this.live;
    for (let i = 0; i < L.length; i++) { const c = L[i], a = c.a; for (let j = 0; j < c.n; j++) a[j] = null; c.n = 0; }
    L.length = 0;
    if (this.map.size > 30000) this.map.clear(); // a long trip across the whole map: start the cell table over
  }
  key(ix, iz) { return (ix + 2048) * 4096 + (iz + 2048); }
  insert(obj, x, z, r) {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const k = this.key(ix, iz);
      let cell = this.map.get(k);
      if (!cell) { cell = { n: 0, a: [] }; this.map.set(k, cell); }
      if (cell.n === 0) this.live.push(cell);
      cell.a[cell.n++] = obj;
    }
  }
  query(x, z, r, out, stampObj) {
    out.length = 0;
    const s = ++DynGrid.stamp;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const cell = this.map.get(this.key(ix, iz));
      if (!cell) continue;
      const a = cell.a;
      for (let i = 0; i < cell.n; i++) { const o = a[i]; if (o._ds === s) continue; o._ds = s; out.push(o); }
    }
    return out;
  }
}
DynGrid.stamp = 1;

// Ray vs vertical cylinder (characters). Returns t or -1
export function rayCylinder(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1, maxT) {
  const fx = ox - cx, fz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return -1;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / (2 * a);
  if (t < 0) t = (-b + sq) / (2 * a);
  if (t < 0 || t > maxT) return -1;
  const y = oy + dy * t;
  if (y < y0 || y > y1) return -1;
  return t;
}

// Ray vs oriented box (vehicle) in xz + y range. heading = yaw, half extents hw (x), hl (z)
export function rayOBB(ox, oy, oz, dx, dy, dz, cx, cy, cz, yaw, hw, hh, hl, maxT) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  // to local: local z = forward (sin,cos), local x = right? we use model axes: x' = (c,0,-s), z' = (s,0,c)
  const rx = ox - cx, ry = oy - cy, rz = oz - cz;
  const lox = rx * c - rz * s, loz = rx * s + rz * c, loy = ry;
  const ldx = dx * c - dz * s, ldz = dx * s + dz * c, ldy = dy;
  let tmin = 0, tmax = maxT;
  const slab = (o, d, h) => {
    if (Math.abs(d) < 1e-9) return o >= -h && o <= h;
    let t1 = (-h - o) / d, t2 = (h - o) / d;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    return tmin <= tmax;
  };
  if (!slab(lox, ldx, hw)) return -1;
  if (!slab(loy, ldy, hh)) return -1;
  if (!slab(loz, ldz, hl)) return -1;
  return tmin;
}
