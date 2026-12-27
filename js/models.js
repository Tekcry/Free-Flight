// Shapes for the traffic and the people on the pavements. Every vehicle is a lofted body with a glazed cabin, arches,
// wheels, lamps and trim; every pedestrian has knees and elbows. A vertex colour's red channel is a role, read by the shader
// in life.js: 0 plain colour, 2 the instance's paint, 3 skin, 4 headlamp, 5 jet, 6 tail lamp, 7 second cloth, 8 hair, 9 lit sign, 10 blue lamp, 11 red lamp.
import * as T from 'three';
import { part, CFG } from './util.js';

const LQ = CFG.lite, WS = LQ ? 8 : 12, RS = LQ ? 6 : 10, W = '#ffffff', GLASS = '#18222f', DARK = '#1d2027', TYRE = '#17191f', RIM = '#aeb4bf', CHROME = '#c9ced6';
// part with a joint: k 1 swings about x at (y a, z b); 2 flaps about z at (x a, y b); 3 sways sideways towards the tail; 4 shin and foot, 5 forearm and hand
export const J = (g, k = 0, a = 0, b = 0, ph = 0, amp = 0) => { const n = g.attributes.position.count, j = new Float32Array(n * 4), c = new Float32Array(n); for (let i = 0; i < n; i++) { j.set([a, b, ph, amp], i * 4); c[i] = k; } g.setAttribute('aJ', new T.BufferAttribute(j, 4)); g.setAttribute('aK', new T.BufferAttribute(c, 1)); return g; };
export const join = ps => { const g = new T.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3], ['aJ', 4], ['aK', 1]]) { let n = 0; for (const p of ps) n += p.attributes[k].array.length; const a = new Float32Array(n); n = 0; for (const p of ps) { a.set(p.attributes[k].array, n); n += p.attributes[k].array.length; } g.setAttribute(k, new T.BufferAttribute(a, s)); } return g; };
export const role = (g, r, k = 1) => { const a = g.attributes.color.array; for (let i = 0; i < a.length; i += 3) { a[i] = r; a[i + 1] = k; a[i + 2] = 0; } return g; };
const box = (x, y, z) => new T.BoxGeometry(x, y, z);
const P = (g, c, ...a) => J(part(g, c, ...a)), B = (g, k, ...a) => J(role(part(g, W, ...a), 2, k)), R = (g, r, k, ...a) => J(role(part(g, W, ...a), r, k));

