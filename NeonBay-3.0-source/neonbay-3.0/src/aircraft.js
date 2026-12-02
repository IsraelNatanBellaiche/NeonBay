// Fighter jets: procedural low-poly model, arcade flight model, cannon / missiles / bombs,
// crash + eject (with parachute), and the air-force manager (airbase, call-a-jet).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from './globals.js';
import { clamp, damp, dampAngle, lerp } from './utils.js';

export const JET = { name: 'נץ F-7', l: 14.8, w: 10.4, health: 1600, gear: 1.9, maxSpeed: 86 };
// fixed-wing family: one flight model, tuned per type
export const JTYPES = {
  fighter: { name: 'נץ F-7 · מטוס קרב', l: 14.8, w: 10.4, health: 1600, gear: 1.9, thrust: 32, drag: 0.0043, vmax: 112, stall: 14, rotate: 22, auto: 34, roll: 1.15, rollResp: 2.8, turn: 1.0, pitchRate: 1.05, armed: true, board: 7.5 },
  privatejet: { name: 'סילון מנהלים', l: 17, w: 15, health: 1500, gear: 1.7, thrust: 25, drag: 0.0034, vmax: 104, stall: 19, rotate: 28, auto: 38, roll: 0.95, rollResp: 2.1, turn: 0.8, pitchRate: 0.8, burner: false, board: 9 },
  airliner: { name: 'מטוס נוסעים 380', l: 40, w: 38, health: 4000, gear: 3.6, thrust: 20, drag: 0.0027, vmax: 94, stall: 25, rotate: 36, auto: 46, roll: 0.6, rollResp: 1.3, turn: 0.55, pitchRate: 0.5, burner: false, board: 18, cam: 2.3 },
  vtol: { name: 'ורטיגו VTOL', l: 15, w: 11.5, health: 2400, gear: 1.9, thrust: 31, drag: 0.0042, vmax: 106, stall: 16, rotate: 20, auto: 30, roll: 1.1, rollResp: 2.6, turn: 1.0, pitchRate: 1.0, armed: true, vtol: true, board: 8 },
};
const COLLIDE = (b) => b.kind === 'building' || b.kind === 'container' || b.kind === 'crane';
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4();

// ------------------------------------------------------------------ model
function colored(geo, hex) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
// polygon in the XZ plane (pts: [x, z]) extruded downward by t, top at y
function slab(pts, t, y) {
  const sh = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? sh.lineTo(x, z) : sh.moveTo(x, z)));
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false });
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}
// polygon in the ZY plane (pts: [z, y]) extruded across X by t, centred on x
function fin(pts, t, x = 0) {
  const sh = new THREE.Shape();
  pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false });
  g.rotateY(-Math.PI / 2);
  g.translate(x + t / 2, 0, 0);
  return g;
}
const along = (g) => g.rotateX(Math.PI / 2); // cylinder/cone axis Y -> Z (top -> front)

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const BODY = '#8d99a6', DARK = '#2b3036', RADOME = '#454c55', PINK = '#ff2e88', CYAN = '#25e0ff', LIGHT = '#a7b1bc';
  const parts = [];
  parts.push(colored(along(new THREE.CylinderGeometry(0.78, 0.92, 9.6, 10)).scale(1, 0.86, 1).translate(0, 0, 0.2), BODY));
  parts.push(colored(along(new THREE.ConeGeometry(0.78, 2.6, 10)).scale(1, 0.86, 1).translate(0, 0, 6.3), RADOME));
  parts.push(colored(along(new THREE.CylinderGeometry(0.92, 0.74, 1.6, 10)).scale(1, 0.86, 1).translate(0, 0, -5.4), BODY));
  parts.push(colored(along(new THREE.CylinderGeometry(0.74, 0.64, 1.0, 12)).translate(0, 0, -6.7), DARK));
  parts.push(colored(new THREE.BoxGeometry(1.2, 0.75, 3.0).translate(0, -0.78, 1.6), LIGHT));
  parts.push(colored(new THREE.BoxGeometry(1.04, 0.6, 0.06).translate(0, -0.8, 3.12), DARK)); // intake mouth
  parts.push(colored(slab([[-0.7, 2.2], [-5.2, -2.2], [-5.2, -3.4], [-0.7, -4.1], [0.7, -4.1], [5.2, -3.4], [5.2, -2.2], [0.7, 2.2]], 0.18, -0.05), BODY));
  parts.push(colored(slab([[-0.6, -4.7], [-2.9, -6.1], [-2.9, -6.9], [-0.6, -6.6], [0.6, -6.6], [2.9, -6.9], [2.9, -6.1], [0.6, -4.7]], 0.12, 0.05), BODY));
  parts.push(colored(fin([[-3.6, 0.55], [-5.9, 3.5], [-6.85, 3.5], [-6.95, 0.55]], 0.16), BODY));
  parts.push(colored(fin([[-5.55, 2.6], [-6.25, 3.3], [-6.8, 3.3], [-6.65, 2.6]], 0.18), PINK)); // neon fin stripe
  parts.push(colored(new THREE.BoxGeometry(0.1, 0.06, 7.5).translate(0, 0.62, -0.6), PINK)); // spine stripe
  for (const sx of [1, -1]) {
    parts.push(colored(new THREE.CylinderGeometry(0.62, 0.62, 0.02, 16).translate(sx * 3.4, 0.0, -2.75), CYAN));
    parts.push(colored(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 16).translate(sx * 3.4, 0.005, -2.75), PINK));
    parts.push(colored(along(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6)).translate(sx * 5.2, -0.1, -2.6), DARK)); // wingtip rail
  }
  const body = mergeGeometries(parts);
  // missile and bomb geometry
  const mis = mergeGeometries([
    colored(along(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 8)), '#e9ecef'),
    colored(along(new THREE.ConeGeometry(0.12, 0.45, 8)).translate(0, 0, 1.42), '#e63946'),
    colored(new THREE.BoxGeometry(0.5, 0.04, 0.3).translate(0, 0, -1.05), '#9aa3ad'),
    colored(new THREE.BoxGeometry(0.04, 0.5, 0.3).translate(0, 0, -1.05), '#9aa3ad'),
  ]);
  const bomb = mergeGeometries([
    colored(along(new THREE.CylinderGeometry(0.27, 0.27, 1.5, 10)), '#4b5320'),
    colored(along(new THREE.ConeGeometry(0.27, 0.55, 10)).translate(0, 0, 1.02), '#4b5320'),
    colored(along(new THREE.ConeGeometry(0.27, 0.4, 10)).rotateX(Math.PI).translate(0, 0, -0.95), '#3a4019'),
    colored(new THREE.BoxGeometry(0.7, 0.05, 0.3).translate(0, 0, -1.05), '#3a4019'),
    colored(new THREE.BoxGeometry(0.05, 0.7, 0.3).translate(0, 0, -1.05), '#3a4019'),
  ]);
  const gear = mergeGeometries([
    colored(new THREE.BoxGeometry(0.12, 1.1, 0.12).translate(0, -1.3, 4.1), '#9aa3ad'),
    colored(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 10).rotateZ(Math.PI / 2).translate(0, -1.62, 4.1), '#16181b'),
    colored(new THREE.BoxGeometry(0.12, 1.2, 0.12).translate(1.45, -1.1, -1.7), '#9aa3ad'),
    colored(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10).rotateZ(Math.PI / 2).translate(1.45, -1.56, -1.7), '#16181b'),
    colored(new THREE.BoxGeometry(0.12, 1.2, 0.12).translate(-1.45, -1.1, -1.7), '#9aa3ad'),
    colored(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10).rotateZ(Math.PI / 2).translate(-1.45, -1.56, -1.7), '#16181b'),
  ]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.28, roughness: 0.44, envMapIntensity: 1.0 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x14202c, metalness: 0.7, roughness: 0.08, envMapIntensity: 1.6, emissive: 0x0a1a2a, emissiveIntensity: 0.4 });
  const flame = new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const core = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameGeo = new THREE.ConeGeometry(0.58, 3.4, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.7);
  const coreGeo = new THREE.ConeGeometry(0.32, 1.7, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.85);
  const canopy = new THREE.SphereGeometry(1, 14, 10).scale(0.56, 0.56, 1.75);
  const lamp = new THREE.SphereGeometry(0.12, 6, 4);
  const red = new THREE.MeshBasicMaterial({ color: 0xff3030 }), green = new THREE.MeshBasicMaterial({ color: 0x30ff60 }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  if (G.env) { G.env.register(mat); G.env.register(glass); }
  SHARED = { body, mis, bomb, gear, mat, glass, flame, core, flameGeo, coreGeo, canopy, lamp, red, green, white };
  return SHARED;
}

