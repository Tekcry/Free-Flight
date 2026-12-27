// The pilot: a man in ordinary clothes, and the armour that flies to him in pieces and closes around him.
// Every layer is cut out of the same smooth body surfaces; a joint tree of springs, foot planting and
// constant small corrections moves them.
import * as T from 'three';
import { U, CFG, toon, part, merge, v3, clamp, lerp, ss, noise, damp } from './util.js';

// roles in the vertex colour: 0 main plate, 1 second plate, 2 undersuit, 3 metal, 4 light, 5 visor glass
export const SUITS = [
  { n: 'Ember', c: ['#b3121a', '#e9e4da', '#14161f', '#8d95a6', '#7fe9ff'] }, { n: 'Cobalt', c: ['#1545c4', '#eef2f8', '#12162a', '#9aa6ba', '#ffcf5a'] },
  { n: 'Solar', c: ['#f0a010', '#22283c', '#15171f', '#c2c8d4', '#ff7a4a'] }, { n: 'Viridian', c: ['#057a5c', '#efdca4', '#111a1c', '#90a2a6', '#baff6a'] }, { n: 'Stealth', c: ['#22273a', '#4a526a', '#0c0d13', '#5a6278', '#ff3f5c'] }, { n: 'Ghost', c: ['#e8edf4', '#2b3245', '#161922', '#aab2c2', '#5ab8ff'] },
];
const uPal = { value: [...SUITS[0].c, '#05070d'].map(c => new T.Color(c)) }, uHeat = { value: 0 }, uGrime = { value: 0 };
const DG = Math.PI / 180;

// a smooth skin through rings of [y, half width, half depth, z offset, x offset, squareness]; v runs 0..1, a is degrees (90 = front)
export function skin(rings) {
  const n = rings.length - 1, at = (i, k) => { const r = rings[clamp(i, 0, n)]; return r[k] ?? (k === 5 ? 2.2 : 0); }, out = [0, 0, 0, 0, 0, 0];
  const S = (v, a, o = []) => { const x = clamp(v) * n, i = Math.min(n - 1, x | 0), t = x - i; for (let k = 0; k < 6; k++) { const p0 = at(i - 1, k), p1 = at(i, k), p2 = at(i + 1, k), p3 = at(i + 2, k), m1 = i ? (p2 - p0) / 2 : p2 - p1, m2 = i < n - 1 ? (p3 - p1) / 2 : p2 - p1, t2 = t * t, t3 = t2 * t; out[k] = (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2 + (t3 - t2) * m2; }
    const c = Math.cos(a * DG), s = Math.sin(a * DG), k = Math.pow(Math.pow(Math.abs(c), out[5]) + Math.pow(Math.abs(s), out[5]), -1 / out[5]); o[0] = out[4] + c * k * out[1]; o[1] = out[0]; o[2] = out[3] + s * k * out[2]; return o; };
  S.n = (v, a) => { const e = .004, p = S(v + (v > .99 ? 0 : e), a), q = S(v - (v < .01 ? 0 : e), a), r = S(v, a + 1.5), s = S(v, a - 1.5), A = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], C = [r[0] - s[0], r[1] - s[1], r[2] - s[2]], x = [C[1] * A[2] - C[2] * A[1], C[2] * A[0] - C[0] * A[2], C[0] * A[1] - C[1] * A[0]], l = Math.hypot(...x) || 1; return [-x[0] / l, -x[1] / l, -x[2] / l]; };
  return S;
}
const F = f => typeof f === 'function' ? f : () => f;
// one plate: a patch of a skin raised by `o`, its rim rolled under by `t`
export function plate(S, { a = [0, 360], v = [0, 1], o = .008, t = .011, nu, nv = 12, bulge = 0, q = 1 } = {}) {
  const [a0, a1, v0, v1] = [F(a[0]), F(a[1]), F(v[0]), F(v[1])], ring = typeof a[0] === 'number' && typeof a[1] === 'number' && a[1] - a[0] >= 360; nu ||= Math.max(q < 1 ? 4 : 8, Math.round(q * (ring ? 360 : Math.abs(a1(.5) - a0(.5))) / 11)); const P = [], ix = [], e = .055, us = [], vs = [];
  for (let i = 0; i <= nu; i++) us.push([i / nu, 0]); if (!ring) { us.unshift([0, 1]); us.push([1, 1]); us[1][0] = e * .5; us[us.length - 2][0] = 1 - e * .5; } for (let i = 0; i <= nv; i++) vs.push([i / nv, 0]); vs.unshift([0, 1]); vs.push([1, 1]); vs[1][0] = e * .5; vs[vs.length - 2][0] = 1 - e * .5;
  for (const [vv, bv] of vs) for (const [uu, bu] of us) { const va = lerp(v0(uu), v1(uu), vv), aa = lerp(a0(vv), a1(vv), uu), p = S(va, aa), n = S.n(va, aa), k = o - (bu || bv ? t + o * .6 : 0) + bulge * Math.sin(uu * Math.PI) * Math.sin(vv * Math.PI); P.push(p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k); }
  const w = us.length; for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < w - 1; i++) { const q = j * w + i; ix.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); if (ring) { const m = g.attributes.normal; for (let j = 0; j < vs.length; j++) { const A = j * w, Z = A + w - 1, x = m.getX(A) + m.getX(Z), y = m.getY(A) + m.getY(Z), z = m.getZ(A) + m.getZ(Z), l = Math.hypot(x, y, z) || 1; m.setXYZ(A, x / l, y / l, z / l); m.setXYZ(Z, x / l, y / l, z / l); } } return g;
}
const P = (role, g, ...a) => { if (g.attributes.uv) g.deleteAttribute('uv'); const q = part(g, '#000', ...a); q.attributes.color.array.fill(role); return q; };
const LQ = CFG.lite ? .66 : 1, lod = o => { if (o.nv) o.nv = Math.max(2, Math.round(o.nv * LQ)); if (o.nu) o.nu = Math.max(3, Math.round(o.nu * LQ)); return o; };
const pl = (role, S, o = {}, ...a) => P(role, plate(S, lod(o)), ...a);
// a patch of clothing or skin in its true colour
const hc = (col, S, o = {}, ...a) => part(plate(S, lod(o)), col, ...a), hp = (col, g, ...a) => part(g, col, ...a);
const flip = g => { g = g.clone(); const p = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < p.length; i += 3) { p[i] *= -1; n[i] *= -1; } for (let i = 0; i < p.length; i += 9) for (const q of [p, n, g.attributes.color.array]) for (let k = 0; k < 3; k++) { const t = q[i + 3 + k]; q[i + 3 + k] = q[i + 6 + k]; q[i + 6 + k] = t; } return g; };
const both = a => [...a, ...a.map(flip)], orb = (x, y, z, w = 18, h = 12) => new T.SphereGeometry(1, w, h).scale(x, y, z), cyl = (a, b, h, n = 20, open = false) => new T.CylinderGeometry(a, b, h, n, 1, open), cap = (r, l, n = 8) => new T.CapsuleGeometry(r, l, 3, n);
const V = u => Math.abs(u * 2 - 1), SIN = u => Math.sin(u * Math.PI);

const BONES = {
  hips: [null, 0, .02, 0], chest: ['hips', 0, .125, 0], head: ['chest', 0, .405, -.004],
  shL: ['chest', .190, .268, -.012], elL: ['shL', 0, -.285, 0], haL: ['elL', 0, -.255, 0], shR: ['chest', -.190, .268, -.012], elR: ['shR', 0, -.285, 0], haR: ['elR', 0, -.255, 0],
  hpL: ['hips', .086, -.055, 0], knL: ['hpL', 0, -.43, 0], ftL: ['knL', 0, -.42, 0], hpR: ['hips', -.086, -.055, 0], knR: ['hpR', 0, -.43, 0], ftR: ['knR', 0, -.42, 0], flL: ['chest', .078, .30, -.150], flR: ['chest', -.078, .30, -.150],
};
const L1 = .43, L2 = .42, SOLE = .092;

// The body every layer is cut from: a man of average build. Rings are [y, half width, half depth, z, x, squareness].
function skins() {
  const K = {};
  K.hips = skin([[-.115, .040, .046, 0], [-.075, .098, .080, -.008], [-.02, .132, .099, -.012], [.04, .131, .096, -.008], [.095, .128, .091, -.002], [.15, .126, .089, .003]]);
  K.chest = skin([[-.03, .125, .088, .003], [.045, .127, .090, .006], [.12, .140, .099, .008], [.20, .162, .113, .011, 0, 2.3], [.262, .176, .110, .003, 0, 2.35], [.312, .150, .090, -.010], [.350, .082, .064, -.013], [.385, .052, .054, -.008], [.435, .050, .052, -.002]]);
  K.helm = skin([[-.030, .045, .050, .002], [.004, .056, .067, .013], [.034, .064, .084, .016], [.072, .073, .096, .012], [.112, .080, .102, .004], [.156, .079, .102, -.005], [.196, .063, .083, -.012], [.221, .032, .042, -.015], [.229, .003, .004, -.016]]);
  K.head = skin([[-.030, .041, .046, -.002], [-.004, .043, .055, .010, 0, 2.3], [.026, .056, .070, .012, 0, 2.3], [.066, .066, .083, .008], [.106, .071, .090, .003], [.148, .072, .092, -.003], [.186, .060, .080, -.009], [.210, .034, .046, -.012], [.219, .003, .004, -.013]]);
  K.arm = skin([[-.285, .034, .037], [-.225, .039, .044, .001], [-.14, .048, .055, .003], [-.06, .054, .063, 0, .003], [.0, .056, .066, 0, .004], [.034, .047, .056, 0, -.004], [.056, .026, .032, 0, -.014], [.063, .003, .004, 0, -.02]]);
  K.fore = skin([[-.255, .026, .030], [-.22, .030, .035], [-.15, .040, .045, .001], [-.08, .046, .050, .003], [-.02, .039, .043], [.02, .034, .037]]);
  K.hand = skin([[-.088, .031, .011, .002], [-.058, .036, .0145], [-.025, .031, .017], [.005, .025, .023]]);
  K.thigh = skin([[-.43, .043, .048, .002], [-.36, .048, .054, .005], [-.25, .064, .071, .007], [-.13, .077, .086, .003, .002], [-.03, .081, .092, -.004], [.05, .067, .078, -.008]]);
  K.knee = skin([[-.085, .030, .020, .034], [-.042, .045, .030, .039], [.0, .051, .034, .041], [.048, .042, .029, .038], [.085, .020, .015, .033]]);
  K.calf = skin([[-.42, .032, .037, -.004], [-.355, .035, .042, -.006], [-.27, .044, .054, -.013], [-.17, .053, .066, -.018], [-.08, .050, .058, -.009], [0, .045, .050]]);
  K.boot = skin([[-.068, .022, .024, -.012], [-.042, .036, .040, -.004], [.0, .041, .045, .0], [.05, .039, .037, -.010], [.11, .041, .026, -.023], [.155, .033, .018, -.031], [.180, .012, .009, -.036]]);
  K.nac = skin([[-.05, .026, .022, 0], [.0, .033, .029, 0], [.08, .036, .031, 0], [.17, .031, .026, .004], [.24, .018, .014, .010], [.265, .004, .004, .014]]);
  K.flap = skin([[-.13, .014, .004, 0], [-.08, .026, .005, 0], [-.02, .028, .007, 0], [.0, .020, .006, 0]]);
  return K;
}
const FOOT = new T.Matrix4().makeRotationX(Math.PI / 2);
// fingers and thumb, shared by the bare hand and the glove
const fingers = (put, a, b) => { const o = []; for (let i = 0; i < 4; i++) { const x = -.0255 + i * .017, l = [.035, .041, .039, .031][i]; o.push(put(a, cap(.0076, l), x, -.103, .001, -.16), put(a, cap(.0068, l * .75), x, -.139, -.011, .42)); if (b !== undefined) o.push(put(b, cap(.0081, l * .45), x, -.100, .003, -.16)); } o.push(put(a, cap(.009, .028), -.040, -.048, -.004, -.2, 0, -.62), put(a, cap(.0078, .023), -.055, -.076, -.012, .1, 0, -.35)); return o; };

