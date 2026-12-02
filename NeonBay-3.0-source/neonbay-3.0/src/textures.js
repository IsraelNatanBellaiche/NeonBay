// Procedurally generated canvas textures
import * as THREE from 'three';
import { RNG } from './utils.js';

const R = new RNG(1337);
let maxAniso = 8;
export function setMaxAniso(a) { maxAniso = Math.min(8, a || 1); }

function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, opts = {}) {
  const t = new THREE.CanvasTexture(c);
  if (opts.repeat !== false) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso ?? maxAniso;
  if (opts.nearest) { t.magFilter = THREE.NearestFilter; }
  t.needsUpdate = true;
  return t;
}

function noiseFill(c, base, amp, opts = {}) {
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(c.width, c.height);
  const d = img.data;
  const [br, bg, bb] = base;
  for (let i = 0; i < d.length; i += 4) {
    let n = (R.next() - 0.5) * amp;
    if (opts.speckle && R.next() < opts.speckle) n += (R.next() - 0.5) * amp * 3;
    d[i] = br + n * (opts.rgbVar ? 1 + (R.next() - 0.5) * opts.rgbVar : 1);
    d[i + 1] = bg + n;
    d[i + 2] = bb + n * (opts.blueMul ?? 1);
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return ctx;
}

function blotches(ctx, w, h, n, color, rmin, rmax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = R.next() * w, y = R.next() * h, r = rmin + R.next() * (rmax - rmin);
    ctx.globalAlpha = alpha * R.next();
    ctx.fillStyle = color;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      ctx.beginPath(); ctx.ellipse(x + ox, y + oy, r, r * (0.5 + R.next()), R.next() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function makeTextures() {
  const T = {};

  // ---------- Ground ----------
  {
    const c = mk(256, 256);
    const ctx = noiseFill(c, [58, 60, 64], 18, { speckle: 0.04 });
    blotches(ctx, 256, 256, 18, '#2a2c30', 10, 40, 0.35);
    blotches(ctx, 256, 256, 10, '#55575c', 8, 26, 0.25);
    // cracks
    ctx.strokeStyle = 'rgba(25,25,28,0.5)'; ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      let x = R.next() * 256, y = R.next() * 256; ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (R.next() - 0.5) * 22; y += (R.next() - 0.5) * 22; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    T.asphalt = tex(c);
  }
  {
    // road markings (transparent), across = 14m -> 512px, along = 9m -> 256px
    const c = mk(512, 256); const ctx = c.getContext('2d');
    const ppm = 512 / 14;
    const line = (xm, wm, dash) => {
      const x = 256 + xm * ppm - (wm * ppm) / 2;
      if (dash) ctx.fillRect(x, 0, wm * ppm, 256 * 0.45);
      else ctx.fillRect(x, 0, wm * ppm, 256);
    };
    ctx.fillStyle = '#f2c230'; line(-0.16, 0.12); line(0.16, 0.12);
    ctx.fillStyle = '#f4f4f0'; line(-3.5, 0.13, true); line(3.5, 0.13, true); line(-6.45, 0.16); line(6.45, 0.16);
    // wear
    const img = ctx.getImageData(0, 0, 512, 256); const d = img.data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) d[i] = Math.max(0, 235 - R.next() * 90);
    ctx.putImageData(img, 0, 0);
    T.roadLines = tex(c);
  }
  {
    const c = mk(128, 128); const ctx = c.getContext('2d');
    ctx.fillStyle = '#f2f2ee'; ctx.fillRect(0, 0, 64, 128);
    const img = ctx.getImageData(0, 0, 128, 128); const d = img.data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) d[i] = Math.max(0, 240 - R.next() * 80);
    ctx.putImageData(img, 0, 0);
    T.crosswalk = tex(c);
  }
  {
    // sidewalk paving 2m tile
    const c = mk(256, 256); const ctx = noiseFill(c, [168, 166, 160], 14);
    ctx.strokeStyle = 'rgba(90,88,84,0.55)'; ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(256, i * 64); ctx.stroke();
    }
    blotches(ctx, 256, 256, 8, '#8a8780', 6, 18, 0.25);
    T.sidewalk = tex(c);
  }
  {
    const c = mk(64, 64); const ctx = noiseFill(c, [150, 150, 146], 16);
    ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(0, 54, 64, 10);
    T.curb = tex(c);
  }
  {
    const c = mk(256, 256); const ctx = noiseFill(c, [74, 120, 52], 26, { rgbVar: 0.6, blueMul: 0.5 });
    blotches(ctx, 256, 256, 30, '#5d8f3c', 8, 30, 0.35);
    blotches(ctx, 256, 256, 20, '#3f6e2e', 6, 22, 0.3);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = R.next() < 0.5 ? 'rgba(120,170,80,0.5)' : 'rgba(40,80,30,0.45)';
      ctx.fillRect(R.next() * 256, R.next() * 256, 1, 2 + R.next() * 3);
    }
    T.grass = tex(c);
  }
  {
    const c = mk(256, 256); const ctx = noiseFill(c, [196, 192, 182], 12);
    ctx.strokeStyle = 'rgba(120,116,108,0.5)'; ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(256, i * 64); ctx.stroke();
    }
    for (let i = 0; i < 6; i++) { ctx.fillStyle = `rgba(150,140,125,${0.25 + R.next() * 0.2})`; ctx.fillRect(Math.floor(R.next() * 4) * 64 + 1, Math.floor(R.next() * 4) * 64 + 1, 62, 62); }
    T.plaza = tex(c);
  }
  {
    // old city cobbles
    const c = mk(256, 256); const ctx = noiseFill(c, [150, 136, 112], 10);
    for (let y = 0; y < 256; y += 21) {
      const off = (y / 21) % 2 ? 16 : 0;
      for (let x = -32; x < 256; x += 32) {
        const v = 170 + R.next() * 40;
        ctx.fillStyle = `rgb(${v},${v * 0.9},${v * 0.74})`;
        ctx.beginPath(); ctx.roundRect(x + off + 1.5, y + 1.5, 29, 18, 5); ctx.fill();
      }
    }
    T.cobble = tex(c);
  }
  {
    const c = mk(256, 256); const ctx = noiseFill(c, [222, 202, 158], 22, { rgbVar: 0.2 });
    ctx.strokeStyle = 'rgba(180,160,118,0.35)'; ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath(); const y = R.next() * 256; ctx.moveTo(0, y);
      for (let x = 0; x <= 256; x += 16) ctx.lineTo(x, y + Math.sin(x / 30 + i) * 5);
      ctx.stroke();
    }
    T.sand = tex(c);
  }
  {
    const c = mk(256, 256); const ctx = noiseFill(c, [150, 120, 84], 24);
    blotches(ctx, 256, 256, 20, '#7d6040', 5, 18, 0.3);
    T.dirt = tex(c);
  }
  {
    // industrial concrete lot with stains
    const c = mk(256, 256); const ctx = noiseFill(c, [128, 128, 124], 14);
    blotches(ctx, 256, 256, 14, '#6d6b66', 10, 40, 0.3);
    ctx.strokeStyle = 'rgba(80,80,80,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
    T.concrete = tex(c);
  }
  {
    const c = mk(256, 256); const ctx = noiseFill(c, [120, 120, 118], 30, { speckle: 0.05 });
    blotches(ctx, 256, 256, 10, '#9a9a96', 6, 20, 0.3);
    T.roof = tex(c);
  }
  {
    // seawall
    const c = mk(128, 128); const ctx = noiseFill(c, [130, 128, 120], 18);
    ctx.fillStyle = 'rgba(40,60,50,0.5)'; ctx.fillRect(0, 96, 128, 32);
    ctx.strokeStyle = 'rgba(70,70,70,0.6)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(i * 32, 0); ctx.lineTo(i * 32, 128); ctx.stroke(); }
    T.seawall = tex(c);
  }

  // ---------- Facades ----------
  T.facades = {};
  T.facades.glass = facadeGlass();
  T.facades.apartment = facadeApartment();
  T.facades.office = facadeOffice();
  T.facades.hotel = facadeHotel();
  T.facades.stone = facadeStone();
  T.facades.house = facadeHouse();
  T.facades.warehouse = facadeWarehouse();
  T.facades.storefront = facadeStorefront();

  // ---------- Misc ----------
  {
    const c = mk(128, 128); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,220,160,0.85)'); g.addColorStop(0.35, 'rgba(255,200,130,0.4)'); g.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    T.lightPool = tex(c, { repeat: false });
  }
  {
    const c = mk(64, 64); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    T.softDot = tex(c, { repeat: false, srgb: false });
  }
  {
    const c = mk(128, 128); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.6, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    T.blob = tex(c, { repeat: false });
  }
  T.waterNormal = waterNormal();
  T.ads = makeAds();
  return T;
}

