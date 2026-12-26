// What the ground is at any point: height, colour, biome. Pure maths; runs in worker threads.
import { noise, fbm, ss, lerp, clamp, hash2 } from './noise.js';

export const N = 2560, CELL = 12, HALF = N * CELL / 2, PITCH = 120, DEEP = -1500;
export const B = { SEA: 0, BEACH: 1, MEADOW: 2, FOREST: 3, DESERT: 4, CANYON: 5, SNOW: 6, ISLAND: 7, CITY: 8, VOLCANO: 9, ARCTIC: 10, JUNGLE: 11, CRYSTAL: 12, BLOSSOM: 13, SAVANNA: 14, MARSH: 15, HEATH: 16, SALT: 17, GEYSER: 18, TERRACE: 19, PAINTED: 20, BAMBOO: 21, GIANT: 22, AUTUMN: 23 };
export const RIVER = z => -2350 + 330 * Math.sin(z / 900) + 120 * noise(z / 500, 4.4);
export const ISLES = [
  { x: 0, z: 3750, r: 720, h: 10, flat: 1 }, { x: 5400, z: 6700, r: 1900, h: 980, volcano: 1 },
  { x: -3400, z: 5200, r: 620, h: 70 }, { x: -4500, z: 6100, r: 420, h: 46 }, { x: -2700, z: 6500, r: 520, h: 95 }, { x: -5600, z: 5000, r: 300, h: 34 },
  { x: 2300, z: 5200, r: 260, h: 40 }, { x: 1500, z: 7600, r: 560, h: 120 }, { x: -900, z: 8800, r: 380, h: 60 }, { x: 8800, z: 4300, r: 420, h: 60 },
  { x: -9900, z: 7300, r: 3300, h: 90, jungle: 1 }, { x: 11200, z: 7600, r: 2300, h: 170, crystal: 1 }, { x: 12600, z: -1500, r: 900, h: 140 }, { x: -12800, z: -2500, r: 1100, h: 210 }, { x: 3600, z: 10400, r: 450, h: 80 },
  { x: -6700, z: 10600, r: 1000, h: 9, atoll: 1 }, { x: 8300, z: 9900, r: 760, h: 9, atoll: 1 }, { x: -13300, z: 2300, r: 820, h: 9, atoll: 1 }, { x: 13200, z: 12700, r: 1000, h: 9, atoll: 1 }, { x: -2600, z: 12300, r: 1700, h: 6, karst: 1 },
  { x: -13200, z: -9200, r: 1200, h: 260 }, { x: 13000, z: -8800, r: 1300, h: 330 }, { x: 13100, z: 2100, r: 520, h: 110 },
];
const LAKES = [{ x: -5600, z: 700, r: 720 }, { x: 900, z: -4350, r: 330 }, { x: 5300, z: 2700 - 1400, r: 130 }, { x: -7600, z: -1500, r: 420 }, { x: -9900, z: 7600, r: 620 }];
export const PYRAMIDS = [{ x: 6900, z: 1500, half: 170, h: 215 }, { x: 7270, z: 1210, half: 120, h: 150 }, { x: 6560, z: 1130, half: 85, h: 108 }];
export const TRENCH = x => 12100 + 1100 * noise(x / 3600, 7.7);

