// NEON BAY 3.0 — realistic humans: asset loading (MakeHuman CC0 bodies via ara3d, CMU motion capture).
// The bundle (tools/humans/build.sh) holds 34 character templates with three levels of detail, shared texture
// atlas pages and the canonical animation library. Everything here is created once and shared by all people.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const H3 = {
  ready: false, failed: null, meta: null, files: null, buf: null, base: 0,
  tex: {}, mats: {}, tpl: new Map(), clips: new Map(), ref: null, byTag: {}, stats: { parseMs: 0 },
};
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const LODS = ['hi_head', 'hi_skin', 'hi_cloth', 'hi_hair', 'md_skin', 'md_cloth', 'md_hair', 'lo'];
// tint groups: 0 skin, 1 top, 2 bottom, 3 shoes, 4 hair, 5 eyes, 6 brows/lashes, 7 fixed parts, 8 beard, 9 spare
export const TINTS = 10;

function blob(name) {
  const [off, len, mime] = H3.files[name];
  return { data: H3.buf.slice(H3.base + off, H3.base + off + len), mime };
}
async function loadTex(name, linear, scale) {
  const b = blob(name);
  const probe = await createImageBitmap(new Blob([b.data], { type: b.mime }));
  let bmp = probe;
  if (scale < 1) { bmp = await createImageBitmap(probe, { resizeWidth: Math.round(probe.width * scale), resizeHeight: Math.round(probe.height * scale), resizeQuality: 'high' }); probe.close(); }
  const t = new THREE.Texture(bmp);
  t.flipY = false; // glTF convention, the atlas was laid out top-down
  t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- shared materials
// Vertex data (see tools/humans/pack_humans.py): uv = atlas uv (or the raw uv of a tiling garment), uv1/uv2 = tile rect,
// color = (roughness, metalness, tint part, alpha flag). The patch samples the atlas (wrapping tiles with textureGrad so
// mip levels stay continuous), recolours per person (HSL shift per part) and takes roughness/metalness per vertex.
const TINT_GLSL = `
vec3 h3_rgb2hsl(vec3 c){ float mx=max(max(c.r,c.g),c.b), mn=min(min(c.r,c.g),c.b), l=(mx+mn)*0.5, d=mx-mn; float h=0.0, s=0.0;
  if(d>1e-5){ s = l>0.5 ? d/(2.0-mx-mn) : d/(mx+mn); if(mx==c.r) h=(c.g-c.b)/d+(c.g<c.b?6.0:0.0); else if(mx==c.g) h=(c.b-c.r)/d+2.0; else h=(c.r-c.g)/d+4.0; h/=6.0; }
  return vec3(h,s,l); }
float h3_hue2rgb(float p,float q,float t){ t=fract(t); if(t<1.0/6.0) return p+(q-p)*6.0*t; if(t<0.5) return q; if(t<2.0/3.0) return p+(q-p)*(2.0/3.0-t)*6.0; return p; }
vec3 h3_hsl2rgb(vec3 h){ if(h.y<1e-5) return vec3(h.z); float q=h.z<0.5?h.z*(1.0+h.y):h.z+h.y-h.z*h.y, p=2.0*h.z-q;
  return vec3(h3_hue2rgb(p,q,h.x+1.0/3.0),h3_hue2rgb(p,q,h.x),h3_hue2rgb(p,q,h.x-1.0/3.0)); }
// t = (hue shift, saturation x, lightness x); t.x >= 2: colorize = absolute hue (t.x - 2) and saturation, lightness x t.z
vec3 h3_tint(vec3 c, vec3 t){ if(t.x==0.0 && t.y==1.0 && t.z==1.0) return c; vec3 h=h3_rgb2hsl(c);
  if(t.x>=2.0){ h.x=t.x-2.0; h.y=t.y; } else { h.x=fract(h.x+t.x); h.y=clamp(h.y*t.y,0.0,1.0); }
  h.z=clamp(h.z*t.z,0.0,1.0); return h3_hsl2rgb(h); }
vec3 h3_lin(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(vec3(0.04045), c)); }
`;
function patch(mat, kind) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTint = mat.userData.uTint;
    sh.uniforms.uWet = mat.userData.uWet;
    const low = kind === 'L';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
${low ? 'varying vec4 vH3;' : 'attribute vec2 uv1; attribute vec2 uv2; attribute vec4 color; attribute vec4 color_1; varying vec4 vRect; varying vec4 vMatX; varying vec2 vRawUv; varying vec3 vFac;'}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${low ? 'vH3 = vec4(color.a, uv.y, uv.x, 0.0);' : 'vRect = vec4(uv1, uv2); vMatX = color; vRawUv = uv; vFac = color_1.rgb;'}`);
    let fs = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uTint[10]; uniform float uWet;
${TINT_GLSL}
${low ? 'varying vec4 vH3;' : `varying vec4 vRect; varying vec4 vMatX; varying vec2 vRawUv; varying vec3 vFac;
vec2 h3uv(){ return vRect.z > 0.0 ? vRect.xy + fract(vRawUv) * vRect.zw : vRawUv; }
vec4 h3tex(sampler2D t){ vec2 g1 = dFdx(vRawUv), g2 = dFdy(vRawUv); if (vRect.z > 0.0) { g1 *= vRect.zw; g2 *= vRect.zw; } return textureGrad(t, h3uv(), g1, g2); }`}`);
    if (low) {
      fs = fs.replace('#include <color_fragment>', `diffuseColor.rgb *= h3_tint(h3_lin(vColor.rgb), uTint[int(vH3.z * 255.0 + 0.5)]);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vH3.x, vH3.x * 0.35, uWet);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vH3.y;');
    } else {
      fs = fs.replace('#include <map_fragment>', `vec4 h3c = h3tex(map); diffuseColor *= h3c; diffuseColor.rgb *= h3_lin(vFac);
diffuseColor.rgb = h3_tint(diffuseColor.rgb, uTint[int(vMatX.z * 255.0 + 0.5)]);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vMatX.x, vMatX.x * 0.4, uWet);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMatX.y;');
      if (kind === 'C') {
        fs = fs.replace(/texture2D\(\s*normalMap,\s*vNormalMapUv\s*\)/g, 'h3tex(normalMap)')
          .replace(/getTangentFrame\(\s*- vViewPosition,\s*normal,\s*vNormalMapUv\s*\)/g, 'getTangentFrame( - vViewPosition, normal, vRawUv )');
      }
    }
    sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => 'h3' + kind;
}
function baseMaterials() {
  const tintU = () => ({ value: Array.from({ length: TINTS }, () => new THREE.Vector3(0, 1, 1)) });
  const mk = (kind, params) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, ...params });
    m.userData.uTint = tintU(); m.userData.uWet = { value: 0 }; m.userData.kind = kind;
    patch(m, kind); return m;
  };
  H3.mats.S = mk('S', { map: H3.tex.S, alphaTest: 0.5, envMapIntensity: 0.55 });
  H3.mats.C = mk('C', { map: H3.tex.C, normalMap: H3.tex.CN, normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.7 });
  H3.mats.H = mk('H', { map: H3.tex.H, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.45 });
  H3.mats.L = mk('L', { vertexColors: true, envMapIntensity: 0.5 });
}
// a person's own copy (own tint uniforms); the compiled program is shared through customProgramCacheKey
export function instanceMaterial(kind) {
  const b = H3.mats[kind]; const m = b.clone();
  m.userData = { kind, uTint: { value: b.userData.uTint.value.map((v) => v.clone()) }, uWet: b.userData.uWet };
  patch(m, kind);
  return m;
}