// Helper: build facade + emissive canvases, cell-by-cell
function facadePair(w, h) {
  const c = mk(w, h), e = mk(w, h);
  const ctx = c.getContext('2d'), ex = e.getContext('2d');
  ex.fillStyle = '#000'; ex.fillRect(0, 0, w, h);
  return { c, e, ctx, ex };
}
function litColor(warm) {
  const r = R.next();
  if (warm) {
    if (r < 0.6) return `rgb(255,${200 + R.int(0, 30)},${120 + R.int(0, 40)})`;
    if (r < 0.85) return `rgb(255,${236 + R.int(0, 19)},${200 + R.int(0, 40)})`;
    return `rgb(${150 + R.int(0, 60)},${190 + R.int(0, 40)},255)`;
  }
  if (r < 0.7) return `rgb(${210 + R.int(0, 45)},${230 + R.int(0, 25)},255)`;
  return `rgb(255,${225 + R.int(0, 30)},${170 + R.int(0, 50)})`;
}
function finishFacade(p) {
  return { map: tex(p.c), emissive: tex(p.e) };
}

function facadeGlass() {
  // 4 cols x 4 floors ; tile = 12m wide x 14m tall
  const p = facadePair(512, 512);
  const { ctx, ex } = p;
  const cw = 128, ch = 128;
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
    const x = fx * cw, y = fy * ch;
    const g = ctx.createLinearGradient(x, y, x + cw * 0.6, y + ch);
    const b = 150 + R.int(-10, 20);
    g.addColorStop(0, `rgb(${b + 60},${b + 70},${b + 80})`);
    g.addColorStop(0.5, `rgb(${b - 20},${b - 5},${b + 10})`);
    g.addColorStop(1, `rgb(${b - 60},${b - 45},${b - 30})`);
    ctx.fillStyle = g; ctx.fillRect(x, y, cw, ch);
    // mullions
    ctx.fillStyle = 'rgb(225,228,232)';
    ctx.fillRect(x, y, 5, ch); ctx.fillRect(x + cw / 2 - 2, y, 3, ch);
    ctx.fillStyle = 'rgb(70,74,80)'; ctx.fillRect(x, y + ch - 18, cw, 18); // floor slab
    ctx.fillStyle = 'rgb(200,204,210)'; ctx.fillRect(x, y + ch - 20, cw, 3);
    if (R.next() < 0.38) {
      ex.fillStyle = litColor(false); ex.globalAlpha = 0.55 + R.next() * 0.45;
      ex.fillRect(x + 6, y + 2, cw / 2 - 9, ch - 24); ex.fillRect(x + cw / 2 + 2, y + 2, cw / 2 - 4, ch - 24);
      ex.globalAlpha = 1;
    }
  }
  return finishFacade(p);
}