// ---------- the man: jacket, jeans, boots ----------
const C = { skin: '#c68a63', skin2: '#b57a56', hair: '#2b1d15', lip: '#a35f50', eye: '#f1eee8', iris: '#2c2118', jacket: '#3c4756', trim: '#262d38', zip: '#a9afb8', shirt: '#dcd8cf', jeans: '#2d4266', jeans2: '#253756', belt: '#3b2a1f', buckle: '#b9b6ab', boot: '#5a3f2a', sole: '#1d1b1b' };
function human(K) {
  const G = {};
  { const S = K.hips; G.hips = [hc(C.jeans, S, { o: .004, t: 0, nv: 12, nu: 26 }), hc(C.belt, S, { v: [.70, .83], o: .0085, t: .003, nv: 2, nu: 26 }), hc(C.buckle, S, { a: [83, 97], v: [.695, .835], o: .011, t: .003, nv: 2, nu: 3 }), hc(C.shirt, S, { v: [.82, 1], o: .006, t: 0, nv: 3, nu: 26 }),
    ...both([hc(C.jeans2, S, { a: [228, 262], v: [.34, .60], o: .0062, t: .002, nv: 3, nu: 4 }), hc(C.jeans2, S, { a: [t => 28 - 10 * t, t => 60 - 6 * t], v: [.50, .68], o: .0055, t: .002, nv: 2, nu: 4 })])]; }
  { const S = K.chest, hem = u => .30 - .16 * V(u) ** .7 * (Math.abs(u - .25) < .25 ? 0 : 1);
    G.chest = [hc(C.skin, S, { v: [.76, 1], o: 0, t: 0, nv: 8, nu: 22 }), hc(C.shirt, S, { a: [90 - 40, 90 + 40], v: [.52, .80], o: .004, t: .001, nv: 6, nu: 10 }),
      hc(C.jacket, S, { v: [.02, .775], o: .012, t: .004, nv: 22, nu: 40 }), hc(C.trim, S, { v: [.0, .075], o: .0145, t: .004, nv: 3, nu: 36 }),
      // collar, zip and the pockets
      hc(C.trim, S, { a: [t => 90 + 16 + 30 * t, t => 450 - 16 - 30 * t], v: [.735, .835], o: .021, t: .012, nv: 4, nu: 30 }), hc(C.zip, S, { a: [88.6, 91.4], v: [.05, .66], o: .0135, t: .001, nv: 14, nu: 2 }),
      ...both([hc(C.trim, S, { a: [t => 76 - 4 * t, t => 90 - 12 * t], v: [.60, .78], o: .015, t: .003, nv: 6, nu: 3 }), hc(C.trim, S, { a: [36, 62], v: [.455, .475], o: .0136, t: .001, nv: 2, nu: 5 }), hc(C.trim, S, { a: [t => 22 + 14 * t, t => 26 + 14 * t], v: [.13, .26], o: .0136, t: .001, nv: 5, nu: 2 }), hc(C.trim, S, { a: [-12, 12], v: [.60, .625], o: .0136, t: .001, nv: 2, nu: 5 })]),
      hc(C.trim, S, { a: [200, 340], v: [.585, .60], o: .0134, t: .001, nv: 2, nu: 14 })]; void hem; }
  { const S = K.head, F = (v, a, o = 0) => { const p = S(v, a), n = S.n(v, a); return [p[0] + n[0] * o, p[1] + n[1] * o, p[2] + n[2] * o]; }, line = u => { const d = Math.abs(((u * 360 - 90 + 540) % 360) - 180) / 180; return lerp(.775, .30, ss(.27, .50, d)); };
    const g = [hc(C.skin, S, { o: 0, t: 0, nv: 26, nu: 36 }),
      // hair: short at the sides, longer and swept over on top
      hc(C.hair, S, { v: [line, .999], o: .0065, t: .005, nv: 18, nu: 44 }), hc(C.hair, S, { a: [t => 90 - 58 + 10 * t, t => 90 + 62 - 8 * t], v: [u => .80 - .035 * SIN(u) + .02 * u, .97], o: .013, t: .008, bulge: .004, nv: 8, nu: 14 }),
      // nose, mouth
      hp(C.skin, new T.ConeGeometry(.0115, .040, 5).scale(1, 1, 1.2), ...F(.455, 90, .002), -.36, 0, 0), hp(C.skin2, orb(.0105, .0065, .008, 8, 6), 0, .0655, .0855), hp(C.lip, cap(.0030, .024, 6).rotateZ(Math.PI / 2), 0, .0405, .0772), hp(C.skin2, cap(.0022, .016, 6).rotateZ(Math.PI / 2), 0, .0325, .0752)];
    for (const s of [1, -1]) { const e = F(.50, 90 - s * 21, -.0035); g.push(hp(C.eye, orb(.0112, .0066, .0064, 10, 8), ...e), hp(C.iris, orb(.0050, .0052, .0036, 8, 6), e[0] - s * .0008, e[1] - .0004, e[2] + .0045), hp(C.skin, orb(.0150, .0046, .0092, 10, 6), e[0], e[1] + .0082, e[2] + .0008, .2, 0, 0),
      hp(C.hair, cap(.0030, .022, 6).rotateZ(Math.PI / 2), e[0] + s * .001, e[1] + .0185, e[2] + .0042, 0, s * .32, s * .10), hp(C.skin, orb(.0085, .021, .013, 10, 8), s * .0715, .096, -.006, 0, s * .3, s * .12), hp(C.skin2, orb(.004, .012, .007, 8, 6), s * .0748, .096, -.003, 0, s * .3, s * .12)); }
    G.head = g; G.lid = [1, -1].map(s => { const e = F(.50, 90 - s * 21, -.0035); return hp(C.skin, orb(.0128, .0080, .0066, 10, 8), e[0], e[1] + .001, e[2] + .003); }); }
  { const S = K.arm, E = K.fore, Hn = K.hand;
    G.shL = [hc(C.jacket, S, { o: .0105, t: .004, nv: 16, nu: 24 }), hp(C.jacket, orb(.045, .045, .048), 0, -.285, 0), hc(C.trim, S, { a: [-70, 70], v: [u => .665 - .13 * SIN(u), u => .685 - .13 * SIN(u)], o: .0118, t: .001, nv: 2, nu: 12 })];
    G.elL = [hc(C.jacket, E, { v: [.10, 1], o: .010, t: .004, nv: 12, nu: 20 }), hc(C.trim, E, { v: [.04, .15], o: .0125, t: .004, nv: 3, nu: 18 }), hc(C.skin, E, { v: [0, .12], o: 0, t: 0, nv: 2, nu: 14 })];
    G.haL = [hc(C.skin, Hn, { o: 0, t: 0, nv: 8 }), ...fingers(hp, C.skin)]; }
  { const S = K.thigh, Cf = K.calf, B = K.boot, Fx = (c, o) => part(plate(B, lod(o)).applyMatrix4(FOOT), c, 0, -.048, .012);
    G.hpL = [hc(C.jeans, S, { o: .0055, t: 0, nv: 14, nu: 24 }), hp(C.jeans, orb(.049, .048, .053), 0, -.43, 0), hc(C.jeans2, S, { a: [-3, 3], v: [.05, .95], o: .0066, t: .001, nv: 12, nu: 2 })];
    G.knL = [hc(C.jeans, Cf, { v: [.17, 1], o: .0085, t: .003, nv: 12, nu: 22 }), hc(C.jeans2, Cf, { v: [.15, .205], o: .0105, t: .003, nv: 2, nu: 20 }), hc(C.boot, Cf, { v: [0, .20], o: .008, t: .002, nv: 4, nu: 18 })];
    G.ftL = [Fx(C.boot, { o: .006, t: 0, nv: 12 }), hp(C.boot, orb(.041, .039, .047), 0, -.010, 0), Fx(C.sole, { a: [24, 156], v: [.02, .985], o: .013, t: .004, nv: 10, nu: 8 }), Fx(C.trim, { a: [254, 286], v: [.42, .70], o: .0072, t: .001, nv: 5, nu: 3 })]; }
  for (const k of ['sh', 'el', 'ha', 'hp', 'kn', 'ft']) G[k + 'R'] = G[k + 'L'].map(flip);
  G.flL = G.flR = null; return G;
}

