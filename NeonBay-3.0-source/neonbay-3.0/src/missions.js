// Mission framework, story missions, side jobs (taxi, stunts), world markers
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, dist, rng, formatMoney, formatTime, RNG } from './utils.js';
import { spawnVehicle, removeVehicle } from './vehicles.js';
import { DriverAI, LANE } from './traffic.js';
import { randomLook } from './character.js';

// ------------------------------------------------------------------ markers
const markerGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
let markerMat = null;
function getMarkerMat() {
  if (markerMat) return markerMat;
  markerMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uTime: G.uniforms.uTime },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vY; void main(){ vY = position.y + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uTime; varying float vY; void main(){ float a = (1.0 - vY) * (0.55 + 0.15 * sin(uTime * 4.0 + vY * 6.0)); gl_FragColor = vec4(uColor * a * 1.6, a); }',
  });
  return markerMat;
}
export class Marker {
  constructor(x, z, color = '#ffd23f', opts = {}) {
    const r = opts.r || 1.3, h = opts.h || 2.2;
    const mat = getMarkerMat().clone();
    mat.uniforms.uColor.value = new THREE.Color(color);
    mat.uniforms.uTime = G.uniforms.uTime;
    this.cyl = new THREE.Mesh(markerGeo, mat);
    this.cyl.scale.set(r, h, r);
    this.group = new THREE.Group();
    this.group.add(this.cyl);
    this.cyl.position.y = h / 2;
    if (opts.arrow !== false) {
      const am = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), toneMapped: false });
      this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.8, 4), am);
      this.arrow.rotation.x = Math.PI;
      this.arrow.position.y = h + 1.2;
      this.group.add(this.arrow);
    }
    this.x = x; this.z = z; this.r = r;
    const y = opts.y !== undefined ? opts.y : G.city.groundHeight(x, z) + 0.02;
    this.group.position.set(x, y, z);
    G.scene.add(this.group);
  }
  update(t) { if (this.arrow) { this.arrow.position.y = this.cyl.scale.y + 1.2 + Math.sin(t * 3) * 0.25; this.arrow.rotation.y = t * 2; } }
  dispose() { G.scene.remove(this.group); this.cyl.material.dispose(); }
}

// ------------------------------------------------------------------ helpers
function placeNear(x, z, minD = 0) {
  // nearest road lane point to (x,z)
  const city = G.city;
  let best = null, bd = Infinity;
  for (const e of city.edges) {
    const A = city.nodes[e.a], B = city.nodes[e.b];
    for (let s = 15; s < e.len - 15; s += 10) {
      const dx = (B.x - A.x) / e.len, dz = (B.z - A.z) / e.len;
      const px = A.x + dx * s - dz * LANE, pz = A.z + dz * s + dx * LANE;
      const d = Math.hypot(px - x, pz - z);
      if (d < bd && d >= minD) { bd = d; best = { x: px, z: pz, yaw: Math.atan2(dx, dz), e, s, a: e.a, b: e.b }; }
    }
  }
  return best;
}

const SPEAK = { moti: 'מוטי', shoshana: 'שושנה', roni: 'רוני', victor: 'ויקטור', radio: 'קשר משטרתי', client: 'הלקוח' };

