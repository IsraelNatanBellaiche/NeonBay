// NEON BAY 3.0 — a realistic person's body: skinned MakeHuman meshes in three levels of detail, motion-captured
// clips retargeted from the canonical rig, an animation state machine with blended locomotion and an upper-body
// layer, facial blend shapes (blinks, expressions, visemes), gaze and head tracking, attachment points for props.
//
// Animation pipeline per frame (only when the body is due for an update — far bodies update less often):
//   character state -> state machine -> clip sampler (blended pose in the canonical rig) + overlay clip (upper body,
//   masked)
//   -> procedural layers in canonical space (look-at, aim pitch, eyes) -> retarget to this template's bones
//   (q = L * q_ref * R, constant per bone) -> bone matrices in character space -> skeleton marked dirty.
// The skeleton is outside the scene graph (detached bind), so a held pose travels with the body for free.
import * as THREE from 'three';
import { H3, instanceMaterial, makeProxy, TINTS } from './assets.js';
import { glasses, hat, headphones, chain, backpack, sideBag, Cape } from './gear.js';

const LODSET = [['hi_head', 'hi_skin', 'hi_cloth', 'hi_hair'], ['md_skin', 'md_cloth', 'md_hair'], ['lo']];
const KIND = { hi_head: 'S', hi_skin: 'S', hi_cloth: 'C', hi_hair: 'H', md_skin: 'S', md_cloth: 'C', md_hair: 'H', lo: 'L' };
const UPPER = { Spine1: 0.35, Spine2: 0.8, Neck: 1, Head: 1, Jaw: 1, LeftEye: 1, RightEye: 1 };
const isUpper = (n) => n in UPPER || /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.test(n);
const upperW = (n) => (n in UPPER ? UPPER[n] : isUpper(n) ? 1 : 0);
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rnd = (a, b) => a + Math.random() * (b - a);

// activities -> clip variants (a person keeps their own variant)
const ACT = {
  talk: ['talk_gestures', 'talk'], phone: ['phone_call', 'texting'], drink: ['carry_idle'], watch: ['look_around', 'take_picture', 'point', 'look_around'],
  wait: ['look_around', 'idle'], look: ['look_around'], spray: ['rifle_aim'], pump: ['use_press'], kneel: ['crouch'], sweep: ['sweep'],
  dance: ['dance_groove', 'dance_bounce'], cheer: ['cheer', 'clap'], photo: ['take_picture'], workout: ['squat', 'push_up', 'high_knees'],
  ball: ['ball_bounce'], lean: ['lean_wall'], wave: ['wave'], laugh: ['laugh'], cry: ['cry'], clap: ['clap'], film: ['take_picture'],
};
// upper-body versions used while walking or sitting
const OVER = { phone: 'texting', talk: 'talk_gestures', drink: 'carry_idle', umbrella: 'phone_call', film: 'take_picture', photo: 'take_picture' };
// facial expressions as blend-shape weights
const FACE = {
  neutral: {},
  happy: { mouthSmile: 0.75, eyeSquintLeft: 0.3, eyeSquintRight: 0.3 },
  fear: { browInnerUp: 0.85, eyeWideLeft: 0.75, eyeWideRight: 0.75, mouthStretch: 0.55, jawOpen: 0.12 },
  anger: { browDownLeft: 0.85, browDownRight: 0.85, noseSneerLeft: 0.45, noseSneerRight: 0.45, mouthFrown: 0.35, eyeSquintLeft: 0.35, eyeSquintRight: 0.35 },
  surprise: { browOuterUpLeft: 0.8, browOuterUpRight: 0.8, browInnerUp: 0.55, eyeWideLeft: 0.85, eyeWideRight: 0.85, jawOpen: 0.35 },
  sad: { browInnerUp: 0.75, mouthFrown: 0.65, eyeSquintLeft: 0.1, eyeSquintRight: 0.1 },
  embarrassed: { mouthSmile: 0.3, browInnerUp: 0.35, eyeSquintLeft: 0.25, eyeSquintRight: 0.25 },
};
const VIS = ['viseme_aa', 'viseme_O', 'viseme_E', 'viseme_PP', 'viseme_FF'];
const HQ_DEF = { hi: 11, md: 36, half: 34, shadow: 40 };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0), _right = new THREE.Vector3(1, 0, 0);

