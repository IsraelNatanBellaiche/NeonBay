// Vehicle catalog: every drivable / flyable / sailable machine with its category, stats and spawn rules.
// Used by the phone's vehicle menu, the garage, the mansion and the activities.
import { G, WORLD } from './globals.js';
import { VTYPES, spawnVehicle, removeVehicle, canSpawnVehicle } from './vehicles.js';
import { clamp } from './utils.js';

export const CATS = [
  { id: 'super', name: 'מכוניות על', icon: 'super' },
  { id: 'sport', name: 'ספורט', icon: 'sport' },
  { id: 'muscle', name: 'מאסל וקלאסיות', icon: 'muscle' },
  { id: 'lux', name: 'יוקרה', icon: 'lux' },
  { id: 'offroad', name: 'שטח וג׳יפים', icon: 'offroad' },
  { id: 'bike', name: 'אופנועים', icon: 'bike' },
  { id: 'heavy', name: 'משאיות ואוטובוסים', icon: 'heavy' },
  { id: 'service', name: 'משטרה ושירות', icon: 'service' },
  { id: 'special', name: 'מיוחדים', icon: 'special' },
  { id: 'boat', name: 'כלי שיט', icon: 'boat' },
  { id: 'air', name: 'כלי טיס', icon: 'air' },
];

// kind: 'car' (wheels), 'boat' (water), 'air' (aircraft spawned by G.air)
export const CATALOG = [
  { key: 'super', cat: 'super' }, { key: 'racecar', cat: 'super' }, { key: 'rocket', cat: 'special', tag: 'בוסט רקטי + קפיצה (G)' },
  { key: 'sports', cat: 'sport' }, { key: 'luxury', cat: 'lux' }, { key: 'limo', cat: 'lux' }, { key: 'sedan', cat: 'lux' },
  { key: 'muscle', cat: 'muscle' }, { key: 'taxi', cat: 'service' }, { key: 'police', cat: 'service', tag: 'סירנה (H)' }, { key: 'ambulance', cat: 'service', tag: 'סירנה (H)' }, { key: 'firetruck', cat: 'service', tag: 'סירנה (H)' },
  { key: 'jeep', cat: 'offroad' }, { key: 'suv', cat: 'offroad' }, { key: 'pickup', cat: 'offroad' }, { key: 'monster', cat: 'offroad', tag: 'גלגלי ענק' },
  { key: 'amphib', cat: 'special', tag: 'נוסע ביבשה ושט במים' },
  { key: 'bike_sport', cat: 'bike', tag: 'Shift + גז = ווילי' }, { key: 'bike_cruiser', cat: 'bike' }, { key: 'bike_dirt', cat: 'bike' }, { key: 'bicycle', cat: 'bike', tag: 'שקט, אקולוגי' },
  { key: 'truck', cat: 'heavy' }, { key: 'bus', cat: 'heavy' }, { key: 'van', cat: 'heavy' }, { key: 'armored', cat: 'heavy', tag: 'משוריין' },
  { key: 'speedboat', cat: 'boat' }, { key: 'jetski', cat: 'boat' }, { key: 'yacht', cat: 'boat' }, { key: 'fishing', cat: 'boat' },
  { key: 'sailboat', cat: 'boat' }, { key: 'policeboat', cat: 'boat', tag: 'סירנה (H)' }, { key: 'gunboat', cat: 'boat', tag: 'תותח סיפון (לחיצה)' },
  { key: 'submarine', cat: 'boat', tag: 'צלילה C · ציפה רווח' }, { key: 'hovercraft', cat: 'boat', tag: 'שטה ונוסעת ביבשה' },
];
for (const e of CATALOG) { e.kind = VTYPES[e.key] && VTYPES[e.key].boat ? 'boat' : 'car'; }
// aircraft (spawned through G.air): name and menu stats
const AIR = [
  { key: 'fighter', name: 'נץ F-7 · מטוס קרב', tag: 'תותח · טילים · פצצות', stats: { kmh: 403, speed: 1, accel: 0.9, handling: 0.85, armor: 0.4 } },
  { key: 'vtol', name: 'ורטיגו VTOL', tag: 'ריחוף ↔ סילון (G)', stats: { kmh: 381, speed: 0.95, accel: 0.85, handling: 0.8, armor: 0.6 } },
  { key: 'attackheli', name: 'אפאצ׳י AH-9', tag: 'מיניגאן + רקטות', stats: { kmh: 259, speed: 0.6, accel: 0.7, handling: 0.75, armor: 0.7 } },
  { key: 'heli', name: 'מסוק מנהלים', tag: 'נוחת גם על גגות', stats: { kmh: 230, speed: 0.55, accel: 0.6, handling: 0.7, armor: 0.35 } },
  { key: 'privatejet', name: 'סילון מנהלים', tag: 'המראה מהמסלול / באוויר', stats: { kmh: 374, speed: 0.9, accel: 0.7, handling: 0.6, armor: 0.38 } },
  { key: 'airliner', name: 'מטוס נוסעים 380', tag: 'ענק השמיים', stats: { kmh: 338, speed: 0.8, accel: 0.45, handling: 0.3, armor: 1 } },
  { key: 'saucer', name: 'צלחת מעופפת X', tag: 'עתידני · לייזר · מהירות על', stats: { kmh: 450, speed: 1, accel: 1, handling: 1, armor: 1 } },
  { key: 'drone', name: 'רחפן מצלמה', tag: 'שליטה מרחוק', stats: { kmh: 122, speed: 0.3, accel: 0.9, handling: 1, armor: 0.05 } },
];
for (const a of AIR) CATALOG.push({ ...a, kind: 'air', cat: 'air' });

