import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G } from './globals.js';
import { makeTextures, setMaxAniso } from './textures.js';
import { City } from './city.js';
import { Sky } from './sky.js';
import { Props } from './props.js';
import { Input } from './input.js';
import { CameraRig } from './camera.js';
import { Effects } from './effects.js';
import { initVehicleRendering, spawnVehicle, getBodyMaterial, getBeamMaterial } from './vehicles.js';
import { EnvMap } from './env.js';
import { Traffic } from './traffic.js';
import { PedSystem } from './peds.js';
import { Police } from './police.js';
import { Weapons } from './weapons.js';
import { AudioSys } from './audio.js';
import { HUD } from './hud.js';
import { UI } from './ui.js';
import { Game } from './game.js';
import { Weather } from './weather.js';
import { TouchControls } from './touch.js';
import { AirForce } from './aircraft.js';
import './ufo.js'; // the flying saucer (registers itself with the air force)
import { spawnForPlayer } from './catalog.js';
import { Powers } from './powers.js';
import { World2 } from './world2.js';
import { Achievements } from './achievements.js';
import { Activities } from './activities.js';
import { Phone } from './ultimate.js';
import { WeaponWheel } from './wheel.js';
import { decorateCity, CityLife } from './life.js';
import { RandomEvents } from './events.js';
import { randomLook } from './character.js';
import { buildHumanGeometry } from './human.js';
import { H3, loadHumans } from './humans3/assets.js';
import { Atmos } from './atmos.js';
import { lerp } from './utils.js';

const bootFill = () => document.getElementById('bootFill');
const tick = (p) => new Promise((r) => { const f = bootFill(); if (f) f.style.width = p + '%'; setTimeout(r, 16); });

const mq = (q) => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
// phones / tablets: touch-first devices (iPadOS reports a desktop UA but has touch points)
G.isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) || (mq('(pointer: coarse)') && !mq('(pointer: fine)'));

function detectQuality() {
  const s = G.settings.quality;
  if (s !== 'auto') return s;
  return G.isMobile ? 'low' : 'high';
}

// v3: realistic people (MakeHuman CC0 bodies + CMU motion capture), bundled into the page as base64 text
async function loadPeople() {
  // the bundle sits after the game script in the page: wait until the parser has read all of it
  if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
  const el = document.getElementById('nb-humans');
  G.humans3 = H3;
  if (!el || G.settings.humans === 'classic') return;
  try {
    const b64 = el.textContent.replace(/\s+/g, '');
    el.remove();
    // decode in chunks (a multiple of 4 characters each) straight into one buffer
    const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
    const u = new Uint8Array((b64.length / 4) * 3 - pad);
    const CH = 1 << 20; let o = 0;
    for (let i = 0; i < b64.length; i += CH) {
      const bin = atob(b64.slice(i, i + CH));
      for (let k = 0; k < bin.length; k++) u[o++] = bin.charCodeAt(k);
    }
    let buf = u.buffer;
    if (el.dataset.enc === 'deflate') {
      if (typeof DecompressionStream === 'undefined') throw new Error('DecompressionStream not supported');
      buf = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
    }
    // phones and tablets get the atlas pages at half size (about 30 MB of GPU memory instead of ~110 MB)
    await loadHumans(buf, { textureScale: G.isMobile || G.quality === 'low' ? 0.5 : 1, onProgress: (p) => { const f = bootFill(); if (f) f.style.width = (66 + p * 12) + '%'; } });
  } catch (e) { console.warn('realistic people unavailable - using the classic ones', e); H3.failed = String(e && e.message || e); }
}

