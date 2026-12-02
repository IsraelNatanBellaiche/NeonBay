// Superpowers: god mode, superhero flight, super speed / jump, teleport, underwater, infinite ammo,
// instant repair, slow motion, wanted-level control, remote control, flying car, explosions / air strike.
import * as THREE from 'three';
import { G, later, WORLD } from './globals.js';
import { clamp, damp, dampAngle, lerp } from './utils.js';
import { circleAABB } from './physics.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _box = [];
export const POWER_LIST = ['god', 'fly', 'superSpeed', 'superJump', 'infAmmo', 'underwater', 'slowmo', 'noPolice'];

const BOMB = {};
export class Powers {
  constructor() {
    this.god = false; this.fly = false; this.superSpeed = false; this.superJump = false;
    this.infAmmo = false; this.underwater = false; this.slowmo = false; this.noPolice = false;
    this.flying = false; // currently airborne in superhero flight
    this.wantedLock = -1; // -1 = free, else forced star level
    this.flyDist = 0;
    this.trailT = 0;
  }

  // ---------------------------------------------------------------- state
  load(s) { if (!s) return; for (const k of POWER_LIST) if (k in s) this[k] = !!s[k]; this.wantedLock = s.wantedLock ?? -1; this.apply(); }
  save() { const o = { wantedLock: this.wantedLock }; for (const k of POWER_LIST) o[k] = this[k]; return o; }
  set(name, on) {
    if (!POWER_LIST.includes(name)) return;
    this[name] = on === undefined ? !this[name] : !!on;
    if (name === 'fly' && !this.fly) this.land();
    if (name === 'fly' && this.fly && G.player && !G.player.vehicle && !G.player.aircraft) this.takeOff();
    this.apply();
    if (G.achievements) G.achievements.event('power', name);
    return this[name];
  }
  apply() {
    const P = G.player; if (!P) return;
    if (this.god) { P.char.health = 100; P.char.armor = 100; }
    if (this.noPolice && G.police) { G.police.clear(); G.police.copsHostile = false; }
    G.timeScale = this.slowmo ? 0.35 : 1;
  }
  // presets: normal / superhero / flight
  setMode(mode) {
    const all = (v) => { for (const k of POWER_LIST) this[k] = v; };
    all(false);
    if (mode === 'hero') { this.god = true; this.superSpeed = true; this.superJump = true; this.infAmmo = true; this.underwater = true; }
    if (mode === 'flight') { this.god = true; this.fly = true; this.infAmmo = true; this.underwater = true; }
    if (this.fly) this.takeOff(); else this.land();
    this.mode = mode;
    this.apply();
  }
  get modeName() { return this.mode || 'normal'; }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (!this.flying && G.audio && this._wind) { this._wind = false; G.audio.wind(false, 0); }
    if (this.flying) this._wind = true;
    const P = G.player; if (!P) return;
    if (this.god) { P.char.health = 100; P.char.armor = 100; P.char.fall = null; if (P.vehicle && P.vehicle.health < P.vehicle.maxHealth) { P.vehicle.health = P.vehicle.maxHealth; P.vehicle.burning = 0; } }
    if (this.slowmo && G.timeScale !== 0.35 && P.state === 'playing') G.timeScale = 0.35;
    if (G.police) {
      if (this.noPolice && (G.police.stars > 0 || G.police.units.length)) { G.police.clear(); G.police.copsHostile = false; }
      else if (this.wantedLock >= 0 && !this.noPolice && G.police.stars !== this.wantedLock) G.police.setStars(this.wantedLock, true);
    }
    // super speed dust
    if (this.superSpeed && !P.vehicle && !P.aircraft && !this.flying && P.char.grounded) {
      const sp = Math.hypot(P.char.vel.x, P.char.vel.z);
      if (sp > 9 && G.effects && Math.random() < dt * 30) G.effects.dust(P.char.pos.x, P.char.pos.y + 0.1, P.char.pos.z, 1, [0.75, 0.75, 0.8]);
    }
  }

  // ---------------------------------------------------------------- superhero flight
  takeOff() {
    const P = G.player; if (!P || P.vehicle || P.aircraft || P.state !== 'playing') return;
    const c = P.char;
    this.flying = true; this.fly = true;
    c.chute = false; c.fall = null; c.grounded = false; c.inWater = false;
    c.vel.y = Math.max(c.vel.y, 6);
    this.flyVel = this.flyVel || new THREE.Vector3();
    this.flyVel.copy(c.vel);
    if (G.audio) G.audio.whoosh();
  }
  land() {
    this.flying = false;
    const c = G.player && G.player.char;
    if (c) {
      c.flyPose = 0;
      // switched off high in the air: the parachute opens so the hero does not drop like a stone
      if (!c.grounded && !c.inWater && !this.god && c.pos.y - G.city.groundHeight(c.pos.x, c.pos.z) > 10) { c.chute = true; c.vel.y = Math.max(c.vel.y, -3); if (G.hud) G.hud.notify('המצנח נפתח'); }
    }
  }
  updateFlight(dt) {
    const P = G.player, c = P.char, inp = G.input;
    const camYaw = G.cam.yaw, camPitch = G.cam.pitch;
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
    const mx = inp.moveX(), my = inp.moveY();
    const t = inp.touch;
    const up = (inp.key('Space') ? 1 : 0) + (t.btn.up ? 1 : 0) - (inp.key('ControlLeft') || inp.key('KeyC') ? 1 : 0) - (t.btn.down ? 1 : 0);
    const boost = inp.down('sprint') || !!t.btn.boost;
    const speed = boost ? 85 : 28;
    // forward follows where the camera looks (dive / climb with the view), strafe sideways
    const cp = Math.cos(camPitch);
    _d.set(fx * cp * my + rx * mx, -Math.sin(camPitch) * my * 0.9 + up, fz * cp * my + rz * mx);
    const l = _d.length(); if (l > 1) _d.divideScalar(l);
    const fv = this.flyVel || (this.flyVel = new THREE.Vector3());
    const acc = boost ? 3.2 : 4.5;
    fv.x = damp(fv.x, _d.x * speed, acc, dt); fv.y = damp(fv.y, _d.y * speed, acc, dt); fv.z = damp(fv.z, _d.z * speed, acc, dt);
    const px = c.pos.x, pz = c.pos.z;
    c.pos.addScaledVector(fv, dt);
    // buildings: slide along walls, stand on roofs
    const boxes = G.city.grid.queryCircle(c.pos.x, c.pos.z, 0.6, _box);
    for (const b of boxes) {
      if (b.kind === 'hedge' || b.maxY < c.pos.y + 0.2 || b.minY > c.pos.y + 1.8) continue;
      if (c.pos.y > b.maxY - 0.8 && fv.y <= 0) { c.pos.y = b.maxY; fv.y = 0; continue; }
      const h = circleAABB(c.pos.x, c.pos.z, 0.6, b);
      if (h) { c.pos.x += h.nx * h.depth; c.pos.z += h.nz * h.depth; }
    }
    const gh = Math.max(G.city.groundHeight(c.pos.x, c.pos.z), WORLD.WATER_Y);
    if (c.pos.y < gh) { c.pos.y = gh; if (fv.y < 0) fv.y = 0; }
    if (c.pos.y > 900) { c.pos.y = 900; fv.y = Math.min(fv.y, 0); }
    c.vel.set(0, 0, 0);
    c.grounded = c.pos.y <= gh + 0.05; c.inWater = false;
    this.flyDist += Math.hypot(c.pos.x - px, c.pos.z - pz);
    // orientation and pose: lean into the direction of travel
    const hs = Math.hypot(fv.x, fv.z);
    if (hs > 1.5) c.yaw = dampAngle(c.yaw, Math.atan2(fv.x, fv.z), 8, dt);
    c.flyPose = damp(c.flyPose || 0, clamp(hs / 22, 0, 1), 4, dt);
    // contrails from hands and feet
    if (G.effects && hs > 12) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.02;
        const k = boost ? 1 : 0.6;
        G.effects.add.add(c.pos.x, c.pos.y + 0.9, c.pos.z, 0, 0, 0, 0.45, 0.55 * k, 0.1, 0.6, 0.85, 1, 0.3, 0.5, 1, 0.5);
        if (boost) G.effects.add.add(c.pos.x - fv.x * 0.04, c.pos.y + 0.9, c.pos.z - fv.z * 0.04, 0, 0, 0, 0.3, 1.2, 0.2, 1, 0.5, 0.9, 1, 0.2, 0.6, 0.6);
      }
    }
    if (G.audio && G.audio.wind) G.audio.wind(true, Math.hypot(hs, fv.y));
    if (G.cam && boost && hs > 40) G.cam.shake(0.01);
    // touching down while descending gently lands; F toggles flight off
    if (c.grounded && up < 0 && hs < 6) { this.flying = false; c.flyPose = 0; if (G.audio && G.audio.wind) G.audio.wind(false, 0); }
    if (inp.hit('enter') && !P.findEnterable()) { this.flying = false; c.flyPose = 0; c.grounded = false; c.vel.copy(fv).multiplyScalar(0.3); }
    if (G.achievements && this.flyDist > 2000 && !G.achievements.has('flyer')) G.achievements.event('flyer');
  }

  // ---------------------------------------------------------------- abilities
  teleport(x, z, y) {
    const P = G.player; if (!P || P.state !== 'playing') return false;
    G.teleportT = G.time; // the screen fades: parked vehicles may appear right away
    let gy = y !== undefined ? y : G.city.groundHeight(x, z);
    // land on a rooftop when the point is inside a building footprint
    if (y === undefined) for (const b of G.city.grid.queryCircle(x, z, 0.4, _box)) if (b.kind !== 'hedge' && b.maxY > gy) gy = b.maxY;
    if (y === undefined && G.city.isWater(x, z)) gy = WORLD.WATER_Y - 1.0;
    if (P.aircraft) { const j = P.aircraft; j.pos.set(x, Math.max(gy + 120, j.pos.y), z); j.grounded = false; G.cam.jet = null; }
    else if (P.vehicle) { const v = P.vehicle; v.pos.set(x, gy, z); v.vel.set(0, 0, 0); v.yawRate = 0; v.airborne = gy > G.city.groundHeight(x, z) + 0.5; v.wake(); }
    else { P.char.pos.set(x, gy, z); P.char.vel.set(0, 0, 0); P.char.fall = null; P.char.levitate = null; }
    G.cam.snapBehind();
    if (G.effects) { G.effects.add.add(x, gy + 1, z, 0, 2, 0, 0.6, 3, 0.2, 0.4, 0.8, 1, 0.2, 0.4, 1, 0.9); G.effects.sparks(x, gy + 1, z, 16); }
    if (G.audio) G.audio.whoosh();
    if (G.game) G.game.routeDirty = true;
    if (G.achievements) G.achievements.event('teleport');
    return true;
  }
  repair() {
    const P = G.player;
    const v = P.vehicle || P.aircraft;
    if (!v) return false;
    v.health = v.maxHealth; v.burning = 0;
    if (v.geo && v.basePos) { v.geo.attributes.position.array.set(v.basePos); v.geo.attributes.position.needsUpdate = true; }
    if (v.sinking) v.sinking = 0;
    if (G.effects) G.effects.sparks(v.pos.x, v.pos.y + 1, v.pos.z, 20);
    if (G.audio) G.audio.pickup();
    return true;
  }
  aimPoint(out) {
    const cam = G.camera;
    cam.getWorldDirection(_d);
    const P = G.player;
    const h = G.weapons.raycast(cam.position.x, cam.position.y, cam.position.z, _d.x, _d.y, _d.z, 600, P.char, P.vehicle || P.aircraft);
    if (h) return out.set(h.x, h.y, h.z);
    return out.copy(cam.position).addScaledVector(_d, 120);
  }
  explode() {
    const p = this.aimPoint(_v);
    G.weapons.explosion(p.x, p.y + 0.5, p.z, G.player.char, null, 10, 380);
    if (G.achievements) G.achievements.event('boom');
    return true;
  }
  airstrike(target) {
    const p = target ? _v.set(target.x, 0, target.z) : this.aimPoint(_v);
    const cx = p.x, cz = p.z;
    const owner = G.player.char;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, r = i === 0 ? 0 : 14;
      later(i * 0.26, () => {
        if (!G.air || G.state === 'menu') return;
        // one shared bomb shape for every strike (a new geometry + material per bomb was never freed)
        if (!BOMB.geo) { BOMB.geo = new THREE.CylinderGeometry(0.3, 0.3, 1.8, 8).rotateX(Math.PI / 2); BOMB.mat = new THREE.MeshLambertMaterial({ color: 0x4b5320 }); }
        const m = new THREE.Mesh(BOMB.geo, BOMB.mat);
        G.scene.add(m);
        G.air.bombs.push({ m, x: cx + Math.cos(a) * r, y: 110, z: cz + Math.sin(a) * r, vx: 0, vy: -20, vz: 0, owner, jet: null, life: 20 });
      });
    }
    if (G.hud) G.hud.notify('<b class="r">מכת אוויר</b> בדרך — התרחק מהאזור!', 2500);
    if (G.audio) G.audio.jingle && G.audio.jingle('wanted');
    return true;
  }
  // take over the nearest car without leaving your body
  remote() {
    const P = G.player;
    if (P.remoteVehicle) { P.endRemote(); return false; }
    if (P.vehicle || P.aircraft) return false;
    let best = null, bd = 90;
    for (const v of G.vehicles) {
      if (!v.alive || v.wreck || v.t.boat && !v.afloat) continue;
      const d = Math.hypot(v.pos.x - P.char.pos.x, v.pos.z - P.char.pos.z);
      if (d < bd && d > 2) { bd = d; best = v; }
    }
    if (!best) { if (G.hud) G.hud.notify('אין רכב בטווח שליטה (90 מ׳)', 2500); return false; }
    P.startRemote(best);
    return true;
  }
  flyingCar() {
    const v = G.player.vehicle;
    if (!v || v.t.boat || v.t.bike) { if (G.hud) G.hud.notify('היכנס למכונית כדי להפוך אותה למעופפת', 2500); return false; }
    v.hover = !v.hover;
    if (v.hover) { v.airborne = false; v.pos.y += 0.6; v.hoverY = v.pos.y; }
    else v.airborne = true;
    if (G.hud) G.hud.notify(v.hover ? '<b class="c">מכונית מעופפת!</b> רווח = למעלה · C = למטה' : 'המכונית חזרה לכביש', 3500);
    if (G.achievements && v.hover) G.achievements.event('flyingcar');
    return v.hover;
  }
  setWanted(n) {
    if (!G.police) return;
    n = clamp(Math.round(n), 0, 5);
    this.noPolice = false;
    this.wantedLock = -1;
    if (n === 0) G.police.clear(); else { G.police.setStars(n); G.police.copsHostile = n >= 2; }
  }
  lockWanted(on) { this.wantedLock = on ? (G.police ? G.police.stars : 0) : -1; }
}
