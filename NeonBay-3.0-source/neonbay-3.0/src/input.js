// Keyboard / mouse / gamepad input with action mapping and pointer-lock handling
import { G } from './globals.js';

const ACTIONS = {
  fwd: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], handbrake: ['Space'], enter: ['KeyF', 'Enter'],
  horn: ['KeyH'], reload: ['KeyR'], radio: ['KeyR'], camera: ['KeyV'], map: ['KeyM'], pause: ['Escape', 'KeyP'], phone: ['KeyI', 'Backquote'],
  nextWeapon: ['KeyE'], prevWeapon: ['KeyQ'], taxi: ['KeyT'], lookBehind: ['KeyC'], camLeft: ['KeyZ'], camRight: ['KeyX'],
  skip: ['Space', 'Enter'], w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], w4: ['Digit4'], w5: ['Digit5'],
  w6: ['Digit6'], w7: ['Digit7'], w8: ['Digit8'], w9: ['Digit9'], w10: ['Digit0'],
  crouch: ['ControlLeft'],
};
const BLOCK = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
    this.mb = [false, false, false];
    this.mbPressed = [false, false, false];
    this.locked = false;
    this.lockFailed = false;
    this.lastMouseMove = -10;
    this.gp = null; this.gpPrev = [];
    // touch state (filled by touch.js): stick axes, look deltas, pedal throttle, buttons
    // btn values: 1 held, 2 pressed this frame, 3 tapped (pressed+released before the frame saw it)
    this.touch = { mx: 0, my: 0, lx: 0, ly: 0, thr: 0, btn: {} };
    window.addEventListener('keydown', (e) => {
      if (BLOCK.has(e.code) && G.state === 'playing') e.preventDefault();
      if (e.code === 'Tab') e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (this.onKey) this.onKey(e);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); this.released.add(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mb = [false, false, false]; if (this.onBlur) this.onBlur(); });
    window.addEventListener('mousemove', (e) => {
      if (G.state !== 'playing') return;
      if (this.locked || this.lockFailed || !document.pointerLockElement) {
        const dx = e.movementX || 0, dy = e.movementY || 0;
        if (Math.abs(dx) < 300 && Math.abs(dy) < 300) { this.mdx += dx; this.mdy += dy; }
        if (dx || dy) this.lastMouseMove = G.realTime;
      }
    });
    canvas.addEventListener('mousedown', (e) => {
      if (G.state === 'playing' && !this.locked && !this.lockFailed) this.requestLock();
      this.mb[e.button] = true; this.mbPressed[e.button] = true;
    });
    window.addEventListener('mouseup', (e) => { this.mb[e.button] = false; });
    window.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      // a late lock that lands after a menu or the phone opened would trap the cursor: give it back
      if (this.locked && G.state !== 'playing') { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
      if (was && !this.locked && this.onUnlock) this.onUnlock();
    });
    this.lockFails = 0;
    this.inFrame = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
    const fail = () => { this.lockFails++; if (this.lockFails >= 3 || this.inFrame) this.lockFailed = true; };
    this._fail = fail;
    document.addEventListener('pointerlockerror', fail);
    this.cx = 0.5; this.cy = 0.5; this.cursorIn = false;
    window.addEventListener('mousemove', (e) => { const r = canvas.getBoundingClientRect(); this.cx = (e.clientX - r.left) / r.width; this.cy = (e.clientY - r.top) / r.height; this.cursorIn = true; });
    document.addEventListener('mouseleave', () => { this.cursorIn = false; });
    window.addEventListener('blur', () => { this.cursorIn = false; });
  }

  requestLock() {
    // (automated test runs skip the lock: headless Chrome grants it, then warps its virtual cursor back to the centre
    // after every synthetic move, an endless storm of mouse events that pegs the browser and floods the page with
    // garbage. ?test&lock keeps it for a test that wants the real thing.)
    if (this.lockFailed || this.locked || G.touchMode || G.noLock) return;
    if (!this.canvas.requestPointerLock) { this.lockFailed = true; return; }
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.then) p.then(() => { this.lockFails = 0; }).catch(() => this._fail());
    } catch (e) { this._fail(); }
  }
  clearPressed() {
    this.pressed.clear(); this.mbPressed = [false, false, false]; this.mdx = 0; this.mdy = 0;
    const b = this.touch.btn; for (const k in b) { if (b[k] === 2) b[k] = 1; else if (b[k] === 3) delete b[k]; }
  }
  // touch buttons
  tPress(a) { this.touch.btn[a] = 2; }
  tRelease(a) { const b = this.touch.btn; if (b[a] === 2) b[a] = 3; else delete b[a]; }
  tTap(a) { this.touch.btn[a] = 3; }
  tReset() { const t = this.touch; t.mx = 0; t.my = 0; t.lx = 0; t.ly = 0; t.thr = 0; t.btn = {}; }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  down(a) {
    const k = ACTIONS[a];
    if (k) for (const c of k) if (this.keys.has(c)) return true;
    if (this.gpDown(a)) return true;
    if (this.touch.btn[a]) return true;
    return false;
  }
  hit(a) {
    const k = ACTIONS[a];
    if (k) for (const c of k) if (this.pressed.has(c)) return true;
    if (this.gpHit(a)) return true;
    if (this.touch.btn[a] >= 2) return true;
    return false;
  }
  key(code) { return this.keys.has(code); }
  keyHit(code) { return this.pressed.has(code); }
  mouseDown(b) { return this.mb[b] || (b === 0 && !!this.touch.btn.fire); }
  mouseHit(b) { return this.mbPressed[b] || (b === 0 && this.touch.btn.fire >= 2); }

  // movement axes (-1..1)
  moveX() { let v = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0); if (this.gp) v += this.dz(this.gp.axes[0]); v += this.touch.mx; return Math.max(-1, Math.min(1, v)); }
  moveY() { let v = (this.down('fwd') ? 1 : 0) - (this.down('back') ? 1 : 0); if (this.gp) v -= this.dz(this.gp.axes[1]); v += this.touch.my; return Math.max(-1, Math.min(1, v)); }
  throttle() {
    let v = (this.down('fwd') ? 1 : 0) - (this.down('back') ? 1 : 0);
    if (this.gp) { v += (this.gp.buttons[7]?.value || 0) - (this.gp.buttons[6]?.value || 0); }
    v += this.touch.my + this.touch.thr;
    return Math.max(-1, Math.min(1, v));
  }
  lookX() { let v = this.mdx; if (this.gp) v += this.dz(this.gp.axes[2]) * 14; v += this.touch.lx; return v; }
  lookY() { let v = this.mdy; if (this.gp) v += this.dz(this.gp.axes[3]) * 10; v += this.touch.ly; return v; }
  dz(v) { return Math.abs(v) < 0.18 ? 0 : v; }

  // gamepad mapping (standard)
  gpDown(a) {
    const gp = this.gp; if (!gp) return false;
    const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
    switch (a) {
      case 'jump': case 'handbrake': return b(0);
      case 'enter': return b(3);
      case 'sprint': return b(1);
      case 'reload': case 'radio': return b(2);
      case 'map': return b(8);
      case 'pause': return b(9);
      case 'horn': return b(10);
      case 'camera': return b(11);
      case 'nextWeapon': return b(5);
      case 'prevWeapon': return b(4);
      case 'skip': return b(0);
    }
    return false;
  }
  gpHit(a) {
    const gp = this.gp; if (!gp) return false;
    const map = { jump: 0, handbrake: 0, enter: 3, reload: 2, radio: 2, map: 8, pause: 9, camera: 11, nextWeapon: 5, prevWeapon: 4, skip: 0, taxi: 12 };
    const i = map[a]; if (i === undefined) return false;
    return gp.buttons[i] && gp.buttons[i].pressed && !this.gpPrev[i];
  }
  gpFire() { return this.gp && this.gp.buttons[7] && this.gp.buttons[7].value > 0.5; }
  gpAim() { return this.gp && this.gp.buttons[6] && this.gp.buttons[6].value > 0.5; }

  poll() {
    this.gp = null;
    if (this.gpDisabled || !navigator.getGamepads) return;
    try {
      const pads = navigator.getGamepads() || [];
      for (const p of pads) if (p && p.connected) { this.gp = p; break; }
    } catch (e) { this.gpDisabled = true; }
  }
  endFrame() {
    this.pressed.clear(); this.released.clear();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
    this.mbPressed = [false, false, false];
    this.touch.lx = 0; this.touch.ly = 0;
    for (const k in this.touch.btn) { if (this.touch.btn[k] === 2) this.touch.btn[k] = 1; else if (this.touch.btn[k] === 3) delete this.touch.btn[k]; }
    if (this.gp) { try { this.gpPrev = this.gp.buttons.map((b) => b.pressed); } catch (e) { this.gpPrev = []; } }
  }
}