function facadeApartment() {
  // 4 cols x 4 floors, tile = 14m x 12.8m (3.2m floors)
  const p = facadePair(512, 512);
  const { ctx, ex } = p;
  ctx.fillStyle = '#f1efe9'; ctx.fillRect(0, 0, 512, 512);
  // plaster noise
  for (let i = 0; i < 3000; i++) { ctx.fillStyle = `rgba(0,0,0,${R.next() * 0.05})`; ctx.fillRect(R.next() * 512, R.next() * 512, 2, 2); }
  const cw = 128, ch = 128;
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
    const x = fx * cw, y = fy * ch;
    const wx = x + 30, wy = y + 30, ww = 68, wh = 66;
    ctx.fillStyle = '#c9c6bf'; ctx.fillRect(wx - 5, wy - 5, ww + 10, wh + 14);
    const shutter = R.next() < 0.3;
    const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
    g.addColorStop(0, '#5d6f80'); g.addColorStop(1, '#2b3540');
    ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
    if (shutter) { // Israeli "trisol" shutters half down
      const sh = wh * (0.3 + R.next() * 0.6);
      ctx.fillStyle = '#d8d4cc'; ctx.fillRect(wx, wy, ww, sh);
      ctx.fillStyle = 'rgba(0,0,0,0.15)'; for (let k = 0; k < sh; k += 5) ctx.fillRect(wx, wy + k, ww, 1);
    }
    ctx.fillStyle = '#e8e6e0'; ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
    // balcony rail on some columns
    if (fx % 2 === 1) { ctx.fillStyle = 'rgba(60,64,70,0.85)'; ctx.fillRect(x + 18, y + ch - 30, 92, 4); for (let k = 0; k < 92; k += 8) ctx.fillRect(x + 18 + k, y + ch - 30, 2, 26); }
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x, y + ch - 4, cw, 4);
    if (R.next() < 0.42) {
      ex.fillStyle = litColor(true); ex.globalAlpha = 0.5 + R.next() * 0.5;
      const top = shutter ? wy + wh * 0.6 : wy;
      ex.fillRect(wx, top, ww, wy + wh - top); ex.globalAlpha = 1;
    }
  }
  return finishFacade(p);
}