// Cities: the big one is a rectangle of flat land, the towns are discs at their own height. The street plans live in city.js.
export const TOWNS = [
  { n: 'Meridian City', x: 0, z: 0, r: 1560, h: 10, k: 'metro' }, { n: 'Sol Vega', x: 4750, z: -900, r: 640, h: 34, k: 'neon', c: [226, 178, 118] }, { n: 'Westhaven', x: -8300, z: -250, r: 560, h: 12, k: 'harbour', c: [150, 176, 120] },
  { n: 'Cedar Falls', x: -5250, z: -1750, r: 430, h: 70, k: 'forest', c: [96, 138, 72] }, { n: 'Frostholm', x: 1250, z: -5350, r: 400, h: 230, k: 'alpine', c: [226, 234, 244] }, { n: 'Redrock', x: 7700, z: -5000, r: 440, h: 96, k: 'adobe', c: [206, 124, 78] }, { n: 'Pinegate', x: -6300, z: -5300, r: 360, h: 180, k: 'alpine', c: [120, 150, 104] },
];
// No city stands on a table. Meridian climbs from its waterfront to its inland edge and rolls a little from side to side (level round
// the great tower at its heart); each town lies on a slope of its own. Curvature is kept tiny so streets and squares lie true on it.
for (let i = 1; i < TOWNS.length; i++) { const a = hash2(i * 3 + 1, 7) * 6.283; TOWNS[i].sx = .017 * Math.cos(a); TOWNS[i].sz = .017 * Math.sin(a); }
export const cityH = (x, z) => 10 + (22 * (ss(900, -1500, z) - .28175) + 3 * Math.sin((x - 60) / 420) * ss(900, -300, z)) * ss(60, 640, Math.hypot(x - 60, z - 60));
export const townH = (t, x, z) => { let dx = x - t.x, dz = z - t.z; const l = Math.hypot(dx, dz); if (l > t.r) { dx *= t.r / l; dz *= t.r / l; } return t.h + dx * t.sx + dz * t.sz; };
export const metroIn = (x, z) => Math.max(Math.abs(x) - 1560, -1560 - z, z - 1320) < 0;
export const cityOf = (x, z) => { if (metroIn(x, z)) return TOWNS[0]; for (let i = 1; i < TOWNS.length; i++) { const t = TOWNS[i]; if (Math.hypot(x - t.x, z - t.z) < t.r + 20) return t; } return null; };
export const cityAt = (x, z) => cityOf(x, z) ? 1 : 0;
// Special country dropped into the big regions
export const ZONES = [{ b: B.MARSH, x: -8000, z: -3050, r: 1250 }, { b: B.HEATH, x: -4300, z: -3150, r: 950 }, { b: B.GIANT, x: -6700, z: -500, r: 1100 }, { b: B.AUTUMN, x: -3700, z: 650, r: 900 }, { b: B.BAMBOO, x: -8500, z: -6400, r: 1250 }, { b: B.TERRACE, x: -1500, z: -3450, r: 850 },
  { b: B.SAVANNA, x: 8500, z: -250, r: 1500 }, { b: B.SALT, x: 6100, z: -2500, r: 850 }, { b: B.PAINTED, x: 5400, z: -8300, r: 1400 }, { b: B.GEYSER, x: 3500, z: -6500, r: 900 }];

const PAL = Object.fromEntries(Object.entries({ sand: '#f4dfa2', grass: '#6da648', grass2: '#8bb852', lush: '#4d8f40', forest: '#33663a', forest2: '#4f8240', dune: '#f0b765', dune2: '#e59d52', clay: '#cf6b41', clay2: '#e08f57', stone: '#8d93a8', ash: '#4b4350', ash2: '#6d5a5c', sea: '#dccf9c', deep: '#8795a4', abyss: '#6a739c', rust: '#a8806a', savg: '#d8b450', savd: '#b99a44', mud: '#6d5f42', reed: '#7f9440', hea: '#9c6cc0', hea2: '#7d9a50', salt: '#f4f0ea', salt2: '#dfe6ee', gey: '#f2e2bc', gey2: '#e8953c', gey3: '#3fb9c9', ter: '#74b84a', ter2: '#c9c24a', aut: '#a88a3a', aut2: '#8f6a34', p0: '#d8583c', p1: '#f0b060', p2: '#f4dcc0', p3: '#8a4a6a', p4: '#6a8a8c', reef: '#c9a58c', city: '#9aa3ad',
  ice: '#e8f4ff', ice2: '#c4e2fa', jung: '#2c6b38', jung2: '#4a8a3c', cry: '#6a5bb8', cry2: '#8f6fd6', cry3: '#4a8fb8', blo: '#86b856', blo2: '#f4a9c4', f0: '#a3c45a', f1: '#e6d24e', f2: '#6fa34a', f3: '#a184dc', f4: '#f07f96', f5: '#ffb648', f6: '#8bcb59' }).map(([k, h]) => [k, [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]]));
const mix = (o, c, t) => { o[0] += (c[0] - o[0]) * t; o[1] += (c[1] - o[1]) * t; o[2] += (c[2] - o[2]) * t; }, set = (o, c) => { o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; };

