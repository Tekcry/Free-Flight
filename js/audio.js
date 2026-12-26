// The mixing desk. Everything large (engines, light-ups, explosions, passes) is worked out beforehand in synth.js and played back
// here; this file decides how loud, how fast and how bright each layer runs from moment to moment, and masters the whole.
import { JOBS, ORDER, SR } from './synth.js';
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt * k));

// one set of engines: flame at rest, at full thrust and with the burner lit, the beat inside it, and the turbine on top
class Jet {
  constructor(S, k, deep) {
    this.S = S; this.k = k; this.deep = deep; this.rpm = this.ab = this.kick = this.pj = this.str = 0; this.dop = 1; this.L = {}; const { G, F } = S;
    this.out = G(0, S.eng); this.lp = F('lowpass', 1400, .5, this.out); this.pk = F('peaking', deep ? 74 : 112, .8, this.lp); this.pk.gain.value = 5; this.mid = F('peaking', 1500, .6, this.pk); this.mid.gain.value = 0;
  }
  layer(n) { if (this.L[n]) return this.L[n]; const S = this.S, b = S.buf(this.k + n); if (!b) return null; const g = S.G(0, n === 'Whi' ? this.out : this.mid), s = S.src(b, g, 1); return this.L[n] = { g: g.gain, r: s.playbackRate }; }
  // j how hard the nozzles burn, thr throttle, B burner, st how hard it is being thrown about, vol distance, inside the cockpit
  run(dt, j, thr, B, o) {
    const S = this.S, set = S.set.bind(S), want = cl(j * .72 + thr * .30 + B * .28 + (o.charge || 0) * .7 + (o.lift || 0) * .22, 0, 1.3); this.rpm = ease(this.rpm, want, want > this.rpm ? (this.deep ? 2.1 : 3.2) : (this.deep ? .9 : 1.25), dt); this.ab = ease(this.ab, B, B > this.ab ? 12 : 4, dt); this.str = ease(this.str, o.st || 0, 6, dt); this.dop = ease(this.dop, o.dop || 1, 8, dt);
    // a throttle thrown open hits like a kick, then settles
    const d = Math.max(0, j + thr * .5 - this.pj); this.pj = ease(this.pj, j + thr * .5, 9, dt); this.kick = Math.max(this.kick * Math.exp(-dt * 2.4), cl(d * 1.3)); const r = this.rpm, b = this.ab, K = this.kick, q = this.str, D = this.dop, on = cl(j * 4), vol = o.vol ?? 1;
    if (r < .004 && vol * on < .001 && !this.live) return; this.live = r > .004; set(this.out.gain, vol, .05);
    const t = cl((r - .22) / .46), w = (n, g, rate, tc = .05) => { const l = (g > .001 || this.L[n]) && this.layer(n); if (l) { set(l.g, g, tc); set(l.r, cl(rate * D, .1, 4), .06); } };
    w('Hov', on * Math.cos(t * 1.5708) * (.34 + .62 * j + .4 * K), .84 + .34 * r + .10 * K); w('Thr', on * Math.sin(t * 1.5708) * (.40 + .52 * r + .35 * q + .6 * K) * (1 - .40 * b), .76 + .40 * r + .07 * b + .10 * K + .05 * q);
    w('Brn', on * (2.3 * b + .60 * K * t + .30 * q * t), .84 + .14 * b + .16 * K + .08 * q); w('Grw', on * (.10 + .62 * r ** 1.8 + .65 * b + .35 * q + .30 * K), .58 + .74 * r + .34 * b + .22 * K + .16 * q + (o.sp || 0) * .00022);
    w('Whi', cl(r * 5) * (this.deep ? .055 + .12 * r : .03 + .085 * r) * (1 - .35 * b) * (o.inside ? 1.5 : 1), (.34 + 1.05 * r ** 1.2 + .12 * b + .10 * K) * (this.deep ? .95 : 1), .08);
    const top = Math.min(S.top, 1300 + 8500 * r * r + 7000 * b + 3500 * K); set(this.lp.frequency, o.inside ? 500 + top * .16 : top, .05); set(this.pk.gain, (o.inside ? 9 : 4.5) + 3 * K, .1); set(this.mid.gain, o.inside ? -2 : 3.5 * t + 2.5 * b, .1);
  }
}
export class Sound {
  constructor() { this.vol = .7; this.raw = {}; this.bufs = {}; this.idle = 0; this.duck = 0; this.gap = {}; this.shots = 0; }
  // render every sound in the background; without a background thread, a little at a time between frames
  load() {
    const slow = () => { const L = ORDER.filter(k => !this.raw[k] && !this.bufs[k]), next = () => { const k = L.shift(); if (!k) return; this.raw[k] = JOBS[k](); setTimeout(next, 120); }; next(); };
    try { const w = window.BAKE_SRC ? new Worker(URL.createObjectURL(new Blob([window.BAKE_SRC], { type: 'text/javascript' }))) : new Worker(new URL('./bake-worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { if (e.data) this.raw[e.data[0]] = e.data[1]; else w.terminate(); }; w.onerror = () => { w.terminate(); slow(); }; w.postMessage('sound'); } catch { slow(); }
  }
  buf(k) { if (this.bufs[k]) return this.bufs[k]; const r = this.raw[k]; if (!r || !this.x) return null; const b = this.x.createBuffer(2, r[0].length, SR); b.copyToChannel(r[0], 0); b.copyToChannel(r[1], 1); if (k === 'pass') { const m = this.x.createBuffer(2, r[0].length, SR); m.copyToChannel(r[1], 0); m.copyToChannel(r[0], 1); this.bufs.passR = m; } delete this.raw[k]; return this.bufs[k] = b; }
  start(ctx) {
    if (this.x) { this.x.resume?.(); return; } const K = window.AudioContext || window.webkitAudioContext; if (!ctx && !K) return; const x = this.x = ctx || new K({ latencyHint: 'interactive' }), R = x.sampleRate;
    const buf = (s, f, ch = 1) => { const b = x.createBuffer(ch, R * s | 0, R); for (let c = 0; c < ch; c++) f(b.getChannelData(c), c); return b; };
    this.nb = buf(3, d => { let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = l * .96 + w * .04; d[i] = w * .5 + l * 2.2; } });
    // open country with something big a long way off: a few hard early returns, then a dark tail
    const ir = buf(2.8, (d, c) => { const n = d.length; let l = 0; for (let i = 0; i < n; i++) { const t = i / n, k = .42 - .30 * t; l += ((Math.random() * 2 - 1) - l) * k; d[i] = l * (1 - t) ** 3 * (i < R * .014 ? 0 : 1) * 1.5; } for (const [t, g] of [[.043, .9], [.071, .7], [.118, .6], [.187, .5], [.290, .38], [.44, .26]]) { const s = (t + c * .009 * (1 + t * 3)) * R | 0; for (let i = 0; i < 160; i++) d[s + i] += g * (Math.random() * 2 - 1) * Math.exp(-i / 50) * 2.2; } }, 2);
    const G = this.G = (v, to) => { const g = x.createGain(); g.gain.value = v; to && g.connect(to); return g; }, F = this.F = (type, f, q, to) => { const n = x.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; to && n.connect(to); return n; }, SH = (k, to, as = 0) => { const s = x.createWaveShaper(), c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const v = i / 512 - 1; c[i] = (Math.tanh(v * k + as * k * v * v)) / Math.tanh(k); } s.curve = c; s.oversample = '2x'; s.connect(to); return s; }, comp = (t, r, a, rl, k, to) => { const c = x.createDynamicsCompressor(); c.threshold.value = t; c.ratio.value = r; c.attack.value = a; c.release.value = rl; c.knee.value = k; c.connect(to); return c; };
    this.src = (b, to, r = 1) => { const s = x.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = r; s.connect(to); s.start(0, Math.random() * b.duration); return s; };
    // master: deep notes are doubled an octave or two up so a phone can carry them, then a ceiling that only the biggest moments reach, so quiet stays quiet and loud means something
    this.top = R * .47; this.out = G(this.vol, x.destination); const clip = SH(1.25, this.out), lim = comp(-6, 16, .0015, .13, 4, G(.72, clip)), sum = G(1.0, lim); this.muf = F('lowpass', this.top, .5, sum); const bx = F('lowpass', 1000, .5, G(.34, sum)); { const lo = F('lowpass', 125, .7, SH(4.5, F('highpass', 165, .6, bx), .4)); this.muf.connect(lo); }
    this.dry = G(1, this.muf); const rev = x.createConvolver(); rev.buffer = ir; rev.connect(G(.6, this.muf)); this.wet = G(1, rev); this.eng = G(1, this.dry); this.eng.connect(this.send = G(.10, this.wet));
    // the roar thrown back up off the ground: later and fainter with height, so skimming a street sounds nothing like open sky
    this.dl = x.createDelay(.4); this.dl.delayTime.value = .05; this.rfl = G(0, this.dry); this.dl.connect(F('lowpass', 2600, .4, this.rfl)); this.eng.connect(this.dl);
    // and rolling back from far away as thunder
    const pan = (p, to) => { if (!x.createStereoPanner) return to; const q = x.createStereoPanner(); q.pan.value = p; q.connect(to); return q; }, th = F('lowpass', 480, .4, G(.9, this.wet)), e1 = x.createDelay(1), e2 = x.createDelay(1); e1.delayTime.value = .19; e2.delayTime.value = .43; e1.connect(G(.6, pan(-.8, th))); e2.connect(G(.5, pan(.8, th))); this.thG = G(0, e1); this.thG.connect(e2); this.eng.connect(this.thG);
    this.suit = new Jet(this, 's', false); this.ship = new Jet(this, 'h', true); const w = (type, f, q, b, r) => { const g = G(0, this.dry), n = F(type, f, q, g); if (b) this.src(b, n, r); return { f: n.frequency, g: g.gain, n }; }; this.wind = w('lowpass', 500, .4); this.buff = w('lowpass', 150, .8); this.hiss = w('highpass', 3800, .4, this.nb); this.water = w('lowpass', 260, .7, this.nb);
  }
  set(p, v, t = .05) { p.setTargetAtTime(v, this.x.currentTime, t); }
  // w: who is listening from where - { inside, cam, craft }
  frame(p, uw, cloud, dt = 1 / 60, w = {}) {
    if (!this.x) return; const J = q => cl((q.boot + q.palm * .5 + q.back * .6) * .62, 0, 1.2), sp = p.vel.length(), a = Math.max(.10, Math.sqrt(p.air ?? 1)), S = !!p.ship, B = p.boostK || 0; for (const k in this.raw) { this.buf(k); break; }
    this.idle = ease(this.idle, S && !p.flying ? .20 : 0, S ? 1.1 : 4, dt); this.duck *= Math.exp(-dt * 3.2); this.set(this.eng.gain, .42 * (1 - .62 * this.duck), .015); const acc = p.acc ? cl((p.acc.length() - 45) / 170) : 0, st = p.flying ? acc : 0, me = { charge: p.charge, st, sp, lift: S ? p.vtol : 0, inside: S && w.inside };
    this.suit.run(dt, S ? 0 : J(p.jet), S ? 0 : p.thr, S ? 0 : B, me);
    if (S) this.ship.run(dt, Math.max(this.idle, J(p.jet)), p.thr, B, me); else { // someone else's engines: heard from where they are, bent in pitch by how fast they come
      const c = w.craft, near = c && w.cam && (c.state === 'call' || c.state === 'auto'); if (near) { const d = c.p.distanceTo(w.cam), v = cl(((this.cd ?? d) - d) / Math.max(dt, .004), -280, 230); this.cd = d; const j = J(c.jet); this.ship.run(dt, j, j * .8, c.boost || 0, { vol: 1.25 / (1 + (d / 34) ** 1.35), dop: cl(343 / (343 - v), .6, 2.2), sp: 0 }); } else { this.cd = undefined; this.ship.run(dt, 0, 0, 0, { vol: 1 }); } }
    const E = S ? this.ship : this.suit, on = cl(J(p.jet) * 3), low = p.agl ?? 99; this.set(this.rfl.gain, on * cl(1 - low / 55) ** 1.5 * .55 * a, .08); this.set(this.dl.delayTime, cl(.004 + low * .0058, .004, .33), .12); this.set(this.thG.gain, on * cl(.15 + E.rpm * .45 + E.ab * .55) * a, .2);
    if (!this.wd) { const b = this.buf('wind'); if (b) { this.wd = 1; this.src(b, this.wind.n, 1); this.src(b, this.buff.n, .42); } } const v = cl(sp / 480) * a, ins = me.inside ? .45 : 1; this.set(this.wind.g, (.62 * v ** 1.5 + .06 * v + cloud * .14) * ins); this.set(this.wind.f, 260 + sp * 13 * (.6 + .4 * a), .08); this.set(this.buff.g, (.75 * cl((sp - 90) / 420) ** 1.3 * a + .4 * st * v) * (me.inside ? 1.2 : 1), .08); this.set(this.buff.f, 110 + sp * .22, .1);
    this.set(this.hiss.g, (E.rpm * .015 + v * .04) * a * ins); this.set(this.water.g, uw ? .30 : 0, .2); this.set(this.muf.frequency, uw ? 420 : Math.min(this.top, 700 + 19000 * cl(a * 1.3 - .05) ** 1.5), .12); this.set(this.send.gain, .06 + .12 * (1 - cl(sp / 200)), .3);
  }
  // play a finished sound: g loudness, r speed and pitch, wet echo, duck how far the engines step back to let it through
  play(k, { g = 1, r = 1, wet = .2, at = 0, duck = 0, vary = .05 } = {}) {
    if (!this.x) return false; const b = this.buf(k); if (!b) return false; const x = this.x, t = x.currentTime; if (this.shots > 15 || t - (this.gap[k] ?? -9) < .035) return true; this.gap[k] = t; const s = x.createBufferSource(), q = this.G(g, this.dry); s.buffer = b; s.playbackRate.value = r * (1 + (Math.random() * 2 - 1) * vary); s.connect(q); let e; if (wet) { e = this.G(wet, this.wet); q.connect(e); } this.shots++; s.onended = () => { this.shots--; q.disconnect(); e?.disconnect(); }; s.start(t + at); if (duck) this.duck = Math.max(this.duck, duck); return true;
  }
  // weapons: a beam that howls, a cannon that rips, and missiles leaving the rack
  arms() {
    const x = this.x, R = x.sampleRate, G = (v, to) => { const g = x.createGain(); g.gain.value = v; to && g.connect(to); return g; }, b = x.createBuffer(1, R, R), d = b.getChannelData(0), n = 40; for (let k = 0; k < n; k++) { const s = (k / n * R + (Math.random() - .5) * R * .003 + R) % R | 0, a = .7 + Math.random() * .5, l = R * .05; let lo = 0; for (let i = 0; i < l; i++) { const e = Math.exp(-i / (R * .0065)), w = Math.random() * 2 - 1; lo = lo * .8 + w * .2; d[(s + i) % R] += a * (w * e * .55 + lo * Math.exp(-i / (R * .016)) * 1.3 + Math.sin(i / R * 6.283 * (150 - i * .02)) * Math.exp(-i / (R * .02)) * .8); } }
    const src = (buf, to, r = 1) => { const s = x.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = r; s.connect(to); s.start(); return s; }, sh = x.createWaveShaper(), c = new Float32Array(513); for (let i = 0; i < 513; i++) c[i] = Math.tanh((i / 256 - 1) * 2.6); sh.curve = c; this.gG = G(0, this.dry); sh.connect(this.gG); this.gG.connect(G(.35, this.wet)); src(b, sh); this.wG = G(0, this.dry); const wo = x.createOscillator(); wo.type = 'sawtooth'; const wf = x.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 3; wo.connect(wf); wf.connect(this.wG); wo.start(); this.wO = wo.frequency; this.wF = wf.frequency;
    this.lG = G(0, this.dry); this.lG.connect(G(.3, this.wet)); const s2 = x.createWaveShaper(); s2.curve = c; const lf = x.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 3400; s2.connect(lf); lf.connect(this.lG); for (const [f, g] of [[62, .8], [93.4, .5], [187.6, .3], [741, .10]]) { const o = x.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(G(g * .6, s2)); o.start(); const w = src(this.nb, G(f * .25, o.frequency), .5 + f * .001); void w; } const nf = x.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2600; nf.Q.value = .8; src(this.nb, nf, 1.3); nf.connect(G(1.1, s2)); this.ar = true;
  }
  laser(k) { if (!this.x) return; if (!this.ar) { if (k < .05) return; this.arms(); } if (k > .3 && !this.lOn) { this.lOn = 1; this.hit(5200, .3, .5, 'bandpass', 900, .4); this.tone(1400, 120, .28, .3, 'sawtooth', .3); } if (k < .1) this.lOn = 0; this.set(this.lG.gain, .34 * k, .02); }
  gun(on, spin) { if (!this.x) return; if (!this.ar) { if (spin < .05) return; this.arms(); } this.set(this.gG.gain, on * .85, on ? .008 : .05); this.set(this.wG.gain, spin * .07, .05); this.set(this.wO, 60 + spin * 380, .05); this.set(this.wF, 500 + spin * 1500, .05); if (this.gOn && !on) this.hit(420, .6, .5, 'lowpass', 90, .7); this.gOn = on; }
  hit(f, dur, g, type = 'lowpass', f2 = f * .3, wet = 0, at = 0, rate = 1) { if (!this.x) return; const x = this.x, t = x.currentTime + at, s = x.createBufferSource(); s.buffer = this.nb; s.playbackRate.value = rate; const fl = x.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur); const q = x.createGain(); q.gain.setValueAtTime(g, t); q.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(fl); fl.connect(q); q.connect(this.dry); if (wet) { const w = x.createGain(); w.gain.value = wet; q.connect(w); w.connect(this.wet); } s.start(t, Math.random() * 2, dur + .05); }
  tone(f, f2, dur, g, type = 'sine', wet = 0, at = 0) { if (!this.x) return; const x = this.x, t = x.currentTime + at, o = x.createOscillator(), q = x.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(18, f2), t + dur); q.gain.setValueAtTime(.0001, t); q.gain.linearRampToValueAtTime(g, t + .004); q.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(q); q.connect(this.dry); if (wet) { const w = x.createGain(); w.gain.value = wet; q.connect(w); w.connect(this.wet); } o.start(t); o.stop(t + dur + .05); }
  // the sound of one particular thing happening
  missile() { this.play('surge', { g: .75, r: 1.35, wet: .35, duck: .35 }); this.hit(5600, .8, .16, 'highpass', 1500, .4, .05); }
  whoosh(k, f = 900) { this.play(Math.random() < .5 ? 'pass' : 'passR', { g: .30 + .75 * k, r: cl(.62 + f / 2200, .6, 1.5), wet: .15, vary: .12 }); }
  boom(k) { this.play(k > .7 ? 'boom2' : k > .32 ? 'boom1' : 'boom0', { g: .55 + .65 * k, r: 1.12 - .16 * k, wet: .35, duck: .35 + .5 * k, vary: .09 }); }
  ignite(k, ship) { if (ship) this.play('lift', { g: 1.1, wet: .3, duck: .3 }); else this.play('ignite', { g: .65 + .45 * k, wet: .3, duck: .2 }); (ship ? this.ship : this.suit).kick = .4 + .4 * k; }
  surge(k, ship) { if (ship) this.play('slam', { g: .75 + .45 * k, wet: .35, duck: .45 }); else this.play('surge', { g: .45 + .5 * k, wet: .25, duck: .2 }); (ship ? this.ship : this.suit).kick = Math.max(.5, k); }
  boost(ship) { this.play('burner', { g: 1.2, r: ship ? .82 : 1, wet: .45, duck: .6 }); if (ship) this.play('slam', { g: .7, r: .9, wet: .3 }); (ship ? this.ship : this.suit).kick = 1; }
  spool() { this.play('spool', { g: .85, wet: .15, vary: 0 }); }
  cut(ship) { this.play('cut', { g: .85, r: ship ? .72 : 1, wet: .25 }); }
  shock() { this.play('shock', { g: 1.35, wet: .5, duck: .85, vary: .03 }); }
  stomp(k) { this.play('stomp', { g: .30 + .9 * k, r: 1.25 - .35 * k, wet: .12 + .2 * k, duck: .3 * k, vary: .1 }); }
  crash(k) { this.boom(.3 + k * .5); this.stomp(k); for (let i = 0; i < 5; i++) this.hit(1400 + Math.random() * 2600, .12 + Math.random() * .3, .22 + .25 * k, 'bandpass', 500, .4, i * .035 + Math.random() * .03); this.shatter(.5 * k); }
  shatter(k) { for (let i = 0; i < 8; i++) this.tone(2200 + Math.random() * 4600, 1800 + Math.random() * 2000, .10 + Math.random() * .22, .07 * k, 'triangle', .8, Math.random() * .22); this.hit(5200, .25, .28 * k, 'highpass', 3000, .5); }
  clang(k) { for (const f of [310, 517, 843, 1190]) this.tone(f * (.95 + Math.random() * .1), f * .97, .35 + Math.random() * .3, .10 * k, 'triangle', .4); this.hit(2200, .09, .4 * k, 'bandpass', 900, .3); }
  crack(k) { for (let i = 0; i < 4; i++) this.hit(900 + Math.random() * 1700, .05 + Math.random() * .06, .5 * k, 'bandpass', 500, .3, i * .022 + Math.random() * .02); this.hit(300, .3, .4 * k, 'lowpass', 90, .3); }
  pop() { this.hit(1800, .09, .9, 'bandpass', 500, .6); this.tone(420, 90, .16, .4); }
  collapse(k) { this.play('boom2', { g: .7 + .5 * k, r: .58, wet: .5, duck: .4, vary: .06 }); this.play('boom1', { g: .5 + .4 * k, r: .5, wet: .5, at: .35 + .5 * k }); this.hit(260, 2 + 3 * k, .7, 'lowpass', 60, .6); for (let i = 0; i < 16; i++) this.hit(500 + Math.random() * 1500, .2 + Math.random() * .4, .2, 'bandpass', 250, .5, Math.random() * (1.5 + 2.5 * k)); }
}
