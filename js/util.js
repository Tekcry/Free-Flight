// Shared maths, noise, and the "planet" bend that every world material uses.
import * as T from 'three';

export * from './noise.js';
import { clamp, lerp, ss, noise, rng } from './noise.js';
export const v3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
// lite = phone: cheaper shaders, lighter meshes, smaller buffers. Chosen once, at load.
export const CFG = (() => { let f = null; try { f = localStorage.getItem('thrustline.lite'); } catch { } const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900; return { phone, lite: f !== null ? f === '1' : phone }; })();

// Tiling noise texture: R soft fbm, G fine fbm, B cell distance, A white hash.
export function noiseTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), r = rng(5), C = 16, pts = [];
  for (let i = 0; i < C * C; i++) pts.push([r(), r()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let a = 0, b = 0, w = .5;
    for (let o = 0; o < 4; o++) { const f = 4 << o; a += w * noise(u * f + 0, v * f, f); b += w * noise(u * f * 4, v * f * 4, f * 4); w *= .5; }
    const cx = u * C, cy = v * C, ix = Math.floor(cx), iy = Math.floor(cy); let m = 9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = pts[((iy + j + C) % C) * C + (ix + i + C) % C]; m = Math.min(m, Math.hypot(ix + i + p[0] - cx, iy + j + p[1] - cy)); }
    const k = (y * N + x) * 4; d[k] = clamp(a * .75 + .5) * 255; d[k + 1] = clamp(b * .75 + .5) * 255; d[k + 2] = clamp(m) * 255; d[k + 3] = r() * 255;
  }
  const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// Uniforms shared by the whole scene (one object, so one write updates everything).
export const U = {
  uCurv: { value: 1 / 150000 }, uTime: { value: 0 }, uNight: { value: 0 }, uSpace: { value: 0 },
  uFogC: { value: new T.Color() }, uFogD: { value: 1 / 9000 }, uFogMax: { value: 1 }, uGlow: { value: new T.Color() },
  uSunDir: { value: v3(0, 1, 0) }, uSunC: { value: new T.Color() }, uZen: { value: new T.Color() }, uAmb: { value: new T.Color() },
  uNoise: { value: null }, uPlayer: { value: v3() }, uBig: { value: 1 }, uJet: { value: new T.Color(0, 0, 0) }, uCloud: { value: 1 }, uMirror: { value: 0 }, uEnv: { value: null }, uEnvK: { value: 0 }, uWaterY: { value: 0 }, uLamp: { value: new T.Vector4(0, 0, 1, 0) }, uBl: { value: new T.Vector4(0, -1e5, 0, 0) },
  uSunP: { value: v3(0, 1, 0) }, uMoonK: { value: 0 }, uTw: { value: 0 }, uWind: { value: new T.Vector4(.5, 0, .5, 0) }, uWindO: { value: new T.Vector2() },
  uWake: { value: [...Array(8)].map(() => new T.Vector4(0, -1e5, 0, 0)) }, uWakeD: { value: [...Array(8)].map(() => new T.Vector4(0, 0, 0, 10)) },
};
// Air pushed about by the pilot: a trail of gusts that every plant leans to.
export const GUST = /* glsl */`
uniform vec4 uWake[8],uWakeD[8];
vec3 gust(vec3 o){ vec3 w=vec3(0.); for(int i=0;i<8;i++){ float k=uWake[i].w; if(abs(k)<.01) continue; vec3 d=o-uWake[i].xyz; float r=uWakeD[i].w; w+=(uWakeD[i].xyz+normalize(d+vec3(.01))*.7)*k*exp(-dot(d,d)/(r*r)); } return w; }`;
// Wraps the flat world over a sphere centred under the camera. Series used for small
// angles because GPU sin() is too coarse there and would make the ground jitter.
export const BEND = /* glsl */`
uniform float uCurv;
// how far the bend moves a point: small near the camera, so it stays exact however far from home the camera is
vec3 bendD(vec3 p){
  vec2 d=p.xz-cameraPosition.xz; float L=length(d), th=min(L*uCurv,3.1), R=1./uCurv, t2=th*th; vec2 dir=L>.001?d/L:vec2(0.);
  if(th<.6){ float a=-t2/6.*(1.-t2/20.*(1.-t2/42.)), q=t2*.5*(1.-t2/12.*(1.-t2/30.)); return vec3(dir.x*(L*a+p.y*th*(1.+a)),-p.y*q-R*q,dir.y*(L*a+p.y*th*(1.+a))); }
  float s=sin(th), q=1.-cos(th); return vec3(dir.x*((R+p.y)*s-L),-p.y*q-R*q,dir.y*((R+p.y)*s-L));
}
vec3 planet(vec3 p){
  vec2 d=p.xz-cameraPosition.xz; float L=length(d), th=min(L*uCurv,3.1), R=1./uCurv, t2=th*th, s, q;
  if(th<.6){ s=th*(1.-t2/6.*(1.-t2/20.*(1.-t2/42.))); q=t2*.5*(1.-t2/12.*(1.-t2/30.)); }
  else { s=sin(th); q=1.-cos(th); }
  vec2 dir=L>.001?d/L:vec2(0.);
  return vec3(cameraPosition.x+dir.x*(R+p.y)*s, p.y*(1.-q)-R*q, cameraPosition.z+dir.y*(R+p.y)*s);
}`;
export const FOG = /* glsl */`
uniform vec3 uFogC,uGlow,uSunDir; uniform float uFogD,uFogMax;
vec3 haze(vec3 c, vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v), f=1.-exp(-pow(max(d*uFogD,0.),1.6));
  return mix(c, uFogC+uGlow*pow(max(dot(v/d,uSunDir),0.),8.), f*uFogMax);
}`;
export function planetJS(x, y, z, cam, out) {
  const k = U.uCurv.value, dx = x - cam.x, dz = z - cam.z, L = Math.hypot(dx, dz), th = Math.min(L * k, 3.1), R = 1 / k, s = Math.sin(th), h = Math.sin(th / 2), q = 2 * h * h, m = L > .001 ? (R + y) * s / L : 0;
  return out.set(cam.x + dx * m, y * (1 - q) - R * q, cam.z + dz * m);
}

