// The player: on-foot controller, vehicle entry/exit, driving input, weapons inventory
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { Character, OUTFITS } from './character.js';
import { clamp, damp, dampAngle, rng } from './utils.js';
import { WEAPONS, WEAPON_ORDER } from './weapons.js';

// the player's own appearance choices (phone › character), layered over the outfit
function appearance() {
  const a = (G.ach && G.ach.p.app) || {}, L = {};
  if (a.build) L.build = a.build;
  if (a.skin) L.skin = a.skin;
  if (a.hairStyle) L.hairStyle = a.hairStyle;
  if (a.hair) { L.hair = a.hair; if (L.beard !== null) L.beard = a.hair; }
  if (a.beardStyle === 'none') L.beard = null; else if (a.beardStyle) { L.beardStyle = a.beardStyle; L.beard = a.hair || '#1c1410'; }
  if (a.glasses === 'reading') { L.glasses = '#1a1a1a'; L.glassesStyle = 'reading'; } else if (a.glasses === 'sun') { L.glasses = '#111111'; L.glassesStyle = 'sun'; }
  if (a.hat) { L.hat = a.hat; L.cap = a.hat === 'fedora' ? '#2b2118' : '#1d3557'; }
  if (a.acc === 'none') L.watch = null;
  else if (a.acc === 'chain') L.necklace = '#d4af37';
  else if (a.acc === 'backpack') L.backpack = '#1d3557';
  else if (a.acc === 'bag') L.bag = '#5c4033';
  else if (a.acc === 'headphones') L.headphones = '#111111';
  const SH = { sneakers: ['sneakers', '#f2f2f2'], dark: ['sneakers', '#1a1a1a'], dress: ['dress', '#0d0d0d'], boots: ['boots', '#4a3424'], sandals: ['sandals', '#6b4a2f'] }[a.shoes];
  if (SH) { L.shoeStyle = SH[0]; L.shoes = SH[1]; }
  return L;
}
const LOOK = { tpl: 'hero_casual', tint: false, gender: 'm', age: 'adult', build: 'athletic', skin: '#e0ac85', hair: '#1c1410', eye: '#4b3621', shirt: '#26262b', top: 'jacket', jacket: '#26262b', pants: '#2b4a7a', bottom: 'jeans', shoes: '#f2f2f2', shoeStyle: 'sneakers', hairStyle: 'sidepart', sleeves: 'long', scale: 1.0, watch: '#111111', beard: '#1c1410', beardStyle: 'stubble' };

export class Player {
  constructor() {
    this.char = new Character(LOOK, { kind: 'player', health: 100 });
    this.char.isPlayer = true;
    this.char.addTo(G.scene);
    this.char.onHurt = (amt, attacker, type) => {
      if (G.hud) G.hud.damageFlash(Math.min(1, amt / 30));
    };
    this.char.onDeath = () => this.onDeath();
    // super-jump landing: shockwave that knocks people over
    this.char.onSuperLand = (v) => {
      const c = this.char;
      if (G.effects) { G.effects.dust(c.pos.x, c.pos.y, c.pos.z, 18); G.effects.add.add(c.pos.x, c.pos.y + 0.2, c.pos.z, 0, 0, 0, 0.35, 0.5, 6, 0.8, 0.9, 1, 0.4, 0.6, 1, 0.6); }
      if (G.cam) G.cam.shake(Math.min(0.8, v / 40));
      if (G.audio) G.audio.thud(c.pos.x, c.pos.z, 0.9);
      if (G.pedSys) for (const p of G.pedSys.peds) {
        const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, d = Math.hypot(dx, dz);
        if (d < 7 && d > 0.3 && p.alive && !p.vehicle) p.knockdown((dx / d) * 6, 3, (dz / d) * 6);
      }
    };
    this.money = 250;
    this.vehicle = null;
    this.ammo = { fists: Infinity };
    this.clip = { fists: Infinity };
    this.cur = 'fists';
    this.aiming = false;
    this.fireCd = 0; this.reloadT = 0;
    this.state = 'playing';
    this.stateT = 0;
    this.lastVehicle = null;
    this.enterT = 0; this.enterV = null;
    this.ownedCars = new Set();
    this.taxi = null;
    this.aircraft = null;
    this.mstick = { x: 0, y: 0 };
  }
  get pos() { return this.vehicle ? this.vehicle.pos : this.char.pos; }
  get alive() { return this.char.alive; }
  get speed() { return this.aircraft ? this.aircraft.speed : this.vehicle ? Math.abs(this.vehicle.speed) : Math.hypot(this.char.vel.x, this.char.vel.z); }

