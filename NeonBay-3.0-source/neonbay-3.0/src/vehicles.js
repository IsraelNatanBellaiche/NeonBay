// Vehicles: types, procedural low-poly models, arcade physics, collisions, damage
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { clamp, lerp, damp, rng, angleDiff } from './utils.js';
import { circleAABB, DynGrid } from './physics.js';
import { glowMaterial } from './geom.js';

export const VTYPES = {
  sedan: { name: 'פרימו', w: 1.86, l: 4.5, mass: 1300, vmax: 47, accel: 10.5, brake: 24, grip: 11.5, lat: 15, steer: 0.6, wheelR: 0.34, wb: 2.7, health: 1000, colors: ['#c0c4c8', '#1f2a44', '#8b0000', '#f5f5f5', '#2e4a2e', '#3a3a3a', '#6b8cae', '#b8860b', '#5a2a6e'], price: 300 },
  sports: { name: 'ברק GT', w: 1.95, l: 4.4, mass: 1250, vmax: 62, accel: 15, brake: 28, grip: 13, lat: 19, steer: 0.58, wheelR: 0.34, wb: 2.6, health: 900, colors: ['#e10600', '#ffcc00', '#00a2ff', '#111111', '#ff6a00', '#ffffff', '#00c48c'], price: 700 },
  super: { name: 'צ׳יטה', w: 2.0, l: 4.5, mass: 1300, vmax: 72, accel: 18, brake: 30, grip: 14, lat: 21, steer: 0.56, wheelR: 0.35, wb: 2.7, health: 900, colors: ['#ffd200', '#ff2e88', '#25e0ff', '#7CFC8A', '#ffffff'], price: 1200 },
  taxi: { name: 'מונית', w: 1.86, l: 4.5, mass: 1300, vmax: 46, accel: 10, brake: 24, grip: 11.5, lat: 15, steer: 0.6, wheelR: 0.34, wb: 2.7, health: 1000, colors: ['#f2c230'], price: 250 },
  police: { name: 'ניידת', w: 1.9, l: 4.6, mass: 1450, vmax: 57, accel: 13.5, brake: 28, grip: 12.5, lat: 17, steer: 0.6, wheelR: 0.35, wb: 2.75, health: 1400, colors: ['#f4f6f8'], price: 400 },
  van: { name: 'מסחרית', w: 2.0, l: 5.0, mass: 2200, vmax: 38, accel: 7.5, brake: 18, grip: 9, lat: 12, steer: 0.55, wheelR: 0.38, wb: 3.1, health: 1300, colors: ['#ffffff', '#d9d9d9', '#2f5d8a', '#7a1f1f', '#3b5b3b'], price: 250 },
  pickup: { name: 'טנדר', w: 1.95, l: 5.1, mass: 1900, vmax: 44, accel: 9, brake: 20, grip: 10, lat: 13, steer: 0.56, wheelR: 0.4, wb: 3.1, health: 1200, colors: ['#9b2226', '#005f73', '#ee9b00', '#3d405b', '#e9d8a6'], price: 300 },
  bus: { name: 'אוטובוס', w: 2.55, l: 11, mass: 9000, vmax: 27, accel: 4.2, brake: 12, grip: 7, lat: 9, steer: 0.5, wheelR: 0.5, wb: 6.2, health: 3000, colors: ['#1f8a4c', '#c1121f', '#1d4e89'], price: 500 },
  armored: { name: 'רכב כספים', w: 2.3, l: 6.0, mass: 6000, vmax: 36, accel: 6.5, brake: 16, grip: 8, lat: 11, steer: 0.52, wheelR: 0.45, wb: 3.6, health: 3500, colors: ['#5d6d7e'], price: 1000 },
  ambulance: { name: 'אמבולנס', w: 2.1, l: 5.6, mass: 2800, vmax: 40, accel: 8, brake: 18, grip: 9, lat: 12, steer: 0.55, wheelR: 0.4, wb: 3.4, health: 1600, colors: ['#f7f7f2'], price: 600, ems: true },
  firetruck: { name: 'כבאית', w: 2.5, l: 8.4, mass: 11000, vmax: 32, accel: 5.5, brake: 12, grip: 7.5, lat: 9, steer: 0.5, wheelR: 0.52, wb: 5.0, health: 4200, colors: ['#c1121f'], price: 900, ems: true },
  bicycle: { name: 'אופניים', w: 0.6, l: 1.8, mass: 90, vmax: 12, accel: 5, brake: 9, grip: 11, lat: 14, steer: 0.62, wheelR: 0.36, wb: 1.08, health: 260, colors: ['#e10600', '#1d4e89', '#2e7d32', '#ffd23f', '#111111'], price: 100, bike: true, pedal: true },
  // ---- ultimate edition: land
  muscle: { name: 'מוסטנג 69', w: 1.95, l: 4.7, mass: 1500, vmax: 60, accel: 15, brake: 22, grip: 10.5, lat: 15, steer: 0.56, wheelR: 0.36, wb: 2.8, health: 1150, colors: ['#ff6a00', '#1e3a8a', '#111111', '#c1121f', '#2e7d32', '#ffd23f'], price: 900 },
  suv: { name: 'טיגריס SUV', w: 2.02, l: 4.8, mass: 2100, vmax: 50, accel: 11, brake: 22, grip: 11, lat: 14, steer: 0.55, wheelR: 0.42, wb: 2.85, health: 1450, colors: ['#1b1b1b', '#e9ecef', '#5a6b7a', '#7a1f1f', '#2f4f3f'], price: 700 },
  jeep: { name: 'ג׳יפ מדבר', w: 1.92, l: 4.1, mass: 1700, vmax: 46, accel: 12, brake: 22, grip: 12, lat: 15.5, steer: 0.6, wheelR: 0.46, wb: 2.45, health: 1350, colors: ['#556b2f', '#c2b280', '#8b0000', '#ff8c00', '#2b2b2b'], price: 600, open: true },
  limo: { name: 'לימוזינה', w: 2.0, l: 7.2, mass: 3000, vmax: 45, accel: 8, brake: 18, grip: 10, lat: 12, steer: 0.5, wheelR: 0.36, wb: 4.8, health: 1600, colors: ['#0b0b0c', '#f5f5f5'], price: 1500 },
  luxury: { name: 'רויאל קופה', w: 1.98, l: 5.1, mass: 2000, vmax: 66, accel: 15, brake: 26, grip: 12.5, lat: 17, steer: 0.56, wheelR: 0.38, wb: 3.05, health: 1250, colors: ['#d4af37', '#101820', '#f5f5f5', '#5b0e2d', '#1f3b57'], price: 2500 },
  racecar: { name: 'פורמולה X', w: 1.9, l: 4.9, mass: 800, vmax: 96, accel: 27, brake: 40, grip: 18, lat: 28, steer: 0.5, wheelR: 0.34, wb: 3.1, health: 750, colors: ['#e10600', '#00d2be', '#ff8000', '#0600ef', '#ffd700'], price: 5000 },
  monster: { name: 'מפלצת שטח', w: 2.6, l: 5.2, mass: 3500, vmax: 48, accel: 15, brake: 20, grip: 12, lat: 17, steer: 0.6, wheelR: 1.05, wheelW: 3.2, wb: 3.3, health: 2800, colors: ['#39ff14', '#ff2e88', '#25e0ff', '#ffd23f', '#ff6a00'], price: 3000, lift: 0.95 },
  truck: { name: 'משאית סמי', w: 2.5, l: 7.6, mass: 9000, vmax: 33, accel: 5.5, brake: 12, grip: 7.5, lat: 9, steer: 0.5, wheelR: 0.52, wb: 4.5, health: 3800, colors: ['#c1121f', '#1d4e89', '#f5f5f5', '#2b2b2b', '#e9c46a'], price: 900 },
  amphib: { name: 'אמפיבי', w: 2.1, l: 5.0, mass: 2200, vmax: 40, accel: 10, brake: 18, grip: 10, lat: 13, steer: 0.55, wheelR: 0.46, wb: 3.0, health: 1700, colors: ['#ff8c00', '#556b2f', '#ffd23f'], price: 1800, amphib: true },
  rocket: { name: 'מכונית רקטה', w: 1.96, l: 4.6, mass: 1250, vmax: 72, accel: 18, brake: 30, grip: 14, lat: 20, steer: 0.55, wheelR: 0.35, wb: 2.75, health: 1300, colors: ['#ff2e88', '#25e0ff', '#ffffff', '#111111'], price: 6000, rocket: true },
  bike_sport: { name: 'אופנוע ספורט', w: 0.8, l: 2.1, mass: 230, vmax: 80, accel: 23, brake: 30, grip: 13, lat: 20, steer: 0.55, wheelR: 0.33, wb: 1.45, health: 520, colors: ['#e10600', '#1d1d1d', '#00a2ff', '#ffd23f', '#39ff14'], price: 800, bike: true },
  bike_cruiser: { name: 'אופנוע כבד', w: 0.95, l: 2.45, mass: 340, vmax: 56, accel: 14, brake: 22, grip: 11, lat: 15, steer: 0.55, wheelR: 0.37, wb: 1.7, health: 680, colors: ['#111111', '#7a1f1f', '#c0c0c0', '#1f3b57'], price: 700, bike: true },
  bike_dirt: { name: 'אופנוע שטח', w: 0.8, l: 2.0, mass: 160, vmax: 50, accel: 19, brake: 24, grip: 12.5, lat: 17, steer: 0.65, wheelR: 0.37, wb: 1.4, health: 460, colors: ['#ff6a00', '#2e7d32', '#ffd23f', '#e10600'], price: 500, bike: true },
  // ---- ultimate edition: water (boat physics, no wheels)
  speedboat: { name: 'סירת מרוץ', w: 2.4, l: 7.5, mass: 1500, vmax: 44, accel: 9.5, brake: 6, grip: 2, lat: 2.2, steer: 0.95, wheelR: 0.3, wb: 4, health: 950, colors: ['#ffffff', '#e10600', '#ffd23f', '#00a2ff'], boat: true, draft: 0.5 },
  yacht: { name: 'יאכטת יוקרה', w: 5.4, l: 18, mass: 22000, vmax: 19, accel: 2.4, brake: 2, grip: 1, lat: 1.6, steer: 0.5, wheelR: 0.3, wb: 10, health: 4000, colors: ['#f8f8f2'], boat: true, draft: 1.4 },
  jetski: { name: 'אופנוע ים', w: 1.0, l: 3.0, mass: 320, vmax: 31, accel: 13, brake: 6, grip: 2, lat: 3.2, steer: 1.5, wheelR: 0.3, wb: 2, health: 420, colors: ['#ffd23f', '#ff2e88', '#25e0ff', '#39ff14'], boat: true, draft: 0.25, rider: true },
  fishing: { name: 'סירת דיג', w: 3.0, l: 8.4, mass: 6000, vmax: 15, accel: 3, brake: 3, grip: 1.5, lat: 2.6, steer: 0.7, wheelR: 0.3, wb: 5, health: 1500, colors: ['#1d4e89', '#7a1f1f', '#2e7d32'], boat: true, draft: 0.8 },
  sailboat: { name: 'סירת מפרש', w: 2.6, l: 8.0, mass: 3000, vmax: 17, accel: 2.8, brake: 2, grip: 1.4, lat: 2.4, steer: 0.8, wheelR: 0.3, wb: 5, health: 900, colors: ['#f5f5f5', '#1f3b57'], boat: true, draft: 0.9 },
  policeboat: { name: 'סירת משטרה', w: 2.6, l: 8.2, mass: 2500, vmax: 38, accel: 8, brake: 6, grip: 2, lat: 2.4, steer: 0.85, wheelR: 0.3, wb: 5, health: 1500, colors: ['#f4f6f8'], boat: true, draft: 0.6, police: true },
  gunboat: { name: 'ספינת קרב', w: 4.2, l: 15, mass: 30000, vmax: 28, accel: 4.5, brake: 3, grip: 1.2, lat: 1.8, steer: 0.55, wheelR: 0.3, wb: 9, health: 6000, colors: ['#6c757d'], boat: true, draft: 1.3, armed: true },
  submarine: { name: 'צוללת', w: 3.0, l: 13.5, mass: 40000, vmax: 17, accel: 3.4, brake: 3, grip: 1, lat: 1.5, steer: 0.55, wheelR: 0.3, wb: 8, health: 5000, colors: ['#2b3036', '#ffd23f'], boat: true, draft: 1.6, sub: true },
  hovercraft: { name: 'רחפת', w: 3.2, l: 6.6, mass: 2500, vmax: 35, accel: 9, brake: 5, grip: 1, lat: 0.9, steer: 1.0, wheelR: 0.3, wb: 4, health: 1400, colors: ['#ff6a00', '#25e0ff', '#ffd23f'], boat: true, draft: 0.2, hoverCraft: true },
};

const LIGHTZ = { ambulance: [2.86, -2.82], firetruck: [4.13, -4.21], sedan: [2.26, -2.25], taxi: [2.26, -2.25], police: [2.26, -2.25], sports: [2.2, -2.2], super: [2.19, -2.27], van: [2.52, -2.52], pickup: [2.56, -2.58], bus: [5.52, -5.52], armored: [3.02, -3.02] };
const PART = { FIX: 0, PAINT: 1, GLASS: 2, HEAD: 3, TAIL: 4, SIRR: 5, SIRB: 6, TAXI: 7, STRIPE: 8, INDL: 9, INDR: 10, REV: 11 };
const templates = {};
let bodyMat = null, wheelMesh = null, blobMesh = null, beamMesh = null, beamMat = null;
export function getBodyMaterial() { return bodyMat; }
export function getBeamMaterial() { return beamMat; }
const MAXV = 90;

function extrude(points, width, part, color) {
  const sh = new THREE.Shape();
  sh.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) sh.lineTo(points[i][0], points[i][1]);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: false });
  const m = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
  m.premultiply(new THREE.Matrix4().makeTranslation(width / 2, 0, 0));
  g.applyMatrix4(m);
  return { geo: g, part, color };
}
function box(w, h, d, x, y, z, part, color) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
  return { geo: g, part, color };
}

