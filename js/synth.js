// Every big sound in the game is worked out here once, in a background thread, and only played back afterwards.
// Jet noise: turbulence is laid down as a spectrum, then sent through the equation for very loud waves, in which the peaks
// outrun the troughs until they break into shocks. Those shocks are the tearing crackle of a real jet at full power.
export const SR = 44100;
const TAU = 6.283185307, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), exp = Math.exp;
const rng = s => { s = (s * 7919 + 13) % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const normal = r => () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(TAU * r());

function fft(re, im) { // in place, inverse direction, length a power of two
  const N = re.length; for (let i = 1, j = 0; i < N; i++) { let k = N >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  const C = new Float64Array(N / 2), S = new Float64Array(N / 2); for (let i = 0; i < N / 2; i++) { C[i] = Math.cos(TAU * i / N); S[i] = Math.sin(TAU * i / N); }
  for (let l = 2; l <= N; l <<= 1) { const h = l >> 1, st = N / l; for (let i = 0; i < N; i += l) for (let k = 0, q = 0; k < h; k++, q += st) { const u = i + k, w = u + h, c = C[q], s = S[q], x = re[w] * c - im[w] * s, y = re[w] * s + im[w] * c; re[w] = re[u] - x; im[w] = im[u] - y; re[u] += x; im[u] += y; } }
}
// two channels of endless noise with any spectrum; `width` is how unalike the ears are at each pitch
function noise2(n, seed, mag, width = f => cl(f / 500, .15, .95)) {
  const g = normal(rng(seed)), re = new Float64Array(n), im = new Float64Array(n), h = n / 2;
  for (let k = 1; k < h; k++) { const f = k * SR / n, m = mag(f); if (m < 1e-6) continue; const a = g() * m, b = g() * m, w = width(f), s = Math.sqrt(1 - w * w), c = a * s + g() * m * w, d = b * s + g() * m * w; re[k] = a - d; im[k] = b + c; re[n - k] = a + d; im[n - k] = c - b; }
  fft(re, im); return [Float32Array.from(re), Float32Array.from(im)].map(x => norm(x, 1));
}
function norm(x, to) { let e = 0, m = 0; for (const v of x) m += v; m /= x.length; for (let i = 0; i < x.length; i++) { x[i] -= m; e += x[i] * x[i]; } const k = to / Math.sqrt(e / x.length + 1e-12); for (let i = 0; i < x.length; i++) x[i] *= k; return x; }
function peak(L, to) { let p = 1e-9; for (const x of L) for (const v of x) p = Math.max(p, Math.abs(v)); for (const x of L) for (let i = 0; i < x.length; i++) x[i] *= to / p; return L; }
// loud-wave steepening, solved exactly as a lower envelope of parabolas; `b` is how far (in samples) a unit of pressure gains
function steepen(x, b, loop = true) {
  const n = x.length, pad = loop ? Math.min(n >> 1, Math.ceil(b * 12)) : 0, N = n + pad * 2, F = new Float64Array(N); let m = 0; if (loop) { for (const v of x) m += v; m /= n; }
  const P = new Float64Array(N + 1); for (let i = 0, s = 0; i < N; i++) { s += P[i] = x[n - 1 - ((i - pad + n) % n)] - m; F[i] = s; }
  const v = new Int32Array(N), z = new Float64Array(N + 1); let k = 0; v[0] = 0; z[0] = -1e18; z[1] = 1e18;
  for (let q = 1; q < N; q++) { let s; for (; ;) { const p = v[k]; s = (F[q] - F[p]) * b / (q - p) + (q + p) * .5; if (s > z[k] || k === 0 && s > -1e17) break; k--; } k++; v[k] = q; z[k] = s; z[k + 1] = 1e18; }
  const o = new Float32Array(n); k = 0; for (let i = 0; i < N; i++) { while (z[k + 1] < i) k++; const j = i - pad; if (j < 0 || j >= n) continue; const y = v[k], p = (P[y] + P[y + 1]) / 2, d = P[y + 1] - P[y], w = d + 1 / b; o[n - 1 - j] = p + d * (w > 1e-9 ? cl(((i - y) / b - p) / w, -.5, .5) : 0) + m; } return o;
}
// a slow random wander, about 1 in size, that also closes on itself
function wander(n, hz, seed) { const g = normal(rng(seed)), m = Math.max(4, Math.round(hz * n / SR)), p = Float32Array.from({ length: m }, g); return i => { const t = i / n * m, k = Math.floor(t), f = t - k, a = p[(k + m - 1) % m], b = p[k % m], c = p[(k + 1) % m], d = p[(k + 2) % m]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }; }
function lowpass(x, fc, loop = true) { const k = 1 - exp(-TAU * fc / SR); let a = 0, b = 0; for (let p = loop ? 0 : 1; p < 2; p++) for (let i = 0; i < x.length; i++) { a += (x[i] - a) * k; b += (a - b) * k; if (p) x[i] = b; } return x; }

// ---------- loops ----------
function jet(o) {
  const n = 1 << (o.pow || 18), hay = f => { const r = f / o.pk; return r ** 1.3 / (1 + r ** (1.3 + o.fall)); }, hump = (f, c, w, g) => g * exp(-((Math.log2(f / c) / w) ** 2));
  let X = noise2(n, o.seed, f => f < 24 ? 0 : (hay(f) + (o.hump || []).reduce((s, h) => s + hump(f, ...h), 0) + (o.hiss || 0) * Math.sqrt(f / 4000) * (f < 12000 ? 1 : .4)));
  return X.map((x, c) => {
    for (let i = 0; i < n; i++) x[i] = exp(x[i] * o.skew); norm(x, 1); let y = steepen(x, o.beta); norm(y, 1); const M = o.mod.map(([hz, d], i) => [wander(n, hz, o.seed * 31 + i * 7 + c * 3), d]);
    // where the turbulence surges it also breaks up more, so loudness and roughness rise together
    let lo = 0, dc = 0; for (let i = 0; i < n; i++) { let e = 1; for (const [w, d] of M) e += d * w(i); e = cl(e, .12, 2.6); const v = y[i] * e; lo += (v - lo) * .12; const u = lo + (v - lo) * (.7 + .5 * e); y[i] = Math.tanh(u * o.drive * .40); dc += y[i]; } dc /= n; for (let i = 0; i < n; i++) y[i] -= dc; if (o.lp) lowpass(y, o.lp); return norm(y, o.rms || .2);
  });
}
// the beat inside the roar: thousands of small combustion blasts that almost, but never quite, keep time
function growl(o) {
  const n = 1 << 18, r = rng(o.seed); return [0, 1].map(c => { const x = new Float32Array(n), N = Math.round(o.hz * n / SR), T = n / N, W = wander(n, 3, o.seed + c); for (let k = 0; k < N; k++) for (let e = 0; e < 2; e++) { const at = (k + e * .47 + c * .13 + (r() - .5) * o.jit + .5 * W(k * T) * o.jit) * T, a = (.55 + r() * .8) * (e ? .7 : 1), len = T * 2.2 | 0, f1 = TAU * o.res * (.9 + .2 * r()) / SR; let l = 0; for (let i = 0; i < len; i++) { const d = exp(-i / (T * .24)); l += ((r() * 2 - 1) - l) * .22; x[((at + i | 0) % n + n) % n] += a * d * (1 - exp(-i / 9)) * (.75 + .55 * Math.cos(f1 * i) + l * .9); } } norm(x, 1); const y = steepen(x, o.beta); for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i] * .5); return norm(y, .2); });
}
// compressor and turbine: bands of air around each blade row, with the blades themselves only half steady
function whine(o) {
  const n = 1 << 18, X = noise2(n, o.seed, f => o.t.reduce((s, [h, g, q]) => s + g * exp(-(((f - o.hz * h) / (o.hz * h * q)) ** 2)), 0) + (f > 300 ? .012 : 0), () => .8); return X.map((x, c) => { o.t.forEach(([h, g], j) => { const w = wander(n, 9, o.seed + j * 5 + c), w2 = wander(n, 2.3, o.seed + 40 + j + c), k = Math.round(o.hz * h * n / SR) * TAU / n; for (let i = 0; i < n; i++) x[i] += g * o.tone * (1 + .35 * w2(i)) * Math.sin(k * i + 2.6 * w(i) + 11 * w2(i)); }); return norm(x, .2); });
}
const wind = () => { const n = 1 << 18, X = noise2(n, 91, f => f < 30 ? 0 : (f / 160) / (1 + (f / 160) ** 1.75), f => cl(f / 300, .3, 1)); return X.map((x, c) => { const a = wander(n, 1.4, 5 + c), b = wander(n, 11, 9 + c); for (let i = 0; i < n; i++) x[i] = Math.tanh(.45 * x[i] * cl(1 + .35 * a(i) + .30 * b(i), .15, 2.2)); return norm(x, .2); }); };