  spawn(x, z, yaw = 0) {
    const c = this.char;
    c.pos.set(x, G.city.groundHeight(x, z), z);
    c.vel.set(0, 0, 0); c.yaw = yaw;
    c.alive = true; c.health = 100; c.fall = null; c.lying = 0; c.vehicle = null; c.inWater = false;
    c.mesh.visible = true;
    this.vehicle = null;
    if (this.aircraft) { this.aircraft.driver = null; this.aircraft = null; }
    c.chute = false;
    this.state = 'playing';
    G.cam.yaw = yaw; G.cam.pitch = 0.15; G.cam.deathSpin = 0;
    G.cam.snapBehind();
  }

  setOutfit(id) {
    const o = OUTFITS.find((x) => x.id === id) || OUTFITS[0];
    // v3 realistic body: the outfit is a template of the hero (same face and body in every outfit) + the phone's
    // appearance choices (raw, applied by the body); the classic body reads the v2 look fields
    this.char.setLook({ ...LOOK, ...o.look, ...appearance(), tpl: o.tpl || LOOK.tpl, tint: false, app: (G.ach && G.ach.p.app) || {}, hatOutfit: !!o.hatOutfit, hasBag: !!o.hasBag, cape: o.look.cape || null });
    this.outfit = o.id;
    if (G.ach) { G.ach.p.outfit = o.id; G.ach.dirty(); if (o.look.cape) G.ach.event('hero'); }
  }

  giveWeapon(id, ammo) {
    const w = WEAPONS[id];
    if (!(id in this.ammo)) { this.ammo[id] = 0; this.clip[id] = 0; }
    this.ammo[id] = Math.min(w.maxAmmo || 999, this.ammo[id] + ammo);
    if (this.clip[id] === 0) this.reloadInstant(id);
    if (this.cur === 'fists' || !this.hasAmmo(this.cur)) this.switchTo(id);
  }
  hasAmmo(id) { return id === 'fists' || (this.ammo[id] || 0) + (this.clip[id] || 0) > 0; }
  reloadInstant(id) {
    const w = WEAPONS[id]; if (!w || !w.mag) return;
    const need = w.mag - this.clip[id];
    const take = Math.min(need, this.ammo[id]);
    this.clip[id] += take; this.ammo[id] -= take;
  }
  switchTo(id) {
    if (!this.hasAmmo(id)) return;
    this.cur = id; this.reloadT = 0;
    this.char.setWeapon(id);
    if (G.hud) G.hud.weaponChanged();
  }
  cycleWeapon(dir) {
    const owned = WEAPON_ORDER.filter((id) => this.hasAmmo(id));
    let i = owned.indexOf(this.cur);
    i = (i + dir + owned.length) % owned.length;
    this.switchTo(owned[i]);
    if (G.audio) G.audio.ui('tick');
  }

  update(dt) {
    this.fireCd -= dt;
    if (this.state === 'dead' || this.state === 'busted') {
      this.stateT += dt;
      this.char.physics(dt);
      if (this.stateT > 4.5 && G.game) G.game.respawnAfter(this.state);
      return;
    }
    if (this.state !== 'playing') { this.char.vel.x *= 0.8; this.char.vel.z *= 0.8; this.char.physics(dt); return; }
    if (this.aircraft) this.updateFlying(dt);
    else if (this.vehicle) this.updateDriving(dt); else this.updateOnFoot(dt);
  }