function facadeOffice() {
  // ribbon windows, 1 tile = 16m x 14m (4 floors)
  const p = facadePair(512, 512);
  const { ctx, ex } = p;
  ctx.fillStyle = '#d7d5d0'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2500; i++) { ctx.fillStyle = `rgba(0,0,0,${R.next() * 0.06})`; ctx.fillRect(R.next() * 512, R.next() * 512, 2, 2); }
  for (let fy = 0; fy < 4; fy++) {
    const y = fy * 128 + 34;
    const g = ctx.createLinearGradient(0, y, 0, y + 62);
    g.addColorStop(0, '#7f97ad'); g.addColorStop(1, '#2e3d4c');
    ctx.fillStyle = g; ctx.fillRect(0, y, 512, 62);
    ctx.fillStyle = '#bfc3c7';
    for (let x = 0; x < 512; x += 64) ctx.fillRect(x, y, 4, 62);
    for (let x = 0; x < 512; x += 64) if (R.next() < 0.4) { ex.fillStyle = litColor(false); ex.globalAlpha = 0.5 + R.next() * 0.5; ex.fillRect(x + 4, y, 60, 62); ex.globalAlpha = 1; }
  }
  return finishFacade(p);
}

function facadeHotel() {
  // white hotel with deep balconies (beach), 4x4, tile 14m x 12.8m
  const p = facadePair(512, 512);
  const { ctx, ex } = p;
  ctx.fillStyle = '#f7f5ef'; ctx.fillRect(0, 0, 512, 512);
  for (let fy = 0; fy < 4; fy++) {
    const y = fy * 128;
    for (let fx = 0; fx < 4; fx++) {
      const x = fx * 128;
      const g = ctx.createLinearGradient(x, y, x, y + 100);
      g.addColorStop(0, '#6aa6c8'); g.addColorStop(1, '#2d5d7a');
      ctx.fillStyle = g; ctx.fillRect(x + 12, y + 16, 104, 82);
      ctx.fillStyle = '#eaf2f6'; ctx.fillRect(x + 62, y + 16, 4, 82);
      if (R.next() < 0.4) { ex.fillStyle = litColor(true); ex.globalAlpha = 0.5 + R.next() * 0.5; ex.fillRect(x + 12, y + 16, 104, 82); ex.globalAlpha = 1; }
    }
    // balcony slab + glass rail
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, y + 98, 512, 10);
    ctx.fillStyle = 'rgba(160,200,220,0.65)'; ctx.fillRect(0, y + 74, 512, 24);
    ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(0, y + 108, 512, 20);
  }
  return finishFacade(p);
}

function facadeStone() {
  // Jerusalem-stone style, 3 cols x 3 floors, tile 9m x 10.5m
  const p = facadePair(384, 384);
  const { ctx, ex } = p;
  ctx.fillStyle = '#e4d3ad'; ctx.fillRect(0, 0, 384, 384);
  for (let y = 0; y < 384; y += 16) {
    const off = (y / 16) % 2 ? 20 : 0;
    for (let x = -40; x < 384; x += 40) {
      const v = 205 + R.next() * 40;
      ctx.fillStyle = `rgb(${v},${v * 0.92},${v * 0.75})`;
      ctx.fillRect(x + off + 1, y + 1, 38, 14);
    }
  }
  for (let fy = 0; fy < 3; fy++) for (let fx = 0; fx < 3; fx++) {
    const x = fx * 128 + 40, y = fy * 128 + 34, w = 48, h = 64;
    ctx.fillStyle = '#c7b68e';
    ctx.beginPath(); ctx.moveTo(x - 6, y + h + 6); ctx.lineTo(x - 6, y + 18); ctx.arc(x + w / 2, y + 18, w / 2 + 6, Math.PI, 0); ctx.lineTo(x + w + 6, y + h + 6); ctx.fill();
    ctx.fillStyle = '#34302a';
    ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + 18); ctx.arc(x + w / 2, y + 18, w / 2, Math.PI, 0); ctx.lineTo(x + w, y + h); ctx.fill();
    ctx.fillStyle = 'rgba(90,120,110,0.9)'; ctx.fillRect(x - 10, y + 14, 8, h - 14); ctx.fillRect(x + w + 2, y + 14, 8, h - 14); // shutters
    if (R.next() < 0.45) {
      ex.fillStyle = litColor(true); ex.globalAlpha = 0.55 + R.next() * 0.45;
      ex.beginPath(); ex.moveTo(x, y + h); ex.lineTo(x, y + 18); ex.arc(x + w / 2, y + 18, w / 2, Math.PI, 0); ex.lineTo(x + w, y + h); ex.fill(); ex.globalAlpha = 1;
    }
  }
  return finishFacade(p);
}