// aircraft entries are registered by aircraft.js (helicopters, jets, drones…)
export function registerAircraft(list) {
  for (const a of list) if (!CATALOG.some((e) => e.key === a.key)) CATALOG.push({ ...a, kind: 'air', cat: 'air' });
}

export function entry(key) { return CATALOG.find((e) => e.key === key); }
export function nameOf(key) { const e = entry(key); if (e && e.name) return e.name; return VTYPES[key] ? VTYPES[key].name : key; }

// 0..1 bars for the menu: top speed, acceleration, handling, durability
export function stats(key) {
  const e = entry(key);
  if (e && e.stats) return e.stats;
  const t = VTYPES[key];
  if (!t) return { speed: 0.5, accel: 0.5, handling: 0.5, armor: 0.5, kmh: 0 };
  const boat = !!t.boat;
  return {
    kmh: Math.round(t.vmax * 3.6),
    speed: clamp(t.vmax / (boat ? 46 : 96), 0.08, 1),
    accel: clamp(t.accel / (boat ? 13 : 27), 0.08, 1),
    handling: boat ? clamp(t.steer / 1.5, 0.1, 1) : clamp((t.grip / 18) * 0.5 + (t.lat / 28) * 0.5, 0.1, 1),
    armor: clamp(t.health / 4000, 0.08, 1),
  };
}

// ------------------------------------------------------------------ placement helpers
const _q = [];
function landClear(x, z, r) {
  const city = G.city;
  if (city.isWater(x, z) || city.groundHeight(x, z) < WORLD.WATER_Y + 0.2) return false;
  const boxes = city.grid.queryCircle(x, z, r, _q);
  for (const b of boxes) if (b.maxY > city.groundHeight(x, z) + 0.4 && b.kind !== 'hedge') return false;
  for (const v of G.vehicles) if (Math.hypot(v.pos.x - x, v.pos.z - z) < r + v.t.l / 2) return false;
  return true;
}

// a free patch of ground near (x, z), preferring the spot ahead
export function findLandSpot(x, z, yaw, len = 5) {
  const r = Math.max(1.6, len / 2);
  const tries = [];
  for (const d of [7, 10, 14]) for (const a of [0, 0.6, -0.6, 1.3, -1.3, Math.PI, 2.2, -2.2]) tries.push([d + len / 2, a]);
  for (const [d, a] of tries) {
    const px = x + Math.sin(yaw + a) * d, pz = z + Math.cos(yaw + a) * d;
    if (landClear(px, pz, r)) return { x: px, z: pz, yaw };
  }
  const n = G.city.nearestNode(x, z);
  if (n) {
    for (const [dx, dz] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [12, 0], [0, 12]]) if (landClear(n.x + dx, n.z + dz, r)) return { x: n.x + dx, z: n.z + dz, yaw, far: true };
  }
  return null;
}

