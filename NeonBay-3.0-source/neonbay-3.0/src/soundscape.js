// Soundscape: birds by day, crickets and the odd dog at night, gulls by the sea, café / street chatter,
// wind up high and in storms, a muffled world underwater, and an adaptive score on foot
// (calm pads that follow the district and the hour, a tense pulse when the police are after you)
import { G, WORLD } from './globals.js';
import { clamp, lerp } from './utils.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
// chord palettes per mood (midi roots + intervals)
const MOODS = {
  beach: { bpm: 76, chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 69]], bright: 1 },
  city: { bpm: 84, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 58, 62, 65], [52, 55, 59, 62]], bright: 0.7 },
  old: { bpm: 72, chords: [[50, 53, 57, 62], [55, 58, 62, 65], [48, 52, 55, 60], [52, 55, 58, 62]], bright: 0.55 },
  night: { bpm: 66, chords: [[56, 59, 63, 66], [52, 56, 59, 63], [54, 57, 61, 64], [49, 52, 56, 59]], bright: 0.4 },
  park: { bpm: 80, chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]], bright: 0.9 },
};

export class Soundscape {
  constructor(audio) {
    this.a = audio;
    const c = audio.ctx;
    this.ctx = c;
    // everything in the world goes through a lowpass that closes underwater
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.muffle.Q.value = 0.7;
    try { audio.master.disconnect(); } catch (e) { /* ignore */ }
    audio.master.connect(this.muffle);
    this.muffle.connect(audio.comp);
    // continuous layers
    const loop = (buf, type, freq, q, gain = 0) => {
      const s = audio.src(buf, true), f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = gain;
      s.connect(f); f.connect(g); g.connect(audio.amb); s.start(0, Math.random());
      return { f, g };
    };
    this.crowd = loop(audio.noise, 'bandpass', 620, 0.9);
    this.crowd2 = loop(audio.brown, 'bandpass', 380, 1.4);
    this.windL = loop(audio.noise, 'lowpass', 420, 0.6);
    // the score has its own bus
    this.score = c.createGain(); this.score.gain.value = 0;
    this.scoreLp = c.createBiquadFilter(); this.scoreLp.type = 'lowpass'; this.scoreLp.frequency.value = 2400;
    this.score.connect(this.scoreLp); this.scoreLp.connect(audio.master);
    this.birdT = 2; this.gullT = 3; this.cricketT = 1; this.dogT = 25; this.peopleT = 0;
    this.near = 0; this.mood = 'city'; this.chase = 0;
    this.sT = 0; this.step = 0;
  }

  update(dt) {
    const a = this.a, c = this.ctx, t = c.currentTime, P = G.player;
    const playing = G.state === 'playing';
    const night = G.night || 0, W = G.weather;
    const rain = W ? Math.max(W.rain, W.storm) : 0;
    const cam = G.camera.position;
    const district = (playing && G.city ? G.city.districtAt(cam.x, cam.z) : 'M') || 'M';
    const under = cam.y < WORLD.WATER_Y - 0.25;
    this.muffle.frequency.setTargetAtTime(under ? 520 : 20000, t, 0.08);
    // how many people are around (refreshed twice a second)
    this.peopleT -= dt;
    if (this.peopleT <= 0 && G.pedSys) {
      this.peopleT = 0.5;
      let n = 0;
      for (const p of G.pedSys.peds) if (p.alive && Math.abs(p.pos.x - cam.x) < 22 && Math.abs(p.pos.z - cam.z) < 22) n++;
      this.near = n;
    }
    const inCar = P && P.vehicle && !P.vehicle.t.pedal;
    const outside = playing && !under && !(P && P.aircraft);
    // chatter: more people, more voices (quieter inside a car)
    const busy = clamp(this.near / 10, 0, 1) * (outside ? 1 : 0) * (inCar ? 0.35 : 1) * (1 - rain * 0.5);
    this.crowd.g.gain.setTargetAtTime(busy * 0.05, t, 0.6);
    this.crowd2.g.gain.setTargetAtTime(busy * 0.035, t, 0.6);
    this.crowd.f.frequency.setTargetAtTime(560 + Math.sin(t * 0.7) * 120 + Math.sin(t * 2.3) * 60, t, 0.2);
    // wind: rooftops, open sea, storms
    const height = P ? clamp((P.pos.y - G.city.groundHeight(P.pos.x, P.pos.z) - 12) / 40, 0, 1) : 0;
    const windK = outside ? clamp(height * 0.8 + (W ? W.storm * 0.8 + W.cloud * 0.1 : 0) + (district === 'sea' ? 0.3 : 0), 0, 1) : 0;
    this.windL.g.gain.setTargetAtTime(windK * 0.09 * (0.75 + 0.25 * Math.sin(t * 0.4)), t, 0.4);
    this.windL.f.frequency.setTargetAtTime(300 + windK * 500 + Math.sin(t * 0.9) * 80, t, 0.3);
    if (outside && a.ready) this.wildlife(dt, t, night, rain, district, inCar);
    this.updateScore(dt, t, playing, district, night, inCar);
  }