// ------------------------------------------------------------------ story
export const STORY = [
  {
    id: 'm1', title: 'ברוך השב', giver: null, auto: true, reward: 200,
    intro: [['moti', 'רוני?! חזרת למפרץ ניאון? אחרי כל השנים האלה?'], ['roni', 'מוטי. רק נחתתי. אין לי כלום — לא כסף, לא אוטו.'], ['moti', 'אז תשיג לעצמך גלגלים ובוא למוסך. יש לי עבודה בשבילך.']],
    steps: [
      { type: 'getCar', text: 'השג רכב — גש לרכב ולחץ {key:enter}' },
      { type: 'goto', place: 'garage', text: 'סע ל<b class="y">מוסך של מוטי</b>', radius: 5 },
    ],
    outro: [['moti', 'הנה הוא! עדיין נוהג כמו משוגע, אה?'], ['moti', 'תשמע, העיר השתנתה. הנחשים של ויקטור משתלטים על הכל.'], ['moti', 'אבל יש כסף לעשות. תחזור אליי כשאתה מוכן — המוסך מסומן במפה.']],
  },
  {
    id: 'm2', title: 'משלוח חם', giver: 'garage', reward: 500,
    intro: [['moti', 'יש חבילה שמחכה לי בנמל. תביא אותה ללקוח במגדלי המפרץ.'], ['moti', 'ויש לך שלוש דקות. הלקוח לא אוהב לחכות.']],
    steps: [
      { type: 'goto', at: 'portPickup', text: 'אסוף את <b class="g">החבילה</b> בנמל', radius: 4, onArrive: (m) => { G.hud.notify('אספת את החבילה!'); if (G.audio) G.audio.pickup(); } },
      { type: 'goto', at: 'downtownDrop', text: 'מסור את החבילה <b class="y">ללקוח</b> במגדלי המפרץ', radius: 5, timer: 180 },
    ],
    outro: [['client', 'בזמן. מוטי לא סתם מדבר עליך.'], ['client', 'הנה הכסף שלך. תעביר לו שלום.']],
  },
  {
    id: 'm3', title: 'גניבה בהזמנה', giver: 'garage', reward: 1200,
    intro: [['moti', 'לקוח רוצה צ׳יטה צהובה. יש אחת חונה בגבעת הגפנים.'], ['moti', 'תביא אותה בלי שריטה — כל נזק יורד לך מהתשלום.'], ['roni', 'ומה עם האזעקה?'], ['moti', 'זה כבר הבעיה שלך, אחי.']],
    steps: [
      { type: 'stealCar', key: 'super', color: '#ffd200', near: 'residential', text: 'מצא את <b class="b">הצ׳יטה הצהובה</b>' },
      { type: 'deliverCar', place: 'garage', text: 'הבא את <b class="b">הצ׳יטה</b> ל<b class="y">מוסך</b>', radius: 6, wanted: 1, payByHealth: true },
    ],
    outro: [['moti', 'יפהפייה! הלקוח ישמח.'], ['moti', 'שמעתי שיש מרוץ הלילה בטיילת. תבוא אליי כשאתה רוצה לנסות.']],
  },
  {
    id: 'm4', title: 'מרוץ לילה', giver: 'garage', reward: 1500,
    intro: [['moti', 'המרוץ מתחיל בטיילת, ליד החוף. שלושה נהגים, תשע נקודות ביקורת.'], ['moti', 'השארתי לך ברק GT ליד המוסך. אל תשבור אותה.']],
    steps: [
      { type: 'spawnCar', key: 'sports', color: '#e10600', at: 'garageCar', text: 'היכנס ל<b class="b">ברק GT</b>' },
      { type: 'goto', at: 'raceStart', text: 'סע ל<b class="y">קו הזינוק</b> בטיילת', radius: 8, vehicleOnly: true },
      { type: 'race' },
    ],
    outro: [['moti', 'וואו! כל העיר מדברת עליך.'], ['moti', 'ועוד משהו — מישהי חשובה רוצה לפגוש אותך. שושנה. המשרד שלה במגדלי המפרץ.']],
  },
  {
    id: 'm5', title: 'ציד נחשים', giver: 'shoshana', reward: 2000,
    intro: [['shoshana', 'אז אתה רוני. מוטי אמר שאתה נוהג טוב. נראה אם אתה גם יודע לסיים עבודה.'], ['shoshana', 'הנחשים של ויקטור מעבירים סחורה בטנדר שחור. אני רוצה שהטנדר הזה יישרף.'], ['shoshana', 'ואם צריך כלים — חנות "התותחן" מסומנת במפה.']],
    steps: [
      { type: 'chase', text: 'השמד את <b class="r">הטנדר של הנחשים</b>' },
    ],
    outro: [['shoshana', 'יפה. ויקטור בטח רותח עכשיו.'], ['shoshana', 'כשתהיה מוכן לעבודה אמיתית — אתה יודע איפה למצוא אותי.']],
  },
  {
    id: 'm6', title: 'המכה הגדולה', giver: 'shoshana', reward: 10000,
    intro: [['shoshana', 'רכב כספים יוצא עכשיו מהבנק. בפנים — הכסף של ויקטור.'], ['shoshana', 'תעצור אותו, תיקח אותו, ותביא אותו למחסן שלי בנמל.'], ['shoshana', 'המשטרה תגיע מהר. אל תוביל אותם אליי.']],
    steps: [
      { type: 'armored', text: 'עצור את <b class="r">רכב הכספים</b> — פגע בו עד שהנהג יברח' },
      { type: 'enterTarget', text: 'היכנס ל<b class="b">רכב הכספים</b>', wanted: 3 },
      { type: 'loseCops', text: '<b class="r">התחמק מהמשטרה</b>' },
      { type: 'deliverCar', place: 'warehouse', text: 'הבא את <b class="b">רכב הכספים</b> ל<b class="y">מחסן בנמל</b>', radius: 7 },
    ],
    outro: [['shoshana', 'עשר אלף. כמו שסיכמנו.'], ['shoshana', 'ויקטור יחפש אותך עכשיו. אבל העיר הזאת... היא כבר שלך.'], ['roni', 'מפרץ ניאון. בית.']],
  },
];

export class Missions {
  constructor() {
    this.done = 0;
    this.active = null;
    this.markers = [];
    this.giverMarkers = {};
    this.promptOverride = false;
    this.noWanted = false;
    this.taxi = null;
    this.stuntDone = new Set();
    this.locs = this.makeLocations();
  }

  makeLocations() {
    const city = G.city, pl = city.places;
    const R = new RNG(777);
    const portG = city.groups.find((g) => g.d === 'PORT' && g.i0 === 8);
    const yard = city.groups.find((g) => g.d === 'PORT' && g.i0 === 6);
    const L = {
      garage: pl.garage, shoshana: pl.shoshana, safehouse: pl.safehouse,
      portPickup: yard ? { x: yard.x0 + 2, z: (yard.z0 + yard.z1) / 2 } : { x: 300, z: 300 },
      downtownDrop: { x: pl.shoshana.x + 30, z: pl.shoshana.z },
      warehouse: portG ? { x: (portG.lot.x0 + portG.lot.x1) / 2 - 20, z: portG.lot.z0 + 44 } : { x: 300, z: 340 },
      raceStart: { x: -400, z: 240 },
      garageCar: null,
    };
    // car spot near garage: on the street in front
    const g = pl.garage;
    if (g.street) L.garageCar = g.street[2];
    // residential parking spot for the yellow car
    const res = city.parking.filter((p) => city.districtAt(p.x, p.z) === 'R');
    L.residential = res.length ? res[Math.floor(res.length / 2)] : city.parking[0];
    // race checkpoints (intersections), loop starting at beach road
    const N = (i, j) => city.nodes[city.nodeId(i, j)];
    const path = [[0, 6], [0, 3], [2, 3], [2, 1], [6, 1], [6, 4], [3, 4], [3, 7], [0, 7]];
    L.race = path.map(([i, j]) => { const n = N(i, j); return { x: n.x, z: n.z }; });
    return L;
  }

