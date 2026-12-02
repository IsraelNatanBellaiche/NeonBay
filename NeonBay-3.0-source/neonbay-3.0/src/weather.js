// Weather: clear, cloudy, rain, thunderstorm (lightning + thunder), fog and snow.
// Changes on its own over time, or is set by hand from the phone (and then stays until changed).
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, damp, rng } from './utils.js';

export const WEATHERS = {
  clear: { name: 'בהיר', rain: 0, cloud: 0, fog: 0, snow: 0, storm: 0 },
  cloudy: { name: 'מעונן', rain: 0, cloud: 0.75, fog: 0.1, snow: 0, storm: 0 },
  rain: { name: 'גשם', rain: 0.85, cloud: 1, fog: 0.25, snow: 0, storm: 0 },
  storm: { name: 'סערה', rain: 1, cloud: 1, fog: 0.35, snow: 0, storm: 1 },
  fog: { name: 'ערפל', rain: 0, cloud: 0.55, fog: 1, snow: 0, storm: 0 },
  snow: { name: 'שלג', rain: 0, cloud: 0.85, fog: 0.4, snow: 1, storm: 0 },
};
const AUTO = [['clear', 0.46], ['cloudy', 0.2], ['rain', 0.14], ['storm', 0.07], ['fog', 0.09], ['clear', 0.04]];