// ---------- one-shots, built up in layers ----------
class Shot {
  constructor(d, seed) { this.n = d * SR | 0; this.o = [new Float32Array(this.n), new Float32Array(this.n)]; this.r = rng(seed); this.g = normal(this.r); this.seed = seed; }
  // noise through a filter that can move. a(t) loudness, f(t) pitch, q ring, kind 0 low 1 band 2 high; same = shared by both ears
  air(at, d, a, f, q = .7, kind = 0, same = .3, rough = 0) { const s0 = at * SR | 0, m = Math.min(this.n - s0, d * SR | 0), g = this.g, W = rough ? wander(m, rough, this.seed + s0 % 97 + kind) : null, S = [[0, 0], [0, 0]]; let F = 0, G1 = 0, k = 1 / q, lv = 1; for (let i = 0; i < m; i++) { const t = i / SR; if (i % 16 === 0) { lv = kind === 2 ? 1 : Math.min(3.2, (3200 / cl(f(t), 40, 17000)) ** .42); F = Math.tan(Math.PI * cl(f(t), 20, 17000) / SR); G1 = 1 / (1 + F * (F + k)); } let e = a(t) * lv; if (W) e *= cl(.75 + .6 * W(i), .05, 2.4); const c = g() * same; for (let h = 0; h < 2; h++) { const x = c + g() * (1 - same), z = S[h], v3 = x - z[1], v1 = G1 * (z[0] + F * v3), v2 = z[1] + F * v1; z[0] = 2 * v1 - z[0]; z[1] = 2 * v2 - z[1]; this.o[h][s0 + i] += e * (kind === 0 ? v2 : kind === 1 ? v1 * k : x - k * v1 - v2); } } return this; }
  // a falling or rising note, pushed hard enough that small speakers still carry it
  tone(at, d, a, f, drive = 1.5, pan = 0) { const s0 = at * SR | 0, m = Math.min(this.n - s0, d * SR | 0), nk = Math.tanh(drive); let ph = 0; for (let i = 0; i < m; i++) { const t = i / SR; ph += TAU * f(t) / SR; const v = .5 * Math.tanh(Math.sin(ph) * drive + .15 * drive * Math.sin(ph) ** 2) / nk * a(t); this.o[0][s0 + i] += v * (1 - pan); this.o[1][s0 + i] += v * (1 + pan); } return this; }
  // the front of a blast: a jump in pressure, a quick fall below normal, and back
  front(at, a, d) { const s0 = at * SR | 0, m = Math.min(this.n - s0, d * 5 * SR | 0); for (let i = 0; i < m; i++) { const x = i / SR / d, v = a * (1 - x) * exp(-x * .9); this.o[0][s0 + i] += v; this.o[1][Math.min(this.n - 1, s0 + i + 9)] += v; } return this; }
  bits(at, d, n, a, lo = .0006, hi = .005, bias = 1.6) { for (let k = 0; k < n; k++) { const t = at + d * this.r() ** bias, e = a * (.25 + this.r() ** 3) * (1 - .7 * (t - at) / d), l = (lo + this.r() * (hi - lo)) * SR, s0 = t * SR | 0, p = this.r(), f = TAU * (300 + 2600 * this.r()) / SR; for (let i = 0; i < l * 4 && s0 + i < this.n; i++) { const v = e * exp(-i / l) * (Math.cos(f * i) + .5 * this.g()); this.o[0][s0 + i] += v * (1 - p); this.o[1][s0 + i] += v * p; } } return this; }
  ring(at, f, d, a) { const s0 = at * SR | 0; for (const [k, g] of [[1, 1], [2.76, .6], [5.4, .35], [8.9, .16]]) { const w = TAU * f * k * (1 + .01 * this.r()) / SR, D = d / Math.sqrt(k) * SR; for (let i = 0; i < D * 5 && s0 + i < this.n; i++) { const v = a * g * exp(-i / D) * Math.sin(w * i); this.o[0][s0 + i] += v; this.o[1][s0 + i] += v * .8; } } return this; }
  end(beta = 0, drive = 1.4, pk = .95) { const n = this.n, f = Math.min(n, SR * .08 | 0); peak(this.o, 1); this.o = this.o.map(x => { let y = beta ? steepen(x, beta, false) : x; for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i] * drive); let l = 0, h = 0; for (let i = 0; i < n; i++) { l += (y[i] - l) * .0155; h += (l - h) * .0026; y[i] -= h + .55 * (l - h); } for (let i = 0; i < f; i++) y[n - 1 - i] *= i / f; return y; }); return peak(this.o, pk); }
}
const up = (t, a) => 1 - exp(-t / a), dn = (t, d) => exp(-t / d), hit = (t, a, d) => up(t, a) * dn(t, d);
function blast(size, seed) { const s = new Shot(1.3 + 2.2 * size, seed), z = .55 + .75 * size; return s.front(0, 1.5, .0022 * z).front(.0, 1.1, .011 * z).air(0, .06, t => 1.3 * dn(t, .008), () => 5000, .6, 2).air(0, s.n / SR, t => 2.6 * hit(t, .0015, .10 * z) + .9 * hit(t, .02, .42 * z), t => 110 + 7500 * dn(t, .035 * z) + 1300 * dn(t, .22 * z), .75, 0, .5).tone(0, 1.6 * z, t => 1.25 * hit(t, .002, .24 * z), t => 30 + 28 / z + 150 * dn(t, .035 * z), 2.4).air(.03, s.n / SR - .05, t => 1.5 * hit(t, .10 * z, .75 * z), t => 160 + 520 * dn(t, .5 * z), .8, 0, .25, 9).bits(.05, .9 * z, 90 * z | 0, .55).end(26, 1.7); }

