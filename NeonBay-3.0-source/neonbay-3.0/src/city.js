// Procedural city: layout, roads, buildings, surfaces, collision data, minimap image
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { RNG, clamp, lerp } from './utils.js';
import { StaticGrid } from './physics.js';
import { Bucket, glowMaterial, col } from './geom.js';

const { PITCH, ROAD_W, SIDEWALK, NX, NZ, CURB } = WORLD;
const HALF = WORLD.HALF;
const HRW = ROAD_W / 2;

export const DISTRICT_NAMES = {
  B: 'חוף הזהב', N: 'נווה צפון', M: 'מרכז העיר', D: 'מגדלי המפרץ', O: 'העיר העתיקה',
  P: 'הפארק הגדול', R: 'גבעת הגפנים', I: 'אזור התעשייה', PORT: 'הנמל', promenade: 'הטיילת',
  quayN: 'טיילת הצפון', quayE: 'רציף המזרח', quayS: 'הנמל', beach: 'חוף הזהב', sea: 'הים',
};

const DMAP = [
  'BNNNNNNNNN',
  'BMMMDDDDMM',
  'BMMMDDDDMM',
  'BMMMDDDDMR',
  'BMMMDDMMRR',
  'BMOOPPRRRR',
  'BOOOPPRRRR',
  'BOOOMMIIRR',
  'BOOMMIIIII',
  'BBOMIIIIII',
];
const MERGES = [
  { i0: 4, j0: 5, i1: 5, j1: 6, d: 'P' },
  { i0: 6, j0: 8, i1: 7, j1: 9, d: 'PORT' },
  { i0: 8, j0: 8, i1: 9, j1: 9, d: 'PORT' },
  { i0: 4, j0: 9, i1: 5, j1: 9, d: 'I' },
];
const SPECIALS = [
  { key: 'safehouse', bi: 1, bj: 3, side: 'S', sign: 'הבית', color: '#25e0ff' },
  { key: 'police', bi: 3, bj: 2, side: 'S', sign: 'משטרה', color: '#2f7bff' },
  { key: 'gunshop', bi: 2, bj: 4, side: 'E', sign: 'התותחן · נשק', color: '#ff3b3b' },
  { key: 'shoshana', bi: 6, bj: 2, side: 'S', sign: 'שושנה השקעות', color: '#ffd23f' },
  { key: 'hospital', bi: 7, bj: 4, side: 'N', sign: 'בית חולים', color: '#ff4d4d' },
  { key: 'garage', bi: 4, bj: 7, side: 'N', sign: 'המוסך של מוטי', color: '#ff9800' },
  { key: 'spray1', bi: 8, bj: 2, side: 'W', sign: 'צבע מהיר', color: '#ff2e88' },
  { key: 'spray2', bi: 2, bj: 8, side: 'N', sign: 'צבע מהיר', color: '#ff2e88' },
];
const SHOP_NAMES = ['פיצה נאון', 'שווארמה המפרץ', 'קפה גלים', 'בר הלילה', 'מספרת יוסי', 'מכולת 24/7', 'סושי בום', 'פלאפל טורבו',
  'יין ועוד', 'פיצוחי המלך', 'בורקס הדוד', 'גלידה קרה', 'חדר כושר', 'מאפיית השחר', 'סלולר זול', 'פרחי המפרץ', 'מלון הגלים', 'קזינו', 'מסעדת הים', 'ספרים'];
const NEON_COLORS = ['#ff2e88', '#25e0ff', '#ffd23f', '#7CFC8A', '#b16bff', '#ff8c42'];

const STYLES = {
  glass: { tileW: 12, tileH: 14, cols: 4, rows: 4, floor: 3.5 },
  office: { tileW: 16, tileH: 14, cols: 8, rows: 4, floor: 3.5 },
  apartment: { tileW: 14, tileH: 12.8, cols: 4, rows: 4, floor: 3.2 },
  hotel: { tileW: 14, tileH: 12.8, cols: 4, rows: 4, floor: 3.2 },
  stone: { tileW: 9, tileH: 10.5, cols: 3, rows: 3, floor: 3.5 },
  house: { tileW: 8, tileH: 3.2, cols: 2, rows: 1, floor: 3.2 },
  warehouse: { tileW: 8, tileH: 8, cols: 1, rows: 1, floor: 4 },
  storefront: { tileW: 24, tileH: 5, cols: 4, rows: 1, floor: 5 },
};
const PAL = {
  glass: ['#9fc5e8', '#a8d5c8', '#c9b48a', '#b8c4d6', '#7fa7c9', '#d1d9e0', '#9ab0c0'],
  office: ['#ece6da', '#d9d2c3', '#c8cfd6', '#e6dccb', '#d0c6b8'],
  apartment: ['#ffffff', '#f4ecd8', '#efe3cf', '#e8efe9', '#f2e1d9', '#e3e9f2', '#f6f0e1', '#ffe9c9', '#dfeee4'],
  hotel: ['#ffffff', '#f9f3e6', '#eef6fb', '#fff4e8'],
  stone: ['#ffffff', '#f3ead6', '#efe2c4', '#f7efe0'],
  house: ['#fff7e8', '#f8e9d0', '#e9f0e6', '#f6e3df', '#e4ecf4', '#fff1c9', '#ffffff'],
  warehouse: ['#c7ccd1', '#b3b9a5', '#d6c7a1', '#a9b8c9', '#d0a99a', '#9fb4a6', '#c4c4c4'],
  container: ['#c0392b', '#2e86de', '#27ae60', '#e67e22', '#8e44ad', '#f1c40f', '#d35400', '#16a085', '#7f8c8d', '#2c3e50'],
};

// beach airstrip (south end of the beach), runway along -z
export const AIRBASE = { x0: -451, x1: -423, z0: 214, z1: 428, cx: -437, stands: [{ x: -444, z: 402, yaw: Math.PI }, { x: -430, z: 402, yaw: Math.PI }] };

export class City {
  constructor(textures) {
    this.T = textures;
    this.R = new RNG(20261124);
    this.groups = [];
    this.groupAt = [];
    this.nodes = [];
    this.edges = [];
    this.grid = new StaticGrid(-1300, -1300, 1300, 1300, 16);
    this.props = { lamp: [], tree: [], palm: [], bench: [], bin: [], hydrant: [], umbrella: [], lifeguard: [], trafficLight: [], busStop: [], cone: [] };
    this.parking = [];
    this.places = {};
    this.ramps = [];
    this.policeSpots = [];
    this.signs = [];
    this.billboards = [];
    this.pools = [];
    this.tokens = [];
    this.buildingCount = 0;
  }

  nodeX(i) { return -HALF + i * PITCH; }
  nodeZ(j) { return -HALF + j * PITCH; }
  nodeId(i, j) { return j * (NX + 1) + i; }

  build(scene) {
    this.layout();
    this.makeBuckets();
    this.buildGround();
    this.buildRoadMarkings();
    for (const g of this.groups) this.buildSlab(g);
    for (const g of this.groups) this.fillGroup(g);
    this.buildBeach();
    this.placeStreetProps();
    if (this.decorate) this.decorate(this); // living-city furniture (life.js) before the buckets are merged
    this.placeRamps();
    this.placeTokens();
    this.finalize(scene);
    this.buildWater(scene);
    this.buildMinimap();
  }

