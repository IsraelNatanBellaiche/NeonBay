// Touch controls for phones and tablets: floating move stick, drag-to-look, context buttons
// (on foot / in a vehicle), tap-to-skip during cutscenes. Feeds G.input.touch.
import { G } from './globals.js';
import { WEAPONS } from './weapons.js';
import { ICONS } from './hud.js';
import { I } from './hints.js';


const STICK_ZONE_X = 0.45; // left part of the screen starts the move stick
const STICK_ZONE_Y = 0.28; // ...below the minimap
const LOOK_X = 2.5, LOOK_Y = 2.0; // touch pixels -> mouse-equivalent units

export class TouchControls {
  constructor(root) {
    this.enabled = false;
    this.mode = '';
    const L = document.createElement('div');
    L.className = 'touch-layer';
    L.innerHTML = `
      <div class="tc-stick"><i class="tc-base"></i><i class="tc-knob"></i></div>
      <div class="tc-btn tc-pause" data-b="pause" aria-label="הפסקה">${I.pause}</div>
      <div class="tc-foot">
        <div class="tc-btn tc-fire" data-b="fire"><span class="ic"></span></div>
        <div class="tc-btn tc-jump" data-b="jump">${I.jump}<em>קפיצה</em></div>
        <div class="tc-btn tc-enter" data-b="enter">${I.car}<em>רכב</em></div>
      </div>
      <div class="tc-car">
        <div class="tc-btn tc-gas" data-b="gas">${I.gas}<em>גז</em></div>
        <div class="tc-btn tc-brake" data-b="brake">${I.brake}<em>בלם</em></div>
        <div class="tc-btn tc-hb" data-b="handbrake">${I.hb}<em>בלם יד</em></div>
        <div class="tc-btn tc-exit" data-b="enter">${I.exit}<em>יציאה</em></div>
        <div class="tc-btn tc-dfire" data-b="fire"><span class="ic"></span></div>
        <div class="tc-row">
          <div class="tc-btn tc-mini tc-taxi" data-b="taxi">${I.taxi}</div>
          <div class="tc-btn tc-mini" data-b="camera">${I.cam}</div>
          <div class="tc-btn tc-mini tc-horn" data-b="horn">${I.horn}</div>
          <div class="tc-btn tc-mini" data-b="radio">${I.radio}</div>
        </div>
      </div>
      <div class="tc-jet">
        <div class="tc-btn tc-gas" data-b="gas">${I.gas}<em>דחף +</em></div>
        <div class="tc-btn tc-brake" data-b="brake">${I.brake}<em>דחף −</em></div>
        <div class="tc-btn tc-cannon" data-b="fire">${I.cannon}<em>תותח</em></div>
        <div class="tc-btn tc-missile" data-b="missile">${I.missile}<em>טילים</em></div>
        <div class="tc-btn tc-bomb" data-b="bomb">${I.bomb}<em>פצצות</em></div>
        <div class="tc-btn tc-eject" data-b="enter">${I.exit}<em>יציאה</em></div>
      </div>
      <div class="tc-ud">
        <div class="tc-btn tc-up" data-b="up"><b>▲</b><em>למעלה</em></div>
        <div class="tc-btn tc-down" data-b="down"><b>▼</b><em>למטה</em></div>
        <div class="tc-btn tc-boost" data-b="boost"><b>»</b><em>טורבו</em></div>
        <div class="tc-btn tc-special" data-b="special"><b>✦</b><em class="sp-l">מיוחד</em></div>
      </div>
      <div class="tc-skip">הקש על המסך כדי לדלג</div>`;
    root.insertBefore(L, G.hud.root);
    this.layer = L;
    const q = (s) => L.querySelector(s);
    this.e = {
      stick: q('.tc-stick'), knob: q('.tc-knob'), fireIc: q('.tc-fire .ic'), dfire: q('.tc-dfire'), dfireIc: q('.tc-dfire .ic'),
      enter: q('.tc-enter'), taxi: q('.tc-taxi'), horn: q('.tc-horn'), eject: q('.tc-eject'),
    };
    this.ptr = new Map(); // pointerId -> { kind: 'stick'|'look'|'btn', ... }
    this.stick = null;
    this.held = new Map(); // button name -> count of fingers holding it
    this.cache = {};
    const opt = { passive: false };
    L.addEventListener('pointerdown', (e) => this.down(e), opt);
    L.addEventListener('pointermove', (e) => this.move(e), opt);
    L.addEventListener('pointerup', (e) => this.up(e), opt);
    L.addEventListener('pointercancel', (e) => this.up(e), opt);
    L.addEventListener('lostpointercapture', (e) => { if (this.ptr.has(e.pointerId)) this.up(e); });
    L.addEventListener('contextmenu', (e) => e.preventDefault());
    // HUD shortcuts: minimap opens the map, weapon icon cycles weapons
    const hud = G.hud.root;
    const tapOn = (sel, fn) => { const el = hud.querySelector(sel); if (el) el.addEventListener('pointerup', (e) => { if (this.enabled && e.pointerType !== 'mouse') { e.preventDefault(); fn(); } }); };
    tapOn('.mm-wrap', () => { if (this.canAct()) { this.releaseAll(); G.game.openMap(); } });
    // weapon icon: tap cycles, long-press opens the weapon wheel
    const wi = hud.querySelector('.hud-weapon');
    if (wi) {
      let lp = null, fired = false, t0 = 0;
      const openWheel = () => { if (this.canAct() && G.wheel && !G.wheel.on) { fired = true; this.releaseAll(); G.wheel.open(); G.wheel.byKey = false; } };
      wi.addEventListener('pointerdown', (e) => { if (!this.enabled || e.pointerType === 'mouse') return; fired = false; t0 = performance.now(); clearTimeout(lp); lp = setTimeout(openWheel, 380); });
      // a busy frame can delay the timer: the hold time measured at release decides as well
      wi.addEventListener('pointerup', (e) => { if (!this.enabled || e.pointerType === 'mouse') return; e.preventDefault(); clearTimeout(lp); if (fired) return; if (performance.now() - t0 >= 380) openWheel(); else if (this.canAct()) G.player.cycleWeapon(1); });
      wi.addEventListener('pointercancel', () => clearTimeout(lp));
    }
    // default stick position
    this.placeStick(null);
    window.addEventListener('resize', () => { if (!this.stick) this.placeStick(null); });
    // portrait warning (the game is built for a wide screen)
    const rot = document.createElement('div');
    rot.className = 'rotate-hint';
    rot.innerHTML = '<div class="rh-phone"><i></i></div><b>סובבו את המכשיר לרוחב</b><span>המשחק בנוי למסך רחב</span><button type="button">המשך בכל זאת</button>';
    (document.getElementById('app') || document.body).appendChild(rot);
    rot.querySelector('button').addEventListener('click', () => { this.rotDismissed = true; this.checkOrientation(); });
    this.rot = rot;
    const chk = () => this.checkOrientation();
    window.addEventListener('resize', chk);
    window.addEventListener('orientationchange', () => setTimeout(chk, 250));
    // iOS Safari ignores user-scalable=no: block pinch gestures on the game itself
    for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  }