// ---------- the armour: thick plates over a dark under-layer, grouped into the pieces that fly on ----------
// `ap` is the side a piece arrives from, in its bone's frame
const ORDER = ['boot', 'calf', 'greave', 'cuisseB', 'cuisseF', 'hipB', 'hipF', 'back', 'abs', 'cuirass', 'pauldron', 'vamI', 'vamO', 'gauntlet', 'helm', 'face'];
function armour(K) {
  const U0 = {}, Pc = [], add = (id, bone, ap, geo) => Pc.push({ id, bone, ap, geo: geo.filter(Boolean) });
  { const S = K.hips; U0.hips = [pl(2, S, { o: 0, t: 0, nv: 12, nu: 24 })];
    add('hipF', 'hips', [0, -.25, 1], [pl(3, S, { a: [3, 177], v: [.645, .805], o: .013, t: .006, nv: 3, nu: 16 }), pl(0, S, { a: [90 - 18, 90 + 18], v: [.585, .865], o: .022, t: .011, nv: 5, nu: 6 }), pl(4, S, { a: [90 - 9, 90 + 9], v: [.705, .745], o: .0235, t: .002, nv: 2, nu: 4 }), pl(0, S, { a: [t => 90 - 10 - 38 * t, t => 90 + 10 + 38 * t], v: [.10, .575], o: .019, t: .011, bulge: .004, nv: 10, nu: 12 }), pl(3, S, { a: [90 - 2.5, 90 + 2.5], v: [.14, .54], o: .0245, t: .003, nv: 6, nu: 2 })]);
    add('hipB', 'hips', [0, -.25, -1], [pl(3, S, { a: [183, 357], v: [.645, .805], o: .013, t: .006, nv: 3, nu: 16 }), pl(1, S, { a: [t => 270 - 14 - 40 * t, t => 270 + 14 + 40 * t], v: [.14, .60], o: .014, t: .008, nv: 8, nu: 12 }),
      ...both([pl(0, S, { a: [t => -46 - 6 * t, t => 46 - 2 * t], v: [u => .30 - .12 * SIN(u), .625], o: .026, t: .015, bulge: .004, nv: 8, nu: 10 })])]); }
  { const S = K.chest, N = K.nac, put = [.082, .040, -.142, .12, 0, 0, 1.62]; U0.chest = [pl(2, S, { o: 0, t: 0, nv: 24, nu: 34 })];
    add('cuirass', 'chest', [0, .1, 1], [
      ...both([pl(0, S, { a: [t => 6 - 4 * t, t => 87.2], v: [u => .345 + .08 * (1 - u) ** 1.5, u => .655 + .02 * u], o: .030, t: .019, bulge: .013, nv: 14, nu: 14 }), pl(4, S, { a: [16, 84], v: [u => .676 + .02 * u, u => .688 + .02 * u], o: .011, t: .002, nv: 2, nu: 10 }), pl(3, S, { a: [t => 30 - 4 * t, t => 70], v: [u => .415 + .05 * (1 - u), u => .432 + .05 * (1 - u)], o: .0405, t: .004, nv: 2, nu: 8 })]),
      pl(3, S, { a: [86.5, 93.5], v: [.30, .70], o: .020, t: .008, nv: 10, nu: 3 }), pl(4, S, { a: [88.4, 91.6], v: [.40, .60], o: .0215, t: .002, nv: 5, nu: 2 }),
      pl(0, S, { a: [t => 90 - 66 + 8 * t, t => 90 + 66 - 8 * t], v: [u => .705 + .025 * V(u), .845], o: .026, t: .015, nv: 6, nu: 16 }), pl(3, S, { a: [0, 360], v: [.855, .905], o: .006, t: .003, nv: 3, nu: 20 })]);
    add('abs', 'chest', [0, -.1, 1], [...[0, 1, 2].map(i => pl(0, S, { a: [t => 90 - 62 - 5 * i, t => 90 + 62 + 5 * i], v: [u => .055 + .092 * i, u => .178 + .092 * i - .025 * (1 - V(u))], o: .013 + .005 * i, t: .009, nv: 4, nu: 16 })), ...both([pl(1, S, { a: [t => -62 + 4 * t, t => 20 - 2 * t], v: [.09, u => .40 + .03 * u], o: .016, t: .010, nv: 10, nu: 8 }), pl(4, S, { a: [21.5, 23.5], v: [.10, .34], o: .009, t: .002, nv: 6, nu: 2 })])]);
    add('back', 'chest', [0, .15, -1], [
      ...both([pl(0, S, { a: [t => 274, t => 352 - 4 * t], v: [u => .30 + .03 * u, u => .705 - .035 * u], o: .027, t: .016, bulge: .008, nv: 14, nu: 10 }), pl(0, S, { a: [t => 275, t => 346], v: [.05, .275], o: .016, t: .010, nv: 8, nu: 8 }),
        pl(0, N, { v: [.13, 1], o: .004, nv: 12, nu: 12 }, ...put), pl(3, N, { v: [0, .15], o: .007, nv: 4, nu: 12 }, ...put), pl(4, N, { a: [258, 282], v: [.30, .80], o: .0065, t: .002, nv: 8, nu: 3 }, ...put), P(4, cyl(.030, .034, .010), .082, -.040, -.147, .12), P(3, cyl(.039, .041, .024, 16, true), .082, -.038, -.147, .12)]),
      pl(3, S, { a: [263.5, 276.5], v: [.03, .78], o: .034, t: .016, nv: 20, nu: 4 }), pl(4, S, { a: [268.6, 271.4], v: [.10, .28], o: .0355, t: .002, nv: 4, nu: 2 }), pl(1, S, { a: [180 + 22, 360 - 22], v: [.765, .945], o: .034, t: .018, nv: 6, nu: 14 })]); }
  { const S = K.helm; U0.head = [pl(2, S, { o: -.001, t: 0, nv: 16, nu: 26 })];
    add('helm', 'head', [0, .55, -1], [pl(0, S, { a: [t => 90 + 67 - 27 * ss(.62, .95, t), t => 450 - 67 + 27 * ss(.62, .95, t)], v: [.075, .997], o: .0075, t: .006, nv: 22, nu: 32 }), pl(1, S, { a: [270 - 7.5, 270 + 7.5], v: [.20, .975], o: .015, t: .008, nv: 16, nu: 3 }),
      ...both([pl(1, S, { a: [t => -32 + 4 * t, t => 21 - 5 * t], v: [.095, .43], o: .0125, t: .007, nv: 8, nu: 7 }), P(3, cyl(.027, .031, .016, 14).rotateZ(Math.PI / 2), .083, .096, -.006), P(4, cyl(.012, .012, .019, 10).rotateZ(Math.PI / 2), .083, .096, -.006), pl(4, S, { a: [t => 24 + 2 * t, t => 26.5 + 2 * t], v: [.45, .80], o: .0085, t: .002, nv: 8, nu: 2 })])]);
    add('face', 'head', [0, .1, 1], [pl(0, S, { a: [t => 90 - 65 + 14 * t, t => 90 + 65 - 14 * t], v: [u => .665 - .045 * V(u) ** 2, .985], o: .0105, t: .007, nv: 10, nu: 20 }), pl(1, S, { a: [90 - 7.5, 90 + 7.5], v: [.70, .975], o: .0165, t: .007, nv: 6, nu: 3 }),
      pl(5, S, { a: [90 - 62, 90 + 62], v: [u => .455 + .055 * V(u) ** 2, u => .652 - .045 * V(u) ** 2], o: .0068, t: .004, bulge: .002, nv: 8, nu: 22 }), pl(4, S, { a: [90 - 52, 90 + 52], v: [u => .436 + .06 * V(u) ** 2, u => .448 + .06 * V(u) ** 2], o: .0095, t: .002, nv: 2, nu: 16 }),
      pl(0, S, { a: [t => 90 - 28 - 37 * t, t => 90 + 28 + 37 * t], v: [.085, u => .43 + .06 * V(u) ** 2], o: .0115, t: .007, nv: 10, nu: 20 }), ...both([pl(3, S, { a: [90 - 30, 90 - 9], v: [u => .17 + .04 * u, u => .20 + .04 * u], o: .0128, t: .002, nv: 2, nu: 4 }), pl(3, S, { a: [90 - 27, 90 - 9], v: [u => .235 + .04 * u, u => .262 + .04 * u], o: .0128, t: .002, nv: 2, nu: 4 })])]); }
  { const S = K.arm, E = K.fore, Hn = K.hand, L = (id, bone, ap, geo) => { add(id + 'L', bone + 'L', ap, geo); add(id + 'R', bone + 'R', [-ap[0], ap[1], ap[2]], geo.map(flip)); };
    U0.shL = [pl(2, S, { o: 0, t: 0, nv: 16, nu: 22 }), P(2, orb(.035, .035, .038), 0, -.285, 0)]; U0.elL = [pl(2, E, { o: 0, t: 0, nv: 12 })]; U0.haL = [pl(2, Hn, { o: 0, t: 0, nv: 8 }), ...fingers(P, 2)];
    L('pauldron', 'sh', [1, .5, 0], [pl(0, S, { a: [t => -116 + 10 * t, t => 116 - 10 * t], v: [u => .47 - .12 * SIN(u), .992], o: .040, t: .024, bulge: .014, nv: 14, nu: 18 }), pl(1, S, { a: [-98, 98], v: [u => .30 - .07 * SIN(u), u => .50 - .10 * SIN(u)], o: .026, t: .015, nv: 6, nu: 14 }),
      pl(4, S, { a: [-40, 40], v: [u => .665 + .0 * u, u => .68 + .0 * u], o: .0535, t: .002, nv: 2, nu: 8 }), pl(0, S, { a: [-86, 98], v: [.075, .30], o: .016, t: .010, nv: 8, nu: 14 }), pl(1, S, { a: [108, 252], v: [.10, .30], o: .011, t: .007, nv: 6, nu: 10 })]);
    L('vamO', 'el', [1, 0, .2], [pl(0, E, { a: [-106, 106], v: [.10, u => .86 - .10 * V(u)], o: .022, t: .014, nv: 12, nu: 16 }), pl(1, E, { a: [-40, 40], v: [.25, .78], o: .037, t: .016, bulge: .003, nv: 8, nu: 6 }), pl(4, E, { a: [-3.2, 3.2], v: [.31, .72], o: .0412, t: .002, nv: 6, nu: 2 }), P(3, orb(.038, .044, .038, 12, 8), 0, .004, -.034), P(0, orb(.027, .034, .018, 10, 6), 0, .004, -.058)]);
    L('vamI', 'el', [-1, 0, .2], [pl(0, E, { a: [113, 247], v: [.11, .79], o: .016, t: .010, nv: 10, nu: 10 }), pl(3, E, { v: [0, .078], o: .0145, t: .006, nv: 3, nu: 16 }), pl(4, E, { a: [178.5, 181.5], v: [.20, .62], o: .0175, t: .002, nv: 6, nu: 2 })]);
    L('gauntlet', 'ha', [0, -.4, 1], [pl(0, Hn, { a: [10, 170], v: [.08, .90], o: .011, t: .006, nv: 6, nu: 8 }), P(3, cap(.0095, .052, 6).rotateZ(Math.PI / 2), -.001, -.091, .006), P(3, cyl(.021, .023, .007), 0, -.046, -.015, Math.PI / 2), P(4, cyl(.0165, .0165, .009), 0, -.046, -.0152, Math.PI / 2), ...[0, 1, 2, 3].flatMap(i => { const x = -.0255 + i * .017, l = [.035, .041, .039, .031][i]; return [P(1, cap(.0090, l * .50), x, -.100, .0035, -.16), P(1, cap(.0079, l * .42), x, -.139, -.011, .42)]; }), P(1, cap(.0102, .018), -.040, -.048, -.004, -.2, 0, -.62)]); 
    const T2 = K.thigh, Cf = K.calf, Kn = K.knee, B = K.boot, Fx = (r, o) => P(r, plate(B, lod(o)).applyMatrix4(FOOT), 0, -.048, .012);
    U0.hpL = [pl(2, T2, { o: 0, t: 0, nv: 14, nu: 22 }), P(2, orb(.044, .043, .048), 0, -.43, 0)]; U0.knL = [pl(2, Cf, { o: 0, t: 0, nv: 14, nu: 22 })]; U0.ftL = [Fx(2, { o: 0, t: 0, nv: 12 }), P(2, orb(.036, .034, .042), 0, -.010, 0)];
    L('cuisseF', 'hp', [.3, 0, 1], [pl(0, T2, { a: [t => 27 - 7 * t, t => 153 + 7 * t], v: [u => .125 + .05 * V(u), u => .88 - .16 * u], o: .025, t: .015, bulge: .008, nv: 14, nu: 14 }), pl(1, T2, { a: [-66, 23], v: [.19, .87], o: .019, t: .011, nv: 12, nu: 9 }), pl(4, T2, { a: [t => 24, t => 26.2], v: [.21, .84], o: .014, t: .002, nv: 8, nu: 2 }), pl(3, T2, { a: [-24, 4], v: [.52, .70], o: .027, t: .007, nv: 4, nu: 4 })]);
    L('cuisseB', 'hp', [0, 0, -1], [pl(0, T2, { a: [206, 334], v: [u => .235 + .05 * V(u), .71], o: .018, t: .011, bulge: .004, nv: 10, nu: 12 }), pl(1, T2, { a: [232, 308], v: [.08, .20], o: .009, t: .005, nv: 3, nu: 8 })]);
    L('greave', 'kn', [0, .1, 1], [pl(0, Kn, { a: [0, 180], v: [.03, .97], o: .012, t: .010, bulge: .005, nv: 10, nu: 12 }), pl(3, Kn, { a: [84, 96], v: [.10, .90], o: .019, t: .005, nv: 6, nu: 2 }), ...[1, -1].map(s => P(3, cyl(.030, .030, .015, 12).rotateZ(Math.PI / 2), s * .058, 0, .004)),
      pl(0, Cf, { a: [t => 90 - 64 - 13 * t, t => 90 + 64 + 13 * t], v: [.075, u => .815 + .06 * V(u)], o: .024, t: .014, bulge: .006, nv: 14, nu: 16 }), pl(1, Cf, { a: [90 - 9, 90 + 9], v: [.12, .74], o: .0325, t: .007, nv: 8, nu: 3 })]);
    L('calf', 'kn', [0, .1, -1], [pl(1, Cf, { a: [t => 197 - 8 * t, t => 343 + 8 * t], v: [u => .165 + .05 * V(u), u => .885 - .08 * V(u)], o: .026, t: .016, bulge: .010, nv: 12, nu: 14 }), ...[0, 1, 2].map(i => pl(4, Cf, { a: [258, 282], v: [.40 + i * .075, .425 + i * .075], o: .0378, t: .002, nv: 2, nu: 4 })), pl(3, Cf, { v: [0, .072], o: .017, t: .008, nv: 3, nu: 16 }), pl(4, Cf, { a: [t => 8, t => 10.4], v: [.16, .70], o: .013, t: .002, nv: 8, nu: 2 })]);
    L('boot', 'ft', [0, .5, 1], [Fx(0, { a: [188, 352], v: [.32, .975], o: .016, t: .009, nv: 12, nu: 12 }), Fx(0, { a: [181, 359], v: [.03, .295], o: .016, t: .009, nv: 6, nu: 12 }), Fx(3, { a: [8, 172], v: [.03, .98], o: .016, t: .007, nv: 10, nu: 10 }), Fx(1, { a: [200, 340], v: [.73, .985], o: .023, t: .011, nv: 5, nu: 8 }), Fx(3, { a: [262, 278], v: [.34, .70], o: .021, t: .005, nv: 5, nu: 2 }), P(4, cyl(.024, .027, .007), 0, -.0925, -.004), P(3, cyl(.031, .033, .014, 14, true), 0, -.090, -.004)]); }
  for (const k of ['sh', 'el', 'ha', 'hp', 'kn', 'ft']) U0[k + 'R'] = U0[k + 'L'].map(flip);
  { const A = K.flap, g = [pl(0, A, { o: 0, t: 0, nv: 8 }, 0, 0, 0, 0, 0, 0, 1.3)]; U0.flL = U0.flR = []; add('flapL', 'flL', [0, 0, -1], g); add('flapR', 'flR', [0, 0, -1], g.map(flip)); }
  for (const p of Pc) { const k = p.id.replace(/[LR]$/, ''); p.ord = k === 'flap' ? ORDER.indexOf('back') : ORDER.indexOf(k); }
  return { under: U0, pieces: Pc };
}

