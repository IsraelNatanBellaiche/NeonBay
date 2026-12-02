// Weapons, hit detection, explosions, rockets, pickups
import * as THREE from 'three';
import { G, later, WORLD } from './globals.js';
import { clamp, rng, RNG } from './utils.js';
import { rayCylinder, rayOBB } from './physics.js';
import { weaponMesh } from './character.js';

export const WEAPONS = {
  fists: { name: 'אגרופים', rate: 2.4, damage: 14, melee: true },
  pistol: { name: 'אקדח', rate: 4.2, damage: 26, mag: 12, reload: 1.1, spread: 0.012, range: 90, driveBy: true, maxAmmo: 240, price: 200, ammoPrice: 60, ammoPack: 36 },
  smg: { name: 'עוזי', rate: 11, damage: 14, mag: 32, reload: 1.5, spread: 0.035, range: 70, auto: true, driveBy: true, maxAmmo: 480, price: 600, ammoPrice: 100, ammoPack: 96 },
  shotgun: { name: 'רובה ציד', rate: 1.15, damage: 13, pellets: 8, mag: 6, reload: 2.1, spread: 0.075, range: 32, maxAmmo: 60, price: 900, ammoPrice: 90, ammoPack: 12 },
  rpg: { name: 'מטול', rate: 0.7, damage: 300, mag: 1, reload: 1.9, spread: 0.004, range: 200, rocket: true, maxAmmo: 10, price: 3000, ammoPrice: 500, ammoPack: 2 },
  rifle: { name: 'רובה סער', rate: 9, damage: 30, mag: 30, reload: 1.6, spread: 0.016, range: 150, auto: true, maxAmmo: 600, price: 1500, ammoPrice: 150, ammoPack: 90 },
  sniper: { name: 'רובה צלפים', rate: 0.85, damage: 170, mag: 5, reload: 2.2, spread: 0.0006, range: 650, scope: true, maxAmmo: 60, price: 2500, ammoPrice: 200, ammoPack: 15 },
  minigun: { name: 'מיניגאן', rate: 22, damage: 17, mag: 300, reload: 3.4, spread: 0.045, range: 130, auto: true, heavy: true, maxAmmo: 3000, price: 8000, ammoPrice: 600, ammoPack: 600 },
  grenade: { name: 'משגר רימונים', rate: 1.25, damage: 260, mag: 6, reload: 2.4, spread: 0.006, range: 160, lob: true, maxAmmo: 36, price: 4000, ammoPrice: 400, ammoPack: 12 },
  laser: { name: 'רובה לייזר', rate: 6, damage: 75, mag: 40, reload: 1.3, spread: 0, range: 320, auto: true, laser: true, driveBy: true, maxAmmo: 400, price: 9000, ammoPrice: 500, ammoPack: 80 },
};
export const WEAPON_ORDER = ['fists', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'minigun', 'grenade', 'rpg', 'laser'];
export const WEAPON_TINTS = [
  { id: '', name: 'מקורי', c: null }, { id: 'gold', name: 'זהב', c: '#d4af37' }, { id: 'pink', name: 'ניאון ורוד', c: '#ff2e88' },
  { id: 'cyan', name: 'ניאון תכלת', c: '#25e0ff' }, { id: 'carbon', name: 'קרבון', c: '#2a2d31' }, { id: 'camo', name: 'הסוואה', c: '#5b6b3a' }, { id: 'white', name: 'לבן ארקטי', c: '#e9edf2' },
];

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _mz = new THREE.Vector3();
const HIT = { type: null, t: 0, x: 0, y: 0, z: 0, obj: null, nx: 0, ny: 0, nz: 0 };