  // one-shot animal calls placed around the listener
  around(dist = 30) {
    const a = Math.random() * Math.PI * 2;
    return [this.a.lx + Math.cos(a) * dist * (0.4 + Math.random() * 0.6), this.a.lz + Math.sin(a) * dist * (0.4 + Math.random() * 0.6)];
  }
  wildlife(dt, t, night, rain, d, inCar) {
    const a = this.a, quiet = inCar ? 0.35 : 1;
    const green = d === 'P' || d === 'R' || d === 'N' ? 1 : d === 'O' || d === 'B' ? 0.5 : 0.25;
    const sea = d === 'B' || d === 'beach' || d === 'sea' || d === 'PORT' || d === 'promenade' || d.startsWith('quay') ? 1 : 0;
    // songbirds by day
    this.birdT -= dt;
    if (this.birdT <= 0) {
      this.birdT = (1.2 + Math.random() * 4) / Math.max(0.2, green);
      if (night < 0.35 && rain < 0.3 && Math.random() < green) {
        const [x, z] = this.around(35), o = a.out(x, z, 60, 0.11 * quiet);
        if (o) {
          const n = 2 + Math.floor(Math.random() * 5), base = 2400 + Math.random() * 1800;
          for (let i = 0; i < n; i++) { const st = t + i * (0.07 + Math.random() * 0.06), f = base * (0.85 + Math.random() * 0.4); a.tone(o, st, 'sine', f, f * (Math.random() < 0.5 ? 1.35 : 0.75), 0.05 + Math.random() * 0.05, 0.5, 0.004); }
        }
      }
    }
    // gulls over the water
    this.gullT -= dt;
    if (this.gullT <= 0) {
      this.gullT = 3 + Math.random() * 6;
      if (sea && night < 0.6 && rain < 0.5) {
        const [x, z] = this.around(45), o = a.out(x, z, 90, 0.12 * quiet);
        if (o) {
          const k = 1 + Math.floor(Math.random() * 3);
          for (let i = 0; i < k; i++) {
            const st = t + i * 0.42, f = 1250 + Math.random() * 250;
            a.tone(o, st, 'triangle', f * 1.12, f * 0.6, 0.34, 0.45, 0.02);
          }
        }
      }
    }
    // crickets at night
    this.cricketT -= dt;
    if (this.cricketT <= 0) {
      this.cricketT = 0.5 + Math.random() * 1.2;
      if (night > 0.55 && rain < 0.2 && Math.random() < green * 0.9) {
        const [x, z] = this.around(18), o = a.out(x, z, 40, 0.05 * quiet);
        if (o) { const f = 4100 + Math.random() * 500; for (let i = 0; i < 3; i++) a.tone(o, t + i * 0.055, 'sine', f, f, 0.03, 0.6, 0.002); }
      }
    }
    // a dog somewhere in the neighbourhood
    this.dogT -= dt;
    if (this.dogT <= 0) {
      this.dogT = 18 + Math.random() * 30;
      if ((d === 'R' || d === 'N' || d === 'O') && rain < 0.5) {
        const [x, z] = this.around(60), o = a.out(x, z, 110, 0.16 * quiet);
        if (o) for (let i = 0; i < 1 + Math.floor(Math.random() * 3); i++) { const st = t + i * 0.28; a.noiseHit(o, st, 0.12, 520, 2.2, 'bandpass', 0.8, 0.006); a.tone(o, st, 'sawtooth', 300, 190, 0.1, 0.25, 0.006); }
      }
    }
  }

