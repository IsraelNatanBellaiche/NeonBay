// Sky dome, sun/moon, stars, clouds, lighting and day/night cycle
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, lerp, smoothstep, RNG } from './utils.js';

const KEYS = [
  // hour, top, horizon, sunColor, fog
  [0, '#03061a', '#0d1430'],
  [4.5, '#050a22', '#141a3a'],
  [5.6, '#1a2552', '#5a4a78'],
  [6.3, '#3a5a9a', '#ff9a6a'],
  [7.5, '#3b78c8', '#c8d8e8'],
  [12, '#2a70d6', '#b4d8f6'],
  [16.5, '#3270c4', '#cbdcea'],
  [17.4, '#3a62b0', '#ecc89a'],
  [18.0, '#2b3f86', '#ff8a55'],
  [18.8, '#1d2560', '#d0607a'],
  [19.6, '#0d1338', '#4a2c66'],
  [21, '#04081c', '#10183a'],
  [24, '#03061a', '#0d1430'],
];
const KC = KEYS.map(([h, t, z]) => ({ h, top: new THREE.Color(t), hor: new THREE.Color(z) }));

export class Sky {
  constructor(scene, quality) {
    this.scene = scene;
    const uniforms = {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color('#0c1018') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color('#fff1d0') },
      uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uNight: { value: 0 },
    };
    this.uniforms = uniforms;
    const mat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uMoonDir; uniform float uNight;
        varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(clamp(h,0.0,1.0), 0.55)) : mix(uHorizon, uGround, clamp(-h*5.0,0.0,1.0));
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (smoothstep(0.9993, 0.9996, sd) * 6.0 + pow(sd, 14.0) * 0.45 + pow(sd, 4.0) * 0.08);
          float md = max(dot(d, uMoonDir), 0.0);
          col += vec3(0.85,0.9,1.0) * (smoothstep(0.9990, 0.9993, md) * 1.6 + pow(md, 60.0) * 0.12) * uNight;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);

    // lights
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = quality !== 'low';
    const sm = quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    this.shadowRange = quality === 'high' ? 75 : 60;
    const sc = this.sun.shadow.camera;
    sc.left = -this.shadowRange; sc.right = this.shadowRange; sc.top = this.shadowRange; sc.bottom = -this.shadowRange;
    sc.near = 1; sc.far = 500;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd8ff, 0x6b5a45, 1.0);
    scene.add(this.hemi);

    // stars
    const R = new RNG(77);
    const n = 1400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = R.next() * Math.PI * 2, y = 0.05 + R.next() * 0.95;
      const r = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(th) * r * 2000; pos[i * 3 + 1] = y * 2000; pos[i * 3 + 2] = Math.sin(th) * r * 2000;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    scene.add(this.stars);

    // clouds: low poly puffs
    this.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92, depthWrite: false });
    const cg = this.makeCloudGeometry(R);
    this.clouds = new THREE.InstancedMesh(cg, this.cloudMat, 26);
    this.cloudData = [];
    const m = new THREE.Matrix4();
    for (let i = 0; i < 26; i++) {
      const d = { x: R.range(-1600, 1600), z: R.range(-1600, 1600), y: R.range(260, 380), s: R.range(30, 70), r: R.next() * 6 };
      this.cloudData.push(d);
    }
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = -8;
    scene.add(this.clouds);
    this._m = m;
    this.sunDir = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    this.fog = new THREE.Fog(0x9fc4e8, 120, 640);
    scene.fog = this.fog;
    this.tmpA = new THREE.Color(); this.tmpB = new THREE.Color();
  }

  makeCloudGeometry(R) {
    const parts = [];
    const base = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 6; i++) {
      const g = base.clone();
      const s = R.range(0.5, 1.0);
      g.scale(s * 1.4, s * 0.8, s);
      g.translate(R.range(-1.6, 1.6), R.range(0, 0.5), R.range(-0.8, 0.8));
      parts.push(g);
    }
    // merge manually
    let count = 0; for (const p of parts) count += p.index ? p.index.count : p.attributes.position.count;
    const pos = [], colr = [];
    for (const p0 of parts) {
      const p = p0.index ? p0.toNonIndexed() : p0;
      const a = p.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const y = a.getY(i);
        pos.push(a.getX(i), y, a.getZ(i));
        const shade = clamp(0.72 + y * 0.35, 0.6, 1.0);
        colr.push(shade, shade, shade);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    return g;
  }

  // gameMinutes: minutes since midnight. focus: Vector3 (player/camera target)
  update(dt, gameMinutes, focus, camPos) {
    const hour = (gameMinutes / 60) % 24;
    // sun path: rises at 6 (east, +x), sets at 18.5 (west)
    const t = (hour - 6.1) / 12.5; // 0..1 during day
    const ang = t * Math.PI;
    const elev = Math.sin(ang);
    this.sunDir.set(Math.cos(ang) * 0.85, elev * 0.95, 0.35).normalize();
    this.moonDir.set(-this.sunDir.x, Math.max(0.25, -this.sunDir.y + 0.35), -0.3).normalize();
    const sunUp = smoothstep(-0.08, 0.12, this.sunDir.y);
    const night = 1 - smoothstep(-0.12, 0.08, this.sunDir.y);
    G.night = night;
    G.uniforms.uNight.value = night;

    // interpolate sky keys
    let i = 0;
    while (i < KC.length - 2 && hour > KC[i + 1].h) i++;
    const k0 = KC[i], k1 = KC[i + 1];
    const f = clamp((hour - k0.h) / (k1.h - k0.h), 0, 1);
    const top = this.uniforms.uTop.value.copy(k0.top).lerp(k1.top, f);
    const hor = this.uniforms.uHorizon.value.copy(k0.hor).lerp(k1.hor, f);
    const Wt = G.weather;
    const rainK = Wt ? Math.max(Wt.rain, (Wt.cloud || 0) * 0.7, (Wt.snow || 0) * 0.55, Wt.storm || 0) : 0;
    const snowK = Wt ? Wt.snow || 0 : 0, flash = Wt ? Wt.flash || 0 : 0;
    if (rainK > 0.01) {
      const gt = this.tmpA.set(snowK > 0.5 ? '#8f98a3' : Wt.storm > 0.5 ? '#262b33' : '#3a414b').multiplyScalar(1 - night * 0.8), gh = this.tmpB.set(snowK > 0.5 ? '#b9c0c8' : '#59626e').multiplyScalar(1 - night * 0.8);
      top.lerp(gt, rainK * 0.92); hor.lerp(gh, rainK * 0.92);
    }
    if (flash > 0.01) { top.lerp(this.tmpA.set('#dfe8ff'), flash * 0.6); hor.lerp(this.tmpA, flash * 0.5); }
    this.uniforms.uSunDir.value.copy(this.sunDir);
    this.uniforms.uMoonDir.value.copy(this.moonDir);
    this.uniforms.uNight.value = night;
    const low = 1 - smoothstep(0.05, 0.45, this.sunDir.y);
    this.uniforms.uSunColor.value.setRGB(1.0, lerp(0.92, 0.55, low), lerp(0.8, 0.3, low)).multiplyScalar(sunUp * (1 - rainK * 0.9));

    // lights
    const useSun = this.sunDir.y > -0.02;
    const ld = useSun ? this.sunDir : this.moonDir;
    if (useSun) {
      this.sun.color.setRGB(1.0, lerp(0.96, 0.62, low), lerp(0.9, 0.42, low));
      this.sun.intensity = 2.7 * smoothstep(-0.02, 0.2, this.sunDir.y) * (1 - 0.6 * rainK);
    } else {
      this.sun.color.set('#a9bcff');
      this.sun.intensity = 0.8;
    }
    this.hemi.color.copy(top).lerp(this.tmpA.set('#ffffff'), 0.35 * (1 - night));
    this.hemi.groundColor.set(night > 0.5 ? '#262a36' : '#5d5448');
    this.hemi.intensity = lerp(1.05, 1.5, night) * (1 - 0.25 * rainK) + flash * 3.5 + snowK * 0.25;
    if (night > 0.5 && flash < 0.05) this.hemi.color.set('#5468a8');

    // fog
    this.fog.color.copy(hor).lerp(top, 0.25);
    const rain = rainK, fogK = Wt ? Wt.fog || 0 : 0;
    this.fog.near = lerp(lerp(lerp(140, 70, night), 40, rain), 4, fogK);
    this.fog.far = lerp(lerp(lerp(680, 480, night), 260, rain), 95, fogK);
    if (snowK > 0.01) { this.fog.far = Math.min(this.fog.far, lerp(680, 210, snowK)); this.fog.color.lerp(this.tmpA.set('#d6dce3'), snowK * 0.5 * (1 - night)); }
    if (G.renderer) G.renderer.setClearColor(this.fog.color);

    // stars & clouds
    this.starMat.opacity = night * (1 - rain);
    const cc = this.tmpB.copy(hor).lerp(_W, sunUp * 0.6 * (1 - rainK)).multiplyScalar(lerp(1.0, 0.35, night) * (1 - rainK * 0.45));
    // at night clouds catch moonlight and the city's glow instead of turning into black holes in the stars
    const glow = this.tmpA.copy(hor).multiplyScalar(1.3);
    glow.r += 0.006; glow.g += 0.007; glow.b += 0.012;
    cc.lerp(glow, night * 0.85 * (1 - rainK * 0.5));
    this.cloudMat.color.copy(cc);
    this.cloudMat.opacity = lerp(0.9, 0.78, night);

    // follow camera
    if (camPos) {
      this.dome.position.copy(camPos);
      this.stars.position.copy(camPos);
      const m = this._m;
      for (let j = 0; j < this.cloudData.length; j++) {
        const d = this.cloudData[j];
        d.x += dt * 4;
        if (d.x > 1800) d.x -= 3600;
        m.makeRotationY(d.r);
        m.scale(_S.set(d.s, d.s * 0.8, d.s));
        m.setPosition(camPos.x * 0.6 + d.x, d.y, camPos.z * 0.6 + d.z);
        this.clouds.setMatrixAt(j, m);
      }
      this.clouds.instanceMatrix.needsUpdate = true;
    }

    // shadow camera follows focus, snapped to texels
    if (focus) {
      const texel = (this.shadowRange * 2) / this.sun.shadow.mapSize.x;
      const up = Math.abs(ld.y) > 0.99 ? _X : _Y;
      _r.crossVectors(up, ld).normalize();
      _u.crossVectors(ld, _r);
      const fx = focus.dot(_r), fy = focus.dot(_u);
      const sx = Math.round(fx / texel) * texel - fx, sy = Math.round(fy / texel) * texel - fy;
      _f.copy(focus).addScaledVector(_r, sx).addScaledVector(_u, sy);
      this.sun.target.position.copy(_f);
      this.sun.position.copy(_f).addScaledVector(ld, 220);
      this.sun.target.updateMatrixWorld();
    }
    return night;
  }
}
const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0);
const _W = new THREE.Color(1, 1, 1);
const _S = new THREE.Vector3();
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();