function buildJetMesh() {
  const S = shared();
  const g = new THREE.Group();
  const body = new THREE.Mesh(S.body, S.mat); body.castShadow = true; body.receiveShadow = true; g.add(body);
  const can = new THREE.Mesh(S.canopy, S.glass); can.position.set(0, 0.56, 3.3); g.add(can);
  const missiles = [[2.35, -0.42, -1.4], [-2.35, -0.42, -1.4], [3.7, -0.4, -2.2], [-3.7, -0.4, -2.2]].map(([x, y, z]) => { const m = new THREE.Mesh(S.mis, S.mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; });
  const bombs = [[0.62, -1.38, -0.4], [-0.62, -1.38, -0.4]].map(([x, y, z]) => { const m = new THREE.Mesh(S.bomb, S.mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; });
  const gear = new THREE.Mesh(S.gear, S.mat); gear.castShadow = true; g.add(gear);
  const flame = new THREE.Mesh(S.flameGeo, S.flame); flame.position.set(0, 0, -7.15); g.add(flame);
  const core = new THREE.Mesh(S.coreGeo, S.core); core.position.set(0, 0, -7.15); g.add(core);
  const lights = [[S.red, 5.25, -0.1, -2.6], [S.green, -5.25, -0.1, -2.6], [S.white, 0, 3.55, -6.6]].map(([m, x, y, z]) => { const l = new THREE.Mesh(S.lamp, m); l.position.set(x, y, z); g.add(l); return l; });
  return { group: g, missiles, bombs, gear, flame, core, lights };
}

// ------------------------------------------------------------------ jet
export class Jet {
  constructor(x, z, yaw, opts = {}) {
    this.type = opts.type || 'fighter';
    const S = (this.spec = JTYPES[this.type]);
    this.kind = 'jet';
    this.t = { name: S.name, l: S.l, w: S.w };
    this.gearH = S.gear;
    const gh = G.city.groundHeight(x, z);
    this.pos = new THREE.Vector3(x, (opts.alt !== undefined ? opts.alt : gh + S.gear), z);
    this.vel = new THREE.Vector3();
    this.yaw = yaw; this.pitch = 0; this.roll = 0;
    this.speed = opts.speed || 0;
    this.throttle = opts.throttle || 0;
    this.grounded = opts.alt === undefined;
    this.health = S.health; this.maxHealth = S.health;
    this.hover = !!(S.vtol && opts.alt === undefined); // a parked VTOL starts in hover mode
    this.hvel = new THREE.Vector3();
    this.alive = true; this.wreck = false;
    this.driver = null;
    this.input = { thr: 0, pitch: 0, roll: 0 };
    this.cd = { cannon: 0, missile: 0, bomb: 0 };
    this.reload = { missile: [0, 0, 0, 0], bomb: [0, 0] };
    this.pylon = 0; this.bay = 0;
    this.smokeT = 0; this.trailT = 0; this.crimeT = 0;
    const m = this.type === 'fighter' ? buildJetMesh() : buildPlaneMesh(this.type);
    this.m = m; this.mesh = m.group;
    G.scene.add(this.mesh);
    this.sync(0);
  }

  forward(out) { const cp = Math.cos(this.pitch); return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp); }
  right(out) { return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); }
  agl() { return this.pos.y - G.city.groundHeight(this.pos.x, this.pos.z); }

  update(dt) {
    if (!this.alive) { this.updateWreck(dt); return; }
    const inp = this.input;
    const city = G.city;
    const hasPilot = !!this.driver;
    if (hasPilot) this.throttle = clamp(this.throttle + inp.thr * dt * 0.75, 0, 1);
    else { this.throttle = Math.max(0, this.throttle - dt * 0.15); inp.pitch = 0; inp.roll = 0; }
    for (const k in this.cd) this.cd[k] -= dt;
    const S = this.spec;
    if (S.vtol && this.hover) { this.updateHover(dt); return; }
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    let sink = 0;
    if (this.grounded) {
      // taxi / take-off roll
      const brake = hasPilot && inp.thr < -0.1 && this.throttle < 0.05 ? 16 : 0;
      this.speed += (this.throttle * 17 - 0.4 - this.speed * 0.012 - brake * Math.sign(this.speed)) * dt;
      if (this.speed < 0.05 && !this.throttle) this.speed = 0;
      this.speed = Math.max(0, this.speed);
      const steer = clamp(Math.abs(this.speed) / 6, 0.3, 1) * (1 - clamp((this.speed - 30) / 30, 0, 0.7));
      this.yaw -= inp.roll * 0.85 * steer * dt;
      this.roll = damp(this.roll, 0, 8, dt);
      // rotate: the pilot pulls up, or the jet lifts itself once it is fast enough
      if (this.speed > S.rotate && (inp.pitch > 0.15 || this.speed > S.auto)) this.pitch = Math.min(0.3, this.pitch + (0.25 + Math.max(0, inp.pitch)) * 0.6 * dt);
      else this.pitch = damp(this.pitch, 0, 6, dt);
      if (this.pitch > 0.07 && this.speed > S.rotate + 2) { this.grounded = false; if (G.audio && hasPilot) G.audio.ui('select'); }
    } else {
      // bank toward the stick, turn from the bank
      this.roll = damp(this.roll, inp.roll * S.roll, S.rollResp, dt);
      this.yaw -= Math.sin(this.roll) * S.turn * dt;
      const pIn = inp.pitch;
      // hands off near the ground: climb out on high power, glide down gently on low power (landing assist)
      const agl = this.agl();
      if (Math.abs(pIn) < 0.06) this.pitch = damp(this.pitch, hasPilot && agl < 70 ? (this.throttle > 0.45 ? 0.14 : -0.07) : 0, 0.6, dt);
      // auto-flare just before touchdown: soften the sink, keep descending
      if (hasPilot && agl < S.gear + 5 && this.pitch < -0.035 && pIn <= 0.05 && this.throttle < 0.45) this.pitch = damp(this.pitch, -0.035, 3, dt);
      this.pitch = clamp(this.pitch + pIn * S.pitchRate * dt, -1.25, 1.25);
      const thrust = this.throttle * S.thrust;
      const drag = S.drag * this.speed * this.speed;
      this.speed = clamp(this.speed + (thrust - drag - 9.8 * Math.sin(this.pitch)) * dt, 0, S.vmax);
      // stall: below flying speed the nose drops and the jet sinks
      const lift = clamp((this.speed - S.stall) / S.stall, 0, 1);
      if (lift < 1) { sink = (1 - lift) * 16; this.pitch -= (1 - lift) * 0.7 * dt; }
      // ceiling and soft border of the play area
      if (this.pos.y > 430) this.pitch = Math.min(this.pitch, damp(this.pitch, -0.2, 2, dt));
      const R = Math.hypot(this.pos.x, this.pos.z);
      if (R > 1650) {
        this.yaw = dampAngle(this.yaw, Math.atan2(-this.pos.x, -this.pos.z), 0.9, dt);
        this.roll = damp(this.roll, 0.7, 1.5, dt);
        if (hasPilot && G.hud && (!this._bw || G.time - this._bw > 6)) { this._bw = G.time; G.hud.notify('יצאת מגבולות האזור — המטוס חוזר לעיר'); }
      }
    }
    this.forward(_f);
    this.vel.copy(_f).multiplyScalar(this.speed);
    if (this.grounded) this.vel.y = 0;
    this.vel.y -= sink;
    this.pos.addScaledVector(this.vel, dt);
    // collisions with buildings, cranes, containers (swept along the path, nose included)
    const mx = this.pos.x - px, my = this.pos.y - py, mz = this.pos.z - pz;
    const ml = Math.hypot(mx, my, mz);
    if (ml > 1e-4) {
      const hit = city.grid.raycast(px, py, pz, mx / ml, my / ml, mz / ml, ml + 4.5, COLLIDE);
      if (hit) {
        if (this.speed > 12) { this.crash('building'); if (!this.alive) return; this.yaw += Math.PI * 0.6; }
        this.pos.set(px, py, pz); this.speed = Math.min(this.speed, 5); // nudged a wall (or bounced off it)
      }
    }
    // ground / water (the sea surface counts as ground for a jet)
    const gh = Math.max(city.groundHeight(this.pos.x, this.pos.z), -0.45);
    if (this.grounded) {
      if (city.isWater(this.pos.x, this.pos.z)) { this.crash('water'); return; }
      this.pos.y = damp(this.pos.y, gh + S.gear, 12, dt);
    } else if (this.pos.y < gh + S.gear) {
      const vs = this.vel.y;
      const soft = vs > -9 && Math.abs(this.roll) < 0.6 && this.pitch > -0.35 && this.pitch < 0.5 && this.speed < 72;
      if (city.isWater(this.pos.x, this.pos.z)) { this.crash('water'); if (!this.alive) return; }
      else if (soft) { this.grounded = true; this.pos.y = gh + S.gear; this.pitch = 0; this.roll = 0; if (G.effects) G.effects.dust(this.pos.x, gh, this.pos.z, 10); if (G.audio) G.audio.thud(this.pos.x, this.pos.z, 0.6); }
      else { this.crash('ground'); if (!this.alive) return; }
    }
    // low and fast: plough through traffic and people
    if (this.speed > 9 && this.pos.y - gh < 5) this.sweep();
    // damage smoke / fire
    if (this.health < this.maxHealth * 0.4 && G.effects) {
      this.smokeT -= dt;
      if (this.smokeT <= 0) { this.smokeT = 0.05; this.forward(_f); G.effects.smoke(this.pos.x - _f.x * 7, this.pos.y + 0.3, this.pos.z - _f.z * 7, this.health < this.maxHealth * 0.18 ? 0.1 : 0.5, 1.3); }
      if (this.health < this.maxHealth * 0.18 && Math.random() < dt * 25) G.effects.fire(this.pos.x - _f.x * 6.5, this.pos.y + 0.4, this.pos.z - _f.z * 6.5, 1.2);
    }
    // wingtip vapour in hard, fast turns
    if (!this.grounded && this.speed > 55 && (Math.abs(this.roll) > 0.55 || Math.abs(inp.pitch) > 0.6) && G.effects) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.03;
        this.right(_r); this.forward(_f);
        for (const s of [1, -1]) G.effects.add.add(this.pos.x + _r.x * 5.2 * s - _f.x * 2.6, this.pos.y + Math.sin(this.roll) * 5.2 * -s * 0.9, this.pos.z + _r.z * 5.2 * s - _f.z * 2.6, 0, 0, 0, 0.7, 0.25, 0.7, 1, 1, 1, 1, 1, 1, 0.35);
      }
    }
    // re-arm visuals
    this.rearm(dt);
    this.sync(dt);
  }

  rearm(dt) {
    for (let i = 0; i < this.m.missiles.length; i++) if (this.reload.missile[i] > 0) { this.reload.missile[i] -= dt; if (this.reload.missile[i] <= 0) this.m.missiles[i].visible = true; }
    for (let i = 0; i < this.m.bombs.length; i++) if (this.reload.bomb[i] > 0) { this.reload.bomb[i] -= dt; if (this.reload.bomb[i] <= 0) this.m.bombs[i].visible = true; }
  }

  // VTOL hover mode: helicopter-like control (W/S fly, A/D turn, arrows or Space/C climb)
  updateHover(dt) {
    const inp = this.input, S = this.spec, pilot = !!this.driver, city = G.city;
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    const fwd = pilot ? inp.thr : 0, up = pilot ? clamp(inp.pitch + (inp.up ? 1 : 0) - (inp.down ? 1 : 0), -1, 1) : (this.grounded ? 0 : -0.4);
    this.yawRate = damp(this.yawRate || 0, pilot && !this.grounded ? -inp.roll * 1.5 : 0, 4, dt);
    this.yaw += this.yawRate * dt;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), vmax = 38 * (pilot && inp.boost ? 1.5 : 1);
    this.hvel.x = damp(this.hvel.x, s * fwd * vmax, 1.3, dt);
    this.hvel.z = damp(this.hvel.z, c * fwd * vmax, 1.3, dt);
    let tvy = up * 15;
    if (pilot && tvy < 0 && !this.grounded) {
      // auto-flare (as for the helicopters): the sink rate eases off close to the ground or a roof
      const h = this.pos.y - S.gear - Math.max(roofOrGround(this.pos.x, this.pos.z, this.pos.y), -0.45);
      tvy = Math.max(tvy, -Math.max(1.6, h * 0.9));
    }
    this.hvel.y = damp(this.hvel.y, tvy, 2.2, dt);
    if (this.grounded) { this.hvel.x = 0; this.hvel.z = 0; if (this.hvel.y > 1) this.grounded = false; else this.hvel.y = Math.max(0, this.hvel.y); }
    this.pos.addScaledVector(this.hvel, dt);
    const ml = Math.hypot(this.pos.x - px, this.pos.z - pz);
    if (ml > 1e-4) {
      const hit = city.grid.raycast(px, this.pos.y, pz, (this.pos.x - px) / ml, 0, (this.pos.z - pz) / ml, ml + S.l / 2, COLLIDE);
      if (hit) { const sp = Math.hypot(this.hvel.x, this.hvel.z); if (sp > 16) this.damage(sp * 15, null, 'crash'); this.pos.x = px; this.pos.z = pz; this.hvel.x *= -0.3; this.hvel.z *= -0.3; }
    }
    const gh = Math.max(roofOrGround(this.pos.x, this.pos.z, py), -0.45);
    if (this.pos.y < gh + S.gear) {
      if (city.isWater(this.pos.x, this.pos.z) && gh <= -0.44) { this.crash('water'); if (!this.alive) return; }
      const imp = -this.hvel.y;
      this.pos.y = gh + S.gear;
      if (imp > 9) this.damage((imp - 9) * 110, null, 'crash');
      if (this.hvel.y <= 0) { this.grounded = true; this.hvel.y = 0; }
    }
    if (this.pos.y > 900) this.pos.y = 900;
    this.vel.copy(this.hvel);
    this.speed = Math.hypot(this.hvel.x, this.hvel.z);
    this.throttle = clamp(0.35 + Math.abs(fwd) * 0.3 + Math.max(0, up) * 0.35, 0, 1) * (pilot ? 1 : 0.3);
    const lf = this.hvel.x * s + this.hvel.z * c;
    this.pitch = damp(this.pitch, -clamp(lf / 38, -1, 1) * 0.18, 3, dt);
    this.roll = damp(this.roll, this.yawRate * 0.25, 3, dt);
    this.rearm(dt);
    this.sync(dt);
  }

  // G toggles a VTOL between hover and jet flight
  toggleHover() {
    if (!this.spec.vtol || !this.alive) return;
    if (this.hover) {
      if (this.grounded) { if (G.hud) G.hud.notify('המריאו קודם במצב ריחוף (רווח), ואז עברו למצב סילון'); return; }
      this.hover = false; this.speed = Math.max(this.speed, 40); this.pitch = 0.04; this.throttle = Math.max(this.throttle, 0.8);
      if (G.hud) G.hud.notify('מצב סילון');
    } else {
      this.hover = true; this.hvel.copy(this.vel); this.hvel.y = 0; this.grounded = false;
      if (G.hud) G.hud.notify('מצב ריחוף');
    }
    if (G.audio) G.audio.ui('select');
  }

  weaponText() {
    if (!this.spec.armed) return ['', ''];
    const nm = this.m.missiles.filter((m) => m.visible).length, nb = this.m.bombs.filter((m) => m.visible).length;
    return [`טילים ${nm}/${this.m.missiles.length}`, this.m.bombs.length ? `פצצות ${nb}/${this.m.bombs.length}` : ''];
  }

  sweep() {
    this.forward(_f);
    const ahead = 6;
    const cx = this.pos.x + _f.x * ahead * 0.5, cz = this.pos.z + _f.z * ahead * 0.5;
    const attacker = this.driver || null;
    for (const v of G.vehicles) {
      if (!v.alive) continue;
      const d = Math.hypot(v.pos.x - cx, v.pos.z - cz);
      if (d > 6.5 || Math.abs(v.pos.y - (this.pos.y - this.spec.gear)) > 4) continue;
      v.damage(this.speed * 25, attacker, 'crash');
      v.vel.x += _f.x * this.speed * 0.5; v.vel.z += _f.z * this.speed * 0.5; v.vel.y = Math.max(v.vel.y, 4); v.airborne = true; v.wake();
      this.damage(this.speed * 4, null, 'crash');
      this.speed *= 0.82;
      if (G.audio) G.audio.crash(v.pos.x, v.pos.z, 0.9);
    }
    if (G.pedSys) for (const c of G.pedSys.peds) {
      if (!c.alive || c.vehicle) continue;
      if (Math.hypot(c.pos.x - cx, c.pos.z - cz) > 5.5 || Math.abs(c.pos.y - (this.pos.y - this.spec.gear)) > 4) continue;
      c.knockdown(_f.x * 12, 6, _f.z * 12);
      c.hurt(400, attacker, 'vehicle');
    }
  }

  godProtected() { return this.driver && this.driver.isPlayer && G.powers && G.powers.god; }
  damage(amount, attacker, type) {
    if (!this.alive) return;
    if (this.godProtected()) return;
    this.health -= amount;
    if (attacker) this.lastHitBy = attacker;
    if (this.driver && G.hud && amount > 5) G.hud.damageFlash(Math.min(0.6, amount / 300));
    if (this.health <= 0) this.explode(this.lastHitBy, type);
  }

  crash(kind) {
    if (!this.alive) return;
    if (this.godProtected()) {
      // invincible: bounce off and keep flying
      if (G.effects) { G.effects.sparks(this.pos.x, this.pos.y, this.pos.z, 24); if (kind === 'water') G.effects.splash(this.pos.x, -0.45, this.pos.z, 2.5); }
      if (G.cam) G.cam.shake(0.6);
      const gh = Math.max(G.city.groundHeight(this.pos.x, this.pos.z), -0.45);
      if (kind !== 'building') { this.pos.y = gh + this.spec.gear + 3; this.pitch = Math.max(this.pitch, 0.3); this.grounded = false; if (this.hover) this.hvel.y = 4; }
      this.speed = Math.min(this.speed, 30);
      return;
    }
    if (kind === 'water' && G.effects) G.effects.splash(this.pos.x, -0.45, this.pos.z, 3);
    this.explode(this.lastHitBy || null, 'crash');
  }

  explode(attacker) {
    if (!this.alive) return;
    this.alive = false; this.wreck = true; this.wreckT = 0;
    this.health = 0;
    const P = G.player;
    if (P && P.aircraft === this) { P.exitJet(true); P.char.hurt(1000, attacker || null, 'explosion'); }
    if (G.weapons) G.weapons.explosion(this.pos.x, this.pos.y, this.pos.z, attacker && attacker.isPlayer ? attacker : null, this, 14, 420);
    if (G.effects) { G.effects.explosion(this.pos.x, this.pos.y + 1, this.pos.z, 2.2); G.effects.flashLight(this.pos.x, this.pos.y + 2, this.pos.z, 60, 0.5, 0xffa040); }
    // charred look
    this.mesh.traverse((o) => { if (o.isMesh) { o.material = WRECK_MAT(); } });
    if (this.m.flame) { this.m.flame.visible = false; this.m.core.visible = false; }
    for (const l of this.m.lights) l.visible = false;
    this.vel.y = Math.max(this.vel.y, 2);
  }

  updateWreck(dt) {
    this.wreckT += dt;
    const gh = G.city.groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y > gh + 0.8) {
      this.vel.y -= 14 * dt;
      this.vel.x *= Math.exp(-0.4 * dt); this.vel.z *= Math.exp(-0.4 * dt);
      this.pos.addScaledVector(this.vel, dt);
      this.roll += dt * 1.2;
      this.pitch = Math.max(-1.0, this.pitch - dt * 0.5);
      if (this.pos.y <= gh + 0.8) {
        this.pos.y = gh + 0.8; this.vel.set(0, 0, 0);
        if (!G.city.isWater(this.pos.x, this.pos.z) && G.weapons && !this.hitGround) G.weapons.explosion(this.pos.x, this.pos.y, this.pos.z, null, this, 9, 200);
        this.hitGround = true;
        if (G.city.isWater(this.pos.x, this.pos.z)) this.sinkT = 0;
      }
    } else if (this.sinkT !== undefined) { this.sinkT += dt; this.pos.y -= dt * 1.2; }
    if (G.effects && Math.random() < dt * 14 && (this.sinkT === undefined)) G.effects.smoke(this.pos.x, this.pos.y + 1.5, this.pos.z, 0.12, 1.6);
    if (G.effects && this.wreckT < 8 && Math.random() < dt * 12 && this.sinkT === undefined) G.effects.fire(this.pos.x, this.pos.y + 0.8, this.pos.z, 1.5);
    this.sync(dt);
  }

  sync(dt) {
    const g = this.mesh;
    g.position.copy(this.pos);
    _e.set(-this.pitch, this.yaw, this.roll, 'YXZ');
    g.quaternion.setFromEuler(_e);
    if (!this.alive) return;
    // landing gear out near the ground
    const low = this.grounded || (this.agl() < 30 && this.speed < 45);
    this.m.gear.visible = low;
    if (this.m.nacelles) for (const n of this.m.nacelles) n.rotation.x = damp(n.rotation.x, this.hover ? -Math.PI / 2 : 0, 3, dt || 0.016);
    if (this.m.spin) for (const sp of this.m.spin) sp.rotation.z += (dt || 0) * 40 * this.throttle;
    // afterburner
    const thr = this.throttle;
    const fl = this.m.flame, co = this.m.core;
    const on = thr > 0.04 && this.spec.burner !== false;
    fl.visible = on; co.visible = on;
    if (on) {
      const k = 0.35 + thr * 1.25 + Math.random() * 0.12;
      fl.scale.set(0.75 + thr * 0.35, 0.75 + thr * 0.35, k);
      co.scale.set(1, 1, 0.5 + thr * 1.1);
      this.m.flame.material.opacity = 0.35 + thr * 0.5;
    }
    // nav lights: steady red/green, strobe on the tail
    const strobe = this.m.lights[this.m.lights.length - 1];
    if (strobe) strobe.visible = Math.floor(G.realTime * 1.6) % 2 === 0 && (G.realTime * 1.6) % 1 < 0.18;
    void dt;
  }

  dispose() { G.scene.remove(this.mesh); }
}
let _wreckMat = null;
const WRECK_MAT = () => _wreckMat || (_wreckMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95, metalness: 0.1 }));

