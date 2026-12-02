// Particles, tracers, skid marks, decals, explosion flashes
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, lerp } from './utils.js';

class Particles {
  constructor(max, additive) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3);
    this.a0 = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('aColor', this.colAttr); g.setAttribute('aSize', this.sizeAttr);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 400 } }]);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `
        attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vColor;
        #include <fog_pars_vertex>
        void main(){ vColor = aColor; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `
        varying vec4 vColor;
        #include <fog_pars_fragment>
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = vColor.a * smoothstep(0.5, 0.15, d); if (a < 0.004) discard;
          gl_FragColor = vec4(vColor.rgb${additive ? ' * a' : ''}, a);
          #include <fog_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    this.geo = g;
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, r, gc, b, r1, g1, b1, a0, grav = 0, drag = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = 0; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i * 3] = r; this.c0[i * 3 + 1] = gc; this.c0[i * 3 + 2] = b;
    this.c1[i * 3] = r1; this.c1[i * 3 + 1] = g1; this.c1[i * 3 + 2] = b1;
    this.a0[i] = a0; this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    const P = this.posAttr.array, C = this.colAttr.array, S = this.sizeAttr.array;
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) {
        const j = --this.n;
        if (i !== j) {
          this.p[i * 3] = this.p[j * 3]; this.p[i * 3 + 1] = this.p[j * 3 + 1]; this.p[i * 3 + 2] = this.p[j * 3 + 2];
          this.v[i * 3] = this.v[j * 3]; this.v[i * 3 + 1] = this.v[j * 3 + 1]; this.v[i * 3 + 2] = this.v[j * 3 + 2];
          this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
          for (let k = 0; k < 3; k++) { this.c0[i * 3 + k] = this.c0[j * 3 + k]; this.c1[i * 3 + k] = this.c1[j * 3 + k]; }
          this.a0[i] = this.a0[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j];
        }
        continue;
      }
      const t = this.life[i] / this.maxLife[i];
      const dr = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= dr; this.v[i * 3 + 2] *= dr; this.v[i * 3 + 1] = this.v[i * 3 + 1] * dr - this.grav[i] * dt;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.grav[i] > 0 && this.p[i * 3 + 1] < 0.05) { this.p[i * 3 + 1] = 0.05; this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.6; this.v[i * 3 + 2] *= 0.6; }
      P[i * 3] = this.p[i * 3]; P[i * 3 + 1] = this.p[i * 3 + 1]; P[i * 3 + 2] = this.p[i * 3 + 2];
      C[i * 4] = lerp(this.c0[i * 3], this.c1[i * 3], t); C[i * 4 + 1] = lerp(this.c0[i * 3 + 1], this.c1[i * 3 + 1], t); C[i * 4 + 2] = lerp(this.c0[i * 3 + 2], this.c1[i * 3 + 2], t);
      const fadeIn = Math.min(1, this.life[i] / 0.05);
      C[i * 4 + 3] = this.a0[i] * (1 - t) * fadeIn;
      S[i] = lerp(this.s0[i], this.s1[i], t);
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true; this.sizeAttr.needsUpdate = true;
    this.posAttr.clearUpdateRanges(); this.posAttr.addUpdateRange(0, this.n * 3);
    this.colAttr.clearUpdateRanges(); this.colAttr.addUpdateRange(0, this.n * 4);
    this.sizeAttr.clearUpdateRanges(); this.sizeAttr.addUpdateRange(0, this.n);
  }
}

