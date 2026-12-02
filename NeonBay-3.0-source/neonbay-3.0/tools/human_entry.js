// Stand-alone viewer for the procedural humans (QA screenshots)
import * as THREE from 'three';
import { createHuman, HUMAN_REST } from '../src/human.js';
const q = new URLSearchParams(location.search);
const view = q.get('view') || 'line';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
document.body.style.margin = 0; document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#8fb3d9');
scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x6b5a48, 1.2));
const sun = new THREE.DirectionalLight(0xfff1dd, 2.6); sun.position.set(3, 6, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -6; sun.shadow.camera.right = 6; sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -1; scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshLambertMaterial({ color: '#9a9a96' })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const looks = [
  { gender: 'm', build: 'average', skin: '#e0ac85', hair: '#2a1d14', hairStyle: 'short', top: 'tee', shirt: '#2a9d8f', bottom: 'jeans', pants: '#2d4a73', shoes: '#f4f4f4', shoeStyle: 'sneakers', eye: '#4b3621', watch: '#222222' },
  { gender: 'f', build: 'slim', skin: '#f1c7a1', hair: '#7a3b1a', hairStyle: 'long', top: 'blouse', shirt: '#e8d4f0', bottom: 'skirt', pants: '#1d3557', shoes: '#7a1f1f', shoeStyle: 'heels', eye: '#3a6ea5', earrings: '#d4af37', necklace: '#d4af37' },
  { gender: 'm', build: 'athletic', skin: '#7a4a2c', hair: '#111111', hairStyle: 'buzz', top: 'suit', shirt: '#f2f2f2', jacket: '#1f2430', tie: '#8c1c13', bottom: 'pants', pants: '#1f2430', shoes: '#111111', shoeStyle: 'dress', beard: '#111111', beardStyle: 'stubble' },
  { gender: 'f', build: 'average', skin: '#a66d47', hair: '#1c1410', hairStyle: 'ponytail', top: 'tank', shirt: '#ff4d6d', bottom: 'leggings', pants: '#222222', shoes: '#ffffff', shoeStyle: 'sneakers', headphones: '#eeeeee' },
  { gender: 'm', age: 'senior', build: 'heavy', skin: '#f5d5b8', hair: '#d8d8d8', hairStyle: 'balding', top: 'shirt', shirt: '#9fc5e8', bottom: 'pants', pants: '#6b705c', shoes: '#5c4033', shoeStyle: 'dress', glasses: '#3b2a1a', glassesStyle: 'reading', beard: '#e0e0e0', beardStyle: 'full', belt: '#3a2a1a' },
  { gender: 'm', build: 'average', skin: '#c68a62', hair: '#3b2414', hairStyle: 'curly', top: 'hoodie', shirt: '#4a4e69', bottom: 'shorts', pants: '#6b705c', shoes: '#333333', shoeStyle: 'sneakers', hat: 'cap', cap: '#c1121f', backpack: '#1d3557' },
  { gender: 'f', age: 'senior', build: 'average', skin: '#e9c2a6', hair: '#cfcfcf', hairStyle: 'bob', top: 'sweater', shirt: '#b5838d', bottom: 'skirt', pants: '#3d405b', shoes: '#3a2a1a', shoeStyle: 'dress', glasses: '#222222', bag: '#5c4033' },
  { gender: 'm', build: 'slim', skin: '#5a3520', hair: '#0e0e0e', hairStyle: 'afro', top: 'swim', bottom: 'trunks', pants: '#25b5ff', shoes: '#ffffff', shoeStyle: 'flipflops', glasses: '#111111', glassesStyle: 'sun' },
];
const hs = [];
looks.forEach((L, i) => {
  const h = createHuman(L);
  const s = L.age === 'senior' ? 0.97 : L.gender === 'f' ? 0.95 : 1.02;
  h.mesh.scale.setScalar(s);
  h.mesh.position.set((i - (looks.length - 1) / 2) * 0.75, 0, 0);
  // relaxed stance: arms slightly out, elbows bent a touch, fingers curled
  const B = h.bones;
  B.armL.rotation.z = 0.08; B.armR.rotation.z = -0.08; B.foreL.rotation.x = -0.15; B.foreR.rotation.x = -0.15;
  for (const s2 of ['L', 'R']) for (const f of ['index', 'mid', 'ring', 'pinky']) for (let k = 1; k <= 3; k++) B[f + s2 + k].rotation.z = (s2 === 'L' ? -1 : 1) * 0.25;
  if (L.age === 'senior') { B.spine.rotation.x = 0.1; B.neck.rotation.x = 0.12; }
  if (q.get('pose') === 'walk') { B.legL.rotation.x = -0.45; B.shinL.rotation.x = 0.3; B.legR.rotation.x = 0.35; B.shinR.rotation.x = 0.55; B.armL.rotation.x = 0.4; B.armR.rotation.x = -0.4; B.foreR.rotation.x = -0.6; B.jaw.rotation.x = 0.2; B.lidL.rotation.x = 0.9; B.lidR.rotation.x = 0.9; B.mouthL.position.y += 0.004; B.mouthR.position.y += 0.004; B.browL.position.y += 0.005; B.browR.position.y += 0.005; }
  B.root.updateMatrixWorld(true); h.mesh.skeleton.dirty = true; // the skeleton is local-space and evaluated on demand
  scene.add(h.mesh); hs.push(h);
});
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.01, 100);
const idx = +(q.get('i') || 0);
const hx = hs[idx].mesh.position.x;
if (view === 'line') { cam.position.set(0, 1.1, 7.2); cam.lookAt(0, 0.9, 0); }
else if (view === 'face') { cam.position.set(hx + 0.05, 1.66, 0.55); cam.lookAt(hx, 1.63, 0); }
else if (view === 'face3') { cam.position.set(hx + 0.32, 1.68, 0.42); cam.lookAt(hx, 1.63, 0.02); }
else if (view === 'hand') { cam.position.set(hx + 0.55, 0.85, 0.35); cam.lookAt(hx + 0.19, 0.8, 0); }
else if (view === 'body') { cam.position.set(hx + 0.6, 1.2, 2.4); cam.lookAt(hx, 0.95, 0); }
else if (view === 'back') { cam.position.set(hx - 0.3, 1.3, -2.4); cam.lookAt(hx, 1.0, 0); }
renderer.render(scene, cam);
window.__info = { tris: renderer.info.render.triangles, calls: renderer.info.render.calls, v0: hs.map((h) => h.geo0.attributes.position.count), v1: hs.map((h) => h.geo1.attributes.position.count) };
window.__ready = true;
void HUMAN_REST;
