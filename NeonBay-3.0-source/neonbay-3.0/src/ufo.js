// NEON BAY 3.0 — the flying saucer, rebuilt on the rotorcraft flight model (aircraft.js Heli):
//  * model: chrome lathe hull with a panel band and a glowing seam, a glass canopy with the pilot really inside
//    (seat, glowing console), 24 chase lights on the rim, a pulsing energy core and three thrusters underneath,
//    retractable landing legs, an energy field that lights up with the boost
//  * boarding and leaving by tractor beam: the hero floats up into the cockpit, and down to the ground (or into the
//    water) below; very high up he bails out with the parachute instead
//  * effects: start-up sequence of the rim lights, hover bob and wobble, thruster glow with thrust, take-off and
//    landing bursts, a soft shadow on the ground at any height, dust or spray under it, sounds (hum, whine, beam)
//  * the tractor beam (G / the ✦ button) lifts a car or a person under the saucer and drops it again
// Controls (same as the helicopters): W/S forward / back, A/D turn on the spot, Q/E sideways, Space / C up / down,
// Shift boost, mouse buttons laser / plasma rockets, F leave. No input = it holds its height (hover).
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { clamp, damp, lerp } from './utils.js';
import { Heli, HTYPES, AIR_CLASSES, roofOrGround } from './aircraft.js';

const R = 5.6; // hull radius
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color(), _o = new THREE.Object3D(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

// ---------------------------------------------------------------- shared look
let MAT = null;
function mats() {
  if (MAT) return MAT;
  const add = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  MAT = {
    hull: new THREE.MeshStandardMaterial({ color: 0xdde2e8, metalness: 0.72, roughness: 0.3, envMapIntensity: 1.0 }),
    band: new THREE.MeshStandardMaterial({ color: 0x4a525c, metalness: 0.85, roughness: 0.35, envMapIntensity: 1.0 }),
    under: new THREE.MeshStandardMaterial({ color: 0x8a939e, metalness: 0.45, roughness: 0.45 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1f25, metalness: 0.6, roughness: 0.55 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xa9ecff, metalness: 0.15, roughness: 0.04, transparent: true, opacity: 0.24, envMapIntensity: 1.8, depthWrite: false, side: THREE.DoubleSide }),
    seat: new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.75 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x25e0ff, toneMapped: false }),
    screen2: new THREE.MeshBasicMaterial({ color: 0xff2e88, toneMapped: false }),
    seam: add(0x25e0ff, 0.9),
    core: add(0x6ff6ff, 0.9),
    thrust: add(0x7fd8ff, 0.8),
    field: add(0x25e0ff, 0),
    rim: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false, map: blobTexture() }),
  };
  return MAT;
}
// the live environment map (sky, city lights) is what makes chrome look like chrome (registered once it exists)
function ensureEnv() {
  if (!MAT || MAT.env || !G.env) return;
  MAT.env = true;
  for (const m of [MAT.hull, MAT.band, MAT.under, MAT.glass]) G.env.register(m);
}
function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(0.55, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// the tractor beam: an open cone with bands running down it, brighter at the edges
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(0x7ff6ff) } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ vY = position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uTime; uniform float uAlpha; uniform vec3 uColor; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ float edge = 1.0 - abs(dot(vN, vV)); float bands = 0.55 + 0.45 * sin(vY * 2.2 + uTime * 9.0);
        float fade = smoothstep(-1.0, -0.82, vY) * 0.85 + 0.15; float a = uAlpha * (0.16 + edge * 0.5) * bands * fade;
        gl_FragColor = vec4(uColor * (0.7 + edge), a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}