  checkOrientation() {
    const portrait = window.innerHeight > window.innerWidth * 1.05;
    const show = this.enabled && portrait && !this.rotDismissed;
    if (this.rot.classList.contains('on') !== show) this.rot.classList.toggle('on', show);
    if (show && G.state === 'playing' && G.game) G.game.pause();
  }

  // fullscreen + landscape lock where the browser allows it (Android Chrome); silently ignored elsewhere
  immersive() {
    const de = document.documentElement;
    const req = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!req || document.fullscreenElement || document.webkitFullscreenElement) return;
    const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (e) { /* ignore */ } };
    try {
      const p = req.call(de, { navigationUI: 'hide' });
      if (p && p.then) p.then(lock).catch(() => {}); else lock();
    } catch (e) { /* not allowed in this frame */ }
  }

  setEnabled(on) {
    on = !!on;
    if (this.enabled === on) return;
    this.enabled = on;
    G.touchMode = on;
    document.documentElement.classList.toggle('touch', on);
    if (!on) this.releaseAll();
    if (this.rot) this.checkOrientation();
    if (G.ui && G.ui.onTouchMode) G.ui.onTouchMode(on);
  }

  canAct() {
    const P = G.player;
    return G.state === 'playing' && P && P.state === 'playing' && this.mode !== 'cine';
  }

  // ---------------------------------------------------------------- pointer handling
  down(e) {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    if (!this.enabled) this.setEnabled(true);
    const id = e.pointerId, x = e.clientX, y = e.clientY;
    try { this.layer.setPointerCapture(id); } catch (err) { /* ignore */ }
    if (this.mode === 'cine') { G.input.tTap('skip'); this.ptr.set(id, { kind: 'none' }); return; }
    if (this.mode !== 'foot' && this.mode !== 'car' && this.mode !== 'jet') { this.ptr.set(id, { kind: 'none' }); return; }
    const b = e.target.closest && e.target.closest('[data-b]');
    if (b && b.offsetParent !== null) {
      const name = b.dataset.b;
      if (name === 'pause') { this.releaseAll(); G.game.pause(); return; }
      this.ptr.set(id, { kind: 'btn', name, el: b });
      this.pressBtn(name, b);
      return;
    }
    const W = window.innerWidth, H = window.innerHeight;
    if (!this.stick && x < W * STICK_ZONE_X && y > H * STICK_ZONE_Y) {
      const R = this.stickR();
      const ox = Math.max(R + 6, x), oy = Math.min(H - R - 6, Math.max(R + 6, y));
      this.stick = { id, ox, oy, x, y };
      this.ptr.set(id, { kind: 'stick' });
      this.e.stick.classList.add('on');
      this.placeStick(this.stick);
      this.updateStick();
      return;
    }
    this.ptr.set(id, { kind: 'look', x, y });
  }

  move(e) {
    const p = this.ptr.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (p.kind === 'stick' && this.stick) {
      this.stick.x = x; this.stick.y = y;
      this.updateStick();
    } else if (p.kind === 'look') {
      const t = G.input.touch;
      t.lx += (x - p.x) * LOOK_X; t.ly += (y - p.y) * LOOK_Y;
      p.x = x; p.y = y;
    } else if (p.kind === 'btn' && (p.name === 'gas' || p.name === 'brake')) {
      // slide between the pedals without lifting the thumb
      const over = document.elementFromPoint(x, y);
      const b = over && over.closest && over.closest('[data-b]');
      if (b && b !== p.el && (b.dataset.b === 'gas' || b.dataset.b === 'brake')) {
        this.releaseBtn(p.name, p.el);
        p.name = b.dataset.b; p.el = b;
        this.pressBtn(p.name, b);
      }
    }
  }

  up(e) {
    const p = this.ptr.get(e.pointerId);
    if (!p) return;
    this.ptr.delete(e.pointerId);
    if (p.kind === 'stick') this.endStick();
    else if (p.kind === 'btn') this.releaseBtn(p.name, p.el);
  }

  pressBtn(name, el) {
    const n = (this.held.get(name) || 0) + 1;
    this.held.set(name, n);
    el.classList.add('down');
    if (n === 1) {
      if (name === 'gas' || name === 'brake') this.syncPedals();
      else G.input.tPress(name);
    }
  }
  releaseBtn(name, el) {
    const n = Math.max(0, (this.held.get(name) || 0) - 1);
    if (n) this.held.set(name, n); else this.held.delete(name);
    if (el) el.classList.remove('down');
    if (!n) {
      if (name === 'gas' || name === 'brake') this.syncPedals();
      else G.input.tRelease(name);
    }
  }
  syncPedals() { G.input.touch.thr = (this.held.has('gas') ? 1 : 0) - (this.held.has('brake') ? 1 : 0); }

  stickR() { return Math.max(44, Math.min(70, Math.min(window.innerWidth, window.innerHeight) * 0.14)); }
  updateStick() {
    const s = this.stick, R = this.stickR();
    let dx = s.x - s.ox, dy = s.y - s.oy;
    const d = Math.hypot(dx, dy);
    // the base follows a thumb that wanders far outside it
    if (d > R * 1.35) { const k = (d - R * 1.35) / d; s.ox += dx * k; s.oy += dy * k; dx = s.x - s.ox; dy = s.y - s.oy; this.placeStick(s); }
    const L = Math.min(1, Math.hypot(dx, dy) / R);
    const a = Math.atan2(dy, dx);
    const kx = Math.cos(a) * L, ky = Math.sin(a) * L;
    this.e.knob.style.transform = `translate(calc(-50% + ${(kx * R).toFixed(1)}px), calc(-50% + ${(ky * R).toFixed(1)}px))`;
    const dead = 0.12;
    const m = L < dead ? 0 : (L - dead) / (1 - dead);
    const t = G.input.touch;
    t.mx = Math.cos(a) * m;
    t.my = this.mode === 'car' ? 0 : -Math.sin(a) * m;
    if (this.mode === 'foot' && L > 0.93) t.btn.sprint = 1; else if (t.btn.sprint === 1) delete t.btn.sprint;
  }
  endStick() {
    this.stick = null;
    const t = G.input.touch;
    t.mx = 0; t.my = 0; delete t.btn.sprint;
    this.e.stick.classList.remove('on');
    this.e.knob.style.transform = '';
    this.placeStick(null);
  }
  placeStick(s) {
    this.layer.style.setProperty('--R', Math.round(this.stickR()) + 'px');
    const st = this.e.stick.style;
    if (s) { st.left = s.ox + 'px'; st.top = s.oy + 'px'; st.bottom = ''; }
    else { st.left = ''; st.top = ''; st.bottom = ''; }
  }

  releaseAll() {
    for (const [, p] of this.ptr) if (p.kind === 'btn' && p.el) p.el.classList.remove('down');
    this.ptr.clear();
    this.held.clear();
    if (this.stick) this.endStick();
    if (G.input) G.input.tReset();
  }

  // ---------------------------------------------------------------- per-frame state
  update() {
    if (!this.enabled) return;
    const P = G.player;
    let mode = 'off';
    if (G.state === 'playing' && P) {
      const cut = G.game.cine || (G.missions && (G.missions.lockPlayer || (G.missions.dialog && G.missions.dialog.cutscene)));
      if (cut) mode = 'cine';
      else if (P.state !== 'playing') mode = 'down';
      else mode = P.vehicle ? 'car' : P.aircraft ? 'jet' : 'foot';
    }
    const op = G.game.cine ? '1' : '0';
    if (this.layer.dataset.op !== op) this.layer.dataset.op = op;
    if (mode !== this.mode) {
      const prev = this.mode;
      this.mode = mode;
      this.layer.dataset.mode = mode;
      // keep a held stick across foot / car / jet; drop everything else
      const live = (m) => m === 'foot' || m === 'car' || m === 'jet';
      if (live(prev) && live(mode)) {
        for (const [id, p] of this.ptr) if (p.kind === 'btn') { this.releaseBtn(p.name, p.el); this.ptr.delete(id); }
        if (this.stick) this.updateStick();
      } else this.releaseAll();
    }
    // context buttons: altitude for rotorcraft / flight / diving / hover cars / the submarine, boost and special moves
    const pw = G.powers, v = P.vehicle, a = P.aircraft;
    const ud = mode === 'jet' ? !!(a && (a.kind === 'heli' || a.hover)) : mode === 'car' ? !!(v && (v.hover || v.t.sub)) : mode === 'foot' ? !!(pw && (pw.flying || (P.char.inWater && pw.underwater))) : false;
    const boost = mode === 'car' ? !!(v && (v.t.rocket || v.t.bike || v.hover)) : mode === 'foot' ? !!(pw && pw.flying) : mode === 'jet' ? !!(a && a.kind === 'heli') : false;
    const special = mode === 'car' ? !!(v && v.t.rocket) : mode === 'jet' ? !!(a && ((a.spec && a.spec.vtol) || a.saucer)) : false;
    const L = this.layer;
    if (L.dataset.ud !== String(ud)) L.dataset.ud = ud;
    if (L.dataset.boost !== String(boost)) L.dataset.boost = boost;
    if (L.dataset.special !== String(special)) { L.dataset.special = special; const sp = L.querySelector('.sp-l'); if (sp) sp.textContent = v && v.t.rocket ? 'קפיצה' : a && a.saucer ? 'קרן משיכה' : 'ריחוף/סילון'; }
    if (mode === 'jet') {
      const j = P.aircraft; this.flag(this.e.eject, 'warn', !j.grounded);
      const armed = !!(j.spec && j.spec.armed);
      L.dataset.armed = armed ? (j.kind === 'heli' ? 'heli' : 'jet') : 'none';
      return;
    }
    if (mode !== 'foot' && mode !== 'car') return;
    const id = P.cur;
    const w = WEAPONS[id];
    if (this.cache.w !== id) { this.cache.w = id; this.e.fireIc.innerHTML = ICONS[id] || ''; this.e.dfireIc.innerHTML = ICONS[id] || ''; }
    if (mode === 'foot') this.flag(this.e.enter, 'near', !!(G.hud && G.hud.nearCar));
    else {
      const v = P.vehicle;
      this.flag(this.e.dfire, 'show', !!(w && w.driveBy && id !== 'fists' && P.hasAmmo(id)));
      this.flag(this.e.taxi, 'show', v.key === 'taxi');
      this.flag(this.e.horn, 'siren', !!v.isPolice);
    }
  }
  flag(el, cls, on) { if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on); }
}
