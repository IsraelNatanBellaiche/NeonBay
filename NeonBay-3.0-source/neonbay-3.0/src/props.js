// Instanced street props: lamps, trees, palms, benches, bins, hydrants, umbrellas, traffic lights
import * as THREE from 'three';
import { G, WORLD } from './globals.js';
import { mergeParts, glowMaterial } from './geom.js';
import { RNG } from './utils.js';
import { lifePropDefs } from './lifeprops.js';

const CURB = WORLD.CURB;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();

function flat(g) { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; }
function tr(g, x, y, z, rx = 0, ry = 0, rz = 0) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)); m.setPosition(x, y, z); return m; }

export function lightState(node, t, axis) {
  const tt = (((t + node.phase) % 22) + 22) % 22;
  if (axis === 'NS') return tt < 8 ? 'G' : tt < 10.5 ? 'Y' : 'R';
  return tt < 11 ? 'R' : tt < 19 ? 'G' : tt < 21.5 ? 'Y' : 'R';
}

export class Props {
  constructor(scene, city) {
    this.city = city;
    this.scene = scene;
    this.R = new RNG(99);
    this.mat = glowMaterial({}, true);
    this.meshes = {};
    this.items = []; // all knockable/collidable instances
    this.falling = [];
    const defs = this.geometries();
    const CP = city.props;
    const lamps = CP.lamp;
    this.makeType('lamp', defs.lamp, lamps, { collide: 0.18, knock: true, cast: false, scaleFn: (p) => (p.tall ? 1.9 : 1) });
    this.makeType('tree', defs.tree, CP.tree, { collide: 0.3, cast: true, scaleFn: (p) => p.s || 1, colorFn: (p) => this.treeTint() });
    this.makeType('palm', defs.palm, CP.palm, { collide: 0.3, cast: true, scaleFn: (p) => p.s || 1 });
    this.makeType('bench', defs.bench, CP.bench, { collide: 0.55, knock: true, cast: false });
    this.makeType('bin', defs.bin, CP.bin, { collide: 0.3, knock: true });
    this.makeType('hydrant', defs.hydrant, CP.hydrant, { collide: 0.2, knock: true, hydrant: true });
    this.makeType('umbrella', defs.umbrella, CP.umbrella, { collide: 0.1, knock: true, cast: true, colorFn: (p) => new THREE.Color(['#ff4d6d', '#ffd23f', '#25b5ff', '#7CFC8A', '#ff8c42', '#b16bff'][p.c || 0]) });
    this.makeType('lifeguard', defs.lifeguard, CP.lifeguard, { box: [1.6, 1.6], cast: true });
    this.makeType('busStop', defs.busStop, CP.busStop, { box: [1.6, 0.8], cast: false });
    this.makeType('trafficLight', defs.trafficLight, CP.trafficLight, { collide: 0.15, cast: false });
    // living-city furniture (life.js): café sets, parasols, planters, flower beds, bike racks, fuel pumps
    const LD = lifePropDefs();
    const pal = ['#c0392b', '#1f7a4d', '#1d3557', '#d4a017', '#2a6f6f', '#6d2a7a', '#e76f51', '#f4f1de'];
    if (CP.cafeSet) this.makeType('cafeSet', LD.cafeSet, CP.cafeSet, { collide: 0.42, h: 1, knock: true, cast: false, colorFn: (p) => new THREE.Color(p.tint || '#ffffff') });
    if (CP.parasol) this.makeType('parasol', LD.parasol, CP.parasol, { collide: 0.08, h: 2.6, knock: true, cast: true, colorFn: (p) => new THREE.Color(pal[p.c % pal.length]) });
    if (CP.planter) this.makeType('planter', LD.planter, CP.planter, { collide: 0.45, h: 1, knock: true, cast: false });
    if (CP.flowerBed) this.makeType('flowerBed', LD.flowerBed, CP.flowerBed, { cast: false });
    if (CP.bikeRack) this.makeType('bikeRack', LD.bikeRack, CP.bikeRack, { cast: false });
    if (CP.pump) this.makeType('pump', LD.pump, CP.pump, { collide: 0.42, h: 2, cast: false, kind: 'pump' });

    // traffic light bulbs
    const tl = CP.trafficLight;
    const bulbGeo = new THREE.BoxGeometry(0.24, 0.24, 0.08);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.bulbs = new THREE.InstancedMesh(bulbGeo, this.bulbMat, Math.max(1, tl.length * 3));
    this.bulbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, tl.length * 3) * 3), 3);
    tl.forEach((p, i) => {
      for (let k = 0; k < 3; k++) {
        const m = tr(null, 0, 0, 0);
        const local = new THREE.Vector3(0, 4.35 - k * 0.38, 0.19).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.rot);
        m.makeRotationY(p.rot); m.setPosition(p.x + local.x, CURB + local.y, p.z + local.z);
        this.bulbs.setMatrixAt(i * 3 + k, m);
      }
    });
    this.bulbs.frustumCulled = false;
    scene.add(this.bulbs);
    this.tlColors = { R: [new THREE.Color(2.2, 0.15, 0.1), new THREE.Color(0.25, 0.04, 0.03)], Y: [new THREE.Color(2.2, 1.4, 0.1), new THREE.Color(0.25, 0.17, 0.02)], G: [new THREE.Color(0.2, 2.2, 0.6), new THREE.Color(0.03, 0.22, 0.08)] };
    this.tlTimer = 0;

    // light pools under lamps
    const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshBasicMaterial({ map: G.textures.lightPool, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    this.pools = new THREE.InstancedMesh(poolGeo, this.poolMat, Math.max(1, lamps.length));
    lamps.forEach((p, i) => {
      const s = p.tall ? 30 : 15;
      const off = p.tall ? 3 : 1.6;
      M.compose(P.set(p.x + Math.sin(p.rot) * off, CURB + 0.03, p.z + Math.cos(p.rot) * off), Q.identity(), S.set(s, 1, s));
      this.pools.setMatrixAt(i, M);
    });
    this.pools.renderOrder = 2;
    this.pools.frustumCulled = false;
    scene.add(this.pools);
  }

  treeTint() { const r = this.R; return new THREE.Color().setHSL(0.27 + r.range(-0.05, 0.05), 0.55, r.range(0.75, 1.0)).multiplyScalar(1.15); }

  makeType(name, geo, list, opts) {
    if (!list.length) return;
    const CH = 220;
    const groups = new Map();
    list.forEach((p, gi) => { const k = Math.floor(p.x / CH) + ',' + Math.floor(p.z / CH); if (!groups.has(k)) groups.set(k, []); groups.get(k).push([p, gi]); });
    const grid = this.city.grid;
    this.meshes[name] = [];
    for (const arr of groups.values()) {
      const mesh = new THREE.InstancedMesh(geo, this.mat, arr.length);
      mesh.castShadow = !!opts.cast;
      mesh.receiveShadow = true;
      if (opts.colorFn) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(arr.length * 3), 3);
      arr.forEach(([p, gi], i) => {
        const s = opts.scaleFn ? opts.scaleFn(p) : 1;
        const y = this.city.groundHeight(p.x, p.z);
        M.compose(P.set(p.x, y, p.z), Q.setFromAxisAngle(_UP, p.rot || 0), S.set(s, s, s));
        mesh.setMatrixAt(i, M);
        if (opts.colorFn) mesh.setColorAt(i, opts.colorFn(p));
        const item = { type: name, mesh, index: i, x: p.x, z: p.z, y, rot: p.rot || 0, s, knock: !!opts.knock, alive: true, hydrant: !!opts.hydrant, lampIndex: name === 'lamp' ? gi : -1 };
        if (opts.collide) {
          const r = opts.collide * s;
          item.box = grid.add({ minX: p.x - r, minZ: p.z - r, maxX: p.x + r, maxZ: p.z + r, minY: -1, maxY: y + (opts.h !== undefined ? opts.h * s : name === 'bench' ? 1 : name === 'bin' || name === 'hydrant' ? 0.9 : 6 * s), kind: 'prop', item });
        } else if (opts.box) {
          const [hx, hz] = opts.box;
          const c = Math.abs(Math.cos(p.rot || 0)), sn = Math.abs(Math.sin(p.rot || 0));
          const ex = hx * c + hz * sn, ez = hx * sn + hz * c;
          item.box = grid.add({ minX: p.x - ex, minZ: p.z - ez, maxX: p.x + ex, maxZ: p.z + ez, minY: -1, maxY: y + 3, kind: 'propStatic' });
        }
        p.item = item; // living-city seats check that their chair is still standing
        if (opts.kind && item.box) item.box.kind = opts.kind;
        this.items.push(item);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
      this.meshes[name].push(mesh);
    }
  }

  geometries() {
    const d = {};
    const metal = '#4a4f55';
    d.lamp = mergeParts([
      { geo: new THREE.CylinderGeometry(0.08, 0.12, 7, 5, 1, true), matrix: tr(0, 0, 3.5, 0), color: metal },
      { geo: new THREE.CylinderGeometry(0.2, 0.25, 0.5, 5, 1, true), matrix: tr(0, 0, 0.25, 0), color: '#3d4146' },
      { geo: new THREE.BoxGeometry(0.1, 0.1, 1.9), matrix: tr(0, 0, 6.95, 0.9), color: metal },
      { geo: new THREE.BoxGeometry(0.38, 0.18, 0.75), matrix: tr(0, 0, 6.9, 1.85), color: '#33363b' },
      { geo: new THREE.BoxGeometry(0.3, 0.06, 0.6), matrix: tr(0, 0, 6.79, 1.85), color: '#ffe0a0', glow: 4 },
    ]);
    const trunk = '#6b4a2f';
    const ico = (r) => flat(new THREE.IcosahedronGeometry(r, 0));
    d.tree = mergeParts([
      { geo: new THREE.CylinderGeometry(0.14, 0.22, 2.6, 6), matrix: tr(0, 0, 1.3, 0), color: trunk },
      { geo: ico(1.7), matrix: tr(0, 0, 3.6, 0), color: '#4c8a36' },
      { geo: ico(1.2), matrix: tr(0, 0.8, 3.0, 0.4, 0.4, 0.3), color: '#5a9a3e' },
      { geo: ico(1.25), matrix: tr(0, -0.7, 3.2, -0.5, 0.2, 0.9), color: '#447d33' },
      { geo: ico(0.9), matrix: tr(0, 0.1, 4.7, 0.2, 0.5, 0), color: '#62a545' },
    ]);
    const palm = [];
    let x = 0, z = 0;
    for (let k = 0; k < 5; k++) {
      const r0 = 0.24 - k * 0.025, r1 = r0 - 0.025;
      palm.push({ geo: new THREE.CylinderGeometry(r1, r0, 1.5, 6), matrix: tr(0, x, 0.75 + k * 1.45, z, 0, 0, -0.04 * k), color: k % 2 ? '#8a6a45' : '#7a5c3a' });
      x += 0.07 * k;
    }
    const topY = 7.4;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const leaf = new THREE.BoxGeometry(0.55, 0.05, 3.2).translate(0, 0, 1.6);
      const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(0.55 + (k % 2) * 0.25));
      m.setPosition(x, topY, 0);
      palm.push({ geo: leaf, matrix: m, color: k % 2 ? '#3f8f3a' : '#4fa244' });
    }
    palm.push({ geo: ico(0.35), matrix: tr(0, x, topY - 0.2, 0), color: '#6b4a1f' });
    d.palm = mergeParts(palm);
    d.bench = mergeParts([
      { geo: new THREE.BoxGeometry(1.8, 0.08, 0.5), matrix: tr(0, 0, 0.45, 0), color: '#8a5a34' },
      { geo: new THREE.BoxGeometry(1.8, 0.45, 0.06), matrix: tr(0, 0, 0.78, -0.24, -0.15, 0, 0), color: '#8a5a34' },
      { geo: new THREE.BoxGeometry(0.08, 0.45, 0.45), matrix: tr(0, -0.8, 0.22, 0), color: '#333' },
      { geo: new THREE.BoxGeometry(0.08, 0.45, 0.45), matrix: tr(0, 0.8, 0.22, 0), color: '#333' },
    ]);
    d.bin = mergeParts([
      { geo: new THREE.CylinderGeometry(0.28, 0.24, 0.9, 8), matrix: tr(0, 0, 0.45, 0), color: '#2f6b3a' },
      { geo: new THREE.CylinderGeometry(0.31, 0.31, 0.06, 8), matrix: tr(0, 0, 0.92, 0), color: '#244f2c' },
    ]);
    d.hydrant = mergeParts([
      { geo: new THREE.CylinderGeometry(0.14, 0.17, 0.65, 8), matrix: tr(0, 0, 0.33, 0), color: '#c0392b' },
      { geo: new THREE.SphereGeometry(0.15, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), matrix: tr(0, 0, 0.65, 0), color: '#c0392b' },
      { geo: new THREE.CylinderGeometry(0.06, 0.06, 0.42, 6), matrix: tr(0, 0, 0.45, 0, 0, 0, Math.PI / 2), color: '#d8d8d8' },
    ]);
    d.umbrella = mergeParts([
      { geo: new THREE.CylinderGeometry(0.03, 0.03, 2.4, 5), matrix: tr(0, 0, 1.2, 0), color: '#dddddd' },
      { geo: flat(new THREE.ConeGeometry(1.4, 0.5, 8)), matrix: tr(0, 0, 2.45, 0), color: '#ffffff' },
      { geo: new THREE.BoxGeometry(0.6, 0.12, 1.8), matrix: tr(0, 0.9, 0.06, 0.3), color: '#ffffff' },
    ]);
    d.lifeguard = mergeParts([
      { geo: new THREE.BoxGeometry(0.15, 2.4, 0.15), matrix: tr(0, -1.2, 1.2, -1.2), color: '#e8e2d0' },
      { geo: new THREE.BoxGeometry(0.15, 2.4, 0.15), matrix: tr(0, 1.2, 1.2, -1.2), color: '#e8e2d0' },
      { geo: new THREE.BoxGeometry(0.15, 2.4, 0.15), matrix: tr(0, -1.2, 1.2, 1.2), color: '#e8e2d0' },
      { geo: new THREE.BoxGeometry(0.15, 2.4, 0.15), matrix: tr(0, 1.2, 1.2, 1.2), color: '#e8e2d0' },
      { geo: new THREE.BoxGeometry(2.8, 1.6, 2.8), matrix: tr(0, 0, 3.2, 0), color: '#f2f2f2' },
      { geo: new THREE.BoxGeometry(2.4, 0.7, 0.1), matrix: tr(0, 0, 3.4, 1.41), color: '#2a3a48' },
      { geo: flat(new THREE.ConeGeometry(2.4, 1.0, 4)), matrix: tr(0, 0, 4.5, 0, 0, Math.PI / 4, 0), color: '#e74c3c' },
      { geo: new THREE.BoxGeometry(0.8, 0.1, 2.6), matrix: tr(0, 0, 1.2, 2.2, -0.8, 0, 0), color: '#d4c4a0' },
    ]);
    d.busStop = mergeParts([
      { geo: new THREE.BoxGeometry(3.2, 0.12, 1.5), matrix: tr(0, 0, 2.5, 0), color: '#3d4a5a' },
      { geo: new THREE.BoxGeometry(0.1, 2.5, 0.1), matrix: tr(0, -1.5, 1.25, -0.6), color: '#555' },
      { geo: new THREE.BoxGeometry(0.1, 2.5, 0.1), matrix: tr(0, 1.5, 1.25, -0.6), color: '#555' },
      { geo: new THREE.BoxGeometry(3.0, 1.8, 0.05), matrix: tr(0, 0, 1.4, -0.65), color: '#9ec9e8' },
      { geo: new THREE.BoxGeometry(2.2, 0.08, 0.45), matrix: tr(0, 0, 0.5, -0.35), color: '#777' },
      { geo: new THREE.BoxGeometry(0.9, 1.6, 0.08), matrix: tr(0, 1.6, 1.3, 0.1), color: '#ffd23f', glow: 0.6 },
    ]);
    d.trafficLight = mergeParts([
      { geo: new THREE.CylinderGeometry(0.08, 0.1, 3.8, 6), matrix: tr(0, 0, 1.9, 0), color: '#3a3d40' },
      { geo: new THREE.BoxGeometry(0.42, 1.25, 0.32), matrix: tr(0, 0, 3.97, 0), color: '#2a2c2e' },
    ]);
    return d;
  }

  knock(item, dirx, dirz, speed) {
    if (!item.alive || !item.knock) return false;
    item.alive = false;
    if (item.box) this.city.grid.remove(item.box);
    const ang = Math.atan2(dirx, dirz);
    this.falling.push({ item, t: 0, axisAng: ang, dur: 0.6 + Math.random() * 0.3, flyX: dirx * Math.min(speed * 0.15, 4), flyZ: dirz * Math.min(speed * 0.15, 4) });
    item.downTime = G.time;
    if (item.lampIndex >= 0) { M.makeScale(0, 0, 0); this.pools.setMatrixAt(item.lampIndex, M); this.pools.instanceMatrix.needsUpdate = true; }
    if (G.effects) {
      G.effects.sparks(item.x, item.y + 0.6, item.z, 10);
      if (item.hydrant) G.effects.addHydrant(item.x, item.y, item.z);
    }
    if (G.audio) G.audio.crash(item.x, item.z, item.type === 'lamp' ? 0.7 : 0.4, true);
    return true;
  }

  restore(item) {
    item.alive = true;
    M.compose(P.set(item.x, item.y, item.z), Q.setFromAxisAngle(_UP, item.rot), S.set(item.s, item.s, item.s));
    item.mesh.setMatrixAt(item.index, M);
    item.mesh.instanceMatrix.needsUpdate = true;
    if (item.box) this.city.grid.add(item.box);
    if (item.lampIndex >= 0) {
      const tall = item.s > 1.5;
      const s = tall ? 30 : 15, off = tall ? 3 : 1.6;
      M.compose(P.set(item.x + Math.sin(item.rot) * off, CURB + 0.03, item.z + Math.cos(item.rot) * off), Q.identity(), S.set(s, 1, s));
      this.pools.setMatrixAt(item.lampIndex, M); this.pools.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt) {
    // falling animations
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      const e = k * k;
      const tilt = e * (Math.PI / 2 - 0.05);
      const it = f.item;
      // rotate around axis perpendicular to fall direction
      const ax = Math.cos(f.axisAng), az = -Math.sin(f.axisAng);
      Q.setFromAxisAngle(_A.set(ax, 0, az), tilt);
      _Q2.setFromAxisAngle(_UP, it.rot);
      Q.multiply(_Q2);
      M.compose(P.set(it.x + f.flyX * k, it.y, it.z + f.flyZ * k), Q, S.set(it.s, it.s, it.s));
      it.mesh.setMatrixAt(it.index, M);
      it.mesh.instanceMatrix.needsUpdate = true;
      if (k >= 1) this.falling.splice(i, 1);
    }
    // restore knocked props far from player after a while
    if (G.player && ((this._rt = (this._rt || 0) + dt) > 2)) {
      this._rt = 0;
      const px = G.player.pos.x, pz = G.player.pos.z;
      for (const it of this.items) {
        if (!it.alive && G.time - it.downTime > 40 && Math.hypot(it.x - px, it.z - pz) > 140) this.restore(it);
      }
    }
    // traffic lights (update 4x per second)
    this.tlTimer -= dt;
    if (this.tlTimer <= 0 && this.city.props.trafficLight.length) {
      this.tlTimer = 0.25;
      const nodes = this.city.nodes;
      const list = this.city.props.trafficLight;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const st = lightState(nodes[p.node], G.time, p.axis);
        this.bulbs.setColorAt(i * 3, this.tlColors.R[st === 'R' ? 0 : 1]);
        this.bulbs.setColorAt(i * 3 + 1, this.tlColors.Y[st === 'Y' ? 0 : 1]);
        this.bulbs.setColorAt(i * 3 + 2, this.tlColors.G[st === 'G' ? 0 : 1]);
      }
      this.bulbs.instanceColor.needsUpdate = true;
    }
    this.poolMat.opacity = Math.min(1, G.night * 1.1) * 0.62;
    this.pools.visible = G.night > 0.03;
  }
}
const _UP = new THREE.Vector3(0, 1, 0);
const _A = new THREE.Vector3();
const _Q2 = new THREE.Quaternion();
