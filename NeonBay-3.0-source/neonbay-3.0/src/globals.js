// Shared game context
export const G = {
  scene: null,
  camera: null,
  renderer: null,
  composer: null,
  canvas: null,
  state: 'boot', // boot | menu | playing | paused | map | dead
  time: 0, // seconds of simulated play
  realTime: 0,
  dt: 0,
  timeScale: 1,
  gameMinutes: 17 * 60 + 30, // time of day in minutes
  night: 0, // 0 = full day, 1 = full night
  uniforms: { uNight: { value: 0 }, uTime: { value: 0 } },
  city: null,
  player: null,
  vehicles: [],
  peds: [],
  effects: null,
  audio: null,
  hud: null,
  ui: null,
  input: null,
  cam: null,
  police: null,
  traffic: null,
  pedSys: null,
  weapons: null,
  missions: null,
  sky: null,
  pickups: null,
  props: null,
  test: false,
  settings: {
    quality: 'auto', // low | medium | high | auto
    volume: 0.8,
    music: 0.6,
    sensitivity: 1.0,
    invertY: false,
    showFps: false,
    fov: 66,
    sandbox: true, // all weapons + unlimited money
  },
  stats: { kills: 0, carsStolen: 0, jumps: 0, distance: 0, missions: 0, tokens: 0 },
  counters: {}, // resource accounting for the tests (objects made / freed)
  timers: [],   // game-time delayed actions (later()): they follow pause, slow motion and the test simulation
};
// run fn after `sec` seconds of game time (not wall-clock time like setTimeout)
export function later(sec, fn) { G.timers.push({ t: G.time + sec, fn }); }
export function runTimers() {
  const T = G.timers; if (!T.length) return;
  for (let i = T.length - 1; i >= 0; i--) {
    const k = T[i];
    if (G.time >= k.t) { T.splice(i, 1); try { k.fn(); } catch (e) { console.error(e); } }
  }
}

export const WORLD = {
  PITCH: 80,
  ROAD_W: 14,
  SIDEWALK: 4,
  NX: 10,
  NZ: 10,
  WATER_Y: -0.45,
  CURB: 0.15,
};
WORLD.HALF = (WORLD.NX * WORLD.PITCH) / 2; // 400
WORLD.LAND_MIN_X = -WORLD.HALF - 15; // promenade edge (beach beyond)
WORLD.LAND_MAX_X = WORLD.HALF + 30;
WORLD.LAND_MIN_Z = -WORLD.HALF - 30;
WORLD.LAND_MAX_Z = WORLD.HALF + 30;
WORLD.BEACH_MIN_X = -WORLD.HALF - 100;
