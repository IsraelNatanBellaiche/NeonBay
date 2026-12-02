// Weapon wheel: hold Tab (or long-press the weapon icon on touch) — time slows, pick a slice, release to equip
import { G } from './globals.js';
import { WEAPONS, WEAPON_ORDER } from './weapons.js';
import { ICONS } from './hud.js';

export class WeaponWheel {
  constructor(root) {
    const el = document.createElement('div');
    el.className = 'wwheel';
    const n = WEAPON_ORDER.length;
    el.innerHTML = `<div class="ww-ring">${WEAPON_ORDER.map((id, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      return `<button class="ww-s" data-i="${i}" style="--x:${(Math.cos(a) * 41).toFixed(2)}%;--y:${(Math.sin(a) * 41).toFixed(2)}%"><span class="ic">${ICONS[id] || ''}</span><b>${WEAPONS[id].name}</b><small></small></button>`;
    }).join('')}<div class="ww-c"><b></b><small></small></div></div>`;
    root.appendChild(el);
    this.el = el; this.on = false; this.sel = 0; this.ax = 0; this.ay = 0;
    this.slices = [...el.querySelectorAll('.ww-s')];
    el.addEventListener('pointerup', (e) => {
      const s = e.target.closest('.ww-s');
      if (s) { this.sel = +s.dataset.i; this.close(true); } else if (e.target === el) this.close(false);
    });
    el.addEventListener('pointermove', (e) => { const s = e.target.closest('.ww-s'); if (s && e.pointerType === 'mouse') { this.sel = +s.dataset.i; this.mark(); } });
  }
  open() {
    if (this.on || G.state !== 'playing' || G.player.state !== 'playing' || G.player.aircraft) return;
    this.on = true;
    const P = G.player;
    this.sel = Math.max(0, WEAPON_ORDER.indexOf(P.cur));
    this.ax = 0; this.ay = 0;
    this.slices.forEach((s, i) => {
      const id = WEAPON_ORDER[i], has = P.hasAmmo(id);
      s.classList.toggle('none', !has);
      s.querySelector('small').textContent = id === 'fists' ? '' : has ? `${P.clip[id] || 0}/${P.ammo[id] || 0}` : 'אין';
    });
    this.mark();
    this.el.classList.add('on');
    this.prevScale = G.timeScale;
    G.timeScale = Math.min(G.timeScale, 0.25);
    if (G.audio) G.audio.ui('tick');
  }
  mark() {
    this.slices.forEach((s, i) => s.classList.toggle('sel', i === this.sel));
    const id = WEAPON_ORDER[this.sel], w = WEAPONS[id];
    this.el.querySelector('.ww-c b').textContent = w.name;
    this.el.querySelector('.ww-c small').textContent = w.auto ? 'אוטומטי' : w.rocket || w.lob ? 'נפץ' : w.melee ? 'תגרה' : w.scope ? 'כוונת טלסקופית' : '';
  }
  // mouse / stick picks the slice by direction
  update() {
    if (!this.on) return;
    const inp = G.input;
    this.ax += inp.mdx; this.ay += inp.mdy;
    if (inp.gp) { this.ax += inp.dz(inp.gp.axes[2]) * 30; this.ay += inp.dz(inp.gp.axes[3]) * 30; }
    inp.mdx = 0; inp.mdy = 0;
    const L = Math.hypot(this.ax, this.ay);
    if (L > 40) {
      const n = WEAPON_ORDER.length;
      let a = Math.atan2(this.ay, this.ax) + Math.PI / 2;
      if (a < 0) a += Math.PI * 2;
      const i = Math.round((a / (Math.PI * 2)) * n) % n;
      if (i !== this.sel) { this.sel = i; this.mark(); if (G.audio) G.audio.ui('tick'); }
      if (L > 140) { this.ax *= 140 / L; this.ay *= 140 / L; }
    }
  }
  close(apply = true) {
    if (!this.on) return;
    this.on = false;
    this.el.classList.remove('on');
    G.timeScale = G.powers && G.powers.slowmo ? 0.35 : 1;
    if (apply) {
      const id = WEAPON_ORDER[this.sel], P = G.player;
      if (P.hasAmmo(id)) P.switchTo(id);
      else if (G.settings.sandbox) { const w = WEAPONS[id]; P.ammo[id] = w.maxAmmo; P.clip[id] = w.mag; P.switchTo(id); }
    }
  }
}
