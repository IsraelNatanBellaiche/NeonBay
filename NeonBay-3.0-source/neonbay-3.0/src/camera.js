// Third-person camera with mouse look, auto-follow in vehicles, collision and shake
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, damp, dampAngle, lerp } from './utils.js';
import { rayOBB } from './physics.js';

const _p = new THREE.Vector3(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();
const camFilter = (b) => b.kind !== 'prop' && b.kind !== 'hedge' && b.kind !== 'barrel';

export class CameraRig {
  constructor(cam) {
    this.cam = cam;
    this.yaw = 0; this.pitch = 0.18;
    this.curDist = 5; this.mode = 0;
    this.pivot = new THREE.Vector3();
    this.smoothPivot = new THREE.Vector3();
    this.lastLook = -10;
    this.shakeAmt = 0;
    this.fov = 65;
    this.override = null;
    this.deathSpin = 0;
    this.aimBlend = 0;
    this.lastVehicle = null;
  }
  shake(a) { this.shakeAmt = Math.min(1.2, this.shakeAmt + a); }
  snapBehind() {
    const P = G.player;
    if (P.vehicle) this.yaw = P.vehicle.yaw; else this.yaw = P.char.yaw;
    this.pitch = 0.18;
    this.smoothPivot.copy(P.pos);
  }
  forward(out) {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }

  update(dt) {
    const cam = this.cam;
    if (this.override) {
      const o = this.override;
      o.t = (o.t || 0) + dt;
      if (o.from && o.dur) { const k = clamp(o.t / o.dur, 0, 1); const e = k * k * (3 - 2 * k); cam.position.lerpVectors(o.from, o.pos, e); }
      else cam.position.copy(o.pos);
      cam.lookAt(o.look);
      cam.fov = damp(cam.fov, o.fov || 55, 4, dt); cam.updateProjectionMatrix();
      return;
    }
    const P = G.player, inp = G.input;
    if (P.aircraft && P.state === 'playing') { this.updateJet(dt, P.aircraft); return; }
    const sens = 0.0022 * G.settings.sensitivity * (P.aiming && P.cur === 'sniper' ? 0.3 : 1);
    const lx = inp.lookX(), ly = inp.lookY();
    if (Math.abs(lx) + Math.abs(ly) > 0.5) this.lastLook = G.time;
    if (P.state === 'playing') {
      this.yaw -= lx * sens;
      this.pitch += ly * sens * (G.settings.invertY ? -1 : 1);
      // no pointer lock (sandboxed frame): rotate when the cursor rests near the screen edge
      if (!inp.locked && inp.cursorIn && !G.test && !G.touchMode) {
        const e = 0.07;
        if (inp.cx < e) { this.yaw += 2.2 * (1 - inp.cx / e) * dt; this.lastLook = G.time; }
        else if (inp.cx > 1 - e) { this.yaw -= 2.2 * (1 - (1 - inp.cx) / e) * dt; this.lastLook = G.time; }
      }
      if (inp.down('camLeft')) { this.yaw += 2.4 * dt; this.lastLook = G.time; }
      if (inp.down('camRight')) { this.yaw -= 2.4 * dt; this.lastLook = G.time; }
    }
    const v = P.vehicle;
    let dist, height, offset = 0, fov = 65, minP = -0.6, maxP = 1.2;
    let target = P.pos;
    if (P.state === 'dead' || P.state === 'busted') {
      this.deathSpin += dt;
      this.yaw += dt * 0.35;
      this.pitch = damp(this.pitch, 0.6, 1, dt);
      dist = 6 + this.deathSpin * 1.2; height = 1.0;
      target = P.char.pos;
    } else if (v) {
      if (this.lastVehicle !== v) { this.lastVehicle = v; if (G.time - (this.enterT ?? -9) > 0.2) this.yaw = v.yaw; }
      const sp = v.speed;
      const L = v.t.l;
      const ksp = clamp(Math.abs(sp) / 45, 0, 1);
      dist = (Math.min(L, 14) * 1.15 + 4.2) * [1, 1.4, 0.72][this.mode] * (1 + ksp * 0.18); // pull back with speed
      height = v.tp.roofY + 0.7 + ksp * 0.2;
      // just got in: swing around behind the car instead of cutting
      if (G.time - (this.enterT ?? -9) < 1.5 && G.time - this.lastLook > 0.3) this.yaw = dampAngle(this.yaw, v.yaw, 3.2, dt);
      // heavy landings after a jump
      if (v.airborne) this.airT = (this.airT || 0) + dt;
      else { if ((this.airT || 0) > 0.35) this.shake(clamp(this.airT * 0.35, 0.15, 0.7)); this.airT = 0; }
      if (v.t.boat) height += v.bob * 0.6;
      if (G.time - this.lastLook > 1.2 && Math.abs(sp) > 2.5) {
        const want = sp < -4 ? v.yaw + Math.PI : v.yaw;
        this.yaw = dampAngle(this.yaw, want, 2.2 + Math.min(3, Math.abs(sp) * 0.05), dt);
        this.pitch = damp(this.pitch, 0.16 + (this.mode === 1 ? 0.06 : 0), 1.5, dt);
      }
      fov = (G.settings.fov || 66) - 3 + clamp(Math.abs(sp) / 60, 0, 1) * 15;
      minP = -0.35;
    } else {
      this.lastVehicle = null;
      const aiming = P.aiming;
      this.aimBlend = damp(this.aimBlend, aiming ? 1 : 0, 12, dt);
      dist = lerp(4.3, 2.9, this.aimBlend);
      height = lerp(1.55, 1.68, this.aimBlend);
      if (P.char.chute) { dist = 10; height = 2.4; } // see the canopy while gliding down
      offset = lerp(0.35, 0.8, this.aimBlend);
      fov = lerp(G.settings.fov || 66, P.cur === 'sniper' ? 15 : 52, this.aimBlend);
      if (P.char.inWater) height = 0.6;
      // running: a little head bob and a wider view when sprinting; knees give on landing
      const hs0 = Math.hypot(P.char.vel.x, P.char.vel.z), run = P.char.grounded && !P.char.inWater ? clamp((hs0 - 4.6) / 2.5, 0, 1) : 0;
      this.runK = damp(this.runK || 0, run, 4, dt);
      if (G.settings.camFx !== false) {
        height += Math.sin((P.char.animPhase || 0) * 2) * 0.05 * this.runK - (P.char.landK || 0) * 0.25;
        fov += this.runK * 4 * (1 - this.aimBlend);
        if ((P.char.landK || 0) > (this.lastLandK || 0) + 0.25) this.shake(P.char.landK * 0.3);
      }
      this.lastLandK = P.char.landK || 0;
      // gentle auto-follow while running and not touching mouse
      const hs = Math.hypot(P.char.vel.x, P.char.vel.z);
      if (G.touchMode) { if (G.time - this.lastLook > 1.2 && hs > 2.5 && inp.moveY() > 0.3) this.yaw = dampAngle(this.yaw, P.char.yaw, 1.5, dt); }
      else if (!aiming && G.time - this.lastLook > 2.5 && hs > 3 && inp.moveY() > 0.5) this.yaw = dampAngle(this.yaw, P.char.yaw, 0.8, dt);
    }
    this.pitch = clamp(this.pitch, minP, maxP);
    let yaw = this.yaw;
    if (v && inp.down('lookBehind') && !v.hover && !v.t.sub) yaw += Math.PI;
    // pivot smoothing (vehicle lag)
    _p.set(target.x, target.y + height, target.z);
    if (v) { this.smoothPivot.x = damp(this.smoothPivot.x, _p.x, 14, dt); this.smoothPivot.z = damp(this.smoothPivot.z, _p.z, 14, dt); this.smoothPivot.y = damp(this.smoothPivot.y, _p.y, 6, dt); }
    else this.smoothPivot.copy(_p);
    if (this.smoothPivot.distanceToSquared(_p) > 100) this.smoothPivot.copy(_p);
    const cp = Math.cos(this.pitch);
    _f.set(Math.sin(yaw) * cp, -Math.sin(this.pitch), Math.cos(yaw) * cp);
    _r.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const piv = _c.copy(this.smoothPivot).addScaledVector(_r, offset);
    // collision
    let want = dist;
    const hit = G.city.grid.raycast(piv.x, piv.y, piv.z, -_f.x, -_f.y, -_f.z, dist + 0.3, camFilter);
    if (hit) want = Math.max(0.5, hit.t - 0.35);
    for (const veh of G.vehicles) {
      if (veh === v) continue;
      if (Math.abs(veh.pos.x - piv.x) > 14 || Math.abs(veh.pos.z - piv.z) > 14) continue;
      const hh = veh.tp.roofY / 2 + 0.1;
      const t = rayOBB(piv.x, piv.y, piv.z, -_f.x, -_f.y, -_f.z, veh.pos.x, veh.pos.y + hh, veh.pos.z, veh.yaw, veh.t.w / 2 + 0.2, hh + 0.2, veh.t.l / 2 + 0.2, want + 0.3);
      if (t >= 0 && t < want + 0.3) want = Math.max(0.5, t - 0.3);
    }
    if (want < this.curDist) this.curDist = damp(this.curDist, want, 30, dt);
    else this.curDist = damp(this.curDist, want, 3.5, dt);
    cam.position.copy(piv).addScaledVector(_f, -this.curDist);
    const gy = G.city.groundHeight(cam.position.x, cam.position.z);
    if (cam.position.y < gy + 0.3) cam.position.y = gy + 0.3;
    // shake
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * 0.35;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s;
      this.shakeAmt *= Math.exp(-6 * dt);
    }
    this.pivot.copy(piv);
    if (this.cine && P.state === 'playing' && this.cinematic(dt, target, v)) return;
    if (G.settings.firstPerson && P.state === 'playing' && !P.remoteVehicle) {
      // eyes of the hero / the driver's seat
      if (v) {
        const s = Math.sin(v.yaw), c = Math.cos(v.yaw), seat = v.tp.seat;
        const lx = seat ? 0 : (v.t.w / 2 - 0.55), lz = seat ? seat.z + 0.1 : Math.min(0.3, v.t.l * 0.05), ly = seat ? seat.y + 0.75 : v.tp.roofY - 0.38;
        cam.position.set(v.pos.x + lx * c + lz * s, v.pos.y + ly + (v.bob || 0), v.pos.z - lx * s + lz * c);
      } else cam.position.set(P.char.pos.x + Math.sin(P.char.yaw) * 0.18, P.char.pos.y + (P.char.inWater ? 0.6 : 1.68), P.char.pos.z + Math.cos(P.char.yaw) * 0.18);
      P.char.mesh.visible = !!(v && v.tp.seat) ? false : false;
      cam.lookAt(cam.position.x + _f.x * 10, cam.position.y + _f.y * 10, cam.position.z + _f.z * 10);
      this.fov = damp(this.fov, fov, 6, dt);
      if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
      this.fpOn = true;
      return;
    }
    if (this.fpOn) { this.fpOn = false; if (!v || (v.tp && v.tp.seat)) P.char.mesh.visible = true; }
    cam.lookAt(piv.x + _f.x * 10, piv.y + _f.y * 10, piv.z + _f.z * 10);
    // lean into fast corners, a faint road buzz when flat out
    let rollW = 0;
    if (v && !v.t.boat && G.settings.camFx !== false && P.state === 'playing') {
      rollW = clamp((v.yawRate || 0) * Math.abs(v.speed) * 0.0032, -0.055, 0.055);
      const k = clamp((Math.abs(v.speed) - 28) / 30, 0, 1);
      if (k > 0 && !v.airborne) cam.position.y += (Math.random() - 0.5) * 0.02 * k;
    }
    this.roll = damp(this.roll || 0, rollW, 3.5, dt);
    if (Math.abs(this.roll) > 1e-4) cam.rotateZ(this.roll);
    this.fov = damp(this.fov, fov, 6, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }

  // cinematic camera: a new dramatic angle every few seconds (low tracking, high orbit, fly-by)
  cinematic(dt, target, v) {
    const cam = this.cam;
    let s = this.cs;
    if (!s || G.time - s.t0 > 5.5) {
      const k = Math.floor(Math.random() * 4);
      s = this.cs = { t0: G.time, k, a: Math.random() * Math.PI * 2, d: v ? 7 + Math.random() * 6 : 4 + Math.random() * 3, side: Math.random() < 0.5 ? 1 : -1, pos: null };
      if (k === 3) s.pos = { x: target.x + Math.sin(this.yaw) * 30 + (Math.random() - 0.5) * 10, y: target.y + 1.2, z: target.z + Math.cos(this.yaw) * 30 + (Math.random() - 0.5) * 10 };
    }
    const t = G.time - s.t0;
    let px, py, pz;
    if (s.k === 0) { const a = s.a + t * 0.18 * s.side; px = target.x + Math.cos(a) * s.d; pz = target.z + Math.sin(a) * s.d; py = target.y + 0.6; }
    else if (s.k === 1) { const a = s.a + t * 0.1 * s.side; px = target.x + Math.cos(a) * s.d * 2.2; pz = target.z + Math.sin(a) * s.d * 2.2; py = target.y + s.d * 1.6; }
    else if (s.k === 2) { const yaw = v ? v.yaw : this.yaw; px = target.x + Math.sin(yaw) * s.d + Math.cos(yaw) * 2.2 * s.side; pz = target.z + Math.cos(yaw) * s.d - Math.sin(yaw) * 2.2 * s.side; py = target.y + 0.9; }
    else { px = s.pos.x; py = s.pos.y; pz = s.pos.z; }
    const gy = Math.max(G.city.groundHeight(px, pz), -0.45);
    cam.position.set(px, Math.max(py, gy + 0.4), pz);
    cam.lookAt(target.x, target.y + 1, target.z);
    this.fov = damp(this.fov, s.k === 3 ? 40 : 55, 3, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    return true;
  }

  // chase camera for the fighter jet: trails the flight path, keeps the horizon level
  updateJet(dt, j) {
    const cam = this.cam, inp = G.input;
    let s = this.jet;
    if (!s) {
      s = this.jet = { yaw: j.yaw, pitch: j.pitch * 0.8, look: 0, pos: new THREE.Vector3() };
      j.forward(_f); s.pos.copy(j.pos).addScaledVector(_f, -24); s.pos.y += 6;
    }
    // touch drag / Z X keys look around; it springs back when released
    const lx = inp.touch.lx;
    if (Math.abs(lx) > 0.5 || inp.down('camLeft') || inp.down('camRight')) {
      s.look -= lx * 0.0035 * G.settings.sensitivity;
      if (inp.down('camLeft')) s.look += 2.2 * dt;
      if (inp.down('camRight')) s.look -= 2.2 * dt;
      s.lookT = G.time;
    } else if (G.time - (s.lookT || 0) > 0.8) s.look = damp(s.look, 0, 2.5, dt);
    s.look = clamp(s.look, -2.6, 2.6);
    let yaw = j.yaw + s.look;
    if (inp.down('lookBehind')) yaw += Math.PI;
    s.yaw = dampAngle(s.yaw, yaw, j.grounded ? 6 : 4.5, dt);
    s.pitch = damp(s.pitch, j.grounded ? 0.02 : j.pitch * 0.75, 3.5, dt);
    const ck = (j.spec && j.spec.cam) || (j.kind === 'heli' ? 0.85 : 1);
    const dist = [24, 38, 15][this.mode] * ck, height = [6, 9.5, 3.4][this.mode] * ck;
    const cp = Math.cos(s.pitch);
    _f.set(Math.sin(s.yaw) * cp, Math.sin(s.pitch), Math.cos(s.yaw) * cp);
    // keep the camera out of buildings
    _r.copy(_f).multiplyScalar(-dist); _r.y += height;
    const len = _r.length(); _r.divideScalar(len);
    const hit = G.city.grid.raycast(j.pos.x, j.pos.y, j.pos.z, _r.x, _r.y, _r.z, len + 1, camFilter);
    const k = hit ? Math.max(0.3, (hit.t - 1) / len) : 1;
    _p.copy(j.pos).addScaledVector(_r, len * k);
    const gy = Math.max(G.city.groundHeight(_p.x, _p.z), -0.45);
    if (_p.y < gy + 1.2) _p.y = gy + 1.2;
    s.pos.lerp(_p, 1 - Math.exp(-9 * dt));
    cam.position.copy(s.pos);
    if (this.shakeAmt > 0.001) {
      const k = this.shakeAmt * 0.45;
      cam.position.x += (Math.random() - 0.5) * k; cam.position.y += (Math.random() - 0.5) * k; cam.position.z += (Math.random() - 0.5) * k;
      this.shakeAmt *= Math.exp(-6 * dt);
    }
    cam.lookAt(j.pos.x + _f.x * 30, j.pos.y + _f.y * 30 + 2.2, j.pos.z + _f.z * 30);
    this.yaw = s.yaw; this.pitch = s.pitch;
    this.pivot.copy(j.pos);
    this.smoothPivot.copy(j.pos);
    const fov = (G.settings.fov || 66) + clamp(j.speed / 100, 0, 1) * 16;
    this.fov = damp(this.fov, fov, 4, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
