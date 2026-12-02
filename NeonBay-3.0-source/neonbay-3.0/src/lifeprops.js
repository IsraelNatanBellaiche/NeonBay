// Instanced street furniture for the living city (kept apart from life.js to avoid import cycles)
import * as THREE from 'three';
import { RNG } from './utils.js';
import { mergeParts } from './geom.js';

function tr(x, y, z, rx = 0, ry = 0, rz = 0) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)); m.setPosition(x, y, z); return m; }
const flat = (g) => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; };
const bx = (w, h, d, x, y, z, color, glow = 0, rx = 0, ry = 0, rz = 0) => ({ geo: new THREE.BoxGeometry(w, h, d), matrix: tr(x, y, z, rx, ry, rz), color, glow });
const cy = (r0, r1, h, seg, x, y, z, color, glow = 0) => ({ geo: new THREE.CylinderGeometry(r0, r1, h, seg), matrix: tr(x, y, z), color, glow });
const ico = (r, x, y, z, color, rx = 0, ry = 0) => ({ geo: flat(new THREE.IcosahedronGeometry(r, 0)), matrix: tr(x, y, z, rx, ry, 0), color });

// ------------------------------------------------------------------ instanced furniture geometry
let _defs = null;
export function lifePropDefs() {
  if (_defs) return _defs;
  const d = {};
  const metal = '#2e3236', rattan = '#9c6a3a';
  const chair = (x, s) => [
    bx(0.42, 0.05, 0.42, x, 0.46, 0, rattan),
    bx(0.05, 0.44, 0.4, x + s * 0.21, 0.7, 0, rattan, 0, 0, 0, -s * 0.12),
    bx(0.03, 0.46, 0.03, x - 0.18, 0.23, -0.18, metal), bx(0.03, 0.46, 0.03, x + 0.18, 0.23, -0.18, metal),
    bx(0.03, 0.46, 0.03, x - 0.18, 0.23, 0.18, metal), bx(0.03, 0.46, 0.03, x + 0.18, 0.23, 0.18, metal),
  ];
  // round bistro table with two chairs facing each other along local x
  d.cafeSet = mergeParts([
    cy(0.36, 0.36, 0.04, 14, 0, 0.74, 0, '#f1ede4'),
    cy(0.035, 0.035, 0.72, 6, 0, 0.37, 0, metal),
    cy(0.22, 0.24, 0.03, 10, 0, 0.015, 0, metal),
    ...chair(-0.62, -1), ...chair(0.62, 1),
    cy(0.04, 0.034, 0.08, 8, 0.12, 0.8, 0.08, '#ffffff'),
    cy(0.04, 0.034, 0.08, 8, -0.13, 0.8, -0.06, '#ffffff'),
    cy(0.025, 0.035, 0.17, 6, 0, 0.845, -0.2, '#2f7d4a'),
  ]);
  d.parasol = mergeParts([
    cy(0.03, 0.03, 2.35, 6, 0, 1.17, 0, '#d9d9d9'),
    { geo: flat(new THREE.ConeGeometry(1.25, 0.42, 8)), matrix: tr(0, 2.38, 0), color: '#ffffff' },
    cy(0.045, 0.045, 0.12, 6, 0, 2.63, 0, '#d9d9d9'),
  ]);
  d.planter = mergeParts([
    bx(0.9, 0.48, 0.45, 0, 0.24, 0, '#a59a8e'), bx(0.94, 0.05, 0.49, 0, 0.5, 0, '#857b70'),
    ico(0.32, -0.22, 0.72, 0, '#3f7f35'), ico(0.3, 0.2, 0.74, 0.02, '#4c8f3c', 0.5, 0.3), ico(0.22, 0.02, 0.92, -0.03, '#5aa046', 0.2, 0.9),
    bx(0.07, 0.07, 0.07, -0.1, 0.99, 0.1, '#ff4d6d'), bx(0.07, 0.07, 0.07, 0.28, 0.9, -0.12, '#ffd23f'), bx(0.07, 0.07, 0.07, -0.34, 0.84, -0.1, '#ffffff'),
  ]);
  const fb = [bx(2.6, 0.22, 1.1, 0, 0.11, 0, '#9c6b4a'), bx(2.44, 0.05, 0.94, 0, 0.22, 0, '#4a3524')];
  const FC = ['#ff4d6d', '#ffd23f', '#b16bff', '#ffffff', '#ff8c42', '#ff2e88'];
  const fr = new RNG(5);
  for (let i = 0; i < 8; i++) fb.push(ico(0.17, fr.range(-1.05, 1.05), 0.32, fr.range(-0.32, 0.32), '#3f8a3a', fr.next(), fr.next()));
  for (let i = 0; i < 20; i++) fb.push(bx(0.11, 0.11, 0.11, fr.range(-1.12, 1.12), 0.4 + fr.range(0, 0.08), fr.range(-0.4, 0.4), FC[i % FC.length]));
  d.flowerBed = mergeParts(fb);
  const br = [];
  for (const z of [-0.8, 0, 0.8]) br.push(bx(0.05, 0.78, 0.05, -0.32, 0.39, z, '#9aa3ad'), bx(0.05, 0.78, 0.05, 0.32, 0.39, z, '#9aa3ad'), bx(0.69, 0.05, 0.05, 0, 0.79, z, '#9aa3ad'));
  d.bikeRack = mergeParts(br);
  // fuel pump: displays and nozzles on both car sides (local ±x)
  d.pump = mergeParts([
    bx(0.62, 0.16, 0.95, 0, 0.08, 0, '#8d939b'),
    bx(0.52, 1.55, 0.82, 0, 0.93, 0, '#eef1f4'),
    bx(0.56, 0.3, 0.86, 0, 1.85, 0, '#1b9e4b', 0.7),
    bx(0.02, 0.24, 0.5, 0.27, 1.4, 0, '#bfffd0', 1.2), bx(0.02, 0.24, 0.5, -0.27, 1.4, 0, '#bfffd0', 1.2),
    bx(0.09, 0.26, 0.1, 0.3, 0.98, 0.26, '#1c1c1c'), bx(0.09, 0.26, 0.1, -0.3, 0.98, -0.26, '#1c1c1c'),
    bx(0.04, 0.85, 0.04, 0.29, 0.62, 0.36, '#111111'), bx(0.04, 0.85, 0.04, -0.29, 0.62, -0.36, '#111111'),
  ]);
  _defs = d;
  return d;
}