export const JOBS = {
  // suit: tight, bright and quick. ship: twice the size and an octave deeper
  sHov: () => jet({ seed: 11, pk: 170, fall: .95, hump: [[900, .7, .10]], hiss: .035, skew: .30, beta: 9, mod: [[3, .16], [15, .26]], drive: .8 }),
  sThr: () => jet({ seed: 12, pk: 125, fall: .85, hump: [[1300, .6, .16], [420, .5, .15]], hiss: .03, skew: .42, beta: 17, mod: [[2.4, .14], [9, .18], [31, .16]], drive: .95 }),
  sBrn: () => jet({ seed: 13, pk: 88, fall: .70, hump: [[1700, .7, .16], [340, .6, .22]], hiss: .02, skew: .55, beta: 30, mod: [[2, .14], [7, .20], [24, .24]], drive: 1.1 }),
  sGrw: () => growl({ seed: 14, hz: 84, jit: .30, res: 410, beta: 16 }),
  sWhi: () => whine({ seed: 15, hz: 1150, tone: .42, t: [[1, 1, .016], [1.505, .5, .02], [2.02, .42, .02], [3.31, .22, .03], [.5, .30, .03]] }),
  hHov: () => jet({ seed: 21, pk: 95, fall: .85, hump: [[620, .8, .14]], hiss: .03, skew: .30, beta: 11, mod: [[2, .15], [11, .22]], drive: .85 }),
  hThr: () => jet({ seed: 22, pk: 72, fall: .72, hump: [[950, .6, .15], [260, .5, .22]], hiss: .018, skew: .45, beta: 26, mod: [[1.7, .14], [8, .18], [27, .16]], drive: 1.0 }),
  hBrn: () => jet({ seed: 23, pk: 52, fall: .60, hump: [[1200, .8, .17], [210, .6, .32]], hiss: .014, skew: .62, beta: 46, mod: [[1.5, .15], [6, .22], [21, .26]], drive: 1.25 }),
  hGrw: () => growl({ seed: 24, hz: 47, jit: .24, res: 235, beta: 26 }),
  hWhi: () => whine({ seed: 25, hz: 820, tone: .60, t: [[1, 1, .010], [1.013, .7, .010], [2.03, .5, .014], [2.71, .30, .02], [4.1, .18, .03], [.33, .35, .03]] }),
  wind,
  // a charge building for a moment, the spark, and the whoomp of fuel catching
  ignite: () => new Shot(1.9, 31).tone(0, .07, t => .35 * t / .07, t => 500 + 42000 * t, 2.5, .3).air(0, .07, t => .5 * t / .07, t => 1500 + 60000 * t, 3, 1).front(.055, 1.3, .003).front(.057, .9, .014).bits(.04, .16, 26, .8, .0004, .002, 1).air(.05, 1.7, t => 2.4 * hit(t, .035, .26) + .5 * hit(t, .1, .6), t => 160 + 3600 * hit(t, .07, .22) + 700 * dn(t, .5), 1.0, 0, .35, 17).tone(.05, 1.0, t => 1.1 * hit(t, .006, .20), t => 44 + 70 * dn(t, .05) + 40 * hit(t, .1, .2), 2.6).air(.05, 1.2, t => .8 * hit(t, .03, .3), t => 700 + 1900 * hit(t, .05, .2), 1.6, 1, .2, 24).end(22, 1.6),
  // throttle thrown open in the air
  surge: () => new Shot(1.4, 32).front(0, .8, .009).air(0, 1.3, t => 1.8 * hit(t, .03, .28), t => 240 + 2800 * hit(t, .06, .25), 1, 0, .4, 14).tone(0, .8, t => .9 * hit(t, .008, .20), t => 52 + 60 * dn(t, .07), 2.4).air(0, .9, t => .7 * hit(t, .04, .22), t => 1100 + 1800 * hit(t, .05, .2), 1.4, 1, .1, 27).end(18, 1.5),
  // afterburner: a gulp of air, two detonations a breath apart, and the sky tearing open
  burner: () => { const s = new Shot(3.4, 33); s.air(0, .075, t => 1.1 * (t / .075) ** 2, t => 300 + 26000 * t, 1.6, 1); for (const [q, g] of [[.075, 1], [.185, .8]]) s.front(q, 1.7 * g, .0032).front(q, 1.2 * g, .018).air(q, .5, t => 2.6 * g * hit(t, .002, .07), t => 200 + 6500 * dn(t, .05), .8).tone(q, 1.1, t => 1.4 * g * hit(t, .003, .26), t => 33 + 95 * dn(t, .07), 2.8); return s.air(.19, 3.1, t => 1.7 * hit(t, .06, .75), t => 260 + 5200 * hit(t, .08, .55), .9, 0, .25, 21).air(.2, 2.6, t => .8 * hit(t, .08, .6), t => 900 + 1500 * hit(t, .2, .6), 1.1, 1, .1, 33).bits(.2, 1.7, 170, .7, .0005, .004, 1.3).end(34, 1.8); },
  // flame-out: the roar falls through the floor, the turbine sighs down, hot metal ticks
  cut: () => new Shot(2.3, 34).front(0, .5, .008).air(0, 1.3, t => 1.5 * dn(t, .22), t => 90 + 3400 * dn(t, .16), 1.2, 0, .4, 19).tone(0, 1.9, t => .13 * up(t, .02) * dn(t, .6), t => 130 + 1300 * dn(t, .55), 1.2, .3).tone(0, 1.9, t => .10 * up(t, .02) * dn(t, .5), t => 200 + 1990 * dn(t, .55), 1.1, -.3).bits(.08, .7, 14, 1.1, .002, .009, 1.2).bits(.7, 1.3, 9, .22, .0004, .0012, 1).end(10, 1.4),
  // the ship: turbines wound up from cold, igniters ticking, and each engine lighting in turn
  spool: () => { const s = new Shot(3.4, 41), W = t => 90 + 1150 * (cl(t / 2.4) ** 1.7); for (const [k, g, p] of [[1, .20, .25], [1.013, .17, -.25], [2.03, .09, .1], [.33, .22, 0]]) s.tone(0, 3.3, t => g * cl(t / .5) * (t > 2.5 ? dn(t - 2.5, .35) : 1), t => W(t) * k, 1.3, p); s.air(0, 3.3, t => .55 * cl(t / 1.8) * (t > 2.5 ? dn(t - 2.5, .35) : 1), t => W(t) * 1.6 + 200, 3, 1, .1); for (let i = 0; i < 9; i++) s.bits(.35 + i * .075, .004, 2, .35, .0003, .0009); for (const q of [.95, 1.30]) s.front(q, .8, .016).air(q, 1.9, t => 1.5 * hit(t, .05, .42), t => 120 + 1500 * hit(t, .07, .4), .9, 0, .4, 11).tone(q, 1.2, t => .9 * hit(t, .012, .30), t => 34 + 45 * dn(t, .1), 2.6); return s.ring(.02, 190, .12, .22).end(16, 1.4); },
  // hover jets taking the weight: a deep heave and a wall of air thrown at the ground
  lift: () => new Shot(2.6, 42).front(0, 1.0, .02).tone(0, 1.9, t => 1.3 * hit(t, .015, .42), t => 31 + 30 * dn(t, .1) + 22 * cl(t / 1.2), 2.8).air(0, 2.5, t => 1.9 * hit(t, .10, .55), t => 170 + 1500 * hit(t, .18, .5), .9, 0, .3, 10).air(.02, 2.3, t => 1.1 * hit(t, .16, .5), t => 1500 + 1900 * hit(t, .2, .5), .8, 1, 0, 16).tone(0, 2.0, t => .13 * hit(t, .25, .5), t => 420 + 620 * cl(t / 1.1), 1.4, .3).ring(.0, 140, .16, .25).end(20, 1.5),
  // main engines slamming in behind you
  slam: () => new Shot(3.0, 43).front(0, 1.6, .0045).front(.001, 1.3, .024).tone(0, 1.6, t => 1.5 * hit(t, .003, .36), t => 28 + 85 * dn(t, .08), 3).air(0, 2.9, t => 2.3 * hit(t, .012, .16) + 1.3 * hit(t, .1, .7), t => 170 + 5200 * hit(t, .02, .34), .85, 0, .3, 16).air(.02, 2.3, t => .8 * hit(t, .05, .55), t => 600 + 1300 * hit(t, .1, .5), 1.1, 1, .1, 26).bits(.02, 1.3, 90, .6, .0007, .005, 1.4).end(36, 1.8),
  boom0: () => blast(.25, 51), boom1: () => blast(.6, 52), boom2: () => blast(1, 53),
  // a shock front passing overhead: two cracks close together, then the sky rolling
  shock: () => { const s = new Shot(4.6, 54), N = (at, g) => { const d = .075 * SR | 0, s0 = at * SR | 0; for (let i = 0; i < d; i++) { const v = g * (1 - 2 * i / d); s.o[0][s0 + i] += v; s.o[1][s0 + i + 14] += v; } }; N(0, 2.6); N(.012, .7); s.front(0, 1.5, .002).front(.075, 1.3, .002); return s.tone(0, 1.8, t => 1.1 * hit(t, .003, .40), t => 27 + 60 * dn(t, .09), 2.8).air(0, .5, t => 2.2 * dn(t, .05) + 1.6 * (t > .075 ? dn(t - .075, .05) : 0), t => 300 + 7000 * dn(t, .06), .8).air(.12, 4.4, t => 1.7 * hit(t, .16, 1.0), t => 110 + 560 * dn(t, .8), .8, 0, .15, 7).air(.9, 3.4, t => .7 * hit(t, .4, .9), () => 170, .8, 0, 0, 5).end(40, 1.7); },
  // something huge going past an arm's length away
  pass: () => { const s = new Shot(1.3, 55), c = .32, y = t => 1 / (1 + ((t - c) / .10) ** 2); s.air(0, 1.25, t => 2.2 * y(t) ** .8, t => (t < c ? 1900 : 1900 * dn(t - c, .28)) * (.5 + .5 * y(t)) + 160, .9, 0, .1, 22).air(0, 1.2, t => .8 * y(t), t => 900 + 900 * (t < c ? 1 : dn(t - c, .12)), 1.8, 1, 0).tone(0, 1.1, t => .7 * y(t), t => t < c ? 96 : 46 + 50 * dn(t - c, .08), 2); for (let i = 0; i < s.n; i++) { const p = cl((i / SR - c) / .22 * .5 + .5); s.o[0][i] *= Math.cos(p * 1.35); s.o[1][i] *= Math.sin(p * 1.35 + .22); } return s.end(12, 1.3); },
  // boots or landing gear taking a real load
  stomp: () => new Shot(.9, 56).front(0, 1, .006).tone(0, .6, t => 1.3 * hit(t, .002, .11), t => 38 + 95 * dn(t, .03), 2.4).air(0, .7, t => 1.5 * hit(t, .002, .07), t => 150 + 2400 * dn(t, .04), .8).ring(.004, 330, .07, .20).ring(.012, 214, .10, .14).bits(.03, .4, 16, .3).end(12, 1.5),
  // the car: unburnt fuel going off in a hot pipe, a starter dragging eight pistons round, a gear going home
  bang0: () => bang(61, 1), bang1: () => bang(62, .84), bang2: () => bang(63, 1.18),
  crank: () => { const s = new Shot(1.7, 64); for (let i = 0; i < 5; i++) { const q = .02 + i * .098; s.air(q, .1, t => .8 * hit(t, .012, .03), () => 620, 1.4, 1, .8).tone(q, .1, t => .45 * hit(t, .01, .035), t => 118 - 260 * t, 2.2); } s.tone(0, .52, t => .10 * up(t, .02), t => 640 + 40 * Math.sin(t * 64), 2.4).ring(.0, 520, .03, .25); return s.front(.53, 1.5, .006).tone(.53, .9, t => 1.3 * hit(t, .004, .20), t => 42 + 80 * dn(t, .09), 2.8).air(.53, 1.1, t => 2 * hit(t, .006, .16), t => 170 + 1900 * dn(t, .12), 1, 0, .4, 26).end(24, 1.7); },
  gear: () => new Shot(.5, 65).ring(0, 610, .014, .45).ring(.030, 280, .030, .5).front(.032, 1.1, .005).tone(.032, .3, t => 1.0 * hit(t, .002, .05), t => 52 + 110 * dn(t, .02), 2).air(.0, .3, t => .9 * dn(t, .012) + (t > .03 ? 1.1 * dn(t - .03, .03) : 0), () => 1300, .8).end(6, 1.4),
  noz: () => new Shot(2.2, 66).front(0, .9, .005).air(0, .5, t => 1.2 * hit(t, .004, .13), t => 6500 - 7000 * t, .7, 2, .1).air(.05, 2.0, t => 1.7 * hit(t, .06, .5), t => 200 + 2600 * hit(t, .08, .45), 1, 0, .35, 19).tone(.04, 1.4, t => 1.1 * hit(t, .01, .34), t => 40 + 45 * dn(t, .1), 2.6).end(24, 1.6)
};
function bang(seed, k) { return new Shot(.75, seed).front(0, 1.7, .0018 * k).front(.0008, 1.1, .007 * k).air(0, .5, t => 2.4 * hit(t, .0006, .022 * k), t => 260 + 6000 * dn(t, .015), .9).air(0, .6, t => 1.3 * hit(t, .002, .05 * k), () => 330 / k, 2.6, 1, .8).tone(0, .35, t => 1.1 * hit(t, .001, .045 * k), t => 60 + 150 * dn(t, .02), 2.2).bits(.012, .13, 9, .8, .0008, .003).end(18, 2); }

