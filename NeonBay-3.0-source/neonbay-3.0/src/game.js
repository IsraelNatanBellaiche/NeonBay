// Game flow: states, new/continue/save, respawn, special places, stunts, GPS, menu flyover
import * as THREE from 'three';
import { G, runTimers } from './globals.js';
import { WEAPONS } from './weapons.js';
import { clamp, dist, rng, formatMoney, damp, lerp, smoothstep } from './utils.js';
import { Player } from './player.js';
import { removeVehicle, collideVehicles, collideVehicleChars, spawnVehicle } from './vehicles.js';
import { Marker, Missions, STORY } from './missions.js';
import { WEAPON_ORDER } from './weapons.js';

const SAVE_KEY = 'neonbay-save-v1';
const SET_KEY = 'neonbay-settings-v1';

// persistent storage with an in-memory fallback (sandboxed frames / private modes can refuse localStorage)
const memStore = {};
function lsGet(k) {
  try { const v = localStorage.getItem(k); if (v !== null) return JSON.parse(v); } catch (e) { /* unavailable */ }
  return k in memStore ? JSON.parse(memStore[k]) : null;
}
function lsSet(k, v) {
  const j = JSON.stringify(v);
  memStore[k] = j;
  try { localStorage.setItem(k, j); } catch (e) { /* kept for this session only */ }
  return true;
}
function lsRemove(k) { delete memStore[k]; try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }

// title-screen attract mode: cinematic camera shots
const _cp = new THREE.Vector3(), _cl = new THREE.Vector3();
const SHOTS = [
  { dur: 15, hour: 19.2, cam: (t) => { const a = t * 0.045 + 0.6; _cp.set(60 + Math.cos(a) * 330, 150 + Math.sin(t * 0.1) * 12, -120 + Math.sin(a) * 330); _cl.set(60 - Math.sin(a) * 60, 40, -120 + Math.cos(a) * 60); return [60 + Math.cos(a) * 120, -120 + Math.sin(a) * 120]; } },
  { dur: 13, hour: 18.3, cam: (t) => { const z = 330 - t * 15; _cp.set(-432, 5 + Math.sin(t * 0.4) * 0.4, z); _cl.set(-410, 3.5, z - 90); return [-400, z - 70]; } },
  { dur: 13, hour: 21.6, cam: (t) => { const z = -60 - t * 8.5; _cp.set(75.5, 3.4, z); _cl.set(81, 14 + t * 0.6, z - 70); return [80, z - 60]; } },
  { dur: 13, hour: 20.4, cam: (t) => { const a = t * 0.06 + 2.2; _cp.set(-180 + Math.cos(a) * 95, 26, 160 + Math.sin(a) * 95); _cl.set(-180, 4, 160); return [-180, 160]; } },
];

export class Game {
  constructor() {
    this.routeT = 0; this.routeDirty = true;
    this.placeMarkers = [];
    this.inPlace = {};
    this.sprayCd = 0;
    this.prevAir = false; this.takeoff = null;
    this.menuT = 0; this.shotIdx = 0; this.shotT = 0; this.shotFading = false;
    this.downT = 0;
    this.cine = null;
    this.tipsShown = false;
  }

  loadSettings() { const s = lsGet(SET_KEY); if (s) Object.assign(G.settings, s); }
  saveSettings() { lsSet(SET_KEY, G.settings); }
  hasSave() { const s = lsGet(SAVE_KEY); return !!(s && s.v === 1); }
  // free-play: the full arsenal and a bottomless wallet (settings toggle, on by default)
  applySandbox(equip = false) {
    const P = G.player;
    if (!G.settings.sandbox) { if (P.money === Infinity) P.money = 5000; return; }
    P.money = Infinity;
    for (const id of ['pistol', 'smg', 'shotgun', 'rpg']) {
      const w = WEAPONS[id];
      P.ammo[id] = w.maxAmmo; P.clip[id] = Math.max(P.clip[id] || 0, w.mag);
    }
    for (const id of ['rifle', 'sniper', 'minigun', 'grenade', 'laser']) { const w = WEAPONS[id]; P.ammo[id] = w.maxAmmo; P.clip[id] = Math.max(P.clip[id] || 0, w.mag); }
    if (equip || P.cur === 'fists') P.switchTo('smg');
    if (G.hud) G.hud.weaponChanged();
  }
  resetProgress() { lsRemove(SAVE_KEY); }

