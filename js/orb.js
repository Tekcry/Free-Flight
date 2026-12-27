// What every far planet shares: a surface you can stand on, air, creatures that walk it and great works that rise from it.
// Positions are kept in the planet's own frame, so nothing shakes however far from home it is.
import * as T from 'three';
import { U, CFG, toon, v3, clamp, lerp, ss, damp, rng } from './util.js';

const A = v3(), B = v3(), C = v3(), D = v3(), E = v3(), F = v3(), G = v3(), M = new T.Matrix4(), PI4 = Math.PI / 4;
export const Y = v3(0, 1, 0), AX = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)];
export const FACE = [0, 1, 2, 3, 4, 5].map(f => { const a = f >> 1, s = f & 1 ? -1 : 1; return { a, s, N: AX[a].clone().multiplyScalar(s), U: AX[(a + 1) % 3], V: AX[(a + 2) % 3].clone().multiplyScalar(s) }; });
export const HEX = c => new T.Color(c), glv = c => { c = new T.Color(c); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };

export const AIR = /* glsl */`
uniform float uR,uPd,uThick,uDim; uniform vec3 uHor,uZnP; varying vec3 vL;
float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float dayK(vec3 up){ return (.22+.78*smoothstep(-.12,.20,dot(up,uSunDir)))*uDim; }
vec3 air(vec3 c, vec3 wp, float dy){ vec3 V=wp-cameraPosition; float d=max(length(V),.01); V/=d; float R=max(length(vL),1.), hf=max(R-uR,0.), mu=abs(dot(V,vL/R)), L=min(d,430./max(mu,.05)), f=(1.-exp(-L/uThick))*exp(-hf/1500.);
  vec3 hc=mix(uHor*.07+uZnP*.20,uHor*.92+uGlow*pow(max(dot(V,uSunDir),0.),8.),dy); return mix(c,hc,f*.94); }`;
