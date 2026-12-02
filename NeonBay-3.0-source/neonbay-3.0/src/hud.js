// In-game HUD: minimap + GPS, health/armor, money, wanted stars, weapon, messages
import * as THREE from 'three';
import { G } from './globals.js';
import { clamp, formatMoney, formatTime } from './utils.js';
import { WEAPONS } from './weapons.js';
import { fillKeys, keyHint } from './hints.js';
// class / opacity writes that touch the DOM only on change (the jet HUD runs every frame)
function elOn(el, on) { if (el._on !== on) { el._on = on; el.classList.toggle('on', on); } }
function elOp(el, op) { if (el._op !== op) { el._op = op; el.style.opacity = op; } }

export const ICONS = {
  fists: '<svg viewBox="0 0 64 40"><path d="M14 12h30a8 8 0 0 1 8 8v6a8 8 0 0 1-8 8H22l-8-6z" fill="currentColor"/><path d="M22 12v10M30 12v10M38 12v10" stroke="#000" stroke-opacity=".35" stroke-width="2"/></svg>',
  pistol: '<svg viewBox="0 0 64 40"><path d="M6 10h46v8H30l-3 4h-7l-4 12H8l4-14H6z" fill="currentColor"/></svg>',
  smg: '<svg viewBox="0 0 64 40"><path d="M2 12h54v8H40v14h-8V20h-6l-4 10h-8l3-10H2z M56 14h6v4h-6z" fill="currentColor"/></svg>',
  shotgun: '<svg viewBox="0 0 64 40"><path d="M2 14h60v6H24l-2 4H12l-4 10H2l4-12H2z" fill="currentColor"/></svg>',
  rpg: '<svg viewBox="0 0 64 40"><path d="M2 14h48v8H2z M50 11h12v14H50z M20 22h6v10h-6z" fill="currentColor"/></svg>',
  rifle: '<svg viewBox="0 0 64 40"><path d="M2 13h48v7H38l-2 3v9h-6v-9h-6l-4 9h-7l3-9H2z M50 15h12v3H50z M26 9h12v4H26z" fill="currentColor"/></svg>',
  sniper: '<svg viewBox="0 0 64 40"><path d="M1 17h62v4H34l-3 4v7h-5v-7h-9l-5 7H6l4-7H1z M22 9h16v6H22z" fill="currentColor"/></svg>',
  minigun: '<svg viewBox="0 0 64 40"><path d="M2 12h20v16H2z M22 13h40v3H22z M22 18h40v3H22z M22 23h40v3H22z M8 28h8v8H8z" fill="currentColor"/></svg>',
  grenade: '<svg viewBox="0 0 64 40"><path d="M8 12h36v12H8z M44 10h10v16H44z M14 24h8v10h-8z" fill="currentColor"/><circle cx="58" cy="18" r="4" fill="currentColor"/></svg>',
  laser: '<svg viewBox="0 0 64 40"><path d="M4 14h40l6 3v4l-6 3H28l-4 10h-8l3-10H4z" fill="currentColor"/><path d="M50 19h13" stroke="#ff2e88" stroke-width="3"/></svg>',
  armor: '<svg viewBox="0 0 64 40"><path d="M20 4h24l6 8v22H14V12z" fill="currentColor"/></svg>',
};

const _jv = new THREE.Vector3(), _jp = new THREE.Vector3(), _jp2 = new THREE.Vector3();
const sv = (p) => `<svg viewBox="0 0 24 24">${p}</svg>`;
const SUN = (n) => (n ? '<path d="M15 3a8 8 0 1 0 6 13A7 7 0 0 1 15 3z" fill="#e8ecff"/>' : '<circle cx="12" cy="12" r="5" fill="#ffd23f"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4M4 4l3 3M17 17l3 3M4 20l3-3M17 7l3-3" stroke="#ffd23f" stroke-width="2"/>');
const CLOUD = '<path d="M7 19a4 4 0 0 1-.4-8A6 6 0 0 1 18 9.6 4.7 4.7 0 0 1 18 19z" fill="#cfd6df"/>';
const WX_ICONS = {
  clear: (n) => sv(SUN(n)),
  cloudy: () => sv(CLOUD),
  rain: () => sv(CLOUD + '<path d="M8 20l-1 3M12 20l-1 3M16 20l-1 3" stroke="#6fc3ff" stroke-width="2"/>'),
  storm: () => sv(CLOUD.replace('#cfd6df', '#8a93a0') + '<path d="M12 14l-3 5h3l-2 5 5-7h-3l2-3z" fill="#ffd23f"/>'),
  fog: () => sv('<path d="M3 8h18M5 12h14M3 16h18M6 20h12" stroke="#cfd6df" stroke-width="2"/>'),
  snow: () => sv(CLOUD + '<path d="M8 21h.1M12 22h.1M16 21h.1" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'),
};
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }

