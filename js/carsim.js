// The car as a machine. Everything here is in real units: metres, kilograms, newtons, radians, seconds.
// Engine -> clutch -> five-speed box -> driveshaft -> limited-slip differential -> tyres -> road, with sprung wheels in between.
// Car axes: +z forward, +x to the driver's left, y up. The centre of mass sits HC over the road and CZ ahead of mid-wheelbase.
import * as T from 'three';
export const HC = .52, CZ = .14, AXZ = [1.50, -1.44], RAD = [.355, .385], TRACK = [.79, .775], BASE = AXZ[0] - AXZ[1];
export const MASS = 1735, RED = 6700, CUT = 6900, IDLE = 820, STEER = 13.2, LOCK = .62;
export const GEAR = [0, 2.87, 1.89, 1.28, 1, .76], REVG = -2.95, FINAL = 3.55;
const HUB = [44, 58], IW = [1.45, 2.35], INER = [2950, 3180, 610], IE = .27, II = .016;
const KS = [40e3, 33e3], BUMP = [3500, 2900], REB = [5200, 4300], ARB = [21e3, 7e3], KT = 245e3, CT = 700, UP = .075, DOWN = .10;
const BRK = [2350, 900], HAND = 2100, KJ = [.07, .30], KX = [.10, .20];
const TQ = [[0, 260], [600, 430], [1000, 590], [1800, 700], [2600, 780], [3400, 830], [4200, 838], [5000, 800], [5800, 728], [6500, 640], [7200, 500]];
const cl = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const torque = rpm => { let i = 0; while (i < TQ.length - 2 && rpm > TQ[i + 1][0]) i++; const a = TQ[i], b = TQ[i + 1]; return mix(a[1], b[1], cl((rpm - a[0]) / (b[0] - a[0]), 0, 1)); };
export const ratio = g => g < 0 ? REVG : GEAR[g];
// how the grip builds with slip, reaches its best at 1, and falls away beyond it (the "magic formula"); loose ground has no peak to fall from
const curve = (s, loose) => { const C = 1.42, B = 1.72, E = -.35, x = B * s, y = Math.sin(C * Math.atan(x - E * (x - Math.atan(x)))); return loose ? mix(y, 1 - Math.exp(-1.6 * s), loose) : y; };
const v = () => new T.Vector3();

