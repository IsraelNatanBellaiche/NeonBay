// Atmosphere: streets that get wet (darker + reflective) in the rain and dry slowly afterwards, puddles,
// rain splashes, tyre spray, and a cinematic grading pass (golden hour, blue night, speed streaks, tilt-shift)
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, damp } from './utils.js';

// cinematic grading folded into three's OutputPass (no extra full-screen pass): speed streaks and tilt-shift
// blur in linear HDR before tone mapping, colour grading / vignette / grain / low-health look after it
const GRADE_DECL = `
uniform float uOn, uTime, uWarm, uCool, uWet, uVig, uGrain, uSpeed, uTilt, uHurt, uSat, uContrast;
uniform vec2 uRes;
float gHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;
const GRADE_SAMPLE = `
vec2 gd = vUv - 0.5;
float gr = length(gd * vec2(uRes.x / uRes.y, 1.0)) * 0.75;
gl_FragColor = texture2D( tDiffuse, vUv );
if (uOn > 0.5 && uSpeed > 0.01) {
  float k = uSpeed * smoothstep(0.15, 0.7, gr);
  vec4 acc = gl_FragColor;
  for (int i = 1; i <= 6; i++) acc += texture2D(tDiffuse, vUv - gd * (float(i) / 6.0) * 0.07 * k);
  gl_FragColor = acc / 7.0;
}
if (uOn > 0.5 && uTilt > 0.01) {
  float b = uTilt * smoothstep(0.12, 0.42, abs(vUv.y - 0.47));
  vec2 px = (1.0 + b * 3.0) / uRes;
  vec4 acc = gl_FragColor;
  acc += texture2D(tDiffuse, vUv + vec2(px.x, 0.0)) + texture2D(tDiffuse, vUv - vec2(px.x, 0.0));
  acc += texture2D(tDiffuse, vUv + vec2(0.0, px.y)) + texture2D(tDiffuse, vUv - vec2(0.0, px.y));
  acc += texture2D(tDiffuse, vUv + px) + texture2D(tDiffuse, vUv - px);
  acc += texture2D(tDiffuse, vUv + vec2(px.x, -px.y)) + texture2D(tDiffuse, vUv + vec2(-px.x, px.y));
  gl_FragColor = mix(gl_FragColor, acc / 9.0, clamp(b * 1.6, 0.0, 1.0));
}
`;
const GRADE_TAIL = `
if (uOn > 0.5) {
  vec3 col = gl_FragColor.rgb;
  col *= mix(vec3(1.0), vec3(1.09, 0.99, 0.85), uWarm);
  col *= mix(vec3(1.0), vec3(0.9, 0.97, 1.12), uCool);
  col *= mix(vec3(1.0), vec3(0.94, 0.98, 1.04), uWet);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), uContrast - 1.0);
  if (uHurt > 0.01) {
    float l2 = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(l2), uHurt * 0.65);
    col = mix(col, vec3(0.5, 0.0, 0.02), uHurt * smoothstep(0.32, 0.85, gr) * (0.5 + 0.25 * sin(uTime * 5.0)));
  }
  col *= 1.0 - uVig * smoothstep(0.38, 0.95, gr);
  col += (gHash(vUv * uRes + fract(uTime * 7.0) * 61.0) - 0.5) * uGrain;
  gl_FragColor.rgb = clamp(col, 0.0, 1.0);
}
`;
const GRADE_UNIFORMS = {
  uOn: 1, uTime: 0, uWarm: 0, uCool: 0, uWet: 0, uVig: 0.24, uGrain: 0.022, uSpeed: 0, uTilt: 0, uHurt: 0, uSat: 1.07, uContrast: 1.04,
};
class GradeCtl {
  constructor(u) { this.uniforms = u; }
  get enabled() { return this.uniforms.uOn.value > 0.5; }
  set enabled(v) { this.uniforms.uOn.value = v ? 1 : 0; }
}

function puddleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128);
  // an irregular blob: a few overlapping soft circles
  const blobs = [[64, 64, 40], [44, 58, 26], [86, 70, 28], [62, 42, 22], [70, 88, 20]];
  for (const [bx, by, br] of blobs) {
    const g = x.createRadialGradient(bx, by, br * 0.35, bx, by, br);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(bx, by, br, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

const MAXP = 90;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const hash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Atmos {
  constructor(scene) {
    this.wet = 0;
    this.q = 'high';
    this.mats = (G.city.wetMats || []).map((m) => ({ m, k: m.userData.wet || 1, base: m.color.clone(), env: null }));
    // puddles: reflective dark decals around the player, only while the streets are wet
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.pmat = new THREE.MeshBasicMaterial({ color: 0x35404b, alphaMap: puddleTexture(), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.puddles = new THREE.InstancedMesh(geo, this.pmat, MAXP);
    this.puddles.frustumCulled = false; this.puddles.renderOrder = 2; this.puddles.count = 0; this.puddles.visible = false;
    scene.add(this.puddles);
    this.pcx = 1e9; this.pcz = 1e9;
    this.grade = null;
    this.t = 0;
  }

  attach(outputPass) {
    const u = outputPass.uniforms;
    for (const k in GRADE_UNIFORMS) u[k] = { value: GRADE_UNIFORMS[k] };
    u.uRes = { value: new THREE.Vector2(1280, 720) };
    const m = outputPass.material;
    let fs = m.fragmentShader;
    fs = fs.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;' + GRADE_DECL);
    fs = fs.replace('gl_FragColor = texture2D( tDiffuse, vUv );', GRADE_SAMPLE);
    fs = fs.replace(/\}\s*$/, GRADE_TAIL + '\n}');
    if (fs.includes('gHash') && fs.includes('uOn > 0.5) {\n  vec3 col')) { m.fragmentShader = fs; m.needsUpdate = true; this.grade = new GradeCtl(u); }
  }
  setQuality(q) {
    this.q = q;
    const hi = q === 'high' && !G.isMobile;
    // reflective wet ground only where there is GPU headroom (and only while it is actually wet);
    // elsewhere the ground just darkens
    this.envOK = hi;
    if (hi && !this.envOn && G.env) { this.envOn = true; G.env.register(this.pmat, 0.72); }
    if (this.grade) this.grade.enabled = G.settings.cineFx !== false;
  }
  resize(w, h) { if (this.grade) this.grade.uniforms.uRes.value.set(w, h); }

  update(dt) {
    this.t += dt;
    const W = G.weather, P = G.player;
    const rain = W ? Math.max(W.rain, W.storm * 0.8) : 0;
    // streets soak up quickly in the rain and dry out over a minute or two
    const tgt = rain > 0.15 ? Math.min(1, 0.45 + rain * 0.6) : 0;
    this.wet = tgt > this.wet ? Math.min(tgt, this.wet + dt * (0.04 + rain * 0.08)) : Math.max(tgt, this.wet - dt * 0.012);
    if (W && W.snow > 0.2) this.wet = Math.max(this.wet, 0.25);
    const wet = this.wet;
    const envTex = G.env && G.env.texture;
    if (this.envOK && envTex && wet > 0.06 && !this.envAttached) {
      this.envAttached = true;
      for (const e of this.mats) { e.m.envMap = envTex; e.m.combine = THREE.MixOperation; e.m.needsUpdate = true; }
    } else if (this.envAttached && (wet < 0.03 || !this.envOK)) {
      this.envAttached = false;
      for (const e of this.mats) { e.m.envMap = null; e.m.needsUpdate = true; }
    }
    if (this.envAttached && envTex) for (const e of this.mats) if (e.m.envMap !== envTex) e.m.envMap = envTex; // the env map is re-rendered every few seconds
    if (Math.abs(wet - (this._lw ?? -1)) > 0.004) {
      this._lw = wet;
      for (const e of this.mats) {
        e.m.color.copy(e.base).multiplyScalar(1 - 0.34 * wet * e.k);
        e.m.reflectivity = 0.22 * wet * e.k;
      }
    }
    // puddles
    this.pmat.opacity = clamp((wet - 0.25) * 1.4, 0, 0.88);
    this.puddles.visible = this.pmat.opacity > 0.01;
    if (this.puddles.visible && P) {
      const px = P.pos.x, pz = P.pos.z;
      if (Math.hypot(px - this.pcx, pz - this.pcz) > 6) { this.pcx = px; this.pcz = pz; this.placePuddles(px, pz); }
    }
    // rain splashes on the ground and spray from tyres
    const fx = G.effects, cam = G.camera;
    if (fx && rain > 0.08 && this.q !== 'low' && G.state === 'playing') {
      const n = rain * dt * (this.q === 'high' ? 160 : 70);
      const fwx = -Math.sin(G.cam ? G.cam.yaw : 0), fwz = -Math.cos(G.cam ? G.cam.yaw : 0);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r = 2 + Math.random() * 20;
        const x = cam.position.x - fwx * 9 + Math.cos(a) * r, z = cam.position.z - fwz * 9 + Math.sin(a) * r;
        const y = G.city.groundHeight(x, z);
        if (y < -0.5) continue;
        fx.add.add(x, y + 0.03, z, 0, 1.1, 0, 0.22, 0.04, 0.2, 0.55, 0.6, 0.7, 0.2, 0.22, 0.26, 0.55, 7, 0);
      }
    }
    if (fx && wet > 0.3 && P && P.vehicle && !P.vehicle.t.boat && !P.vehicle.airborne && G.state === 'playing') {
      const v = P.vehicle, sp = Math.abs(v.speed);
      if (sp > 8 && Math.random() < dt * sp * 1.6) {
        const s = Math.sin(v.yaw), c = Math.cos(v.yaw), back = -v.t.l * 0.42;
        for (const side of [-1, 1]) {
          const lx = side * v.t.w * 0.45;
          const x = v.pos.x + c * lx + s * back, z = v.pos.z - s * lx + c * back;
          fx.norm.add(x, v.pos.y + 0.25, z, -v.vel.x * 0.15 + (Math.random() - 0.5), 0.8 + Math.random(), -v.vel.z * 0.15 + (Math.random() - 0.5), 0.6, 0.3, 1.5, 0.78, 0.8, 0.84, 0.85, 0.86, 0.9, 0.22 * wet, 1.5, 1.2);
        }
      }
    }
    // grading
    const g = this.grade;
    if (g && g.enabled) {
      const u = g.uniforms;
      const sunY = G.sky ? G.sky.sunDir.y : 0.5, night = G.night || 0, cloud = W ? W.cloud : 0;
      u.uTime.value = this.t;
      u.uWarm.value = (1 - clamp((sunY - 0.04) / 0.34, 0, 1)) * (1 - night) * (1 - cloud * 0.7) * 0.9;
      u.uCool.value = night * 0.8;
      u.uWet.value = wet * (1 - night) * 0.8;
      u.uSat.value = 1.08 - cloud * 0.1 - (W ? W.fog : 0) * 0.1;
      u.uGrain.value = 0.018 + night * 0.018;
      let speed = 0, hurt = 0, tilt = 0;
      if (P && G.state === 'playing') {
        const v = P.vehicle;
        if (v && !G.settings.firstPerson) speed = clamp((Math.abs(v.speed) - 24) / 32, 0, 1) * 0.85;
        if (P.aircraft) speed = clamp((P.aircraft.speed || 0) / 200 - 0.3, 0, 0.6);
        if (P.state === 'playing' && P.char.health < 30) hurt = (30 - P.char.health) / 30;
        if (G.cam && G.cam.cine) tilt = 0.9;
      }
      if (G.photoMode) tilt = Math.max(tilt, 0.5);
      u.uSpeed.value = damp(u.uSpeed.value, speed, 4, dt);
      u.uHurt.value = damp(u.uHurt.value, hurt, 3, dt);
      u.uTilt.value = damp(u.uTilt.value, tilt, 3, dt);
      u.uVig.value = 0.22 + u.uSpeed.value * 0.12 + night * 0.06;
    }
  }

  placePuddles(px, pz) {
    const city = G.city, M = this.puddles;
    const C = 9, r = 6;
    const ci = Math.floor(px / C), cj = Math.floor(pz / C);
    let n = 0;
    for (let i = -r; i <= r && n < MAXP; i++) for (let j = -r; j <= r && n < MAXP; j++) {
      const a = ci + i, b = cj + j;
      if (hash(a, b, 1) > 0.3) continue;
      const x = (a + hash(a, b, 2)) * C, z = (b + hash(a, b, 3)) * C;
      const y = city.groundHeight(x, z);
      if (y < 0 || x < -415 || city.isWater(x, z)) continue;
      const s = 1.4 + hash(a, b, 4) * 2.6;
      _q.setFromAxisAngle(_up, hash(a, b, 5) * 6.28);
      _m.compose(_p.set(x, y + 0.02, z), _q, _s.set(s * (0.8 + hash(a, b, 6) * 0.9), 1, s));
      M.setMatrixAt(n++, _m);
    }
    M.count = n;
    M.instanceMatrix.needsUpdate = true;
  }
}