// bones and proxy nodes are driven by quaternions only: skip three's quaternion -> euler sync on every write
// (65 bones x every person x every frame, a matrix build and decomposition each)
const NOOP = () => {};
export function quatOnly(o) { o.quaternion._onChange(NOOP); return o; }
// the skeleton is evaluated on demand: only when something marked it dirty since the last render
function lazySkeleton(sk) {
  const flat = sk.update;
  sk.dirty = true;
  sk.update = function () { if (!this.dirty) return; this.dirty = false; flat.call(this); };
  return sk;
}
// rest-pose world matrices of a template's bones (character space), computed once per template
function restWorld(t) {
  if (t._restW) return t._restW;
  const rig = t.rig, W = [];
  for (let i = 0; i < rig.names.length; i++) {
    const m = new THREE.Matrix4().compose(rig.restP[i], rig.restQ[i], rig.restS[i]);
    W.push(rig.parent[i] < 0 ? m : new THREE.Matrix4().multiplyMatrices(W[rig.parent[i]], m));
  }
  return (t._restW = W);
}
// ---------------------------------------------------------------- clip sampler (replaces three's AnimationMixer)
// gltfpack resampled every clip at a fixed rate, so finding a frame is a multiplication; poses are blended in place
// into preallocated arrays (nothing is allocated per frame: the mixer was the biggest source of garbage in crowds).
function clipData(clip) {
  if (clip._s) return clip._s;
  const ref = H3.ref, tracks = [];
  let pos = null;
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.'), bone = ref.index[t.name.slice(0, dot)], prop = t.name.slice(dot + 1);
    if (bone === undefined) continue;
    const T = t.times, n = T.length, t0 = T[0], dt = n > 1 ? (T[n - 1] - T[0]) / (n - 1) : 1;
    let uni = true; for (let i = 1; i < n && uni; i++) if (Math.abs(T[i] - (t0 + i * dt)) > 1e-3) uni = false;
    const tr = { bone, n, t0, dt, inv: 1 / dt, uni, times: T, v: t.values };
    if (prop === 'quaternion') tracks.push(tr); else if (prop === 'position' && t.name.startsWith('Hips.')) pos = tr;
  }
  return (clip._s = { tracks, pos, dur: clip.duration, name: clip.name });
}
// frame index and blend factor for time t (clamped to the track), returned in FR: [index, fraction]
// (a typed array: a module-level `let` holding a fraction is boxed afresh on every write)
const FR = new Float64Array(2);
function frameAt(tr, t) {
  if (tr.n < 2) { FR[0] = 0; FR[1] = 0; return; }
  let k;
  if (tr.uni) k = (t - tr.t0) * tr.inv;
  else { const T = tr.times; let lo = 0, hi = tr.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } k = lo + (t - T[lo]) / ((T[hi] - T[lo]) || 1); }
  if (k <= 0) { FR[0] = 0; FR[1] = 0; return; }
  if (k >= tr.n - 1) { FR[0] = tr.n - 2; FR[1] = 1; return; }
  const i = k | 0; FR[0] = i; FR[1] = k - i;
}
// accumulate clip `d` at time t with weight w into the pose arrays Q (quats) / H (hips position) / W (weight per bone)
function sampleInto(d, t, w, Q, H, W, mask) {
  for (let j = 0; j < d.tracks.length; j++) {
    const tr = d.tracks[j], b = tr.bone;
    if (mask && !mask[b]) continue;
    frameAt(tr, t);
    const v = tr.v, a = FR[0] * 4, c = tr.n > 1 ? a + 4 : a, f = FR[1];
    let x0 = v[a], y0 = v[a + 1], z0 = v[a + 2], w0 = v[a + 3], x1 = v[c], y1 = v[c + 1], z1 = v[c + 2], w1 = v[c + 3];
    if (x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1 < 0) { x1 = -x1; y1 = -y1; z1 = -z1; w1 = -w1; }
    // nlerp between neighbouring frames (30 per second: indistinguishable from slerp)
    let x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f, z = z0 + (z1 - z0) * f, q = w0 + (w1 - w0) * f;
    const o = b * 4;
    if (W[b] > 0 && Q[o] * x + Q[o + 1] * y + Q[o + 2] * z + Q[o + 3] * q < 0) { x = -x; y = -y; z = -z; q = -q; }
    Q[o] += x * w; Q[o + 1] += y * w; Q[o + 2] += z * w; Q[o + 3] += q * w; W[b] += w;
  }
  if (d.pos && H) {
    const tr = d.pos; frameAt(tr, t);
    const v = tr.v, a = FR[0] * 3, c = tr.n > 1 ? a + 3 : a, f = FR[1];
    H[0] += (v[a] + (v[c] - v[a]) * f) * w; H[1] += (v[a + 1] + (v[c + 1] - v[a + 1]) * f) * w; H[2] += (v[a + 2] + (v[c + 2] - v[a + 2]) * f) * w; H[3] += w;
  }
}

// body builds for the hero: girth per bone (radial x / z in the bone's frame; y runs along the bone)
const BUILDS = {
  slim: { Hips: [0.95, 0.95], Spine: [0.92, 0.9], Spine1: [0.9, 0.88], Spine2: [0.94, 0.93], Arm: [0.88, 0.88], ForeArm: [0.92, 0.92], UpLeg: [0.9, 0.9], Leg: [0.94, 0.94] },
  athletic: { Spine2: [1.05, 1.04], Arm: [1.07, 1.07], ForeArm: [1.04, 1.04], UpLeg: [1.03, 1.03] },
  heavy: { Hips: [1.12, 1.14], Spine: [1.17, 1.24], Spine1: [1.2, 1.3], Spine2: [1.1, 1.16], Arm: [1.12, 1.12], ForeArm: [1.06, 1.06], UpLeg: [1.13, 1.13], Leg: [1.05, 1.05] },
};
const _c1 = new THREE.Color(), _hsl = { h: 0, s: 0, l: 0 }, _hsl2 = { h: 0, s: 0, l: 0 };
function hslOf(hexOrRgb, out) {
  if (Array.isArray(hexOrRgb)) _c1.setRGB(hexOrRgb[0], hexOrRgb[1], hexOrRgb[2], THREE.SRGBColorSpace); else _c1.set(hexOrRgb);
  return _c1.getHSL(out); // linear working space, like the shader
}

export class Body3 {
  constructor(ch, tplId, opts = {}) {
    const t = H3.tpl.get(tplId) || H3.tpl.get(H3.meta.templates[0].id);
    this.ch = ch; this.tpl = t; this.id = t.id;
    this.root = new THREE.Group(); this.root.name = 'human3:' + t.id;
    this.root.rotation.order = 'YXZ';
    // --- skeleton in character space, outside the scene graph
    const rig = t.rig;
    this.arm = new THREE.Object3D();
    this.bones = rig.names.map((n, i) => { const b = new THREE.Bone(); b.name = n; b.position.copy(rig.restP[i]); b.quaternion.copy(rig.restQ[i]); b.scale.copy(rig.restS[i]); b.matrixWorldAutoUpdate = true; quatOnly(b); return b; });
    this.isFinger = t.isFinger || (t.isFinger = rig.names.map((n) => /Hand(Thumb|Index|Middle|Ring|Pinky)/.test(n))); // skipped far away
    rig.parent.forEach((p, i) => (p < 0 ? this.arm : this.bones[p]).add(this.bones[i]));
    this.arm.updateMatrixWorld(true);
    this.byName = {}; rig.names.forEach((n, i) => { this.byName[n] = this.bones[i]; });
    const first = t.lods.hi_head || t.lods.md_skin || t.lods.lo;
    this.skeleton = new THREE.Skeleton(t.boneOrder.map((i) => this.bones[i]), first.boneInverses);
    lazySkeleton(this.skeleton);
    this.skels = [this.skeleton]; // + the skeletons of swapped-in parts (the hero's hair / head variants)
    this.gear = []; this.swaps = {}; this.cape = null;
    // --- per-person materials (own tints), meshes created per level on demand
    this.mat = {}; this.lodMeshes = []; this.lod = -1; this.morph = null;
    // --- animation: proxy rigs in canonical space
    this.px = makeProxy();
    const nb = H3.ref.names.length;
    this.pQ = new Float32Array(nb * 4); this.pW = new Float32Array(nb); this.pH = new Float32Array(4); // blended pose
    this.oQ = null; this.oW = null; this.over = null; this.overW = 0; this.overClip = null;            // upper-body layer
    this.slots = new Map(); // clip -> slot { d, t, ts, once, playing, w, ew, target, rate, dur }
    this.slotList = [];     // the same slots in an array: the per-frame loops walk this (no iterator objects)
    this.one = null; // running one-shot { name, t, dur, after }
    this.state = ''; this.stateT = 0; this.variant = Math.floor(Math.random() * 1000);
    this.rateSkip = 0; this.accDt = 0;
    this.hipsI = rig.index.Hips;
    this.refHips = H3.ref.index.Hips;
    // --- face
    this.blinkT = rnd(1, 4); this.blink = 0; this.face = {}; this.faceT = {}; this.visT = 0; this.vis = 0; this.saccT = 0; this.gx = 0; this.gy = 0;
    this.headYaw = 0; this.headPitch = 0;
    // --- attachments (weapon in the right hand, props in either hand, hats on the head)
    this.anchors = [];
    this.hand = this.anchor('WeaponR', 'RightHand', [0, 0, 0], [0, 0, 0]);
    this.handL = this.anchor('BagL', 'LeftHand', [0, 0, 0], [0, 0, 0]);
    this.handRp = this.anchor('RightHand', 'RightHand', [0, 0.08, 0.02], [0, 0, 0]);
    this.headA = this.anchor('Head', 'Head', [0, 0, 0], [0, 0, 0]);
    // --- personality of the body
    this.scale = opts.scale || 1;
    this.root.scale.setScalar(this.scale);
    this.seatOff = 0;
    this.tint(opts.tint);
    this.setLOD(opts.lod ?? 1);
  }

