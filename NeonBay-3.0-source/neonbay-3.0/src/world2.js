// The world beyond the city: a real sea floor with depth, three islands (the mansion island with its causeway,
// the volcano with the secret base, treasure island), an underwater cave and shipwreck, the underwater look,
// and the large-scale map canvas used by the minimap and the big map.
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { clamp, lerp } from './utils.js';
import { Bucket, col, glowMaterial } from './geom.js';
import { Marker } from './missions.js';
import { spawnVehicle, removeVehicle } from './vehicles.js';
import { inView } from './traffic.js';

const W = WORLD.WATER_Y;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const ISL = {
  mansion: { x: -800, z: -150, r: 140, top: 0.6, name: 'אי האחוזה' },
  volcano: { x: 840, z: 760, r: 190, crater: 72, rim: 104, peak: 66, floor: 1.2, gapW: 10, name: 'הר הגעש · הבסיס הסודי' },
  treasure: { x: 140, z: -880, r: 62, top: 1.0, name: 'אי המטמון' },
};
ISL.volcano.ga = Math.atan2(-ISL.volcano.z, -ISL.volcano.x); // the canyon faces the city
export const CAUSEWAY = { x0: -672, x1: -440, z: -150, hw: 8, y: 0.6 };
const PIER = { x0: -992, x1: -930, z0: -154, z1: -146, y: 1.0 };
export const MAP_HALF = 1300; // world map covers ±1300 m at 0.5 px/m

// ------------------------------------------------------------------ height field
function rectDist(x, z, x0, z0, x1, z1) { const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1); return Math.hypot(dx, dz); }

export function seaFloor(x, z) {
  const d = rectDist(x, z, -515, -430, 430, 430);
  let h = -4 - 48 * (1 - Math.exp(-d / 160));
  h += (Math.sin(x * 0.031) * Math.cos(z * 0.027) * 1.6 + Math.sin((x - z) * 0.013) * 1.2) * Math.min(1, d / 60);
  return h;
}

function flatIsland(I, x, z) {
  const r = Math.hypot(x - I.x, z - I.z);
  if (r > I.r + 130) return -1e9;
  if (r < I.r - 18) return I.top + (r > I.r * 0.55 ? Math.sin(x * 0.09) * Math.cos(z * 0.08) * 0.25 * sstep(I.r * 0.55, I.r - 18, r) : 0);
  if (r < I.r + 8) return lerp(I.top, -1.6, sstep(I.r - 18, I.r + 8, r));
  return lerp(-1.6, -32, sstep(I.r + 8, I.r + 115, r));
}

function volcanoH(x, z) {
  const V = ISL.volcano, dx = x - V.x, dz = z - V.z, r = Math.hypot(dx, dz);
  if (r > V.r + 140) return -1e9;
  let h;
  const a = Math.atan2(dz, dx);
  const rough = Math.sin(a * 7) * 3 + Math.sin(a * 13 + 1) * 1.6 + Math.sin(a * 23 + 2) * 0.8;
  if (r < V.crater) h = V.floor;
  else if (r < V.rim) h = lerp(V.floor, V.peak + rough, sstep(V.crater, V.rim, r));
  else if (r < V.r - 14) { const k = (r - V.rim) / (V.r - 14 - V.rim); h = lerp(V.peak + rough, 2.2, Math.pow(k, 0.62)); }
  else if (r < V.r + 10) h = lerp(2.2, -1.6, sstep(V.r - 14, V.r + 10, r));
  else h = lerp(-1.6, -34, sstep(V.r + 10, V.r + 125, r));
  // the canyon through the wall: a road from the beach into the crater
  const c = Math.cos(V.ga), s = Math.sin(V.ga);
  const along = dx * c + dz * s, across = Math.abs(-dx * s + dz * c);
  if (along > 0 && r < V.r - 4 && across < V.gapW + 5) {
    const floor = lerp(V.floor, 2.2, clamp((r - V.crater) / (V.r - 14 - V.crater), 0, 1));
    const k = clamp((across - V.gapW) / 5, 0, 1);
    h = Math.min(h, lerp(floor, Math.max(h, floor), k * k));
  }
  return h;
}

function causewayH(x, z) {
  const C = CAUSEWAY;
  if (x < C.x0 - 30 || x > C.x1) return -1e9;
  const a = Math.abs(z - C.z);
  if (a > C.hw + 14) return -1e9;
  let top = C.y;
  if (x > -462) top = lerp(C.y, 0.1, clamp((x + 462) / 18, 0, 1)); // meets the sand
  if (a <= C.hw) return top;
  return lerp(top, -6, (a - C.hw) / 14);
}

// everything outside the city's land rectangle
export function outerHeight(x, z) {
  let h = seaFloor(x, z);
  h = Math.max(h, flatIsland(ISL.mansion, x, z), volcanoH(x, z), flatIsland(ISL.treasure, x, z), causewayH(x, z));
  if (x > PIER.x0 && x < PIER.x1 && z > PIER.z0 && z < PIER.z1) h = Math.max(h, PIER.y);
  return h;
}