function plan(pts, y0, y1, part, color) {
  // top-view polygon (x, z) extruded from y0 up to y1
  const sh = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? sh.lineTo(x, -z) : sh.moveTo(x, -z)));
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return { geo: g, part, color };
}
function cyl(r0, r1, len, x, y, z, part, color, seg = 10, axis = 'z') {
  const g = new THREE.CylinderGeometry(r0, r1, len, seg);
  if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return { geo: g, part, color };
}
function mergeParts(parts) {
  const pos = [], nrm = [], colr = [], glow = [], part = [];
  const c = new THREE.Color();
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const a = g.attributes.position, n = g.attributes.normal;
    c.set(p.color);
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      colr.push(c.r, c.g, c.b); glow.push(0); part.push(p.part);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  geo.computeBoundingSphere();
  return { geo, part: new Uint8Array(part) };
}
function circlesFor(W, L) {
  const r = (W / 2) * 0.96;
  const span = Math.max(0, L - 2 * r);
  const nC = Math.max(2, Math.ceil(span / (r * 1.15)) + 1);
  const circles = [];
  for (let i = 0; i < nC; i++) circles.push(-span / 2 + (span * i) / (nC - 1));
  return { circles, cr: r };
}

// motorcycles: frame, tank, seat, bars, lights (wheels are drawn by the shared wheel mesh)
function buildBike(key) {
  const t = VTYPES[key];
  const parts = [], dark = '#1b1d21', chrome = '#b8bec5';
  const L = t.l, hl = L / 2, wr = t.wheelR;
  if (key === 'bicycle') {
    // a city bike: thin tubes, saddle, bars, basket; the shared wheels are drawn narrow
    const tube = (x0, y0, z0, x1, y1, z1, c = '#fff', r = 0.025) => { const L2 = Math.hypot(x1 - x0, y1 - y0, z1 - z0); const g = new THREE.CylinderGeometry(r, r, L2, 6); g.translate(0, L2 / 2, 0); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize()); g.applyQuaternion(q); g.translate(x0, y0, z0); return { geo: g, part: c === '#fff' ? PART.PAINT : PART.FIX, color: c }; };
    const fz = t.wb / 2, rz = -t.wb / 2, wy = wr;
    parts.push(tube(0, wy, rz, 0, 0.92, -0.18), tube(0, 0.92, -0.18, 0, 0.98, 0.42), tube(0, wy + 0.05, -0.02, 0, 0.98, 0.4), tube(0, wy, rz, 0, wy + 0.05, -0.02));
    parts.push(tube(0, wy, fz, 0, 1.08, 0.46, '#c9ced6'), tube(-0.26, 1.1, 0.42, 0.26, 1.1, 0.42, '#2b2e33', 0.02));
    parts.push(box(0.16, 0.06, 0.28, 0, 0.98, -0.2, PART.FIX, '#1b1d21'));
    parts.push(box(0.32, 0.18, 0.26, 0, 0.98, 0.72, PART.FIX, '#7a5a3a')); // basket
    parts.push(box(0.08, 0.06, 0.05, 0, 1.0, 0.86, PART.HEAD, '#fff7d6'));
    parts.push(box(0.06, 0.05, 0.04, 0, 0.62, rz - 0.38, PART.TAIL, '#d01616'));
    const m = mergeParts(parts);
    const cc = circlesFor(0.7, L);
    return { ...m, wheels: [{ x: 0, z: fz, front: true }, { x: 0, z: rz, front: false }], wheelR: wr, wheelW: 0.22, circles: cc.circles, cr: cc.cr, roofY: 1.2, hl: { x: 0.02, y: 1.0, z: 0.86 }, seat: { y: 1.02, z: -0.2, lean: 0.3, reach: -1.0, pedal: true } };
  }
  if (key === 'bike_sport') {
    parts.push(plan([[-0.22, 0.7], [0.22, 0.7], [0.26, -0.3], [0.2, -0.8], [-0.2, -0.8], [-0.26, -0.3]], 0.55, 0.95, PART.PAINT, '#fff'));
    parts.push(extrude([[0.5, 0.6], [1.05, 0.75], [0.95, 1.08], [0.55, 1.12], [0.3, 0.95]], 0.5, PART.PAINT, '#fff')); // fairing
    parts.push(extrude([[0.9, 1.05], [0.98, 1.25], [0.72, 1.2], [0.62, 1.1]], 0.36, PART.GLASS, '#1d2a35'));
    parts.push(box(0.3, 0.1, 0.62, 0, 0.98, -0.45, PART.FIX, dark));
    parts.push(extrude([[-0.75, 0.78], [-0.4, 0.92], [-1.0, 1.0], [-1.05, 0.9]], 0.24, PART.PAINT, '#fff')); // tail
  } else if (key === 'bike_cruiser') {
    parts.push(box(0.36, 0.26, 0.7, 0, 0.92, 0.35, PART.PAINT, '#fff'));
    parts.push(box(0.4, 0.1, 0.8, 0, 0.78, -0.45, PART.FIX, '#2a1a12'));
    parts.push(box(0.5, 0.14, 0.5, 0, 0.66, -1.0, PART.PAINT, '#fff'));
    parts.push(box(0.9, 0.05, 0.05, 0, 1.25, 0.82, PART.FIX, chrome));
    parts.push(cyl(0.06, 0.06, 1.0, 0.2, 0.42, -0.55, PART.FIX, chrome, 6));
    parts.push(cyl(0.06, 0.06, 1.0, -0.2, 0.42, -0.55, PART.FIX, chrome, 6));
  } else {
    parts.push(box(0.26, 0.24, 0.6, 0, 0.98, 0.25, PART.PAINT, '#fff'));
    parts.push(box(0.28, 0.08, 0.9, 0, 1.02, -0.4, PART.FIX, dark));
    parts.push(box(0.36, 0.06, 0.5, 0, 1.28, 0.82, PART.PAINT, '#fff')); // high fender
    parts.push(box(0.7, 0.05, 0.05, 0, 1.3, 0.66, PART.FIX, dark));
  }
  parts.push(box(0.22, 0.42, 0.9, 0, 0.55, 0.0, PART.FIX, '#3a3d42')); // engine block
  parts.push(box(0.05, 0.62, 0.05, 0, 0.72, hl - wr * 0.9, PART.FIX, chrome)); // fork
  parts.push(box(0.05, 0.4, 0.62, 0, 0.42, -hl + wr + 0.25, PART.FIX, dark)); // swing arm
  parts.push(box(0.18, 0.14, 0.1, 0, 0.95, hl - 0.18, PART.HEAD, '#fff7d6'));
  parts.push(box(0.16, 0.08, 0.06, 0, 0.92, -hl + 0.05, PART.TAIL, '#d01616'));
  const m = mergeParts(parts);
  const cc = circlesFor(t.w + 0.4, L);
  const seat = key === 'bike_cruiser' ? { y: 0.84, z: -0.42, lean: 0.05, reach: -1.05 } : key === 'bike_dirt' ? { y: 1.08, z: -0.38, lean: 0.25, reach: -1.2 } : { y: 1.0, z: -0.4, lean: 0.55, reach: -1.25 };
  return { ...m, wheels: [{ x: 0, z: t.wb / 2, front: true }, { x: 0, z: -t.wb / 2, front: false }], wheelR: wr, wheelW: key === 'bike_cruiser' ? 0.75 : 0.6, circles: cc.circles, cr: cc.cr, roofY: 1.25, hl: { x: 0.02, y: 0.95, z: hl - 0.1 }, seat };
}

// boats: hulls with pointed bows, decks and superstructures
function buildBoat(key) {
  const t = VTYPES[key];
  const parts = [], W = t.w, L = t.l, hw = W / 2, hl = L / 2;
  const dark = '#1b1d21', glass = '#1d2a35', wood = '#8b5a2b', red = '#c1121f';
  const hull = (top, bot, bowK = 0.32, color = '#fff', part = PART.PAINT) => {
    parts.push(plan([[-hw, -hl], [hw, -hl], [hw, hl - L * bowK], [hw * 0.45, hl - L * bowK * 0.25], [0, hl], [-hw * 0.45, hl - L * bowK * 0.25], [-hw, hl - L * bowK]], bot, top, part, color));
    parts.push(plan([[-hw * 0.82, -hl + 0.2], [hw * 0.82, -hl + 0.2], [hw * 0.82, hl - L * bowK], [0, hl - 0.4], [-hw * 0.82, hl - L * bowK]], bot - 0.35, bot + 0.01, PART.FIX, '#30343a')); // keel
  };
  let roofY = 1.6;
  if (key === 'speedboat' || key === 'policeboat') {
    hull(0.7, -0.4, 0.34);
    parts.push(box(W * 0.98, 0.08, L * 0.45, 0, 0.7, -L * 0.12, PART.FIX, key === 'policeboat' ? '#1e4fd8' : '#c9b18b'));
    parts.push(extrude([[0.6, 0.72], [-0.25, 1.4], [-0.45, 1.4], [-0.3, 0.72]], W * 0.8, PART.GLASS, glass));
    parts.push(box(W * 0.7, 0.45, 0.6, 0, 0.95, -hl + 0.6, PART.FIX, dark)); // engine
    parts.push(box(W + 0.04, 0.14, L * 0.7, 0, 0.32, -0.3, PART.STRIPE, key === 'policeboat' ? '#1e4fd8' : red));
    if (key === 'policeboat') {
      parts.push(box(W * 0.75, 0.9, 2.4, 0, 1.15, -0.6, PART.PAINT, '#fff'));
      parts.push(box(W * 0.76, 0.35, 2.2, 0, 1.25, -0.5, PART.GLASS, glass));
      parts.push(box(0.5, 0.12, 0.3, 0.3, 1.7, -0.6, PART.SIRR, '#ff2020'));
      parts.push(box(0.5, 0.12, 0.3, -0.3, 1.7, -0.6, PART.SIRB, '#2050ff'));
      roofY = 1.8;
    } else roofY = 1.45;
  } else if (key === 'yacht') {
    hull(1.6, -1.2, 0.3);
    parts.push(box(W * 0.98, 0.08, L * 0.9, 0, 1.6, -0.4, PART.FIX, '#c9b18b'));
    parts.push(box(W * 0.78, 1.6, L * 0.5, 0, 2.45, -1.2, PART.PAINT, '#fff'));
    parts.push(box(W * 0.8, 0.5, L * 0.48, 0, 2.55, -1.2, PART.GLASS, glass));
    parts.push(box(W * 0.62, 1.2, L * 0.3, 0, 3.85, -1.8, PART.PAINT, '#fff'));
    parts.push(box(W * 0.64, 0.4, L * 0.28, 0, 3.95, -1.8, PART.GLASS, glass));
    parts.push(box(W * 0.5, 0.15, L * 0.2, 0, 4.55, -2.2, PART.FIX, '#e9ecef'));
    parts.push(cyl(0.07, 0.07, 2.4, 0, 5.7, -1.6, PART.FIX, '#c0c0c0', 6, 'y'));
    parts.push(box(W + 0.04, 0.2, L * 0.85, 0, 0.9, -0.5, PART.STRIPE, '#1f3b57'));
    roofY = 4.7;
  } else if (key === 'jetski') {
    hull(0.45, -0.25, 0.4);
    parts.push(box(0.42, 0.35, 1.2, 0, 0.62, -0.25, PART.FIX, dark)); // seat
    parts.push(box(0.6, 0.06, 0.06, 0, 1.05, 0.55, PART.FIX, dark)); // bars
    parts.push(box(0.12, 0.45, 0.12, 0, 0.82, 0.58, PART.PAINT, '#fff'));
    roofY = 1.1;
  } else if (key === 'fishing') {
    hull(1.0, -0.7, 0.3, '#fff');
    parts.push(box(W + 0.04, 0.5, L * 0.86, 0, 0.6, -0.4, PART.PAINT, '#fff'));
    parts.push(box(W * 0.7, 1.5, 2.4, 0, 1.75, 0.9, PART.FIX, '#f1f1f1'));
    parts.push(box(W * 0.72, 0.45, 2.2, 0, 2.05, 1.0, PART.GLASS, glass));
    parts.push(cyl(0.08, 0.08, 4.5, 0, 3.2, -1.2, PART.FIX, wood, 6, 'y'));
    parts.push(box(2.4, 0.06, 0.06, 0, 4.4, -1.2, PART.FIX, wood));
    parts.push(box(W * 0.8, 0.3, 2.2, 0, 1.15, -2.6, PART.FIX, '#e76f51')); // nets
    roofY = 2.6;
  } else if (key === 'sailboat') {
    hull(0.85, -0.7, 0.36);
    parts.push(box(W * 0.6, 0.6, 2.6, 0, 1.15, -0.6, PART.FIX, '#f1f1f1'));
    parts.push(cyl(0.08, 0.1, 11, 0, 6.3, 0.6, PART.FIX, '#d9d9d9', 6, 'y'));
    parts.push(box(0.06, 0.06, 4.2, 0, 1.6, -1.4, PART.FIX, '#d9d9d9')); // boom
    parts.push(extrude([[0.55, 1.7], [0.55, 11.5], [-3.4, 1.7]], 0.04, PART.FIX, '#fbfbf8')); // main sail
    parts.push(extrude([[0.65, 2.0], [0.65, 10.2], [3.4, 1.2]], 0.04, PART.FIX, '#ff2e88')); // jib
    roofY = 2.0;
  } else if (key === 'gunboat') {
    hull(1.4, -1.0, 0.3, '#fff');
    parts.push(box(W * 0.98, 0.06, L * 0.9, 0, 1.4, -0.4, PART.FIX, '#555b62'));
    parts.push(box(W * 0.7, 2.2, L * 0.28, 0, 2.5, -1.6, PART.PAINT, '#fff'));
    parts.push(box(W * 0.72, 0.4, L * 0.26, 0, 3.0, -1.6, PART.GLASS, glass));
    parts.push(box(W * 0.4, 1.4, 1.2, 0, 4.2, -2.0, PART.PAINT, '#fff'));
    parts.push(cyl(0.05, 0.05, 2.5, 0, 6.0, -2.2, PART.FIX, dark, 6, 'y'));
    parts.push(cyl(1.0, 1.1, 0.8, 0, 1.85, 3.4, PART.PAINT, '#fff', 12, 'y')); // turret
    parts.push(cyl(0.16, 0.16, 3.2, 0, 2.0, 5.0, PART.FIX, dark, 8)); // barrel
    parts.push(box(W + 0.03, 0.3, L * 0.6, 0, 0.75, 0.6, PART.STRIPE, '#22262b'));
    roofY = 4.9;
  } else if (key === 'submarine') {
    parts.push(cyl(1.45, 1.45, L - 2.6, 0, 0.3, 0, PART.PAINT, '#fff', 14));
    const nose = new THREE.SphereGeometry(1.45, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2); nose.rotateX(Math.PI / 2); nose.translate(0, 0.3, (L - 2.6) / 2);
    parts.push({ geo: nose, part: PART.PAINT, color: '#fff' });
    const tail = new THREE.ConeGeometry(1.45, 2.6, 14); tail.rotateX(-Math.PI / 2); tail.translate(0, 0.3, -(L - 2.6) / 2 - 1.3);
    parts.push({ geo: tail, part: PART.PAINT, color: '#fff' });
    parts.push(box(1.0, 1.9, 3.0, 0, 2.3, 1.2, PART.PAINT, '#fff')); // sail / conning tower
    parts.push(box(3.4, 0.08, 0.7, 0, 2.6, 1.4, PART.FIX, '#30343a')); // sail planes
    parts.push(box(4.2, 0.1, 1.0, 0, 0.3, -hl + 1.2, PART.FIX, '#30343a'));
    parts.push(box(0.1, 2.6, 1.0, 0, 0.3, -hl + 1.2, PART.FIX, '#30343a'));
    parts.push(box(1.05, 0.25, 0.6, 0, 3.0, 1.6, PART.STRIPE, '#ffd23f'));
    parts.push(cyl(0.05, 0.05, 1.4, 0.2, 3.9, 1.0, PART.FIX, '#9aa3ad', 6, 'y'));
    roofY = 3.3;
  } else if (key === 'hovercraft') {
    parts.push(plan([[-hw, -hl], [hw, -hl], [hw, hl - 0.9], [hw - 0.6, hl], [-hw + 0.6, hl], [-hw, hl - 0.9]], -0.1, 0.75, PART.FIX, '#17191c')); // skirt
    parts.push(box(W * 0.86, 0.55, L * 0.82, 0, 1.0, 0.1, PART.PAINT, '#fff'));
    parts.push(box(W * 0.6, 1.0, 2.2, 0, 1.75, 0.9, PART.PAINT, '#fff'));
    parts.push(box(W * 0.62, 0.42, 2.0, 0, 1.92, 1.0, PART.GLASS, glass));
    for (const sx of [1, -1]) parts.push(cyl(0.95, 0.95, 0.35, sx * 0.85, 2.0, -hl + 0.7, PART.FIX, '#2b2e33', 14));
    roofY = 2.4;
  }
  const m = mergeParts(parts);
  const cc = circlesFor(W, L);
  return { ...m, wheels: [], wheelR: 0.3, circles: cc.circles, cr: cc.cr, roofY, hl: { x: hw * 0.5, y: Math.min(1.2, roofY * 0.5), z: hl - 0.4 }, seat: t.rider ? { y: 0.82, z: -0.3, lean: 0.3, reach: -1.15 } : null };
}