  progressText() { return `${this.done} / ${STORY.length}`; }
  // one line for the phone: what the story is doing right now
  statusText() {
    if (this.active && this.active.def) return `במשימה: ${this.active.def.title}`;
    const next = STORY[this.done];
    if (!next) return `כל ${STORY.length} המשימות הושלמו`;
    return `${this.done}/${STORY.length} · הבאה: ${next.title}`;
  }

  // ---------- givers
  refreshGivers() {
    for (const k in this.giverMarkers) this.giverMarkers[k].dispose();
    this.giverMarkers = {};
    if (this.active) return;
    const next = STORY[this.done];
    if (!next || !next.giver) return;
    const p = this.locs[next.giver];
    this.giverMarkers[next.giver] = new Marker(p.x, p.z, next.giver === 'shoshana' ? '#ffd23f' : '#ff9800');
  }

  blips(out) {
    const next = STORY[this.done];
    if (!this.active && next && next.giver) {
      const p = this.locs[next.giver];
      out.push({ x: p.x, z: p.z, type: next.giver === 'shoshana' ? 'boss' : 'garage', edge: true });
    }
    if (this.active && this.active.blips) for (const b of this.active.blips) out.push(b);
    if (this.taxi && this.taxi.dest) out.push({ x: this.taxi.dest.x, z: this.taxi.dest.z, type: 'dest', edge: true });
    if (this.taxi && this.taxi.pickup) out.push({ x: this.taxi.pickup.x, z: this.taxi.pickup.z, type: 'objective', color: '#3ddc84', edge: true });
  }

  // destination for GPS
  gpsTarget() {
    if (this.active && this.active.dest) return { ...this.active.dest, color: '#ffd23f' };
    if (this.taxi && (this.taxi.dest || this.taxi.pickup)) return { ...(this.taxi.dest || this.taxi.pickup), color: '#3ddc84' };
    return null;
  }

  // ---------- events
  onEnterVehicle(v) { if (this.active && this.active.onEnterVehicle) this.active.onEnterVehicle(v); }
  onExitVehicle(v) {
    if (this.taxi && v.key === 'taxi') this.endTaxi('יצאת מהמונית');
    if (this.active && this.active.onExitVehicle) this.active.onExitVehicle(v);
  }
  onPlayerDown(kind) {
    if (this.active) this.fail(kind === 'dead' ? 'חוסלת' : 'נעצרת', true);
    if (this.taxi) this.endTaxi(null);
  }

  // ---------- dialog
  say(lines, done, opts = {}) {
    const m = this.active || this;
    const seq = { lines, i: -1, t: 0, done, cutscene: !!opts.cutscene };
    this.dialog = seq;
    if (seq.cutscene) { G.ui.setLetterbox(true); this.lockPlayer = true; }
    this.nextLine();
    void m;
  }
  nextLine() {
    const d = this.dialog; if (!d) return;
    d.i++; d.t = 0;
    if (d.i >= d.lines.length) {
      this.dialog = null;
      G.hud.clearSubtitle();
      if (d.cutscene) { G.ui.setLetterbox(false); this.lockPlayer = false; G.cam.override = null; }
      if (d.done) d.done();
      return;
    }
    const [who, text] = d.lines[d.i];
    d.dur = Math.max(2.6, text.length * 0.065 + 1.2);
    G.hud.subtitle(SPEAK[who] || who, text, 0);
  }
  updateDialog(dt) {
    const d = this.dialog; if (!d) return;
    d.t += dt;
    if (d.t > d.dur || (d.t > 0.35 && G.input.hit('skip') && d.cutscene)) this.nextLine();
  }

  cutCam(target, dist = 7, height = 3) {
    const P = G.player.pos;
    const ang = G.cam.yaw + 0.9;
    const pos = new THREE.Vector3(target.x + Math.sin(ang) * dist, G.city.groundHeight(target.x, target.z) + height, target.z + Math.cos(ang) * dist);
    G.cam.override = { pos, look: new THREE.Vector3(target.x, G.city.groundHeight(target.x, target.z) + 1.4, target.z), fov: 50, from: G.camera.position.clone(), dur: 1.2, t: 0 };
    void P;
  }