// Three-band toon ramp. Band 0 is black so unlit faces match cast shadows.
export const RAMP = (() => { const n = 64, d = new Uint8Array(n); for (let i = 0; i < n; i++) { const t = i / (n - 1) * 2 - 1; d[i] = 255 * (ss(.0, .13, t) * .56 + ss(.34, .5, t) * .44); } const t = new T.DataTexture(d, n, 1, T.RedFormat); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; })();

let key = 0;
// Light that every solid thing gets: drifting cloud shade, sunlight dying with depth, caustics, and the glow of the jets.
const LIT = /* glsl */`
  { float wy=vWP.y;
    if(wy<0.){ float c1=texture2D(uNoise,vWP.xz/41.+uTime*.011).r, c2=texture2D(uNoise,vWP.xz/33.-uTime*.013+wy*.01).r; float ca=smoothstep(.055,.0,abs(c1-c2))*exp(wy/70.);
      reflectedLight.directDiffuse*=mix(vec3(.42,.84,1.),vec3(1.),exp(wy/60.))*(.40+.60*exp(wy/420.))*(1.+1.7*ca); reflectedLight.indirectDiffuse*=mix(vec3(.46,.86,1.08),vec3(1.),exp(wy/70.))*(1.15-.15*exp(wy/520.)); }
    else if(uCloud>.01&&wy<900.){ vec2 cp=vWP.xz-uWindO; float cs=${CFG.lite ? 'texture2D(uNoise,cp/5200.).r' : 'texture2D(uNoise,cp/6100.).r*.68+texture2D(uNoise,cp/1500.).r*.32'}; reflectedLight.directDiffuse*=1.-.5*uCloud*smoothstep(.53,.60,cs)*smoothstep(900.,500.,wy); }
    vec3 jl=uPlayer-vWP; float jd=dot(jl,jl); if(jd<9000.){ vec3 jw=jl/sqrt(jd+.01), jn=mat3(viewMatrix)*jw; float nd=.25+.75*max(dot(normal,jn),0.), fo=smoothstep(9000.,2000.,jd); reflectedLight.directDiffuse+=diffuseColor.rgb*nd*fo*(uJet*26./(18.+jd)+vec3(.80,.95,1.)*uLamp.w*(.16+1.1*smoothstep(.72,.95,-dot(uLamp.xyz,jw)))*260./(300.+jd)); }
    if(uBl.w>.01){ vec3 bl=uBl.xyz-vWP; float bd=dot(bl,bl); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(2.6,1.25,.42)*uBl.w*(.3+.7*max(dot(normal,mat3(viewMatrix)*(bl/sqrt(bd+.01))),0.))*900./(900.+bd); }
  }`;
// Toon material that bends with the planet and hazes with the sky. `mod(shader)` may add more.
export function toon(opts = {}, mod, { bend = true, space = false, share = null } = {}) {
  const m = new T.MeshToonMaterial({ gradientMap: RAMP, fog: false, ...opts }), id = share || 'k' + key++; // share: materials whose shaders are the same text may name one program between them
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'varying vec3 vWP;\nuniform float uTime;uniform vec4 uWind;\n' + s.vertexShader
      .replace('#include <common>', '#include <common>\n' + BEND + GUST)
      .replace('#include <project_vertex>', `vec4 mvPosition=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        mvPosition=instanceMatrix*mvPosition;
        #endif
        vec4 wp_=modelMatrix*mvPosition; vWP=wp_.xyz;
        ${bend ? 'vec3 w0_=(modelMatrix*mvPosition).xyz; mvPosition=modelViewMatrix*mvPosition; mvPosition.xyz+=mat3(viewMatrix)*((wp_.xyz-w0_)+bendD(wp_.xyz));' : 'mvPosition=modelViewMatrix*mvPosition;'} gl_Position=projectionMatrix*mvPosition;`);
    s.fragmentShader = 'varying vec3 vWP;\nuniform float uTime,uNight,uSpace,uCloud,uMirror,uEnvK,uMoonK;uniform vec2 uWindO;uniform vec3 uSunP;uniform sampler2D uNoise;uniform samplerCube uEnv;uniform vec3 uZen,uSunC,uAmb,uJet,uPlayer;uniform vec4 uLamp,uBl;\n' + s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FOG)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (space ? '' : LIT))
      .replace('#include <fog_fragment>', space
        ? 'gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(uFogC,uZen,.75)+gl_FragColor.rgb*.25,(1.-uSpace)*.8);'
        : 'gl_FragColor.rgb=haze(gl_FragColor.rgb,vWP);');
    mod?.(s);
  };
  m.customProgramCacheKey = () => id; return m;
}

