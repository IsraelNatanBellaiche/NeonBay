// Human characters: realistic procedural models (human.js) with a full skeleton, natural procedural
// animation (gait with pelvis / shoulder counter-motion, knees, ankles, toes, elbows, fingers), faces that
// blink, look around, talk and show emotion, plus basic physics, damage and knock-downs
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { clamp, lerp, damp, dampAngle, rng } from './utils.js';
import { circleAABB } from './physics.js';
import { createHuman, buildHumanGeometry, humanMaterial } from './human.js';
import { H3 } from './humans3/assets.js';
import { Body3, pickTemplate, targetHeight } from './humans3/body.js';

// ------------------------------------------------------------------ appearance
export const SKINS = ['#ffe3cc', '#f6d2b6', '#f1c7a1', '#e8b98f', '#e0ac85', '#d29a6e', '#c68a62', '#b07850', '#a66d47', '#8d5a3a', '#7a4a2c', '#5a3520', '#45281a'];
const HAIRS = { dark: ['#0e0b09', '#1c1410', '#2a1d14', '#3b2414'], brown: ['#4a2f1c', '#5c3b22', '#6b4423', '#7a5233'], light: ['#a0703a', '#b8894f', '#d9b26a', '#e8cf8f'], red: ['#7a2a1a', '#9a3b1c', '#b5532a'], gray: ['#8f8f8f', '#b0b0b0', '#cfcfcf', '#ececec'], dyed: ['#2e4bd8', '#d83a8e', '#7b2fbe', '#1fa37a'] };
const EYES = ['#4b3621', '#5a3b22', '#6b4a2a', '#3a6ea5', '#5e8f62', '#7a8b99', '#2f2a26', '#8a6a3a'];
const TEES = ['#e63946', '#2a9d8f', '#f4a261', '#264653', '#ffffff', '#3a86ff', '#8338ec', '#ffbe0b', '#06d6a0', '#ef476f', '#118ab2', '#073b4c', '#9b5de5', '#f15bb5', '#00bbf9', '#fee440', '#222222', '#6c757d', '#c9ada7', '#83c5be', '#bc6c25', '#606c38', '#f8f9fa', '#adb5bd'];
const SHIRTS = ['#ffffff', '#f1f5f9', '#cfe2f3', '#9fc5e8', '#f4cccc', '#d9ead3', '#fff2cc', '#e6e6fa', '#b7c9e2'];
const SUITS = ['#1b1d22', '#22283a', '#2f3542', '#3a3a3a', '#1f2a44', '#4a3f35', '#5a5a5a', '#14213d'];
const TIES = ['#7a1020', '#1d3557', '#2b2d42', '#6a040f', '#14532d', '#b08d57', '#4a1d6b'];
const PANTS = ['#1d3557', '#2b2d42', '#5c4033', '#3d405b', '#222222', '#6b705c', '#a5a58d', '#14213d', '#495057', '#d4a373', '#e9e4da', '#4f5d75'];
const JEANS = ['#24324a', '#2d4a73', '#3a5a8a', '#1b2638', '#5b7aa6', '#2a2a2e'];
const SHOES = ['#111111', '#f4f4f4', '#5c4033', '#333333', '#8d99ae', '#e63946', '#1d3557', '#7a5233'];
const SWIM = ['#ff4d6d', '#25e0ff', '#ffd23f', '#7CFC8A', '#ff8c42', '#b16bff', '#1d3557', '#111111', '#ffffff'];
const pickW = (r, list) => { let t = 0; for (const [, w] of list) t += w; let x = r.next() * t; for (const [v, w] of list) { x -= w; if (x <= 0) return v; } return list[0][0]; };

// a varied passer-by; ctx: { district, beach, night, rain, kids, sport, business }
export function randomLook(r = rng, ctx = {}) {
  const female = r.chance(0.5);
  const age = ctx.age || pickW(r, [['child', ctx.kids ? 0.08 : 0], ['teen', 0.1], ['adult', 0.62], ['senior', 0.2]]);
  const senior = age === 'senior', child = age === 'child', teen = age === 'teen';
  const build = child ? 'average' : pickW(r, senior ? [['slim', 0.2], ['average', 0.5], ['heavy', 0.3]] : [['slim', 0.28], ['average', 0.42], ['heavy', 0.16], ['athletic', 0.14]]);
  const darkSkin = r.chance(0.35);
  const skin = r.pick(darkSkin ? SKINS.slice(6) : SKINS.slice(0, 8));
  let hair = senior ? r.pick(r.chance(0.8) ? HAIRS.gray : HAIRS.brown) : r.pick(HAIRS[pickW(r, [['dark', darkSkin ? 0.9 : 0.4], ['brown', 0.3], ['light', darkSkin ? 0.02 : 0.18], ['red', darkSkin ? 0 : 0.05], ['dyed', teen ? 0.12 : 0.02]])]);
  const hairStyle = female
    ? pickW(r, [['long', 0.32], ['ponytail', 0.17], ['bun', senior ? 0.25 : 0.1], ['bob', senior ? 0.3 : 0.14], ['curly', darkSkin ? 0.16 : 0.07], ['afro', darkSkin ? 0.1 : 0], ['short', senior ? 0.15 : 0.05]])
    : pickW(r, [['short', 0.33], ['buzz', 0.14], ['sidepart', senior ? 0.1 : 0.15], ['curly', darkSkin ? 0.12 : 0.06], ['afro', darkSkin ? 0.06 : 0], ['bald', senior ? 0.18 : 0.06], ['balding', senior ? 0.3 : 0.03], ['mohawk', teen ? 0.03 : 0.004], ['long', teen ? 0.06 : 0.03]]);
  const L = {
    ctx,
    gender: female ? 'f' : 'm', age, build, skin, hair, eye: r.pick(EYES), hairStyle,
    scale: child ? r.range(0.56, 0.74) : teen ? r.range(0.88, 0.97) * (female ? 0.97 : 1) : (female ? r.range(0.91, 0.99) : r.range(0.97, 1.06)) * (senior ? 0.97 : 1),
    nose: r.range(0.85, 1.2),
  };
  const day = !ctx.night;
  // clothing by context
  if (ctx.beach && !child && r.chance(0.65)) {
    L.top = female && r.chance(0.85) ? 'swim' : r.chance(0.6) ? 'bare' : 'tank';
    L.shirt = r.pick(SWIM); L.bottom = female ? (r.chance(0.7) ? 'bikini' : 'shorts') : 'trunks'; L.pants = r.pick(SWIM);
    L.shoes = r.pick(['#ffd23f', '#25e0ff', '#ff4d6d', '#111111']); L.shoeStyle = r.chance(0.4) ? 'barefoot' : 'flipflops';
    if (r.chance(0.5)) { L.glasses = '#111111'; L.glassesStyle = 'sun'; }
    if (r.chance(female ? 0.35 : 0.15)) { L.hat = female ? 'sunhat' : 'cap'; L.cap = r.pick(['#f2e8cf', '#ffffff', '#ff8c42', '#1d3557']); }
    return L;
  }
  if (ctx.sport) {
    L.top = r.chance(0.5) ? 'tank' : 'tee'; L.shirt = r.pick(['#ff4d6d', '#25e0ff', '#ffd23f', '#7CFC8A', '#ffffff', '#ff8c42', '#222222']);
    L.bottom = female ? (r.chance(0.6) ? 'leggings' : 'shorts') : 'shorts'; L.pants = r.pick(['#111111', '#222222', '#1d3557', '#3d405b']);
    L.shoes = r.pick(['#f4f4f4', '#ff4d6d', '#25e0ff', '#111111']); L.shoeStyle = 'sneakers';
    if (r.chance(0.35)) L.headphones = r.pick(['#eeeeee', '#111111', '#ff2e88']);
    if (r.chance(0.4)) L.watch = '#111111';
    return L;
  }
  const business = ctx.business && day && !child && !teen && r.chance(0.55);
  if (business) {
    L.top = 'suit'; L.jacket = r.pick(SUITS); L.shirt = r.pick(SHIRTS); L.tie = female && r.chance(0.7) ? null : r.pick(TIES);
    if (female && r.chance(0.5)) { L.bottom = 'skirt'; L.pants = L.jacket; L.shoeStyle = 'heels'; L.tights = r.chance(0.4) ? '#2a2a2e' : null; }
    else { L.bottom = 'pants'; L.pants = L.jacket; L.shoeStyle = 'dress'; }
    L.shoes = r.pick(['#111111', '#2b1d14', '#3a2a1a']);
    if (r.chance(0.45)) L.bag = r.pick(['#1a1a1a', '#5c4033', '#3a2a1a']);
    if (r.chance(0.6)) L.watch = r.pick(['#d4af37', '#c0c0c0', '#111111']);
    if (r.chance(0.2)) L.glasses = r.pick(['#111111', '#3b2a1a']);
  } else {
    const cold = ctx.night || ctx.rain;
    L.top = female
      ? pickW(r, [['tee', 0.25], ['blouse', senior ? 0.3 : 0.2], ['tank', day ? 0.12 : 0.03], ['sweater', senior ? 0.25 : 0.1], ['jacket', cold ? 0.3 : 0.1], ['hoodie', teen ? 0.2 : 0.05], ['vneck', 0.08]])
      : pickW(r, [['tee', 0.36], ['polo', 0.12], ['shirt', senior ? 0.3 : 0.14], ['hoodie', teen ? 0.3 : 0.1], ['jacket', cold ? 0.35 : 0.1], ['sweater', senior ? 0.2 : 0.05], ['tank', day ? 0.05 : 0], ['hivis', ctx.district === 'I' || ctx.district === 'PORT' ? 0.3 : 0.01]]);
    L.shirt = L.top === 'shirt' || L.top === 'blouse' ? r.pick(SHIRTS.concat(TEES.slice(0, 6))) : L.top === 'hivis' ? r.pick(['#ff7a1a', '#e9f542']) : r.pick(TEES);
    if (L.top === 'jacket') { L.jacket = r.pick(['#2b2d42', '#5c4033', '#1d3557', '#3d405b', '#6b705c', '#8d99ae', '#7a1f1f', '#14213d', '#111111', '#a68a64']); L.sleeves = 'long'; }
    if (L.top === 'shirt' || L.top === 'sweater' || L.top === 'hoodie') L.sleeves = r.chance(L.top === 'shirt' ? 0.5 : 1) ? 'long' : 'short';
    L.bottom = female
      ? pickW(r, [['jeans', 0.3], ['pants', senior ? 0.3 : 0.14], ['skirt', 0.2], ['dress', 0.14], ['shorts', day && !senior ? 0.12 : 0.02], ['leggings', teen ? 0.15 : 0.06]])
      : pickW(r, [['jeans', 0.4], ['pants', senior ? 0.5 : 0.3], ['shorts', day && !senior ? 0.25 : 0.03]]);
    L.pants = L.bottom === 'jeans' ? r.pick(JEANS) : L.bottom === 'dress' ? L.shirt : r.pick(PANTS);
    if (L.bottom === 'dress') { L.shirt = r.pick(TEES.concat(['#7b2cbf', '#d00000', '#ffb703'])); L.pants = L.shirt; L.top = r.chance(0.5) ? 'tank' : 'blouse'; if (r.chance(0.3)) L.long = true; }
    L.shoeStyle = pickW(r, female ? [['sneakers', 0.45], ['dress', 0.15], ['heels', L.bottom === 'dress' || L.bottom === 'skirt' ? 0.35 : 0.04], ['boots', cold ? 0.2 : 0.06], ['sandals', day ? 0.12 : 0]] : [['sneakers', 0.55], ['dress', senior ? 0.35 : 0.15], ['boots', 0.12], ['sandals', day ? 0.08 : 0]]);
    L.shoes = L.shoeStyle === 'sneakers' ? r.pick(['#f4f4f4', '#f4f4f4', '#111111', '#8d99ae', '#e63946', '#1d3557']) : r.pick(SHOES);
    if (r.chance(L.top === 'tee' ? 0.25 : 0)) L.print = r.pick(['#ffffff', '#111111', '#ffd23f', '#ff4d6d']);
  }
  // accessories
  if (!female && !child && !teen && r.chance(senior ? 0.45 : 0.32)) { L.beard = r.chance(0.85) ? hair : r.pick(HAIRS.dark); L.beardStyle = pickW(r, [['stubble', 0.45], ['full', 0.3], ['goatee', 0.15], ['mustache', 0.1]]); }
  if (r.chance(senior ? 0.55 : 0.14)) { L.glasses = r.pick(['#111111', '#3b2a1a', '#8a6a3a', '#c0c0c0']); L.glassesStyle = 'reading'; }
  else if (day && r.chance(0.1)) { L.glasses = '#111111'; L.glassesStyle = 'sun'; }
  if (!L.hat && r.chance(child ? 0.25 : 0.1)) { L.hat = female ? r.pick(['cap', 'beanie', 'sunhat']) : senior ? r.pick(['fedora', 'cap']) : r.pick(['cap', 'cap', 'beanie']); L.cap = r.pick(['#1d3557', '#c1121f', '#111111', '#f2e8cf', '#2a9d8f', '#6b705c']); }
  if (!child && r.chance(0.35)) L.watch = L.watch || r.pick(['#111111', '#c0c0c0', '#d4af37', '#5c4033']);
  if (female && !child && r.chance(0.3)) L.necklace = r.pick(['#d4af37', '#c0c0c0']);
  if (female && r.chance(0.4)) L.earrings = r.pick(['#d4af37', '#c0c0c0', '#ff2e88']);
  if (!L.bag && female && !child && r.chance(0.3)) L.bag = r.pick(['#5c4033', '#c1121f', '#111111', '#d4a373', '#7a1f1f']);
  if ((teen || (!senior && r.chance(0.4))) && r.chance(0.3)) L.backpack = r.pick(['#1d3557', '#c1121f', '#2a9d8f', '#222222', '#f4a261']);
  if (teen && r.chance(0.18)) L.headphones = r.pick(['#eeeeee', '#111111', '#ff2e88']);
  return L;
}

