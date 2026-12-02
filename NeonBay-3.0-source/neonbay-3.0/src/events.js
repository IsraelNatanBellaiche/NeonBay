// NEON BAY 3.0 — random street events: life happening around the hero, one at a time, away from missions.
//  * mugging: a thief knocks a passer-by down and runs off with the bag; stop him (knock him down) for a reward
//  * street fight: two people come to blows; a crowd gathers and films it; it ends on its own or when the hero
//    steps in
//  * someone needs help: a person lies hurt on the sidewalk calling for help; stand by them (F) to help them up
//  * fender-bender: two cars bump at low speed, the drivers get out and argue in the street
// Events are placed 35-90 m from the hero (out of sight when possible), shown on the minimap while they run,
// and cleaned up when they end or when the hero goes far away.
import * as THREE from 'three';
import { G } from './globals.js';
import { rng, dist, clamp } from './utils.js';
import { inView } from './traffic.js';
import { PedAI } from './peds.js';

const KINDS = ['mugging', 'fight', 'help', 'crash'];
const _q = [];

export class RandomEvents {
  constructor() {
    this.cur = null;
    this.cd = 40;           // first event after ~40 s of play
    this.enabled = true;
    this.log = [];          // (for the tests and the phone)
    this.people = [];       // the current scene's people (flagged inEvent while it lasts)
  }
  reset() { if (this.cur) this.end('reset', true); this.cd = 40; }

  // a sidewalk point 35-90 m away, preferably out of view
  spot(minD = 35, maxD = 90) {
    const P = G.player, city = G.city, pt = { x: 0, z: 0, side: 0 };
    const near = city.groups.filter((g) => Math.abs(g.cx - P.pos.x) < maxD + 40 && Math.abs(g.cz - P.pos.z) < maxD + 40);
    if (!near.length) return null;
    for (let t = 0; t < 24; t++) {
      const g = rng.pick(near);
      city.ringPoint(g, rng.range(0, g.ring.len), pt);
      const d = dist(pt.x, pt.z, P.pos.x, P.pos.z);
      if (d < minD || d > maxD) continue;
      if (t < 16 && inView(pt.x, 1, pt.z, 2)) continue;
      return { x: pt.x, z: pt.z, g, side: pt.side };
    }
    return null;
  }

  update(dt) {
    const P = G.player;
    if (!P || P.state !== 'playing' || !this.enabled) return;
    if (this.cur) { this.tick(dt); return; }
    this.cd -= dt;
    if (this.cd > 0) return;
    // only in the open city, on foot or driving slowly, no mission, no manhunt
    const busy = (G.missions && (G.missions.active || G.missions.taxi)) || (G.police && G.police.stars >= 2) || P.aircraft || (P.vehicle && Math.abs(P.vehicle.speed) > 18) || (G.powers && G.powers.flying);
    if (busy || Math.abs(P.pos.x) > 420 || Math.abs(P.pos.z) > 420) { this.cd = 10; return; }
    this.start(rng.pick(KINDS));
  }

  start(kind) {
    const ok = this['start_' + kind] ? this['start_' + kind]() : false;
    if (!ok) { this.cd = 8; return false; }
    this.cur.kind = kind; this.cur.t = 0;
    this.log.push({ kind, t: G.time, x: Math.round(this.cur.x), z: Math.round(this.cur.z) });
    return true;
  }
  end(result, quiet = false) {
    const e = this.cur; if (!e) return;
    this.cur = null;
    this.cd = rng.range(70, 150);
    if (e.cleanup) e.cleanup(result);
    for (const c of this.people) c.inEvent = false;
    this.people.length = 0;
    const L = this.log[this.log.length - 1]; if (L) L.result = result;
    if (!quiet && result === 'hero' && G.ach) G.ach.event('goodsamaritan');
  }
  reward(amount, html) {
    const P = G.player;
    if (P.addMoney) P.addMoney(amount);
    if (G.hud) G.hud.notify(html + ` <b class="g">+$${amount}</b>`, 4500);
    if (G.audio) G.audio.ui('select');
  }
  // an event that owns the F key right now (the player's own F handling steps aside)
  wantsF() { const e = this.cur; return !!(e && e.wantsF && e.wantsF()); }
  blips(out) {
    const e = this.cur; if (!e) return;
    const p = e.focus ? e.focus() : e;
    out.push({ x: p.x, z: p.z, type: 'event', edge: true });
  }
  tick(dt) {
    const e = this.cur, P = G.player;
    e.t += dt;
    const p = e.focus ? e.focus() : e;
    if (dist(p.x, p.z, P.pos.x, P.pos.z) > 200) { this.end('gone', true); return; }
    if (e.update) e.update(dt);
  }
  // a pedestrian made for an event (removed again at the end, unless it walks off as a normal person)
  person(x, z, look) {
    const c = G.pedSys.create(look || null, x, z);
    c.eventPerson = true; c.inEvent = true; // (inEvent: not recruited as an onlooker of its own scene)
    this.people.push(c);
    return c;
  }