// ------------------------------------------------------------------ manager: airbase, weapons, eject
export class AirForce {
  constructor(scene) {
    this.scene = scene;
    this.jets = [];
    this.bombs = [];
    this.chute = null;
  }

  // parked jets at the beach airbase (re-created on new game / continue)
  reset() {
    for (const j of this.jets) j.dispose();
    for (const b of this.bombs) this.scene.remove(b.m);
    this.jets = []; this.bombs = [];
    this.hideChute();
    const a = G.city.places.airbase;
    if (a) for (const s of a.stands) this.jets.push(new Jet(s.x, s.z, s.yaw));
  }

  // keep the airbase stocked: replace jets that were wrecked or flown away once the player is far
  restock() {
    const a = G.city.places.airbase; if (!a) return;
    const P = G.player;
    for (const s of a.stands) {
      const occupied = this.jets.some((j) => j.alive && Math.hypot(j.pos.x - s.x, j.pos.z - s.z) < 8);
      if (occupied) continue;
      if (Math.hypot(P.pos.x - s.x, P.pos.z - s.z) < 140) continue;
      this.jets.push(new Jet(s.x, s.z, s.yaw));
    }
  }

  nearJet(pos, r = 7.5) {
    let best = null, bd = Infinity;
    for (const j of this.jets) {
      if (!j.alive || j.driver) continue;
      // a hovering saucer beams you up from underneath
      if (j.saucer && !j.grounded) {
        const d = Math.hypot(j.pos.x - pos.x, j.pos.z - pos.z), h = j.pos.y - pos.y;
        if (d < 5.5 && h > 0 && h < 60 && d < bd) { bd = d; best = j; }
        continue;
      }
      if (!j.grounded) continue;
      const d = Math.hypot(j.pos.x - pos.x, j.pos.z - pos.z);
      const lim = Math.max(r, (j.spec && j.spec.board) || 0);
      if (d < lim && d < bd && Math.abs(j.pos.y - j.gearH - pos.y) < 3) { bd = d; best = j; }
    }
    return best;
  }