function buildTemplate(key) {
  const t = VTYPES[key];
  if (t.boat) return buildBoat(key);
  if (t.bike) return buildBike(key);
  const parts = [];
  const W = t.w, L = t.l, hl = L / 2;
  const dark = '#1e2024', trim = '#2b2e33', glass = '#1d2a35', chrome = '#9aa1a8';
  let roofY = 1.45, hlY = 0.7, tlY = 0.75, plateY = 0.42, frontZ = hl, rearZ = -hl;
  const std = (lower, cabin, roofZ0, roofZ1, ry, cabW) => {
    parts.push(extrude(lower, W, PART.PAINT, '#ffffff'));
    parts.push(extrude(cabin, cabW, PART.GLASS, glass));
    parts.push(box(cabW + 0.02, 0.06, roofZ1 - roofZ0, 0, ry, (roofZ0 + roofZ1) / 2, PART.PAINT, '#ffffff'));
    // pillars hint (paint strips on glass sides)
    roofY = ry;
  };
  if (key === 'sedan' || key === 'taxi' || key === 'police') {
    std([[-2.25, 0.32], [2.25, 0.32], [2.3, 0.6], [2.18, 0.88], [0.95, 0.99], [-1.55, 1.0], [-2.2, 0.93], [-2.3, 0.62]],
      [[0.92, 0.98], [0.12, 1.42], [-1.05, 1.42], [-1.68, 0.99]], -1.02, 0.1, 1.44, W - 0.24);
    hlY = 0.72; tlY = 0.8;
  } else if (key === 'sports') {
    std([[-2.2, 0.28], [2.2, 0.28], [2.26, 0.5], [2.1, 0.72], [0.6, 0.86], [-1.6, 0.9], [-2.15, 0.84], [-2.26, 0.55]],
      [[0.66, 0.85], [-0.18, 1.18], [-0.98, 1.18], [-1.76, 0.89]], -0.96, -0.2, 1.19, W - 0.3);
    parts.push(box(1.75, 0.06, 0.32, 0, 1.06, -1.98, PART.PAINT, '#ffffff'));
    parts.push(box(0.08, 0.16, 0.12, 0.6, 0.97, -1.98, PART.FIX, dark));
    parts.push(box(0.08, 0.16, 0.12, -0.6, 0.97, -1.98, PART.FIX, dark));
    hlY = 0.6; tlY = 0.72;
  } else if (key === 'super') {
    std([[-2.25, 0.25], [2.25, 0.25], [2.32, 0.42], [2.0, 0.6], [0.4, 0.8], [-1.9, 0.88], [-2.28, 0.74]],
      [[0.5, 0.79], [-0.3, 1.1], [-1.05, 1.1], [-1.85, 0.87]], -1.0, -0.35, 1.11, W - 0.4);
    parts.push(box(1.9, 0.05, 0.4, 0, 1.08, -2.05, PART.PAINT, '#ffffff'));
    parts.push(box(0.06, 0.2, 0.1, 0.7, 0.96, -2.05, PART.FIX, dark));
    parts.push(box(0.06, 0.2, 0.1, -0.7, 0.96, -2.05, PART.FIX, dark));
    parts.push(box(W + 0.02, 0.18, 0.9, 0, 0.5, -0.6, PART.FIX, '#111111'));
    hlY = 0.5; tlY = 0.68;
  } else if (key === 'van') {
    parts.push(extrude([[-2.5, 0.38], [2.5, 0.38], [2.55, 0.72], [2.45, 1.02], [1.7, 1.1], [-2.5, 1.1]], W, PART.PAINT, '#ffffff'));
    parts.push(box(W, 1.25, 3.75, 0, 1.72, -0.62, PART.PAINT, '#ffffff'));
    parts.push(extrude([[2.42, 1.05], [1.45, 2.18], [1.25, 2.18], [1.25, 1.05]], W - 0.12, PART.GLASS, glass));
    parts.push(box(W - 0.1, 0.06, 0.25, 0, 2.21, 1.36, PART.PAINT, '#ffffff'));
    parts.push(box(W + 0.01, 0.12, 3.6, 0, 1.4, -0.6, PART.STRIPE, '#e63946'));
    roofY = 2.35; hlY = 0.82; tlY = 1.0;
  } else if (key === 'ambulance') {
    parts.push(extrude([[-2.8, 0.4], [2.8, 0.4], [2.85, 0.74], [2.72, 1.04], [1.95, 1.12], [-2.8, 1.12]], W, PART.PAINT, '#ffffff'));
    parts.push(box(W, 1.45, 3.9, 0, 1.84, -0.85, PART.PAINT, '#ffffff'));
    parts.push(extrude([[2.68, 1.07], [1.75, 2.12], [1.1, 2.12], [1.1, 1.07]], W - 0.12, PART.GLASS, glass));
    parts.push(box(W - 0.1, 0.06, 0.7, 0, 2.15, 1.45, PART.PAINT, '#ffffff'));
    parts.push(box(W + 0.02, 0.22, 5.4, 0, 1.15, -0.1, PART.STRIPE, '#e10600'));
    parts.push(box(W + 0.02, 0.06, 5.4, 0, 1.35, -0.1, PART.FIX, '#ffd23f'));
    for (const sx of [1, -1]) { parts.push(box(0.04, 0.5, 0.14, sx * (W / 2 + 0.01), 1.95, -0.9, PART.FIX, '#e10600')); parts.push(box(0.04, 0.14, 0.5, sx * (W / 2 + 0.01), 1.95, -0.9, PART.FIX, '#e10600')); }
    parts.push(box(0.5, 0.12, 0.3, 0.45, 2.62, 1.0, PART.SIRR, '#ff2020'), box(0.5, 0.12, 0.3, -0.45, 2.62, 1.0, PART.SIRB, '#2050ff'));
    parts.push(box(0.3, 0.1, 0.2, 0.75, 2.6, -2.7, PART.SIRR, '#ff2020'), box(0.3, 0.1, 0.2, -0.75, 2.6, -2.7, PART.SIRB, '#2050ff'));
    roofY = 2.56; hlY = 0.82; tlY = 1.1;
  } else if (key === 'firetruck') {
    parts.push(box(W, 2.1, 2.4, 0, 1.55, 2.9, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.06, 0.9, 0.06, 0, 2.05, 4.11, PART.GLASS, glass));
    parts.push(box(W + 0.02, 0.6, 1.7, 0, 2.1, 2.9, PART.GLASS, glass));
    parts.push(box(W, 1.9, 5.6, 0, 1.55, -1.25, PART.PAINT, '#ffffff'));
    for (let k = 0; k < 4; k++) parts.push(box(W + 0.02, 0.5, 1.1, 0, 1.4, 0.95 - k * 1.38, PART.FIX, '#b0b6bd')); // lockers
    parts.push(box(W + 0.03, 0.12, 8.2, 0, 0.82, 0, PART.STRIPE, '#ffffff'));
    parts.push(box(0.12, 0.12, 6.6, 0.5, 2.85, -0.9, PART.FIX, '#c9ced6'), box(0.12, 0.12, 6.6, -0.5, 2.85, -0.9, PART.FIX, '#c9ced6')); // ladder
    for (let k = 0; k < 9; k++) parts.push(box(1.0, 0.06, 0.08, 0, 2.85, 2.2 - k * 0.78, PART.FIX, '#c9ced6'));
    parts.push(box(0.6, 0.14, 0.32, 0.55, 2.68, 3.6, PART.SIRR, '#ff2020'), box(0.6, 0.14, 0.32, -0.55, 2.68, 3.6, PART.SIRB, '#ff2020'));
    roofY = 2.95; hlY = 0.95; tlY = 1.0;
  } else if (key === 'pickup') {
    parts.push(extrude([[-2.55, 0.42], [2.55, 0.42], [2.6, 0.78], [2.45, 1.06], [1.2, 1.12], [-2.55, 1.12]], W, PART.PAINT, '#ffffff'));
    parts.push(extrude([[1.18, 1.1], [0.5, 1.72], [-0.62, 1.72], [-0.72, 1.1]], W - 0.18, PART.GLASS, glass));
    parts.push(box(W - 0.16, 0.06, 1.15, 0, 1.74, -0.07, PART.PAINT, '#ffffff'));
    parts.push(box(0.08, 0.42, 1.8, W / 2 - 0.04, 1.33, -1.65, PART.PAINT, '#ffffff'));
    parts.push(box(0.08, 0.42, 1.8, -W / 2 + 0.04, 1.33, -1.65, PART.PAINT, '#ffffff'));
    parts.push(box(W, 0.42, 0.08, 0, 1.33, -2.53, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.2, 0.04, 1.75, 0, 1.13, -1.65, PART.FIX, '#2a2a2a'));
    roofY = 1.76; hlY = 0.85; tlY = 1.0;
  } else if (key === 'bus') {
    parts.push(box(W, 2.6, L, 0, 1.75, 0, PART.PAINT, '#ffffff'));
    parts.push(box(W + 0.02, 0.95, L - 1.2, 0, 2.3, -0.3, PART.GLASS, glass));
    parts.push(box(W - 0.2, 1.5, 0.04, 0, 2.15, hl + 0.01, PART.GLASS, glass));
    parts.push(box(1.0, 1.9, 0.05, W / 2 - 0.55, 1.4, hl - 1.4, PART.FIX, '#222')); // door hint (front right... visual only)
    parts.push(box(W + 0.03, 0.25, L - 0.2, 0, 0.75, 0, PART.STRIPE, '#ffffff'));
    parts.push(box(W - 0.3, 0.2, L - 1, 0, 3.12, 0, PART.FIX, '#cfd3d6'));
    roofY = 3.05; hlY = 0.75; tlY = 0.9;
  } else if (key === 'armored') {
    parts.push(extrude([[1.2, 0.55], [3.0, 0.55], [3.05, 0.9], [2.85, 1.25], [2.2, 1.32], [1.2, 1.32]], W, PART.PAINT, '#ffffff'));
    parts.push(extrude([[2.15, 1.3], [1.4, 2.2], [1.2, 2.2], [1.2, 1.3]], W - 0.14, PART.GLASS, glass));
    parts.push(box(W - 0.1, 0.06, 0.3, 0, 2.23, 1.32, PART.PAINT, '#ffffff'));
    parts.push(box(W + 0.02, 2.3, 4.1, 0, 1.75, -0.95, PART.PAINT, '#ffffff'));
    parts.push(box(W + 0.03, 0.3, 4.1, 0, 2.2, -0.95, PART.STRIPE, '#ffd23f'));
    parts.push(box(W, 0.4, L, 0, 0.55, 0, PART.FIX, '#2a2d31'));
    roofY = 2.9; hlY = 0.95; tlY = 1.1;
  }
  else if (key === 'muscle' || key === 'rocket') {
    std([[-2.35, 0.32], [2.35, 0.32], [2.4, 0.64], [2.3, 0.9], [0.7, 0.97], [-1.75, 1.0], [-2.32, 0.94], [-2.4, 0.64]],
      [[0.65, 0.96], [-0.05, 1.34], [-1.05, 1.34], [-1.6, 0.98]], -1.05, -0.05, 1.36, W - 0.26);
    parts.push(box(0.62, 0.14, 0.9, 0, 1.0, 1.35, PART.FIX, '#16181b')); // hood scoop
    parts.push(box(0.16, 0.012, 4.5, 0.22, 1.37, 0.05, PART.STRIPE, '#ffffff'));
    parts.push(box(0.16, 0.012, 4.5, -0.22, 1.37, 0.05, PART.STRIPE, '#ffffff'));
    if (key === 'rocket') {
      for (const sx of [0.42, -0.42]) parts.push(cyl(0.2, 0.26, 0.6, sx, 0.7, -2.45, PART.FIX, '#3a3d42', 10));
      parts.push(box(0.06, 0.55, 0.7, 0, 1.6, -1.9, PART.PAINT, '#ffffff'));
    }
    hlY = 0.7; tlY = 0.78;
  } else if (key === 'suv') {
    parts.push(extrude([[-2.4, 0.45], [2.4, 0.45], [2.45, 0.85], [2.3, 1.15], [1.2, 1.2], [-2.4, 1.2]], W, PART.PAINT, '#ffffff'));
    parts.push(extrude([[1.15, 1.18], [0.5, 1.86], [-2.32, 1.86], [-2.4, 1.18]], W - 0.14, PART.GLASS, glass));
    parts.push(box(W - 0.1, 0.07, 2.85, 0, 1.89, -0.92, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.4, 0.06, 2.2, 0, 2.0, -0.9, PART.FIX, '#2b2e33')); // roof rack
    roofY = 1.95; hlY = 0.95; tlY = 1.05;
  } else if (key === 'jeep') {
    parts.push(extrude([[-2.05, 0.5], [2.05, 0.5], [2.1, 0.95], [1.95, 1.18], [0.6, 1.2], [-2.05, 1.2]], W, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.2, 0.6, 0.05, 0, 1.55, 0.55, PART.GLASS, glass));
    parts.push(box(W - 0.1, 0.06, 0.08, 0, 1.86, 0.55, PART.FIX, '#2b2e33'));
    for (const sx of [1, -1]) parts.push(box(0.07, 0.9, 0.07, sx * (W / 2 - 0.12), 1.62, -0.9, PART.FIX, '#2b2e33'));
    parts.push(box(W - 0.2, 0.07, 0.07, 0, 2.06, -0.9, PART.FIX, '#2b2e33'));
    parts.push(box(W - 0.4, 0.35, 1.0, 0, 1.38, -0.5, PART.FIX, '#3b2a1e')); // seats
    parts.push(cyl(0.42, 0.42, 0.26, 0, 1.15, -2.2, PART.FIX, '#161616', 12)); // spare tyre
    roofY = 2.06; hlY = 0.98; tlY = 1.0;
  } else if (key === 'limo') {
    std([[-3.6, 0.34], [3.6, 0.34], [3.65, 0.62], [3.5, 0.9], [2.1, 0.98], [-3.0, 1.0], [-3.55, 0.92], [-3.65, 0.62]],
      [[2.05, 0.97], [1.3, 1.42], [-2.7, 1.42], [-3.1, 0.99]], -2.7, 1.3, 1.44, W - 0.24);
    parts.push(box(W + 0.02, 0.06, 6.4, 0, 0.62, 0, PART.FIX, '#c0c0c0'));
    hlY = 0.72; tlY = 0.82;
  } else if (key === 'luxury') {
    std([[-2.55, 0.33], [2.55, 0.33], [2.6, 0.64], [2.45, 0.92], [1.0, 1.0], [-1.8, 1.02], [-2.5, 0.95], [-2.6, 0.64]],
      [[0.95, 0.99], [0.2, 1.45], [-1.2, 1.45], [-1.85, 1.01]], -1.2, 0.2, 1.46, W - 0.24);
    parts.push(box(0.9, 0.36, 0.06, 0, 0.66, 2.58, PART.FIX, '#d9d9d9')); // grille
    parts.push(box(0.08, 0.14, 0.08, 0, 1.0, 2.45, PART.FIX, '#d4af37')); // mascot
    hlY = 0.74; tlY = 0.82;
  } else if (key === 'racecar') {
    parts.push(box(0.9, 0.42, 3.4, 0, 0.5, 0.1, PART.PAINT, '#ffffff'));
    parts.push(extrude([[1.8, 0.32], [2.45, 0.3], [2.45, 0.4], [1.8, 0.7]], 0.6, PART.PAINT, '#ffffff'));
    for (const sx of [1, -1]) parts.push(box(0.4, 0.38, 1.5, sx * 0.62, 0.45, -0.4, PART.PAINT, '#ffffff'));
    parts.push(box(W, 0.06, 0.55, 0, 0.22, 2.25, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.3, 0.09, 0.5, 0, 1.15, -2.2, PART.PAINT, '#ffffff'));
    for (const sx of [1, -1]) parts.push(box(0.05, 0.6, 0.6, sx * (W / 2 - 0.17), 0.95, -2.2, PART.FIX, '#16181b'));
    parts.push(box(0.5, 0.45, 0.6, 0, 1.0, -0.6, PART.FIX, '#16181b')); // airbox
    parts.push(box(0.36, 0.3, 0.36, 0, 0.95, 0.3, PART.FIX, '#ffd23f')); // helmet
    parts.push(box(W + 0.01, 0.1, 3.0, 0, 0.62, 0.1, PART.STRIPE, '#111111'));
    roofY = 1.2; hlY = 0.4; tlY = 0.8;
  } else if (key === 'monster') {
    parts.push(extrude([[-2.6, 0.42], [2.6, 0.42], [2.65, 0.78], [2.5, 1.08], [1.2, 1.14], [-2.6, 1.14]], W - 0.4, PART.PAINT, '#ffffff'));
    parts.push(extrude([[1.18, 1.1], [0.5, 1.72], [-0.62, 1.72], [-0.72, 1.1]], W - 0.6, PART.GLASS, glass));
    parts.push(box(W - 0.58, 0.06, 1.15, 0, 1.74, -0.07, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.2, 0.25, L - 0.6, 0, 0.25, 0, PART.FIX, '#16181b')); // chassis
    parts.push(box(W - 0.8, 0.35, 0.25, 0, 1.95, 0.4, PART.FIX, '#16181b')); // light bar
    roofY = 1.76; hlY = 0.85; tlY = 1.0;
  } else if (key === 'truck') {
    parts.push(box(W, 2.0, 2.3, 0, 1.75, 2.6, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.06, 0.8, 0.06, 0, 2.15, 3.76, PART.GLASS, glass));
    parts.push(box(W + 0.02, 0.7, 1.6, 0, 2.25, 2.6, PART.GLASS, glass));
    parts.push(box(W - 0.2, 2.9, 4.9, 0, 2.35, -1.15, PART.STRIPE, '#f1f1f1'));
    parts.push(box(W - 0.18, 0.4, 4.6, 0, 1.0, -1.15, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.4, 0.3, L - 0.4, 0, 0.55, 0, PART.FIX, '#1e2024'));
    for (const sx of [1, -1]) parts.push(cyl(0.08, 0.08, 1.6, sx * (W / 2 - 0.15), 3.0, 1.5, PART.FIX, '#c0c0c0', 6, 'y'));
    roofY = 3.85; hlY = 0.95; tlY = 1.05;
  } else if (key === 'amphib') {
    parts.push(plan([[-1.05, -2.5], [1.05, -2.5], [1.05, 1.6], [0.5, 2.5], [-0.5, 2.5], [-1.05, 1.6]], 0.45, 1.25, PART.PAINT, '#fff'));
    parts.push(box(W - 0.4, 0.85, 2.0, 0, 1.65, -0.4, PART.PAINT, '#ffffff'));
    parts.push(box(W - 0.36, 0.45, 1.8, 0, 1.75, -0.3, PART.GLASS, glass));
    parts.push(cyl(0.2, 0.2, 0.3, 0, 0.6, -2.6, PART.FIX, '#2b2e33', 8)); // prop
    roofY = 2.1; hlY = 1.0; tlY = 1.05;
  }
  // common details
  const bw = key === 'bus' ? W : W + 0.04;
  parts.push(box(bw, 0.17, 0.2, 0, 0.42, frontZ - 0.05, PART.FIX, trim));
  parts.push(box(bw, 0.17, 0.2, 0, 0.45, rearZ + 0.05, PART.FIX, trim));
  const hx = W / 2 - 0.32;
  const [hz, tz] = LIGHTZ[key] || [hl + 0.01, -hl - 0.01];
  for (const s of [1, -1]) {
    parts.push(box(0.38, 0.15, 0.12, s * hx, hlY, hz, PART.HEAD, '#fff7d6'));
    parts.push(box(0.36, 0.14, 0.12, s * (W / 2 - 0.26), tlY, tz, PART.TAIL, '#d01616'));
    if (key !== 'bus') parts.push(box(0.12, 0.08, 0.14, s * (W / 2 + 0.05), roofY - 0.42, key === 'van' ? 1.25 : 0.85, PART.PAINT, '#ffffff'));
  }
  for (const s of [1, -1]) {
    const ip = s > 0 ? PART.INDL : PART.INDR; // local +x is the driver's left
    parts.push(box(0.16, 0.1, 0.1, s * (W / 2 - 0.08), hlY, hz - 0.02, ip, '#ffae1a'));
    parts.push(box(0.14, 0.1, 0.1, s * (W / 2 - 0.12), tlY + 0.14, tz + 0.01, ip, '#ffae1a'));
    parts.push(box(0.12, 0.08, 0.1, s * (W / 2 - 0.55), tlY, tz + 0.01, PART.REV, '#f4f4f4'));
  }
  parts.push(box(0.52, 0.12, 0.04, 0, plateY, frontZ + 0.12, PART.FIX, '#f2c40d'));
  parts.push(box(0.52, 0.12, 0.04, 0, plateY + 0.05, rearZ - 0.12, PART.FIX, '#f2c40d'));
  parts.push(box(0.8, 0.16, 0.1, 0, hlY, hz - 0.02, PART.FIX, '#111317'));
  if (key === 'police') {
    parts.push(box(0.6, 0.12, 0.3, 0.3, roofY + 0.09, -0.45, PART.SIRR, '#ff2020'));
    parts.push(box(0.6, 0.12, 0.3, -0.3, roofY + 0.09, -0.45, PART.SIRB, '#2050ff'));
    parts.push(box(W + 0.012, 0.14, L - 0.6, 0, 0.72, 0, PART.STRIPE, '#1e4fd8'));
  }
  if (key === 'taxi') {
    parts.push(box(0.62, 0.22, 0.26, 0, roofY + 0.13, -0.45, PART.TAXI, '#ffe066'));
    parts.push(box(W + 0.01, 0.1, L - 0.8, 0, 0.78, 0, PART.STRIPE, '#222222'));
  }
  if (t.lift) for (const p of parts) p.geo.translate(0, t.lift, 0);
  if (t.lift) roofY += t.lift;
  // merge
  const pos = [], nrm = [], colr = [], glow = [], part = [];
  const c = new THREE.Color();
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const a = g.attributes.position, n = g.attributes.normal;
    c.set(p.color);
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      colr.push(c.r, c.g, c.b); glow.push(0); part.push(p.part);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  geo.computeBoundingSphere();
  // wheel layout
  const wr = t.wheelR;
  const wx = W / 2 - 0.16;
  const fz = t.wb / 2 + (key === 'bus' ? 2.0 : 0.05), rz = -t.wb / 2 + (key === 'bus' ? 1.2 : 0.05);
  const wheels = [
    { x: wx, z: fz, front: true }, { x: -wx, z: fz, front: true },
    { x: wx, z: rz, front: false }, { x: -wx, z: rz, front: false },
  ];
  // collision circles along length
  const r = (W / 2) * 0.96;
  const span = L - 2 * r;
  const nC = Math.max(2, Math.ceil(span / (r * 1.15)) + 1);
  const circles = [];
  for (let i = 0; i < nC; i++) circles.push(-span / 2 + (span * i) / (nC - 1));
  return { geo, part: new Uint8Array(part), wheels, wheelR: wr, wheelW: t.wheelW || 1, circles, cr: r, roofY, hl: { x: hx, y: hlY + (t.lift || 0), z: hz } };
}