function facadeHouse() {
  // 2 windows, 1 floor, tile 8m x 3.2m  (256x128)
  const p = facadePair(256, 128);
  const { ctx, ex } = p;
  ctx.fillStyle = '#f4f1ea'; ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 800; i++) { ctx.fillStyle = `rgba(0,0,0,${R.next() * 0.05})`; ctx.fillRect(R.next() * 256, R.next() * 128, 2, 2); }
  for (let k = 0; k < 2; k++) {
    const x = 34 + k * 128, y = 30, w = 60, h = 56;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 5, y - 5, w + 10, h + 10);
    ctx.fillStyle = '#3f4d58'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x + w / 2 - 2, y, 4, h); ctx.fillRect(x, y + h / 2 - 2, w, 4);
    if (R.next() < 0.5) { ex.fillStyle = litColor(true); ex.fillRect(x, y, w, h); }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 120, 256, 8);
  return finishFacade(p);
}

function facadeWarehouse() {
  // corrugated metal, tile 8m x 8m
  const p = facadePair(256, 256);
  const { ctx } = p;
  ctx.fillStyle = '#d8d8d4'; ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    const g = ctx.createLinearGradient(x, 0, x + 8, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.18)'); g.addColorStop(0.5, 'rgba(255,255,255,0.15)'); g.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 8, 256);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, 256, 8); ctx.fillRect(0, 124, 256, 6);
  for (let i = 0; i < 18; i++) { ctx.fillStyle = `rgba(110,70,40,${R.next() * 0.25})`; ctx.fillRect(R.next() * 256, R.next() * 256, 3 + R.next() * 6, 20 + R.next() * 60); }
  return finishFacade(p);
}

function facadeStorefront() {
  // 4 shops per tile, each 6m wide x 5m tall -> tile 24m x 5m, canvas 1024 x 213
  const p = facadePair(1024, 256);
  const { ctx, ex } = p;
  const colors = ['#e63946', '#2a9d8f', '#f4a261', '#264653', '#e76f51', '#8338ec', '#3a86ff', '#ffbe0b', '#fb5607', '#06d6a0'];
  for (let s = 0; s < 4; s++) {
    const x = s * 256;
    ctx.fillStyle = '#e9e4da'; ctx.fillRect(x, 0, 256, 256);
    const col = colors[R.int(0, colors.length - 1)];
    // sign band
    ctx.fillStyle = col; ctx.fillRect(x + 6, 22, 244, 40);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let k = 0; k < 5; k++) ctx.fillRect(x + 30 + k * 40 + R.next() * 8, 34, 22 + R.next() * 10, 16);
    ex.fillStyle = col; ex.globalAlpha = 0.85; ex.fillRect(x + 6, 22, 244, 40); ex.globalAlpha = 1;
    ex.fillStyle = 'rgba(255,255,255,0.95)';
    for (let k = 0; k < 5; k++) ex.fillRect(x + 30 + k * 40, 34, 26, 16);
    // window
    const g = ctx.createLinearGradient(x, 80, x, 240);
    g.addColorStop(0, '#5f7f96'); g.addColorStop(1, '#1d2a33');
    ctx.fillStyle = g; ctx.fillRect(x + 14, 78, 160, 160);
    // goods silhouettes
    for (let k = 0; k < 6; k++) { ctx.fillStyle = `hsla(${R.int(0, 360)},50%,55%,0.55)`; ctx.fillRect(x + 22 + k * 25, 180 - R.next() * 40, 18, 60); }
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.moveTo(x + 30, 78); ctx.lineTo(x + 80, 78); ctx.lineTo(x + 40, 238); ctx.lineTo(x + 14, 238); ctx.fill();
    // door
    ctx.fillStyle = '#2a2f33'; ctx.fillRect(x + 186, 96, 56, 142);
    ctx.fillStyle = '#6f8ea3'; ctx.fillRect(x + 192, 104, 44, 120);
    // awning stripes
    for (let k = 0; k < 12; k++) { ctx.fillStyle = k % 2 ? '#ffffff' : col; ctx.fillRect(x + 8 + k * 20, 64, 20, 12); }
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x, 248, 256, 8);
    ex.fillStyle = litColor(true); ex.globalAlpha = 0.9; ex.fillRect(x + 14, 78, 160, 160); ex.fillRect(x + 192, 104, 44, 120); ex.globalAlpha = 1;
  }
  return finishFacade(p);
}