  // a jet delivered straight into the sky above the player
  callJet() {
    const P = G.player;
    if (!P || P.state !== 'playing' || P.aircraft) return false;
    if (P.vehicle) P.exitVehicle(true);
    const yaw = G.cam.yaw;
    const x = P.pos.x - Math.sin(yaw) * 60, z = P.pos.z - Math.cos(yaw) * 60;
    const alt = Math.max(G.city.groundHeight(x, z), 0) + 140;
    const j = new Jet(x, z, yaw, { alt, speed: 62, throttle: 0.72 });
    j.grounded = false;
    this.jets.push(j);
    P.enterJet(j);
    return true;
  }

  update(dt) {
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      j.update(dt);
      if (!j.alive && j.wreckT > 30 && j !== (G.player && G.player.aircraft)) { j.dispose(); this.jets.splice(i, 1); }
    }
    this.updateBombs(dt);
    this.updateChute(dt);
    this.restockT = (this.restockT || 0) - dt;
    if (this.restockT <= 0) { this.restockT = 5; this.prune(); this.restock(); }
  }

  // tidy up: abandoned jets far from the player (not parked on an airbase stand) are removed
  prune() {
    const P = G.player, A = G.city.places.airbase;
    const onStand = (j) => A && A.stands.some((s) => Math.hypot(j.pos.x - s.x, j.pos.z - s.z) < 8);
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      if (j.driver || P.aircraft === j || (j.alive && !j.grounded)) continue;
      const far = Math.hypot(j.pos.x - P.pos.x, j.pos.z - P.pos.z) > (j.keep ? 700 : 300);
      if ((j.alive && far && !onStand(j)) || (!j.alive && far)) { j.dispose(); this.jets.splice(i, 1); }
    }
  }

  // ---------------------------------------------------------------- weapons
  fireCannon(j, shooter) {
    if (j.cd.cannon > 0) return;
    j.cd.cannon = 0.07;
    j.forward(_f); j.right(_r);
    const side = (j.gun = -(j.gun || 1)); // alternate the two barrels
    const ox = j.pos.x + _f.x * 6.8 + _r.x * 0.75 * side, oy = j.pos.y + _f.y * 6.8 - 0.25, oz = j.pos.z + _f.z * 6.8 + _r.z * 0.75 * side;
    const sp = 0.009;
    let dx = _f.x + (Math.random() - 0.5) * sp * 2, dy = _f.y + (Math.random() - 0.5) * sp * 2, dz = _f.z + (Math.random() - 0.5) * sp * 2;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const W = G.weapons;
    const h = W.raycast(ox, oy, oz, dx, dy, dz, 750, shooter, j);
    const t = h ? h.t : 750;
    const hx = ox + dx * t, hy = oy + dy * t, hz = oz + dz * t;
    if (G.effects) {
      G.effects.tracer(ox, oy, oz, hx, hy, hz, 0.12);
      G.effects.muzzle(ox, oy, oz, dx, dz, true);
    }
    if (G.cam) G.cam.shake(0.025);
    if (G.audio) G.audio.shot('cannon', ox, oz, true);
    if (h) this.shellHit(h, hx, hy, hz, shooter);
    j.crimeT = (j.crimeT || 0) - 0.07;
    if (j.crimeT <= 0 && G.police) { j.crimeT = 0.5; G.police.crime('gunfire', hx, hz); }
    if (G.pedSys && Math.random() < 0.2) G.pedSys.panicAt(hx, hz, 40, shooter);
  }

  // 30mm high-explosive round: small blast at the impact point
  shellHit(h, x, y, z, shooter) {
    const E = G.effects;
    if (E) {
      E.sparks(x, y, z, 8);
      E.dust(x, y, z, 5);
      E.add.add(x, y + 0.4, z, 0, 2, 0, 0.22, 1.2, 3.2, 1, 0.75, 0.35, 1, 0.35, 0.08, 1); // HE flash
      if (Math.random() < 0.5) E.smoke(x, y + 0.6, z, 0.4, 1.1);
      if (Math.random() < 0.25) E.flashLight(x, y + 1, z, 5, 0.08, 0xffa040);
    }
    if (h.type === 'heli') h.obj.hurt(55, shooter);
    if (h.type === 'vehicle') { h.obj.damage(120, shooter, 'bullet'); const v = h.obj; if (v.driver && !v.driver.isPlayer && v.driver.ai && v.driver.ai.shotAt) v.driver.ai.shotAt(shooter); }
    const R = 2.4;
    for (const c of G.weapons.allChars()) {
      if (c === shooter) continue;
      const d = Math.hypot(c.pos.x - x, c.pos.y + 0.9 - y, c.pos.z - z);
      if (d > R) continue;
      c.hurt(85 * (1 - d / R) + 20, shooter, 'bullet');
      if (!c.alive || Math.random() < 0.6) c.knockdown((c.pos.x - x) * 2, 3, (c.pos.z - z) * 2);
      if (G.effects) G.effects.blood(c.pos.x, c.pos.y + 1, c.pos.z, 4);
    }
    for (const a of this.jets) if (a.alive && a.driver !== shooter && Math.hypot(a.pos.x - x, a.pos.y - y, a.pos.z - z) < 5) a.damage(60, shooter, 'bullet');
  }

  // air-to-ground missile from the next loaded pylon; homes onto the best target ahead
  fireMissile(j, shooter) {
    if (j.cd.missile > 0) return;
    let i = -1;
    for (let k = 0; k < 4; k++) { const n = (j.pylon + k) % 4; if (j.m.missiles[n].visible) { i = n; break; } }
    if (i < 0) return;
    j.cd.missile = 0.38;
    j.pylon = (i + 1) % 4;
    j.m.missiles[i].visible = false; j.reload.missile[i] = 2.2;
    j.sync(0); j.mesh.updateMatrixWorld(true);
    const wp = j.m.missiles[i].getWorldPosition(_v);
    j.forward(_f);
    const target = this.pickTarget(j);
    const geo = shared().mis;
    const m = new THREE.Mesh(geo, shared().mat);
    m.position.copy(wp); m.lookAt(wp.x + _f.x, wp.y + _f.y, wp.z + _f.z);
    this.scene.add(m);
    G.weapons.rockets.push({ m, x: wp.x, y: wp.y - 0.3, z: wp.z, dx: _f.x, dy: _f.y, dz: _f.z, sp: Math.max(95, j.speed + 55), life: 6, owner: shooter, ignoreVeh: j, rad: 11, dmg: 430, target, turn: 3.2, big: true });
    if (G.audio) G.audio.shot('rpg', wp.x, wp.z, true);
    if (G.effects) G.effects.smoke(wp.x, wp.y, wp.z, 0.85, 1.2);
  }

  pickTarget(j) {
    j.forward(_f);
    let best = null, bs = Infinity;
    const consider = (obj, px, py, pz, pri) => {
      const dx = px - j.pos.x, dy = py - j.pos.y, dz = pz - j.pos.z, d = Math.hypot(dx, dy, dz);
      if (d < 20 || d > 650) return;
      const dot = (dx * _f.x + dy * _f.y + dz * _f.z) / d;
      if (dot < 0.9) return; // ~25 degrees around the nose
      const s = d * (2 - dot) * pri;
      if (s < bs) { bs = s; best = obj; }
    };
    const h = G.police && G.police.heli;
    if (h && h.alive) consider(h, h.pos.x, h.pos.y, h.pos.z, 0.4);
    for (const v of G.vehicles) if (v.alive && !v.wreck && v.driver !== G.player.char) consider(v, v.pos.x, v.pos.y + 1, v.pos.z, v.isPolice ? 0.6 : v.autoTarget ? 0.5 : 1);
    for (const a of this.jets) if (a !== j && a.alive) consider(a, a.pos.x, a.pos.y, a.pos.z, 0.9);
    return best;
  }

  dropBomb(j, shooter) {
    if (j.cd.bomb > 0) return;
    let i = -1;
    for (let k = 0; k < 2; k++) { const n = (j.bay + k) % 2; if (j.m.bombs[n].visible) { i = n; break; } }
    if (i < 0) return;
    j.cd.bomb = 0.32;
    j.bay = (i + 1) % 2;
    j.m.bombs[i].visible = false; j.reload.bomb[i] = 1.1;
    j.sync(0); j.mesh.updateMatrixWorld(true);
    const wp = j.m.bombs[i].getWorldPosition(_v);
    const m = new THREE.Mesh(shared().bomb, shared().mat);
    m.position.copy(wp); m.castShadow = true;
    this.scene.add(m);
    this.bombs.push({ m, x: wp.x, y: wp.y - 0.4, z: wp.z, vx: j.vel.x * 0.98, vy: Math.min(j.vel.y, 0) - 1.5, vz: j.vel.z * 0.98, owner: shooter, jet: j, life: 25 });
    if (G.audio) G.audio.door();
  }

  updateBombs(dt) {
    const W = G.weapons;
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.life -= dt;
      b.vy -= 9.8 * dt;
      const sx = b.vx * dt, sy = b.vy * dt, sz = b.vz * dt;
      const l = Math.hypot(sx, sy, sz) || 1e-6;
      const h = W.raycast(b.x, b.y, b.z, sx / l, sy / l, sz / l, l, b.owner, b.jet);
      const gh = G.city.groundHeight(b.x + sx, b.z + sz);
      if (h || b.y + sy <= Math.max(gh, -0.45) || b.life <= 0) {
        const ex = h ? h.x : b.x + sx, ey = h ? h.y : Math.max(gh, -0.45), ez = h ? h.z : b.z + sz;
        this.scene.remove(b.m);
        this.bombs.splice(i, 1);
        if (G.city.isWater(ex, ez) && !h) { if (G.effects) G.effects.splash(ex, -0.45, ez, 3.5); if (G.audio) G.audio.splash(ex, ez); W.explosion(ex, ey, ez, b.owner, null, 8, 150); continue; }
        W.explosion(ex, ey + 0.5, ez, b.owner, null, 14, 560);
        if (G.effects) { G.effects.explosion(ex, ey + 2, ez, 1.4); G.effects.dust(ex, ey, ez, 14); }
        continue;
      }
      b.x += sx; b.y += sy; b.z += sz;
      b.m.position.set(b.x, b.y, b.z);
      b.m.lookAt(b.x + b.vx, b.y + b.vy, b.z + b.vz);
    }
  }

  // where a bomb released now would land (for the HUD marker)
  bombImpact(j, out) {
    let x = j.pos.x, y = j.pos.y - 1.8, z = j.pos.z, vx = j.vel.x, vy = Math.min(j.vel.y, 0) - 1.5, vz = j.vel.z;
    for (let i = 0; i < 160; i++) {
      const dt = 0.06;
      vy -= 9.8 * dt; x += vx * dt; y += vy * dt; z += vz * dt;
      const gh = Math.max(G.city.groundHeight(x, z), -0.45);
      if (y <= gh) return out.set(x, gh, z);
    }
    return null;
  }

  // ---------------------------------------------------------------- parachute after ejecting
  showChute() {
    if (!this.chute) {
      const g = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.4).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: 0xff2e88, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x330818 }));
      dome.position.y = 3.4; g.add(dome);
      const stripe = new THREE.Mesh(new THREE.SphereGeometry(2.62, 14, 6, 0, Math.PI * 2, Math.PI / 4.2, Math.PI / 12).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: 0x25e0ff, roughness: 0.8, side: THREE.DoubleSide }));
      stripe.position.y = 3.4; g.add(stripe);
      const cordGeo = new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3].flatMap((k) => { const a = (k / 4) * Math.PI * 2 + 0.4; return [new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(Math.cos(a) * 2.1, 3.0, Math.sin(a) * 2.1)]; }));
      g.add(new THREE.LineSegments(cordGeo, new THREE.LineBasicMaterial({ color: 0xdddddd })));
      this.chute = g;
      this.scene.add(g);
    }
    this.chute.visible = true;
  }
  hideChute() { if (this.chute) this.chute.visible = false; if (G.player) G.player.char.chute = false; }
  updateChute(dt) {
    const c = G.player && G.player.char;
    if (!c || !c.chute) { if (this.chute && this.chute.visible) this.chute.visible = false; return; }
    if (c.grounded || c.inWater || !c.alive) { this.hideChute(); return; }
    this.showChute();
    this.chute.position.copy(c.pos);
    this.chute.rotation.y += dt * 0.3;
  }

  // ---------------------------------------------------------------- raycast support (enemy fire can hit jets)
  rayHit(ox, oy, oz, dx, dy, dz, best, ignore) {
    let hit = null, bt = best;
    for (const j of this.jets) {
      if (j === ignore || !j.alive) continue;
      const ex = j.pos.x - ox, ey = j.pos.y - oy, ez = j.pos.z - oz;
      const tc = ex * dx + ey * dy + ez * dz;
      if (tc < 0 || tc > bt + 8) continue;
      const d2 = ex * ex + ey * ey + ez * ez - tc * tc;
      const R = (j.spec && j.spec.hitR) || (j.t.l > 20 ? 9 : 3.6);
      if (d2 > R * R) continue;
      const t = tc - Math.sqrt(R * R - d2);
      if (t > 0 && t < bt) { bt = t; hit = j; }
    }
    return hit ? { t: bt, jet: hit } : null;
  }
}