// ---------------------------------------------------------------- skeletons and retargeting
const _q = new THREE.Quaternion();
function readRig(armature) {
  const names = [], parent = [], restQ = [], restP = [], restS = [], index = {};
  const walk = (o, p) => {
    const i = names.length; names.push(o.name); parent.push(p); index[o.name] = i;
    restQ.push(o.quaternion.clone()); restP.push(o.position.clone()); restS.push(o.scale.clone());
    for (const c of o.children) if (c.isBone || c.type === 'Object3D' || c.isObject3D) walk(c, i);
  };
  for (const c of armature.children) walk(c, -1);
  const G = names.map(() => new THREE.Quaternion());
  for (let i = 0; i < names.length; i++) G[i].copy(parent[i] < 0 ? restQ[i] : _q.copy(G[parent[i]]).multiply(restQ[i]));
  return { names, parent, restQ, restP, restS, index, G };
}

class Template {
  constructor(meta, gltf) {
    this.id = meta.id; this.meta = meta; this.tags = meta.tags;
    const arm = gltf.scene.getObjectByName('Armature');
    this.rig = readRig(arm);
    this.lods = {};
    for (const name of LODS) {
      const node = gltf.scene.getObjectByName(name);
      if (!node) continue;
      const mesh = node.isSkinnedMesh ? node : node.children.find((c) => c.isSkinnedMesh);
      if (!mesh) continue;
      mesh.updateMatrix();
      const order = mesh.skeleton.bones.map((b) => this.rig.index[b.name]);
      this.lods[name] = { geometry: mesh.geometry, local: mesh.matrix.clone(), boneInverses: mesh.skeleton.boneInverses, order, morphDict: mesh.morphTargetDictionary || null };
      if (!this.boneOrder) this.boneOrder = order;
    }
    // retarget: canonical (reference) local rotation q -> this skeleton's local rotation  L * q * R
    const ref = H3.ref, rig = this.rig;
    this.map = new Int16Array(rig.names.length).fill(-1);
    this.L = []; this.R = [];
    const D = rig.names.map((n, i) => {
      const r = ref.index[n];
      if (r === undefined) return null;
      return ref.G[r].clone().invert().multiply(rig.G[i]);
    });
    for (let i = 0; i < rig.names.length; i++) {
      const r = ref.index[rig.names[i]];
      if (r === undefined || !D[i]) { this.L.push(null); this.R.push(null); continue; }
      this.map[i] = r;
      const p = rig.parent[i];
      this.L.push(p >= 0 && D[p] ? D[p].clone().invert() : new THREE.Quaternion());
      this.R.push(D[i]);
    }
    this.hipsScale = meta.hipsY / H3.meta.refHipsY;
    this.height = meta.height;
    this.female = /^f_/.test(meta.id) || ['f'].includes(meta.gender);
  }
}