export class Weapons {
  constructor(scene) {
    this.scene = scene;
    this.rockets = [];
    this.pickups = [];
    const rg = new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6).rotateX(Math.PI / 2);
    this.rocketMat = new THREE.MeshBasicMaterial({ color: 0x8a8f5a });
    this.rocketGeo = rg;
    this.glowTex = G.textures.softDot;
    this.ringGeo = new THREE.RingGeometry(0.6, 0.9, 24).rotateX(-Math.PI / 2);
  }

  allChars() {
    const out = [];
    if (G.pedSys) for (const p of G.pedSys.peds) if (!p.protected) out.push(p); // children are never targets
    if (G.player && !G.player.vehicle && !G.player.aircraft) out.push(G.player.char);
    return out;
  }

  // ray vs world (static, vehicles, characters). ignore: char or vehicle to skip
  raycast(ox, oy, oz, dx, dy, dz, maxT, ignoreChar, ignoreVeh) {
    let best = maxT; HIT.type = null; HIT.obj = null;
    const s = G.city.grid.raycast(ox, oy, oz, dx, dy, dz, maxT, (b) => b.kind !== 'hedge' || oy < 1.2);
    if (s) { best = s.t; HIT.type = 'static'; HIT.t = s.t; HIT.nx = s.nx; HIT.ny = s.ny; HIT.nz = s.nz; HIT.obj = s.box; }
    // ground
    if (dy < -0.01) {
      const tg = (G.city.groundHeight(ox, oz) - oy) / dy;
      if (tg > 0 && tg < best) { best = tg; HIT.type = 'ground'; HIT.t = tg; HIT.obj = null; HIT.nx = 0; HIT.ny = 1; HIT.nz = 0; }
    }
    for (const v of G.vehicles) {
      if (v === ignoreVeh) continue;
      const cx = v.pos.x - ox, cz = v.pos.z - oz;
      if (cx * cx + cz * cz > (best + v.t.l) ** 2) continue;
      const hh = v.tp.roofY / 2 + 0.1;
      const t = rayOBB(ox, oy, oz, dx, dy, dz, v.pos.x, v.pos.y + hh, v.pos.z, v.yaw, v.t.w / 2, hh, v.t.l / 2, best);
      if (t >= 0 && t < best) { best = t; HIT.type = 'vehicle'; HIT.t = t; HIT.obj = v; }
    }
    const heli = G.police && G.police.heli;
    if (heli && heli.alive && heli !== ignoreChar) {
      const ex = heli.pos.x - ox, ey = heli.pos.y - oy, ez = heli.pos.z - oz;
      const tc = ex * dx + ey * dy + ez * dz;
      if (tc > 0 && tc < best) {
        const d2 = ex * ex + ey * ey + ez * ez - tc * tc;
        if (d2 < 2.8 * 2.8) { const t = tc - Math.sqrt(2.8 * 2.8 - d2); if (t > 0 && t < best) { best = t; HIT.type = 'heli'; HIT.t = t; HIT.obj = heli; } }
      }
    }
    if (G.air) {
      const j = G.air.rayHit(ox, oy, oz, dx, dy, dz, best, ignoreVeh);
      if (j) { best = j.t; HIT.type = 'jet'; HIT.t = j.t; HIT.obj = j.jet; }
    }
    const chars = this.allChars();
    for (const c of chars) {
      if (c === ignoreChar || c.vehicle) continue;
      const lying = c.isDown;
      const cx = c.pos.x - ox, cz = c.pos.z - oz;
      if (cx * cx + cz * cz > (best + 2) ** 2) continue;
      const t = lying ? rayCylinder(ox, oy, oz, dx, dy, dz, c.pos.x, c.pos.z, 0.7, c.pos.y - 0.1, c.pos.y + 0.45, best)
        : rayCylinder(ox, oy, oz, dx, dy, dz, c.pos.x, c.pos.z, 0.36, c.pos.y, c.pos.y + 1.85, best);
      if (t >= 0 && t < best) { best = t; HIT.type = 'char'; HIT.t = t; HIT.obj = c; }
    }
    if (!HIT.type) return null;
    HIT.t = best;
    HIT.x = ox + dx * best; HIT.y = oy + dy * best; HIT.z = oz + dz * best;
    return HIT;
  }

  muzzlePos(ch, out) {
    const s = Math.sin(ch.yaw), c = Math.cos(ch.yaw);
    const rx = -c, rz = s;
    out.set(ch.pos.x + s * 0.55 + rx * 0.2, ch.pos.y + 1.42, ch.pos.z + c * 0.55 + rz * 0.2);
    // realistic bodies: the shot leaves the gun's own muzzle (posed by the animation) when it is where it should be
    const w = ch.weaponObj;
    if (ch.body3 && w && w.userData.muzzle && ch.mesh.visible && ch.mesh.parent) {
      _mz.set(0, 0, w.userData.muzzle).applyMatrix4(w.matrixWorld);
      if (_mz.distanceToSquared(out) < 0.8) out.copy(_mz);
    }
    return out;
  }

  // choose auto-aim target for player
  autoTarget(fromChar, maxDist = 32, cone = 0.55, yaw = G.cam.yaw, extras = false) {
    let best = null, bs = Infinity;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cc = Math.cos(cone);
    const blocked = (d, dx, dz) => G.city.grid.raycast(fromChar.pos.x, fromChar.pos.y + 1.4, fromChar.pos.z, dx / d, 0, dz / d, d, (b) => b.kind === 'building' || b.kind === 'container');
    for (const c of this.allChars()) {
      if (c === fromChar || !c.alive || c.vehicle) continue;
      const dx = c.pos.x - fromChar.pos.x, dz = c.pos.z - fromChar.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > maxDist || d < 0.5) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot < cc) continue;
      if (blocked(d, dx, dz)) continue;
      // threats first: cops while wanted, gangsters and anyone fighting back
      const threat = (c.isCop && G.police && G.police.stars > 0) || (c.ai && c.ai.hostile) || c.mission;
      const score = d * (2 - dot) * (threat ? 0.45 : c.isCop ? 0.7 : 1) * (c.isDown ? 3 : 1);
      if (score < bs) { bs = score; best = c; }
    }
    if (best || !extras) return best;
    // touch play has no free aim: also lock onto the police helicopter and chase targets
    const h = G.police && G.police.heli;
    if (h && h.alive) {
      const dx = h.pos.x - fromChar.pos.x, dz = h.pos.z - fromChar.pos.z, d = Math.hypot(dx, dz);
      if (d < 90 && (d < 8 || (dx * fx + dz * fz) / d > Math.cos(Math.max(cone, 1.0)))) return { pos: { x: h.pos.x, y: h.pos.y - 1.25, z: h.pos.z }, isDown: false };
    }
    for (const v of G.vehicles) {
      if (!v.autoTarget || !v.alive || v === (G.player && G.player.vehicle)) continue;
      const dx = v.pos.x - fromChar.pos.x, dz = v.pos.z - fromChar.pos.z, d = Math.hypot(dx, dz);
      if (d > maxDist * 1.3 || d < 1 || (dx * fx + dz * fz) / d < cc || blocked(d, dx, dz)) continue;
      return { pos: { x: v.pos.x, y: v.pos.y - 0.4, z: v.pos.z }, isDown: false };
    }
    return null;
  }

  playerFire(P) {
    const ch = P.char, id = P.cur, w = WEAPONS[id];
    const m = this.muzzlePos(ch, _o);
    let tx, ty, tz;
    if (P.aiming) {
      // aim through camera center
      const cam = G.camera;
      cam.getWorldDirection(_d);
      const h = this.raycast(cam.position.x, cam.position.y, cam.position.z, _d.x, _d.y, _d.z, 200, ch, null);
      const t = h ? h.t : 200;
      tx = cam.position.x + _d.x * t; ty = cam.position.y + _d.y * t; tz = cam.position.z + _d.z * t;
    } else {
      // touch: aim where the hero is heading when moving, else where the camera looks
      const tm = G.touchMode;
      const moving = Math.hypot(ch.vel.x, ch.vel.z) > 1.2;
      const target = tm ? this.autoTarget(ch, 42, 0.8, moving ? ch.yaw : G.cam.yaw, true) : this.autoTarget(ch);
      if (target) {
        tx = target.pos.x; ty = target.pos.y + (target.isDown ? 0.2 : 1.25); tz = target.pos.z;
        ch.yaw = Math.atan2(tx - ch.pos.x, tz - ch.pos.z);
        this.muzzlePos(ch, m);
      } else {
        tx = m.x + Math.sin(ch.yaw) * 50; ty = m.y - 0.3; tz = m.z + Math.cos(ch.yaw) * 50;
      }
    }
    this.fireFrom(m.x, m.y, m.z, tx, ty, tz, id, ch, null, 1);
    if (G.cam) G.cam.shake(id === 'shotgun' || id === 'sniper' ? 0.18 : id === 'rpg' || id === 'grenade' ? 0.25 : id === 'minigun' ? 0.08 : 0.05);
    if (G.police) G.police.crime('gunfire', ch.pos.x, ch.pos.z);
  }

  driveByFire(P) {
    const v = P.vehicle, id = P.cur;
    const cam = G.camera;
    cam.getWorldDirection(_d);
    let tx, ty, tz;
    // touch: lock onto the nearest threat around the car instead of the camera centre
    const tgt = G.touchMode ? this.autoTarget({ pos: v.pos }, 36, 1.45, G.cam.yaw, true) : null;
    if (tgt) {
      tx = tgt.pos.x; ty = tgt.pos.y + (tgt.isDown ? 0.2 : 1.25); tz = tgt.pos.z;
      const L = Math.hypot(tx - v.pos.x, tz - v.pos.z) || 1;
      _d.set((tx - v.pos.x) / L, 0, (tz - v.pos.z) / L);
    }
    // fire from window on the side the shot goes
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    const rx = -c, rz = s;
    const side = (_d.x * rx + _d.z * rz) > 0 ? 1 : -1;
    const ox = v.pos.x + rx * side * (v.t.w / 2 + 0.25), oz = v.pos.z + rz * side * (v.t.w / 2 + 0.25);
    const oy = v.pos.y + 1.2;
    if (!tgt) {
      const h = this.raycast(cam.position.x, cam.position.y, cam.position.z, _d.x, _d.y, _d.z, 150, P.char, v);
      const t = h ? h.t : 150;
      tx = cam.position.x + _d.x * t; ty = cam.position.y + _d.y * t; tz = cam.position.z + _d.z * t;
    }
    this.fireFrom(ox, oy, oz, tx, ty, tz, id, P.char, v, 1.4);
    if (G.police) G.police.crime('gunfire', v.pos.x, v.pos.z);
  }

  // generic shot (used by player and NPCs). accuracyMul scales spread
  fireFrom(ox, oy, oz, tx, ty, tz, id, shooter, ignoreVeh, accMul = 1, dmgMul = 1) {
    const w = WEAPONS[id];
    let dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const L = Math.hypot(dx, dy, dz) || 1;
    dx /= L; dy /= L; dz /= L;
    if (G.effects && !w.laser) G.effects.muzzle(ox, oy, oz, dx, dz, id === 'shotgun' || id === 'rpg' || id === 'minigun' || id === 'sniper');
    if (G.audio) G.audio.shot(id, ox, oz, shooter && shooter.isPlayer);
    if (w.rocket) { this.launchRocket(ox, oy, oz, dx, dy, dz, shooter); return; }
    if (w.lob) { this.launchGrenade(ox, oy, oz, dx, dy, dz, shooter, ignoreVeh); return; }
    const n = w.pellets || 1;
    for (let i = 0; i < n; i++) {
      const sp = w.spread * accMul;
      let ex = dx + (Math.random() - 0.5) * 2 * sp, ey = dy + (Math.random() - 0.5) * 2 * sp, ez = dz + (Math.random() - 0.5) * 2 * sp;
      const l = Math.hypot(ex, ey, ez); ex /= l; ey /= l; ez /= l;
      const h = this.raycast(ox, oy, oz, ex, ey, ez, w.range, shooter, ignoreVeh);
      const t = h ? h.t : w.range;
      const hx = ox + ex * t, hy = oy + ey * t, hz = oz + ez * t;
      if (w.laser && G.effects) {
        // a solid beam of light plus a scorch at the end
        for (let k = 0, n = Math.min(40, Math.ceil(t / 2)); k < n; k++) { const f = k / n; G.effects.add.add(ox + ex * t * f, oy + ey * t * f, oz + ez * t * f, 0, 0, 0, 0.09, 0.32, 0.12, 1, 0.25, 0.75, 0.2, 0.9, 1, 1); }
        G.effects.add.add(hx, hy, hz, 0, 0.6, 0, 0.3, 1.4, 0.3, 1, 0.4, 0.9, 0.3, 0.9, 1, 1);
        G.effects.flashLight(hx, hy, hz, 2.5, 0.06, 0xff4ad8);
      } else if (G.effects && (i === 0 || Math.random() < 0.4)) G.effects.tracer(ox, oy, oz, hx, hy, hz);
      if (!h) continue;
      const WL = G.ach && G.ach.p.wlvl;
      const dmg = w.damage * dmgMul * (shooter && shooter.isPlayer && WL && WL[id] ? 1 + (WL[id] - 1) * 0.1 : 1);
      if (w.laser) this.explosion(hx, hy + 0.2, hz, shooter, ignoreVeh, 2.2, 45);
      if (h.type === 'char') {
        const c = h.obj;
        const head = !c.isDown && hy > c.pos.y + 1.55;
        c.hurt(dmg * (head ? 2.2 : 1), shooter, 'bullet');
        if (G.effects) G.effects.blood(hx, hy, hz, 4);
        if (!c.alive && !c.fall) c.knockdown(ex * 3, 1.5, ez * 3);
        else if (!c.alive && c.fall) { c.vel.x += ex * 1.5; c.vel.z += ez * 1.5; }
        if (id === 'shotgun' && c.alive && Math.random() < 0.25) c.knockdown(ex * 4, 2, ez * 4);
      } else if (h.type === 'heli') {
        h.obj.hurt(dmg, shooter);
        if (G.effects) G.effects.impact(hx, hy, hz, 'metal');
      } else if (h.type === 'jet') {
        h.obj.damage(dmg, shooter, 'bullet');
        if (G.effects) G.effects.impact(hx, hy, hz, 'metal');
      } else if (h.type === 'vehicle') {
        const v = h.obj;
        v.damage(dmg * 1.5, shooter, 'bullet');
        if (G.effects) G.effects.impact(hx, hy, hz, 'metal');
        if (v.driver && !v.driver.isPlayer && v.driver.ai && v.driver.ai.shotAt) v.driver.ai.shotAt(shooter);
        if (Math.random() < 0.15 && G.audio) G.audio.ricochet(hx, hz);
      } else {
        if (G.effects) G.effects.impact(hx, hy, hz, h.obj && (h.obj.kind === 'prop' || h.obj.kind === 'pump') ? 'metal' : 'stone');
        if (h.obj && h.obj.onShot) h.obj.onShot(dmg, shooter, hx, hy, hz); // fuel pumps and other shootable scenery
      }
    }
    // panic nearby peds
    if (G.pedSys) G.pedSys.panicAt(ox, oz, 28, shooter);
  }

  punch(ch, P) {
    ch.punchT = 0; ch.punchN = (ch.punchN || 0) + 1;
    if (G.audio) G.audio.whoosh();
    // find target in front
    let best = null, bd = 1.7;
    const fx = Math.sin(ch.yaw), fz = Math.cos(ch.yaw);
    for (const c of this.allChars()) {
      if (c === ch || !c.alive || c.vehicle) continue;
      const dx = c.pos.x - ch.pos.x, dz = c.pos.z - ch.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > bd || (dx * fx + dz * fz) / (d || 1) < 0.3) continue;
      bd = d; best = c;
    }
    if (best) {
      later(0.14, () => { // (game time: lands the same in slow motion, while paused and in the test simulation)
        if (!best.alive) return;
        best.hurt(WEAPONS.fists.damage + Math.random() * 6, ch, 'melee');
        if (G.audio) G.audio.punch(best.pos.x, best.pos.z);
        if (Math.random() < 0.3 || !best.alive) best.knockdown(fx * 3, 1.5, fz * 3);
        else { best.vel.x += fx * 2; best.vel.z += fz * 2; }
        if (G.pedSys) G.pedSys.panicAt(ch.pos.x, ch.pos.z, 10, ch);
        if (P && G.police) G.police.crime('assault', best.pos.x, best.pos.z, best.isCop ? 2 : 0);
      });
    }
  }

  // grenade launcher: a lobbed round that bursts on impact
  launchGrenade(x, y, z, dx, dy, dz, owner, ignoreVeh) {
    if (!this.grenGeo) { this.grenGeo = new THREE.SphereGeometry(0.11, 8, 6); this.grenMat = new THREE.MeshLambertMaterial({ color: 0x3d4a2a }); }
    const m = new THREE.Mesh(this.grenGeo, this.grenMat);
    m.position.set(x, y, z);
    this.scene.add(m);
    const sp = 42;
    (this.grenades || (this.grenades = [])).push({ m, x, y, z, vx: dx * sp, vy: dy * sp + 4, vz: dz * sp, life: 4, owner, ignoreVeh });
  }
  updateGrenades(dt) {
    const L = this.grenades; if (!L) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const g = L[i];
      g.life -= dt; g.vy -= 14 * dt;
      const sp = Math.hypot(g.vx, g.vy, g.vz), step = sp * dt;
      const h = this.raycast(g.x, g.y, g.z, g.vx / sp, g.vy / sp, g.vz / sp, step, g.owner, g.ignoreVeh);
      if (G.effects && Math.random() < 0.6) G.effects.smoke(g.x, g.y, g.z, 0.7, 0.25);
      if (h || g.life <= 0 || g.y < G.city.groundHeight(g.x, g.z) - 0.2) {
        const ex = h ? h.x : g.x, ey = h ? h.y : g.y, ez = h ? h.z : g.z;
        this.scene.remove(g.m); L.splice(i, 1);
        this.explosion(ex, ey + 0.2, ez, g.owner, null, 7, WEAPONS.grenade.damage);
        continue;
      }
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      g.m.position.set(g.x, g.y, g.z);
    }
  }

  launchRocket(x, y, z, dx, dy, dz, owner) {
    const m = new THREE.Mesh(this.rocketGeo, this.rocketMat);
    m.position.set(x, y, z);
    m.lookAt(x + dx, y + dy, z + dz);
    this.scene.add(m);
    this.rockets.push({ m, x, y, z, dx, dy, dz, sp: 55, life: 4, owner });
  }

  explosion(x, y, z, attacker, source, radius = 8, damage = 220) {
    if (G.effects) G.effects.explosion(x, y, z, radius / 8);
    if (G.life) G.life.blast(x, y, z, radius, attacker);
    if (G.audio) G.audio.explosion(x, z);
    if (G.cam && G.player) {
      const d = Math.hypot(G.player.pos.x - x, G.player.pos.z - z);
      G.cam.shake(clamp(1.2 - d / 60, 0, 1.2));
    }
    for (const c of this.allChars()) {
      const dx = c.pos.x - x, dz = c.pos.z - z, dy = c.pos.y + 1 - y;
      const d = Math.hypot(dx, dy, dz);
      if (d > radius) continue;
      const f = 1 - d / radius;
      const l = Math.hypot(dx, dz) || 1;
      c.knockdown((dx / l) * 9 * f, 4 + 6 * f, (dz / l) * 9 * f);
      c.hurt(damage * f * 1.2, attacker, 'explosion');
    }
    if (G.player && G.player.vehicle) {
      const v = G.player.vehicle;
      const d = Math.hypot(v.pos.x - x, v.pos.z - z);
      if (d < radius && v !== source) G.player.char.hurt(0, attacker, 'explosion');
    }
    for (const v of G.vehicles) {
      if (v === source) continue;
      const dx = v.pos.x - x, dz = v.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius * 1.2) continue;
      const f = 1 - d / (radius * 1.2);
      v.damage(damage * 3.2 * f, attacker, 'explosion');
      // a heavy blast right on top destroys even trucks and armour
      if (damage >= 500 && d < radius * 0.4 && v.alive) v.damage(v.health + 300, attacker, 'explosion');
      const l = d || 1;
      v.vel.x += (dx / l) * 9 * f; v.vel.z += (dz / l) * 9 * f;
      v.vel.y = Math.max(v.vel.y, 5 * f); v.airborne = true;
      v.yawRate += (Math.random() - 0.5) * 4 * f;
      v.wake();
    }
    const heli = G.police && G.police.heli;
    if (heli && heli.alive && Math.hypot(heli.pos.x - x, heli.pos.y - y, heli.pos.z - z) < radius * 1.3) heli.hurt(damage * 2, attacker);
    if (G.air) for (const j of G.air.jets) {
      if (j === source || !j.alive) continue;
      const d = Math.hypot(j.pos.x - x, j.pos.y - y, j.pos.z - z);
      if (d < radius * 1.3) j.damage(damage * 3 * (1 - d / (radius * 1.3)), attacker, 'explosion');
    }
    if (G.props) for (const it of G.props.items) {
      if (!it.alive || !it.knock) continue;
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < radius) G.props.knock(it, (it.x - x) / (d || 1), (it.z - z) / (d || 1), 10);
    }
    if (G.pedSys) G.pedSys.panicAt(x, z, 60, attacker);
    if (attacker && attacker.isPlayer && G.police) G.police.crime('explosion', x, z);
  }

  // ---------------------------------------------------------------- pickups
  initPickups() {
    const R = new RNG(4242);
    const city = G.city;
    const spots = [];
    const pickG = (pred) => city.groups.filter((g) => g.kind === 'block' && pred(g));
    const center = (g) => ({ x: (g.lot.x0 + g.lot.x1) / 2 + R.range(-4, 4), z: g.lot.z0 + 1.5 });
    const defs = [
      ['pistol', 36, (g) => g.d === 'M'], ['pistol', 36, (g) => g.d === 'O'], ['pistol', 36, (g) => g.d === 'R'],
      ['smg', 96, (g) => g.d === 'D'], ['smg', 96, (g) => g.d === 'I'], ['shotgun', 12, (g) => g.d === 'PORT'],
      ['shotgun', 12, (g) => g.d === 'N'], ['rpg', 3, (g) => g.d === 'PORT'],
      ['health', 100, (g) => g.d === 'M'], ['health', 100, (g) => g.d === 'R'], ['health', 100, (g) => g.d === 'D'],
      ['armor', 100, (g) => g.d === 'O'], ['armor', 100, (g) => g.d === 'I'], ['health', 100, (g) => g.d === 'B'],
    ];
    for (const [id, amount, pred] of defs) {
      const gs = pickG(pred); if (!gs.length) continue;
      const g = R.pick(gs);
      const p = center(g);
      spots.push({ id, amount, x: p.x, z: p.z });
    }
    if (city.places.park) spots.push({ id: 'pistol', amount: 36, x: city.places.park.x + 8, z: city.places.park.z + 8 });
    spots.push({ id: 'smg', amount: 96, x: -470, z: 120 });
    for (const s of spots) this.addPickup(s.id, s.amount, s.x, s.z, 60);
    // collectible neon tokens
    for (const t of city.tokens) {
      if (G.save && G.save.tokens && G.save.tokens.includes(t.id)) continue;
      this.addPickup('token', t.id, t.x, t.z, -1, t.y);
    }
  }

  pickupMesh(id) {
    const g = new THREE.Group();
    if (WEAPONS[id] && id !== 'fists') {
      const w = weaponMesh(id); w.scale.setScalar(2.2); w.rotation.y = Math.PI / 2; g.add(w);
    } else if (id === 'health') {
      const m = new THREE.MeshLambertMaterial({ color: 0x2ecc71, emissive: 0x0c4020 });
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.2), m), new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), m));
    } else if (id === 'armor') {
      const m = new THREE.MeshLambertMaterial({ color: 0x3a86ff, emissive: 0x0c1c40 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 0.18), m); g.add(b);
    } else if (id === 'money') {
      const m = new THREE.MeshLambertMaterial({ color: 0x5bd16a, emissive: 0x144020 });
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.25), m));
    } else if (id === 'token') {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.3, 1.2), toneMapped: false });
      g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), m));
      const m2 = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.8, 2.2), toneMapped: false, wireframe: true });
      g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.8, 0), m2));
    }
    const col = id === 'health' ? 0x2ecc71 : id === 'armor' ? 0x3a86ff : id === 'token' ? 0xff2e88 : id === 'money' ? 0x7CFC8A : 0xffd23f;
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.position.y = -0.95;
    g.add(ring);
    return g;
  }

  addPickup(id, amount, x, z, respawn = 60, yOff = 0) {
    const y = G.city.groundHeight(x, z) + 1.0 + yOff;
    const mesh = this.pickupMesh(id);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    const p = { id, amount, x, y, z, mesh, respawn, takenAt: -1, active: true };
    this.pickups.push(p);
    return p;
  }

  dropMoney(x, z, amount) {
    const p = this.addPickup('money', amount, x + (Math.random() - 0.5), z + (Math.random() - 0.5), -1);
    p.mesh.position.y -= 0.6; p.y -= 0.6;
    p.expire = G.time + 30;
  }

  update(dt) {
    this.updateGrenades(dt);
    // rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      // guided missiles steer toward their target
      if (r.target) {
        const T = r.target;
        if (!T.alive || T.wreck) r.target = null;
        else {
          let tx = T.pos.x - r.x, ty = T.pos.y + (T.tp ? 1.0 : 0) - r.y, tz = T.pos.z - r.z;
          const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
          const k = Math.min(1, (r.turn || 2) * dt);
          r.dx += (tx - r.dx) * k; r.dy += (ty - r.dy) * k; r.dz += (tz - r.dz) * k;
          const l = Math.hypot(r.dx, r.dy, r.dz) || 1; r.dx /= l; r.dy /= l; r.dz /= l;
          r.m.lookAt(r.x + r.dx, r.y + r.dy, r.z + r.dz);
        }
      }
      const step = r.sp * dt;
      const h = this.raycast(r.x, r.y, r.z, r.dx, r.dy, r.dz, step, r.owner, r.ignoreVeh || (r.owner && r.owner.vehicle));
      if (G.effects) {
        if (r.big) { for (let k = 0; k < 3; k++) { const f = k / 3; G.effects.smoke(r.x + r.dx * step * f, r.y + r.dy * step * f, r.z + r.dz * step * f, 0.82, 1.1); } }
        else G.effects.smoke(r.x, r.y, r.z, 0.75, 0.35);
        G.effects.add.add(r.x, r.y, r.z, 0, 0, 0, 0.08, r.big ? 1.1 : 0.6, 0.2, 1, 0.8, 0.4, 1, 0.4, 0.1, 1);
      }
      if (h || r.life <= 0 || r.y < -1) {
        const ex = h ? h.x : r.x, ey = h ? h.y : r.y, ez = h ? h.z : r.z;
        this.scene.remove(r.m);
        this.rockets.splice(i, 1);
        this.explosion(ex, ey, ez, r.owner, null, r.rad || 9, r.dmg || 320);
        continue;
      }
      r.x += r.dx * step; r.y += r.dy * step; r.z += r.dz * step;
      r.m.position.set(r.x, r.y, r.z);
    }
    // pickups
    const P = G.player;
    const t = G.time;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.expire && t > p.expire) { this.scene.remove(p.mesh); this.pickups.splice(i, 1); continue; }
      if (!p.active) {
        if (p.respawn > 0 && t - p.takenAt > p.respawn) { p.active = true; p.mesh.visible = true; }
        continue;
      }
      p.mesh.rotation.y += dt * 1.8;
      p.mesh.position.y = p.y + Math.sin(t * 2.5 + p.x) * 0.12;
      if (!P || P.state !== 'playing') continue;
      const pp = P.pos;
      const reach = P.vehicle ? 2.8 : 1.4;
      if (Math.abs(pp.x - p.x) < reach && Math.abs(pp.z - p.z) < reach && Math.abs(pp.y + 1 - p.y) < 2.5) {
        if (this.take(p)) {
          p.active = false; p.takenAt = t; p.mesh.visible = false;
          if (p.respawn < 0) { this.scene.remove(p.mesh); this.pickups.splice(i, 1); }
        }
      }
    }
  }

  take(p) {
    const P = G.player;
    const hud = G.hud;
    if (WEAPONS[p.id]) {
      if (P.vehicle && p.id !== 'pistol' && p.id !== 'smg') return false;
      P.giveWeapon(p.id, p.amount);
      if (hud) hud.notify(`אספת: <b>${WEAPONS[p.id].name}</b>`);
    } else if (p.id === 'health') {
      if (P.char.health >= 100) return false;
      P.char.health = 100;
      if (hud) hud.notify('בריאות מלאה');
    } else if (p.id === 'armor') {
      if (P.char.armor >= 100) return false;
      P.char.armor = 100;
      if (hud) hud.notify('שכפ״ץ');
    } else if (p.id === 'money') {
      P.addMoney(p.amount);
    } else if (p.id === 'token') {
      if (!G.save.tokens) G.save.tokens = [];
      G.save.tokens.push(p.amount);
      G.stats.tokens = G.save.tokens.length;
      P.addMoney(250);
      if (hud) hud.bigMessage('אסימון ניאון!', `${G.save.tokens.length} / ${G.city.tokens.length}`, 'token');
      if (G.save.tokens.length === G.city.tokens.length) { P.addMoney(5000); if (hud) hud.notify('אספת את כל האסימונים! בונוס $5,000'); }
      if (G.game) G.game.saveGame(true);
    }
    if (G.audio) G.audio.pickup();
    return true;
  }
}