export class HUD {
  constructor(root) {
    const h = el('div', 'hud'); this.root = h; root.appendChild(h);
    h.innerHTML = `
      <div class="hud-tr">
        <div class="hud-clock"></div><div class="hud-wx"></div>
        <div class="hud-weapon"><div class="w-icon"></div><div class="w-ammo"></div></div>
        <div class="hud-money"></div>
        <div class="hud-money-pop"></div>
        <div class="hud-wanted"></div>
        <div class="hud-timer"></div>
        <div class="hud-target"><span></span><div class="bar"><i></i></div></div>
      </div>
      <div class="hud-bl">
        <div class="mm-wrap"><canvas class="minimap"></canvas></div>
        <div class="hud-bars"><div class="bar hp"><i></i></div><div class="bar ar"><i></i></div></div>
        <div class="hud-street"></div>
      </div>
      <div class="hud-br"><div class="hud-speed"><b></b><span>קמ״ש</span></div>
        <div class="hud-jet"><div class="hj-alt"><b></b><span>מ׳ גובה</span></div><div class="hj-thr"><i></i><span>דחף</span></div><div class="hj-w"><span class="m"></span><span class="bm"></span></div></div></div>
      <div class="jet-ret"><i></i></div><div class="jet-bomb"></div><div class="jet-lock"><span>נעילה</span></div>
      <div class="hud-area"></div>
      <div class="hud-veh"></div>
      <div class="hud-radio"></div>
      <div class="hud-notify"></div>
      <div class="hud-big"><div class="t"></div><div class="s"></div></div>
      <div class="hud-sub"></div>
      <div class="hud-obj"></div>
      <div class="hud-prompt"></div>
      <div class="crosshair"></div>
      <div class="dmg"></div>
      <div class="fps"></div>
      <div class="hud-ach"><i>★</i><div><b></b><span></span></div></div>
      <div class="scope"><i></i></div>`;
    const q = (s) => h.querySelector(s);
    this.e = {
      clock: q('.hud-clock'), wicon: q('.w-icon'), wammo: q('.w-ammo'), money: q('.hud-money'), moneyPop: q('.hud-money-pop'),
      wanted: q('.hud-wanted'), timer: q('.hud-timer'), target: q('.hud-target'), targetLbl: q('.hud-target span'), targetBar: q('.hud-target i'),
      hp: q('.bar.hp i'), ar: q('.bar.ar i'), arWrap: q('.bar.ar'), speed: q('.hud-speed b'), speedWrap: q('.hud-speed'),
      area: q('.hud-area'), street: q('.hud-street'), veh: q('.hud-veh'), radio: q('.hud-radio'), notify: q('.hud-notify'), big: q('.hud-big'), bigT: q('.hud-big .t'), bigS: q('.hud-big .s'),
      sub: q('.hud-sub'), obj: q('.hud-obj'), prompt: q('.hud-prompt'), cross: q('.crosshair'), dmg: q('.dmg'), fps: q('.fps'),
      wx: q('.hud-wx'), ach: q('.hud-ach'), achB: q('.hud-ach b'), achS: q('.hud-ach span'), scope: q('.scope'),
      jet: q('.hud-jet'), alt: q('.hj-alt b'), thr: q('.hj-thr i'), jm: q('.hj-w .m'), jb: q('.hj-w .bm'), ret: q('.jet-ret'), bomb: q('.jet-bomb'), lock: q('.jet-lock'),
    };
    this.e.wanted.innerHTML = '<i>★</i><i>★</i><i>★</i><i>★</i><i>★</i>';
    this.stars = [...this.e.wanted.querySelectorAll('i')];
    this.mm = q('.minimap');
    this.mmCtx = this.mm.getContext('2d');
    this.cache = {};
    this.timers = {};
    this.lastArea = '';
    this.notifyQ = [];
    this.fpsAcc = 0; this.fpsN = 0;
    this.blips = [];
    this.route = null; this.routeT = 0;
    this.visible = true;
  }