// legacy looks (police, gangs, outfits) → the new schema
function normalizeLook(look) {
  const L = { ...look };
  if (!L.gender) L.gender = L.dress || L.bag || L.hairStyle === 'long' ? 'f' : 'm';
  if (!L.build) L.build = L.wide > 1.08 ? 'heavy' : L.wide && L.wide < 0.95 ? 'slim' : 'average';
  if (L.hairStyle === 'cap') { L.hairStyle = 'short'; L.hat = L.hat || 'cap'; }
  if (L.cap && !L.hat) L.hat = 'cap';
  if (!L.top) L.top = L.jacket ? 'jacket' : L.vest && L.sleeves === 'long' ? 'shirt' : 'tee';
  if (!L.shoeStyle) L.shoeStyle = L.shoes === '#ffffff' || L.shoes === '#f4f4f4' ? 'sneakers' : 'dress';
  return L;
}

export function buildCharacter(look, opts = {}) {
  const L = normalizeLook(look);
  const h = createHuman(L, opts);
  const mesh = h.mesh;
  mesh.rotation.order = 'YXZ';
  mesh.scale.setScalar(L.scale || 1);
  const B = h.bones;
  if (L.age === 'child') B.head.scale.setScalar(1.22);
  // attachment points (weapon in the right palm, props in the left, the cape on the chest). The skeleton is not in
  // the scene graph, so each anchor is a child of the mesh whose matrix is set from its bone after every re-pose
  const anchor = (bone, x, y, z) => {
    const o = new THREE.Object3D(); o.matrixAutoUpdate = false;
    o.userData.bone = bone; o.userData.off = new THREE.Matrix4().makeTranslation(x, y, z);
    o.matrix.multiplyMatrices(bone.matrixWorld, o.userData.off);
    mesh.add(o); return o;
  };
  const hand = anchor(B.handR, 0, -0.065, 0), handL = anchor(B.handL, 0, -0.065, 0), chestA = anchor(B.chest, 0, 0, 0);
  return { mesh, bones: B, hand, handL, chestA, anchors: [hand, handL, chestA], geo0: h.geo0, geo1: h.geo1, look: L };
}

// outfits for the player (phone › character)
export const OUTFITS = [
  { id: 'casual', name: 'יומיומי', tpl: 'hero_casual', look: {} },
  { id: 'suit', name: 'חליפה', tpl: 'hero_suit', look: { top: 'suit', jacket: '#1b1d22', shirt: '#f2f2f2', tie: '#7a1020', pants: '#1b1d22', shoes: '#0d0d0d', shoeStyle: 'dress', sleeves: 'long', watch: '#d4af37' } },
  { id: 'sport', name: 'ספורט', tpl: 'hero_sport', look: { top: 'tank', shirt: '#ff2e88', bottom: 'shorts', pants: '#111111', shoes: '#f4f4f4', shoeStyle: 'sneakers', headphones: '#111111', watch: '#111111' } },
  { id: 'beach', name: 'חוף', tpl: 'hero_beach', look: { top: 'bare', bottom: 'trunks', pants: '#25b5ff', shoes: '#ffd23f', shoeStyle: 'flipflops', glasses: '#111111', glassesStyle: 'sun' } },
  { id: 'street', name: 'רחוב', tpl: 'hero_street', hatOutfit: true, hasBag: true, look: { top: 'hoodie', shirt: '#2b2d42', sleeves: 'long', bottom: 'jeans', pants: '#24324a', shoes: '#f4f4f4', shoeStyle: 'sneakers', hat: 'cap', cap: '#c1121f', backpack: '#111111' } },
  { id: 'work', name: 'עבודה', tpl: 'hero_work', hatOutfit: true, look: { top: 'hivis', shirt: '#ff7a1a', bottom: 'pants', pants: '#2b3a55', shoes: '#3a2a1a', shoeStyle: 'boots', hat: 'cap', cap: '#ffd23f' } },
  { id: 'hero', name: 'גיבור על', tpl: 'hero_super', look: { top: 'tee', shirt: '#c1121f', pants: '#1d4ed8', shoes: '#c1121f', shoeStyle: 'boots', sleeves: 'long', mask: '#0d0d0d', emblem: '#ffd23f', emblem2: '#c1121f', cape: '#c1121f', belt: '#ffd23f' } },
  { id: 'hero2', name: 'גיבור לילה', tpl: 'hero_night', look: { top: 'tee', shirt: '#1a1a1f', pants: '#1a1a1f', shoes: '#0d0d0d', shoeStyle: 'boots', sleeves: 'long', mask: '#0d0d0d', emblem: '#25e0ff', emblem2: '#0d0d0d', cape: '#121216', belt: '#25e0ff', hairStyle: 'bald', hair: '#1a1a1f' } },
  { id: 'police', name: 'שוטר', tpl: 'hero_police', hatOutfit: true, look: { top: 'shirt', shirt: '#1e3a8a', pants: '#1d2535', shoes: '#0d0d0d', shoeStyle: 'boots', sleeves: 'short', hat: 'cap', cap: '#1d2535', belt: '#0d0d0d', vest: '#1f2f52' } },
  { id: 'pilot', name: 'טייס', tpl: 'hero_pilot', look: { top: 'jacket', jacket: '#4b5a3a', shirt: '#4b5a3a', pants: '#4b5a3a', shoes: '#2b2b2b', shoeStyle: 'boots', sleeves: 'long', stripe: '#ff9800', glasses: '#111111', glassesStyle: 'sun' } },
  { id: 'diver', name: 'צולל', tpl: 'hero_night', look: { top: 'tee', shirt: '#0b0b0c', pants: '#0b0b0c', shoes: '#0b0b0c', shoeStyle: 'barefoot', sleeves: 'long', stripe: '#25e0ff', emblem: '#25e0ff', emblem2: '#0b0b0c' } },
  { id: 'neon', name: 'ניאון', tpl: 'hero_neon', hatOutfit: true, look: { top: 'tee', shirt: '#ff2e88', pants: '#25e0ff', shoes: '#ffffff', shoeStyle: 'sneakers', sleeves: 'short', hat: 'cap', cap: '#39ff14' } },
  { id: 'gold', name: 'מיליונר', tpl: 'hero_gold', look: { top: 'suit', jacket: '#d4af37', shirt: '#f5f5f5', tie: '#1a1a1a', pants: '#d4af37', shoes: '#1a1a1a', shoeStyle: 'dress', sleeves: 'long', watch: '#d4af37', glasses: '#d4af37', glassesStyle: 'sun' } },
];