  // ---------------------------------------------------------------- adaptive score
  updateScore(dt, t, playing, d, night, inCar) {
    const a = this.a, P = G.player;
    const stars = G.police ? G.police.stars : 0;
    // chase music when wanted (on foot, or in a vehicle with the radio off)
    const chaseWant = playing && stars >= 2 && !(inCar && a.radioOn);
    this.chase = chaseWant ? Math.min(1, this.chase + dt * 0.5) : Math.max(0, this.chase - dt * 0.25);
    const calm = playing && !inCar && !(P && P.aircraft) && G.settings.score !== false && !a.menuOn;
    let mood = d === 'B' || d === 'beach' || d === 'promenade' || d === 'sea' ? 'beach' : d === 'O' ? 'old' : d === 'P' || d === 'R' ? 'park' : 'city';
    if (night > 0.6) mood = 'night';
    if (mood !== this.mood) { this.mood = mood; }
    const vol = (calm ? 0.16 : 0) * (1 - this.chase) + this.chase * 0.3;
    this.score.gain.setTargetAtTime(vol * (a.musicVol ?? 0.7), t, this.chase > 0.05 ? 0.6 : 2.5);
    this.scoreLp.frequency.setTargetAtTime(this.chase > 0.5 ? 5200 : lerp(1400, 3200, MOODS[this.mood].bright), t, 1.5);
    if (vol < 0.01 && this.score.gain.value < 0.005) { this.sT = 0; return; }
    if (!this.sT || this.sT < t - 0.5) { this.sT = t + 0.08; }
    const chase = this.chase > 0.5;
    const bpm = chase ? 132 : MOODS[this.mood].bpm;
    const s16 = 60 / bpm / 4;
    while (this.sT < t + 0.2) { this.note(this.step, this.sT, s16, chase); this.sT += s16; this.step++; }
  }
  note(step, t, s16, chase) {
    const a = this.a, c = this.ctx, o = this.score;
    const s = step % 16, bar = Math.floor(step / 16);
    if (chase) {
      // tense pulse: driving bass in 16ths, low toms, stabs
      const roots = [45, 45, 41, 43];
      const r = roots[bar % 4];
      this.voice(t, 'sawtooth', r - 12 + (s % 4 === 3 ? 12 : 0), s16 * 0.9, 0.13, 600 + (s % 8) * 80);
      if (s % 4 === 0) { a.tone(o, t, 'sine', 120, 45, 0.25, 0.5); }
      if (s === 4 || s === 12) a.noiseHit(o, t, 0.12, 1800, 0.7, 'bandpass', 0.22);
      if (s % 2 === 1) a.noiseHit(o, t, 0.03, 8500, 1, 'highpass', 0.05);
      if (s === 0 || s === 10) for (const iv of [0, 3, 7]) this.voice(t, 'square', r + 12 + iv, s16 * 3, 0.03, 1800);
      return;
    }
    const M = MOODS[this.mood], ch = M.chords[bar % 4];
    // slow pad on each bar, soft bass, sparse bell-like melody
    if (s === 0) for (const n of ch) this.voice(t, 'triangle', n, s16 * 16, 0.035, 900 + M.bright * 900, 6, 0.9);
    if (s === 0 || s === 10) this.voice(t, 'sine', ch[0] - 12, s16 * 6, 0.09, 400);
    const r = Math.sin((step + 3) * 12.9898) * 43758.5453, rr = r - Math.floor(r);
    if ((s === 4 || s === 7 || s === 12 || s === 14) && rr < 0.45) this.voice(t, 'sine', ch[Math.floor(rr * 8) % 4] + 12, s16 * 3, 0.045, 3000, 0, 0.01);
    void c;
  }
  voice(t, type, midi, dur, vol, cutoff, detune = 0, attack = 0.02) {
    const c = this.ctx;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.5)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g); g.connect(this.score);
    for (const dtn of detune ? [-detune, detune] : [0]) {
      const osc = c.createOscillator(); osc.type = type; osc.frequency.value = NOTE(midi); osc.detune.value = dtn;
      osc.connect(f); osc.start(t); osc.stop(t + dur + 0.05);
    }
  }
}