export class Sim {
  constructor(road) {
    this.road = road; this.p = v(); this.v = v(); this.w = v(); this.q = new T.Quaternion(); this.a = v(); this.up = v().set(0, 1, 0); this.F = v(); this.M = v();
    this.X = v(); this.Y = v(); this.Z = v(); this.t1 = v(); this.t2 = v(); this.t3 = v(); this.qi = new T.Quaternion(); this.dq = new T.Quaternion(); this.g = 9.81;
    this.wh = [0, 1, 2, 3].map(i => { const k = i >> 1; return { i, f: k === 0, sd: i & 1 ? -1 : 1, x: (i & 1 ? -1 : 1) * TRACK[k], z: AXZ[k] - CZ, r: RAD[k], hub: HUB[k], iw: IW[k], s: 0, sv: 0, vh: 0, om: 0, u: 0, w: 0, T: 45, disc: 40, fz: 0, fx: 0, fy: 0, mz: 0, lat: 0, long: 0, slip: 0, on: false, h: 0, n: v().set(0, 1, 0), n0: v().set(0, 1, 0), gp: v(), fresh: true, mu: 1, soft: 0, rough: 0, wet: false, ang: 0, p: v(), fw: v(), side: v(), st: 0, cam: 0, toe: 0, wear: 1, power: 0 }; });
    this.we = 0; this.wi = 0; this.th = 0; this.gear = 0; this.air = 0; this.nos = 0; this.out = 0; this.cutT = 0; this.cut = false; this.Ts = 0; this.Tc = 0; this.Te = 0; this.rock = 0; this.rockV = 0; this.fuel = 62; this.oilT = 60; this.water = 75; this.clutchT = 60; this.dead = false; this.health = 1; this.steerT = 0; this.gLat = this.gLong = 0; this.fly = 0;
  }
  get rpm() { return this.we * 9.5493; }
  set rpm(x) { this.we = x / 9.5493; }
  // stand the car on the road with the springs carrying it
  settle() { this.axes(); for (const w of this.wh) { w.s = w.sv = w.u = w.w = 0; w.om = this.v.dot(this.Z) / w.r; w.vh = this.v.dot(this.Y); w.fresh = true; } this.th = 0; this.a.set(0, 0, 0); this.wi = this.gear ? this.wh[2].om * ratio(this.gear) * FINAL : 0; }
  axes() { this.X.set(1, 0, 0).applyQuaternion(this.q); this.Y.set(0, 1, 0).applyQuaternion(this.q); this.Z.set(0, 0, 1).applyQuaternion(this.q); }
  // look at the road once a step; between looks it is a flat patch with a slope
  feel(dt) {
    this.axes(); const sp = this.v.length(), t = this.t1, d = this.t2; for (const w of this.wh) {
      t.copy(this.p).addScaledVector(this.X, w.x).addScaledVector(this.Y, w.r - HC + w.s).addScaledVector(this.Z, w.z); w.p.copy(t); this.road(t, w); // sets w.h (height over the road), w.n, w.mu, w.soft, w.rough
      // the patch slides along under the tyre; a kerb or a step is climbed at the speed the tyre can roll over it
      t.addScaledVector(this.up, -w.h); if (w.fresh) { w.gp.copy(t); w.fresh = false; continue; } const step = d.copy(t).sub(w.gp).dot(w.n0) / Math.max(.3, w.n0.dot(this.up)), k = Math.abs(step) > 1.6 ? step : cl(step, -(3 + sp) * dt, (2.2 + 1.1 * sp) * dt); w.gp.copy(t).addScaledVector(this.up, k - step); w.n0.copy(w.n);
    }
  }
  // c: thr, brk (one number each wheel is worked out from), clutch 0..1, hand, steer (left +, radians at the wheel), nos, line (line lock), abs, tc
  step(dt, c) {
    const { X, Y, Z, F, M, wh, up, g } = this, L = this.t1, R = this.t2, U = this.t3; this.axes(); F.set(0, 0, 0); M.set(0, 0, 0); let My = 0, Mx = 0, Mz = 0, Fu = 0; const wx = this.w.dot(X), wy = this.w.dot(Y), wz = this.w.dot(Z), vx = this.v.dot(X), vy = this.v.dot(Y), vz = this.v.dot(Z), uY = up.dot(Y), body = MASS - 2 * HUB[0] - 2 * HUB[1], sp = this.v.length(); let on = 0;
    // --- springs, dampers, bars and the tyre's own spring ---
    for (let k = 0; k < 4; k += 2) { const a = wh[k], b = wh[k + 1], bar = ARB[k >> 1] * (a.s - b.s); for (const w of [a, b]) {
      const kk = k >> 1, y = w.r - HC + w.s; U.copy(this.p).addScaledVector(X, w.x).addScaledVector(Y, y).addScaledVector(Z, w.z); w.p.copy(U); const nY = w.n.dot(Y), c0 = w.r - U.sub(w.gp).dot(w.n);
      const mount = vy + wz * w.x - wx * w.z, sv = w.vh - mount; w.sv = sv;
      let ft = 0; if (c0 > 0 && nY > .15) { const rate = -(w.vh * nY + this.v.dot(w.n) - vy * nY); ft = KT * c0 * (1 + c0 * 6) + CT * cl(rate, -4, 8); if (w.soft) ft *= .9; ft = cl(ft, 0, 60e3); } w.load = ft; w.on = ft > 0; if (w.on) on++;
      const st0 = this.sag[kk], x = w.s; let fs = st0 + KS[kk] * x * (1 + 1.6 * Math.max(0, x)); fs = Math.max(0, fs); const over = x - UP, un = -DOWN - x; if (over > 0) fs += over * 170e3 * (1 + over * 14) * (sv < 0 ? .42 : 1) + Math.max(0, sv) * 3500; if (un > 0) fs -= un * 120e3; const sat = q => q / (1 + Math.abs(q) * .45); fs += sat(sv) * (sv > 0 ? BUMP[kk] : REB[kk]) + bar * w.sd;
      w.fs = fs; w.fz = ft; w.susp = x;
    } }
    // --- tyres ---
    let Fzt = 0; for (const w of wh) { Fzt += w.fz; const k = w.f ? 0 : 1; if (!w.on) { w.fx = w.fy = w.mz = 0; w.u *= .98; w.w *= .98; w.slip += (0 - w.slip) * Math.min(1, dt * 14); w.long = w.lat = 0; w.power = 0; continue; }
      const st = w.f ? w.st : 0, cs = Math.cos(st), sn = Math.sin(st); L.copy(Z).multiplyScalar(cs).addScaledVector(X, sn); L.addScaledVector(w.n, -L.dot(w.n)).normalize(); w.fw.copy(L); R.crossVectors(w.n, L).normalize(); w.side.copy(R); // R: to the left
      const hy = -HC, cx = vx + wy * w.z - wz * hy, cz = vz - wy * w.x + wx * hy, cy = w.vh; U.set(0, 0, 0).addScaledVector(X, cx).addScaledVector(Y, cy).addScaledVector(Z, cz); const vl = U.dot(L), vs = U.dot(R), rl = w.r - .012, vr = w.om * rl, sx = vr - vl; w.vl = vl; w.vs = vs;
      const N = w.fz, hot = w.T, heat = 1 - .10 * cl((62 - hot) / 60, 0, 1) - .24 * ss(115, 230, hot), Dm = w.mu * (w.f ? 1.06 : 1.22) * heat * w.wear * cl(1.09 - .085 * N / 4300, .62, 1.08), loose = w.soft, pk = mix(.105, .24, loose), pa = mix(.128, .26, loose) * (1 + .10 * (N / 4300 - 1)), lx = .22, ly = .42, V = Math.max(Math.abs(vl), Math.abs(vr) * .9, .05);
      let e = Math.exp(-V * dt / lx); w.u = sx * lx / V * (1 - e) + w.u * e; e = Math.exp(-V * dt / ly); w.w = -vs * ly / V * (1 - e) + w.w * e; w.u = cl(w.u, -lx * 1.4, lx * 1.4); w.w = cl(w.w, -ly * 2.5, ly * 2.5);
      const ka = w.u / lx / pk, al = (w.w / ly) / pa, s = Math.hypot(ka, al), m = curve(s, loose) * Dm * N, slow = Math.exp(-V * 1.3); let fx = s > 1e-6 ? m * ka / s : 0, fy = s > 1e-6 ? m * al / s : 0; fx += slow * cl(sx, -1, 1) * N * .55; fy -= slow * cl(vs, -1, 1) * N * .55; { const f = Math.hypot(fx, fy), lim = Dm * N; if (f > lim) { fx *= lim / f; fy *= lim / f; } }
      const roll = (w.soft * .075 + .013) * N * cl(vl * 3, -1, 1); w.long = ka; w.lat = al; w.s1 = s; w.fx = fx; w.fy = fy; const trail = (w.f ? .024 : 0) + .038 * Math.max(0, 1 - s * .8); w.mz = -fy * trail; w.power = Math.abs(fx * sx) + Math.abs(fy * vs); w.roll = roll;
      const slid = ss(1.05, 2.6, s) * ss(1.2, 4, Math.hypot(sx, vs)); w.slip += (slid - w.slip) * Math.min(1, dt * 18);
      const fz = N, tot = fx - roll; F.addScaledVector(L, tot).addScaledVector(R, fy); const nx = w.n.dot(X) * fz, nz = w.n.dot(Z) * fz; F.addScaledVector(X, nx).addScaledVector(Z, nz);
      const f1 = L.dot(X) * tot + R.dot(X) * fy + nx, f3 = L.dot(Z) * tot + R.dot(Z) * fy + nz, f2 = L.dot(Y) * tot + R.dot(Y) * fy; Fu += f2; Mx += hy * f3 - w.z * f2; My += w.z * f1 - w.x * f3 + w.mz; Mz += w.x * f2 - hy * f1; // r x F, r = (x, hy, z)
      const J = -f1 * w.sd * KJ[k] + (w.f ? Math.max(0, -fx) : fx) * KX[k]; w.J = J;
      w.T += dt * (w.power * .00011 - (hot - 28) * (.010 + .0011 * sp)); w.T = cl(w.T, 10, 320);
    }
    // --- engine ---
    const rpm = this.we * 9.5493; this.air += (c.thr - this.air) * Math.min(1, dt / .055); this.cutT -= dt; if (rpm > CUT) this.cutT = .055; this.cut = this.cutT > 0; let load = 1 - (1 - this.air) ** (1 + .9 * (1 - cl(rpm / 6000, 0, 1))); const fric = 24 + rpm * .0165 + rpm * rpm * 1.1e-6, idle = cl((IDLE - rpm) * .9 + (this.idl || 0), 0, 160); this.idl = cl((this.idl || 0) + (IDLE - rpm) * dt * 3, 0, 60); const live = !this.dead && !this.off; if (!live || this.cut) load = 0;
    this.nos += ((c.nos && c.thr > .8 && rpm > 2600 && !this.cut && live ? 1 : 0) - this.nos) * Math.min(1, dt * 9); let Te = live && !this.cut ? (torque(rpm) + fric) * load * this.health + idle * (1 - load) + this.nos * 260 : 0; Te *= rpm < 260 && !this.crank ? 0 : 1; if (this.crank) Te += rpm < 330 ? 190 : 0; this.Te = Te - fric * Math.min(1, rpm / 200); this.loadK = load; if (live) this.fuel = Math.max(2, this.fuel - dt * (Te * Math.max(0, this.we) * 8.2e-8 * 1.0 + .00035));
    // --- clutch, box, shaft: the shaft winds up like a spring, which is where the lurch comes from ---
    const G = ratio(this.gear) * FINAL, od = (wh[2].om + wh[3].om) / 2, cap = c.clutch * 1500; let Ts = 0; if (this.gear) { const Io = II * G * G, rel = this.wi / G - od; this.th = cl(this.th + rel * dt, -.6, .6); Ts = 9500 * this.th + Math.min(130, Math.max(.32, Io) * .35 / dt * .25) * rel; } else this.th *= .9; this.Ts = Ts;
    { const I2 = this.gear ? Math.max(II, .32 / (G * G)) : II, Tb = this.gear ? -Ts / G : -this.wi * .02, e1 = this.we + this.Te / IE * dt, e2 = this.wi + Tb / I2 * dt, need = (e1 - e2) / dt * (IE * I2 / (IE + I2)), Tc = cl(need, -cap, cap); this.we = Math.max(0, e1 - Tc / IE * dt); this.wi = e2 + Tc / I2 * dt; this.Tc = Tc; this.lockd = Math.abs(need) <= cap; this.slipC = Math.abs(this.we - this.wi); this.clutchT += dt * (Math.abs(Tc) * this.slipC * 2.2e-4 - (this.clutchT - 60) * .03); }
    // --- differential, brakes, wheels ---
    const da = wh[2].om - wh[3].om, lk = cl(da * IW[1] / (4 * dt), -110 - .34 * Math.abs(Ts), 110 + .34 * Math.abs(Ts)); for (const w of wh) { const k = w.f ? 0 : 1; let t = -w.fx * (w.r - .012); if (!w.f) t += Ts / 2 - lk * w.sd; let o = w.om + t / w.iw * dt; const fade = 1 - .45 * ss(420, 720, w.disc); let b = c.brk * BRK[k] * fade; if (!w.f && c.line) b = 0; if (c.abs && c.brk > .1 && Math.abs(w.vl || 0) > 2) { w.ab ??= 1; const lockK = -(w.long) * Math.sign(w.vl); w.ab = cl(w.ab + cl((1.0 - lockK) * 30, -22, 9) * dt, .08, 1); b *= w.ab; } else w.ab = 1; if (!w.f) b += c.hand * HAND / 2 * 1.35; const db = b * dt / w.iw; const o1 = Math.abs(o) <= db ? 0 : o - Math.sign(o) * db; w.disc += dt * (b * Math.abs(o1) / (k ? 3300 : 4600) - (w.disc - 28) * (.006 + .0007 * sp)); w.om = o1; w.ang = (w.ang + o1 * dt) % 6283.185307; }
    // --- hubs, and what the links, the axle's twist and the bars pass between them and the body ---
    const tp = Ts / FINAL; for (const w of wh) { const J = w.on ? w.J || 0 : 0, tw = w.f ? 0 : -tp * w.sd / (2 * TRACK[1]); const down = w.fs + J; w.vh += dt * ((w.load * Math.max(0, w.n.dot(Y)) - down + tw) / w.hub - g * uY); Fu += down; Mx += -w.z * down; Mz += w.x * down; w.s = cl(w.s + (w.vh - (vy + wz * w.x - wx * w.z)) * dt, -DOWN - .05, UP + .06); w.cam = w.f ? w.s * .55 : 0; }
    Mz += tp; this.rockV += dt * (this.Te * 1.35 - this.rock * 5200 - this.rockV * 34) / 7; this.rock += this.rockV * dt;
    // --- air ---
    const qd = .6 * sp * (this.rho ?? 1); F.addScaledVector(this.v, -qd * .98); Fu += qd * sp * .05; My -= qd * vx * .17 * Math.sign(vz); Mx -= wx * 260; Mz -= wz * 90; My -= wy * 40;
    // --- put it together ---
    const ax = F.dot(X) / MASS, az = F.dot(Z) / MASS, ay = Fu / body; this.gLat = ax / 9.81; this.gLong = az / 9.81; this.a.set(0, 0, 0).addScaledVector(X, ax).addScaledVector(Z, az).addScaledVector(Y, ay); this.v.addScaledVector(this.a, dt).addScaledVector(up, -g * dt); const I = INER; let w1 = wx + dt * (Mx - (I[2] - I[1]) * wy * wz) / I[0], w2 = wy + dt * (My - (I[0] - I[2]) * wx * wz) / I[1], w3 = wz + dt * (Mz - (I[1] - I[0]) * wx * wy) / I[2]; this.w.set(0, 0, 0).addScaledVector(X, w1).addScaledVector(Y, w2).addScaledVector(Z, w3); { const l = this.w.length(); if (l > 14) this.w.multiplyScalar(14 / l); }
    this.p.addScaledVector(this.v, dt); const wl = this.w.length(); if (wl > 1e-7) this.q.premultiply(this.dq.setFromAxisAngle(L.copy(this.w).divideScalar(wl), wl * dt)).normalize(); this.on = on; this.fly = on ? 0 : this.fly + dt; this.Fz = Fzt;
    this.water += dt * ((live ? Te * this.we * 1.1e-5 + .35 : 0) - Math.max(0, this.water - 82) * (.02 + .0009 * sp) - (this.water - 25) * .0012); this.oilT += dt * ((live ? .25 + this.we * .0009 : 0) - (this.oilT - 25) * .004);
  }
  get sag() { if (this.sg !== this.g) { this.sg = this.g; const b = MASS - 2 * HUB[0] - 2 * HUB[1], a = AXZ[0] - CZ, c = CZ - AXZ[1]; this.sg2 = [b * 9.81 * c / BASE / 2, b * 9.81 * a / BASE / 2]; } return this.sg2; }
}