  // ---------------------------------------------------------------- mugging
  start_mugging() {
    const s = this.spot(); if (!s) return false;
    const victim = this.person(s.x, s.z), thief = this.person(s.x + 1.2, s.z + 0.4, { role: 'gang' });
    victim.ai.state = 'idle'; victim.ai.holdT = 99;
    thief.ai.state = 'idle'; thief.ai.holdT = 99;
    thief.yaw = Math.atan2(victim.pos.x - thief.pos.x, victim.pos.z - thief.pos.z);
    const e = this.cur = { x: s.x, z: s.z, victim, thief, phase: 0, told: false, heroHit: -99 };
    e.focus = () => (thief.alive && !thief.removed ? thief.pos : victim.pos);
    // remember when the hero last hit him (someone else may land the last blow)
    const oh = thief.onHurt; thief.onHurt = (amt, att, type) => { if (att && att === G.player.char) e.heroHit = G.time; if (oh) oh(amt, att, type); };
    e.update = (dt) => {
      const P = G.player;
      if (e.phase === 0 && e.t > 1.2) {
        // the snatch: a shove, the victim goes down, the thief runs
        thief.punchN = (thief.punchN || 0) + 1;
        victim.knockdown((victim.pos.x - thief.pos.x) * 2, 2, (victim.pos.z - thief.pos.z) * 2);
        victim.setMood('fear', 6);
        thief.ai.threat = { x: victim.pos.x, z: victim.pos.z }; thief.ai.state = 'flee'; thief.ai.fleeT = 40; thief.ai.speed = 5.2;
        e.phase = 1;
        if (G.audio) G.audio.scream(victim.pos.x, victim.pos.z);
        if (dist(P.pos.x, P.pos.z, e.x, e.z) < 120 && G.hud) G.hud.notify('<b class="r">חטיפת תיק!</b> גנב בורח ברחוב — עצור אותו', 4500);
        G.pedSys.gatherAt(victim.pos.x, victim.pos.z, 3);
      }
      if (e.phase === 1) {
        if (thief.alive) thief.ai.fleeT = Math.max(thief.ai.fleeT, 5); // keeps running
        // stopped: knocked down or killed by the hero
        if ((!thief.alive || thief.fall) && G.time - e.heroHit < 4) {
          e.phase = 2;
          this.reward(120, '<b class="y">עצרת את הגנב</b> והתיק חזר לבעליו');
          if (victim.ai && victim.ai.pers) victim.ai.mem = { kind: 'thanks', t: G.time };
          victim.setMood('happy', 5); victim.lookTarget = P.char.pos;
          this.end('hero');
          return;
        }
        if (e.t > 45 || (thief.alive && dist(thief.pos.x, thief.pos.z, P.pos.x, P.pos.z) > 150)) this.end('escaped');
      }
    };
    e.cleanup = () => {
      for (const c of [victim, thief]) if (c.ai && c.ai.state === 'idle') { c.ai.holdT = 0.1; }
      if (thief.alive && thief.ai) { thief.ai.state = 'walk'; thief.ai.reattach && thief.ai.reattach(); }
    };
    return true;
  }