// ------------------------------------------------------------------ materials & helpers
function noiseTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d'), img = ctx.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const v = 200 + Math.random() * 55;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function terrain(cx, cz, half, step, H, paint) {
  const n = Math.ceil((2 * half) / step), n1 = n + 1;
  const pos = new Float32Array(n1 * n1 * 3), uv = new Float32Array(n1 * n1 * 2);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = cx - half + i * step, z = cz - half + j * step, k = j * n1 + i;
    pos[k * 3] = x; pos[k * 3 + 1] = H(x, z); pos[k * 3 + 2] = z;
    uv[k * 2] = x / 9; uv[k * 2 + 1] = z / 9;
  }
  const idx = [], under = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * n1 + i, b = a + 1, c = a + n1, d = c + 1;
    if (pos[a * 3 + 1] < -60 && pos[d * 3 + 1] < -60) continue;
    // quads entirely below the surface are only drawn when the camera dives
    const top = Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) > W - 0.6;
    (top ? idx : under).push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const all = idx.concat(under);
  geo.setIndex(all.length > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1));
  geo.computeVertexNormals();
  geo.userData.split = idx.length; geo.userData.total = all.length;
  const nrm = geo.attributes.normal, colr = new Float32Array(n1 * n1 * 3);
  for (let k = 0; k < n1 * n1; k++) {
    paint(pos[k * 3], pos[k * 3 + 2], pos[k * 3 + 1], 1 - nrm.getY(k), _c1);
    colr[k * 3] = _c1.r; colr[k * 3 + 1] = _c1.g; colr[k * 3 + 2] = _c1.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  geo.computeBoundingSphere();
  return geo;
}

const SAND = col('#dcc48e'), WETSAND = col('#a8915f'), GRASS = col('#4f8a3a'), GRASS2 = col('#6c9a3f'), ROCK = col('#6d655c'), BASALT = col('#3b3634'), DEEP = col('#1d3a46'), ASH = col('#4b4541');
function paintIsland(x, z, y, slope, out) {
  if (y < W - 0.2) { out.copy(WETSAND).lerp(DEEP, clamp((W - y) / 40, 0, 0.85)); return; }
  let I = ISL.mansion; if (Math.hypot(x - ISL.treasure.x, z - ISL.treasure.z) < Math.hypot(x - I.x, z - I.z)) I = ISL.treasure;
  const r = Math.hypot(x - I.x, z - I.z);
  if ((r > I.r - 24 || y < 0.15) && slope < 0.5) { out.copy(SAND); return; }
  if (slope > 0.42) { out.copy(ROCK).multiplyScalar(0.9 + Math.sin(x * 0.7 + z * 0.3) * 0.08); return; }
  out.copy(GRASS).lerp(GRASS2, 0.5 + Math.sin(x * 0.11) * Math.cos(z * 0.13) * 0.5);
}
function paintVolcano(x, z, y, slope, out) {
  const V = ISL.volcano, r = Math.hypot(x - V.x, z - V.z);
  if (y < W - 0.2) { out.copy(WETSAND).lerp(DEEP, clamp((W - y) / 40, 0, 0.85)); return; }
  if (y < 2.6 && r > V.rim) { out.copy(SAND).multiplyScalar(0.92); return; }
  if (r < V.crater + 2) { out.copy(ASH); return; }
  if (slope > 0.38) { out.copy(BASALT).lerp(ROCK, clamp(y / 90, 0, 0.6)); return; }
  out.copy(GRASS).multiplyScalar(0.8).lerp(ROCK, clamp((y - 20) / 30, 0, 1));
}

// ------------------------------------------------------------------ the world
export class World2 {
  constructor() {
    this.markers = [];
    this.inZone = {};
    this.under = false;
    this.fleets = [];
  }

  // hook into the city before props and colliders are used
  patchCity(city) {
    const orig = city.baseHeightNoRamp.bind(city);
    city.baseHeightNoRamp = (x, z) => {
      if (x >= WORLD.LAND_MIN_X && x <= WORLD.LAND_MAX_X && z >= WORLD.LAND_MIN_Z && z <= WORLD.LAND_MAX_Z) return orig(x, z);
      if (x < WORLD.LAND_MIN_X && x > -524 && Math.abs(z) < 482) return Math.max(orig(x, z), outerHeight(x, z));
      return outerHeight(x, z);
    };
    // keep beach umbrellas off the causeway
    if (city.props && city.props.umbrella) city.props.umbrella = city.props.umbrella.filter((u) => Math.abs(u.z - CAUSEWAY.z) > 13);
    const dn = city.districtName.bind(city);
    city.districtName = (x, z) => {
      for (const k in ISL) { const I = ISL[k]; if (Math.hypot(x - I.x, z - I.z) < I.r + 30) return I.name; }
      if (x < -440 && x > CAUSEWAY.x0 && Math.abs(z - CAUSEWAY.z) < 20) return 'גשר האחוזה';
      return dn(x, z);
    };
  }