  // ---------- story mission lifecycle
  startStory(idx) {
    const def = STORY[idx];
    if (!def) return;
    const m = { def, idx, step: -1, t: 0, t0: G.time, blips: [], dest: null, cleanup: [], vehicles: [], peds: [], markers: [], timer: null, data: {} };
    this.active = m;
    this.refreshGivers();
    G.hud.bigMessage(def.title, '', 'title', 3000);
    if (G.audio) G.audio.ui('select');
    const after = () => this.advance();
    if (def.intro) {
      const giver = def.giver ? this.locs[def.giver] : G.player.pos;
      if (def.giver && !G.player.vehicle) this.cutCam(giver, 6, 2.4);
      this.say(def.intro, after, { cutscene: !!def.giver });
    } else after();
  }

  advance() {
    const m = this.active; if (!m) return;
    this.clearStep(m);
    m.step++;
    if (m.step >= m.def.steps.length) { this.pass(); return; }
    const st = m.def.steps[m.step];
    m.st = st; m.t = 0;
    if (st.text) G.hud.objective(st.text, 9000);
    this.beginStep(m, st);
  }

  clearStep(m) {
    for (const mk of m.markers) mk.dispose();
    m.markers = []; m.blips = []; m.dest = null;
    G.hud.timer(null); G.hud.targetBar(null);
  }

  setDest(m, p, color = '#ffd23f', radius = 4) {
    m.dest = { x: p.x, z: p.z };
    m.blips.push({ x: p.x, z: p.z, type: 'objective', color, edge: true });
    m.markers.push(new Marker(p.x, p.z, color, { r: radius * 0.6 + 0.6 }));
    if (G.game) G.game.routeDirty = true;
  }

  beginStep(m, st) {
    const P = G.player;
    switch (st.type) {
      case 'getCar': break;
      case 'goto': {
        const p = st.place ? this.locs[st.place] : this.locs[st.at];
        this.setDest(m, p, '#ffd23f', st.radius || 4);
        if (st.timer) m.timer = st.timer;
        break;
      }
      case 'stealCar': {
        const sp = this.locs[st.near];
        const v = spawnVehicle(st.key, sp.x, sp.z, sp.yaw, { color: st.color, mission: true, parked: true });
        m.vehicles.push(v); m.data.car = v;
        m.blips.push({ x: v.pos.x, z: v.pos.z, type: 'target', color: '#25b5ff', edge: true, follow: v });
        m.dest = { x: v.pos.x, z: v.pos.z };
        if (G.game) G.game.routeDirty = true;
        break;
      }
      case 'deliverCar': {
        const p = this.locs[st.place];
        this.setDest(m, p, '#ffd23f', st.radius || 5);
        if (st.wanted && G.police) { G.police.setStars(Math.max(G.police.stars, st.wanted)); G.hud.notify('<b class="r">האזעקה הופעלה!</b> המשטרה בדרך'); }
        break;
      }
      case 'spawnCar': {
        const sp = this.locs[st.at] || placeNear(P.pos.x + 10, P.pos.z);
        const v = spawnVehicle(st.key, sp.x, sp.z, sp.yaw || 0, { color: st.color, mission: true, parked: true });
        m.vehicles.push(v); m.data.car = v;
        m.blips.push({ x: v.pos.x, z: v.pos.z, type: 'target', color: '#25b5ff', edge: true, follow: v });
        m.dest = { x: v.pos.x, z: v.pos.z };
        break;
      }
      case 'race': this.beginRace(m); break;
      case 'chase': this.beginChase(m); break;
      case 'armored': this.beginArmored(m); break;
      case 'enterTarget': {
        const v = m.data.car;
        m.blips.push({ x: v.pos.x, z: v.pos.z, type: 'target', color: '#25b5ff', edge: true, follow: v });
        break;
      }
      case 'loseCops': {
        if (G.police && G.police.stars < 2) G.police.setStars(2);
        break;
      }
    }
  }