  // ---------------------------------------------------------------- street fight
  start_fight() {
    const s = this.spot(); if (!s) return false;
    const a = this.person(s.x, s.z), b = this.person(s.x + 1.1, s.z);
    for (const c of [a, b]) { c.ai.state = 'idle'; c.ai.holdT = 99; c.setMood('anger', 30); }
    const e = this.cur = { x: s.x, z: s.z, a, b, hits: 0, next: 1.5, gathered: false };
    e.focus = () => a.pos;
    e.update = (dt) => {
      const P = G.player;
      const live = a.alive && b.alive;
      if (!live) { this.end('over'); return; }
      // face each other, trade punches; now and then somebody goes down and gets up again
      const yaw = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
      if (!a.fall) a.yaw = yaw; if (!b.fall) b.yaw = yaw + Math.PI;
      const d = dist(a.pos.x, a.pos.z, b.pos.x, b.pos.z);
      if (d > 1.15 && !a.fall && !b.fall) { a.vel.x = Math.sin(yaw) * 1.2; a.vel.z = Math.cos(yaw) * 1.2; }
      e.next -= dt;
      if (e.next <= 0 && !a.fall && !b.fall) {
        e.next = rng.range(0.7, 1.4);
        const atk = rng.chance(0.5) ? a : b, def = atk === a ? b : a;
        atk.punchN = (atk.punchN || 0) + 1;
        if (G.audio) G.audio.punch(def.pos.x, def.pos.z);
        e.hits++;
        if (rng.chance(0.18)) def.knockdown((def.pos.x - atk.pos.x) * 3, 2, (def.pos.z - atk.pos.z) * 3);
      }
      // a crowd builds up: whoever walks by every few seconds may stop to watch (up to 8 people)
      e.gT = (e.gT || 0) - dt;
      if (e.t > 2 && e.gT <= 0 && (e.gn || 0) < 8) { e.gT = 3; e.gathered = true; e.gn = (e.gn || 0) + G.pedSys.gatherAt(a.pos.x, a.pos.z, Math.min(6, 8 - (e.gn || 0))); }
      // still furious (a passing siren or a fall only distracts them for a moment)
      for (const c of [a, b]) if (c.moodT < 0.5 && !c.fall) c.setMood('anger', 3);
      // the hero steps in (a punch, a drawn gun close by, or simply stepping between them): both run off
      const near = dist(P.pos.x, P.pos.z, a.pos.x, a.pos.z) < 6;
      e.closeT = !P.vehicle && Math.min(dist(P.pos.x, P.pos.z, a.pos.x, a.pos.z), dist(P.pos.x, P.pos.z, b.pos.x, b.pos.z)) < 2.2 ? (e.closeT || 0) + dt : 0;
      // one of them broke away on his own (ran from the hero, from a gunshot...): the fight is over either way
      const left = [a, b].some((c) => !c.fall && c.ai && c.ai.state !== 'idle');
      if ((a.lastHitBy === P.char || b.lastHitBy === P.char || (near && P.char.aim > 0.5) || (left && near) || e.closeT > 0.8) && e.t > 0.5) {
        for (const c of [a, b]) c.ai.panic(P.pos.x, P.pos.z, P.char);
        this.reward(40, '<b class="y">הפרדת את הקטטה</b>');
        this.end('hero'); return;
      }
      if (left && e.t > 0.5) { for (const c of [a, b]) if (c.ai.state === 'idle') c.ai.leaveSpot(true); this.end('over'); return; }
      if (e.t > 24) this.end('over');
    };
    e.cleanup = () => { for (const c of [a, b]) { c.setMood('neutral', 1); if (c.alive && c.ai && c.ai.state === 'idle') c.ai.leaveSpot(true); } };
    return true;
  }