// open water deep enough for the hull, clear of the shore
export function findWaterSpot(x, z, depth = 1.6, clear = 7) {
  const city = G.city, W = WORLD.WATER_Y;
  const ok = (px, pz) => {
    if (city.groundHeight(px, pz) > W - depth) return false;
    for (let a = 0; a < 8; a++) {
      const ax = px + Math.cos((a * Math.PI) / 4) * clear, az = pz + Math.sin((a * Math.PI) / 4) * clear;
      if (city.groundHeight(ax, az) > W - 0.9) return false;
    }
    const boxes = city.grid.queryCircle(px, pz, clear * 0.7, _q);
    for (const b of boxes) if (b.maxY > W) return false;
    for (const v of G.vehicles) if (v.t.boat && Math.hypot(v.pos.x - px, v.pos.z - pz) < clear + v.t.l / 2) return false;
    return true;
  };
  if (ok(x, z)) return { x, z, d: 0 };
  for (let r = 10; r < 2400; r += 10) {
    const n = Math.ceil((2 * Math.PI * r) / 14);
    const a0 = Math.atan2(z, x); // try the seaward side first
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI * 2) / n;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (ok(px, pz)) return { x: px, z: pz, d: r };
    }
  }
  return null;
}

// yaw pointing out to sea from a water spot
function seaward(x, z) {
  let best = 0, bd = -1e9;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    let depth = 0;
    for (const d of [10, 25, 50]) depth += -G.city.groundHeight(x + Math.sin(a) * d, z + Math.cos(a) * d);
    if (depth > bd) { bd = depth; best = a; }
  }
  return best;
}

// ------------------------------------------------------------------ spawning
export function personalCount() { return G.vehicles.filter((v) => v.personal).length; }

// spawn a catalog vehicle next to the player and put them behind the wheel
export function spawnForPlayer(key, opts = {}) {
  const P = G.player, e = entry(key);
  if (!e || P.state !== 'playing') return { ok: false, msg: 'לא זמין כרגע' };
  if (e.kind === 'air') {
    if (!G.air || !G.air.spawnFor) return { ok: false, msg: 'לא זמין' };
    return G.air.spawnFor(key, opts);
  }
  if (P.aircraft) P.exitJet ? P.exitJet(true) : null;
  // keep the world tidy: retire the oldest personal vehicle beyond eight
  const mine = G.vehicles.filter((v) => v.personal && v !== P.vehicle);
  while (mine.length >= 8) { const old = mine.shift(); if (!old.driver) removeVehicle(old); }
  if (!canSpawnVehicle()) {
    // free a slot from distant traffic
    const far = G.vehicles.filter((v) => !v.personal && !v.mission && v !== P.vehicle && !v.policeUnit).sort((a, b) => b.pos.distanceToSquared(P.pos) - a.pos.distanceToSquared(P.pos))[0];
    if (far) { if (G.traffic && G.traffic.cars) G.traffic.cars.delete(far); removeVehicle(far); }
  }
  if (!canSpawnVehicle()) return { ok: false, msg: 'יותר מדי כלי רכב בעולם' };
  const t = VTYPES[key];
  const px = P.pos.x, pz = P.pos.z;
  const yaw0 = P.vehicle ? P.vehicle.yaw : P.char.yaw;
  let spot, yaw = yaw0, moved = false;
  if (e.kind === 'boat') {
    spot = findWaterSpot(px, pz, t.sub ? 9 : Math.max(1.4, (t.draft || 0.5) + 0.9), Math.max(5, t.l * 0.6));
    if (!spot) return { ok: false, msg: 'לא נמצאו מים פתוחים' };
    yaw = seaward(spot.x, spot.z);
    moved = spot.d > 45;
  } else {
    const onLand = !G.city.isWater(px, pz) && !P.char.inWater && !(P.vehicle && (P.vehicle.t.boat || P.vehicle.swimming));
    if (onLand) spot = findLandSpot(px, pz, yaw0, t.l);
    if (!spot) {
      // at sea: deliver it to the nearest street
      const n = G.city.nearestNode(px, pz);
      if (!n) return { ok: false, msg: 'אין מקום' };
      spot = findLandSpot(n.x, n.z, 0, t.l) || { x: n.x, z: n.z, yaw: 0 };
      moved = true;
    }
    if (spot.far) moved = true;
    yaw = spot.yaw;
  }
  if (P.vehicle) P.exitVehicle(true);
  const v = spawnVehicle(key, spot.x, spot.z, yaw, { personal: true, color: opts.color, mod: opts.mod });
  if (!v) return { ok: false, msg: 'יותר מדי כלי רכב בעולם' };
  v.personal = true;
  if (opts.apply) opts.apply(v);
  if (opts.enter !== false) {
    P.char.pos.set(v.pos.x, v.pos.y, v.pos.z);
    P.enterVehicle(v);
    G.cam.snapBehind();
  }
  if (G.game && G.game.routeDirty !== undefined) G.game.routeDirty = true;
  return { ok: true, v, moved };
}