export const O = { h: 0, b: 0, g: 0, strata: 0, snow: 0, c: [0, 0, 0] };
export function site(x, z) {
  const c = O.c, n1 = noise(x / 2600, z / 2600), n2 = noise(x / 900 + 31, z / 900 - 7), n3 = noise(x / 210 + 3, z / 210 + 8), n4 = noise(x / 58 + 1, z / 58);
  const wx = x + n1 * 700 + n2 * 160, wz = z + noise(x / 2400 + 9, z / 2400 + 77) * 700 + n2 * 160;
  const near = 1 - ss(1700, 3400, Math.abs(x)), r = Math.hypot(x, z);
  const coast = 1560 * near + (1 - near) * (1700 + 900 * noise(x / 3000 + 5, 3.3) + 260 * noise(x / 800, 8.1));
  const sd = Math.min(coast - z, 10400 + 900 * n1 + 260 * n2 - r);
  O.g = 0; O.strata = 0; O.snow = 0; O.b = B.SEA; let h;
  const cd = Math.max(Math.abs(x) - 1590, -1590 - z, z - 1350);
  if (sd > -200) {
    // stretches of the shore stand up as headlands and cliffs instead of sloping gently into the sea
    const cl = ss(.1, .4, noise(x / 820 + 3, z / 820 + 9.1)) * ss(520, 1150, cd), inl = ss(120, 1300, sd), base = (10 + 36 * cl) * ss(0, lerp(cd < 200 ? 40 : 220, 44, cl), sd);
    const wE = ss(2700, 3700, wx), wM = ss(-3300, -4500, wz) * (1 - ss(3300, 4700, wx)), wC = wE * ss(-1700, -2500, wz), wD = wE * (1 - wC), wF = ss(-2700, -3600, wx) * (1 - wM), wG = Math.max(0, 1 - wE - wF - wM);
    const wB = wG * ss(1500, 1150, Math.hypot(x - 2000, z + 2750) + n2 * 260);
    h = 0; c[0] = c[1] = c[2] = 0; let tw = 0; const add = (w, col) => { c[0] += col[0] * w; c[1] += col[1] * w; c[2] += col[2] * w; tw += w; };
    let knoll = 0; if (wG > 0) { let hh = 14 + 78 * (fbm(x / 1300, z / 1300, 4) + .32) + 7 * n3 + 2 * n4;
      // the open country is not one smooth swell: sharp little ridges, knolls and hollows break it up, away from the city
      { const rg = Math.max(0, 1 - 2.6 * Math.abs(noise(x / 560 + 11, z / 560 - 3))), km = ss(.02, .38, noise(x / 1900 - 4, z / 1900 + 6)), far = ss(260, 950, cd); knoll = rg * rg * km * far; hh += 48 * knoll + (15 * Math.max(0, noise(x / 250, z / 250 + 9)) - 9 * Math.max(0, noise(x / 330 + 7, z / 330))) * km * far; }
      if (wB > 0) { const t = (hh + 34 * (n2 + .4)) / 9, f = Math.floor(t); hh = lerp(hh, 9 * (f + ss(.35, .8, t - f)), wB); }
      h += wG * hh; const col = [...PAL.grass]; mix(col, n3 > .1 ? PAL.grass2 : PAL.lush, .6);
      if (r > 2100 && r < 5200 && wB < .3) { const a = x + n2 * 90, b = z + n1 * 200, i = Math.floor(a / 230), j = Math.floor(b / 150 + (i & 1) * .5), q = hash2(i, j); if (q > .45) { const e = Math.min(a / 230 - i, 1 - (a / 230 - i)) * 230; set(col, PAL['f' + (q * 77 % 7 | 0)]); if (e < 11) mix(col, PAL.forest, .7); } }
      if (wB > .3) { set(col, PAL.blo); mix(col, PAL.blo2, ss(-.05, .3, n3) * .75); }
      if (knoll > .45) mix(col, PAL.stone, (knoll - .45) * .9);
      add(wG, col); O.g += wG * (1 - .6 * ss(.5, .9, knoll)); }
    if (wF > 0) { h += wF * (30 + 300 * Math.max(0, fbm(x / 1500 + 7, z / 1500, 5) + .2) + 18 * n3 + 4 * n4); const col = [...PAL.forest]; mix(col, PAL.forest2, ss(-.2, .35, n3 + n2 * .5)); add(wF, col); O.g += wF; }
    if (wD > 0) { const u = (wx * .8 + wz * .35) / 165 + 2.4 * noise(x / 760, z / 760), q = 1 - Math.abs(Math.sin(u)); const mesa = ss(.27, .34, noise(x / 1250 + 50, z / 1250)) * (125 + 80 * n2);
      h += wD * (24 + 34 * q * q * (.6 + n2) + 40 * (n1 + .3) + mesa); const col = [...PAL.dune]; mix(col, PAL.dune2, ss(.35, .75, q) * .6); if (mesa > 6) mix(col, PAL.clay2, .9); O.strata += wD * ss(4, 30, mesa); add(wD, col); }
    if (wC > 0) { const v = Math.abs(noise(x / 1500 + 3, z / 1500 + 11) + .42 * noise(x / 480, z / 480 + 5)), q = ss(.05, .2, v) * (.72 + .5 * n2) * 5.4, f = Math.floor(q); h += wC * (26 + 70 * (f + ss(.2, .75, q - f)) + 8 * n3 + 3 * n4); const col = [...PAL.clay]; mix(col, PAL.clay2, ss(-.2, .3, n3)); add(wC, col); O.strata += wC; }
    if (wM > 0) { let s = 0, a = .56, X = x / 2300 + 2, Z = z / 2300, p = 1; for (let i = 0; i < 6; i++) { let k = 1 - Math.abs(noise(X, Z)); k *= k; s += k * a * p; p = clamp(k * 1.4); X = X * 2.07 + 5; Z = Z * 2.07 - 3; a *= .5; } h += wM * (40 + 1900 * Math.pow(s, 1.75) * ss(-3500, -6600, wz)); const col = [...PAL.lush]; mix(col, PAL.stone, ss(-4000, -5400, wz) * .7); add(wM, col); O.g += wM * (1 - ss(-4000, -5200, wz)); O.snow = wM; }
    c[0] /= tw; c[1] /= tw; c[2] /= tw; let zb = -1, zw = 0;
    for (const q of ZONES) { const d = Math.hypot(x - q.x, z - q.z); if (d > q.r * 1.25) continue; const w = ss(q.r, q.r * .74, d + n2 * q.r * .22); if (w <= 0) continue; let hh = h, g = 1, st = 0; const col = [0, 0, 0]; const b = q.b;
      if (b === B.MARSH) { hh = 1.7 + 4.2 * n3 + 2.6 * n4 + 3 * n2; set(col, PAL.reed); mix(col, PAL.mud, ss(1.6, -.6, hh)); g = ss(.4, 1.6, hh); }
      else if (b === B.SAVANNA) { hh = 24 + 30 * (fbm(x / 1100, z / 1100, 4) + .3) + 3 * n3; set(col, n3 > .06 ? PAL.savg : PAL.savd); g = .95; const pd = Math.hypot(x - 8900, z + 700); if (pd < 210) hh = lerp(-7, hh, ss(120, 205, pd + 20 * n3)); }
      else if (b === B.HEATH) { const t = (60 + 190 * Math.max(0, fbm(x / 1000 + 3, z / 1000, 4) + .25)) / 26, f = Math.floor(t); hh = 26 * (f + ss(.5, .95, t - f)) + 5 * n3; set(col, PAL.hea2); mix(col, PAL.hea, ss(-.12, .1, n3 + .3 * n4)); }
      else if (b === B.SALT) { const ce = Math.abs(noise(x / 34, z / 34)); hh = 30 + .5 * n3; set(col, PAL.salt); mix(col, PAL.salt2, ss(.05, .015, ce)); g = 0; }
      else if (b === B.GEYSER) { const t = (70 + 120 * (n2 + .5) + 30 * n3) / 11, f = Math.floor(t), e = t - f; hh = 11 * (f + ss(.62, .9, e)); set(col, PAL.gey); mix(col, e > .5 ? PAL.gey2 : PAL.gey3, e > .5 ? ss(.5, .75, e) : ss(.42, .2, e) * ss(-.1, .15, n3)); g = 0; }
      else if (b === B.TERRACE) { const t = (30 + 170 * (n2 + .45) + 16 * n3) / 8, f = Math.floor(t), e = t - f; hh = 8 * (f + ss(.86, .99, e)); set(col, hash2(f, 3) > .4 ? PAL.ter : PAL.ter2); if (e > .82) mix(col, PAL.forest, .7); }
      else if (b === B.PAINTED) { hh = 40 + 210 * Math.pow(Math.abs(noise(x / 520 + 9, z / 520)) * .7 + .3 * Math.abs(n3) + .12, 1.15); const y = hh / 9 + n2 * 3, k = Math.floor(y); set(col, PAL['p' + (hash2(k, 5) * 4.99 | 0)]); mix(col, PAL['p' + (hash2(k + 1, 5) * 4.99 | 0)], ss(.7, 1, y - k)); g = 0; }
      else if (b === B.BAMBOO) { hh = 120 + 130 * fbm(x / 700, z / 700 + 4, 4) + 5 * n3; set(col, PAL.lush); mix(col, PAL.grass2, ss(-.1, .3, n3)); }
      else if (b === B.GIANT) { hh = lerp(h, 40 + 26 * n2 + 5 * n3, .75); set(col, PAL.jung); mix(col, PAL.aut2, ss(0, .3, n3)); }
      else { hh = h * .8 + 12; set(col, PAL.aut); mix(col, PAL.aut2, ss(-.1, .25, n3)); }
      h = lerp(h, hh, w); mix(c, col, w); O.g = lerp(O.g, g, w); O.strata *= 1 - w; O.snow *= 1 - w; if (w > .5) { zb = b; zw = w; } }
    h = lerp(base, h, inl) * ss(0, 60, sd); if (cl > .25 && sd < 120 && h > 4) { const k = cl * ss(120, 60, sd); mix(c, PAL.stone, .75 * k); O.g *= 1 - .8 * k; }
    O.b = wF > .5 ? B.FOREST : wD > .5 ? B.DESERT : wC > .5 ? B.CANYON : wM > .5 ? B.SNOW : wB > .5 ? B.BLOSSOM : B.MEADOW; if (zb >= 0) O.b = zb;
    const cut = (d, w, dep) => { const cap = 7 + Math.max(0, d - w - 40) * .32; if (h > cap) h = cap + (h - cap) * ss(300, 1400, d - w); h = lerp(-dep, h, ss(w - 18, w + 30, d)); if (d < w + 26) { mix(c, PAL.sand, .85); O.g = 0; } };
    if (z > -4300) cut(Math.abs(x - RIVER(z)) + Math.max(0, -4000 - z) * .4, 58, 9);
    for (const l of LAKES) { const d = Math.hypot(x - l.x, z - l.z) - l.r * .22 * n2; if (d < l.r + 1400) cut(d, l.r, l.r > 500 ? 34 : 12); }
    for (const p of PYRAMIDS) { const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z)); if (d < p.half + 260) h = lerp(28, h, ss(p.half + 40, p.half + 260, d)); }
    const ct = ss(30, 620, cd); if (ct < 1 && sd > 0) h = lerp(cityH(x, z) * ss(0, 24, sd), h, ct);
    if (sd < 0) h = sd * .1;
    for (let i = 1; i < TOWNS.length; i++) { const t = TOWNS[i], d = Math.hypot(x - t.x, z - t.z); if (d > t.r + 620 || sd < 0) continue; const k = ss(t.r + 30, t.r + 600, d + 40 * n2); h = lerp(townH(t, x, z), h, k); if (d < t.r + 20) { O.b = B.CITY; O.g = 0; O.strata = O.snow = 0; set(c, t.c); mix(c, PAL.stone, .12 + .2 * n4); } }
    if (h < 3.2 && cd > 60 && O.b !== B.CITY && zb !== B.MARSH) { mix(c, PAL.sand, ss(3.4, 2.4, h)); O.g *= ss(2.6, 3.6, h); if (h < 2.6 && h > -1) O.b = B.BEACH; }
    if (h < -1 && zb !== B.MARSH) { set(c, PAL.sea); mix(c, PAL.reef, ss(-.1, .3, n3) * .5); O.g = 0; O.b = B.SEA; }
    if (metroIn(x, z)) { O.b = B.CITY; O.g = 0; O.strata = 0; O.snow = 0; set(c, r < 720 ? PAL.city : PAL.grass2); mix(c, PAL.lush, r < 720 ? 0 : ss(-.1, .3, n3) * .6); }
  } else { // shelf, slope, hills and trench on the sea floor
    const q = -sd, rel = ss(200, 900, q); h = -20 - 48 * ss(200, 1100, q) + rel * (15 * n2 + 11 * n3 + 3 * n4); const dp = ss(1000, 3700, q);
    // canyons cut the slope, then the plain drops away to well over a kilometre
    h -= 170 * ss(.13, 0, Math.abs(noise(x / 760 + 8, z / 1900))) * ss(700, 1500, q) * ss(4600, 2600, q); h += dp * (-1230 - 280 * n1 + 330 * Math.max(0, n2) + 70 * n3 + 8 * n4);
    const td = Math.abs(z - TRENCH(x)); if (td < 1500) h -= 1700 * ss(1500, 260, td) * dp;
    // seamounts: drowned peaks, some almost reaching the light
    let sm = 0; { const G = 2700, ix = Math.floor(x / G), iz = Math.floor(z / G); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const i = ix + a, j = iz + b, k = hash2(i + 5, j + 11); if (k < .38) continue; const px = (i + .15 + .7 * hash2(i + 31, j)) * G, pz = (j + .15 + .7 * hash2(i, j + 17)) * G, pr = 420 + 760 * hash2(i + 3, j + 9), d = Math.hypot(x - px, z - pz) / pr; if (d > 2.4) continue; const t = -50 - 560 * hash2(i + 77, j + 1) - 1150 * Math.pow(d, 1.25) + 70 * n3 * d + 60 * n2; if (t > h) { h = lerp(h, t, dp); sm = 1; } } }
    set(c, PAL.sea); mix(c, PAL.reef, ss(-.1, .25, n3) * .6); mix(c, PAL.deep, ss(-90, -420, h)); mix(c, PAL.abyss, ss(-800, -2200, h)); mix(c, PAL.rust, ss(.05, .3, n2 * .6 + n3 * .5) * ss(-200, -600, h) * .7); if (sm && h > -330) mix(c, PAL.reef, .7);
  }
  // polar ice shelf
  if (z < -10600) { const e = -12300 + 520 * noise(x / 1700, 2.2) + 210 * noise(x / 420, 5) - z - Math.max(0, Math.abs(x) - 9300) * 1.2; if (e > -700) { const cr = Math.abs(noise(x / 700 + 4, z / 700) + .3 * noise(x / 160, z / 160)), pk = Math.max(0, noise(x / 900 + 21, z / 900 + 4)); const hi = e < 0 ? Math.max(-60 + e * .4, e * 1.6) : ss(0, 26, e) * (20 + 34 * (n2 + .5) + 240 * pk * pk * ss(200, 1200, e) + 5 * n3) - 40 * ss(.055, .015, cr) * ss(100, 300, e); if (hi > h) { h = hi; O.b = h > 1 ? B.ARCTIC : B.SEA; set(c, PAL.ice); mix(c, PAL.ice2, ss(.0, .3, n3) * .8 + .5 * ss(.1, .02, cr)); O.g = O.strata = O.snow = 0; } } }
  if (x > 9500 || x < -9500 || z > 1500) for (const l of ISLES) {
    const d = Math.hypot(x - l.x, z - l.z); if (d > l.r + 2700) continue;
    const q = l.r * (1 + (l.flat ? .05 : .26) * noise(x / l.r * 1.1 + l.x, z / l.r * 1.1) + .06 * n3) - d; let hi, vc = 0;
    if (q < 0) hi = q * .065 - Math.pow(-q / 1300, 2.4) * 700 + 3 * n3;
    else if (l.volcano) { const t = clamp(q / l.r); hi = 12 * ss(0, 160, q) + l.h * Math.pow(t, 1.75) * (1 + .1 * n3 * (1 - t)); vc = ss(.12, .3, t); if (d < 330) hi = lerp(560, hi, ss(170, 330, d)); }
    else if (l.atoll) { hi = q < 130 ? l.h * ss(0, 60, q) * (n2 + n3 * .6 > .42 ? -.9 : 1) + 2 * n3 : lerp(l.h, -17 + 5 * n3 - 10 * ss(300, 700, q), ss(130, 260, q)); }
    else if (l.jungle || l.karst) { hi = l.karst ? -4 - 9 * ss(0, 300, q) + 4 * n3 : 6 * ss(0, 80, q) + l.h * ss(40, 1500, q) * (.6 + .8 * n2 + .3 * n3);
      // limestone towers on a jittered grid
      const gx = x / 430, gz = z / 430, ix = Math.floor(gx), iz = Math.floor(gz); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const i = ix + a, j = iz + b, k = hash2(i, j); if (k < .42) continue; const px = (i + .2 + .6 * hash2(i + 91, j)) * 430, pz = (j + .2 + .6 * hash2(i, j + 57)) * 430, pr = 46 + 74 * hash2(i + 7, j + 3), pd = Math.hypot(x - px, (z - pz) * (.7 + .6 * k)) + 16 * n3 + 5 * n4; if (pd < pr * 1.4) hi += (90 + 260 * (k - .42) * 1.7) * ss(pr * 1.18, pr * .78, pd) * ss(-20, 160, q); }
      if (l.jungle) { const ld = Math.hypot(x - l.x, z - l.z - 300) - 130 * n2; hi = lerp(-24, hi, ss(560, 660, ld)); } }
    else if (l.crystal) { const t = (l.h * ss(40, l.r * .9, q) * (.8 + .9 * n2 + .3 * n3)) / 24, f = Math.floor(t); hi = 5 * ss(0, 70, q) + 24 * (f + ss(.55, .9, t - f)); }
    else hi = l.flat ? 10 * ss(0, 90, q) : 5 * ss(0, 70, q) + l.h * ss(40, l.r * .95, q) * (.75 + .5 * n3 + .3 * n2);
    if (hi > h) { h = hi; set(c, PAL.sand); O.b = h > 2.6 ? (vc > .5 ? B.VOLCANO : l.jungle || l.karst ? B.JUNGLE : l.crystal ? B.CRYSTAL : B.ISLAND) : h > 0 ? B.BEACH : B.SEA; const g = ss(2.6, 4.4, h); O.strata = O.snow = 0;
      if (h < -1) { mix(c, PAL.reef, ss(-.1, .25, n3) * .6); mix(c, PAL.deep, ss(-90, -420, h)); mix(c, PAL.abyss, ss(-800, -2200, h)); O.g = 0; }
      else if (l.jungle || l.karst) { mix(c, n3 > .05 ? PAL.jung2 : PAL.jung, g); O.g = g; } else if (l.crystal) { mix(c, n3 > .12 ? PAL.cry2 : n2 > .2 ? PAL.cry3 : PAL.cry, g); O.g = g * .35; }
      else { mix(c, n3 > 0 ? PAL.grass2 : PAL.lush, g); O.g = g * (1 - vc); mix(c, n3 > .05 ? PAL.ash2 : PAL.ash, vc); } }
  }
  O.h = h;
}
// Bakes rows j0..j1 of the maps.
export function bakeRows(j0, j1) {
  const n = (j1 - j0) * N, H = new Float32Array(n), bio = new Uint8Array(n), A = new Uint8Array(n * 4), M = new Uint8Array(n * 2);
  for (let j = j0, k = 0; j < j1; j++) for (let i = 0; i < N; i++, k++) { site((i + .5) * CELL - HALF, (j + .5) * CELL - HALF); H[k] = O.h; bio[k] = O.b; const c = O.c; A[k * 4] = c[0]; A[k * 4 + 1] = c[1]; A[k * 4 + 2] = c[2]; A[k * 4 + 3] = O.g * 255; M[k * 2] = O.strata * 255; M[k * 2 + 1] = O.snow * 255; }
  return { j0, H, bio, A, M };
}