// swell height used by every floating hull; storms raise the sea
export function waveH(x, z, t) {
  const w = G.weather;
  const a = 0.13 + (w ? (w.rain || 0) * 0.22 + (w.storm || 0) * 0.45 : 0);
  return a * (Math.sin(x * 0.21 + t * 1.3) * 0.6 + Math.sin(z * 0.17 - t * 1.1 + 1.3) * 0.45 + Math.sin((x + z) * 0.37 + t * 2.1) * 0.25);
}

export function getTemplate(key) { if (!templates[key]) templates[key] = buildTemplate(key); return templates[key]; }

export function initVehicleRendering(scene) {
  bodyMat = glowMaterial({ metalness: 0.12, roughness: 0.32, envMapIntensity: 1.15 }, false, 'standard');
  // turn into phong-like shiny look using Lambert + subtle (keep Lambert for perf)
  const tire = new THREE.CylinderGeometry(1, 1, 0.26, 12).rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.58, 0.58, 0.28, 8).rotateZ(Math.PI / 2);
  const pos = [], nrm = [], colr = [];
  const add = (g, hex) => {
    const n = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex);
    const a = n.attributes.position, nn = n.attributes.normal;
    for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); nrm.push(nn.getX(i), nn.getY(i), nn.getZ(i)); colr.push(c.r, c.g, c.b); }
  };
  add(tire, '#161616'); add(hub, '#aeb4ba');
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  wg.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  wheelMesh = new THREE.InstancedMesh(wg, new THREE.MeshLambertMaterial({ vertexColors: true }), MAXV * 4);
  wheelMesh.count = MAXV * 4;
  wheelMesh.castShadow = true;
  wheelMesh.frustumCulled = false;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAXV * 4; i++) wheelMesh.setMatrixAt(i, zero);
  scene.add(wheelMesh);
  // soft contact shadows under cars
  blobMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: G.textures.blob, transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAXV);
  for (let i = 0; i < MAXV; i++) blobMesh.setMatrixAt(i, zero);
  blobMesh.frustumCulled = false; blobMesh.renderOrder = 2;
  scene.add(blobMesh);
  // volumetric headlight beams (night)
  const cone = new THREE.ConeGeometry(3.3, 17, 14, 1, true);
  cone.translate(0, -8.5, 0); cone.rotateX(-Math.PI / 2);
  const cp = cone.attributes.position, along = new Float32Array(cp.count);
  for (let i = 0; i < cp.count; i++) along[i] = cp.getZ(i) / 17;
  cone.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
  beamMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uInt: { value: 0 } }]),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
    vertexShader: `attribute float aAlong; varying float vA; varying float vF; varying float vD;
      void main(){ vA = aAlong; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal); vF = abs(dot(n, normalize(-mv.xyz))); vD = -mv.z;
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uInt; uniform float fogNear; uniform float fogFar; varying float vA; varying float vF; varying float vD;
      void main(){ float f = 1.0 - smoothstep(fogNear, fogFar, vD);
        float va = clamp(vA, 0.0, 1.0); float vf = clamp(vF, 0.0, 1.0);
        float a = pow(1.0 - va, 1.8) * smoothstep(0.0, 0.06, va) * vf * vf * uInt * f;
        a = clamp(a, 0.0, 1.0);
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.76) * a, a); }`,
  });
  beamMesh = new THREE.InstancedMesh(cone, beamMat, MAXV * 2);
  for (let i = 0; i < MAXV * 2; i++) beamMesh.setMatrixAt(i, zero);
  beamMesh.frustumCulled = false; beamMesh.renderOrder = 7;
  scene.add(beamMesh);
  freeSlots.length = 0;
  for (let i = MAXV - 1; i >= 0; i--) freeSlots.push(i);
}
const freeSlots = [];