  updateStep(m, dt) {
    const st = m.st; if (!st || m.finishing) return;
    const P = G.player;
    m.t += dt;
    for (const b of m.blips) if (b.follow) { b.x = b.follow.pos.x; b.z = b.follow.pos.z; if (m.dest && b.follow === m.data.car && (st.type === 'stealCar' || st.type === 'spawnCar' || st.type === 'enterTarget')) { m.dest.x = b.x; m.dest.z = b.z; } }
    if (m.timer !== null && m.timer !== undefined) {
      m.timer -= dt;
      G.hud.timer(m.timer);
      if (m.timer <= 0) { this.fail('נגמר הזמן'); return; }
    }
    switch (st.type) {
      case 'getCar': if (P.vehicle) this.advance(); break;
      case 'goto': {
        const p = m.dest;
        if (!p) break;
        if (st.vehicleOnly && !P.vehicle) { G.hud.objective('חזור ל<b class="b">רכב</b>', 0); m.hint = true; break; }
        else if (m.hint) { m.hint = false; G.hud.objective(st.text, 6000); }
        const r = (st.radius || 4) + (P.vehicle ? 1.5 : 0);
        if (dist(P.pos.x, P.pos.z, p.x, p.z) < r && !P.aircraft && (!P.vehicle || Math.abs(P.vehicle.speed) < 8)) {
          if (st.onArrive) st.onArrive(m);
          this.advance();
        }
        break;
      }
      case 'stealCar': case 'spawnCar': {
        const v = m.data.car;
        if (!v.alive) { this.fail('הרכב הושמד'); return; }
        if (P.vehicle === v) this.advance();
        break;
      }
      case 'deliverCar': {
        const v = m.data.car;
        if (!v || !v.alive) { this.fail('הרכב הושמד'); return; }
        G.hud.targetBar('מצב הרכב', v.health / v.maxHealth);
        if (P.vehicle !== v) { G.hud.objective('חזור ל<b class="b">רכב</b>', 0); m.hint = true; break; }
        else if (m.hint) { m.hint = false; G.hud.objective(st.text, 6000); }
        const p = m.dest;
        if (dist(v.pos.x, v.pos.z, p.x, p.z) < (st.radius || 5) && Math.abs(v.speed) < 4) {
          if (G.police && G.police.stars > 0 && m.def.id === 'm6') { G.hud.objective('<b class="r">התחמק מהמשטרה</b> לפני שאתה נכנס למחסן!', 4000); break; }
          if (st.payByHealth) m.rewardMul = clamp(v.health / v.maxHealth, 0.3, 1);
          P.exitVehicle(true);
          v.locked = true; v.mission = true;
          if (G.police) G.police.clear();
          this.advance();
        }
        break;
      }
      case 'race': this.updateRace(m, dt); break;
      case 'chase': this.updateChase(m, dt); break;
      case 'armored': this.updateArmored(m, dt); break;
      case 'enterTarget': {
        const v = m.data.car;
        if (!v.alive) { this.fail('רכב הכספים הושמד'); return; }
        if (P.vehicle === v) { if (G.police) G.police.setStars(Math.max(G.police.stars, st.wanted || 3)); this.advance(); }
        break;
      }
      case 'loseCops': {
        const v = m.data.car;
        if (v && !v.alive) { this.fail('רכב הכספים הושמד'); return; }
        if (v) G.hud.targetBar('רכב הכספים', v.health / v.maxHealth);
        if (G.police && G.police.stars === 0) { G.hud.notify('איבדת אותם!'); this.advance(); }
        break;
      }
    }
  }

  pass() {
    const m = this.active;
    const def = m.def;
    const reward = Math.round(def.reward * (m.rewardMul || 1));
    const finish = () => {
      G.player.addMoney(reward);
      G.hud.bigMessage('המשימה הושלמה!', '+' + formatMoney(reward) + '  ·  זמן ' + formatTime(G.time - m.t0), 'pass', 4800);
      if (G.audio) G.audio.jingle('pass');
      this.done = Math.max(this.done, m.idx + 1);
      G.pedSys.snakesHostile = this.done >= 5;
      G.stats.missions = this.done;
      this.cleanup(m, false);
      this.active = null;
      this.refreshGivers();
      G.hud.objective(null);
      if (G.game) { G.game.saveGame(true); G.game.routeDirty = true; }
      if (this.done >= STORY.length) setTimeout(() => G.game && G.game.showEnding(), 5000);
      else setTimeout(() => {
        const next = STORY[this.done];
        if (next && !this.active) G.hud.notify(`משימה חדשה זמינה: <b class="y">${next.title}</b> — ${next.giver === 'shoshana' ? 'אצל שושנה (ש)' : 'במוסך של מוטי (מ)'}`, 7000);
      }, 5200);
    };
    this.clearStep(m);
    m.st = null; m.finishing = true;
    if (def.outro) this.say(def.outro, finish, { cutscene: false });
    else finish();
  }

  fail(reason, quiet = false) {
    const m = this.active; if (!m) return;
    this.clearStep(m);
    this.dialog = null; G.ui.setLetterbox(false); this.lockPlayer = false; G.cam.override = null;
    if (!quiet) { G.hud.bigMessage('המשימה נכשלה', reason, 'fail', 4000); if (G.audio) G.audio.jingle('fail'); }
    else setTimeout(() => G.hud.notify(`המשימה נכשלה: ${reason}`), 4500);
    this.cleanup(m, true);
    this.active = null;
    G.hud.objective(null);
    this.refreshGivers();
    if (G.game) G.game.routeDirty = true;
  }

  cleanup(m, failed) {
    for (const mk of m.markers) mk.dispose();
    for (const v of m.vehicles) {
      if (!G.vehicles.includes(v)) continue;
      if (G.player.vehicle === v) { v.mission = false; continue; }
      v.mission = false;
      if (failed || !v.keep) { if (v.ai) v.ai = null; removeVehicle(v); }
    }
    for (const p of m.peds) if (G.pedSys.peds.includes(p)) { p.mission = false; if (!p.alive || failed) G.pedSys.remove(p); else if (p.ai && p.ai.reattach) p.ai.reattach(); }
    if (m.racers) for (const r of m.racers) if (G.vehicles.includes(r.v)) removeVehicle(r.v);
    G.hud.timer(null); G.hud.targetBar(null);
    this.maxWanted = undefined; this.wantedMul = undefined;
  }