  set(key, elm, val, prop = 'textContent') { if (this.cache[key] !== val) { this.cache[key] = val; elm[prop] = val; } }
  flag(key, elm, cls, on) { if (this.cache['f_' + key] !== on) { this.cache['f_' + key] = on; elm.classList.toggle(cls, on); } }
  show(visible) { this.visible = visible; this.root.style.display = visible ? '' : 'none'; }

  fade(elm, key, ms) {
    elm.classList.add('on');
    clearTimeout(this.timers[key]);
    if (ms) this.timers[key] = setTimeout(() => elm.classList.remove('on'), ms);
  }

  achievement(name, desc) { this.e.achB.textContent = 'הישג: ' + name; this.e.achS.textContent = desc; this.fade(this.e.ach, 'ach', 4200); }
  areaName(name) { this.e.area.textContent = name; this.fade(this.e.area, 'area', 3500); }
  vehicleName(name) { this.e.veh.textContent = name; this.fade(this.e.veh, 'veh', 3000); }
  radio(st) { this.e.radio.innerHTML = st.genre ? `<b>${st.name}</b><span>${st.genre}</span>` : `<b>${st.name}</b>`; this.fade(this.e.radio, 'radio', 2800); }
  notify(html, ms = 5000) { this.e.notify.innerHTML = fillKeys(html); this.fade(this.e.notify, 'notify', ms); }
  prompt(text) {
    // called every frame: only touch the DOM when the text (or the hint style) changes
    const k = (text || '') + (G.touchMode ? '\u0001' : '');
    if (this.cache.promptK !== k) { this.cache.promptK = k; this.e.prompt.innerHTML = fillKeys(text) || ''; }
    this.flag('prompt', this.e.prompt, 'on', !!text);
  }
  objective(html, ms = 0) { this.e.obj.innerHTML = fillKeys(html) || ''; if (html) this.fade(this.e.obj, 'obj', ms || 0); else this.e.obj.classList.remove('on'); }
  subtitle(speaker, text, ms = 4000) {
    this.e.sub.innerHTML = speaker ? `<b>${speaker}:</b> ${text}` : text;
    this.fade(this.e.sub, 'sub', ms);
  }
  clearSubtitle() { this.e.sub.classList.remove('on'); }
  timer(sec, label = '') {
    if (sec === null || sec === undefined) { this.flag('timer', this.e.timer, 'on', false); return; }
    this.flag('timer', this.e.timer, 'on', true);
    this.set('timer', this.e.timer, (label ? label + ' ' : '') + formatTime(sec));
    this.flag('urgent', this.e.timer, 'urgent', sec < 10);
  }
  targetBar(label, frac) {
    if (frac === null || frac === undefined) { this.flag('target', this.e.target, 'on', false); return; }
    this.flag('target', this.e.target, 'on', true);
    this.set('tlbl', this.e.targetLbl, label);
    this.set('tbw', this.e.targetBar.style, Math.round(clamp(frac, 0, 1) * 200) / 2 + '%', 'width');
  }
  bigMessage(title, sub = '', kind = 'pass', ms = 4200) {
    const b = this.e.big;
    b.className = 'hud-big ' + kind;
    this.e.bigT.textContent = title; this.e.bigS.textContent = sub;
    void b.offsetWidth;
    b.classList.add('on');
    clearTimeout(this.timers.big);
    if (ms) this.timers.big = setTimeout(() => b.classList.remove('on'), ms);
  }
  hideBig() { this.e.big.classList.remove('on'); }
  moneyPop(n) {
    if (!n) return;
    const e = this.e.moneyPop;
    e.textContent = (n > 0 ? '+' : '') + formatMoney(n);
    e.className = 'hud-money-pop ' + (n > 0 ? 'plus' : 'minus');
    void e.offsetWidth; e.classList.add('on');
    clearTimeout(this.timers.mp); this.timers.mp = setTimeout(() => e.classList.remove('on'), 2200);
  }
  damageFlash(k) { const d = this.e.dmg; d.style.opacity = Math.min(0.85, 0.35 + k); clearTimeout(this.timers.dmg); this.timers.dmg = setTimeout(() => { d.style.opacity = ''; }, 140); }
  weaponChanged() { this.cache.wid = null; }
  wantedUp() { this.e.wanted.classList.remove('pulse'); void this.e.wanted.offsetWidth; this.e.wanted.classList.add('pulse'); }