// a skin stretched over rings of points (each ring the same count, going round), closed at both ends, facing outwards
export const loft = rings => {
  const n = rings[0].length, m = rings.length, pos = [], ix = []; for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; ix.push(a, a + n, b, b, a + n, b + n); }
  for (const [i, f] of [[0, 1], [m - 1, 0]]) { const c = [0, 0, 0]; for (const p of rings[i]) { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; } const k = pos.length / 3; pos.push(...c); for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; if (f) ix.push(k, a, b); else ix.push(k, b, a); } }
  let cx = 0, cy = 0, cz = 0; for (let i = 0; i < pos.length; i += 3) { cx += pos[i]; cy += pos[i + 1]; cz += pos[i + 2]; } const N = pos.length / 3; cx /= N; cy /= N; cz /= N;
  let vol = 0; const v = i => [pos[i * 3] - cx, pos[i * 3 + 1] - cy, pos[i * 3 + 2] - cz]; for (let i = 0; i < ix.length; i += 3) { const a = v(ix[i]), b = v(ix[i + 1]), c = v(ix[i + 2]); vol += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  if (vol < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
};
// a flat four-cornered panel that faces the way `out` points
const quad = (a, b, c, d, out) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0], f = nx * out[0] + ny * out[1] + nz * out[2] < 0, p = f ? [a, d, c, a, c, b] : [a, b, c, a, c, d], g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p.flat(), 3)); g.computeVertexNormals(); return g; };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- road vehicles ----------
// st: body stations from tail to nose [z, half width, top]. cab: z0 z1 base (rear, front), z2 z3 roof (rear, front), roof height, wb wt half widths
function auto(o) {
  const { st, gc = .2, belt, cab, r = .33, ax, win = [[.07, .47], [.53, .93]], paint = 1 } = o, ps = [], n = st.length, L0 = st[0][0], L1 = st[n - 1][0], hw = Math.max(...st.map(s => s[1]));
  ps.push(B(loft(st.map(([z, w, top], i) => { const y0 = gc + (i === 0 || i === n - 1 ? .12 : 0), t = Math.min(.1, w * .12); return [[w * .8, y0, z], [w, y0 + .13, z], [w, top - .12, z], [w - t, top, z], [-(w - t), top, z], [-w, top - .12, z], [-w, y0 + .13, z], [-w * .8, y0, z]]; })), paint));
  if (cab) { const { z0, z1, z2, z3, roof, wb = hw - .1, wt = hw - .24, b0 = belt } = cab, ring = (z, up) => [[wb, b0 - .03, z], [up ? wt : wb, up ? roof : b0, z], [-(up ? wt : wb), up ? roof : b0, z], [-wb, b0 - .03, z]];
    ps.push(B(loft([ring(z0, 0), ring(z2, 1), ring(z3, 1), ring(z1, 0)]), paint));
    const S = (u, v, s, e = .014) => [s * (lerp(wb, wt, v) + e), lerp(b0, roof, v), lerp(lerp(z0, z2, v), lerp(z1, z3, v), u)];
    for (const s of [-1, 1]) for (const [u0, u1] of win) ps.push(P(quad(S(u0, .13, s), S(u1, .13, s), S(u1, .86, s), S(u0, .86, s), [s, .2, 0]), GLASS));
    const E = (u, v, s, k) => { const q = S(u, v, s, 0); q[0] *= .9; q[2] += k; q[1] += .012; return q; };
    ps.push(P(quad(E(1, .1, -1, .018), E(1, .1, 1, .018), E(1, .9, 1, .018), E(1, .9, -1, .018), [0, .3, 1]), GLASS), P(quad(E(0, .12, -1, -.018), E(0, .12, 1, -.018), E(0, .88, 1, -.018), E(0, .88, -1, -.018), [0, .3, -1]), GLASS));
    if (!LQ) for (const s of [-1, 1]) ps.push(B(box(.13, .09, .07), paint, s * (wb + .1), b0 + .09, z1 - .3)); }
  const topAt = z => { for (let i = 1; i < n; i++) if (z <= st[i][0]) return lerp(st[i - 1][2], st[i][2], (z - st[i - 1][0]) / (st[i][0] - st[i - 1][0])); return st[n - 1][2]; }, wAt = z => { for (let i = 1; i < n; i++) if (z <= st[i][0]) return lerp(st[i - 1][1], st[i][1], (z - st[i - 1][0]) / (st[i][0] - st[i - 1][0])); return st[n - 1][1]; };
  // bumpers, grille, plates and lamps
  const nt = topAt(L1 - .05), tt = topAt(L0 + .05), nw = wAt(L1 - .04), tw = wAt(L0 + .04);
  ps.push(P(box(nw * 2.04, .15, .16), DARK, 0, gc + .2, L1 - .05), P(box(tw * 2.04, .15, .16), DARK, 0, gc + .2, L0 + .05), P(box(nw * 1.05, Math.min(.2, (nt - gc) * .32), .05), DARK, 0, nt - .2 - (nt - gc) * .08, L1 + .005), ...(LQ ? [] : [P(box(.44, .11, .03), '#eef0f2', 0, gc + .2, L1 + .04), P(box(.44, .11, .03), '#f2d76a', 0, gc + .32, L0 - .012)]));
  for (const s of [-1, 1]) ps.push(R(box(nw * .42, .11, .1), 4, 1.6, s * nw * .7, nt - .13, L1 - .03), R(box(tw * .4, .11, .08), 6, 1.3, s * tw * .72, tt - .15, L0 + .02));
  // arches, wheels and hubs
  for (const z of ax) for (const s of [-1, 1]) { const x = wAt(z); ps.push(P(new T.CircleGeometry(r + .1, RS, 0, Math.PI), DARK, s * (x + .004), r + .02, z, 0, s * 1.5708, 0), P(new T.CylinderGeometry(r, r, .24, WS), TYRE, s * (x - .08), r, z, 0, 0, 1.5708), P(new T.CircleGeometry(r * .62, RS), RIM, s * (x + .045), r, z, 0, s * 1.5708, 0), P(new T.CircleGeometry(r * .2, 6), DARK, s * (x + .05), r, z, 0, s * 1.5708, 0)); }
  for (const x of o.extra?.(ps, { topAt, wAt, hw }) || []) ps.push(x);
  return join(ps);
}
const sedan = extra => () => auto({ st: [[-2.25, .74, .80], [-2.08, .9, .90], [-1.2, .9, .93], [.7, .9, .93], [1.6, .9, .84], [2.1, .87, .74], [2.25, .72, .62]], belt: .93, cab: { z0: -1.6, z2: -.95, z3: .25, z1: 1.05, roof: 1.42 }, ax: [-1.38, 1.42], extra });
export const CARS = {
  sedan: { hit: 2.4, geo: sedan() },
  hatch: { hit: 2.2, geo: () => auto({ st: [[-1.95, .74, .92], [-1.82, .87, .96], [.5, .87, .96], [1.3, .87, .86], [1.8, .85, .76], [1.95, .7, .64]], belt: .96, r: .31, cab: { z0: -1.9, z2: -1.42, z3: .12, z1: .88, roof: 1.47 }, win: [[.06, .3], [.34, .62], [.66, .94]], ax: [-1.2, 1.25] }) },
  suv: { hit: 2.5, geo: () => auto({ st: [[-2.35, .8, 1.02], [-2.2, .96, 1.1], [.8, .96, 1.1], [1.65, .96, 1.04], [2.2, .94, .94], [2.35, .78, .78]], gc: .3, belt: 1.1, r: .4, cab: { z0: -2.3, z2: -1.98, z3: .3, z1: 1.02, roof: 1.78 }, win: [[.05, .3], [.34, .62], [.66, .94]], ax: [-1.45, 1.5], extra: (ps, { hw }) => [-1, 1].map(s => P(box(.05, .05, 1.9), DARK, s * (hw - .34), 1.82, -.85)) }) },
  pickup: { hit: 2.8, geo: () => auto({ st: [[-2.7, .82, 1.0], [-2.55, .97, 1.08], [.9, .97, 1.08], [1.85, .97, 1.04], [2.5, .95, .96], [2.65, .8, .8]], gc: .32, belt: 1.08, r: .41, cab: { z0: -.55, z2: -.4, z3: .72, z1: 1.4, roof: 1.8 }, win: [[.1, .9]], ax: [-1.65, 1.7], extra: (ps, { hw }) => [P(quad([-(hw - .14), 1.085, -2.5], [hw - .14, 1.085, -2.5], [hw - .14, 1.085, -.62], [-(hw - .14), 1.085, -.62], [0, 1, 0]), '#15171c'), P(box(hw * 1.7, .3, .06), DARK, 0, 1.2, -.6)] }) },
  coupe: { hit: 2.3, geo: () => auto({ st: [[-2.2, .78, .76], [-2.05, .94, .82], [-1.0, .95, .82], [.6, .95, .80], [1.5, .94, .68], [2.05, .9, .56], [2.2, .74, .46]], gc: .14, belt: .81, r: .34, cab: { z0: -1.55, z2: -.55, z3: .15, z1: 1.0, roof: 1.2, wt: .6 }, win: [[.16, .92]], ax: [-1.35, 1.38], extra: () => [B(box(1.6, .04, .3), 1, 0, 1.0, -2.0), ...[-1, 1].map(s => B(box(.06, .16, .1), 1, s * .6, .9, -2.0))] }) },
  wagon: { hit: 2.5, geo: () => auto({ st: [[-2.35, .76, .90], [-2.2, .9, .95], [.75, .9, .95], [1.6, .9, .85], [2.15, .87, .74], [2.3, .72, .62]], belt: .95, cab: { z0: -2.3, z2: -2.0, z3: .3, z1: 1.08, roof: 1.45 }, win: [[.05, .3], [.34, .62], [.66, .94]], ax: [-1.45, 1.45], extra: (ps, { hw }) => [-1, 1].map(s => P(box(.04, .04, 2), CHROME, s * (hw - .34), 1.49, -.85)) }) },
  mini: { hit: 1.8, geo: () => auto({ st: [[-1.6, .7, .96], [-1.48, .82, 1.0], [.55, .82, 1.0], [1.15, .82, .92], [1.48, .8, .8], [1.6, .66, .66]], belt: 1.0, r: .29, cab: { z0: -1.56, z2: -1.25, z3: .2, z1: .82, roof: 1.52 }, win: [[.1, .52], [.57, .93]], ax: [-1.02, 1.05] }) },
  taxi: { hit: 2.4, geo: sedan(() => [R(box(.5, .16, .2), 9, 1.5, 0, 1.52, -.3), P(box(1.82, .1, 4.3), '#1a1c22', 0, .52, 0)]) },
  police: { hit: 2.4, geo: sedan((ps, { hw }) => [P(box(.9, .07, .22), DARK, 0, 1.46, -.35), R(box(.36, .1, .18), 11, 2.2, -.26, 1.52, -.35), J(role(part(box(.36, .1, .18), W, .26, 1.52, -.35), 10, 2.2)), ...[-1, 1].map(s => P(quad([s * (hw + .006), .5, -1.1], [s * (hw + .006), .5, .9], [s * (hw + .006), .78, .9], [s * (hw + .006), .78, -1.1], [s, 0, 0]), '#1f3f8c'))]) },
};
// one-box vehicles: a tall body with the glass set into it
function onebox(o) {
  const { L, w, h, gc = .3, nose = 1.0, hood = .9, ax, r = .37, paint = 1, wins = [], cargo = 0 } = o, z1 = L / 2, z0 = -L / 2, ps = [];
  const ring = (z, top, hw, y0 = gc) => [[hw * .82, y0, z], [hw, y0 + .14, z], [hw, top - .14, z], [hw - .1, top, z], [-(hw - .1), top, z], [-hw, top - .14, z], [-hw, y0 + .14, z], [-hw * .82, y0, z]];
  ps.push(B(loft([ring(z0, h - .04, w - .06, gc + .1), ring(z0 + .15, h, w), ring(z1 - nose - .1, h, w), ring(z1 - hood * .5, lerp(h, 1.15, .82), w), ring(z1 - .12, 1.12, w - .02), ring(z1, .98, w - .16, gc + .12)]), paint));
  const sl = v => lerp(z1 - hood * .5 - .02, z1 - nose - .08, v), ys = v => lerp(lerp(h, 1.15, .82) + .02, h - .02, v);
  ps.push(P(quad([-(w - .14), ys(.06) + .012, sl(.06) + .03], [w - .14, ys(.06) + .012, sl(.06) + .03], [w - .2, ys(.94) + .012, sl(.94) + .03], [-(w - .2), ys(.94) + .012, sl(.94) + .03], [0, .5, 1]), GLASS));
  for (const s of [-1, 1]) { ps.push(P(quad([s * (w + .012), 1.22, z1 - nose - .95], [s * (w + .012), 1.22, z1 - nose - .16], [s * (w + .012), h - .2, z1 - nose - .3], [s * (w + .012), h - .2, z1 - nose - .95], [s, 0, 0]), GLASS), B(box(.14, .2, .08), paint, s * (w + .12), 1.42, z1 - nose - .1));
    for (const [a, b, y0 = 1.25, y1 = h - .22] of wins) ps.push(P(quad([s * (w + .012), y0, a], [s * (w + .012), y0, b], [s * (w + .012), y1, b], [s * (w + .012), y1, a], [s, 0, 0]), GLASS)); }
  if (!cargo) ps.push(P(quad([-(w - .2), 1.3, z0 - .012], [w - .2, 1.3, z0 - .012], [w - .2, h - .22, z0 - .012], [-(w - .2), h - .22, z0 - .012], [0, 0, -1]), GLASS));
  ps.push(P(box(w * 2.02, .18, .18), DARK, 0, gc + .22, z1 - .04), P(box(w * 2.02, .18, .16), DARK, 0, gc + .22, z0 + .05), P(box(w * 1.1, .14, .05), DARK, 0, .86, z1 - .02), P(box(.44, .11, .03), '#eef0f2', 0, gc + .22, z1 + .06), P(box(.44, .11, .03), '#f2d76a', 0, gc + .36, z0 - .02));
  for (const s of [-1, 1]) ps.push(R(box(.34, .14, .1), 4, 1.6, s * (w - .34), 1.0, z1 - .05), R(box(.14, .4, .06), 6, 1.3, s * (w - .14), 1.05, z0 + .01));
  for (const z of ax) for (const s of [-1, 1]) ps.push(P(new T.CircleGeometry(r + .1, RS, 0, Math.PI), DARK, s * (w + .004), r + .02, z, 0, s * 1.5708, 0), P(new T.CylinderGeometry(r, r, .26, WS), TYRE, s * (w - .09), r, z, 0, 0, 1.5708), P(new T.CircleGeometry(r * .62, RS), RIM, s * (w + .045), r, z, 0, s * 1.5708, 0), P(new T.CircleGeometry(r * .2, 6), DARK, s * (w + .05), r, z, 0, s * 1.5708, 0));
  for (const x of o.extra?.(w, h) || []) ps.push(x);
  return join(ps);
}
export const VANS = {
  van: { hit: 3, geo: () => onebox({ L: 5.5, w: 1.02, h: 2.2, ax: [-1.75, 1.7], cargo: 1, extra: (w, h) => [-1, 1].map(s => P(box(.02, h - .75, .03), DARK, s * (w + .008), h / 2 + .22, -.35)) }) },
  minibus: { hit: 3.1, geo: () => onebox({ L: 5.9, w: 1.04, h: 2.3, ax: [-1.9, 1.85], wins: [[-2.5, -1.5], [-1.38, -.38], [-.26, .74]] }) },
  ambulance: { hit: 3, geo: () => onebox({ L: 5.6, w: 1.05, h: 2.45, ax: [-1.8, 1.75], cargo: 1, extra: (w, h) => [P(box(w * 2 - .3, .1, .26), DARK, 0, h + .04, 1.0), R(box(.4, .12, .2), 11, 2.2, -.5, h + .08, 1.0), J(role(part(box(.4, .12, .2), W, .5, h + .08, 1.0), 10, 2.2)), ...[-1, 1].flatMap(s => [P(quad([s * (w + .01), .9, -2.55], [s * (w + .01), .9, 1.2], [s * (w + .01), 1.14, 1.2], [s * (w + .01), 1.14, -2.55], [s, 0, 0]), '#e2503f'), P(box(.02, .5, .16), '#e2503f', s * (w + .012), 1.7, -1.2), P(box(.02, .16, .5), '#e2503f', s * (w + .012), 1.7, -1.2)])] }) },
};
// heavy lorries: a cab that tilts forward of its axle, then whatever it carries
function lorry(o) {
  const { cz, load, ax, wide = 1.18 } = o, ps = [], w = 1.16, h = 2.85, gc = .5, r = .5, c0 = cz - 1.05, c1 = cz + 1.05;
  const ring = (z, top, hw, y0 = gc) => [[hw * .86, y0, z], [hw, y0 + .14, z], [hw, top - .16, z], [hw - .12, top, z], [-(hw - .12), top, z], [-hw, top - .16, z], [-hw, y0 + .14, z], [-hw * .86, y0, z]];
  ps.push(B(loft([ring(c0, h - .06, w - .04), ring(c0 + .12, h, w), ring(c1 - .5, h, w), ring(c1 - .08, 1.72, w), ring(c1, 1.5, w - .06, gc + .1)]), 1));
  ps.push(P(quad([-(w - .16), 1.78, c1 - .06], [w - .16, 1.78, c1 - .06], [w - .22, h - .1, c1 - .47], [-(w - .22), h - .1, c1 - .47], [0, .4, 1]), GLASS), P(box(w * 1.5, .5, .06), DARK, 0, 1.12, c1 + .0), P(box(w * 2.04, .3, .22), DARK, 0, gc + .24, c1 - .04), R(box(.5, .12, .05), 4, .0, 0, 0, 0));
  for (const s of [-1, 1]) ps.push(P(quad([s * (w + .012), 1.75, c0 + .5], [s * (w + .012), 1.75, c1 - .2], [s * (w + .012), h - .28, c1 - .55], [s * (w + .012), h - .28, c0 + .5], [s, 0, 0]), GLASS), R(box(.36, .16, .1), 4, 1.6, s * (w - .36), 1.0, c1 - .02), P(box(.1, .5, .16), DARK, s * (w + .2), 2.0, c1 - .3), P(box(.09, 1.9, .09), CHROME, s * (w - .2), 2.4, c0 - .12));
  // chassis and wheels (twinned at the back)
  const zmin = Math.min(...ax) - .9; ps.push(P(box(1.5, .3, c0 - zmin), '#23262e', 0, .78, (c0 + zmin) / 2), P(box(2.2, .14, .1), DARK, 0, .62, zmin + .05));
  for (const s of [-1, 1]) ps.push(R(box(.2, .12, .06), 6, 1.3, s * .9, .74, zmin));
  ax.forEach((z, i) => { const tw = i === 0 ? .3 : .52, x = wide - tw / 2; for (const s of [-1, 1]) ps.push(P(new T.CylinderGeometry(r, r, tw, WS), TYRE, s * x, r, z, 0, 0, 1.5708), P(new T.CircleGeometry(r * .6, RS), RIM, s * (x + tw / 2 + .006), r, z, 0, s * 1.5708, 0), P(new T.CircleGeometry(r * .22, 6), DARK, s * (x + tw / 2 + .012), r, z, 0, s * 1.5708, 0)); if (i > 0) for (const s of [-1, 1]) ps.push(P(box(tw + .1, .06, r * 2.3), DARK, s * x, r * 2 + .1, z)); });
  for (const x of load(ps)) ps.push(x);
  return join(ps);
}
export const TRUCKS = {
  boxtruck: { hit: 4.2, geo: () => lorry({ cz: 2.9, ax: [3.0, -2.4], load: () => [P(box(2.5, 2.75, 6.1), '#e9ecf1', 0, 2.4, -1.15), B(box(2.53, .5, 6.12), 1, 0, 1.6, -1.15), P(box(2.53, .1, 6.14), '#aab0ba', 0, 1.02, -1.15), P(box(2.2, 2.4, .04), '#d3d8e0', 0, 2.38, -4.22), P(box(.05, 2.4, .05), '#8a909c', 0, 2.38, -4.24)] }) },
  semi: { hit: 6.2, geo: () => lorry({ cz: 5.6, ax: [5.7, 2.4, -4.3, -5.6], load: () => [P(box(2.55, 2.9, 11.2), '#edf0f4', 0, 2.75, -1.1), B(box(2.58, .7, 11.22), 1, 0, 2.5, -1.1), P(box(2.58, .12, 11.24), '#9aa1ad', 0, 1.3, -1.1), P(box(.1, .9, .1), '#3a3f4a', -.8, .75, -.6), P(box(.1, .9, .1), '#3a3f4a', .8, .75, -.6), P(box(2.3, 2.6, .04), '#d6dbe3', 0, 2.72, -6.72), P(box(.05, 2.6, .05), '#8a909c', 0, 2.72, -6.74)] }) },
  tanker: { hit: 6.2, geo: () => lorry({ cz: 5.6, ax: [5.7, 2.4, -4.3, -5.6], load: () => [P(new T.CapsuleGeometry(1.22, 8.6, 4, 12), '#d9dee6', 0, 2.55, -1.2, 1.5708), B(new T.CylinderGeometry(1.25, 1.25, .5, 12, 1, true), 1, 0, 2.55, 1.6, 1.5708), B(new T.CylinderGeometry(1.25, 1.25, .5, 12, 1, true), 1, 0, 2.55, -4.0, 1.5708), P(box(.5, .14, 8), '#8a909c', 0, 3.8, -1.2), P(box(1.6, .2, 10.4), '#3a3f4a', 0, 1.2, -1.2), P(box(.1, .9, .1), '#3a3f4a', -.8, .75, -.4), P(box(.1, .9, .1), '#3a3f4a', .8, .75, -.4)] }) },
  tipper: { hit: 4.4, geo: () => lorry({ cz: 3.0, ax: [3.1, -1.5, -2.8], load: () => [B(loft([[1.25, 1.2, -4.0], [1.25, 1.2, 1.7]].map(([x, y, z]) => [[x - .25, y, z], [x, y + .5, z], [x, y + 1.6, z], [-x, y + 1.6, z], [-x, y + .5, z], [-(x - .25), y, z]])), .92), P(quad([-1.13, 2.82, -3.9], [1.13, 2.82, -3.9], [1.13, 2.82, 1.6], [-1.13, 2.82, 1.6], [0, 1, 0]), '#6b5a48'), B(box(2.5, .12, .9), .8, 0, 2.95, 2.1)] }) },
};
// buses: a long glazed box with doors, a route board and a darker skirt
function coach(o) {
  const { L, h, deck = 0, paint = 1 } = o, w = 1.27, gc = .34, z1 = L / 2, z0 = -L / 2, ps = [], r = .5;
  const ring = (z, top, hw, y0 = gc) => [[hw * .9, y0, z], [hw, y0 + .14, z], [hw, top - .18, z], [hw - .14, top, z], [-(hw - .14), top, z], [-hw, top - .18, z], [-hw, y0 + .14, z], [-hw * .9, y0, z]];
  ps.push(B(loft([ring(z0, h - .08, w - .05, gc + .08), ring(z0 + .2, h, w), ring(z1 - .5, h, w), ring(z1 - .08, h - .12, w - .02), ring(z1, h - .5, w - .1, gc + .1)]), paint));
  const band = (y0, y1) => { for (const s of [-1, 1]) { ps.push(P(quad([s * (w + .012), y0, z0 + .5], [s * (w + .012), y0, z1 - .7], [s * (w + .012), y1, z1 - .7], [s * (w + .012), y1, z0 + .5], [s, 0, 0]), GLASS)); for (let z = z0 + 1.6; z < z1 - 1.2; z += 1.55) ps.push(B(box(.03, y1 - y0, .09), paint, s * (w + .02), (y0 + y1) / 2, z)); } };
  band(1.5, deck ? 2.35 : h - .42); if (deck) band(2.95, h - .4);
  ps.push(P(quad([-(w - .16), 1.35, z1 - .04], [w - .16, 1.35, z1 - .04], [w - .2, h - .62, z1 - .12], [-(w - .2), h - .62, z1 - .12], [0, .15, 1]), GLASS), R(box(1.5, .24, .05), 9, 1.3, 0, h - .36, z1 - .11), P(quad([-(w - .25), 1.6, z0 - .012], [w - .25, 1.6, z0 - .012], [w - .25, h - .5, z0 - .012], [-(w - .25), h - .5, z0 - .012], [0, 0, -1]), GLASS));
  for (const z of [z1 - 1.35, -.6]) ps.push(P(box(.03, 2.0, 1.05), '#2a3040', w + .014, 1.45, z), P(box(.035, 1.5, .04), CHROME, w + .02, 1.6, z));
  ps.push(P(box(w * 2.03, .5, L - .3), '#2b2f39', 0, gc + .3, 0), P(box(w * 2.04, .2, .2), DARK, 0, gc + .2, z1 - .04), P(box(w * 2.04, .2, .18), DARK, 0, gc + .2, z0 + .05), P(box(.44, .11, .03), '#eef0f2', 0, gc + .2, z1 + .07));
  for (const s of [-1, 1]) ps.push(R(box(.4, .16, .1), 4, 1.6, s * (w - .4), .98, z1 - .06), R(box(.16, .5, .06), 6, 1.3, s * (w - .2), 1.2, z0 + .02), P(box(.1, .34, .14), DARK, s * (w + .22), h - .9, z1 - .2));
  for (const z of [z1 - 2.5, z0 + 2.9]) for (const s of [-1, 1]) ps.push(P(new T.CircleGeometry(r + .1, RS, 0, Math.PI), DARK, s * (w + .016), r + .02, z, 0, s * 1.5708, 0), P(new T.CylinderGeometry(r, r, .32, WS), TYRE, s * (w - .13), r, z, 0, 0, 1.5708), P(new T.CircleGeometry(r * .6, RS), RIM, s * (w + .034), r, z, 0, s * 1.5708, 0), P(new T.CircleGeometry(r * .22, 6), DARK, s * (w + .04), r, z, 0, s * 1.5708, 0));
  if (o.ac) ps.push(P(box(1.7, .22, 2.6), '#c9ced6', 0, h + .08, -1.5));
  return join(ps);
}
export const BUSES = {
  bus: { hit: 5.5, geo: () => coach({ L: 11.4, h: 3.0, ac: 1 }) },
  decker: { hit: 5.3, geo: () => coach({ L: 10.6, h: 4.15, deck: 1 }) },
};