function buildSaucer() {
  const M0 = mats(), g = new THREE.Group(); g.name = 'saucer';
  // animated materials are per saucer (a parked one and a flown one glow differently)
  const M = { ...M0, core: M0.core.clone(), thrust: M0.thrust.clone(), field: M0.field.clone(), shadow: M0.shadow.clone(), screen: M0.screen.clone() };
  const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = cast; return m; };
  // hull: one lathe profile, top surface then the underside (r, y)
  const top = [[0.01, 0.62], [1.2, 0.62], [2.25, 0.6], [3.3, 0.47], [4.3, 0.27], [5.05, 0.1], [5.5, 0.02], [5.62, -0.04]];
  const bot = [[5.62, -0.04], [5.55, -0.14], [5.1, -0.27], [4.2, -0.46], [3.2, -0.62], [2.3, -0.75], [1.6, -0.82], [0.01, -0.84]];
  const lathe = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 48);
  g.add(mesh(lathe(top.slice().reverse()), M.hull));
  g.add(mesh(lathe(bot.slice().reverse()), M.under));
  // panel band with a glowing seam
  g.add(mesh(new THREE.TorusGeometry(4.75, 0.12, 8, 64).rotateX(Math.PI / 2).translate(0, 0.21, 0), M.band));
  g.add(mesh(new THREE.TorusGeometry(4.75, 0.035, 6, 64).rotateX(Math.PI / 2).translate(0, 0.33, 0), M.seam, false));
  g.add(mesh(new THREE.TorusGeometry(2.95, 0.09, 8, 48).rotateX(Math.PI / 2).translate(0, 0.52, 0), M.band));
  // rim chase lights (instanced: colours change every frame)
  const rim = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 10, 8), M.rim, 24);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; _o.position.set(Math.cos(a) * 5.6, -0.02, Math.sin(a) * 5.6); _o.updateMatrix(); rim.setMatrixAt(i, _o.matrix); rim.setColorAt(i, _c.set(0x101418)); }
  rim.instanceMatrix.needsUpdate = true; g.add(rim);
  // canopy, cockpit floor, seat and console
  g.add(mesh(new THREE.TorusGeometry(2.22, 0.08, 8, 48).rotateX(Math.PI / 2).translate(0, 0.6, 0), M.hull));
  g.add(mesh(new THREE.CircleGeometry(2.2, 40).rotateX(-Math.PI / 2).translate(0, 0.63, 0), M.dark, false));
  const seat = new THREE.Group();
  seat.add(mesh(new THREE.BoxGeometry(0.72, 0.16, 0.62).translate(0, 1.04, -0.32), M.seat));
  seat.add(mesh(new THREE.BoxGeometry(0.72, 0.86, 0.14).translate(0, 1.42, -0.66).rotateX(-0.12), M.seat));
  seat.add(mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.4, 10).translate(0, 0.83, -0.32), M.dark));
  seat.add(mesh(new THREE.BoxGeometry(1.7, 0.42, 0.36).translate(0, 0.86, 1.25), M.dark));
  const scr = mesh(new THREE.PlaneGeometry(1.4, 0.26).rotateX(-0.9).translate(0, 1.1, 1.12), M.screen, false); seat.add(scr);
  for (const sx of [-1, 1]) seat.add(mesh(new THREE.PlaneGeometry(0.22, 0.14).rotateX(-0.9).translate(sx * 0.55, 1.12, 1.05), M.screen2, false));
  g.add(seat);
  const dome = mesh(new THREE.SphereGeometry(2.2, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.6, 0), M.glass, false);
  dome.renderOrder = 2; g.add(dome);
  // energy core and thrusters underneath
  const core = mesh(new THREE.CircleGeometry(1.45, 40).rotateX(Math.PI / 2).translate(0, -0.86, 0), M.core, false); g.add(core);
  g.add(mesh(new THREE.TorusGeometry(1.75, 0.12, 8, 40).rotateX(Math.PI / 2).translate(0, -0.84, 0), M.seam, false));
  const thrusters = [];
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i / 3) * Math.PI * 2, x = Math.cos(a) * 3.25, z = Math.sin(a) * 3.25;
    g.add(mesh(new THREE.CylinderGeometry(0.5, 0.42, 0.34, 18).translate(x, -0.68, z), M.dark));
    const t = mesh(new THREE.CircleGeometry(0.4, 20).rotateX(Math.PI / 2).translate(x, -0.86, z), M.thrust, false); g.add(t); thrusters.push(t);
  }
  // landing legs (fold into the hull in flight)
  const legs = [];
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i / 3) * Math.PI * 2;
    const leg = new THREE.Group(); leg.position.set(Math.cos(a) * 3.0, -0.6, Math.sin(a) * 3.0);
    leg.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 1, 8).translate(0, -0.5, 0), M.band));
    leg.add(mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.09, 14).translate(0, -1.0, 0), M.dark));
    g.add(leg); legs.push(leg);
  }
  // energy field (boost), tractor beam, shadow on the ground (separate objects: the beam and the shadow do not tilt)
  const field = mesh(new THREE.SphereGeometry(R * 1.06, 32, 12).scale(1, 0.32, 1), M.field, false); field.visible = false; g.add(field);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(3.1, 1, 36, 1, true).translate(0, -0.5, 0), beamMaterial());
  beam.frustumCulled = false; beam.visible = false; beam.renderOrder = 3;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), M.shadow); shadow.renderOrder = 1;
  // (no point light: adding one would recompile every shader in the scene)
  return { group: g, rotor: new THREE.Group(), tail: null, lights: [], pods: [[0, -1.2, 2.4], [0, -1.2, -2.4]], missiles: [], bombs: [], rim, core, thrusters, legs, field, beam, shadow, dome, screen: scr, own: [M.core, M.thrust, M.field, M.shadow, M.screen] };
}

