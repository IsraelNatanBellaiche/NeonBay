// Procedural human models: anatomically proportioned smooth skinned meshes on a 61-bone skeleton.
// Body built from profiled tubes (torso, limbs, neck), a sculpted head (eye sockets, brow ridge, cheekbones,
// jaw, chin) with real eyes (sclera / iris / pupil), blinking eyelids, brows, nose, ears, lips, teeth,
// jointed fingers, layered clothing with hems and cloth wrinkles, hair styles, hats, glasses, watches,
// jewellery and bags. One merged geometry + one shared material per character (one draw call), plus a
// light LOD geometry skinned to the same skeleton for distant characters.
import * as THREE from 'three';

// ------------------------------------------------------------------ skeleton (rest pose, adult 1.75 m)
// [name, parent, x, y, z] offsets from the parent. Limbs hang straight down at rest (arms by the sides,
// palms facing the thighs), so a bone's local +z is forward and -y runs along the limb.
const FINGERS = [
  // name, base offset from the hand bone (left hand, palm facing -x), segment lengths
  ['thumb', [-0.012, -0.024, 0.026], [[-0.004, -0.032, 0.012], [-0.002, -0.028, 0.008], [-0.001, -0.022, 0.005]]],
  ['index', [0.0, -0.094, 0.026], [[0, -0.042, 0.001], [0, -0.026, 0], [0, -0.021, 0]]],
  ['mid', [0.0, -0.099, 0.008], [[0, -0.046, 0], [0, -0.029, 0], [0, -0.022, 0]]],
  ['ring', [0.0, -0.096, -0.01], [[0, -0.043, 0], [0, -0.027, 0], [0, -0.021, 0]]],
  ['pinky', [0.0, -0.088, -0.026], [[0, -0.033, -0.001], [0, -0.021, 0], [0, -0.018, 0]]],
];
const DEF = [
  ['root', null, 0, 0, 0],
  ['hips', 'root', 0, 0.98, 0],
  ['spine', 'hips', 0, 0.11, -0.005],
  ['chest', 'spine', 0, 0.2, 0],
  ['neck', 'chest', 0, 0.18, -0.012],
  ['head', 'neck', 0, 0.085, 0.012],
  ['jaw', 'head', 0, 0.055, -0.004],
  ['eyeL', 'head', 0.032, 0.086, 0.0745], ['eyeR', 'head', -0.032, 0.086, 0.0745],
  ['lidL', 'head', 0.032, 0.086, 0.0745], ['lidR', 'head', -0.032, 0.086, 0.0745],
  ['browL', 'head', 0.031, 0.108, 0.083], ['browR', 'head', -0.031, 0.108, 0.083],
  ['mouthL', 'head', 0.021, 0.021, 0.085], ['mouthR', 'head', -0.021, 0.021, 0.085],
];
for (const s of ['L', 'R']) {
  const sx = s === 'L' ? 1 : -1;
  DEF.push(['clav' + s, 'chest', 0.02 * sx, 0.14, 0], ['arm' + s, 'clav' + s, 0.17 * sx, -0.012, 0], ['fore' + s, 'arm' + s, 0, -0.285, 0], ['hand' + s, 'fore' + s, 0, -0.255, 0]);
  for (const [f, base, segs] of FINGERS) {
    DEF.push([f + s + '1', 'hand' + s, base[0] * sx, base[1], base[2]]);
    DEF.push([f + s + '2', f + s + '1', segs[0][0] * sx, segs[0][1], segs[0][2]]);
    DEF.push([f + s + '3', f + s + '2', segs[1][0] * sx, segs[1][1], segs[1][2]]);
  }
}
for (const s of ['L', 'R']) {
  const sx = s === 'L' ? 1 : -1;
  DEF.push(['leg' + s, 'hips', 0.095 * sx, -0.06, 0], ['shin' + s, 'leg' + s, 0, -0.43, 0], ['foot' + s, 'shin' + s, 0, -0.42, 0], ['toe' + s, 'foot' + s, 0, -0.045, 0.125]);
}
export const BONE_NAMES = DEF.map((d) => d[0]);
const BI = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));
// world-space rest positions
const REST = {};
for (const [n, p, x, y, z] of DEF) { const b = p ? REST[p] : [0, 0, 0]; REST[n] = [b[0] + x, b[1] + y, b[2] + z]; }
const fingerTip = (f, s) => {
  const sx = s === 'L' ? 1 : -1, seg = FINGERS.find((q) => q[0] === f)[2][2];
  const b = REST[f + s + '3'];
  return [b[0] + seg[0] * sx, b[1] + seg[1], b[2] + seg[2]];
};

export function makeSkeleton(rootParent) {
  const bones = {};
  const list = [];
  for (const [n, p, x, y, z] of DEF) {
    const b = new THREE.Bone(); b.name = n; b.position.set(x, y, z);
    bones[n] = b; list.push(b);
    if (p) bones[p].add(b); else if (rootParent) rootParent.add(b);
  }
  return { bones, list };
}