// ---------- the V8 ----------
// A cross-plane V8, fired cylinder by cylinder into two exhausts. The uneven left-right order is what makes it burble.
export const RPM = [820, 1500, 2300, 3300, 4400, 5600, 6900], BANK = [0, 1, 1, 0, 1, 0, 0, 1]; // 1-8-4-3-6-5-7-2, odd cylinders on the left
export function cycle(R, rpm, load, seed = 1) {
  const rnd = rng(seed * 9301 + 7), T = 120 / rpm * R, cyc = Math.max(8, Math.round(2.6 * R / T)), n = Math.round(cyc * T), src = [new Float32Array(n), new Float32Array(n)], idle = cl((1500 - rpm) / 700), hi = cl(rpm / 7000);
  for (let c = 0; c < cyc; c++) { const lope = 1 + idle * .30 * (rnd() * 2 - 1); for (let k = 0; k < 8; k++) { const b = src[BANK[k]], at = (c + (k + (rnd() - .5) * (.06 + .18 * idle)) / 8) * T, amp = lope * (.82 + rnd() * .36) * (k === 3 ? 1.18 : k === 6 ? .86 : 1), rise = R * (.00040 + .0004 * (1 - load)), fall = R * (load ? .0032 : .0044) * (1 - .35 * hi), len = Math.min(n - 1, fall * 7 | 0), nz = (load ? .55 : .24) * (.7 + hi * .6); let lp = 0;
    for (let i = 0; i < len; i++) { const e = (1 - exp(-i / rise)) * exp(-i / fall), under = -.34 * exp(-(((i - fall * 3.1) / (fall * 1.1)) ** 2)); lp += ((rnd() * 2 - 1) - lp) * (load ? .55 : .3); b[((at | 0) + i + n) % n] += amp * (e + under + lp * nz * exp(-i / (fall * 1.7)) * (i > rise ? 1 : 0)); }
    // off the throttle, rich gas keeps lighting in the pipe
    if (!load && rpm > 2000 && rnd() < .055) { const a0 = at + T * rnd() * .1 | 0, a = 1.2 + rnd() * 2.2, l = R * (.0012 + rnd() * .0022); let q = 0; for (let i = 0; i < l * 6; i++) { q += ((rnd() * 2 - 1) - q) * .5; b[(a0 + i + n) % n] += a * exp(-i / l) * (1 - i / l * .8 + q); } } } }
  // each bank down its own pipe: the wave comes back upside down from the open end, twice through a muffler box
  const out = [0, 1].map(b => { let x = src[b]; const y = new Float32Array(n), d1 = Math.round(R * (.0056 + b * .0004)), d2 = Math.round(R * (.0021 + b * .00017)), d3 = Math.round(R * .00083), B1 = new Float32Array(d1 + 1), B2 = new Float32Array(d2 + 1), B3 = new Float32Array(d3 + 1); let l1 = 0, l2 = 0, dc = 0, p1 = 0, p2 = 0, q1 = 0, i1 = 0, i2 = 0, i3 = 0, sw = 0; const kh = 1 - exp(-TAU * 520 / R), w0 = TAU * 104 / R, r0 = .988, c0 = 2 * r0 * Math.cos(w0);
    // pressure this high also steepens on the way down the pipe: the bark
    norm(x, 1); x = steepen(x, load ? 9 + 10 * hi : 5);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { const a = B1[i1]; l1 += (a - l1) * .42; const u = x[i] - l1 * .56; B1[i1] = u; i1 = (i1 + 1) % (d1 + 1); const e = B2[i2]; l2 += (e - l2) * .5; const v = u - l2 * .48; B2[i2] = v; i2 = (i2 + 1) % (d2 + 1); const t = B3[i3], z = v + t * .35; B3[i3] = z; i3 = (i3 + 1) % (d3 + 1); const r = z * .0002 + c0 * p1 - r0 * r0 * p2; p2 = p1; p1 = r; q1 += (z + r * .95 - q1) * (load ? .66 : .38); dc += (q1 - dc) * .0016; sw += (q1 - sw) * kh; if (pass) y[i] = (q1 - sw) + .16 * (q1 - dc); }
    let m = 0, e = 0; for (const v of y) m += v / n; for (let i = 0; i < n; i++) { y[i] -= m; e += y[i] * y[i]; } const k = (load ? .62 : .42) / Math.sqrt(e / n + 1e-9); for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i] * k + .14); return norm(y, 1); });
  let e = 0; for (const y of out) for (let i = 0; i < n; i++) e += y[i] * y[i]; void e; // each ear hears both pipes, unequally, so the burble survives a single small speaker
  const L = new Float32Array(n), Q = new Float32Array(n); for (let i = 0; i < n; i++) { L[i] = out[0][i] + .42 * out[1][i]; Q[i] = .85 * out[1][i] + .55 * out[0][i]; } return [norm(L, .21), norm(Q, .21)];
}
RPM.forEach((r, i) => { for (const on of [0, 1]) JOBS['v' + i + on] = () => cycle(SR, r, on, i * 2 + on + 3); });
// what is needed first comes first
export const ORDER = ['sHov', 'ignite', 'sThr', 'sGrw', 'sWhi', 'sBrn', 'burner', 'surge', 'boom1', 'stomp', 'wind', 'cut', 'boom0', 'boom2', 'pass', 'shock', 'spool', 'hHov', 'lift', 'slam', 'hThr', 'hGrw', 'hWhi', 'hBrn', 'gear', 'crank', 'bang0', 'bang1', 'bang2', 'noz', ...RPM.flatMap((_, i) => ['v' + i + '0', 'v' + i + '1'])];