  init() {
    G.save = { tokens: [] };
    G.player = new Player();
    G.player.char.mesh.visible = false;
    G.missions = new Missions();
    // permanent place markers
    const pl = G.city.places;
    const mk = (p, color, key) => { const m = new Marker(p.x, p.z, color, { r: key === 'spray' ? 2.6 : 1.0, h: key === 'spray' ? 1.2 : 1.6 }); m.key = key; m.p = p; this.placeMarkers.push(m); };
    mk(pl.safehouse, '#3ddc84', 'safehouse');
    mk(pl.gunshop, '#ff4d4d', 'gunshop');
    mk({ x: pl.spray1.x + pl.spray1.nx * 3.5, z: pl.spray1.z + pl.spray1.nz * 3.5 }, '#ff2e88', 'spray');
    mk({ x: pl.spray2.x + pl.spray2.nx * 3.5, z: pl.spray2.z + pl.spray2.nz * 3.5 }, '#ff2e88', 'spray');
    G.weapons.initPickups();
  }

  // ---------------------------------------------------------------- flow
  resetWorld() {
    this.autoStory = 0;
    if (G.player && G.player.aircraft) G.player.exitJet(true);
    if (G.air) G.air.reset();
    if (G.life) G.life.reset();
    if (G.events) G.events.reset();
    G.timers.length = 0;
    for (const v of [...G.vehicles]) removeVehicle(v);
    for (const p of [...G.pedSys.peds]) G.pedSys.remove(p);
    G.traffic.cars.clear(); G.traffic.parked.clear();
    G.police.units = []; G.police.cops.clear(); G.police.heat = 0; G.police.stars = 0; G.police.copsHostile = false;
    if (G.police.heli) { G.police.heli.dispose(); G.police.heli = null; }
    if (G.missions.active) G.missions.cleanup(G.missions.active, true);
    G.missions.active = null; G.missions.dialog = null; G.missions.taxi = null; G.missions.lockPlayer = false;
    G.cam.override = null; G.waypoint = null;
    G.hud.objective(null); G.hud.timer(null); G.hud.targetBar(null); G.hud.setRoute(null); G.hud.hideBig();
    G.ui.setLetterbox(false);
  }

  newGame() {
    G.ui.clear();
    this.resetWorld();
    lsRemove(SAVE_KEY);
    G.save = { tokens: [] };
    for (const k in G.stats) G.stats[k] = 0;
    const P = G.player;
    P.money = 100; P.ammo = { fists: Infinity }; P.clip = { fists: Infinity }; P.cur = 'fists'; P.char.setWeapon(null);
    P.char.armor = 0;
    G.missions.done = 0; G.missions.stuntDone = new Set(); G.pedSys.snakesHostile = false;
    this.applySandbox(true);
    G.gameMinutes = 17 * 60 + 20;
    if (G.weather) G.weather.reset();
    // rebuild token pickups
    for (const p of [...G.weapons.pickups]) if (p.id === 'token') { G.scene.remove(p.mesh); G.weapons.pickups.splice(G.weapons.pickups.indexOf(p), 1); }
    for (const t of G.city.tokens) G.weapons.addPickup('token', t.id, t.x, t.z, -1, t.y);
    this.startPlaying();
    const s = G.city.places.safehouse;
    P.spawn(s.x + s.nx * 3, s.z + s.nz * 3, Math.atan2(s.nx, s.nz));
    this.restoreUltimate();
    // a car waiting nearby for convenience
    const st = s.street && s.street[2];
    if (st) { const v = spawnVehicle('sedan', st.x, st.z, st.yaw, { parked: true, color: '#8b0000' }); if (v) v.lastTouched = G.time + 120; }
    G.missions.refreshGivers();
    this.startOpening();
  }