// ================================================================== more aircraft
// business jet / airliner / VTOL meshes for the fixed-wing flight model
function planeLights(g, S, span, tailZ, tailY) {
  return [[S.red, span, 0, 0], [S.green, -span, 0, 0], [S.white, 0, tailY, tailZ]].map(([m, x, y, z]) => { const l = new THREE.Mesh(S.lamp, m); l.position.set(x, y, z); g.add(l); return l; });
}
function buildPlaneMesh(type) {
  const S = shared();
  const g = new THREE.Group();
  const parts = [];
  let gear, lights, nacelles = null, spin = null, missiles = [], bombs = [];
  if (type === 'privatejet') {
    const BODY = '#f3f4f6', STRIPE = '#c9a227', DARK = '#1d2a35';
    parts.push(colored(along(new THREE.CylinderGeometry(1.05, 1.05, 10.5, 14)).translate(0, 0, 0.6), BODY));
    parts.push(colored(along(new THREE.ConeGeometry(1.05, 3.0, 14)).translate(0, 0, 7.35), BODY));
    parts.push(colored(along(new THREE.CylinderGeometry(1.05, 0.35, 4.2, 14)).rotateX(Math.PI).translate(0, 0.15, -6.75), BODY));
    parts.push(colored(new THREE.BoxGeometry(2.14, 0.32, 8.4).translate(0, 0.35, 0.8), DARK)); // window band
    parts.push(colored(new THREE.BoxGeometry(2.16, 0.12, 12).translate(0, -0.25, 0), STRIPE));
    parts.push(colored(slab([[-0.9, 1.6], [-7.4, -2.4], [-7.4, -3.1], [-0.9, -1.6], [0.9, -1.6], [7.4, -3.1], [7.4, -2.4], [0.9, 1.6]], 0.2, -0.55), BODY));
    parts.push(colored(fin([[-6.2, 0.8], [-8.0, 4.4], [-8.9, 4.4], [-8.6, 0.8]], 0.18), BODY));
    parts.push(colored(slab([[-0.3, -7.9], [-3.2, -8.8], [-3.2, -9.3], [-0.3, -8.9], [0.3, -8.9], [3.2, -9.3], [3.2, -8.8], [0.3, -7.9]], 0.12, 4.45), BODY));
    for (const sx of [1, -1]) {
      parts.push(colored(along(new THREE.CylinderGeometry(0.55, 0.48, 2.6, 12)).translate(sx * 1.75, 0.55, -4.6), '#d9dde2'));
      parts.push(colored(new THREE.BoxGeometry(0.7, 0.2, 0.8).translate(sx * 1.2, 0.55, -4.6), BODY));
      parts.push(colored(slab([[sx * 7.2, -2.3], [sx * 7.35, -2.3], [sx * 7.35, -3.15], [sx * 7.2, -3.0]], 1.0, 0.75), STRIPE)); // winglets
    }
    const body = new THREE.Mesh(mergeGeometries(parts), S.mat); body.castShadow = true; g.add(body);
    const can = new THREE.Mesh(S.canopy, S.glass); can.scale.set(1.3, 0.7, 0.9); can.position.set(0, 0.45, 6.3); g.add(can);
    gear = new THREE.Mesh(mergeGeometries([
      colored(new THREE.BoxGeometry(0.12, 1.0, 0.12).translate(0, -1.2, 5.2), '#9aa3ad'), colored(new THREE.CylinderGeometry(0.26, 0.26, 0.2, 10).rotateZ(Math.PI / 2).translate(0, -1.5, 5.2), '#16181b'),
      colored(new THREE.BoxGeometry(0.12, 1.0, 0.12).translate(1.6, -1.1, -0.9), '#9aa3ad'), colored(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 10).rotateZ(Math.PI / 2).translate(1.6, -1.42, -0.9), '#16181b'),
      colored(new THREE.BoxGeometry(0.12, 1.0, 0.12).translate(-1.6, -1.1, -0.9), '#9aa3ad'), colored(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 10).rotateZ(Math.PI / 2).translate(-1.6, -1.42, -0.9), '#16181b'),
    ]), S.mat);
    lights = planeLights(g, S, 7.4, -9, 4.4);
  } else if (type === 'airliner') {
    const BODY = '#f5f6f8', TAIL = '#25e0ff', BELLY = '#c7ccd3', DARK = '#1d2a35';
    parts.push(colored(along(new THREE.CylinderGeometry(2.5, 2.5, 26, 18)).translate(0, 0, 1), BODY));
    parts.push(colored(along(new THREE.SphereGeometry(2.5, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)).scale(1, 1, 1.9).translate(0, 0, 14), BODY));
    parts.push(colored(along(new THREE.CylinderGeometry(2.5, 0.6, 9, 18)).rotateX(Math.PI).translate(0, 0.6, -16.5), BODY));
    parts.push(colored(new THREE.BoxGeometry(5.06, 0.35, 24).translate(0, 0.75, 1), DARK)); // windows
    parts.push(colored(new THREE.BoxGeometry(5.04, 1.2, 26).translate(0, -1.6, 1), BELLY));
    parts.push(colored(slab([[-2, 4], [-18.5, -4.6], [-18.5, -6.2], [-2, -3.0], [2, -3.0], [18.5, -6.2], [18.5, -4.6], [2, 4]], 0.45, -1.2), BODY));
    parts.push(colored(fin([[-14.5, 1.6], [-19, 10.4], [-21.6, 10.4], [-20.6, 1.6]], 0.4), TAIL));
    parts.push(colored(slab([[-0.6, -17.6], [-7.2, -20.4], [-7.2, -21.6], [-0.6, -20.4], [0.6, -20.4], [7.2, -21.6], [7.2, -20.4], [0.6, -17.6]], 0.2, 1.0), BODY));
    for (const sx of [1, -1]) {
      parts.push(colored(along(new THREE.CylinderGeometry(1.25, 1.1, 4.6, 16)).translate(sx * 6.8, -2.3, 2.4), '#d9dde2'));
      parts.push(colored(along(new THREE.CylinderGeometry(0.95, 0.95, 0.2, 16)).translate(sx * 6.8, -2.3, 4.72), '#2b3036'));
      parts.push(colored(new THREE.BoxGeometry(0.4, 1.2, 2.2).translate(sx * 6.8, -1.4, 1.8), BODY));
    }
    const body = new THREE.Mesh(mergeGeometries(parts), S.mat); body.castShadow = true; g.add(body);
    gear = new THREE.Mesh(mergeGeometries([
      colored(new THREE.BoxGeometry(0.25, 1.8, 0.25).translate(0, -3.0, 11), '#9aa3ad'), colored(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 12).rotateZ(Math.PI / 2).translate(0, -3.15, 11), '#16181b'),
      colored(new THREE.BoxGeometry(0.3, 2.0, 0.3).translate(3, -2.8, -1), '#9aa3ad'), colored(new THREE.CylinderGeometry(0.6, 0.6, 1.0, 12).rotateZ(Math.PI / 2).translate(3, -3.0, -1), '#16181b'),
      colored(new THREE.BoxGeometry(0.3, 2.0, 0.3).translate(-3, -2.8, -1), '#9aa3ad'), colored(new THREE.CylinderGeometry(0.6, 0.6, 1.0, 12).rotateZ(Math.PI / 2).translate(-3, -3.0, -1), '#16181b'),
    ]), S.mat);
    lights = planeLights(g, S, 18.6, -21.6, 10.6);
  } else { // vtol: the fighter airframe with tilting engine pods and four missiles
    const body = new THREE.Mesh(S.body, S.mat); body.castShadow = true; g.add(body);
    const can = new THREE.Mesh(S.canopy, S.glass); can.position.set(0, 0.56, 3.3); g.add(can);
    missiles = [[2.35, -0.42, -1.4], [-2.35, -0.42, -1.4], [3.7, -0.4, -2.2], [-3.7, -0.4, -2.2]].map(([x, y, z]) => { const m = new THREE.Mesh(S.mis, S.mat); m.position.set(x, y, z); g.add(m); return m; });
    nacelles = []; spin = [];
    const nac = mergeGeometries([colored(along(new THREE.CylinderGeometry(0.85, 0.85, 3.2, 14)), '#5d6670'), colored(along(new THREE.CylinderGeometry(0.88, 0.88, 0.3, 14)).translate(0, 0, 1.5), '#ff2e88')]);
    const fan = colored(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 10).rotateX(Math.PI / 2), '#2b3036');
    for (const sx of [1, -1]) {
      const n = new THREE.Group(); n.position.set(sx * 5.9, 0.1, -2.6);
      const m = new THREE.Mesh(nac, S.mat); m.castShadow = true; n.add(m);
      const f = new THREE.Mesh(fan, S.mat); f.position.z = 1.45; n.add(f); spin.push(f);
      g.add(n); nacelles.push(n);
    }
    gear = new THREE.Mesh(S.gear, S.mat);
    lights = planeLights(g, S, 5.25, -6.6, 3.55);
  }
  gear.castShadow = true; g.add(gear);
  const flame = new THREE.Mesh(S.flameGeo, S.flame); flame.position.set(0, 0, -7.15); flame.visible = false; g.add(flame);
  const core = new THREE.Mesh(S.coreGeo, S.core); core.position.set(0, 0, -7.15); core.visible = false; g.add(core);
  return { group: g, missiles, bombs, gear, flame, core, lights, nacelles, spin };
}