  // ---------- race
  beginRace(m) {
    const P = G.player, L = this.locs.race;
    const start = this.locs.raceStart;
    m.data.cp = 0; m.data.state = 'count'; m.data.count = 4;
    m.racers = [];
    const colors = ['#00a2ff', '#ffcc00', '#00c48c'];
    const v0 = P.vehicle;
    // line up racers behind/next to the player, heading north on beach road
    for (let i = 0; i < 3; i++) {
      const x = start.x - 2.2 + (i % 2 ? 4.4 : 0) * (i === 2 ? 0 : 1) + (i === 2 ? 4.4 : 0);
      const z = start.z + 9 + i * 7;
      const v = spawnVehicle(i === 1 ? 'super' : 'sports', x, z, Math.PI, { color: colors[i], mission: true });
      if (!v) continue;
      v.sleeping = false;
      const ai = G.traffic.makeDriver(v, { mode: 'goto', cruise: 0, ignoreLights: true });
      ai.raceIdx = 0; ai.turnSpeed = 13; ai.raceMode = true;
      G.traffic.cars.add(v);
      m.racers.push({ v, ai, cp: 0, done: false, place: 0 });
    }
    if (v0) { v0.pos.set(start.x - 2.2, v0.pos.y, start.z); v0.yaw = Math.PI; v0.vel.set(0, 0, 0); v0.yawRate = 0; G.cam.snapBehind(); }
    this.lockPlayer = true;
    m.data.cpMarker = null;
    this.raceMarker(m);
    if (G.police) G.police.clear();
    this.maxWanted = 0;
  }
  raceMarker(m) {
    for (const mk of m.markers) mk.dispose();
    m.markers = []; m.blips = [];
    const L = this.locs.race;
    const c = L[m.data.cp];
    if (!c) return;
    m.markers.push(new Marker(c.x, c.z, '#25e0ff', { r: 6, h: 9 }));
    m.blips.push({ x: c.x, z: c.z, type: 'objective', color: '#25e0ff', edge: true });
    const n = L[m.data.cp + 1];
    if (n) m.blips.push({ x: n.x, z: n.z, type: 'objective', color: '#1a7f99', edge: false });
    m.dest = { x: c.x, z: c.z };
    if (G.game) G.game.routeDirty = true;
  }
  updateRace(m, dt) {
    const P = G.player, L = this.locs.race, d = m.data;
    if (d.state === 'count') {
      d.count -= dt;
      const n = Math.ceil(d.count - 1);
      if (n !== d.lastN) { d.lastN = n; if (n > 0) { G.hud.bigMessage(String(n), '', 'count', 900); if (G.audio) G.audio.ui('tick'); } else { G.hud.bigMessage('סע!', '', 'count', 900); if (G.audio) G.audio.ui('select'); } }
      for (const r of m.racers) { r.v.input.throttle = 0; r.v.input.handbrake = true; }
      if (P.vehicle) { P.vehicle.input.throttle = 0; P.vehicle.vel.set(0, 0, 0); }
      if (d.count <= 1) {
        d.state = 'go'; this.lockPlayer = false;
        for (const r of m.racers) { this.racerNext(r); }
        G.hud.objective('עבור בכל <b class="c">נקודות הביקורת</b> וסיים ראשון!', 5000);
      }
      return;
    }
    if (!P.vehicle) { G.hud.objective('חזור לרכב!', 0); }
    // player checkpoint
    const c = L[d.cp];
    if (c && dist(P.pos.x, P.pos.z, c.x, c.z) < 9) {
      d.cp++;
      if (G.audio) G.audio.ui('select');
      if (d.cp >= L.length) {
        const place = 1 + m.racers.filter((r) => r.done).length;
        if (place === 1) { this.maxWanted = undefined; this.advance(); }
        else this.fail(`הגעת למקום ${place}`);
        return;
      }
      this.raceMarker(m);
    }
    // racers
    let ahead = 0;
    for (const r of m.racers) {
      if (r.done || !r.v.alive) continue;
      const rc = L[r.cp];
      if (dist(r.v.pos.x, r.v.pos.z, rc.x, rc.z) < 12) { r.cp++; if (r.cp >= L.length) { r.done = true; r.v.input.throttle = 0; r.ai.mode = 'wander'; r.ai.dest = null; continue; } this.racerNext(r); }
      // rubber band
      const progP = d.cp * 1000 - dist(P.pos.x, P.pos.z, L[Math.min(d.cp, L.length - 1)].x, L[Math.min(d.cp, L.length - 1)].z);
      const progR = r.cp * 1000 - dist(r.v.pos.x, r.v.pos.z, rc.x, rc.z);
      const diff = progR - progP;
      r.ai.cruise = clamp(31 - diff * 0.02, 20, 40);
      r.ai.chaseSpeed = r.ai.cruise;
      if (progR > progP) ahead++;
    }
    G.hud.targetBar(`מקום ${ahead + 1} מתוך ${m.racers.length + 1} · נקודה ${d.cp + 1}/${L.length}`, d.cp / L.length);
  }
  racerNext(r) {
    const L = this.locs.race;
    const c = L[Math.min(r.cp, L.length - 1)];
    r.ai.mode = 'goto';
    r.ai.arriveDist = 10;
    r.ai.setDestination(c.x, c.z, null);
  }

