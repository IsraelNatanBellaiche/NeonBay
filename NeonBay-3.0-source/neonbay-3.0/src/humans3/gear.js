// NEON BAY 3.0 — wearable extras for the realistic bodies: glasses, hats, headphones, a chain, bags and the
// superhero cape. Each piece is built once (shared geometry and materials) and fitted to a body through an anchor
// on one of its bones, positioned from the template's own rest pose (eyes, top of the head, neck, back), so the
// pieces sit right on every body and move with the animation. The cape is a small cloth strip simulated per frame.
import * as THREE from 'three';

const MAT = new Map();
export function gearMat(color, rough = 0.6, metal = 0, extra = {}) {
  const k = `${color}|${rough}|${metal}|${JSON.stringify(extra)}`;
  if (!MAT.has(k)) MAT.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));
  return MAT.get(k);
}
const GEO = new Map();
const geo = (k, make) => { if (!GEO.has(k)) GEO.set(k, make()); return GEO.get(k); };
function mesh(g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; return o;
}

// ---------------------------------------------------------------- glasses (origin: between the eyes, at the lens plane)
export function glasses(kind) {
  const g = new THREE.Group(); g.name = 'gear:glasses';
  const frame = kind === 'reading' ? gearMat('#1a1a1a', 0.35, 0.2) : kind === 'gold' ? gearMat('#d4af37', 0.25, 1) : gearMat('#0d0d0d', 0.3, 0.1);
  const lens = kind === 'reading'
    ? gearMat('#cfe3ea', 0.05, 0, { transparent: true, opacity: 0.22, depthWrite: false })
    : gearMat(kind === 'gold' ? '#3a2a10' : '#111418', 0.08, 0.6, { transparent: true, opacity: 0.88 });
  const lensG = geo('lens', () => { const s = new THREE.Shape(); s.absellipse(0, 0, 0.022, 0.0165, 0, Math.PI * 2, false, 0); return new THREE.ShapeGeometry(s, 16); });
  const rimG = geo('rim', () => new THREE.TorusGeometry(0.019, 0.0018, 6, 24).scale(1.16, 0.86, 1));
  for (const sx of [-1, 1]) {
    g.add(mesh(lensG, lens, sx * 0.031, 0, 0));
    g.add(mesh(rimG, frame, sx * 0.031, 0, 0));
    const arm = mesh(geo('arm', () => new THREE.BoxGeometry(0.003, 0.004, 0.105)), frame, sx * 0.056, 0.004, -0.052, 0, sx * 0.05, 0);
    g.add(arm);
  }
  g.add(mesh(geo('bridge', () => new THREE.BoxGeometry(0.014, 0.003, 0.003)), frame, 0, 0.006, 0));
  return g;
}

// ---------------------------------------------------------------- hats (origin: top of the skull, facing +z)
export function hat(kind, color) {
  const g = new THREE.Group(); g.name = 'gear:hat';
  if (kind === 'cap') {
    const m = gearMat(color || '#1d3557', 0.85);
    g.add(mesh(geo('capCrown', () => new THREE.SphereGeometry(0.104, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.72, 1.1)), m, 0, -0.055, -0.004));
    g.add(mesh(geo('capBrim', () => new THREE.CylinderGeometry(0.075, 0.075, 0.006, 20, 1, false, -Math.PI * 0.5, Math.PI).scale(1, 1, 1.15)), m, 0, -0.052, 0.1, -0.12, 0, 0));
    g.add(mesh(geo('capBtn', () => new THREE.SphereGeometry(0.008, 8, 6)), m, 0, 0.02, -0.004));
  } else if (kind === 'beanie') {
    const m = gearMat(color || '#2b2d42', 0.95);
    g.add(mesh(geo('beanie', () => new THREE.SphereGeometry(0.106, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 0.9, 1.1)), m, 0, -0.06, -0.006));
    g.add(mesh(geo('beanieBand', () => new THREE.CylinderGeometry(0.108, 0.109, 0.035, 22, 1, true).scale(1, 1, 1.1)), m, 0, -0.08, -0.006));
  } else if (kind === 'fedora') {
    const m = gearMat(color || '#2b2118', 0.8), band = gearMat('#111111', 0.6);
    g.add(mesh(geo('fedCrown', () => new THREE.CylinderGeometry(0.082, 0.1, 0.11, 22).scale(1, 1, 1.12)), m, 0, -0.012, -0.004));
    g.add(mesh(geo('fedTop', () => new THREE.SphereGeometry(0.082, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.28, 1.12)), m, 0, 0.043, -0.004));
    g.add(mesh(geo('fedBand', () => new THREE.CylinderGeometry(0.1, 0.101, 0.022, 22, 1, true).scale(1, 1, 1.12)), band, 0, -0.052, -0.004));
    g.add(mesh(geo('fedBrim', () => new THREE.CylinderGeometry(0.165, 0.165, 0.006, 26).scale(1, 1, 1.08)), m, 0, -0.064, -0.004));
  }
  return g;
}

