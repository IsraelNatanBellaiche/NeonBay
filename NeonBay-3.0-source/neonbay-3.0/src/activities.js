// Activities: checkpoint races (street, sea, air, drone), treasure hunt, rare vehicles, police survival,
// sea rescue, the tower high-jump challenge, fireworks, and ambient world events (fly-overs, cruising boats).
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { clamp } from './utils.js';
import { Marker } from './missions.js';
import { ISL } from './world2.js';
import { spawnForPlayer } from './catalog.js';
import { spawnVehicle, removeVehicle } from './vehicles.js';

const _v = new THREE.Vector3();

export const ACTS = [
  { id: 'street', name: 'מרוץ רחוב', desc: 'סיבוב מהיר ברחובות העיר במכונית על', kind: 'race', mode: 'car', vehicle: 'super', icon: 'ר' },
  { id: 'boat', name: 'מרוץ סירות', desc: 'לאורך החופים — מהנמל ועד מערב המפרץ', kind: 'race', mode: 'boat', vehicle: 'speedboat', icon: 'ס' },
  { id: 'air', name: 'מרוץ אווירי', desc: 'טבעות בשמי העיר ומעל הר הגעש', kind: 'race', mode: 'air', vehicle: 'fighter', icon: 'א' },
  { id: 'drone', name: 'מרוץ רחפנים', desc: 'טבעות צפופות בין עצי הפארק', kind: 'race', mode: 'drone', vehicle: 'drone', icon: 'ח' },
  { id: 'hunt', name: 'ציד אוצרות', desc: '12 תיבות זהב — על גגות, באיים ובמעמקים', kind: 'hunt', icon: '$' },
  { id: 'rare', name: 'רכבים נדירים', desc: '6 כלים בצבעים מיוחדים מוסתרים בעולם', kind: 'rare', icon: '★' },
  { id: 'survive', name: 'שרוד את המשטרה', desc: '5 כוכבים — החזק מעמד 90 שניות', kind: 'survive', icon: '!' },
  { id: 'rescue', name: 'חילוץ ימי', desc: 'אסוף ניצול מהים והבא אותו לחוף', kind: 'rescue', icon: '+' },
  { id: 'tower', name: 'אתגר הקפיצה הגבוהה', desc: 'הגע לגג המגדל הגבוה בעיר', kind: 'tower', icon: '↑' },
];

export const RARE = [
  { id: 'gold_super', key: 'super', color: '#d4af37', name: 'סופר זהב', x: ISL.treasure.x + 22, z: ISL.treasure.z - 18, yaw: 1 },
  { id: 'chrome_rocket', key: 'rocket', color: '#c9ced6', name: 'רקטה כרום', x: ISL.volcano.x - 46, z: ISL.volcano.z + 22, yaw: Math.PI / 2 },
  { id: 'pink_monster', key: 'monster', color: '#ff2e88', name: 'מפלצת ורודה', x: 300, z: 380, yaw: 0 },
  { id: 'neon_jetski', key: 'jetski', color: '#39ff14', name: 'אופנוע ים ניאון', x: ISL.volcano.x - 140, z: ISL.volcano.z - 170, yaw: 0.6, boat: true },
  { id: 'black_limo', key: 'limo', color: '#0b0b0c', name: 'לימוזינה שחורה', x: -775, z: -110, yaw: Math.PI },
  { id: 'gold_sub', key: 'submarine', color: '#d4af37', name: 'צוללת הזהב', x: ISL.treasure.x + 120, z: ISL.treasure.z - 180, yaw: 0, boat: true },
];

function ringMesh(r, color) {
  const g = new THREE.TorusGeometry(r, Math.max(0.12, r * 0.07), 8, 32);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, toneMapped: false });
  return new THREE.Mesh(g, m);
}

export class Activities {
  constructor() {
    this.cur = null;
    this.chests = [];
    this.rareParked = [];
    this.ambient = { t: 20, list: [] };
    this.fw = [];
  }
  get prof() { return G.ach.p; }