  build(scene) {
    this.scene = scene;
    const tex = noiseTex();
    this.tex = tex;
    const terrMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex });
    this.group = new THREE.Group();
    scene.add(this.group);
    const city = G.city;
    // sea floor (seen only under water)
    const bed = terrain(0, 0, 1600, 32, (x, z) => Math.min(-4.3, seaFloor(x, z) - 0.4), (x, z, y, s, out) => out.copy(WETSAND).lerp(DEEP, clamp((W - y) / 45, 0, 0.9)));
    const bedMesh = new THREE.Mesh(bed, terrMat);
    bedMesh.matrixAutoUpdate = false; bedMesh.visible = false;
    this.bedMesh = bedMesh;
    this.group.add(bedMesh);
    // islands
    const H = (x, z) => city.baseHeightNoRamp(x, z);
    this.islandMeshes = [];
    const isl = (I, half, step, paint) => {
      const g = terrain(I.x, I.z, half, step, H, paint);
      g.setDrawRange(0, g.userData.split); // above-water part only (the rest when diving)
      const m = new THREE.Mesh(g, terrMat);
      m.receiveShadow = true; m.matrixAutoUpdate = false;
      this.group.add(m);
      this.islandMeshes.push({ m, I, half });
    };
    isl(ISL.mansion, 270, 4, paintIsland);
    isl(ISL.volcano, 330, 4, paintVolcano);
    isl(ISL.treasure, 190, 4, paintIsland);
    // causeway strip between the beach and the island (its own mesh so the asphalt reads clearly)
    this.buildStructures(scene);
    this.buildUnderwater();
    this.buildMap();
    // the water is visible from below as a rippled ceiling
    if (city.waterMat) city.waterMat.side = THREE.DoubleSide;
    // under water nothing may show through to the sky: a fog-coloured backdrop around the camera
    this.backdrop = new THREE.Mesh(new THREE.SphereGeometry(1400, 16, 8), new THREE.MeshBasicMaterial({ color: 0x0b3d56, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.backdrop.renderOrder = -10; this.backdrop.visible = false; this.backdrop.frustumCulled = false;
    scene.add(this.backdrop);
  }

  col(x0, z0, x1, z1, y0, y1, kind = 'building') {
    return G.city.grid.add({ minX: Math.min(x0, x1), minZ: Math.min(z0, z1), maxX: Math.max(x0, x1), maxZ: Math.max(z0, z1), minY: y0, maxY: y1, kind });
  }

  buildStructures(scene) {
    const T = G.textures;
    const bk = {
      asphalt: new Bucket(), concrete: new Bucket(), wood: new Bucket(), white: new Bucket({ glow: true }), glass: new Bucket({ glow: true }),
      solid: new Bucket({ glow: true }), pool: new Bucket(), lines: new Bucket(),
    };
    const white = col('#ffffff');
    const C = CAUSEWAY;
    // ---- causeway road, barriers and lamps
    bk.asphalt.top(C.x0 - 6, C.z - C.hw, C.x1, C.z + C.hw, C.y + 0.02, white, 8);
    for (let x = C.x0; x < C.x1 - 4; x += 6) bk.lines.top(x, C.z - 0.15, x + 3, C.z + 0.15, C.y + 0.05, col('#ffd23f'), 4);
    for (const s of [-1, 1]) {
      bk.concrete.box(C.x0, C.y, C.z + s * (C.hw - 0.3) - 0.25, C.x1 - 16, C.y + 0.9, C.z + s * (C.hw - 0.3) + 0.25, col('#c9ccd1'), 2);
      this.col(C.x0, C.z + s * (C.hw - 0.3) - 0.25, C.x1 - 16, C.z + s * (C.hw - 0.3) + 0.25, -2, C.y + 0.9, 'prop');
      for (let x = C.x0 + 10; x < C.x1 - 20; x += 32) {
        bk.solid.box(x - 0.12, C.y + 0.9, C.z + s * (C.hw - 0.3) - 0.12, x + 0.12, C.y + 7, C.z + s * (C.hw - 0.3) + 0.12, col('#3a3f47'), 2);
        bk.solid.box(x - 0.35, C.y + 6.8, C.z + s * (C.hw - 1.2) - 0.25, x + 0.35, C.y + 7.1, C.z + s * (C.hw - 0.3) + 0.25, col('#fff3c4'), 2, 2.2);
      }
    }
    // ---- mansion
    const M = ISL.mansion, y0 = M.top;
    // driveway & forecourt
    bk.asphalt.top(-760, C.z - 7, C.x0 - 6, C.z + 7, y0 + 0.03, white, 8);
    bk.concrete.top(-792, -186, -756, -114, y0 + 0.04, col('#e8e2d6'), 4);
    // fountain
    bk.concrete.box(-779, y0, -155, -769, y0 + 0.7, -145, col('#f1ede4'), 2);
    bk.pool.top(-778.4, -154.4, -769.6, -145.6, y0 + 0.62, col('#7fd6ee'), 3);
    bk.white.box(-774.6, y0 + 0.7, -150.6, -773.4, y0 + 2.4, -149.4, col('#f1ede4'), 2);
    this.col(-779, -155, -769, -145, -1, y0 + 0.7, 'fountain');
    // villa: two cantilevered white storeys with glass bands and a roof terrace
    const vx0 = -838, vx1 = -796, vz0 = -178, vz1 = -122;
    bk.white.box(vx0, y0, vz0, vx1, y0 + 4.2, vz1, col('#f4f1ea'), 3);
    bk.glass.box(vx1 - 0.05, y0 + 0.6, vz0 + 4, vx1 + 0.05, y0 + 3.8, vz1 - 4, col('#9fd0e6'), 3, 0.6);
    bk.white.box(vx0 - 4, y0 + 4.2, vz0 - 3, vx1 + 6, y0 + 4.7, vz1 + 3, col('#ffffff'), 3); // slab
    bk.white.box(vx0 + 2, y0 + 4.7, vz0 + 2, vx1 + 2, y0 + 8.4, vz1 - 8, col('#f4f1ea'), 3);
    bk.glass.box(vx1 + 1.95, y0 + 5.2, vz0 + 5, vx1 + 2.05, y0 + 8, vz1 - 11, col('#9fd0e6'), 3, 0.6);
    bk.white.box(vx0 + 1, y0 + 8.4, vz0 + 1, vx1 + 3, y0 + 8.8, vz1 - 7, col('#ffffff'), 3);
    bk.solid.box(vx0 + 4, y0 + 8.8, vz0 + 4, vx0 + 14, y0 + 9.0, vz0 + 14, col('#38a3c7'), 2); // roof jacuzzi
    this.col(vx0, vz0, vx1, vz1, -1, y0 + 8.8);
    // pool + deck behind the villa
    bk.wood.top(-878, -168, vx0, -132, y0 + 0.08, col('#a7774c'), 3);
    bk.concrete.box(-872, y0, -162, -846, y0 + 0.12, -138, col('#f1ede4'), 2);
    bk.pool.top(-871.5, -161.5, -846.5, -138.5, y0 + 0.11, col('#4cc4e8'), 3);
    // garage (open to the south), with a display floor
    const gx0 = -748, gx1 = -712, gz0 = -214, gz1 = -186;
    bk.concrete.top(gx0, gz0, gx1, gz1, y0 + 0.05, col('#d9dde3'), 4);
    bk.white.box(gx0, y0, gz0, gx0 + 0.6, y0 + 6, gz1, col('#e9e6df'), 3);
    bk.white.box(gx1 - 0.6, y0, gz0, gx1, y0 + 6, gz1, col('#e9e6df'), 3);
    bk.white.box(gx0, y0, gz0, gx1, y0 + 6, gz0 + 0.6, col('#e9e6df'), 3);
    bk.white.box(gx0 - 0.6, y0 + 6, gz0 - 0.6, gx1 + 0.6, y0 + 6.5, gz1 + 0.6, col('#ffffff'), 3);
    bk.solid.box(gx0 + 1, y0 + 5.6, gz1 - 0.3, gx1 - 1, y0 + 5.9, gz1 + 0.1, col('#ff9800'), 2, 2.5); // neon strip
    this.col(gx0, gz0, gx0 + 0.6, gz1, -1, y0 + 6); this.col(gx1 - 0.6, gz0, gx1, gz1, -1, y0 + 6); this.col(gx0, gz0, gx1, gz0 + 0.6, -1, y0 + 6);
    bk.asphalt.top(-742, gz1, -718, -157, y0 + 0.035, white, 8);
    // helipad
    this.pad(bk, -760, -78, 11, y0 + 0.06, '#ffd23f');
    // armory bunker & control pavilion
    bk.concrete.box(-728, y0, -112, -712, y0 + 4, -100, col('#7d8590'), 2);
    bk.solid.box(-726, y0 + 2.6, -99.95, -714, y0 + 3.2, -99.6, col('#ff3b3b'), 2, 2.4);
    this.col(-728, -112, -712, -100, -1, y0 + 4);
    bk.glass.box(-866, y0, -232, -848, y0 + 5, -214, col('#6fb7d6'), 3, 0.5);
    bk.white.box(-868, y0 + 5, -234, -846, y0 + 5.6, -212, col('#ffffff'), 3);
    bk.solid.box(-858, y0 + 5.6, -224, -856, y0 + 9, -222, col('#c0c0c0'), 2);
    this.col(-866, -232, -848, -214, -1, y0 + 5.6);
    // marina pier
    bk.wood.box(PIER.x0, PIER.y - 0.4, PIER.z0, PIER.x1, PIER.y, PIER.z1, col('#8b6a46'), 2);
    for (let x = PIER.x0 + 2; x < PIER.x1; x += 8) for (const z of [PIER.z0 + 0.4, PIER.z1 - 0.4]) bk.wood.box(x - 0.25, -6, z - 0.25, x + 0.25, PIER.y - 0.3, z + 0.25, col('#5c4630'), 2);
    // ---- volcano base (crater floor)
    const V = ISL.volcano, fy = V.floor;
    const vp = (lx, lz) => [V.x + lx, V.z + lz];
    // hangar: open toward the crater centre
    { const [hx, hz] = vp(0, 40); const x0 = hx - 24, x1 = hx + 24, z0 = hz - 12, z1 = hz + 14;
      bk.concrete.top(x0, z0, x1, z1, fy + 0.04, col('#5d636b'), 4);
      bk.solid.box(x0, fy, z0, x0 + 1, fy + 12, z1, col('#3d434b'), 3); bk.solid.box(x1 - 1, fy, z0, x1, fy + 12, z1, col('#3d434b'), 3);
      bk.solid.box(x0, fy, z1 - 1, x1, fy + 12, z1, col('#3d434b'), 3); bk.solid.box(x0 - 1, fy + 12, z0 - 1, x1 + 1, fy + 13, z1 + 1, col('#2b3036'), 3);
      bk.solid.box(x0 + 2, fy + 11.2, z0 - 0.6, x1 - 2, fy + 11.7, z0 - 0.3, col('#25e0ff'), 2, 3);
      this.col(x0, z0, x0 + 1, z1, -1, fy + 13); this.col(x1 - 1, z0, x1, z1, -1, fy + 13); this.col(x0, z1 - 1, x1, z1, -1, fy + 13);
    }
    // command centre with glowing windows
    { const [cx, cz] = vp(-38, -8);
      bk.solid.box(cx - 10, fy, cz - 8, cx + 10, fy + 7, cz + 8, col('#454b54'), 3);
      bk.glass.box(cx - 10.05, fy + 3, cz - 6, cx + 10.05, fy + 5, cz + 6, col('#ff3b3b'), 3, 1.6);
      bk.solid.box(cx - 1, fy + 7, cz - 1, cx + 1, fy + 14, cz + 1, col('#8a9099'), 2);
      bk.solid.box(cx - 3.5, fy + 14, cz - 0.3, cx + 3.5, fy + 14.6, cz + 0.3, col('#c0c4ca'), 2);
      this.col(cx - 10, cz - 8, cx + 10, cz + 8, -1, fy + 7);
    }
    // armory bunker
    { const [ax, az] = vp(40, -10);
      bk.solid.box(ax - 8, fy, az - 6, ax + 8, fy + 4.5, az + 6, col('#4f555e'), 3);
      bk.solid.box(ax - 5, fy + 3, az - 6.05, ax + 5, fy + 3.6, az - 5.7, col('#ff3b3b'), 2, 2.6);
      this.col(ax - 8, az - 6, ax + 8, az + 6, -1, fy + 4.5);
    }
    // fuel tanks
    for (const [lx, lz] of [[48, 22], [54, 30]]) {
      const [tx, tz] = vp(lx, lz);
      const g = new THREE.CylinderGeometry(3.2, 3.2, 7, 16).translate(tx, fy + 3.5, tz);
      bk.solid.geometry(g, new THREE.Matrix4(), col('#d7dbe0'));
      this.col(tx - 3, tz - 3, tx + 3, tz + 3, -1, fy + 7);
    }
    this.pad(bk, ...vp(0, -24), 13, fy + 0.06, '#ff3b3b');
    // blast door across the canyon
    const ga = V.ga, cg = Math.cos(ga), sg = Math.sin(ga);
    const dR = V.rim - 6, dX = V.x + cg * dR, dZ = V.z + sg * dR;
    const doorGeo = new THREE.BoxGeometry(V.gapW * 2 + 4, 16, 1.6);
    const doorMat = glowMaterial({}, false);
    const dg = doorGeo.toNonIndexed();
    const n = dg.attributes.position.count;
    const dc = new Float32Array(n * 3), dgl = new Float32Array(n);
    for (let i = 0; i < n; i++) { const yy = dg.attributes.position.getY(i); const stripe = Math.abs(yy) < 1.2; dc[i * 3] = stripe ? 1 : 0.32; dc[i * 3 + 1] = stripe ? 0.82 : 0.34; dc[i * 3 + 2] = stripe ? 0.1 : 0.37; dgl[i] = stripe ? 1.2 : 0; }
    dg.setAttribute('color', new THREE.BufferAttribute(dc, 3)); dg.setAttribute('aGlow', new THREE.BufferAttribute(dgl, 1));
    this.door = new THREE.Mesh(dg, doorMat);
    this.door.position.set(dX, fy + 8, dZ);
    this.door.rotation.y = -ga + Math.PI / 2;
    this.door.castShadow = true;
    scene.add(this.door);
    this.doorPos = { x: dX, z: dZ, open: 0, base: fy + 8 };
    const hw = V.gapW + 2, ex = -sg * hw, ez = cg * hw;
    this.doorCol = { minX: Math.min(dX - ex, dX + ex) - 0.8, maxX: Math.max(dX - ex, dX + ex) + 0.8, minZ: Math.min(dZ - ez, dZ + ez) - 0.8, maxZ: Math.max(dZ - ez, dZ + ez) + 0.8, minY: -1, maxY: fy + 16, kind: 'building' };
    G.city.grid.add(this.doorCol);
    this.doorColOn = true;
    // ---- treasure island: shipwreck on the beach, palms
    { const I = ISL.treasure;
      const hull = new THREE.CylinderGeometry(2.6, 1.6, 16, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(0.6).translate(I.x + 38, 0.2, I.z + 30);
      bk.wood.geometry(hull, new THREE.Matrix4(), col('#5a3d24'));
      bk.wood.box(I.x + 37.6, 0, I.z + 29.6, I.x + 38.4, 9, I.z + 30.4, col('#4a321c'), 2);
    }
    const flush = (b, mat, opts = {}) => {
      if (b.empty) return;
      const m = new THREE.Mesh(b.build(), mat);
      m.castShadow = !!opts.cast; m.receiveShadow = true; m.matrixAutoUpdate = false;
      if (opts.order !== undefined) m.renderOrder = opts.order;
      this.group.add(m);
    };
    const lam = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra });
    flush(bk.asphalt, lam(T.asphalt));
    flush(bk.concrete, lam(T.concrete), { cast: true });
    flush(bk.wood, lam(this.tex), { cast: true });
    this.solidMat = glowMaterial({}, true);
    flush(bk.white, glowMaterial({}, false), { cast: true });
    flush(bk.glass, glowMaterial({}, true));
    flush(bk.solid, this.solidMat, { cast: true });
    flush(bk.lines, lam(this.tex, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { order: 1 });
    flush(bk.pool, G.city.poolMat || lam(this.tex));
    this.palms();
  }

  // landing pad: ring + H
  pad(bk, x, z, r, y, color) {
    const g = new THREE.CircleGeometry(r, 32).rotateX(-Math.PI / 2).translate(x, y, z);
    bk.concrete.geometry(g, new THREE.Matrix4(), col('#6a7078'));
    const ring = new THREE.RingGeometry(r - 1.1, r - 0.5, 40).rotateX(-Math.PI / 2).translate(x, y + 0.02, z);
    bk.solid.geometry(ring, new THREE.Matrix4(), col(color), 1.6);
    bk.solid.top(x - 3, z - 0.6, x + 3, z + 0.6, y + 0.03, col('#ffffff'), 2, 0.8);
    bk.solid.top(x - 3, z - 4, x - 1.8, z + 4, y + 0.03, col('#ffffff'), 2, 0.8);
    bk.solid.top(x + 1.8, z - 4, x + 3, z + 4, y + 0.03, col('#ffffff'), 2, 0.8);
  }

  palms() {
    const pts = [];
    const ring = (I, n, r0, r1) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + i * 0.37; const r = r0 + ((i * 7919) % 100) / 100 * (r1 - r0); pts.push([I.x + Math.cos(a) * r, I.z + Math.sin(a) * r]); } };
    ring(ISL.mansion, 34, ISL.mansion.r - 38, ISL.mansion.r - 22);
    ring(ISL.treasure, 16, 14, ISL.treasure.r - 20);
    for (let x = CAUSEWAY.x0 + 16; x < -470; x += 40) { pts.push([x, CAUSEWAY.z - 12]); pts.push([x + 20, CAUSEWAY.z + 12]); }
    const trunk = new THREE.CylinderGeometry(0.18, 0.32, 8, 6).translate(0, 4, 0);
    const leaf = new THREE.ConeGeometry(3.4, 1.6, 7).translate(0, 8.3, 0);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3a }), leafMat = new THREE.MeshLambertMaterial({ color: 0x2f7d32 });
    const tm = new THREE.InstancedMesh(trunk, trunkMat, pts.length), lm = new THREE.InstancedMesh(leaf, leafMat, pts.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    pts.forEach(([x, z], i) => {
      const y = G.city.groundHeight(x, z);
      e.set((Math.sin(i) * 0.12), i * 1.7, Math.cos(i * 1.3) * 0.12); q.setFromEuler(e);
      const k = 0.85 + ((i * 31) % 10) / 25; s.set(k, k, k); p.set(x, y, z);
      m.compose(p, q, s); tm.setMatrixAt(i, m); lm.setMatrixAt(i, m);
      this.col(x - 0.35, z - 0.35, x + 0.35, z + 0.35, y - 1, y + 8, 'prop');
    });
    tm.castShadow = lm.castShadow = true;
    this.group.add(tm, lm);
  }

  // underwater: rock arch cave near treasure island, a sunken freighter, kelp
  buildUnderwater() {
    const I = ISL.treasure;
    const rocks = new Bucket();
    const rock = (x, z, r, ys = 1) => {
      const g = new THREE.IcosahedronGeometry(r, 0).scale(1, ys, 1);
      const y = G.city.groundHeight(x, z);
      g.translate(x, y + r * ys * 0.35, z);
      rocks.geometry(g, new THREE.Matrix4(), col('#4c5157'));
      this.col(x - r * 0.7, z - r * 0.7, x + r * 0.7, z + r * 0.7, y - 2, y + r * ys * 1.2, 'prop');
    };
    // cave: a ring of boulders with a roof slab, entrance facing the island
    const cx = I.x, cz = I.z - 112;
    this.cave = { x: cx, z: cz, y: G.city.groundHeight(cx, cz) };
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; if (Math.abs(Math.sin(a) - 1) < 0.25) continue; rock(cx + Math.cos(a) * 9, cz + Math.sin(a) * 9, 4.2, 1.4); }
    const roof = new THREE.DodecahedronGeometry(11, 0).scale(1, 0.35, 1).translate(cx, this.cave.y + 9, cz);
    rocks.geometry(roof, new THREE.Matrix4(), col('#3f444a'));
    for (let i = 0; i < 26; i++) { const a = i * 2.39, r = 120 + (i % 5) * 18; rock(I.x + Math.cos(a) * r, I.z + Math.sin(a) * r, 2 + (i % 4), 0.8); }
    // sunken freighter
    const sx = I.x + 95, sz = I.z - 150, sy = G.city.groundHeight(sx, sz);
    this.wreck = { x: sx, z: sz, y: sy };
    const hull = new THREE.BoxGeometry(9, 6, 42).rotateZ(0.35).rotateY(0.8).translate(sx, sy + 2.2, sz);
    rocks.geometry(hull, new THREE.Matrix4(), col('#5b3a2a'));
    const bridge = new THREE.BoxGeometry(7, 6, 8).rotateZ(0.35).rotateY(0.8).translate(sx + 2.5, sy + 6.5, sz - 4);
    rocks.geometry(bridge, new THREE.Matrix4(), col('#6d5040'));
    this.col(sx - 14, sz - 14, sx + 14, sz + 14, sy - 2, sy + 8, 'prop');
    const m = new THREE.Mesh(rocks.build(), new THREE.MeshLambertMaterial({ vertexColors: true, map: this.tex }));
    m.matrixAutoUpdate = false;
    this.group.add(m);
    // kelp forest (instanced, sways in update)
    const kelp = new THREE.PlaneGeometry(0.6, 6, 1, 4).translate(0, 3, 0);
    const km = new THREE.InstancedMesh(kelp, new THREE.MeshLambertMaterial({ color: 0x2e6b3a, side: THREE.DoubleSide }), 220);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    let k = 0;
    const patch = (x, z, n, r) => { for (let i = 0; i < n && k < 220; i++, k++) { const a = i * 2.4, rr = Math.sqrt(i / n) * r; const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; p.set(px, G.city.groundHeight(px, pz), pz); e.set(0, a, 0); q.setFromEuler(e); s.set(1, 0.8 + (i % 5) * 0.25, 1); mm.compose(p, q, s); km.setMatrixAt(k, mm); } };
    patch(cx + 30, cz - 10, 70, 26); patch(sx - 20, sz + 20, 60, 24); patch(ISL.mansion.x - 60, ISL.mansion.z - 175, 50, 22); patch(560, 300, 40, 20);
    km.count = k;
    this.group.add(km);
  }

  // ------------------------------------------------------------------ map canvas (0.5 px per metre)
  buildMap() {
    const S = MAP_HALF, px = S; // canvas is 2*S*0.5 = S pixels wide
    const c = document.createElement('canvas'); c.width = px; c.height = px;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(px, px), d = img.data;
    const city = G.city;
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      const x = i * 2 - S, z = j * 2 - S, k = (j * px + i) * 4;
      const h = city.baseHeightNoRamp(x, z);
      let r, g, b;
      if (h < W) { const t = clamp((W - h) / 45, 0, 1); r = lerp(48, 18, t); g = lerp(120, 52, t); b = lerp(150, 92, t); }
      else if (h < 0.45) { r = 201; g = 178; b = 124; }
      else if (h > 24) { r = 118; g = 110; b = 102; }
      else { r = 74; g = 116; b = 64; }
      d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const X = (x) => (x + S) / 2, Z = (z) => (z + S) / 2;
    // causeway, buildings, pads
    ctx.fillStyle = '#7d8590'; ctx.fillRect(X(CAUSEWAY.x0), Z(CAUSEWAY.z - CAUSEWAY.hw), (CAUSEWAY.x1 - CAUSEWAY.x0) / 2, CAUSEWAY.hw);
    ctx.fillStyle = 'rgba(28,32,38,0.85)';
    for (const b of city.grid.items) {
      if (b.kind !== 'building' || (Math.abs(b.minX) < 520 && Math.abs(b.minZ) < 520)) continue;
      ctx.fillRect(X(b.minX), Z(b.minZ), Math.max(1, (b.maxX - b.minX) / 2), Math.max(1, (b.maxZ - b.minZ) / 2));
    }
    ctx.fillStyle = '#8b6a46'; ctx.fillRect(X(PIER.x0), Z(PIER.z0), (PIER.x1 - PIER.x0) / 2, 4);
    this.mapCanvas = c;
    this.mapHalf = S;
  }

  // draw the outer world under a map whose transform maps world metres to canvas units
  drawMap(ctx, ox, oz, s) {
    if (!this.mapCanvas) return;
    ctx.drawImage(this.mapCanvas, ox - this.mapHalf * s, oz - this.mapHalf * s, this.mapHalf * 2 * s, this.mapHalf * 2 * s);
  }

  labels() {
    return [[ISL.mansion.name, ISL.mansion.x, ISL.mansion.z - 30], [ISL.volcano.name, ISL.volcano.x, ISL.volcano.z - 150], [ISL.treasure.name, ISL.treasure.x, ISL.treasure.z - 70], ['גשר האחוזה', -560, -170]];
  }

  blips(out) {
    out.push({ x: -800, z: -150, type: 'mansion', edge: true });
    out.push({ x: ISL.volcano.x, z: ISL.volcano.z, type: 'base', edge: false });
    out.push({ x: ISL.treasure.x, z: ISL.treasure.z, type: 'island', edge: false });
  }

  // ------------------------------------------------------------------ interactive spots
  initMarkers() {
    for (const m of this.markers) m.dispose();
    this.markers = [];
    const V = ISL.volcano, fy = V.floor;
    const add = (x, z, color, key, label, r = 1.4) => { const m = new Marker(x, z, color, { r, h: 1.6 }); m.key = key; m.label = label; m.rad = r + 0.4; this.markers.push(m); };
    add(-730, -196, '#ff9800', 'garage', 'המוסך האישי');
    add(-720, -97.5, '#ff3b3b', 'armory', 'הנשקייה');
    add(-857, -211, '#25e0ff', 'control', 'חדר הבקרה');
    add(-790, -150, '#3ddc84', 'home', 'האחוזה · שמירה');
    add(V.x - 38, V.z - 18, '#ff3b3b', 'control', 'מרכז השליטה');
    add(V.x - 20, V.z - 30, '#d946ef', 'teleport', 'מערכת השיגור', 2.2);
    add(V.x + 40, V.z - 18, '#ff3b3b', 'armory', 'מרכז הנשק');
    add(V.x, V.z + 30, '#ff9800', 'garage', 'ההאנגר');
  }

  // parked fleets at the mansion and the base (respawned when missing and out of sight)
  fleetSpec() {
    const M = ISL.mansion, V = ISL.volcano, y = (x, z) => G.city.groundHeight(x, z);
    void y; void M;
    return [
      { key: 'super', x: -785, z: -125, yaw: Math.PI }, { key: 'luxury', x: -785, z: -175, yaw: 0 }, { key: 'muscle', x: -766, z: -125, yaw: Math.PI },
      { key: 'racecar', x: -736, z: -200, yaw: Math.PI }, { key: 'bike_sport', x: -722, z: -200, yaw: Math.PI },
      { key: 'yacht', x: -968, z: -172, yaw: -Math.PI / 2, boat: true }, { key: 'jetski', x: -962, z: -136, yaw: -Math.PI / 2, boat: true },
      { key: 'speedboat', x: -985, z: -135, yaw: -Math.PI / 2, boat: true },
      { key: 'rocket', x: V.x - 10, z: V.z + 38, yaw: Math.PI }, { key: 'monster', x: V.x + 10, z: V.z + 38, yaw: Math.PI },
      { key: 'amphib', x: V.x + 30, z: V.z + 8, yaw: -Math.PI / 2 }, { key: 'hovercraft', x: V.x - 25, z: V.z + 12, yaw: Math.PI / 2 },
      { air: 'heli', x: -760, z: -78, yaw: Math.PI / 2 }, { air: 'attackheli', x: V.x, z: V.z - 24, yaw: Math.PI },
      { air: 'vtol', x: V.x + 2, z: V.z + 52, yaw: Math.PI }, { air: 'saucer', x: ISL.treasure.x - 6, z: ISL.treasure.z + 4, yaw: 0 },
    ];
  }

  updateFleet() {
    const P = G.player;
    if (!this.fleet) this.fleet = this.fleetSpec().map((s) => ({ ...s, v: null }));
    for (const f of this.fleet) {
      const d = Math.hypot(P.pos.x - f.x, P.pos.z - f.z);
      // far away: put the fleet away (it comes back when you return) - only if it is still parked at home
      if (f.v && d > 800 && !f.v.driver && Math.hypot(f.v.pos.x - f.x, f.v.pos.z - f.z) < 25) {
        if (f.air) { if (G.air.jets.includes(f.v)) { f.v.dispose(); G.air.jets.splice(G.air.jets.indexOf(f.v), 1); } }
        else if (G.vehicles.includes(f.v)) removeVehicle(f.v);
        f.v = null; continue;
      }
      const v = f.v;
      if (v && f.air) {
        if (!G.air.jets.includes(v) || !v.alive) f.v = null;
        else if (v.driver || Math.hypot(v.pos.x - f.x, v.pos.z - f.z) > 25) { f.v = null; f.taken = G.time; }
        else continue;
      }
      const hidden = d > 50 || !inView(f.x, 2, f.z, f.air ? 9 : 5) || G.time - (G.teleportT ?? -99) < 3;
      if (f.air) {
        if (!f.v && d < 330 && hidden && (!f.taken || G.time - f.taken > 90) && G.air) f.v = G.air.spawnParked(f.air, f.x, f.z, f.yaw);
        continue;
      }
      if (v && (!G.vehicles.includes(v) || v.removeMe)) f.v = null;
      if (f.v) { if (f.v.driver || Math.hypot(f.v.pos.x - f.x, f.v.pos.z - f.z) > 25) { f.v.mission = false; f.v.personal = true; f.v = null; f.taken = G.time; } continue; }
      if (d < 330 && (d > 60 || hidden) && (!f.taken || G.time - f.taken > 90)) {
        const nv = spawnVehicle(f.key, f.x, f.z, f.yaw, { parked: true, mission: true });
        if (nv) { nv.parked = !f.boat; nv.mission = true; f.v = nv; }
      }
    }
  }

  update(dt) {
    const P = G.player;
    if (!P) return;
    // markers
    if (G.state === 'playing' && P.state === 'playing') {
      for (const m of this.markers) {
        m.update(G.time);
        const inside = Math.hypot(P.pos.x - m.x, P.pos.z - m.z) < m.rad && Math.abs(P.pos.y - m.group.position.y) < 3;
        const k = m.key + m.x;
        const was = this.inZone[k];
        this.inZone[k] = inside;
        if (inside && !was && !P.aircraft && !(P.vehicle && m.key !== 'garage')) this.trigger(m);
      }
      this.updateFleet();
      // blast door opens for the player
      if (this.door) {
        const near = Math.hypot(P.pos.x - this.doorPos.x, P.pos.z - this.doorPos.z) < 45;
        this.doorPos.open = clamp(this.doorPos.open + (near ? dt : -dt) * 0.6, 0, 1);
        this.door.position.y = this.doorPos.base + this.doorPos.open * 15.5;
        const solid = this.doorPos.open < 0.85;
        if (solid !== this.doorColOn) { if (solid) G.city.grid.add(this.doorCol); else G.city.grid.remove(this.doorCol); this.doorColOn = solid; }
        if (near && this.doorPos.open > 0 && this.doorPos.open < 1 && G.audio && Math.random() < dt * 4) G.audio.thud(this.doorPos.x, this.doorPos.z, 0.15);
      }
    }
  }

  // runs after the sky has set fog for the time of day
  postSky(dt) {
    // under water look
    const cam = G.camera, under = (G.state === 'playing' || G.state === 'paused') && cam.position.y < W - 0.08;
    if (this.bedMesh) this.bedMesh.visible = under || cam.position.y < W + 2;
    // islands beyond the fog are not drawn; their underwater slopes only when diving
    const far = (G.sky && G.sky.fog ? G.sky.fog.far : 700) + 60;
    for (const e of this.islandMeshes || []) {
      const d = Math.hypot(cam.position.x - e.I.x, cam.position.z - e.I.z) - e.I.r - 120;
      e.m.visible = d < far;
      const g = e.m.geometry, want = under ? g.userData.total : g.userData.split;
      if (g.drawRange.count !== want) g.setDrawRange(0, want);
    }
    if (under !== this.under) {
      this.under = under;
      document.documentElement.classList.toggle('underwater', under);
      const S = G.sky;
      for (const o of [S.dome, S.stars, S.clouds]) if (o) o.visible = !under;
      if (this.backdrop) this.backdrop.visible = under;
    }
    if (under) {
      const f = G.sky.fog, depth = W - cam.position.y;
      const night = G.night || 0;
      f.color.setRGB(lerp(0.05, 0.01, night), lerp(0.32, 0.08, night) * (1 - clamp(depth / 80, 0, 0.6)), lerp(0.42, 0.14, night) * (1 - clamp(depth / 90, 0, 0.5)));
      f.near = 0.5; f.far = lerp(58, 30, clamp(depth / 50, 0, 1)) * (1 - night * 0.4);
      if (G.renderer) G.renderer.setClearColor(f.color);
      if (this.backdrop) { this.backdrop.position.copy(cam.position); this.backdrop.material.color.copy(f.color); }
      if (G.effects && Math.random() < dt * 6) G.effects.norm.add(cam.position.x + (Math.random() - 0.5) * 8, cam.position.y - 2, cam.position.z + (Math.random() - 0.5) * 8, 0, 1.2, 0, 3, 0.08, 0.16, 0.8, 0.9, 1, 0.9, 0.95, 1, 0.6, -1.5, 0.3);
    }
  }

  trigger(m) {
    const P = G.player;
    if (m.key === 'home') {
      P.char.health = 100;
      const ok = G.game.saveGame();
      G.hud.bigMessage(ok ? 'האחוזה · המשחק נשמר' : 'השמירה נכשלה', 'הבריאות מולאה', 'title', 2400);
      if (G.audio) G.audio.ui('select');
      return;
    }
    if (G.phone && G.phone.openAt) G.phone.openAt(m.key, m.label);
    else G.hud.notify(m.label);
  }
}