const LIGHTS = '#include <lights_fragment_end>';
export const dayPatch = f => f.replace(LIGHTS, LIGHTS + '\n{ float dq=dayK(normalize(vL)); reflectedLight.directDiffuse*=dq; reflectedLight.indirectDiffuse*=mix(.42,1.,dq); }').replace('gl_FragColor.rgb=haze(gl_FragColor.rgb,vWP);', 'gl_FragColor.rgb=air(gl_FragColor.rgb,vWP,dayK(normalize(vL))); gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(uFogC,uZen,.75)+gl_FragColor.rgb*.25,(1.-uSpace)*.8*(1.-uPd));');
// creatures: each part carries a joint, each animal a phase, a pace and a stride (aW)
// wings and leaves let the light through: they are lit the same from either side
export const thin = f => f.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
export const beastMat = u => toon({ vertexColors: true, side: T.DoubleSide }, s => { Object.assign(s.uniforms, u);
  s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec4 aJ; attribute float aK; attribute vec3 aW; varying vec3 vL; vec3 jt(vec3 p, bool nrm){ float ph=aW.x+uTime*aW.y;
      if(aK>.5&&aK<1.5){ float a=aJ.w*sin(ph+aJ.z)*aW.z, c=cos(a), s=sin(a); vec2 o=nrm?vec2(0.):aJ.xy, q=p.yz-o; p.yz=o+vec2(q.x*c-q.y*s,q.x*s+q.y*c); }
      else if(aK>1.5&&aK<2.5){ float a=sign(aJ.x)*aJ.w*sin(uTime*4.+aW.x+aJ.z), c=cos(a), s=sin(a); vec2 o=nrm?vec2(0.):aJ.xy, q=p.xy-o; p.xy=o+vec2(q.x*c-q.y*s,q.x*s+q.y*c); }
      else if(aK>2.5&&aK<3.5&&!nrm){ float k=length(p.yz-aJ.xy); p.x+=k*aJ.w*sin(uTime*2.2+aW.x+aJ.z+k*1.6); p.z+=k*aJ.w*.6*cos(uTime*1.8+aW.x+aJ.z+k*1.3); }
      else if(aK>3.5&&aK<4.5){ if(!nrm) p.x+=aJ.w*(.35+.65*aW.z)*sin(p.z*aJ.z-ph)*smoothstep(aJ.x,aJ.y,p.z); }
      else if(aK>4.5){ float w=ph+aJ.z, sw=sin(w), a=aJ.w*sw*aW.z, kb=aK<5.5?aJ.w*2.1*max(0.,-cos(w))*aW.z:-aJ.w*(.45+max(0.,-sw))*aW.z; vec2 kp=aK<5.5?vec2(aJ.x*.522,aJ.y):vec2(aJ.x-.28,aJ.y); float c=cos(kb), s=sin(kb); vec2 o=nrm?vec2(0.):kp, q=p.yz-o; p.yz=o+vec2(q.x*c-q.y*s,q.x*s+q.y*c); c=cos(a); s=sin(a); o=nrm?vec2(0.):aJ.xy; q=p.yz-o; p.yz=o+vec2(q.x*c-q.y*s,q.x*s+q.y*c); }
      return p; } void main() {`)
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=jt(normal,true);').replace('#include <begin_vertex>', 'vec3 transformed=jt(position,false); vL=(instanceMatrix*vec4(transformed,1.)).xyz;');
  s.fragmentShader = dayPatch(thin(s.fragmentShader)).replace('void main() {', `${AIR} void main() {`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=max(vColor.rgb-1.,0.)*.8; { float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.); totalEmissiveRadiance+=(uHor*.35+uZnP*.2)*pow(1.-nv,3.)*.5*(.3+.7*dayK(normalize(vL))); }').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb=min(diffuseColor.rgb,vec3(1.));'); }, { bend: false });

export class Orb {
  constructor(scene, W, n) {
    Object.assign(this, { W, scene, r: W.r, c: v3(...W.c), n, S: W.r * Math.PI / 2 / n, reach: 1900, top: 0 }); this.u = { uR: { value: W.r }, uPd: { value: 0 }, uThick: { value: W.thick || 1900 }, uDim: { value: W.dim || 1 }, uHor: { value: HEX(W.hor) }, uZnP: { value: HEX(W.zen) }, uGc: { value: v3(0, 1, 0) }, uGx: { value: v3(1, 0, 0) }, uGz: { value: v3(0, 0, 1) }, uLm: { value: new T.Matrix4() }, uP: { value: v3() } };
    this.g = new T.Group(); this.g.position.copy(this.c); scene.add(this.g); this.R = rng(W.r + W.id.length * 977); this.seen = new Set(); this.fr = new T.Frustum(); this.sp = new T.Sphere(); this.bones = null; this.land = { t: 8, gl: this, k: -1 }; this.herds = [];
    // air seen from outside: a lit rim, brightest where the line of sight runs longest through it
    this.rim = new T.Mesh(new T.IcosahedronGeometry(W.r + 2600, 8), new T.ShaderMaterial({ side: T.BackSide, transparent: true, depthWrite: false, uniforms: { ...U, ...this.u, uCl: { value: v3() } }, vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: /* glsl */`varying vec3 vP; uniform vec3 uCl,uHor,uZnP,uSunDir,uFogC,uZen; uniform float uR,uPd,uSpace; void main(){ vec3 V=normalize(vP-uCl); float t=max(-dot(uCl,V),0.); vec3 q=uCl+V*t; float b=length(q), h=max(b-uR,0.), a=exp(-h/420.)*smoothstep(2500.,1500.,h), dy=smoothstep(-.25,.35,dot(q/max(b,1.),uSunDir)); vec3 c=mix(uZnP,uHor,exp(-h/300.)); gl_FragColor=vec4(c*mix(.12,1.15,dy),a*.9*(.25+.75*dy)*(1.-uPd)*mix(.35,1.,uSpace)); }` })); this.rim.renderOrder = 3; this.g.add(this.rim);
  }
  dirOf(f, i, j, o) { const q = FACE[f], n = this.n; return o.copy(q.N).addScaledVector(q.U, Math.tan((i / n * 2 - 1) * PI4)).addScaledVector(q.V, Math.tan((j / n * 2 - 1) * PI4)).normalize(); }
  // which face a direction is on (cf) and where on it (cu, cv, counted in cells)
  addr(d) { const x = Math.abs(d.x), y = Math.abs(d.y), z = Math.abs(d.z), f = x >= y && x >= z ? (d.x > 0 ? 0 : 1) : y >= z ? (d.y > 0 ? 2 : 3) : d.z > 0 ? 4 : 5, q = FACE[f], w = d.dot(q.N), n = this.n; this.cf = f; this.cu = (Math.atan(d.dot(q.U) / w) / PI4 * .5 + .5) * n; this.cv = (Math.atan(d.dot(q.V) / w) / PI4 * .5 + .5) * n; return this; }
  side(up, x, z) { x.copy(Math.abs(up.y) < .9 ? Y : AX[0]).cross(up).normalize(); z.crossVectors(x, up); }
  hgt() { return 0; } // ground height over the reference ball, for a unit direction
  nrm(d, o) { return o.copy(d); }
  floor(P, n) { const p = G.copy(P).sub(this.c), l = p.length(); p.divideScalar(l); const h = this.hgt(p); this.nrm(p, n); return l - this.r - h; }

  // ---------- touch ----------
  // `near(p, r, f)` hands over the things worth testing, `probe(k, p, r)` says how deep a ball is in one and the way out
  near() { } probe() { return null; }
  // the great works: distance from a point to rods, discs and hoops
  bone(p, r) {
    if (!this.bones) return null; let best = null; for (const b of this.bones) { let d; const R = b.r; if (b.n) { const h = p.dot(b.n), q = A.copy(p).addScaledVector(b.n, -h), l = q.length() || 1; if (Math.abs(l - b.R) > R + r + 5 || Math.abs(h) > R * 1.6 + r) continue; q.multiplyScalar(b.R / l); d = B.copy(p).sub(q); } else if (b.disc) { const y = p.dot(b.d), h = y - b.y; if (Math.abs(h) > b.th + r) continue; const l = A.copy(p).addScaledVector(b.d, -y).length(); if (l > b.disc + r) continue; const e = b.th + r - Math.abs(h); if (!best || e > best.d) best = { d: e, n: b.d.clone().multiplyScalar(h > 0 ? 1 : -1) }; continue; } else { if (A.copy(p).sub(b.a).lengthSq() > (b.L ||= (b.a.distanceTo(b.b) + R + 60) ** 2)) continue; const e = B.copy(b.b).sub(b.a), t = clamp(A.dot(e) / e.lengthSq()), rr = b.r2 === undefined ? R : lerp(R, b.r2, t); d = A.addScaledVector(e, -t); const l = d.length(), q = rr + r - l; if (q > 0 && (!best || q > best.d)) best = { d: q, n: d.clone().divideScalar(l || 1) }; continue; } const l = d.length(), e = R + r - l; if (e > 0 && (!best || e > best.d)) best = { d: e, n: d.clone().divideScalar(l || 1) }; } return best;
  }
  resolve(P, r, cb, gate) {
    const p = C.copy(P).sub(this.c).clone(); let l = p.length(); if (l > this.r + this.reach) return; const push = (n, d) => { p.addScaledVector(n, d); P.addScaledVector(n, d); };
    const d = p.clone().divideScalar(l), h = l < this.r + 1200 ? this.hgt(d) : -1e9; if (l - r < this.r + h) { const n = this.nrm(d, v3()), up = d.multiplyScalar(this.r + h + r - l); p.add(up); P.add(up); cb(n.x, n.y, n.z, this.land); l = this.r + h + r; }
    if (l < this.r + this.top + r) this.near(p, r, k => { const q = this.probe(k, p, r); if (!q) return; const o = { t: 8, gl: this, k }; if (gate?.(o, q.n.x, q.n.y, q.n.z)) return; push(q.n, q.d); cb(q.n.x, q.n.y, q.n.z, o); });
    const q = this.bone(p, r); if (q) { push(q.n, q.d); cb(q.n.x, q.n.y, q.n.z, { t: 8, gl: this, k: -2 }); }
  }
  inside(x, y, z, r) { const p = C.set(x, y, z).sub(this.c).clone(), l = p.length(); if (l > this.r + this.reach) return false; if (l < this.r + r + this.hgt(D.copy(p).divideScalar(l))) return true; if (l < this.r + this.top) { let h = false; this.near(p, r, k => { if (!h && !k.thin && this.probe(k, p, r)) h = true; }); if (h) return true; } return !!this.bone(p, r); }
  ray(o, d, len, from = 0) {
    const p = o.clone().sub(this.c), q = v3(), u = v3(), b = p.dot(d), cc = p.lengthSq(), out = this.r + this.reach, ho = b * b - (cc - out * out); if (ho < 0) return null; const s = Math.sqrt(ho); let t = Math.max(from, -b - s), prev = t; const end = Math.min(len, -b + s); let gap = 0;
    const test = t => { q.copy(p).addScaledVector(d, t); const l = q.length(); u.copy(q).divideScalar(l); gap = l - this.r; if (gap < 700) gap -= this.hgt(u); if (gap <= 0) return { k: -1, n: this.nrm(u, v3()) }; if (l - this.r < this.top) { let h = null; this.near(q, 0, k => { if (h) return; const e = this.probe(k, q, .05); if (e) h = { k, n: e.n }; }); if (h) return h; } const h = this.bones && this.bone(q, .05); return h ? { k: -2, n: h.n } : null; };
    for (let i = 0; i < 420 && t < end; i++) { const h = test(t); if (h) { let a = prev, z = t, H = h; for (let k = 0; k < 8; k++) { const m = (a + z) / 2, g = test(m); if (g) { z = m; H = g; } else a = m; } return { t: z, ...H }; } prev = t; t += this.stride + t * .004 + (gap > this.top + 200 ? Math.min(60, (gap - this.top) * .1) : 0); } return null;
  }

  // ---------- creatures ----------
  // o: { geo, n, v pace, st steps a metre, R how far out, ok(height, slope, d) where it may walk, s size, fly }
  herd(o) {
    const n = Math.max(1, Math.round(o.n * (CFG.lite ? .55 : 1))), g = o.geo, m = new T.InstancedMesh(g, this.bmat ||= beastMat(this.u), n), a = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('aW', a); m.frustumCulled = false; m.castShadow = !CFG.lite && !o.fly; m.count = 0; m.visible = false; this.g.add(m); const h = { ...o, m, a, L: [...Array(n)].map((_, i) => ({ on: false, s: (o.s || 1) * (.82 + Math.random() * .4), ph: Math.random() * 9, i, a: Math.random() * 6.28, y: Math.random(), go: 1 })) }; this.herds.push(h); return h;
  }
  crowd(dt, P, L, up, alt) {
    const lo = alt < 320, t = U.uTime.value, sp = P.vel.length(), k = CFG.lite ? .7 : 1; this.side(up, D, E); const X = D.clone(), Zz = E.clone(); this.vL = (this.vL || v3()).copy(P.vel); const f0 = this.vL.addScaledVector(up, -this.vL.dot(up)), fl = f0.length(); if (fl > 1) f0.divideScalar(fl);
    for (const h of this.herds) {
      const vis = (h.fly ? alt < 1100 : lo) && (!h.fly || !h.want || h.want() > 0); h.m.visible = vis; if (!vis) continue; if (h.fly) { this.fly(h, L, up, X, Zz, t, dt); continue; } if (h.tick) { h.tick(h, dt, P, L, up, alt); continue; } const R = (h.R || 130) * k; let n = 0; const want = h.want ? h.want() : 1;
      for (const o of h.L) { if (o.i >= h.L.length * want) { o.on = false; continue; }
        if (o.on && o.p.distanceToSquared(L) > (R + 35) ** 2) o.on = false;
        if (!o.on) { for (let i = 0; i < 3 && !o.on; i++) { let a = Math.random() * 6.283; const r = o.seen ? R * (.7 + .3 * Math.random()) : 8 + R * Math.sqrt(Math.random()); B.copy(L).addScaledVector(X, Math.cos(a) * r).addScaledVector(Zz, Math.sin(a) * r); if (fl > 20) B.addScaledVector(f0, R * .7); B.normalize(); const y = this.hgt(B); if (!h.ok(y, B)) continue; o.on = true; o.d = B.clone(); o.p = B.clone().multiplyScalar(this.r + y); a = Math.random() * 6.283; o.f = v3().copy(X).multiplyScalar(Math.cos(a)).addScaledVector(Zz, Math.sin(a)).addScaledVector(B, -B.dot(X) * Math.cos(a) - B.dot(Zz) * Math.sin(a)).normalize(); o.w = 0; o.st = o.ph; o.N = B.clone(); } o.seen = 1; if (!o.on) continue; }
        const d = o.p.distanceTo(L), scare = h.shy !== 0 && d < (h.shy || 16) + sp * .12 && sp > 6, look = !scare && h.looks && d < 7; if ((o.w -= dt) < 0) { o.w = 1.5 + Math.random() * 4; o.rest = Math.random() < (h.idle ?? .35); o.tn = (Math.random() - .5) * 1.4; } const go = look ? 0 : scare ? 2.6 : o.rest ? 0 : 1; o.go = damp(o.go, go, scare ? 6 : 3, dt); if (scare) { A.copy(o.p).sub(L); A.addScaledVector(o.d, -A.dot(o.d)).normalize(); o.f.lerp(A, 1 - Math.exp(-dt * 4)); } else if (look) { A.copy(L).sub(o.p); A.addScaledVector(o.d, -A.dot(o.d)).normalize(); o.f.lerp(A, 1 - Math.exp(-dt * 4)); } else o.f.addScaledVector(A.crossVectors(o.d, o.f), o.tn * dt * o.go);
        const v = h.v * o.s * o.go; if (v > .02) { B.copy(o.p).addScaledVector(o.f, v * dt + .8 * o.s).normalize(); const y = this.hgt(B), y0 = o.p.length() - this.r; if (!h.ok(y, B) || Math.abs(y - y0) > (1.1 + v * dt) * (h.climb || 1) * o.s) { o.f.applyAxisAngle(o.d, 1.9 * dt * (o.i & 1 ? 1 : -1) * 3); o.go *= .9; } else { o.p.addScaledVector(o.f, v * dt); o.d.copy(o.p).normalize(); const q = this.hgt(o.d); o.p.copy(o.d).multiplyScalar(this.r + (h.swim ? 0 : q)); } }
        o.f.addScaledVector(o.d, -o.f.dot(o.d)).normalize(); if (h.lie) { this.nrm(o.d, A); o.N.lerp(A, 1 - Math.exp(-dt * 8)).normalize(); } else o.N.copy(o.d); F.copy(o.f).addScaledVector(o.N, -o.f.dot(o.N)).normalize(); B.crossVectors(o.N, F); M.makeBasis(B, o.N, F).scale(A.setScalar(o.s)); A.copy(o.p); if (h.hop && o.go > .1) A.addScaledVector(o.d, Math.abs(Math.sin(o.st * .5)) * h.hop * o.s * Math.min(1, o.go)); M.setPosition(A); h.m.setMatrixAt(n, M); o.st += dt * h.v * (h.st || 3) * o.go; h.a.setXYZ(n, o.st, 0, (h.still ?? .12) + (1 - (h.still ?? .12)) * Math.min(1, o.go)); n++; }
      h.m.count = n; h.m.instanceMatrix.needsUpdate = true; h.a.needsUpdate = true; }
  }
  // flocks wheel round an anchor that is left behind and set again as you travel
  fly(h, L, up, X, Zz, t) { const R = h.R || 200; if (!h.o || h.o.distanceTo(L) > R * 1.8) h.o = L.clone().normalize().multiplyScalar(this.r); const d = C.copy(h.o).normalize().clone(); this.side(d, D, E); const x = D.clone(), z = E.clone(); h.L.forEach((o, i) => { const w = h.v / (R * .6) * (h.pack ? 1 : o.i & 1 ? 1 : -1), a = (h.pack ? o.y * .9 + (o.i >> 3) * 2.1 : o.a) + t * w, r = R * (h.pack ? .55 + .08 * (o.i % 5) : .25 + .75 * o.y), c = Math.cos(a), s = Math.sin(a); A.copy(h.o).addScaledVector(x, c * r).addScaledVector(z, s * r).normalize(); E.copy(x).multiplyScalar(-s).addScaledVector(z, c).multiplyScalar(Math.sign(w)); E.addScaledVector(A, -E.dot(A)).normalize(); B.crossVectors(A, E); const y = Math.max(0, this.hgt(A)) * (h.hug ?? .6) + (h.y0 || 30) + (h.y1 || 60) * (o.a / 6.28) + (h.bob || 5) * Math.sin(t * .5 + o.ph); F.copy(A).multiplyScalar(this.r + y); M.makeBasis(B, A, E).scale(D.setScalar(o.s)); M.setPosition(F); h.m.setMatrixAt(i, M); h.a.setXYZ(i, o.ph, 5, 1); }); h.m.count = h.L.length; h.m.instanceMatrix.needsUpdate = true; h.a.needsUpdate = true; }

  // big fixed structures: gathered into clumps, so only those in view and above the horizon are drawn
  clumps(parts, mat, wrap) { const L = []; for (const g of parts) { g.computeBoundingSphere(); const s = g.boundingSphere, d = s.center.clone().normalize(), whole = s.radius > this.r; let q = whole ? L.find(q => q.whole) : L.find(q => !q.whole && q.d.angleTo(d) < .24); if (!q) L.push(q = { d, whole, l: [] }); q.l.push(g); } return L.map(q => { const m = new T.Mesh(wrap(q.l), mat), g = m.geometry; g.computeBoundingSphere(); const s = g.boundingSphere, b = q.d; m.frustumCulled = !q.whole; m.receiveShadow = true; m.layers.enable(1); this.g.add(m); let top = 0, rad = 0; const p = g.attributes.position; for (let i = 0; i < p.count; i += 7) { A.fromBufferAttribute(p, i); const l = A.length(); top = Math.max(top, l - this.r); rad = Math.max(rad, A.divideScalar(l).angleTo(b)); } void s; return { m, d: b, whole: q.whole, rad, over: Math.acos(this.r / (this.r + Math.max(1, top))) }; }); }
  // hush: another world is underfoot, so this one is only a disc in the sky
  // how finely the ball is drawn: 0 near, 1 from space, 2 when it is only a disc in another world's sky
  ballLod(p) { const cd = p.distanceTo(this.c), lv = this.hush || cd > this.r * 7 ? 2 : cd > this.r + 11000 ? 1 : 0; if (lv !== this.lv) { this.lv = lv; this.setLod?.(lv); } }
  showWorks() { if (!this.great) return; const hz = Math.acos(clamp(this.r / Math.max(this.cd, this.r + .5))), vis = !this.hush || this.cd < this.r + 6000; for (const q of this.great) q.m.visible = vis && (q.whole || this.cu0.angleTo(q.d) < hz + q.over + q.rad); const far = this.cd > this.r + 11000; if (far !== this.isFar) { this.isFar = far; if (far) this.ball.layers.disable(1); else this.ball.layers.enable(1); this.coarse?.(far); } }
  // is a cap of this planet, `rad` wide and centred on `c`, in view? (cu: camera direction, see: how far round it can see)
  seenCap(c, rad, h) { if (this.cu0.angleTo(c) > this.see + rad) return false; this.sp.center.copy(c).multiplyScalar(this.r + h * .3).add(this.c); this.sp.radius = this.r * rad * 1.05 + h; return this.fr.intersectsSphere(this.sp); }
  eye(cam, tall) { const cl = A.copy(cam.position).sub(this.c), cd = this.cd = cl.length(); this.rim.material.uniforms.uCl.value.copy(cl); this.cu0 = (this.cu0 || v3()).copy(cl).divideScalar(cd); this.see = Math.acos(clamp(this.r / Math.max(cd, this.r + .5))) + Math.acos(this.r / (this.r + tall)); this.fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
  heal() { }
}
