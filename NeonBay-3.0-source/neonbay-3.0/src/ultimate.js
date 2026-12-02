// The phone (I / ` / phone button): every ULTIMATE feature in one working menu —
// powers, vehicles & garage, weapons, world control, teleports, activities, outfits, achievements, HUD & camera settings.
import { G, WORLD } from './globals.js';
import { CATS, CATALOG, stats, spawnForPlayer, entry, nameOf } from './catalog.js';
import { WEAPONS, WEAPON_ORDER, WEAPON_TINTS } from './weapons.js';
import { ICONS } from './hud.js';
import { thumb, thumbCount, disposeThumbs } from './thumbs.js';
import { ISL } from './world2.js';
import { WEATHERS } from './weather.js';
import { OUTFITS } from './character.js';
import { ACH } from './achievements.js';
import { ACTS, RARE } from './activities.js';
import { VTYPES } from './vehicles.js';

const svg = (d, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
const IC = {
  powers: svg('M13 2 4 14h7l-1 8 9-12h-7z'),
  vehicles: svg('M5 11l1.6-4.4A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.6L19 11a2 2 0 0 1 2 2v4h-2a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H3v-4a2 2 0 0 1 2-2zm2.2 0h9.6l-1.1-3.4a1 1 0 0 0-.9-.6H9.2a1 1 0 0 0-.9.6z'),
  weapons: svg('M2 9h15v3h-5l-1 2v5H8v-5H2zM17 9h5v2h-5z'),
  world: svg('M6 18a4 4 0 0 1-.6-8A6 6 0 0 1 17 8.6 4.7 4.7 0 0 1 18 18z'),
  teleport: svg('M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'),
  acts: svg('M5 2h2v20H5zM8 3h11l-2 4 2 4H8z'),
  char: svg('M12 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm-7 20v-3a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v3z'),
  ach: svg('M7 3h10v3h4v3a5 5 0 0 1-4.6 5A5 5 0 0 1 13 17v2h3v3H8v-3h3v-2a5 5 0 0 1-3.4-3A5 5 0 0 1 3 9V6h4zm-2 5v1a3 3 0 0 0 2 2.8V8zm12 0v3.8A3 3 0 0 0 19 9V8z'),
  settings: svg('M4 6h10v2H4zm12-1h2v4h-2zM4 16h4v2H4zm6-1h2v4h-2zm4 1h6v2h-6zM18 6h2v2h-2zM4 11h2v2H4zm4-1h2v4H8zm4 1h8v2h-8z'),
  city: svg('M3 21V9l5-3v4l5-3v4l5-3v13zm3-2h2v-3H6zm5 0h2v-3h-2zm5 0h2v-3h-2z'),
  star: svg('M12 2l3 6.5 7 .8-5.2 4.7 1.5 7L12 17.6 5.7 21l1.5-7L2 9.3l7-.8z'),
  close: svg('M6 5l6 6 6-6 1 1-6 6 6 6-1 1-6-6-6 6-1-1 6-6-6-6z'),
};
const TABS = [
  ['powers', 'כוחות'], ['vehicles', 'רכבים'], ['weapons', 'נשק'], ['world', 'עולם'], ['teleport', 'טלפורט'],
  ['acts', 'פעילויות'], ['char', 'דמות'], ['city', 'העיר'], ['ach', 'הישגים'], ['settings', 'תצוגה'],
];
const POWERS = [
  ['god', 'GOD MODE', 'אלמוות: אין נזק, אין טביעה, אין מעצר'],
  ['fly', 'FLY MODE', 'תעופה חופשית · רווח להמראה'],
  ['superSpeed', 'SUPER SPEED', 'ריצה מהירה במיוחד'],
  ['superJump', 'SUPER JUMP', 'קפיצות ענק + קפיצה כפולה'],
  ['infAmmo', 'INFINITE AMMO', 'בלי טעינה, בלי סוף'],
  ['underwater', 'UNDERWATER', 'צלילה ללא הגבלת אוויר (C)'],
  ['slowmo', 'SLOW MOTION', 'הזמן מאט סביבך'],
  ['noPolice', 'NO POLICE', 'בלי כוכבי חיפוש'],
];
const PAINTS = ['#e10600', '#ff6a00', '#ffd23f', '#39ff14', '#00a2ff', '#25e0ff', '#7b2ff7', '#ff2e88', '#ffffff', '#c0c0c0', '#1b1b1b', '#d4af37'];

function h(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
const bar = (v) => `<i class="bar"><b style="width:${Math.round(v * 100)}%"></b></i>`;

export class Phone {
  constructor(root) {
    this.tab = 'powers';
    this.cat = 'all';
    const el = document.createElement('div');
    el.className = 'phone';
    el.innerHTML = `<div class="ph-card" role="dialog" aria-label="טלפון">
      <header><div class="ph-title"><b>NEON</b>OS <span>ULTIMATE</span></div><div class="ph-clock"></div><button class="ph-x" data-a="close" aria-label="סגירה">${IC.close}</button></header>
      <nav class="ph-tabs">${TABS.map(([id, n]) => `<button data-tab="${id}">${IC[id]}<span>${n}</span></button>`).join('')}</nav>
      <section class="ph-body"></section></div>`;
    root.appendChild(el);
    this.el = el;
    this.body = el.querySelector('.ph-body');
    el.addEventListener('click', (e) => this.click(e));
    el.addEventListener('input', (e) => this.input(e));
    el.addEventListener('pointerdown', (e) => { if (e.target === el) this.close(); });
    // HUD button
    const btn = document.createElement('button');
    btn.className = 'hud-phone';
    btn.setAttribute('aria-label', 'טלפון');
    btn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5zm4 14.5a1 1 0 1 0 2 0 1 1 0 0 0-2 0z" fill="currentColor"/></svg><span>טלפון</span>`;
    btn.addEventListener('click', (e) => { e.stopPropagation(); this.open(); });
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    G.hud.root.appendChild(btn);
    this.btn = btn;
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen()) return;
      if (e.code === 'Escape' || e.code === 'KeyI' || e.code === 'Backquote') { e.preventDefault(); e.stopImmediatePropagation(); this.close(); }
    }, true);
  }
  get P() { return G.player; }
  get prof() { return G.ach.p; }
  isOpen() { return this.el.classList.contains('on'); }

  open(tab) {
    if (G.state !== 'playing' || !this.P || this.P.state !== 'playing') return;
    G.state = 'phone';
    G.input.exitLock();
    if (G.touch) G.touch.releaseAll();
    if (tab) this.tab = tab;
    this.el.classList.add('on');
    this.render();
    if (G.audio) G.audio.ui('select');
  }
  // opened by walking into a marker (garage / armory / control room / teleport pad)
  openAt(key, label) {
    const map = { garage: 'vehicles', armory: 'weapons', control: 'world', teleport: 'teleport' };
    this.atMarker = key;
    this.open(map[key] || 'powers');
    if (label) this.toast(label);
  }
  close(after) {
    if (!this.isOpen()) return;
    this.el.classList.remove('on');
    this.atMarker = null;
    if (G.state === 'phone') { G.state = 'playing'; G.input.clearPressed(); G.input.requestLock(); }
    if (G.audio) G.audio.ui('back');
    if (after) setTimeout(() => { if (G.state === 'playing') after(); }, 40);
  }
  toast(msg) {
    let t = this.el.querySelector('.ph-toast');
    if (!t) { t = document.createElement('div'); t.className = 'ph-toast'; this.el.querySelector('.ph-card').appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('on'), 1800);
  }

  render() {
    const m = Math.floor(G.gameMinutes) % 1440;
    this.el.querySelector('.ph-clock').textContent = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    for (const b of this.el.querySelectorAll('.ph-tabs button')) b.classList.toggle('on', b.dataset.tab === this.tab);
    const fn = this['tab_' + this.tab];
    const top = this.body.scrollTop;
    this.body.innerHTML = fn ? fn.call(this) : '';
    this.body.scrollTop = top;
  }

  // ------------------------------------------------------------------ tabs
  tab_powers() {
    const pw = G.powers, pol = G.police;
    const mode = pw.god && pw.fly ? 'flight' : pw.god && pw.superSpeed && pw.superJump ? 'hero' : !pw.god && !pw.fly && !pw.superSpeed ? 'normal' : '';
    const stars = pol ? pol.stars : 0;
    return `
      <h2>מצבי משחק</h2>
      <div class="seg">${[['normal', 'רגיל'], ['hero', 'גיבור־על'], ['flight', 'תעופה']].map(([id, n]) => `<button data-a="mode" data-v="${id}" class="${mode === id ? 'on' : ''}">${n}</button>`).join('')}</div>
      <h2>כוחות על</h2>
      <div class="tgrid">${POWERS.map(([id, n, d]) => `<button class="tog ${pw[id] || (id === 'fly' && pw.flying) ? 'on' : ''}" data-a="power" data-v="${id}"><b>${n}</b><small>${d}</small><i class="sw"></i></button>`).join('')}</div>
      <h2>פעולות מיידיות</h2>
      <div class="agrid">
        <button data-a="act" data-v="repair">תיקון מיידי<small>רכב / מטוס</small></button>
        <button data-a="act" data-v="explode">פיצוץ<small>בנקודת הכוונת</small></button>
        <button data-a="act" data-v="airstrike">תקיפה אווירית<small>7 פצצות</small></button>
        <button data-a="act" data-v="remote">שלט רחוק<small>הרכב הקרוב</small></button>
        <button data-a="act" data-v="flyingcar">מכונית מעופפת<small>לרכב הנוכחי</small></button>
        <button data-a="act" data-v="vehicle">הזמנת רכב<small>לתפריט הרכבים</small></button>
      </div>
      <h2>רמת חיפוש משטרתי</h2>
      <div class="stars">${[0, 1, 2, 3, 4, 5].map((n) => `<button data-a="wanted" data-v="${n}" class="${stars === n ? 'on' : ''}">${n ? '★'.repeat(n) : 'אפס'}</button>`).join('')}</div>
      <button class="tog wide ${pw.wantedLock >= 0 ? 'on' : ''}" data-a="lockwanted"><b>נעילת רמת החיפוש</b><small>הכוכבים לא ישתנו</small><i class="sw"></i></button>`;
  }

  tab_vehicles() {
    const P = this.P, prof = this.prof;
    const favs = prof.favs || [], recent = prof.recent || [];
    let out = '';
    const v = P.vehicle;
    if (v && !P.remoteVehicle) {
      const lvl = (k) => Math.round(((v.mod[k] || 1) - 1) / 0.12) + 1;
      out += `<div class="garage"><h2>המוסך · ${h(v.t.name)}</h2>
        <div class="paints">${PAINTS.map((c) => `<button data-a="paint" data-v="${c}" style="--c:${c}" aria-label="צבע"></button>`).join('')}</div>
        <div class="upg">${[['speed', 'מנוע'], ['accel', 'טורבו'], ['grip', 'צמיגים'], ['armor', 'שריון']].map(([k, n]) => `<div><span>${n}</span><b>${'■'.repeat(lvl(k))}${'□'.repeat(5 - lvl(k))}</b><button data-a="upg" data-v="${k}" data-d="-1">−</button><button data-a="upg" data-v="${k}" data-d="1">+</button></div>`).join('')}</div>
        <div class="agrid"><button data-a="act" data-v="repair">תיקון ושטיפה</button>${v.t.boat ? '' : `<button data-a="act" data-v="flyingcar">${v.hover ? 'בטל מעופפת' : 'הפוך למעופפת'}</button>`}<button data-a="savecar">שמור במוסך שלי</button></div></div>`;
    }
    const cats = [['all', 'הכל'], ['fav', 'מועדפים ★'], ['recent', 'אחרונים'], ['mine', 'המוסך שלי'], ['rare', 'נדירים'], ...CATS.map((c) => [c.id, c.name])];
    out += `<div class="chips">${cats.map(([id, n]) => `<button data-a="cat" data-v="${id}" class="${this.cat === id ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    let list;
    if (this.cat === 'mine') {
      const g = prof.garage || [];
      if (!g.length) return out + '<p class="empty">עוד לא שמרת רכבים. היכנס לרכב, התאם אותו כאן ולחץ "שמור במוסך שלי".</p>';
      return out + `<div class="vgrid">${g.map((c, i) => this.vcard(c.key, { mine: i, color: c.color, label: c.name })).join('')}</div>`;
    }
    if (this.cat === 'rare') {
      return out + `<div class="vgrid">${RARE.map((r) => prof.rare && prof.rare[r.id] ? this.vcard(r.key, { rare: r.id, color: r.color, label: r.name }) : `<div class="vcard locked"><div class="th">?</div><b>${h(r.name)}</b><small>טרם נמצא — פעילויות › רכבים נדירים</small></div>`).join('')}</div>`;
    }
    if (this.cat === 'all') list = CATALOG;
    else if (this.cat === 'fav') list = CATALOG.filter((e) => favs.includes(e.key));
    else if (this.cat === 'recent') list = recent.map((k) => entry(k)).filter(Boolean);
    else list = CATALOG.filter((e) => e.cat === this.cat);
    if (!list.length) return out + `<p class="empty">${this.cat === 'fav' ? 'סמנו ★ על רכב כדי להוסיף למועדפים' : 'אין עדיין רכבים כאן'}</p>`;
    const html = out + `<div class="vgrid">${list.map((e) => this.vcard(e.key)).join('')}</div>`;
    if (thumbCount() >= CATALOG.length) disposeThumbs(); // every picture is cached: free the extra GL context
    return html;
  }
  vcard(key, o = {}) {
    const e = entry(key) || { key, kind: 'car' };
    const s = stats(key), fav = (this.prof.favs || []).includes(key);
    const img = thumb(key, e.kind);
    const attrs = o.mine !== undefined ? `data-mine="${o.mine}"` : o.rare ? `data-rare="${o.rare}"` : '';
    return `<div class="vcard">
      <div class="th">${img ? `<img src="${img}" alt="">` : ''}${o.color ? `<i class="dot" style="background:${o.color}"></i>` : ''}</div>
      <b>${h(o.label || nameOf(key))}</b><small>${h(e.tag || '')}</small>
      <div class="st"><span>מהירות</span>${bar(s.speed)}<span>תאוצה</span>${bar(s.accel)}<span>שליטה</span>${bar(s.handling)}<span>עמידות</span>${bar(s.armor)}</div>
      <div class="vrow"><em>${s.kmh} קמ״ש</em><button class="fav ${fav ? 'on' : ''}" data-a="fav" data-v="${key}" aria-label="מועדף">${IC.star}</button><button class="go" data-a="spawn" data-v="${key}" ${attrs}>הזמן</button></div></div>`;
  }

  tab_weapons() {
    const P = this.P, prof = this.prof;
    const wl = prof.wlvl || {}, wt = prof.wtint || {};
    const rows = WEAPON_ORDER.filter((id) => id !== 'fists').map((id, i) => {
      const w = WEAPONS[id], lv = wl[id] || 1, owned = P.hasAmmo(id);
      return `<div class="wrow ${P.cur === id ? 'cur' : ''}">
        <div class="wic">${ICONS[id] || ''}</div>
        <div class="wi"><b>${h(w.name)} <kbd>${(i + 2) % 10}</kbd></b>
          <div class="st"><span>נזק</span>${bar(Math.min(1, (w.damage * (w.pellets || 1)) / 300))}<span>קצב</span>${bar(Math.min(1, w.rate / 22))}<span>טווח</span>${bar(Math.min(1, w.range / 650))}</div>
          <div class="tints">${WEAPON_TINTS.map((t) => `<button data-a="tint" data-w="${id}" data-v="${t.id}" class="${(wt[id] || '') === (t.c || '') ? 'on' : ''}" style="--c:${t.c || '#8a929c'}" title="${t.name}"></button>`).join('')}</div></div>
        <div class="wl"><small>רמה</small><b>${lv}/5</b><button data-a="wup" data-v="${id}" ${lv >= 5 ? 'disabled' : ''}>שדרג</button><button data-a="equip" data-v="${id}">${owned ? 'צייד' : 'קבל'}</button></div></div>`;
    }).join('');
    return `<div class="agrid">
        <button data-a="allguns">כל הנשקים<small>+ תחמושת מלאה</small></button>
        <button data-a="armor">אפוד מגן<small>שריון 100%</small></button>
        <button class="tog ${G.powers.infAmmo ? 'on' : ''}" data-a="power" data-v="infAmmo"><b>תחמושת אינסופית</b><i class="sw"></i></button>
        <button class="tog ${document.documentElement.classList.contains('nv') ? 'on' : ''}" data-a="nv"><b>ראיית לילה (N)</b><i class="sw"></i></button>
      </div>
      <p class="hint">גלגל הנשקים: החזיקו <kbd>Tab</kbd> (במגע: לחיצה ארוכה על סמל הנשק) · מצנח: <kbd>רווח</kbd> בנפילה חופשית</p>
      <div class="wlist">${rows}</div>`;
  }

  tab_world() {
    const Wt = G.weather, m = Math.floor(G.gameMinutes);
    const tr = G.settings.trafficMode || 'normal', pd = G.settings.pedMode || 'normal', lt = G.lightsMode || 'auto';
    const seg = (a, cur, opts) => `<div class="seg">${opts.map(([id, n]) => `<button data-a="${a}" data-v="${id}" class="${cur === id ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    return `<h2>מזג אוויר</h2>
      ${seg('weather', Wt.manual ? Wt.mode : 'auto', [['auto', 'אוטומטי'], ...Object.entries(WEATHERS).map(([k, v]) => [k, v.name])])}
      <h2>שעה ביום · <b>${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}</b></h2>
      <input type="range" min="0" max="1439" step="5" value="${m}" data-a="time" aria-label="שעה">
      <div class="seg">${[[7, 'בוקר'], [12, 'צהריים'], [18.6, 'שקיעה'], [22, 'לילה'], [3, 'אמצע הלילה']].map(([hh, n]) => `<button data-a="hour" data-v="${hh}">${n}</button>`).join('')}</div>
      <button class="tog wide ${G.timeFrozen ? 'on' : ''}" data-a="freeze"><b>הקפאת הזמן</b><small>השעה לא תתקדם</small><i class="sw"></i></button>
      <h2>תנועה ברחובות</h2>${seg('traffic', tr, [['none', 'ללא'], ['low', 'דלילה'], ['normal', 'רגילה'], ['high', 'עמוסה']])}
      <h2>הולכי רגל</h2>${seg('peds', pd, [['none', 'ללא'], ['low', 'מעט'], ['normal', 'רגיל'], ['high', 'הרבה']])}
      <h2>תאורת העיר</h2>${seg('lights', lt, [['auto', 'אוטומטית'], ['on', 'ניאון מלא'], ['off', 'הפסקת חשמל']])}
      <h2>אפקטים</h2>
      <div class="agrid"><button data-a="fireworks">מופע זיקוקים<small>מעל המפרץ</small></button><button data-a="act" data-v="explode">פיצוץ<small>בנקודת הכוונת</small></button><button data-a="police">${G.powers.noPolice ? 'הפעל משטרה' : 'בטל משטרה'}</button></div>`;
  }

  places() {
    const pl = G.city.places, V = ISL.volcano, T = ISL.treasure;
    const L = [];
    const add = (n, x, z, y) => { if (x !== undefined) L.push({ n, x, z, y }); };
    add('האחוזה (אי האחוזה)', -775, -150);
    add('הבסיס הסודי · הר הגעש', V.x - 10, V.z - 40);
    add('פסגת הר הגעש', V.x + Math.cos(-0.4) * 104, V.z + Math.sin(-0.4) * 104);
    add('אי המטמון', T.x, T.z);
    add('המערה התת־ימית', G.world2.cave.x, G.world2.cave.z + 14, G.world2.cave.y + 3);
    add('הספינה הטבועה', G.world2.wreck.x - 14, G.world2.wreck.z + 10, G.world2.wreck.y + 4);
    add('המרינה של האחוזה', -935, -158);
    if (pl.safehouse) add('הבית (שמירה)', pl.safehouse.x, pl.safehouse.z);
    if (pl.airbase) add('בסיס חיל האוויר', pl.airbase.x + 10, pl.airbase.z);
    add('חוף הזהב', -440, 60);
    if (pl.park) add('הפארק הגדול', pl.park.x, pl.park.z);
    if (pl.gunshop) add('חנות הנשק', pl.gunshop.x, pl.gunshop.z);
    if (pl.hospital) add('בית החולים', pl.hospital.x, pl.hospital.z);
    if (pl.police) add('תחנת המשטרה', pl.police.x, pl.police.z);
    add('הנמל', 240, 360);
    add('מרכז העיר', -170, -150);
    const tall = G.acts && G.acts.tallest;
    if (tall) add('גג המגדל הגבוה', (tall.minX + tall.maxX) / 2, (tall.minZ + tall.maxZ) / 2, tall.maxY + 0.2);
    return L;
  }
  tab_teleport() {
    const L = this.places();
    const wp = G.waypoint;
    return `<div class="agrid"><button data-a="tpwp" ${wp ? '' : 'disabled'}>לנקודת הציון<small>${wp ? 'שסימנתם במפה' : 'סמנו נקודה במפה'}</small></button><button data-a="map">פתיחת המפה<small>לחיצה = נקודת ציון</small></button></div>
      <div class="plist">${L.map((p, i) => `<button data-a="tp" data-v="${i}">${IC.teleport}<b>${h(p.n)}</b><small>${Math.round(Math.hypot(p.x - this.P.pos.x, p.z - this.P.pos.z))} מ׳</small></button>`).join('')}</div>`;
  }

  tab_acts() {
    const A = G.acts, prof = this.prof, cur = A.cur;
    const nT = (prof.treasures || []).length, nR = Object.keys(prof.rare || {}).length;
    return `${cur ? `<div class="curact"><b>פעילות פעילה: ${h(ACTS.find((a) => a.id === cur.id)?.name || '')}</b><button data-a="cancelact">ביטול</button></div>` : ''}
      <div class="alist">${ACTS.map((a) => {
        const best = prof.best && prof.best[a.id];
        const info = a.id === 'hunt' ? `${nT}/12 נמצאו` : a.id === 'rare' ? `${nR}/${RARE.length} נמצאו` : best ? `שיא: ${best.toFixed(1)} שנ׳` : prof.done && prof.done[a.id] ? 'הושלם ✓' : '';
        return `<div class="arow"><i>${a.icon}</i><div><b>${h(a.name)}</b><small>${h(a.desc)}</small>${info ? `<em>${info}</em>` : ''}</div><button data-a="startact" data-v="${a.id}">התחל</button></div>`;
      }).join('')}</div>
      ${prof.huntOn ? `<h2>רמזים לאוצרות</h2><ul class="hints">${A.chests.map((c) => `<li class="${c.found ? 'done' : ''}">${c.found ? '✓' : '•'} ${h(c.hint)}</li>`).join('')}</ul>` : ''}`;
  }

  tab_char() {
    const cur = this.P.outfit || 'casual';
    const sw = (o) => { const L = o.look; return [L.shirt || '#26262b', L.pants || '#2b4a7a', L.cape || L.emblem || L.cap || L.shoes || '#f2f2f2'].map((c) => `<i style="background:${c}"></i>`).join(''); };
    const ap = (G.ach && G.ach.p.app) || {};
    const row = (label, key, opts) => `<div class="aprow"><span>${label}</span><div class="chips">${opts.map(([v, n, c]) => `<button data-a="app" data-k="${key}" data-v="${v}" class="${String(ap[key] ?? '') === String(v) ? 'on' : ''}">${c ? `<i class="dot" style="background:${c}"></i>` : ''}${n}</button>`).join('')}</div></div>`;
    return `<h2>לבוש ומראה</h2><div class="ogrid">${OUTFITS.map((o) => `<button data-a="outfit" data-v="${o.id}" class="${cur === o.id ? 'on' : ''}"><span class="sw3">${sw(o)}</span><b>${h(o.name)}</b>${o.look.cape ? '<small>כולל גלימה</small>' : ''}</button>`).join('')}</div>
      <p class="hint">חליפת הגיבור משתלבת עם הכוחות: לחצו "גיבור־על" בלשונית הכוחות.</p>
      <h2>התאמה אישית</h2>
      ${row('מבנה גוף', 'build', [['', 'רגיל'], ['slim', 'רזה'], ['athletic', 'שרירי'], ['heavy', 'מלא']])}
      ${row('גוון עור', 'skin', [['', 'ברירת מחדל'], ...['#ffe3cc', '#f1c7a1', '#e0ac85', '#c68a62', '#a66d47', '#7a4a2c', '#45281a'].map((c) => [c, '', c])])}
      ${row('תסרוקת', 'hairStyle', G.humans3 && G.humans3.ready && G.settings.humans !== 'classic'
        ? [['', 'קלאסי'], ['short', 'מסורק לאחור'], ['buzz', 'קצוץ'], ['curly', 'פוני'], ['bowl', 'קערה'], ['long', 'ארוך'], ['ponytail', 'קוקו'], ['afro', 'אפרו'], ['mohawk', 'מוהוק'], ['bald', 'קירח']]
        : [['', 'צד'], ['short', 'קצר'], ['buzz', 'קוצים'], ['curly', 'מתולתל'], ['long', 'ארוך'], ['ponytail', 'קוקו'], ['afro', 'אפרו'], ['mohawk', 'מוהוק'], ['bald', 'קירח']])}
      ${row('צבע שיער', 'hair', [['', 'ברירת מחדל'], ...['#0e0b09', '#5c3b22', '#b8894f', '#e8cf8f', '#9a3b1c', '#cfcfcf', '#2e4bd8', '#d83a8e'].map((c) => [c, '', c])])}
      ${row('זקן', 'beardStyle', [['', 'זיפים'], ['none', 'מגולח'], ['full', 'מלא'], ['goatee', 'תיש'], ['mustache', 'שפם']])}
      ${row('משקפיים', 'glasses', [['', 'בלי'], ['reading', 'ראייה'], ['sun', 'שמש']])}
      ${row('כובע', 'hat', [['', 'בלי'], ['cap', 'מצחייה'], ['beanie', 'גרב'], ['fedora', 'פדורה']])}
      ${row('אביזרים', 'acc', [['', 'שעון'], ['none', 'בלי'], ['chain', 'שרשרת + שעון'], ['backpack', 'תרמיל'], ['bag', 'תיק צד'], ['headphones', 'אוזניות']])}
      ${row('נעליים', 'shoes', [['', 'לפי הלבוש'], ['sneakers', 'סניקרס לבנות', '#f2f2f2'], ['dark', 'סניקרס שחורות', '#1a1a1a'], ['dress', 'נעלי עור', '#0d0d0d'], ['boots', 'מגפיים', '#4a3424'], ['sandals', 'סנדלים', '#6b4a2f']])}`;
  }

  // the city right now, the hero's numbers, the radio, the map and the story
  tab_city() {
    const st = G.stats, A = G.audio, w = G.weather, pol = G.police, P = this.P;
    const m = Math.floor(G.gameMinutes) % 1440, hh = Math.floor(m / 60), clock = String(hh).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    const W = { clear: 'בהיר', cloudy: 'מעונן', rain: 'גשם', storm: 'סופת רעמים', fog: 'ערפל', snow: 'שלג' };
    const near = G.pedSys ? G.pedSys.peds.filter((p) => p.alive && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 80).length : 0;
    const cars = G.vehicles ? G.vehicles.filter((v) => v.alive && Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z) < 120).length : 0;
    const part = hh < 5 ? 'לילה' : hh < 11 ? 'בוקר' : hh < 17 ? 'צהריים' : hh < 21 ? 'ערב' : 'לילה';
    const area = (G.hud && G.hud.lastArea) || '';
    const box = (n, v) => `<div class="st"><b>${v}</b><small>${h(n)}</small></div>`;
    const km = ((st.distance || 0) / 1000).toFixed(1);
    const STN = ['נאון FM 99.1', 'רדיו מזרח 103', 'ביט סיטי 88', 'כבוי'];
    return `<h2>העיר עכשיו</h2>
      <div class="stats">${box('שעה · ' + part, clock)}${box('מזג אוויר', W[w ? w.mode : 'clear'] || '')}${box('אנשים סביבך', near)}${box('כלי רכב סביבך', cars)}${box('משטרה', pol && pol.stars ? '★'.repeat(pol.stars) : 'רגוע')}${area ? box('אזור', h(area)) : ''}</div>
      <h2>הנתונים שלך</h2>
      <div class="stats">${box('כסף', '$' + (G.settings.sandbox ? '∞' : P.money))}${box('משימות', st.missions || 0)}${box('רכבים שנגנבו', st.carsStolen || 0)}${box('קפיצות', st.jumps || 0)}${box('מרחק', km + ' ק״מ')}${box('אסימונים', st.tokens || 0)}</div>
      <h2>רדיו</h2>
      <div class="seg">${STN.map((n, i) => `<button data-a="station" data-v="${i}" class="${A && A.station === i ? 'on' : ''}">${h(n)}</button>`).join('')}</div>
      <div class="agrid"><button data-a="bigmap">מפת העיר<small>מסלול GPS לכל מקום</small></button><button data-a="story">העלילה<small>${h(G.missions && G.missions.statusText ? G.missions.statusText() : 'המשימה הבאה מסומנת במפה')}</small></button></div>`;
  }

  tab_ach() {
    const A = G.ach;
    return `<h2>הישגים · ${A.count()}/${ACH.length}</h2><div class="achs">${ACH.map((a) => {
      const done = A.has(a.id), pr = a.goal ? `${A.progress(a.id)}/${a.goal}` : '';
      return `<div class="ach ${done ? 'done' : ''}"><i>${IC.ach}</i><div><b>${h(a.name)}</b><small>${h(a.desc)}${pr && !done ? ` · ${pr}` : ''}</small></div></div>`;
    }).join('')}</div>`;
  }

  tab_settings() {
    const s = G.settings;
    const seg = (a, cur, opts) => `<div class="seg">${opts.map(([id, n]) => `<button data-a="${a}" data-v="${id}" class="${String(cur) === String(id) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    return `<h2>גודל הממשק</h2>${seg('hudscale', s.hudScale || 1, [[0.85, 'קטן'], [1, 'רגיל'], [1.15, 'גדול']])}
      <h2>גודל המפה הקטנה</h2>${seg('mmsize', s.mmSize || 1, [[0.8, 'קטנה'], [1, 'רגילה'], [1.3, 'גדולה']])}
      <h2>מיקום המפה הקטנה</h2>${seg('mmpos', s.mmPos || 'left', [['left', 'שמאל'], ['right', 'ימין']])}
      <h2>כפתורי מגע</h2>${seg('touchsize', s.touchSize || 1, [[0.85, 'קטנים'], [1, 'רגילים'], [1.2, 'גדולים']])}
      <h2>מצלמה</h2>
      <button class="tog wide ${s.firstPerson ? 'on' : ''}" data-a="fp"><b>גוף ראשון</b><small>מבט מעיני הדמות / מושב הנהג (V)</small><i class="sw"></i></button>
      <button class="tog wide ${s.cineFx !== false ? 'on' : ''}" data-a="cinefx"><b>אפקטים קולנועיים</b><small>תיקון צבע, טשטוש מהירות, וינייטה (איכות גבוהה)</small><i class="sw"></i></button>
      <button class="tog wide ${s.camFx !== false ? 'on' : ''}" data-a="camfx"><b>מצלמה דינמית</b><small>הטיה בפניות, נדנוד בריצה, רעידות נחיתה</small><i class="sw"></i></button>
      <button class="tog wide ${s.score !== false ? 'on' : ''}" data-a="score"><b>מוזיקת רקע ברגל</b><small>משתנה לפי האזור, השעה ומרדפים</small><i class="sw"></i></button>
      <button class="tog wide ${G.cam.cine ? 'on' : ''}" data-a="cine"><b>מצלמה קולנועית</b><small>זוויות דרמטיות מתחלפות</small><i class="sw"></i></button>
      <div class="agrid"><button data-a="photo">מצב צילום<small>מסתיר את הממשק</small></button><button data-a="fps">${s.showFps ? 'הסתר FPS' : 'הצג FPS'}</button></div>`;
  }

  // ------------------------------------------------------------------ actions
  click(e) {
    const tb = e.target.closest('[data-tab]');
    if (tb) { this.tab = tb.dataset.tab; this.render(); if (G.audio) G.audio.ui('tick'); return; }
    const b = e.target.closest('[data-a]');
    if (!b || b.disabled) return;
    const a = b.dataset.a, v = b.dataset.v;
    const P = this.P, pw = G.powers, prof = this.prof;
    if (G.audio && a !== 'close') G.audio.ui('tick');
    switch (a) {
      case 'close': this.close(); return;
      case 'mode': pw.setMode(v); this.toast(v === 'normal' ? 'מצב רגיל' : v === 'hero' ? 'מצב גיבור־על' : 'מצב תעופה'); if (v === 'hero' && P.outfit !== 'hero') P.setOutfit('hero'); break;
      case 'power': pw.set(v, !(v === 'fly' ? pw.fly || pw.flying : pw[v])); this.persistPowers(); break;
      case 'act': return this.action(v);
      case 'wanted': pw.setWanted(+v); break;
      case 'lockwanted': pw.lockWanted(pw.wantedLock < 0); break;
      case 'cat': this.cat = v; break;
      case 'fav': { const f = (prof.favs = prof.favs || []); const i = f.indexOf(v); if (i >= 0) f.splice(i, 1); else f.push(v); G.ach.dirty(); break; }
      case 'spawn': return this.spawn(v, b.dataset);
      case 'paint': if (P.vehicle) { P.vehicle.setPaint(new (P.vehicle.color.constructor)(v)); this.toast('נצבע'); } break;
      case 'upg': if (P.vehicle) { const m = P.vehicle.mod; m[v] = Math.max(1, Math.min(1.48, +((m[v] || 1) + 0.12 * +b.dataset.d).toFixed(2))); this.toast('שודרג'); } break;
      case 'savecar': if (P.vehicle) { const V = P.vehicle; (prof.garage = prof.garage || []).push({ key: V.key, color: '#' + V.color.getHexString(), mod: { ...V.mod }, name: V.t.name }); if (prof.garage.length > 24) prof.garage.shift(); G.ach.dirty(); this.toast('נשמר במוסך שלך'); } break;
      case 'allguns': for (const id of WEAPON_ORDER) if (id !== 'fists') { const w = WEAPONS[id]; P.ammo[id] = w.maxAmmo; P.clip[id] = w.mag; } this.toast('כל הנשקים מלאים'); break;
      case 'armor': P.char.armor = 100; this.toast('אפוד מגן'); break;
      case 'nv': document.documentElement.classList.toggle('nv'); break;
      case 'wup': { const W = (prof.wlvl = prof.wlvl || {}); W[v] = Math.min(5, (W[v] || 1) + 1); G.ach.dirty(); if (W[v] >= 5) G.ach.event('maxgun'); break; }
      case 'tint': { const T = (prof.wtint = prof.wtint || {}); const t = WEAPON_TINTS.find((x) => x.id === v); if (t && t.c) T[b.dataset.w] = t.c; else delete T[b.dataset.w]; G.ach.dirty(); if (P.cur === b.dataset.w) { P.char.weaponId = null; P.char.setWeapon(P.cur); } break; }
      case 'equip': { const w = WEAPONS[v]; if (!P.hasAmmo(v)) { P.ammo[v] = w.maxAmmo; P.clip[v] = w.mag; } P.switchTo(v); this.toast(w.name); break; }
      case 'weather': G.weather.set(v); break;
      case 'hour': G.gameMinutes = (+v * 60) % 1440; break;
      case 'freeze': G.timeFrozen = !G.timeFrozen; break;
      case 'traffic': G.settings.trafficMode = v; this.applyDensity(); G.game.saveSettings(); break;
      case 'peds': G.settings.pedMode = v; this.applyDensity(); G.game.saveSettings(); break;
      case 'lights': G.lightsMode = v; break;
      case 'fireworks': this.close(() => { G.acts.fireworks(); if (G.night < 0.3) G.hud.notify('זיקוקים נראים הכי טוב בלילה — שנו שעה בלשונית העולם'); }); return;
      case 'police': pw.set('noPolice', !pw.noPolice); break;
      case 'tp': { const p = this.places()[+v]; this.close(() => this.teleport(p)); return; }
      case 'tpwp': { const w = G.waypoint; if (w) this.close(() => this.teleport({ x: w.x, z: w.z })); return; }
      case 'map': this.close(() => G.game.openMap()); return;
      case 'startact': this.close(() => G.acts.start(v)); return;
      case 'cancelact': G.acts.cancel(); break;
      case 'outfit': P.setOutfit(v); this.toast('הבגדים הוחלפו'); break;
      case 'station': if (G.audio) { const A = G.audio; A.station = +v; A.radioOn = A.station < 3; if (P.vehicle) P.vehicle.radio = A.station; A.stationChanged(false); } break;
      case 'bigmap': this.close(() => { if (G.game && G.game.openMap) G.game.openMap(); }); return;
      case 'story': this.close(); return;
      case 'app': { const a = (G.ach.p.app = G.ach.p.app || {}); a[b.dataset.k] = v; G.ach.dirty(); P.setOutfit(P.outfit || 'casual'); this.toast('המראה עודכן'); break; }
      case 'hudscale': G.settings.hudScale = +v; this.applyHud(); G.game.saveSettings(); break;
      case 'mmsize': G.settings.mmSize = +v; this.applyHud(); G.game.saveSettings(); break;
      case 'mmpos': G.settings.mmPos = v; this.applyHud(); G.game.saveSettings(); break;
      case 'touchsize': G.settings.touchSize = +v; this.applyHud(); G.game.saveSettings(); break;
      case 'fp': G.settings.firstPerson = !G.settings.firstPerson; G.game.saveSettings(); break;
      case 'cinefx': G.settings.cineFx = G.settings.cineFx === false; G.game.saveSettings(); if (G.atmos && G.atmos.grade) G.atmos.grade.enabled = G.settings.cineFx !== false; break;
      case 'camfx': G.settings.camFx = G.settings.camFx === false; G.game.saveSettings(); break;
      case 'score': G.settings.score = G.settings.score === false; G.game.saveSettings(); break;
      case 'cine': G.cam.cine = !G.cam.cine; break;
      case 'photo': this.close(() => this.photoMode()); return;
      case 'fps': G.settings.showFps = !G.settings.showFps; G.game.saveSettings(); break;
    }
    this.render();
  }
  input(e) {
    const t = e.target;
    if (t.dataset.a === 'time') { G.gameMinutes = +t.value; const lab = this.body.querySelector('h2 b'); if (lab) { const m = +t.value; lab.textContent = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); } }
  }

  action(v) {
    const pw = G.powers, P = this.P;
    if (v === 'repair') { pw.repair(); this.toast('תוקן'); this.render(); return; }
    if (v === 'vehicle') { this.tab = 'vehicles'; this.render(); return; }
    if (v === 'flyingcar') { if (!P.vehicle) { this.toast('צריך להיות ברכב'); return; } this.close(() => pw.flyingCar()); return; }
    this.close(() => { if (v === 'explode') pw.explode(); else if (v === 'airstrike') pw.airstrike(); else if (v === 'remote') pw.remote(); });
  }

  spawn(key, ds) {
    const prof = this.prof;
    let opts = {};
    if (ds.mine !== undefined) { const c = (prof.garage || [])[+ds.mine]; if (c) opts = { color: c.color, mod: c.mod }; }
    if (ds.rare) { const r = RARE.find((x) => x.id === ds.rare); if (r) opts = { color: r.color }; }
    this.close(() => {
      G.ui.fade(true, 160);
      setTimeout(() => {
        const r = spawnForPlayer(key, opts);
        G.ui.fade(false, 300);
        if (!r.ok) { G.hud.notify(r.msg || 'לא ניתן להזמין עכשיו'); return; }
        const rec = (prof.recent = prof.recent || []);
        const i = rec.indexOf(key); if (i >= 0) rec.splice(i, 1);
        rec.unshift(key); if (rec.length > 10) rec.pop();
        (prof.spawned = prof.spawned || {})[key] = 1;
        G.ach.dirty();
        if (G.ach.p.prog) { G.ach.p.prog.collector = Object.keys(prof.spawned).length - 1; G.ach.event('collector'); }
        G.hud.vehicleName(nameOf(key));
        if (r.moved) G.hud.notify(entry(key).kind === 'boat' ? 'הכלי הומצא למים הפתוחים הקרובים' : 'הרכב חיכה לך ברחוב הקרוב');
      }, 170);
    });
  }

  teleport(p) {
    if (!p) return;
    G.ui.fade(true, 200);
    setTimeout(() => {
      G.powers.teleport(p.x, p.z, p.y);
      if (G.ach) G.ach.event('teleport');
      G.ui.fade(false, 350);
    }, 210);
  }

  photoMode() {
    G.photoMode = true;
    G.hud.show(false);
    if (G.touch) G.touch.layer.style.display = 'none';
    this.btn.style.display = 'none';
    const done = () => { G.photoMode = false; G.hud.show(true); if (G.touch) G.touch.layer.style.display = ''; this.btn.style.display = ''; window.removeEventListener('keydown', done, true); window.removeEventListener('pointerdown', done, true); };
    setTimeout(() => { window.addEventListener('keydown', done, true); window.addEventListener('pointerdown', done, true); }, 300);
    G.hud.notify('מצב צילום — לחיצה כלשהי מחזירה את הממשק', 2500);
  }

  applyDensity() {
    const t = G.settings.trafficMode || 'normal', p = G.settings.pedMode || 'normal';
    if (t === 'none') G.traffic.target = 0; else G.traffic.setDensity(t);
    if (p === 'none') G.pedSys.target = 0; else G.pedSys.setDensity(p);
    if (G.life) { if (p === 'none') G.life.target = 0; else G.life.setDensity(p); }
  }
  applyHud() {
    const s = G.settings, r = document.documentElement.style;
    r.setProperty('--hud-k', s.hudScale || 1);
    r.setProperty('--mm-k', s.mmSize || 1);
    r.setProperty('--tc-k', s.touchSize || 1);
    document.documentElement.classList.toggle('mm-right', s.mmPos === 'right');
  }
  persistPowers() {
    const pw = G.powers;
    this.prof.powers = { god: pw.god, superSpeed: pw.superSpeed, superJump: pw.superJump, infAmmo: pw.infAmmo, underwater: pw.underwater, noPolice: pw.noPolice };
    G.ach.dirty();
  }
}