  anchor(bone, fallback, pos, rot) {
    const b = this.byName[bone] || this.byName[fallback];
    const o = new THREE.Object3D(); o.matrixAutoUpdate = false;
    o.userData.bone = b; o.userData.off = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1));
    this.root.add(o); this.anchors.push(o);
    return o;
  }

  // recolour clothes and hair (HSL shift per tint group); uniforms in fixed outfits stay as designed
  tint(t) {
    const fixed = this.tpl.tags.some((x) => ['police', 'medic', 'fireman', 'waiter', 'chef', 'security', 'lifeguard', 'pilot', 'worker'].includes(x));
    const T = Array.from({ length: TINTS }, () => new THREE.Vector3(0, 1, 1));
    if (t !== false) {
      if (!fixed) {
        T[1].set(rnd(-0.5, 0.5), rnd(0.55, 1.25), rnd(0.72, 1.22));
        T[2].set(Math.random() < 0.5 ? 0 : rnd(-0.12, 0.12), rnd(0.6, 1.1), rnd(0.7, 1.15));
        T[3].set(0, rnd(0.7, 1.1), rnd(0.8, 1.1));
      }
      const hairL = this.tpl.tags.includes('senior') ? 1 : rnd(0.75, 1.15);
      T[4].set(rnd(-0.02, 0.02), rnd(0.8, 1.1), hairL); T[6].copy(T[4]); T[8].copy(T[4]);
      T[0].set(rnd(-0.01, 0.01), rnd(0.95, 1.05), rnd(0.96, 1.04));
      if (t && typeof t === 'object') for (const k in t) T[+k].set(...t[k]);
    }
    this.tints = T;
    for (const k in this.mat) this.mat[k].userData.uTint.value.forEach((v, i) => v.copy(T[i]));
  }
  material(kind) {
    if (!this.mat[kind]) { const m = instanceMaterial(kind); m.userData.uTint.value.forEach((v, i) => v.copy(this.tints[i])); this.mat[kind] = m; }
    return this.mat[kind];
  }

  setLOD(level) {
    if (level === this.lod) return;
    for (const m of this.lodMeshes[this.lod] || []) m.visible = false;
    this.lod = level;
    if (!this.lodMeshes[level]) {
      const list = [];
      for (const name of LODSET[level]) {
        const L = this.tpl.lods[name];
        if (!L) continue;
        const m = new THREE.SkinnedMesh(L.geometry, this.material(KIND[name]));
        // positions are quantized; the inverse bind matrices carry the dequantization (gltfpack), so the mesh sits at the
        // character origin with an identity bind and the bones (character space) do the rest
        m.matrixAutoUpdate = false; m.matrix.identity();
        m.bindMode = THREE.DetachedBindMode;
        m.bind(this.skeleton, new THREE.Matrix4());
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0), 1.35); // any pose: sitting, lying, reaching
        m.frustumCulled = true;
        m.castShadow = name !== 'hi_hair' && name !== 'md_hair';
        m.receiveShadow = true;
        m.name = name;
        if (name === 'hi_head') this.morph = { mesh: m, dict: L.morphDict };
        this.root.add(m); list.push(m);
      }
      this.lodMeshes[level] = list;
    }
    for (const m of this.lodMeshes[level]) m.visible = !m.userData.off;
  }
  setShadow(on) { for (const m of this.lodMeshes[this.lod] || []) if (m.name !== 'hi_hair' && m.name !== 'md_hair') m.castShadow = on; }

  // ---------------------------------------------------------------- clip blending
  slot(name) {
    let s = this.slots.get(name);
    if (!s) {
      const clip = H3.clips.get(name); if (!clip) return null;
      const d = clipData(clip);
      s = { d, t: 0, ts: 1, once: false, playing: false, w: 0, ew: 0, target: 0, rate: 8, dur: d.dur }; this.slots.set(name, s); this.slotList.push(s);
    }
    return s;
  }
  want(name, w = 1, opts = {}) {
    const s = this.slot(name); if (!s) return null;
    s.target = Math.max(s.target, w); if (opts.rate) s.rate = opts.rate;
    if (opts.ts !== undefined) s.ts = opts.ts;
    if (!s.playing) {
      s.once = !!opts.once; s.playing = true;
      s.t = opts.at !== undefined ? opts.at * s.dur : opts.once ? 0 : Math.random() * s.dur;
    }
    return s;
  }
  oneShot(name, opts = {}) {
    const s = this.slot(name); if (!s) return;
    s.once = true; s.playing = true; s.ts = opts.ts || 1; s.t = opts.at ? opts.at * s.dur : 0;
    s.target = 1; s.rate = opts.rate || 10; // (without a target this frame the blender would stop it straight away)
    this.one = { name, end: s.dur, hold: !!opts.hold, rate: opts.rate || 10 };
  }
  blendWeights(dt) {
    let total = 0;
    const L = this.slotList;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      s.w = damp(s.w, s.target, s.rate, dt);
      if (s.target === 0 && s.w < 0.01) { s.w = 0; s.playing = false; }
      total += s.w;
    }
    // normalise so the pose never sags toward the rest pose while fading
    const k = total > 1e-4 ? 1 / total : 0;
    for (let i = 0; i < L.length; i++) { const s = L[i]; s.ew = s.w * k; s.target = 0; }
  }
  overlay(name, w, dt) {
    if (name && !this.oQ) { const nb = H3.ref.names.length; this.oQ = new Float32Array(nb * 4); this.oW = new Float32Array(nb); }
    if (name && name !== this.overClip) {
      const clip = H3.clips.get(name);
      if (clip) { const d = clipData(clip); this.over = { d, t: Math.random() * d.dur }; this.overClip = name; }
    }
    this.overW = damp(this.overW, name ? w : 0, 6, dt);
    if (!name && this.overW < 0.01 && this.over) { this.over = null; this.overClip = null; this.overW = 0; }
  }

  // advance every playing clip (looping or held at its end)
  advance(dt) {
    const L = this.slotList;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      if (!s.playing) continue;
      s.t += dt * s.ts;
      if (s.once) { if (s.t > s.dur) s.t = s.dur; else if (s.t < 0) s.t = 0; }
      else if (s.dur > 0) { s.t %= s.dur; if (s.t < 0) s.t += s.dur; }
    }
  }
  // blend the playing clips (normalised weights) into the proxy rig; bones no clip moves keep the rest pose
  pose() {
    const Q = this.pQ, W = this.pW, H = this.pH;
    Q.fill(0); W.fill(0); H.fill(0);
    const L = this.slotList;
    for (let i = 0; i < L.length; i++) { const s = L[i]; if (s.playing && s.ew > 1e-4) sampleInto(s.d, s.t, s.ew, Q, H, W, null); }
    const P = this.px.nodes, ref = H3.ref;
    for (let i = 0; i < P.length; i++) {
      const o = i * 4;
      if (W[i] > 0) {
        // (sqrt of the sum, not Math.hypot: hypot with four arguments allocates on every call)
        const x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3], l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
        P[i].quaternion.set(x / l, y / l, z / l, w / l);
      } else P[i].quaternion.copy(ref.restQ[i]);
    }
    if (H[3] > 0) P[this.refHips].position.set(H[0] / H[3], H[1] / H[3], H[2] / H[3]);
    else P[this.refHips].position.copy(ref.restP[this.refHips]);
  }
  // the upper-body clip on its own (masked to the bones it is blended into)
  overPose(dt) {
    const o = this.over, d = o.d;
    o.t = d.dur > 0 ? (o.t + dt) % d.dur : 0;
    const Q = this.oQ, W = this.oW, ref = H3.ref, U = ref.upW || (ref.upW = ref.names.map(upperW));
    Q.fill(0); W.fill(0);
    sampleInto(d, o.t, 1, Q, null, W, U);
    for (let i = 0; i < W.length; i++) if (W[i] > 0) { const k = i * 4, l = Math.sqrt(Q[k] * Q[k] + Q[k + 1] * Q[k + 1] + Q[k + 2] * Q[k + 2] + Q[k + 3] * Q[k + 3]) || 1; Q[k] /= l; Q[k + 1] /= l; Q[k + 2] /= l; Q[k + 3] /= l; }
  }

  // ---------------------------------------------------------------- state machine
  decide(dt) {
    const c = this.ch, sp = Math.hypot(c.vel.x, c.vel.z);
    const v = c.vehicle, armed = c.weaponId && c.weaponId !== 'fists';
    const rifle = armed && c.twoHand;
    let over = null, overW = 1;
    this.seatOff = 0;
    // punching (fists): every new punch (counter) starts the clip at once, cutting a landing or a hit reaction short
    if ((c.punchN || 0) !== (this.punchSeen || 0)) {
      this.punchSeen = c.punchN || 0;
      if (c.alive && !c.fall && !v) { this.oneShot(Math.random() < 0.7 ? 'punch' : 'punch_combo', { ts: 1.5, rate: 16 }); return { over: null }; }
    }
    // one-shot clips (hits, punches, landing, standing up...) play to the end unless something stronger happens
    if (this.one) {
      const s = this.slots.get(this.one.name);
      const done = !s || !s.playing || s.t >= this.one.end - 0.02;
      if (done && !this.one.hold) this.one = null;
      else if (s) { s.target = 1; s.rate = this.one.rate; return { over: null }; }
    }
    if (!c.alive) {
      const n = this.deathClip || (this.deathClip = Math.random() < 0.5 ? 'death_forward' : 'death_backward');
      this.want(n, 1, { once: true, rate: 9 }); return { over: null };
    }
    this.deathClip = null;
    if (c.fall) {
      // knocked down: fall, lie, get up
      if (!this.wasDown) { this.wasDown = true; this.getUp = null; }
      if (c.lying > 0.95 || c.fall.air === false) this.want('knockdown', 1, { once: true, rate: 12 });
      else this.want('knockdown', 1, { once: true, rate: 12 });
      return { over: null };
    }
    if (this.wasDown) { this.wasDown = false; this.oneShot(Math.random() < 0.5 ? 'get_up_face_up' : 'get_up_face_down', { ts: 1.6, rate: 8 }); return { over: null }; }
    if (c.levitate) { this.want('jump_air', 1, { rate: 6 }); return { over: null }; } // carried down a tractor beam
    if (v && v.seq && v.seq.ch === c) { this.want('jump_air', 1, { rate: 6 }); return { over: null, beam: true }; } // ...and up into the saucer
    if (v) {
      const seat = v.tp && v.tp.seat;
      // aircraft first (they carry a .t too): helicopters and the saucer fly seated, jets hide the pilot
      const kind = v.kind === 'heli' ? 'heli' : v.kind === 'jet' || !v.t ? 'jet' : v.t.pedal ? 'bicycle' : v.t.bike ? 'moto' : v.t.boat ? 'boat' : 'car';
      const clip = kind === 'bicycle' ? 'ride_bicycle' : kind === 'moto' ? 'ride_motorcycle' : kind === 'boat' ? (seat ? 'ride_motorcycle' : 'drive_boat') : kind === 'heli' ? 'fly_helicopter' : kind === 'jet' ? 'fly_jet' : v.t && v.t.l > 5.2 ? 'drive_suv' : 'drive_car';
      if (c.enterAnim && c.enterAnim.t < 0.55 && !seat) { this.want('board_car', 1, { at: 0.35, ts: 1.8, rate: 14 }); return { over: null, enter: true }; }
      this.want(clip, 1, { rate: 10, ts: kind === 'bicycle' ? clamp(Math.abs(v.speed) / 5, 0.3, 2.2) : 1 });
      return { over: null, ride: seat };
    }
    if (c.chute) { this.want('parachute_glide', 1, { rate: 6 }); return { over: null }; }
    if (c.isPlayer && (c.flyPose > 0.02)) { this.want('skydive', 1, { rate: 5 }); return { over: null, fly: true }; }
    if (c.inWater) {
      if (sp > 0.6) this.want('swim_freestyle', 1, { rate: 5, ts: clamp(sp / 1.6, 0.6, 1.8) }); else this.want('tread_water', 1, { rate: 5 });
      return { over: null, swim: true };
    }
    if (!c.grounded) {
      this.airT = (this.airT || 0) + dt;
      if (c.vel.y < -9 && this.airT > 1.2) this.want('skydive', 1, { rate: 3 });
      else if (c.vel.y < -4 && this.airT > 0.5) this.want('fall', 1, { rate: 4 });
      else this.want('jump_air', 1, { rate: 10 });
      return { over: null };
    }
    if (this.airT > 0.35) { const hard = this.airT > 0.9; this.airT = 0; if (sp < 3) { this.oneShot(hard ? 'jump_land' : 'jump_land', { ts: hard ? 1 : 1.5, rate: 14 }); return { over: null }; } }
    this.airT = 0;
    // sitting / lying / kneeling activities
    const act = c.act;
    if (act === 'sit' && sp < 0.4) {
      if (this.state !== 'sit') { this.state = 'sit'; this.oneShot('sit_down', { at: 0.45, ts: 1.5, rate: 10 }); }
      this.want('sit_idle', 1, { rate: 6 });
      const av = c.actVar || 0;
      over = av === 1 ? 'texting' : av === 2 ? 'talk_gestures' : av === 3 || av === 4 ? 'carry_idle' : null;
      this.seatOff = 1;
      return { over, overW: 0.9, sit: true };
    }
    if (this.state === 'sit') { this.state = ''; if (sp < 0.5) { this.oneShot('stand_up', { at: 0.15, ts: 1.6, rate: 10 }); return { over: null }; } }
    if (act === 'sunbathe' && sp < 0.4) { this.want(c.actVar === 1 ? 'sleep' : 'sleep', 1, { rate: 4 }); return { over: null, lie: true }; }
    if (act === 'kneel' && sp < 0.6) { this.want('crouch', 1, { rate: 6 }); return { over: null }; }
    // standing activities
    if (act && ACT[act] && sp < 0.5 && !armed) {
      const list = ACT[act]; this.want(list[this.variant % list.length], 1, { rate: 4 });
      return { over: c.umbrella && act !== 'phone' ? 'phone_call' : null, overW: 0.85 };
    }
    // armed: idle / aim / walk / run with the weapon
    if (armed && c.aim > 0.05 && sp < 0.6) { this.want(rifle ? 'rifle_aim' : 'pistol_aim', 1, { rate: 12 }); return { over: null, aim: true }; }
    if (armed && (c.isCop || c.isGang || c.isPlayer || c.aim > 0.05)) {
      const pre = rifle ? 'rifle' : 'pistol';
      this.loco(sp, `${pre}_idle`, `${pre}_walk`, `${pre}_run`);
      return { over: null, aim: c.aim > 0.05 };
    }

    // walking around
    const tags = this.tpl.tags;
    const walk = tags.includes('senior') ? 'walk_slouch' : this.tpl.female && this.variant % 4 === 0 ? 'model_walk' : 'walk';
    const idle = c.ai && c.ai.state === 'fight' ? 'fight_idle' : 'idle';
    this.loco(sp, idle, walk, 'run');
    if (act === 'phone') over = 'texting';
    else if (act === 'talk' && sp < 1.2) over = 'talk_gestures';
    else if (c.umbrella) over = 'phone_call';
    else if (act === 'drink') over = 'carry_idle';
    return { over, overW: 0.9 };
  }
  // idle / walk / run blend driven by ground speed; playback rate follows the stride so feet don't slide
  loco(sp, idle, walk, run) {
    const hs = this.tpl.hipsScale * this.scale;
    const wN = 1.32 * hs, rN = 3.6 * hs;
    const kw = clamp(sp / 0.5, 0, 1), kr = clamp((sp - 2.2) / 1.6, 0, 1);
    if (kw < 1) this.want(idle, 1 - kw, { rate: 7 });
    if (kw > 0 && kr < 1) this.want(walk, kw * (1 - kr), { rate: 7, ts: clamp(sp / wN, 0.55, 1.7) });
    if (kr > 0) this.want(run, kr, { rate: 7, ts: clamp(sp / rN, 0.75, 2.1) });
  }

  // ---------------------------------------------------------------- per frame
  update(dt, camDist, HQ = HQ_DEF) {
    const c = this.ch, root = this.root;
    // level of detail (hysteresis) and shadows
    const isP = c.isPlayer;
    const want = isP ? 0 : camDist < (this.lod === 0 ? HQ.hi + 2 : HQ.hi) ? 0 : camDist < (this.lod === 1 ? HQ.md + 3 : HQ.md) ? 1 : 2;
    if (want !== this.lod) this.setLOD(want);
    const sh = isP || camDist < HQ.shadow;
    if (sh !== this.sh) { this.sh = sh; this.setShadow(sh); }
    // animation level of detail: far people are re-posed every 2nd / 3rd frame (position still updates every frame)
    const rate = isP ? 1 : camDist > 70 ? 3 : camDist > HQ.half ? 2 : 1;
    this.accDt += dt;
    if (!this.place() && this.lastState) return false; // hidden (in a car): no need to animate
    if (rate > 1 && (++this.rateSkip % rate)) return false;
    const adt = Math.min(this.accDt, 0.2); this.accDt = 0;
    const st = this.decide(adt);
    this.blendWeights(adt);
    this.advance(adt);
    this.pose();
    this.overlay(st.over, st.overW ?? 1, adt);
    if (this.over && this.overW > 0.001) this.overPose(adt);
    this.compose(adt, st);
    if (this.lod === 0) this.faceUpdate(adt, st);
    this.retarget(st);
    this.arm.updateMatrixWorld(true);
    for (const a of this.anchors) a.matrix.multiplyMatrices(a.userData.bone.matrixWorld, a.userData.off);
    for (const k of this.skels) k.dirty = true;
    if (this.cape) {
      const sp = c.isPlayer && c.flyPose > 0.02 ? 22 * c.flyPose + Math.hypot(c.vel.x, c.vel.z) * 0.3 : Math.hypot(c.vel.x, c.vel.z);
      this.cape.update(adt, sp, -c.vel.y);
    }
    this.lastState = st;
    return true;
  }

  // body placement: the character's position and heading; riders sit on the saddle, sitters on the seat
  place() {
    const c = this.ch, root = this.root;
    const v = c.vehicle;
    if (v) {
      const seat = v.tp && v.tp.seat;
      if (v.seq && v.seq.ch === c && v.mesh) {
        // floating up the saucer's beam: from where he stood to the seat, turning to face forward
        const q = v.seq, k = clamp(q.t / q.dur, 0, 1), e = k * k * (3 - 2 * k);
        v.mesh.updateMatrixWorld(); _v.set(0, seat.y - 0.92, seat.z).applyMatrix4(v.mesh.matrixWorld);
        root.position.lerpVectors(q.from, _v, e);
        let dy = v.yaw - q.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        root.rotation.set(0, q.yaw0 + dy * e, 0);
        root.visible = true; return true;
      }
      if (seat && v.mesh) {
        _v.set(0, seat.y - 0.92, seat.z).applyMatrix4(v.mesh.matrix);
        root.position.copy(_v); root.quaternion.copy(v.mesh.quaternion);
        root.visible = c.visible !== false; return true;
      }
      if (c.enterAnim && c.enterAnim.t < 0.55 && v.doorPos) {
        const a = c.enterAnim; const d = v.doorPos(a.side || 1); const k = clamp(a.t / 0.55, 0, 1);
        root.position.set(d.x + (v.pos.x - d.x) * k * 0.4, v.pos.y, d.z + (v.pos.z - d.z) * k * 0.4);
        root.rotation.set(0, v.yaw + Math.PI / 2 * (1 - k) * (a.side || 1), 0);
        root.visible = true; return true;
      }
      root.visible = false; return false; // inside a closed car or an aircraft
    }
    root.visible = c.visible !== false;
    root.position.copy(c.pos);
    if (this.seatOff) root.position.y += this.sitLift || 0;
    // swimming: the physics keeps the feet ~1 m under the surface; lift the body so the back and head break the water
    if (c.inWater && !c.dive && !c.vehicle) this.swimLift = damp(this.swimLift || 0, clamp(0.95 - (this.hipsY ?? 0.95), -0.4, 1.2), 6, 1 / 30);
    else this.swimLift = 0;
    root.position.y += this.swimLift;
    root.rotation.set(0, c.yaw, 0);
    return root.visible;
  }

  // blend the upper-body overlay into the base pose, then the procedural layers (all in canonical space)
  compose(dt, st) {
    const P = this.px.nodes, ref = H3.ref;
    if (this.over && this.overW > 0.001) {
      const O = this.oQ, OW = this.oW, w = this.overW, U = ref.upW || (ref.upW = ref.names.map(upperW));
      for (let i = 0; i < P.length; i++) {
        const k = U[i] * w;
        if (k > 0 && OW[i] > 0) { const o = i * 4; _q.set(O[o], O[o + 1], O[o + 2], O[o + 3]); P[i].quaternion.slerp(_q, k); }
      }
    }
    const c = this.ch;
    // look at what the person is interested in (sirens, the player, an accident...)
    let yaw = 0, pitch = 0;
    const t = c.lookTarget;
    if (t && c.alive && !c.fall && !st.ride && !st.swim) {
      const dx = t.x - c.pos.x, dz = t.z - c.pos.z;
      let a = Math.atan2(dx, dz) - c.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
      yaw = clamp(a, -1.25, 1.25);
      pitch = clamp(-Math.atan2(((t.y || 0) + 1.6) - (c.pos.y + 1.6), Math.hypot(dx, dz) || 1), -0.35, 0.35);
    }
    if (st.aim && c.aimPitch !== undefined) pitch = clamp(c.aimPitch, -0.9, 0.9);
    this.headYaw = damp(this.headYaw, yaw, 5, dt); this.headPitch = damp(this.headPitch, pitch, 4, dt);
    const hy = clamp(this.headYaw, -1.0, 1.0);
    if (Math.abs(hy) > 1e-3 || Math.abs(this.headPitch) > 1e-3) {
      if (st.aim) { this.turn('Spine2', hy * 0.3, this.headPitch * 0.7); this.turn('Neck', hy * 0.3, this.headPitch * 0.15); }
      else { this.turn('Neck', hy * 0.42, this.headPitch * 0.35); this.turn('Head', hy * 0.5, this.headPitch * 0.55); }
    }
    // eyes: the rest of the turn plus small saccades
    this.saccT -= dt;
    if (this.saccT <= 0) { this.saccT = rnd(0.35, 2.2); this.gx = rnd(-0.12, 0.12); this.gy = rnd(-0.06, 0.06); }
    const ey = clamp((this.headYaw - hy) * 0.8 + this.gx, -0.45, 0.45), ex = this.gy + (c.mood === 'embarrassed' ? 0.25 : 0);
    if (this.lod < 2) { this.turn('LeftEye', ey, ex); this.turn('RightEye', ey, ex); }
  }
  // rotate a canonical bone about the character's up / right axes (approximation: parent at rest orientation)
  turn(name, yaw, pitch) {
    const ref = H3.ref, i = ref.index[name]; if (i === undefined) return;
    const p = ref.parent[i], Gp = p >= 0 ? ref.G[p] : null;
    _q.setFromAxisAngle(_up, yaw); _q2.setFromAxisAngle(_right, pitch); _q.multiply(_q2);
    const n = this.px.nodes[i];
    if (Gp) { _q2.copy(Gp).invert().multiply(_q).multiply(Gp); n.quaternion.premultiply(_q2); }
    else n.quaternion.premultiply(_q);
  }

  retarget(st) {
    const t = this.tpl, P = this.px.nodes, B = this.bones, map = t.map, far = this.lod === 2, fin = this.isFinger;
    for (let i = 0; i < B.length; i++) {
      const r = map[i]; if (r < 0 || (far && fin[i])) continue; // far away the fingers keep their last pose
      B[i].quaternion.multiplyQuaternions(t.L[i], P[r].quaternion).multiply(t.R[i]);
    }
    const hb = B[this.hipsI], ph = P[this.refHips];
    hb.position.copy(ph.position).multiplyScalar(t.hipsScale);
    this.hipsY = hb.position.y * this.scale;
    if (st.sit) this.sitLift = 0.56 - hb.position.y * this.scale - 0.0; // seat surface ~0.46 above the base + hips ~0.1
    else this.sitLift = 0;
  }

  faceUpdate(dt, st) {
    const M = this.morph; if (!M || !M.dict) return;
    const c = this.ch, inf = M.mesh.morphTargetInfluences, d = M.dict;
    // expression
    const mood = !c.alive ? 'neutral' : st.sit && c.actVar === 2 ? 'happy' : c.mood || 'neutral';
    const E = FACE[mood] || FACE.neutral;
    for (const k in d) {
      if (k.startsWith('viseme') || k.startsWith('eyeBlink') || k === 'jawOpen') continue;
      const cur = this.face[k] || 0, tg = E[k] || 0;
      this.face[k] = damp(cur, tg, 5, dt); inf[d[k]] = this.face[k];
    }
    // blinking at irregular intervals (sometimes twice), eyes closed when dead or asleep
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 1; this.blinkT = Math.random() < 0.15 ? 0.22 : rnd(1.6, 6); }
    this.blink = Math.max(0, this.blink - dt * 7);
    let b = this.blink > 0 ? Math.sin(this.blink * Math.PI) : 0;
    if (!c.alive || st.lie) b = 1;
    if (d.eyeBlinkLeft !== undefined) { inf[d.eyeBlinkLeft] = Math.max(b, (E.eyeBlinkLeft || 0)); inf[d.eyeBlinkRight] = Math.max(b, (E.eyeBlinkRight || 0)); }
    // speech: syllable-like visemes and jaw while talking or on the phone
    const talking = (c.act === 'talk' || (c.talking || 0) > 0 || c.act === 'phone' || (st.sit && c.actVar === 2)) && c.alive;
    this.visT -= dt;
    if (talking && this.visT <= 0) { this.vis = Math.random() < 0.18 ? -1 : Math.floor(Math.random() * VIS.length); this.visT = rnd(0.07, 0.16) * (this.vis < 0 ? 3 : 1); }
    for (let i = 0; i < VIS.length; i++) {
      const k = VIS[i]; if (d[k] === undefined) continue;
      const tg = talking && this.vis === i ? 0.75 : 0;
      this.face[k] = damp(this.face[k] || 0, tg, 22, dt); inf[d[k]] = this.face[k];
    }
    const jaw = (talking && this.vis >= 0 ? 0.12 : 0) + (E.jawOpen || 0);
    this.face.jaw = damp(this.face.jaw || 0, jaw, 18, dt);
    if (d.jawOpen !== undefined) inf[d.jawOpen] = this.face.jaw;
  }

  // ---------------------------------------------------------------- the hero's appearance (phone > character)
  // look.app: { build, skin, hairStyle, hair, beardStyle, glasses, hat, acc, shoes }; look.cape: cape colour
  applyLook(look) {
    const app = look.app || {}, t = this.tpl, avg = t.meta.avg || {};
    // colours: no random tints for the hero; skin shifted relative to the template's own skin, hair / shoes recoloured
    const T = Array.from({ length: TINTS }, () => new THREE.Vector3(0, 1, 1));
    if (app.skin && avg[0]) {
      const a = hslOf(avg[0], _hsl), b = hslOf(app.skin, _hsl2);
      T[0].set(b.h - a.h, b.s / Math.max(0.02, a.s), b.l / Math.max(0.01, a.l));
    }
    if (app.hair && avg[4]) {
      const a = hslOf(avg[4], _hsl), b = hslOf(app.hair, _hsl2);
      T[4].set(2 + b.h, b.s, clamp(b.l / Math.max(0.0005, a.l), 0.05, 2000)); T[6].copy(T[4]); T[8].copy(T[4]);
      T[6].z = Math.min(T[6].z, 6); // lashes and brows stay darker than very light hair
    }
    const SH = { sneakers: '#eeeeee', dark: '#1a1a1a', dress: '#0d0d0d', boots: '#4a3424', sandals: '#8a6a45' }[app.shoes];
    if (SH && avg[3]) { const a = hslOf(avg[3], _hsl), b = hslOf(SH, _hsl2); T[3].set(2 + b.h, b.s, clamp(b.l / Math.max(0.004, a.l), 0.05, 40)); }
    this.tint(T.map((v) => [v.x, v.y, v.z]));
    // the head (beard) and the hair; outfits with headwear keep their own hair
    const HAIR = { short: 'short04', buzz: 'none', curly: 'short03', long: 'long01', ponytail: 'ponytail01', afro: 'afro01', mohawk: 'mohawk', bald: 'none', bowl: 'short02' };
    const BEARD = { none: 'none', full: 'full_beard', goatee: 'goatee', mustache: 'mustache' };
    const ownHat = !!look.hatOutfit;
    let head = BEARD[app.beardStyle] ? 'hb_' + BEARD[app.beardStyle] : null;
    if (!head && (app.hairStyle === 'buzz' || app.hairStyle === 'mohawk') && !ownHat) head = 'hb_buzz';
    let hair = !ownHat && HAIR[app.hairStyle] ? 'hh_' + HAIR[app.hairStyle] : null;
    if (!ownHat && app.hat && app.hat !== '' && !['bald', 'buzz'].includes(app.hairStyle)) hair = 'hh_short04'; // flat under a hat
    this.swapPart('hi_head', head && H3.tpl.has(head) ? head : null);
    this.swapPart('hi_hair', hair && H3.tpl.has(hair) ? hair : null);
    this.setBuild(app.build || '');
    // gear
    this.clearGear();
    const W = restWorld(t), P = (n) => new THREE.Vector3().setFromMatrixPosition(W[t.rig.index[n]]);
    const eyeL = P('LeftEye'), eyeR = P('RightEye'), top = P('HeadTop_End'), neck = P('Neck'), hips = P('Hips');
    const headC = new THREE.Vector3(0, top.y - 0.004, (eyeL.z + eyeR.z) / 2 - 0.07);
    if (app.glasses === 'sun' || app.glasses === 'reading') this.wear(glasses(app.glasses), 'Head', new THREE.Vector3(0, eyeL.y + 0.004, eyeL.z + 0.036));
    if (!ownHat && app.hat && ['cap', 'beanie', 'fedora'].includes(app.hat)) this.wear(hat(app.hat, app.hat === 'fedora' ? '#2b2118' : app.hat === 'beanie' ? '#2b2d42' : '#1d3557'), 'Head', headC);
    if (app.acc === 'headphones' && !(app.hat === 'fedora')) this.wear(headphones(), 'Head', headC);
    if (app.acc === 'chain') this.wear(chain(), 'Neck', new THREE.Vector3(0, neck.y - 0.015, neck.z + 0.02));
    if (app.acc === 'backpack' && !look.hasBag) this.wear(backpack(), 'Spine2', new THREE.Vector3(0, neck.y - 0.22, neck.z - 0.085));
    if (app.acc === 'bag') this.wear(sideBag(), 'Hips', new THREE.Vector3(0.215, hips.y - 0.04, hips.z + 0.01));
    if (look.cape) {
      this.cape = new Cape(look.cape, 0.48 * (t.height / 1.86), 1.12 * (t.height / 1.86));
      this.wear(this.cape.mesh, 'Spine2', new THREE.Vector3(0, neck.y - 0.075, neck.z - 0.095));
    }
  }
  // fit a piece of gear: given in character space at the rest pose, carried by a bone from then on
  wear(obj, bone, pos) {
    const W = restWorld(this.tpl), i = this.tpl.rig.index[bone], b = this.byName[bone];
    if (i === undefined || !b) return null;
    const a = new THREE.Object3D(); a.matrixAutoUpdate = false; a.name = 'anchor:' + obj.name;
    a.userData.bone = b;
    a.userData.off = new THREE.Matrix4().copy(W[i]).invert().multiply(new THREE.Matrix4().makeTranslation(pos.x, pos.y, pos.z));
    a.matrix.multiplyMatrices(b.matrixWorld, a.userData.off);
    a.add(obj); this.root.add(a); this.anchors.push(a); this.gear.push(a);
    return a;
  }
  clearGear() {
    for (const a of this.gear) { this.root.remove(a); const k = this.anchors.indexOf(a); if (k >= 0) this.anchors.splice(k, 1); }
    this.gear = [];
    if (this.cape) { this.cape.dispose(); this.cape = null; }
  }
  // swap one high-detail piece (the head with its beard, or the hair) for the same piece of a part template;
  // parts share the hero's skeleton (same body), each with its own bind matrices
  swapPart(slot, partId) {
    if (this.lod !== 0) this.setLOD(0);
    const list = this.lodMeshes[0]; if (!list) return;
    const orig = list.find((m) => m.name === slot && !m.userData.part);
    const cur = this.swaps[slot];
    if (cur && cur.id === partId) return;
    if (cur) {
      if (cur.mesh) { this.root.remove(cur.mesh); list.splice(list.indexOf(cur.mesh), 1); cur.skel.dispose(); this.skels.splice(this.skels.indexOf(cur.skel), 1); }
      delete this.swaps[slot];
    }
    if (orig) { orig.userData.off = !!partId; orig.visible = !partId && this.lod === 0; }
    if (slot === 'hi_head' && orig) this.morph = { mesh: orig, dict: this.tpl.lods.hi_head.morphDict };
    if (!partId) return;
    const pt = H3.tpl.get(partId), L = pt && pt.lods[slot];
    if (!L) { this.swaps[slot] = { id: partId, mesh: null }; return; } // e.g. bald: just no hair
    const bones = L.order.map((ri) => this.byName[pt.rig.names[ri]]);
    const skel = lazySkeleton(new THREE.Skeleton(bones, L.boneInverses));
    const m = new THREE.SkinnedMesh(L.geometry, this.material(KIND[slot]));
    m.matrixAutoUpdate = false; m.matrix.identity(); m.bindMode = THREE.DetachedBindMode; m.bind(skel, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0), 1.35);
    m.castShadow = slot !== 'hi_hair'; m.receiveShadow = true; m.name = slot; m.userData.part = partId;
    m.visible = this.lod === 0;
    this.root.add(m); list.push(m); this.skels.push(skel);
    this.swaps[slot] = { id: partId, mesh: m, skel };
    if (slot === 'hi_head') this.morph = { mesh: m, dict: L.morphDict };
  }
  // body build: girth applied in the bind (bone inverse) matrices, so children and the animation are untouched
  setBuild(id) {
    const B = BUILDS[id] || null;
    if (!this._inv0) this._inv0 = this.skeleton.boneInverses;
    const inv0 = this._inv0;
    if (!B) { this.skeleton.boneInverses = inv0; this.build = ''; return; }
    const S = new THREE.Matrix4();
    this.skeleton.boneInverses = this.skeleton.bones.map((b, i) => {
      const key = b.name.replace(/^(Left|Right)/, '');
      const g = B[b.name] || B[key];
      return g ? S.makeScale(g[0], 1, g[1]).clone().multiply(inv0[i]) : inv0[i];
    });
    this.build = id; this.skeleton.dirty = true;
  }

  // a hit makes the body react (front / back), unless something bigger is going on
  hit(fromFront) { if (this.ch.alive && !this.ch.fall && !this.ch.vehicle) this.oneShot(fromFront ? 'hit_front' : 'hit_back', { ts: 1.3, rate: 18 }); }

  dispose() {
    for (const k in this.mat) this.mat[k].dispose();
    for (const k of this.skels) k.dispose();
    if (this.cape) this.cape.dispose();
    this.slots.clear(); this.slotList.length = 0; this.over = null;
  }
}