// ---------------------------------------------------------------- headphones (origin: top of the skull)
export function headphones(color = '#111111') {
  const g = new THREE.Group(); g.name = 'gear:headphones';
  const m = gearMat(color, 0.45, 0.1), pad = gearMat('#202020', 0.9);
  g.add(mesh(geo('hpBand', () => new THREE.TorusGeometry(0.095, 0.007, 6, 24, Math.PI)), m, 0, -0.08, -0.008, 0, 0, 0));
  for (const sx of [-1, 1]) {
    g.add(mesh(geo('hpCup', () => new THREE.CylinderGeometry(0.036, 0.036, 0.024, 18)), m, sx * 0.095, -0.085, -0.008, 0, 0, Math.PI / 2));
    g.add(mesh(geo('hpPad', () => new THREE.CylinderGeometry(0.03, 0.03, 0.012, 16)), pad, sx * 0.08, -0.085, -0.008, 0, 0, Math.PI / 2));
  }
  return g;
}

// ---------------------------------------------------------------- chain (origin: base of the neck)
export function chain(color = '#d4af37') {
  const g = new THREE.Group(); g.name = 'gear:chain';
  g.add(mesh(geo('chain', () => new THREE.TorusGeometry(0.072, 0.0032, 5, 40).scale(1, 1.25, 1)), gearMat(color, 0.22, 1), 0, -0.03, 0.02, Math.PI / 2 + 0.62, 0, 0));
  g.add(mesh(geo('pend', () => new THREE.BoxGeometry(0.016, 0.022, 0.004)), gearMat(color, 0.2, 1), 0, -0.1, 0.085, 0.3, 0, 0));
  return g;
}

// ---------------------------------------------------------------- backpack (origin: middle of the upper back)
export function backpack(color = '#1d3557') {
  const g = new THREE.Group(); g.name = 'gear:backpack';
  const m = gearMat(color, 0.9), d = gearMat('#151515', 0.8);
  g.add(mesh(geo('bpBody', () => new THREE.BoxGeometry(0.3, 0.4, 0.13)), m, 0, -0.06, -0.09));
  g.add(mesh(geo('bpPocket', () => new THREE.BoxGeometry(0.22, 0.16, 0.05)), m, 0, -0.16, -0.175));
  g.add(mesh(geo('bpTop', () => new THREE.CylinderGeometry(0.065, 0.065, 0.3, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2)), m, 0, 0.14, -0.09));
  for (const sx of [-1, 1]) g.add(mesh(geo('bpStrap', () => new THREE.BoxGeometry(0.045, 0.42, 0.012)), d, sx * 0.09, 0.0, 0.0, 0.25, 0, 0));
  return g;
}
// side bag on the hip (origin: the hip, strap over the opposite shoulder is left out)
export function sideBag(color = '#5c4033') {
  const g = new THREE.Group(); g.name = 'gear:bag';
  g.add(mesh(geo('sbBody', () => new THREE.BoxGeometry(0.07, 0.2, 0.26)), gearMat(color, 0.7), 0, 0, 0));
  g.add(mesh(geo('sbFlap', () => new THREE.BoxGeometry(0.075, 0.08, 0.262)), gearMat(color, 0.6), 0, 0.065, 0));
  return g;
}

// ---------------------------------------------------------------- the cape: a cloth strip hanging from the shoulders
// A 2D grid (cols x rows) whose rows swing back with speed, flutter and fall with gravity; simulated in the anchor's
// frame (shoulders), cheap enough for the one or two capes in the world.
export class Cape {
  constructor(color, width = 0.5, length = 1.15) {
    this.cols = 6; this.rows = 10; this.w = width; this.l = length;
    const g = new THREE.PlaneGeometry(width, length, this.cols - 1, this.rows - 1);
    g.translate(0, -length / 2, 0);
    this.geo = g;
    this.mat = new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    this.mesh.name = 'gear:cape';
    this.ang = new Float32Array(this.rows); // backward swing per row (radians)
    this.t = Math.random() * 10;
  }
  // speed: m/s through the air, fall: downward speed, dt seconds
  update(dt, speed, fall) {
    this.t += dt;
    const pos = this.geo.attributes.position, n = this.cols, rows = this.rows;
    const lift = Math.min(1.45, 0.08 + speed * 0.055 + Math.max(0, fall) * 0.04);
    let y = 0, z = 0;
    for (let r = 0; r < rows; r++) {
      const k = r / (rows - 1);
      const flutter = Math.sin(this.t * (5 + speed * 0.25) - r * 0.9) * Math.min(0.22, speed * 0.012) * k;
      const want = lift * (0.55 + 0.45 * k) + flutter;
      this.ang[r] += (want - this.ang[r]) * Math.min(1, dt * (4 + k * 3));
      const seg = this.l / (rows - 1);
      if (r > 0) { y -= Math.cos(this.ang[r]) * seg; z -= Math.sin(this.ang[r]) * seg; }
      // the cape widens a little toward the hem
      const wk = 0.82 + 0.3 * k;
      for (let c = 0; c < n; c++) {
        const i = r * n + c, u = c / (n - 1) - 0.5;
        pos.setXYZ(i, u * this.w * wk, y, z - Math.abs(u) * 0.05 * (1 - k));
      }
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