// realistic bodies: weapon grip centre (y, z in the gun's own frame: +z down the barrel) and the muzzle distance
export const GUNFIT = { pistol: [-0.045, 0.0, 0.19], smg: [-0.05, 0.08, 0.3], shotgun: [-0.035, 0.0, 0.6], rifle: [-0.05, 0.1, 0.49], sniper: [-0.04, 0.05, 0.8], minigun: [-0.08, -0.05, 0.82], rpg: [-0.08, 0.1, 0.72], grenade: [-0.06, -0.02, 0.44], laser: [-0.06, 0.06, 0.6] };
const GRIP_TILT = -0.9; // the socket frame vs the gun frame (measured from the rig's own weapon props: ~51 degrees)
// the phone lies along the hand: its width across the fist's top (+y), its length toward the knuckles (+z)
const PHONE_BASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
// weapon meshes held in hand
const WMESH = {};
export function weaponMesh(id) {
  if (!WMESH[id]) {
    const m = new THREE.MeshLambertMaterial({ color: 0x222428 });
    const g = new THREE.Group();
    const add = (w, h, d, x, y, z, c) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c ? new THREE.MeshLambertMaterial({ color: c }) : m); b.position.set(x, y, z); g.add(b); };
    if (id === 'pistol') { add(0.04, 0.07, 0.2, 0, 0, 0.08); add(0.035, 0.1, 0.05, 0, -0.06, 0.0); }
    if (id === 'smg') { add(0.05, 0.08, 0.32, 0, 0, 0.12); add(0.035, 0.16, 0.045, 0, -0.1, 0.08); add(0.04, 0.05, 0.1, 0, -0.01, -0.06); }
    if (id === 'shotgun') { add(0.05, 0.07, 0.75, 0, 0, 0.22); add(0.045, 0.05, 0.2, 0, -0.04, -0.17, '#6b4a2f'); }
    if (id === 'rpg') { add(0.12, 0.12, 1.0, 0, 0.04, 0.2, '#4b5320'); add(0.16, 0.16, 0.18, 0, 0.04, 0.72, '#3a3a3a'); }
    if (id === 'rifle') { add(0.05, 0.08, 0.62, 0, 0, 0.18); add(0.04, 0.16, 0.06, 0, -0.1, 0.1, '#2a2a2a'); add(0.045, 0.06, 0.2, 0, -0.01, -0.19, '#3b3b3b'); add(0.03, 0.04, 0.2, 0, 0.06, 0.12, '#555'); }
    if (id === 'sniper') { add(0.045, 0.07, 1.0, 0, 0, 0.3); add(0.05, 0.06, 0.26, 0, 0.08, 0.12, '#1a1a1a'); add(0.045, 0.07, 0.22, 0, -0.02, -0.22, '#4a3a2a'); }
    if (id === 'minigun') { add(0.16, 0.16, 0.5, 0, 0, 0.1, '#3a3d42'); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; add(0.03, 0.03, 0.5, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.55, '#202226'); } add(0.06, 0.14, 0.1, 0, -0.12, -0.05, '#222'); }
    if (id === 'grenade') { add(0.11, 0.11, 0.5, 0, 0.02, 0.18, '#3d4a2a'); add(0.14, 0.14, 0.16, 0, 0.02, 0.0, '#2a2a2a'); add(0.04, 0.12, 0.06, 0, -0.08, -0.02, '#222'); }
    if (id === 'laser') { add(0.06, 0.1, 0.6, 0, 0, 0.18, '#e9edf2'); add(0.07, 0.03, 0.5, 0, 0.065, 0.16, '#ff2e88'); add(0.03, 0.03, 0.12, 0, 0, 0.52, '#25e0ff'); add(0.04, 0.12, 0.05, 0, -0.1, 0.06, '#222'); }
    g.traverse((o) => { o.castShadow = true; });
    WMESH[id] = g;
  }
  return WMESH[id].clone();
}

// small hand-held props (shared geometry): coffee cup, phone, umbrella
const PROPS = {};
function disposeProp(o) { const can = o.getObjectByName('canopy'); if (can) can.material.dispose(); } // the umbrella's own colour
function propMesh(kind) {
  if (!PROPS[kind]) {
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 });
    const g = new THREE.Group();
    if (kind === 'cup') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.1, 10), mat('#f4f1ea')); m.position.y = -0.02; g.add(m); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.012, 10), mat('#6b4423')); l.position.y = 0.035; g.add(l); }
    if (kind === 'phone') { const m = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.01), mat('#16181c')); m.position.set(0, -0.02, 0.02); g.add(m); }
    if (kind === 'umbrella') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.95, 6), mat('#2a2a2a')); pole.position.y = 0.42; g.add(pole);
      const can = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.24, 10, 1, true), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, side: THREE.DoubleSide })); can.position.y = 0.84; can.name = 'canopy'; g.add(can);
    }
    g.traverse((o) => { o.castShadow = kind === 'umbrella'; });
    PROPS[kind] = g;
  }
  const c = PROPS[kind].clone();
  if (kind === 'umbrella') { const can = c.getObjectByName('canopy'); can.material = can.material.clone(); }
  return c;
}
const UMB = ['#111111', '#1d3557', '#c1121f', '#2a9d8f', '#ffd23f', '#6a4c93', '#f4f1de', '#ff8c42'];

const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _box = [];
const _rv = new THREE.Vector3(), _dv = new THREE.Vector3();
const HY = 0.98; // hip bone height at rest
const FING = ['index', 'mid', 'ring', 'pinky'];
// facial expressions: brow lift / brow frown, lid squint (+) or wide (-), mouth corners up / wide, jaw open
const HQ_HIGH = { lod: 28, shadow: 42, half: 40 };
const MOODS = {
  neutral: { bu: 0, bf: 0, lid: 0, cu: 0, cw: 0, jaw: 0 },
  happy: { bu: 0.001, bf: -0.1, lid: 0.18, cu: 0.0035, cw: 0.002, jaw: 0.02 },
  fear: { bu: 0.006, bf: 0.25, lid: -0.22, cu: -0.0015, cw: 0.003, jaw: 0.09 },
  anger: { bu: -0.004, bf: -0.35, lid: 0.25, cu: -0.002, cw: -0.001, jaw: 0.0 },
  surprise: { bu: 0.008, bf: 0.05, lid: -0.3, cu: 0, cw: -0.002, jaw: 0.2 },
  sad: { bu: 0.002, bf: 0.32, lid: 0.3, cu: -0.003, cw: -0.001, jaw: 0.0 },
};

export class Character {
  constructor(look, opts = {}) {
    // v3: realistic bodies (MakeHuman meshes + motion capture, humans3/) when the assets are loaded; the procedural
    // v2 bodies (human.js) remain as the fallback path (no assets, or 'classic' people in the settings)
    const tplId = !opts.classic && H3.ready && G.settings.humans !== 'classic' ? pickTemplate(look, look.ctx || {}) : null;
    if (tplId) {
      const L0 = normalizeLook(look);
      this.body3 = new Body3(this, tplId, { scale: opts.scale || targetHeight(tplId) / H3.tpl.get(tplId).height, tint: look.tint });
      this.look = { ...L0, tpl: tplId };
      this.mesh = this.body3.root; this.bones = null; this.hand = this.body3.hand; this.handL = this.body3.handL;
      this.anchors = []; this.geo0 = this.geo1 = null; this.lod = 0;
      if (opts.kind === 'player') this.body3.applyLook(look);
    } else {
    // people in the crowd are spawned with the light model only (a few ms instead of ~5x that); the detailed
    // model is built on demand when they first come close, under a per-frame budget - so spawning never hitches
    const m = buildCharacter(look, { lazy: opts.kind !== 'player' });
    this.look = m.look;
    this.mesh = m.mesh; this.bones = m.bones; this.hand = m.hand; this.handL = m.handL;
    this.chestA = m.chestA; this.anchors = m.anchors;
    this.geo0 = m.geo0; this.geo1 = m.geo1; this.lod = m.geo0 ? 0 : 1;
    }
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.radius = 0.32;
    this.health = opts.health || 100;
    this.maxHealth = this.health;
    this.armor = 0;
    this.alive = true;
    this.grounded = true;
    this.inWater = false;
    this.animPhase = Math.random() * 6;
    this.aim = 0; this.aimPitch = 0; this.twoHand = false;
    this.punchT = -1;
    this.fall = null; // knockdown state {t, spin, x, vy}
    this.lying = 0; // 0 standing ... 1 lying
    this.lieDir = -1;
    this.deadTime = 0;
    this.vehicle = null;
    this.weaponId = null; this.weaponObj = null;
    this.flinch = 0;
    this.groundY = 0;
    this.kind = opts.kind || 'ped';
    this.speedAnim = 0;
    this.visible = true;
    this.lastHitBy = null;
    this.swimPhase = 0;
    // personality of the movement
    const L = this.look;
    this.female = L.gender === 'f'; this.senior = L.age === 'senior'; this.child = L.age === 'child';
    this.idleStyle = Math.floor(Math.random() * 4); // 0 relaxed, 1 hands in pockets, 2 hands behind back, 3 weight on one leg
    this.mood = 'neutral'; this.moodT = 0; this.expr = { ...MOODS.neutral };
    this.blinkT = Math.random() * 4; this.blinkK = 0; this.saccT = 0; this.gazeX = 0; this.gazeY = 0;
    this.props = {};
    const B = this.bones;
    if (B) this.faceRest = { browL: B.browL.position.clone(), browR: B.browR.position.clone(), mouthL: B.mouthL.position.clone(), mouthR: B.mouthR.position.clone() };
    if (this.child) { this.health = 1e6; this.maxHealth = 1e6; this.protected = true; } // children can never be harmed
  }