const R = Math.random;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.norm = new Particles(3000, false);
    this.add = new Particles(2500, true);
    scene.add(this.norm.points, this.add.points);
    // tracers
    this.maxTr = 80;
    const tg = new THREE.BufferGeometry();
    this.trPos = new THREE.BufferAttribute(new Float32Array(this.maxTr * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.trCol = new THREE.BufferAttribute(new Float32Array(this.maxTr * 6), 3).setUsage(THREE.DynamicDrawUsage);
    tg.setAttribute('position', this.trPos); tg.setAttribute('color', this.trCol);
    this.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.tracers.frustumCulled = false;
    this.trLife = new Float32Array(this.maxTr); this.trIdx = 0;
    scene.add(this.tracers);
    // skid marks
    this.maxSk = 900;
    const sg = new THREE.BufferGeometry();
    this.skPos = new THREE.BufferAttribute(new Float32Array(this.maxSk * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.skAlpha = new THREE.BufferAttribute(new Float32Array(this.maxSk * 4), 1).setUsage(THREE.DynamicDrawUsage);
    const idx = new Uint16Array(this.maxSk * 6);
    for (let i = 0; i < this.maxSk; i++) { idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); }
    sg.setAttribute('position', this.skPos); sg.setAttribute('aAlpha', this.skAlpha); sg.setIndex(new THREE.BufferAttribute(idx, 1));
    const skMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: 'attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.04,0.04,0.045, vA); }',
    });
    this.skid = new THREE.Mesh(sg, skMat);
    this.skid.frustumCulled = false; this.skid.renderOrder = 3;
    scene.add(this.skid);
    this.skIdx = 0; this.skLast = new Map();
    // scorch decals
    this.maxSc = 24;
    const dg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.scorch = new THREE.InstancedMesh(dg, new THREE.MeshBasicMaterial({ map: G.textures.blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, opacity: 0.9 }), this.maxSc);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxSc; i++) this.scorch.setMatrixAt(i, zero);
    this.scorch.frustumCulled = false; this.scorch.renderOrder = 3;
    this.scIdx = 0;
    scene.add(this.scorch);
    // flash light (fixed count => no shader recompiles)
    this.flash = new THREE.PointLight(0xffa040, 0, 40, 1.6);
    this.flash.position.set(0, -100, 0);
    scene.add(this.flash);
    this.flashT = 0;
    this.hydrants = [];
    this.fireballs = [];
    const fbGeo = new THREE.IcosahedronGeometry(1, 1);
    this.fbMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.fbGeo = fbGeo;
  }

  // --- emitters -------------------------------------------------------
  smoke(x, y, z, shade = 0.5, size = 1) {
    this.norm.add(x + (R() - 0.5) * 0.4, y, z + (R() - 0.5) * 0.4, (R() - 0.5) * 0.8, 1.6 + R(), (R() - 0.5) * 0.8, 2 + R() * 1.5, 0.8 * size, 3.5 * size, shade, shade, shade, shade * 0.8, shade * 0.8, shade * 0.8, 0.55, -0.1, 0.3);
  }
  fire(x, y, z, scale = 1) {
    this.add.add(x + (R() - 0.5) * 0.6 * scale, y, z + (R() - 0.5) * 0.6 * scale, (R() - 0.5) * 0.6, 2.5 + R() * 2, (R() - 0.5) * 0.6, 0.45 + R() * 0.35, 1.3 * scale, 0.3 * scale, 1.0, 0.75, 0.25, 0.9, 0.18, 0.02, 0.85, 0, 0.5);
    if (R() < 0.3) this.smoke(x, y + 1.2, z, 0.12, 0.9 * scale);
  }
  sparks(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, s = 3 + R() * 7;
      this.add.add(x, y, z, Math.cos(a) * s, R() * 6, Math.sin(a) * s, 0.25 + R() * 0.35, 0.16, 0.05, 1, 0.9, 0.5, 1, 0.5, 0.1, 1, 14, 0.5);
    }
  }
  dust(x, y, z, n = 6, color = [0.6, 0.56, 0.5]) {
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, s = 1 + R() * 2.5;
      this.norm.add(x + Math.cos(a) * 0.5, y + 0.2, z + Math.sin(a) * 0.5, Math.cos(a) * s, 0.5 + R(), Math.sin(a) * s, 0.8 + R() * 0.6, 0.5, 2.2, color[0], color[1], color[2], color[0], color[1], color[2], 0.45, 0, 1.5);
    }
  }
  impact(x, y, z, kind) {
    if (kind === 'flesh') return this.blood(x, y, z, 5);
    if (kind === 'metal') { this.sparks(x, y, z, 6); return; }
    this.dust(x, y, z, 2, [0.55, 0.53, 0.5]);
    this.add.add(x, y, z, 0, 0, 0, 0.06, 0.4, 0.2, 1, 0.9, 0.6, 1, 0.6, 0.2, 0.8);
  }
  blood(x, y, z, n = 5) {
    for (let i = 0; i < n; i++) {
      this.norm.add(x, y, z, (R() - 0.5) * 3, R() * 2.5, (R() - 0.5) * 3, 0.4 + R() * 0.3, 0.14, 0.08, 0.55, 0.02, 0.03, 0.35, 0.01, 0.02, 0.9, 12, 0.5);
    }
  }
  splash(x, y, z, size = 1) {
    const n = Math.floor(14 * size);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, s = (1 + R() * 3) * size;
      this.norm.add(x, y + 0.1, z, Math.cos(a) * s, 3 + R() * 4 * size, Math.sin(a) * s, 0.8 + R() * 0.5, 0.35, 0.8, 0.85, 0.92, 1, 0.8, 0.9, 1, 0.8, 12, 0.3);
    }
  }
  tireSmoke(x, y, z) {
    this.norm.add(x, y, z, (R() - 0.5), 0.6 + R() * 0.5, (R() - 0.5), 1.2 + R() * 0.8, 0.7, 3.0, 0.82, 0.82, 0.82, 0.9, 0.9, 0.9, 0.35, -0.1, 1.0);
  }
  muzzle(x, y, z, dx, dz, big = false) {
    const s = big ? 0.8 : 0.45;
    this.add.add(x, y, z, dx * 2, 0, dz * 2, 0.05, s, s * 0.6, 1, 0.92, 0.6, 1, 0.6, 0.2, 1);
    this.add.add(x + dx * 0.15, y, z + dz * 0.15, dx * 3, 0, dz * 3, 0.04, s * 0.7, s * 0.3, 1, 0.8, 0.4, 1, 0.5, 0.1, 1);
    this.flashLight(x, y, z, big ? 6 : 3, 0.05, 0xffc060);
  }
  tracer(x0, y0, z0, x1, y1, z1, life = 0.07) {
    const i = this.trIdx; this.trIdx = (this.trIdx + 1) % this.maxTr;
    // short streak near the end for realism
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const L = Math.hypot(dx, dy, dz) || 1;
    const st = Math.max(0, 1 - 6 / L) * (0.3 + R() * 0.5);
    const P = this.trPos.array;
    P.set([x0 + dx * st, y0 + dy * st, z0 + dz * st, x1, y1, z1], i * 6);
    this.trLife[i] = life;
  }
  flashLight(x, y, z, intensity, dur, color) {
    if (this.flashT > 0 && this.flash.intensity > intensity * 10) return;
    this.flash.position.set(x, y + 0.5, z);
    this.flash.color.set(color || 0xffa040);
    this.flash.intensity = intensity * 10;
    this.flashT = dur; this.flashDur = dur; this.flashI = intensity * 10;
  }
  explosion(x, y, z, size = 1) {
    for (let i = 0; i < 55 * size; i++) {
      const a = R() * Math.PI * 2, e = R() * 1.2, s = (2 + R() * 7) * size;
      this.add.add(x + (R() - 0.5), y + R(), z + (R() - 0.5), Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 3, Math.sin(a) * Math.cos(e) * s, 0.6 + R() * 0.7, 3.2 * size, 1.0, 1, 0.75, 0.3, 0.8, 0.15, 0.02, 1, -2, 2.5);
    }
    for (let i = 0; i < 24 * size; i++) {
      const a = R() * Math.PI * 2, s = (1 + R() * 4) * size;
      this.norm.add(x, y + R() * 2, z, Math.cos(a) * s, 2 + R() * 4, Math.sin(a) * s, 2.5 + R() * 2, 2.0 * size, 7 * size, 0.18, 0.16, 0.15, 0.35, 0.34, 0.33, 0.7, -0.4, 0.9);
    }
    for (let i = 0; i < 18; i++) {
      const a = R() * Math.PI * 2, s = 6 + R() * 12;
      this.norm.add(x, y + 0.5, z, Math.cos(a) * s, 6 + R() * 10, Math.sin(a) * s, 1.2 + R(), 0.3, 0.25, 0.08, 0.08, 0.08, 0.05, 0.05, 0.05, 1, 16, 0.2);
    }
    this.sparks(x, y, z, 30);
    this.flashLight(x, y, z, 14 * size, 0.6, 0xff9030);
    // fireball mesh
    const m = new THREE.Mesh(this.fbGeo, this.fbMat.clone());
    m.position.set(x, y + 0.5, z);
    this.scene.add(m);
    this.fireballs.push({ m, t: 0, size });
    // scorch
    const M = new THREE.Matrix4().compose(new THREE.Vector3(x, G.city.groundHeight(x, z) + 0.03, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6), new THREE.Vector3(7 * size, 1, 7 * size));
    this.scorch.setMatrixAt(this.scIdx, M); this.scIdx = (this.scIdx + 1) % this.maxSc;
    this.scorch.instanceMatrix.needsUpdate = true;
  }
  addHydrant(x, y, z) { this.hydrants.push({ x, y, z, t: 0 }); }

  skidMark(key, x, y, z, strength) {
    const last = this.skLast.get(key);
    if (last && (Math.hypot(x - last.x, z - last.z) > 3)) { this.skLast.set(key, { x, z, y }); return; }
    if (!last) { this.skLast.set(key, { x, z, y }); return; }
    const dx = x - last.x, dz = z - last.z;
    const L = Math.hypot(dx, dz);
    if (L < 0.35) return;
    const w = 0.13;
    const px = (-dz / L) * w, pz = (dx / L) * w;
    const i = this.skIdx; this.skIdx = (this.skIdx + 1) % this.maxSk;
    const yy = Math.max(y, last.y) + 0.015;
    this.skPos.array.set([last.x - px, yy, last.z - pz, last.x + px, yy, last.z + pz, x + px, yy, z + pz, x - px, yy, z - pz], i * 12);
    const a = 0.25 + strength * 0.45;
    this.skAlpha.array.set([a, a, a, a], i * 4);
    this.skPos.needsUpdate = true; this.skAlpha.needsUpdate = true;
    this.skLast.set(key, { x, z, y });
  }
  skidBreak(key) { this.skLast.delete(key); }

  update(dt, camera) {
    this.norm.uniforms.uScale.value = this.add.uniforms.uScale.value = (G.renderer.domElement.height * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
    this.norm.update(dt); this.add.update(dt);
    // tracers
    const C = this.trCol.array;
    for (let i = 0; i < this.maxTr; i++) {
      if (this.trLife[i] > 0) {
        this.trLife[i] -= dt;
        const a = Math.max(0, this.trLife[i] / 0.07);
        C.set([0.5 * a, 0.4 * a, 0.15 * a, 1.0 * a, 0.9 * a, 0.5 * a], i * 6);
      } else { C.fill(0, i * 6, i * 6 + 6); }
    }
    this.trCol.needsUpdate = true; this.trPos.needsUpdate = true;
    // flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.intensity = Math.max(0, this.flashI * (this.flashT / this.flashDur));
      if (this.flashT <= 0) { this.flash.intensity = 0; }
    }
    // fireballs
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const f = this.fireballs[i];
      f.t += dt;
      const k = f.t / 0.42;
      f.m.scale.setScalar((1.2 + Math.sqrt(k) * 3.2) * f.size);
      f.m.material.opacity = Math.max(0, 1 - k) * 0.85;
      f.m.material.color.setRGB(1, 0.55 - k * 0.35, 0.12);
      if (k >= 1) { this.scene.remove(f.m); f.m.material.dispose(); this.fireballs.splice(i, 1); }
    }
    // hydrants
    for (let i = this.hydrants.length - 1; i >= 0; i--) {
      const h = this.hydrants[i];
      h.t += dt;
      const n = Math.random() < 0.5 ? 2 : 1;
      for (let k = 0; k < n; k++) this.norm.add(h.x, h.y + 0.5, h.z, (R() - 0.5) * 1.5, 9 + R() * 3, (R() - 0.5) * 1.5, 1.3, 0.3, 0.6, 0.8, 0.9, 1, 0.75, 0.85, 1, 0.7, 12, 0.2);
      if (h.t > 12) this.hydrants.splice(i, 1);
    }
  }
}
