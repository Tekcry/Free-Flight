// Flight and running physics. The body is steered by forces; its attitude is a sprung mass
// that chases the direction the suit is pushing, so braking flares, turns bank and re-lights kick.
import * as T from 'three';
import { EYE, dip } from './cockpit.js';
import { EYE as SEAT } from './carbody.js';
import { v3, clamp, lerp, ss, damp, noise, U } from './util.js';
import { B } from './world.js';
import { MOON, STATION } from './sky.js';

export const R = .95;
const X = v3(1, 0, 0), Y = v3(0, 1, 0), Z = v3(0, 0, 1);
const a = v3(), b = v3(), c = v3(), d = v3(), e = v3(), n = v3(), q = new T.Quaternion(), q2 = new T.Quaternion(), m = new T.Matrix4(), MV = v3();
export const ZOOM = [1.42, 3.3, 5.2, 9], SHOULDER = .62; // the first is close in behind the right shoulder
const POWER = 1.35; // the jets always run at full rating; the trigger alone meters them

import { Ragdoll } from './ragdoll.js';
// a stick follower with no kink in it: starts and stops as an eased curve and never runs past the target
const ease = (s, to, w, dt) => { const e = Math.exp(-w * dt), d = s.x - to, k = s.v + w * d; s.x = to + (d + k * dt) * e; s.v = (s.v - w * k * dt) * e; return s.x; };
const fine = x => Math.sign(x) * Math.abs(x) ** 1.3;
const wrap = x => x - Math.round(x / 6.283185) * 6.283185;
export class Player {
  constructor(world, solids, on) {
    Object.assign(this, { world, solids, on }); this.pos = v3(-60, world.height(-60, 12) + R, 12); this.vel = v3(); this.acc = v3(); this.pv = v3(); this.q = new T.Quaternion(); this.w = v3(); this.nav = new T.Quaternion(); this.up = v3(0, 1, 0);
    this.gn = v3(0, 1, 0); this.steerS = { x: 0, y: 0 }; this.jet = { boot: 0, palm: 0, back: 0 }; this.R = .95; this.ship = null; this.sj = { boot: 0, palm: 0, back: 0 }; this.sx = { x: 0, v: 0 }; this.sy = { x: 0, v: 0 }; this.sv = { x: 0, v: 0 }; this.gate = 1; this.thr = 0; this.cr = 0; this.spool = 0; this.stream = 0; this.boostK = 0; this.flare = 0; this.climb = 0; this.roll = 0; this.rollV = 0; this.rollGoal = 0; this.spin = 0; this.charge = 0; this.hold = 0; this.launch = 0; this.stagger = 0; this.hero = 0; this.squash = 0; this.slide = 0; this.sprint = 0; this.panic = 0; this.shake = 0; this.airT = 0; this.gs = 0; this.gacc = 0; this.agl = 0; this.aim = 0; this.aimDir = v3(0, 0, 1); this.sputter = 0; this.scrape = 0; this.bank = 0; this.G = 1; this.mach = false; this.grounded = false; this.flying = false; this.sea = false; this.wet = false; this.inertia = 0; this.heavy = 0; this.offT = 0; this.rtT = 0; this.rtMax = 0; this.tx = this.ty = 0; this.adj = v3(); this.gust = v3(); this.bump = v3(); this.anchor = v3(); this.held = false; this.bumpT = 2; this.punch = 0; this.smash = null; this.load = 0; this.skid = 0; this.rag = null; this.doll = new Ragdoll(); this.suit = null; this.rise = 0; this.lock = false; this.free = 0; this.el = 0; this.crouch = 0; this.armour = false;
  }
  fwd(o) { return o.copy(Z).applyQuaternion(this.nav); }
  turnTo(dir, ang) { this.fwd(a); const k = clamp(a.dot(dir), -1, 1), t = Math.acos(k); if (t < 1e-4) return; b.crossVectors(a, dir); if (b.lengthSq() < 1e-8) b.copy(this.up).addScaledVector(a, -this.up.dot(a)); b.normalize(); this.nav.premultiply(q.setFromAxisAngle(b, Math.min(t, ang))); }
  levelTo(ang) { this.fwd(a); b.copy(this.up).addScaledVector(a, -this.up.dot(a)); const l = b.length(); if (l < .05) return; b.divideScalar(l); c.copy(Y).applyQuaternion(this.nav); const t = Math.atan2(d.crossVectors(c, b).dot(a), c.dot(b)); this.nav.premultiply(q.setFromAxisAngle(a, clamp(t, -ang, ang) * l)); }
  heading(o) { o.copy(X).applyQuaternion(this.nav); o.addScaledVector(this.up, -o.dot(this.up)); if (o.lengthSq() < 1e-4) o.set(1, 0, 0).addScaledVector(this.up, -this.up.x); o.normalize(); return o.cross(this.up).normalize(); }
  // the flight line is a heading and a climb angle against the local "up"; it can never end up rolled or upside down
  steer(yaw, climb) { const up = this.up, h = this.heading(c); if (yaw) h.applyAxisAngle(up, -yaw); this.el = clamp(climb, -1.42, 1.42); a.copy(h).multiplyScalar(Math.cos(this.el)).addScaledVector(up, Math.sin(this.el)); d.crossVectors(up, h).normalize(); b.crossVectors(a, d); m.makeBasis(d, b, a); this.nav.setFromRotationMatrix(m); }
  climbNow() { return Math.asin(clamp(this.fwd(a).dot(this.up), -1, 1)); }
  // --- knocked out: jets die, the body goes limp, then it gets up or re-lights ---
  crash(nn, vn, vt, kick) {
    if (this.rag || !this.suit) return; if (this.ship) { this.ship.wreck(); this.vel.multiplyScalar(0); this.on('ko', 1, nn.clone()); nn = v3().copy(this.up).multiplyScalar(6).add(nn).normalize(); vn = 600; this.launchOut = 1; } this.vel.multiplyScalar(0).addScaledVector(nn, Math.min(4.5, 1.2 + vn * .02)).addScaledVector(vt, Math.min(.12, 5 / (vt.length() + 1))); if (kick) this.vel.add(kick);
    this.q.multiply(q.setFromAxisAngle(Y, this.roll)); this.roll = this.rollV = this.rollGoal = this.spin = 0; this.suit.root.position.copy(this.pos); this.suit.root.quaternion.copy(this.q); this.doll.start(this.suit, this.vel, nn, this.w, vn); this.rag = this.doll; if (this.flying) { this.flying = false; this.on('cut'); } this.on('ko', Math.min(1, vn / 120), nn.clone());
    this.grounded = false; if (this.launchOut) { this.launchOut = 0; this.vel.addScaledVector(this.up, 14); } this.lock = true; this.thr = this.cr = this.spool = this.boostK = this.stream = this.launch = this.aim = this.stagger = this.hero = 0; this.airT = 1; this.offT = 0; this.w.set(0, 0, 0); this.slide = this.sprint = this.charge = this.hold = 0;
  }
  ragStep(dt, inp, g) {
    const D = this.rag, p = this.pos, up = this.up; D.step(dt, up, g, this.air, this.wet, this.world, this.solids); D.vel(this.vel); p.copy(D.p.P).addScaledVector(up, -.02); this.acc.set(0, 0, 0); this.agl = Math.max(0, this.space?.near ? this.space.near.floor(p, n) : p.y - this.world.height(p.x, p.z)); if (D.hitV > 5) this.on('thud', D.hitV);
    for (const i in this.jet) this.jet[i] = damp(this.jet[i], 0, 14, dt); this.bank = this.flare = this.climb = 0; this.steerS.x = this.steerS.y = 0; const relight = this.armour && D.t > .7 && (inp.toggle || inp.upTap || (!this.lock && inp.rt > .3)), up2 = D.rest > .45 && D.t > 1.1 || D.t > 6 && D.flat > 0;
    if (relight || up2) { this.rag = null; const old = p.clone(), h = this.heading(e).clone(), f = b.copy(Z).applyQuaternion(this.q), ff = v3().copy(f).addScaledVector(up, -f.dot(up)); void h; if (ff.lengthSq() > .09) { ff.normalize(); d.crossVectors(up, ff).normalize(); m.makeBasis(d, up, ff); this.nav.setFromRotationMatrix(m); } this.steer(0, 0); this.solids.resolve(p, R, () => { }); const y = this.world.height(p.x, p.z); if (p.y > y - 60) p.y = Math.max(p.y, y + R); this.rise = clamp(old.sub(p).dot(up), -1, 0); this.pv.copy(p); this.w.set(0, 0, 0); this.airT = .5; this.squash = .5; if (relight) { this.vel.addScaledVector(up, 4); this.ignite(); this.sputter = .5; } else { this.vel.set(0, 0, 0); this.grounded = true; this.hero = .55; } this.on('up'); }
  }
  ignite(hard) { if (this.flying) return; this.flying = true; this.sputter = hard ? 0 : this.airT > .5 ? .42 : .12; this.airOff = this.airT; this.on('ignite', hard ? 1 : .5); this.grounded = false; }
  cut() { this.flying = false; this.airT = .3; this.on('cut'); this.w.addScaledVector(X.clone().applyQuaternion(this.q), .8 + this.vel.length() * .004); }
  // turn to look along f, whichever way is up
  face(f) { const up = this.up; d.crossVectors(up, f).normalize(); b.crossVectors(d, up); m.makeBasis(d, up, b); this.nav.setFromRotationMatrix(m); this.q.copy(this.nav); }
  put(x, y, z) { this.rag = null; this.rise = 0; this.stagger = this.hero = 0; this.anchor.set(x, y, z); this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.pv.set(0, 0, 0); this.w.set(0, 0, 0); this.cr = this.thr = 0; this.sx.x = this.sx.v = this.sy.x = this.sy.v = this.sv.x = this.sv.v = 0; }