// A pose lists the left side; the right side mirrors it. Extra L/R keys override one side.
const D = { hips: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], sh: [.04, 0, .13], el: [-.24, 0, 0], ha: [0, 0, 0], hp: [-.02, 0, .06], kn: [.05, 0, 0], ft: [0, 0, 0], fl: [0, 0, 0], drop: 0 };
const NAMES = Object.keys(BONES);
const pose = o => { const a = new Float32Array(NAMES.length * 3 + 1); NAMES.forEach((b, i) => { const s = b.slice(0, 2), side = b.length === 3 && 'LR'.indexOf(b[2]) >= 0 ? b[2] : 0; const v = o[b] || o[side ? s : b] || D[side ? s : b]; const m = side === 'R' && !o[b] ? -1 : 1; a[i * 3] = v[0]; a[i * 3 + 1] = v[1] * m; a[i * 3 + 2] = v[2] * m; }); a[a.length - 1] = o.drop || 0; return a; };
const POSE = {
  idle: pose({ chest: [.03, 0, 0], sh: [.05, .1, .15], el: [-.3, 0, 0] }),
  hover: pose({ hips: [.05, 0, 0], chest: [.05, 0, 0], head: [.02, 0, 0], sh: [.08, 0, .56], el: [-.38, 0, -.08], ha: [-1.2, 0, .1], hpL: [-.34, 0, .11], knL: [.62, 0, 0], ftL: [.34, 0, 0], hpR: [-.06, 0, -.10], knR: [.26, 0, 0], ftR: [.46, 0, 0], fl: [.25, 0, 0] }),
  cruise: pose({ hips: [-.04, 0, 0], chest: [-.18, 0, 0], head: [-1.0, 0, 0], sh: [.30, 0, .27], el: [-.14, 0, 0], ha: [-1.74, 0, 0], hp: [.1, 0, .05], kn: [.1, 0, 0], ft: [.6, 0, 0] }),
  boost: pose({ hips: [-.05, 0, 0], chest: [-.10, 0, 0], head: [-1.12, 0, 0], sh: [.34, 0, .10], el: [-.03, 0, 0], ha: [-1.86, 0, 0], hp: [.05, 0, .012], kn: [.02, 0, 0], ft: [.8, 0, 0] }),
  climb: pose({ chest: [-.08, 0, 0], head: [-.4, 0, 0], sh: [.14, 0, .18], el: [-.06, 0, 0], ha: [-1.62, 0, 0], hp: [.02, 0, .035], kn: [.05, 0, 0], ft: [.65, 0, 0] }),
  brake: pose({ hips: [.05, 0, 0], chest: [.24, 0, 0], head: [.42, 0, 0], sh: [-1.28, 0, .42], el: [-.22, 0, 0], ha: [-1.35, 0, 0], hpL: [-1.0, 0, .2], knL: [.95, 0, 0], hpR: [-.7, 0, -.26], knR: [.7, 0, 0], ft: [.1, 0, 0], fl: [1.25, 0, 0] }),
  fall: pose({ chest: [-.2, 0, 0], head: [-.35, 0, 0], sh: [-.35, 0, 1.5], el: [-.95, 0, 0], ha: [-.3, 0, 0], hp: [.12, 0, .4], kn: [.85, 0, 0], ft: [.4, 0, 0] }),
  jump: pose({ chest: [.05, 0, 0], sh: [-.5, 0, .5], el: [-.8, 0, 0], hpL: [-.9, 0, .1], knL: [1.1, 0, 0], hpR: [.2, 0, -.08], knR: [.5, 0, 0], ft: [.4, 0, 0] }),
  hop: pose({ chest: [.10, 0, 0], head: [-.08, 0, 0], sh: [-.35, 0, .32], el: [-.75, 0, 0], hpL: [-.55, 0, .08], knL: [.95, 0, 0], hpR: [-.25, 0, -.06], knR: [.75, 0, 0], ft: [.35, 0, 0] }),
  crouch: pose({ chest: [.72, 0, 0], head: [-.55, 0, 0], sh: [.75, 0, .45], el: [-.35, 0, 0], ha: [-1.35, 0, 0], hp: [-1.45, 0, .2], kn: [1.75, 0, 0], ft: [-.32, 0, 0], drop: .36, fl: [.5, 0, 0] }),
  land: pose({ hips: [.1, 0, 0], chest: [.85, 0, 0], head: [-.75, 0, 0], shR: [-.95, 0, -.05], elR: [-.05, 0, 0], haR: [0, 0, 0], shL: [1.15, 0, .85], elL: [-.2, 0, 0], hpL: [-1.75, 0, .22], knL: [1.85, 0, 0], ftL: [-.2, 0, 0], hpR: [-.35, 0, -.25], knR: [2.1, 0, 0], ftR: [.7, 0, 0], drop: .5 }),
  hit: pose({ chest: [-.35, .3, .2], head: [.4, .3, 0], shL: [-1.4, 0, 1.3], shR: [.5, 0, -1.7], el: [-.7, 0, 0], hpL: [-.8, 0, .3], knL: [1, 0, 0], hpR: [.3, 0, -.3], knR: [.7, 0, 0] }),
  seat: pose({ hips: [-.35, 0, 0], chest: [.12, 0, 0], head: [.12, 0, 0], sh: [-.75, .1, .14], el: [-.85, 0, 0], ha: [-.1, 0, 0], hp: [-1.05, 0, .12], kn: [.95, 0, 0], ft: [.2, 0, 0] }),
  punch: pose({ hips: [-.04, 0, 0], chest: [-.1, -.2, 0], head: [-1.0, .1, 0], shL: [-2.75, 0, .12], elL: [-.12, 0, 0], haL: [.1, 0, 0], shR: [.35, 0, -.16], elR: [-.1, 0, 0], haR: [-1.8, 0, 0], hpL: [.06, 0, .02], knL: [.04, 0, 0], hpR: [-.55, 0, -.03], knR: [1.15, 0, 0], ft: [.75, 0, 0] }),
  // standing square while the armour closes around him
  brace: pose({ chest: [-.07, 0, 0], head: [-.08, 0, 0], sh: [.02, 0, .66], el: [-.16, 0, 0], ha: [0, 0, .12], hp: [-.02, 0, .15], kn: [.06, 0, 0], fl: [.6, 0, 0] }),
  tread: pose({ chest: [.06, 0, 0], head: [-.22, 0, 0], sh: [-.42, 0, .95], el: [-.62, 0, 0], ha: [-.4, 0, 0], hp: [-.12, 0, .12], kn: [.42, 0, 0], ft: [.75, 0, 0] }),
  swim: pose({ hips: [.0, 0, 0], chest: [-.12, 0, 0], head: [-.95, 0, 0], sh: [-2.55, 0, .18], el: [-.25, 0, 0], ha: [0, 0, 0], hp: [.06, 0, .05], kn: [.18, 0, 0], ft: [.9, 0, 0] }),
};
const I = Object.fromEntries(NAMES.map((n, i) => [n, i * 3])), LEGS = [['L', 1, 0], ['R', -1, .5]];

let FK=null; const flameKit=()=>{
    // jets: a hot inner spike with shock diamonds inside a soft outer plume
    const prof = f => { const p = []; for (let i = 0; i <= 22; i++) { const t = i / 22; p.push(new T.Vector2(Math.max(.002, f(t)), -t)); } return new T.LatheGeometry(p, 18); }, fg = prof(t => Math.sqrt(1 - t) * (.8 + .75 * Math.sin(Math.min(1, t * 1.7 + .08) * Math.PI))), fc = prof(t => (1 - t) ** .5 * (.62 + .16 * Math.cos(t * 22)));
    const gc = document.createElement('canvas'); gc.width = gc.height = 128; const x = gc.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [q, a] of [[0, 1], [.12, .8], [.3, .26], [.6, .06], [1, 0]]) gr.addColorStop(q, `rgba(255,255,255,${a})`); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const gt = new T.CanvasTexture(gc);
    const VS = 'varying float vT; varying vec3 vN,vV; uniform float uTime,uS,uI; uniform vec3 uBend; void main(){ vT=-position.y; vec3 p=position; float w=sin(uTime*47.+vT*5.+uS)*.09+sin(uTime*71.+vT*8.+uS*2.)*.06; p.xz*=1.+w*vT*2.; vec4 v=modelViewMatrix*vec4(p,1.); v.xyz+=mat3(viewMatrix)*uBend*vT*vT; vN=normalize(normalMatrix*vec3(normal.x,normal.y*.2,normal.z)); vV=normalize(-v.xyz); gl_Position=projectionMatrix*v; }';
    return FK={fg,fc,gt,VS}; };