let VID = 1;
const _boxes = [];
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _UPV = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- doors (v3)
// The body is one merged mesh; a door only exists while it is open: the panel (in the car's paint, with its window
// and handle) swings out on its front hinge, and a dark aperture covers the closed door drawn on the body.
const DOOR_MATS = {};
function doorMats() {
  if (!DOOR_MATS.glass) {
    DOOR_MATS.glass = new THREE.MeshStandardMaterial({ color: 0x1d2a35, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.75 });
    DOOR_MATS.dark = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.9 });
    DOOR_MATS.trim = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.3, metalness: 0.8 });
  }
  return DOOR_MATS;
}
const NO_DOOR = new Set(['bus', 'rocket', 'hovercraft', 'amphib', 'racecar', 'bicycle']);
function doorShape(v) {
  const t = v.t, tp = v.tp;
  if (tp.doorShape !== undefined) return tp.doorShape;
  if (t.bike || t.boat || t.pedal || NO_DOOR.has(v.key)) return (tp.doorShape = null);
  const L = t.l, dl = Math.max(0.95, Math.min(1.25, L * 0.24)), dz = Math.min(0.6, L / 2 - 1.2), lift = t.lift || 0;
  const y0 = 0.34 + lift, y1 = Math.max(y0 + 0.8, (tp.roofY || 1.45) - 0.08), yw = y0 + (y1 - y0) * 0.56;
  return (tp.doorShape = { dl, zf: dz + dl / 2, y0, y1, yw, x: t.w / 2 });
}