  updateOnFoot(dt) {
    const c = this.char, inp = G.input, pw = G.powers;
    if (this.seat) {
      // sitting on a bench / café chair / bar stool: rest a while; F, jump or moving stands up
      const s = this.seat;
      if (c.fall || !c.alive || (pw && pw.flying) || Math.hypot(c.pos.x - s.x, c.pos.z - s.z) > 1.5) { this.standUp(true); } // knocked off, or moved away (teleport / respawn)
      else {
        c.vel.set(0, 0, 0); c.grounded = true;
        c.pos.set(s.x, G.city.groundHeight(s.x, s.z) + (s.h - 0.46), s.z);
        c.yaw = s.yaw; c.act = 'sit'; c.actVar = 0;
        this.aiming = false; c.aim = 0;
        this.seatT += dt;
        if (c.health < 100) c.health = Math.min(100, c.health + dt * 2.5);
        if ((s.kind === 'cafe' || s.kind === 'bar' || s.kind === 'beach') && !this.served && this.seatT > 5) {
          this.served = true;
          c.health = Math.min(100, c.health + 20);
          if (this.money >= 12) this.addMoney(-12);
          if (G.hud) G.hud.notify(s.kind === 'bar' ? 'הברמן הגיש לך משקה קר 🍹 (+20 בריאות)' : 'המלצר הביא לך קפה ☕ (+20 בריאות)', 3000);
        }
        if (this.seatT > 0.4 && (inp.hit('enter') || inp.hit('jump') || Math.abs(inp.moveX()) + Math.abs(inp.moveY()) > 0.45)) this.standUp();
        return;
      }
    }
    if (pw && pw.flying) { pw.updateFlight(dt); this.updateWeapons(dt, false); return; }
    if (c.levitate) {
      // carried by the saucer's beam; F on the way down changes your mind: the beam takes you back up
      const L = c.levitate, src = L.src;
      if (inp.hit('enter') && src && src.saucer && src.alive && !src.driver && src.board && L.t > 0.15) { this.enterJet(src); return; }
      this.aiming = false; c.aim = 0; c.physics(dt); return;
    }
    if (c.fall) { this.aiming = false; c.aim = 0; c.physics(dt); return; }
    if (pw && pw.fly && inp.hit('jump') && !c.inWater) { pw.takeOff(); return; }
    // weapon switching
    if (inp.hit('nextWeapon') || inp.wheel > 0) this.cycleWeapon(1);
    if (inp.hit('prevWeapon') || inp.wheel < 0) this.cycleWeapon(-1);
    for (let i = 1; i <= 10; i++) if (inp.hit('w' + i)) { const id = WEAPON_ORDER[i - 1]; if (id && this.hasAmmo(id)) this.switchTo(id); }
    if (!this.hasAmmo(this.cur)) this.switchTo('fists');

    const swim = c.inWater;
    this.aiming = !swim && (inp.mouseDown(2) || inp.gpAim()) && this.cur !== 'fists';
    const camYaw = G.cam.yaw;
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
    let mx = inp.moveX(), my = inp.moveY();
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const len = Math.hypot(dx, dz);
    if (len > 1) { dx /= len; dz /= len; }
    const fast = pw && pw.superSpeed;
    let speed = swim ? (fast ? 6 : 2.4) : this.aiming ? 2.3 : inp.down('sprint') ? (fast ? 26 : 7.2) : (fast ? 14 : 4.6);
    if (this.enterV) speed = 4.6;
    // auto-walk to car door
    if (this.enterV) {
      const v = this.enterV;
      this.enterT += dt;
      const d = v.doorPos();
      const ex = d.x - c.pos.x, ez = d.z - c.pos.z, el = Math.hypot(ex, ez);
      if (el < 0.7 || this.enterT > 1.4 || (Math.abs(mx) + Math.abs(my) > 0.5 && this.enterT > 0.2)) {
        if (el < 2.5 && v.alive && !v.wreck) this.enterVehicle(v);
        this.enterV = null;
      } else { dx = ex / el; dz = ez / el; }
    }
    const tvx = dx * speed, tvz = dz * speed;
    const acc = c.grounded ? (fast ? 22 : 12) : (fast ? 6 : 2.5);
    c.vel.x = damp(c.vel.x, tvx, acc, dt);
    c.vel.z = damp(c.vel.z, tvz, acc, dt);
    if (this.aiming) {
      c.yaw = dampAngle(c.yaw, camYaw, 20, dt);
      c.aimPitch = clamp(G.cam.pitch, -0.8, 0.9);
    } else if (Math.hypot(dx, dz) > 0.1) {
      c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 12, dt);
    }
    c.aim = damp(c.aim, this.aiming || this.fireHold > 0 ? 1 : 0, 14, dt);
    const sj = pw && pw.superJump;
    if (inp.hit('jump') && !c.grounded && !swim && !c.chute && c.vel.y < -8 && (!sj || this.airJump) && c.pos.y - G.city.groundHeight(c.pos.x, c.pos.z) > 14) {
      c.chute = true; if (G.audio) G.audio.whoosh(); if (G.hud) G.hud.notify('המצנח נפתח');
    } else if (inp.hit('jump') && !swim && !this.aiming) {
      if (c.grounded) { c.vel.y = sj ? 21 : 5.4; c.grounded = false; this.airJump = false; if (G.audio) G.audio.jump(); if (sj && G.effects) G.effects.dust(c.pos.x, c.pos.y, c.pos.z, 8); }
      else if (sj && !this.airJump) { this.airJump = true; c.vel.y = 15; if (G.effects) G.effects.add.add(c.pos.x, c.pos.y, c.pos.z, 0, -2, 0, 0.35, 0.4, 2.2, 0.6, 0.85, 1, 0.3, 0.5, 1, 0.7); }
    }
    // free diving with the underwater power: C / Ctrl down, Space up
    if (swim && pw && pw.underwater) {
      const down = inp.key('KeyC') || inp.key('ControlLeft') || inp.touch.btn.down, upk = inp.key('Space') || inp.touch.btn.up;
      if (down) c.dive = true;
      c.diveVy = down ? -4 : upk ? 4 : 0.3;
    } else c.dive = false;
    c.physics(dt);
    this.updateWeapons(dt, swim);
    // enter vehicle (or a parked fighter jet)
    if (inp.hit('enter') && !this.enterV && !(G.events && G.events.wantsF())) {
      const v = this.findEnterable(swim);
      const j = !v && G.air && c.grounded ? G.air.nearJet(c.pos) : null;
      if (v) { this.enterV = v; this.enterT = 0; }
      else if (j) this.enterJet(j);
      else { const st = this.findSeat(); if (st) this.sitDown(st); }
    }
  }

  // free seat within reach (benches, café chairs, bus stops, bar stools)
  findSeat() {
    const c = this.char;
    if (!G.life || !c.grounded || c.inWater || this.aiming) return null;
    let best = null, bd = 1.35;
    for (const o of G.life.nearSpots(c.pos.x, c.pos.z)) {
      if (o.type !== 'seat' || o.busy) continue;
      if (o.prop && o.prop.item && !o.prop.item.alive) continue;
      const d = Math.hypot(o.x - c.pos.x, o.z - c.pos.z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  sitDown(s) {
    this.seat = s; s.busy = this.char; this.seatT = 0; this.served = false;
    this.char.act = 'sit';
    if (G.audio) G.audio.ui('tick');
  }
  standUp(quiet) {
    const s = this.seat, c = this.char;
    this.seat = null;
    if (!s) return;
    if (s.busy === c) s.busy = null;
    c.act = null; c.actVar = 0;
    if (!quiet) { c.pos.x += Math.sin(s.yaw) * 0.7; c.pos.z += Math.cos(s.yaw) * 0.7; }
    c.pos.y = G.city.groundHeight(c.pos.x, c.pos.z);
  }

  updateWeapons(dt, swim) {
    const c = this.char, inp = G.input;

    // weapons
    this.fireHold = Math.max(0, (this.fireHold || 0) - dt);
    const w = WEAPONS[this.cur];
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) this.reloadInstant(this.cur);
    } else if (!swim) {
      const fire = inp.mouseDown(0) || inp.gpFire();
      const firePressed = inp.mouseHit(0) || (inp.gpFire() && !this._gpFirePrev);
      this._gpFirePrev = inp.gpFire();
      // touch: holding the fire button keeps firing every weapon at its own rate
      if ((w.auto || G.touchMode ? fire : firePressed) && this.fireCd <= 0) {
        if (this.cur === 'fists') { G.weapons.punch(this.char, this); this.fireCd = 1 / w.rate; }
        else if (this.clip[this.cur] > 0) {
          G.weapons.playerFire(this);
          if (!(G.powers && G.powers.infAmmo)) this.clip[this.cur]--;
          this.fireCd = 1 / (w.rate * this.rateMul(this.cur)); this.fireHold = 1.2;
          if (this.clip[this.cur] === 0 && this.ammo[this.cur] > 0) { this.reloadT = w.reload; if (G.audio) G.audio.reload(); }
        } else if (this.ammo[this.cur] > 0) { this.reloadT = w.reload; if (G.audio) G.audio.reload(); }
        else { if (G.audio) G.audio.ui('empty'); this.fireCd = 0.3; }
      }
      if (inp.hit('reload') && w.mag && this.clip[this.cur] < w.mag && this.ammo[this.cur] > 0) { this.reloadT = w.reload; if (G.audio) G.audio.reload(); }
    }
  }

  findEnterable(swim = false) {
    let best = null, bd = 5.5;
    for (const v of G.vehicles) {
      if (!v.alive || v.wreck || v.sinking > 0) continue;
      if (swim && !v.t.boat && !v.swimming) continue; // from the water only boats can be boarded
      if (v.t.sub && v.depth > 1.5) continue;
      const d0 = Math.hypot(v.pos.x - this.char.pos.x, v.pos.z - this.char.pos.z);
      if (d0 > v.t.l / 2 + 3) continue;
      const d = v.doorPos();
      const dd = Math.hypot(d.x - this.char.pos.x, d.z - this.char.pos.z);
      if (dd < bd) { bd = dd; best = v; }
    }
    return best;
  }

  enterVehicle(v) {
    const c = this.char;
    if (this.seat) this.standUp(true);
    if (v.driver && !v.driver.isPlayer) {
      const d = v.ejectDriver(false);
      if (d) {
        d.knockdown(Math.sin(v.yaw + Math.PI / 2) * 2.5, 2, Math.cos(v.yaw + Math.PI / 2) * 2.5);
        if (d.ai) d.ai.carjacked(this);
        if (G.police) G.police.crime('carjack', v.pos.x, v.pos.z, v.isPolice ? 2 : 1);
      }
    } else if (v.isPolice && G.police) G.police.crime('copcar', v.pos.x, v.pos.z);
    if (v.ai) { v.ai = null; }
    if (G.traffic) G.traffic.release(v);
    this.vehicle = v; v.driver = c; c.vehicle = v;
    c.enterAnim = { t: 0, side: 1 }; // duck in through the door
    v.parked = false; v.wake(); v.lastTouched = G.time;
    v.siren = false;
    c.vel.set(0, 0, 0);
    c.mesh.visible = !!v.tp.seat;
    c.dive = false;
    this.aiming = false;
    if (!this.ownedCars.has(v.id)) { this.ownedCars.add(v.id); G.stats.carsStolen++; }
    if (G.garage && G.garage.onEnter) G.garage.onEnter(v);
    this.lastVehicle = v;
    if (G.hud) G.hud.vehicleName(v.t.name);
    if (G.audio) { G.audio.door(); G.audio.enterVehicle(v); }
    G.cam.enterT = G.time; G.cam.lastVehicle = v; // the camera swings round behind the vehicle
    if (G.missions) G.missions.onEnterVehicle(v);
  }

  exitVehicle(forced = false) {
    const v = this.vehicle; if (!v) return;
    if (this.remoteVehicle) { this.endRemote(); return; }
    if (v.hover) { v.hover = false; v.airborne = true; }
    const c = this.char;
    const sp = Math.hypot(v.vel.x, v.vel.z);
    v.driver = null; this.vehicle = null; c.vehicle = null;
    v.lastTouched = G.time;
    v.input.throttle = 0; v.input.steer = 0; v.input.handbrake = false;
    v.siren = false;
    // find free side
    let d = v.doorPos(1), side = 1;
    if (G.city.grid.queryCircle(d.x, d.z, 0.4, []).some((b) => b.maxY > v.pos.y + 0.5)) { d = v.doorPos(-1); side = -1; }
    if (!forced && v.openDoorBriefly) v.openDoorBriefly(side, 0.9); // the door opens, the hero steps out, it shuts
    c.pos.set(d.x, v.pos.y + 0.1, d.z);
    if (v.t.boat || v.swimming) c.pos.y = Math.max(c.pos.y, WORLD.WATER_Y - 1.05); // surface next to the hull
    c.yaw = v.yaw + Math.PI / 2;
    c.mesh.visible = true;
    c.vel.set(0, 0, 0);
    c.enterAnim = null; c.exitAnim = v.tp && v.tp.seat ? 0 : 0.45; // rise out of the car
    if (sp > 8 && !forced) {
      const side = Math.sin(v.yaw + Math.PI / 2), sidez = Math.cos(v.yaw + Math.PI / 2);
      c.knockdown(v.vel.x * 0.6 + side * 3, 2.5, v.vel.z * 0.6 + sidez * 3);
      c.hurt(Math.min(25, sp * 0.6), null, 'fall');
    }
    if (G.audio) { G.audio.door(); G.audio.exitVehicle(); }
    if (G.missions) G.missions.onExitVehicle(v);
  }

  updateDriving(dt) {
    const v = this.vehicle, inp = G.input, c = this.char;
    if (!this.remoteVehicle) c.pos.copy(v.pos);
    if (!v.alive || v.sinking > 1.2) { if (this.remoteVehicle) { this.endRemote(); return; } this.exitVehicle(true); if (v.sinking > 0) { c.pos.y = -1; c.vel.y = 0; } return; }
    v.input.up = inp.key('Space') || !!inp.touch.btn.up;
    v.input.down = inp.key('KeyC') || inp.key('ControlLeft') || !!inp.touch.btn.down;
    v.input.boost = inp.down('sprint') || !!inp.touch.btn.boost;
    v.input.special = inp.keyHit('KeyG') || inp.touch.btn.special >= 2;
    v.input.throttle = inp.throttle();
    v.input.steer = clamp(inp.moveX(), -1, 1);
    v.input.handbrake = inp.down('handbrake');
    if (inp.hit('horn')) { if (v.isPolice || v.isEMS) v.siren = !v.siren; }
    v.horn = inp.down('horn') && !v.isPolice && !v.isEMS && !v.t.pedal;
    // the player's own car: indicators follow the steering at low speed
    v.signal = Math.abs(v.speed) < 14 && Math.abs(v.input.steer) > 0.5 ? (v.input.steer > 0 ? -1 : 1) : 0;
    if (inp.hit('enter')) { if (this.remoteVehicle) this.endRemote(); else this.exitVehicle(); return; }
    if (inp.hit('radio')) { if (G.audio) G.audio.nextStation(); }
    if (inp.hit('camera')) { G.cam.mode = (G.cam.mode + 1) % 3; }
    if (inp.hit('taxi') && v.key === 'taxi' && G.missions) G.missions.toggleTaxi();
    // drive-by shooting (pistol / smg)
    if (inp.hit('nextWeapon') || inp.wheel > 0) this.cycleWeapon(1);
    if (inp.hit('prevWeapon') || inp.wheel < 0) this.cycleWeapon(-1);
    const w = WEAPONS[this.cur];
    if (v.t.armed) {
      // gun boat: the deck cannon follows the camera aim
      if ((inp.mouseDown(0) || inp.gpFire()) && v.gunCd <= 0) v.fireGun(c);
    } else if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.reloadInstant(this.cur); }
    else if (w.driveBy && this.fireCd <= 0) {
      const fire = w.auto || G.touchMode ? (inp.mouseDown(0) || inp.gpFire()) : inp.mouseHit(0);
      if (fire && this.clip[this.cur] > 0) {
        G.weapons.driveByFire(this);
        if (!(G.powers && G.powers.infAmmo)) this.clip[this.cur]--;
        this.fireCd = 1 / (w.rate * this.rateMul(this.cur));
        if (this.clip[this.cur] === 0 && this.ammo[this.cur] > 0) this.reloadT = w.reload;
      }
    }
  }

  // weapon upgrades raise the fire rate (see the armory)
  rateMul(id) { const W = (G.ach && G.ach.p.wlvl) || (G.save && G.save.wlvl); const l = (W && W[id]) || 1; return 1 + (l - 1) * 0.08; }

  // ---------------------------------------------------------------- remote control (power)
  startRemote(v) {
    if (v.driver && !v.driver.isPlayer) { const d = v.ejectDriver(false); if (d && d.ai && d.ai.carjacked) d.ai.carjacked(this); }
    if (v.ai) v.ai = null;
    if (G.traffic) G.traffic.release(v);
    this.remoteVehicle = v; this.vehicle = v; v.driver = this.char;
    v.parked = false; v.wake(); v.lastTouched = G.time;
    this.char.vel.set(0, 0, 0);
    G.cam.yaw = v.yaw; G.cam.lastVehicle = v;
    if (G.hud) { G.hud.vehicleName('שלט רחוק · ' + v.t.name); G.hud.notify('<b class="c">שליטה מרחוק</b> — F חוזר לגוף', 3500); }
    if (G.audio) G.audio.enterVehicle(v);
  }
  endRemote() {
    const v = this.remoteVehicle; if (!v) return;
    this.remoteVehicle = null; this.vehicle = null;
    v.driver = null; v.input.throttle = 0; v.input.steer = 0; v.input.handbrake = true;
    G.cam.lastVehicle = null; G.cam.snapBehind();
    if (G.audio) G.audio.exitVehicle();
  }

  // ---------------------------------------------------------------- fighter jet
  enterJet(j, opts = {}) {
    const c = this.char;
    this.enterV = null;
    const from = c.pos.clone();
    const remote = !!(j.spec && j.spec.remote);
    this.aircraft = j; j.driver = c; c.vehicle = remote ? null : j;
    c.vel.set(0, 0, 0); c.chute = false;
    if (!remote) { c.inWater = false; c.dive = false; } // (out of the water: the swim state must not linger aboard)
    c.mesh.visible = remote;
    this.aiming = false;
    this.mstick.x = 0; this.mstick.y = 0;
    if (G.air) G.air.hideChute();
    if (G.hud) G.hud.vehicleName(j.t.name);
    if (G.audio) G.audio.door();
    G.cam.yaw = j.yaw; G.cam.jet = null;
    c.levitate = null;
    if (j.saucer) { c.pos.copy(from); j.board(c, !!opts.instant); }
    const tipKey = j.saucer ? 'saucer' : j.kind === 'heli' ? (remote ? 'drone' : 'heli') : j.spec && j.spec.armed ? 'jet' : 'plane';
    this.tips = this.tips || {};
    if (G.hud && tipKey !== 'jet' && !this.tips[tipKey]) {
      this.tips[tipKey] = true;
      const T = {
        heli: G.touchMode ? '<b class="c">מסוק:</b> ג׳ויסטיק = קדימה וסיבוב · כפתורי ▲▼ = גובה · יציאה = צניחה' : '<b class="c">מסוק:</b> <kbd>W</kbd>/<kbd>S</kbd> קדימה/אחורה · <kbd>A</kbd>/<kbd>D</kbd> סיבוב · <kbd>רווח</kbd>/<kbd>C</kbd> גובה · <kbd>Q</kbd>/<kbd>E</kbd> הצדה · <kbd>Shift</kbd> טורבו' + (j.spec.armed ? ' · לחצן שמאלי ירי · ימני רקטות' : ''),
        drone: '<b class="c">רחפן:</b> שליטה מרחוק — הדמות נשארת על הקרקע · <kbd>F</kbd> חזרה לדמות',
        saucer: G.touchMode ? '<b class="c">צלחת מעופפת:</b> ג׳ויסטיק = קדימה וסיבוב · ▲▼ = גובה · ✦ = קרן משיכה · יציאה = קרן למטה' : '<b class="c">צלחת מעופפת:</b> <kbd>W</kbd>/<kbd>S</kbd> קדימה/אחורה · <kbd>A</kbd>/<kbd>D</kbd> סיבוב במקום · <kbd>Q</kbd>/<kbd>E</kbd> הצדה · <kbd>רווח</kbd>/<kbd>C</kbd> גובה · <kbd>Shift</kbd> טורבו · <kbd>G</kbd> קרן משיכה · עכבר לייזר/טילים · <kbd>F</kbd> יציאה',
        plane: G.touchMode ? '<b class="c">מטוס:</b> גז = דחף · ג׳ויסטיק = היגוי וגובה' : '<b class="c">מטוס:</b> <kbd>W</kbd>/<kbd>S</kbd> דחף · <kbd>A</kbd>/<kbd>D</kbd> היגוי · <kbd>↑</kbd>/<kbd>↓</kbd> גובה · המראה מהמסלול',
      };
      setTimeout(() => { if (this.aircraft === j && G.hud) G.hud.notify(T[tipKey], 8000); }, 700);
    }
    if (G.hud && tipKey === 'jet' && !this.jetTipShown) {
      this.jetTipShown = true;
      setTimeout(() => {
        if (!this.aircraft || !G.hud) return;
        G.hud.notify(G.touchMode
          ? '<b class="c">מטוס קרב:</b> ג׳ויסטיק = היגוי וגובה · גז/בלם = דחף · <b class="r">תותח</b>, <b class="y">טילים</b> ו<b class="y">פצצות</b> בכפתורים · יציאה = צניחה'
          : '<b class="c">מטוס קרב:</b> <kbd>W</kbd>/<kbd>S</kbd> דחף · <kbd>A</kbd>/<kbd>D</kbd> ועכבר = היגוי · <kbd>↑</kbd>/<kbd>↓</kbd> גובה · לחצן שמאלי תותח · ימני/<kbd>רווח</kbd> טילים · <kbd>B</kbd> פצצות · <kbd>F</kbd> יציאה/צניחה', 9000);
      }, 900);
    }
  }

  exitJet(forced = false) {
    const j = this.aircraft; if (!j) return;
    const c = this.char;
    this.aircraft = null; j.driver = null; c.vehicle = null;
    j.input.thr = 0; j.input.pitch = 0; j.input.roll = 0; j.input.up = false; j.input.down = false; j.input.side = 0;
    c.mesh.visible = true;
    if (j.spec && j.spec.remote) { G.cam.jet = null; G.cam.snapBehind(); if (G.audio) G.audio.ui('back'); return; }
    c.fall = null; c.lying = 0;
    if (forced) { c.pos.copy(j.pos); c.vel.set(0, 0, 0); return; }
    if (j.saucer && j.alive && j.agl() < 150) {
      // the beam sets the hero down on the ground (or in the water) right below
      const top = j.seatWorld(new THREE.Vector3()), to = j.dropPoint(new THREE.Vector3());
      c.pos.copy(top); c.vel.set(0, 0, 0); c.yaw = j.yaw; c.grounded = false;
      c.levitate = { src: j, x0: top.x, y0: top.y, z0: top.z, x1: to.x, y1: to.y, z1: to.z, t: 0, dur: clamp(0.8 + (top.y - to.y) * 0.05, 1, 3.2) };
      if (G.audio && G.audio.beamSound) G.audio.beamSound(true);
      G.cam.yaw = j.yaw; G.cam.pitch = 0.2;
      return;
    }
    if (j.grounded) {
      // climb down on the left side
      const s = Math.sin(j.yaw), co = Math.cos(j.yaw);
      const x = j.pos.x + co * 4.2, z = j.pos.z - s * 4.2;
      c.pos.set(x, G.city.groundHeight(x, z), z);
      c.yaw = j.yaw; c.vel.set(0, 0, 0);
      if (G.audio) G.audio.door();
    } else {
      // eject: thrown up and clear, then the parachute opens
      c.pos.set(j.pos.x, j.pos.y + 2.5, j.pos.z);
      c.vel.set(j.vel.x * 0.25, 9, j.vel.z * 0.25);
      c.grounded = false; c.chute = true; c.yaw = j.yaw;
      if (G.audio) { G.audio.whoosh(); G.audio.thud(j.pos.x, j.pos.z, 0.5); }
      if (G.effects) G.effects.smoke(j.pos.x, j.pos.y + 1.5, j.pos.z, 0.8, 1.4);
      if (G.hud) G.hud.notify('נטשת את המטוס — המצנח נפתח');
    }
    G.cam.yaw = j.yaw; G.cam.pitch = 0.2;
  }

  updateFlying(dt) {
    const j = this.aircraft, inp = G.input, c = this.char;
    if (!j.alive) { this.exitJet(true); return; }
    const remote = !!(j.spec && j.spec.remote);
    if (remote) { c.vel.x *= 0.8; c.vel.z *= 0.8; c.physics(dt); } else { c.pos.copy(j.pos); c.yaw = j.yaw; }
    if (j.kind === 'heli' || j.hover) { this.updateRotor(dt, j); return; }
    const k = (code) => (inp.key(code) ? 1 : 0);
    // mouse acts as a self-centring flight stick
    const ms = this.mstick, sens = 0.0042 * G.settings.sensitivity;
    if (!G.touchMode) { ms.x = clamp(ms.x + inp.mdx * sens, -1, 1); ms.y = clamp(ms.y + inp.mdy * sens, -1, 1); }
    ms.x *= Math.exp(-2.6 * dt); ms.y *= Math.exp(-2.6 * dt);
    const inv = G.settings.invertY ? -1 : 1;
    const t = inp.touch;
    j.input.roll = clamp(k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft') + t.mx + ms.x, -1, 1);
    j.input.pitch = clamp((k('ArrowUp') - k('ArrowDown') + t.my - ms.y) * inv, -1, 1);
    j.input.thr = clamp(k('KeyW') - k('KeyS') + t.thr + (inp.gp ? (inp.gp.buttons[7]?.value || 0) - (inp.gp.buttons[6]?.value || 0) : 0), -1, 1);
    if (inp.gp) { j.input.roll = clamp(j.input.roll + inp.dz(inp.gp.axes[0]), -1, 1); j.input.pitch = clamp(j.input.pitch - inp.dz(inp.gp.axes[1]) * inv, -1, 1); }
    // weapons
    if (G.air && j.spec.armed) {
      if (inp.mouseDown(0) || inp.key('ControlLeft')) G.air.fireCannon(j, c);
      if (inp.mouseDown(2) || inp.key('Space') || t.btn.missile) G.air.fireMissile(j, c);
      if ((inp.key('KeyB') || t.btn.bomb) && j.m.bombs.length) G.air.dropBomb(j, c);
    }
    if ((inp.keyHit('KeyG') || t.btn.special >= 2) && j.spec.vtol) j.toggleHover();
    if (inp.hit('camera')) G.cam.mode = (G.cam.mode + 1) % 3;
    if (inp.hit('enter')) {
      if (j.grounded && j.speed > 6) { if (G.hud) G.hud.notify('עצור את המטוס לפני היציאה (או נטוש באוויר)', 2500); }
      else this.exitJet(false);
    }
  }

  // helicopters, the drone, the saucer and a hovering VTOL
  updateRotor(dt, j) {
    const inp = G.input, c = this.char, t = inp.touch;
    const k = (code) => (inp.key(code) ? 1 : 0);
    const ms = this.mstick, sens = 0.0042 * G.settings.sensitivity;
    if (!G.touchMode) ms.x = clamp(ms.x + inp.mdx * sens, -1, 1);
    ms.x *= Math.exp(-3 * dt); ms.y = 0;
    const I = j.input;
    I.thr = clamp(k('KeyW') - k('KeyS') + t.my + t.thr + (inp.gp ? -inp.dz(inp.gp.axes[1]) : 0), -1, 1);
    I.roll = clamp(k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft') + t.mx + ms.x + (inp.gp ? inp.dz(inp.gp.axes[0]) : 0), -1, 1);
    I.pitch = clamp(k('ArrowUp') - k('ArrowDown'), -1, 1);
    I.up = inp.key('Space') || !!t.btn.up || (inp.gp && inp.gp.buttons[0] && inp.gp.buttons[0].pressed);
    I.down = inp.key('KeyC') || inp.key('ControlLeft') || !!t.btn.down || (inp.gp && inp.gp.buttons[1] && inp.gp.buttons[1].pressed);
    I.side = k('KeyE') - k('KeyQ');
    I.boost = inp.down('sprint') || !!t.btn.boost;
    if (j.kind === 'heli' && j.spec.armed) {
      if (inp.mouseDown(0) || inp.gpFire()) j.fire('gun', c);
      if (inp.mouseDown(2) || t.btn.missile) j.fire('rocket', c);
    } else if (j.hover && G.air && j.spec.armed) {
      if (inp.mouseDown(0)) G.air.fireCannon(j, c);
      if (inp.mouseDown(2) || t.btn.missile) G.air.fireMissile(j, c);
    }
    if ((inp.keyHit('KeyG') || t.btn.special >= 2) && j.spec.vtol) j.toggleHover();
    if ((inp.keyHit('KeyG') || t.btn.special >= 2) && j.saucer) j.toggleTractor();
    if (inp.hit('camera')) G.cam.mode = (G.cam.mode + 1) % 3;
    if (inp.hit('enter') && !j.seq) this.exitJet(false);
    void dt; void c;
  }

  onDeath() {
    if (this.state === 'dead') return;
    if (this.vehicle) this.exitVehicle(true);
    if (this.aircraft) this.exitJet(true);
    this.state = 'dead'; this.stateT = 0;
    if (G.game) G.game.onPlayerDown('dead');
  }
  bust() {
    if (this.state !== 'playing' || this.aircraft || this.char.chute || (G.powers && (G.powers.god || G.powers.flying))) return;
    if (this.vehicle) this.exitVehicle(true);
    this.state = 'busted'; this.stateT = 0;
    this.char.vel.set(0, 0, 0);
    if (G.game) G.game.onPlayerDown('busted');
  }

  addMoney(n) { this.money = Math.max(0, this.money + n); if (G.hud) G.hud.moneyPop(n); }
}