// one nozzle's fire: an inner spike with shock diamonds inside a soft outer plume
export function flame(parent, px, py, pz, rx, r, kind) { const {fg,fc,gt,VS}=FK||flameKit();
const u = { ...U, uI: { value: 0 }, uB: { value: 0 }, uS: { value: Math.random() * 9 }, uV: { value: 1 }, uBend: { value: v3() } }, M = (g, fs) => { const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: u, vertexShader: VS, fragmentShader: 'varying float vT; varying vec3 vN,vV; uniform float uTime,uS,uI,uB,uV; uniform sampler2D uNoise; ' + fs })); m.frustumCulled = false; m.layers.enable(2); m.renderOrder = 6; return m; };
      const m = M(fg, 'void main(){ float T=clamp(1.-vT,0.,1.); float f=pow(clamp(abs(dot(vN,vV))/max(length(vN)*length(vV),1e-4),1e-3,1.),1.7); float n=texture2D(uNoise,vec2(vT*.7-uTime*3.1,uS+f*.2)).g; vec3 co=mix(vec3(.05,.42,1.25),vec3(1.5,.36,.05),uB*smoothstep(.02,.5,vT)); co=mix(co,vec3(.55,.18,1.3),.35*smoothstep(.3,.9,vT)*(1.-uB)); float a=f*T*sqrt(T+1e-4)*smoothstep(.12,.5,n+.34*T); gl_FragColor=vec4(co*a*min(1.,uI*2.5)*mix(.85,.40,uB)*uV,1.); }');
      const c = M(fc, 'void main(){ float T=clamp(1.-vT,0.,1.); float f=pow(clamp(abs(dot(vN,vV))/max(length(vN)*length(vV),1e-4),1e-3,1.),1.2); float di=.5+.5*cos(vT*18.-uTime*3.); di*=di*di; vec3 hot=mix(vec3(.65,1.15,1.7),vec3(1.9,1.35,.7),uB); float a=f*T*(.6+1.1*di*(.4+uB)); gl_FragColor=vec4(hot*a*min(1.,uI*2.)*mix(1.15,.62,uB)*uV,1.); }');
      const hold = new T.Group(); hold.position.set(px, py, pz); hold.rotation.x = rx; parent.add(hold); hold.add(m, c); const sp = new T.Sprite(new T.SpriteMaterial({ map: gt, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false })), st = new T.Sprite(sp.material.clone()); sp.layers.enable(2); hold.add(sp, st); return { hold, m, c, sp, st, u, r, kind, i: 0, p: v3(), d: v3(), q: v3(), fresh: true, sp0: Math.random() * 99 }; }
let SM=null, SC=null; export const paletteOf = i => SUITS[i].c;
// `near` is the cockpit's copy, drawn in the slice of depth kept for the cabin
const ONE = { value: 1 }; export function suitMat(near) { return near ? SC ||= mkSuit(true, ONE) : SM ||= mkSuit(false, ONE); }
// `pow` dims every light on the armour: the suit's own copy counts it up as the suit comes alive
function mkSuit(near, pow) {
    const mm = toon({ vertexColors: true }, s => { s.uniforms.uPal = uPal; s.uniforms.uPow = pow; s.uniforms.uHeat = uHeat; s.uniforms.uGrime = uGrime;
      s.vertexShader = s.vertexShader.replace('void main() {', 'uniform vec3 uPal[6]; varying float vRole; varying vec3 vO; void main() {').replace('#include <color_vertex>', 'vRole=color.r; vColor=uPal[int(color.r+.5)]; vO=position;'); if (near) s.vertexShader = s.vertexShader.replace('gl_Position=projectionMatrix*mvPosition;', 'gl_Position=projectionMatrix*mvPosition; gl_Position.z=-.99*gl_Position.w-.0002;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying float vRole; varying vec3 vO; uniform float uHeat,uGrime,uPow; void main() {').replace('#include <map_fragment>', `{ float gr=texture2D(uNoise,vO.xy*3.1+vO.z*2.3).g, wv=sin(vO.y*900.)*sin(atan(vO.x,vO.z)*46.); if(abs(vRole-2.)<.5) diffuseColor.rgb*=1.+.5*wv*(1.-smoothstep(.2,1.2,fwidth(vO.y*900.))); diffuseColor.rgb*=1.-.75*uGrime*smoothstep(.62-.25*uGrime,.72,gr)*step(vRole,3.5); }`)
        .replace('#include <emissivemap_fragment>', /* glsl */`{ vec3 V=normalize(vViewPosition), L=normalize(mat3(viewMatrix)*uSunDir); float r=floor(vRole+.5), nv=clamp(dot(normal,V),0.,1.), gl=step(3.5,r)*step(r,4.5), un=step(1.5,r)*step(r,2.5), mt=step(2.5,r)*step(r,3.5), gs=step(4.5,r);
        vec3 wn=inverseTransformDirection(normal,viewMatrix), R=reflect(normalize(vWP-cameraPosition),wn); float fs=pow(clamp(1.-nv,0.,1.),5.), up=smoothstep(-.6,.6,wn.y); vec3 base=diffuseColor.rgb; vec3 f0=mix(mix(vec3(.07)+base*.55,vec3(.62,.65,.72),mt),vec3(.16),gs); f0=mix(f0,vec3(.02),un);
        vec3 fl=mix(uFogC*.35,uZen*.9+uFogC*.25,smoothstep(-.25,.6,R.y)); vec3 e0=uEnvK>.01?textureLod(uEnv,R,mix(1.2,3.,un)-gs*.8).rgb:fl, e1=uEnvK>.01?textureLod(uEnv,R,.2).rgb:fl; vec3 hv=normalize(L+V); float nh=max(dot(normal,hv),0.), nl=smoothstep(-.02,.12,dot(normal,L));
        vec3 sp=uSunC*nl*(pow(nh,420.)*3.2+pow(nh,60.)*.20)*(1.-un*.9); vec3 rim=(uZen*.5+uFogC*.7)*pow(clamp(1.-nv,0.,1.),3.2)*.34*up;
        totalEmissiveRadiance+=(1.-gl)*((e0*f0+e1*(.035+.6*fs)*(1.-un*.85))*(1.-.6*uGrime)+sp*(f0*.8+.2)+rim*(.3+base)); diffuseColor.rgb*=mix(1.,.5,mt);
        totalEmissiveRadiance+=gl*mix(base,vec3(1.),.25)*(1.5+uHeat*2.6)*uPow; }`); }, { bend: false });
    return mm; }
const JT = v3(), DOWN = v3(0, -1, 0);
export function burnJet(j, i, time, want, boost, vel, cam, big0) { const sp = vel.length(), K0 = big0 ? 5 : 1, lvl = clamp(want * (.93 + .07 * Math.sin(time * 90 + i * 9)), 0, 1.25); j.i = lvl; j.u.uI.value = lvl; j.u.uB.value = boost; const on = lvl > .02; j.m.visible = j.c.visible = j.sp.visible = on; const big = j.kind === 'boot' ? 1 : j.kind === 'back' ? .85 : .7, B = boost, len = (.16 + .72 * lvl + 1.25 * lvl * B) * (j.kind === 'boot' ? 1 : j.kind === 'back' ? .30 : .42) * K0, r = j.r * (1.25 + .5 * lvl + 1.1 * B); j.m.scale.set(r * 1.25, len, r * 1.25); j.c.scale.set(r * .95, len * .72, r * .95);
      if (cam) { const g = JT.set(0, 0, 1).applyQuaternion(cam.q).dot(j.d); j.u.uV.value = 1 - .5 * ss(.35, .95, g) * (.3 + .7 * B); } const V = j.u.uV.value, sc = (.10 + .36 * lvl) * big * (1 + B * .9) * (big0 ? 6 : 1); j.sp.scale.setScalar(sc); const cr = lerp(.40, 1.6, B) * lvl * V * lerp(.5, .17, B), cg = lerp(.95, .72, B) * lvl * V * lerp(.5, .17, B), cb = lerp(1.7, .26, B) * lvl * V * lerp(.5, .17, B); j.sp.material.color.setRGB(cr, cg, cb); j.st.visible = false; 
      j.q.copy(j.p); j.p.setFromMatrixPosition(j.hold.matrixWorld); const e = j.hold.matrixWorld.elements; j.d.set(-e[4], -e[5], -e[6]).normalize(); j.u.uBend.value.copy(vel).multiplyScalar(-Math.min(.0035, .3 / (sp + 1)) * len).addScaledVector(j.d, j.d.dot(vel) * Math.min(.0035, .3 / (sp + 1)) * len); if (j.fresh) { j.q.copy(j.p); j.fresh = false; } 
}
let HM = null, HC = null;
// cloth and skin: plain toon colour with a little sky on the edges
export function humanMat(near) { if (near ? HC : HM) return near ? HC : HM;
  const m = toon({ vertexColors: true }, s => { if (near) s.vertexShader = s.vertexShader.replace('gl_Position=projectionMatrix*mvPosition;', 'gl_Position=projectionMatrix*mvPosition; gl_Position.z=-.99*gl_Position.w-.0002;');
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '{ vec3 V=normalize(vViewPosition); float nv=clamp(dot(normal,V),0.,1.); vec3 wn=inverseTransformDirection(normal,viewMatrix); totalEmissiveRadiance+=(uZen*.35+uFogC*.5)*pow(1.-nv,3.)*.20*smoothstep(-.4,.6,wn.y)*(.35+diffuseColor.rgb); }'); }, { bend: false });
  return near ? HC = m : HM = m; }