  // ---------------------------------------------------------------- someone needs help
  start_help() {
    const s = this.spot(35, 70); if (!s) return false;
    const c = this.person(s.x, s.z);
    c.ai.state = 'idle'; c.ai.holdT = 999; c.act = 'sunbathe'; c.actVar = 0; c.setMood('sad', 999);
    c.yaw = rng.range(0, 6.28);
    const e = this.cur = { x: s.x, z: s.z, c, callT: 0, helpT: 0, told: false };
    e.focus = () => c.pos;
    // next to them, F means "help": it is not passed on to a parked car or a bench close by
    e.wantsF = () => !G.player.vehicle && c.alive && dist(G.player.pos.x, G.player.pos.z, c.pos.x, c.pos.z) < 2.6;
    e.update = (dt) => {
      const P = G.player;
      if (!c.alive) { this.end('dead'); return; }
      // calls for help now and then (lips move), the hero gets a message the first time he is near
      e.callT -= dt;
      if (e.callT <= 0) { e.callT = rng.range(3, 6); c.talking = 1.2; }
      const d = dist(P.pos.x, P.pos.z, c.pos.x, c.pos.z);
      if (!e.told && d < 60 && !P.vehicle) { e.told = true; if (G.hud) G.hud.notify('<b class="y">מישהו זקוק לעזרה</b> — גש אליו ולחץ <kbd>F</kbd>', 5000); }
      if (d < 2.6 && !P.vehicle) {
        if (G.input.hit('enter') || e.helpT > 0) {
          e.helpT += dt;
          if (e.helpT > 0.3) {
            c.act = null; c.setMood('happy', 6); c.lookTarget = P.char.pos;
            if (c.ai.pers) c.ai.mem = { kind: 'thanks', t: G.time };
            c.ai.holdT = 4; c.act = 'wave';
            this.reward(60, '<b class="y">עזרת לאדם שנפל</b> — הוא מודה לך');
            this.end('hero'); return;
          }
        }
      }
      if (e.t > 120) { c.act = null; c.ai.holdT = 0.1; this.end('left'); }
    };
    e.cleanup = (result) => { if (c.act === 'sunbathe') c.act = null; if (result !== 'hero') c.setMood('neutral', 1); };
    return true;
  }