// heliports on rooftops: highest roof under (x, z) that is below y, else the terrain
const _rb = [];
export function roofOrGround(x, z, y) {
  let h = G.city.groundHeight(x, z);
  const boxes = G.city.grid.queryCircle(x, z, 0.5, _rb);
  for (const b of boxes) if ((b.kind === 'building' || b.kind === 'container') && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.maxY <= y + 0.8 && b.maxY > h) h = b.maxY;
  return h;
}

// rotorcraft family
// aircraft types with a class of their own (ufo.js registers the saucer here: no circular import)
export const AIR_CLASSES = {};
export const HTYPES = {
  heli: { name: 'מסוק מנהלים', l: 12.5, w: 2.6, health: 1400, gear: 1.62, vmax: 64, climb: 15, yawRate: 1.6, agility: 1.3, hitR: 3.2, board: 6.5 },
  attackheli: { name: 'אפאצ׳י AH-9', l: 15, w: 4.2, health: 2800, gear: 1.7, vmax: 72, climb: 17, yawRate: 1.8, agility: 1.6, armed: 'guns', hitR: 3.4, board: 7 },
  saucer: { name: 'צלחת מעופפת X', l: 11, w: 11, health: 5000, gear: 1.0, vmax: 125, climb: 34, yawRate: 2.4, agility: 2.2, armed: 'laser', hitR: 5.2, board: 7.5 },
  drone: { name: 'רחפן מצלמה', l: 0.9, w: 0.9, health: 140, gear: 0.18, vmax: 34, climb: 11, yawRate: 2.6, agility: 3, remote: true, hitR: 0.9, cam: 0.28, board: 2.5 },
};

function buildHeliMesh(type) {
  const S = shared();
  const g = new THREE.Group();
  const parts = [], glassParts = [];
  const rotor = new THREE.Group(), tail = new THREE.Group();
  const blade = (len, w) => colored(new THREE.BoxGeometry(w, 0.06, len).translate(0, 0, len / 2), '#22262b');
  let lights = [], pods = [];
  if (type === 'heli' || type === 'attackheli') {
    const atk = type === 'attackheli';
    const BODY = atk ? '#4b5a3a' : '#1f3b57', ACC = atk ? '#2f3a26' : '#ffd23f';
    if (atk) {
      parts.push(colored(new THREE.BoxGeometry(1.5, 1.7, 6.2).translate(0, 0, 0.5), BODY));
      parts.push(colored(along(new THREE.ConeGeometry(0.85, 2.0, 8)).scale(1, 0.9, 1).translate(0, -0.2, 4.6), BODY));
      glassParts.push(new THREE.BoxGeometry(1.2, 0.8, 1.6).translate(0, 1.05, 2.4), new THREE.BoxGeometry(1.2, 0.9, 1.6).translate(0, 1.25, 0.7));
      for (const sx of [1, -1]) {
        parts.push(colored(new THREE.BoxGeometry(2.2, 0.18, 1.2).translate(sx * 1.8, -0.1, 0), BODY));
        const pod = colored(along(new THREE.CylinderGeometry(0.32, 0.32, 1.9, 10)).translate(sx * 2.6, -0.45, 0.1), '#30343a'); parts.push(pod);
        pods.push([sx * 2.6, -0.45, 1.1]);
      }
      parts.push(colored(new THREE.BoxGeometry(0.3, 0.3, 1.2).translate(0, -1.0, 3.9), '#22262b')); // chin gun
      parts.push(colored(along(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6)).translate(0, -1.05, 4.9), '#22262b'));
    } else {
      parts.push(colored(new THREE.SphereGeometry(1.55, 16, 12).scale(1.05, 1.0, 1.7).translate(0, 0, 0.5), BODY));
      glassParts.push(new THREE.SphereGeometry(1.4, 14, 10, -Math.PI / 2 - 0.9, 1.8, 0.35, 1.2).scale(1.08, 1.0, 1.65).translate(0, 0.08, 0.75));
      parts.push(colored(new THREE.BoxGeometry(3.12, 0.12, 2.4).translate(0, -0.35, 0.4), ACC));
    }
    parts.push(colored(along(new THREE.CylinderGeometry(0.2, 0.42, 6.4, 8)).rotateX(Math.PI).translate(0, 0.35, -4.4), BODY)); // tail boom
    parts.push(colored(fin([[-7.0, 0.3], [-7.6, 2.2], [-8.1, 2.2], [-7.8, 0.3]], 0.12), BODY));
    parts.push(colored(new THREE.BoxGeometry(2.2, 0.08, 0.6).translate(0, 0.45, -6.6), BODY));
    parts.push(colored(new THREE.CylinderGeometry(0.2, 0.28, 0.7, 8).translate(0, 1.75, 0.3), '#2b2e33')); // mast
    if (!atk) for (const sx of [1, -1]) {
      parts.push(colored(along(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6)).translate(sx * 1.05, -1.55, 0.4), '#2b2e33'));
      for (const z of [-0.5, 1.4]) parts.push(colored(new THREE.BoxGeometry(0.06, 0.6, 0.06).translate(sx * 0.95, -1.25, z), '#2b2e33'));
    } else for (const sx of [1, -1]) parts.push(colored(new THREE.BoxGeometry(0.15, 0.9, 0.15).translate(sx * 0.9, -1.25, -0.6), '#22262b'), colored(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10).rotateZ(Math.PI / 2).translate(sx * 0.9, -1.55, -0.6), '#16181b'));
    const nb = atk ? 4 : 4, L = atk ? 7.2 : 6.4;
    for (let i = 0; i < nb; i++) { const b = new THREE.Mesh(blade(L, 0.32), S.mat); b.rotation.y = (i / nb) * Math.PI * 2; rotor.add(b); }
    rotor.position.set(0, 2.15, 0.3);
    for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(blade(1.1, 0.16), S.mat); b.rotation.x = i * Math.PI; tail.add(b); }
    tail.rotation.order = 'YXZ'; tail.position.set(0.22, 1.5, -7.6);
    const tb = tail.children; for (const b of tb) b.geometry.rotateY(Math.PI / 2); // blades along y-z plane
    lights = [[S.red, 1.3, 0, 0.3], [S.green, -1.3, 0, 0.3], [S.white, 0, 2.3, -8.0]].map(([m, x, y, z]) => { const l = new THREE.Mesh(S.lamp, m); l.position.set(x, y, z); g.add(l); return l; });
  } else if (type === 'saucer') {
    parts.push(colored(new THREE.SphereGeometry(5.2, 28, 10).scale(1, 0.2, 1), '#b8c2cc'));
    parts.push(colored(new THREE.CylinderGeometry(2.4, 3.2, 0.8, 24).translate(0, -1.1, 0), '#7d8794'));
    glassParts.push(new THREE.SphereGeometry(2.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.6, 0));
    const lm = new THREE.MeshBasicMaterial({ color: 0x25e0ff, toneMapped: false }), lm2 = new THREE.MeshBasicMaterial({ color: 0xff2e88, toneMapped: false });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; const l = new THREE.Mesh(S.lamp, i % 2 ? lm : lm2); l.scale.setScalar(2.2); l.position.set(Math.cos(a) * 4.9, 0, Math.sin(a) * 4.9); rotor.add(l); }
    lights = [];
  } else { // drone
    parts.push(colored(new THREE.BoxGeometry(0.34, 0.14, 0.46), '#26282c'));
    parts.push(colored(new THREE.BoxGeometry(1.1, 0.05, 0.07).rotateY(Math.PI / 4), '#3a3d42'), colored(new THREE.BoxGeometry(1.1, 0.05, 0.07).rotateY(-Math.PI / 4), '#3a3d42'));
    parts.push(colored(new THREE.SphereGeometry(0.08, 8, 6).translate(0, -0.1, 0.22), '#111'));
    for (const [x, z] of [[0.39, 0.39], [-0.39, 0.39], [0.39, -0.39], [-0.39, -0.39]]) {
      parts.push(colored(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8).translate(x, 0.06, z), '#3a3d42'));
      const p = new THREE.Mesh(colored(new THREE.CylinderGeometry(0.22, 0.22, 0.01, 12), '#9aa3ad'), S.mat); p.position.set(x, 0.11, z); rotor.add(p);
    }
    parts.push(colored(new THREE.BoxGeometry(0.06, 0.18, 0.06).translate(0.15, -0.14, 0), '#26282c'), colored(new THREE.BoxGeometry(0.06, 0.18, 0.06).translate(-0.15, -0.14, 0), '#26282c'));
    lights = [[S.red, 0.39, 0.03, -0.39], [S.green, -0.39, 0.03, -0.39], [S.white, 0, 0.1, -0.2]].map(([m, x, y, z]) => { const l = new THREE.Mesh(S.lamp, m); l.scale.setScalar(0.4); l.position.set(x, y, z); g.add(l); return l; });
  }
  const body = new THREE.Mesh(mergeGeometries(parts), S.mat); body.castShadow = true; g.add(body);
  for (const gp of glassParts) { const m = new THREE.Mesh(gp, S.glass); g.add(m); }
  g.add(rotor); if (tail.children.length) g.add(tail);
  return { group: g, rotor, tail, lights, pods, missiles: [], bombs: [] };
}