  // ------------------------------------------------------------------ layout
  layout() {
    for (let j = 0; j < NZ; j++) this.groupAt.push(new Array(NX).fill(null));
    const mk = (i0, j0, i1, j1, d) => {
      const g = {
        id: this.groups.length, i0, j0, i1, j1, d, kind: 'block',
        x0: this.nodeX(i0) + HRW, x1: this.nodeX(i1 + 1) - HRW,
        z0: this.nodeZ(j0) + HRW, z1: this.nodeZ(j1 + 1) - HRW,
        roadSides: 'NSEW', special: null,
      };
      this.groups.push(g);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.groupAt[j][i] = g;
      return g;
    };
    for (const m of MERGES) mk(m.i0, m.j0, m.i1, m.j1, m.d);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (!this.groupAt[j][i]) mk(i, j, i, j, DMAP[j][i]);
    for (const s of SPECIALS) { const g = this.groupAt[s.bj][s.bi]; g.special = s; }
    // edge strips (no buildings)
    const strip = (x0, z0, x1, z1, d, roadSides) => {
      const g = { id: this.groups.length, kind: 'strip', d, x0, x1, z0, z1, roadSides, special: null };
      this.groups.push(g); return g;
    };
    const E = HALF + HRW; // 407
    this.strips = [
      strip(WORLD.LAND_MIN_X, WORLD.LAND_MIN_Z, -E, WORLD.LAND_MAX_Z, 'promenade', 'E'),
      strip(-E, WORLD.LAND_MIN_Z, WORLD.LAND_MAX_X, -E, 'quayN', 'S'),
      strip(-E, E, WORLD.LAND_MAX_X, WORLD.LAND_MAX_Z, 'quayS', 'N'),
      strip(E, -E, WORLD.LAND_MAX_X, E, 'quayE', 'W'),
    ];
    for (const g of this.groups) {
      g.ring = { x0: g.x0 + 2, z0: g.z0 + 2, x1: g.x1 - 2, z1: g.z1 - 2 };
      const r = g.ring; r.w = r.x1 - r.x0; r.h = r.z1 - r.z0; r.len = 2 * (r.w + r.h);
      g.cx = (g.x0 + g.x1) / 2; g.cz = (g.z0 + g.z1) / 2;
    }

    // road graph
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      this.nodes.push({ id: this.nodeId(i, j), i, j, x: this.nodeX(i), z: this.nodeZ(j), nb: { N: -1, S: -1, E: -1, W: -1 }, edges: [], deg: 0, light: false, phase: 0 });
    }
    const gAt = (i, j) => (i >= 0 && j >= 0 && i < NX && j < NZ ? this.groupAt[j][i] : null);
    const addEdge = (a, b) => {
      const A = this.nodes[a], B = this.nodes[b];
      const e = { id: this.edges.length, a, b, len: Math.hypot(B.x - A.x, B.z - A.z), dx: (B.x - A.x) / PITCH, dz: (B.z - A.z) / PITCH };
      this.edges.push(e); A.edges.push(e.id); B.edges.push(e.id);
      if (B.x > A.x) { A.nb.E = b; B.nb.W = a; } else { A.nb.S = b; B.nb.N = a; }
    };
    for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) {
      const n = gAt(i, j - 1), s = gAt(i, j);
      if (n && s && n === s) continue;
      addEdge(this.nodeId(i, j), this.nodeId(i + 1, j));
    }
    for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) {
      const w = gAt(i - 1, j), e = gAt(i, j);
      if (w && e && w === e) continue;
      addEdge(this.nodeId(i, j), this.nodeId(i, j + 1));
    }
    const R = this.R;
    for (const n of this.nodes) {
      n.deg = n.edges.length;
      n.light = n.deg >= 3;
      n.phase = R.next() * 22;
      n.straight = n.deg === 2 && ((n.nb.N >= 0 && n.nb.S >= 0) || (n.nb.E >= 0 && n.nb.W >= 0));
    }
    this.liveNodes = this.nodes.filter((n) => n.deg > 0);
  }

  // ------------------------------------------------------------------ buckets/materials
  makeBuckets() {
    const B = (glow) => new Bucket({ glow });
    this.bk = {
      asphalt: B(), seawall: B(), lines: B(), zebra: B(), sidewalk: B(), curb: B(),
      grass: B(), plaza: B(), cobble: B(), sand: B(), concrete: B(), dirt: B(),
      roof: B(), tileRoof: B(), solid: B(true), poolWater: B(), signs: B(), billboardFrames: B(true),
    };
    this.fac = {};
    for (const k of Object.keys(STYLES)) this.fac[k] = B();
    this.adBk = this.T.ads.map(() => B());
  }

  // ------------------------------------------------------------------ ground & roads
  buildGround() {
    const b = this.bk.asphalt, w = this.bk.seawall;
    const x0 = WORLD.LAND_MIN_X, x1 = WORLD.LAND_MAX_X, z0 = WORLD.LAND_MIN_Z, z1 = WORLD.LAND_MAX_Z;
    const white = col('#ffffff');
    b.top(x0, z0, x1, z1, 0, white, 8);
    // seawall sides (skip west - beach)
    w.side((x0 + x1) / 2, z0, 0, -1, (x1 - x0) / 2, -4, 0, 4, 4, white);
    w.side((x0 + x1) / 2, z1, 0, 1, (x1 - x0) / 2, -4, 0, 4, 4, white);
    w.side(x1, 0, 1, 0, (z1 - z0) / 2, -4, 0, 4, 4, white);
    w.side(x0, 0, -1, 0, (z1 - z0) / 2, -4, 0, 4, 4, white);
  }

  buildRoadMarkings() {
    const white = col('#ffffff');
    for (const e of this.edges) {
      const A = this.nodes[e.a], B = this.nodes[e.b];
      const dx = e.dx, dz = e.dz, rx = -dz, rz = dx;
      const startOff = A.straight ? 0 : HRW + (A.light ? 4 : 0);
      const endOff = B.straight ? 0 : HRW + (B.light ? 4 : 0);
      const px = A.x + dx * startOff, pz = A.z + dz * startOff;
      const qx = B.x - dx * endOff, qz = B.z - dz * endOff;
      const len = Math.hypot(qx - px, qz - pz);
      const y = 0.01;
      const vStart = startOff / 9;
      this.bk.lines.quad(
        [px - rx * HRW, y, pz - rz * HRW], [px + rx * HRW, y, pz + rz * HRW],
        [qx + rx * HRW, y, qz + rz * HRW], [qx - rx * HRW, y, qz - rz * HRW],
        0, 1, 0, [0, vStart, 1, vStart, 1, vStart + len / 9, 0, vStart + len / 9], white);
      // crosswalks
      const zebra = (nx, nz, sgn) => {
        // band from node + d*(7) to node + d*(11), sgn = direction away from node
        const ax = nx + dx * sgn * HRW, az = nz + dz * sgn * HRW;
        const bx = nx + dx * sgn * (HRW + 4), bz = nz + dz * sgn * (HRW + 4);
        const hw = 6;
        const p0 = [ax - rx * hw, y + 0.004, az - rz * hw], p1 = [ax + rx * hw, y + 0.004, az + rz * hw];
        const p2 = [bx + rx * hw, y + 0.004, bz + rz * hw], p3 = [bx - rx * hw, y + 0.004, bz - rz * hw];
        // ensure CCW from above
        const cr = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
        if (cr > 0) this.bk.zebra.quad(p0, p1, p2, p3, 0, 1, 0, [0, 0, 12, 0, 12, 1, 0, 1], white);
        else this.bk.zebra.quad(p3, p2, p1, p0, 0, 1, 0, [0, 1, 12, 1, 12, 0, 0, 0], white);
      };
      if (A.light) zebra(A.x, A.z, 1);
      if (B.light) zebra(B.x, B.z, -1);
      // parking spots along this edge (both sides)
      for (const side of [1, -1]) {
        const sx = side === 1 ? A.x : B.x, sz = side === 1 ? A.z : B.z;
        const ddx = dx * side, ddz = dz * side; // travel direction
        const rrx = -ddz, rrz = ddx;
        for (let s = 15; s < e.len - 15; s += 6.5) {
          const x = sx + ddx * s + rrx * 5.75, z = sz + ddz * s + rrz * 5.75;
          this.parking.push({ x, z, yaw: Math.atan2(ddx, ddz), edge: e.id });
        }
      }
    }
  }

  slabAt(x, z) {
    const bi = Math.floor((x + HALF) / PITCH), bj = Math.floor((z + HALF) / PITCH);
    if (bi >= 0 && bj >= 0 && bi < NX && bj < NZ) {
      const g = this.groupAt[bj][bi];
      if (x >= g.x0 && x <= g.x1 && z >= g.z0 && z <= g.z1) return g;
      return null;
    }
    for (const s of this.strips) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s;
    return null;
  }

  buildSlab(g) {
    const white = col('#ffffff');
    const { x0, x1, z0, z1 } = g;
    const sw = this.bk.sidewalk, cb = this.bk.curb;
    const ix0 = x0 + SIDEWALK, ix1 = x1 - SIDEWALK, iz0 = z0 + SIDEWALK, iz1 = z1 - SIDEWALK;
    const y = CURB;
    if (ix1 - ix0 > 0.5 && iz1 - iz0 > 0.5) {
      sw.top(x0, z0, x1, iz0, y, white, 2);
      sw.top(x0, iz1, x1, z1, y, white, 2);
      sw.top(x0, iz0, ix0, iz1, y, white, 2);
      sw.top(ix1, iz0, x1, iz1, y, white, 2);
      const surf = this.surfaceFor(g);
      const s = surf === 'grass' || surf === 'sand' ? 6 : surf === 'concrete' ? 8 : 4;
      this.bk[surf].top(ix0, iz0, ix1, iz1, y, white, s);
      g.surface = surf;
    } else {
      sw.top(x0, z0, x1, z1, y, white, 2);
      g.surface = 'sidewalk';
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    cb.side(cx, z0, 0, -1, (x1 - x0) / 2, 0, y, 1, 1, white);
    cb.side(cx, z1, 0, 1, (x1 - x0) / 2, 0, y, 1, 1, white);
    cb.side(x0, cz, -1, 0, (z1 - z0) / 2, 0, y, 1, 1, white);
    cb.side(x1, cz, 1, 0, (z1 - z0) / 2, 0, y, 1, 1, white);
    g.lot = { x0: ix0, x1: ix1, z0: iz0, z1: iz1 };
  }

  surfaceFor(g) {
    switch (g.d) {
      case 'P': case 'R': case 'quayN': case 'quayE': return 'grass';
      case 'O': return 'cobble';
      case 'I': case 'PORT': case 'quayS': return 'concrete';
      case 'B': return 'plaza';
      default: return 'plaza';
    }
  }

  // ------------------------------------------------------------------ buildings
  collider(x0, z0, x1, z1, h, kind = 'building', minY = -3) {
    return this.grid.add({ minX: x0, minZ: z0, maxX: x1, maxZ: z1, minY, maxY: h, kind });
  }

  building(o) {
    // o: x0,z0,x1,z1,h,style,color,podium,roofColor,details
    const R = this.R;
    const st = STYLES[o.style];
    const base = CURB;
    let y0 = base;
    const c = col(o.color);
    if (o.podium) {
      const ph = 5;
      this.fac.storefront.facadeBox(o.x0, base, o.z0, o.x1, base + ph, o.z1, 24, 5, col('#ffffff'), R.int(0, 3) / 4, 0);
      y0 = base + ph;
    }
    const top = base + o.h;
    if (top > y0 + 0.5) {
      const inset = o.podium && o.inset ? o.inset : 0;
      this.fac[o.style].facadeBox(o.x0 + inset, y0, o.z0 + inset, o.x1 - inset, top, o.z1 - inset, st.tileW, st.tileH, c, R.int(0, st.cols - 1) / st.cols, R.int(0, st.rows - 1) / st.rows);
      if (inset) this.bk.roof.top(o.x0, o.z0, o.x1, o.z1, y0, col('#9a9a96'), 4);
      this.roofTop(o.x0 + inset, o.z0 + inset, o.x1 - inset, o.z1 - inset, top, o);
    } else {
      this.roofTop(o.x0, o.z0, o.x1, o.z1, y0, o);
    }
    this.collider(o.x0, o.z0, o.x1, o.z1, top);
    this.buildingCount++;
    return top;
  }

  roofTop(x0, z0, x1, z1, y, o) {
    const R = this.R;
    const rc = col(o.roofColor || '#8f8f8a');
    this.bk.roof.top(x0, z0, x1, z1, y, rc, 4);
    if (o.noParapet) return;
    // parapet
    const t = 0.3, ph = 0.7, pc = col(o.color).multiplyScalar(0.92);
    const s = this.bk.roof;
    s.box(x0, y, z0, x1, y + ph, z0 + t, pc, 2);
    s.box(x0, y, z1 - t, x1, y + ph, z1, pc, 2);
    s.box(x0, y, z0 + t, x0 + t, y + ph, z1 - t, pc, 2);
    s.box(x1 - t, y, z0 + t, x1, y + ph, z1 - t, pc, 2);
    // details
    const w = x1 - x0, d = z1 - z0;
    if (w < 6 || d < 6) return;
    const so = this.bk.solid;
    const n = Math.min(6, Math.floor((w * d) / 120) + 1);
    for (let i = 0; i < n; i++) {
      const px = R.range(x0 + 1.5, x1 - 2.5), pz = R.range(z0 + 1.5, z1 - 2.5);
      const r = R.next();
      if (r < 0.45) so.box(px, y, pz, px + 1.2, y + 0.9, pz + 1.0, col('#b9bcbf'), 1);
      else if (r < 0.7 && (o.style === 'apartment' || o.style === 'house' || o.style === 'stone' || o.style === 'hotel')) this.solarHeater(px, y, pz);
      else if (r < 0.85) { so.box(px, y, pz, px + 2.2, y + 2.6, pz + 2.2, col('#7d7f82'), 1); }
      else so.box(px, y, pz, px + 0.15, y + 4 + R.next() * 3, pz + 0.15, col('#555555'), 1);
    }
    if (o.h > 60 && R.chance(0.5)) {
      // antenna with warning light
      const ax = (x0 + x1) / 2, az = (z0 + z1) / 2;
      const ah = 8 + R.next() * 14;
      so.box(ax - 0.25, y, az - 0.25, ax + 0.25, y + ah, az + 0.25, col('#666a70'), 1);
      so.box(ax - 0.35, y + ah, az - 0.35, ax + 0.35, y + ah + 0.6, az + 0.35, col('#ff2020'), 1, 2.5);
    }
  }

  solarHeater(x, y, z) {
    const so = this.bk.solid;
    // tank
    so.box(x, y + 0.9, z + 1.3, x + 1.6, y + 1.5, z + 1.9, col('#f2f2f2'), 1);
    // tilted panel (approx as stepped thin box)
    const pc = col('#203a5c');
    so.quad([x, y + 0.3, z + 1.2], [x + 1.6, y + 0.3, z + 1.2], [x + 1.6, y + 1.3, z], [x, y + 1.3, z], 0, 0.77, -0.64, [0, 0, 1, 0, 1, 1, 0, 1], pc);
    so.box(x + 0.05, y, z + 0.05, x + 0.15, y + 1.3, z + 0.15, col('#999999'), 1);
    so.box(x + 1.45, y, z + 0.05, x + 1.55, y + 1.3, z + 0.15, col('#999999'), 1);
  }

  pitchedRoof(x0, z0, x1, z1, y, h, color) {
    const tr = this.bk.tileRoof, c = col(color);
    const along = x1 - x0 >= z1 - z0; // ridge along x
    const ov = 0.4;
    x0 -= ov; z0 -= ov; x1 += ov; z1 += ov;
    if (along) {
      const zm = (z0 + z1) / 2, yr = y + h;
      const hz = (z1 - z0) / 2, sl = Math.hypot(hz, h);
      const ny = hz / sl, nz = h / sl;
      tr.quad([x0, y, z1], [x1, y, z1], [x1, yr, zm], [x0, yr, zm], 0, ny, nz, [x0 / 2, 0, x1 / 2, 0, x1 / 2, sl / 2, x0 / 2, sl / 2], c);
      tr.quad([x1, y, z0], [x0, y, z0], [x0, yr, zm], [x1, yr, zm], 0, ny, -nz, [x1 / 2, 0, x0 / 2, 0, x0 / 2, sl / 2, x1 / 2, sl / 2], c);
      const gc = col('#f3ece0');
      tr.tri([x0 + ov, y, z0 + ov], [x0 + ov, y, z1 - ov], [x0 + ov, yr - 0.3, zm], gc);
      tr.tri([x1 - ov, y, z1 - ov], [x1 - ov, y, z0 + ov], [x1 - ov, yr - 0.3, zm], gc);
    } else {
      const xm = (x0 + x1) / 2, yr = y + h;
      const hx = (x1 - x0) / 2, sl = Math.hypot(hx, h);
      const ny = hx / sl, nx = h / sl;
      tr.quad([x0, y, z0], [x0, y, z1], [xm, yr, z1], [xm, yr, z0], -nx, ny, 0, [z0 / 2, 0, z1 / 2, 0, z1 / 2, sl / 2, z0 / 2, sl / 2], c);
      tr.quad([x1, y, z1], [x1, y, z0], [xm, yr, z0], [xm, yr, z1], nx, ny, 0, [z1 / 2, 0, z0 / 2, 0, z0 / 2, sl / 2, z1 / 2, sl / 2], c);
      const gc = col('#f3ece0');
      tr.tri([x1 - ov, y, z0 + ov], [x0 + ov, y, z0 + ov], [xm, yr - 0.3, z0 + ov], gc);
      tr.tri([x0 + ov, y, z1 - ov], [x1 - ov, y, z1 - ov], [xm, yr - 0.3, z1 - ov], gc);
    }
  }

  neonSign(x, y, z, nx, nz, w, h, slot) {
    // flat sign on a facade, facing (nx,nz), atlas slot index
    const s = this.bk.signs;
    const off = 0.25;
    const cx = x + nx * off, cz = z + nz * off;
    const rx = nz, rz = -nx;
    const col4 = slot % 4, row = Math.floor(slot / 4);
    const u0 = col4 / 4, u1 = (col4 + 1) / 4, v1 = 1 - row / 8, v0 = 1 - (row + 1) / 8;
    s.quad([cx - rx * w / 2, y, cz - rz * w / 2], [cx + rx * w / 2, y, cz + rz * w / 2], [cx + rx * w / 2, y + h, cz + rz * w / 2], [cx - rx * w / 2, y + h, cz - rz * w / 2], nx, 0, nz,
      [u0, v0, u1, v0, u1, v1, u0, v1], col('#ffffff'));
  }

  billboard(x, y, z, nx, nz, w, h) {
    const R = this.R;
    const ad = R.int(0, this.adBk.length - 1);
    const rx = nz, rz = -nx;
    const fr = this.bk.billboardFrames;
    // legs
    for (const s of [-0.35, 0.35]) {
      const lx = x + rx * w * s - nx * 0.3, lz = z + rz * w * s - nz * 0.3;
      fr.box(lx - 0.2, y, lz - 0.2, lx + 0.2, y + 2.5, lz + 0.2, col('#555a60'), 1);
    }
    // back panel
    const bx = x - nx * 0.35, bz = z - nz * 0.35;
    fr.box(Math.min(bx - rx * w / 2, bx + rx * w / 2) - Math.abs(nx) * 0.15, y + 2.5, Math.min(bz - rz * w / 2, bz + rz * w / 2) - Math.abs(nz) * 0.15,
      Math.max(bx - rx * w / 2, bx + rx * w / 2) + Math.abs(nx) * 0.15, y + 2.5 + h, Math.max(bz - rz * w / 2, bz + rz * w / 2) + Math.abs(nz) * 0.15, col('#3b3f45'), 2);
    // lamps on top
    fr.box(bx - 0.3, y + 2.5 + h, bz - 0.3, bx + 0.3, y + 2.8 + h, bz + 0.3, col('#ffe9a8'), 1, 1.5);
    const fx = x - nx * 0.18, fz = z - nz * 0.18, y0 = y + 2.5, y1 = y + 2.5 + h;
    this.adBk[ad].quad([fx - rx * w / 2, y0, fz - rz * w / 2], [fx + rx * w / 2, y0, fz + rz * w / 2], [fx + rx * w / 2, y1, fz + rz * w / 2], [fx - rx * w / 2, y1, fz - rz * w / 2], nx, 0, nz,
      [0, 0, 1, 0, 1, 1, 0, 1], col('#ffffff'));
  }

  fillGroup(g) {
    if (g.kind === 'strip') return this.fillStrip(g);
    if (g.special) return this.fillSpecial(g);
    switch (g.d) {
      case 'D': return this.fillDowntown(g);
      case 'N': return this.fillNorth(g);
      case 'B': return this.fillBeachHotels(g);
      case 'M': return this.fillMidtown(g, g.lot);
      case 'O': return this.fillOldCity(g);
      case 'R': return this.fillResidential(g);
      case 'I': return this.fillIndustrial(g);
      case 'PORT': return this.fillPort(g);
      case 'P': return this.fillPark(g);
    }
  }

  // midtown perimeter block
  fillMidtown(g, L, skipSide = null, skipRange = null) {
    const R = this.R;
    const D = R.range(13, 17);
    const mkB = (x0, z0, x1, z1, facing) => {
      if (x1 - x0 < 5 || z1 - z0 < 5) return;
      if (skipRange && !(x1 < skipRange.x0 || x0 > skipRange.x1 || z1 < skipRange.z0 || z0 > skipRange.z1)) return;
      const floors = R.int(3, 10);
      const style = R.chance(0.72) ? 'apartment' : 'office';
      const fl = STYLES[style].floor;
      const podium = R.chance(0.7);
      const h = (podium ? 5 : 0) + floors * fl;
      const color = R.pick(PAL[style]);
      const top = this.building({ x0, z0, x1, z1, h, style, color, podium });
      // neon sign above storefront facing street
      if (podium && R.chance(0.45)) {
        const [nx, nz] = facing;
        const fx = nx ? (nx > 0 ? x1 : x0) : (x0 + x1) / 2;
        const fz = nz ? (nz > 0 ? z1 : z0) : (z0 + z1) / 2;
        const w = Math.min(7, (nx ? z1 - z0 : x1 - x0) - 2);
        if (w > 3) this.neonSign(fx, CURB + 5.2, fz, nx, nz, w, w / 4.5, R.int(0, SHOP_NAMES.length - 1));
      }
      if (top > 25 && R.chance(0.12)) {
        const [nx, nz] = facing;
        const bx = nx ? (nx > 0 ? x1 - 3 : x0 + 3) : (x0 + x1) / 2;
        const bz = nz ? (nz > 0 ? z1 - 3 : z0 + 3) : (z0 + z1) / 2;
        this.billboard(bx, top + 0.7, bz, nx, nz, 11, 5.5);
      }
    };
    const splitRun = (a0, a1, fn) => {
      let a = a0;
      while (a < a1 - 0.1) {
        let len = R.range(12, 24);
        if (a1 - (a + len) < 9) len = a1 - a;
        fn(a, Math.min(a1, a + len));
        a += len;
      }
    };
    if (skipSide !== 'N') splitRun(L.x0, L.x1, (a, b) => mkB(a, L.z0, b, L.z0 + D, [0, -1]));
    if (skipSide !== 'S') splitRun(L.x0, L.x1, (a, b) => mkB(a, L.z1 - D, b, L.z1, [0, 1]));
    if (skipSide !== 'W') splitRun(L.z0 + (skipSide === 'N' ? 0 : D), L.z1 - (skipSide === 'S' ? 0 : D), (a, b) => mkB(L.x0, a, L.x0 + D, b, [-1, 0]));
    if (skipSide !== 'E') splitRun(L.z0 + (skipSide === 'N' ? 0 : D), L.z1 - (skipSide === 'S' ? 0 : D), (a, b) => mkB(L.x1 - D, a, L.x1, b, [1, 0]));
    // courtyard trees
    const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    if (R.chance(0.6)) this.props.tree.push({ x: cx, z: cz, s: R.range(0.9, 1.3), rot: R.next() * 6 });
  }

  fillDowntown(g) {
    const R = this.R, L = g.lot;
    const dcx = 80, dcz = -160;
    const centerness = clamp(1 - Math.hypot(g.cx - dcx, g.cz - dcz) / 260, 0, 1);
    const tower = (x0, z0, x1, z1) => {
      const style = R.chance(0.7) ? 'glass' : 'office';
      const floors = Math.round((35 + R.next() * 35 + centerness * 85) / 3.5);
      const h = 5 + floors * 3.5;
      const color = R.pick(PAL[style]);
      // podium full, shaft inset 1.5
      this.fac.storefront.facadeBox(x0, CURB, z0, x1, CURB + 5, z1, 24, 5, col('#ffffff'), R.int(0, 3) / 4, 0);
      this.bk.roof.top(x0, z0, x1, z1, CURB + 5, col('#8a8a86'), 4);
      const i = 1.5;
      let sx0 = x0 + i, sz0 = z0 + i, sx1 = x1 - i, sz1 = z1 - i;
      const st = STYLES[style];
      const c = col(color);
      let y = CURB + 5;
      const setback = R.chance(0.4) && sx1 - sx0 > 16 && sz1 - sz0 > 16;
      const h1 = setback ? 5 + Math.round(floors * 0.65) * 3.5 : h;
      this.fac[style].facadeBox(sx0, y, sz0, sx1, CURB + h1, sz1, st.tileW, st.tileH, c, R.int(0, 3) / 4, R.int(0, 3) / 4);
      if (setback) {
        this.roofTop(sx0, sz0, sx1, sz1, CURB + h1, { color, style, h: 0, noParapet: false });
        const j = 4;
        this.fac[style].facadeBox(sx0 + j, CURB + h1, sz0 + j, sx1 - j, CURB + h, sz1 - j, st.tileW, st.tileH, c, R.int(0, 3) / 4, R.int(0, 3) / 4);
        this.roofTop(sx0 + j, sz0 + j, sx1 - j, sz1 - j, CURB + h, { color, style, h });
      } else {
        this.roofTop(sx0, sz0, sx1, sz1, CURB + h, { color, style, h });
      }
      this.collider(x0, z0, x1, z1, CURB + 5);
      this.collider(sx0, sz0, sx1, sz1, CURB + h);
      this.buildingCount++;
    };
    const p = R.next();
    const gap = 6;
    if (p < 0.3) {
      const m = 9;
      tower(L.x0 + m, L.z0 + m, L.x1 - m, L.z1 - m);
      this.plazaDecor(L, true);
    } else if (p < 0.6) {
      const midx = (L.x0 + L.x1) / 2;
      tower(L.x0 + 2, L.z0 + 3, midx - gap / 2, L.z1 - 3);
      tower(midx + gap / 2, L.z0 + 3, L.x1 - 2, L.z1 - 3);
    } else {
      const mx = (L.x0 + L.x1) / 2 + R.range(-6, 6), mz = (L.z0 + L.z1) / 2 + R.range(-6, 6);
      tower(L.x0 + 1, L.z0 + 1, mx - gap / 2, mz - gap / 2);
      tower(mx + gap / 2, L.z0 + 1, L.x1 - 1, mz - gap / 2);
      tower(L.x0 + 1, mz + gap / 2, mx - gap / 2, L.z1 - 1);
      tower(mx + gap / 2, mz + gap / 2, L.x1 - 1, L.z1 - 1);
    }
  }

  plazaDecor(L, fountain) {
    const R = this.R;
    // trees at plaza corners
    const m = 4;
    for (const [x, z] of [[L.x0 + m, L.z0 + m], [L.x1 - m, L.z0 + m], [L.x0 + m, L.z1 - m], [L.x1 - m, L.z1 - m]]) this.props.tree.push({ x, z, s: R.range(0.9, 1.2), rot: R.next() * 6 });
  }

  fillNorth(g) {
    const R = this.R, L = g.lot;
    const n = R.chance(0.5) ? 1 : 2;
    if (n === 1) {
      const w = R.range(24, 34), d = R.range(22, 30);
      const cx = (L.x0 + L.x1) / 2 + R.range(-4, 4), cz = (L.z0 + L.z1) / 2 + R.range(-4, 4);
      const style = R.chance(0.5) ? 'glass' : 'hotel';
      const floors = R.int(9, 22);
      this.building({ x0: cx - w / 2, z0: cz - d / 2, x1: cx + w / 2, z1: cz + d / 2, h: 5 + floors * 3.3, style, color: R.pick(PAL[style]), podium: true, inset: 1 });
      this.plazaDecor(L);
    } else {
      const midx = (L.x0 + L.x1) / 2;
      for (const [a, b] of [[L.x0 + 3, midx - 4], [midx + 4, L.x1 - 3]]) {
        const style = R.chance(0.5) ? 'glass' : 'hotel';
        const floors = R.int(6, 16);
        this.building({ x0: a, z0: L.z0 + 6, x1: b, z1: L.z1 - 6, h: 5 + floors * 3.3, style, color: R.pick(PAL[style]), podium: true, inset: 1 });
      }
      this.props.tree.push({ x: midx, z: L.z0 + 4, s: 1, rot: 0 }, { x: midx, z: L.z1 - 4, s: 1.1, rot: 1 });
    }
  }

  fillBeachHotels(g) {
    const R = this.R, L = g.lot;
    // tall slabs facing west (sea)
    const depth = R.range(15, 19);
    const segs = R.chance(0.5) ? 1 : 2;
    const total = L.z1 - L.z0;
    let z = L.z0 + 2;
    for (let s = 0; s < segs; s++) {
      const len = segs === 1 ? total - 10 : (total - 12) / 2;
      const floors = R.int(8, 20);
      const x0 = L.x0 + 4;
      const top = this.building({ x0, z0: z, x1: x0 + depth, z1: z + len, h: 5 + floors * 3.2, style: 'hotel', color: R.pick(PAL.hotel), podium: true });
      if (R.chance(0.6)) this.neonSign(x0, top - 6, z + len / 2, -1, 0, Math.min(12, len - 4), 2.6, 16);
      z += len + 8;
    }
    // pool behind
    const px0 = L.x0 + depth + 10, pz0 = (L.z0 + L.z1) / 2 - 9;
    if (L.x1 - px0 > 14) {
      this.bk.solid.box(px0 - 0.6, CURB, pz0 - 0.6, px0 + 12.6, CURB + 0.25, pz0 + 18.6, col('#e9e4da'), 1);
      this.bk.poolWater.top(px0, pz0, px0 + 12, pz0 + 18, CURB + 0.27, col('#ffffff'), 2);
      for (let k = 0; k < 4; k++) this.props.palm.push({ x: px0 - 3, z: pz0 + k * 6, s: R.range(0.8, 1.1), rot: R.next() * 6 });
    }
  }

  fillOldCity(g) {
    const R = this.R, L = g.lot;
    const cell = 13, alley = 3;
    for (let x = L.x0; x < L.x1 - 6; x += cell) {
      for (let z = L.z0; z < L.z1 - 6; z += cell) {
        if (R.chance(0.08)) { this.props.tree.push({ x: x + cell / 2, z: z + cell / 2, s: R.range(0.8, 1.1), rot: R.next() * 6 }); continue; }
        const x1 = Math.min(L.x1, x + cell - alley * R.next()), z1 = Math.min(L.z1, z + cell - alley * R.next());
        const floors = R.int(2, 4);
        const h = floors * 3.5;
        const top = this.building({ x0: x, z0: z, x1, z1, h, style: 'stone', color: R.pick(PAL.stone), podium: false, roofColor: '#cdbf9f' });
        if (R.chance(0.14)) {
          const r = Math.min(x1 - x, z1 - z) * 0.32;
          const geo = new THREE.SphereGeometry(r, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
          const m = new THREE.Matrix4().makeTranslation((x + x1) / 2, top, (z + z1) / 2);
          this.bk.solid.geometry(geo, m, col(R.chance(0.5) ? '#d9b44a' : '#eae4d8'));
        }
      }
    }
  }

  fillResidential(g) {
    const R = this.R, L = g.lot;
    const plot = 18;
    const house = (cx, cz, faceX, faceZ) => {
      const w = R.range(8, 11), d = R.range(8, 10);
      const rot = Math.abs(faceX) > 0;
      const hw = (rot ? d : w) / 2, hd = (rot ? w : d) / 2;
      const floors = R.chance(0.45) ? 2 : 1;
      const h = floors * 3.2;
      const top = this.building({ x0: cx - hw, z0: cz - hd, x1: cx + hw, z1: cz + hd, h, style: 'house', color: R.pick(PAL.house), podium: false, noParapet: true, roofColor: '#9a9a96' });
      if (R.chance(0.75)) this.pitchedRoof(cx - hw, cz - hd, cx + hw, cz + hd, top, R.range(1.8, 2.8), R.pick(['#b5532f', '#c0643a', '#a8452a', '#8c4a32']));
      else this.solarHeater(cx - 1, top, cz - 1);
      // yard tree
      if (R.chance(0.7)) this.props.tree.push({ x: cx + (rot ? 0 : (R.sign() * (hw + 3))), z: cz + (rot ? (R.sign() * (hd + 3)) : 0), s: R.range(0.8, 1.2), rot: R.next() * 6 });
    };
    // along north & south edges
    for (let x = L.x0 + plot / 2; x <= L.x1 - plot / 2 + 0.1; x += plot) {
      house(x, L.z0 + 9.5, 0, -1);
      house(x, L.z1 - 9.5, 0, 1);
    }
    for (let z = L.z0 + 22; z <= L.z1 - 22 + 0.1; z += plot) {
      house(L.x0 + 9.5, z, -1, 0);
      house(L.x1 - 9.5, z, 1, 0);
    }
    // hedges along lot border with gaps
    const hc = col('#3f7a35');
    const hedge = (x0, z0, x1, z1) => { this.bk.solid.box(x0, CURB, z0, x1, CURB + 0.9, z1, hc, 1); this.collider(x0, z0, x1, z1, CURB + 0.9, 'hedge'); };
    for (let x = L.x0; x < L.x1 - 4; x += plot) {
      hedge(x + 0.5, L.z0, x + plot - 4, L.z0 + 0.6);
      hedge(x + 0.5, L.z1 - 0.6, x + plot - 4, L.z1);
    }
  }

  fillIndustrial(g) {
    const R = this.R, L = g.lot;
    const w = L.x1 - L.x0, d = L.z1 - L.z0;
    // one or two warehouses
    if (w > d * 1.5) {
      const x0 = L.x0 + 4, x1 = L.x1 - 4;
      this.warehouse(x0, L.z0 + 4, x1, L.z0 + d * 0.55);
      this.containerRow(L.x0 + 4, L.z0 + d * 0.55 + 8, L.x1 - 4, false, 2);
    } else {
      this.warehouse(L.x0 + 3, L.z0 + 3, L.x0 + w * 0.6, L.z1 - 18);
      this.containerRow(L.x0 + w * 0.6 + 6, L.z0 + 4, L.z1 - 4, true, 2);
      for (let k = 0; k < 6; k++) this.barrel(R.range(L.x0 + 4, L.x0 + w * 0.6), R.range(L.z1 - 14, L.z1 - 4));
    }
  }

  warehouse(x0, z0, x1, z1) {
    const R = this.R;
    const h = R.range(8, 13);
    const top = this.building({ x0, z0, x1, z1, h, style: 'warehouse', color: R.pick(PAL.warehouse), podium: false, roofColor: '#9aa0a6' });
    // big doors
    const so = this.bk.solid, dc = col('#2d3136');
    const nd = Math.max(1, Math.floor((x1 - x0) / 14));
    for (let k = 0; k < nd; k++) {
      const cx = x0 + ((k + 0.5) * (x1 - x0)) / nd;
      so.box(cx - 2.5, CURB, z1, cx + 2.5, CURB + 4.5, z1 + 0.15, dc, 2);
      so.box(cx - 2.5, CURB, z0 - 0.15, cx + 2.5, CURB + 4.5, z0, dc, 2);
    }
    return top;
  }

  containerRow(a0, b, a1, alongZ, maxStack) {
    const R = this.R;
    const so = this.fac.warehouse;
    // containers 2.5w x 2.6h x 6/12 l
    let a = a0;
    while (a < a1 - 6) {
      const len = R.chance(0.5) ? 12.2 : 6.1;
      if (a + len > a1) break;
      const stack = R.int(1, maxStack);
      for (let s = 0; s < stack; s++) {
        const y0 = CURB + s * 2.6, y1 = y0 + 2.6;
        const c = col(R.pick(PAL.container));
        if (alongZ) so.facadeBox(b, y0, a, b + 2.5, y1, a + len, 4, 4, c, R.next(), 0);
        else so.facadeBox(a, y0, b, a + len, y1, b + 2.5, 4, 4, c, R.next(), 0);
        this.bk.roof.top(alongZ ? b : a, alongZ ? a : b, alongZ ? b + 2.5 : a + len, alongZ ? a + len : b + 2.5, y1, c.clone().multiplyScalar(0.8), 2);
      }
      if (alongZ) this.collider(b, a, b + 2.5, a + len, CURB + stack * 2.6, 'container');
      else this.collider(a, b, a + len, b + 2.5, CURB + stack * 2.6, 'container');
      a += len + (R.chance(0.2) ? 4 : 0.4);
    }
  }

  barrel(x, z) {
    const geo = new THREE.CylinderGeometry(0.35, 0.35, 1.0, 8);
    const m = new THREE.Matrix4().makeTranslation(x, CURB + 0.5, z);
    this.bk.solid.geometry(geo, m, col(this.R.pick(['#2e6db4', '#c0392b', '#2f8f46', '#555555'])));
    this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, CURB + 1.0, 'barrel');
  }

  fillPort(g) {
    const R = this.R, L = g.lot;
    const isDocks = g.i0 === 8;
    if (!isDocks) {
      // container yard with aisles
      for (let z = L.z0 + 6; z < L.z1 - 10; z += 14) {
        this.containerRow(L.x0 + 6, z, (L.x0 + L.x1) / 2 - 8, false, 3);
        this.containerRow((L.x0 + L.x1) / 2 + 8, z, L.x1 - 6, false, 3);
      }
    } else {
      this.warehouse(L.x0 + 6, L.z0 + 6, L.x1 - 40, L.z0 + 40);
      // gantry cranes near the south edge
      for (let k = 0; k < 3; k++) this.crane(L.x0 + 25 + k * 40, L.z1 - 12);
      for (let z = L.z0 + 52; z < L.z1 - 30; z += 12) this.containerRow(L.x0 + 10, z, L.x1 - 10, false, 2);
    }
    // light towers
    for (let k = 0; k < 4; k++) this.props.lamp.push({ x: L.x0 + 10 + k * ((L.x1 - L.x0 - 20) / 3), z: L.z0 + 2, rot: 0, tall: true });
  }

  crane(x, z) {
    const so = this.bk.solid, c = col('#e0a21b'), d = col('#3a3a3a');
    const h = 28, span = 14, wdt = 10;
    for (const [lx, lz] of [[-wdt / 2, -span / 2], [wdt / 2, -span / 2], [-wdt / 2, span / 2], [wdt / 2, span / 2]]) {
      so.box(x + lx - 0.6, CURB, z + lz - 0.6, x + lx + 0.6, CURB + h, z + lz + 0.6, c, 2);
      this.collider(x + lx - 0.6, z + lz - 0.6, x + lx + 0.6, z + lz + 0.6, CURB + h, 'crane');
    }
    so.box(x - wdt / 2 - 0.6, CURB + h, z - span / 2 - 0.6, x + wdt / 2 + 0.6, CURB + h + 2.2, z - span / 2 + 0.6, c, 2);
    so.box(x - wdt / 2 - 0.6, CURB + h, z + span / 2 - 0.6, x + wdt / 2 + 0.6, CURB + h + 2.2, z + span / 2 + 0.6, c, 2);
    // boom out over water
    so.box(x - 1.2, CURB + h + 2.2, z - span / 2 - 4, x + 1.2, CURB + h + 4.2, z + span / 2 + 34, c, 2);
    so.box(x - 1.6, CURB + h + 4.2, z - 3, x + 1.6, CURB + h + 9, z + 2, d, 2);
    so.box(x - 0.2, CURB + h + 9, z - 0.2, x + 0.2, CURB + h + 9.6, z + 0.2, col('#ff2020'), 1, 2.5);
  }

  fillPark(g) {
    const R = this.R, L = g.lot;
    const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    // paths (dirt) cross + ring
    const pw = 3.5;
    this.bk.dirt.top(L.x0, cz - pw, L.x1, cz + pw, CURB + 0.02, col('#ffffff'), 4);
    this.bk.dirt.top(cx - pw, L.z0, cx + pw, cz - pw, CURB + 0.02, col('#ffffff'), 4);
    this.bk.dirt.top(cx - pw, cz + pw, cx + pw, L.z1, CURB + 0.02, col('#ffffff'), 4);
    // pond in NE quadrant
    const px = cx + 30, pz = cz - 30, pr = 16;
    this.pond = { x: px, z: pz, r: pr };
    const ring = new THREE.CylinderGeometry(pr + 1, pr + 1.3, 0.5, 24, 1, true);
    this.bk.solid.geometry(ring, new THREE.Matrix4().makeTranslation(px, CURB + 0.1, pz), col('#b8b2a4'));
    const disc = new THREE.CircleGeometry(pr + 1, 24).rotateX(-Math.PI / 2);
    this.bk.poolWater.geometry(disc, new THREE.Matrix4().makeTranslation(px, CURB + 0.05, pz), col('#9fd0e0'));
    // fountain center
    const fgeo = new THREE.CylinderGeometry(4, 4.5, 0.8, 16);
    this.bk.solid.geometry(fgeo, new THREE.Matrix4().makeTranslation(cx, CURB + 0.4, cz), col('#d8d2c4'));
    this.bk.poolWater.geometry(new THREE.CircleGeometry(3.6, 16).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, CURB + 0.82, cz), col('#ffffff'));
    this.bk.solid.geometry(new THREE.CylinderGeometry(0.5, 0.8, 3, 8), new THREE.Matrix4().makeTranslation(cx, CURB + 1.5, cz), col('#e8e2d4'));
    this.collider(cx - 4.2, cz - 4.2, cx + 4.2, cz + 4.2, CURB + 0.8, 'fountain');
    this.fountain = { x: cx, z: cz };
    // trees scattered avoiding paths and pond
    let placed = 0;
    for (let k = 0; k < 400 && placed < 70; k++) {
      const x = R.range(L.x0 + 3, L.x1 - 3), z = R.range(L.z0 + 3, L.z1 - 3);
      if (Math.abs(x - cx) < pw + 3 || Math.abs(z - cz) < pw + 3) continue;
      if (Math.hypot(x - px, z - pz) < pr + 4) continue;
      if (Math.hypot(x - cx, z - cz) < 10) continue;
      this.props.tree.push({ x, z, s: R.range(0.8, 1.4), rot: R.next() * 6 });
      placed++;
    }
    // benches along paths
    for (let t = -50; t <= 50; t += 16) {
      if (Math.abs(t) < 8) continue;
      this.props.bench.push({ x: cx + t, z: cz - pw - 1.2, rot: Math.PI }, { x: cx + t, z: cz + pw + 1.2, rot: 0 });
      this.props.lamp.push({ x: cx + t + 8, z: cz - pw - 0.8, rot: Math.PI / 2, park: true });
    }
    this.places.park = { x: cx, z: cz };
  }

  fillStrip(g) {
    const R = this.R;
    if (g.d === 'promenade') {
      for (let z = g.z0 + 10; z < g.z1 - 10; z += 18) this.props.palm.push({ x: g.x0 + 1.6, z, s: R.range(0.9, 1.15), rot: R.next() * 6 });
      for (let z = g.z0 + 19; z < g.z1 - 10; z += 36) this.props.bench.push({ x: g.x0 + 1.4, z, rot: -Math.PI / 2 });
      return;
    }
    const L = g.lot;
    if (!L || L.x1 - L.x0 < 2) return;
    if (g.d === 'quayS') {
      for (let x = L.x0 + 20; x < L.x1 - 20; x += 50) this.barrel(x, L.z0 + 4);
      return;
    }
    const along = L.x1 - L.x0 > L.z1 - L.z0;
    const n = Math.floor((along ? L.x1 - L.x0 : L.z1 - L.z0) / 16);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const x = along ? lerp(L.x0, L.x1, t) : (L.x0 + L.x1) / 2 + R.range(-4, 4);
      const z = along ? (L.z0 + L.z1) / 2 + R.range(-4, 4) : lerp(L.z0, L.z1, t);
      this.props.tree.push({ x, z, s: R.range(0.9, 1.3), rot: R.next() * 6 });
      if (k % 3 === 1) this.props.bench.push({ x: along ? x + 5 : x, z: along ? z : z + 5, rot: along ? 0 : Math.PI / 2 });
    }
  }

  // special blocks: midtown fill + a feature building on a side
  fillSpecial(g) {
    const R = this.R, L = g.lot, s = g.special;
    const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    const W = 26, D = 18;
    let bx0, bz0, bx1, bz1, nx = 0, nz = 0;
    if (s.side === 'S') { bx0 = cx - W / 2; bx1 = cx + W / 2; bz1 = L.z1; bz0 = L.z1 - D; nz = 1; }
    if (s.side === 'N') { bx0 = cx - W / 2; bx1 = cx + W / 2; bz0 = L.z0; bz1 = L.z0 + D; nz = -1; }
    if (s.side === 'E') { bz0 = cz - W / 2; bz1 = cz + W / 2; bx1 = L.x1; bx0 = L.x1 - D; nx = 1; }
    if (s.side === 'W') { bz0 = cz - W / 2; bz1 = cz + W / 2; bx0 = L.x0; bx1 = L.x0 + D; nx = -1; }
    const skip = { x0: bx0 - 7, z0: bz0 - 7, x1: bx1 + 7, z1: bz1 + 7 };
    if (g.d === 'D') this.fillDowntownAround(g, skip); else this.fillMidtown(g, L, null, skip);
    const fx = nx ? (nx > 0 ? bx1 : bx0) : (bx0 + bx1) / 2;
    const fz = nz ? (nz > 0 ? bz1 : bz0) : (bz0 + bz1) / 2;
    // marker on sidewalk in front of the building
    const mx = fx + nx * 2.2, mz = fz + nz * 2.2;
    const place = { x: mx, z: mz, nx, nz, door: { x: fx + nx * 0.5, z: fz + nz * 0.5 }, key: s.key, yaw: Math.atan2(nx, nz) };
    // curb-side parking in front (heading follows right-hand traffic on the near half of the road)
    const hx = -nz, hz = nx;
    const curbX = nx ? (nx > 0 ? g.x1 : g.x0) : fx, curbZ = nz ? (nz > 0 ? g.z1 : g.z0) : fz;
    place.street = [];
    for (const k of [-15, -8, 8, 15]) place.street.push({ x: curbX + nx * 1.25 + hx * k, z: curbZ + nz * 1.25 + hz * k, yaw: Math.atan2(hx, hz) });
    this.places[s.key] = place;
    let top;
    switch (s.key) {
      case 'police':
        top = this.building({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h: 3 * 3.5, style: 'office', color: '#c9d8f0', podium: false });
        this.neonSign(fx, CURB + 7.6, fz, nx, nz, 12, 2.6, 20);
        for (const p of place.street) this.policeSpots.push(p);
        break;
      case 'hospital':
        top = this.building({ x0: bx0 - 4, z0: bz0, x1: bx1 + 4, z1: bz1 + 4, h: 5 * 3.5, style: 'office', color: '#f4f6f8', podium: false });
        this.neonSign(fx, CURB + 13, fz, nx, nz, 14, 3, 21);
        // helipad H
        this.bk.solid.box(cx - 5, top + 0.02, (bz0 + bz1) / 2 - 5, cx + 5, top + 0.08, (bz0 + bz1) / 2 + 5, col('#5d6168'), 1);
        break;
      case 'garage':
      case 'spray1':
      case 'spray2': {
        top = this.building({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h: 8, style: 'warehouse', color: s.key === 'garage' ? '#d6c7a1' : '#c4c9d6', podium: false });
        // dark door opening
        const so = this.bk.solid;
        if (nz) so.box((bx0 + bx1) / 2 - 4, CURB, fz - nz * 0.05 - 0.08, (bx0 + bx1) / 2 + 4, CURB + 5, fz + nz * 0.12, col('#121416'), 1);
        else so.box(fx - 0.08 + nx * 0.05, CURB, (bz0 + bz1) / 2 - 4, fx + nx * 0.12, CURB + 5, (bz0 + bz1) / 2 + 4, col('#121416'), 1);
        this.neonSign(fx, CURB + 5.6, fz, nx, nz, 10, 2.2, s.key === 'garage' ? 22 : 23);
        break;
      }
      case 'gunshop':
        top = this.building({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h: 5 + 3 * 3.2, style: 'apartment', color: '#e8e2d8', podium: true });
        this.neonSign(fx, CURB + 5.2, fz, nx, nz, 9, 2, 24);
        break;
      case 'shoshana': {
        const h = 5 + 34 * 3.5;
        top = this.building({ x0: bx0 - 2, z0: bz0 - 6, x1: bx1 + 2, z1: bz1, h, style: 'glass', color: '#d8c38f', podium: true, inset: 1.5 });
        this.neonSign(fx, CURB + 5.3, fz, nx, nz, 12, 2.4, 25);
        break;
      }
      case 'safehouse':
        top = this.building({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h: 5 + 6 * 3.2, style: 'apartment', color: '#f6e7d0', podium: true });
        this.neonSign(fx, CURB + 5.2, fz, nx, nz, 6, 1.5, 26);
        break;
    }
  }

  fillDowntownAround(g, skip) {
    // keep simple: one tower on the opposite side of the special
    const R = this.R, L = g.lot;
    const parts = [
      { x0: L.x0 + 2, z0: L.z0 + 2, x1: L.x1 - 2, z1: skip.z0 - 4 },
    ];
    for (const p of parts) {
      if (p.z1 - p.z0 < 10) continue;
      const floors = R.int(14, 30);
      this.building({ x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, h: 5 + floors * 3.5, style: 'glass', color: R.pick(PAL.glass), podium: true, inset: 1.5 });
    }
  }

  // ------------------------------------------------------------------ beach
  beachHeight(x, z) {
    let h;
    if (x > -455) h = 0.1;
    else if (x > -495) h = lerp(0.1, -1.9, (-455 - x) / 40);
    else h = lerp(-1.9, -4, clamp((-495 - x) / 20, 0, 1));
    const az = Math.abs(z);
    if (az > 430) h = Math.min(h, 0.1 - ((az - 430) / 40) * 2.2);
    return h;
  }

  buildBeach() {
    const R = this.R;
    const x0 = -520, x1 = WORLD.LAND_MIN_X, z0 = -480, z1 = 480;
    const nxs = 30, nzs = 96;
    const b = this.bk.sand;
    const white = col('#ffffff');
    const H = (x, z) => this.beachHeight(x, z);
    for (let iz = 0; iz < nzs; iz++) for (let ix = 0; ix < nxs; ix++) {
      const ax = lerp(x0, x1, ix / nxs), bx = lerp(x0, x1, (ix + 1) / nxs);
      const az = lerp(z0, z1, iz / nzs), bz = lerp(z0, z1, (iz + 1) / nzs);
      const p0 = [ax, H(ax, bz), bz], p1 = [bx, H(bx, bz), bz], p2 = [bx, H(bx, az), az], p3 = [ax, H(ax, az), az];
      // approximate normal
      const nx = -(p1[1] - p0[1]) / (bx - ax) * 0.5;
      const l = Math.hypot(nx, 1);
      b.quad(p0, p1, p2, p3, nx / l, 1 / l, 0, [ax / 6, bz / 6, bx / 6, bz / 6, bx / 6, az / 6, ax / 6, az / 6], white);
    }
    // beach props (the south end of the beach is the airbase runway)
    for (let z = -400; z < 400; z += 7) {
      if (z > AIRBASE.z0 - 12) continue;
      if (R.chance(0.55)) this.props.umbrella.push({ x: R.range(-450, -428), z: z + R.range(-2, 2), rot: R.next() * 6, c: R.int(0, 5) });
    }
    for (let z = -360; z <= 360; z += 120) if (z < AIRBASE.z0 - 12) this.props.lifeguard.push({ x: -452, z, rot: -Math.PI / 2 });
    for (let z = -420; z < 420; z += 26) this.props.palm.push({ x: -421 + R.range(-1.5, 1.5), z: z + R.range(-3, 3), s: R.range(0.9, 1.2), rot: R.next() * 6 });
    this.places.beach = { x: -440, z: 0 };
    this.buildAirbase();
  }

  // air force strip on the south beach: runway, markings, edge lights, two parked jets
  buildAirbase() {
    const A = AIRBASE, y = 0.16;
    const white = col('#e8e8e2'), lamp = col('#ffd27a');
    this.bk.asphalt.top(A.x0, A.z0, A.x1, A.z1, y, col('#d4d4d4'), 8);
    const L = this.bk.solid, ly = y + 0.015; // painted markings (plain paint, no road-line texture)
    L.top(A.x0 + 0.6, A.z0 + 1, A.x0 + 1.0, A.z1 - 1, ly, white, 1);
    L.top(A.x1 - 1.0, A.z0 + 1, A.x1 - 0.6, A.z1 - 1, ly, white, 1);
    for (let z = A.z0 + 22; z < A.z1 - 30; z += 16) L.top(A.cx - 0.35, z, A.cx + 0.35, z + 8, ly, white, 1);
    for (let i = 0; i < 7; i++) {
      const x = A.x0 + 2.4 + i * 3.6;
      L.top(x, A.z1 - 14, x + 1.8, A.z1 - 3, ly, white, 1);
      L.top(x, A.z0 + 3, x + 1.8, A.z0 + 14, ly, white, 1);
    }
    // parking stands: yellow boxes
    const yel = col('#ffd23f');
    for (const s of A.stands) {
      L.top(s.x - 6, s.z - 0.25, s.x + 6, s.z + 0.25, ly, yel, 1);
      L.top(s.x - 0.25, s.z - 9, s.x + 0.25, s.z + 3, ly, yel, 1);
    }
    for (let z = A.z0 + 4; z <= A.z1 - 4; z += 18) for (const x of [A.x0 + 0.2, A.x1 - 0.2]) this.bk.solid.box(x - 0.18, y, z - 0.18, x + 0.18, y + 0.35, z + 0.18, lamp, 2, 1);
    this.places.airbase = { x: A.cx, z: (A.z0 + A.z1) / 2 + 60, nx: 0, nz: -1, stands: A.stands.map((s) => ({ ...s })) };
  }

  // ------------------------------------------------------------------ props along sidewalks
  placeStreetProps() {
    const R = this.R;
    for (const g of this.groups) {
      if (g.kind === 'strip' && g.d === 'promenade') {
        for (let z = g.z0 + 6; z < g.z1 - 6; z += 24) this.props.lamp.push({ x: g.x1 - 0.7, z, rot: Math.PI / 2 });
        continue;
      }
      const sides = g.roadSides;
      const tree = g.d === 'B' || g.d === 'N' ? 'palm' : 'tree';
      const runs = [];
      if (sides.includes('N')) runs.push({ ax: g.x0, az: g.z0, bx: g.x1, bz: g.z0, nx: 0, nz: -1 });
      if (sides.includes('S')) runs.push({ ax: g.x0, az: g.z1, bx: g.x1, bz: g.z1, nx: 0, nz: 1 });
      if (sides.includes('W')) runs.push({ ax: g.x0, az: g.z0, bx: g.x0, bz: g.z1, nx: -1, nz: 0 });
      if (sides.includes('E')) runs.push({ ax: g.x1, az: g.z0, bx: g.x1, bz: g.z1, nx: 1, nz: 0 });
      for (const r of runs) {
        const len = Math.hypot(r.bx - r.ax, r.bz - r.az);
        const dx = (r.bx - r.ax) / len, dz = (r.bz - r.az) / len;
        const rot = Math.atan2(r.nx, r.nz);
        for (let s = 10; s < len - 8; s += 22) {
          const x = r.ax + dx * s - r.nx * 0.7, z = r.az + dz * s - r.nz * 0.7;
          if (this.nearPlace(x, z, 6)) continue;
          this.props.lamp.push({ x, z, rot });
          if (R.chance(0.3)) this.props.bin.push({ x: x + dx * 1.2, z: z + dz * 1.2, rot });
        }
        if (g.d !== 'O' && g.d !== 'I' && g.d !== 'PORT') {
          for (let s = 21; s < len - 12; s += 22) {
            if (R.chance(g.d === 'D' ? 0.4 : 0.75)) {
              const x = r.ax + dx * s - r.nx * 1.3, z = r.az + dz * s - r.nz * 1.3;
              if (this.nearPlace(x, z, 6)) continue;
              this.props[tree].push({ x, z, s: R.range(0.85, 1.15), rot: R.next() * 6, street: true });
            }
          }
        }
        // benches / bus stop / hydrant
        if (R.chance(0.35)) {
          const s = R.range(15, len - 15);
          const x = r.ax + dx * s - r.nx * 3.2, z = r.az + dz * s - r.nz * 3.2;
          if (!this.nearPlace(x, z, 6)) this.props.bench.push({ x, z, rot });
        }
        if (R.chance(0.15) && (g.d === 'M' || g.d === 'D')) {
          const s = R.range(20, len - 20);
          const x = r.ax + dx * s - r.nx * 2.2, z = r.az + dz * s - r.nz * 2.2;
          if (!this.nearPlace(x, z, 8)) this.props.busStop.push({ x, z, rot });
        }
        if (R.chance(0.5)) {
          const s = R.chance(0.5) ? 5 : len - 5;
          this.props.hydrant.push({ x: r.ax + dx * s - r.nx * 0.6, z: r.az + dz * s - r.nz * 0.6, rot });
        }
      }
    }
    // traffic lights
    for (const n of this.nodes) {
      if (!n.light) continue;
      const dirs = [
        { dx: 1, dz: 0, from: 'W' }, { dx: -1, dz: 0, from: 'E' }, { dx: 0, dz: 1, from: 'N' }, { dx: 0, dz: -1, from: 'S' },
      ];
      for (const d of dirs) {
        if (n.nb[d.from] < 0) continue;
        const rx = -d.dz, rz = d.dx;
        const x = n.x + d.dx * 8.3 + rx * 8.3, z = n.z + d.dz * 8.3 + rz * 8.3;
        this.props.trafficLight.push({ x, z, rot: Math.atan2(-d.dx, -d.dz), node: n.id, axis: d.dx !== 0 ? 'EW' : 'NS' });
      }
    }
  }

  nearPlace(x, z, r) {
    for (const k in this.places) { const p = this.places[k]; if (p && p.x !== undefined && Math.hypot(p.x - x, p.z - z) < r) return true; }
    return false;
  }

  placeRamps() {
    // stunt ramps: {x,z,yaw,len,w,h}
    const yard = this.groups.find((g) => g.d === 'PORT' && g.i0 === 6);
    const park = this.groups.find((g) => g.d === 'P');
    const add = (x, z, yaw, len = 12, w = 6, h = 2.6) => {
      const r = { x, z, yaw, len, w, h, fx: Math.sin(yaw), fz: Math.cos(yaw) };
      this.ramps.push(r);
      // geometry: wedge
      const rx = -r.fz, rz = r.fx;
      const P = (u, v, y) => [x + r.fx * u + rx * v, CURB * 0 + y + this.baseHeightNoRamp(x, z), z + r.fz * u + rz * v];
      const so = this.bk.solid;
      const top = col('#9b9b95'), side = col('#f2c230');
      const hw = w / 2;
      // top surface
      const a = P(0, -hw, 0), b = P(0, hw, 0), c = P(len, hw, h), d = P(len, -hw, h);
      const ny = len / Math.hypot(len, h), nf = -h / Math.hypot(len, h);
      const quadCCW = (p0, p1, p2, p3, nx, nyy, nz, color) => {
        const cr = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
        if (nyy > 0.5 ? cr > 0 : true) so.quad(p0, p1, p2, p3, nx, nyy, nz, [0, 0, 1, 0, 1, 1, 0, 1], color);
        else so.quad(p3, p2, p1, p0, nx, nyy, nz, [0, 0, 1, 0, 1, 1, 0, 1], color);
      };
      quadCCW(a, b, c, d, r.fx * nf, ny, r.fz * nf, top);
      // back face
      const e = P(len, -hw, 0), f = P(len, hw, 0);
      so.tri(d, c, f, side); so.tri(d, f, e, side);
      // sides
      so.tri(a, d, e, side); so.tri(b, f, c, side);
      so.tri(a, e, d, side); so.tri(b, c, f, side);
    };
    if (yard) add((yard.lot.x0 + yard.lot.x1) / 2, yard.lot.z0 + 2, 0, 12, 6, 2.4);
    void park;
    add(-440, -300, Math.PI, 14, 7, 2.8);
    add(-440, 300, 0, 14, 7, 2.8);
    add(300, -418, -Math.PI / 2, 12, 6, 2.2);
  }

  placeTokens() {
    // hidden collectibles in interesting spots
    const R = this.R;
    const spots = [];
    for (const g of this.groups) {
      if (g.kind !== 'block' || !g.lot) continue;
      if (g.d === 'M' || g.d === 'D' || g.d === 'O') {
        // courtyard / alley
        spots.push({ x: (g.lot.x0 + g.lot.x1) / 2, z: (g.lot.z0 + g.lot.z1) / 2 + 2 });
      }
    }
    for (const r of this.ramps) spots.push({ x: r.x + r.fx * (r.len + 22), z: r.z + r.fz * (r.len + 22), y: 3 });
    spots.push({ x: -480, z: 0 }, { x: 420, z: -420 }, { x: 420, z: 420 });
    const chosen = [];
    const pool = spots.slice();
    while (chosen.length < 12 && pool.length) {
      const i = R.int(0, pool.length - 1);
      const s = pool.splice(i, 1)[0];
      if (chosen.every((c) => Math.hypot(c.x - s.x, c.z - s.z) > 120)) chosen.push(s);
    }
    this.tokens = chosen.map((s, i) => ({ id: i, x: s.x, z: s.z, y: (s.y || 0) }));
  }

  // ------------------------------------------------------------------ finalize meshes
  finalize(scene) {
    const T = this.T;
    const group = new THREE.Group();
    group.name = 'city';
    const add = (bucket, mat, opts = {}) => {
      if (bucket.empty) return null;
      const m = new THREE.Mesh(bucket.build(), mat);
      m.receiveShadow = opts.receive !== false;
      m.castShadow = !!opts.cast;
      m.matrixAutoUpdate = false; m.updateMatrix();
      if (opts.order !== undefined) m.renderOrder = opts.order;
      group.add(m);
      return m;
    };
    // ground materials are kept so rain can make them wet (atmos.js)
    this.wetMats = [];
    const lam = (map, extra = {}, wet = 0) => { const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra }); if (wet) { m.userData.wet = wet; this.wetMats.push(m); } return m; };
    const overlay = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    add(this.bk.asphalt, lam(T.asphalt, {}, 1));
    add(this.bk.seawall, lam(T.seawall));
    add(this.bk.lines, lam(T.roadLines, overlay, 0.8), { order: 1 });
    add(this.bk.zebra, lam(T.crosswalk, overlay, 0.8), { order: 1 });
    add(this.bk.sidewalk, lam(T.sidewalk, {}, 0.7));
    add(this.bk.curb, lam(T.curb, {}, 0.5));
    add(this.bk.grass, lam(T.grass));
    add(this.bk.plaza, lam(T.plaza, {}, 0.7));
    add(this.bk.cobble, lam(T.cobble, {}, 0.8));
    add(this.bk.sand, lam(T.sand));
    add(this.bk.concrete, lam(T.concrete, {}, 0.6));
    add(this.bk.dirt, lam(T.dirt, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    add(this.bk.roof, lam(T.roof), { cast: true });
    add(this.bk.tileRoof, lam(T.roof), { cast: true });
    this.solidMat = glowMaterial({}, true);
    add(this.bk.solid, this.solidMat, { cast: true });
    add(this.bk.billboardFrames, this.solidMat, { cast: true });
    this.poolMat = new THREE.MeshPhongMaterial({ color: 0x3fb7d6, specular: 0xffffff, shininess: 90, normalMap: T.waterNormal, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    add(this.bk.poolWater, this.poolMat);
    this.facadeMats = {};
    for (const k of Object.keys(STYLES)) {
      const f = T.facades[k];
      const m = new THREE.MeshLambertMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
      this.facadeMats[k] = m;
      add(this.fac[k], m, { cast: true });
    }
    // signs atlas
    this.signTex = this.makeSignAtlas();
    this.signMat = new THREE.MeshBasicMaterial({ map: this.signTex, side: THREE.DoubleSide, toneMapped: false });
    add(this.bk.signs, this.signMat, { receive: false });
    this.adMats = [];
    this.adBk.forEach((b, i) => {
      const m = new THREE.MeshLambertMaterial({ map: T.ads[i], emissiveMap: T.ads[i], emissive: 0xffffff, emissiveIntensity: 0.1, side: THREE.DoubleSide });
      this.adMats.push(m);
      add(b, m);
    });
    scene.add(group);
    this.mesh = group;
  }

  makeSignAtlas() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1024, 1024);
    const draw = (slot, text, color, bg = '#0d0d14') => {
      const x = (slot % 4) * 256, y = Math.floor(slot / 4) * 128;
      ctx.save();
      ctx.fillStyle = bg; ctx.fillRect(x + 2, y + 2, 252, 124);
      ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.shadowColor = color; ctx.shadowBlur = 10;
      ctx.strokeRect(x + 8, y + 8, 240, 112);
      ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let size = 58;
      ctx.font = `900 ${size}px Rubik, Arial`;
      while (ctx.measureText(text).width > 220 && size > 20) { size -= 2; ctx.font = `900 ${size}px Rubik, Arial`; }
      ctx.shadowBlur = 16; ctx.fillStyle = '#ffffff';
      ctx.fillText(text, x + 128, y + 68);
      ctx.shadowBlur = 0; ctx.globalAlpha = 0.55; ctx.fillStyle = color; ctx.fillText(text, x + 128, y + 68);
      ctx.restore();
    };
    SHOP_NAMES.forEach((t, i) => draw(i, t, NEON_COLORS[i % NEON_COLORS.length]));
    draw(20, 'משטרה', '#2f7bff', '#0a1a3a');
    draw(21, 'בית חולים', '#ff4d4d', '#ffffff');
    draw(22, 'המוסך של מוטי', '#ff9800');
    draw(23, 'צבע מהיר', '#ff2e88');
    draw(24, 'התותחן · נשק', '#ff3b3b');
    draw(25, 'שושנה השקעות', '#ffd23f');
    draw(26, 'הבית', '#25e0ff');
    draw(27, 'דלק ניאון', '#3cff8f', '#06140c');
    draw(28, 'קפה המפרץ', '#ffb347', '#1a0f06');
    draw(29, 'מאפה ובר', '#ff6fb5', '#1a0614');
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  buildWater(scene) {
    const T = this.T;
    T.waterNormal.repeat.set(300, 300);
    const mat = new THREE.MeshPhongMaterial({ color: 0x1b5e78, specular: 0xbfd8e6, shininess: 70, normalMap: T.waterNormal, normalScale: new THREE.Vector2(0.55, 0.55) });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = WORLD.WATER_Y;
    m.receiveShadow = false;
    scene.add(m);
    this.water = m;
    this.waterMat = mat;
  }

  update(dt) {
    if (this.water) {
      const t = G.time;
      this.T.waterNormal.offset.set(t * 0.004, t * 0.0025);
      // keep water centered around camera for precision
      if (G.camera) { this.water.position.x = Math.round(G.camera.position.x / 20) * 20; this.water.position.z = Math.round(G.camera.position.z / 20) * 20; }
    }
  }

  setNight(n) {
    for (const k in this.facadeMats) {
      const base = k === 'storefront' ? 0.62 : k === 'glass' || k === 'office' ? 0.85 : 0.9;
      this.facadeMats[k].emissiveIntensity = n * base + (k === 'storefront' ? 0.04 : 0);
    }
    const s = 0.9 + n * 0.9;
    if (this.signMat) this.signMat.color.setScalar(s);
    for (const m of this.adMats) m.emissiveIntensity = 0.1 + n * 0.8;
  }

  // ------------------------------------------------------------------ queries
  baseHeightNoRamp(x, z) {
    if (x < WORLD.LAND_MIN_X) return this.beachHeight(x, z);
    if (x > WORLD.LAND_MAX_X || z < WORLD.LAND_MIN_Z || z > WORLD.LAND_MAX_Z) return -4;
    return this.slabAt(x, z) ? CURB : 0;
  }

  groundHeight(x, z) {
    let h = this.baseHeightNoRamp(x, z);
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      const px = x - r.x, pz = z - r.z;
      const u = px * r.fx + pz * r.fz;
      if (u < 0 || u > r.len) continue;
      const v = -px * r.fz + pz * r.fx;
      if (Math.abs(v) > r.w / 2) continue;
      h = Math.max(h, this.baseHeightNoRamp(r.x, r.z) + (r.h * u) / r.len);
    }
    return h;
  }

  isWater(x, z) { return this.baseHeightNoRamp(x, z) < WORLD.WATER_Y - 0.3; }

  districtAt(x, z) {
    if (x < WORLD.LAND_MIN_X) return this.baseHeightNoRamp(x, z) < WORLD.WATER_Y ? 'sea' : 'beach';
    if (x > WORLD.LAND_MAX_X || z < WORLD.LAND_MIN_Z || z > WORLD.LAND_MAX_Z) return 'sea';
    const bi = clamp(Math.floor((x + HALF) / PITCH), 0, NX - 1), bj = clamp(Math.floor((z + HALF) / PITCH), 0, NZ - 1);
    if (Math.abs(x) > HALF + HRW || Math.abs(z) > HALF + HRW) {
      const s = this.slabAt(x, z); if (s) return s.d;
    }
    return this.groupAt[bj][bi].d;
  }
  districtName(x, z) { return DISTRICT_NAMES[this.districtAt(x, z)] || 'מפרץ ניאון'; }

  nearestNode(x, z) {
    let best = null, bd = Infinity;
    for (const n of this.liveNodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  }

  // Is point on road surface (not slab, on land)
  onRoad(x, z) {
    if (x < WORLD.LAND_MIN_X || x > WORLD.LAND_MAX_X || z < WORLD.LAND_MIN_Z || z > WORLD.LAND_MAX_Z) return false;
    return !this.slabAt(x, z);
  }

  // A* over road graph: returns list of node ids
  findPath(fromId, toId) {
    if (fromId === toId) return [fromId];
    const open = new Map(); const came = new Map(); const gS = new Map();
    const N = this.nodes;
    const h = (id) => Math.abs(N[id].x - N[toId].x) + Math.abs(N[id].z - N[toId].z);
    open.set(fromId, h(fromId)); gS.set(fromId, 0);
    let guard = 0;
    while (open.size && guard++ < 2000) {
      let cur = -1, cf = Infinity;
      for (const [id, f] of open) if (f < cf) { cf = f; cur = id; }
      if (cur === toId) {
        const path = [cur]; while (came.has(cur)) { cur = came.get(cur); path.push(cur); }
        return path.reverse();
      }
      open.delete(cur);
      const n = N[cur];
      for (const k of ['N', 'S', 'E', 'W']) {
        const nb = n.nb[k]; if (nb < 0) continue;
        const g = gS.get(cur) + PITCH;
        if (g < (gS.get(nb) ?? Infinity)) { came.set(nb, cur); gS.set(nb, g); open.set(nb, g + h(nb)); }
      }
    }
    return null;
  }

  ringPoint(g, s, out) {
    const r = g.ring;
    s = ((s % r.len) + r.len) % r.len;
    if (s < r.w) { out.x = r.x0 + s; out.z = r.z0; out.side = 0; }
    else if (s < r.w + r.h) { out.x = r.x1; out.z = r.z0 + (s - r.w); out.side = 1; }
    else if (s < 2 * r.w + r.h) { out.x = r.x1 - (s - r.w - r.h); out.z = r.z1; out.side = 2; }
    else { out.x = r.x0; out.z = r.z1 - (s - 2 * r.w - r.h); out.side = 3; }
    return out;
  }
  ringProject(g, x, z) {
    // returns s of nearest ring point
    const r = g.ring;
    const cands = [
      { s: clamp(x - r.x0, 0, r.w), d: Math.abs(z - r.z0) + Math.max(0, r.x0 - x, x - r.x1) },
      { s: r.w + clamp(z - r.z0, 0, r.h), d: Math.abs(x - r.x1) + Math.max(0, r.z0 - z, z - r.z1) },
      { s: r.w + r.h + clamp(r.x1 - x, 0, r.w), d: Math.abs(z - r.z1) + Math.max(0, r.x0 - x, x - r.x1) },
      { s: 2 * r.w + r.h + clamp(r.z1 - z, 0, r.h), d: Math.abs(x - r.x0) + Math.max(0, r.z0 - z, z - r.z1) },
    ];
    let best = cands[0];
    for (const c of cands) if (c.d < best.d) best = c;
    return best.s;
  }

  // ------------------------------------------------------------------ minimap image
  buildMinimap() {
    const S = 1024, scale = 1; // 1px = 1m, origin at center
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const X = (x) => (x + S / 2) * scale, Z = (z) => (z + S / 2) * scale;
    // (sea left transparent: the outer-world map underneath shows depth)
    // beach
    ctx.fillStyle = '#c9b27c';
    ctx.fillRect(X(-466), Z(-440), X(WORLD.LAND_MIN_X) - X(-466), Z(440) - Z(-440));
    // land/roads
    ctx.fillStyle = '#8c96a3';
    ctx.fillRect(X(WORLD.LAND_MIN_X), Z(WORLD.LAND_MIN_Z), WORLD.LAND_MAX_X - WORLD.LAND_MIN_X, WORLD.LAND_MAX_Z - WORLD.LAND_MIN_Z);
    const fills = { P: '#3f7a3a', R: '#4a6b46', B: '#596273', N: '#4d5561', M: '#4a515c', D: '#434955', O: '#6b6250', I: '#4f5257', PORT: '#4f5257', promenade: '#7d8590', quayN: '#46744a', quayE: '#46744a', quayS: '#555a60' };
    for (const g of this.groups) {
      ctx.fillStyle = '#6f7782';
      ctx.fillRect(X(g.x0), Z(g.z0), g.x1 - g.x0, g.z1 - g.z0);
      if (g.lot && g.lot.x1 > g.lot.x0) {
        ctx.fillStyle = fills[g.d] || '#4a515c';
        ctx.fillRect(X(g.lot.x0), Z(g.lot.z0), g.lot.x1 - g.lot.x0, g.lot.z1 - g.lot.z0);
      }
    }
    // buildings
    ctx.fillStyle = 'rgba(28,32,38,0.85)';
    for (const b of this.grid.items) {
      if (b.kind === 'hedge') continue;
      ctx.fillRect(X(b.minX), Z(b.minZ), b.maxX - b.minX, b.maxZ - b.minZ);
    }
    if (this.pond) { ctx.fillStyle = '#2a6b8e'; ctx.beginPath(); ctx.arc(X(this.pond.x), Z(this.pond.z), this.pond.r, 0, 7); ctx.fill(); }
    // airbase runway
    ctx.fillStyle = '#5c636b'; ctx.fillRect(X(AIRBASE.x0), Z(AIRBASE.z0), AIRBASE.x1 - AIRBASE.x0, AIRBASE.z1 - AIRBASE.z0);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.moveTo(X(AIRBASE.cx), Z(AIRBASE.z0 + 6)); ctx.lineTo(X(AIRBASE.cx), Z(AIRBASE.z1 - 6)); ctx.stroke(); ctx.setLineDash([]);
    // road center lines
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    for (const e of this.edges) { const A = this.nodes[e.a], B = this.nodes[e.b]; ctx.beginPath(); ctx.moveTo(X(A.x), Z(A.z)); ctx.lineTo(X(B.x), Z(B.z)); ctx.stroke(); }
    this.mapCanvas = c;
    this.mapScale = scale;
    this.mapSize = S;
  }
}