export class Vehicle {
  constructor(key, x, z, yaw, opts = {}) {
    this.id = VID++;
    this.key = key;
    this.t = VTYPES[key];
    const tp = getTemplate(key);
    this.tp = tp;
    this.geo = tp.geo.clone();
    this.basePos = Float32Array.from(this.geo.attributes.position.array);
    this.color = new THREE.Color(opts.color || rng.pick(this.t.colors));
    this.setPaint(this.color);
    this.mesh = new THREE.Mesh(this.geo, bodyMat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.rotation.order = 'YXZ';
    this.pos = new THREE.Vector3(x, this.t.boat ? WORLD.WATER_Y : G.city.groundHeight(x, z), z);
    // per-car tuning from the garage (engine, grip, armour)
    this.mod = Object.assign({ speed: 1, accel: 1, grip: 1, armor: 1 }, opts.mod || {});
    this.depth = 0; this.depthV = 0; this.swimming = false; this.jumpCd = 0; this.gunCd = 0; this.boostT = 0; this.bob = 0;
    this.vel = new THREE.Vector3();
    this.yaw = yaw; this.yawRate = 0; this.steer = 0;
    this.pitch = 0; this.roll = 0; this.vPitch = 0; this.vRoll = 0;
    this.input = { throttle: 0, steer: 0, handbrake: false, brake: false };
    this.health = this.t.health; this.maxHealth = this.t.health;
    this.driver = null; this.passengers = [];
    this.alive = true; this.burning = 0; this.wreck = false;
    this.sleeping = true;
    this.airborne = false; this.airT = 0; this.airStart = null;
    this.wheelSpin = 0;
    this.slot = freeSlots.pop();
    this.mass = this.t.mass;
    this.inertia = (this.mass * (this.t.w * this.t.w + this.t.l * this.t.l)) / 12;
    this.siren = false; this.sirenPhase = 0;
    this.lightsOn = false; this.braking = false;
    this.glowSig = -1;
    this.skid = 0;
    this.sinking = 0;
    this.lastHitBy = null; this.lastHitTime = -10;
    this.mission = !!opts.mission;
    this.parked = !!opts.parked;
    this.isPolice = key === 'police' || key === 'policeboat';
    this.isEMS = !!this.t.ems;
    this.signal = 0; this.hazard = false;
    this.personal = !!opts.personal;
    this.locked = !!opts.locked;
    this.lastTouched = -100;
    this.ai = null;
    this.radio = Math.floor(Math.random() * 3);
    this.speed = 0;
    this.horn = false;
    this.deform = 0;
    this.smokeT = 0;
    this.lastSkid = [null, null];
    G.scene.add(this.mesh);
    this.syncMesh();
  }

  // open (1) / close (0) the door on one side (+1 left = the driver's, -1 right); it animates in updateDoors()
  setDoor(side, open) {
    const D = doorShape(this); if (!D) return;
    this.doors = this.doors || {};
    let d = this.doors[side];
    if (!d && open) {
      const M = doorMats();
      // the same paint as the body (bodyMat: metalness .12, roughness .32, live environment reflections)
      const paint = new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.32, metalness: 0.12, envMapIntensity: 1.15, envMap: bodyMat.envMap || null });
      const g = new THREE.Group(); g.name = 'door';
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.07, D.yw - D.y0, D.dl).translate(0, (D.y0 + D.yw) / 2, -D.dl / 2), paint);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.035, D.y1 - D.yw - 0.04, D.dl - 0.14).translate(0, (D.yw + D.y1) / 2 - 0.01, -D.dl / 2 - 0.05), M.glass);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.16).translate(side * 0.045, D.yw - 0.1, -D.dl + 0.28), M.trim);
      panel.castShadow = true; g.add(panel, win, handle);
      g.position.set(side * (D.x + 0.02), 0, D.zf);
      const hole = new THREE.Mesh(new THREE.BoxGeometry(0.02, D.y1 - D.y0 - 0.05, D.dl - 0.05).translate(side * (D.x + 0.008), (D.y0 + D.y1) / 2, D.zf - D.dl / 2), M.dark);
      this.mesh.add(g); this.mesh.add(hole);
      d = this.doors[side] = { g, hole, paint, a: 0, want: 0, side };
      G.counters.doorsMade = (G.counters.doorsMade || 0) + 1; // (resource accounting, checked by tools/doors.mjs)
    }
    if (d) d.want = open ? 1 : 0;
  }
  updateDoors(dt) {
    // the driver getting in / out drives the left door; doorHoldT keeps a door open a moment after leaving
    const drv = this.driver, ea = drv && drv.enterAnim;
    if (ea && ea.t < 0.62) this.setDoor(ea.side || 1, true);
    else if (this.doorHoldT > 0) { this.doorHoldT -= dt; this.setDoor(this.doorHoldSide || 1, this.doorHoldT > 0.25); }
    else if (this.doors) for (const k in this.doors) this.doors[k].want = 0;
    if (!this.doors) return;
    for (const k in this.doors) {
      const d = this.doors[k];
      d.a += Math.sign(d.want - d.a) * Math.min(Math.abs(d.want - d.a), dt * (d.want ? 4.2 : 3.2));
      const e = d.a * d.a * (3 - 2 * d.a);
      d.g.rotation.y = -d.side * e * 1.15;
      d.hole.visible = d.a > 0.04;
      if (d.want === 0 && d.a <= 0) { this.mesh.remove(d.g); this.mesh.remove(d.hole); d.g.children.forEach((c) => c.geometry.dispose()); d.hole.geometry.dispose(); d.paint.dispose(); delete this.doors[k]; G.counters.doorsFreed = (G.counters.doorsFreed || 0) + 1; if (G.audio && this.driver && this.driver.isPlayer) G.audio.door(); }
    }
    if (!Object.keys(this.doors).length) this.doors = null;
  }
  openDoorBriefly(side = 1, t = 0.85) { if (!doorShape(this)) return; this.doorHoldT = t; this.doorHoldSide = side; }

  setPaint(c) {
    const col = this.geo.attributes.color, p = this.tp.part;
    for (let i = 0; i < p.length; i++) if (p[i] === PART.PAINT) col.setXYZ(i, c.r, c.g, c.b);
    col.needsUpdate = true;
    this.color = c.clone();
  }

  get fwdX() { return Math.sin(this.yaw); }
  get fwdZ() { return Math.cos(this.yaw); }

  localToWorld(lx, lz, out) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    out.x = this.pos.x + lx * c + lz * s;
    out.z = this.pos.z - lx * s + lz * c;
    return out;
  }

  wake() { this.sleeping = false; }

  step(dt) {
    if (!this.alive && !this.wreck) return;
    if (this.abducted) { this.vel.set(0, 0, 0); this.speed = 0; this.airborne = true; this.syncMesh(dt); return; } // in a tractor beam
    if (this.hover && this.alive) { this.hoverStep(dt); return; }
    if (this.t.boat || this.swimming) { this.boatStep(dt); return; }
    const t = this.t;
    const city = G.city;
    const inp = this.input;
    const mod = this.mod;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let vf = this.vel.x * s + this.vel.z * c;
    let vr = -this.vel.x * c + this.vel.z * s;
    const canDrive = this.alive && !this.wreck && this.driver && this.sinking === 0;
    const ground = !this.airborne;
    let throttle = canDrive ? inp.throttle : 0;
    const hb = canDrive ? inp.handbrake : (this.parked || this.wreck);
    if (!canDrive) throttle = 0;
    // rocket car: Shift fires the rocket booster, G jumps
    const rocket = canDrive && t.rocket && inp.boost && throttle > 0.05;
    this.boostT = rocket ? this.boostT + dt : 0;
    this.jumpCd -= dt;
    if (canDrive && t.rocket && inp.special && ground && this.jumpCd <= 0) {
      this.jumpCd = 1.2; this.airborne = true; this.airStart = this.pos.clone(); this.airT = 0; this.vel.y = 10.5;
      if (G.effects) G.effects.dust(this.pos.x, this.pos.y, this.pos.z, 12);
      if (G.audio) G.audio.shot('rpg', this.pos.x, this.pos.z, true);
    }
    const vmaxE = t.vmax * mod.speed * (rocket ? 1.6 : 1), accE = t.accel * mod.accel + (rocket ? 24 : 0);
    const gripE = t.grip * mod.grip, latE = t.lat * mod.grip;
    // steering
    const spd = Math.abs(vf);
    const steerLim = t.steer * lerp(1, 0.32, clamp(spd / 45, 0, 1));
    this.steer = damp(this.steer, (canDrive ? inp.steer : this.steer * 0.9) * steerLim, 9, dt);
    if (ground) {
      let target = (-vf * Math.tan(this.steer)) / t.wb;
      const maxYaw = (latE * (hb ? 2.4 : 1.35)) / Math.max(spd, 4);
      target = clamp(target, -maxYaw, maxYaw);
      if (hb && spd > 4) target *= 1.45;
      const grip = hb ? 4 : gripE;
      this.yawRate = damp(this.yawRate, target, grip, dt);
    } else {
      this.yawRate *= Math.exp(-0.5 * dt);
    }
    this.yaw += this.yawRate * dt;
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw);
    vf = this.vel.x * s2 + this.vel.z * c2;
    vr = -this.vel.x * c2 + this.vel.z * s2;

    this.braking = false;
    if (ground) {
      // longitudinal
      let a = 0;
      const healthF = this.health < this.maxHealth * 0.25 ? 0.6 : 1;
      if (throttle > 0.05) {
        if (vf < -0.8) { a = t.brake * throttle; this.braking = true; }
        else { const f = 1 - clamp(vf / (vmaxE * healthF), 0, 1.2) ** 2; a = accE * throttle * Math.max(f, -0.5) * (vf < 4 ? 1.25 : 1); }
      } else if (throttle < -0.05) {
        if (vf > 0.8) { a = -t.brake * -throttle; this.braking = true; }
        else { const f = 1 - clamp(-vf / 13, 0, 1.2); a = -accE * 0.6 * -throttle * f; }
      }
      vf += a * dt;
      // resistance
      vf -= vf * (0.03 + Math.abs(vf) * 0.0009) * dt;
      if (Math.abs(throttle) < 0.05) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 1.4 * dt);
      if (hb) { vf -= Math.sign(vf) * Math.min(Math.abs(vf), (canDrive ? 7 : 11) * dt); if (canDrive && Math.abs(vf) > 1) this.braking = true; }
      // lateral friction (saturating)
      const wet = G.weather ? 1 - G.weather.rain * 0.18 : 1;
      const maxLat = (hb ? latE * 0.32 : latE) * wet * dt;
      const corr = clamp(-vr, -maxLat, maxLat);
      vr += corr;
      vr *= Math.exp(-(spd < 3 ? 6 : 0.4) * dt);
      this.skid = clamp((Math.abs(vr) - 2.5) / 5, 0, 1);
      if (hb && spd > 6) this.skid = Math.max(this.skid, 0.6);
      if (throttle > 0.8 && vf > 0 && vf < 7 && t.accel > 12 && !t.bike) this.skid = Math.max(this.skid, 0.5);
      this.vel.x = s2 * vf - c2 * vr;
      this.vel.z = c2 * vf + s2 * vr;
    } else {
      this.skid = 0;
    }
    this.speed = vf;

    // integrate
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // vertical
    const gh = city.groundHeight(this.pos.x, this.pos.z);
    if (this.airborne) {
      this.vel.y -= 15 * dt;
      this.pos.y += this.vel.y * dt;
      this.airT += dt;
      if (this.pos.y <= gh) {
        const impact = -this.vel.y;
        this.pos.y = gh;
        this.airborne = false;
        if (impact > 10) this.damage((impact - 10) * 12, null, 'land');
        if (impact > 4 && G.effects) G.effects.dust(this.pos.x, gh, this.pos.z, 8);
        this.vel.y = impact > 6 ? impact * 0.15 : 0;
        if (this.vel.y > 0) this.airborne = true;
        this.vPitch += impact * 0.02;
        if (this.onLand) this.onLand(this.airT);
        this.airT = 0;
      }
    } else {
      const prev = this.pos.y;
      const onRamp = this.onRamp(this.pos.x, this.pos.z);
      if (gh < prev - 0.25) {
        this.airborne = true; this.airStart = this.pos.clone(); this.airT = 0;
        this.vel.y = this.rampVy || 0;
      } else {
        this.pos.y = gh;
        this.rampVy = onRamp ? (gh - prev) / dt : 0;
        this.vel.y = 0;
      }
    }

    // water
    if (t.amphib && this.alive && city.groundHeight(this.pos.x, this.pos.z) < WORLD.WATER_Y - 0.9 && this.pos.y < WORLD.WATER_Y - 0.2) {
      // amphibious: float and switch to the propeller
      if (this.airborne && this.vel.y < -4 && G.effects) { G.effects.splash(this.pos.x, WORLD.WATER_Y, this.pos.z, 2); if (G.audio) G.audio.splash(this.pos.x, this.pos.z); }
      this.swimming = true; this.airborne = false; this.vel.y = 0; this.pos.y = WORLD.WATER_Y - 0.55; this.sinking = 0;
    } else if (!t.amphib && (this.pos.y < WORLD.WATER_Y - 0.4 || (city.isWater(this.pos.x, this.pos.z) && this.pos.y < WORLD.WATER_Y))) {
      if (this.sinking === 0) { this.sinking = 0.001; if (G.effects) G.effects.splash(this.pos.x, WORLD.WATER_Y, this.pos.z, 2.5); if (G.audio) G.audio.splash(this.pos.x, this.pos.z); }
    }
    if (this.sinking > 0) {
      this.sinking += dt;
      this.vel.x *= Math.exp(-1.5 * dt); this.vel.z *= Math.exp(-1.5 * dt);
      this.airborne = false;
      this.pos.y = Math.max(WORLD.WATER_Y - 0.6 - this.sinking * 0.5, -4);
      this.vel.y = 0;
      if (this.sinking > 6) { this.alive = false; this.removeMe = true; }
    }

    this.collideStatic(dt);
  }

  // boats, jet skis, the submarine, the hovercraft, and amphibious cars while afloat
  boatStep(dt) {
    const t = this.t, inp = this.input, mod = this.mod, city = G.city, W = WORLD.WATER_Y;
    if (!this.alive || this.wreck) {
      // a destroyed boat goes down by the stern
      this.sinking = Math.max(this.sinking, 0.001) + dt;
      this.vel.x *= Math.exp(-0.8 * dt); this.vel.z *= Math.exp(-0.8 * dt);
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      const bed = city.groundHeight(this.pos.x, this.pos.z);
      this.pos.y = Math.max(W - (this.depth || 0) - this.sinking * 0.55, bed + 0.3);
      this.airborne = false; this.vel.y = 0;
      if (this.sinking > 14) this.removeMe = true;
      return;
    }
    const drive = !!this.driver && this.sinking === 0;
    const thr = drive ? inp.throttle : 0;
    // rudder: authority grows with water flowing past it; jet skis and the hovercraft can spin on the spot
    let vf = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    this.steer = damp(this.steer, drive ? inp.steer : 0, 6, dt);
    const flow = clamp(Math.abs(vf) / 7, t.hoverCraft || this.key === 'jetski' ? 0.5 : 0.2, 1);
    const target = -this.steer * t.steer * flow * (vf < -0.5 ? -1 : 1);
    if (!this.airborne) {
      this.yawRate = damp(this.yawRate, target, 2.6, dt);
      this.yaw += this.yawRate * dt;
    }
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    vf = this.vel.x * s + this.vel.z * c;
    let vr = -this.vel.x * c + this.vel.z * s;
    if (!this.airborne) {
      const vmax = t.vmax * mod.speed * (drive && inp.boost && !t.sub && !t.amphib ? 1.18 : 1);
      let a = 0;
      if (thr > 0.05) a = vf < -0.5 ? t.accel * 1.6 * thr : t.accel * mod.accel * thr * Math.max(1 - (vf / vmax) ** 2, -0.4);
      else if (thr < -0.05) a = vf > 0.5 ? -t.accel * 1.4 * -thr : -t.accel * 0.55 * -thr * Math.max(1 - (-vf / (vmax * 0.35)) ** 2, 0);
      vf += a * dt;
      vf -= vf * (0.1 + Math.abs(vf) * 0.0025) * dt; // hull drag
      if (Math.abs(thr) < 0.05) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 0.6 * dt);
      vr *= Math.exp(-t.lat * mod.grip * dt); // sideways slip: the hovercraft drifts like on ice
      this.vel.x = s * vf - c * vr; this.vel.z = c * vf + s * vr;
    }
    this.braking = drive && thr < -0.05 && vf > 0.5;
    this.speed = vf; this.skid = 0;
    const px = this.pos.x, pz = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const bedC = city.groundHeight(this.pos.x, this.pos.z);
    if (t.amphib && bedC > W - 0.6) {
      // the wheels touch the bottom: drive up the beach
      this.swimming = false; this.airborne = false; this.vel.y = 0; this.pos.y = Math.max(bedC, this.pos.y);
      return;
    }
    if (!t.hoverCraft && !t.amphib && sp > 0.3) {
      // keep hulls off the land: probe ahead along the motion
      const k = (t.l * 0.5 + 0.4) / sp;
      const bx = this.pos.x + this.vel.x * k, bz = this.pos.z + this.vel.z * k;
      if (city.groundHeight(bx, bz) > W - (t.draft || 0.5) * 0.6 || (this.depth > 0.5 && city.groundHeight(bx, bz) > this.pos.y - 1.6)) {
        this.pos.x = px; this.pos.z = pz;
        if (sp > 5) { this.crashFx(bx, bz, sp, -this.vel.x / sp, -this.vel.z / sp); if (sp > 9) this.damage((sp - 9) * 14, null, 'crash'); }
        this.vel.x *= -0.25; this.vel.z *= -0.25; this.yawRate *= 0.5;
      }
    }
    // vertical: waves, jumps, diving
    if (this.airborne) {
      this.vel.y -= 15 * dt; this.pos.y += this.vel.y * dt;
      const surf = t.hoverCraft ? Math.max(bedC, W) + 0.15 : W - (t.amphib ? 0.55 : 0);
      if (this.pos.y <= surf) {
        const imp = -this.vel.y;
        this.pos.y = surf; this.vel.y = 0; this.airborne = false;
        if (imp > 3 && G.effects) G.effects.splash(this.pos.x, W, this.pos.z, Math.min(3, imp / 5));
        if (imp > 3 && G.audio) G.audio.splash(this.pos.x, this.pos.z);
        if (imp > 16) this.damage((imp - 16) * 10, null, 'land');
        this.vPitch += imp * 0.02;
        if (this.onLand) this.onLand(this.airT || 0);
      }
    } else if (t.sub) {
      // dive with C / Ctrl, surface with Space; stays clear of the sea floor
      const maxD = Math.max(0, W - bedC - 3.2);
      const want = drive ? (inp.down ? 1 : inp.up ? -1 : 0) : (this.depth > 0 ? -0.4 : 0);
      this.depthV = damp(this.depthV, want * 4.5, 2, dt);
      this.depth = clamp(this.depth + this.depthV * dt, 0, Math.min(maxD, 140));
      if (this.depth >= maxD && this.depthV > 0) this.depthV = 0;
      this.pos.y = W - this.depth; this.vel.y = -this.depthV;
    } else if (t.hoverCraft) {
      const surf = Math.max(bedC, W) + 0.15;
      if (surf < this.pos.y - 0.7) { this.airborne = true; this.vel.y = 0; this.airT = 0; }
      else this.pos.y = damp(this.pos.y, surf, 14, dt);
    } else { this.pos.y = W - (t.amphib ? 0.55 : 0); this.vel.y = 0; }
    this.sinking = 0;
    this.collideStatic(dt);
    if (G.effects) this.wakeFx(dt, sp);
  }

  // bow spray, foam behind the hull, bubbles under water
  wakeFx(dt, sp) {
    const E = G.effects, W = WORLD.WATER_Y, t = this.t;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    if (t.sub && this.depth > 1.2) {
      if (sp > 1 && Math.random() < dt * 18) { this.localToWorld((Math.random() - 0.5) * 1.2, -t.l / 2 - 0.6, _v); E.norm.add(_v.x, this.pos.y + 0.3, _v.z, 0, 1.5, 0, 1.6, 0.15, 0.4, 0.8, 0.9, 1, 0.9, 0.95, 1, 0.7, -2, 0.5); }
      return;
    }
    if (this.airborne) return;
    const onWater = !t.hoverCraft || G.city.groundHeight(this.pos.x, this.pos.z) < W - 0.2;
    if (t.hoverCraft && Math.random() < dt * 14) { // air cushion spray / dust
      this.localToWorld((Math.random() - 0.5) * t.w, (Math.random() - 0.5) * t.l, _v);
      const col = onWater ? [0.88, 0.94, 1] : [0.62, 0.58, 0.52];
      E.norm.add(_v.x, this.pos.y, _v.z, (Math.random() - 0.5) * 4, 0.8, (Math.random() - 0.5) * 4, 0.9, 0.5, 2.2, col[0], col[1], col[2], col[0], col[1], col[2], 0.45, 1, 1.2);
    }
    if (!onWater || sp < 2) return;
    const k = Math.min(1, sp / 25);
    if (Math.random() < dt * (12 + 40 * k)) { // foam trail behind the stern
      this.localToWorld((Math.random() - 0.5) * t.w * 0.7, -t.l / 2, _v);
      E.norm.add(_v.x, W + 0.05, _v.z, -s * sp * 0.12 + (Math.random() - 0.5), 0.3 + k * 0.8, -c * sp * 0.12 + (Math.random() - 0.5), 1.3 + k * 1.2, 0.45, 1.7 + 1.5 * k, 0.94, 0.97, 1, 0.85, 0.9, 0.95, 0.55, 1.5, 1.4);
    }
    if (sp > 5 && Math.random() < dt * 34 * k) { // bow spray thrown to the sides
      const side = Math.random() < 0.5 ? 1 : -1;
      this.localToWorld(side * t.w * 0.48, t.l * (this.key === 'jetski' ? 0.05 : 0.22), _v);
      E.norm.add(_v.x, W + 0.25, _v.z, c * side * (2 + 4 * k) + s * sp * 0.3, 2 + 3.5 * k, -s * side * (2 + 4 * k) + c * sp * 0.3, 0.7, 0.25, 0.9, 0.9, 0.95, 1, 0.85, 0.92, 1, 0.75, 12, 0.3);
    }
  }

  // gun boat: deck cannon fires high-explosive shells at the aim point
  fireGun(shooter) {
    if (this.gunCd > 0) return;
    this.gunCd = 0.55;
    const tp = this.tp;
    this.localToWorld(0, this.t.l * 0.43, _v);
    const ox = _v.x, oy = this.pos.y + 2.0, oz = _v.z;
    const aim = new THREE.Vector3();
    if (G.powers) G.powers.aimPoint(aim); else aim.set(ox + Math.sin(this.yaw) * 100, oy, oz + Math.cos(this.yaw) * 100);
    let dx = aim.x - ox, dy = aim.y - oy, dz = aim.z - oz;
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    G.weapons.launchRocket(ox + dx * 1.5, oy + dy * 1.5, oz + dz * 1.5, dx, dy, dz, shooter);
    const r = G.weapons.rockets[G.weapons.rockets.length - 1];
    if (r) { r.sp = 150; r.life = 3; r.ignoreVeh = this; r.rad = 9; r.dmg = 320; r.big = true; }
    if (G.effects) { G.effects.muzzle(ox, oy, oz, dx, dz, true); G.effects.smoke(ox, oy, oz, 0.8, 1.4); }
    if (G.audio) G.audio.shot('cannon', ox, oz, true);
    if (G.cam) G.cam.shake(0.18);
    if (G.police) G.police.crime('gunfire', ox, oz);
    void tp;
  }

  // flying-car mode: thrust forward, A/D yaw, Space / C climb and descend
  hoverStep(dt) {
    const inp = this.input, drive = !!this.driver;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let vf = this.vel.x * s + this.vel.z * c;
    const thr = drive ? inp.throttle : 0;
    const vmax = 78 * ((this.mod && this.mod.speed) || 1) * (drive && inp.boost ? 1.5 : 1);
    vf += (thr > 0 ? thr * 24 : thr * 30) * dt;
    vf -= vf * 0.28 * dt;
    vf = clamp(vf, -22, vmax);
    this.yawRate = damp(this.yawRate, drive ? -inp.steer * 1.5 : 0, 4, dt);
    this.yaw += this.yawRate * dt;
    const vyT = drive ? (inp.up ? 15 : inp.down ? -15 : 0) : -4;
    this.vel.y = damp(this.vel.y, vyT, 3, dt);
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw);
    this.vel.x = s2 * vf; this.vel.z = c2 * vf;
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    this.pos.addScaledVector(this.vel, dt);
    const ml = Math.hypot(this.pos.x - px, this.pos.y - py, this.pos.z - pz);
    if (ml > 1e-4) {
      const h = G.city.grid.raycast(px, py + 0.8, pz, (this.pos.x - px) / ml, (this.pos.y - py) / ml, (this.pos.z - pz) / ml, ml + this.t.l / 2, (b) => b.kind !== 'hedge' && b.kind !== 'prop');
      if (h) { this.pos.set(px, py, pz); this.vel.multiplyScalar(-0.2); if (Math.abs(vf) > 12) this.crashFx(px, pz, Math.abs(vf), -s2, -c2); }
    }
    const gh = Math.max(G.city.groundHeight(this.pos.x, this.pos.z), WORLD.WATER_Y);
    if (this.pos.y < gh + 0.5) { this.pos.y = gh + 0.5; if (this.vel.y < 0) this.vel.y = 0; }
    if (this.pos.y > 700) this.pos.y = 700;
    this.speed = vf; this.airborne = true; this.skid = 0; this.braking = false;
    if (G.effects && Math.random() < dt * 40) {
      const k = Math.random() < 0.5 ? 1 : -1;
      this.localToWorld(k * (this.t.w / 2 - 0.2), (Math.random() - 0.5) * this.t.l * 0.6, _v);
      G.effects.add.add(_v.x, this.pos.y + 0.1, _v.z, 0, -3, 0, 0.18, 0.45, 0.1, 0.4, 0.9, 1, 0.2, 0.4, 1, 0.8);
    }
  }

  onRamp(x, z) {
    const R = G.city.ramps;
    for (let i = 0; i < R.length; i++) {
      const r = R[i];
      const px = x - r.x, pz = z - r.z;
      const u = px * r.fx + pz * r.fz;
      if (u < -1 || u > r.len + 0.5) continue;
      const v = -px * r.fz + pz * r.fx;
      if (Math.abs(v) <= r.w / 2 + 0.5) return true;
    }
    return false;
  }

  collideStatic(dt) {
    const tp = this.tp, r = tp.cr;
    const grid = G.city.grid;
    for (let k = 0; k < tp.circles.length; k++) {
      const lz = tp.circles[k];
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      const cx = this.pos.x + lz * s, cz = this.pos.z + lz * c;
      const boxes = grid.queryCircle(cx, cz, r, _boxes);
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (b.maxY < this.pos.y + 0.35) continue;
        const ccx = this.pos.x + lz * Math.sin(this.yaw), ccz = this.pos.z + lz * Math.cos(this.yaw);
        const hit = circleAABB(ccx, ccz, r, b);
        if (!hit) continue;
        if (b.kind === 'prop' && b.item && b.item.knock) {
          const sp = Math.hypot(this.vel.x, this.vel.z);
          if (sp > 4.5) {
            G.props.knock(b.item, this.vel.x / sp, this.vel.z / sp, sp);
            this.vel.x *= 0.9; this.vel.z *= 0.9;
            if (this.driver && this.driver.isPlayer && G.cam) G.cam.shake(0.15);
            continue;
          }
        }
        const nx = hit.nx, nz = hit.nz, depth = hit.depth;
        this.pos.x += nx * depth; this.pos.z += nz * depth;
        // contact point offset from center
        const rx = hit.px - this.pos.x, rz = hit.pz - this.pos.z;
        this.impulseStatic(rx, rz, nx, nz, b);
      }
    }
  }

  impulseStatic(rx, rz, nx, nz, b) {
    const pvx = this.vel.x + this.yawRate * rz, pvz = this.vel.z - this.yawRate * rx;
    const vn = pvx * nx + pvz * nz;
    if (vn >= 0) return;
    const k = rz * nx - rx * nz;
    const invM = 1 / this.mass, invI = 1 / this.inertia;
    const e = 0.15;
    const j = (-(1 + e) * vn) / (invM + k * k * invI);
    this.vel.x += nx * j * invM; this.vel.z += nz * j * invM;
    this.yawRate += k * j * invI * 0.6;
    // friction along wall
    const tx = -nz, tz = nx;
    const vt = pvx * tx + pvz * tz;
    const kt = rz * tx - rx * tz;
    let jt = -vt / (invM + kt * kt * invI);
    jt = clamp(jt, -0.25 * j, 0.25 * j);
    this.vel.x += tx * jt * invM; this.vel.z += tz * jt * invM;
    const impact = -vn;
    if (impact > 3) this.crashFx(this.pos.x + rx, this.pos.z + rz, impact, nx, nz);
    if (impact > 6) this.damage((impact - 6) * 16, null, 'crash', rx, rz, nx, nz);
  }

  crashFx(x, z, impact, nx, nz) {
    if (G.time - (this._lastCrash || 0) < 0.15) return;
    this._lastCrash = G.time;
    if (G.effects) G.effects.sparks(x, this.pos.y + 0.6, z, Math.min(24, Math.floor(impact * 1.5)));
    if (G.audio) G.audio.crash(x, z, clamp(impact / 25, 0.1, 1));
    if (this.driver && this.driver.isPlayer && G.cam) G.cam.shake(clamp(impact / 30, 0.05, 0.6));
  }

  damage(amount, attacker, type, rx, rz, nx, nz) {
    if (!this.alive) return;
    if (this.mission && this.invulnerable) return;
    if (this.driver && this.driver.isPlayer && G.powers && G.powers.god) return; // god mode covers the ride too
    const raw = amount;
    amount /= this.mod.armor;
    if (this.t.bike && (type === 'crash' || type === 'land') && raw > 40 && this.driver && this.driver.isPlayer) this.throwRider(raw);
    if (type === 'crash' || type === 'land') {
      // collisions alone never blow a car up on the spot: they can set it on fire, which leaves a few seconds to bail out
      amount = Math.max(0, Math.min(amount, this.health - 90));
    }
    this.health -= amount;
    if (attacker) { this.lastHitBy = attacker; this.lastHitTime = G.time; }
    if (rx !== undefined && raw > 30) this.dent(rx, rz, nx, nz, raw);
    if (this.health < 120 && this.burning === 0 && this.health > -1e9) this.burning = 0.001;
    if (this.onDamage) this.onDamage(amount, attacker, type);
    this.wake();
  }

  // motorcycles: a hard hit throws the rider over the bars
  throwRider(raw) {
    const P = G.player;
    if (!P || P.vehicle !== this || P.remoteVehicle || (G.powers && G.powers.god) || G.time - (this._thrown || -9) < 1) return;
    this._thrown = G.time;
    const vx = this.vel.x, vz = this.vel.z;
    P.exitVehicle(true);
    const c = P.char;
    c.pos.set(this.pos.x + Math.sin(this.yaw) * 1.2, this.pos.y + 0.6, this.pos.z + Math.cos(this.yaw) * 1.2);
    c.knockdown(vx * 0.7, 4 + Math.min(4, raw / 60), vz * 0.7);
    c.hurt(Math.min(45, raw * 0.12), null, 'fall');
    if (G.hud) G.hud.notify('עפת מהאופנוע!', 'warn');
  }

  dent(rx, rz, nx, nz, amount) {
    // transform contact to local space
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const lx = rx * c - rz * s, lz = rx * s + rz * c;
    const lnx = nx * c - nz * s, lnz = nx * s + nz * c;
    const pos = this.geo.attributes.position;
    const arr = pos.array, base = this.basePos;
    const strength = clamp(amount / 600, 0.02, 0.22);
    for (let i = 0; i < arr.length; i += 3) {
      const dx = arr[i] - lx, dz = arr[i + 2] - lz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 1.6) continue;
      const f = (1 - d2 / 1.6) * strength;
      // push inward (along normal into the car)
      let nx2 = arr[i] + lnx * f, nz2 = arr[i + 2] + lnz * f;
      // clamp deformation
      nx2 = clamp(nx2, base[i] - 0.35, base[i] + 0.35);
      nz2 = clamp(nz2, base[i + 2] - 0.35, base[i + 2] + 0.35);
      arr[i] = nx2; arr[i + 2] = nz2;
      arr[i + 1] = Math.max(base[i + 1] - 0.15, arr[i + 1] - f * 0.25);
    }
    pos.needsUpdate = true;
  }

  explode(attacker) {
    if (!this.alive) return;
    this.alive = false; this.wreck = true; this.burning = 0;
    this.health = 0;
    // burnt look
    const col = this.geo.attributes.color, p = this.tp.part;
    for (let i = 0; i < p.length; i++) {
      const g = p[i] === PART.GLASS ? 0.03 : 0.06 + Math.random() * 0.03;
      col.setXYZ(i, g, g * 0.95, g * 0.9);
    }
    col.needsUpdate = true;
    const gl = this.geo.attributes.aGlow; gl.array.fill(0); gl.needsUpdate = true;
    this.vel.y = 6; this.airborne = true;
    this.yawRate += (Math.random() - 0.5) * 3;
    this.wreckTime = G.time;
    if (G.weapons) G.weapons.explosion(this.pos.x, this.pos.y + 0.8, this.pos.z, attacker || this.lastHitBy, this, 9, 260);
    if (this.driver) {
      const d = this.driver;
      if (d.isPlayer) { G.player.exitVehicle(true); d.hurt(1000, attacker, 'explosion'); }
      else { const ped = this.ejectDriver(true); if (ped) ped.hurt(1000, attacker, 'explosion'); }
    }
    if (this.onExplode) this.onExplode(attacker);
    if (G.life && !this.t.boat) G.life.reportFire(this);
  }

  ejectDriver(dead) {
    let d = this.driver; if (!d) return null;
    this.driver = null;
    if (d.placeholder) { d = G.pedSys ? G.pedSys.fromDriver(this, d) : null; if (!d) return null; }
    const p = this.doorPos();
    this.openDoorBriefly(1);
    d.vehicle = null;
    d.pos.set(p.x, this.pos.y, p.z);
    d.vel.set(0, 0, 0);
    d.yaw = this.yaw + Math.PI / 2;
    d.mesh.visible = true;
    if (dead) d.knockdown(Math.sin(this.yaw + Math.PI / 2) * 3, 3, Math.cos(this.yaw + Math.PI / 2) * 3);
    return d;
  }

  doorPos(side = 1) {
    const out = { x: 0, z: 0 };
    return this.localToWorld(side * (this.t.w / 2 + 0.55), Math.min(0.6, this.t.l / 2 - 1.2) - (this.key === 'bus' ? -3.5 : 0), out);
  }

  updateGlow() {
    const night = G.night;
    const lights = this.alive && (this.driver || this.lightsForced) && night > 0.35;
    this.lightsOn = lights;
    const sirOn = this.siren && this.alive;
    const ph = sirOn ? (Math.floor(G.time * 6) % 2) : -1;
    const blinkOn = (this.signal || this.hazard) && this.alive && (G.time * 1.6) % 1 < 0.55;
    const indL = blinkOn && (this.hazard || this.signal > 0), indR = blinkOn && (this.hazard || this.signal < 0);
    const rev = this.alive && !!this.driver && this.speed < -0.5 && this.input.throttle < -0.1;
    const sig = (lights ? 1 : 0) | (this.braking ? 2 : 0) | (ph === 0 ? 4 : 0) | (ph === 1 ? 8 : 0) | (this.alive ? 16 : 0) | (indL ? 32 : 0) | (indR ? 64 : 0) | (rev ? 128 : 0);
    if (sig === this.glowSig) return;
    this.glowSig = sig;
    const g = this.geo.attributes.aGlow, p = this.tp.part;
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      let v = 0;
      if (q === PART.HEAD) v = lights ? 3.0 : 0;
      else if (q === PART.TAIL) v = this.braking ? 2.6 : lights ? 0.8 : 0;
      else if (q === PART.SIRR) v = ph === 0 ? 5 : 0.05;
      else if (q === PART.SIRB) v = ph === 1 ? 5 : 0.05;
      else if (q === PART.TAXI) v = lights ? 1.4 : 0.15;
      else if (q === PART.INDL) v = indL ? 3.2 : 0;
      else if (q === PART.INDR) v = indR ? 3.2 : 0;
      else if (q === PART.REV) v = rev ? 2.2 : 0;
      if (!this.alive) v = 0;
      g.array[i] = v;
    }
    g.needsUpdate = true;
  }

  update(dt) {
    if (this.doors || this.doorHoldT > 0 || (this.driver && this.driver.enterAnim)) this.updateDoors(dt);
    // non-physics per-frame stuff: fire, smoke, glow, mesh sync
    if (this.burning > 0 && this.alive) {
      this.burning += dt;
      this.health -= dt * 45;
      if (G.effects && Math.random() < dt * 30) G.effects.fire(this.pos.x + Math.sin(this.yaw) * this.t.l * 0.35, this.pos.y + 1.0, this.pos.z + Math.cos(this.yaw) * this.t.l * 0.35, 1);
      if (this.health <= -60 || this.burning > 4.5) this.explode(this.lastHitBy);
    }
    if (this.alive && this.health < this.maxHealth * 0.35 && G.effects) {
      this.smokeT -= dt;
      if (this.smokeT <= 0) {
        this.smokeT = this.health < this.maxHealth * 0.2 ? 0.06 : 0.14;
        const dark = this.health < this.maxHealth * 0.2;
        G.effects.smoke(this.pos.x + Math.sin(this.yaw) * this.t.l * 0.38, this.pos.y + 1.0, this.pos.z + Math.cos(this.yaw) * this.t.l * 0.38, dark ? 0.12 : 0.6, 0.8);
      }
    }
    if (this.wreck && G.effects && G.time - this.wreckTime < 25 && Math.random() < dt * 8) G.effects.smoke(this.pos.x, this.pos.y + 1.2, this.pos.z, 0.1, 1.2);
    if (this.siren) this.sirenPhase += dt;
    this.gunCd -= dt;
    if (this.boostT > 0 && G.effects) { // rocket exhaust
      for (const sx of [0.42, -0.42]) {
        this.localToWorld(sx, -this.t.l / 2 - 0.3, _v);
        G.effects.add.add(_v.x, this.pos.y + 0.7, _v.z, -Math.sin(this.yaw) * 8, 0.3, -Math.cos(this.yaw) * 8, 0.18, 0.6, 0.15, 1, 0.75, 0.3, 1, 0.3, 0.1, 1);
      }
      if (Math.random() < dt * 20) G.effects.smoke(this.pos.x - Math.sin(this.yaw) * (this.t.l / 2 + 1), this.pos.y + 0.7, this.pos.z - Math.cos(this.yaw) * (this.t.l / 2 + 1), 0.7, 0.8);
    }
    if (this.alive && this.driver && this.input.throttle > 0.6 && this.speed < 9 && !this.airborne && !this.t.boat && !this.swimming && G.effects && Math.random() < dt * 9) {
      const bx = this.pos.x - Math.sin(this.yaw) * (this.t.l / 2 + 0.2) - Math.cos(this.yaw) * (this.t.w / 2 - 0.4);
      const bz = this.pos.z - Math.cos(this.yaw) * (this.t.l / 2 + 0.2) + Math.sin(this.yaw) * (this.t.w / 2 - 0.4);
      G.effects.norm.add(bx, this.pos.y + 0.35, bz, -Math.sin(this.yaw) * 1.2, 0.5, -Math.cos(this.yaw) * 1.2, 0.9, 0.3, 1.3, 0.55, 0.55, 0.57, 0.7, 0.7, 0.72, 0.28, -0.2, 1.2);
    }
    this.updateGlow();
    // skid marks & tire smoke
    const rear = this.tp.rearW || (this.tp.rearW = this.tp.wheels.filter((w) => !w.front));
    if (this.skid > 0.3 && !this.airborne && rear.length && Math.hypot(this.vel.x, this.vel.z) > 3 && G.effects) {
      for (let i = 0; i < rear.length; i++) {
        const w = rear[i];
        const p = this.localToWorld(w.x, w.z, { x: 0, z: 0 });
        G.effects.skidMark(this.id * 4 + 2 + i, p.x, this.pos.y + 0.02, p.z, this.skid);
      }
      if (Math.random() < this.skid * dt * 25) {
        const w = rear[Math.floor(Math.random() * rear.length)];
        const p = this.localToWorld(w.x, w.z, { x: 0, z: 0 });
        G.effects.tireSmoke(p.x, this.pos.y + 0.3, p.z);
      }
    } else if (G.effects) { G.effects.skidBreak(this.id * 4 + 2); G.effects.skidBreak(this.id * 4 + 3); }
    this.syncMesh(dt);
  }

  syncMesh(dt = 0) {
    const m = this.mesh;
    // body lean visuals
    const afloat = this.t.boat || this.swimming;
    if (dt > 0 && afloat) this.syncAfloat(dt);
    else if (dt > 0) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      const vr = -this.vel.x * c + this.vel.z * s;
      let targetRoll = clamp(this.yawRate * this.speed * 0.012, -0.12, 0.12) + clamp(vr * 0.01, -0.05, 0.05);
      let targetPitch = this.braking ? 0.035 : this.input.throttle > 0.5 && this.speed < 20 ? -0.03 : 0;
      if (this.airborne) targetPitch = clamp(-this.vel.y * 0.03, -0.35, 0.35);
      else {
        // follow ramp slope
        const fx = Math.sin(this.yaw) * (this.t.wb / 2), fz = Math.cos(this.yaw) * (this.t.wb / 2);
        const hf = G.city.groundHeight(this.pos.x + fx, this.pos.z + fz), hb = G.city.groundHeight(this.pos.x - fx, this.pos.z - fz);
        targetPitch += -Math.atan2(hf - hb, this.t.wb);
      }
      if (this.t.bike) {
        // lean angle from the cornering force; Shift + gas at low speed pulls a wheelie
        targetRoll = this.airborne ? this.roll : -clamp(Math.atan((this.speed * this.yawRate) / 9.8), -0.8, 0.8);
        if (!this.airborne && this.driver && this.input.boost && this.input.throttle > 0.7 && this.speed > 1 && this.speed < 16) targetPitch = -0.38;
      }
      this.vPitch += (targetPitch - this.pitch) * 60 * dt - this.vPitch * 10 * dt;
      this.pitch += this.vPitch * dt;
      this.roll = damp(this.roll, targetRoll, this.t.bike ? 8 : 6, dt);
      this.wheelSpin += (this.speed / this.tp.wheelR) * dt;
    }
    m.position.set(this.pos.x, this.pos.y + (afloat ? this.bob : 0), this.pos.z);
    m.rotation.set(this.pitch, this.yaw, this.roll + (this.wreck ? 0.05 : 0));
    // wheels
    if (this.slot === undefined || !wheelMesh) return;
    m.updateMatrix();
    const tp = this.tp;
    for (let i = 0; i < 4; i++) {
      const w = tp.wheels[i];
      if (!w) { _m.makeScale(0, 0, 0); wheelMesh.setMatrixAt(this.slot * 4 + i, _m); continue; }
      _e.set(this.wreck ? 0.3 : this.wheelSpin, w.front ? this.steer : 0, 0, 'YXZ');
      _q.setFromEuler(_e);
      _v.set(w.x, tp.wheelR, w.z);
      _s.set(tp.wheelW || 1, tp.wheelR, tp.wheelR);
      _m2.compose(_v, _q, _s);
      _m.multiplyMatrices(m.matrix, _m2);
      wheelMesh.setMatrixAt(this.slot * 4 + i, _m);
    }
    wheelMesh.instanceMatrix.needsUpdate = true;
    // contact shadow
    const gy = this.airborne || this.sinking > 0 ? G.city.groundHeight(this.pos.x, this.pos.z) : this.pos.y;
    if (this.sinking > 0 || gy < -1) _m.makeScale(0, 0, 0);
    else { _q.setFromAxisAngle(_UPV, this.yaw); _v.set(this.pos.x, gy + 0.04, this.pos.z); _s.set(this.t.w * 1.55, 1, this.t.l * 1.28); _m.compose(_v, _q, _s); }
    blobMesh.setMatrixAt(this.slot, _m);
    blobMesh.instanceMatrix.needsUpdate = true;
    // headlight beams
    const cam = G.camera.position;
    const showBeam = this.lightsOn && Math.abs(this.pos.x - cam.x) < 170 && Math.abs(this.pos.z - cam.z) < 170;
    const hl = tp.hl;
    for (let k = 0; k < 2; k++) {
      if (!showBeam) { _m.makeScale(0, 0, 0); beamMesh.setMatrixAt(this.slot * 2 + k, _m); continue; }
      _e.set(0.075, 0, 0, 'YXZ'); _q.setFromEuler(_e);
      _v.set(k ? -hl.x : hl.x, hl.y, hl.z + 0.05); _s.set(1, 1, 1);
      _m2.compose(_v, _q, _s);
      _m.multiplyMatrices(m.matrix, _m2);
      beamMesh.setMatrixAt(this.slot * 2 + k, _m);
    }
    beamMesh.instanceMatrix.needsUpdate = true;
  }

  // hull motion on the swell: bob, pitch and roll from the wave field, bow lift when planing, banking in turns
  syncAfloat(dt) {
    const t = this.t, T = G.time;
    const submerged = t.sub && this.depth > 0.8;
    const onLand = t.hoverCraft && G.city.groundHeight(this.pos.x, this.pos.z) > WORLD.WATER_Y - 0.1;
    let tp = 0, tr = 0, bob = 0;
    if (!submerged && !this.airborne && !onLand && !this.wreck) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), x = this.pos.x, z = this.pos.z;
      const l2 = Math.min(t.l * 0.4, 6), w2 = t.w * 0.45;
      const hb = waveH(x + s * l2, z + c * l2, T), hs = waveH(x - s * l2, z - c * l2, T);
      const hp = waveH(x + c * w2, z - s * w2, T), hm = waveH(x - c * w2, z + s * w2, T);
      const big = clamp(t.l / 12, 0, 1); // big hulls ride the swell more calmly
      tp = -Math.atan2(hb - hs, 2 * l2) * (1 - big * 0.5);
      tr = Math.atan2(hp - hm, 2 * w2) * (1 - big * 0.6);
      bob = waveH(x, z, T) * (1 - big * 0.5);
      if (!t.amphib) tp -= clamp(this.speed / t.vmax, 0, 1) * (t.l > 12 ? 0.03 : 0.1); // bow lifts when planing
    }
    if (submerged) tp = clamp(this.depthV * 0.07, -0.28, 0.28);
    tr -= clamp(Math.atan((this.speed * this.yawRate) / 9.8), -0.6, 0.6) * (this.key === 'jetski' ? 0.8 : t.hoverCraft ? -0.15 : 0.3);
    if (this.wreck) { tp = -0.25 * clamp(this.sinking / 4, 0, 1); tr = 0.2 * clamp(this.sinking / 4, 0, 1); }
    this.vPitch += (tp - this.pitch) * 30 * dt - this.vPitch * 6 * dt;
    this.pitch += this.vPitch * dt;
    this.roll = damp(this.roll, tr, 4, dt);
    this.bob = damp(this.bob, bob, 6, dt);
  }

  dispose() {
    if (this.doors) { for (const k in this.doors) { const d = this.doors[k]; d.g.children.forEach((c) => c.geometry.dispose()); d.hole.geometry.dispose(); d.paint.dispose(); G.counters.doorsFreed = (G.counters.doorsFreed || 0) + 1; } this.doors = null; }
    G.scene.remove(this.mesh);
    this.geo.dispose();
    if (this.slot !== undefined && wheelMesh) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < 4; i++) wheelMesh.setMatrixAt(this.slot * 4 + i, zero);
      wheelMesh.instanceMatrix.needsUpdate = true;
      blobMesh.setMatrixAt(this.slot, zero); blobMesh.instanceMatrix.needsUpdate = true;
      beamMesh.setMatrixAt(this.slot * 2, zero); beamMesh.setMatrixAt(this.slot * 2 + 1, zero); beamMesh.instanceMatrix.needsUpdate = true;
      freeSlots.push(this.slot);
      this.slot = undefined;
    }
  }
}