// ---------- people ----------
// A walker stands 1.7 units tall before scaling. Thighs and upper arms swing from hip and shoulder; shins and forearms carry a second bend.
function walker(o) {
  const { sh = .2, hip = .16, waist = .15, chest = .19, leg = .075, arm = .052, skirt = 0, coat = 0, hair = 1, hat = 0, bag = 0, belly = 0, sleeves = 1, shorts = 0, top = 2, bottom = 7, hood = 0, tie = 0 } = o, ps = [], HY = .9, KY = .47, SY = 1.4, EY = 1.12;
  const el = (rx, rz, y, n = CFG.lite ? 7 : 10) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [Math.cos(a) * rx, y, Math.sin(a) * rz]; }), tube = rings => loft(rings.map(([rx, rz, y, zo = 0]) => el(rx, rz, y).map(p => [p[0], p[1], p[2] + zo])));
  const C = (g, r, k = 1) => r === 0 ? J(g) : J(role(g, r, k)), lit = (g, c) => part(g, c), wh = g => part(g, W);
  // trunk: hips, waist, chest, shoulders, neck
  ps.push(C(wh(tube([[hip * .9, hip * .62, HY - .1], [hip, hip * .7, HY], [waist + belly * .5, waist * .68 + belly, 1.08, belly * .5], [chest, chest * .62 + belly * .35, 1.3, belly * .15], [sh, sh * .5, SY + .02], [sh * .55, sh * .36, SY + .09]])), top));
  ps.push(C(wh(tube([[.05, .05, SY + .07], [.045, .045, SY + .17]])), 3));
  // head, with a face side and ears; hair or a hat on top
  ps.push(C(wh(new T.SphereGeometry(1, LQ ? 7 : 10, LQ ? 5 : 8).scale(.105, .128, .115).translate(0, 1.64, .008)), 3), C(wh(new T.SphereGeometry(.02, 5, 4).translate(0, 1.625, .118)), 3, .9));
  for (const s of [-1, 1]) { ps.push(P(new T.SphereGeometry(.014, 4, 3), '#1a1614', s * .04, 1.655, .103)); if (!LQ) ps.push(C(wh(new T.SphereGeometry(.022, 5, 4).scale(.6, 1, .8).translate(s * .105, 1.64, 0)), 3, .92)); }
  if (hair === 1) ps.push(C(wh(new T.SphereGeometry(1, LQ ? 7 : 10, LQ ? 4 : 6, 0, Math.PI * 2, 0, 1.75).scale(.112, .13, .122).translate(0, 1.652, -.012)), 8));
  if (hair === 2) ps.push(C(wh(new T.SphereGeometry(1, LQ ? 7 : 10, LQ ? 4 : 6, 0, Math.PI * 2, 0, 1.6).scale(.118, .135, .128).translate(0, 1.655, -.012)), 8), C(wh(tube([[.11, .07, 1.66, -.07], [.115, .06, 1.5, -.085], [.09, .04, 1.34, -.08]])), 8));
  if (hair === 3) ps.push(C(wh(new T.SphereGeometry(1, LQ ? 7 : 10, LQ ? 4 : 6, 0, Math.PI * 2, 0, 1.5).scale(.115, .132, .125).translate(0, 1.655, -.012)), 8), C(wh(new T.SphereGeometry(.055, 7, 5).translate(0, 1.72, -.11)), 8));
  if (hat === 1) ps.push(C(wh(new T.CylinderGeometry(.108, .112, .07, 10).translate(0, 1.745, -.004)), top, .7), C(wh(box(.15, .012, .1).translate(0, 1.715, .12)), top, .7));
  if (hat === 2) ps.push(P(new T.CylinderGeometry(.19, .19, .012, 12), '#c9b089', 0, 1.735, 0), P(new T.CylinderGeometry(.095, .108, .09, 10), '#c9b089', 0, 1.78, 0));
  if (hood) ps.push(C(wh(tube([[.13, .1, SY + .06, -.05], [.1, .07, SY + .18, -.09]])), top, .85));
  if (tie) ps.push(P(box(.035, .26, .012), '#8c2a2a', 0, 1.25, chest * .62 + .012), P(quad([-.06, 1.4, chest * .5 + .02], [.06, 1.4, chest * .5 + .02], [.03, 1.22, chest * .62 + .008], [-.03, 1.22, chest * .62 + .008], [0, 0, 1]), '#f1f1ee'));
  if (skirt) ps.push(C(wh(tube([[hip * 1.02, hip * .74, HY + .04], [hip * 1.25, hip * 1.0, HY - skirt * .5], [hip * 1.45, hip * 1.15, HY - skirt]])), skirt > .3 ? top : bottom));
  if (coat) ps.push(C(wh(tube([[hip * 1.06, hip * .78, HY + .06], [hip * 1.16, hip * .86, HY - coat]])), top, .92));
  if (bag === 1) ps.push(P(new T.SphereGeometry(1, 8, 6).scale(.13, .17, .08), '#3b4456', 0, 1.2, -.17), ...[-1, 1].map(s => P(box(.03, .3, .02), '#2c3342', s * .1, 1.33, -.09)));
  // legs: thigh from the hip, shin and shoe from the knee
  for (const s of [-1, 1]) { const x = s * hip * .52, ph = s > 0 ? 0 : 3.1416, lk = shorts || skirt > .3 ? 3 : bottom, uk = skirt > .3 ? 3 : bottom;
    ps.push(J(role(wh(tube([[leg * 1.12, leg * 1.15, HY], [leg, leg, .7], [leg * .82, leg * .86, KY]]).translate(x, 0, 0)), uk), 1, HY, 0, ph, .52));
    ps.push(J(role(wh(tube([[leg * .84, leg * .88, KY + .02], [leg * .78, leg * .84, .34, -.012], [leg * .5, leg * .54, .09]]).translate(x, 0, 0)), lk), 4, HY, 0, ph, .52));
    ps.push(J(part(tube([[.046, .1, .0, .045], [.05, .11, .05, .045], [.04, .06, .1, .01]]).translate(x, 0, 0), o.shoe || '#22232a'), 4, HY, 0, ph, .52));
    // arms: upper arm from the shoulder, forearm and hand from the elbow; the right hand may carry something
    const ax = s * (sh + arm * .55), ap = s > 0 ? 3.1416 : 0, ak = sleeves ? top : 3;
    ps.push(J(role(wh(tube([[arm * 1.15, arm * 1.15, SY], [arm, arm, 1.26], [arm * .86, arm * .86, EY]]).translate(ax, 0, 0)), sleeves === 0 ? 3 : top, .94), 1, SY, 0, ap, .5));
    ps.push(J(role(wh(tube([[arm * .88, arm * .88, EY + .015], [arm * .8, arm * .8, .98], [arm * .62, arm * .62, .87]]).translate(ax, 0, 0)), sleeves === 2 ? top : sleeves === 1 ? top : 3, sleeves === 1 ? .94 : 1), 5, SY, 0, ap, .5));
    ps.push(J(role(wh(new T.SphereGeometry(1, 5, LQ ? 3 : 5).scale(.04, .055, .045).translate(ax, .83, .005)), 3), 5, SY, 0, ap, .5));
    if (bag === 2 && s > 0) ps.push(J(part(box(.06, .22, .32).translate(ax, .66, .0), '#3a2c22'), 5, SY, 0, ap, .5), J(part(box(.02, .08, .1).translate(ax, .8, 0), '#2a201a'), 5, SY, 0, ap, .5));
    if (bag === 3 && s > 0) ps.push(J(part(box(.1, .24, .26).translate(ax - .02, .68, 0), '#e8e2d2'), 5, SY, 0, ap, .5)); void ak; }
  return join(ps);
}
export const PEOPLE = [
  { n: 'man', geo: () => walker({ tie: 0, hair: 1 }) },
  { n: 'woman', geo: () => walker({ sh: .175, hip: .17, waist: .125, chest: .165, leg: .068, arm: .045, hair: 2, shoe: '#5a3a30' }) },
  { n: 'suit', geo: () => walker({ sh: .21, chest: .2, coat: .12, tie: 1, bag: 2, hair: 1, top: 7, shoe: '#17171b' }) },
  { n: 'dress', geo: () => walker({ sh: .17, hip: .165, waist: .12, chest: .16, leg: .064, arm: .043, skirt: .42, hair: 3, sleeves: 0, bag: 3, shoe: '#7a2f3a' }) },
  { n: 'heavy', geo: () => walker({ sh: .23, hip: .21, waist: .2, chest: .23, belly: .07, leg: .09, arm: .062, hat: 1, hair: 0 }) },
  { n: 'hiker', geo: () => walker({ shorts: 1, bag: 1, hat: 2, hair: 0, sleeves: 0, shoe: '#6b5136' }) },
  { n: 'hoodie', geo: () => walker({ hood: 1, sh: .2, chest: .195, hair: 1, sleeves: 2, shoe: '#e9e9ee' }) },
  { n: 'skirt', geo: () => walker({ sh: .175, hip: .17, waist: .125, chest: .165, leg: .066, arm: .044, skirt: .24, coat: 0, hair: 2, shoe: '#2a2a30' }) },
];
// a parked one: the same shape with its colours fixed, nose towards +x, to be tinted by its instance colour
export function parked(k) { const g0 = CARS[k].geo().rotateY(Math.PI / 2), g = new T.BufferGeometry(), c = new Float32Array(g0.attributes.color.array), put = (i, r, gr, b) => { c[i] = r; c[i + 1] = gr; c[i + 2] = b; };
  for (let i = 0; i < c.length; i += 3) { const r = c[i], f = c[i + 1]; if (r > 5.5) put(i, .85, .22, .16); else if (r > 3.5) put(i, 1, .95, .8); else if (r > 1.5) put(i, f, f, f); }
  g.setAttribute('position', g0.attributes.position); g.setAttribute('normal', g0.attributes.normal); g.setAttribute('color', new T.BufferAttribute(c, 3)); return g; }