// ---------------------------------------------------------------- the saucer
export class Saucer extends Heli {
  // (called from the Heli constructor instead of the generic rotorcraft model)
  buildMesh() { return buildSaucer(); }
  constructor(type, x, z, yaw, opts = {}) {
    super(type, x, z, yaw, opts);
    this.saucer = true;
    this.tp = { seat: { y: 1.62, z: -0.3 } };    // the pilot is visible in the cockpit
    G.scene.add(this.m.beam); G.scene.add(this.m.shadow);
    this.power = this.grounded ? 0 : 1;           // start-up sequence of the lights and the core
    this.legsOut = this.grounded ? 1 : 0;
    this.beamA = 0; this.bob = 0; this.clock = Math.random() * 10; // (this.t is the type info: name, size)
    this.seq = null;                              // boarding: the hero floating up into the cockpit
    this.carry = null;                            // tractor beam load
    this.tractor = false;
    this.wasGrounded = this.grounded;
    this.sync(0);
  }
  agl() { return this.pos.y - Math.max(roofOrGround(this.pos.x, this.pos.z, this.pos.y), WORLD.WATER_Y); }
  seatWorld(out) { this.mesh.updateMatrixWorld(true); return out.set(0, this.tp.seat.y - 0.92, this.tp.seat.z).applyMatrix4(this.mesh.matrixWorld); }

  // the hero floats up the beam into the seat (controls are locked meanwhile)
  board(c, instant = false) {
    if (instant || !c.body3) { this.seq = null; return; }
    const top = this.seatWorld(_v);
    const from = c.pos.clone();
    const dur = clamp(0.7 + (top.y - from.y) * 0.06, 0.9, 2.4);
    this.seq = { ch: c, t: 0, dur: Number.isFinite(dur) ? dur : 1.2, from, yaw0: c.yaw };
    if (G.audio && G.audio.beamSound) G.audio.beamSound(true);
  }
  // where the beam puts somebody down: the ground (or the water surface) right below
  dropPoint(out) {
    const gx = this.pos.x, gz = this.pos.z;
    const gy = roofOrGround(gx, gz, this.pos.y - 1);
    const water = gy <= WORLD.WATER_Y + 0.05 && G.city.isWater(gx, gz);
    return out.set(gx, water ? WORLD.WATER_Y - 1.05 : gy, gz);
  }