  // ------------------------------------------------------------------ setup once the world exists
  init() {
    const p = this.prof;
    p.treasures = p.treasures || [];
    p.rare = p.rare || {};
    p.best = p.best || {};
    p.done = p.done || {};
    for (const c of this.chests) G.scene.remove(c.mesh);
    this.chests = [];
    const city = G.city, W2 = G.world2, V = ISL.volcano, T = ISL.treasure;
    const tallest = city.grid.items.filter((b) => b.kind === 'building').sort((a, b) => b.maxY - a.maxY)[0];
    this.tallest = tallest;
    const rimA = Math.PI * 0.5;
    const spots = [
      { x: W2.cave.x, z: W2.cave.z, y: W2.cave.y + 0.9, hint: 'במערה תת־ימית ליד אי המטמון' },
      { x: W2.wreck.x + 4, z: W2.wreck.z - 3, y: W2.wreck.y + 1.0, hint: 'בספינה הטבועה' },
      { x: T.x + 16, z: T.z - 8, hint: 'בין עצי הדקל באי המטמון' },
      { x: V.x + Math.cos(rimA) * 104, z: V.z + Math.sin(rimA) * 104, hint: 'על שפת הלוע של הר הגעש' },
      { x: V.x - 52, z: V.z + 34, hint: 'מאחורי ההאנגר בבסיס הסודי' },
      { x: -829, z: -169, y: 0.6 + 9.05, hint: 'על גג האחוזה' },
      { x: (tallest.minX + tallest.maxX) / 2 + 3, z: (tallest.minZ + tallest.maxZ) / 2 + 3, y: tallest.maxY + 0.05, hint: 'על גג המגדל הגבוה בעיר' },
      { x: -989, z: -150, hint: 'בקצה המזח של האחוזה' },
      { x: -446, z: 428, hint: 'בקצה מסלול ההמראה' },
      { x: 700, z: -200, y: null, sea: true, hint: 'בקרקעית הים העמוק ממזרח לעיר' },
      { x: -452, z: 242, hint: 'מתחת למגדל המציל בחוף' },
      { x: 420, z: -420, hint: 'בפינת הרציף הצפון־מזרחית' },
    ];
    spots.forEach((s, i) => {
      const y = s.y != null ? s.y : city.groundHeight(s.x, s.z) + (s.sea ? 0.4 : 0.05);
      const found = p.treasures.includes(i);
      const mesh = this.chestMesh();
      mesh.position.set(s.x, y, s.z);
      mesh.visible = !found;
      G.scene.add(mesh);
      this.chests.push({ i, x: s.x, y, z: s.z, mesh, found, hint: s.hint });
    });
  }