  setWeapon(id) {
    if (this.weaponId === id) return;
    if (this.weaponObj) { this.hand.remove(this.weaponObj); if (this.weaponObj.userData.tinted) this.weaponObj.traverse((o) => { if (o.isMesh) o.material.dispose(); }); this.weaponObj = null; }
    this.weaponId = id;
    if (id && id !== 'fists') {
      this.weaponObj = weaponMesh(id);
      if (this.body3) {
        // realistic bodies hold the gun on the hand's weapon socket (ara3d rig: +y out of the top of the fist, +z toward
        // the knuckles): the gun frame is tilted by the grip angle and its grip centre sits in the fist
        const f = GUNFIT[id] || GUNFIT.pistol;
        this.weaponObj.rotation.set(GRIP_TILT, 0, 0);
        this.weaponObj.position.set(0, f[0], f[1]).applyEuler(this.weaponObj.rotation).negate();
        this.weaponObj.userData.muzzle = f[2];
      } else { this.weaponObj.rotation.x = Math.PI / 2; this.weaponObj.position.set(0, -0.01, 0.0); }
      this.hand.add(this.weaponObj);
      const tint = this.isPlayer && G.ach && G.ach.p.wtint && G.ach.p.wtint[id];
      if (tint) { this.weaponObj.userData.tinted = true; this.weaponObj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.set(tint); } }); }
    }
    this.twoHand = id !== 'pistol' && id !== 'fists';
  }
  // hand-held props: 'cup' | 'phone' | 'umbrella' | null
  setProp(kind) {
    if (this.propKind === kind) return;
    if (this.propObj) { this.propObj.parent && this.propObj.parent.remove(this.propObj); disposeProp(this.propObj); this.propObj = null; }
    this.propKind = kind;
    if (!kind) return;
    const o = propMesh(kind);
    if (kind === 'umbrella') o.getObjectByName('canopy').material.color.set(UMB[Math.floor(Math.random() * UMB.length)]);
    if (this.body3) {
      // hand sockets of the realistic rig (fist centre; +y out of the top of the fist, +z toward the knuckles)
      if (kind === 'umbrella') { this.handL.add(o); o.position.set(0, -0.04, 0); }
      else if (kind === 'phone') { this.handL.add(o); o.quaternion.setFromRotationMatrix(PHONE_BASIS); o.position.set(0.0, 0.045, -0.025); } // texting / calls: left hand
      else { this.hand.add(o); o.position.set(0, 0.01, 0.0); }
      this.propObj = o; return;
    }
    if (kind === 'umbrella') { this.handL.add(o); o.rotation.set(-0.1, 0, 0.15); }
    else if (kind === 'phone') { this.hand.add(o); o.rotation.set(0.2, 0, 0.6); }
    else { this.hand.add(o); o.position.set(0.0, 0.01, 0.03); }
    this.propObj = o;
  }
  setMood(m, dur = 3) { this.mood = MOODS[m] ? m : 'neutral'; this.moodT = dur; }

  addTo(scene) { scene.add(this.mesh); }
  removeFrom(scene) { scene.remove(this.mesh); }

  // physics integration with desired horizontal velocity already in this.vel
  physics(dt) {
    const city = G.city;
    if (this.vehicle) return;
    if (this.abducted) { this.vel.set(0, 0, 0); this.grounded = false; return; } // held in a tractor beam
    if (this.levitate) {
      // carried down a tractor beam (the saucer): eased, no gravity, lands softly at the end
      const L = this.levitate; L.t += dt;
      const k = Math.min(1, L.t / L.dur), e = k * k * (3 - 2 * k);
      this.pos.set(L.x0 + (L.x1 - L.x0) * e, L.y0 + (L.y1 - L.y0) * e, L.z0 + (L.z1 - L.z0) * e);
      this.vel.set(0, 0, 0); this.grounded = false; this.fall = null; this.chute = false;
      if (k >= 1) { this.levitate = null; this.vel.y = -0.5; if (G.audio && G.audio.beamSound) G.audio.beamSound(false); }
      else return;
    }
    if (this.fall) {
      if (!this.grounded || this.fall.air) this.vel.y -= 18 * dt;
      const fr = this.fall.air ? 0.4 : 7;
      this.vel.x *= Math.exp(-fr * dt); this.vel.z *= Math.exp(-fr * dt);
    } else if (!this.grounded) {
      this.vel.y -= 18 * dt;
      if (this.chute && this.vel.y < -4.2) this.vel.y = damp(this.vel.y, -4.2, 5, dt); // parachute
    }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;
    // static collisions
    const r = this.radius;
    const boxes = city.grid.queryCircle(this.pos.x, this.pos.z, r + 0.1, _box);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.maxY < this.pos.y + 0.35) continue;
      const c = circleAABB(this.pos.x, this.pos.z, r, b);
      if (c) {
        this.pos.x += c.nx * c.depth; this.pos.z += c.nz * c.depth;
        const vn = this.vel.x * c.nx + this.vel.z * c.nz;
        if (vn < 0) {
          if (this.fall && vn < -6) this.hurt(Math.abs(vn) * 3, null, 'impact');
          this.vel.x -= c.nx * vn * (this.fall ? 1.4 : 1); this.vel.z -= c.nz * vn * (this.fall ? 1.4 : 1);
        }
      }
    }
    // ground (rooftops count when you are standing on or dropping onto them)
    let gy = city.groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y > gy + 0.5) {
      const bs = city.grid.queryCircle(this.pos.x, this.pos.z, 0.05, _box);
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i];
        if (b.kind === 'hedge' || b.kind === 'prop' || b.maxY > this.pos.y + 0.5 || b.maxY <= gy) continue;
        if (this.pos.x >= b.minX && this.pos.x <= b.maxX && this.pos.z >= b.minZ && this.pos.z <= b.maxZ) gy = b.maxY;
      }
    }
    this.groundY = gy;
    const waterY = WORLD.WATER_Y;
    if (gy < waterY - 1.0) {
      // swimming
      const sy = waterY - 1.05;
      if (this.dive && this.isPlayer && G.powers && G.powers.underwater) {
        // free diving: no air limit with the underwater power
        this.inWater = true; this.grounded = true; this.vel.y = 0;
        this.pos.y = clamp(this.pos.y + (this.diveVy || 0) * dt, gy + 0.5, sy);
        if (this.pos.y >= sy - 0.02 && (this.diveVy || 0) >= 0) this.dive = false;
        if (this.fall) { this.fall = null; this.lying = 0; }
        return;
      }
      if (this.pos.y <= sy + 0.05) {
        if (!this.inWater && G.effects) G.effects.splash(this.pos.x, waterY, this.pos.z, Math.min(1.5, Math.abs(this.vel.y) * 0.2 + 0.4));
        this.inWater = true;
        this.pos.y = sy; this.vel.y = 0; this.grounded = true;
        if (this.fall) { this.fall = null; this.lying = 0; }
      } else { this.grounded = false; }
      return;
    }
    this.inWater = false;
    if (this.pos.y <= gy) {
      if (this.fall && this.vel.y < -8) this.hurt((-this.vel.y - 8) * 6, null, 'impact');
      const superLand = this.isPlayer && G.powers && (G.powers.superJump || G.powers.god);
      if (!this.fall && this.vel.y < -14 && !superLand) this.hurt((-this.vel.y - 14) * 8, null, 'fall');
      if (superLand && this.vel.y < -16 && this.onSuperLand) this.onSuperLand(-this.vel.y);
      this.pos.y = gy; this.vel.y = 0; this.grounded = true;
      if (this.fall && this.fall.air) { this.fall.air = false; this.fall.landT = G.time; }
    } else if (this.pos.y > gy + 0.25) {
      this.grounded = false;
    } else {
      this.pos.y = damp(this.pos.y, gy, 20, dt);
      this.grounded = true;
    }
  }

  hurt(amount, attacker, type = 'bullet') {
    if (!this.alive || amount <= 0 || this.protected) return;
    if (this.isPlayer && G.powers && G.powers.god) { this.flinch = 0.25; return; } // god mode: untouchable
    if (this.armor > 0 && type !== 'fall' && type !== 'drown') {
      const a = Math.min(this.armor, amount * 0.7);
      this.armor -= a; amount -= a;
    }
    this.health -= amount;
    this.flinch = 1; this.flinchSide = Math.random() < 0.5 ? 1 : -1;
    if (this.body3 && amount > 4 && type !== 'fall' && this.health - amount > 0) {
      const a = attacker && attacker.pos ? Math.cos(Math.atan2(attacker.pos.x - this.pos.x, attacker.pos.z - this.pos.z) - this.yaw) : 1;
      this.body3.hit(a > -0.2);
    }
    if (!this.isPlayer && this.alive && amount > 3) this.setMood(Math.random() < 0.6 ? 'fear' : 'surprise', 1.5);
    if (attacker) this.lastHitBy = attacker;
    if (this.onHurt) this.onHurt(amount, attacker, type);
    if (this.health <= 0) { this.health = 0; this.die(attacker, type); }
  }

  die(attacker, type) {
    if (!this.alive) return;
    this.alive = false;
    this.deadTime = G.time;
    if (!this.fall) this.knockdown(-Math.sin(this.yaw) * 1.5, 1.5, -Math.cos(this.yaw) * 1.5);
    if (this.onDeath) this.onDeath(attacker, type);
  }

  knockdown(vx, vy, vz) {
    if (this.vehicle || this.protected) return;
    if (this.isPlayer && G.powers && (G.powers.god || G.powers.flying)) return;
    this.fall = { t: 0, air: true, landT: 0, spin: 0 };
    this.vel.set(vx, vy, vz);
    this.grounded = false;
    // fall backward relative to push direction
    const pushYaw = Math.atan2(vx, vz);
    const rel = Math.cos(pushYaw - this.yaw);
    this.lieDir = rel > 0 ? 1 : -1; // pushed from behind => fall forward
    this.fall.spin = Math.hypot(vx, vz) > 8 ? (Math.random() < 0.5 ? 1 : -1) * 9 : 0;
  }

  get isDown() { return !!this.fall || !this.alive; }

  updateFall(dt) {
    const f = this.fall; if (!f) return;
    f.t += dt;
    if (!f.air && this.alive && G.time - f.landT > 1.4) {
      // get up
      this.lying = damp(this.lying, 0, 6, dt);
      if (this.lying < 0.05) { this.fall = null; this.lying = 0; }
    } else {
      this.lying = Math.min(1, this.lying + dt * 4);
    }
  }

  // ---------------------------------------------------------------- animation
  // pose the body for this frame, then evaluate the (local-space) skeleton once - unless the pose was held
  animate(dt, camDist = 0) {
    if (this.body3) { this.updateMood(dt); this.updateFall(dt); if (this.enterAnim) this.enterAnim.t += dt; this.body3.update(dt, camDist, G.humanQ3); return; }
    this._hold = false;
    this._animate(dt, camDist);
    if (!this._hold) this.poseUpdate();
  }

  // bone matrices (character space) -> skinning matrices and the attachment anchors
  poseUpdate() {
    this.bones.root.updateMatrixWorld(true);
    for (const a of this.anchors) a.matrix.multiplyMatrices(a.userData.bone.matrixWorld, a.userData.off);
    this.mesh.skeleton.dirty = true;
  }

  _animate(dt, camDist) {
    const m = this.mesh;
    if (this.vehicle) {
      const v = this.vehicle, seat = v.tp && v.tp.seat;
      if (this.enterAnim && this.enterAnim.t < 0.55 && !seat) { this.enterPose(dt, v); return; }
      if (!seat || !v.mesh) { m.visible = false; this._hold = true; return; }
      this.ridePose(v, seat);
      return;
    }
    m.visible = this.visible;
    m.position.copy(this.pos);
    if (m.rotation.order !== 'YXZ') m.rotation.order = 'YXZ';
    // level of detail: the light model and material further away
    // (distances follow the quality preset: phones switch to the light model sooner; only people near the camera cast shadows)
    const HQ = G.humanQ || HQ_HIGH;
    let lod = camDist > (this.lod ? HQ.lod - 4 : HQ.lod) ? 1 : 0;
    if (!this.geo0 && camDist < HQ.lod + 14 && (G.humanBudget ?? 1) > 0) { G.humanBudget = (G.humanBudget ?? 1) - 1; this.geo0 = buildHumanGeometry(this.look, 0); }
    if (!this.geo0) lod = 1;
    if (lod !== this.lod) { this.lod = lod; m.geometry = lod ? this.geo1 : this.geo0; m.material = humanMaterial(lod); }
    const sh = this.isPlayer || camDist < HQ.shadow;
    if (m.castShadow !== sh) m.castShadow = sh;
    const B = this.bones;
    if (this.cape) {
      // the cape streams back with speed and flutters
      const sp = this.isPlayer && G.powers && G.powers.flying ? 30 : Math.hypot(this.vel.x, this.vel.z) + Math.max(0, -this.vel.y) * 0.5;
      const want = clamp(0.1 + sp * 0.07, 0.1, 1.35) + Math.sin(G.time * (6 + sp * 0.3)) * Math.min(0.12, sp * 0.01);
      this.cape.rotation.x = damp(this.cape.rotation.x, want, 6, dt);
    }
    this.updateFall(dt);
    // animation LOD: people further out are re-posed every 2nd frame, far ones every 3rd (their position still
    // updates every frame: the skeleton is in local space, so a held pose simply travels with the body)
    const rate = camDist > 70 ? 3 : camDist > HQ.half ? 2 : 1;
    if (rate > 1) { this._skip = (this._skip || 0) + 1; if (this._skip % rate) { m.rotation.y = this.yaw; this._hold = true; return; } dt *= rate; }
    this.updateMood(dt);
    if (!this.lod) this.face(dt); else if (this.alive) { B.lidL.rotation.x = 0; B.lidR.rotation.x = 0; }
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.speedAnim = damp(this.speedAnim, this.grounded ? hs : this.speedAnim, 10, dt);
    const sp = this.speedAnim;
    this.flinch = Math.max(0, this.flinch - dt * 4);
    this.resetPose();
    if (this.exitAnim > 0) this.exitAnim = Math.max(0, this.exitAnim - dt);

    if (this.fall || !this.alive) {
      // lying / tumbling
      const l = this.lying;
      const spin = this.fall && this.fall.air && this.fall.spin ? this.fall.t * this.fall.spin : 0;
      m.rotation.set(this.lieDir * l * (Math.PI / 2 - 0.08) + spin, this.yaw, 0);
      m.position.y = this.pos.y + l * 0.13;
      B.hips.position.y = HY;
      B.spine.rotation.set(0.1 * l, 0, 0); B.chest.rotation.set(0.05 * l, 0, 0);
      B.head.rotation.set(-0.2 * l, 0.3 * l, 0);
      B.armL.rotation.set(-0.3 * l, 0, 0.9 * l); B.armR.rotation.set(-0.3 * l, 0, -0.9 * l);
      B.foreL.rotation.set(-0.4 * l, 0, 0); B.foreR.rotation.set(-0.3 * l, 0, 0);
      B.legL.rotation.set(-0.15 * l, 0, 0.15 * l); B.legR.rotation.set(0.1 * l, 0, -0.12 * l);
      B.shinL.rotation.set(0.3 * l, 0, 0); B.shinR.rotation.set(0.1 * l, 0, 0);
      B.footL.rotation.x = 0.4 * l; B.footR.rotation.x = 0.3 * l;
      this.curl('L', 0.35); this.curl('R', 0.45);
      if (!this.alive) { B.lidL.rotation.x = 0.9; B.lidR.rotation.x = 0.9; B.jaw.rotation.x = 0.12; }
      return;
    }
    m.rotation.set(0, this.yaw, 0);

    if (this.flyPose > 0.02 || (this.isPlayer && G.powers && G.powers.flying)) {
      // superhero flight: upright hover blending into a horizontal dash with one fist forward
      const k = clamp(this.flyPose || 0, 0, 1), w = Math.sin(G.time * 4) * 0.08;
      m.rotation.x = 1.38 * k;
      m.position.y = this.pos.y + 0.95 * k + Math.sin(G.time * 2) * 0.06 * (1 - k);
      B.spine.rotation.set(-0.1 * k, 0, 0); B.neck.rotation.set(-0.5 * k, 0, 0); B.head.rotation.set(-0.55 * k + 0.1, 0, 0);
      B.armR.rotation.set(lerp(-0.4, -3.05, k), 0, lerp(-0.55, -0.05, k)); B.foreR.rotation.set(lerp(-0.3, 0, k), 0, 0);
      B.armL.rotation.set(lerp(-0.4, 0.1, k), 0, lerp(0.55, 0.12, k)); B.foreL.rotation.set(lerp(-0.3, -0.1, k), 0, 0);
      B.legL.rotation.set(lerp(0.15, 0.05, k) + w, 0, 0.03); B.legR.rotation.set(lerp(-0.1, 0.08, k) - w, 0, -0.03);
      B.shinL.rotation.set(lerp(0.35, 0.05, k), 0, 0); B.shinR.rotation.set(lerp(0.2, 0.12, k), 0, 0);
      B.footL.rotation.x = 0.6 * k; B.footR.rotation.x = 0.6 * k;
      this.curl('R', 1.3); this.curl('L', 0.3 + 0.5 * (1 - k));
      return;
    }
    if (this.inWater) {
      // front crawl: alternating arm strokes, flutter kick, head turning to breathe
      this.swimPhase += dt * (2 + sp);
      const s = Math.sin(this.swimPhase), c = Math.cos(this.swimPhase);
      m.rotation.x = 1.25;
      m.position.y = this.pos.y + 0.9;
      B.spine.rotation.set(-0.15, s * 0.12, 0); B.chest.rotation.set(-0.1, s * 0.15, 0);
      B.neck.rotation.set(-0.45, 0, 0); B.head.rotation.set(-0.4, Math.max(0, c) * 0.6 * (sp > 0.5 ? 1 : 0.2), 0);
      B.armL.rotation.set(-2.2 + s * 1.3, 0, 0.3); B.armR.rotation.set(-2.2 - s * 1.3, 0, -0.3);
      B.foreL.rotation.set(-0.3 - Math.max(0, c) * 0.5, 0, 0); B.foreR.rotation.set(-0.3 - Math.max(0, -c) * 0.5, 0, 0);
      const k = Math.sin(this.swimPhase * 2.5);
      B.legL.rotation.set(k * 0.3, 0, 0); B.legR.rotation.set(-k * 0.3, 0, 0);
      B.shinL.rotation.set(0.25 + Math.max(0, k) * 0.3, 0, 0); B.shinR.rotation.set(0.25 + Math.max(0, -k) * 0.3, 0, 0);
      B.footL.rotation.x = 0.8; B.footR.rotation.x = 0.8;
      this.curl('L', 0.15); this.curl('R', 0.15);
      return;
    }

    // sitting on a bench, a café chair or at the bus stop; sunbathing on a towel; kneeling
    if (this.act === 'sit' && sp < 0.4 && this.grounded) { this.sitPose(dt); this.headLook(dt); return; }
    if (this.act === 'sunbathe' && sp < 0.4) { this.sunPose(); return; }
    if (this.act === 'kneel' && sp < 0.6) { this.kneelPose(); this.headLook(dt); return; }

    // ---- gait: walk / run with pelvis and shoulder counter-rotation, knee, ankle and toe action
    const yr = wrapA(this.yaw - (this._py ?? this.yaw)) / Math.max(dt, 1e-3);
    this._py = this.yaw;
    this.lean = damp(this.lean || 0, clamp(-yr * sp * 0.012, -0.22, 0.22), 8, dt);
    m.rotation.z = this.lean;
    if (this.grounded && !this._wasGrounded && this._airVy < -6) this.landK = Math.min(1, -this._airVy / 18);
    this._wasGrounded = this.grounded; if (!this.grounded) this._airVy = this.vel.y;
    this.landK = Math.max(0, (this.landK || 0) - dt * 4);
    const run = clamp((sp - 2.4) / 3, 0, 1);
    const stride = lerp(1.25, 2.3, run) * (this.child ? 0.65 : this.senior ? 0.85 : 1);
    this.animPhase += (sp / stride) * Math.PI * 2 * dt * (this.grounded ? 1 : 0.2);
    if (this.isPlayer && this.grounded && sp > 1) {
      const stepI = Math.floor(this.animPhase / Math.PI);
      if (stepI !== this._stepI) { this._stepI = stepI; if (G.audio) G.audio.footstep(run > 0.5); }
    }
    const amp = clamp(sp / 1.4, 0, 1) * lerp(0.55, 0.95, run) * (this.senior ? 0.8 : 1);
    const s = Math.sin(this.animPhase), c = Math.cos(this.animPhase);
    const t = G.time + this.animPhase * 0.3;
    const idle = 1 - clamp(sp / 0.6, 0, 1);
    const breathe = Math.sin(t * (1.6 + run * 2)) * (0.015 + run * 0.02);
    const air = this.grounded ? 0 : 1;
    const sway = this.female ? 1.6 : 1;
    // pelvis: bob, roll toward the stance leg, yaw with the stepping leg; weight shift when idle
    const shift = Math.sin(t * 0.35) * idle;
    B.hips.position.y = HY + (Math.abs(c) - 0.6) * 0.06 * amp - run * 0.035 - (this.idleStyle === 3 ? 0.012 * idle : 0);
    B.hips.position.x = shift * 0.018;
    B.hips.rotation.set(0, s * 0.13 * amp * sway * 0.8, c * 0.045 * amp * sway + shift * 0.03);
    // spine leans into a run, chest counter-rotates against the hips, breathing
    const stoop = this.senior ? 0.16 : 0;
    B.spine.rotation.set(run * 0.2 + stoop + this.flinch * -0.25, -s * 0.07 * amp, -c * 0.02 * amp * sway);
    B.chest.rotation.set(run * 0.08 + breathe, -s * 0.11 * amp, 0);
    B.neck.rotation.set(-run * 0.12 + (this.senior ? 0.14 : 0), s * 0.06 * amp, 0);
    B.head.rotation.set(-run * 0.08 - (this.senior ? 0.1 : 0), s * 0.04 * amp, 0);
    // legs: hip swing, knee flex in the swing phase, ankle roll, toe-off
    let lL = -s * amp * 0.9, lR = s * amp * 0.9;
    let kL = Math.max(0, c) * amp * 1.35 + 0.06 + Math.max(0, -s) * 0.08 * amp, kR = Math.max(0, -c) * amp * 1.35 + 0.06 + Math.max(0, s) * 0.08 * amp;
    if (idle > 0.5 && this.idleStyle === 3) { kL += 0.12 * idle; lL -= 0.04; }
    if (air) { lL = -0.65; lR = 0.25; kL = 1.05; kR = 0.65; }
    B.legL.rotation.set(lL, 0, 0.02 - (this.female ? 0.02 : 0)); B.legR.rotation.set(lR, 0, -0.02 + (this.female ? 0.02 : 0));
    B.shinL.rotation.set(kL, 0, 0); B.shinR.rotation.set(kR, 0, 0);
    const ankL = Math.cos(this.animPhase + 0.7), ankR = -ankL;
    B.footL.rotation.x = air ? 0.5 : -lL * 0.35 - kL * 0.35 + ankL * 0.22 * amp; B.footR.rotation.x = air ? 0.35 : -lR * 0.35 - kR * 0.35 + ankR * 0.22 * amp;
    B.toeL.rotation.x = Math.max(0, -ankL) * 0.45 * amp; B.toeR.rotation.x = Math.max(0, -ankR) * 0.45 * amp;
    // arms: swing opposite the legs, elbows bend more on the forward swing and when running, hands relax / clench
    const aswing = amp * (this.female ? 0.7 : 0.85);
    B.clavL.rotation.set(s * 0.04 * amp, 0, 0); B.clavR.rotation.set(-s * 0.04 * amp, 0, 0);
    let aL = s * aswing, aR = -s * aswing;
    B.armL.rotation.set(aL, 0, 0.07 + run * 0.12 - (this.female ? 0.02 : 0)); B.armR.rotation.set(aR, 0, -0.07 - run * 0.12 + (this.female ? 0.02 : 0));
    B.foreL.rotation.set(-0.18 - run * 1.15 - Math.max(0, -aL) * 0.4, 0, 0); B.foreR.rotation.set(-0.18 - run * 1.15 - Math.max(0, -aR) * 0.4, 0, 0);
    B.handL.rotation.set(0, 0, 0.06); B.handR.rotation.set(0, 0, -0.06);
    this.curl('L', lerp(0.35, 1.15, run)); this.curl('R', lerp(0.35, 1.15, run));
    // standing still: one of a few natural idles
    if (idle > 0.05 && !this.act && this.aim < 0.1 && !this.weaponHeld()) {
      const k = idle;
      if (this.idleStyle === 1) { // hands in pockets
        B.armL.rotation.set(lerp(aL, 0.12, k), 0, lerp(0.07, 0.16, k)); B.armR.rotation.set(lerp(aR, 0.12, k), 0, lerp(-0.07, -0.16, k));
        B.foreL.rotation.x = lerp(-0.18, -0.55, k); B.foreR.rotation.x = lerp(-0.18, -0.55, k);
        B.handL.rotation.z = lerp(0.06, -0.5, k); B.handR.rotation.z = lerp(-0.06, 0.5, k);
      } else if (this.idleStyle === 2) { // hands clasped behind the back
        B.armL.rotation.set(lerp(aL, 0.35, k), 0, lerp(0.07, -0.08, k)); B.armR.rotation.set(lerp(aR, 0.35, k), 0, lerp(-0.07, 0.08, k));
        B.foreL.rotation.set(lerp(-0.18, -0.9, k), 0, lerp(0, 0.6, k)); B.foreR.rotation.set(lerp(-0.18, -0.9, k), 0, lerp(0, -0.6, k));
      } else {
        B.armL.rotation.z += Math.sin(t * 0.7) * 0.02 * k; B.armR.rotation.z -= Math.sin(t * 0.8 + 1) * 0.02 * k;
      }
    }

    // aiming overlay: steady stance, both hands on longer guns
    if (this.aim > 0.01) {
      const a = this.aim, p = this.aimPitch;
      B.armR.rotation.x = lerp(B.armR.rotation.x, -Math.PI / 2 - p, a);
      B.armR.rotation.z = lerp(B.armR.rotation.z, this.twoHand ? -0.05 : 0.12, a);
      B.foreR.rotation.x = lerp(B.foreR.rotation.x, this.twoHand ? -0.15 : 0, a);
      B.spine.rotation.y = lerp(B.spine.rotation.y, this.twoHand ? 0.25 : 0.1, a);
      B.chest.rotation.y = lerp(B.chest.rotation.y, this.twoHand ? 0.1 : 0.05, a);
      B.head.rotation.y = lerp(B.head.rotation.y, this.twoHand ? -0.3 : -0.12, a);
      if (this.twoHand) {
        B.armL.rotation.x = lerp(B.armL.rotation.x, -1.25 - p, a);
        B.armL.rotation.z = lerp(B.armL.rotation.z, -0.55, a);
        B.foreL.rotation.x = lerp(B.foreL.rotation.x, -0.7, a);
      }
      this.setMood('anger', 0.5);
    }
    if (this.weaponHeld()) { this.curl('R', 1.25, 0.9); if (this.twoHand && this.aim > 0.3) this.curl('L', 1.0); }
    // landing: knees give a little
    if (this.landK > 0) { B.hips.position.y -= this.landK * 0.16; B.shinL.rotation.x += this.landK * 0.6; B.shinR.rotation.x += this.landK * 0.6; B.legL.rotation.x -= this.landK * 0.3; B.legR.rotation.x -= this.landK * 0.3; B.spine.rotation.x += this.landK * 0.25; B.footL.rotation.x -= this.landK * 0.3; B.footR.rotation.x -= this.landK * 0.3; }
    // getting out of a car: rise from a crouch
    if (this.exitAnim > 0) { const k = this.exitAnim / 0.45; B.hips.position.y -= k * 0.3; B.legL.rotation.x -= k * 0.9; B.legR.rotation.x -= k * 0.6; B.shinL.rotation.x += k * 1.2; B.shinR.rotation.x += k * 1.0; B.spine.rotation.x += k * 0.45; }
    // everyday activities layered on top of standing / walking
    this.actOverlay(sp, t);
    // fleeing in panic: hands up by the head now and then, looking back over the shoulder
    if (this.ai && this.ai.state === 'flee' && run > 0.5) {
      const k = 0.5 + 0.5 * Math.sin(t * 1.3);
      B.armL.rotation.x = lerp(B.armL.rotation.x, -2.4, k * 0.5); B.foreL.rotation.x = lerp(B.foreL.rotation.x, -1.6, k * 0.5);
      if (Math.sin(t * 0.9) > 0.6) B.neck.rotation.y = 0.7 * Math.sign(Math.sin(this.animPhase * 0.1 + 1));
      this.curl('L', 0.2);
    }
    this.headLook(dt);
    // punch overlay
    if (this.punchT >= 0) {
      this.punchT += dt;
      const k = this.punchT / 0.32;
      if (k >= 1) this.punchT = -1;
      else {
        const e = Math.sin(k * Math.PI);
        B.armR.rotation.x = lerp(B.armR.rotation.x, -1.55, e);
        B.armR.rotation.z = lerp(B.armR.rotation.z, 0.25, e);
        B.foreR.rotation.x = lerp(-1.6, -0.1, e);
        B.spine.rotation.y = -0.45 * e; B.chest.rotation.y = -0.2 * e;
        B.armL.rotation.x = -0.9; B.foreL.rotation.x = -1.6;
        this.curl('R', 1.4); this.curl('L', 1.3);
      }
    }
    // a hit: the body twists away for a moment
    if (this.flinch > 0.05) { B.chest.rotation.x -= this.flinch * 0.2; B.neck.rotation.x -= this.flinch * 0.25; B.chest.rotation.z += this.flinch * 0.1 * (this.flinchSide || 1); }
  }

  weaponHeld() { return this.weaponObj && this.weaponId && this.weaponId !== 'fists'; }
  resetPose() {
    const B = this.bones;
    B.chest.rotation.set(0, 0, 0); B.neck.rotation.set(0, 0, 0); B.hips.rotation.set(0, 0, 0); B.hips.position.x = 0;
    B.clavL.rotation.set(0, 0, 0); B.clavR.rotation.set(0, 0, 0); B.handL.rotation.set(0, 0, 0); B.handR.rotation.set(0, 0, 0);
    B.footL.rotation.set(0, 0, 0); B.footR.rotation.set(0, 0, 0); B.toeL.rotation.set(0, 0, 0); B.toeR.rotation.set(0, 0, 0);
  }
  // fingers curl toward the palm (0 open … 1.5 fist); thumb separately
  curl(side, amt, thumb = amt * 0.7) {
    // (bone lists are resolved once per character: this runs several times per person per frame)
    if (!this._fing) {
      const B = this.bones, list = (s) => FING.map((f) => [B[f + s + '1'], B[f + s + '2'], B[f + s + '3'], f === 'index' ? 0.85 : f === 'pinky' ? 1.12 : 1]);
      this._fing = { L: list('L'), R: list('R'), tL: [B.thumbL1, B.thumbL2, B.thumbL3], tR: [B.thumbR1, B.thumbR2, B.thumbR3] };
    }
    const L = side === 'L', F = L ? this._fing.L : this._fing.R, T = L ? this._fing.tL : this._fing.tR, sg = L ? -1 : 1;
    for (let i = 0; i < F.length; i++) { const f = F[i], a = sg * amt * f[3]; f[0].rotation.z = a * 0.75; f[1].rotation.z = a * 1.05; f[2].rotation.z = a * 0.7; }
    T[0].rotation.set(0, 0, sg * thumb * 0.35); T[1].rotation.z = sg * thumb * 0.5; T[2].rotation.z = sg * thumb * 0.45;
  }
  actOverlay(sp, t) {
    const B = this.bones, act = this.act;
    // props follow the activity
    const want = act === 'phone' ? 'phone' : act === 'drink' ? 'cup' : this.umbrella ? 'umbrella' : null;
    if (want !== this.propKind && (!this.propLock)) this.setProp(want);
    if (this.umbrella && act !== 'phone') {
      B.armL.rotation.set(-1.25, 0, 0.35); B.foreL.rotation.set(-1.45, 0, 0.1); B.handL.rotation.set(0, 0, -0.2); this.curl('L', 1.3);
    }
    if (act === 'talk' && sp < 0.8) {
      const g = Math.sin(t * 2.3 + this.animPhase), g2 = Math.sin(t * 1.7 + this.animPhase * 1.3);
      B.armR.rotation.set(-0.45 + g * 0.35, 0, -0.25); B.foreR.rotation.set(-1.05 + g * 0.3, 0, 0);
      if (!this.umbrella) { B.armL.rotation.set(-0.2 + g2 * 0.2, 0, 0.15); B.foreL.rotation.set(-0.5 + g2 * 0.25, 0, 0); }
      B.handR.rotation.set(0, 0, -0.4 + g * 0.3);
      this.curl('R', 0.25 + 0.2 * g); this.curl('L', 0.3);
      B.head.rotation.x += Math.sin(t * 3.1 + this.animPhase) * 0.06;
    } else if (act === 'phone') {
      B.armR.rotation.set(-2.2, 0, -0.55); B.foreR.rotation.set(-2.2, 0, 0); B.handR.rotation.set(0, 0, 0.3); B.head.rotation.z = 0.12;
      this.curl('R', 0.9);
    } else if (act === 'drink') {
      const k = Math.max(0, Math.sin(t * 0.8));
      B.armR.rotation.set(lerp(-0.5, -1.0, k), 0, -0.25); B.foreR.rotation.set(lerp(-1.2, -2.1, k), 0, 0); this.curl('R', 0.9);
      B.head.rotation.x -= k * 0.15;
    } else if (act === 'spray' && sp < 0.6) {
      // fire hose held in both hands
      const w = Math.sin(t * 1.3 + this.animPhase) * 0.06;
      B.spine.rotation.x = 0.12; B.armR.rotation.set(-1.32 + w, 0, -0.18); B.foreR.rotation.set(-0.25, 0, 0);
      B.armL.rotation.set(-1.1 + w, 0, 0.42); B.foreL.rotation.set(-0.55, 0, 0);
      B.legL.rotation.x = -0.28; B.legR.rotation.x = 0.22; B.shinL.rotation.x = 0.2; B.shinR.rotation.x = 0.12;
      this.curl('R', 1.3); this.curl('L', 1.3);
    } else if (act === 'pump' && sp < 0.5) {
      // holding the fuel nozzle in the tank, other hand on the hip
      B.armR.rotation.set(-0.85, 0, -0.12); B.foreR.rotation.set(-0.25, 0, 0); this.curl('R', 1.2);
      B.armL.rotation.set(-0.15, 0, 0.55); B.foreL.rotation.set(-1.35, 0, 0); B.handL.rotation.z = -0.4;
      B.head.rotation.x += 0.18;
    } else if (act === 'watch' && sp < 0.5) {
      // curious onlooker: hands on hips or a hand at the mouth
      if (this.idleStyle % 2) { B.armL.rotation.set(-0.1, 0, 0.6); B.foreL.rotation.set(-1.4, 0, 0); B.armR.rotation.set(-0.1, 0, -0.6); B.foreR.rotation.set(-1.4, 0, 0); }
      else { B.armR.rotation.set(-1.4, 0, -0.3); B.foreR.rotation.set(-2.1, 0, 0); this.curl('R', 0.6); }
    } else if ((act === 'wait' || act === 'look') && sp < 0.5) {
      // arms crossed, looking around
      B.armL.rotation.set(-0.75, 0, -0.45); B.foreL.rotation.set(-1.5, 0, 0); B.armR.rotation.set(-0.75, 0, 0.45); B.foreR.rotation.set(-1.5, 0, 0);
      B.neck.rotation.y = Math.sin(t * 0.45 + this.animPhase) * 0.5;
    }
  }

  // eyes blink at irregular intervals and dart around, the mouth moves while talking, emotions show on the face
  // mood follows what the person is going through (cheap, runs at any distance); face() shows it up close
  updateMood(dt) {
    if (!this.alive) return;
    this.moodT -= dt;
    if (this.moodT > 0) return;
    const st = this.ai && this.ai.state;
    this.mood = st === 'flee' ? 'fear' : st === 'fight' ? 'anger' : this.act === 'talk' || (this.act === 'sit' && this.actVar === 2) ? 'happy' : this.health < this.maxHealth * 0.4 ? 'sad' : 'neutral';
  }

  face(dt) {
    const B = this.bones;
    if (!this.alive) return;
    const mood = this.mood;
    const E = MOODS[mood] || MOODS.neutral, X = this.expr, k = Math.min(1, dt * 6);
    for (const key in X) X[key] += (E[key] - X[key]) * k;
    // blink: random gaps, sometimes a double blink
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinkK = 1; this.blinkT = Math.random() < 0.15 ? 0.25 : 1.5 + Math.random() * 5; }
    this.blinkK = Math.max(0, this.blinkK - dt * 7);
    const blink = this.blinkK > 0 ? Math.sin(this.blinkK * Math.PI) : 0;
    // gaze: small saccades around the look target
    this.saccT -= dt;
    if (this.saccT <= 0) { this.saccT = 0.4 + Math.random() * 1.8; this.gazeX = (Math.random() - 0.5) * 0.25; this.gazeY = (Math.random() - 0.5) * 0.12; }
    const ey = clamp((this.eyeYaw || 0) + this.gazeX, -0.45, 0.45), ex = clamp(this.gazeY, -0.25, 0.25);
    B.eyeL.rotation.set(ex, ey, 0); B.eyeR.rotation.set(ex, ey, 0);
    const lid = clamp(X.lid + blink * 1.05 + ex * 0.4, -0.3, 1.1);
    B.lidL.rotation.x = lid; B.lidR.rotation.x = lid;
    // brows
    const R = this.faceRest;
    B.browL.position.y = R.browL.y + X.bu; B.browR.position.y = R.browR.y + X.bu;
    B.browL.rotation.z = -X.bf * 0.5; B.browR.rotation.z = X.bf * 0.5;
    // talking: syllable-like jaw motion with short pauses
    const talking = this.act === 'talk' || (this.talking || 0) > 0 || (this.act === 'phone' && Math.sin(G.time * 0.6 + this.animPhase * 3) > 0.1);
    if (this.talking > 0) this.talking -= dt;
    let syl = 0;
    if (talking) { const tt = G.time * 9 + this.animPhase * 7; syl = Math.max(0, Math.sin(tt) * Math.sin(tt * 0.37 + 1.3)) * (Math.sin(G.time * 1.3 + this.animPhase) > -0.5 ? 1 : 0); }
    B.jaw.rotation.x = X.jaw + syl * 0.13;
    const cw = X.cw - syl * 0.002;
    B.mouthL.position.set(R.mouthL.x + cw, R.mouthL.y + X.cu, R.mouthL.z); B.mouthR.position.set(R.mouthR.x - cw, R.mouthR.y + X.cu, R.mouthR.z);
  }
  // heads (and eyes) turn toward something interesting (the player close by, a partner in conversation)
  headLook(dt) {
    const B = this.bones, t = this.lookTarget;
    let want = 0, pitch = 0;
    if (t && this.alive && !this.fall) {
      want = clamp(wrapA(Math.atan2(t.x - this.pos.x, t.z - this.pos.z) - this.yaw), -1.3, 1.3);
      const dy = (t.y || 0) + 1.6 - (this.pos.y + 1.6), d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z) || 1;
      pitch = clamp(-Math.atan2(dy, d), -0.4, 0.4);
    }
    this.headYaw = damp(this.headYaw || 0, want, 5, dt);
    this.headPitch = damp(this.headPitch || 0, pitch, 4, dt);
    const hy = clamp(this.headYaw, -1.0, 1.0);
    B.neck.rotation.y += hy * 0.45; B.head.rotation.y += hy * 0.55; B.head.rotation.x += this.headPitch * 0.6;
    this.eyeYaw = (this.headYaw - hy) * 0.8;
  }
  sitPose(dt) {
    const B = this.bones, m = this.mesh;
    m.rotation.z = 0;
    const t = G.time + this.animPhase;
    B.hips.position.y = 0.59;
    B.spine.rotation.set(-0.04, 0, 0); B.chest.rotation.set(Math.sin(t * 1.6) * 0.012, 0, 0);
    B.head.rotation.set(0.04, 0, 0);
    B.legL.rotation.set(-1.5, 0, 0.1); B.legR.rotation.set(-1.5, 0, -0.1);
    B.shinL.rotation.set(1.5, 0, 0); B.shinR.rotation.set(1.5, 0, 0);
    B.footL.rotation.x = 0.05; B.footR.rotation.x = 0.05;
    const v = this.actVar || 0;
    if (v === 1) { B.armR.rotation.set(-2.2, 0, -0.55); B.foreR.rotation.set(-2.2, 0, 0); B.armL.rotation.set(-0.45, 0, 0.12); B.foreL.rotation.set(-0.8, 0, 0); this.curl('R', 0.9); if (!this.propLock) this.setProp('phone'); } // on the phone
    else if (v === 2) { const g = Math.sin(t * 2); B.armR.rotation.set(-0.7 + g * 0.25, 0, -0.2); B.foreR.rotation.set(-1.0, 0, 0); B.armL.rotation.set(-0.5, 0, 0.12); B.foreL.rotation.set(-0.8, 0, 0); this.curl('R', 0.3 + g * 0.2); this.curl('L', 0.4); if (!this.propLock) this.setProp(null); } // chatting
    else if (v === 3) { const k = Math.max(0, Math.sin(t * 0.7)) ** 2; B.armR.rotation.set(lerp(-0.6, -1.15, k), 0, -0.25); B.foreR.rotation.set(lerp(-1.1, -2.15, k), 0, 0); B.head.rotation.x -= k * 0.12; B.armL.rotation.set(-0.5, 0, 0.12); B.foreL.rotation.set(-0.8, 0, 0); this.curl('R', 0.9); if (!this.propLock) this.setProp('cup'); } // drinking coffee
    else if (v === 4) { const k = Math.max(0, Math.sin(t * 1.4)); B.armR.rotation.set(lerp(-0.55, -0.95, k), 0, -0.2); B.foreR.rotation.set(lerp(-1.0, -1.9, k), 0, 0); B.armL.rotation.set(-0.55, 0, 0.15); B.foreL.rotation.set(-0.9, 0, 0); B.spine.rotation.x = 0.12; this.curl('R', 0.8); this.curl('L', 0.6); this.talking = k > 0.9 ? 0.2 : this.talking; } // eating
    else { B.armL.rotation.set(-0.5, 0, 0.12); B.armR.rotation.set(-0.5, 0, -0.12); B.foreL.rotation.set(-0.75, 0, 0); B.foreR.rotation.set(-0.75, 0, 0); this.curl('L', 0.45); this.curl('R', 0.45); if (!this.propLock) this.setProp(null); }
    void dt;
  }

  // lying on the back on a beach towel, hands behind the head, one knee up
  sunPose() {
    const B = this.bones, m = this.mesh;
    m.rotation.order = 'YXZ';
    m.rotation.set(-(Math.PI / 2 - 0.05), this.yaw, 0);
    m.position.y = this.pos.y + 0.16;
    B.hips.position.y = HY;
    B.spine.rotation.set(0, 0, 0); B.head.rotation.set(-0.25, Math.sin(G.time * 0.2 + this.animPhase) * 0.2, 0);
    B.armL.rotation.set(-2.75, 0, 0.75); B.foreL.rotation.set(-1.9, 0, 0);
    B.armR.rotation.set(-2.75, 0, -0.75); B.foreR.rotation.set(-1.9, 0, 0);
    const k = this.actVar === 1 ? 1 : 0;
    B.legL.rotation.set(-0.75 * k, 0, 0.05); B.shinL.rotation.set(1.4 * k, 0, 0);
    B.legR.rotation.set(0, 0, -0.08); B.shinR.rotation.set(0.05, 0, 0);
    B.footL.rotation.x = 0.4; B.footR.rotation.x = 0.6;
    B.lidL.rotation.x = 0.85; B.lidR.rotation.x = 0.85;
  }
  // down on one knee next to someone on the ground (paramedics): chest compressions
  kneelPose() {
    const B = this.bones, m = this.mesh;
    m.rotation.z = 0;
    const p = Math.sin(G.time * 9 + this.animPhase);
    B.hips.position.y = 0.56;
    B.spine.rotation.set(0.5 + p * 0.05, 0, 0); B.head.rotation.set(0.35, 0, 0);
    B.legL.rotation.set(-1.45, 0, 0.12); B.shinL.rotation.set(1.45, 0, 0);
    B.legR.rotation.set(0.05, 0, -0.1); B.shinR.rotation.set(1.6, 0, 0); B.footR.rotation.x = 0.9;
    B.armL.rotation.set(-0.95 + p * 0.12, 0, 0.18); B.foreL.rotation.set(-0.35, 0, 0);
    B.armR.rotation.set(-0.95 + p * 0.12, 0, -0.18); B.foreR.rotation.set(-0.35, 0, 0);
    this.curl('L', 0.2); this.curl('R', 0.2);
    this.mood = 'sad';
  }
  // ducking into a car through the driver's door
  enterPose(dt, v) {
    const m = this.mesh, B = this.bones, a = this.enterAnim;
    a.t += dt;
    const k = clamp(a.t / 0.55, 0, 1), e = k * k * (3 - 2 * k);
    const d = v.doorPos(a.side || 1);
    m.visible = true;
    m.position.set(lerp(d.x, v.pos.x, e * 0.55), lerp(v.pos.y, v.pos.y + 0.1, e), lerp(d.z, v.pos.z, e * 0.55));
    m.rotation.set(0, v.yaw + Math.PI / 2 * (1 - e) * (a.side || 1), 0);
    this.resetPose();
    B.hips.position.y = HY - e * 0.38;
    B.spine.rotation.set(0.5 * e, 0, 0); B.neck.rotation.set(0.3 * e, 0, 0);
    B.legL.rotation.set(-1.2 * e, 0, 0); B.legR.rotation.set(-0.9 * e, 0, 0);
    B.shinL.rotation.set(1.3 * e, 0, 0); B.shinR.rotation.set(1.1 * e, 0, 0);
    B.armL.rotation.set(-0.9 * e, 0, 0.2); B.armR.rotation.set(-0.6 * e, 0, -0.2);
    this.curl('L', 0.8); this.curl('R', 0.8);
    if (k >= 1) m.visible = !!(v.tp && v.tp.seat);
  }

  // astride a motorcycle or a jet ski: seated on the saddle, hands on the bars, leaning with the machine
  ridePose(v, seat) {
    const m = this.mesh, B = this.bones;
    m.visible = this.visible;
    _rv.set(0, seat.y - 0.86, seat.z).applyMatrix4(v.mesh.matrix);
    m.position.copy(_rv);
    m.quaternion.copy(v.mesh.quaternion);
    this.resetPose();
    const L = seat.lean || 0.3, R = seat.reach || -1.2;
    const k = clamp(Math.abs(v.speed) / 30, 0, 1) * 0.12;
    B.hips.position.y = HY;
    B.spine.rotation.set(L + k, 0, 0);
    B.head.rotation.set(-(L + k) * 0.85, 0, 0);
    if (seat.pedal) {
      // pedalling: the cranks turn with the rear wheel
      const ph = (v.wheelSpin || 0) * 0.55;
      B.legL.rotation.set(-0.95 + Math.sin(ph) * 0.42, 0, 0.08); B.legR.rotation.set(-0.95 - Math.sin(ph) * 0.42, 0, -0.08);
      B.shinL.rotation.set(1.05 + Math.cos(ph) * 0.4, 0, 0); B.shinR.rotation.set(1.05 - Math.cos(ph) * 0.4, 0, 0);
      B.footL.rotation.x = -0.2 + Math.cos(ph) * 0.2; B.footR.rotation.x = -0.2 - Math.cos(ph) * 0.2;
    } else {
      B.legL.rotation.set(-1.3, 0, 0.26); B.legR.rotation.set(-1.3, 0, -0.26);
      B.shinL.rotation.set(1.45, 0, 0); B.shinR.rotation.set(1.45, 0, 0);
    }
    B.armL.rotation.set(R, 0, 0.2); B.armR.rotation.set(R, 0, -0.2);
    B.foreL.rotation.set(-0.3, 0, 0); B.foreR.rotation.set(-0.3, 0, 0);
    this.curl('L', 1.2); this.curl('R', 1.2);
  }

  // swap clothes: rebuild the geometry on the same skeleton; superhero outfits get a cape
  setLook(look) {
    if (this.body3) {
      // a new outfit: another template on the same character (position, state and props are kept)
      const tplId = pickTemplate(look, look.ctx || {});
      if (tplId && tplId !== this.body3.id) {
        const vis = this.mesh.visible, parent = this.mesh.parent;
        const keepW = this.weaponId; this.setWeapon(null); const keepP = this.propKind; this.setProp(null);
        if (parent) parent.remove(this.mesh);
        this.body3.dispose();
        const sc = this.isPlayer ? this.body3.scale : look.scale || targetHeight(tplId) / H3.tpl.get(tplId).height;
        this.body3 = new Body3(this, tplId, { scale: sc, tint: look.tint, lod: 0 });
        this.mesh = this.body3.root; this.hand = this.body3.hand; this.handL = this.body3.handL; this.mesh.visible = vis;
        if (parent) parent.add(this.mesh);
        if (keepW) this.setWeapon(keepW); if (keepP) this.setProp(keepP);
      } else if (look.tint) this.body3.tint(look.tint);
      if (this.isPlayer) this.body3.applyLook(look);
      this.look = { ...normalizeLook(look), tpl: this.body3.id };
      return;
    }
    const L = normalizeLook({ ...look, scale: look.scale || this.look.scale, gender: look.gender || this.look.gender, build: look.build || this.look.build });
    const g0 = this.geo0 || this.isPlayer ? buildHumanGeometry(L, 0) : null, g1 = buildHumanGeometry(L, 1);
    if (this.geo0) this.geo0.dispose(); this.geo1.dispose();
    this.geo0 = g0; this.geo1 = g1;
    if (!g0) this.lod = 1;
    this.mesh.geometry = this.lod ? g1 : g0; this.mesh.material = humanMaterial(this.lod);
    this.mesh.scale.setScalar(L.scale || 1);
    this.look = L;
    this.female = L.gender === 'f';
    if (this.cape) { this.chestA.remove(this.cape); this.cape.geometry.dispose(); this.cape.material.dispose(); this.cape = null; }
    if (L.cape) {
      const g = new THREE.PlaneGeometry(0.56, 1.2, 1, 6).translate(0, -0.6, 0);
      const cape = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: L.cape, side: THREE.DoubleSide }));
      cape.position.set(0, 0.17, -0.13);
      cape.castShadow = true;
      this.chestA.add(cape);
      this.cape = cape;
    }
  }

  dispose(scene) {
    this.removed = true; // (gone from the world: lists that still hold it must let go — see life.updateGroups)
    scene.remove(this.mesh);
    if (this.body3) { if (this.propObj) disposeProp(this.propObj); this.body3.dispose(); return; }
    if (this.geo0) this.geo0.dispose(); this.geo1.dispose();
    if (this.propObj) disposeProp(this.propObj);
    if (this.cape) { this.cape.geometry.dispose(); this.cape.material.dispose(); }
    this.mesh.skeleton.dispose();
  }
}