// --- geometry helpers: coloured parts merged into one buffer ---
const C = new T.Color();
export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(new T.Matrix4().compose(v3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), v3(sx, sy, sz)));
  const n = g.attributes.position.count, c = new Float32Array(n * 3); C.set(color);
  for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; }
  g.setAttribute('color', new T.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g;
}
export function merge(parts) {
  const out = new T.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3]]) {
    let n = 0; for (const p of parts) n += p.attributes[name].array.length;
    const a = new Float32Array(n); n = 0; for (const p of parts) { a.set(p.attributes[name].array, n); n += p.attributes[name].array.length; }
    out.setAttribute(name, new T.BufferAttribute(a, size));
  }
  return out;
}

// Same as part/merge but keeps uv; solid parts sit on the opaque middle of the leaf sheet.
export function partUV(geo, color, ...a) { const p = part(geo, color, ...a), n = p.attributes.position.count; p.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2).fill(.5), 2)); return p; }
export function mergeUV(parts) { const g = merge(parts); let n = 0; const a = new Float32Array(g.attributes.position.count * 2); for (const p of parts) { a.set(p.attributes.uv.array, n); n += p.attributes.uv.array.length; } g.setAttribute('uv', new T.BufferAttribute(a, 2)); return g; }

// Instanced scenery split in tiles, with up to three levels of detail and culling that knows about the bend.
// Only what a pass will draw is ever handed to the renderer: `g` for the view, `sh` for the shadow map.
// `d` is a flat list, 12 numbers an item: x y z sx sy sz ry r g b e0 e1
const BC = 1536;
export class Field {
  constructor(scene) { this.g = new T.Group(); this.g.matrixAutoUpdate = false; scene.add(this.g); this.view = []; this.sh = []; this.always = []; this.solos = []; this.fogLim = 1e9; this.swaps = []; this.buck = new Map(); this.bl = null; this.k = 1; this.k2 = 1; this.fr = new T.Frustum(); this.m = new T.Matrix4(); this.s = new T.Sphere(); this.n = 0; }
  // swap in the shadow list just while the shadow map is drawn
  hook(r) { const f = r.shadowMap.render, F = this; r.shadowMap.render = function (l, s, c) { if (!F.g.parent || F.g.parent !== s) return f.call(this, l, s, c); F.g.children = F.sh; for (const q of F.swaps) { q.hi = q.m.geometry; q.m.geometry = q.lo; } f.call(this, l, s, c); for (const q of F.swaps) q.m.geometry = q.hi; F.g.children = F.view; }; }
  // a detailed mesh may cast its shadow as a plainer one: the shadow map cannot show the difference
  shadowAs(m, lo) { this.swaps.push({ m, lo, hi: null }); }
  put(c) { this.n++; if (c.farD > 9000) { this.always.push(c); return; } const i = Math.floor(c.x / BC), j = Math.floor(c.z / BC), k = i * 1000 + j; let b = this.buck.get(k); if (!b) { this.buck.set(k, b = { x: (i + .5) * BC, z: (j + .5) * BC, far: 0, r: 0, l: [] }); this.bl = [...this.buck.values()]; } b.l.push(c); b.far = Math.max(b.far, c.farD); b.r = Math.max(b.r, Math.hypot(c.x - b.x, c.z - b.z) + c.r); }
  // geos: one mesh, or with `split` a near, middle and far mesh: the far one drawn per big tile, the others per small tile.
  add(geos, mat, d, { tile = 768, split = 0, dist = [110, 700], farD = 5500, cast = true, extra = false, height = 40, receive = true, thin = 1, mirror = true, under = false, lazy = false } = {}) {
    const n = d.length / 12, refs = { c: new Int32Array(n), s: new Int32Array(n), fc: split ? new Int32Array(n).fill(-1) : null, fs: split ? new Int32Array(n) : null, list: [], d };
    const M = new T.Matrix4(), q = new T.Quaternion(), p = v3(), s = v3(), up = v3(0, 1, 0);
    const bin = (ids, t) => { const b = new Map(); for (const i of ids) { const k = (Math.floor(d[i * 12] / t) + 500) * 1000 + Math.floor(d[i * 12 + 2] / t) + 500; let a = b.get(k); a || b.set(k, a = []); a.push(i); } return b; };
    const make = (ids, gs, far, k, t) => { const a = new Float32Array(ids.length * 16), c = new Float32Array(ids.length * 3), e = extra && new Float32Array(ids.length * 2); let y0 = 1e9, y1 = -1e9;
      ids.forEach((i, j) => { const o = i * 12, big = far && thin < 1 ? 1 / Math.sqrt(thin) * .82 : 1; if (far) { refs.fc[i] = refs.list.length; refs.fs[i] = j; } else { refs.c[i] = refs.list.length; refs.s[i] = j; }
        M.compose(p.set(d[o], d[o + 1], d[o + 2]), q.setFromAxisAngle(up, d[o + 6]), s.set(d[o + 3] * big, d[o + 4], d[o + 5] * big)).toArray(a, j * 16);
        c[j * 3] = d[o + 7]; c[j * 3 + 1] = d[o + 8]; c[j * 3 + 2] = d[o + 9]; if (e) { e[j * 2] = d[o + 10]; e[j * 2 + 1] = d[o + 11]; }
        y0 = Math.min(y0, d[o + 1]); y1 = Math.max(y1, d[o + 1] + height * (height <= 1 ? d[o + 4] : 1)); });
      const im = new T.InstancedBufferAttribute(a, 16), ic = new T.InstancedBufferAttribute(c, 3), ie = e && new T.InstancedBufferAttribute(e, 2); refs.list.push(im);
      const g = gs.map(g => { if (!g) return null; if (e) { g = g.clone(); g.setAttribute('aE', ie); } const m = new T.InstancedMesh(g, mat, 0); m.instanceMatrix = im; m.instanceColor = ic; m.count = ids.length; m.frustumCulled = false; m.receiveShadow = receive; m.castShadow = cast; m.matrixAutoUpdate = false; if (mirror) m.layers.enable(1); return m; });
      const tx = Math.floor(k / 1000) - 500, tz = k % 1000 - 500; return { x: (tx + .5) * t, y: (y0 + y1) / 2, z: (tz + .5) * t, r: Math.hypot(t * .72, (y1 - y0) / 2), g }; };
    const all = [...Array(n).keys()], o = { dist, farD, cast, mirror, under };
    for (const [k, ids] of bin(all, tile)) {
      if (!split) { this.put({ ...make(ids, geos, false, k, tile), ...o }); continue; }
      const few = thin < 1 ? ids.filter(i => (i * 7919 % 1009) / 1009 < thin) : ids, c = { ...make(few.length ? few : ids.slice(0, 1), [geos[geos.length - 1]], true, k, tile), ...o, kids: [] };
      for (const [k2, sub] of bin(ids, tile / split)) c.kids.push(make(sub, geos.slice(0, -1), false, k2, tile / split)); this.put(c);
    }
    refs.get = (i, m) => m.fromArray(refs.list[refs.c[i]].array, refs.s[i] * 16);
    const wr = (at, o, m) => { m.toArray(at.array, o); at.addUpdateRange(o, 16); at.needsUpdate = true; };
    refs.set = (i, m) => { wr(refs.list[refs.c[i]], refs.s[i] * 16, m); if (refs.fc && refs.fc[i] >= 0) wr(refs.list[refs.fc[i]], refs.fs[i] * 16, m); };
    return refs;
  }
  // big fixed things that are one mesh each (roads, bridges, landmarks): left out of a pass when out of range or out of its view, and out of the shadow map when far from it
  solo(m) { if (m.isInstancedMesh) m.computeBoundingSphere(); else if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); const b = m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere; if (!b || !(b.radius > 0)) return; this.solos.push({ m, b, c: v3(), cast: m.castShadow, far: clamp(b.radius * 300, 6500, 17000), x: 0, y: 0, z: 0, r: b.radius }); }
  sees(c, p) { planetJS(c.x, c.y, c.z, p, this.s.center); this.s.radius = c.r * 1.35 + 30; return this.fr.intersectsSphere(this.s); }
  update(cam, shadowR, pass = 0) { // pass 0 = the real view, 1 = mirror, 2 = reflection cube
    this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const p = cam.position, V = this.view = [], S = pass ? null : (this.sh = []);
    for (const c of this.always) this.one(c, p, shadowR, pass, V, S);
    for (const o of this.solos) { const m = o.m, c = o.c.copy(o.b.center).applyMatrix4(m.matrixWorld); o.x = c.x; o.y = c.y; o.z = c.z; const d = c.distanceTo(p) - o.r, sh = !pass && o.cast && d < shadowR + 60; m.visible = !m.userData.off && d < Math.min(o.far * (pass ? .6 : 1), this.fogLim) && (sh || this.sees(o, p)); if (!pass) m.castShadow = sh; }
    if (this.bl) for (const b of this.bl) { const lim = b.far * (pass === 1 ? this.k2 * .6 : 1) + b.r, dx = b.x - p.x, dz = b.z - p.z; if (dx * dx + dz * dz > lim * lim) continue; for (const c of b.l) this.one(c, p, shadowR, pass, V, S); }
    this.g.children = V;
  }
  one(c, p, shadowR, pass, V, S) {
    if (pass && !c.mirror) return; const dx = c.x - p.x, dy = c.y - p.y, dz = c.z - p.z, K = c.farD > 9000 ? 1 : this.k, far = pass === 2 ? Math.min(2600 * this.k2, c.farD) : pass ? (K === 1 && c.farD > 9000 ? 6000 * this.k2 : c.farD * K * .6 * this.k2) : c.farD * K, lim = Math.min(far, this.fogLim) + c.r, d2 = dx * dx + dy * dy + dz * dz; if (d2 > lim * lim) return;
    if (c.under && p.y > 0 && (p.y > 420 || pass)) return; const d = Math.sqrt(d2) - c.r, sh = !pass && c.cast && d < shadowR, vis = this.sees(c, p); if (!vis && !sh) return;
    if (!c.kids) { const lo = c.g.length > 1; if (vis) V.push(c.g[lo && d > c.dist[0] ? 1 : 0]); if (sh) S.push(c.g[lo ? 1 : 0]); return; } // a second mesh, if given, is the same thing in fewer sides: for tiles some way off, and for the shadow map
    if (d >= (pass === 2 ? -1e9 : pass ? 60 * this.k2 : c.dist[1] * K)) { if (vis) V.push(c.g[0]); return; }
    for (const k of c.kids) { const e = Math.hypot(k.x - p.x, k.y - p.y, k.z - p.z) - k.r, l = k.g.length > 1 && e > (pass ? -1e9 : c.dist[0] * K) ? 1 : 0; if (vis && this.sees(k, p)) V.push(k.g[l]); if (sh && e < shadowR) S.push(k.g[k.g.length > 1 && (CFG.lite || e > c.dist[0] * K * .3) ? 1 : 0]); }
  }
}