export async function loadHumans(buffer, opts = {}) {
  const t0 = performance.now();
  const dv = new DataView(buffer);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'NBH3') throw new Error('humans bundle: bad magic');
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, hl)));
  H3.meta = head.meta; H3.files = head.files; H3.buf = buffer; H3.base = 8 + hl;
  await MeshoptDecoder.ready;
  const sc = opts.textureScale || 1;
  for (const k of ['S', 'C', 'CN', 'H']) H3.tex[k] = await loadTex('tex_' + k, k === 'CN', k === 'CN' ? Math.min(1, sc * 1.5) : sc);
  const ga = await loader.parseAsync(blob('anims').data, '');
  for (const c of ga.animations) {
    // only rotations + the hips' translation drive the retargeted rig
    c.tracks = c.tracks.filter((t) => t.name.endsWith('.quaternion') || t.name === 'Hips.position');
    H3.clips.set(c.name, c);
  }
  H3.ref = readRig(ga.scene.getObjectByName('Armature'));
  H3.refScene = ga.scene.getObjectByName('Armature');
  baseMaterials();
  for (const m of H3.meta.templates) {
    const g = await loader.parseAsync(blob(m.id).data, '');
    H3.tpl.set(m.id, new Template(m, g));
    for (const tag of m.tags) (H3.byTag[tag] = H3.byTag[tag] || []).push(m.id);
    if (opts.onProgress) opts.onProgress(H3.tpl.size / H3.meta.templates.length);
  }
  H3.stats.parseMs = performance.now() - t0;
  H3.ready = true;
  return H3;
}

const NOOP = () => {};
// build a fresh proxy rig (plain Object3Ds in the canonical skeleton's rest pose) for one person's mixer
export function makeProxy() {
  const ref = H3.ref, nodes = [];
  const root = new THREE.Object3D(); root.name = 'ProxyRoot';
  for (let i = 0; i < ref.names.length; i++) {
    const o = new THREE.Object3D(); o.name = ref.names[i];
    o.quaternion._onChange(NOOP); // driven by quaternions only (no euler sync per write)
    o.position.copy(ref.restP[i]); o.quaternion.copy(ref.restQ[i]); o.scale.copy(ref.restS[i]);
    o.matrixAutoUpdate = false;
    (ref.parent[i] < 0 ? root : nodes[ref.parent[i]]).add(o);
    nodes.push(o);
  }
  return { root, nodes };
}