  // ---------- chase (snake van)
  beginChase(m) {
    const P = G.player;
    // spawn van ~250m away on a road
    let sp = null;
    for (let t = 0; t < 30 && !sp; t++) {
      const a = rng.range(0, Math.PI * 2);
      const p = placeNear(P.pos.x + Math.cos(a) * 230, P.pos.z + Math.sin(a) * 230);
      if (p && dist(p.x, p.z, P.pos.x, P.pos.z) > 150) sp = p;
    }
    const v = spawnVehicle('van', sp.x, sp.z, sp.yaw, { color: '#111111', mission: true });
    v.health = v.maxHealth = 1100;
    v.autoTarget = true; // touch auto-aim may lock onto it
    v.sleeping = false;
    const ai = G.traffic.makeDriver(v, { mode: 'wander', cruise: 12 });
    ai.placeOnEdge(sp.a, sp.b, sp.s);
    G.traffic.cars.add(v);
    m.vehicles.push(v); m.data.car = v;
    m.blips.push({ x: v.pos.x, z: v.pos.z, type: 'target', color: '#ff3b3b', edge: true, follow: v });
    m.dest = { x: v.pos.x, z: v.pos.z };
    m.data.spotted = false; m.data.farT = 0;
    // passenger gangster
    m.data.routeT = 0;
  }
  updateChase(m, dt) {
    const P = G.player, v = m.data.car;
    m.blips[0].x = v.pos.x; m.blips[0].z = v.pos.z;
    m.dest = { x: v.pos.x, z: v.pos.z };
    m.data.routeT -= dt; if (m.data.routeT <= 0) { m.data.routeT = 1.5; if (G.game) G.game.routeDirty = true; }
    if (!v.alive) { this.advance(); return; }
    G.hud.targetBar('הטנדר של הנחשים', v.health / v.maxHealth);
    const d = dist(P.pos.x, P.pos.z, v.pos.x, v.pos.z);
    if (!m.data.spotted && d < 70) {
      m.data.spotted = true;
      if (v.ai) { v.ai.mode = 'flee'; v.ai.panicT = 999; v.ai.threat = P.pos; v.ai.cruise = 24; }
      G.hud.subtitle(SPEAK.victor, 'הם עלו עלינו! סע, סע!', 3000);
    }
    if (v.ai && m.data.spotted) { v.ai.threat = P.pos; v.ai.cruise = 23; v.ai.panicT = 999; }
    if (P.vehicle === v) { /* player stole it - just blow it up */ }
    if (d > 320) { m.data.farT += dt; if (m.data.farT > 12) this.fail('הטנדר ברח'); } else m.data.farT = 0;
  }

  // ---------- armored truck
  beginArmored(m) {
    const city = G.city;
    const start = placeNear(city.places.shoshana.x - 60, city.places.shoshana.z - 50);
    const v = spawnVehicle('armored', start.x, start.z, start.yaw, { mission: true });
    v.sleeping = false;
    const ai = G.traffic.makeDriver(v, { mode: 'goto', cruise: 13 });
    ai.placeOnEdge(start.a, start.b, start.s);
    G.traffic.cars.add(v);
    const dests = [{ x: -380, z: 380 }, { x: 380, z: -380 }, { x: -380, z: -380 }];
    let di = 0;
    const go = () => { di = (di + 1) % dests.length; ai.setDestination(dests[di].x, dests[di].z, go); };
    ai.setDestination(dests[0].x, dests[0].z, go);
    m.vehicles.push(v); m.data.car = v; v.keep = true;
    m.blips.push({ x: v.pos.x, z: v.pos.z, type: 'target', color: '#ff3b3b', edge: true, follow: v });
    m.dest = { x: v.pos.x, z: v.pos.z };
    m.data.routeT = 0;
    this.wantedMul = 0.3;
  }
  updateArmored(m, dt) {
    const P = G.player, v = m.data.car;
    m.dest = { x: v.pos.x, z: v.pos.z };
    m.data.routeT -= dt; if (m.data.routeT <= 0) { m.data.routeT = 1.5; if (G.game) G.game.routeDirty = true; }
    if (!v.alive) { this.fail('רכב הכספים הושמד'); return; }
    const frac = v.health / v.maxHealth;
    G.hud.targetBar('רכב הכספים', frac);
    const d = dist(P.pos.x, P.pos.z, v.pos.x, v.pos.z);
    if (d < 60 && v.ai && v.ai.mode !== 'flee') { v.ai.mode = 'flee'; v.ai.threat = P.pos; v.ai.panicT = 999; v.ai.cruise = 22; v.ai.dest = null; v.ai.path = null; }
    if (v.ai && v.ai.mode === 'flee') v.ai.threat = P.pos;
    if (frac < 0.72 && v.driver && v.driver.placeholder) {
      v.health = Math.max(v.health, v.maxHealth * 0.5);
      const ped = v.ejectDriver(false);
      v.ai = null; G.traffic.release(v);
      if (ped) { ped.ai.panic(P.pos.x, P.pos.z, P.char); }
      v.input.throttle = 0; v.input.handbrake = true;
      G.hud.notify('הנהג ברח מהרכב!');
      this.wantedMul = undefined;
      this.advance();
    }
  }