// Solid shapes in a 60 m grid, plus a short list of ones that move (`dyn`).
// Boxes may be turned (c, s = cos and sin of the turn) and may slope along their own z (sl).
const Lp = { x: 0, y: 0, z: 0 }, TP = v3();
export class Solids {
  constructor() { this.g = new Map(); this.list = []; this.dyn = []; this.leaf = null; this.hit = v3(); this.st = 0; this.gl = null; } // gl: the planet close by, if there is one
  put(o, x0, z0, x1, z1) { this.list.push(o); for (let i = Math.floor(x0 / 60); i <= Math.floor(x1 / 60); i++) for (let j = Math.floor(z0 / 60); j <= Math.floor(z1 / 60); j++) { const k = i * 100003 + j; let a = this.g.get(k); a || this.g.set(k, a = []); a.push(o); } return o; }
  mk(cx, y0, cz, w, h, d, ry = 0, sl = 0) { const o = { t: 0, x: cx, z: cz, w, d, x0: cx - w / 2, y0, z0: cz - d / 2, x1: cx + w / 2, y1: y0 + h, z1: cz + d / 2 }; if (ry || sl) { o.c = Math.cos(ry); o.s = Math.sin(ry); o.sl = sl; } return o; }
  box(cx, y0, cz, w, h, d, ry = 0, sl = 0) { const o = this.mk(cx, y0, cz, w, h, d, ry, sl), a = o.c === undefined ? w / 2 : Math.abs(o.c) * w / 2 + Math.abs(o.s) * d / 2, b = o.c === undefined ? d / 2 : Math.abs(o.s) * w / 2 + Math.abs(o.c) * d / 2; return this.put(o, cx - a - 4, cz - b - 4, cx + a + 4, cz + b + 4); }
  move(w, h, d) { const o = this.mk(0, 0, 0, w, h, d, 1e-9); o.h = h; o.vx = o.vz = 0; o.R = Math.hypot(w, d) / 2; o.off = true; this.dyn.push(o); return o; }
  cyl(x, z, r, y0, y1, leaf) { const q = (leaf ? leaf.r : r) + 4; return this.put({ t: 1, x, z, r, w: r * 2, d: r * 2, y0, y1, leaf }, x - q, z - q, x + q, z + q); }
  sph(x, y, z, r) { return this.put({ t: 2, x, y, z, r }, x - r - 4, z - r - 4, x + r + 4, z + r + 4); }
  pyr(x, z, half, y0, h, ry = 0) { const o = { t: 3, x, z, half, y0, h, w: half * 2, d: half * 2 }; if (ry) { o.c = Math.cos(ry); o.s = Math.sin(ry); o.sl = 0; } const q = half * (ry ? 1.42 : 1) + 4; return this.put(o, x - q, z - q, x + q, z + q); }
  near(x, z) { return this.g.get(Math.floor(x / 60) * 100003 + Math.floor(z / 60)); }
  // Pushes a sphere out of everything it overlaps. gate(o,nx,ny,nz) may return true to let it pass; cb(nx,ny,nz) per contact.
  resolve(p, r, cb, gate) {
    if (this.gl) this.gl.resolve(p, r, cb, gate);
    this.flora?.touch(p, r, cb, gate, this); const a = this.near(p.x, p.z); if (a) for (const o of a) if (!o.off) this.touch(o, p, r, cb, gate);
    for (const o of this.dyn) if (!o.off) { const dx = p.x - o.x, dz = p.z - o.z; if (dx * dx + dz * dz < (o.R + r) ** 2) this.touch(o, p, r, cb, gate); }
  }
  touch(o, p, r, cb, gate) {
    if (o.c === undefined) return this.hitOne(o, p, r, cb, gate);
    // turned: do the same test in the box's own frame, then turn the answer back
    const { c, s, sl } = o, dx = p.x - o.x, dz = p.z - o.z, lx = dx * c - dz * s, lz = dx * s + dz * c, L = Lp, y = p.y - sl * lz; L.x = o.x + lx; L.y = y; L.z = o.z + lz;
    const back = (nx, ny, nz) => { let ax = nx * c + nz * s, az = -nx * s + nz * c, ay = ny; if (sl && ny > .5) { const l = Math.hypot(1, sl); ax = -s * sl / l; az = -c * sl / l; ay = 1 / l; } return [ax, ay, az]; };
    this.hitOne(o, L, r, (nx, ny, nz, q) => { const ex = L.x - o.x, ez = L.z - o.z; p.x = o.x + ex * c + ez * s; p.z = o.z - ex * s + ez * c; p.y = L.y + sl * ez; const b = back(nx, ny, nz); cb(b[0], b[1], b[2], q); }, gate && ((q, nx, ny, nz) => { const b = back(nx, ny, nz); return gate(q, b[0], b[1], b[2]); }));
  }
  hitOne(o, p, r, cb, gate) {
      if (o.t === 0) {
        if (p.y + r < o.y0 || p.y - r > o.y1) return;
        const qx = clamp(p.x, o.x0, o.x1), qy = clamp(p.y, o.y0, o.y1), qz = clamp(p.z, o.z0, o.z1); let dx = p.x - qx, dy = p.y - qy, dz = p.z - qz, d = Math.hypot(dx, dy, dz);
        if (d >= r) return;
        if (d > 1e-5) { dx /= d; dy /= d; dz /= d; if (gate?.(o, dx, dy, dz)) return; p.x = qx + dx * r; p.y = qy + dy * r; p.z = qz + dz * r; cb(dx, dy, dz, o); }
        else { const e = [p.x - o.x0, o.x1 - p.x, p.y - o.y0, o.y1 - p.y, p.z - o.z0, o.z1 - p.z], m = e.indexOf(Math.min(...e)), n = NS[m];
          if (o.open) { // a breached building is hollow: only its shell stops you from inside
            if (e[m] >= r || gate?.(o, -n[0], -n[1], -n[2])) return; const k = r - e[m]; p.x -= n[0] * k; p.y -= n[1] * k; p.z -= n[2] * k; cb(-n[0], -n[1], -n[2], o); return; }
          p.x += n[0] * (e[m] + r); p.y += n[1] * (e[m] + r); p.z += n[2] * (e[m] + r); cb(n[0], n[1], n[2], o); }
      } else if (o.t === 1) {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), n = d || 1;
        if (o.open && d < o.r && p.y > o.y0 && p.y < o.y1) { const e = o.r - d; if (e < r && !gate?.(o, -dx / n, 0, -dz / n)) { p.x -= dx / n * (r - e); p.z -= dz / n * (r - e); cb(-dx / n, 0, -dz / n, o); } return; }
        if (d >= o.r + r || p.y - r > o.y1 || p.y + r < o.y0) return;
        const top = o.y1 - (p.y - r), side = o.r + r - d;
        if (top < side && d < o.r + .3) { if (gate?.(o, 0, 1, 0)) return; p.y += top; cb(0, 1, 0, o); } else if (p.y < o.y1) { if (gate?.(o, dx / n, 0, dz / n)) return; p.x += dx / n * side; p.z += dz / n * side; cb(dx / n, 0, dz / n, o); }
      } else if (o.t === 2) {
        const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, d = Math.hypot(dx, dy, dz) || 1; if (d >= o.r + r || gate?.(o, dx / d, dy / d, dz / d)) return;
        const k = (o.r + r) / d; p.x = o.x + dx * k; p.y = o.y + dy * k; p.z = o.z + dz * k; cb(dx / d, dy / d, dz / d, o);
      } else {
        const dx = p.x - o.x, dz = p.z - o.z, ax = Math.abs(dx), az = Math.abs(dz), m = Math.max(ax, az); if (m > o.half + r || p.y < o.y0) return;
        const sl = o.h / o.half, l = Math.hypot(1, sl), e = (p.y - (o.y0 + o.h - m * sl)) / l; if (e >= r) return;
        const nx = ax > az ? Math.sign(dx) * sl / l : 0, nz = ax > az ? 0 : Math.sign(dz) * sl / l; p.x += nx * (r - e); p.y += (r - e) / l; p.z += nz * (r - e); cb(nx, 1 / l, nz, o);
      }
  }
  inside(x, y, z, r) {
    if (this.gl?.inside(x, y, z, r)) return true;
    const f = o => { if (o.off || o.open) return false; if (o.t === 2) return Math.hypot(x - o.x, y - o.y, z - o.z) < o.r + r; if (o.t === 0) { let X = x, Z = z, Y = y; if (o.c !== undefined) { const dx = x - o.x, dz = z - o.z, lz = dx * o.s + dz * o.c; X = o.x + dx * o.c - dz * o.s; Z = o.z + lz; Y = y - o.sl * lz; } return X > o.x0 - r && X < o.x1 + r && Y > o.y0 - r && Y < o.y1 + r && Z > o.z0 - r && Z < o.z1 + r; } return false; };
    const a = this.near(x, z); if (a) for (const o of a) if (f(o)) return true; for (const o of this.dyn) if (Math.abs(x - o.x) < o.R + r && f(o)) return true; return false;
  }
  touches(o, p, r) { let hit = false; this.touch(o, TP.copy(p), r, () => hit = true); return hit; }
  // where a straight line enters and leaves one solid: [near, far, nx, ny, nz] or null
  cast(o, p, d) {
    let ox = p.x, oy = p.y, oz = p.z, dx = d.x, dy = d.y, dz = d.z; const turn = o.c !== undefined; if (turn) { const ax = ox - o.x, az = oz - o.z; ox = o.x + ax * o.c - az * o.s; const lz = ax * o.s + az * o.c; oz = o.z + lz; dx = d.x * o.c - d.z * o.s; dz = d.x * o.s + d.z * o.c; oy -= o.sl * lz; dy -= o.sl * dz; }
    let t0 = -1e9, t1 = 1e9, nx = 0, ny = 0, nz = 0; const slab = (P, D, lo, hi, a, b, c) => { if (Math.abs(D) < 1e-7) return P > lo && P < hi; let u = (lo - P) / D, v = (hi - P) / D, s = -1; if (u > v) { const w = u; u = v; v = w; s = 1; } if (u > t0) { t0 = u; nx = a * s; ny = b * s; nz = c * s; } if (v < t1) t1 = v; return t0 < t1; };
    if (o.t === 0) { if (!slab(ox, dx, o.x0, o.x1, 1, 0, 0) || !slab(oy, dy, o.y0, o.y1, 0, 1, 0) || !slab(oz, dz, o.z0, o.z1, 0, 0, 1)) return null; }
    else if (o.t === 2) { const a = ox - o.x, b = oy - o.y, c = oz - o.z, h = a * dx + b * dy + c * dz, q = h * h - (a * a + b * b + c * c - o.r * o.r); if (q < 0) return null; const s = Math.sqrt(q); t0 = -h - s; t1 = -h + s; nx = (a + dx * t0) / o.r; ny = (b + dy * t0) / o.r; nz = (c + dz * t0) / o.r; }
    else if (o.t === 1) { if (!slab(oy, dy, o.y0, o.y1, 0, 1, 0)) return null; const a = ox - o.x, c = oz - o.z, A = dx * dx + dz * dz, h = a * dx + c * dz, C0 = a * a + c * c - o.r * o.r; if (A < 1e-9) { if (C0 > 0) return null; } else { const q = h * h - A * C0; if (q < 0) return null; const s = Math.sqrt(q), u = (-h - s) / A, v = (-h + s) / A; if (u > t0) { t0 = u; nx = (a + dx * u) / o.r; ny = 0; nz = (c + dz * u) / o.r; } t1 = Math.min(t1, v); if (t0 >= t1) return null; } }
    else { const sl = o.h / o.half, l = Math.hypot(1, sl), pl = (a, b, c, k) => { const D = a * dx + b * dy + c * dz, N = k - (a * ox + b * oy + c * oz); if (Math.abs(D) < 1e-7) return N > 0; const t = N / D; if (D < 0) { if (t > t0) { t0 = t; nx = a; ny = b; nz = c; } } else if (t < t1) t1 = t; return t0 < t1; }, top = o.y0 + o.h; if (!pl(sl / l, 1 / l, 0, (sl * o.x + top) / l) || !pl(-sl / l, 1 / l, 0, (-sl * o.x + top) / l) || !pl(0, 1 / l, sl / l, (sl * o.z + top) / l) || !pl(0, 1 / l, -sl / l, (-sl * o.z + top) / l) || !pl(0, -1, 0, -o.y0)) return null; }
    if (t1 < 0) return null; if (turn) { const a = nx * o.c + nz * o.s; nz = -nx * o.s + nz * o.c; nx = a; } return [t0, t1, nx, ny, nz];
  }
  // everything along a line, nearest first. With one=true, only the first thing met.
  ray(p, d, len, one = false) {
    const out = [], st = ++this.st, H = Math.hypot(d.x, d.z), test = o => { if (o.off || o.st === st) return; o.st = st; const h = this.cast(o, p, d); if (h && h[0] < len) out.push({ o, t: Math.max(0, h[0]), e: h[1], n: v3(h[2], h[3], h[4]) }); };
    for (const o of this.dyn) test(o); let i = Math.floor(p.x / 60), j = Math.floor(p.z / 60); const si = Math.sign(d.x), sj = Math.sign(d.z), tx = si ? 60 / Math.abs(d.x) : 1e9, tz = sj ? 60 / Math.abs(d.z) : 1e9; let mx = si ? ((si > 0 ? i + 1 : i) * 60 - p.x) / d.x : 1e9, mz = sj ? ((sj > 0 ? j + 1 : j) * 60 - p.z) / d.z : 1e9, t = 0;
    for (let k = 0; k < 400 && t < len; k++) { const a = this.g.get(i * 100003 + j); if (a) for (const o of a) test(o); const nx = Math.min(mx, mz); if (one && out.length) { let m = 1e9; for (const h of out) m = Math.min(m, h.t); if (m <= nx) break; } if (H < 1e-6) break; if (mx < mz) { i += si; mx += tx; } else { j += sj; mz += tz; } t = nx; }
    return out.sort((a, b) => a.t - b.t);
  }
}
const NS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];

