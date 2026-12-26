// A limp body: fourteen linked points that fall, hit the world and drag, then hand their pose to the suit's joints.
import * as T from 'three';
import { v3, clamp } from './util.js';

const PT = { P: .15, C: .16, H: .16, SL: .11, SR: .11, EL: .07, ER: .07, WL: .07, WR: .07, HL: .12, HR: .12, KL: .08, KR: .08, FL: .10, FR: .10 }, N = Object.keys(PT);
const X = v3(1, 0, 0), Y = v3(0, 1, 0), a = v3(), b = v3(), c = v3(), d = v3(), e = v3(), n = v3(), m = new T.Matrix4(), q = new T.Quaternion(), eu = new T.Euler();
const free = o => o.t === 9 || o.lamp !== undefined || !!o.balloon || !!o.rock;
export class Ragdoll {
  constructor() { this.on = false; this.p = {}; this.o = {}; for (const k of N) { this.p[k] = v3(); this.o[k] = v3(); } this.links = null; this.t = 0; this.rest = 0; this.touch = 0; this.hitV = 0; this.Q = { P: new T.Quaternion(), C: new T.Quaternion() }; }
  // read the joints as they stand right now
  start(suit, vel, nn, w, vn) {
    const B = suit.b, g = { P: B.hips, C: B.head, SL: B.shL, SR: B.shR, EL: B.elL, ER: B.elR, WL: B.haL, WR: B.haR, HL: B.hpL, HR: B.hpR, KL: B.knL, KR: B.knR, FL: B.ftL, FR: B.ftR }; suit.root.updateMatrixWorld(true);
    for (const k in g) this.p[k].setFromMatrixPosition(g[k].matrixWorld); this.p.H.set(0, .16, .01).applyMatrix4(B.head.matrixWorld);
    if (!this.links) { // rest lengths, measured once with every joint straight
      const s = N.map(k => k), L = this.links = [], D = suit.rest, len = (i, j) => D[i].distanceTo(D[j]), tie = (i, j, k = 1, lo = 1, hi = 1) => L.push([i, j, len(i, j) * lo, len(i, j) * hi, k]); void s;
      for (const [i, j] of [['P', 'HL'], ['P', 'HR'], ['HL', 'HR'], ['C', 'SL'], ['C', 'SR'], ['SL', 'SR'], ['P', 'C'], ['C', 'H'], ['SL', 'EL'], ['SR', 'ER'], ['EL', 'WL'], ['ER', 'WR'], ['HL', 'KL'], ['HR', 'KR'], ['KL', 'FL'], ['KR', 'FR']]) tie(i, j);
      // the spine bends a little, joints stop before they fold through themselves
      for (const [i, j] of [['P', 'SL'], ['P', 'SR'], ['C', 'HL'], ['C', 'HR'], ['SL', 'HL'], ['SR', 'HR']]) tie(i, j, .5, .94, 1.06); for (const [i, j] of [['SL', 'HR'], ['SR', 'HL']]) tie(i, j, .4, .90, 1.08);
      tie('H', 'P', .5, .88, 1.02); tie('H', 'SL', .4, .78, 1.3); tie('H', 'SR', .4, .78, 1.3); for (const s of ['L', 'R']) { tie('S' + s, 'W' + s, .6, .42, 1); tie('H' + s, 'F' + s, .6, .48, 1); tie('C', 'K' + s, .5, .55, 1.1); }
      const far = (i, j, r) => L.push([i, j, r, 9, .5]); far('KL', 'KR', .15); far('FL', 'FR', .16); far('EL', 'P', .26); far('ER', 'P', .26); far('WL', 'P', .22); far('WR', 'P', .22); far('WL', 'H', .22); far('WR', 'H', .22);
    }
    // the trunk stops, the limbs still carry some of the old speed into the surface
    const dt = 1 / 120, push = Math.min(11, vn * .07 + 2); this.dt = dt; for (const k of N) { const f = k === 'P' || k === 'C' ? 0 : k[0] === 'S' || k === 'HL' || k === 'HR' ? .25 : 1; c.copy(this.p[k]).sub(this.p.P); a.crossVectors(w, c).multiplyScalar(.35).add(vel).addScaledVector(nn, -push * f); a.x += (Math.random() - .5) * 3 * f; a.y += (Math.random() - .5) * 3 * f; a.z += (Math.random() - .5) * 3 * f; this.o[k].copy(this.p[k]).addScaledVector(a, -dt); }
    this.on = true; this.t = 0; this.rest = 0; this.hitV = 0; this.ez = {};
  }
  vel(o) { return o.copy(this.p.P).sub(this.o.P).add(d.copy(this.p.C).sub(this.o.C)).multiplyScalar(.5 / this.dt); }
  step(dt, up, g, air, wet, world, solids) {
    const { p, o } = this; this.flat = 0; const k = dt / this.dt; this.dt = dt; this.t += dt; this.touch = 0; this.hitV = 0; const wat = wet ? Math.exp(-dt * 2.4) : Math.exp(-dt * (.06 + .10 * air)); let mv = 0;
    for (const i of N) { const P = p[i], O = o[i]; a.copy(P).sub(O).multiplyScalar(k * wat); const l = a.length(), lim = 60 * dt; if (l > lim) a.multiplyScalar(lim / l); mv += l; O.copy(P); P.add(a).addScaledVector(up, -g * dt * dt * (wet && P.y < 0 ? -.12 : 1)); }
    for (let it = 0; it < 7; it++) for (const [i, j, lo, hi, s] of this.links) { const A = p[i], B = p[j], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, want = l < lo ? lo : l > hi ? hi : l; if (want === l) continue; const f = (l - want) / l * .5 * s; A.x += dx * f; A.y += dy * f; A.z += dz * f; B.x -= dx * f; B.y -= dy * f; B.z -= dz * f; }
    for (const i of N) { const P = p[i], O = o[i], r = PT[i], rub = (nx, ny, nz) => { a.copy(P).sub(O); n.set(nx, ny, nz); const vn = a.dot(n); a.addScaledVector(n, -vn); const f = .30 * Math.max(.12, n.dot(up)); O.addScaledVector(a, f); if (vn < 0) { O.addScaledVector(n, vn * 1.12); if (-vn / dt > this.hitV) this.hitV = -vn / dt; } this.touch++; if (n.dot(up) > .6) this.flat++; };
      const h = world.height(P.x, P.z); if (P.y - r < h && P.y > h - 60) { world.normal(P.x, P.z, e); const dep = (h + r - P.y) * Math.max(.2, e.y); a.copy(P); P.addScaledVector(e, dep); O.addScaledVector(e, dep); const x = e.x, y = e.y, z = e.z; rub(x, y, z); }
      b.copy(P); solids.resolve(P, r, (x, y, z) => { c.copy(P).sub(b); O.add(c); b.copy(P); rub(x, y, z); }, free); }
    const sp = mv / N.length / dt; this.sp = sp; this.rest = sp < .7 && this.flat > 1 || this.rest > .3 && sp < 1.2 ? this.rest + dt : 0;
  }
  // turn points into joint angles. body: the pilot's own rotation, set to the pelvis
  write(suit, body, x, I) {
    const p = this.p, up = a.copy(p.C).sub(p.P).normalize().clone(), frame = (l, r, Q) => { b.copy(l).sub(r); b.addScaledVector(up, -b.dot(up)).normalize(); c.crossVectors(b, up); m.makeBasis(b, up, c); return Q.setFromRotationMatrix(m); };
    frame(p.HL, p.HR, body); const QC = frame(p.SL, p.SR, this.Q.C), out = (name, Q, par) => { q.copy(par).invert().multiply(Q); eu.setFromQuaternion(q, 'ZXY'); const i = I[name]; x[i] = eu.x; x[i + 1] = eu.y; x[i + 2] = eu.z; }; x[I.hips] = x[I.hips + 1] = x[I.hips + 2] = 0; out('chest', QC, body);
    // head: up axis along the neck
    { d.copy(p.H).sub(p.C).normalize(); b.copy(X).applyQuaternion(QC); b.addScaledVector(d, -b.dot(d)).normalize(); c.crossVectors(b, d); m.makeBasis(b, d, c); out('head', new T.Quaternion().setFromRotationMatrix(m), QC); }
    const limb = (S, E, W, U, L, par, sg) => { const u = b.copy(p[E]).sub(p[S]).normalize(), l = c.copy(p[W]).sub(p[E]).normalize(), z = e.copy(l).addScaledVector(u, -l.dot(u)).multiplyScalar(sg); const pz = d.set(0, 0, 1).applyQuaternion(par); pz.addScaledVector(u, -pz.dot(u)); if (pz.lengthSq() < .02) pz.set(0, 1, 0).applyQuaternion(par).addScaledVector(u, -n.set(0, 1, 0).applyQuaternion(par).dot(u)); z.addScaledVector(pz.normalize(), .18); const old = this.ez[U]; if (old) z.addScaledVector(old, .25 * Math.max(0, 1 - z.length())); z.addScaledVector(u, -z.dot(u)).normalize(); (this.ez[U] ||= v3()).copy(z); const ang = Math.acos(clamp(u.dot(l), -1, 1)); u.negate(); n.crossVectors(u, z); m.makeBasis(n, u, z); out(U, new T.Quaternion().setFromRotationMatrix(m), par); const i = I[L]; x[i] = -sg * ang; x[i + 1] = x[i + 2] = 0; };
    limb('SL', 'EL', 'WL', 'shL', 'elL', QC, 1); limb('SR', 'ER', 'WR', 'shR', 'elR', QC, 1); limb('HL', 'KL', 'FL', 'hpL', 'knL', body, -1); limb('HR', 'KR', 'FR', 'hpR', 'knR', body, -1);
    for (const k of ['haL', 'haR']) { x[I[k]] = -.25; x[I[k] + 1] = x[I[k] + 2] = 0; } for (const k of ['ftL', 'ftR']) { x[I[k]] = .45; x[I[k] + 1] = x[I[k] + 2] = 0; } x[x.length - 1] = 0;
  }
}