// ------------------------------------------------------------------ texture atlas (shared)
// regions [u0, v0, u1, v1] in 0..1; each holds a tileable near-white detail texture multiplied by vertex colour
const REG = {
  skin: [0, 0, 0.25, 0.25], fabric: [0.25, 0, 0.5, 0.25], denim: [0.5, 0, 0.75, 0.25], knit: [0.75, 0, 1, 0.25],
  leather: [0, 0.25, 0.25, 0.5], hair: [0.25, 0.25, 0.5, 0.5], eye: [0.5, 0.25, 0.75, 0.5], plain: [0.75, 0.25, 1, 0.5],
  sole: [0, 0.5, 0.25, 0.75], silk: [0.25, 0.5, 0.5, 0.75], metal: [0.5, 0.5, 0.75, 0.75], lips: [0.75, 0.5, 1, 0.75],
};
const PAD = 0.012;
let _mat = null, _matLod = null;
function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function buildAtlas() {
  const S = 1024, c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  const rc = document.createElement('canvas'); rc.width = S; rc.height = S;
  const rx = rc.getContext('2d');
  const R = rnd(7);
  const region = (k, base, rough, paint) => {
    const [u0, v0, u1, v1] = REG[k];
    const X = u0 * S, Y = v0 * S, W = (u1 - u0) * S, H = (v1 - v0) * S;
    x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip();
    x.fillStyle = base; x.fillRect(X, Y, W, H);
    paint(X, Y, W, H);
    x.restore();
    rx.fillStyle = `rgb(${rough},${rough},${rough})`; rx.fillRect(X, Y, W, H);
  };
  const dots = (X, Y, W, H, n, r0, r1, col) => { for (let i = 0; i < n; i++) { x.fillStyle = col(); x.beginPath(); x.arc(X + R() * W, Y + R() * H, r0 + R() * (r1 - r0), 0, 7); x.fill(); } };
  region('skin', '#f4f1ee', 150, (X, Y, W, H) => {
    dots(X, Y, W, H, 2600, 0.4, 1.1, () => `rgba(${150 + R() * 60},${90 + R() * 40},${80 + R() * 30},${0.015 + R() * 0.03})`);
    dots(X, Y, W, H, 90, 6, 22, () => `rgba(${200 + R() * 40},${120 + R() * 30},${110},${0.03})`);
  });
  region('fabric', '#f2f2f2', 235, (X, Y, W, H) => {
    for (let i = 0; i < H; i += 2) { x.fillStyle = `rgba(0,0,0,${0.03 + R() * 0.03})`; x.fillRect(X, Y + i, W, 1); }
    for (let i = 0; i < W; i += 2) { x.fillStyle = `rgba(0,0,0,${0.02 + R() * 0.02})`; x.fillRect(X + i, Y, 1, H); }
    // soft wrinkles
    for (let i = 0; i < 26; i++) { const g = x.createLinearGradient(X + R() * W, Y, X + R() * W + 30, Y + H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, `rgba(0,0,0,${0.05 + R() * 0.05})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(X + R() * W - 20, Y, 12 + R() * 26, H); }
  });
  region('denim', '#e8ecf2', 220, (X, Y, W, H) => {
    for (let i = -H; i < W; i += 3) { x.strokeStyle = `rgba(20,30,60,${0.08 + R() * 0.06})`; x.lineWidth = 1; x.beginPath(); x.moveTo(X + i, Y); x.lineTo(X + i + H, Y + H); x.stroke(); }
    dots(X, Y, W, H, 300, 1, 3, () => `rgba(255,255,255,${0.05 + R() * 0.08})`);
  });
  region('knit', '#eeeeee', 245, (X, Y, W, H) => { for (let i = 0; i < W; i += 6) { x.fillStyle = 'rgba(0,0,0,0.09)'; x.fillRect(X + i, Y, 2, H); } dots(X, Y, W, H, 500, 0.6, 1.6, () => 'rgba(0,0,0,0.05)'); });
  region('leather', '#e6e6e6', 90, (X, Y, W, H) => { dots(X, Y, W, H, 700, 0.5, 1.4, () => `rgba(0,0,0,${0.04 + R() * 0.05})`); });
  region('hair', '#dcdcdc', 120, (X, Y, W, H) => {
    for (let i = 0; i < W; i += 1) { const l = 150 + R() * 105; x.fillStyle = `rgba(${l},${l},${l},${0.4 + R() * 0.6})`; x.fillRect(X + i, Y, 1, H); }
    for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(X + R() * W, Y, 1, H); }
  });
  region('eye', '#ffffff', 70, () => {});
  region('plain', '#ffffff', 170, () => {});
  region('sole', '#eeeeee', 200, (X, Y, W, H) => { for (let i = 0; i < H; i += 5) { x.fillStyle = 'rgba(0,0,0,0.1)'; x.fillRect(X, Y + i, W, 2); } });
  region('silk', '#f7f7f7', 110, (X, Y, W, H) => { for (let i = 0; i < 14; i++) { const g = x.createLinearGradient(X, Y + R() * H, X + W, Y + R() * H); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0.06)'); x.fillStyle = g; x.fillRect(X, Y, W, H); } });
  region('metal', '#f0f0f0', 60, () => {});
  region('lips', '#f0e6e6', 90, (X, Y, W, H) => { for (let i = 0; i < W; i += 3) { x.fillStyle = 'rgba(120,40,40,0.08)'; x.fillRect(X + i, Y, 1, H); } });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const rough = new THREE.CanvasTexture(rc); rough.colorSpace = THREE.NoColorSpace;
  return { map, rough };
}
export function humanMaterial(lod = 0) {
  if (!_mat) {
    const { map, rough } = buildAtlas();
    _mat = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughnessMap: rough, roughness: 1, metalness: 0, envMapIntensity: 0.6 });
    _matLod = new THREE.MeshLambertMaterial({ vertexColors: true, map });
  }
  return lod ? _matLod : _mat;
}

// ------------------------------------------------------------------ mesh builder
class Mesh {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.SI = []; this.SW = []; this.I = []; this.n = 0; }
  v(p, n, u, v, c, w) {
    this.P.push(p[0], p[1], p[2]);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.N.push(n[0] / l, n[1] / l, n[2] / l);
    this.U.push(u, v);
    this.C.push(c.r, c.g, c.b);
    let t = 0; for (const q of w) t += q[1];
    for (let k = 0; k < 4; k++) { const q = w[k]; this.SI.push(q ? q[0] : 0); this.SW.push(q ? q[1] / t : 0); }
    return this.n++;
  }
  // parametric patch: f(u, v) -> [x, y, z]; nu x nv quads; wrapU closes the surface around u
  patch(nu, nv, f, o) {
    const reg = REG[o.reg || 'skin'], base = this.n;
    const du = 1 / nu, dv = 1 / nv, e = 1e-3;
    const uv0 = o.v0 ?? 0, uv1 = o.v1 ?? 1;
    for (let j = 0; j <= nv; j++) {
      const vv = uv0 + (uv1 - uv0) * (j / nv);
      for (let i = 0; i <= nu; i++) {
        const uu = i * du;
        const p = f(uu, vv);
        // normal from finite differences (seam vertices get identical normals)
        const a = f(uu + e, vv), b = f(uu - e, vv);
        const vp = Math.min(uv1, vv + e), vm = Math.max(uv0, vv - e);
        const c2 = f(uu, vp), d2 = f(uu, vm);
        const tu = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], tv = [c2[0] - d2[0], c2[1] - d2[1], c2[2] - d2[2]];
        let n = [tu[1] * tv[2] - tu[2] * tv[1], tu[2] * tv[0] - tu[0] * tv[2], tu[0] * tv[1] - tu[1] * tv[0]];
        if (o.flip) n = [-n[0], -n[1], -n[2]];
        if (Math.hypot(n[0], n[1], n[2]) < 1e-12) n = o.pole ? o.pole(uu, vv, p) : [0, 1, 0];
        const tu2 = reg[0] + PAD + (reg[2] - reg[0] - 2 * PAD) * (o.uRep ? (uu * o.uRep) % 1.0001 : uu);
        const tv2 = reg[1] + PAD + (reg[3] - reg[1] - 2 * PAD) * (j / nv);
        this.v(p, n, tu2, 1 - tv2, o.col(uu, vv, p), o.w(uu, vv, p));
      }
    }
    const W = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * W + i, b = a + 1, c = a + W, d = c + 1;
      if (o.flip) { this.I.push(a, b, c, b, d, c); } else { this.I.push(a, c, b, b, c, d); }
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.SW, 4));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
    return g;
  }
}

// ------------------------------------------------------------------ helpers
const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));
const lerp = (a, b, t) => a + (b - a) * t;
const _c = new THREE.Color();
const C = (hex) => new THREE.Color(hex);
function noise3(x, y, z) { // cheap smooth-ish value noise for cloth wrinkles
  return Math.sin(x * 1.7 + Math.sin(y * 2.3 + z * 1.1)) * Math.sin(y * 1.3 + Math.cos(z * 1.9 + x * 0.7)) * Math.sin(z * 2.1 + x * 0.6);
}
// interpolate a profile [{y, ...numbers}] at height y (piecewise smooth)
function prof(rings, y) {
  if (y >= rings[0].y) return rings[0];
  const L = rings[rings.length - 1];
  if (y <= L.y) return L;
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i], b = rings[i + 1];
    if (y <= a.y && y >= b.y) {
      const t = (a.y - y) / (a.y - b.y), s = t * t * (3 - 2 * t);
      const o = { y };
      for (const k in a) if (k !== 'y' && typeof a[k] === 'number') o[k] = lerp(a[k], b[k] ?? a[k], s);
      return o;
    }
  }
  return L;
}
// tube along -y with elliptical (front/back asymmetric) cross-sections from a profile
function tubeFn(rings, y0, y1, ox = 0, oz = 0, wrinkle = 0, bulge = null, sq = 1) {
  return (u, v) => {
    const y = lerp(y0, y1, v), r = prof(rings, y);
    const a = u * TAU;
    let s = Math.sin(a), c = Math.cos(a);
    if (sq !== 1) { s = Math.sign(s) * Math.abs(s) ** sq; c = Math.sign(c) * Math.abs(c) ** sq; }
    let k = 1;
    if (wrinkle) k += wrinkle * noise3(s * 3 + ox * 40, y * 34, c * 3);
    if (bulge) k += bulge(a, y, r);
    const rz = c >= 0 ? (r.zf ?? r.rz) : (r.zb ?? r.rz);
    return [ox + (r.cx || 0) + s * r.rx * k, y, oz + (r.cz || 0) + c * rz * k];
  };
}
const W1 = (b) => [[BI[b], 1]];
const W2 = (a, b, t) => [[BI[a], 1 - t], [BI[b], t]];

// ------------------------------------------------------------------ the look → mesh
// look: { gender 'm'|'f', age 'child'|'teen'|'adult'|'senior', build 'slim'|'average'|'heavy'|'athletic',
//   skin, hair, eye, hairStyle, beard, beardStyle, top, sleeves, shirt, jacket, vest, tie, bottom, pants, shorts,
//   dress, shoes, shoeStyle, hat, cap, glasses, glassesStyle, watch, necklace, earrings, bag, backpack,
//   headphones, mask, emblem, emblem2, belt, stripe, print }
export function buildHumanGeometry(L, lod = 0) {
  const M = new Mesh();
  const female = L.gender === 'f';
  const senior = L.age === 'senior', child = L.age === 'child';
  const B = L.build || 'average';
  const bw = { slim: 0.9, average: 1, heavy: 1.2, athletic: 1.05 }[B] || 1;
  const belly = B === 'heavy' ? 0.05 : senior && !female ? 0.02 : 0;
  const shoulder = (female ? 0.9 : 1) * (B === 'athletic' ? 1.08 : 1);
  const armK = (female ? 0.86 : 1) * ({ slim: 0.9, average: 1, heavy: 1.2, athletic: 1.12 }[B] || 1) * (child ? 1.08 : 1);
  const legK = (female ? 1.02 : 1) * ({ slim: 0.9, average: 1, heavy: 1.18, athletic: 1.06 }[B] || 1);
  const hi = lod === 0;
  const skin = C(L.skin || '#e0ac85');
  const skinDark = skin.clone().multiplyScalar(0.86), skinLip = skin.clone().lerp(C(female ? '#b5485a' : '#9a4a44'), 0.45);
  const hairC = C(L.hair || '#2a1d14');
  const top = C(L.jacket || L.shirt || '#ffffff'), shirtC = C(L.shirt || '#ffffff'), pantsC = C(L.pants || '#24324a');
  const shoeC = C(L.shoes || '#1a1a1a');
  const topStyle = L.top || (L.jacket ? 'jacket' : 'tee');
  const swim = topStyle === 'swim' || topStyle === 'bare';
  const longSleeve = L.sleeves === 'long' || topStyle === 'suit' || topStyle === 'jacket' || topStyle === 'hoodie' || topStyle === 'sweater';
  const sleeveless = topStyle === 'tank' || swim || L.sleeves === 'none';
  const bottom = L.dress ? 'dress' : L.bottom || (L.shorts ? 'shorts' : 'pants');
  const pantsReg = bottom === 'jeans' ? 'denim' : bottom === 'leggings' ? 'knit' : 'fabric';
  const topReg = topStyle === 'sweater' || topStyle === 'hoodie' ? 'knit' : topStyle === 'blouse' ? 'silk' : 'fabric';
  const wr = hi ? 0.012 : 0; // cloth wrinkle amplitude

  // --- torso: one tube, coloured by garment zones (pants below the waist, top above, skin at the neckline)
  const tR = female ? [
    { y: 1.49, rx: 0.052, rz: 0.05, zf: 0.05, zb: 0.05, cz: -0.012 },
    { y: 1.465, rx: 0.1, rz: 0.062, zf: 0.06, zb: 0.07, cz: -0.012 },
    { y: 1.43, rx: 0.178, rz: 0.08, zf: 0.076, zb: 0.086, cz: -0.01 },
    { y: 1.38, rx: 0.165 * bw, rz: 0.09, zf: 0.09, zb: 0.088, cz: -0.006 },
    { y: 1.28, rx: 0.15 * bw, rz: 0.1, zf: 0.135 * (B === 'heavy' ? 1.12 : 1), zb: 0.095, cz: 0 },
    { y: 1.2, rx: 0.135 * bw, rz: 0.09, zf: 0.1 + belly, zb: 0.09, cz: 0 },
    { y: 1.1, rx: 0.13 * bw, rz: 0.088, zf: 0.09 + belly, zb: 0.09, cz: 0 },
    { y: 1.0, rx: 0.172 * bw, rz: 0.1, zf: 0.1 + belly * 0.6, zb: 0.125, cz: 0 },
    { y: 0.92, rx: 0.17 * bw, rz: 0.1, zf: 0.095, zb: 0.12, cz: -0.005 },
    { y: 0.86, rx: 0.1, rz: 0.075, zf: 0.07, zb: 0.08, cz: -0.005 },
    { y: 0.84, rx: 0.04, rz: 0.03, zf: 0.03, zb: 0.03, cz: -0.005 },
  ] : [
    { y: 1.5, rx: 0.06, rz: 0.056, zf: 0.056, zb: 0.056, cz: -0.012 },
    { y: 1.47, rx: 0.115, rz: 0.068, zf: 0.064, zb: 0.075, cz: -0.012 },
    { y: 1.43, rx: 0.19 * shoulder, rz: 0.085, zf: 0.08, zb: 0.09, cz: -0.01 },
    { y: 1.38, rx: 0.186 * shoulder * bw, rz: 0.1, zf: 0.1, zb: 0.098, cz: -0.006 },
    { y: 1.28, rx: 0.17 * bw * (B === 'athletic' ? 1.05 : 1), rz: 0.11, zf: 0.118 * (B === 'athletic' ? 1.06 : 1) + belly * 0.4, zb: 0.105, cz: 0 },
    { y: 1.18, rx: 0.155 * bw, rz: 0.1, zf: 0.105 + belly, zb: 0.1, cz: 0 },
    { y: 1.08, rx: 0.15 * bw, rz: 0.1, zf: 0.1 + belly * 1.2, zb: 0.1, cz: 0 },
    { y: 1.0, rx: 0.162 * bw, rz: 0.1, zf: 0.1 + belly * 0.7, zb: 0.112, cz: 0 },
    { y: 0.92, rx: 0.158 * bw, rz: 0.1, zf: 0.095, zb: 0.112, cz: -0.005 },
    { y: 0.86, rx: 0.1, rz: 0.075, zf: 0.072, zb: 0.08, cz: -0.005 },
    { y: 0.84, rx: 0.04, rz: 0.03, zf: 0.03, zb: 0.03, cz: -0.005 },
  ];
  if (child) for (const r of tR) { r.rx *= 0.96; }
  const waistY = bottom === 'dress' ? 0.8 : 1.0, untucked = topStyle !== 'suit' && topStyle !== 'shirt' && !swim ? 0.95 : 0.99;
  const neckDepth = topStyle === 'tank' ? 0.11 : topStyle === 'blouse' || topStyle === 'vneck' ? 0.08 : topStyle === 'suit' || topStyle === 'shirt' || topStyle === 'hoodie' || topStyle === 'sweater' ? -0.02 : 0.035;
  const torsoCol = (u, v, p) => {
    const y = p[1], front = Math.cos(u * TAU), side = Math.sin(u * TAU);
    if (swim) {
      if (y < 1.0 && y > 0.86) return bottom === 'bikini' || female ? pantsC : pantsC;
      if (female && y > 1.2 && y < 1.33 && (front > 0.1 || Math.abs(side) > 0.8)) return shirtC;
      return skin;
    }
    // neckline
    if (y > 1.455 - neckDepth * Math.max(0, front) * (topStyle === 'vneck' || topStyle === 'blouse' || topStyle === 'suit' ? (1 - Math.abs(side) * 2.2) : 1)) {
      if (topStyle === 'suit' && front > 0.6 && Math.abs(side) < 0.08 && y < 1.45) return C(L.tie || '#7a1020');
      return y > 1.44 || topStyle === 'tank' ? skin : topStyle === 'suit' ? shirtC : skin;
    }
    if (y < waistY || (y < untucked && bottom !== 'dress')) {
      if (L.belt && y > 0.975 && y < 1.005) return C(L.belt);
      return bottom === 'dress' ? shirtC : pantsC;
    }
    if (topStyle === 'tank' && Math.abs(side) > 0.88 && y > 1.32) return skin;
    if (topStyle === 'suit' || topStyle === 'jacket') {
      // open jacket front: shirt / tie in a V
      const open = 0.05 + (y - 1.08) * 0.35;
      if (front > 0.7 && Math.abs(side) < open && y > 1.08) { if (topStyle === 'suit' && Math.abs(side) < 0.025) return C(L.tie || '#7a1020'); return shirtC; }
      return top;
    }
    if (topStyle === 'hivis' && ((y > 1.12 && y < 1.15) || (y > 1.3 && y < 1.33))) return C('#d8d8d8');
    if (L.vest && y > 1.06 && y < 1.41) return C(L.vest);
    if (L.emblem && front > 0.75 && Math.abs(y - 1.3) < 0.065 && Math.abs(side) < 0.36) return Math.abs(y - 1.3) < 0.03 && Math.abs(side) < 0.16 ? C(L.emblem2 || '#ffffff') : C(L.emblem);
    if (L.print && front > 0.8 && Math.abs(y - 1.3) < 0.04 && Math.abs(side) < 0.25) return C(L.print);
    if (topStyle === 'hoodie' && front > 0.75 && y > 1.06 && y < 1.16 && Math.abs(side) < 0.4) return top.clone().multiplyScalar(0.85);
    return top;
  };
  const torsoW = (u, v, p) => {
    const y = p[1];
    if (y > 1.455) return W2('chest', 'neck', smooth(1.455, 1.5, y));
    if (y > 1.36) { const sd = Math.sin(u * TAU), k = smooth(0.6, 0.95, Math.abs(sd)) * 0.45 * smooth(1.36, 1.43, y); if (k > 0.01) return [[BI.chest, 1 - k], [BI[sd > 0 ? 'armL' : 'armR'], k]]; return W1('chest'); }
    if (y > 1.27) return W1('chest');
    if (y > 1.13) return W2('spine', 'chest', smooth(1.15, 1.27, y));
    if (y > 0.99) return W2('hips', 'spine', smooth(1.0, 1.12, y));
    // lower pelvis follows the thighs a little at the sides
    const s = Math.sin(u * TAU);
    if (y < 0.94 && Math.abs(s) > 0.5) return [[BI.hips, 0.75], [BI[s > 0 ? 'legL' : 'legR'], 0.25]];
    return W1('hips');
  };
  const bustBulge = female ? (a, y) => { const s = Math.sin(a), c = Math.cos(a); if (c <= 0) return 0; return 0.11 * gauss(y - 1.27, 0.05) * gauss(Math.abs(s) - 0.42, 0.25) * c; } : null;
  M.patch(hi ? 22 : 10, hi ? 20 : 9, tubeFn(tR, 1.5, 0.84, 0, 0, wr * 0.6, bustBulge, 0.8), {
    reg: topReg, col: torsoCol, w: torsoW, pole: () => [0, -1, 0],
  });
  // shirt hem over the trousers, belt line
  if (!swim && bottom !== 'dress' && hi && untucked < 0.99) {
    M.patch(18, 1, (u, v) => { const r = prof(tR, untucked), a = u * TAU, rz = Math.cos(a) >= 0 ? r.zf : r.zb; const k = 1.045 + v * 0.01; return [Math.sin(a) * r.rx * k, untucked + 0.012 - v * 0.016, (r.cz || 0) + Math.cos(a) * rz * k]; }, { reg: topReg, col: () => top, w: () => W2('hips', 'spine', 0.4) });
  }
  // shirt collar / hood
  if (hi && (topStyle === 'shirt' || topStyle === 'suit' || topStyle === 'polo')) {
    M.patch(14, 2, (u, v) => { const a = u * TAU; const r = 0.068 + v * 0.012; return [Math.sin(a) * r, 1.47 + v * 0.03 - Math.max(0, Math.cos(a)) * 0.03 * v, -0.012 + Math.cos(a) * r * 0.95]; }, { reg: 'fabric', col: () => shirtC, w: () => W2('chest', 'neck', 0.6) });
  }
  if (hi && topStyle === 'hoodie') {
    M.patch(14, 3, (u, v) => { const a = Math.PI * 0.45 + u * Math.PI * 1.1; const r = 0.1 + v * 0.03; return [Math.sin(a) * r, 1.47 + v * 0.05, -0.02 + Math.cos(a) * r * 1.1]; }, { reg: 'knit', col: () => top.clone().multiplyScalar(0.9), w: () => W1('chest') });
  }

  // --- neck
  const nr = female ? 0.045 : 0.053;
  M.patch(hi ? 12 : 6, 3, (u, v) => { const a = u * TAU, y = lerp(1.58, 1.44, v); const k = 1 + (y > 1.53 ? 0.12 * smooth(1.53, 1.58, y) : 0); return [Math.sin(a) * nr * k, y, -0.01 + Math.cos(a) * nr * 0.95 * k + (female ? 0 : 0.006 * gauss(Math.sin(a), 0.3) * gauss(y - 1.5, 0.02) * Math.max(0, Math.cos(a)))]; }, {
    reg: 'skin', col: (u, v, p) => (topStyle === 'hoodie' || topStyle === 'sweater' || topStyle === 'suit' || topStyle === 'shirt') && p[1] < 1.485 ? (topStyle === 'suit' || topStyle === 'shirt' ? shirtC : top) : skin,
    w: (u, v, p) => p[1] > 1.55 ? W2('neck', 'head', smooth(1.55, 1.6, p[1])) : p[1] < 1.47 ? W2('chest', 'neck', smooth(1.44, 1.47, p[1])) : W1('neck'),
  });

  // --- head
  buildHead(M, L, hi, { skin, skinDark, skinLip, hairC, female, senior, child });

  // --- arms
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1, ax = REST['arm' + s][0], ay = REST['arm' + s][1];
    const sleeveEnd = sleeveless ? ay + 0.06 : longSleeve ? REST['hand' + s][1] + 0.025 : ay - 0.14;
    const sleeveC = topStyle === 'suit' || topStyle === 'jacket' ? top : top;
    const aR = [
      { y: ay + 0.012, rx: 0.022 * armK, rz: 0.024 * armK },
      { y: ay + 0.002, rx: 0.044 * armK, rz: 0.046 * armK },
      { y: ay - 0.015, rx: 0.053 * armK, rz: 0.053 * armK },
      { y: ay - 0.09, rx: 0.047 * armK, rz: 0.05 * armK },
      { y: ay - 0.18, rx: 0.043 * armK, rz: 0.046 * armK },
      { y: ay - 0.27, rx: 0.038 * armK, rz: 0.037 * armK },
      { y: ay - 0.3, rx: 0.037 * armK, rz: 0.039 * armK },
      { y: ay - 0.36, rx: 0.04 * armK, rz: 0.041 * armK },
      { y: ay - 0.45, rx: 0.033 * armK, rz: 0.032 * armK },
      { y: ay - 0.525, rx: 0.026 * armK, rz: 0.021 * armK },
      { y: ay - 0.55, rx: 0.025 * armK, rz: 0.02 * armK },
    ];
    const clothK = (y) => (y > sleeveEnd ? 1.07 + (topStyle === 'suit' || topStyle === 'jacket' ? 0.08 : 0) : 1);
    const armW = (u, v, p) => {
      const y = p[1];
      if (y > ay - 0.02) return [[BI['clav' + s], 0.35 * smooth(ay - 0.02, ay + 0.05, y)], [BI['arm' + s], 1 - 0.35 * smooth(ay - 0.02, ay + 0.05, y)]];
      if (y > ay - 0.25) return W1('arm' + s);
      if (y > ay - 0.33) return W2('arm' + s, 'fore' + s, smooth(ay - 0.25, ay - 0.33, y));
      if (y > ay - 0.5) return W1('fore' + s);
      return W2('fore' + s, 'hand' + s, smooth(ay - 0.5, ay - 0.55, y));
    };
    // two segments split at the sleeve end so the cloth and the skin get their own texture regions
    const segs = sleeveless ? [[ay + 0.012, ay - 0.55, 'skin']] : [[ay + 0.012, sleeveEnd, topReg], [sleeveEnd, ay - 0.55, 'skin']];
    for (const [y0, y1, reg] of segs) {
      if (y0 - y1 < 0.005) continue;
      const nseg = Math.max(2, Math.round(((y0 - y1) / 0.6) * (hi ? 14 : 6)));
      M.patch(hi ? 10 : 6, nseg, (u, v) => {
        const y = lerp(y0, y1, v), r = prof(aR, y), a = u * TAU, k = clothK(y + 1e-4) * (reg === 'skin' ? 1 : 1 + wr * noise3(Math.sin(a) * 2, y * 30, Math.cos(a) * 2 + sx));
        return [ax + Math.sin(a) * r.rx * k * sx, y, Math.cos(a) * r.rz * k];
      }, { reg, col: (u, v, p) => (reg === 'skin' ? skin : sleeveC), w: armW });
    }
    // sleeve hem
    if (!sleeveless && hi) M.patch(10, 1, (u, v) => { const r = prof(aR, sleeveEnd), a = u * TAU, k = clothK(sleeveEnd + 1e-3) + 0.03; return [ax + Math.sin(a) * r.rx * k * sx, sleeveEnd + 0.006 - v * 0.012, Math.cos(a) * r.rz * k]; }, { reg: topReg, col: () => sleeveC.clone().multiplyScalar(0.92), w: armW });
    // watch on the left wrist
    if (L.watch && s === 'L') {
      const wy = REST.handL[1] + 0.035;
      M.patch(hi ? 10 : 5, 1, (u, v) => { const a = u * TAU; return [ax + Math.sin(a) * 0.03 * armK, wy + 0.008 - v * 0.016, Math.cos(a) * 0.025 * armK]; }, { reg: 'leather', col: () => C(L.watch), w: () => W1('foreL') });
      if (hi) M.patch(6, 2, (u, v) => { const a = u * TAU, r = 0.011 * (1 - v); return [ax + 0.031 * armK + v * 0.002, wy + Math.sin(a) * r, Math.cos(a) * r]; }, { reg: 'metal', col: () => C('#d9d9d9'), w: () => W1('foreL') });
    }
    buildHand(M, s, hi, skin, armK, L);
  }

  // --- legs, trousers / shorts / skirt
  const hemY = bottom === 'shorts' || bottom === 'trunks' ? 0.66 : bottom === 'capri' ? 0.32 : bottom === 'dress' || bottom === 'skirt' || swim || bottom === 'bikini' ? 99 : 0.1;
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1, lx = REST['leg' + s][0];
    const lR = [
      { y: 0.99, rx: 0.088 * legK, rz: 0.09 * legK, zf: 0.085 * legK, zb: 0.105 * legK },
      { y: 0.9, rx: 0.088 * legK, rz: 0.09 * legK, zf: 0.088 * legK, zb: 0.098 * legK },
      { y: 0.78, rx: 0.077 * legK, rz: 0.08 * legK, zf: 0.08 * legK, zb: 0.08 * legK },
      { y: 0.62, rx: 0.064 * legK, rz: 0.065 * legK, zf: 0.066 * legK, zb: 0.062 * legK },
      { y: 0.5, rx: 0.052 * legK, rz: 0.052 * legK, zf: 0.056 * legK, zb: 0.05 * legK },
      { y: 0.44, rx: 0.05 * legK, rz: 0.05 * legK, zf: 0.05 * legK, zb: 0.058 * legK },
      { y: 0.36, rx: 0.051 * legK, rz: 0.054 * legK, zf: 0.046 * legK, zb: 0.064 * legK },
      { y: 0.24, rx: 0.04 * legK, rz: 0.042 * legK, zf: 0.04 * legK, zb: 0.045 * legK },
      { y: 0.12, rx: 0.031, rz: 0.031, zf: 0.031, zb: 0.032 },
      { y: 0.07, rx: 0.03, rz: 0.03, zf: 0.03, zb: 0.03 },
    ];
    const legW = (u, v, p) => {
      const y = p[1];
      if (y > 0.88) return W2('leg' + s, 'hips', smooth(0.88, 0.99, y) * 0.55);
      if (y > 0.53) return W1('leg' + s);
      if (y > 0.45) return W2('leg' + s, 'shin' + s, smooth(0.53, 0.45, y));
      if (y > 0.11) return W1('shin' + s);
      return W2('shin' + s, 'foot' + s, smooth(0.11, 0.07, y));
    };
    const clothed = (y) => y > hemY && hemY < 50;
    const pk = (y) => (clothed(y) ? 1.08 + (bottom === 'jeans' ? 0.02 : 0) : 1);
    const segs = hemY < 50 && hemY > 0.08 ? [[0.99, hemY, pantsReg], [hemY, 0.07, 'skin']] : hemY >= 50 ? [[0.99, 0.07, 'skin']] : [[0.99, 0.07, pantsReg]];
    for (const [y0, y1, reg] of segs) {
      const nseg = Math.max(2, Math.round(((y0 - y1) / 0.92) * (hi ? 18 : 7)));
      M.patch(hi ? 12 : 6, nseg, (u, v) => {
        const y = lerp(y0, y1, v), r = prof(lR, y), a = u * TAU, sn = Math.sin(a), cs = Math.cos(a);
        const k = pk(y + 1e-4) * (reg === 'skin' ? 1 : 1 + wr * 1.3 * noise3(sn * 2 + sx, y * 22, cs * 2)), rz = cs >= 0 ? r.zf : r.zb;
        // flatten the inner thigh a little so the legs do not merge
        const inner = sn * sx < 0 ? 0.9 : 1;
        return [lx + sn * r.rx * k * inner, y, cs * rz * k];
      }, {
        reg, w: legW,
        col: (u, v, p) => {
          if (reg === 'skin') return L.tights && p[1] > 0.08 ? C(L.tights) : skin;
          if (L.stripe && Math.abs(Math.sin(u * TAU) * sx - 1) < 0.08) return C(L.stripe);
          return pantsC;
        },
      });
    }
    if (hemY < 50 && hemY > 0.08 && hi) M.patch(12, 1, (u, v) => { const r = prof(lR, hemY), a = u * TAU, k = pk(hemY + 1e-3) + 0.035, rz = Math.cos(a) >= 0 ? r.zf : r.zb; return [lx + Math.sin(a) * r.rx * k, hemY + 0.008 - v * 0.016, Math.cos(a) * rz * k]; }, { reg: pantsReg, col: () => pantsC.clone().multiplyScalar(0.9), w: legW });
    buildFoot(M, s, hi, skin, shoeC, L.shoeStyle || 'sneakers', L);
  }
  // skirt / dress: a flared cone following both thighs
  if (bottom === 'dress' || bottom === 'skirt') {
    const top0 = bottom === 'dress' ? 1.02 : 1.02, hem = L.long ? 0.22 : 0.5;
    M.patch(hi ? 22 : 10, hi ? 7 : 3, (u, v) => {
      const y = lerp(top0, hem, v), a = u * TAU, r = prof(tR, Math.max(0.92, y));
      const flare = 1 + v * 0.55 + (hi ? 0.04 * Math.sin(a * 9) * v : 0);
      return [Math.sin(a) * r.rx * 1.06 * flare, y, (r.cz || 0) + Math.cos(a) * (Math.cos(a) >= 0 ? r.zf : r.zb) * 1.06 * flare];
    }, {
      reg: bottom === 'dress' ? topReg : 'fabric', col: () => (bottom === 'dress' ? shirtC : pantsC).clone().multiplyScalar(0.98),
      w: (u, v) => { const s = Math.sin(u * TAU), t = smooth(0.05, 0.9, v); return [[BI.hips, 1 - t], [BI.legL, t * Math.max(0.01, 0.5 + s * 0.5)], [BI.legR, t * Math.max(0.01, 0.5 - s * 0.5)]]; },
    });
  }

  // --- accessories
  if (L.necklace && hi) M.patch(12, 1, (u, v) => { const a = u * TAU; const r = nr * 1.12 + v * 0.004; return [Math.sin(a) * r, 1.455 - Math.max(0, Math.cos(a)) * 0.03, -0.01 + Math.cos(a) * r]; }, { reg: 'metal', col: () => C(L.necklace), w: () => W1('neck') });
  if (L.backpack) {
    const bp = C(L.backpack);
    M.patch(hi ? 10 : 6, hi ? 6 : 3, (u, v) => { const a = u * TAU, y = lerp(1.42, 1.08, v), e = Math.sin(v * Math.PI) ** 0.3; return [Math.sin(a) * 0.15 * e, y, -0.2 + Math.cos(a) * 0.07 * e]; }, { reg: 'fabric', col: () => bp, w: () => W1('chest') });
    if (hi) for (const sx of [1, -1]) M.patch(5, 6, (u, v) => { const a = u * TAU, y = lerp(1.44, 1.1, v), z = lerp(-0.02, 0.1, Math.sin(v * Math.PI)) - 0.03; return [sx * (0.1 - v * 0.02) + Math.sin(a) * 0.012, y, z + Math.cos(a) * 0.006 + (v < 0.2 ? -0.06 * (1 - v / 0.2) : 0)]; }, { reg: 'fabric', col: () => bp.clone().multiplyScalar(0.8), w: () => W1('chest') });
  }
  if (L.bag) {
    const bg = C(L.bag);
    // strap across the chest from the right shoulder to the left hip
    if (hi) M.patch(5, 10, (u, v) => { const a = u * TAU; const x = lerp(-0.12, 0.17, v), y = lerp(1.43, 0.98, v), front = 0.105 + 0.03 * Math.sin(v * Math.PI); return [x + Math.sin(a) * 0.01, y, front + Math.cos(a) * 0.004]; }, { reg: 'leather', col: () => bg, w: (u, v) => (v < 0.6 ? W1('chest') : W2('chest', 'spine', (v - 0.6) / 0.4)) });
    M.patch(hi ? 8 : 4, hi ? 4 : 2, (u, v) => { const a = u * TAU, e = Math.sin(v * Math.PI) ** 0.25; return [0.2 + Math.sin(a) * 0.035 * e, lerp(1.04, 0.86, v), 0.03 + Math.cos(a) * 0.1 * e]; }, { reg: 'leather', col: () => bg, w: () => W1('hips') });
  }
  if (L.headphones && hi) {
    const hp = C(L.headphones);
    M.patch(5, 12, (u, v) => { const a = u * TAU, t = lerp(-1.25, 1.25, v); return [Math.sin(t) * 0.092 + Math.sin(a) * 0.007, 1.65 + Math.cos(t) * 0.115, 0.0 + Math.cos(a) * 0.012]; }, { reg: 'plain', col: () => hp, w: () => W1('head') });
    for (const sx of [1, -1]) M.patch(8, 3, (u, v) => { const a = u * TAU, r = 0.03 * Math.sin(0.2 + v * 2.7); return [sx * (0.082 + v * 0.024), 1.64 + Math.cos(a) * r, -0.005 + Math.sin(a) * r * 1.2]; }, { reg: 'plain', col: () => hp.clone().multiplyScalar(0.6), w: () => W1('head') });
  }
  return M.build();
}

// ------------------------------------------------------------------ head
function headShape(L, female, child) {
  const rx = female ? 0.072 : 0.077, ry = female ? 0.101 : 0.106, rz = female ? 0.093 : 0.098;
  const jaw = female ? 0.27 : L.age === 'senior' ? 0.22 : 0.19, chin = female ? 0.03 : 0.045;
  const nose = (L.nose || 1) * (female ? 0.9 : 1);
  const cx = 0, cy = REST.head[1] + 0.086, cz = REST.head[2] + 0.004;
  const ML = Math.PI / 2 + 0.66; // mouth line
  // direction -> surface point (sculpted ellipsoid)
  return (lon, lat, grow = 0) => {
    lon = Math.atan2(Math.sin(lon), Math.cos(lon)); // -PI..PI, 0 = straight ahead
    const sl = Math.sin(lat), d = [sl * Math.sin(lon), Math.cos(lat), sl * Math.cos(lon)];
    let x = d[0] * rx, y = d[1] * ry, z = d[2] * rz;
    if (d[1] < 0) { const k = smooth(0, -0.95, d[1]); x *= 1 - jaw * k; if (d[2] > 0) z *= 1 - 0.1 * k * (1 - d[2]); }
    if (d[2] > 0.3) z *= 1 - 0.07 * (d[2] - 0.3);
    if (d[2] < -0.2 && d[1] > -0.3) { x *= 1.03; z *= 1.05; y *= 1.01; }
    const eyeLat = Math.PI / 2 - 0.02;
    let k = 1;
    if (grow < 0.02) {
      for (const e of [0.44, -0.44]) {
        k -= 0.1 * gauss((lon - e) / 0.2, 1) * gauss((lat - eyeLat) / 0.12, 1); // eye sockets
        k += 0.04 * gauss((lon - e) / 0.3, 1) * gauss((lat - (eyeLat - 0.25)) / 0.07, 1); // brow ridge
        k += 0.035 * gauss((lon - e * 1.75) / 0.25, 1) * gauss((lat - (eyeLat + 0.27)) / 0.12, 1); // cheekbones
        if (!female) k += 0.03 * gauss((Math.abs(lon) - 1.15) / 0.25, 1) * gauss((lat - (Math.PI / 2 + 0.85)) / 0.2, 1); // jaw angle
      }
      // nose: a ridge from the brow down to a rounded tip, with nostril wings
      const t = (lat - (Math.PI / 2 - 0.12)) / 0.5;
      if (t > 0 && t < 1.15 && Math.abs(lon) < 0.45) {
        const w = lerp(0.055, 0.15, Math.min(1, t)), h = lerp(0.06, 0.3, Math.min(1, t) ** 1.5) * nose;
        k += h * gauss(lon / w, 1) * smooth(0, 0.1, t) * (1 - smooth(0.92, 1.12, t));
        k += 0.07 * nose * gauss((Math.abs(lon) - 0.17) / 0.06, 1) * gauss((t - 0.9) / 0.08, 1);
      }
      k += 0.05 * gauss(lon / 0.4, 1) * gauss((lat - (Math.PI / 2 + 0.55)) / 0.15, 1); // upper jaw / philtrum
      k -= 0.022 * gauss(lon / 0.3, 1) * gauss((lat - ML) / 0.035, 1); // mouth line
      k += chin * gauss(lon / 0.35, 1) * gauss((lat - (Math.PI / 2 + 0.98)) / 0.13, 1); // chin
    }
    if (child) { y *= 0.97; z *= 0.97; }
    k += grow;
    return [cx + x * k, cy + y * k, cz + z * k];
  };
}
function buildHead(M, L, hi, cols) {
  const { skin, skinDark, skinLip, hairC, female, senior, child } = cols;
  const H = headShape(L, female, child);
  const beardSt = L.beard ? (L.beardStyle || 'full') : null;
  const beardC = L.beard ? C(L.beard) : null;
  const jawW = (lon, lat) => {
    const t = smooth(Math.PI / 2 + 0.69, Math.PI / 2 + 0.88, lat) * smooth(1.5, 0.6, Math.abs(lon));
    return t > 0.01 ? [[BI.head, 1 - t], [BI.jaw, t]] : W1('head');
  };
  const headCol = (lon, lat) => {
    let c = skin;
    const front = Math.cos(lon);
    // cheeks a touch warmer, under-eye a touch darker
    if (front > 0.4 && Math.abs(lat - (Math.PI / 2 + 0.25)) < 0.14 && Math.abs(Math.abs(lon) - 0.6) < 0.25) c = skin.clone().lerp(C('#d9776b'), 0.1);
    if (beardSt && front > -0.2 && lat > Math.PI / 2 + 0.5) {
      const area = beardSt === 'goatee' ? Math.abs(lon) < 0.35 : beardSt === 'mustache' ? Math.abs(lon) < 0.42 && lat < Math.PI / 2 + 0.66 : Math.abs(lon) < 1.45;
      if (area) c = skin.clone().lerp(beardC, beardSt === 'stubble' ? 0.32 : 0.55);
    }
    if (L.mask && front > 0.2 && Math.abs(lat - (Math.PI / 2 - 0.02)) < 0.13) c = C(L.mask);
    return c;
  };
  const nu = hi ? 28 : 12, nv = hi ? 20 : 9;
  M.patch(nu, nv, (u, v) => H((u - 0.5) * TAU + Math.PI, v * Math.PI * 0.999 + 0.0005), {
    reg: 'skin', pole: (u, v) => [0, v < 0.5 ? 1 : -1, 0],
    col: (u, v) => headCol((u - 0.5) * TAU + Math.PI, v * Math.PI),
    w: (u, v, p) => { const lat = v * Math.PI, lon = (u - 0.5) * TAU + Math.PI; if (lat > 2.35 && Math.cos(lon) < 0.3) return [[BI.head, 0.7], [BI.neck, 0.3]]; return jawW(Math.atan2(Math.sin(lon), Math.cos(lon)), lat); },
  });
  const h = REST.head;
  // ears
  for (const sx of [1, -1]) {
    M.patch(hi ? 10 : 5, hi ? 7 : 3, (u, v) => {
      const a = u * TAU, lat = v * Math.PI, r = [0.008, 0.029, 0.018];
      const cup = v > 0.15 && v < 0.85 ? -0.006 * Math.sin(a) ** 2 : 0;
      const x = Math.sin(lat) * Math.cos(a) * r[0] + cup, y = Math.cos(lat) * r[1], z = Math.sin(lat) * Math.sin(a) * r[2];
      const zz = z - y * 0.18;
      return [sx * (0.076 + (female ? -0.003 : 0) + Math.abs(x) * (x > 0 ? 1 : 0.4)), h[1] + 0.082 + y, h[2] - 0.006 + zz];
    }, { reg: 'skin', col: (u, v) => (Math.cos(u * TAU) > 0.3 && v > 0.2 && v < 0.8 ? skinDark : skin), w: () => W1('head'), flip: sx < 0 });
    if (L.earrings && hi) M.patch(6, 4, (u, v) => { const a = u * TAU, lat = v * Math.PI, r = 0.0045; return [sx * 0.08 + Math.sin(lat) * Math.cos(a) * r, h[1] + 0.05 + Math.cos(lat) * r, h[2] + 0.004 + Math.sin(lat) * Math.sin(a) * r]; }, { reg: 'metal', col: () => C(L.earrings), w: () => W1('head') });
  }
  // eyes: sclera, iris, pupil
  const irisC = C(L.eye || '#5a3b22');
  for (const s of ['L', 'R']) {
    const e = REST['eye' + s];
    const r = 0.0118;
    M.patch(hi ? 14 : 6, hi ? 10 : 4, (u, v) => { const a = u * TAU, lat = v * Math.PI; return [e[0] + Math.sin(lat) * Math.sin(a) * r, e[1] + Math.cos(lat) * r, e[2] + Math.sin(lat) * Math.cos(a) * r]; }, {
      reg: 'eye', pole: (u, v) => [0, v < 0.5 ? 1 : -1, 0],
      col: (u, v) => {
        const a = u * TAU, lat = v * Math.PI;
        const fz = Math.sin(lat) * Math.cos(a), ang = Math.acos(Math.min(1, Math.max(-1, fz)));
        if (ang < 0.21) return C('#050505');
        if (ang < 0.47) return irisC.clone().multiplyScalar(ang > 0.42 ? 0.55 : 0.85 + 0.3 * Math.sin(a * 13) * 0.25);
        return C(ang < 0.8 ? '#f2eeea' : '#e9d9d4');
      },
      w: () => W1('eye' + s),
    });
    if (hi) {
      // upper lid (rotates down to blink), lower lid, lash line
      const lr = r * 1.1;
      M.patch(12, 4, (u, v) => { const a = (u - 0.5) * Math.PI * 1.25, lat = v * 1.12; return [e[0] + Math.sin(lat) * Math.sin(a) * lr, e[1] + Math.cos(lat) * lr, e[2] + Math.sin(lat) * Math.cos(a) * lr]; }, {
        reg: 'skin', col: (u, v) => (v > 0.8 ? C('#1a1210') : skinDark), w: () => W1('lid' + s), pole: () => [0, 1, 0],
      });
      M.patch(10, 2, (u, v) => { const a = (u - 0.5) * Math.PI * 1.1, lat = Math.PI - 0.62 + v * 0.62; return [e[0] + Math.sin(lat) * Math.sin(a) * lr, e[1] + Math.cos(lat) * lr, e[2] + Math.sin(lat) * Math.cos(a) * lr]; }, {
        reg: 'skin', col: () => skinDark, w: () => W1('head'), flip: true, pole: () => [0, -1, 0],
      });
    }
    // eyebrow
    const bc = C(L.brow || L.hair || '#2a1d14').multiplyScalar(senior ? 1.1 : 0.85);
    const sx = s === 'L' ? 1 : -1;
    M.patch(4, hi ? 6 : 3, (u, v) => {
      const a = u * TAU, t = v, x = sx * lerp(0.011, 0.053, t);
      const lon = Math.atan2(x, 0.07), base = H(lon, Math.PI / 2 - 0.235 - 0.05 * Math.sin(t * Math.PI) + (female ? -0.02 : 0), 0.004);
      const th = lerp(female ? 0.0026 : 0.0034, 0.0014, t);
      return [base[0] + Math.sin(a) * 0.002, base[1] + Math.cos(a) * th, base[2] + 0.0015 + Math.sin(a) * 0.001];
    }, { reg: 'hair', col: () => bc, w: () => W1('brow' + s) });
  }
  // lips, mouth interior, teeth
  const m = [h[0], h[1] + 0.021, h[2] + 0.0825];
  const lipW = female ? 0.024 : 0.023;
  const lipPatch = (dy, ry, rzz, bone, wfull) => M.patch(hi ? 12 : 6, hi ? 5 : 3, (u, v) => {
    const a = u * TAU, lat = v * Math.PI;
    const x = Math.sin(lat) * Math.sin(a) * lipW, z = Math.sin(lat) * Math.cos(a) * rzz;
    const taper = 1 - (x / lipW) ** 2 * 0.6;
    let y = Math.cos(lat) * ry * taper;
    if (dy > 0 && y > 0) y -= 0.0012 * gauss(x / 0.004, 1); // cupid's bow
    const curve = -(x * x) * 9;
    return [m[0] + x, m[1] + dy + y, m[2] + z + curve];
  }, {
    reg: 'lips', col: () => skinLip, pole: (u, v) => [0, v < 0.5 ? 1 : -1, 0],
    w: (u, v, p) => { const x = p[0] - m[0]; const c = smooth(0.012, 0.022, Math.abs(x)); const side = x > 0 ? 'mouthL' : 'mouthR'; return c > 0.01 ? [[BI[bone], (1 - c) * wfull], [BI.head, (1 - c) * (1 - wfull)], [BI[side], c]] : [[BI[bone], wfull], [BI.head, 1 - wfull]]; },
  });
  lipPatch(0.0038, female ? 0.0042 : 0.0034, 0.0052, 'head', 1);
  lipPatch(-0.0043, female ? 0.0048 : 0.004, 0.0055, 'jaw', 1);
  if (hi) {
    M.patch(8, 4, (u, v) => { const a = u * TAU, lat = v * Math.PI; return [m[0] + Math.sin(lat) * Math.sin(a) * 0.019, m[1] - 0.004 + Math.cos(lat) * 0.009, m[2] - 0.009 + Math.sin(lat) * Math.cos(a) * 0.004]; }, { reg: 'plain', col: (u, v) => (v < 0.3 ? C('#f3efe6') : C('#3a1414')), w: (u, v) => (v > 0.5 ? [[BI.jaw, 0.8], [BI.head, 0.2]] : W1('head')), pole: (u, v) => [0, v < 0.5 ? 1 : -1, 0] });
  }
  // beard shell, hair, hats, glasses
  if (beardSt === 'full' || beardSt === 'goatee') {
    const lonMax = beardSt === 'full' ? 1.42 : 0.38;
    M.patch(hi ? 16 : 7, hi ? 6 : 3, (u, v) => H(lerp(-lonMax, lonMax, u), lerp(Math.PI / 2 + 0.72, Math.PI / 2 + 1.3, v), 0.05 + 0.02 * Math.sin(v * Math.PI)), {
      reg: 'hair', col: () => beardC, w: (u, v) => [[BI.jaw, 0.75], [BI.head, 0.25]],
    });
  }
  buildHair(M, L, hi, H, hairC, female);
  if (L.glasses) {
    const gc = C(L.glasses), sun = L.glassesStyle === 'sun' || L.glassesStyle === undefined && /^#[0-2]/.test(L.glasses);
    for (const s of ['L', 'R']) {
      const e = REST['eye' + s];
      M.patch(4, hi ? 14 : 8, (u, v) => { const a = u * TAU, t = v * TAU; return [e[0] + Math.cos(t) * 0.018 + Math.sin(a) * 0.0012, e[1] - 0.002 + Math.sin(t) * 0.0135 + Math.cos(a) * 0.0012, e[2] + 0.0155]; }, { reg: 'plain', col: () => gc, w: () => W1('head') });
      if (sun) M.patch(8, 2, (u, v) => { const t = u * TAU, rr = v * 0.016; return [e[0] + Math.cos(t) * rr * 1.08, e[1] - 0.002 + Math.sin(t) * rr * 0.8, e[2] + 0.015]; }, { reg: 'eye', col: () => C('#141518'), w: () => W1('head'), flip: true });
      const sx = s === 'L' ? 1 : -1;
      M.patch(3, 4, (u, v) => { const a = u * TAU; return [sx * (0.05 + v * 0.026) + Math.sin(a) * 0.0012, e[1] + 0.002 - v * 0.004 + Math.cos(a) * 0.0012, e[2] + 0.014 - v * 0.085]; }, { reg: 'plain', col: () => gc, w: () => W1('head') });
    }
    M.patch(3, 2, (u, v) => { const a = u * TAU; return [lerp(-0.014, 0.014, v), REST.eyeL[1] + 0.002 + Math.cos(a) * 0.0012, REST.eyeL[2] + 0.017 + Math.sin(a) * 0.0012]; }, { reg: 'plain', col: () => gc, w: () => W1('head') });
  }
}

function buildHair(M, L, hi, H, hairC, female) {
  const st = L.hairStyle || 'short';
  const hat = L.hat || (L.cap || st === 'cap' ? 'cap' : null);
  const capC = C(L.cap || L.capColor || '#1d3557');
  const nu = hi ? 24 : 10, nv = hi ? 9 : 4;
  const shell = (latMaxFn, grow, col, reg = 'hair', bumps = 0) => M.patch(nu, nv, (u, v) => {
    const lon = (u - 0.5) * TAU + Math.PI, lat = v * latMaxFn(lon);
    const b = bumps ? bumps * (0.5 + 0.5 * Math.sin(lon * 9) * Math.sin(lat * 11)) : 0;
    return H(lon, Math.max(0.0005, lat), grow(lat, lon) + b);
  }, { reg, col, w: () => W1('head'), pole: () => [0, 1, 0] });
  // hairline: forehead high in front, down to the ears at the sides, to the nape at the back
  const line = (front, side, back) => (lon) => { const c = Math.cos(lon); return c > 0 ? lerp(side, front, c) : lerp(side, back, -c); };
  const hc = () => hairC;
  if (st !== 'bald' && st !== 'balding' && hat !== 'beanie') {
    if (st === 'buzz') shell(line(0.88, 1.55, 2.05), () => 0.012, hc);
    else if (st === 'afro' || st === 'curly') shell(line(0.92, 1.62, 2.1), (lat) => (st === 'afro' ? 0.34 : 0.14) * Math.sin(Math.min(Math.PI / 2, lat * 1.2 + 0.3)), hc, 'hair', st === 'afro' ? 0.05 : 0.03);
    else if (st === 'bob') shell(line(0.9, 2.15, 2.2), (lat) => 0.05 + 0.04 * Math.sin(lat), hc);
    else shell(line(st === 'long' || st === 'ponytail' || st === 'bun' || female ? 0.82 : 0.86, 1.58, 2.08), (lat, lon) => 0.032 + (st === 'sidepart' ? 0.02 * Math.max(0, Math.sin(lon)) : 0) + 0.035 * Math.sin(Math.min(lat, 1.3)) * (st === 'short' || st === 'sidepart' ? 0.7 : 1), hc);
  } else if (st === 'balding') {
    M.patch(nu, 4, (u, v) => H(lerp(1.3, TAU - 1.3, u), lerp(1.2, 1.95, v), 0.012), { reg: 'hair', col: hc, w: () => W1('head') });
  }
  if (st === 'long' && hi !== null) {
    // long hair falls down the back to the shoulders
    M.patch(hi ? 14 : 6, hi ? 7 : 3, (u, v) => {
      const lon = Math.PI * (0.55 + u * 0.9), top = H(lon, 1.6, 0.06);
      const y = lerp(top[1], REST.chest[1] + 0.06, v), spread = 1 + v * 0.25;
      return [top[0] * spread, y, top[2] * spread - v * 0.02];
    }, { reg: 'hair', col: hc, w: (u, v) => [[BI.head, 1 - v * 0.6], [BI.neck, v * 0.35], [BI.chest, v * 0.25]], flip: false });
  }
  if (st === 'ponytail') {
    const base = H(Math.PI, 1.3, 0.07);
    M.patch(8, hi ? 7 : 3, (u, v) => { const a = u * TAU, r = lerp(0.024, 0.008, v); return [base[0] + Math.sin(a) * r, base[1] - v * 0.17, base[2] - 0.02 - Math.sin(v * 1.6) * 0.05 + Math.cos(a) * r]; }, { reg: 'hair', col: hc, w: (u, v) => [[BI.head, 1 - v * 0.5], [BI.neck, v * 0.5]] });
  }
  if (st === 'bun') {
    const base = H(Math.PI, 0.9, 0.12);
    M.patch(10, 6, (u, v) => { const a = u * TAU, lat = v * Math.PI, r = 0.036; return [base[0] + Math.sin(lat) * Math.sin(a) * r, base[1] + Math.cos(lat) * r, base[2] - 0.01 + Math.sin(lat) * Math.cos(a) * r]; }, { reg: 'hair', col: hc, w: () => W1('head'), pole: (u, v) => [0, v < 0.5 ? 1 : -1, 0] });
  }
  if (st === 'mohawk') M.patch(4, 10, (u, v) => { const lon = Math.PI + (u - 0.5) * 0.3, lat = lerp(0.6, 2.0, v); return H(lon, lat, 0.03 + 0.3 * Math.sin(u * Math.PI)); }, { reg: 'hair', col: hc, w: () => W1('head') });
  // hats
  if (hat === 'cap') {
    shell(() => 1.32, () => 0.075, () => capC, 'fabric');
    M.patch(10, 3, (u, v) => { const lon = lerp(-1.0, 1.0, u), edge = H(lon, 1.32, 0.075); const k = 1 + v * 0.75; return [edge[0] * k, edge[1] - v * 0.012, edge[2] + v * 0.06 + (edge[2] - REST.head[2]) * (k - 1) * 0.6]; }, { reg: 'fabric', col: () => capC.clone().multiplyScalar(0.85), w: () => W1('head'), flip: true });
  } else if (hat === 'beanie') {
    shell(() => 1.45, (lat) => 0.09 + 0.03 * Math.sin(lat * 2), () => capC, 'knit');
  } else if (hat === 'fedora' || hat === 'sunhat') {
    const wide = hat === 'sunhat' ? 0.13 : 0.075;
    shell(() => 1.2, (lat) => 0.1 + (lat < 0.3 ? -0.02 : 0), () => capC, hat === 'sunhat' ? 'knit' : 'fabric');
    M.patch(hi ? 18 : 8, 2, (u, v) => { const lon = u * TAU, e = H(lon, 1.2, 0.1); const k = 1 + v * (wide / 0.1); return [e[0] * k, e[1] - 0.004 + v * (hat === 'sunhat' ? -0.025 : 0.01), REST.head[2] + (e[2] - REST.head[2]) * k]; }, { reg: hat === 'sunhat' ? 'knit' : 'fabric', col: () => capC.clone().multiplyScalar(0.92), w: () => W1('head'), flip: true });
    M.patch(hi ? 18 : 8, 1, (u, v) => { const lon = u * TAU, e = H(lon, 1.12, 0.105); return [e[0], e[1] - v * 0.02, e[2]]; }, { reg: 'fabric', col: () => C('#1a1a1a'), w: () => W1('head') });
  }
}

// ------------------------------------------------------------------ hands
function buildHand(M, s, hi, skin, armK, L) {
  const sx = s === 'L' ? 1 : -1, hb = REST['hand' + s];
  const nail = skin.clone().lerp(C('#f3d6d0'), 0.5);
  const glove = L.gloves ? C(L.gloves) : null, sk = glove || skin;
  // palm
  M.patch(hi ? 10 : 6, hi ? 6 : 3, (u, v) => {
    const a = u * TAU, lat = v * Math.PI, sl = Math.sin(lat);
    const ex = (q) => Math.sign(q) * Math.abs(q) ** 0.8;
    return [hb[0] + ex(sl * Math.sin(a)) * 0.0145 * armK, hb[1] - 0.05 + Math.cos(lat) * 0.05, hb[2] + 0.002 + ex(sl * Math.cos(a)) * 0.043];
  }, { reg: 'skin', col: () => sk, w: (u, v, p) => (p[1] > hb[1] - 0.012 ? W2('fore' + s, 'hand' + s, 0.6) : W1('hand' + s)), pole: (u, v) => [0, v < 0.5 ? 1 : -1, 0] });
  if (!hi) {
    // mitten for distant LOD
    M.patch(5, 3, (u, v) => { const a = u * TAU, y = lerp(hb[1] - 0.09, hb[1] - 0.17, v), r = lerp(1, 0.6, v); return [hb[0] + Math.sin(a) * 0.012 * r, y, hb[2] + 0.002 + Math.cos(a) * 0.038 * r]; }, { reg: 'skin', col: () => sk, w: () => [[BI['mid' + s + '1'], 0.5], [BI['mid' + s + '2'], 0.5]] });
    return;
  }
  for (const [f] of FINGERS) {
    const b1 = REST[f + s + '1'], b2 = REST[f + s + '2'], b3 = REST[f + s + '3'], tip = fingerTip(f, s);
    const pts = [b1, b2, b3, tip];
    const r0 = f === 'thumb' ? 0.0105 : f === 'pinky' ? 0.0072 : 0.0085;
    // 3 segments, 3 rings each + rounded tip
    M.patch(6, 10, (u, v) => {
      const seg = Math.min(2, Math.floor(v * 3)), t = v * 3 - seg;
      const A = pts[seg], Bp = pts[seg + 1];
      const x = lerp(A[0], Bp[0], t), y = lerp(A[1], Bp[1], t), z = lerp(A[2], Bp[2], t);
      let r = r0 * (1 - v * 0.28) * armK;
      if (v > 0.9) r *= Math.sqrt(Math.max(0, 1 - ((v - 0.9) / 0.1) ** 2));
      const a = u * TAU;
      return [x + Math.sin(a) * r * 0.9, y, z + Math.cos(a) * r];
    }, {
      reg: 'skin', pole: () => [0, -1, 0],
      col: (u, v) => (v > 0.78 && Math.sin(u * TAU) * sx > 0.45 && !glove ? nail : sk),
      w: (u, v) => {
        const seg = Math.min(2, Math.floor(v * 3)), t = v * 3 - seg, names = [f + s + '1', f + s + '2', f + s + '3'];
        if (t < 0.15 && seg > 0) return W2(names[seg - 1], names[seg], 0.5 + t / 0.3);
        if (seg === 0 && t < 0.2) return W2('hand' + s, names[0], 0.4 + t * 3);
        return W1(names[seg]);
      },
    });
  }
}

// ------------------------------------------------------------------ feet & shoes
function buildFoot(M, s, hi, skin, shoeC, style, L) {
  const sx = s === 'L' ? 1 : -1, fb = REST['foot' + s];
  const bare = style === 'barefoot' || style === 'sandals' || style === 'flipflops';
  const upper = bare ? skin : shoeC;
  const soleC = style === 'sneakers' ? C(L.sole || '#f2f2f2') : style === 'dress' || style === 'heels' ? C('#1a1a1a') : style === 'boots' ? C('#2b2118') : C('#8a6a4a');
  const heel = style === 'heels' ? 0.06 : 0;
  const len = 0.25, h0 = bare ? 0.055 : 0.075;
  const reg = bare ? 'skin' : style === 'dress' || style === 'boots' || style === 'heels' ? 'leather' : 'fabric';
  M.patch(hi ? 12 : 6, hi ? 10 : 5, (u, v) => {
    const z = lerp(-0.07, len - 0.07, v), a = u * TAU;
    const w = (bare ? 0.04 : 0.046) * (v < 0.2 ? lerp(0.78, 1, v / 0.2) : v > 0.85 ? lerp(1, 0.55, (v - 0.85) / 0.15) : 1);
    const ht = lerp(h0, 0.028, smooth(0.25, 0.95, v)) * (v > 0.97 ? 0.6 : 1);
    const c = Math.cos(a), sn = Math.sin(a);
    const lift = heel * (1 - smooth(0.3, 0.75, v));
    let y = ht / 2 + c * ht / 2;
    if (c < 0) y = ht / 2 + c * ht * 0.5 * 0.9;
    return [fb[0] + sn * w, Math.max(0.006, y) + lift + (bare ? 0 : 0.012), fb[2] + z];
  }, {
    reg, col: () => upper,
    w: (u, v) => (v < 0.6 ? W1('foot' + s) : v > 0.72 ? W1('toe' + s) : W2('foot' + s, 'toe' + s, (v - 0.6) / 0.12)),
    pole: () => [0, 0, 1],
  });
  if (!bare || style === 'sandals' || style === 'flipflops') {
    // sole
    M.patch(hi ? 12 : 6, hi ? 4 : 2, (u, v) => {
      const a = u * TAU, z = lerp(-0.075, len - 0.065, v), w = 0.05 * (v < 0.15 ? lerp(0.8, 1, v / 0.15) : v > 0.85 ? lerp(1, 0.6, (v - 0.85) / 0.15) : 1);
      const lift = heel * (1 - smooth(0.3, 0.75, v));
      return [fb[0] + Math.sin(a) * w, 0.007 + lift + Math.cos(a) * (bare ? 0.004 : 0.008), fb[2] + z];
    }, { reg: 'sole', col: () => soleC, w: (u, v) => (v < 0.65 ? W1('foot' + s) : W1('toe' + s)) });
  }
  if (style === 'boots' && hi) M.patch(10, 3, (u, v) => { const a = u * TAU, y = lerp(0.24, 0.06, v); return [fb[0] + Math.sin(a) * 0.046, y, fb[2] - 0.005 + Math.cos(a) * 0.048]; }, { reg: 'leather', col: () => shoeC, w: (u, v, p) => (p[1] > 0.1 ? W1('shin' + s) : W2('shin' + s, 'foot' + s, 0.5)) });
  if (style === 'sneakers' && hi) M.patch(4, 5, (u, v) => { const a = u * TAU; return [fb[0] + Math.sin(a) * 0.003 + lerp(-0.02, 0.02, v) * 0, 0.075 - v * 0.03 + Math.cos(a) * 0.002, fb[2] + 0.02 + v * 0.08]; }, { reg: 'plain', col: () => C(L.laces || '#ffffff'), w: () => W1('foot' + s) });
  void sx;
}

// ------------------------------------------------------------------ build a full rig
// The skeleton lives in the mesh's local space and outside the scene graph (detached bind with an identity
// bind matrix): bone matrices are evaluated only when the character is re-posed (Character.poseUpdate) and the
// mesh's own transform places the body in the world. So a person who is not re-posed this frame costs no bone
// work at all, and distant people can be animated at a lower rate without lagging behind their position.
// opts.lazy: build only the light model now; the detailed one is built when the person first comes near the camera
export function createHuman(look, opts = {}) {
  const geo1 = buildHumanGeometry(look, 1);
  const geo0 = opts.lazy ? null : buildHumanGeometry(look, 0);
  const mesh = new THREE.SkinnedMesh(geo0 || geo1, humanMaterial(geo0 ? 0 : 1));
  const sk = makeSkeleton(null);
  sk.bones.root.updateMatrixWorld(true); // rest pose, local space -> bone inverses
  const skel = new THREE.Skeleton(sk.list);
  const flatten = skel.update;
  skel.dirty = true;
  skel.update = function () { if (!this.dirty) return; this.dirty = false; flatten.call(this); }; // the renderer calls this every frame
  mesh.bindMode = THREE.DetachedBindMode;
  mesh.bind(skel, new THREE.Matrix4());
  // a generous fixed bound (local space): covers any pose, sitting, lying or reaching
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0), 2.0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = true;
  return { mesh, bones: sk.bones, geo0, geo1 };
}
export const HUMAN_REST = REST;