export class Heli {
  constructor(type, x, z, yaw, opts = {}) {
    this.type = type;
    const S = (this.spec = HTYPES[type]);
    this.kind = 'heli';
    this.t = { name: S.name, l: S.l, w: S.w };
    this.gearH = S.gear;
    const gh = Math.max(roofOrGround(x, z, opts.alt !== undefined ? opts.alt : 1e4), -0.45);
    this.pos = new THREE.Vector3(x, opts.alt !== undefined ? opts.alt : gh + S.gear, z);
    this.vel = new THREE.Vector3();
    this.yaw = yaw; this.pitch = 0; this.roll = 0; this.yawRate = 0;
    this.speed = 0; this.throttle = 0;
    this.grounded = opts.alt === undefined;
    this.rotor = this.grounded ? 0 : 1;
    this.health = S.health; this.maxHealth = S.health;
    this.alive = true; this.wreck = false;
    this.driver = null;
    this.input = { thr: 0, pitch: 0, roll: 0, side: 0, up: false, down: false, boost: false };
    this.cd = { gun: 0, rocket: 0 };
    this.rockets = 8; this.rocketT = 0; this.pod = 0;
    this.m = this.buildMesh ? this.buildMesh() : buildHeliMesh(type);
    this.mesh = this.m.group;
    G.scene.add(this.mesh);
    this.sync(0);
  }
  forward(out) { const cp = Math.cos(this.pitch * 0.5); return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch * 0.5), Math.cos(this.yaw) * cp); }
  right(out) { return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); }
  agl() { return this.pos.y - Math.max(G.city.groundHeight(this.pos.x, this.pos.z), -0.45); }
  godProtected() { return this.driver && this.driver.isPlayer && G.powers && G.powers.god; }

  update(dt) {
    if (!this.alive) { this.updateWreck(dt); return; }
    const S = this.spec, inp = this.input, pilot = !!this.driver, city = G.city;
    for (const k in this.cd) this.cd[k] -= dt;
    this.rotor = damp(this.rotor, pilot ? 1 : this.grounded ? 0 : 0.8, pilot ? 1.2 : 0.4, dt);
    const ready = this.rotor > 0.55;
    const boost = pilot && inp.boost ? 1.5 : 1;
    const fwd = pilot ? inp.thr : 0, side = pilot ? inp.side : 0;
    let up = pilot ? clamp(inp.pitch + (inp.up ? 1 : 0) - (inp.down ? 1 : 0), -1, 1) : 0;
    this.yawRate = damp(this.yawRate, pilot && !this.grounded ? -inp.roll * S.yawRate : 0, 4, dt);
    this.yaw += this.yawRate * dt;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let tvx = (s * fwd - c * side * 0.6) * S.vmax * boost, tvz = (c * fwd + s * side * 0.6) * S.vmax * boost;
    let tvy = up * S.climb * (up > 0 ? boost : 1);
    if (!ready) { tvx = 0; tvz = 0; tvy = this.grounded ? 0 : -7; }
    else if (!pilot && !this.grounded) tvy = this.hold ? 0 : -4; // autorotation (a saucer can hold its hover)
    else if (tvy < 0 && !this.grounded) {
      // auto-flare: easing down near the ground (or a roof) the sink rate eases off for a soft touchdown,
      // so holding "down" lands the craft instead of slamming it in at full descent speed
      const h = this.pos.y - S.gear - Math.max(roofOrGround(this.pos.x, this.pos.z, this.pos.y), -0.45);
      tvy = Math.max(tvy, -Math.max(1.6, h * 0.9));
    }
    const ag = S.agility;
    this.vel.x = damp(this.vel.x, tvx, ag * 0.75, dt);
    this.vel.z = damp(this.vel.z, tvz, ag * 0.75, dt);
    this.vel.y = damp(this.vel.y, tvy, ag * 1.6, dt);
    if (this.grounded) {
      if (tvy > 0.5 && ready) { this.grounded = false; if (G.effects) G.effects.dust(this.pos.x, this.pos.y - S.gear, this.pos.z, 14); }
      else { this.vel.set(0, 0, 0); }
    }
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    this.pos.addScaledVector(this.vel, dt);
    // walls: horizontal sweep at the new height
    const ml = Math.hypot(this.pos.x - px, this.pos.z - pz);
    if (ml > 1e-4) {
      const hit = city.grid.raycast(px, this.pos.y - S.gear * 0.5, pz, (this.pos.x - px) / ml, 0, (this.pos.z - pz) / ml, ml + S.l * 0.42, COLLIDE);
      if (hit) {
        const sp = Math.hypot(this.vel.x, this.vel.z);
        if (sp > 14) { this.damage(sp * 22, null, 'crash'); if (G.effects) G.effects.sparks(this.pos.x, this.pos.y, this.pos.z, 20); if (G.audio) G.audio.crash(this.pos.x, this.pos.z, 0.8); if (!this.alive) return; }
        this.pos.x = px; this.pos.z = pz; this.vel.x *= -0.35; this.vel.z *= -0.35;
      }
    }
    // ground, rooftops, water
    const gh = Math.max(roofOrGround(this.pos.x, this.pos.z, py), -0.45);
    if (this.pos.y < gh + S.gear) {
      const water = gh <= -0.44 && city.isWater(this.pos.x, this.pos.z);
      const imp = -this.vel.y;
      if (water && S.type !== 'saucer' && this.type !== 'saucer') {
        if (this.godProtected()) { this.pos.y = gh + S.gear + 0.6; this.vel.y = 4; if (G.effects) G.effects.splash(this.pos.x, -0.45, this.pos.z, 2); }
        else { if (G.effects) G.effects.splash(this.pos.x, -0.45, this.pos.z, 3); this.explode(null); return; }
      } else {
        this.pos.y = gh + S.gear;
        if (imp > 9) this.damage((imp - 9) * 120, null, 'crash');
        if (!this.alive) return;
        if (this.vel.y <= 0.1) { this.vel.y = 0; this.grounded = true; this.vel.x *= 0.3; this.vel.z *= 0.3; }
      }
    }
    if (this.pos.y > 900) { this.pos.y = 900; this.vel.y = Math.min(this.vel.y, 0); }
    const R = Math.hypot(this.pos.x, this.pos.z);
    if (R > 1650) { this.vel.x -= (this.pos.x / R) * 30 * dt; this.vel.z -= (this.pos.z / R) * 30 * dt; }
    // downwash on the water / dust on the ground
    if (G.effects && ready && !this.grounded && this.agl() < 18 && this.spec.l > 2 && Math.random() < dt * 20) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 4, gx = this.pos.x + Math.cos(a) * r, gz = this.pos.z + Math.sin(a) * r;
      const wy = Math.max(G.city.groundHeight(gx, gz), -0.45);
      const wet = wy <= -0.44;
      G.effects.norm.add(gx, wy + 0.2, gz, Math.cos(a) * 6, 0.6, Math.sin(a) * 6, 0.8, 0.5, 2.4, wet ? 0.85 : 0.6, wet ? 0.92 : 0.56, wet ? 1 : 0.5, wet ? 0.85 : 0.6, wet ? 0.92 : 0.56, wet ? 1 : 0.5, 0.4, 0, 1.5);
    }
    // visuals: lean into the motion
    const lf = this.vel.x * s + this.vel.z * c, ls = -this.vel.x * c + this.vel.z * s;
    this.pitch = damp(this.pitch, -clamp(lf / S.vmax, -1, 1) * 0.3, 3, dt);
    this.roll = damp(this.roll, clamp(ls / S.vmax, -1, 1) * 0.35 + this.yawRate * 0.12, 3, dt);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.throttle = clamp(0.3 + Math.max(0, up) * 0.5 + Math.abs(fwd) * 0.25, 0, 1) * this.rotor;
    // rockets reload one by one
    if (this.rockets < 8) { this.rocketT += dt; if (this.rocketT > 1.5) { this.rocketT = 0; this.rockets++; } }
    if (this.health < this.maxHealth * 0.35 && G.effects && Math.random() < dt * 14) G.effects.smoke(this.pos.x, this.pos.y + 0.8, this.pos.z, 0.2, 1.1);
    this.sync(dt);
  }

  damage(amount, attacker, type) {
    if (!this.alive || this.godProtected()) return;
    this.health -= amount;
    if (attacker) this.lastHitBy = attacker;
    if (this.driver && G.hud && amount > 5) G.hud.damageFlash(Math.min(0.6, amount / 300));
    if (this.health <= 0) this.explode(this.lastHitBy, type);
  }
  crash() { this.damage(1e6, null, 'crash'); }
  explode(attacker) {
    if (!this.alive) return;
    this.alive = false; this.wreck = true; this.wreckT = 0; this.health = 0;
    const P = G.player;
    if (P && P.aircraft === this) { const remote = this.spec.remote; P.exitJet(true); if (!remote) P.char.hurt(1000, attacker || null, 'explosion'); }
    if (G.weapons) G.weapons.explosion(this.pos.x, this.pos.y, this.pos.z, attacker && attacker.isPlayer ? attacker : null, this, this.spec.remote ? 3 : 10, this.spec.remote ? 60 : 300);
    this.mesh.traverse((o) => { if (o.isMesh) o.material = WRECK_MAT(); });
    for (const l of this.m.lights) l.visible = false;
  }
  updateWreck(dt) {
    this.wreckT += dt;
    const gh = Math.max(G.city.groundHeight(this.pos.x, this.pos.z), -4);
    if (this.pos.y > gh + 0.6) { this.vel.y -= 14 * dt; this.pos.addScaledVector(this.vel, dt); this.yaw += dt * 3; }
    else { this.vel.set(0, 0, 0); if (G.city.isWater(this.pos.x, this.pos.z)) this.pos.y -= dt; }
    if (G.effects && this.wreckT < 10 && Math.random() < dt * 10) G.effects.smoke(this.pos.x, this.pos.y + 1, this.pos.z, 0.12, 1.4);
    this.sync(dt);
  }
  weaponText() {
    if (this.spec.armed === 'guns') return ['מיניגאן ∞', `רקטות ${this.rockets}/8`];
    if (this.spec.armed === 'laser') return ['לייזר ∞', `טילי פלזמה ${this.rockets}/8`];
    return ['', ''];
  }
  // guns / laser / rockets toward the point under the screen centre
  fire(kind, shooter) {
    const S = this.spec;
    if (!S.armed || !this.alive) return;
    const aim = _v; if (G.powers) G.powers.aimPoint(aim); else this.forward(_f) && aim.copy(this.pos).addScaledVector(_f, 200);
    if (kind === 'gun' && this.cd.gun <= 0) {
      const laser = S.armed === 'laser';
      this.cd.gun = laser ? 0.12 : 0.055;
      this.forward(_f);
      const ox = this.pos.x + _f.x * (laser ? 3 : 4.6), oy = this.pos.y - (laser ? 1.2 : 1.05), oz = this.pos.z + _f.z * (laser ? 3 : 4.6);
      let dx = aim.x - ox, dy = aim.y - oy, dz = aim.z - oz; const l = Math.hypot(dx, dy, dz) || 1;
      const sp = laser ? 0 : 0.012;
      dx = dx / l + (Math.random() - 0.5) * sp; dy = dy / l + (Math.random() - 0.5) * sp; dz = dz / l + (Math.random() - 0.5) * sp;
      const h = G.weapons.raycast(ox, oy, oz, dx, dy, dz, 700, shooter, this);
      const t = h ? h.t : 700, hx = ox + dx * t, hy = oy + dy * t, hz = oz + dz * t;
      if (G.effects) { G.effects.tracer(ox, oy, oz, hx, hy, hz, laser ? 0.16 : 0.08); if (!laser) G.effects.muzzle(ox, oy, oz, dx, dz, true); else G.effects.add.add(hx, hy, hz, 0, 1, 0, 0.25, 1.4, 0.4, 0.2, 1, 0.9, 1, 0.2, 0.6, 1); }
      if (G.audio) G.audio.shot(laser ? 'smg' : 'cannon', ox, oz, true);
      if (h) {
        if (laser) G.weapons.explosion(hx, hy + 0.3, hz, shooter, this, 3.5, 120);
        else if (G.air) G.air.shellHit(h, hx, hy, hz, shooter);
      }
      this.crimeT = (this.crimeT || 0) - this.cd.gun;
      if (this.crimeT <= 0 && G.police) { this.crimeT = 0.5; G.police.crime('gunfire', hx, hz); }
    }
    if (kind === 'rocket' && this.cd.rocket <= 0 && this.rockets > 0) {
      this.cd.rocket = 0.3; this.rockets--;
      const pods = this.m.pods.length ? this.m.pods : [[0, -1.2, 2]];
      const pd = pods[this.pod++ % pods.length];
      this.mesh.updateMatrixWorld(true);
      const wp = _w.set(pd[0], pd[1], pd[2]).applyMatrix4(this.mesh.matrixWorld);
      let dx = aim.x - wp.x, dy = aim.y - wp.y, dz = aim.z - wp.z; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      G.weapons.launchRocket(wp.x + dx, wp.y + dy, wp.z + dz, dx, dy, dz, shooter);
      const r = G.weapons.rockets[G.weapons.rockets.length - 1];
      if (r) { r.sp = 110; r.life = 4; r.ignoreVeh = this; r.rad = 8; r.dmg = 300; r.big = true; }
      if (G.audio) G.audio.shot('rpg', wp.x, wp.z, true);
    }
  }
  sync(dt) {
    const g = this.mesh;
    g.position.copy(this.pos);
    _e.set(-this.pitch, this.yaw, this.roll, 'YXZ');
    g.quaternion.setFromEuler(_e);
    if (this.m.rotor) this.m.rotor.rotation.y += (dt || 0) * this.rotor * (this.type === 'saucer' ? 3 : 32);
    if (this.m.tail) this.m.tail.rotation.x += (dt || 0) * this.rotor * 48;
    const strobe = this.m.lights[2];
    if (strobe) strobe.visible = this.alive && (G.realTime * 1.4) % 1 < 0.15;
  }
  dispose() { G.scene.remove(this.mesh); }
}