  // without the armour he is a man on foot: no jets, no charged leaps
  step(dt, inp, cam) {
    const p = this.pos, v = this.vel, w = this.world, up = this.up, R = this.R, ship = !!this.ship, su = this.suit, arm = this.armour = !su || su.suited, can = ship || arm, hum = !arm; const ax = ease(this.sx, fine(inp.lx), 15, dt), ay = ease(this.sy, fine(inp.ly), 15, dt), av = ease(this.sv, (inp.up ? 1 : 0) - (inp.down ? 1 : 0), 11, dt);
    // --- surroundings: air, gravity, which way is down ---
    const md = d.set(p.x - MOON.x, p.y - MOON.y, p.z - MOON.z).length(), moon = ss(2600, 1700, md); a.copy(Y).lerp(d.normalize(), moon).normalize();
    if (!this.space?.near) up.lerp(a, 1 - Math.exp(-dt * 4)).normalize();
    const nearSt = Math.hypot(p.x - STATION.x, p.z - STATION.z) < 260 && p.y > STATION.y - 10 && p.y < STATION.y + 60; let air = Math.exp(-Math.max(0, p.y) / 2600) * (p.y > 9000 ? 0 : 1), g = lerp(lerp(15, 0, ss(4500, 8800, p.y)), 4, moon) + (nearSt ? 6 : 0); this.air = air;
    const gl = this.space?.near, ga = gl ? this.space.alt : 1e9; if (gl) { const k = ss(2600, 800, ga); q.setFromUnitVectors(Y, a.copy(p).sub(gl.c).normalize()); q2.identity().slerp(q, k); a.copy(Y).applyQuaternion(q2); up.lerp(a, 1 - Math.exp(-dt * 4)).normalize(); g = lerp(g, gl.W.g, ss(2400, 900, ga)); air = this.air = Math.max(air, Math.exp(-Math.max(0, ga) / 2600) * ss(2300, 700, ga)); } this.G = g / 15;
    this.gNow = g; if (this.car) { this.rise = 0; this.lock = false; this.car.drive(dt, inp); this.car.sync(this); this.move = (this.move || v3()).set(0, 0, 0); return; }
    const floor = w.height(p.x, p.z); this.sea = floor < -.4 && !gl; const wet = this.sea && p.y < .2; if (wet !== this.wet) { this.wet = wet; this.on('splash', Math.abs(v.y)); }
    const vu = v.dot(up), sp = v.length();
    // --- stick in camera space ---
    const cf = a.copy(Z).applyQuaternion(cam.q).negate(); c.copy(cf).addScaledVector(up, -cf.dot(up)); if (c.lengthSq() < .01) c.copy(Y).applyQuaternion(cam.q).addScaledVector(up, -c.dot(up)); c.normalize(); const right = b.crossVectors(c, up).normalize(); const sx = inp.lx, sy = inp.ly, sl = Math.min(1, Math.hypot(sx, sy)); const move = this.move = (this.move || v3()).copy(c).multiplyScalar(sy).addScaledVector(right, sx); if (move.length() > 1) move.normalize(); MV.copy(move);
    const power = POWER; let thr = inp.rt; if (inp.boost && !this.grounded) thr = Math.max(thr, 1); if (inp.boost && this.grounded && inp.rt < .1) thr = 0; if (!can) thr = 0;
    // the ship cannot drive off the floor: it lifts straight up on its hover jets first, and only then does thrust push it forward
    const vt = ship && this.padStep(dt, thr); if (vt) thr = 0; this.vtol = damp(this.vtol || 0, vt ? 1 : 0, vt ? 10 : 5, dt); this.thr = damp(this.thr, thr, thr > this.thr ? 9 : 6, dt);
    for (const k of ['stagger', 'hero', 'squash', 'launch', 'aim', 'sputter']) this[k] = Math.max(0, this[k] - dt);

    // in the air the stick is read against the pilot's own heading: the camera has no say
    if (!this.grounded) { this.heading(move); d.crossVectors(move, up); if (this.flying && ship) move.multiplyScalar(0); else if (this.flying) { move.copy(MV); } else { move.multiplyScalar(sy).addScaledVector(d, sx); if (move.length() > 1) move.normalize(); } }
    if (this.lock && inp.rt < .1) this.lock = false; if (this.lock) { this.thr = thr = 0; } this.rise = damp(this.rise, 0, 5, dt);
    if (this.rag) { this.ragStep(dt, inp, g); return; }

    // --- buttons ---
    if (this.flying && !can) this.cut(); if (inp.toggle && can) { if (this.flying) this.cut(); else if (!this.grounded) this.ignite(); else { v.addScaledVector(up, 7); this.ignite(); } }
    { let w = 0; if (this.grounded && !ship && !this.car) { const L = this.world.ponds; if (L) for (const q of L) { const dx = p.x - q[0], dz = p.z - q[1], r = q[2] - .6; if (dx * dx + dz * dz < r * r) { w = ss(r, r - 1.6, Math.hypot(dx, dz)); break; } } } this.wade = damp(this.wade || 0, w, 7, dt); if (this.wade > .02) { const k = 1 - Math.min(1, this.wade * 2.4 * dt); v.x *= k; v.z *= k; } }
    if (this.grounded) {
      if (!can) { this.hold = this.charge = 0; if (inp.upTap && this.crouch < .6) { v.addScaledVector(up, 4.4 + Math.min(.9, this.gs * .11) - Math.min(0, vu)); this.grounded = false; this.airT = 0; this.on('jump'); } }
      else if (inp.up) { this.hold += dt; this.charge = clamp((this.hold - .16) / .95); if (this.charge > 0) this.on('charging', this.charge); }
      else if (this.hold > 0) { if (this.charge <= 0) { if (ship) { v.addScaledVector(up, 9); this.ignite(true); } else { v.addScaledVector(up, 8.8 - Math.min(0, vu)); this.grounded = false; this.airT = 0; this.on('jump'); } } else this.blast(this.charge, move, sl); this.hold = this.charge = 0; }
      if (vt && inp.rt > .12 && !this.lock) { this.squash = Math.max(this.squash, .1); if ((this.rtT += dt) > .12) { v.addScaledVector(up, 3); this.on('blast', .22); this.ignite(true); this.rtT = 0; } }
      else if (thr > .12 && inp.rt > .12 && !this.lock) { this.rtT += dt; this.rtMax = Math.max(this.rtMax, inp.rt); this.squash = Math.max(this.squash, .1); if (this.rtT > .09) { const k = this.rtMax * Math.min(1.1, .45 + power * .55); if (sl > .3 && !ship) { this.heading(d); a.copy(move).addScaledVector(up, -move.dot(up)).normalize(); this.turnTo(a.clone(), 9); } this.heading(e); if (this.rtMax > .75) { v.addScaledVector(up, 12 + 24 * k * k).addScaledVector(e, 26 * k * k); this.aimEl = .72; this.aim = .6; this.launch = .35; this.on('blast', k * .55); } else { v.addScaledVector(up, 5 + 7 * k); this.aimEl = .4; this.aim = .5; } this.ignite(true); this.rtT = this.rtMax = 0; } } else this.rtT = this.rtMax = 0;
    } else if (can) { this.hold = 0; this.charge = 0; if (inp.upTap && !this.flying && this.airT > .08) this.ignite(); if (!this.flying && inp.rt > .1 && !this.lock) this.ignite(); } else this.hold = this.charge = 0;
    if (!can) { } else if (inp.rollL) { this.rollGoal -= Math.PI * 2; this.dodge(-1); } if (can && inp.rollR) { this.rollGoal += Math.PI * 2; this.dodge(1); }

    // --- forces ---
    const A = e.set(0, 0, 0); this.gacc = 0; let lead = 0; const lift = this.flying ? this.spool : 0; A.addScaledVector(up, -g); let tx = 0, ty = 0, brk = 0;
    if (this.flying) {
      this.offT = 0; const sput = this.sputter > 0 ? (noise(U.uTime.value * 23, 3) > .05 ? .9 : .1) : 1; if (sput > .5 && this.sput0 < .5) this.on('pop'); this.sput0 = sput; this.spool = damp(this.spool, sput, this.sputter > 0 ? 40 : 9, dt);
      if (vt) this.boostK = damp(this.boostK, 0, 8, dt); const tgt = ss(.03, .28, thr) * (1 - .85 * inp.lt); if (this.cr < .08 && tgt > .2 && !this.surged) { this.surged = true; this.on('surge', thr); } if (tgt < .05) this.surged = false;
      this.cr = damp(this.cr, tgt, tgt > this.cr ? 6 : 3.4, dt); const cr = this.cr; if (ship) this.gate = 1; else if (cr < .12) this.gate = Math.abs(sy) > .3 ? 0 : 1; else this.gate = Math.abs(sy) < .2 ? 1 : Math.min(1, this.gate + dt * .8);
      const f = this.fwd(n); const bo = inp.boost && !vt && thr > .1 && inp.lt < .5 ? 1 : 0; if (bo && this.boostK < .1 && !this.b0) this.on('boost'); this.b0 = bo; this.boostK = damp(this.boostK, bo, bo ? 9 : 4, dt);
      // left stick only: sideways turns the heading, up and down sets the climb. Hovering, up and down flies forward and back instead.
      tx = this.tx = ax; ty = this.ty = ay * (inp.invert ? -1 : 1) * this.gate * this.gate; this.free = Math.abs(sy) > .05 ? 0 : this.free + dt;
      { const fast = lerp(1, .5, ss(120, 850, sp)); let el = this.climbNow(), yaw;
        if (ship) { yaw = tx * lerp(1.7, 1.25 * fast, cr * cr * (3 - 2 * cr)) * dt; if (this.aim > 0) el += (this.aimEl - el) * (1 - Math.exp(-dt * 7)); else { el += ty * 1.2 * fast * dt; if (Math.abs(el) < .32) el *= Math.exp(-dt * 1.5 * cr * ss(.3, 1.4, this.free) * ss(.32, .22, Math.abs(el))); } if (vt) el *= Math.exp(-dt * 5); if (cr < .15) el *= Math.exp(-dt * .6 * ss(1.2, 2.4, this.free)); this.lsx = this.lsy = 0; }
        else { // the suit flies where the view points. It has mass, so it swings round after the view at a limited rate and settles without hunting.
          const crs = cr * cr * (3 - 2 * cr), top = lerp(2.7, 1.9 * fast, crs); a.copy(Z).applyQuaternion(cam.q).negate(); const ce = Math.asin(clamp(a.dot(up), -1, 1)); a.addScaledVector(up, -a.dot(up)); let ang = 0; if (a.lengthSq() > 1e-4) { a.normalize(); const h = this.heading(d); ang = Math.atan2(b.crossVectors(h, a).dot(up), h.dot(a)); }
          this.yr = damp(this.yr || 0, clamp(ang * 5.5, -top, top), 11, dt); yaw = -this.yr * dt; const want = this.aim > 0 ? this.aimEl : ce * ss(.06, .3, cr), et = lerp(2.2, 1.7 * fast, crs); this.er = damp(this.er || 0, clamp((want - el) * (this.aim > 0 ? 7 : 5), -et, et), 11, dt); el += this.er * dt;
          // the left stick steers too, by turning the view: sideways always, up and down once under way
          this.lsx = ax * lerp(.55, 1, crs) * (sl > .1 && cr < .1 ? 0 : 1); this.lsy = ty * crs; tx = clamp(this.yr / top, -1, 1); ty = clamp(this.er / et, -1, 1); }
        this.steer(yaw, el); this.fwd(f); }
      this.steerS.x = damp(this.steerS.x, lerp(tx * .45, tx, cr), 14, dt); this.steerS.y = damp(this.steerS.y, ty * ss(.1, .5, cr), 14, dt);
      // hover: thrust cancels weight and chases a wanted velocity, limited like a real push
      const H = c.set(0, 0, 0), vert = vt ? .32 * Math.max(.6, inp.rt) : Math.abs(av) < .01 ? 0 : av; brk = inp.lt; this.fwd(f);
      if (this.launch <= 0 || cr > .2) { d.copy(move).multiplyScalar(ship ? 48 : 32).addScaledVector(up, vert * (ship ? 42 : 30) * (vert < 0 ? 1.5 : Math.min(1.2, .5 + power * .6))); const still = (ship || sl < .1 && Math.abs(ay) < .05) && !vert && brk < .1, t0 = U.uTime.value; d.sub(v); if (still && sp < 5) { if (!this.held) { this.held = true; this.anchor.copy(p); } a.copy(this.anchor).sub(p); if (a.length() > 2.5) this.anchor.lerp(p, dt * 2); d.addScaledVector(a, .75); } else this.held = false;
        if (cr < .5) { const k = (1 - cr * 2) * (.35 + .65 * Math.sqrt(air)) * (sp < 14 ? 1 : .4) * (ship ? .35 : 1); if ((this.bumpT -= dt) < 0) { this.bumpT = 1.6 + Math.random() * 3.4; this.bump.set(Math.random() - .5, (Math.random() - .5) * .8, Math.random() - .5).multiplyScalar(9 + Math.random() * 12); this.w.add(a.set(Math.random() - .5, (Math.random() - .5) * .8, Math.random() - .5).multiplyScalar(1.6 * k)); } this.bump.multiplyScalar(Math.exp(-dt * 3.2)); this.gust.set(noise(t0 * .55, 1.3) * 3.4 + noise(t0 * 1.7, 9.1) * 1.8, noise(t0 * .7, 21) * 2.6 + noise(t0 * 2.1, 5.5) * 1.2, noise(t0 * .5, 41) * 3.4 + noise(t0 * 1.6, 13) * 1.8).add(this.bump).multiplyScalar(k); A.add(this.gust); this.w.add(a.set(noise(t0 * .9, 61) * 2.4, noise(t0 * .6, 71) * 2.2, noise(t0 * .8, 81) * 2.4).multiplyScalar(dt * k)); } const busy = Math.min(1, Math.max(ship ? 0 : Math.abs(ay) * 1.6, Math.abs(vert))), lim = lerp(15 + sp * .13, 42 + sp * .05, busy) + brk * (45 + sp * .35); H.copy(d).multiplyScalar(brk > .1 ? 4.5 : 2.6); if (H.length() > lim) H.setLength(lim); } else H.copy(up).multiplyScalar(14);
      const S = d.set(0, 0, 0); if (cr > .01) { const T = (ship ? 255 + 1080 * this.boostK : 99 * power + 345 * this.boostK) * this.thr * (wet ? .75 : 1); S.copy(f).multiplyScalar(T); const al = v.dot(f), k = lerp(.5, 1.75, Math.sqrt(air)) * lerp(1, .78, this.boostK); if (al > 0) { a.copy(v).addScaledVector(f, -al); const keep = Math.exp(-dt * lerp(5.6, 4.2, this.boostK) * cr), s0 = v.length(); v.addScaledVector(a, keep - 1); const s1 = v.length(); if (s1 > .01) v.multiplyScalar(lerp(s1, s0, .8) / s1); } else { a.copy(v).addScaledVector(f, -al); S.addScaledVector(a, -k); } if (al < 0) S.addScaledVector(f, -al * 1.5); if (brk > .05 && sp > 1) S.addScaledVector(v, -brk * (60 + sp * .1) / sp); S.addScaledVector(f, -g * f.dot(up) * .95 * (1 - this.boostK * .6)); }
      lead = H.length() * (1 - cr); A.addScaledVector(up, g * lift * (1 - .22 * cr * Math.max(0, f.dot(up)))).addScaledVector(H, (1 - cr) * lift).addScaledVector(S, cr * lift);
      const kd = lerp(.00089, .00055, this.boostK) * Math.max(air, .012) + (sp > 1500 ? .0006 : 0); A.addScaledVector(v, -kd * sp * cr - .0007 * Math.min(sp, 320) * (1 - cr) * air);
      this.hv = (this.hv || v3()).copy(H); this.adj.lerp(H, 1 - Math.exp(-dt * 7));
    } else {
      this.spool = damp(this.spool, 0, 12, dt); this.cr = damp(this.cr, 0, 5, dt); this.boostK = damp(this.boostK, 0, 8, dt); this.offT += dt; this.steerS.x = damp(this.steerS.x, 0, 5, dt); this.steerS.y = damp(this.steerS.y, 0, 5, dt);
      if (!this.grounded) { this.airT += dt; A.addScaledVector(v, -.0023 * sp * air); A.addScaledVector(move, (hum ? 2.2 : 9) * Math.max(.2, air)); if (sl > .2 && this.airT < 1) { c.copy(move).addScaledVector(up, -move.dot(up)).normalize(); this.turnTo(c, dt * 6); } }
    }
    this.panic = clamp((-vu - 20) / 70);
    if (wet) { const dep = clamp((hum ? .36 + .34 * Math.min(1, sl) : .6) - p.y, 0, 1.4); A.addScaledVector(v, -(this.flying ? .30 + sp * .0062 : 1.4 + sp * .012) * Math.min(1, dep)); if (!this.flying) { A.addScaledVector(up, g * dep * 1.25); A.addScaledVector(move, hum ? 3.2 : 7); if (sl > .1 && !this.rag) { c.copy(move).addScaledVector(up, -move.dot(up)); if (c.lengthSq() > .01) this.turnTo(c.normalize(), dt * 3.5); } this.levelTo(dt * 6); } }

    // --- on foot ---
    if (this.grounded) {
      // a man walks, jogs and runs with the stick and sprints on L3; the armour is slower to get moving and slower to stop, but far faster flat out
      this.airT = 0; const boost = inp.boost && sl > .2 && this.crouch < .3 ? 1 : 0; this.sprint = damp(this.sprint, boost, 6, dt); this.crouch = damp(this.crouch, inp.down && !ship && this.charge <= 0 ? 1 : 0, 9, dt);
      const fast = hum ? 8.2 : 15, pace = boost ? fast : sl < .45 ? 1.7 * sl / .45 : lerp(1.7, hum ? 5.4 : 7.2, (sl - .45) / .55), top = ship ? 0 : pace / Math.max(boost ? 1 : sl, .05) * lerp(1, .32, this.crouch) * (this.charge > 0 ? .15 : 1) * (this.hero > .05 ? .1 : 1) * (this.stagger > .05 ? .4 : 1), vt = c.copy(move).multiplyScalar(top); vt.addScaledVector(this.gn, -vt.dot(this.gn));
      const tv = d.copy(v).addScaledVector(this.gn, -v.dot(this.gn)), s0 = tv.length(), back = sl > .1 ? -tv.dot(move) / (s0 * sl + 1e-3) : 0, skid = s0 > (hum ? 6.6 : 8.5) && (sl < .1 || back > .3), over = s0 > fast + 3 || skid; this.slide = damp(this.slide, over ? (skid ? .8 : 1) : 0, over ? 10 : 5.5, dt);
      const lim = over ? (skid ? (hum ? 15 : 13) + 6 * Math.max(0, back) : 20) : sl > .1 ? (hum ? lerp(13, 5.5, ss(1, fast, s0)) : lerp(9.5, 5, ss(1, fast, s0))) + (boost ? 2.5 : 0) : hum ? 15 : 11; a.copy(vt).sub(tv); const l = a.length(); this.boostF = boost; this.gacc = sl > .1 ? Math.min(l * 6, lim) * Math.sign(a.dot(tv) || 1) : -Math.min(l * 8, lim) * .6; if (l > 0) A.addScaledVector(a, Math.min(hum ? 7 : 5, lim / l)); if (over && s0 > 5) this.on('skid', s0);
      this.gs = s0; if (ship) this.steer(ax * 1.3 * dt, 0); else if (sl > .1) { c.copy(move).addScaledVector(up, -move.dot(up)).normalize(); this.turnTo(c, dt * (over ? 1.8 : hum ? lerp(10, 5, ss(1, 8, s0)) : lerp(7.5, 3, ss(1, 15, s0)))); } if (this.aimOn && !ship && this.shot && sl < .1) { c.copy(this.shot).addScaledVector(up, -this.shot.dot(up)); if (c.lengthSq() > .02) this.turnTo(c.normalize(), dt * 7); } this.fwd(n); c.copy(n).addScaledVector(up, -n.dot(up)); if (c.lengthSq() > .001) this.turnTo(c.normalize(), dt * (ship ? 3 : 12)); this.levelTo(dt * 12);
    } else { this.sprint = damp(this.sprint, 0, 6, dt); this.slide = damp(this.slide, 0, 6, dt); this.crouch = damp(this.crouch, 0, 9, dt); this.gs = 0; }

    // --- barrel roll: a sprung angle with its own momentum ---
    if (!this.flying && this.offT > .4) this.rollGoal = Math.round(this.roll / 6.2832) * 6.2832; if (inp.holdL) this.rollGoal = Math.min(this.rollGoal, this.roll - 2.4); if (inp.holdR) this.rollGoal = Math.max(this.rollGoal, this.roll + 2.4); if (!inp.holdL && !inp.holdR && Math.abs(this.rollGoal - this.roll) < 2.6) this.rollGoal = Math.round(this.rollGoal / 6.2832) * 6.2832;
    this.rollV += (clamp((this.rollGoal - this.roll) * 62, -120, 120) - this.rollV * 10.5) * dt; this.rollV = clamp(this.rollV, -13, 13); this.roll += this.rollV * dt; this.spin = Math.abs(this.rollV);

    // --- move, colliding in small steps ---
    this.acc.copy(A); if (this.flying || this.grounded) this.acc.addScaledVector(up, g * (this.grounded ? 1 : lift)); v.addScaledVector(A, dt); const was = this.grounded; let ground = false; this.touch = 0; const dist = v.length() * dt, k = Math.max(1, Math.min(48, Math.ceil(dist / (R * .9)))); this.solids.leaf = null;
    const gate = (o, nx, ny, nz) => { const q0 = -(v.x * nx + v.y * ny + v.z * nz); return !!this.smash && this.smash(o, nx, ny, nz, q0); };
    const hit = (nx, ny, nz, o) => { n.set(nx, ny, nz); const vn = v.dot(n), f = n.dot(up); if (f > .62) { ground = true; this.gn.lerp(n, .5).normalize(); } if (vn < 0) { this.ho = o; if (vn < -9) this.on('dig', -vn, n, o); n.set(nx, ny, nz); this.impact(-vn, n, f, was); } };
    for (let i = 0; i < k && !this.rag; i++) { p.addScaledVector(v, dt / k); const h = w.height(p.x, p.z); if (p.y - R < h && p.y > h - 400) { w.normal(p.x, p.z, n); p.y = h + R; hit(n.x, n.y, n.z); } this.solids.resolve(p, R, hit, gate); }
    if (this.rag) return;
    if (this.solids.leaf && sp > 6) this.on('leaf', this.solids.leaf);
    // stick to the ground when running over bumps and down steps
    if (was && !ground && !this.flying && v.dot(up) < 3) { a.copy(p).addScaledVector(up, -.55); b.copy(a); const h = w.height(a.x, a.z); let ok = false; if (a.y - R < h) { a.y = h + R; ok = true; } this.solids.resolve(a, R, (x, y, z) => { if (x * up.x + y * up.y + z * up.z > .62) ok = true; }); if (ok) { p.copy(a); ground = true; const q0 = v.dot(this.gn); if (q0 > 0) v.addScaledVector(this.gn, -q0); } }
    if (ground && this.flying) { if (this.cr < .3 && this.launch <= 0 && !(inp.up)) { this.flying = false; this.on('touch', 0); } else if (this.cr >= .3) { this.fwd(a); const f = a.dot(this.gn); if (f < .05) { a.addScaledVector(this.gn, .05 - f).normalize(); this.turnTo(a.clone(), dt * 9); } this.on('scrape', sp, this.gn, this.ho); } }
    if (ground && !this.flying && !was) this.airT = 0; this.grounded = ground && !this.flying;
    if (this.grounded) this.gn.lerp(up, dt * 2); this.agl = Math.max(0, gl ? gl.floor(p, n) - R : p.y - R - Math.max(floor, this.sea ? 0 : -99));
    const s1 = v.length(); if (air > .12 && s1 > 343 && !this.mach) { this.mach = true; this.on('mach'); } else if (s1 < 320) this.mach = false; this.load = damp(this.load, this.acc.length() / 60, 5, dt);
    this.attitude(dt, g, lead, brk, inp);
  }
  dodge(s) { this.on('roll', s);  if (this.flying) { a.copy(X).applyQuaternion(this.nav); this.vel.addScaledVector(a, -s * (20 + Math.min(60, this.vel.length() * .16))); } }
  // true while the ship still has to rise clear of the place it left before it may fly forward
  padStep(dt, thr) {
    const LIFT = 7, up = this.up; this.pad ||= { on: false, p: v3(), t: 0 }; const q = this.pad;
    if (this.grounded) { q.on = true; q.t = 0; q.p.copy(this.pos); }
    else if (!q.on && this.flying && thr > .1 && this.cr < .08 && this.agl < 4 && this.vel.length() < 14) { q.on = true; q.t = 0; q.p.copy(this.pos).addScaledVector(up, -Math.max(0, this.agl)); }
    if (!q.on || thr <= .1) return false; if (!this.grounded) q.t += dt; a.copy(this.pos).sub(q.p); const h = a.dot(up), side = a.addScaledVector(up, -h).length();
    if (h > LIFT || side > 30 || q.t > 2.5) { q.on = false; if (!this.grounded && this.flying) { this.aimEl = .22; this.aim = .7; } return false; } return true;
  }
  blast(k, move, sl) { const pw = 1.14 * (this.ship ? 1.6 : 1); a.copy(this.up); if (!this.ship && sl > .2) a.addScaledVector(move, .55).normalize(); this.vel.addScaledVector(a, (34 + 135 * k * k) * pw); this.flying = false; this.ignite(true); this.launch = .35 + .45 * k; this.spool = 1; this.on('blast', .35 + .65 * k); this.grounded = false; }
  impact(vn, nn, f, was) {
    const v = this.vel, s0 = v.length(); const hum = !this.armour && !this.ship; let hard = hum ? vn > (f > .62 ? 14.5 : 9) : f > .62 ? this.flying && this.cr >= .3 && vn > Math.max(15, s0 * .13) || !this.flying && !was && this.offT > .8 && s0 > 45 && vn < s0 * .8 : vn > 13; if (this.ship) hard = vn > (f > .62 ? Math.max(38, s0 * .2) : 34); if (hard) { a.copy(v).addScaledVector(nn, vn); this.crash(v3().copy(nn), vn, a.clone()); return; }
    if (f > .62) { v.addScaledVector(nn, vn); if (was || this.stagger > .2) return; const h = Math.min(1, vn / 60); if (vn > 15 && this.cr < .3 && !this.ship) { this.hero = .5 + .55 * h; this.on('slam', h); const t = v.length(); if (t > 24) v.multiplyScalar(.75); } else if (vn > 3) { this.squash = .14 + vn * .022; if (hum && vn > 8.5) { this.stagger = .25 + (vn - 8.5) * .05; this.squash += .15; v.multiplyScalar(.45); } this.on('land', vn); } if (this.cr >= .3 && vn > 20) { v.multiplyScalar(1 - .6 * h).addScaledVector(nn, Math.min(11, vn * .2)); this.cr *= 1 - .7 * h; this.stagger = .35 + .35 * h; this.w.addScaledVector(a.set(Math.random() - .5, Math.random() - .5, Math.random() - .5), 8); this.on('hit', h); } }
    else { v.addScaledVector(nn, vn); if (vn > 5) { this.fwd(a); const k = a.dot(nn); if (k < 0 && this.cr > .2) { a.addScaledVector(nn, -k).normalize(); this.turnTo(a.clone(), .25); } this.on('land', vn * .6); } }
  }
  // the ship keeps its nose on the flight line, rolls into turns, squats to brake and settles level in the hover
  shipAttitude(dt, inp) {
    const up = this.up, v = this.vel, sp = v.length(), f = this.fwd(c); this.stream = damp(this.stream, this.flying ? this.cr : 0, 6, dt); this.flare = 0; this.climb = 0; this.bank = damp(this.bank, this.steerS.x * lerp(.42, 1.15, this.stream), 6, dt); let pitch = 0, k = 46, cd = 12;
    if (this.flying && this.hv) { pitch = clamp(this.hv.dot(f) * .011, -.42, .34) * (1 - this.stream); } if (!this.flying && !this.grounded) { k = 3; cd = 1.2; if (this.offT > .3) this.w.addScaledVector(a.copy(X).applyQuaternion(this.q), dt * .8); } if (this.stagger > 0) { k *= .15; cd *= .3; }
    q.copy(this.nav).multiply(q2.setFromAxisAngle(Z, this.bank)).multiply(q2.setFromAxisAngle(X, pitch)); q2.copy(this.q).invert().premultiply(q); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); const s2 = Math.hypot(q2.x, q2.y, q2.z), an = 2 * Math.atan2(s2, q2.w); if (s2 > 1e-5) this.w.addScaledVector(a.set(q2.x, q2.y, q2.z).divideScalar(s2), an * k * dt); this.w.multiplyScalar(Math.exp(-cd * dt)); if (this.w.length() > 9) this.w.setLength(9); const wl = this.w.length(); if (wl > 1e-5) this.q.premultiply(q.setFromAxisAngle(a.copy(this.w).divideScalar(wl), wl * dt)).normalize();
    const j = this.jet, s = this.spool, jt = this.flying ? { boot: s * lerp(.10 + .25 * Math.abs(this.sy.x), .35 + .7 * this.thr, this.stream), palm: s * lerp(.62 + .3 * this.sv.x + .4 * this.vtol, .05, this.stream), back: s * lerp(.62 + .3 * this.sv.x + .4 * this.vtol, .05, this.stream) } : { boot: this.charge * .9, palm: this.charge * .6, back: this.charge * .6 }; for (const i in j) { this.sj[i] = damp(this.sj[i], clamp(jt[i], 0, 1.1), 12, dt); j[i] = this.sj[i]; } void sp; void inp;
  }
  attitude(dt, g, lead, brk, inp) {
    if (this.ship) return this.shipAttitude(dt, inp); const up = this.up, v = this.vel, sp = v.length(), L = n; let k = 52, cd = 12; const f = this.fwd(c);
    if (this.flying) {
      const st = this.cr * ss(4, 34, sp + this.cr * 14 + this.launch * 60); this.stream = damp(this.stream, st, 9, dt); const gr = Math.max(g, 8); L.copy(up).multiplyScalar(gr * lerp(1, .06, this.stream));
      if (this.hv && this.launch <= 0) { a.copy(this.hv).addScaledVector(up, -this.hv.dot(up)); const lim = gr * 1.75; a.multiplyScalar(.62); if (a.length() > lim) a.setLength(lim); L.addScaledVector(a, 1 - this.stream); }
      L.addScaledVector(f, 26 * this.stream); L.normalize(); a.copy(v).normalize(); const back = sp > 4 ? -L.dot(a) * (1 - this.stream) : 0; this.flare = damp(this.flare, clamp((back - .12) * 1.9) * ss(5, 22, sp), 9, dt); this.climb = damp(this.climb, clamp(v.dot(up) / 26) * (1 - this.stream) + this.launch, 7, dt);
      const lat = -this.steerS.x * 0 + this.steerS.x; this.bank = damp(this.bank, lat * 1.2 * this.stream, 7, dt); k *= .5 + .5 * this.spool; if (this.sputter > 0) { this.w.addScaledVector(a.set(noise(U.uTime.value * 9, 1), noise(U.uTime.value * 9, 5), noise(U.uTime.value * 9, 8)), dt * 70); k = 14; }
    } else {
      this.stream = damp(this.stream, 0, 7, dt); this.flare = damp(this.flare, 0, 7, dt); this.climb = damp(this.climb, 0, 5, dt); this.bank = damp(this.bank, 0, 6, dt); L.copy(up);
      if (this.grounded) { const s = this.gs; L.addScaledVector(f, clamp(s * .011 + this.gacc * .010, -.24, .45) - this.slide * .42); const tq = clamp(d.crossVectors(f, a.copy(this.move || f)).dot(up) * s * .035, -.32, .32); L.addScaledVector(a.crossVectors(up, f), tq); L.normalize(); k = 95; cd = 15; }
      else if (this.airT < .7 || this.wet) { k = 40; cd = this.wet ? 9 : cd; } // in the water he stays head up
      else { // no jets: keep tumbling, stick rotates the body, air slowly turns the belly to the wind
        a.copy(X).applyQuaternion(this.q); b.copy(Z).applyQuaternion(this.q); this.w.addScaledVector(a, inp.ly * 9 * dt).addScaledVector(b, inp.lx * 9 * dt); const belly = b.clone(), t = ss(14, 50, sp) * this.air; d.crossVectors(belly, a.copy(v).normalize()); this.w.addScaledVector(d, 9 * t * dt); this.w.multiplyScalar(Math.exp(-dt * (.35 + 1.5 * t))); k = 0; }
    }
    if (this.stagger > 0) { k *= .12; cd *= .3; }
    if (k > 0) {
      a.copy(X).applyQuaternion(this.nav); a.addScaledVector(L, -a.dot(L)); if (a.lengthSq() < .001) a.crossVectors(L, f); a.normalize(); b.crossVectors(L, a); const s = Math.sin(this.bank), co = Math.cos(this.bank); d.copy(a).multiplyScalar(co).addScaledVector(b, s); b.crossVectors(d, L).normalize(); m.makeBasis(d, L, b); q.setFromRotationMatrix(m);
      q2.copy(this.q).invert().premultiply(q); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); const s2 = Math.hypot(q2.x, q2.y, q2.z), an = 2 * Math.atan2(s2, q2.w); if (s2 > 1e-5) this.w.addScaledVector(a.set(q2.x, q2.y, q2.z).divideScalar(s2), an * k * dt); this.w.multiplyScalar(Math.exp(-cd * dt));
    }
    if (this.w.length() > 26) this.w.setLength(26); const wl = this.w.length(); if (wl > 1e-5) this.q.premultiply(q.setFromAxisAngle(a.copy(this.w).divideScalar(wl), wl * dt)).normalize();
    // jets: how hard each pair is working
    const j = this.jet, s = this.spool, cr = this.stream, t = this.thr, pw = 1, wk = clamp(lead / 45), vt = clamp(v.dot(up) / 40, -.3, .4), T = (.45 + .55 * t) * pw;
    const jt = this.flying ? { boot: s * lerp(.42 + .4 * wk + .4 * vt + this.launch, T, cr), palm: s * lerp(.34 + .55 * Math.max(this.flare, wk * .7) + .2 * vt + this.launch * .7, .3 + .4 * t * pw + this.boostK * .2, cr), back: s * lerp(.12 + .2 * wk + this.launch, .85 * T, cr) } : { boot: this.sprint * .42 + this.charge * .65, palm: this.charge * .5, back: this.sprint * .36 + this.charge * .35 };
    for (const i in j) j[i] = damp(j[i], clamp(jt[i], 0, 1.1), 16, dt);
  }
}