// Every plant and loose rock, held in flat arrays and found by 40 m cell.
export class Flora {
  constructor() { this.a = []; this.kinds = []; this.n = 0; }
  // o: r trunk radius, h trunk height, cr/c0/c1 crown radius and span (per unit scale), c leaf colour, soft: no trunk
  kind(o) { this.kinds.push({ ...o, d: [], refs: null }); return this.kinds.length - 1; }
  add(k, x, y, z, s, sy, ry, c, solid = true) { const K = this.kinds[k]; push12(K.d, x, y, z, s, sy, s, ry, c); if (solid) { this.a.push(x, y, z, s, k, K.d.length / 12 - 1); this.n++; } }
  seal() { // counting sort into cells
    const { n } = this, S = 800, A = this.a, c = this.c = new Int32Array(S * S + 1), cell = (x, z) => clamp(Math.floor(x / 40) + S / 2, 0, S - 1) * S + clamp(Math.floor(z / 40) + S / 2, 0, S - 1); this.cell = cell; this.S = S;
    for (let i = 0; i < n; i++) c[cell(A[i * 6], A[i * 6 + 2]) + 1]++; for (let i = 0; i < S * S; i++) c[i + 1] += c[i]; const at = c.slice(), D = this.D = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const o = at[cell(A[i * 6], A[i * 6 + 2])]++ * 6; for (let q = 0; q < 6; q++) D[o + q] = A[i * 6 + q]; } this.a = null; this.dead = new Uint8Array(n);
  }
  each(x, z, r, f) { const { c, D, S } = this, i0 = clamp(Math.floor((x - r) / 40) + S / 2, 0, S - 1), i1 = clamp(Math.floor((x + r) / 40) + S / 2, 0, S - 1), j0 = clamp(Math.floor((z - r) / 40) + S / 2, 0, S - 1), j1 = clamp(Math.floor((z + r) / 40) + S / 2, 0, S - 1); for (let i = i0; i <= i1; i++) for (let q = c[i * S + j0]; q < c[i * S + j1 + 1]; q++) if (!this.dead[q] && Math.abs(D[q * 6] - x) < r && Math.abs(D[q * 6 + 2] - z) < r) f(q, D, q * 6, this.kinds[D[q * 6 + 4]]); }
  // plants a line passes through: f(t, i, D, o, K)
  ray(p, d, len, rad, f) { const H2 = d.x * d.x + d.z * d.z; if (H2 < 1e-6) return; const H = Math.sqrt(H2), st = 36 / H; for (let t = st / 2; t < len + st / 2; t += st) this.each(p.x + d.x * t, p.z + d.z * t, 34, (i, D, o, K) => { const x = D[o] - p.x, z = D[o + 2] - p.z, u = (x * d.x + z * d.z) / H2; if (u < t - st / 2 || u >= t + st / 2 || u < 0 || u > len) return; const s = D[o + 3], w = Math.abs(x * d.z - z * d.x) / H, y = p.y + d.y * u - D[o + 1]; if (w < K.r * s + rad && y > -1 && y < K.h * s + rad || K.cr && w < K.cr * s * .7 && y > K.c0 * s && y < K.c1 * s) f(u, i, D, o, K); }); }
  touch(p, r, cb, gate, sol) { this.each(p.x, p.z, 14, (i, D, o, K) => { const s = D[o + 3], y = p.y - D[o + 1], dx = p.x - D[o], dz = p.z - D[o + 2], d = Math.hypot(dx, dz); if (y > (K.c1 || K.h) * s + r || y < -r) return;
    if (K.cr && d < K.cr * s && y > K.c0 * s && y < K.c1 * s) sol.leaf = K; if (d >= K.r * s + r || y - r > K.h * s) return; const n = d || 1, top = K.h * s - (y - r); if (gate?.({ t: 9, i, K, x: D[o], y: D[o + 1], z: D[o + 2], s }, dx / n, 0, dz / n)) return;
    if (top < .7 && K.flat) { p.y += top; cb(0, 1, 0); } else { const k = K.r * s + r - d; p.x += dx / n * k; p.z += dz / n * k; cb(dx / n, 0, dz / n); } }); }
}
const push12 = (d, x, y, z, sx, sy, sz, ry, c) => { C.set(c); d.push(x, y, z, sx, sy, sz, ry, C.r, C.g, C.b, 0, 0); };