function waterNormal() {
  const N = 256;
  const c = mk(N, N); const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N); const d = img.data;
  const waves = [];
  for (let i = 0; i < 14; i++) waves.push({ kx: R.int(-6, 6), ky: R.int(1, 7), a: 0.4 + R.next(), ph: R.next() * 6.28 });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0;
    for (const w of waves) {
      const arg = (2 * Math.PI * (w.kx * x + w.ky * y)) / N + w.ph;
      const c0 = Math.cos(arg) * w.a;
      dx += c0 * w.kx; dy += c0 * w.ky;
    }
    const s = 0.035;
    let nx = -dx * s, ny = -dy * s, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * N + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

// Fictional billboard ads (Hebrew)
function makeAds() {
  const ads = [
    { bg: ['#ff2e88', '#7b2cff'], title: 'נאון-קולה', sub: 'הטעם שמאיר את הלילה', fg: '#fff' },
    { bg: ['#00c2ff', '#0047ff'], title: 'ביטוח "אולי"', sub: 'אולי נכסה, אולי לא', fg: '#fff' },
    { bg: ['#ffd23f', '#ff8f00'], title: 'פלאפל טורבו', sub: '0 עד 100 בשלוש ביסים', fg: '#1b1b1b' },
    { bg: ['#1de9b6', '#00897b'], title: 'בנק המפרץ', sub: 'הכסף שלך. בערך.', fg: '#fff' },
    { bg: ['#ff5252', '#b71c1c'], title: 'ברק GT', sub: 'מהירה יותר מהמשכנתא', fg: '#fff' },
    { bg: ['#222', '#555'], title: 'רדיו נאון 99.1', sub: 'כל הלהיטים. כל הלילה.', fg: '#ff2e88' },
  ];
  return ads.map((a) => {
    const c = mk(512, 256); const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 512, 256);
    g.addColorStop(0, a.bg[0]); g.addColorStop(1, a.bg[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(R.next() * 512, R.next() * 256, 20 + R.next() * 80, 0, 7); ctx.fill(); }
    ctx.direction = 'rtl'; ctx.textAlign = 'center';
    ctx.fillStyle = a.fg; ctx.font = '900 84px Rubik, Arial';
    ctx.fillText(a.title, 256, 130);
    ctx.font = '700 36px Rubik, Arial'; ctx.globalAlpha = 0.9;
    ctx.fillText(a.sub, 256, 196); ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, 504, 248);
    return tex(c, { repeat: false });
  });
}

// Text sign texture (neon shop names etc.)
export function makeSignTexture(text, opts = {}) {
  const w = opts.w || 512, h = opts.h || 128;
  const c = mk(w, h); const ctx = c.getContext('2d');
  ctx.fillStyle = opts.bg || '#101018'; ctx.fillRect(0, 0, w, h);
  if (opts.border !== false) { ctx.strokeStyle = opts.color || '#ff2e88'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, w - 12, h - 12); }
  ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${opts.size || Math.floor(h * 0.55)}px Rubik, Arial`;
  ctx.shadowColor = opts.color || '#ff2e88'; ctx.shadowBlur = 18;
  ctx.fillStyle = opts.fg || '#ffffff';
  ctx.fillText(text, w / 2, h / 2 + 4);
  ctx.shadowBlur = 0;
  return tex(c, { repeat: false });
}