// Follows the flight line. The right stick only looks around; it never steers.
export class Cam {
  constructor(cam) { this.c = cam; this.q = new T.Quaternion(); this.fh = v3(0, 0, 1); this.ce = 0; this.oy = 0; this.op = -.08; this.idle = 9; this.sh = 0; this.off = v3(); this.dist = 6; this.rec = 0; this.fov = 62; this.kick = 0; this.zoom = 1; this.sz = 0; this.cz = 0; this.inside = false; this.air = 0; }
  shake(k) { this.sh = Math.min(1.6, this.sh + k); }
  view(yaw, pitch) { this.fh.set(-Math.sin(yaw), 0, -Math.cos(yaw)); this.oy = 0; this.ce = 0; this.op = pitch; this.pose(Y); }
  pose(up) { const el = clamp(this.ce + this.op, -1.45, 1.45), h = a.copy(this.fh).applyAxisAngle(up, -this.oy); b.copy(h).multiplyScalar(Math.cos(el)).addScaledVector(up, Math.sin(el)); c.crossVectors(h, up).normalize(); d.crossVectors(c, b); b.negate(); m.makeBasis(c, d, b); this.q.setFromRotationMatrix(m); }
  // from the seat: the ship carries the view, the right stick only turns the head
  seat(dt, p, inp) {
    const cam = this.c, g = p.ship.g, k = 1 - Math.exp(-dt * 6), look = Math.hypot(inp.rx, inp.ry); if (!this.was) { this.was = 1; this.hy = this.hp = 0; this.lx = this.ly = 0; this.fov = 74; this.lean = v3(); }
    this.lx = damp(this.lx, inp.rx, inp.kbm ? 60 : 20, dt); this.ly = damp(this.ly, inp.ry, inp.kbm ? 60 : 20, dt); this.hy = clamp(this.hy + this.lx * dt, -2.5, 2.5); this.hp = clamp(this.hp + this.ly * dt, -.95, 1.15); if (inp.recenter) this.rec = .7; this.rec = Math.max(0, this.rec - dt); if (look > .02) { this.idle = 0; this.rec = 0; } else if (p.aimOn) this.idle = 0; else this.idle += dt;
    const busy = p.thr > .05 || Math.hypot(inp.lx, inp.ly) > .1, r = this.rec > 0 ? 9 : this.idle > .7 && busy ? 3.2 * ss(.7, 1.4, this.idle) : 0; if (r) { const e = Math.exp(-dt * r); this.hy *= e; this.hp *= e; }
    // the body gives a little under load, and the airframe trembles at full power
    a.copy(p.acc).applyQuaternion(q.copy(g.quaternion).invert()).multiplyScalar(-.00032); if (a.length() > .035) a.setLength(.035); a.y *= .6; this.lean.lerp(a, k); this.sh = Math.max(0, this.sh - dt * 1.9); const t = U.uTime.value * 27, s = this.sh * this.sh * .018 + .0012 * p.boostK, st = p.steerS;
    this.fov = damp(this.fov, 74 + 7 * p.boostK + 3 * ss(100, 700, p.vel.length()), 4, dt); cam.fov = this.fov; cam.near = .25; cam.updateProjectionMatrix(); cam.position.copy(EYE).add(this.lean).applyQuaternion(g.quaternion).add(g.position); cam.position.y += noise(t, 2) * s * .25;
    cam.quaternion.copy(g.quaternion).multiply(q.setFromAxisAngle(Y, Math.PI - this.hy - st.x * .05)).multiply(q.setFromAxisAngle(X, dip(this.fov) + this.hp + noise(t, 1) * s)).multiply(q.setFromAxisAngle(Z, st.x * .03 + noise(t, 9) * s)); this.q.copy(cam.quaternion); cam.updateMatrixWorld(true);
    p.heading(this.fh); this.oy = 0; this.ce = p.el || 0; this.op = -.08; this.air = 1; this.dist = 5; this.r = 5; this.off.set(0, 0, 0);
  }
  // behind the wheel: the head leads into the corner and towards where a slide is really going
  drive(dt, p, inp) {
    const cam = this.c, car = p.car, look = Math.hypot(inp.rx, inp.ry); if (!this.was) { this.was = 1; this.hy = this.hp = 0; this.lx = this.ly = 0; this.fov = 70; this.lean = v3(); this.ld = 0; }
    this.lx = damp(this.lx, inp.rx, inp.kbm ? 60 : 20, dt); this.ly = damp(this.ly, inp.ry, inp.kbm ? 60 : 20, dt); this.hy = clamp(this.hy + this.lx * dt, -2.7, 2.7); this.hp = clamp(this.hp + this.ly * dt, -.9, .8); if (inp.recenter) this.rec = .7; this.rec = Math.max(0, this.rec - dt); if (look > .02) { this.idle = 0; this.rec = 0; } else this.idle += dt; const r = this.rec > 0 ? 9 : this.idle > .7 && car.v.length() > 3 ? 3.2 * ss(.7, 1.4, this.idle) : 0; if (r) { const e = Math.exp(-dt * r); this.hy *= e; this.hp *= e; }
    const f = car.fwd(a), vf = car.v.dot(f), l = b.copy(X).applyQuaternion(car.q), be = vf > 4 ? Math.atan2(car.v.dot(l), vf) : 0; this.ld = damp(this.ld, clamp(car.steer * .16 - be * .55, -.6, .6), 5, dt); a.copy(car.acc).applyQuaternion(q.copy(car.q).invert()).multiplyScalar(-.0046); if (a.length() > .09) a.setLength(.09); a.y *= .5; this.lean.lerp(a, 1 - Math.exp(-dt * 6)); this.sh = Math.max(0, this.sh - dt * 1.9); const sp = car.v.length(), t = U.uTime.value * 27, s = this.sh * this.sh * .02 + .0010 * p.boostK + .0009 * ss(20, 90, sp);
    this.fov = damp(this.fov, 70 + 8 * ss(15, 95, sp) + 4 * p.boostK, 4, dt); cam.fov = this.fov; cam.near = .12; cam.updateProjectionMatrix(); cam.position.copy(SEAT).add(this.lean).applyMatrix4(car.body.matrixWorld); cam.quaternion.copy(car.q).multiply(q.setFromAxisAngle(Y, Math.PI - this.hy - this.ld)).multiply(q.setFromAxisAngle(X, -.075 + this.hp - this.lean.z * .55 + noise(t, 1) * s)).multiply(q.setFromAxisAngle(Z, this.lean.x * .8 + noise(t, 9) * s)); this.q.copy(cam.quaternion); cam.updateMatrixWorld(true); p.heading(this.fh); this.oy = 0; this.ce = 0; this.op = -.1; this.air = 1; this.dist = 4.5; this.r = 4.5; this.off.set(0, 0, 0);
  }
  update(dt, p, inp, world, solids) {
    if (p.car && this.inside) return this.drive(dt, p, inp); if (p.ship && this.inside) return this.seat(dt, p, inp); this.was = 0; const Q = this.q, cam = this.c, up = p.up, F = this.fh, look = Math.hypot(inp.rx, inp.ry), car = p.car, fly = p.flying && !!p.ship || !!car, suitFly = p.flying && !p.ship && !car;
    F.addScaledVector(up, -F.dot(up)); if (F.lengthSq() < 1e-4) F.set(0, 0, 1).addScaledVector(up, -up.z); F.normalize(); const nh = p.heading(U3); if (car) { const s = car.v.length(); if (s > 5 && car.v.dot(nh) > 0) { a.copy(car.v).divideScalar(s).addScaledVector(up, -a.dot(up)); nh.lerp(a, .5 * ss(5, 14, s)).normalize(); } } const ang = Math.atan2(c.crossVectors(F, nh).dot(up), F.dot(nh));
    // on foot and in the suit the view is yours alone, and the suit flies where it points. The ship and the car carry the view with them, with your look-around added on top.
    if (!fly) { F.applyAxisAngle(up, -this.oy); this.oy = 0; this.op = clamp(this.op + this.ce, -1.45, 1.45); this.ce = 0; this.air = 0; if (inp.recenter) this.rec = .6; if (this.rec > 0) { F.applyAxisAngle(up, ang * (1 - Math.exp(-dt * 9))); this.op = damp(this.op, suitFly ? 0 : -.12, 9, dt); }
      if (suitFly) { F.applyAxisAngle(up, -(p.lsx || 0) * 1.75 * dt); this.op = clamp(this.op + (p.lsy || 0) * 1.35 * dt, -1.45, 1.45); if (!this.wf) this.lift = p.grounded || p.aim > 0 ? .8 : 0; if (this.lift > 0) { this.lift -= dt; if (look > .02) this.lift = 0; else if (this.op < .16) this.op = damp(this.op, .16, 5, dt); } } this.wf = suitFly; }
    else { if (!this.air) { this.air = 1; this.oy = wrap(this.oy + ang); F.copy(nh); } else F.applyAxisAngle(up, ang * (1 - Math.exp(-dt * (car ? 4.6 : lerp(5.5, 8, p.cr))))); this.ce = damp(this.ce, clamp(p.el, -1.25, 1.25) * .92, 6.5, dt); if (inp.recenter) this.rec = .6;
      const busy = p.thr > .05 || Math.hypot(inp.lx, inp.ly) > .1 || car && car.v.length() > 5, k = this.rec > 0 ? 9 : this.idle > .45 && busy ? 3.4 * ss(.45, 1.1, this.idle) : 0; if (k) { const e0 = Math.exp(-dt * k); this.oy *= e0; this.op = lerp(-.15, this.op, e0); } }
    this.rec = Math.max(0, this.rec - dt); if (look > .02) { this.idle = 0; this.rec = 0; } else if (p.aimOn) this.idle = 0; else this.idle += dt; this.lx = damp(this.lx || 0, inp.rx, inp.kbm ? 60 : 20, dt); this.ly = damp(this.ly || 0, inp.ry, inp.kbm ? 60 : 20, dt); this.oy = wrap(this.oy + this.lx * dt); this.op = clamp(this.op + this.ly * dt, -1.45 - this.ce, 1.45 - this.ce); this.pose(up);
    const sp = p.vel.length(), Z0 = car ? [4.9, 4.9, 7.4, 12][this.cz] : p.ship ? [11, 11, 17, 28][this.sz] : ZOOM[this.zoom], os = this.os = damp(this.os ?? 1, !p.ship && !car && !this.centre && this.zoom === 0 ? 1 : 0, 5, dt), aimed = this.side || 0, lie = p.flying ? p.stream : 0, want = (Z0 + os * (.80 * lie + .30 * (p.flying ? 1 - lie : 0) - .22 * aimed * (1 - lie) + (p.rag ? 1.4 : 0))) * (1 + (car ? .24 * ss(5, 95, sp) : 0) + (.22 * ss(10, 380, sp) + .12 * p.boostK) * (1 - .6 * os) - p.charge * .22 * (1 - .6 * os) + (p.hero > 0 ? .16 : 0)); this.dist = damp(this.dist, want, 3.5, dt); this.fov = damp(this.fov, 60 + (car ? 14 * ss(12, 95, sp) : 0) + (10 * ss(20, 700, sp) + 6 * p.boostK) * (1 - .45 * os) + p.charge * -6 - 5 * os * aimed, 5, dt); if (Math.abs(cam.fov - this.fov) > .02) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    c.copy(p.acc).multiplyScalar(-.009); const cl = .16 * Math.min(this.dist, 7) * (p.flying && p.stream < .3 ? .5 : 1); if (p.ship) c.multiplyScalar(2.2); if (c.length() > cl) c.setLength(cl); this.off.lerp(c, 1 - Math.exp(-dt * 4)); const at = b.copy(p.pos).addScaledVector(p.up, p.ship ? 1.9 : car ? .42 + .05 * this.dist : lerp((.62 - .3 * p.stream) * (.8 + this.dist * .045), .52 - .06 * lie, os)).add(this.off); { const k = this.side = damp(this.side || 0, p.aimOn ? 1 : 0, p.aimOn ? 9 : 3, dt); if (k > .002) { at.addScaledVector(a.copy(X).applyQuaternion(Q), (p.ship ? 0 : .135) * this.dist * k * (1 - os)).addScaledVector(a.copy(Y).applyQuaternion(Q), (p.ship ? .11 : .03) * this.dist * k); } }
    if (os > .002) { // slide out to the right, but never into a wall
      a.copy(X).applyQuaternion(Q); const w = (SHOULDER + .16 * lie) * os; let ok = w; for (let i = 1; i <= 5; i++) { const s = w * i / 5; if (solids.inside(at.x + a.x * s, at.y + a.y * s, at.z + a.z * s, .32)) { ok = w * (i - 1) / 5; break; } } this.sw = damp(this.sw ?? ok, ok, ok < (this.sw ?? ok) ? 20 : 5, dt); at.addScaledVector(a, this.sw); } a.copy(Z).applyQuaternion(Q); let r = this.dist; for (let i = 1; i <= 14; i++) { const s = this.dist * i / 14; if (solids.inside(at.x + a.x * s, at.y + a.y * s, at.z + a.z * s, .35)) { r = Math.max(lerp(.9, .55, os), s - lerp(.7, .35, os)); break; } } this.r = damp(this.r || r, r, r < (this.r || 9) ? 22 : 4, dt);
    cam.position.copy(at).addScaledVector(a, this.r); const h = world.height(cam.position.x, cam.position.z) + .5; if (cam.position.y < h) cam.position.y = h; if (p.sea && p.pos.y > .1 && cam.position.y < .5) cam.position.y = .5;
    this.sh = Math.max(0, this.sh - dt * 1.9); const t = U.uTime.value * 27, s = this.sh * this.sh * .035 + .0007 * p.boostK + p.charge * .0025; cam.quaternion.copy(Q).multiply(q.setFromAxisAngle(Z, -p.steerS.x * .05 * (p.flying ? p.cr : 0) + noise(t, 9) * s)).multiply(q.setFromAxisAngle(X, noise(t, 1) * s)).multiply(q.setFromAxisAngle(Y, noise(t, 5) * s));
    const near = Math.min(clamp((p.space?.near ? p.space.alt : cam.position.y) / 1500, .25, 2), p.ship ? 2 : clamp((this.r - 1.05) * .6, .15, 2)); if (Math.abs(cam.near - near) > .03) { cam.near = Math.max(.15, near); cam.updateProjectionMatrix(); } cam.updateMatrixWorld(true);
  }
}
const U3 = v3(0, 0, 1);