// The driver: reads the pad the way a person's hands and feet would move, works the clutch and the lever, and never cheats the car.
export class Driver {
  constructor(sim) { this.s = sim; this.c = { thr: 0, brk: 0, clutch: 0, hand: 0, steer: 0, nos: false, line: false, abs: false }; this.manual = false; this.aids = false; this.reset(); }
  reset() { this.sx = this.sv = 0; this.t = 0; this.T = 0; this.from = this.to = this.s.gear; this.armed = true; this.stop = 0; this.shifts = 0; this.steer = 0; this.k = 1; this.hold = 0; this.want = 0; this.wait = 0; this.bias = 0; this.lifted = true; }
  select(g) { const s = this.s; if (this.t > 0 || g === s.gear) return false; this.from = s.gear; this.to = g; this.T = this.t = g > this.from && this.from > 0 ? .34 : g < 0 || this.from <= 0 ? .42 : .38; this.shifts++; this.onshift?.(g); return true; }
  // i: thr, brk, x (stick, right +), hand, nos, up, down (taps)
  update(dt, i) {
    const s = this.s, c = this.c, vz = s.v.dot(s.Z), vx = s.v.dot(s.X), sp = Math.abs(vz), rpm = s.rpm, wh = s.wh, grounded = s.on > 1; let thr = i.thr, brk = i.brk; const rev = s.gear < 0 || this.t > 0 && this.to < 0;
    // which pedal is which: in reverse the triggers swap, so pulling the left one still takes you backwards
    if (!this.manual) { if (sp > 1.5) this.lifted = false; if (brk < .05) this.lifted = sp < .8 ? true : this.lifted; if (!rev && sp < .8 && this.lifted && brk > .12 && thr < .1) { this.select(-1); } else if (rev && sp < 1.2 && thr > .1 && brk < .1) this.select(1); if (this.t > 0 ? this.to < 0 : s.gear < 0) { const a = thr; thr = brk; brk = a; } }
    // steering: hands turn a real wheel at a real speed; the caster carries it into a slide by itself
    const curve = Math.sign(i.x) * Math.abs(i.x) ** 1.45, rearA = sp > 3 ? Math.atan2(vx + s.w.dot(s.Y) * wh[2].z, sp) : 0, w0 = 9; { const e = Math.exp(-w0 * dt), d = this.sx - curve, q = this.sv + w0 * d; this.sx = curve + (d + q * dt) * e; this.sv = (this.sv - w0 * q * dt) * e; }
    const gripA = 9.81 * .98 * Math.max(.25, (wh[0].mu + wh[1].mu) / 2), room = Math.min(LOCK, Math.atan(BASE * gripA / Math.max(4, sp * sp)) + .155 + .10 * (wh[0].soft + wh[1].soft) / 2), slideK = ss(.07, .16, Math.abs(rearA)) * ss(4, 9, sp) * (vz > 0 ? 1 : 0), slide = rearA * .92 * slideK, yaw = s.w.dot(s.Y); // stick centred means straight on: small corrections against the pull of the axle, the camber and the bumps
    if (Math.abs(i.x) > .05 || vz < 2 || !grounded) { this.str = 0; this.he = 0; } else { this.str = Math.min(1, (this.str || 0) + dt * 2.5); if (this.str > .8) this.he = cl((this.he || 0) + yaw * dt, -.25, .25); }
    const keep = -cl(yaw * .16 + (this.he || 0) * .9, -.2, .2) * this.str * (1 - slideK * .6), tgt = cl(-this.sx * mix(room, Math.max(room, .36), slideK) + slide + keep, -LOCK, LOCK), rate = (grounded ? 1.55 : 1.0) + 1.0 * slideK, d = cl((tgt - this.steer) * 15, -rate, rate); this.steer = cl(this.steer + d * dt, -LOCK, LOCK); c.steer = this.steer + this.bias * .02 * ss(2, 10, sp);
    { const t = Math.tan(c.steer), a = Math.atan(BASE * t / (BASE - TRACK[0] * t)), b = Math.atan(BASE * t / (BASE + TRACK[0] * t)); wh[0].st = mix(c.steer, a, .6); wh[1].st = mix(c.steer, b, .6); }
    // the gate
    const hand = i.hand, od = Math.abs(wh[2].om + wh[3].om) / 2, road = g => Math.abs(od * ratio(g) * FINAL) * 9.5493, all = s.v.length(), car = g => all / wh[2].r * Math.abs(ratio(g)) * FINAL * 9.5493; this.wait = Math.max(0, this.wait - dt);
    if (this.manual) { if (i.up) this.select(s.gear < 0 ? 0 : Math.min(5, s.gear + 1)); if (i.down && (s.gear > 1 ? car(s.gear - 1) < CUT + 150 : s.gear === 1 ? true : s.gear === 0 && sp < 2)) this.select(s.gear > 0 ? s.gear - 1 : -1); }
    else if (s.gear > 0 && this.t <= 0 && this.wait <= 0 && hand < .3) { const g = s.gear, spin = Math.abs(wh[2].long + wh[3].long) / 2 > 1.4, top = mix(2500, RED - 60, cl(thr * 1.12, 0, 1)), n = car(g); this.lim = cl((this.lim || 0) + (rpm > RED - 350 ? dt : -dt * 2), 0, 1);
      if (g < 5 && (n > top && (thr > .08 || n > 5200) || this.lim > (spin ? .5 : .06) && n > 1500) && brk < .1 && grounded && Math.abs(rearA) < .30) { this.select(g + 1); this.wait = 1.1; this.lim = 0; } else if (g > 1 && !spin && Math.abs(rearA) < .25) { const lo = car(g - 1), most = g === 2 ? 2700 : 4600, floor = brk > .12 ? mix(1900, most, brk) : mix(1450, most - 300, cl(thr * 1.15 - .15, 0, 1) ** 1.6); if (lo < floor || n < 1050) { this.select(g - 1); this.wait = .3; } } }
    else if (s.gear === 0 && this.t <= 0 && thr > .05) this.select(1);
    // foot on the clutch: out for a gear change, slipped to pull away, down before the engine is dragged off its idle
    let cl0; if (this.t > 0) { const was = this.t; this.t -= dt; const u = 1 - this.t / this.T, half = 1 - was / this.T; cl0 = u < .18 ? 0 : u > .80 && s.gear ? .75 : 0; if (half < .5 && u >= .5) { s.gear = this.to; if (this.to) { const G = ratio(this.to) * FINAL; s.wi = (wh[2].om + wh[3].om) / 2 * G; s.th = 0; } this.onlever?.(); } else if (u > .2 && u < .5 && s.gear) { s.gear = 0; }
      const want = this.to ? (wh[2].om + wh[3].om) / 2 * ratio(this.to) * FINAL * 9.5493 : IDLE; thr = this.to > 0 && this.from > this.to || this.to > 0 && this.from > 0 && thr < .1 ? cl((want - rpm) / 900, 0, .9) : u > .72 ? thr * .6 : 0; }
    else { const eng = s.gear ? road(s.gear) : 0, free = !s.gear || hand > .35 || !grounded && sp < 3; if (free) cl0 = 0; else if (eng > 1050) cl0 = 1; else if (thr > .04) { const bite = mix(1000, 3300, thr ** 1.5); cl0 = cl((rpm - bite * .62) / (bite * .75), 0, 1) * .55 + (eng > 700 ? .25 : 0); } else cl0 = eng > 880 ? 1 : 0; }
    this.k += cl(cl0 - this.k, -16 * dt, (this.t > 0 ? 16 : 9) * dt); c.clutch = this.k * this.k * (3 - 2 * this.k);
    // aids, for those who want them: anti-lock, traction control, and one brake dabbed to stop a spin
    const loose = (wh[2].soft + wh[3].soft) / 2 > .25 || wh[2].mu < .85 || sp < 10 && Math.abs(s.Z.dot(s.up)) > .12; // on dirt, ice and steep hills the right foot looks for grip by itself
    if (this.aids || loose) { const sl = Math.max(wh[2].long, wh[3].long) * (rev ? -1 : 1); { // what the ground can take, as a share of what the engine has; then a little less while the wheels are still running away
      const most = (wh[2].mu * wh[2].fz + wh[3].mu * wh[3].fz) * 1.4 * wh[2].r / (Math.abs(ratio(s.gear)) * FINAL || 99) / Math.max(120, torque(Math.max(1200, rpm))), g = cl(most, .05, 1) * cl(1 - (sl - (this.aids ? .95 : 1.2)) * (this.aids ? .5 : .28), .15, 1), t0 = this.tc ?? 1; this.tc = t0 + (g - t0) * Math.min(1, dt * (g < t0 ? 20 : 9)); }; if (hand < .1) thr *= this.tc * (1 - (this.aids ? .8 : 0) * ss(.10, .24, Math.abs(rearA)) * (sp > 6 ? 1 : 0)); }
    if (sp < (this.hold > 0 ? 2.5 : .5) && thr < .04 && hand < .2 && grounded) this.hold = Math.min(.5, this.hold + dt * 3); else this.hold = Math.max(0, this.hold - dt * 4);
    const dead = s.dead ? 0 : 1; c.thr = thr * dead; c.brk = Math.max(brk, this.hold); c.hand = hand; c.nos = i.nos; c.line = thr > .55 && brk > .55 && sp < 4; c.abs = this.aids; this.rearA = rearA; this.slideK = slideK; return c;
  }
}