  // ---------- side: taxi
  toggleTaxi() {
    if (this.active) { G.hud.notify('לא ניתן לעבוד במונית בזמן משימה'); return; }
    if (this.taxi) { this.endTaxi('סיימת את המשמרת'); return; }
    this.taxi = { fares: 0, earned: 0, pickup: null, dest: null, timer: 0, pass: null, marker: null };
    G.hud.bigMessage('נהג מונית', 'אסוף נוסעים והבא אותם ליעד', 'title', 2500);
    this.taxiNext();
  }
  taxiNext() {
    const P = G.player, t = this.taxi;
    const city = G.city;
    let spot = null;
    for (let k = 0; k < 40 && !spot; k++) {
      const g = rng.pick(city.groups);
      const s = rng.range(0, g.ring.len);
      const p = city.ringPoint(g, s, { x: 0, z: 0 });
      const d = dist(p.x, p.z, P.pos.x, P.pos.z);
      if (d > 60 && d < 220) spot = { x: p.x, z: p.z };
    }
    if (!spot) spot = { x: P.pos.x + 50, z: P.pos.z };
    t.pickup = spot; t.dest = null;
    const c = G.pedSys.create(randomLook(), spot.x, spot.z);
    c.mission = true; c.ai.state = 'idle'; c.ai.update = () => { c.vel.x *= 0.8; c.vel.z *= 0.8; };
    t.pass = c;
    t.marker = new Marker(spot.x, spot.z, '#3ddc84', { r: 2.2 });
    t.timer = 0;
    G.hud.objective('אסוף את <b class="g">הנוסע</b>', 5000);
    if (G.game) G.game.routeDirty = true;
  }
  updateTaxi(dt) {
    const t = this.taxi; if (!t) return;
    const P = G.player, v = P.vehicle;
    if (!v || v.key !== 'taxi') { this.endTaxi('יצאת מהמונית'); return; }
    if (t.pickup) {
      if (!t.pass.alive) { if (t.marker) t.marker.dispose(); t.marker = null; G.pedSys.remove(t.pass); this.taxiNext(); return; }
      if (dist(v.pos.x, v.pos.z, t.pickup.x, t.pickup.z) < 7 && Math.abs(v.speed) < 2) {
        t.marker.dispose(); t.marker = null;
        G.pedSys.remove(t.pass); t.pass = null;
        // destination far away
        const city = G.city;
        let d = null;
        for (let k = 0; k < 50 && !d; k++) {
          const g = rng.pick(city.groups);
          const p = city.ringPoint(g, rng.range(0, g.ring.len), { x: 0, z: 0 });
          const dd = dist(p.x, p.z, v.pos.x, v.pos.z);
          if (dd > 250 && dd < 650) d = { x: p.x, z: p.z, len: dd };
        }
        t.dest = d; t.pickup = null;
        t.timer = d.len / 11 + 25; t.fare = Math.round(40 + d.len / 6);
        t.marker = new Marker(d.x, d.z, '#ffd23f', { r: 2.5 });
        G.hud.objective(`קח את הנוסע ל<b class="y">${city.districtName(d.x, d.z)}</b>`, 5000);
        if (G.audio) G.audio.door();
        if (G.game) G.game.routeDirty = true;
      }
    } else if (t.dest) {
      t.timer -= dt;
      G.hud.timer(t.timer);
      if (t.timer <= 0) { this.endTaxi('הנוסע ירד באמצע — נגמר הזמן'); return; }
      if (dist(v.pos.x, v.pos.z, t.dest.x, t.dest.z) < 7 && Math.abs(v.speed) < 2) {
        const bonus = Math.round(t.timer * 2);
        t.fares++; t.earned += t.fare + bonus;
        P.addMoney(t.fare + bonus);
        G.hud.bigMessage('נסיעה הושלמה', `${formatMoney(t.fare)} + טיפ ${formatMoney(bonus)}`, 'pass', 2500);
        if (G.audio) G.audio.ui('buy');
        t.marker.dispose(); t.marker = null; t.dest = null;
        G.hud.timer(null);
        this.taxiNext();
      }
    }
  }
  endTaxi(reason) {
    const t = this.taxi; if (!t) return;
    if (t.marker) t.marker.dispose();
    if (t.pass && G.pedSys.peds.includes(t.pass)) G.pedSys.remove(t.pass);
    this.taxi = null;
    G.hud.timer(null); G.hud.objective(null);
    if (reason) G.hud.notify(`${reason}. נסיעות: ${t.fares} · הרווחת ${formatMoney(t.earned)}`);
    if (G.game) G.game.routeDirty = true;
  }

  // ---------- main update
  update(dt) {
    const P = G.player;
    this.updateDialog(dt);
    const t = G.time;
    for (const k in this.giverMarkers) this.giverMarkers[k].update(t);
    if (this.active) for (const mk of this.active.markers) mk.update(t);
    if (this.taxi && this.taxi.marker) this.taxi.marker.update(t);
    if (P.state !== 'playing') return;
    if (this.active) {
      if (!this.dialog || !this.dialog.cutscene) this.updateStep(this.active, dt);
    } else {
      // start next story mission by entering marker
      const next = STORY[this.done];
      if (next && next.giver) {
        const p = this.locs[next.giver];
        const d = dist(P.pos.x, P.pos.z, p.x, p.z);
        if (d < 2.6 && !P.aircraft && !P.char.chute && (!P.vehicle || Math.abs(P.vehicle.speed) < 3)) {
          if (G.police && G.police.stars > 0) { if (!this._wn || t - this._wn > 4) { this._wn = t; G.hud.notify('התחמק מהמשטרה לפני שמתחילים משימה'); } }
          else { if (P.vehicle) P.exitVehicle(true); if (this.taxi) this.endTaxi(null); this.startStory(this.done); }
        }
      }
      this.updateTaxi(dt);
    }
  }
}
