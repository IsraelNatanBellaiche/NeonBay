// Fully synthesized audio: SFX, engine, sirens, ambience, procedural radio stations
import { Soundscape } from './soundscape.js';
import { G } from './globals.js';
import { clamp, lerp, rng } from './utils.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export const STATIONS = [
  { name: 'נאון FM 99.1', genre: 'סינת׳ווייב' },
  { name: 'רדיו מזרח 103', genre: 'מזרחית־פופ' },
  { name: 'ביט סיטי 88', genre: 'היפ־הופ' },
  { name: 'רדיו כבוי', genre: '' },
];

// engine note per vehicle (Hz at idle): big diesels rumble low, sport bikes and jet skis scream
const ENGINE_BASE = {
  bus: 28, armored: 28, truck: 24, super: 50, sports: 50, racecar: 78, rocket: 55, muscle: 34, luxury: 46, limo: 36, monster: 30, suv: 36, jeep: 38, amphib: 34,
  bike_sport: 72, bike_cruiser: 31, bike_dirt: 64, speedboat: 44, yacht: 22, jetski: 66, fishing: 26, sailboat: 30, policeboat: 42, gunboat: 22, submarine: 18, hovercraft: 52, ambulance: 32, firetruck: 22,
};

export class AudioSys {
  constructor() {
    this.ctx = null; this.ready = false;
    this.lx = 0; this.lz = 0; this.lyaw = 0;
    this.station = 0; this.radioOn = false;
    this.nextNoteTime = 0; this.step = 0; this.bar = 0;
    this.sirenNodes = null; this.hornNode = null;
    this.wanted = 0;
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try { ctx = new AC(); } catch (e) { return; }
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.comp = comp;
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = 0;
    this.radioFilter = ctx.createBiquadFilter(); this.radioFilter.type = 'lowpass'; this.radioFilter.frequency.value = 7000;
    this.music.connect(this.radioFilter); this.radioFilter.connect(this.master);
    // echo send for lead lines (title theme)
    this.echo = ctx.createDelay(1.5); this.echo.delayTime.value = 0.47;
    this.echoFb = ctx.createGain(); this.echoFb.gain.value = 0.34;
    this.echoLp = ctx.createBiquadFilter(); this.echoLp.type = 'lowpass'; this.echoLp.frequency.value = 2600;
    this.echoOut = ctx.createGain(); this.echoOut.gain.value = 0.55;
    this.echo.connect(this.echoLp); this.echoLp.connect(this.echoFb); this.echoFb.connect(this.echo);
    this.echoLp.connect(this.echoOut); this.echoOut.connect(this.music);
    this.amb = ctx.createGain(); this.amb.connect(this.master);
    // noise buffers
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.setVolume();
    this.initEngine(); this.initSkid(); this.initSiren(); this.initAmbient(); this.initHeli(); this.initHorn(); this.initRain(); this.initJet();
    try { this.scape = new Soundscape(this); } catch (e) { this.scape = null; }
    this.ready = true;
  }
  setVolume() {
    if (!this.ctx) return;
    this.master.gain.value = G.settings.volume;
    this.musicVol = G.settings.music;
  }
  suspend() { try { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); } catch (e) { /* ignore */ } }
  resume() { try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); } catch (e) { /* ignore */ } }

  // ---------- helpers
  src(buf, loop = false) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; return s; }
  env(g, t, a, peak, dcy, sus = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus), t + a + dcy);
  }
  spatial(x, z, maxD = 110) {
    if (x === undefined) return { g: 1, p: 0 };
    const dx = x - this.lx, dz = z - this.lz;
    const d = Math.hypot(dx, dz);
    const g = clamp(1 - d / maxD, 0, 1) ** 2;
    const ang = Math.atan2(dx, dz) - this.lyaw;
    const p = clamp(-Math.sin(ang), -1, 1) * 0.75;
    return { g, p };
  }
  out(x, z, maxD, vol = 1) {
    const s = this.spatial(x, z, maxD);
    if (s.g * vol < 0.004) return null;
    const g = this.ctx.createGain(); g.gain.value = s.g * vol;
    const p = this.ctx.createStereoPanner(); p.pan.value = s.p;
    g.connect(p); p.connect(this.sfx);
    return g;
  }
  noiseHit(dest, t, dur, freq, q, type = 'bandpass', peak = 1, a = 0.002, buf) {
    const s = this.src(buf || this.noise);
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g, t, a, peak, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + a + 0.05);
    return f;
  }
  tone(dest, t, type, f0, f1, dur, peak = 0.5, a = 0.003) {
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = this.ctx.createGain(); this.env(g, t, a, peak, dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + a + 0.05);
    return o;
  }

  // ---------- one-shots
  shot(id, x, z, isPlayer) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.out(x, z, id === 'rpg' ? 160 : 140, isPlayer ? 0.9 : 0.75);
    if (!o) return;
    if (id === 'pistol') { this.noiseHit(o, t, 0.16, 1800, 0.7, 'bandpass', 1.4); this.tone(o, t, 'sine', 160, 50, 0.12, 0.9); }
    else if (id === 'smg') { this.noiseHit(o, t, 0.08, 2400, 0.8, 'bandpass', 1.1); this.tone(o, t, 'square', 140, 60, 0.06, 0.35); }
    else if (id === 'shotgun') { this.noiseHit(o, t, 0.38, 900, 0.5, 'lowpass', 1.8); this.tone(o, t, 'sine', 110, 35, 0.3, 1.0); this.noiseHit(o, t + 0.3, 0.06, 3000, 3, 'bandpass', 0.25); }
    else if (id === 'rpg') { const f = this.noiseHit(o, t, 0.6, 600, 1, 'bandpass', 1.2, 0.02); f.frequency.exponentialRampToValueAtTime(2400, t + 0.5); }
    else if (id === 'cannon') { this.noiseHit(o, t, 0.07, 1100, 0.7, 'lowpass', 0.9); this.tone(o, t, 'square', 95, 42, 0.06, 0.32); }
    else if (id === 'rifle') { this.noiseHit(o, t, 0.11, 1600, 0.8, 'bandpass', 1.2); this.tone(o, t, 'square', 120, 48, 0.08, 0.45); }
    else if (id === 'sniper') { this.noiseHit(o, t, 0.5, 1200, 0.5, 'lowpass', 1.9); this.tone(o, t, 'sine', 130, 30, 0.35, 1.1); this.noiseHit(o, t + 0.05, 0.4, 4000, 2, 'bandpass', 0.3); }
    else if (id === 'minigun') { this.noiseHit(o, t, 0.05, 2000, 0.9, 'bandpass', 0.8); this.tone(o, t, 'sawtooth', 90, 70, 0.04, 0.25); }
    else if (id === 'grenade') { this.noiseHit(o, t, 0.2, 400, 0.6, 'lowpass', 1.2); this.tone(o, t, 'sine', 90, 50, 0.18, 0.8); }
    else if (id === 'laser') { this.tone(o, t, 'sawtooth', 1800, 220, 0.16, 0.35); this.tone(o, t, 'sine', 2600, 600, 0.12, 0.25); }
  }
  explosion(x, z) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.out(x, z, 320, 1.0); if (!o) return;
    const f = this.noiseHit(o, t, 1.8, 1200, 0.6, 'lowpass', 2.2, 0.005, this.brown);
    f.frequency.exponentialRampToValueAtTime(140, t + 1.5);
    this.noiseHit(o, t, 0.5, 2500, 0.4, 'lowpass', 1.2);
    this.tone(o, t, 'sine', 70, 28, 1.2, 1.4);
    for (let i = 0; i < 6; i++) this.noiseHit(o, t + 0.2 + Math.random() * 0.8, 0.05, 3000 + Math.random() * 2000, 2, 'bandpass', 0.3);
  }
  crash(x, z, k = 0.5, light = false) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.out(x, z, 90, 0.4 + k * 0.7); if (!o) return;
    this.noiseHit(o, t, 0.12 + k * 0.25, light ? 3000 : 1400, 0.8, 'bandpass', 1.2);
    this.tone(o, t, 'sine', 120, 45, 0.15 + k * 0.2, 0.8 * k + 0.2);
    const n = light ? 2 : 3 + Math.floor(k * 4);
    for (let i = 0; i < n; i++) this.tone(o, t + Math.random() * 0.08, 'square', 700 + Math.random() * 2400, 400 + Math.random() * 900, 0.05 + Math.random() * 0.12, 0.06);
  }
  thud(x, z, k = 0.5) { if (!this.ready) return; const t = this.ctx.currentTime; const o = this.out(x, z, 60, 0.4 + k); if (!o) return; this.tone(o, t, 'sine', 140, 50, 0.18, 1); this.noiseHit(o, t, 0.1, 500, 0.7, 'lowpass', 0.8); }
  punch(x, z) { if (!this.ready) return; const t = this.ctx.currentTime; const o = this.out(x, z, 40, 0.9); if (!o) return; this.tone(o, t, 'sine', 180, 60, 0.1, 0.9); this.noiseHit(o, t, 0.06, 1500, 1, 'bandpass', 0.8); }
  whoosh() { if (!this.ready) return; const t = this.ctx.currentTime; const f = this.noiseHit(this.sfx, t, 0.15, 800, 2, 'bandpass', 0.25, 0.04); f.frequency.exponentialRampToValueAtTime(2500, t + 0.15); }
  ricochet(x, z) { if (!this.ready) return; const t = this.ctx.currentTime; const o = this.out(x, z, 50, 0.3); if (!o) return; this.tone(o, t, 'sine', 3200, 1400, 0.25, 0.25); }
  scream(x, z) { if (!this.ready) return; const t = this.ctx.currentTime; const o = this.out(x, z, 50, 0.25); if (!o) return; const os = this.tone(o, t, 'sawtooth', 700 + Math.random() * 300, 500, 0.5, 0.2, 0.05); const lfo = this.ctx.createOscillator(); lfo.frequency.value = 7; const lg = this.ctx.createGain(); lg.gain.value = 40; lfo.connect(lg); lg.connect(os.frequency); lfo.start(t); lfo.stop(t + 0.6); }
  splash(x, z) { if (!this.ready) return; const t = this.ctx.currentTime; const o = this.out(x, z, 80, 1); if (!o) return; const f = this.noiseHit(o, t, 0.7, 1800, 0.5, 'lowpass', 1.2, 0.01); f.frequency.exponentialRampToValueAtTime(400, t + 0.6); }
  pickup() { if (!this.ready) return; const t = this.ctx.currentTime; this.tone(this.sfx, t, 'triangle', 880, 880, 0.12, 0.3); this.tone(this.sfx, t + 0.08, 'triangle', 1320, 1320, 0.2, 0.3); }
  door() { if (!this.ready) return; const t = this.ctx.currentTime; this.noiseHit(this.sfx, t, 0.08, 600, 1, 'lowpass', 0.5); this.tone(this.sfx, t, 'square', 90, 60, 0.05, 0.15); }
  jump() { }
  reload() { if (!this.ready) return; const t = this.ctx.currentTime; this.noiseHit(this.sfx, t, 0.04, 2500, 4, 'bandpass', 0.5); this.noiseHit(this.sfx, t + 0.35, 0.05, 1800, 4, 'bandpass', 0.6); }
  ui(kind) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (kind === 'tick') this.tone(this.sfx, t, 'sine', 1200, 1200, 0.04, 0.12);
    else if (kind === 'select') { this.tone(this.sfx, t, 'triangle', 660, 660, 0.08, 0.2); this.tone(this.sfx, t + 0.06, 'triangle', 990, 990, 0.1, 0.2); }
    else if (kind === 'empty') this.tone(this.sfx, t, 'square', 200, 200, 0.03, 0.1);
    else if (kind === 'buy') { this.tone(this.sfx, t, 'triangle', 523, 523, 0.1, 0.25); this.tone(this.sfx, t + 0.08, 'triangle', 784, 784, 0.15, 0.25); }
  }
  jingle(kind) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (kind === 'pass') {
      [60, 64, 67, 72, 76, 79].forEach((n, i) => { this.tone(this.sfx, t + i * 0.09, 'sawtooth', NOTE(n), NOTE(n), 0.35, 0.12); this.tone(this.sfx, t + i * 0.09, 'triangle', NOTE(n + 12), NOTE(n + 12), 0.3, 0.1); });
      this.tone(this.sfx, t + 0.55, 'sawtooth', NOTE(84), NOTE(84), 1.2, 0.12);
    } else if (kind === 'fail' || kind === 'dead') {
      [64, 60, 55, 48].forEach((n, i) => this.tone(this.sfx, t + i * 0.22, 'sawtooth', NOTE(n), NOTE(n) * 0.98, 0.5, 0.15));
    } else if (kind === 'stunt') {
      [72, 76, 79, 84].forEach((n, i) => this.tone(this.sfx, t + i * 0.06, 'square', NOTE(n), NOTE(n), 0.15, 0.08));
    } else if (kind === 'wanted') {
      this.tone(this.sfx, t, 'square', 440, 440, 0.12, 0.1); this.tone(this.sfx, t + 0.14, 'square', 330, 330, 0.2, 0.1);
    }
  }
  horn(x, z, dur = 0.5) {
    if (!this.ready) return; const t = this.ctx.currentTime; const o = this.out(x, z, 90, 0.6); if (!o) return;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2000; f.connect(o);
    for (const fr of [392, 494]) { const os = this.ctx.createOscillator(); os.type = 'square'; os.frequency.value = fr; const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.setValueAtTime(0.25, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05); os.connect(g); g.connect(f); os.start(t); os.stop(t + dur + 0.1); }
  }

  // ---------- continuous
  initEngine() {
    const c = this.ctx;
    this.eng = { o1: c.createOscillator(), o2: c.createOscillator(), f: c.createBiquadFilter(), g: c.createGain(), n: this.src(this.noise, true), nf: c.createBiquadFilter(), ng: c.createGain() };
    const e = this.eng;
    e.o1.type = 'sawtooth'; e.o2.type = 'square';
    e.f.type = 'lowpass'; e.f.frequency.value = 600; e.f.Q.value = 2;
    e.g.gain.value = 0;
    e.o1.connect(e.f); e.o2.connect(e.f); e.f.connect(e.g); e.g.connect(this.sfx);
    e.nf.type = 'bandpass'; e.nf.frequency.value = 300; e.nf.Q.value = 1; e.ng.gain.value = 0;
    e.n.connect(e.nf); e.nf.connect(e.ng); e.ng.connect(this.sfx);
    e.o1.start(); e.o2.start(); e.n.start();
  }
  initSkid() {
    const c = this.ctx;
    this.sk = { n: this.src(this.noise, true), f: c.createBiquadFilter(), g: c.createGain() };
    this.sk.f.type = 'bandpass'; this.sk.f.frequency.value = 1100; this.sk.f.Q.value = 4;
    this.sk.g.gain.value = 0;
    this.sk.n.connect(this.sk.f); this.sk.f.connect(this.sk.g); this.sk.g.connect(this.sfx);
    this.sk.n.start();
  }
  initSiren() {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth';
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500;
    const g = c.createGain(); g.gain.value = 0;
    const p = c.createStereoPanner();
    const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.45;
    const lg = c.createGain(); lg.gain.value = 330;
    o.frequency.value = 900;
    lfo.connect(lg); lg.connect(o.frequency);
    o.connect(f); f.connect(g); g.connect(p); p.connect(this.sfx);
    o.start(); lfo.start();
    this.siren = { o, g, p, lfo };
  }
  initHorn() {
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    for (const fr of [392, 494]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = fr; o.connect(f); o.start(); }
    f.connect(g); g.connect(this.sfx);
    this.hornG = g;
  }
  initAmbient() {
    const c = this.ctx;
    const n = this.src(this.brown, true);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = c.createGain(); g.gain.value = 0.12;
    n.connect(f); f.connect(g); g.connect(this.amb); n.start();
    this.ambCity = g;
    // waves
    const n2 = this.src(this.noise, true);
    const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 900;
    const g2 = c.createGain(); g2.gain.value = 0;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.12;
    const lg = c.createGain(); lg.gain.value = 0.5;
    const wg = c.createGain(); wg.gain.value = 0.5;
    lfo.connect(lg); lg.connect(wg.gain);
    n2.connect(f2); f2.connect(wg); wg.connect(g2); g2.connect(this.amb);
    n2.start(); lfo.start();
    this.ambWaves = g2;
  }
  initRain() {
    const c = this.ctx;
    const n = this.src(this.noise, true);
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
    const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 9000;
    const g = c.createGain(); g.gain.value = 0;
    n.connect(f); f.connect(f2); f2.connect(g); g.connect(this.amb); n.start();
    this.rainG = g;
  }
  // distant rolling thunder: long lowpassed noise with a sharp crack when close
  thunder(dist = 400) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, k = Math.max(0.15, 1 - dist / 1200);
    const f = this.noiseHit(this.sfx, t, 2.6 + (1 - k) * 1.5, 160 + k * 300, 0.6, 'lowpass', 0.55 * k);
    if (f) f.frequency.exponentialRampToValueAtTime(60, t + 2.5);
    if (k > 0.6) this.noiseHit(this.sfx, t, 0.25, 2200, 0.7, 'bandpass', 0.4 * k);
  }
  setRain(r) { if (this.ready) this.rainG.gain.setTargetAtTime(G.state === 'playing' ? r * 0.16 : 0, this.ctx.currentTime, 0.4); }
  initHeli() {
    const c = this.ctx;
    const n = this.src(this.brown, true);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 350;
    const am = c.createGain(); am.gain.value = 0.5;
    const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 11;
    const lg = c.createGain(); lg.gain.value = 0.5;
    lfo.connect(lg); lg.connect(am.gain);
    const g = c.createGain(); g.gain.value = 0;
    const p = c.createStereoPanner();
    n.connect(f); f.connect(am); am.connect(g); g.connect(p); p.connect(this.sfx);
    n.start(); lfo.start();
    this.heliN = { g, p };
  }
  heli(x, z, on) {
    if (!this.ready) return;
    const s = this.spatial(x, z, 220);
    const t = this.ctx.currentTime;
    this.heliN.g.gain.setTargetAtTime(on ? s.g * 1.6 : 0, t, 0.1);
    this.heliN.p.pan.setTargetAtTime(s.p, t, 0.1);
  }
  // the player's own rotor: chopping lowpassed noise, faster and higher for the small drone
  rotorSound(on, k, small) {
    if (!this.ready) return;
    if (!this.rot) {
      const c = this.ctx, n = this.src(this.brown, true), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      const am = c.createGain(); am.gain.value = 0.5;
      const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 13;
      const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
      const g = c.createGain(); g.gain.value = 0;
      n.connect(f); f.connect(am); am.connect(g); g.connect(this.sfx); n.start(); lfo.start();
      this.rot = { g, f, lfo };
    }
    const t = this.ctx.currentTime;
    this.rot.g.gain.setTargetAtTime(on ? 0.12 + k * 0.28 : 0, t, 0.15);
    this.rot.lfo.frequency.setTargetAtTime(small ? 60 : 9 + k * 7, t, 0.2);
    this.rot.f.frequency.setTargetAtTime(small ? 2400 : 300 + k * 260, t, 0.2);
  }
  // the saucer: an otherworldly hum with a slow wobble and a rising whine with speed
  ufoSound(on, k, speed) {
    if (!this.ready) return;
    if (!this.ufo) {
      const c = this.ctx, g = c.createGain(); g.gain.value = 0; g.connect(this.sfx);
      const o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = 92;
      const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 138;
      const o3 = c.createOscillator(); o3.type = 'sine'; o3.frequency.value = 620;
      const lfo = c.createOscillator(); lfo.frequency.value = 3.2; const lg = c.createGain(); lg.gain.value = 9; lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o3.frequency);
      const g3 = c.createGain(); g3.gain.value = 0.15;
      o1.connect(g); o2.connect(g); o3.connect(g3); g3.connect(g);
      for (const o of [o1, o2, o3, lfo]) o.start();
      this.ufo = { g, o3, g3, lfo };
    }
    const t = this.ctx.currentTime, s = Math.min(1, speed / 120);
    this.ufo.g.gain.setTargetAtTime(on ? 0.05 + k * 0.08 : 0, t, 0.25);
    this.ufo.o3.frequency.setTargetAtTime(520 + s * 900, t, 0.3);
    this.ufo.g3.gain.setTargetAtTime(0.08 + s * 0.25, t, 0.3);
    this.ufo.lfo.frequency.setTargetAtTime(2.5 + s * 6, t, 0.3);
  }
  // the saucer's tractor beam: a shimmering chord that swells and wavers while the beam is on
  beamSound(on) {
    if (!this.ready) return;
    if (!this.beam) {
      const c = this.ctx, g = c.createGain(); g.gain.value = 0; g.connect(this.sfx);
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 3; f.connect(g);
      const os = [330, 495, 660.5].map((hz, i) => { const o = c.createOscillator(); o.type = i === 1 ? 'triangle' : 'sine'; o.frequency.value = hz; o.connect(f); o.start(); return o; });
      const lfo = c.createOscillator(); lfo.frequency.value = 7; const lg = c.createGain(); lg.gain.value = 260; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      this.beam = { g, os, f };
    }
    const t = this.ctx.currentTime;
    this.beam.g.gain.setTargetAtTime(on ? 0.07 : 0, t, on ? 0.12 : 0.35);
    for (const [i, o] of this.beam.os.entries()) o.frequency.setTargetAtTime((on ? 1.18 : 1) * [330, 495, 660.5][i], t, 0.8);
  }
  // jet engine: turbine roar + hiss + whine, driven by throttle and airspeed
  initJet() {
    const c = this.ctx;
    const roar = this.src(this.brown, true), rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 400;
    const hiss = this.src(this.noise, true), hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 2400; hf.Q.value = 0.6;
    const whine = c.createOscillator(); whine.type = 'sawtooth'; whine.frequency.value = 420;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 3;
    const rg = c.createGain(), hg = c.createGain(), wg = c.createGain();
    rg.gain.value = 0; hg.gain.value = 0; wg.gain.value = 0;
    roar.connect(rf); rf.connect(rg); rg.connect(this.sfx);
    hiss.connect(hf); hf.connect(hg); hg.connect(this.sfx);
    whine.connect(wf); wf.connect(wg); wg.connect(this.sfx);
    roar.start(); hiss.start(); whine.start();
    this.jetN = { rf, hf, whine, rg, hg, wg };
  }
  jet(on, thr = 0, speed = 0) {
    if (!this.ready || !this.jetN) return;
    const J = this.jetN, t = this.ctx.currentTime;
    const k = on ? 1 : 0;
    J.rg.gain.setTargetAtTime(k * (0.22 + thr * 0.55), t, 0.12);
    J.rf.frequency.setTargetAtTime(260 + thr * 900 + speed * 4, t, 0.12);
    J.hg.gain.setTargetAtTime(k * (0.03 + thr * 0.06 + speed * 0.0009), t, 0.12);
    J.hf.frequency.setTargetAtTime(1500 + speed * 22, t, 0.15);
    J.whine.frequency.setTargetAtTime(380 + thr * 520, t, 0.2);
    J.wg.gain.setTargetAtTime(k * (0.012 + thr * 0.02), t, 0.15);
  }
  // rushing air for superhero flight
  wind(on, speed = 0) {
    if (!this.ready) return;
    if (!this.windN) {
      const c = this.ctx, n = this.src(this.noise, true), f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.7; g.gain.value = 0;
      n.connect(f); f.connect(g); g.connect(this.sfx); n.start();
      this.windN = { f, g };
    }
    const t = this.ctx.currentTime, k = on ? Math.min(1, speed / 80) : 0;
    this.windN.g.gain.setTargetAtTime(on ? 0.03 + k * 0.22 : 0, t, 0.15);
    this.windN.f.frequency.setTargetAtTime(350 + k * 1500, t, 0.2);
  }
  setWanted(s) { if (s > this.wanted) this.jingle('wanted'); this.wanted = s; }

  enterVehicle(v) {
    if (!this.ready) return;
    if (v.isPolice) { this.station = 3; }
    else this.station = v.radio;
    this.radioOn = this.station < 3;
    this.stationChanged(true);
  }
  exitVehicle() { this.radioOn = false; if (this.ready) this.music.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15); }
  nextStation() {
    this.station = (this.station + 1) % STATIONS.length;
    if (G.player && G.player.vehicle) G.player.vehicle.radio = this.station;
    this.radioOn = this.station < 3;
    this.stationChanged(false);
    if (this.ready) { const t = this.ctx.currentTime; this.noiseHit(this.sfx, t, 0.2, 3000, 0.3, 'bandpass', 0.15); }
  }
  stationChanged(entering) {
    if (G.hud) G.hud.radio(STATIONS[this.station]);
    if (!this.ready) return;
    this.music.gain.setTargetAtTime(this.radioOn ? 0.55 * this.musicVol : 0, this.ctx.currentTime, 0.2);
    this.nextNoteTime = this.ctx.currentTime + 0.1; this.step = 0;
    this.seed = Math.floor(Math.random() * 1000);
  }

  update(dt) {
    if (!this.ready || !G.camera) return;
    const c = this.ctx, t = c.currentTime;
    const cam = G.camera;
    this.lx = cam.position.x; this.lz = cam.position.z;
    const dir = cam.getWorldDirection(this._d || (this._d = cam.position.clone()));
    this.lyaw = Math.atan2(dir.x, dir.z);
    const P = G.player;
    const playing = G.state === 'playing';
    // engine
    const v = P && P.vehicle;
    const e = this.eng;
    if (v && playing && v.alive) {
      const sp = Math.abs(v.speed);
      const gearSpan = v.t.vmax / 5;
      const gear = Math.min(4, Math.floor(sp / gearSpan));
      const within = (sp - gear * gearSpan) / gearSpan;
      const thr = Math.abs(v.input.throttle);
      const rpm = 0.18 + within * 0.7 + thr * 0.12 + (v.skid > 0.4 && thr > 0.5 ? 0.15 : 0);
      const base = ENGINE_BASE[v.key] || 40;
      const f = base + rpm * base * 2.6;
      e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      e.f.frequency.setTargetAtTime(300 + rpm * 1400 + thr * 500, t, 0.05);
      const pedal = v.t.pedal ? 0 : 1; // bicycles: only the rush of air
      e.g.gain.setTargetAtTime((0.06 + thr * 0.07) * pedal, t, 0.08);
      e.ng.gain.setTargetAtTime(0.02 + sp * 0.0016, t, 0.1);
      e.nf.frequency.setTargetAtTime(200 + sp * 20, t, 0.1);
      this.sk.g.gain.setTargetAtTime(v.skid > 0.25 && !v.airborne ? v.skid * 0.22 : 0, t, 0.05);
      this.hornG.gain.setTargetAtTime(v.horn ? 0.12 : 0, t, 0.02);
    } else {
      e.g.gain.setTargetAtTime(0, t, 0.1); e.ng.gain.setTargetAtTime(0, t, 0.1);
      this.sk.g.gain.setTargetAtTime(0, t, 0.05);
      this.hornG.gain.setTargetAtTime(0, t, 0.02);
    }
    const air = P && P.aircraft;
    const rotorcraft = air && (air.kind === 'heli' || air.hover);
    this.jet(!!(air && playing && air.alive && !rotorcraft), air ? air.throttle : 0, air ? air.speed : 0);
    const ufo = !!(air && air.type === 'saucer');
    this.rotorSound(!!(rotorcraft && playing && air.alive && !ufo), air ? air.rotor || air.throttle : 0, air && air.spec && air.spec.remote);
    this.ufoSound(!!(ufo && playing && air.alive), air ? air.rotor || 0 : 0, air ? air.speed || 0 : 0);
    // siren: nearest vehicle with siren
    let best = null, bd = 1e9;
    for (const veh of G.vehicles) if (veh.siren && veh.alive) { const d = Math.hypot(veh.pos.x - this.lx, veh.pos.z - this.lz); if (d < bd) { bd = d; best = veh; } }
    if (best && playing) {
      const s = this.spatial(best.pos.x, best.pos.z, 260);
      this.siren.g.gain.setTargetAtTime(s.g * 0.16 + (best === v ? 0.06 : 0), t, 0.1);
      this.siren.p.pan.setTargetAtTime(s.p, t, 0.1);
    } else this.siren.g.gain.setTargetAtTime(0, t, 0.2);
    // ambience
    const night = G.night || 0;
    let beach = P ? clamp((-380 - P.pos.x) / 60, 0, 1) : 0;
    if (P && (P.char.inWater || (v && (v.t.boat || v.swimming)))) beach = 1; // out at sea
    this.ambCity.gain.setTargetAtTime(playing || G.state === 'menu' ? lerp(0.13, 0.08, night) * (1 - beach * 0.6) : 0.0, t, 0.5);
    this.ambWaves.gain.setTargetAtTime(playing ? beach * 0.25 : 0, t, 0.5);
    // music: title theme in menus, radio in vehicles
    let target = 0;
    if (this.menuOn) {
      this.scheduleTheme();
      target = 0.62 * this.musicVol;
      this.radioFilter.frequency.setTargetAtTime(16000, t, 0.2);
    } else if (this.radioOn && v && playing) {
      this.scheduleMusic();
      target = 0.55 * this.musicVol;
      this.radioFilter.frequency.setTargetAtTime(7000, t, 0.2);
    } else if (!v && this.radioOn) this.radioOn = false;
    this.music.gain.setTargetAtTime(target, t, this.menuOn ? 0.8 : 0.25);
    if (this.scape) this.scape.update(dt);
  }

  // ---------- title theme (original composition, procedural synthwave)
  setMenuMusic(on) {
    if (!this.ready) { this.menuOn = on; return; }
    if (on && !this.menuOn) { this.themeStep = 0; this.themeTime = this.ctx.currentTime + 0.08; }
    this.menuOn = on;
  }
  scheduleTheme() {
    const c = this.ctx;
    const s16 = 60 / 96 / 4;
    if (this.themeTime === undefined || this.themeTime < c.currentTime - 0.5) { this.themeTime = c.currentTime + 0.05; this.themeStep = this.themeStep || 0; }
    while (this.themeTime < c.currentTime + 0.18) {
      this.themeNote(this.themeStep, this.themeTime, s16);
      this.themeTime += s16; this.themeStep++;
    }
  }
  themeNote(step, t, s16) {
    const CH = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
    const ROOT = [45, 41, 48, 43];
    const MEL1 = [[[0, 69, 4], [4, 72, 2], [6, 76, 2], [8, 74, 4], [12, 72, 4]], [[0, 77, 6], [6, 76, 2], [8, 74, 4], [12, 72, 4]], [[0, 76, 4], [4, 79, 4], [8, 76, 4], [12, 72, 4]], [[0, 74, 8], [8, 71, 4], [12, 67, 4]]];
    const MEL2 = [[[0, 76, 4], [4, 74, 2], [6, 72, 2], [8, 69, 8]], [[0, 77, 4], [4, 81, 4], [8, 79, 4], [12, 77, 4]], [[0, 79, 6], [6, 76, 2], [8, 72, 4], [12, 76, 4]], [[0, 74, 4], [4, 71, 4], [8, 74, 4], [12, 79, 4]]];
    const s = step % 16;
    let bar = Math.floor(step / 16);
    // song form: 0-3 intro, 4-11 full, 12-15 breakdown, then loop to 4
    if (bar >= 16) bar = 4 + ((bar - 16) % 12);
    const ci = bar % 4;
    const ch = CH[ci];
    const intro = bar < 4, breakdown = bar >= 12;
    const full = !intro && !breakdown;
    // pads (every bar)
    if (s === 0) for (const n of ch) this.synth(t, 'sawtooth', n, s16 * 16, intro ? 0.03 : 0.04, intro ? 900 + bar * 250 : 1700, 10, null, 0.35);
    // arpeggio
    if (bar >= 2) {
      const arp = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2], ch[1], ch[0] + 12, ch[2]];
      this.synth(t, 'square', arp[s % 8] + 12, s16 * 0.85, breakdown ? 0.018 : 0.022, 2400, 0, this.echo);
    }
    if (full || bar === 3) {
      // drums
      if (full && s % 4 === 0) this.drum(t, 'kick', 1);
      if (full && (s === 4 || s === 12)) { this.drum(t, 'snare', 1.2); this.noiseHit(this.echo, t, 0.12, 1800, 0.6, 'bandpass', 0.25); }
      if (full && s % 2 === 0) this.drum(t, 'hat', s % 4 === 2 ? 1.1 : 0.6);
      if (bar === 3 && s >= 8) this.drum(t, 'snare', 0.35 + (s - 8) * 0.09);
      // bass: driving eighths (octave pulses)
      if (full && s % 2 === 0) this.synth(t, 'sawtooth', ROOT[ci] + (s % 4 === 2 ? 12 : 0), s16 * 1.7, 0.15, 650);
    }
    // lead melody
    if (!intro) {
      const phrase = breakdown ? MEL2 : (Math.floor((bar - 4) / 4) % 2 ? MEL2 : MEL1);
      for (const [st, n, d] of phrase[ci]) if (st === s) {
        const oct = breakdown ? 12 : 0;
        this.synth(t, 'sawtooth', n + oct, s16 * d * 0.95, 0.055, 3200, 7, this.echo, 0.02);
        this.synth(t, 'square', n + oct - 12, s16 * d * 0.9, 0.02, 1800, 0, null, 0.02);
      }
    }
    // breakdown riser at the end of the loop
    if (bar === 15 && s === 0) { const f = this.noiseHit(this.music, t, s16 * 16, 600, 1.2, 'bandpass', 0.12, s16 * 14); f.frequency.exponentialRampToValueAtTime(6000, t + s16 * 15); }
  }

  // ---------- intro sound design
  introBoom() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.tone(this.sfx, t, 'sine', 62, 30, 2.2, 1.1, 0.01);
    const f = this.noiseHit(this.sfx, t, 1.8, 400, 0.7, 'lowpass', 0.6, 0.02, this.brown);
    f.frequency.exponentialRampToValueAtTime(90, t + 1.6);
    for (const [n, k] of [[76, 0], [81, 0.06], [88, 0.12]]) this.synth(t + 0.05 + k, 'triangle', n, 2.4, 0.05, 6000, 0, this.echo, 0.25);
  }
  neonBuzz() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 118;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.5;
    const g = c.createGain(); g.gain.value = 0;
    o.connect(f); f.connect(g); g.connect(this.sfx);
    const flick = [0, 0.06, 0.09, 0.2, 0.24, 0.38, 0.42, 0.5];
    flick.forEach((ft, i) => g.gain.setValueAtTime(i % 2 ? 0.0 : 0.09, t + ft));
    g.gain.setValueAtTime(0.06, t + 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.start(t); o.stop(t + 2.3);
    for (const ft of [0, 0.2, 0.38]) this.noiseHit(this.sfx, t + ft, 0.04, 4000, 2, 'bandpass', 0.18);
  }
  footstep(run) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.noiseHit(this.sfx, t, run ? 0.06 : 0.045, 700 + Math.random() * 500, 1.4, 'bandpass', run ? 0.16 : 0.1, 0.003);
  }

  // ---------- procedural radio
  scheduleMusic() {
    const c = this.ctx;
    const st = this.station;
    const bpm = [102, 118, 86][st];
    const sixteenth = 60 / bpm / 4;
    while (this.nextNoteTime < c.currentTime + 0.15) {
      this.playStep(st, this.step, this.nextNoteTime, sixteenth);
      let dur = sixteenth;
      if (st === 2) dur = sixteenth * (this.step % 2 === 0 ? 1.16 : 0.84); // swing
      this.nextNoteTime += dur;
      this.step++;
    }
  }
  rnd(n) { const x = Math.sin(n * 12.9898 + this.seed * 78.233) * 43758.5453; return x - Math.floor(x); }

  drum(t, kind, vol = 1) {
    const o = this.music;
    if (kind === 'kick') { this.tone(o, t, 'sine', 150, 42, 0.28, 0.9 * vol); }
    else if (kind === 'snare') { this.noiseHit(o, t, 0.16, 1800, 0.6, 'bandpass', 0.5 * vol); this.tone(o, t, 'triangle', 220, 180, 0.08, 0.25 * vol); }
    else if (kind === 'hat') { this.noiseHit(o, t, 0.04, 8000, 1, 'highpass', 0.12 * vol); }
    else if (kind === 'clap') { for (let i = 0; i < 3; i++) this.noiseHit(o, t + i * 0.012, 0.09, 1500, 1.2, 'bandpass', 0.35 * vol); }
    else if (kind === 'doum') { this.tone(o, t, 'sine', 110, 70, 0.25, 0.8 * vol); this.noiseHit(o, t, 0.05, 400, 1, 'lowpass', 0.3 * vol); }
    else if (kind === 'tek') { this.noiseHit(o, t, 0.05, 3500, 2, 'bandpass', 0.35 * vol); this.tone(o, t, 'sine', 600, 500, 0.04, 0.15 * vol); }
  }
  synth(t, type, midi, dur, vol, cutoff = 2000, detune = 0, send = null, attack = 0.01) {
    const c = this.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 1;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g); g.connect(this.music);
    if (send) g.connect(send);
    const os = [];
    for (const dt of detune ? [-detune, detune] : [0]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = NOTE(midi); o.detune.value = dt;
      o.connect(f); o.start(t); o.stop(t + dur + 0.02); os.push(o);
    }
    return { f, os };
  }

  playStep(st, step, t, s16) {
    const s = step % 16, bar = Math.floor(step / 16);
    if (st === 0) {
      // synthwave: Am F C G
      const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
      const ch = prog[bar % 4];
      if (s % 4 === 0) this.drum(t, 'kick');
      if (s === 4 || s === 12) this.drum(t, 'snare');
      if (s % 2 === 0) this.drum(t, 'hat', s % 4 === 2 ? 1.2 : 0.7);
      // bass 8ths
      if (s % 2 === 0) this.synth(t, 'sawtooth', ch[0] - 24 + (s % 8 === 6 ? 7 : 0), s16 * 1.8, 0.16, 500);
      // pad
      if (s === 0) for (const n of ch) this.synth(t, 'sawtooth', n, s16 * 15, 0.035, 1400, 9);
      // arp
      const arp = [ch[0], ch[1], ch[2], ch[1] + 12];
      if (bar % 8 >= 2) this.synth(t, 'square', arp[s % 4] + 12, s16 * 0.9, 0.025, 2600);
      // lead
      if (bar % 8 >= 4 && this.rnd(step) < 0.32) { const sc = [57, 60, 62, 64, 67, 69, 72]; this.synth(t, 'sawtooth', sc[Math.floor(this.rnd(step + 7) * sc.length)] + 12, s16 * 2.5, 0.05, 3000, 6); }
    } else if (st === 1) {
      // mizrahi pop: Hijaz on E (E F G# A B C D)
      const scale = [52, 53, 56, 57, 59, 60, 62, 64, 65, 68, 69];
      const pat = { 0: 'doum', 3: 'tek', 6: 'doum', 8: 'tek', 10: 'tek', 12: 'doum', 14: 'tek', 15: 'tek' };
      if (pat[s]) this.drum(t, pat[s], 0.9);
      if (s % 4 === 2) this.drum(t, 'hat', 0.6);
      if (s === 0 || s === 6 || s === 12) this.synth(t, 'triangle', (bar % 4 === 3 ? 53 : 52) - 12, s16 * 2.5, 0.22, 700);
      if (s === 0) { this.synth(t, 'sawtooth', 64, s16 * 7, 0.03, 1500, 8); this.synth(t, 'sawtooth', 68, s16 * 7, 0.03, 1500, 8); }
      // oud-like melody
      const phrase = bar % 4;
      if ((s % 2 === 0 || this.rnd(step) < 0.3) && this.rnd(step * 3 + phrase) < 0.75) {
        const idx = Math.floor(4 + Math.sin(step * 0.7 + phrase) * 3 + this.rnd(step) * 3);
        const n = scale[clamp(idx, 0, scale.length - 1)] + 12;
        this.synth(t, 'triangle', n, s16 * 1.6, 0.09, 3200);
        this.synth(t, 'square', n, s16 * 0.5, 0.015, 4000);
      }
      if (s === 0 && bar % 2 === 0) this.drum(t, 'clap', 0.4);
    } else if (st === 2) {
      // boom bap: Dm7 G7 Cmaj7 Am7
      const prog = [[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59], [57, 60, 64, 67]];
      const ch = prog[bar % 4];
      if (s === 0 || s === 7 || s === 10) this.drum(t, 'kick', 1);
      if (s === 4 || s === 12) this.drum(t, 'snare', 1.1);
      if (s % 2 === 0) this.drum(t, 'hat', 0.8);
      if (s === 0 || s === 10) this.synth(t, 'sine', ch[0] - 24, s16 * 5, 0.35, 400);
      if (s === 0 || s === 9) for (const n of ch) this.synth(t, 'triangle', n, s16 * 6, 0.05, 1800);
      if (this.rnd(step) < 0.18 && bar % 4 >= 2) this.synth(t, 'sine', ch[Math.floor(this.rnd(step + 3) * 4)] + 12, s16 * 2, 0.08, 3000);
    }
  }
}