  setRoute(points, color) { this.route = points ? { pts: points, color } : null; }

  update(dt) {
    const P = G.player; if (!P) return;
    const e = this.e;
    // fps
    // (DOM writes only when a value changes: per-frame style writes were most of the browser-side garbage)
    if (G.settings.showFps) { this.fpsAcc += dt; this.fpsN++; if (this.fpsAcc > 0.5) { e.fps.textContent = Math.round(this.fpsN / this.fpsAcc) + ' FPS'; this.fpsAcc = 0; this.fpsN = 0; } }
    this.set('fpsd', e.fps.style, G.settings.showFps ? 'block' : 'none', 'display');
    const m = Math.floor(G.gameMinutes) % 1440;
    this.set('clock', e.clock, String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
    this.set('money', e.money, formatMoney(P.money));
    // weather symbol next to the clock
    const Wt = G.weather;
    if (Wt) { const wk = Wt.mode + (G.night > 0.5 ? 'n' : ''); if (this.cache.wx !== wk) { this.cache.wx = wk; e.wx.innerHTML = WX_ICONS[Wt.mode] ? WX_ICONS[Wt.mode](G.night > 0.5) : ''; e.wx.title = Wt.mode; } }
    // sniper scope
    const scoped = P.aiming && P.cur === 'sniper' && !P.vehicle && !P.aircraft;
    if (e.scope.classList.contains('on') !== scoped) e.scope.classList.toggle('on', scoped);
    const id = P.cur;
    if (this.cache.wid !== id) { this.cache.wid = id; e.wicon.innerHTML = ICONS[id]; }
    const w = WEAPONS[id];
    this.set('ammo', e.wammo, id === 'fists' ? '' : `${P.clip[id]}<small>/${P.ammo[id]}</small>`, 'innerHTML');
    this.flag('rl', e.wammo, 'reload', P.reloadT > 0);
    const c = P.char;
    this.set('hpw', e.hp.style, Math.round(clamp(c.health, 0, 100) * 2) / 2 + '%', 'width');
    this.flag('low', e.hp.parentElement, 'low', c.health < 25);
    this.set('arw', e.ar.style, Math.round(clamp(c.armor, 0, 100) * 2) / 2 + '%', 'width');
    this.set('aro', e.arWrap.style, c.armor > 0 ? '1' : '0.35', 'opacity');
    // wanted
    const pol = G.police;
    const s = pol ? pol.stars : 0;
    const flash = pol && pol.wantedFlash && Math.floor(G.realTime * 3) % 2 === 0;
    for (let i = 0; i < 5; i++) {
      const on = i < s;
      const cls = on ? (flash ? 'on dim' : 'on') : '';
      if (this.stars[i].className !== cls) this.stars[i].className = cls;
    }
    this.flag('wa', e.wanted, 'active', s > 0);
    // speed
    const v = P.vehicle, a = P.aircraft;
    this.flag('sw', e.speedWrap, 'on', !!v || !!a);
    if (v) this.set('spd', e.speed, String(Math.round(Math.abs(v.speed) * 3.6)));
    else if (a) this.set('spd', e.speed, String(Math.round(a.speed * 3.6)));
    this.updateJet(a);
    // crosshair
    this.flag('cr', e.cross, 'on', P.aiming && !v);
    // area name
    this.areaT = (this.areaT || 0) - dt;
    if (this.areaT <= 0) {
      this.areaT = 1;
      const name = G.city.districtName(P.pos.x, P.pos.z);
      if (name !== this.lastArea) { this.lastArea = name; this.areaName(name); }
      const st = streetName(P.pos.x, P.pos.z), line = st ? (G.touchMode ? `<b>${st}</b>` : `<b>${st}</b> · ${name}`) : name; // phones: the street alone fits under the map
      if (line !== this.lastStreet) { this.lastStreet = line; e.street.innerHTML = line; }
    }
    // pointer capture hint
    const inp = G.input;
    this.nearCar = null;
    if (!inp.locked && !inp.lockFailed && !G.test && !G.touchMode && P.state === 'playing') { this.prompt('לחץ על המסך כדי לשלוט במצלמה עם העכבר'); return this.drawMinimap(dt); }
    if (inp.lockFailed && !this.frameHintShown && !G.touchMode && P.state === 'playing') { this.frameHintShown = true; this.notify('מצב חלון: הזז את העכבר כדי להסתובב · השאר אותו בקצה המסך לסיבוב רציף · <kbd>Z</kbd>/<kbd>X</kbd> מסובבים מצלמה. לחוויה מלאה פתח את קובץ המשחק ישירות.', 9000); }
    // enter prompt
    if (!v && !a && P.state === 'playing' && !G.missions?.promptOverride) {
      const near = P.seat ? null : P.findEnterable();
      const jet = !near && !P.seat && G.air && P.char.grounded ? G.air.nearJet(P.char.pos) : null;
      const seat = !near && !jet && !P.seat && P.findSeat ? P.findSeat() : null;
      this.nearCar = near || jet;
      this.prompt(P.seat ? `${keyHint('enter')} קימה` : near ? `${keyHint('enter')} כניסה ל${near.t.name}` : jet ? `${keyHint('enter')} כניסה ל${jet.t.name}` : seat ? `${keyHint('enter')} ${seat.kind === 'bar' ? 'לשבת על הבר' : seat.kind === 'cafe' || seat.kind === 'beach' ? 'לשבת ולהזמין' : 'לשבת'}` : null);
    } else if (!G.missions?.promptOverride) this.prompt(null);
    this.drawMinimap(dt);
  }

  // ---------------------------------------------------------------- jet instruments
  updateJet(a) {
    const e = this.e;
    const on = !!a && G.player.state === 'playing';
    if (e.jet.classList.contains('on') !== on) { e.jet.classList.toggle('on', on); e.ret.classList.toggle('on', on); this.root.classList.toggle('flying', on); if (!on) { elOn(e.bomb, false); elOn(e.lock, false); } }
    if (!on) return;
    // missile lock: the target a missile fired now would chase
    this.lockT = (this.lockT || 0) - 1;
    if (this.lockT <= 0) { this.lockT = 4; this.lockTarget = G.air && !a.grounded && a.kind === 'jet' && a.spec.armed ? G.air.pickTarget(a) : null; }
    const L = this.lockTarget;
    if (L && L.alive && !L.wreck) { _jp.set(L.pos.x, L.pos.y + (L.tp ? 1 : 0), L.pos.z); this.place(e.lock, _jp, false); }
    else elOn(e.lock, false);
    this.set('alt', e.alt, String(Math.max(0, Math.round(a.agl() - (a.gearH || 1.9)))));
    this.set('thr', e.thr.style, Math.round(a.throttle * 100) + '%', 'height');
    const wt = a.weaponText ? a.weaponText() : ['', ''];
    this.set('jm', e.jm, wt[0]); this.set('jb', e.jb, wt[1]);
    // gunsight: where the nose points, 260 m out (rotorcraft aim at the screen centre)
    const armed = !!(a.spec && a.spec.armed);
    if (a.kind === 'heli' || a.hover) { if (armed && G.powers) G.powers.aimPoint(_jp); else _jp.set(0, -1e5, 0); }
    else { a.forward(_jv); _jp.copy(a.pos).addScaledVector(_jv, 260); }
    if (armed) this.place(e.ret, _jp, true); else elOp(e.ret, '0');
    // bomb fall line: where a bomb released now would hit
    const show = a.kind === 'jet' && a.m.bombs.length && !a.grounded && a.agl() > 14 && G.air && G.air.bombImpact(a, _jp);
    if (show) this.place(e.bomb, _jp, false); else elOn(e.bomb, false);
  }
  place(el, p, keep) {
    _jp2.copy(p).project(G.camera);
    const vis = _jp2.z < 1 && Math.abs(_jp2.x) < 1.2 && Math.abs(_jp2.y) < 1.2;
    if (!keep) elOn(el, vis);
    else elOp(el, vis ? '' : '0');
    if (!vis) return;
    const x = Math.round((_jp2.x + 1) * 0.5 * window.innerWidth), y = Math.round((1 - _jp2.y) * 0.5 * window.innerHeight);
    if (el._x !== x || el._y !== y) { el._x = x; el._y = y; el.style.transform = `translate(${x}px, ${y}px)`; }
  }

  // ---------------------------------------------------------------- minimap
  drawMinimap(dt) {
    // 24 redraws a second are plenty for the map (it was redrawn every frame: canvas fonts and colours are parsed
    // on every draw)
    this.mmAcc = (this.mmAcc || 0) + dt;
    if (this.mmAcc < 1 / 24) return;
    dt = this.mmAcc; this.mmAcc = 0;
    const cvs = this.mm, ctx = this.mmCtx;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // (the canvas size is measured by a ResizeObserver: reading clientWidth here forced a synchronous layout of the
    // whole HUD every frame, right after the HUD text changed)
    if (!this.mmSize) {
      this.mmSize = [cvs.clientWidth || 220, cvs.clientHeight || 220];
      if (window.ResizeObserver && !this.mmRO) { this.mmRO = new ResizeObserver(() => { this.mmSize = null; }); this.mmRO.observe(cvs); }
      else if (!this.mmRO) { this.mmRO = true; window.addEventListener('resize', () => { this.mmSize = null; }); }
    }
    const W = this.mmSize[0], H = this.mmSize[1];
    if (cvs.width !== Math.round(W * dpr)) { cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const P = G.player, city = G.city;
    const px = P.pos.x, pz = P.pos.z;
    const yaw = G.cam.yaw;
    const theta = -Math.PI / 2 - Math.atan2(Math.cos(yaw), Math.sin(yaw));
    const sp = P.vehicle ? Math.abs(P.vehicle.speed) : P.aircraft ? P.aircraft.speed : 0;
    const zoom = clamp(1.35 - sp / 70, P.aircraft ? 0.36 : 0.7, 1.35) * (W / 220);
    this.zoom = this.zoom ? this.zoom + (zoom - this.zoom) * Math.min(1, dt * 2) : zoom;
    const z = this.zoom;
    const cx = W / 2, cy = H / 2;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    ctx.fillStyle = '#1f4f6e'; ctx.fillRect(0, 0, W, H);
    ctx.translate(cx, cy); ctx.rotate(theta); ctx.scale(z, z);
    const half = city.mapSize / 2;
    if (G.world2) G.world2.drawMap(ctx, -px, -pz, 1);
    ctx.drawImage(city.mapCanvas, -(px + half), -(pz + half));
    // route
    if (this.route && this.route.pts.length > 1) {
      ctx.strokeStyle = this.route.color || '#ffd23f'; ctx.lineWidth = 4 / z; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      const pts = this.route.pts;
      ctx.moveTo(pts[0].x - px, pts[0].z - pz);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x - px, pts[i].z - pz);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // blips
    const blips = this.collectBlips();
    const cos = Math.cos(theta), sin = Math.sin(theta);
    const R = Math.min(W, H) / 2 - 9;
    for (const b of blips) {
      const dx = (b.x - px) * z, dz = (b.z - pz) * z;
      let sx = dx * cos - dz * sin, sy = dx * sin + dz * cos;
      const inside = Math.abs(sx) < R && Math.abs(sy) < R;
      if (!inside) {
        if (!b.edge) continue;
        const k = R / Math.max(Math.abs(sx), Math.abs(sy));
        sx *= k; sy *= k;
      }
      drawBlip(ctx, cx + sx, cy + sy, b, G.realTime);
    }
    // north marker
    const nx = 0 * cos - (-1) * sin, ny = 0 * sin + (-1) * cos;
    const k = R / Math.max(Math.abs(nx), Math.abs(ny));
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.arc(cx + nx * k, cy + ny * k, 8, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 11px Rubik, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', cx + nx * k, cy + ny * k + 0.5);
    // player arrow
    const heading = P.vehicle ? P.vehicle.yaw : P.char.yaw;
    const rel = -(heading - yaw);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  collectBlips() {
    const out = this.blips; out.length = 0;
    const pl = G.city.places;
    const add = (p, type, edge = false) => { if (p) out.push({ x: p.x, z: p.z, type, edge }); };
    add(pl.safehouse, 'house', true);
    add(pl.gunshop, 'gun');
    add(pl.spray1, 'spray'); add(pl.spray2, 'spray');
    add(pl.hospital, 'hospital'); add(pl.police, 'police');
    add(pl.airbase, 'jet', true);
    for (const k of ['gas1', 'gas2', 'gas3']) add(pl[k], 'gas');
    if (G.city.cafes) for (const c of G.city.cafes) if (c.blip) out.push({ x: c.x, z: c.z, type: 'cafe', edge: false });
    if (G.life) G.life.blips(out);
    if (G.world2) G.world2.blips(out);
    if (G.missions) G.missions.blips(out);
    if (G.events) G.events.blips(out);
    if (G.waypoint) out.push({ x: G.waypoint.x, z: G.waypoint.z, type: 'waypoint', edge: true });
    if (G.police && G.police.stars > 0) {
      for (const u of G.police.units) if (u.v.alive) out.push({ x: u.v.pos.x, z: u.v.pos.z, type: 'cop', edge: false });
      for (const c of G.police.cops) if (c.alive) out.push({ x: c.pos.x, z: c.pos.z, type: 'cop', edge: false });
      if (G.police.heli && G.police.heli.alive) out.push({ x: G.police.heli.pos.x, z: G.police.heli.pos.z, type: 'cop', edge: false });
    }
    return out;
  }
}

export function drawBlip(ctx, x, y, b, t, scale = 1) {
  const s = scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const circ = (fill, r = 7) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke(); };
  const letter = (ch, col = '#111', size = 10) => { ctx.fillStyle = col; ctx.font = `900 ${size}px Rubik, Arial`; ctx.fillText(ch, 0, 0.8); };
  switch (b.type) {
    case 'house': circ('#3ddc84'); ctx.fillStyle = '#0b3a1e'; ctx.beginPath(); ctx.moveTo(0, -4.5); ctx.lineTo(4.5, 0); ctx.lineTo(3, 0); ctx.lineTo(3, 4); ctx.lineTo(-3, 4); ctx.lineTo(-3, 0); ctx.lineTo(-4.5, 0); ctx.closePath(); ctx.fill(); break;
    case 'gun': circ('#ff4d4d'); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, 7); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.stroke(); break;
    case 'spray': circ('#ff2e88'); letter('צ', '#fff'); break;
    case 'hospital': ctx.fillStyle = '#fff'; ctx.fillRect(-6, -6, 12, 12); ctx.strokeRect(-6, -6, 12, 12); ctx.fillStyle = '#e53935'; ctx.fillRect(-1.5, -4.5, 3, 9); ctx.fillRect(-4.5, -1.5, 9, 3); break;
    case 'police': circ('#2f7bff'); letter('★', '#fff', 9); break;
    case 'cop': { const on = Math.floor(t * 4) % 2; circ(on ? '#ff3030' : '#3060ff', 4.5); break; }
    case 'mission': circ(b.color || '#ffd23f', 8); letter(b.letter || '!', '#111', 11); break;
    case 'target': { const pulse = 5 + Math.sin(t * 6) * 1.2; circ(b.color || '#ff3b3b', pulse); break; }
    case 'objective': circ(b.color || '#ffd23f', 6); break;
    case 'dest': circ('#ffd23f', 7); ctx.fillStyle = '#111'; ctx.fillRect(-2, -2, 4, 4); break;
    case 'waypoint': ctx.fillStyle = '#d946ef'; ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(6, -2); ctx.arc(0, -2, 6, 0, Math.PI, true); ctx.closePath(); ctx.fill(); ctx.stroke(); break;
    case 'garage': circ('#ff9800'); letter('מ'); break;
    case 'boss': circ('#ffd23f'); letter('ש'); break;
    case 'taxi': circ('#f2c230', 6); letter('T', '#111', 9); break;
    case 'race': circ('#25e0ff', 7); letter('מ', '#111', 9); break;
    case 'mansion': circ('#ffd23f', 8); ctx.fillStyle = '#3a2a00'; ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(5.5, 0); ctx.lineTo(3.6, 0); ctx.lineTo(3.6, 4.5); ctx.lineTo(-3.6, 4.5); ctx.lineTo(-3.6, 0); ctx.lineTo(-5.5, 0); ctx.closePath(); ctx.fill(); break;
    case 'base': circ('#b3001b', 8); letter('☢', '#fff', 10); break;
    case 'island': circ('#1fa37a', 7); letter('א', '#fff', 9); break;
    case 'chest': circ('#ffb703', 6); ctx.fillStyle = '#5a3a00'; ctx.fillRect(-3.5, -2.5, 7, 5); break;
    case 'event': { const on = Math.floor(t * 2.5) % 2; circ(on ? '#ffd23f' : '#ff8c00', 6.5); letter('!', '#111', 10); break; }
    case 'activity': circ(b.color || '#25e0ff', 7); letter(b.letter || '★', '#111', 9); break;
    case 'jet': circ('#1d3557', 8); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(1.4, -1.5); ctx.lineTo(6, 1.5); ctx.lineTo(6, 2.6); ctx.lineTo(1.4, 1.6); ctx.lineTo(1.2, 4); ctx.lineTo(2.8, 5.4); ctx.lineTo(-2.8, 5.4); ctx.lineTo(-1.2, 4); ctx.lineTo(-1.4, 1.6); ctx.lineTo(-6, 2.6); ctx.lineTo(-6, 1.5); ctx.lineTo(-1.4, -1.5); ctx.closePath(); ctx.fill(); break;
    case 'gas': circ('#1b9e4b', 7); ctx.fillStyle = '#fff'; ctx.fillRect(-3.2, -4, 4.4, 8); ctx.fillStyle = '#1b9e4b'; ctx.fillRect(-2.2, -3, 2.4, 2.4); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(1.2, -2); ctx.lineTo(3.6, -0.5); ctx.lineTo(3.6, 3); ctx.stroke(); break;
    case 'cafe': circ('#8d5a2b', 5.5); ctx.fillStyle = '#fff'; ctx.fillRect(-2.6, -1.6, 4, 3.6); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(2, 0.2, 1.2, -1.4, 1.4); ctx.stroke(); break;
    case 'ems': { const on = Math.floor(t * 3) % 2; circ(on ? '#ff3030' : '#ffffff', 4.5); break; }
    case 'fire': { const on = Math.floor(t * 3) % 2; circ(on ? '#ff8c00' : '#ff3030', 5); break; }
    default: circ('#fff', 5);
  }
  ctx.restore();
}

// street names of the grid: avenues run north-south, streets east-west
const AVENUES = ['שדרות החוף', 'רחוב הגפן', 'רחוב התמר', 'שדרות הניאון', 'רחוב הזית', 'רחוב הדקל', 'שדרות המפרץ', 'רחוב האלון', 'רחוב הארז', 'רחוב הברוש', 'דרך המזרח'];
const STREETS = ['דרך הצפון', 'רחוב הכוכבים', 'רחוב הירח', 'רחוב השמש', 'רחוב הגלים', 'שדרות העיר', 'רחוב הפרחים', 'רחוב המלאכה', 'רחוב הנמל', 'רחוב הספנים', 'דרך הדרום'];
export function streetName(x, z) {
  if (x < -415) return x > -460 && Math.abs(z) < 430 ? 'חוף הזהב' : null;
  if (x < -407) return 'טיילת החוף';
  if (Math.abs(x) > 440 || Math.abs(z) > 440) return null;
  const i = Math.round((x + 400) / 80), j = Math.round((z + 400) / 80);
  const dx = Math.abs(x - (-400 + 80 * i)), dz = Math.abs(z - (-400 + 80 * j));
  if (Math.min(dx, dz) > 16) return null;
  if (dx <= dz && i >= 0 && i <= 10) return AVENUES[i];
  if (j >= 0 && j <= 10) return STREETS[j];
  return null;
}
