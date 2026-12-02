// Geometry batching helpers (merge thousands of quads into a few draw calls)
import * as THREE from 'three';
import { G } from './globals.js';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class Bucket {
  constructor(opts = {}) {
    this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.idx = [];
    this.glow = opts.glow ? [] : null;
    this.n = 0;
  }
  // p0..p3 counter-clockwise seen from outside; n normal; uv 8 numbers; c THREE.Color
  quad(p0, p1, p2, p3, nx, ny, nz, uv, c, glow = 0) {
    const b = this.n;
    const P = this.pos, N = this.nrm, C = this.col;
    P.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
    for (let i = 0; i < 4; i++) { N.push(nx, ny, nz); C.push(c.r, c.g, c.b); }
    if (this.glow) this.glow.push(glow, glow, glow, glow);
    this.uv.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[6], uv[7]);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    this.n += 4;
  }
  tri(p0, p1, p2, c, glow = 0) {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const b = this.n;
    this.pos.push(...p0, ...p1, ...p2);
    for (let i = 0; i < 3; i++) { this.nrm.push(nx, ny, nz); this.col.push(c.r, c.g, c.b); }
    if (this.glow) this.glow.push(glow, glow, glow);
    this.uv.push(p0[0] / 4, p0[2] / 4, p1[0] / 4, p1[2] / 4, p2[0] / 4, p2[2] / 4);
    this.idx.push(b, b + 1, b + 2);
    this.n += 3;
  }
  // vertical face. (cx,cz) center on plane, (nx,nz) outward normal, hw half width
  side(cx, cz, nx, nz, hw, y0, y1, tileW, tileH, c, uOff = 0, vOff = 0, glow = 0) {
    const rx = nz, rz = -nx; // right vector seen from outside
    const p0 = [cx - rx * hw, y0, cz - rz * hw];
    const p1 = [cx + rx * hw, y0, cz + rz * hw];
    const p2 = [p1[0], y1, p1[2]];
    const p3 = [p0[0], y1, p0[2]];
    const u0 = uOff, u1 = uOff + (2 * hw) / tileW;
    const v0 = vOff, v1 = vOff + (y1 - y0) / tileH;
    this.quad(p0, p1, p2, p3, nx, 0, nz, [u0, v0, u1, v0, u1, v1, u0, v1], c, glow);
  }
  top(x0, z0, x1, z1, y, c, s = 4, glow = 0) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 0, 1, 0,
      [x0 / s, -z1 / s, x1 / s, -z1 / s, x1 / s, -z0 / s, x0 / s, -z0 / s], c, glow);
  }
  bottom(x0, z0, x1, z1, y, c, s = 4) {
    this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], 0, -1, 0,
      [x0 / s, z0 / s, x1 / s, z0 / s, x1 / s, z1 / s, x0 / s, z1 / s], c);
  }
  // facade box: 4 sides with tiled UVs
  facadeBox(x0, y0, z0, x1, y1, z1, tileW, tileH, c, uOff = 0, vOff = 0, glow = 0) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
    this.side(cx, z0, 0, -1, hx, y0, y1, tileW, tileH, c, uOff, vOff, glow);
    this.side(cx, z1, 0, 1, hx, y0, y1, tileW, tileH, c, uOff + 0.5, vOff, glow);
    this.side(x0, cz, -1, 0, hz, y0, y1, tileW, tileH, c, uOff + 0.25, vOff, glow);
    this.side(x1, cz, 1, 0, hz, y0, y1, tileW, tileH, c, uOff + 0.75, vOff, glow);
  }
  // solid box: sides+top (+bottom optional), uv world scaled by s
  box(x0, y0, z0, x1, y1, z1, c, s = 2, glow = 0, withBottom = false) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
    this.side(cx, z0, 0, -1, hx, y0, y1, s, s, c, 0, 0, glow);
    this.side(cx, z1, 0, 1, hx, y0, y1, s, s, c, 0, 0, glow);
    this.side(x0, cz, -1, 0, hz, y0, y1, s, s, c, 0, 0, glow);
    this.side(x1, cz, 1, 0, hz, y0, y1, s, s, c, 0, 0, glow);
    this.top(x0, z0, x1, z1, y1, c, s, glow);
    if (withBottom) this.bottom(x0, z0, x1, z1, y0, c, s);
  }
  // merge an arbitrary BufferGeometry transformed by matrix
  geometry(geo, matrix, c, glow = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
    _nm.getNormalMatrix(matrix);
    const b = this.n;
    const gc = g.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      _n.fromBufferAttribute(nrm, i).applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z);
      this.nrm.push(_n.x, _n.y, _n.z);
      if (gc) this.col.push(gc.getX(i) * c.r, gc.getY(i) * c.g, gc.getZ(i) * c.b);
      else this.col.push(c.r, c.g, c.b);
      if (this.glow) this.glow.push(g.attributes.aGlow ? g.attributes.aGlow.getX(i) : glow);
      if (uv) this.uv.push(uv.getX(i), uv.getY(i)); else this.uv.push(0, 0);
      this.idx.push(b + i);
    }
    this.n += pos.count;
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.glow) geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    geo.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }
  get empty() { return this.n === 0; }
}

// Lambert material with per-vertex glow attribute (aGlow). nightOnly: glow scaled by night factor
export function glowMaterial(opts = {}, nightOnly = false, type = 'lambert') {
  const { nightOnly: _no, ...rest } = opts;
  const m = type === 'standard' ? new THREE.MeshStandardMaterial({ vertexColors: true, ...rest }) : new THREE.MeshLambertMaterial({ vertexColors: true, ...rest });
  const uGlowNight = { value: nightOnly ? 1 : 0 };
  m.userData.uGlowNight = uGlowNight;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = G.uniforms.uNight;
    shader.uniforms.uGlowNight = uGlowNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uNight;\nuniform float uGlowNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow * mix(1.0, uNight, uGlowNight);');
  };
  m.customProgramCacheKey = () => 'glow' + type;
  return m;
}

// Color helpers
const _c = new THREE.Color();
export function col(hex, mul = 1) { return new THREE.Color(hex).multiplyScalar(mul); }
export function hsl(h, s, l) { return new THREE.Color().setHSL(h, s, l); }
export function shade(c, mul) { return c.clone().multiplyScalar(mul); }
export function setGeoColor(geo, hex) {
  _c.set(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
export function setGeoGlow(geo, v) {
  const n = geo.attributes.position.count;
  geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(v), 1));
  return geo;
}
// Merge several (geometry, color, glow) parts into one non-indexed geometry with color + aGlow
export function mergeParts(parts) {
  const b = new Bucket({ glow: true });
  const I = new THREE.Matrix4();
  for (const p of parts) b.geometry(p.geo, p.matrix || I, p.color instanceof THREE.Color ? p.color : new THREE.Color(p.color ?? 0xffffff), p.glow || 0);
  return b.build();
}