export function canSpawnVehicle() { return freeSlots.length > 0; }

export function spawnVehicle(key, x, z, yaw, opts = {}) {
  if (!freeSlots.length) return null;
  const v = new Vehicle(key, x, z, yaw, opts);
  G.vehicles.push(v);
  return v;
}

export function removeVehicle(v) {
  const i = G.vehicles.indexOf(v);
  if (i >= 0) G.vehicles.splice(i, 1);
  if (v.driver && !v.driver.isPlayer && !v.driver.placeholder) { const d = v.driver; v.driver = null; if (G.pedSys) G.pedSys.remove(d); }
  v.driver = null; v.ai = null;
  v.dispose();
}

// ---------------------------------------------------------------- pairwise collisions
const dyn = new DynGrid(8);
const _near = [];
export function collideVehicles() {
  dyn.clear();
  const V = G.vehicles;
  for (let i = 0; i < V.length; i++) { const v = V[i]; dyn.insert(v, v.pos.x, v.pos.z, v.t.l / 2 + 0.5); }
  for (let i = 0; i < V.length; i++) {
    const a = V[i];
    if (a.sleeping) continue;
    dyn.query(a.pos.x, a.pos.z, a.t.l / 2 + 0.5, _near);
    for (let j = 0; j < _near.length; j++) {
      const b = _near[j];
      if (b === a || (!b.sleeping && b.id < a.id)) continue;
      if (Math.abs(a.pos.y - b.pos.y) > 2) continue;
      collidePair(a, b);
    }
  }
}

