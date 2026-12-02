// Dynamic environment map: live sky + softbox + night city lights, prefiltered with PMREM.
// Used for glossy car paint, water and glass towers.
import * as THREE from 'three';
import { G } from './globals.js';
import { RNG } from './utils.js';

export class EnvMap {
  constructor(renderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.scene = new THREE.Scene();
    // the real sky material (shared uniforms => always matches the current sky)
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), G.sky.dome.material);
    this.scene.add(this.dome);
    // softbox above: gives cars a crisp highlight stripe
    this.softMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const soft = new THREE.Mesh(new THREE.PlaneGeometry(30, 7), this.softMat);
    soft.rotation.x = Math.PI / 2; soft.position.y = 22;
    this.scene.add(soft);
    // horizon band of city lights (visible at night)
    const R = new RNG(9);
    const n = 160;
    this.lightsMat = new THREE.MeshBasicMaterial({ vertexColors: false, color: 0xffffff });
    const lights = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.lightsMat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    lights.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = R.next() * Math.PI * 2, y = R.range(-2, 6);
      p.set(Math.cos(a) * 30, y, Math.sin(a) * 30);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a - Math.PI / 2);
      s.set(R.range(0.4, 1.4), R.range(0.3, 1.0), 1);
      m.compose(p, q, s);
      lights.setMatrixAt(i, m);
      const r = R.next();
      col.setRGB(r < 0.6 ? 1.6 : r < 0.8 ? 1.2 : 0.8, r < 0.6 ? 1.1 : r < 0.8 ? 1.3 : 0.6, r < 0.6 ? 0.6 : r < 0.8 ? 1.6 : 1.6);
      lights.setColorAt(i, col);
    }
    this.lights = lights;
    this.scene.add(lights);
    this.rt = null;
    this.texture = null;
    this.timer = 0;
    this.interval = 3.5; // seconds between refreshes (longer on phones)
    this.size = 256;
    this.targets = [];
  }

  // material: target, kind: 'pbr' | 'mix'
  register(mat, reflectivity = 0.3) {
    this.targets.push({ mat, reflectivity });
    if (this.texture) this.apply(mat, reflectivity);
  }
  apply(mat, reflectivity) {
    const had = !!mat.envMap;
    mat.envMap = this.texture;
    if (!mat.isMeshStandardMaterial) { mat.combine = THREE.MixOperation; mat.reflectivity = reflectivity; }
    if (!had) mat.needsUpdate = true;
  }

  update(dt, force = false) {
    this.timer -= dt;
    if (!force && this.timer > 0) return;
    this.timer = this.interval;
    const night = G.night || 0;
    const rain = G.weather ? G.weather.rain : 0;
    this.softMat.color.setScalar((1.6 - night * 1.35) * (1 - rain * 0.5));
    this.lightsMat.color.setScalar(Math.max(0, night - 0.2) * 1.4);
    this.lights.visible = night > 0.25;
    const rt = this.pmrem.fromScene(this.scene, 0.02, 0.1, 100, { size: this.size });
    if (this.rt) this.rt.dispose();
    this.rt = rt;
    this.texture = rt.texture;
    for (const t of this.targets) this.apply(t.mat, t.reflectivity);
  }
}