  chestMesh() {
    if (!this.chestGeo) {
      this.chestGeo = new THREE.BoxGeometry(1.1, 0.7, 0.75).translate(0, 0.35, 0);
      this.lidGeo = new THREE.CylinderGeometry(0.375, 0.375, 1.1, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, 0.7, 0);
      this.chestMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.7, emissive: 0x2a1600 });
      this.goldMat = new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 0.9, roughness: 0.25, emissive: 0x6a4a00 });
    }
    const g = new THREE.Group();
    g.add(new THREE.Mesh(this.chestGeo, this.chestMat));
    g.add(new THREE.Mesh(this.lidGeo, this.goldMat));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false }));
    glow.position.y = 0.5; g.add(glow);
    return g;
  }

  // ------------------------------------------------------------------ races
  raceDef(id) {
    const city = G.city;
    if (id === 'street') {
      const raw = [[-300, -210], [-100, -210], [100, -210], [300, -210], [300, -10], [300, 190], [100, 190], [-100, 190], [-300, 190], [-300, -10], [-300, -200]];
      const pts = [];
      for (const [x, z] of raw) { const n = city.nearestNode(x, z); if (!pts.length || Math.hypot(pts[pts.length - 1].x - n.x, pts[pts.length - 1].z - n.z) > 30) pts.push({ x: n.x, z: n.z, r: 10 }); }
      return { mode: 'car', pts, start: { x: pts[0].x, z: pts[0].z, yaw: Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z) }, vehicle: 'super' };
    }
    if (id === 'boat') {
      const raw = [[470, 40], [520, 300], [470, 510], [230, 520], [-40, 520], [-300, 520], [-560, 440], [-580, 180], [-600, -40]];
      return { mode: 'boat', pts: raw.map(([x, z]) => ({ x, z, r: 16 })), start: { x: 470, z: -80, yaw: 0 }, vehicle: 'speedboat' };
    }
    if (id === 'air') {
      const raw = [[-437, 230, 50], [-260, 60, 110], [-60, -60, 130], [160, -200, 120], [380, -330, 100], [600, 120, 140], [840, 760, 110], [520, 380, 90], [220, 160, 80]];
      return { mode: 'air', pts: raw.map(([x, z, y]) => ({ x, y, z, r: 16 })), start: { x: -437, z: 380, yaw: Math.PI }, vehicle: 'fighter' };
    }
    if (id === 'drone') {
      const pk = city.places.park || { x: 0, z: 80 };
      const raw = [[0, 20, 3], [18, 30, 5], [30, 10, 4], [22, -14, 6], [0, -24, 3.5], [-20, -12, 5], [-28, 10, 4], [-12, 28, 7], [6, 6, 4]];
      return { mode: 'drone', pts: raw.map(([x, z, y]) => ({ x: pk.x + x, y: city.groundHeight(pk.x + x, pk.z + z) + y, z: pk.z + z, r: 3.2 })), start: { x: pk.x, z: pk.z - 6, yaw: 0 }, vehicle: 'drone' };
    }
    return null;
  }

  start(id) {
    this.cancel(true);
    const A = ACTS.find((a) => a.id === id);
    if (!A) return;
    const P = G.player;
    if (A.kind === 'race') this.startRace(id);
    else if (A.kind === 'hunt') {
      this.prof.huntOn = true; G.ach.dirty();
      const left = this.chests.filter((c) => !c.found);
      G.hud.bigMessage('ציד אוצרות', `נותרו ${left.length} תיבות — הרמזים במפה ובטלפון`, 'title', 4000);
      const near = left.sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
      if (near) { G.waypoint = { x: near.x, z: near.z }; G.game.routeDirty = true; G.hud.notify('הרמז הקרוב: ' + near.hint, 7000); }
    } else if (A.kind === 'rare') {
      this.prof.rareOn = true; G.ach.dirty();
      const left = RARE.filter((r) => !this.prof.rare[r.id]);
      G.hud.bigMessage('רכבים נדירים', left.length ? `נותרו ${left.length} — הם מסומנים במפה` : 'מצאת את כולם!', 'title', 4000);
      const near = left[0]; if (near) { G.waypoint = { x: near.x, z: near.z }; G.game.routeDirty = true; }
    } else if (A.kind === 'survive') {
      if (G.powers) { G.powers.noPolice = false; G.powers.wantedLock = -1; G.powers.setWanted(5); }
      this.cur = { id, kind: 'survive', t: 0, dur: 90 };
      G.hud.bigMessage('שרוד!', 'כל המשטרה בעקבותיך — החזק 90 שניות', 'fail', 3500);
    } else if (A.kind === 'rescue') this.startRescue();
    else if (A.kind === 'tower') {
      const b = this.tallest, x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
      const m = new Marker(x, z, '#25e0ff', { r: 2.4, h: 2.4, y: b.maxY + 0.05 });
      this.cur = { id, kind: 'tower', m, x, z, y: b.maxY, t: 0 };
      G.waypoint = { x, z }; G.game.routeDirty = true;
      G.hud.bigMessage('הקפיצה הגבוהה', `הגיעו לגג המגדל (${Math.round(b.maxY)} מ׳) — קפיצת על, תעופה או מסוק`, 'title', 4500);
    }
  }

  startRace(id) {
    const def = this.raceDef(id);
    const P = G.player;
    G.ui.fade(true, 220);
    setTimeout(() => {
      if (G.state !== 'playing') { G.ui.fade(false, 200); return; }
      // the right ride, at the start line
      if (P.aircraft) P.exitJet(true);
      if (P.vehicle) P.exitVehicle(true);
      if (def.mode === 'car') {
        P.char.pos.set(def.start.x, G.city.groundHeight(def.start.x, def.start.z), def.start.z); P.char.yaw = def.start.yaw; G.cam.yaw = def.start.yaw;
        spawnForPlayer(def.vehicle);
        if (P.vehicle) { P.vehicle.pos.set(def.start.x, G.city.groundHeight(def.start.x, def.start.z), def.start.z); P.vehicle.yaw = def.start.yaw; P.vehicle.vel.set(0, 0, 0); }
      } else if (def.mode === 'boat') {
        P.char.pos.set(def.start.x, 0, def.start.z); spawnForPlayer(def.vehicle);
        if (P.vehicle) { P.vehicle.pos.set(def.start.x, WORLD.WATER_Y, def.start.z); P.vehicle.yaw = def.start.yaw; P.vehicle.vel.set(0, 0, 0); }
      } else if (def.mode === 'air') {
        P.char.pos.set(def.start.x, 0.2, def.start.z);
        const a = G.air.make('fighter', def.start.x, def.start.z, def.start.yaw, {}); P.enterJet(a);
      } else {
        P.char.pos.set(def.start.x, G.city.groundHeight(def.start.x, def.start.z), def.start.z); P.char.yaw = def.start.yaw; G.cam.yaw = def.start.yaw;
        G.air.spawnFor('drone');
      }
      G.cam.snapBehind(); G.cam.jet = null;
      this.cur = { id, kind: 'race', def, i: 0, t: -3, objs: [], lastCount: 4 };
      this.showCheckpoints();
      G.ui.fade(false, 300);
    }, 240);
  }

  showCheckpoints() {
    const c = this.cur;
    for (const o of c.objs) { if (o.dispose) o.dispose(); else G.scene.remove(o); }
    c.objs = [];
    const pts = c.def.pts;
    for (let k = c.i; k < Math.min(pts.length, c.i + 2); k++) {
      const p = pts[k], last = k === pts.length - 1, color = last ? '#ffd23f' : k === c.i ? '#25e0ff' : '#ff2e88';
      if (c.def.mode === 'car' || c.def.mode === 'boat') {
        const m = new Marker(p.x, p.z, color, { r: p.r * 0.55, h: 3.2, y: c.def.mode === 'boat' ? WORLD.WATER_Y + 0.1 : undefined });
        c.objs.push(m);
      } else {
        const ring = ringMesh(p.r, color);
        ring.position.set(p.x, p.y, p.z);
        const n = pts[Math.min(pts.length - 1, k + 1)], q = pts[Math.max(0, k - 1)];
        ring.lookAt(n === p ? q.x : n.x, p.y, n === p ? q.z : n.z);
        G.scene.add(ring); c.objs.push(ring);
      }
    }
    const p = pts[c.i];
    G.waypoint = { x: p.x, z: p.z }; if (G.game) G.game.routeDirty = true;
  }

  // ------------------------------------------------------------------ rescue
  startRescue() {
    const P = G.player;
    const ang = Math.atan2(P.pos.z, P.pos.x) + (Math.random() - 0.5);
    let x = Math.cos(ang) * 620, z = Math.sin(ang) * 620;
    if (!G.city.isWater(x, z)) { x = 560; z = -120; }
    const buoy = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.2, 8, 16).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xff6a00, emissive: 0x401800 }));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshLambertMaterial({ color: 0xe0ac85 }));
    head.position.y = 0.45; buoy.add(ring, head);
    buoy.position.set(x, WORLD.WATER_Y + 0.05, z);
    G.scene.add(buoy);
    this.cur = { id: 'rescue', kind: 'rescue', phase: 0, x, z, buoy, t: 0, dur: 180 };
    G.waypoint = { x, z }; G.game.routeDirty = true;
    G.hud.bigMessage('חילוץ ימי', 'שחיין במצוקה! הגיעו אליו בסירה (או בכל דרך)', 'title', 4200);
  }

  // ------------------------------------------------------------------ fireworks
  fireworks(n = 26) {
    const cx = 120, cz = 520;
    for (let i = 0; i < n; i++) this.fw.push({ t: i * 0.35 + Math.random() * 0.3, x: cx + (Math.random() - 0.5) * 260, z: cz + (Math.random() - 0.5) * 60, y: 0, vy: 0, up: false, color: [Math.random(), Math.random(), Math.random()] });
    if (G.ach) G.ach.event('fireworks');
  }
  updateFireworks(dt) {
    const E = G.effects;
    for (let i = this.fw.length - 1; i >= 0; i--) {
      const f = this.fw[i];
      f.t -= dt;
      if (f.t > 0) continue;
      if (!f.up) { f.up = true; f.y = 2; f.vy = 70 + Math.random() * 25; if (G.audio) G.audio.whoosh(); }
      f.vy -= 30 * dt; f.y += f.vy * dt;
      if (E) E.add.add(f.x, f.y, f.z, 0, -2, 0, 0.4, 0.5, 0.1, 1, 0.8, 0.4, 1, 0.3, 0.1, 1);
      if (f.vy < 8) {
        const c = f.color, s = 0.5 + Math.max(c[0], c[1], c[2]) * 0.5;
        const R = c[0] / s, Gc = c[1] / s, B = c[2] / s;
        if (E) for (let k = 0; k < 70; k++) {
          const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.5) * Math.PI, sp = 14 + Math.random() * 10;
          E.add.add(f.x, f.y, f.z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp, 1.4 + Math.random(), 0.9, 0.2, R, Gc, B, R * 0.6, Gc * 0.6, B * 0.6, 1, 6, 1.2);
        }
        if (E) E.flashLight(f.x, f.y, f.z, 12, 0.3, new THREE.Color(R, Gc, B).getHex());
        if (G.audio) G.audio.explosion(f.x, f.z);
        this.fw.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------ ambient life: fly-overs and boats at sea
  updateAmbient(dt) {
    const A = this.ambient, P = G.player;
    A.t -= dt;
    if (A.t <= 0 && A.list.length < 3 && G.air) {
      A.t = 40 + Math.random() * 50;
      const air = Math.random() < 0.65;
      const ang = Math.random() * Math.PI * 2;
      if (air) {
        const type = Math.random() < 0.6 ? 'airliner' : 'heli';
        const x = P.pos.x + Math.cos(ang) * 900, z = P.pos.z + Math.sin(ang) * 900;
        const yaw = Math.atan2(P.pos.x - x, P.pos.z - z) + (Math.random() - 0.5) * 0.5;
        const a = G.air.make(type, x, z, yaw, { alt: type === 'airliner' ? 260 : 120, speed: 70, throttle: 0.7 });
        a.grounded = false; a.rotor = 1; a.npc = true;
        A.list.push({ a, kind: 'air', yaw, life: 60 });
      }
    }
    for (let i = A.list.length - 1; i >= 0; i--) {
      const e = A.list[i], a = e.a;
      e.life -= dt;
      if (a.alive && !a.driver) {
        // cruise straight and level
        if (a.kind === 'jet') { a.input.thr = 0; a.throttle = 0.7; a.yaw = e.yaw; a.pitch = 0.02; a.roll = 0; a.speed = 70; }
        else { a.input.thr = 0.7; a.input.roll = 0; a.input.pitch = 0; a.driver = null; a.vel.set(Math.sin(e.yaw) * 45, 0, Math.cos(e.yaw) * 45); a.rotor = 1; a.grounded = false; a.pos.y = Math.max(a.pos.y, 100); }
      }
      if (e.life <= 0 || !a.alive || a.driver) {
        if (e.life <= 0 && !a.driver && a.alive) { a.dispose(); const k = G.air.jets.indexOf(a); if (k >= 0) G.air.jets.splice(k, 1); }
        A.list.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    const P = G.player;
    if (!P || G.state !== 'playing') return;
    this.updateFireworks(dt);
    this.updateAmbient(dt);
    const t = G.time;
    // chests: spin, collect
    for (const c of this.chests) {
      if (c.found) continue;
      c.mesh.rotation.y = t * 0.8;
      const d = Math.hypot(P.pos.x - c.x, P.pos.z - c.z), dy = Math.abs((P.aircraft ? P.aircraft.pos.y : P.vehicle ? P.vehicle.pos.y : P.char.pos.y) - c.y);
      if (d < 3.2 && dy < 4.5 && P.state === 'playing') this.collectChest(c);
    }
    // rare vehicles parked in the world
    this.updateRare();
    // tracking: stats-based achievements
    if (P.vehicle && G.ach) {
      const v = P.vehicle;
      if (v.t.bike && Math.abs(v.speed) * 3.6 > 150) G.ach.event('biker');
      if (v.t.sub && v.depth > 30) G.ach.event('deep');
      if ((v.t.boat || v.swimming) && Math.abs(v.speed) > 2) { this.sailAcc = (this.sailAcc || 0) + Math.abs(v.speed) * dt; if (this.sailAcc > 50) { G.ach.event('sailor', this.sailAcc); this.sailAcc = 0; } }
      if (v.t.amphib) { if (v.swimming) this.amphWet = true; else if (this.amphWet && G.city.groundHeight(v.pos.x, v.pos.z) > 0) { this.amphWet = false; G.ach.event('amphib'); } }
    }
    if (P.aircraft && G.ach) { G.ach.event('pilot'); if (P.aircraft.kind === 'heli' && P.aircraft.grounded && P.aircraft.pos.y > 8 && !P.aircraft.spec.remote) G.ach.event('rooftop'); }
    if (G.ach && Math.hypot(P.pos.x - ISL.mansion.x, P.pos.z - ISL.mansion.z) < ISL.mansion.r) G.ach.event('mansion');
    if (G.ach && Math.hypot(P.pos.x - ISL.volcano.x, P.pos.z - ISL.volcano.z) < ISL.volcano.crater) G.ach.event('base');
    // the running activity
    const c = this.cur;
    if (!c) return;
    c.t += dt;
    if (P.state !== 'playing') { this.fail('נכשלת'); return; }
    if (c.kind === 'race') this.updateRace(dt);
    else if (c.kind === 'survive') {
      G.hud.timer(Math.max(0, c.dur - c.t), 'שרוד');
      if (G.powers && G.police && G.police.stars < 5 && c.t > 3) G.powers.setWanted(5);
      if (c.t >= c.dur) { G.powers.setWanted(0); this.finish('שרדת!', 'המשטרה ויתרה — 90 שניות של מרדף'); G.ach.event('survivor'); }
    } else if (c.kind === 'rescue') {
      G.hud.timer(Math.max(0, c.dur - c.t), 'חילוץ');
      if (c.t > c.dur) { this.fail('הזמן נגמר'); return; }
      if (c.phase === 0) {
        c.buoy.position.y = WORLD.WATER_Y + 0.05 + Math.sin(t * 2) * 0.08;
        if (Math.hypot(P.pos.x - c.x, P.pos.z - c.z) < 9 && P.speed < 8) {
          c.phase = 1; G.scene.remove(c.buoy);
          G.waypoint = { x: -470, z: 0 }; G.game.routeDirty = true;
          G.hud.bigMessage('הניצול עלה!', 'עכשיו לחוף הזהב', 'pass', 3000);
          this.dropOff = new Marker(-468, 0, '#3ddc84', { r: 6, h: 2.5 });
        }
      } else if (Math.hypot(P.pos.x + 468, P.pos.z) < 14) { this.finish('החילוץ הצליח', `הניצול בחוף אחרי ${Math.round(c.t)} שניות`); G.ach.event('rescue'); }
    } else if (c.kind === 'tower') {
      c.m.update(t);
      const y = P.aircraft ? P.aircraft.pos.y : P.char.pos.y;
      if (Math.hypot(P.pos.x - c.x, P.pos.z - c.z) < 4 && y > c.y - 1 && y < c.y + 6 && !P.aircraft) { this.finish('על פסגת העיר!', `הגעת לגובה ${Math.round(c.y)} מ׳ תוך ${Math.round(c.t)} שניות`); }
    }
  }

  updateRace(dt) {
    const c = this.cur, P = G.player, def = c.def, pts = def.pts;
    for (const o of c.objs) if (o.update) o.update(G.time);
    if (c.t < 0) {
      const n = Math.ceil(-c.t);
      if (n !== c.lastCount) { c.lastCount = n; G.hud.bigMessage(String(n), 'היכון…', 'title', 900); if (G.audio) G.audio.ui('tick'); }
      // hold still until GO
      if (P.vehicle) { P.vehicle.vel.x *= 0.5; P.vehicle.vel.z *= 0.5; }
      return;
    }
    if (c.lastCount > 0) { c.lastCount = 0; G.hud.bigMessage('צא!', '', 'pass', 900); if (G.audio) G.audio.jingle('pass'); }
    G.hud.timer(c.t, `${c.i}/${pts.length}`);
    // wrong ride or no ride for too long
    const ok = def.mode === 'car' ? !!P.vehicle && !P.vehicle.t.boat : def.mode === 'boat' ? !!(P.vehicle && (P.vehicle.t.boat || P.vehicle.swimming)) : !!P.aircraft;
    c.off = ok ? 0 : (c.off || 0) + dt;
    if (c.off > 12) { this.fail('יצאת מכלי הרכב'); return; }
    const p = pts[c.i];
    const pos = P.aircraft ? P.aircraft.pos : P.vehicle ? P.vehicle.pos : P.char.pos;
    const d = def.mode === 'air' || def.mode === 'drone' ? Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z) : Math.hypot(pos.x - p.x, pos.z - p.z);
    if (d < p.r * (def.mode === 'air' ? 1.25 : 1.05)) {
      c.i++;
      if (G.audio) G.audio.ui('select');
      if (c.i >= pts.length) {
        const best = this.prof.best[c.id];
        const rec = !best || c.t < best;
        if (rec) this.prof.best[c.id] = c.t;
        this.prof.done[c.id] = 1; G.ach.dirty();
        G.ach.event('race');
        G.ach.p.prog.allraces = Object.keys(this.prof.done).filter((k) => ['street', 'boat', 'air', 'drone'].includes(k)).length - 1;
        G.ach.event('allraces');
        this.finish('סיימת!', `זמן: ${c.t.toFixed(1)} שנ׳${rec ? ' · שיא חדש!' : ` · השיא: ${best.toFixed(1)}`}`);
        return;
      }
      this.showCheckpoints();
    }
  }

  collectChest(c) {
    c.found = true; c.mesh.visible = false;
    const p = this.prof;
    if (!p.treasures.includes(c.i)) p.treasures.push(c.i);
    G.ach.dirty();
    const n = p.treasures.length;
    G.hud.bigMessage('תיבת אוצר!', `${n}/${this.chests.length} — ${n === this.chests.length ? 'מצאת את כולן!' : 'המשך לחפש'}`, 'pass', 3200);
    if (G.audio) G.audio.jingle('pass');
    if (G.effects) G.effects.sparks(c.x, c.y + 0.8, c.z, 30);
    G.ach.event('treasure');
    if (n >= this.chests.length) G.ach.event('alltreasure');
    if (p.huntOn) {
      const left = this.chests.filter((x) => !x.found);
      const P = G.player;
      const near = left.sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
      if (near) { G.waypoint = { x: near.x, z: near.z }; G.game.routeDirty = true; setTimeout(() => G.hud.notify('הרמז הבא: ' + near.hint, 6000), 3300); }
    }
  }

  updateRare() {
    const P = G.player;
    for (const r of RARE) {
      let e = this.rareParked.find((x) => x.r === r);
      if (!e) { e = { r, v: null }; this.rareParked.push(e); }
      if (e.v && (!G.vehicles.includes(e.v) || !e.v.alive)) e.v = null;
      if (e.v && !e.v.driver && Math.hypot(P.pos.x - r.x, P.pos.z - r.z) > 800 && Math.hypot(e.v.pos.x - r.x, e.v.pos.z - r.z) < 25) { removeVehicle(e.v); e.v = null; continue; }
      if (e.v) {
        if (e.v.driver === P.char) {
          if (!this.prof.rare[r.id]) {
            this.prof.rare[r.id] = 1; G.ach.dirty(); G.ach.event('rare');
            G.hud.bigMessage('רכב נדיר!', `${r.name} נוסף לטלפון שלך (רכבים › נדירים)`, 'pass', 3800);
          }
          e.v.mission = false; e.v.personal = true; e.v = null; e.taken = G.time;
        }
        continue;
      }
      const d = Math.hypot(P.pos.x - r.x, P.pos.z - r.z);
      if (d < 300 && d > 50 && (!e.taken || G.time - e.taken > 120)) {
        const v = spawnVehicle(r.key, r.x, r.z, r.yaw, { color: r.color, mission: true, parked: !r.boat });
        if (v) { v.rare = r.id; e.v = v; }
      }
    }
  }

  blips(out) {
    const p = this.prof || {};
    if (p.huntOn) for (const c of this.chests) if (!c.found) out.push({ x: c.x, z: c.z, type: 'chest', edge: false });
    if (p.rareOn) for (const r of RARE) if (!p.rare[r.id]) out.push({ x: r.x, z: r.z, type: 'activity', letter: '★', color: '#ffd23f', edge: false });
    const c = this.cur;
    if (c && c.kind === 'race' && c.def.pts[c.i]) out.push({ x: c.def.pts[c.i].x, z: c.def.pts[c.i].z, type: 'objective', color: '#25e0ff', edge: true });
    if (c && c.kind === 'rescue' && c.phase === 0) out.push({ x: c.x, z: c.z, type: 'target', color: '#ff6a00', edge: true });
  }

  finish(title, sub) {
    G.hud.bigMessage(title, sub, 'pass', 4500);
    if (G.audio) G.audio.jingle('pass');
    this.cancel(true);
  }
  fail(reason) {
    G.hud.bigMessage('הפעילות נכשלה', reason, 'fail', 3500);
    this.cancel(true);
  }
  cancel(silent = false) {
    const c = this.cur;
    if (!c) return;
    if (c.objs) for (const o of c.objs) { if (o.dispose) o.dispose(); else G.scene.remove(o); }
    if (c.m) c.m.dispose();
    if (c.buoy) G.scene.remove(c.buoy);
    if (this.dropOff) { this.dropOff.dispose(); this.dropOff = null; }
    if (c.kind === 'survive' && G.powers && G.police && G.police.stars > 0 && !silent) G.powers.setWanted(0);
    G.hud.timer(null);
    G.waypoint = null; if (G.game) G.game.routeDirty = true;
    this.cur = null;
    if (!silent) G.hud.notify('הפעילות בוטלה');
  }
}