  // film-style opening when a new game starts: aerial over the beach -> down the street -> the hero
  startOpening() {
    const P = G.player;
    const c = P.char.pos.clone();
    const sh = G.city.places.safehouse;
    const nx = sh.nx, nz = sh.nz, sx = -nz, sz = nx; // n: toward street, s: along street (toward the beach)
    const pts = [
      new THREE.Vector3(c.x + sx * 250 + nx * 40, 125, c.z + sz * 250 + nz * 40),
      new THREE.Vector3(c.x + sx * 120 + nx * 10, 62, c.z + sz * 120 + nz * 10),
      new THREE.Vector3(c.x + sx * 45 + nx * 6, 22, c.z + sz * 45 + nz * 6),
      new THREE.Vector3(c.x + nx * 7.5, c.y + 1.9, c.z + nz * 7.5),
    ];
    this.cine = { t: 0, dur: 7.8, move: 6.6, curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), c };
    G.cam.override = { pos: pts[0].clone(), look: new THREE.Vector3(c.x, c.y + 12, c.z), fov: 50 };
    G.camera.position.copy(pts[0]);
    G.missions.lockPlayer = true;
    G.hud.show(false);
    G.ui.setLetterbox(true);
    G.ui.filmCredits([
      { html: '<div class="fc-logo"><span class="neon">NEON</span><span class="bay">BAY</span></div>', at: 0.7, dur: 2.6 },
      { html: '<div class="fc-a">משחק מאת</div><div class="fc-b">ישראל בלעיש</div>', at: 3.8, dur: 3.0 },
    ], false);
    G.ui.cineSkip(true);
  }
  tickOpening(dt) {
    const k = this.cine;
    k.t += dt;
    const u = smoothstep(0, 1, Math.min(1, k.t / k.move));
    k.curve.getPoint(u, G.cam.override.pos);
    G.cam.override.look.set(k.c.x, k.c.y + lerp(12, 1.45, u), k.c.z);
    G.ui.filmTick(k.t);
  }
  endOpening() {
    if (!this.cine) return;
    this.cine = null;
    G.cam.override = null;
    G.cam.snapBehind();
    G.missions.lockPlayer = false;
    G.ui.setLetterbox(false);
    G.ui.filmCredits(null);
    G.ui.cineSkip(false);
    G.hud.show(true);
    G.input.clearPressed();
    this.autoStory = G.missions.done === 0 ? 0.45 : 0;
    this.showTips();
  }

  continueGame() {
    const s = lsGet(SAVE_KEY);
    if (!s) return this.newGame();
    G.ui.clear();
    this.resetWorld();
    G.save = { tokens: s.tokens || [] };
    Object.assign(G.stats, s.stats || {});
    const P = G.player;
    P.money = s.money || 0;
    P.ammo = { fists: Infinity, ...(s.ammo || {}) }; P.clip = { fists: Infinity, ...(s.clip || {}) };
    for (const k in P.ammo) if (P.ammo[k] === null) P.ammo[k] = Infinity;
    for (const k in P.clip) if (P.clip[k] === null) P.clip[k] = Infinity;
    P.cur = 'fists'; P.char.setWeapon(null);
    if (P.money < 0) P.money = 5000; // saved while free-play was on
    this.applySandbox(true);
    P.char.armor = s.armor || 0;
    G.missions.done = s.done || 0;
    G.pedSys.snakesHostile = G.missions.done >= 5;
    G.missions.stuntDone = new Set(s.stunts || []);
    G.gameMinutes = s.minutes || 18 * 60;
    if (G.weather) G.weather.reset();
    for (const p of [...G.weapons.pickups]) if (p.id === 'token') { G.scene.remove(p.mesh); G.weapons.pickups.splice(G.weapons.pickups.indexOf(p), 1); }
    for (const t of G.city.tokens) if (!G.save.tokens.includes(t.id)) G.weapons.addPickup('token', t.id, t.x, t.z, -1, t.y);
    this.startPlaying();
    const sh = G.city.places.safehouse;
    P.spawn(sh.x + sh.nx * 3, sh.z + sh.nz * 3, Math.atan2(sh.nx, sh.nz));
    this.restoreUltimate();
    G.missions.refreshGivers();
    const best = WEAPON_ORDER.slice().reverse().find((id) => id !== 'rpg' && P.hasAmmo(id));
    if (best) P.switchTo(best);
    G.hud.bigMessage('ברוך שובך', `${formatMoney(P.money)} · משימות ${G.missions.progressText()}`, 'title', 3000);
    if (G.missions.done < STORY.length) {
      const next = STORY[G.missions.done];
      setTimeout(() => G.hud.notify(`המשימה הבאה: <b class="y">${next.title}</b>`, 6000), 3200);
    }
  }

  saveGame(auto = false) {
    const P = G.player;
    const ser = (o) => { const r = {}; for (const k in o) r[k] = o[k] === Infinity ? null : o[k]; return r; };
    const data = {
      v: 1, money: P.money === Infinity ? -1 : P.money, ammo: ser(P.ammo), clip: ser(P.clip), armor: P.char.armor,
      done: G.missions.done, tokens: G.save.tokens || [], stats: G.stats, minutes: G.gameMinutes,
      stunts: [...G.missions.stuntDone],
    };
    const ok = lsSet(SAVE_KEY, data);
    if (auto && ok) G.hud.notify('המשחק נשמר אוטומטית', 2500);
    return ok;
  }

  // the ULTIMATE profile survives restarts: outfit, saved powers, world settings, activities
  restoreUltimate() {
    const p = G.ach ? G.ach.p : {};
    if (G.acts) { G.acts.cancel(true); G.acts.init(); }
    if ((p.outfit || p.app) && G.player.setOutfit) G.player.setOutfit(p.outfit || 'casual');
    if (p.powers && G.powers) for (const k in p.powers) if (p.powers[k]) G.powers.set(k, true);
    if (G.phone) G.phone.applyDensity();
    G.timeFrozen = false;
  }

  startPlaying() {
    G.state = 'playing';
    G.hud.show(true);
    G.player.char.mesh.visible = true;
    G.canvas.classList.remove('gray');
    G.timeScale = 1;
    if (G.audio) { G.audio.init(); G.audio.resume(); G.audio.setMenuMusic(false); }
    G.ui.sceneFade(false);
    G.input.requestLock();
    G.cam.override = null;
  }

  showTips() {
    const tips = G.touchMode ? [
      ['<b class="c">ג׳ויסטיק</b> בצד שמאל לתנועה (דחיפה עד הקצה = ריצה) · גרירה בצד ימין מסובבת את המצלמה', 6500],
      ['גש לרכב והקש {key:enter} כדי לגנוב אותו', 6000],
      ['הקשה על <b class="c">המפה הקטנה</b> פותחת את המפה · הקשה במפה מסמנת יעד עם מסלול GPS', 6500],
      ['{key:pause} עוצר את המשחק · הקשה על סמל הנשק מחליפה נשק', 6000],
      ['<b class="c">מטוס קרב:</b> בתפריט ההפסקה ← "מטוס קרב", או בבסיס שבחוף הדרומי (סמל מטוס במפה)', 7000],
      ['כפתור <b class="c">הטלפון</b> בצד ימין: כוחות־על, כלי רכב, שיט וטיס, מזג אוויר, טלפורט ופעילויות', 8000],
      ['לחיצה ארוכה על סמל הנשק פותחת את <b class="c">גלגל הנשקים</b>', 6000],
    ] : [
      ['<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> תנועה · <kbd>עכבר</kbd> מבט · <kbd>Shift</kbd> ריצה', 6000],
      ['גש לרכב ולחץ <kbd>F</kbd> כדי לגנוב אותו', 6000],
      ['<kbd>M</kbd> פותח את המפה · לחיצה על המפה מסמנת יעד עם מסלול GPS', 6000],
      ['<kbd>Esc</kbd> עוצר את המשחק ומציג את כל המקשים', 6000],
      ['<kbd>J</kbd> מזמין <b class="c">מטוס קרב</b> חמוש · מטוסים חונים גם בבסיס שבחוף הדרומי', 7000],
      ['<kbd>I</kbd> פותח את <b class="c">הטלפון</b>: כוחות־על, 39 כלי רכב, שיט וטיס, מזג אוויר, טלפורט ופעילויות', 8000],
      ['<kbd>Tab</kbd> (החזקה) פותח את גלגל הנשקים', 6000],
    ];
    let t = 2500;
    for (const [h, ms] of tips) { setTimeout(() => { if (G.state === 'playing' && !G.missions.dialog) G.hud.notify(h, ms - 500); }, t); t += ms; }
  }

  // a fighter jet delivered straight into the sky above the player
  callJet() {
    const P = G.player;
    if (!G.air || P.state !== 'playing' || P.aircraft) return;
    G.ui.fade(true, 260);
    setTimeout(() => {
      if (G.state === 'playing' && G.air.callJet()) G.cam.jet = null;
      G.ui.fade(false, 420);
    }, 280);
  }

  pause() {
    if (G.state !== 'playing') return;
    G.state = 'paused';
    G.input.exitLock();
    if (G.audio) G.audio.suspend();
    G.ui.pauseMenu();
  }
  resume() {
    G.ui.clear();
    G.input.clearPressed();
    G.state = 'playing';
    if (G.audio) G.audio.resume();
    G.input.requestLock();
  }
  quitToMenu() {
    this.resetWorld();
    G.state = 'menu';
    G.hud.show(false);
    G.player.char.mesh.visible = false;
    if (G.audio) { G.audio.exitVehicle(); G.audio.resume(); G.audio.setMenuMusic(true); }
    this.shotT = 0; this.shotIdx = 0;
    G.ui.mainMenu(this.hasSave());
  }
  openMap() {
    if (G.state !== 'playing') return;
    G.state = 'map';
    G.input.exitLock();
    G.ui.openMap(() => { G.state = 'playing'; G.input.clearPressed(); G.input.requestLock(); });
  }

  // ---------------------------------------------------------------- death / arrest
  onPlayerDown(kind) {
    G.missions.onPlayerDown(kind);
    G.canvas.classList.add('gray');
    G.timeScale = 0.4;
    this.downT = 0;
    if (kind === 'dead') { G.hud.bigMessage('חוסלת', '', 'wasted', 0); if (G.audio) G.audio.jingle('dead'); }
    else { G.hud.bigMessage('נעצרת', '', 'busted', 0); if (G.audio) G.audio.jingle('fail'); }
  }
  respawnAfter(kind) {
    if (this.respawning) return;
    this.respawning = true;
    G.ui.fade(true, 700);
    setTimeout(() => {
      const P = G.player;
      G.hud.hideBig();
      G.canvas.classList.remove('gray');
      G.timeScale = 1;
      G.police.clear();
      for (const c of [...G.police.cops]) G.pedSys.remove(c);
      for (const u of [...G.police.units]) removeVehicle(u.v);
      G.police.units = [];
      const place = kind === 'dead' ? G.city.places.hospital : G.city.places.police;
      const free = P.money === Infinity;
      const fee = free ? 0 : Math.min(P.money, kind === 'dead' ? 100 : 150);
      P.money -= fee;
      P.spawn(place.x + place.nx * 2.5, place.z + place.nz * 2.5, Math.atan2(place.nx, place.nz));
      P.char.armor = 0;
      if (kind === 'busted') { P.ammo = { fists: Infinity }; P.clip = { fists: Infinity }; P.switchTo('fists'); }
      this.applySandbox(kind === 'busted');
      G.gameMinutes += 6 * 60;
      G.ui.fade(false, 700);
      this.respawning = false;
      if (!free) setTimeout(() => G.hud.notify(kind === 'dead' ? `חשבון בית החולים: ${formatMoney(fee)}` : `קנס ושוחד: ${formatMoney(fee)} · כלי הנשק הוחרמו`, 5000), 800);
    }, 900);
  }

  // ---------------------------------------------------------------- special places
  updatePlaces(dt) {
    const P = G.player;
    if (P.state !== 'playing') return;
    this.sprayCd -= dt;
    for (const m of this.placeMarkers) {
      m.update(G.time);
      const d = dist(P.pos.x, P.pos.z, m.x, m.z);
      const inside = d < (m.key === 'spray' ? 3.5 : 1.4);
      const was = this.inPlace[m.key + m.x];
      this.inPlace[m.key + m.x] = inside;
      if (!inside || was) continue;
      if (P.aircraft || P.char.chute) continue;
      if (m.key === 'safehouse' && !P.vehicle) {
        P.char.health = 100;
        const ok = this.saveGame();
        G.hud.bigMessage(ok ? 'המשחק נשמר' : 'השמירה נכשלה', 'הבריאות מולאה', 'title', 2500);
        if (G.audio) G.audio.ui('select');
      }
      if (m.key === 'gunshop' && !P.vehicle) {
        G.state = 'shop';
        G.input.exitLock();
        G.ui.shop(() => { G.state = 'playing'; G.input.clearPressed(); G.input.requestLock(); });
      }
      if (m.key === 'spray' && P.vehicle && this.sprayCd <= 0) this.spray(P.vehicle);
    }
  }
  spray(v) {
    const P = G.player;
    const damaged = v.health < v.maxHealth * 0.98;
    if (!G.police.stars && !damaged) { G.hud.notify('הרכב נקי ושלם — אין צורך בצבע'); this.sprayCd = 4; return; }
    if (P.money < 100) { G.hud.notify('צבע מהיר עולה $100 — אין לך מספיק כסף'); this.sprayCd = 4; return; }
    this.sprayCd = 8;
    P.addMoney(-100);
    G.ui.fade(true, 350);
    setTimeout(() => {
      const c = new THREE.Color().setHSL(rng.next(), 0.7, 0.45);
      v.setPaint(c);
      v.health = v.maxHealth; v.burning = 0;
      v.geo.attributes.position.array.set(v.basePos); v.geo.attributes.position.needsUpdate = true;
      G.police.clear();
      G.ui.fade(false, 450);
      G.hud.bigMessage('צבע חדש!', 'הרכב תוקן והמשטרה איבדה אותך', 'title', 2600);
      if (G.audio) G.audio.ui('buy');
    }, 450);
  }

  // ---------------------------------------------------------------- stunts
  updateStunts() {
    const P = G.player, v = P.vehicle;
    if (!v) { this.prevAir = false; return; }
    if (v.airborne && !this.prevAir) this.takeoff = { x: v.pos.x, z: v.pos.z, t: G.time, ramp: G.city.ramps.findIndex((r) => dist(r.x + r.fx * r.len, r.z + r.fz * r.len, v.pos.x, v.pos.z) < 8) };
    if (!v.airborne && this.prevAir && this.takeoff) {
      const airT = G.time - this.takeoff.t;
      const d = dist(this.takeoff.x, this.takeoff.z, v.pos.x, v.pos.z);
      if (airT > 0.9 && d > 12 && v.alive) {
        let reward = Math.round(20 + airT * 60 + d * 3);
        let title = 'קפיצת פעלול!';
        if (this.takeoff.ramp >= 0 && !G.missions.stuntDone.has(this.takeoff.ramp)) { G.missions.stuntDone.add(this.takeoff.ramp); reward += 300; title = 'קפיצה ייחודית!'; }
        G.stats.jumps++;
        P.addMoney(reward);
        G.hud.bigMessage(title, `${d.toFixed(0)} מ׳ · ${airT.toFixed(1)} שנ׳ באוויר · +${formatMoney(reward)}`, 'stunt', 3000);
        if (G.audio) G.audio.jingle('stunt');
      }
      this.takeoff = null;
    }
    this.prevAir = v.airborne;
  }

  // ---------------------------------------------------------------- GPS
  updateRoute(dt) {
    this.routeT -= dt;
    if (this.routeT > 0 && !this.routeDirty) return;
    this.routeT = 0.8; this.routeDirty = false;
    const P = G.player;
    let tgt = G.missions.gpsTarget();
    if (!tgt && G.waypoint) {
      tgt = { ...G.waypoint, color: '#d946ef' };
      if (dist(P.pos.x, P.pos.z, tgt.x, tgt.z) < 20) { G.waypoint = null; G.hud.setRoute(null); return; }
    }
    if (!tgt) { G.hud.setRoute(null); return; }
    const city = G.city;
    const a = city.nearestNode(P.pos.x, P.pos.z), b = city.nearestNode(tgt.x, tgt.z);
    const path = city.findPath(a.id, b.id);
    if (!path) { G.hud.setRoute(null); return; }
    const pts = [{ x: P.pos.x, z: P.pos.z }];
    for (const id of path) pts.push({ x: city.nodes[id].x, z: city.nodes[id].z });
    pts.push({ x: tgt.x, z: tgt.z });
    // trim first node if it points backwards
    if (pts.length > 3) {
      const d01 = dist(pts[0].x, pts[0].z, pts[2].x, pts[2].z), d12 = dist(pts[1].x, pts[1].z, pts[2].x, pts[2].z);
      if (d01 < d12) pts.splice(1, 1);
    }
    G.hud.setRoute(pts, tgt.color || '#ffd23f');
  }

  // ---------------------------------------------------------------- main update
  update(dt) {
    const P = G.player;
    G.time += dt;
    runTimers();
    G.humanBudget = 1; // detailed person models built on demand this frame (see Character._animate)
    G.uniforms.uTime.value = G.time;
    if (!G.timeFrozen) G.gameMinutes = (G.gameMinutes + dt * 1.0) % 1440;
    if (P.state !== 'playing' && this.downT !== undefined) this.downT += dt;
    if (G.timeScale < 1 && P.state === 'playing' && !(G.powers && G.powers.slowmo) && !(G.wheel && G.wheel.on)) G.timeScale = 1;
    if (G.powers) G.powers.update(dt);

    const inp = G.input;
    let eaten = false;
    if (this.cine) {
      this.tickOpening(dt);
      const skip = this.cine.t > 0.6 && (inp.hit('skip') || inp.hit('pause') || inp.mouseHit(0));
      if (skip || this.cine.t > this.cine.dur) { eaten = skip; this.endOpening(); }
      else eaten = true; // no pause/map while the opening plays
    }
    if (this.autoStory > 0) {
      this.autoStory -= dt;
      if (this.autoStory <= 0 && P.state === 'playing' && !G.missions.active && G.missions.done === 0) G.missions.startStory(0);
    }
    if (!eaten && inp.hit('pause') && P.state === 'playing') { if (G.wheel && G.wheel.on) G.wheel.close(false); this.pause(); return; }
    if (!eaten && inp.hit('phone') && P.state === 'playing' && !G.missions.lockPlayer) { if (G.wheel.on) G.wheel.close(false); G.phone.open(); return; }
    // weapon wheel (hold Tab), night vision (N)
    if (G.wheel) {
      if (inp.key('Tab') && P.state === 'playing' && !G.wheel.on && !P.aircraft) { G.wheel.open(); G.wheel.byKey = true; }
      else if (!inp.key('Tab') && G.wheel.on && G.wheel.byKey) { G.wheel.byKey = false; G.wheel.close(true); }
      G.wheel.update();
    }
    if (inp.keyHit('KeyN')) document.documentElement.classList.toggle('nv');
    if (!eaten && inp.hit('map') && P.state === 'playing') { this.openMap(); return; }
    if (!eaten && inp.keyHit('KeyJ') && P.state === 'playing' && !P.aircraft && !G.missions.lockPlayer) this.callJet();

    // player
    if (G.missions.lockPlayer && P.state === 'playing') {
      if (P.vehicle) { P.vehicle.input.throttle = 0; P.vehicle.input.steer = 0; P.vehicle.input.handbrake = true; }
      else if (P.aircraft) { const a = P.aircraft.input; a.thr = 0; a.pitch = 0; a.roll = 0; }
      else { P.char.vel.x *= 0.8; P.char.vel.z *= 0.8; P.char.physics(dt); }
    } else P.update(dt);

    // AI
    G.traffic.update(dt);
    G.police.update(dt);
    G.pedSys.update(dt);
    if (G.life) G.life.update(dt);
    if (G.events) G.events.update(dt); // random street events (after the AI: they may override a driver's input)

    // vehicles physics (substeps)
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      for (const v of G.vehicles) {
        if (v.sleeping) continue;
        v.step(h);
      }
      collideVehicles();
    }
    // sleep check
    for (const v of G.vehicles) {
      if (!v.sleeping && !v.driver && !v.airborne && v.burning === 0 && v.sinking === 0 && Math.hypot(v.vel.x, v.vel.z) < 0.05 && Math.abs(v.yawRate) < 0.02) {
        v.sleepT = (v.sleepT || 0) + dt; if (v.sleepT > 1) { v.sleeping = true; v.vel.set(0, 0, 0); v.yawRate = 0; }
      } else v.sleepT = 0;
    }
    const cg = G.pedSys.buildGrid();
    collideVehicleChars(cg);
    for (const v of G.vehicles) v.update(dt);
    if (P.vehicle && !P.remoteVehicle) P.char.pos.copy(P.vehicle.pos);
    if (G.air) G.air.update(dt);
    if (P.aircraft && !(P.aircraft.spec && P.aircraft.spec.remote)) { P.char.pos.copy(P.aircraft.pos); P.char.yaw = P.aircraft.yaw; }

    // player anim
    P.char.animate(dt, 0);
    if (P.char.vehicle && !(P.char.vehicle.tp && P.char.vehicle.tp.seat)) P.char.mesh.visible = false;

    G.weapons.update(dt);
    G.props.update(dt);
    G.missions.update(dt);
    this.updatePlaces(dt);
    if (G.world2) G.world2.update(dt);
    if (G.acts) G.acts.update(dt);
    if (G.ach) G.ach.update(dt);
    this.updateStunts();
    this.updateRoute(dt);
    G.cam.update(dt);
    G.effects.update(dt, G.camera);
    G.city.update(dt);
    G.hud.update(dt);
    if (G.audio) G.audio.update(dt);
  }

  // menu background: cinematic attract-mode shots with fades
  updateMenu(dt) {
    this.menuT += dt;
    this.shotT += dt;
    G.time += dt;
    G.uniforms.uTime.value = G.time;
    let shot = SHOTS[this.shotIdx];
    if (!this.shotFading && this.shotT > shot.dur - 0.75) { this.shotFading = true; G.ui.sceneFade(true); }
    if (this.shotT > shot.dur) {
      this.shotIdx = (this.shotIdx + 1) % SHOTS.length; this.shotT = 0; this.shotFading = false;
      shot = SHOTS[this.shotIdx];
      const f = shot.cam(0);
      G.player.char.pos.set(f[0], 0, f[1]);
      for (let i = 0; i < 6; i++) G.traffic.spawnTraffic(f[0], f[1]);
      setTimeout(() => G.ui.sceneFade(false), 120);
    }
    G.gameMinutes = shot.hour * 60 + this.shotT * 0.6;
    const cam = G.camera;
    const focus = shot.cam(this.shotT);
    cam.position.copy(_cp);
    cam.lookAt(_cl);
    if (cam.fov !== 58) { cam.fov = 58; cam.updateProjectionMatrix(); }
    G.player.char.pos.set(focus[0], 0, focus[1]);
    G.player.char.mesh.visible = false;
    G.traffic.update(dt);
    G.pedSys.update(dt);
    for (const v of G.vehicles) if (!v.sleeping) v.step(dt);
    collideVehicles();
    for (const v of G.vehicles) v.update(dt);
    G.props.update(dt);
    G.effects.update(dt, cam);
    G.city.update(dt);
    if (G.audio) G.audio.update(dt);
  }

  applyQuality() { if (G.applyQuality) G.applyQuality(); }

  showEnding() {
    G.hud.bigMessage('מפרץ ניאון שלך', 'סיימת את הסיפור! העיר פתוחה — מוניות, פעלולים ואסימוני ניאון מחכים', 'pass', 8000);
    if (G.audio) G.audio.jingle('pass');
    setTimeout(() => G.ui.filmCredits([
      { html: '<div class="fc-a">תודה ששיחקת</div><div class="fc-logo"><span class="neon">NEON</span><span class="bay">BAY</span></div>', at: 0, dur: 3600 },
      { html: '<div class="fc-a">משחק מאת</div><div class="fc-b">ישראל בלעיש</div>', at: 4200, dur: 3800 },
    ]), 8500);
  }
}