// ------------------------------------------------------------------ air force: spawning any aircraft
AirForce.prototype.make = function (type, x, z, yaw, opts = {}) {
  const C = AIR_CLASSES[type];
  const a = C ? new C(type, x, z, yaw, opts) : HTYPES[type] ? new Heli(type, x, z, yaw, opts) : new Jet(x, z, yaw, { ...opts, type });
  this.jets.push(a);
  return a;
};
// deliver an aircraft from the phone: on the runway when near the airbase, on open ground for rotorcraft, otherwise in the air
AirForce.prototype.spawnFor = function (type) {
  const P = G.player;
  if (!P || P.state !== 'playing') return { ok: false, msg: 'לא זמין כרגע' };
  if (AIR_CLASSES[type] && AIR_CLASSES[type].summon) return AIR_CLASSES[type].summon(this, type);
  if (P.aircraft) P.exitJet(true);
  if (P.vehicle) P.exitVehicle(true);
  const rot = !!HTYPES[type], S = HTYPES[type] || JTYPES[type];
  const yaw = G.cam.yaw, px = P.pos.x, pz = P.pos.z;
  let a;
  if (S.remote) {
    a = this.make(type, px + Math.sin(yaw) * 2.5, pz + Math.cos(yaw) * 2.5, yaw, { alt: P.pos.y + 1.6 });
    a.rotor = 1; a.grounded = false;
  } else if (!rot) {
    const A = G.city.places.airbase;
    const nearRunway = A && Math.hypot(px - A.x, pz - A.z) < 320 && !P.char.inWater;
    if (nearRunway) a = this.make(type, AIRBASE_START.x, AIRBASE_START.z, Math.PI, {});
    else {
      const x = px - Math.sin(yaw) * 40, z = pz - Math.cos(yaw) * 40;
      a = this.make(type, x, z, yaw, { alt: Math.max(G.city.groundHeight(x, z), 0) + 160, speed: S.stall * 2.7, throttle: 0.75 });
      a.grounded = false; a.hover = false;
    }
  } else {
    // open ground ahead (no roof, no traffic), else a hover in the air
    let spot = null;
    if (!P.char.inWater) for (const d of [12, 18, 26]) {
      const x = px + Math.sin(yaw) * d, z = pz + Math.cos(yaw) * d;
      if (G.city.isWater(x, z)) continue;
      if (G.city.grid.queryCircle(x, z, S.l * 0.55, []).some((b) => b.maxY > G.city.groundHeight(x, z) + 0.5 && b.kind !== 'hedge')) continue;
      spot = { x, z }; break;
    }
    if (spot) a = this.make(type, spot.x, spot.z, yaw, {});
    else { a = this.make(type, px, pz, yaw, { alt: Math.max(G.city.groundHeight(px, pz), -0.45) + 30 }); a.rotor = 1; a.grounded = false; }
  }
  P.enterJet(a);
  G.cam.jet = null;
  return { ok: true, v: a };
};
// parked aircraft for the mansion helipad / the base
AirForce.prototype.spawnParked = function (type, x, z, yaw) { const a = this.make(type, x, z, yaw, {}); a.keep = true; return a; };
const AIRBASE_START = { x: -437, z: 420 };

// a stand-alone copy of an aircraft model (for menu thumbnails)
export function previewMesh(type) {
  if (type === 'fighter') return buildJetMesh().group;
  if (JTYPES[type]) return buildPlaneMesh(type).group;
  return buildHeliMesh(type).group;
}