  update(dt) {
    this.clock += dt;
    const pilot = !!this.driver;
    // boarding: hold still (hovering or on the ground) while the beam carries the pilot up
    if (this.seq) {
      const I = this.input; I.thr = 0; I.side = 0; I.roll = 0; I.pitch = 0; I.up = false; I.down = false; I.boost = false;
      this.seq.t += dt;
      if (this.seq.from.distanceToSquared(this.pos) > 3600) this.seq.t = this.seq.dur; // teleported meanwhile
      if (this.seq.t >= this.seq.dur || !pilot) { this.seq = null; if (G.audio && G.audio.beamSound) G.audio.beamSound(false); }
    }
    // left alone in the air: it hovers while the hero is below it (or still in the beam), then settles down slowly
    if (!pilot && !this.grounded) {
      const c = G.player && G.player.char;
      const below = c && Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z) < R + 2 && c.pos.y < this.pos.y;
      this.hold = !!(below || (c && c.levitate && c.levitate.src === this));
    } else this.hold = false;
    const wasG = this.grounded;
    super.update(dt);
    if (!this.alive) { this.m.beam.visible = false; this.m.shadow.visible = false; return; }
    // take-off and touch-down bursts
    if (wasG && !this.grounded) this.burst(false);
    if (!wasG && this.grounded) this.burst(true);
    this.updateTractor(dt);
    this.visuals(dt, pilot);
  }
  burst(landing) {
    const E = G.effects, gy = this.pos.y - this.spec.gear;
    if (E) {
      const wet = G.city.isWater(this.pos.x, this.pos.z) && gy <= WORLD.WATER_Y + 0.1;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        E.norm.add(this.pos.x + Math.cos(a) * 4, gy + 0.25, this.pos.z + Math.sin(a) * 4, Math.cos(a) * 9, 0.8, Math.sin(a) * 9, 1.0, 0.8, 3.2, wet ? 0.85 : 0.65, wet ? 0.93 : 0.6, wet ? 1 : 0.55, wet ? 0.85 : 0.65, wet ? 0.93 : 0.6, wet ? 1 : 0.55, 0.45, 0, 1.4);
      }
      E.add.add(this.pos.x, gy + 0.6, this.pos.z, 0, 1, 0, 0.35, 5.5, 0.6, 0.4, 0.95, 1, 0.1, 0.5, 1, 0.9);
      if (E.flashLight) E.flashLight(this.pos.x, gy + 1.5, this.pos.z, 14, 0.25, 0x5ff3ff);
    }
    if (G.audio) { G.audio.whoosh(); if (landing) G.audio.thud(this.pos.x, this.pos.z, 0.5); }
    if (G.cam && this.driver && this.driver.isPlayer) G.cam.shake(landing ? 0.15 : 0.1);
  }

  visuals(dt, pilot) {
    ensureEnv();
    const m = this.m, S = this.spec, t = this.clock;
    // power: lights and the core come up when somebody is aboard (start-up sequence), fade when left on the ground
    this.power = damp(this.power, pilot || !this.grounded ? 1 : 0.12, pilot ? 1.6 : 0.5, dt);
    const p = this.power, boost = pilot && this.input.boost && !this.grounded ? 1 : 0;
    // rim lights: a chase of cyan and pink that runs faster with speed; during start-up they light one by one
    const sp = this.speed / S.vmax, run = t * (2.5 + sp * 10);
    for (let i = 0; i < 24; i++) {
      const lit = clamp(p * 26 - i, 0, 1);
      const wave = 0.35 + 0.65 * Math.max(0, Math.sin(run - i * 0.75));
      if (i % 2) _c.setRGB(0.15 * wave, 0.9 * wave, 1.0 * wave); else _c.setRGB(1.0 * wave, 0.18 * wave, 0.55 * wave);
      _c.multiplyScalar(lit * (1 + boost * 0.8)).addScalar(0.04);
      m.rim.setColorAt(i, _c);
    }
    m.rim.instanceColor.needsUpdate = true;
    // core pulse, thrusters with thrust, energy field with the boost, light on the ground under it
    const pulse = 0.65 + 0.35 * Math.sin(t * 5.5);
    m.core.material.opacity = p * (0.45 + 0.45 * pulse);
    const thr = this.throttle || 0;
    for (const th of m.thrusters) th.material.opacity = p * (0.25 + thr * 0.9);
    const fieldA = damp(m.field.material.opacity, boost * 0.22, 4, dt);
    m.field.material.opacity = fieldA; m.field.visible = fieldA > 0.01;
    // legs: out near the ground / when landed, folded in flight
    const agl = this.agl();
    this.legsOut = damp(this.legsOut, this.grounded || (agl < 7 && this.vel.y < 0.5) ? 1 : 0, 3.5, dt);
    for (const L of m.legs) { L.scale.y = 0.08 + this.legsOut * 0.92; L.visible = this.legsOut > 0.03; }
    // hover bob and a slow wobble (visual only)
    const hov = this.grounded ? 0 : 1 - clamp(this.speed / 25, 0, 1);
    this.bob = damp(this.bob, hov * Math.sin(t * 1.7) * 0.22, 4, dt);
    // tractor beam: boarding, somebody being set down, or the tractor (G) — scaled to the ground below
    const down = this.beamTarget();
    this.beamA = damp(this.beamA, down ? 1 : 0, 6, dt);
    const B = m.beam;
    B.visible = this.beamA > 0.02;
    if (B.visible) {
      const gy = Math.max(roofOrGround(this.pos.x, this.pos.z, this.pos.y - 1), WORLD.WATER_Y);
      const len = Math.max(1, this.pos.y + this.bob - 0.9 - gy);
      B.position.set(this.pos.x, this.pos.y + this.bob - 0.86, this.pos.z);
      const w = clamp(0.5 + len * 0.05, 0.55, 1.4);
      B.scale.set(w, len, w);
      B.material.uniforms.uTime.value = t; B.material.uniforms.uAlpha.value = this.beamA * p;
    }
    // soft shadow straight below (the shadow map covers only the area around the camera)
    const gy = Math.max(roofOrGround(this.pos.x, this.pos.z, this.pos.y - 1), WORLD.WATER_Y);
    const h = this.pos.y - gy;
    const sh = m.shadow;
    sh.visible = h < 220;
    if (sh.visible) {
      sh.position.set(this.pos.x, gy + 0.06, this.pos.z);
      const s = R * 2.3 * (1 + h * 0.004); sh.scale.set(s, 1, s);
      sh.material.opacity = clamp(0.55 - h * 0.0022, 0.08, 0.55);
    }
    // the dome glints a little brighter when the power is up
    m.screen.material.color.setRGB(0.15 * p, 0.88 * p, 1.0 * p);
  }
  beamTarget() {
    if (this.seq) return true;
    if (this.tractor) return true;
    const P = G.player, c = P && P.char;
    return !!(c && c.levitate && c.levitate.src === this);
  }
  sync(dt) {
    // (also called from the Heli constructor, before this class's fields exist)
    const g = this.mesh, t = this.clock || 0;
    g.position.copy(this.pos); g.position.y += this.bob || 0;
    const w = this.grounded ? 0 : Math.sin(t * 1.1) * 0.025;
    _e.set(-this.pitch + w, this.yaw, this.roll + Math.cos(t * 0.9) * 0.02 * (this.grounded ? 0 : 1), 'YXZ');
    g.quaternion.setFromEuler(_e);
    void dt;
  }

  // ---------------------------------------------------------------- tractor beam (G / ✦): lift a car or a person, drop it
  toggleTractor() {
    if (!this.alive || this.grounded) return;
    if (this.carry) { this.releaseCarry(); return; }
    this.tractor = !this.tractor;
    if (G.audio && G.audio.beamSound) G.audio.beamSound(this.tractor);
    if (this.tractor && G.hud) G.hud.notify('קרן משיכה פעילה — עמוד מעל רכב או אדם', 2200);
  }
  updateTractor(dt) {
    if (!this.tractor && !this.carry) return;
    const hold = _v.set(this.pos.x, this.pos.y - 3.2, this.pos.z);
    if (this.carry) {
      const o = this.carry.o;
      if (this.carry.kind === 'car') {
        o.pos.lerp(hold, 1 - Math.exp(-3 * dt)); if (o.vel) o.vel.set(0, 0, 0); if (o.speed !== undefined) o.speed = 0;
        o.yaw += dt * 0.8; if (o.mesh) { o.mesh.position.copy(o.pos); o.mesh.rotation.y = o.yaw; }
      } else {
        o.pos.lerp(_w.set(hold.x, hold.y - 1, hold.z), 1 - Math.exp(-3 * dt)); o.vel.set(0, 0, 0); o.grounded = false; o.yaw += dt * 1.5;
      }
      return;
    }
    // look for something under the beam
    const agl = this.agl();
    if (agl > 60) return;
    const gy = this.pos.y - agl;
    let best = null, bd = 5.5;
    for (const v of G.vehicles || []) {
      if (v === (G.player && G.player.vehicle) || v.driverIsPlayer || !v.pos || v.t.boat) continue;
      const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z);
      if (d < bd && Math.abs(v.pos.y - gy) < 4) { bd = d; best = { kind: 'car', o: v }; }
    }
    if (!best && G.pedSys) for (const c of G.pedSys.peds) {
      if (!c.alive || c.vehicle || c.isChild) continue;
      const d = Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z);
      if (d < bd && Math.abs(c.pos.y - gy) < 3) { bd = d; best = { kind: 'ped', o: c }; }
    }
    if (best) {
      this.carry = best;
      if (best.kind === 'car') { const v = best.o; if (v.driver && v.driver !== (G.player && G.player.char) && v.ejectDriver) v.ejectDriver(); v.abducted = true; if (v.wake) v.wake(); }
      else { const c = best.o; c.abducted = true; if (c.setMood) c.setMood('fear', 6); if (c.ai && c.ai.panic) c.ai.panic(this.pos.x, this.pos.z, null); }
      if (G.audio) G.audio.whoosh();
      if (best.kind === 'car' && G.ach && this.driver && this.driver.isPlayer) G.ach.event('ufo');
    }
  }
  releaseCarry() {
    const k = this.carry; this.carry = null; this.tractor = false;
    if (G.audio && G.audio.beamSound) G.audio.beamSound(false);
    if (!k) return;
    const o = k.o; o.abducted = false;
    if (k.kind === 'car') { if (o.wake) o.wake(); o.airborne = true; if (o.vel) o.vel.set(this.vel.x * 0.5, -2, this.vel.z * 0.5); }
    else { o.vel.set(this.vel.x * 0.4, 0, this.vel.z * 0.4); o.grounded = false; if (o.knockdown) o.knockdown(0, -1, 0); }
  }
  explode(attacker) { if (this.carry) this.releaseCarry(); super.explode(attacker); this.m.beam.visible = false; }
  dispose() {
    if (this.carry) this.releaseCarry();
    G.scene.remove(this.m.beam); G.scene.remove(this.m.shadow);
    this.m.beam.geometry.dispose(); this.m.beam.material.dispose();
    for (const m of this.m.own) m.dispose();
    super.dispose();
  }
}
// called from the phone (vehicles > air > saucer): one summoned saucer at a time; it comes down next to the hero and
// beams him up, or picks him up straight away in the air (falling, flying, leaving another aircraft)
Saucer.summon = function (air, type) {
  const P = G.player, c = P.char;
  if (P.aircraft) P.exitJet(true);
  if (P.vehicle) P.exitVehicle(true);
  // only one summoned saucer at a time: the previous one (even the one just left) flashes away
  for (let i = air.jets.length - 1; i >= 0; i--) {
    const j = air.jets[i];
    if (j.saucer && j.summoned && !j.keep && !j.driver) { if (G.effects) G.effects.add.add(j.pos.x, j.pos.y, j.pos.z, 0, 0, 0, 0.4, 9, 0.5, 0.4, 0.95, 1, 0.1, 0.6, 1, 0.9); j.dispose(); air.jets.splice(i, 1); }
  }
  if (P.seat && P.standUp) P.standUp(true);
  const pw = G.powers; if (pw && pw.flying) { pw.flying = false; c.flyPose = 0; }
  c.chute = false; if (air.hideChute) air.hideChute();
  const gy = Math.max(roofOrGround(c.pos.x, c.pos.z, c.pos.y + 0.5), WORLD.WATER_Y);
  const airborne = c.pos.y - gy > 3 && !c.inWater;
  let s;
  if (airborne) {
    s = air.make(type, c.pos.x, c.pos.z, G.cam.yaw, { alt: c.pos.y + 1.2 });
    s.rotor = 1; s.grounded = false; s.power = 1;
    s.summoned = true;
    P.enterJet(s, { instant: true });
  } else {
    // hover low over open space next to the hero (no building inside the hull)
    const yaw = G.cam.yaw, alt = (x, z) => Math.max(roofOrGround(x, z, 1e4), WORLD.WATER_Y) + 7.5;
    const clear = (x, z, y) => !G.city.grid.queryCircle(x, z, R + 0.8, []).some((b) => b.kind !== 'hedge' && b.maxY > y - 1.6 && b.minY < y + 1.2);
    let spot = null;
    for (const [d, a] of [[6, 0], [9, 0.6], [9, -0.6], [0, 0], [12, 1.2], [12, -1.2]]) {
      const x = c.pos.x + Math.sin(yaw + a) * d, z = c.pos.z + Math.cos(yaw + a) * d, y = Math.max(alt(x, z), c.pos.y + 6.5);
      if (clear(x, z, y)) { spot = { x, z, y }; break; }
    }
    if (!spot) spot = { x: c.pos.x, z: c.pos.z, y: Math.max(roofOrGround(c.pos.x, c.pos.z, 1e4), c.pos.y) + 9 };
    s = air.make(type, spot.x, spot.z, yaw, { alt: spot.y });
    s.rotor = 1; s.grounded = false; s.power = 0.3;
    s.summoned = true;
    if (G.effects) G.effects.add.add(spot.x, spot.y, spot.z, 0, 0, 0, 0.5, 11, 0.6, 0.4, 0.95, 1, 0.1, 0.6, 1, 0.9);
    if (G.audio) G.audio.whoosh();
    P.enterJet(s); // beam up
  }
  G.cam.jet = null;
  return { ok: true, v: s };
};
AIR_CLASSES.saucer = Saucer;
// stronger, steadier hover, a landing gear that matches the legs, and a wider boarding radius
Object.assign(HTYPES.saucer, { gear: 1.42, board: 9, cam: 1.05 });
