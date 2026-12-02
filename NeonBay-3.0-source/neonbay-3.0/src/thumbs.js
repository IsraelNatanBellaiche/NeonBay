// Menu thumbnails: every vehicle and aircraft rendered once into a small picture (separate tiny WebGL context)
import * as THREE from 'three';
import { VTYPES, getTemplate } from './vehicles.js';
import { previewMesh } from './aircraft.js';

const cache = {};
let R = null, scene = null, cam = null, vmat = null;

function setup() {
  const c = document.createElement('canvas');
  c.width = 224; c.height = 132;
  R = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  R.setPixelRatio(1);
  R.setSize(224, 132, false);
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.25;
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x404048, 2.2));
  const d = new THREE.DirectionalLight(0xffffff, 2.6); d.position.set(4, 6, 5); scene.add(d);
  const d2 = new THREE.DirectionalLight(0x9fd8ff, 0.9); d2.position.set(-5, 2, -4); scene.add(d2);
  cam = new THREE.PerspectiveCamera(30, 224 / 132, 0.05, 500);
  vmat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.42 });
}

function paintClone(key) {
  const tp = getTemplate(key), t = VTYPES[key];
  const g = tp.geo.clone();
  const col = g.attributes.color, part = tp.part, c = new THREE.Color(t.colors[0]);
  for (let i = 0; i < part.length; i++) if (part[i] === 1) col.setXYZ(i, c.r, c.g, c.b); // PART.PAINT
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(g, vmat));
  const wr = tp.wheelR, ww = tp.wheelW || 1;
  const wg = new THREE.CylinderGeometry(wr, wr, 0.26 * ww, 14).rotateZ(Math.PI / 2);
  const wm = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  for (const w of tp.wheels) { const m = new THREE.Mesh(wg, wm); m.position.set(w.x, wr, w.z); grp.add(m); }
  if (t.boat) { // a strip of water under hulls
    const water = new THREE.Mesh(new THREE.PlaneGeometry(t.l * 1.6, t.w * 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b6c8c, roughness: 0.3, transparent: true, opacity: 0.75 }));
    water.position.y = 0.02; grp.add(water);
  }
  return grp;
}

function simplify(obj) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m.vertexColors) o.material = vmat;
    else if (m.isMeshBasicMaterial) o.material = m;
    else o.material = new THREE.MeshStandardMaterial({ color: m.color || 0x223344, metalness: 0.5, roughness: 0.2 });
  });
  return obj;
}

export function thumb(key, kind) {
  if (cache[key]) return cache[key];
  try {
    if (!R) setup();
    const obj = kind === 'air' ? simplify(previewMesh(key)) : paintClone(key);
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y * 1.4, size.z) * 0.62;
    const dist = r / Math.tan((cam.fov * Math.PI) / 360) * 1.05;
    cam.position.set(ctr.x + dist * 0.62, ctr.y + dist * 0.38, ctr.z + dist * 0.72);
    cam.lookAt(ctr);
    R.setClearColor(0x000000, 0);
    R.render(scene, cam);
    cache[key] = R.domElement.toDataURL('image/png');
    scene.remove(obj);
  } catch (e) { cache[key] = ''; }
  return cache[key];
}

export function thumbCount() { return Object.keys(cache).length; }
export function disposeThumbs() { if (R) { R.dispose(); R.forceContextLoss(); R = null; } }