const _a = v3(), _b = v3(), _c = v3(), _d = v3(), X1 = v3(1, 0, 0), PIV = v3(0, .105, -.02), LAST = ORDER.length - 1;
export class Suit {
  constructor(scene) {
    this.root = new T.Group(); this.root.rotation.order = 'YXZ'; scene.add(this.root); this.b = {}; const K = skins(), H = human(K), A = armour(K);
    this.uPow = { value: 1 }; const mat = this.mat = mkSuit(false, this.uPow), hm = humanMat();
    const ol = this.ol = new T.ShaderMaterial({ side: T.BackSide, uniforms: { ...U }, vertexShader: `void main(){ vec4 v=modelViewMatrix*vec4(position,1.); vec3 n=normalize(normalMatrix*normal); v.xyz+=n*clamp(-v.z*.0008,.0012,.05); gl_Position=projectionMatrix*v; }`, fragmentShader: 'void main(){ gl_FragColor=vec4(.012,.012,.03,1.); }' });
    const mesh = (geo, m, sh = true) => { const q = new T.Mesh(geo, m); q.castShadow = sh; q.receiveShadow = false; q.frustumCulled = false; q.layers.enable(2); return q; };
    this.L = {}; this.geoA = {}; this.geoH = {}; this.twins = [];
    for (const n of NAMES) { const [par, x, y, z] = BONES[n], g = new T.Group(); g.position.set(x, y, z); g.rotation.order = 'ZXY'; (par ? this.b[par] : this.root).add(g); this.b[n] = g;
      const ps = A.pieces.filter(p => p.bone === n), gA = this.geoA[n] = merge([...A.under[n], ...ps.flatMap(p => p.geo)]), L = this.L[n] = { ps: [] }; L.m = mesh(gA, mat); L.mo = mesh(gA, ol, false); g.add(L.m, L.mo);
      if (A.under[n].length) { L.u = mesh(merge(A.under[n]), mat); g.add(L.u); } if (H[n]) { const gh = this.geoH[n] = merge(H[n]); L.h = mesh(gh, hm); L.ho = mesh(gh, ol, false); g.add(L.h, L.ho); } }
    const glow = this.glow = new T.SpriteMaterial({ map: (FK || flameKit()).gt, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    this.pieces = A.pieces.map(p => { const geo = merge(p.geo); geo.computeBoundingSphere(); const m = mesh(geo, mat), sp = new T.Sprite(glow); sp.layers.enable(2); sp.position.copy(geo.boundingSphere.center); m.add(sp); m.visible = false; this.b[p.bone].add(m); const q = { id: p.id, bone: p.bone, ord: p.ord, m, sp, r: geo.boundingSphere.radius, c: geo.boundingSphere.center.clone(), ap: v3(...p.ap).normalize(), st: 0, t0: 0, S: v3(), K: v3(), W: v3(), ax: v3(1, 0, 0), sw: 0, fd: 1, w: v3() }; this.L[p.bone].ps.push(q); return q; });
    this.face = this.pieces.find(p => p.id === 'face'); this.lid = mesh(merge(H.lid), hm, false); this.b.head.add(this.lid); this.lid.visible = false; this.bl = 2;
    const add = (bone, ...a) => flame(this.b[bone], ...a);
    this.jets = [add('ftL', 0, -.094, -.004, 0, .038, 'boot'), add('ftR', 0, -.094, -.004, 0, .038, 'boot'), add('haL', 0, -.046, -.022, Math.PI / 2, .022, 'palm'), add('haR', 0, -.046, -.022, Math.PI / 2, .022, 'palm'), add('chest', .078, -.024, -.137, .12, .032, 'back'), add('chest', -.078, -.024, -.137, .12, .032, 'back')];
    this.rest = {}; { const at = n => { const [pa, x, y, z] = BONES[n], o = v3(x, y, z); return pa ? o.add(at(pa)) : o; }; for (const [k, n] of Object.entries({ P: 'hips', C: 'head', SL: 'shL', SR: 'shR', EL: 'elL', ER: 'elR', WL: 'haL', WR: 'haR', HL: 'hpL', HR: 'hpR', KL: 'knL', KR: 'knR', FL: 'ftL', FR: 'ftR' })) this.rest[k] = at(n); this.rest.H = this.rest.C.clone().add(v3(0, .16, .01)); }
    this.x = Float32Array.from(POSE.idle); this.v = new Float32Array(this.x.length); this.t = new Float32Array(this.x.length); this.phase = 0; this.la = v3(); this.tmp = v3(); this.t2 = v3(); this.t3 = v3(); this.qi = new T.Quaternion(); this.id = 0; this.ik = 0; this.foot = [{}, {}]; this.step = 0; this.px = 0; this.hero = 0; this.pun = 0; this.lookY = 0; this.lookX = 0; this.gust = v3();
    this.mode = 'human'; this.arm = 0; this.hv = 0; this.br = 0; this.sT = 0; this.flash = 0; this.from = v3(); this.on = null; this.show();
  }
  get suited() { return this.mode === 'suit'; } get busy() { return this.mode === 'on' || this.mode === 'off'; }
  paint(i) { this.id = (i + SUITS.length) % SUITS.length; SUITS[this.id].c.forEach((c, k) => uPal.value[k].set(c)); this.glow.color.set(SUITS[this.id].c[4]); return SUITS[this.id].n; }
  get grime() { return uGrime.value; } set grime(v) { uGrime.value = clamp(v); }
  // which layer of each limb is on show: the man, the dark under-layer, loose plates, or the finished armour
  show() { const seq = this.busy, full = this.mode === 'suit';
    for (const n of NAMES) { const L = this.L[n]; let dock = 0; for (const p of L.ps) if (p.st === 2) dock++; const cov = n === 'head' ? this.face.st === 2 : dock > 0; L.m.visible = L.mo.visible = full; if (L.u) L.u.visible = seq && cov; if (L.h) L.h.visible = L.ho.visible = !full && !cov; }
    for (const p of this.pieces) p.m.visible = seq && p.st > 0; for (const g of this.twins) { g.userData.pair[0].visible = full; g.userData.pair[1].visible = !full; } }
  // set at once, with no show: for starting in the suit and for tests
  wear(on) { this.mode = on ? 'suit' : 'human'; this.arm = on ? 1 : 0; this.uPow.value = 1; for (const p of this.pieces) { p.st = on ? 2 : 0; p.m.position.set(0, 0, 0); p.m.quaternion.identity(); p.sp.visible = false; } this.show(); }
  // the pieces leave `from` one after another and close around him from the boots up
  // every plate picks its own moment, its own way in and its own speed, so no two suit-ups look alike. Only the face plate waits for the helmet.
  scatter(P, far) { const az = Math.random() * 6.283, el = -.1 + Math.random() * 1.35, r = far * (.55 + Math.random() * .7); P.S.set(Math.cos(az) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(az) * Math.cos(el) * r); P.K.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(4 + Math.random() * 9); P.ax.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(); P.sw = 4 + Math.random() * 8; }
  // Either can be asked for at any moment, even half way through the other: plates already in the air turn round where they are.
  call(from, fast) { const back = this.mode === 'off'; if (this.mode !== 'human' && !back) return false; const t = this.sT; this.mode = 'on'; this.sT = 0; this.flash = 0; this.pw = 0; this.from.copy(from); const k = fast ? .86 : 1; let helm = 0, end = 0; if (!back) this.uPow.value = 0;
    for (const p of this.pieces) { if (back && p.st === 2) { if (p.id === 'helm') helm = 0; continue; } if (back && p.st === 1) { const tau = clamp((t - p.t0) / p.fd, 0, 1); p.t0 = -(1 - tau) * p.fd; } else { p.st = 0; p.fd = (.46 + Math.random() * .34) * k; p.t0 = Math.random() * ((back ? 1.1 : 1.58) * k - p.fd); this.scatter(p, 46); } if (p.id === 'helm') helm = p.t0 + p.fd; end = Math.max(end, p.t0 + p.fd); }
    const f = this.face; if (f.st !== 2) { f.t0 = Math.max(f.t0, helm + .1 - f.fd); end = Math.max(end, f.t0 + f.fd); } this.tEnd = Math.max(back ? 0 : 1.6 * k, end) + .04; this.show(); return true; }
  drop(to) { const back = this.mode === 'on'; if (this.mode !== 'suit' && !back) return false; const t = this.sT; this.mode = 'off'; this.sT = 0; this.from.copy(to); let end = 0;
    for (const p of this.pieces) { if (back && p.st === 0) { p.t0 = -1; continue; } if (back && p.st === 1) { const tau = clamp((t - p.t0) / p.fd, 0, 1); p.t0 = -(1 - tau) * p.fd; } else { p.st = 2; p.m.position.set(0, 0, 0); p.m.quaternion.identity(); p.fd = .55 + Math.random() * .3; p.t0 = p === this.face ? 0 : .1 + Math.random() * .5; this.scatter(p, 60); } end = Math.max(end, p.t0 + p.fd); } this.tEnd = end + .04; this.show(); return true; }
  // one loose plate: tau 0 is far away, 1 is seated. It swings in on an arc, lines up a hand's width off the limb, then is pulled home.
  fly(P, tau) {
    const bone = this.b[P.bone], T1 = .76, d0 = .34 + P.r * .9, m = P.m;
    if (tau >= T1) { const f = (tau - T1) / (1 - T1), d = d0 * (1 - f * f); m.position.copy(P.ap).multiplyScalar(d); m.quaternion.identity(); if (P === this.face) { m.quaternion.setFromAxisAngle(X1, -1.2 * (1 - f) ** 1.4); m.position.multiplyScalar(.3).add(PIV).sub(_a.copy(PIV).applyQuaternion(m.quaternion)); } P.sp.scale.setScalar(.2 * (1 - f)); P.e = 1; return; }
    const e = 1 - (1 - tau / T1) ** 2.4, u = 1 - e; _a.copy(P.ap).multiplyScalar(d0); bone.localToWorld(_a); _b.copy(P.ap).multiplyScalar(d0 + 1); bone.localToWorld(_b).sub(_a).normalize();
    _c.copy(_a).addScaledVector(_b, 4.5).addScaledVector(this.upv, 1.6).add(P.K); _d.copy(P.W).multiplyScalar(u * u).addScaledVector(_c, 2 * u * e).addScaledVector(_a, e * e); P.w.copy(_d); bone.worldToLocal(_d); m.position.copy(_d); m.quaternion.setFromAxisAngle(P.ax, u * P.sw); P.sp.scale.setScalar(.22 + .5 * u); P.e = e;
  }
  seq(dt, p) {
    if (!this.busy) return; const on = this.mode === 'on', t = this.sT += dt, ev = this.on || (() => { }); this.upv = p.up; let dirty = false, docked = 0;
    for (const P of this.pieces) { const tau = (t - P.t0) / P.fd;
      if (on) { if (P.st === 2) { docked++; continue; } if (tau < 0) continue; if (P.st === 0) { P.st = 1; dirty = true; this.b[P.bone].getWorldPosition(P.W).add(P.S); P.sp.visible = true; ev('launch', P); }
        if (tau >= 1) { P.st = 2; docked++; dirty = true; P.m.position.set(0, 0, 0); P.m.quaternion.identity(); P.sp.visible = false; this.flash = 1; const i = I[P.bone]; this.v[i] -= P.ap.z * 2.2; this.v[i + 2] -= P.ap.x * 1.6; this.v[this.v.length - 1] += .22 + P.r; this.b[P.bone].localToWorld(_a.copy(P.c)); ev('dock', P, _a); continue; }
        this.fly(P, tau); if (P.e < 1) ev('fly', P, P.w); }
      else { if (tau < 0) { docked++; continue; } if (P.st === 0) continue; if (P.st === 2) { P.st = 1; dirty = true; this.b[P.bone].getWorldPosition(P.W).add(P.S); P.sp.visible = true; this.b[P.bone].localToWorld(_a.copy(P.c)); ev('undock', P, _a); }
        if (tau >= 1) { P.st = 0; dirty = true; continue; } this.fly(P, 1 - tau); if (P.e < 1) ev('fly', P, P.w); } }
    this.arm = docked / this.pieces.length; this.flash = Math.max(0, this.flash - dt * 5);
    if (on) { const e = t - this.tEnd; if (e > 0) { if (!this.pw) { this.pw = 1; ev('power'); } this.uPow.value = e < .07 ? 1.6 : e < .11 ? .1 : e < .16 ? 1.3 : e < .19 ? .2 : 1 + 1.6 * Math.max(0, 1 - (e - .19) * 6); if (e > .3) { this.wear(true); ev('done'); } } else this.uPow.value = .16 * this.arm + this.flash * .9; }
    else { this.uPow.value = Math.max(0, 1 - t * 5) + this.flash * 0; if (t > this.tEnd) { this.wear(false); ev('gone'); } }
    if (dirty && this.busy) this.show();
  }
  // copies of a limb for the cockpit and the driver's seat, which follow what he is wearing
  twin(n) { return this.pair(this.geoA[n], this.geoH[n]); }
  pair(gA, gH) { const g = new T.Group(), a = new T.Mesh(gA, suitMat(true)), h = new T.Mesh(gH, humanMat(true)); a.frustumCulled = h.frustumCulled = false; g.add(a, h); g.userData.pair = [a, h]; this.twins.push(g); a.visible = this.suited; h.visible = !this.suited; return g; }
  near(g, on) { g.userData.pair[0].material = suitMat(on); g.userData.pair[1].material = humanMat(on); }
  // bends hip and knee so the sole lands on a point given in the body's own frame
  reach(k, sx, tgt, pitch, w) {
    const X = this.x, h = this.b.hips, b = BONES['hp' + k], hx = X[0], cx = Math.cos(hx), sn = Math.sin(hx), jy = h.position.y + b[2] * cx, jz = b[2] * sn, y = tgt.y - jy, z = tgt.z - jz, x = tgt.x - b[1] - h.position.x, dd = clamp(Math.hypot(y, z), .36, L1 + L2 - .004), kn = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - dd * dd) / (2 * L1 * L2), -1, 1)), be = Math.acos(clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1)), hp = -Math.atan2(z, -y) - be - hx, i = I['hp' + k], j = I['kn' + k], f = I['ft' + k], R = clamp(Math.atan2(x, -y), -.5, .5);
    X[i] = lerp(X[i], hp, w); X[i + 2] = lerp(X[i + 2], R, w); X[j] = lerp(X[j], kn, w); X[f] = lerp(X[f], clamp(pitch - hp - kn - hx, -.8, 1.1), w); if (w > .5) this.v[i] = this.v[j] = this.v[f] = 0;
  }
  animate(dt, p, cam) {
    const t = this.t, mixTo = (q, w) => { if (w > .001) for (let i = 0; i < t.length; i++) t[i] += (q[i] - t[i]) * w; }, time = U.uTime.value; let k = 170, c = 17; t.set(POSE.idle); this.qi.copy(p.q).invert();
    // hv: how much of the armour's weight he is carrying. br: braced while it closes around him.
    const hv = this.hv = damp(this.hv, this.mode === 'suit' ? 1 : this.arm * .8, 6, dt), br = this.br = damp(this.br, this.mode === 'on' ? 1 : this.mode === 'off' ? .55 : 0, 6, dt), cr = p.crouch || 0;
    const wob = (s, f, a) => noise(time * f + s, s * 3.1) * a, legsIK = p.grounded && !p.ship && p.charge < .02 && p.hero < .05 ? 1 : 0; this.ik = legsIK ? Math.min(1, this.ik + dt * 9) : 0; let bob = 0, sway = 0;
    if (p.ship) { mixTo(POSE.seat, 1); const st = p.steerS; t[I.head + 1] -= st.x * .5; t[I.head] -= st.y * .25; t[I.chest + 2] += st.x * .12; t[I.shL] += st.y * .12 + st.x * .1; t[I.shR] += st.y * .12 - st.x * .1; this.ik = 0; for (const [b, q] of [['head', 3], ['chest', 9]]) t[I[b] + 2] += wob(q, 1.2, .04 + .04 * p.boostK); }
    else if (p.grounded) {
      // --- gait: feet stay where they land while the body passes over them ---
      const s = p.gs, run = ss(2.3, 5.0, s), mv = ss(.12, .8, s), sl = p.slide, sprint = p.sprint * ss(4.5, 7, s), f = (s < 1.6 ? .55 + .25 * s : Math.min(2.25, .95 + (s - 1.6) * .168)) * (1 - .07 * hv) * (1 + .3 * cr), duty = Math.max(.16, Math.min(lerp(lerp(.63, .38, run), .30, sprint), 1.08 * f / Math.max(s, .1))); this.phase += dt * f * (mv > .02 ? 1 : 0) * (sl > .3 ? 0 : 1); const ph = this.phase, reach = Math.min(1.08, s * duty / f) / 2 * mv, lift = (lerp(.07, .26, run) + .05 * hv * (1 - run)) * mv * (1 - .45 * cr); this.duty = duty;
      mixTo(POSE.brace, br * .45 * (1 - mv));
      const foot = (o, q) => { const u0 = ((ph + o) % 1 + 1) % 1; let z, y = 0, pit; if (u0 < duty) { const u = u0 / duty; z = reach * (1 - 2 * u); pit = lerp(-.28 * mv, 0, ss(0, .22, u)) + .62 * mv * ss(.62, 1, u) ** 1.5; y = .07 * mv * ss(.7, 1, u); q.on = 1; } else { const u = (u0 - duty) / (1 - duty), e = u * u * (3 - 2 * u); z = lerp(-reach, reach, e) - .10 * run * Math.sin(u * Math.PI); y = .07 * mv * (1 - u) + lift * Math.sin(Math.PI * u ** .72); pit = lerp(.62 + .5 * run, -.28, ss(.05, .8, u)) * mv; q.on = 0; } q.z = z + .04 - .05 * run; q.y = y; q.pit = pit; q.u = u0; return q; };
      const A = foot(0, this.foot[0]), E = foot(.5, this.foot[1]), hit = 1 + 1.1 * hv; for (const [q, sd] of [[A, 1], [E, -1]]) if (q.on && !q.was && mv > .3) { this.step++; this.stepK = run; this.v[I.chest] += (.7 + 1.3 * run) * hit; this.v[I.chest + 2] += sd * (.3 + .45 * run) * hit; this.v[I.head] += (.2 + .7 * run) * hit; this.v[t.length - 1] += (.2 + .5 * run) * hit; this.v[I['sh' + (sd > 0 ? 'L' : 'R')] + 2] += sd * .5 * hv; } A.was = A.on; E.was = E.on;
      const c2 = Math.cos((ph * 2 - duty) * 2 * Math.PI); bob = mv * (lerp(-.014, .032, run) * c2 + lerp(.018, .058, run) + .02 * sprint) * (1 + .3 * hv); sway = Math.sin((ph - duty / 2 + .25) * 2 * Math.PI) * lerp(.026, .012, run) * mv * (1 + .6 * hv);
      const sw = Math.sin((ph + .04) * 2 * Math.PI), am = lerp(.30, .82, run) * (1 + .3 * sprint) * mv * (1 - sl) * (1 - .5 * cr) * (1 - .2 * hv); t[I.shL] += sw * am + .08 * run * mv; t[I.shR] += -sw * am + .08 * run * mv; t[I.elL] -= (lerp(.10, 1.28, run) + Math.max(0, -sw) * (.2 + .25 * run)) * mv; t[I.elR] -= (lerp(.10, 1.28, run) + Math.max(0, sw) * (.2 + .25 * run)) * mv; t[I.shL + 2] += (.05 * run + .10 * hv) * mv; t[I.shR + 2] -= (.05 * run + .10 * hv) * mv;
      t[I.chest + 1] -= sw * lerp(.09, .22, run) * mv * (1 + .4 * hv); t[I.hips + 1] += sw * lerp(.08, .14, run) * mv; t[I.hips + 2] += -Math.cos((ph - duty / 2) * 2 * Math.PI) * (.045 + .03 * hv) * mv; t[I.chest + 2] += Math.cos((ph - duty / 2) * 2 * Math.PI) * (.04 + .035 * hv) * mv; t[I.chest] += (lerp(.055, .15, run) + .13 * sprint) * mv + clamp(p.gacc * .008, -.3, .24); t[I.head] -= (.09 * run + .08 * sprint + clamp(p.gacc * .004, -.1, .2)) * mv; t[I.head + 1] += sw * .09 * mv;
      // standing: breathe, shift weight from leg to leg, look about
      const st = 1 - mv, slow = 1 - .35 * hv; sway += st * (.020 * Math.sin(time * .43 * slow) + .008 * noise(time * .7, 3)); bob += st * (.012 + .004 * Math.sin(time * 1.5)); t[I.chest] += st * Math.sin(time * 1.5) * (.02 + .012 * (1 - hv)); t[I.hips + 2] += st * .035 * Math.sin(time * .43 * slow); t[I.chest + 2] -= st * .04 * Math.sin(time * .43 * slow); t[I.head + 1] += st * (1 - br) * wob(71, .13, .5) * ss(.25, .6, Math.abs(noise(time * .05, 9))); t[I.head] += st * wob(73, .17, .10);
      for (const [q, m] of [['L', 1], ['R', -1]]) { t[I['sh' + q] + 2] += m * st * (.02 * Math.sin(time * 1.5) + wob(m + 4, .3, .06)); t[I['el' + q]] += st * wob(m + 9, .35, .14); t[I['ha' + q] + 2] += m * st * wob(m + 15, .4, .12); } if (st > .5) { A.z = .055 + .14 * cr; E.z = -.045 - .12 * cr; A.y = E.y = 0; A.pit = E.pit = 0; }
      // ducked down: hips low, back rounded, hands ready
      if (cr > .01) { bob += .33 * cr; t[I.chest] += .50 * cr; t[I.head] -= .36 * cr; for (const q of ['L', 'R']) { t[I['sh' + q]] += .32 * cr; t[I['el' + q]] -= .85 * cr * (1 - .5 * mv); } }
      if (sl > .01) { mixTo(POSE.crouch, sl * .34); bob += .12 * sl; A.z = lerp(A.z, .34, sl); A.y = lerp(A.y, .0, sl); A.pit = lerp(A.pit, -.25, sl); E.z = lerp(E.z, -.12, sl); E.y = lerp(E.y, 0, sl); E.pit = lerp(E.pit, .2, sl); }
      k = lerp(150, 260, run) * (1 - .25 * hv); c = lerp(17, 22, run) * (1 - .12 * hv);
    } else if (!p.flying && p.wet) { // in the water: tread to stay up, lean into a breast stroke to travel
      const m = ss(.6, 3.2, p.vel.length()), ph = time * lerp(2.3, 3.4, m), sn = Math.sin(ph), cs = Math.cos(ph), kick = Math.max(0, cs); mixTo(POSE.tread, 1); t[I.hips] += .95 * m; t[I.head] -= .62 * m;
      for (const [q, sg] of [['L', 1], ['R', -1]]) { t[I['sh' + q]] += lerp(.16 * cs, -1.25 + .95 * sn, m); t[I['sh' + q] + 2] += sg * lerp(.22 * sn, -.35 + .55 * cs, m); t[I['el' + q]] += lerp(.12 * sn, -.25 - .5 * Math.max(0, sn), m); t[I['hp' + q]] += lerp(sg * .34 * Math.sin(time * 3.1), .1 - .55 * kick, m); t[I['hp' + q] + 2] += sg * .28 * kick * m; t[I['kn' + q]] += lerp(.25 + sg * .25 * Math.sin(time * 3.1 + 1), .75 * kick, m); } k = 60; c = 9; }
    else if (!p.flying) { const w = ss(.25, .9, p.airT); mixTo(POSE.hop, (1 - w) * (1 - hv)); mixTo(POSE.jump, (1 - w) * hv); mixTo(POSE.fall, w); mixTo(POSE.brace, br * .7); const a = w * (.25 + .5 * p.panic) * (1 - .6 * br); for (const [b, s] of [['shL', 1], ['shR', 5], ['hpL', 9], ['hpR', 13], ['elL', 17], ['elR', 21]]) { t[I[b]] += wob(s, 1.6, a * 1.5); t[I[b] + 2] += wob(s + 40, 1.3, a); } t[I.knL] += wob(30, 1.5, a); t[I.knR] += wob(33, 1.5, a); k = 80; c = 10; }
    else {
      const h = clamp(1 - p.stream - p.flare * .5), sp = p.vel.length(), q = Math.sin(time * .21) * .5 + .5; mixTo(POSE.hover, 1);
      // idle hover never holds still: legs trade places, arms and palms trim every drift, small catches when a gust hits
      if (h > .02) { const a = this.t2.copy(p.adj || this.gust.set(0, 0, 0)).applyQuaternion(this.qi), lx = clamp(a.x * .09, -.7, .7), lz = clamp(a.z * .09, -.7, .7), H = h; t[I.hpL] += H * (.26 * q + wob(9, .55, .26) - lz * .35); t[I.hpR] += H * (-.22 * q + wob(13, .5, .26) - lz * .35); t[I.knL] += H * (-.30 * q + wob(17, .6, .32) + Math.abs(lz) * .2); t[I.knR] += H * (.34 * q + wob(19, .55, .32) + Math.abs(lz) * .2); t[I.hpL + 2] += H * (wob(23, .5, .12) - lx * .25); t[I.hpR + 2] += H * (wob(25, .5, .12) - lx * .25); t[I.ftL] += H * wob(27, .9, .35); t[I.ftR] += H * wob(29, .9, .35);
        t[I.shL] += H * (wob(1, .6, .30) + lz * .55); t[I.shR] += H * (wob(5, .6, .30) + lz * .55); t[I.shL + 2] += H * (wob(31, .7, .26) - lx * .75 + Math.max(0, -lx) * .2); t[I.shR + 2] += H * (wob(33, .7, .26) - lx * .75 - Math.max(0, lx) * .2); t[I.elL] += H * (wob(35, .7, .3) - Math.abs(lx) * .25); t[I.elR] += H * (wob(37, .7, .3) - Math.abs(lx) * .25); t[I.haL] += H * (wob(39, 1.6, .34) + lz * .6); t[I.haR] += H * (wob(41, 1.6, .34) + lz * .6); t[I.haL + 2] += H * (wob(43, 1.4, .3) + lx * .5); t[I.haR + 2] += H * (wob(45, 1.4, .3) + lx * .5); t[I.chest + 1] += H * wob(47, .4, .16); t[I.chest] += H * (wob(49, .5, .1) - lz * .15); t[I.chest + 2] += H * (wob(51, .5, .09) + lx * .14); t[I.hips + 1] -= H * wob(47, .4, .1); t[I.flL] += H * wob(53, 1.8, .3); t[I.flR] += H * wob(55, 1.8, .3); }
      mixTo(POSE.climb, clamp(p.climb)); mixTo(POSE.cruise, p.stream); this.pun = damp(this.pun, p.boostK > .6 && p.punch ? 1 : 0, 5, dt); mixTo(POSE.boost, p.stream * p.boostK); mixTo(POSE.punch, p.stream * this.pun); mixTo(POSE.brake, clamp(p.flare));
      // airstream buffet and small trims at speed
      const bf = p.stream * ss(30, 260, sp) * Math.sqrt(p.air ?? 1); for (const [b, s, a] of [['shL', 61, .05], ['shR', 63, .05], ['hpL', 65, .035], ['hpR', 67, .035], ['knL', 69, .05], ['knR', 71, .05], ['haL', 73, .14], ['haR', 75, .14], ['flL', 77, .2], ['flR', 79, .2]]) t[I[b]] += wob(s, 5.5, a * bf) + wob(s + 9, .8, a * 1.6 * p.stream); t[I.chest + 2] += wob(81, .7, .05) * p.stream; t[I.hips + 2] += wob(83, .6, .05) * p.stream;
      const st = p.steerS; t[I.chest + 1] -= st.x * .26; t[I.chest + 2] += st.x * .24 * p.stream; t[I.hips + 2] += st.x * .12 * p.stream; t[I.chest] -= st.y * .2; t[I.hips] -= st.y * .08; t[I.shL + 2] += Math.max(0, st.x) * .6 * p.stream; t[I.shR + 2] += Math.min(0, st.x) * .6 * p.stream; t[I.shL] += st.y * .22; t[I.shR] += st.y * .22; t[I.hpL] += st.y * .26 - Math.max(0, st.x) * .18; t[I.hpR] += st.y * .26 + Math.min(0, st.x) * .18; t[I.knR] += Math.max(0, st.x) * .3; t[I.knL] -= Math.min(0, st.x) * .3; t[I.flL] += Math.max(0, -st.x) * .8 + Math.max(0, st.y) * .5; t[I.flR] += Math.max(0, st.x) * .8 + Math.max(0, st.y) * .5; t[I.head + 1] -= st.x * .35;
      if (p.spin > .2) { const w = clamp(p.spin / 6); for (const [b, s] of [['shL', 1], ['shR', -1]]) { t[I[b] + 2] = lerp(t[I[b] + 2], .06 * s, w); } t[I.hpL + 2] = lerp(t[I.hpL + 2], -.02, w); t[I.hpR + 2] = lerp(t[I.hpR + 2], .02, w); }
      k = 105; c = 11.5;
    }
    // eyes go where the player looks
    if (cam) { const d = this.t3.set(0, 0, -1).applyQuaternion(cam.q).applyQuaternion(this.qi); if (p.flying && p.stream > .5) { this.lookY = damp(this.lookY, clamp(Math.atan2(d.x, d.y) * .5, -.6, .6), 5, dt); this.lookX = damp(this.lookX, 0, 5, dt); } else { const y = Math.atan2(d.x, d.z), ok = Math.abs(y) < 2.0 ? 1 : 0; this.lookY = damp(this.lookY, clamp(y, -1.05, 1.05) * ok, 5, dt); this.lookX = damp(this.lookX, clamp(-Math.asin(clamp(d.y, -1, 1)) * .7, -.5, .45) * ok, 5, dt); } t[I.head + 1] += this.lookY * .75; t[I.chest + 1] += this.lookY * .16 * (1 - p.stream); t[I.head] += this.lookX; }
    if (p.ship) { k = 120; c = 15; } else if (p.charge > .01) mixTo(POSE.crouch, ss(0, .3, p.charge)); if (p.squash > .01 && !legsIK && !p.ship) mixTo(POSE.crouch, p.squash); if (p.squash > .01 && legsIK) { bob += Math.min(.34, p.squash * .9); t[I.chest] += p.squash * .8; } if (p.hero > .01 && !p.ship) { mixTo(POSE.land, ss(0, .35, p.hero)); k = 420; c = 34; } if (p.stagger > .01) mixTo(POSE.hit, clamp(p.stagger * 1.5) * .8);
    // limbs trail behind acceleration and spin
    this.tmp.copy(p.acc).applyQuaternion(this.qi).multiplyScalar(.0125); this.tmp.clampLength(0, .95); this.la.lerp(this.tmp, 1 - Math.exp(-dt * 8)); const a = this.la, w = this.tmp.copy(p.w).applyQuaternion(this.qi), ak = p.ship ? .05 : p.grounded ? .12 : 1; const am = p.ship ? 0 : p.aimK || 0; if (am > .01) { t[I.elL] = lerp(t[I.elL], -.06, am); t[I.elR] = lerp(t[I.elR], -.06, am); const h = p.arm === 0 ? -1.5 : 0; for (const q of ['haL', 'haR']) { t[I[q]] = lerp(t[I[q]], h, am); t[I[q] + 2] *= 1 - am; } }
    for (const b of ['hpL', 'hpR']) { t[I[b]] += (a.z * .95 + w.x * .11) * ak; t[I[b] + 2] += (-a.x * .95 - w.z * .09) * ak; } for (const b of ['knL', 'knR']) t[I[b]] += Math.max(0, a.y * .5 + w.x * .06) * ak; for (const b of ['shL', 'shR']) { t[I[b]] += (a.z * .6 + w.x * .07) * ak * (1 - .7 * p.flare); t[I[b] + 2] += (-a.x * .5 - w.z * .07) * ak; } t[I.chest] -= (w.x * .05 - a.y * .10) * ak; t[I.chest + 2] -= w.z * .05 * ak; t[I.head + 1] += clamp(w.y * .08, -.5, .5) * ak; t[I.head] += a.y * .14 * ak;
    const X = this.x, n = Math.min(4, Math.ceil(dt / .009)), h = dt / n; if (p.rag) { p.rag.write(this, p.q, X, I); this.v.fill(0); this.ik = 0; this.la.set(0, 0, 0); } else for (let s = 0; s < n; s++) for (let i = 0; i < t.length; i++) { this.v[i] += (k * (t[i] - X[i]) - c * this.v[i]) * h; X[i] += this.v[i] * h; }
    this.b.hips.position.y = .02 + .017 * (1 - hv) * this.ik - X[X.length - 1] - bob * this.ik; this.px = damp(this.px, sway, 12, dt); this.b.hips.position.x = this.px * this.ik;
    if (this.ik > .01) { // plant both feet on whatever is under them
      const up = this.t2.copy(p.up).applyQuaternion(this.qi), fw = this.t3.set(0, 0, 1).applyQuaternion(p.nav).applyQuaternion(this.qi); fw.addScaledVector(up, -fw.dot(up)).normalize(); const sd = { x: up.y * fw.z - up.z * fw.y, y: up.z * fw.x - up.x * fw.z, z: up.x * fw.y - up.y * fw.x }, W = p.world, onLand = !p.wet && Math.abs(p.pos.y - .95 - W.height(p.pos.x, p.pos.z)) < .3, lean = Math.atan2(fw.y, fw.z);
      LEGS.forEach(([q, sg], i) => { const F0 = this.foot[i], wd = sg * (lerp(.092, .05, ss(1, 6, p.gs)) + .028 * hv + .07 * br + .045 * cr); let gy = 0; if (onLand) { this.tmp.set(fw.x * F0.z + sd.x * wd, fw.y * F0.z + sd.y * wd, fw.z * F0.z + sd.z * wd).applyQuaternion(p.q); gy = clamp(W.height(p.pos.x + this.tmp.x, p.pos.z + this.tmp.z) - (p.pos.y - .95), -.35, .35); } F0.g = damp(F0.g || 0, gy, 18, dt); const y = -.95 + SOLE + F0.y + F0.g; this.tmp.set(fw.x * F0.z + sd.x * wd + up.x * y, fw.y * F0.z + sd.y * wd + up.y * y, fw.z * F0.z + sd.z * wd + up.z * y); this.reach(q, sg, this.tmp, F0.pit - lean, this.ik); });
    }
    NAMES.forEach((b, i) => this.b[b].rotation.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2])); for (const b of ['knL', 'knR']) this.b[b].rotation.x = Math.max(0, this.b[b].rotation.x);
    this.jets[0].hold.rotation.x = -this.b.ftL.rotation.x * .92; this.jets[1].hold.rotation.x = -this.b.ftR.rotation.x * .92; this.root.position.copy(p.pos).addScaledVector(p.up, (p.rise || 0) - .46 * (p.wade || 0)); this.root.quaternion.copy(p.q).multiply(this.qi.setFromAxisAngle(this.tmp.set(0, 1, 0), p.roll));
    if (p.ship) { const g = p.ship.g; this.root.quaternion.copy(p.q).multiply(this.qi.setFromAxisAngle(this.tmp.set(0, 0, 1), p.roll)); this.root.position.set(0, .10, .92).applyQuaternion(this.root.quaternion).add(p.pos); void g; }
    else if (am > .01 && !p.rag) { // arms swing onto whatever the reticle is over
      const cq = this.cq ||= new T.Quaternion(); cq.copy(this.root.quaternion).multiply(this.b.hips.quaternion).multiply(this.b.chest.quaternion).invert(); const d = this.t3.copy(p.shot).applyQuaternion(cq); if (d.z < -.35) { d.z = -.35; d.normalize(); } for (const [n, sd] of [['shL', 1], ['shR', -1]]) { const w = p.arm === 2 ? (sd < 0 ? .0 : .85) : 1; this.tmp.copy(d); this.tmp.x += sd * .05; this.tmp.normalize(); cq.setFromUnitVectors(DOWN, this.tmp); this.b[n].quaternion.slerp(cq, am * w); } }
    this.root.updateMatrixWorld(true); this.seq(dt, p);
    // he blinks
    if ((this.bl -= dt) < -.11) this.bl = 1.6 + Math.random() * 4.5; this.lid.visible = this.bl < 0 && this.L.head.h.visible;
    uHeat.value = p.spool * (.25 + p.thr * .45 + p.boostK) + p.charge * 1.4; uGrime.value = Math.max(0, uGrime.value - dt * (p.wet ? .8 : .012));
    const sp = p.vel.length(), ax = this.t2.copy(p.adj || this.t2.set(0, 0, 0));
    this.jets.forEach((j, i) => { // each nozzle hunts on its own while hovering
      const trim = p.flying ? (1 - p.stream) * (noise(time * 3.1 + j.sp0, i * 7) * .34 + (j.kind === 'boot' ? 0 : ax.length() * .02 * (noise(time * 6 + i * 9, 5) + .3))) : 0, aim = j.kind === 'palm' && (p.aimK || 0) > .3 ? .2 : 1; burnJet(j, i, time, p.ship || !this.suited ? 0 : p.jet[j.kind] * (1 + trim) * aim, p.boostK, p.vel, cam, 0); }); void sp;
  }
}