// ---------- flying cars: a hull with no wheels, a glass canopy, and lift pods that glow ----------
// st: [z, half width, top, bottom] from tail to nose. can: [z0, z1, half width, base, top, where along it is tallest]. pods: [x, y, z, radius, length]
function flyer(o) {
  const { st, can, pods = [], paint = 1 } = o, ps = [], n = st.length, at = z => { for (let i = 1; i < n; i++) if (z <= st[i][0]) { const t = (z - st[i - 1][0]) / (st[i][0] - st[i - 1][0]); return st[i].map((v, k) => lerp(st[i - 1][k], v, t)); } return st[n - 1]; };
  ps.push(B(loft(st.map(([z, w, t, b]) => { const m = (t + b) / 2; return [[w * .5, b, z], [w * .93, lerp(b, m, .45), z], [w, m, z], [w * .9, lerp(m, t, .72), z], [w * .5, t, z], [-w * .5, t, z], [-w * .9, lerp(m, t, .72), z], [-w, m, z], [-w * .93, lerp(b, m, .45), z], [-w * .5, b, z]]; })), paint));
  if (can) { const [z0, z1, cw, cb, ct, pk = .6] = can, ring = (u, k) => { const z = lerp(z0, z1, u), w = cw * (.55 + .45 * Math.sin(u * Math.PI)), h = cb + (ct - cb) * k; return [[w, cb - .03, z], [w * .86, lerp(cb, h, .62), z], [w * .42, h, z], [-w * .42, h, z], [-w * .86, lerp(cb, h, .62), z], [-w, cb - .03, z]]; };
    ps.push(P(loft([ring(0, .05), ring(pk * .45, .8), ring(pk, 1), ring(lerp(pk, 1, .55), .72), ring(1, .05)]), GLASS)); if (!LQ) { const zf = lerp(z0, z1, pk); ps.push(B(box(cw * 1.78, .05, .07), paint * .8, 0, ct - .005, zf), ...[-1, 1].map(s => B(box(.05, (ct - cb) * .62, .07), paint * .8, s * cw * .78, lerp(cb, ct, .58), zf, 0, 0, s * .42))); } }
  for (const [x, y, z, r, l] of pods) { const g = WS; ps.push(B(new T.CylinderGeometry(r, r * .82, l, g), paint * .78, x, y, z, 1.5708), P(new T.CylinderGeometry(r * 1.06, r * 1.06, l * .16, g), DARK, x, y, z + l * .42, 1.5708), P(new T.CircleGeometry(r * .8, g), '#0c0e12', x, y, z + l * .505), R(new T.CircleGeometry(r * .7, g), 5, 2.6, x, y, z - l * .505, 0, Math.PI), R(new T.ConeGeometry(r * .5, l * .5, RS, 1, true), 5, 1.6, x, y, z - l * .74, -1.5708)); if (Math.abs(x) > .01) ps.push(B(box(Math.abs(x) - at(z)[1] * .6, r * .5, l * .5), paint * .86, x - Math.sign(x) * (Math.abs(x) - at(z)[1] * .6) / 2, y, z)); }
  const [z1, w1, t1, b1] = st[n - 2], [z0, w0, t0, b0] = st[1];
  for (const s of [-1, 1]) ps.push(R(box(w1 * .34, .09, .1), 4, 1.7, s * w1 * .58, lerp(b1, t1, .62), z1 + (st[n - 1][0] - z1) * .55), R(box(w0 * .5, .07, .08), 6, 1.5, s * w0 * .5, lerp(b0, t0, .7), z0 - .04));
  for (const x of o.extra?.(ps, at) || []) ps.push(x);
  return join(ps);
}
const glowPad = (x, z, w, d, y) => R(box(w, .03, d), 5, 1.1, x, y, z);
export const FLYERS = {
  hover: { hit: 2.6, geo: () => flyer({ st: [[-2.9, .5, .16, -.08], [-2.55, 1.05, .34, -.3], [-1.2, 1.28, .46, -.46], [.6, 1.22, .4, -.48], [1.9, .95, .2, -.42], [2.6, .6, .04, -.3], [2.92, .28, -.08, -.2]], can: [-1.05, 1.45, .92, .3, .86, .42], pods: [[1.32, -.08, -1.75, .34, 1.7], [-1.32, -.08, -1.75, .34, 1.7]],
    extra: () => [...[-1, 1].flatMap(s => [B(quad([s * .7, .36, -2.1], [s * .82, .98, -2.85], [s * .82, .98, -2.5], [s * .7, .38, -1.45], [s, .1, 0]), .7), B(quad([s * .7, .36, -2.1], [s * .82, .98, -2.85], [s * .82, .98, -2.5], [s * .7, .38, -1.45], [-s, -.1, 0]), .7), glowPad(s * .7, .3, .3, 2.4, -.47)]), B(box(1.9, .05, .34), .7, 0, .98, -2.68), P(box(1.4, .1, .05), DARK, 0, -.16, 2.72)] }) },
  skycab: { hit: 2.4, geo: () => flyer({ st: [[-2.2, .55, .5, -.1], [-1.95, 1.0, .62, -.42], [-.6, 1.12, .7, -.55], [.9, 1.1, .62, -.55], [1.85, .86, .36, -.45], [2.25, .4, .12, -.25]], can: [-1.5, 1.75, .96, .52, 1.28, .5], pods: [[1.22, -.3, -1.2, .3, .9], [-1.22, -.3, -1.2, .3, .9], [1.18, -.3, 1.0, .26, .8], [-1.18, -.3, 1.0, .26, .8]],
    extra: () => [R(box(.5, .16, .22), 9, 1.5, 0, 1.36, -.1), P(box(2.26, .16, 3.2), '#1a1c22', 0, .12, 0), glowPad(0, 0, 1.2, 2.6, -.56)] }) },
  skyvan: { hit: 3.2, geo: () => flyer({ st: [[-3.2, .9, 1.3, -.3], [-3.05, 1.15, 1.42, -.5], [.4, 1.15, 1.42, -.55], [1.5, 1.12, 1.3, -.55], [2.5, 1.0, .5, -.5], [3.1, .6, .2, -.3]], pods: [[1.42, -.35, -2.2, .34, 1.1], [-1.42, -.35, -2.2, .34, 1.1], [1.4, -.35, 1.3, .3, 1.0], [-1.4, -.35, 1.3, .3, 1.0]],
    extra: () => [P(quad([-.95, .62, 2.5], [.95, .62, 2.5], [1.0, 1.3, 1.56], [-1.0, 1.3, 1.56], [0, .5, 1]), GLASS), ...[-1, 1].flatMap(s => [P(quad([s * 1.14, .7, 1.5], [s * 1.02, .64, 2.35], [s * 1.12, 1.22, 1.55], [s * 1.14, 1.22, .8], [s, 0, 0]), GLASS), P(box(.03, 1.5, 3.3), '#d8dde5', s * 1.16, .5, -1.3), B(box(.035, .34, 3.32), 1, s * 1.165, .38, -1.3)]), P(box(2.0, .1, 1.8), '#8a909c', 0, 1.46, -1.4), glowPad(0, -.4, 1.6, 4.4, -.57)] }) },
};