// choose a template for a person: role first, then the place and time, gender and age
const ROLE = { cop: 'police', medic: 'paramedic', fireman: 'firefighter', waiter: 'waiter', chef: 'chef', gang: 'gangster', security: 'security', lifeguard: 'lifeguard', pilot: 'pilot', worker: 'worker' };
export function pickTemplate(look = {}, ctx = {}) {
  if (!H3.ready) return null;
  if (look.tpl && H3.tpl.has(look.tpl)) return look.tpl;
  if (look.role && ROLE[look.role]) return ROLE[look.role];
  const female = look.gender === 'f';
  const cand = [];
  const ok = (m) => {
    const id = m.id, tags = m.tags;
    if (!tags.includes('civ')) return 0;
    if (female !== id.startsWith('f_') && !['photographer', 'dj'].includes(id)) return 0;
    if (['photographer', 'dj'].includes(id) && female) return 0;
    let w = 1;
    const age = look.age || 'adult';
    if (age === 'senior') w *= tags.includes('senior') ? 6 : 0.15;
    else if (age === 'teen' || age === 'child') w *= tags.includes('teen') ? 8 : 0.05;
    else if (tags.includes('senior') || tags.includes('teen')) w *= 0.12;
    if (ctx.beach) w *= tags.includes('beach') ? 7 : 0.4; else if (tags.includes('beach')) w *= 0.15;
    if (ctx.business) w *= tags.includes('business') ? 4 : 0.7; else if (tags.includes('business')) w *= 0.5;
    if (ctx.sport) w *= tags.includes('sport') ? 9 : 0.2; else if (tags.includes('sport')) w *= 0.35;
    if (ctx.night) w *= tags.includes('night') ? 2 : 0.7;
    if (look.build === 'heavy') w *= /heavy/.test(id) ? 4 : 1;
    return w;
  };
  let tot = 0;
  for (const m of H3.meta.templates) { const w = ok(m); if (w > 0) { cand.push([m.id, w]); tot += w; } }
  let r = Math.random() * tot;
  for (const [id, w] of cand) { r -= w; if (r <= 0) return id; }
  return cand.length ? cand[0][0] : H3.meta.templates[0].id;
}
// realistic standing heights per template group (templates come in at their own natural heights)
export function targetHeight(tplId) {
  const t = H3.tpl.get(tplId); if (!t) return 1.75;
  const f = t.female || /^f_/.test(tplId), tags = t.tags;
  if (tags.includes('player')) return t.height; // the hero keeps his own height in every outfit
  if (tags.includes('teen')) return rnd(1.52, 1.72);
  if (tags.includes('senior')) return f ? rnd(1.52, 1.66) : rnd(1.62, 1.78);
  return f ? rnd(1.58, 1.76) : rnd(1.68, 1.9);
}