function collidePair(a, b) {
  const ta = a.tp, tb = b.tp;
  const ra = ta.cr, rb = tb.cr;
  const sa = Math.sin(a.yaw), ca = Math.cos(a.yaw), sb = Math.sin(b.yaw), cb = Math.cos(b.yaw);
  for (let i = 0; i < ta.circles.length; i++) {
    const ax = a.pos.x + ta.circles[i] * sa, az = a.pos.z + ta.circles[i] * ca;
    for (let k = 0; k < tb.circles.length; k++) {
      const bx = b.pos.x + tb.circles[k] * sb, bz = b.pos.z + tb.circles[k] * cb;
      const dx = ax - bx, dz = az - bz;
      const d2 = dx * dx + dz * dz, rr = ra + rb;
      if (d2 >= rr * rr || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, nz = dz / d; // from b to a
      const pen = rr - d;
      const ima = 1 / a.mass, imb = 1 / b.mass;
      const tot = ima + imb;
      a.pos.x += nx * pen * (ima / tot); a.pos.z += nz * pen * (ima / tot);
      b.pos.x -= nx * pen * (imb / tot); b.pos.z -= nz * pen * (imb / tot);
      // contact point midway
      const px = bx + nx * rb, pz = bz + nz * rb;
      const rax = px - a.pos.x, raz = pz - a.pos.z, rbx = px - b.pos.x, rbz = pz - b.pos.z;
      const vax = a.vel.x + a.yawRate * raz, vaz = a.vel.z - a.yawRate * rax;
      const vbx = b.vel.x + b.yawRate * rbz, vbz = b.vel.z - b.yawRate * rbx;
      const rvx = vax - vbx, rvz = vaz - vbz;
      const vn = rvx * nx + rvz * nz;
      if (vn >= 0) continue;
      const ka = raz * nx - rax * nz, kb = rbz * nx - rbx * nz;
      const iia = 1 / a.inertia, iib = 1 / b.inertia;
      const e = 0.2;
      const j = (-(1 + e) * vn) / (ima + imb + ka * ka * iia + kb * kb * iib);
      a.vel.x += nx * j * ima; a.vel.z += nz * j * ima; a.yawRate += ka * j * iia * 0.7;
      b.vel.x -= nx * j * imb; b.vel.z -= nz * j * imb; b.yawRate -= kb * j * iib * 0.7;
      a.wake(); b.wake();
      const impact = -vn;
      if (impact > 2.5) {
        a.crashFx(px, pz, impact, nx, nz);
        const attackerA = b.driver || null, attackerB = a.driver || null;
        if (impact > 5) {
          const dmg = (impact - 5) * 15;
          a.damage(dmg * (b.mass / (a.mass + b.mass)) * 2, attackerA, 'crash', rax, raz, -nx, -nz);
          b.damage(dmg * (a.mass / (a.mass + b.mass)) * 2, attackerB, 'crash', rbx, rbz, nx, nz);
        }
        if (a.onBump) a.onBump(b, impact); if (b.onBump) b.onBump(a, impact);
      }
    }
  }
}

// vehicle vs characters
const _chars = [];
export function collideVehicleChars(charGrid) {
  for (const v of G.vehicles) {
    const sp = Math.hypot(v.vel.x, v.vel.z);
    if (v.sleeping && sp < 0.1) {
      // still solid for walkers
    }
    charGrid.query(v.pos.x, v.pos.z, v.t.l / 2 + 1, _chars);
    if (!_chars.length) continue;
    const tp = v.tp;
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    for (const ch of _chars) {
      if (ch.vehicle || ch.inWater) continue;
      if (ch.pos.y > v.pos.y + 1.8 || ch.pos.y < v.pos.y - 1.5) continue;
      for (let k = 0; k < tp.circles.length; k++) {
        const cx = v.pos.x + tp.circles[k] * s, cz = v.pos.z + tp.circles[k] * c;
        const dx = ch.pos.x - cx, dz = ch.pos.z - cz;
        const rr = tp.cr + ch.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d, nz = dz / d;
        const rel = (v.vel.x - ch.vel.x) * nx + (v.vel.z - ch.vel.z) * nz;
        if (rel > 3.5 && !ch.isDown && !ch.protected) {
          // hit!
          const dmg = (rel - 2.5) * 6.5;
          const up = clamp(rel * 0.35, 2, 7);
          ch.knockdown(v.vel.x * 0.85 + nx * 2, up, v.vel.z * 0.85 + nz * 2);
          ch.hurt(dmg, v.driver || null, 'vehicle');
          if (G.audio) G.audio.thud(ch.pos.x, ch.pos.z, clamp(rel / 20, 0.2, 1));
          v.vel.x *= 0.95; v.vel.z *= 0.95;
          if (G.effects) G.effects.blood(ch.pos.x, ch.pos.y + 1, ch.pos.z, 6);
          if (v.onHitChar) v.onHitChar(ch, rel);
        } else if (ch.isDown && rel > 2) {
          // run over a lying body: bump
          if (!v.airborne && v.vel.y === 0) { v.pos.y += 0.05; }
          ch.pos.x += nx * (rr - d); ch.pos.z += nz * (rr - d);
          if (ch.alive && rel > 4) ch.hurt(rel * 2, v.driver || null, 'vehicle');
        } else {
          ch.pos.x += nx * (rr - d); ch.pos.z += nz * (rr - d);
          const vn = ch.vel.x * nx + ch.vel.z * nz;
          if (vn < 0) { ch.vel.x -= nx * vn; ch.vel.z -= nz * vn; }
        }
        break;
      }
    }
  }
}