  // ---------------------------------------------------------------- fender-bender
  start_crash() {
    const P = G.player;
    const cars = [...((G.traffic && G.traffic.cars) || [])].filter((v) => v.alive && v.driver && !v.isPolice && !v.isEMS && !v.t.boat && !v.t.bike && v.speed > 4);
    let made = false, follower = null;
    for (const v of cars) {
      const d = dist(v.pos.x, v.pos.z, P.pos.x, P.pos.z);
      if (d < 35 || d > 110) continue;
      if (!made && G.spawnVehicle && G.traffic.makeDriver) {
        // a following car in the same lane (spawned out of sight behind it)
        const s0 = Math.sin(v.yaw), c0 = Math.cos(v.yaw), bx = v.pos.x - s0 * 13, bz = v.pos.z - c0 * 13;
        if (!inView(bx, 1, bz, 3) && !G.city.grid.queryCircle(bx, bz, 2.2, _q).some((b) => b.maxY > 0.6) && !cars.some((w) => dist(w.pos.x, w.pos.z, bx, bz) < 6)) {
          const w = G.spawnVehicle('sedan', bx, bz, v.yaw);
          if (w) { w.sleeping = false; G.traffic.makeDriver(w, { cruise: Math.max(8, Math.abs(v.speed)) }); w.vel.copy(v.vel).addScaledVector({ x: s0, y: 0, z: c0 }, 2); w.speed = v.speed + 2; cars.push(w); made = true; follower = { w, v }; }
        }
      }
      // the car right behind it in the same lane, close enough to bump into it
      const s = Math.sin(v.yaw), co = Math.cos(v.yaw);
      const behind = (w) => w !== v && w.alive && w.driver && Math.abs(((w.yaw - v.yaw + 9.42) % 6.28) - 3.14) < 0.35 && (() => { const dx = w.pos.x - v.pos.x, dz = w.pos.z - v.pos.z, f = dx * s + dz * co, r = -dx * co + dz * s; return f < -3 && f > -30 && Math.abs(r) < 2.2; })();
      // (the follower spawned for this car first: it is the closest, and it is moving)
      const back = follower && follower.v === v && behind(follower.w) ? follower.w : cars.find(behind);
      if (!back) continue;
      // the one in front brakes hard; the one behind does not: a slow bump
      const e = this.cur = { x: v.pos.x, z: v.pos.z, v, w: back, phase: 0, h0: v.health + back.health };
      e.focus = () => v.pos;
      e.update = (dt) => {
        if (e.phase === 0) {
          v.input.throttle = -1; v.braking = true; v.input.handbrake = true;
          back.input.throttle = 0.6;
          // the driver behind is not looking: no braking for the car ahead and no swerving round it (the traffic AI
          // used to overtake the braking car now and then, and there was no accident)
          if (back.ai) { back.ai.ignoreObstacle = v; back.ai.passT = 0; }
          const sb = Math.sin(back.yaw), cb = Math.cos(back.yaw), rx = v.pos.x - back.pos.x, rz = v.pos.z - back.pos.z;
          back.input.steer = clamp(Math.atan2(rx * -cb + rz * sb, Math.max(0.5, rx * sb + rz * cb)) * 2.2, -1, 1);
          const dd = dist(v.pos.x, v.pos.z, back.pos.x, back.pos.z);
          if (e.t > 9 || G.vehicles.indexOf(v) < 0 || G.vehicles.indexOf(back) < 0) { this.end('nobump', true); return; } // traffic got in the way (or a car left the world): no accident this time
          // contact: bumper to bumper (the collision solver never lets two cars overlap, so the old test of 0.62 car
          // lengths between centres only fired for crooked hits — a straight rear-end bump ended as 'nobump'), or damage
          const reach = (v.t.l + back.t.l) * 0.5;
          if (dd < reach + 0.4 || (dd < reach + 1.5 && v.health + back.health < e.h0 - 1)) {
            e.phase = 1; e.t1 = e.t;
            if (G.audio) G.audio.crash(v.pos.x, v.pos.z, 0.4);
            // both drivers get out and argue
            for (const car of [v, back]) { car.input.throttle = 0; car.input.handbrake = true; car.vel.multiplyScalar(0.2); }
            const d1 = v.ejectDriver(false), d2 = back.ejectDriver(false);
            e.d1 = d1; e.d2 = d2;
            for (const d of [d1, d2]) if (d) { d.ai && (d.ai.state = 'idle'); if (d.ai) d.ai.holdT = 99; d.setMood('anger', 20); d.inEvent = true; this.people.push(d); }
            e.gn = G.pedSys.gatherAt(v.pos.x, v.pos.z, 4); e.gT = 3;
          }
          return;
        }
        e.gT -= dt;
        if (e.gT <= 0 && e.gn < 6) { e.gT = 3; e.gn += G.pedSys.gatherAt(v.pos.x, v.pos.z, Math.min(3, 6 - e.gn)); }
        // arguing: they face each other and gesture
        const d1 = e.d1, d2 = e.d2;
        if (d1 && d2 && d1.alive && d2.alive) {
          const yaw = Math.atan2(d2.pos.x - d1.pos.x, d2.pos.z - d1.pos.z);
          d1.yaw = yaw; d2.yaw = yaw + Math.PI;
          const dd = dist(d1.pos.x, d1.pos.z, d2.pos.x, d2.pos.z);
          if (dd > 2.2) { d1.vel.x = Math.sin(yaw) * 1.1; d1.vel.z = Math.cos(yaw) * 1.1; }
          d1.act = 'talk'; d2.act = 'talk'; d1.talking = 1; d2.talking = 1;
          // still furious after a passing siren or anything else that caught their eye (talking alone reads as happy)
          for (const d of [d1, d2]) if (d.moodT < 0.5 && d.ai && d.ai.state === 'idle') d.setMood('anger', 4);
        }
        if (e.t - e.t1 > 18) this.end('over');
      };
      e.cleanup = () => {
        for (const d of [e.d1, e.d2]) if (d && d.alive && d.ai) { d.act = null; d.talking = 0; d.setMood('neutral', 1); if (d.ai.leaveSpot) d.ai.leaveSpot(true); }
        for (const car of [v, back]) if (car.input) car.input.handbrake = false;
        if (back.ai && back.ai.ignoreObstacle === v) back.ai.ignoreObstacle = null;
      };
      return true;
    }
    return false;
  }
}
void THREE; void _q; void PedAI;