async function boot() {
  const params = new URLSearchParams(location.search);
  G.test = params.has('test');
  G.noLock = G.test && !params.has('lock');
  const game = new Game();
  G.game = game;
  game.loadSettings();
  try { await Promise.race([Promise.all([document.fonts.load('900 20px Rubik'), document.fonts.load('400 20px Rubik'), document.fonts.load('700 20px Rubik')]), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* ignore */ }
  await tick(5);
  const canvas = document.getElementById('gl');
  G.canvas = canvas;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    document.getElementById('boot').innerHTML = '<div class="boot-err">הדפדפן שלך לא תומך ב-WebGL או שהוא כבוי.<br>נסה לפתוח את הקובץ ב-Chrome או ב-Edge.</div>';
    return;
  }
  G.renderer = renderer;
  G.quality = detectQuality();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;
  setMaxAniso(renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  G.scene = scene;
  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.25, 3000);
  G.camera = camera;
  scene.add(camera);

  G.textures = makeTextures();
  await tick(20);
  const city = new City(G.textures);
  city.decorate = decorateCity;
  city.build(scene);
  G.city = city;
  G.world2 = new World2();
  G.world2.patchCity(city);
  await tick(55);
  G.props = new Props(scene, city);
  G.sky = new Sky(scene, G.quality);
  await tick(65);
  await loadPeople();
  G.input = new Input(canvas);
  G.cam = new CameraRig(camera);
  G.effects = new Effects(scene);
  initVehicleRendering(scene);
  G.traffic = new Traffic();
  G.pedSys = new PedSystem();
  G.life = new CityLife();
  G.events = new RandomEvents(); // muggings, street fights, people needing help, fender-benders
  G.spawnVehicle = spawnVehicle;
  G.life.initPumps();
  G.police = new Police();
  G.weapons = new Weapons(scene);
  G.air = new AirForce(scene);
  G.world2.build(scene);
  G.world2.initMarkers();
  G.powers = new Powers();
  G.audio = new AudioSys();
  G.weather = new Weather(scene);
  G.ach = G.achievements = new Achievements();
  const uiRoot = document.getElementById('ui');
  G.hud = new HUD(uiRoot);
  G.hud.show(false);
  G.ui = new UI(uiRoot);
  G.touch = new TouchControls(uiRoot);
  G.phone = new Phone(uiRoot);
  G.wheel = new WeaponWheel(uiRoot);
  G.acts = new Activities();
  G.phone.applyHud();
  G.touch.setEnabled(G.isMobile || mq('(pointer: coarse)'));
  // switch control scheme on the fly: a touch shows the on-screen controls, a mouse or keyboard hides them
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') G.touch.setEnabled(true);
    else if (e.pointerType === 'mouse' && !G.isMobile) G.touch.setEnabled(false);
  }, true);
  window.addEventListener('keydown', (e) => { if (/^(Key[WASDFM]|Arrow|Space|Escape|Shift)/.test(e.code) && !G.isMobile) G.touch.setEnabled(false); }, true);
  await tick(80);
  game.init();
  await tick(90);

  // headlight for player car (fixed light count -> no shader recompiles)
  const head = new THREE.SpotLight(0xfff1d0, 0, 55, 0.5, 0.55, 1.5);
  scene.add(head); scene.add(head.target);
  G.headlight = head;

  // environment reflections (cars, water, glass)
  G.env = new EnvMap(renderer);
  if (G.isMobile) G.env.size = 128;
  G.env.register(getBodyMaterial());
  G.env.register(city.waterMat, 0.5);
  if (city.facadeMats.glass) G.env.register(city.facadeMats.glass, 0.26);
  if (city.poolMat) G.env.register(city.poolMat, 0.35);
  G.air.reset(); // parked jets at the beach airbase

  // post processing (MSAA render target keeps edges smooth under bloom)
  const msaaRT = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 === false ? 0 : 4 });
  const composer = new EffectComposer(renderer, msaaRT);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.6, 0.45, 0.82);
  // sanitize bloom input: a single NaN/Inf pixel must never smear across the whole frame
  {
    const hp = bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.0); texel.rgb = min(texel.rgb, vec3(64.0));');
    hp.needsUpdate = true;
  }
  composer.addPass(bloom);
  const outputPass = new OutputPass();
  composer.addPass(outputPass);
  G.composer = composer;
  G.bloom = bloom;
  // wet streets, puddles, rain splashes and the cinematic grade (last pass, display space)
  G.atmos = new Atmos(scene);
  G.atmos.attach(outputPass);

  let maxPR = 1;
  const dpr = () => window.devicePixelRatio || 1;
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    if (G.atmos) G.atmos.resize(w * (G.pixelRatio || 1), h * (G.pixelRatio || 1));
  }
  G.applyQuality = () => {
    const q = G.settings.quality === 'auto' ? G.quality : G.settings.quality;
    G.activeQuality = q;
    const mob = G.isMobile;
    // phones have dense screens: render near CSS resolution and let the adaptive loop raise it when there is headroom
    if (mob) maxPR = Math.min(dpr(), q === 'low' ? (G.settings.quality === 'auto' ? 1.5 : 1) : q === 'medium' ? 1.35 : 1.75);
    else maxPR = q === 'low' ? 0.75 : q === 'medium' ? 1 : Math.min(dpr(), 1.35);
    G.pixelRatio = mob && G.settings.quality === 'auto' ? Math.min(1, maxPR) : maxPR;
    G.env.interval = q === 'low' ? 12 : q === 'medium' ? 6 : 3.5;
    renderer.setPixelRatio(G.pixelRatio);
    composer.setPixelRatio(G.pixelRatio);
    G.sky.sun.castShadow = q !== 'low';
    // people: where the detailed model gives way to the light one, and how far out they cast shadows
    G.humanQ = q === 'low' ? { lod: 18, shadow: 0, half: 26 } : q === 'medium' ? { lod: 23, shadow: 28, half: 34 } : { lod: 28, shadow: 42, half: 40 };
    // v3 people: detailed (faces) / medium / light model distances, animation half-rate distance, shadow distance
    G.humanQ3 = q === 'low' ? { hi: 7, md: 24, half: 22, shadow: 0 } : q === 'medium' ? { hi: 9, md: 30, half: 28, shadow: 24 } : { hi: 12, md: 38, half: 34, shadow: 40 };
    G.useBloom = q === 'high';
    G.traffic.setDensity(q); G.pedSys.setDensity(q); if (G.life) G.life.setDensity(q);
    if (G.atmos) G.atmos.setQuality(q);
    onResize();
  };
  window.addEventListener('resize', onResize);
  G.applyQuality();

  // input hooks
  G.input.onUnlock = () => { if (G.state === 'playing' && !G.test) game.pause(); };
  G.input.onBlur = () => G.touch.releaseAll();
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') game.pause(); });

  await tick(100);
  G.state = 'menu';
  const hideBoot = () => { const b = document.getElementById('boot'); if (!b) return; b.classList.add('hide'); setTimeout(() => b.remove(), 800); };
  if (G.test) {
    hideBoot();
    G.ui.mainMenu(game.hasSave());
  } else {
    // press-to-start gate (unlocks audio), then the studio intro, then the title screen
    G.ui.gate(() => {
      G.audio.init();
      if (G.touchMode) G.touch.immersive();
      G.ui.intro(() => { hideBoot(); G.audio.setMenuMusic(true); G.ui.mainMenu(game.hasSave()); });
    });
  }
  // audio unlock: iOS only accepts it inside touchend/click handlers, so keep trying until it runs
  const startAudio = () => {
    G.audio.init();
    if (G.audio.ctx && G.audio.ctx.state === 'running') for (const ev of ['pointerdown', 'keydown', 'touchend', 'click']) window.removeEventListener(ev, startAudio, true);
  };
  for (const ev of ['pointerdown', 'keydown', 'touchend', 'click']) window.addEventListener(ev, startAudio, true);

  window.__game = G;
  G.debug = {
    newGame: () => game.newGame(),
    teleport: (x, z) => { const P = G.player; if (P.vehicle) { P.vehicle.pos.set(x, city.groundHeight(x, z), z); } else P.char.pos.set(x, city.groundHeight(x, z), z); G.cam.snapBehind(); },
    setHour: (h) => { G.gameMinutes = h * 60; },
    // run the simulation without rendering. keys: array of KeyboardEvent codes held during sim
    sim: (sec, keys = [], mouse = []) => {
      const inp = G.input;
      for (const k of keys) inp.keys.add(k);
      for (const b of mouse) inp.mb[b] = true;
      const n = Math.round(sec * 30);
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        if (G.state !== 'playing') break;
        game.update(1 / 30);
        G.input.endFrame();
      }
      for (const k of keys) inp.keys.delete(k);
      for (const b of mouse) inp.mb[b] = false;
      return (performance.now() - t0) / n;
    },
    prep: () => {
      const P = G.player;
      if (P.state !== 'playing') { P.state = 'playing'; P.char.alive = true; P.char.fall = null; P.char.lying = 0; G.canvas.classList.remove('gray'); G.timeScale = 1; G.hud.hideBig(); }
      P.char.health = 100; G.police.clear();
      for (const c of [...G.police.cops]) G.pedSys.remove(c);
      G.police.units = [];
    },
    car: (key = 'sedan') => {
      const P = G.player;
      if (P.vehicle) P.exitVehicle(true);
      const x = P.char.pos.x, z = P.char.pos.z;
      const v = spawnVehicle(key, x, z, P.char.yaw, {});
      if (v) P.enterVehicle(v);
      return !!v;
    },
    jet: () => { G.player.state = 'playing'; return G.air.callJet(); },
    spawn: (key, opts) => { const r = spawnForPlayer(key, opts); return r.ok ? { ok: true, x: r.v.pos.x, z: r.v.pos.z, moved: r.moved } : r; },
    press: (code) => { G.input.pressed.add(code); G.input.keys.add(code); game.update(1 / 30); G.input.endFrame(); G.input.keys.delete(code); },
    click: (b = 0) => { G.input.mbPressed[b] = true; G.input.mb[b] = true; game.update(1 / 30); G.input.endFrame(); G.input.mb[b] = false; },
    look: (ctx = {}) => randomLook(undefined, ctx),
    buildCost: (lod, n = 10) => { const t = []; for (let i = 0; i < n; i++) { const L = randomLook(); const t0 = performance.now(); buildHumanGeometry(L, lod).dispose(); t.push(performance.now() - t0); } t.sort((a, b) => a - b); return t[n >> 1]; },
    info: () => ({ fr: renderer.info.render.frame, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, progs: renderer.info.programs.length }),
  };

  // main loop
  let last = performance.now();
  let ftAcc = 0, ftN = 0, adjustT = 0;
  const menuFocus = new THREE.Vector3(60, 0, -120);
  function frame(now) {
    requestAnimationFrame(frame);
    if (G.debug.noLoop) { last = now; return; } // (tests that drive the simulation themselves: no real-time frames)
    try { frameBody(now); } catch (e) { if (!frame.errLogged) { console.error(e); frame.errLogged = true; } }
  }
  function frameBody(now) {
    const realDt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    G.realTime += realDt;
    G.input.poll();
    const dt = Math.min(0.05, realDt) * G.timeScale;
    try {
      if (G.state === 'playing') game.update(dt);
      else if (G.state === 'menu') game.updateMenu(Math.min(0.05, realDt));
      G.touch.update();
    } catch (e) { console.error(e); }
    if (G.state === 'playing') G.weather.update(dt);
    if (G.atmos) G.atmos.update(realDt);
    const focus = G.state === 'menu' ? menuFocus : G.player.pos;
    const night = G.sky.update(realDt, G.gameMinutes, focus, camera.position);
    G.world2.postSky(realDt);
    // city lighting control from the phone: full neon or a blackout
    const lit = G.state === 'menu' ? night : G.lightsMode === 'on' ? Math.max(night, 0.85) : G.lightsMode === 'off' ? 0 : night;
    if (lit !== night) G.uniforms.uNight.value = lit;
    city.setNight(lit);
    renderer.toneMappingExposure = lerp(1.05, 1.25, night);
    G.env.update(realDt);
    getBeamMaterial().uniforms.uInt.value = Math.min(1, Math.max(0, (night - 0.35) * 2.2)) * 0.17;
    renderer.info.reset();
    const pv = G.player && G.player.vehicle;
    if (pv && night > 0.35 && G.state !== 'menu') {
      head.intensity = 38;
      const s = Math.sin(pv.yaw), c = Math.cos(pv.yaw);
      head.position.set(pv.pos.x + s * (pv.t.l / 2), pv.pos.y + 0.9, pv.pos.z + c * (pv.t.l / 2));
      head.target.position.set(pv.pos.x + s * 25, pv.pos.y - 1, pv.pos.z + c * 25);
      head.target.updateMatrixWorld();
    } else head.intensity = 0;
    if (G.useBloom) {
      bloom.strength = lerp(0.15, 0.55, night);
      bloom.threshold = lerp(0.92, 0.84, night);
      composer.render(realDt);
    } else renderer.render(scene, camera);
    G.input.endFrame();
    if (G.settings.quality === 'auto' && (G.state === 'playing' || G.state === 'menu') && !G.test) {
      ftAcc += realDt; ftN++; adjustT += realDt;
      if (adjustT > 2) {
        const avg = ftAcc / ftN;
        ftAcc = 0; ftN = 0; adjustT = 0;
        let pr = G.pixelRatio;
        const sun = G.sky.sun;
        const slow = G.isMobile ? 1 / 30 : 1 / 42, fast = G.isMobile ? 1 / 52 : 1 / 57;
        if (avg > slow) {
          // degrade step by step: resolution -> bloom -> shadow size -> shadows off
          if (pr > 0.85) pr = Math.max(0.85, pr - 0.15);
          else if (G.useBloom) G.useBloom = false;
          else if (sun.castShadow && sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
          else if (pr > 0.6) pr = Math.max(0.6, pr - 0.1);
          else if (sun.castShadow) sun.castShadow = false;
        } else if (avg < fast && pr < maxPR) pr = Math.min(maxPR, pr + 0.1);
        if (pr !== G.pixelRatio) { G.pixelRatio = pr; renderer.setPixelRatio(pr); composer.setPixelRatio(pr); onResize(); }
      }
    }
  }
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
  const b = document.getElementById('boot');
  if (b) b.innerHTML = '<div class="boot-err">אירעה שגיאה בטעינה:<br><small>' + (e && e.message) + '</small></div>';
});