const N = 2200, NS = 2600;
export class Weather {
  constructor(scene) {
    this.rain = 0; this.cloud = 0; this.fog = 0; this.snow = 0; this.storm = 0; this.flash = 0;
    this.mode = 'clear'; this.manual = false;
    this.target = 0; // legacy: rain target
    this.nextChange = 60 * 8; // game minutes until next roll
    // rain streaks
    const pos = new Float32Array(N * 6);
    this.drops = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.drops[i * 3] = rng.range(-30, 30); this.drops[i * 3 + 1] = rng.range(0, 26); this.drops[i * 3 + 2] = rng.range(-30, 30); }
    const g = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.attr);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.LineBasicMaterial({ color: 0xaab8cc, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
    // snow flakes
    const sp = new Float32Array(NS * 3);
    this.flakes = new Float32Array(NS * 4);
    for (let i = 0; i < NS; i++) { this.flakes[i * 4] = rng.range(-40, 40); this.flakes[i * 4 + 1] = rng.range(0, 30); this.flakes[i * 4 + 2] = rng.range(-40, 40); this.flakes[i * 4 + 3] = rng.range(0, 6.28); }
    const sg = new THREE.BufferGeometry();
    this.sattr = new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('position', this.sattr);
    sg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.smat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.32, map: G.textures.softDot, transparent: true, opacity: 0, depthWrite: false, fog: true });
    this.points = new THREE.Points(sg, this.smat);
    this.points.frustumCulled = false; this.points.visible = false;
    scene.add(this.points);
    this.lastMin = G.gameMinutes;
    this.boltT = 6;
  }

  reset() {
    this.rain = 0; this.cloud = 0; this.fog = 0; this.snow = 0; this.storm = 0; this.flash = 0;
    this.mode = 'clear'; this.manual = false; this.target = 0;
    this.nextChange = 60 * 8; this.lastMin = G.gameMinutes; this.lines.visible = false; this.points.visible = false;
  }

  // phone: pick the weather (manual) or hand it back to the sky ('auto')
  set(mode) {
    if (mode === 'auto') { this.manual = false; this.nextChange = 30; if (G.ach) G.ach.event('weather'); return; }
    if (!WEATHERS[mode]) return;
    this.mode = mode; this.manual = true;
    if (G.ach) { G.ach.event('weather'); if (mode === 'snow') G.ach.event('snow'); if (mode === 'storm') G.ach.event('storm'); }
  }

  update(dt) {
    // schedule changes in game time
    let dm = G.gameMinutes - this.lastMin; if (dm < 0) dm += 1440;
    this.lastMin = G.gameMinutes;
    if (!this.manual) {
      this.nextChange -= dm;
      if (this.nextChange <= 0) {
        let r = rng.next(), pick = 'clear';
        for (const [m, w] of AUTO) { if ((r -= w) <= 0) { pick = m; break; } }
        this.mode = pick;
        this.nextChange = (pick === 'clear' ? rng.range(5, 10) : rng.range(1.5, 3.5)) * 60;
      }
    }
    const T = WEATHERS[this.mode];
    const k = this.manual ? 0.6 : 0.25;
    this.rain = damp(this.rain, T.rain, k, dt); this.cloud = damp(this.cloud, T.cloud, k, dt);
    this.fog = damp(this.fog, T.fog, k, dt); this.snow = damp(this.snow, T.snow, k, dt); this.storm = damp(this.storm, T.storm, k, dt);
    this.target = T.rain;
    this.flash = Math.max(0, this.flash - dt * 3.2);
    if (G.audio) G.audio.setRain(this.rain + this.storm * 0.4);
    // lightning
    if (this.storm > 0.5) {
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = rng.range(3.5, 11);
        this.flash = 1;
        const cam = G.camera.position, a = rng.range(0, 6.28), d = rng.range(150, 900);
        if (G.effects) G.effects.flashLight(cam.x + Math.cos(a) * 60, cam.y + 80, cam.z + Math.sin(a) * 60, 30, 0.25, 0xcfe0ff);
        if (G.audio && G.audio.thunder) setTimeout(() => G.audio.thunder(d), Math.min(3500, d * 3));
      }
    }
    const cam = G.camera.position;
    // rain
    const r = this.rain;
    this.lines.visible = r > 0.02;
    if (this.lines.visible) {
      this.mat.opacity = r * 0.55;
      const arr = this.attr.array;
      const wind = 3 + this.storm * 9, fall = 22 + this.storm * 6;
      const n = Math.floor(N * r);
      for (let i = 0; i < n; i++) {
        let x = this.drops[i * 3], y = this.drops[i * 3 + 1], z = this.drops[i * 3 + 2];
        y -= fall * dt; x += wind * dt;
        if (y < -2) { y += 28; x = rng.range(-30, 30); z = rng.range(-30, 30); }
        if (x > 30) x -= 60;
        this.drops[i * 3] = x; this.drops[i * 3 + 1] = y; this.drops[i * 3 + 2] = z;
        const wx = cam.x + x, wy = cam.y - 8 + y, wz = cam.z + z;
        arr[i * 6] = wx; arr[i * 6 + 1] = wy; arr[i * 6 + 2] = wz;
        arr[i * 6 + 3] = wx - wind * 0.035; arr[i * 6 + 4] = wy + 0.75; arr[i * 6 + 5] = wz;
      }
      this.lines.geometry.setDrawRange(0, n * 2);
      this.attr.needsUpdate = true;
    }
    // snow
    const s = this.snow;
    this.points.visible = s > 0.02;
    if (this.points.visible) {
      this.smat.opacity = clamp(s * 1.2, 0, 0.95);
      const arr = this.sattr.array, F = this.flakes;
      const n = Math.floor(NS * s), t = G.time;
      for (let i = 0; i < n; i++) {
        let x = F[i * 4], y = F[i * 4 + 1], z = F[i * 4 + 2];
        const ph = F[i * 4 + 3];
        y -= (1.6 + (i % 5) * 0.25) * dt;
        x += Math.sin(t * 0.9 + ph) * 0.6 * dt + 0.5 * dt; z += Math.cos(t * 0.7 + ph) * 0.6 * dt;
        if (y < -3) { y += 33; x = rng.range(-40, 40); z = rng.range(-40, 40); }
        if (x > 40) x -= 80;
        F[i * 4] = x; F[i * 4 + 1] = y; F[i * 4 + 2] = z;
        arr[i * 3] = cam.x + x; arr[i * 3 + 1] = cam.y - 10 + y; arr[i * 3 + 2] = cam.z + z;
      }
      this.points.geometry.setDrawRange(0, n);
      this.sattr.needsUpdate = true;
    }
  }
}
