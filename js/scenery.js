// Everything standing on the land: city, trees, rocks, landmarks, traffic, boats, sky islands.
import * as T from 'three';
import { U, GUST, toon, part, merge, rng, noise, hash2, v3, clamp, ss, lerp, CFG } from './util.js';
import { B, HALF, ISLES, PYRAMIDS, RIVER } from './world.js';
import { buildCities } from './city.js';
import { swellAt } from './water.js';
import { landmarks } from './places.js';

export const DMG = 48, uDmg = { value: [...Array(DMG)].map(() => new T.Vector4(0, 0, 0, 0)) }, uDmgT = { value: new Float32Array(DMG).fill(-99) }, uDmgN = { value: 0 };
const rots = [], spin = (x, z) => { for (let i = rots.length - 1; i >= 0; i--) { const r = rots[i], dx = x - r[0], dz = z - r[1]; x = r[0] + dx * r[2] + dz * r[3]; z = r[1] - dx * r[3] + dz * r[2]; } return [x, z]; }, ang = () => { let a = 0; for (const r of rots) a += r[4]; return a; };
// everything pushed inside f is turned by a about (x, z)
const turned = (x, z, a, f) => { rots.push([x, z, Math.cos(a), Math.sin(a), a]); f(); rots.pop(); };
let cg = null; // the building being put up: every piece pushed while it is set belongs to it

const col = new T.Color(), pick = (r, a) => a[r() * a.length | 0];
const push = (d, x, y, z, sx, sy, sz, ry, c, e0 = 0, e1 = 0, vary = 0) => { if (cg) cg.parts.push([d, d.length / 12]); col.set(c); const k = 1 + vary; if (rots.length) { [x, z] = spin(x, z); ry += ang(); } d.push(x, y, z, sx, sy, sz, ry, col.r * k, col.g * k, col.b * k, e0, e1); };

// Building skin: windows, bands, fins, glass, or a glowing sign, chosen by aE.x; aE.y is a seed.
function facade(cyl) {
  const m = toon({ vertexColors: false, side: T.DoubleSide }, s => { Object.assign(s.uniforms, { uDmg, uDmgT, uDmgN });
    s.vertexShader = s.vertexShader.replace('void main() {', `uniform vec4 uDmg[${DMG}]; uniform int uDmgN; flat varying ivec4 vD0,vD1; attribute vec2 aE; flat varying vec2 vE; varying vec3 vL,vNo,vDm; void main() { vE=aE; { ivec4 a=ivec4(-1),b=ivec4(-1); int di=0; vec3 hs=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz))*.5; if(abs(instanceMatrix[0].z)>.01) hs.xz=vec2(length(hs.xz)); vec3 ce=instanceMatrix[3].xyz+vec3(0.,hs.y,0.); for(int i=0;i<uDmgN;i++){ vec4 g=uDmg[i]; if(g.w<=0.) continue; vec3 q=abs(g.xyz-ce)-hs; if(max(q.x,max(q.y,q.z))<g.w*1.6&&di<8){ if(di<4) a[di]=i; else b[di-4]=i; di++; } } vD0=a; vD1=b; }` + ' vDm=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vL=position*vDm; vNo=normal;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec4 uDmg[${DMG}]; uniform float uDmgT[${DMG}]; flat varying ivec4 vD0,vD1; flat varying vec2 vE; varying vec3 vL,vNo,vDm; vec3 glow_; float ho,heat;
      void bite(int i){ if(i<0) return; vec4 g=uDmg[i]; vec3 d=vWP-g.xyz; float n=texture2D(uNoise,(vWP.xz+vWP.y*vec2(.7,-.4))/(g.w*2.6)).b*.55+texture2D(uNoise,(vWP.zx-vWP.y*vec2(.3,.8))/(g.w*.9)).g*.35; float e=length(d)/g.w+(n-.42)*.75; if(e<ho){ ho=e; heat=exp(-(uTime-uDmgT[i])*.45); } }
      float h2(vec2 p){ return fract(sin(dot(p,vec2(12.7,78.2)))*4375.5); }
      void main() { glow_=vec3(0.); ho=9.; heat=0.; if(vD0.x>=0){ for(int j=0;j<4;j++){ bite(vD0[j]); bite(vD1[j]); } if(ho<1.) discard; }`).replace('#include <map_fragment>', /* glsl */`
      { vec3 b=diffuseColor.rgb; float st=floor(vE.x+.5), sd=vE.y, far=length(vWP-cameraPosition);
        ${cyl ? 'float u=atan(vL.x,vL.z)*vDm.x*.5, W=vDm.x*1.57;' : 'float u=abs(vNo.x)>.5?vL.z:vL.x, W=abs(vNo.x)>.5?vDm.z*.5:vDm.x*.5;'}
        float v=vL.y;
        if(vNo.y>.5){ ${cyl ? 'float ed=vDm.x*.5-length(vL.xz);' : 'float ed=min(vDm.x*.5-abs(vL.x),vDm.z*.5-abs(vL.z));'} b=mix(b*1.12,mix(b,vec3(.35,.37,.42),.55),step(.9,ed)); if(st>.5&&st<4.5) b*=1.-.12*step(.92,max(fract(vWP.x/5.),fract(vWP.z/5.))); }
        else if(st>4.5){ vec2 q=vec2(u/W,v/vDm.y); float k=floor(sd*4.); vec3 a=.5+.5*cos(6.28*(sd*3.+vec3(0.,.33,.67))), c2=.5+.5*cos(6.28*(sd*7.+.4+vec3(0.,.33,.67)));
          float m=k<1.?step(.5,fract(q.x*2.+q.y*3.-uTime*.4)):k<2.?step(length(vec2(q.x,(q.y-.5)*2.)),.55+.2*sin(uTime*2.+sd*9.)):k<3.?step(.5,fract(q.y*5.+uTime*.6)):step(fract(q.x*3.+uTime*.3+floor(q.y*4.)*.37),.6);
          b=mix(a,c2,m)*.8; glow_=b*(.25+1.3*uNight); }
        else if(st>.5){
          float cw=st<1.5?3.4:st<2.5?7.:st<3.5?2.6:4.2, ch=st<2.5?3.7:st<3.5?14.:3.9; vec2 g=vec2(u/cw+.5*step(1.,sd*0.),v/ch), c=floor(g), f=fract(g);
          vec2 fw=fwidth(g); float lod=1.-smoothstep(.25,.7,max(fw.x,fw.y));
          vec2 lo=st<1.5?vec2(.2,.26):st<2.5?vec2(-.1,.3):st<3.5?vec2(.24,.04):vec2(.05,.05), hi=st<1.5?vec2(.8,.82):st<2.5?vec2(1.1,.86):st<3.5?vec2(.80,.97):vec2(.95,.95);
          vec2 a=smoothstep(lo-fw,lo+fw*.2,f)*smoothstep(hi+fw,hi-fw*.2,f); float cov=(min(hi.x,1.)-max(lo.x,0.))*(hi.y-lo.y), w=mix(cov,a.x*a.y,lod);
          w*=step(2.6,v)*step(v,vDm.y-1.6)*step(abs(u),W-.7);
          float r=h2(c+sd*91.), sk=clamp(v/vDm.y,0.,1.); vec3 gl=mix(vec3(.10,.22,.36),mix(vec3(.25,.52,.72),uFogC,.35),sk*.8+.1); gl*=.86+.28*mix(.5,r,lod);
          gl+=vec3(.16,.2,.22)*step(.93,fract((u+v*.7)/38.+sd))*lod;
          float on=step(.52,h2(c*1.7+sd*37.)); vec3 lc=mix(vec3(1.,.70,.34),vec3(.65,.85,1.),step(.86,r));
          glow_=lc*w*mix(.24,on*(.6+.6*r),lod)*uNight*.95; b=mix(b,gl,w);
          if(uEnvK>.01&&far<3800.){ vec3 Vd=(vWP-cameraPosition)/far, Nw=normalize(vNo+(vec3(r,h2(c.yx+3.),h2(c+9.))-.5)*.05*lod); float fr=.16+.84*pow(clamp(1.-abs(dot(Vd,Nw)),0.,1.),3.); glow_+=textureLod(uEnv,reflect(Vd,Nw),.6+far/700.).rgb*fr*w*(st>3.5?.95:.75)*uEnvK*(1.-smoothstep(2600.,3800.,far)); }
          float ed=W-abs(u); b*=1.+.16*step(ed,.7)*lod; b*=.94+.12*texture2D(uNoise,vec2(u/19.+sd*3.,v/61.)).r; b=mix(b,b*.72,step(v,2.6)*(1.-w)); }
        if(!gl_FrontFacing){ float fl=fract(v/3.8); b=mix(vec3(.10,.10,.13),vec3(.34,.33,.35),step(.88,fl)); b=mix(b,vec3(.20,.19,.22),step(.94,fract(u/4.5))); glow_=vec3(1.,.62,.28)*step(.72,h2(floor(vec2(u/4.5,v/3.8))+sd*9.))*step(fl,.88)*.35; if(vNo.y>.5) glow_*=0.; }
        if(ho<1.7){ float ch=smoothstep(1.7,1.02,ho); b=mix(b,vec3(.05,.045,.05),ch*.85); glow_*=1.-ch; glow_+=vec3(2.6,.8,.12)*smoothstep(1.12,1.,ho)*heat*1.6; }
        diffuseColor.rgb=b; }`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glow_;');
  }); m.shadowSide = T.BackSide; return m;
}

export function buildScenery(scene, world, field, solids, flora, roads) {
  const R = rng(77), H = (x, z) => world.height(x, z);
  const box = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), cylG = new T.CylinderGeometry(.5, .5, 1, 28).translate(0, .5, 0), roofG = new T.ConeGeometry(.7071, 1, 4, 1).rotateY(Math.PI / 4).translate(0, .5, 0).toNonIndexed(), coneG = new T.ConeGeometry(.5, 1, 20).translate(0, .5, 0);
  roofG.computeVertexNormals();
  const plain = toon({ vertexColors: true }), solid = toon({});
  const boxes = [], cyls = [], roofs = [], cones = [], lamps = [], groups = [];
  const sbox = (x, y, z, w, h, d) => { const [X, Z] = spin(x, z); return own(solids.box(X, y, Z, w, h, d, ang()), boxes); };
  const own = (o, l) => { o.grp = cg; o.part = [l, l.length / 12 - 1]; if (cg) cg.solids.push(o); return o; };
  const build = (x, z, w, h, f) => { const [X, Z] = spin(x, z); cg = { parts: [], solids: [], x: X, z: Z, w, h, y: 1e9, hp: w * w * h, dmg: 0 }; f(); cg.y = Math.min(...cg.parts.map(p => p[0][p[1] * 12 + 1])); groups.push(cg); cg = null; };
  const TINT = ['#f4efe4', '#e9d3b6', '#f0b48c', '#d98872', '#a9c4d6', '#7fa7c4', '#c9ccd6', '#8a93ab', '#f3d58e', '#b9d3c2', '#6c7fa3', '#e6a6a0'];
  const tower = (x, z, w, d, h, c, st, seed, y = 10) => { push(boxes, x, y, z, w, h, d, 0, c, st, seed); return sbox(x, y, z, w, h, d); };
  const drum = (x, z, w, h, c, st, seed, y = 10) => { push(cyls, x, y, z, w, h, w, 0, c, st, seed); const [X, Z] = spin(x, z); return own(solids.cyl(X, Z, w / 2, y, y + h), cyls); };
  const deco = (x, y, z, w, h, d, c) => push(boxes, x, y, z, w, h, d, 0, c, 0, 0);
  const roofKit = (x, y, z, w, d) => { const n = 1 + R() * 4 | 0; for (let i = 0; i < n; i++) { const a = 2 + R() * 4, b = 1.4 + R() * 2.4; deco(x + (R() - .5) * (w - a - 2), y, z + (R() - .5) * (d - a - 2), a, b, a, pick(R, ['#8b95a5', '#b4bcc6', '#6d7686'])); } if (R() < .3) { const tx = x + (R() - .5) * w * .5, tz = z + (R() - .5) * d * .5; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) deco(tx + a * 1.4, y, tz + b * 1.4, .3, 3.2, .3, '#6b4b3a'); push(cyls, tx, y + 3, tz, 4.4, 4.4, 4.4, 0, '#a8623f'); push(cones, tx, y + 7.4, tz, 5, 2, 5, 0, '#6b4b3a'); } };
  const house = (x, z, y, w, d, h, c, rc) => build(x, z, w, h, () => { tower(x, z, w, d, h, c, 1, R(), y); push(roofs, x, y + h, z, w + 2, 5 + R() * 2, d + 2, 0, rc || pick(R, ['#c9573f', '#8a5144', '#4f6b8f', '#d9824a', '#5f7f63'])); { const [X, Z] = spin(x, z); own(solids.pyr(X, Z, Math.min(w, d) / 2 + .8, y + h, 5, ang()), roofs); } deco(x + w * .28, y + h, z, 1.4, 5, 1.4, '#8a5f50'); });
  // The Needle: the tall tower at the centre, with a launch deck to stand on
  { const c = '#eef3fa'; drum(60, 60, 78, 12, '#c7d2e2', 2, .3); drum(60, 60, 34, 250, c, 3, .1, 22); drum(60, 60, 64, 16, '#8fb4d8', 4, .6, 272); drum(60, 60, 78, 3, c, 0, 0, 288); drum(60, 60, 22, 70, c, 3, .8, 291); push(cyls, 60, 291, 60, 50, .02, 50, 0, '#ffd23e'); push(cyls, 60, 291.02, 60, 45, .02, 45, 0, '#3e4a60'); push(cones, 60, 361, 60, 16, 120, 16, 0, '#ff7a45');
    for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + .785; push(boxes, 60 + Math.cos(a) * 21, 22, 60 + Math.sin(a) * 21, 3, 250, 3, 0, '#8fa3bf', 0, 0); } }

  // suspension bridge from the city to Harbour Island
  { const red = '#e2603f', L0 = 1300, L1 = 3120, y = 30; const seg = 70; for (let z = L0; z < L1; z += seg) { const t = Math.min(ss(L0, L0 + 210, z + 35), ss(L1, L1 - 210, z + 35)), yy = lerp(9, y, t); push(boxes, 0, yy, z + seg / 2, 26, 3, seg + .5, 0, '#5a6274', 0, 0); solids.box(0, yy, z + seg / 2, 26, 3, seg); for (const s of [-1, 1]) push(boxes, s * 13, yy + 1, z + seg / 2, 1, 3.6, seg + .5, 0, red, 0, 0); }
    const tw = [1740, 2680]; for (const z of tw) { for (const s of [-1, 1]) { tower(s * 15.5, z, 7, 9, 255, red, 0, 0, -80); } for (const q of [70, 115, 165]) { push(boxes, 0, q, z, 26, 7, 6, 0, red, 0, 0); solids.box(0, q, z, 26, 7, 6); } }
    const cable = (z0, y0, z1, y1, sag) => { const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([lerp(z0, z1, t), lerp(y0, y1, t) - sag * 4 * t * (1 - t)]); } for (const s of [-1, 1]) { const c = new T.CatmullRomCurve3(pts.map(p => v3(s * 15.5, p[1], p[0]))), m = new T.Mesh(new T.TubeGeometry(c, 40, .9, 6), solid2); m.frustumCulled = false; scene.add(m); for (const p of pts) if (p[1] > y + 6) push(boxes, s * 14.5, y, p[0], .4, p[1] - y, .4, 0, red, 0, 0); } };
    const solid2 = toon({ color: red }); cable(1740, 172, 2680, 172, 128); cable(L0, 14, 1740, 172, 30); cable(2680, 172, L1, 14, 30); }
  // Harbour Island: lighthouse, stadium, homes
  { drum(-420, 3950, 16, 6, '#b8c0cc', 0, 0, H(-420, 3950)); for (let i = 0; i < 6; i++) drum(-420, 3950, 11 - i, 9, i % 2 ? '#e2503f' : '#fbf7ee', 0, 0, H(-420, 3950) + 6 + i * 9); drum(-420, 3950, 9, 1.4, '#39435a', 0, 0, H(-420, 3950) + 60); push(cyls, -420, H(-420, 3950) + 61.4, 3950, 4.6, 5, 4.6, 0, '#fff', 5, .9); push(cones, -420, H(-420, 3950) + 66.4, 3950, 7, 5, 7, 0, '#e2503f');
    for (let a = 0; a < 36; a++) { const t = a / 36 * 6.283, x = 180 + Math.cos(t) * 118, z = 3760 + Math.sin(t) * 88; tower(x, z, 20, 20, 26 + 7 * Math.sin(t * 3), a % 2 ? '#f1ede2' : '#4f8fd0', a % 2 ? 2 : 0, .4); } push(boxes, 180, 10, 3760, 120, .3, 78, 0, '#6fc24e'); }

  // --- shapes ---
  const ico = (r, d) => new T.IcosahedronGeometry(r, d), W = '#ffffff', bark = '#7a5236';
  const cone = (r, h, seg = 8) => new T.ConeGeometry(r, h, seg);
  const G = {
    lamp: merge([part(new T.CylinderGeometry(.09, .14, 7, 6), '#46506a', 0, 3.5, 0), part(new T.BoxGeometry(.14, .14, 2), '#46506a', 0, 7, .9), part(new T.BoxGeometry(.5, .16, 1), '#fff2c8', 0, 6.9, 1.6)]),
  };
  const live = [], S = { balloons: [], groups }; // things that move
  const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.frustumCulled = false; o.layers.enable(1); scene.add(o); return o; };

  // pyramids, temple columns, stone arches
  { for (const p of PYRAMIDS) { const steps = [], S = 16; for (let i = 0; i < S; i++) { const w = p.half * 2 * (1 - i / S), h = p.h / S; steps.push(part(new T.BoxGeometry(w, h, w), i === S - 1 ? '#ffd86b' : i % 2 ? '#e9c07a' : '#f2cd8a', p.x, 28 + h * (i + .5), p.z)); } const m = mesh(merge(steps), plain); m.castShadow = m.receiveShadow = true; solids.pyr(p.x, p.z, p.half, 28, p.h * 1.0); }
    const cols = []; for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { const x = 6250 + s * 26, z = 1500 + i * 24, y = H(x, z), h = R() < .25 ? 9 : 24; cols.push(part(new T.CylinderGeometry(3, 3.6, h, 12), '#f0d19a', x, y + h / 2, z), part(new T.BoxGeometry(9, 2.4, 9), '#e2bb7c', x, y + 1, z)); solids.cyl(x, z, 3.4, y, y + h); if (h > 9) cols.push(part(new T.BoxGeometry(9, 2.4, 9), '#e2bb7c', x, y + h + 1, z)); } const m = mesh(merge(cols), plain); m.castShadow = true; 
    const arch = []; let made = 0; for (let t = 0; t < 400 && made < 9; t++) { const x = 3800 + R() * 5200, z = -3000 - R() * 4500; if (world.biomeAt(x, z) !== B.CANYON) continue; const y = H(x, z); if (y > 60 || y < 10) continue; const r = 40 + R() * 45, a = R() * 3.14; made++; const g = new T.TorusGeometry(r, r * .2, 9, 22, Math.PI), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .12 * noise(p.getX(i) / 16, p.getY(i) / 16 + p.getZ(i) / 16); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 1.25, p.getZ(i) * (1.2 + .3 * k)); } g.computeVertexNormals(); arch.push(part(g, pick(R, ['#c9603a', '#d97a4c', '#b34f2c']), x, y - 6, z, 0, a, 0)); for (let q = 0; q <= 14; q++) { const u = q / 14 * Math.PI; solids.sph(x + Math.cos(a) * Math.cos(u) * r, y - 6 + Math.sin(u) * r * 1.25, z - Math.sin(a) * Math.cos(u) * r, r * .21); } } if (arch.length) { const k = mesh(merge(arch), plain); k.castShadow = true; } }

  // wind turbines on the meadow
  { const base = [], hubs = []; for (let i = 0; i < 33; i++) { const off = i > 8, x = off ? 1500 + ((i - 9) % 8) * 420 : -1500 + i * 420 + R() * 120, z = off ? 3500 + ((i - 9) / 8 | 0) * 430 : -2550 - R() * 420, y = off ? -4 : H(x, z); base.push(part(new T.CylinderGeometry(1.6, 3.2, 90, 12), '#fbfbf7', x, y + 45, z), ...(off ? [part(new T.CylinderGeometry(3.2, 5, 90, 10), '#d8a83a', x, y - 45, z)] : []), part(new T.BoxGeometry(5, 5, 11), '#e8ecf0', x, y + 91, z + 1)); solids.cyl(x, z, 2.6, y, y + 92); hubs.push([x, y + 91, z + 7.5, R() * 6]); } mesh(merge(base), plain).castShadow = true;
    const rot = new T.InstancedMesh(merge([0, 1, 2].map(i => part(new T.BoxGeometry(3.2, 44, .7).translate(0, 23, 0), i ? '#ffffff' : '#ff7a45', 0, 0, 0, 0, 0, i * 2.0944)).concat(part(new T.SphereGeometry(2.4, 10, 8), '#e8ecf0'))), plain, hubs.length); rot.frustumCulled = false; rot.castShadow = true; scene.add(rot); const M = new T.Matrix4();
    live.push((dt, t) => { hubs.forEach((h, i) => rot.setMatrixAt(i, M.makeRotationZ(t * 1.1 + h[3]).setPosition(h[0], h[1], h[2]))); rot.instanceMatrix.needsUpdate = true; }); }

  // the carrier
  {const x = -1500, z = 2900, P = [], bx = (w, h, d, c, X, Y, Z, hit = true) => { P.push(part(new T.BoxGeometry(w, h, d), c, x + X, Y + h / 2, z + Z)); if (hit) solids.box(x + X, Y, z + Z, w, h, d); };
    bx(64, 3, 300, '#59647a', 0, 17, 0); bx(40, 20, 280, '#727d92', 0, -3, 0); bx(16, 26, 44, '#8a94a8', 23, 20, 10); bx(10, 14, 22, '#a4adbd', 23, 46, 10); bx(1.2, 24, 1.2, '#dfe5ee', 23, 60, 10); for (let i = -5; i < 6; i++) bx(1.6, .1, 14, '#ffffff', -6, 20, i * 26, false); bx(1, .1, 290, '#ffd23e', 14, 20, 0, false); bx(1, .1, 290, '#ffd23e', -28, 20, 0, false);
    for (let i = 0; i < 5; i++) { const a = [part(cone(1.6, 14, 6), '#9aa6ba', 0, 2.2, 0, Math.PI / 2), part(new T.BoxGeometry(11, .3, 4), '#8794aa', 0, 2.1, -2), part(new T.BoxGeometry(.3, 3, 3), '#ff7a45', 1.4, 3.4, -5.4), part(new T.BoxGeometry(.3, 3, 3), '#ff7a45', -1.4, 3.4, -5.4)]; const g = merge(a); g.rotateY(.5); g.translate(x + 22, 20, z - 120 + i * 20); P.push(g); }
    mesh(merge(P), plain).castShadow = true; }

  // hot-air balloons over the desert and a blimp over the city
  { const pr = []; for (let i = 0; i <= 18; i++) { const t = i / 18 * Math.PI; pr.push(new T.Vector2(Math.max(.05, Math.sin(t) * 13 * (1 - .28 * ss(.55, 1, i / 18))), Math.cos(t) * 15)); } const env = c => { const g = new T.LatheGeometry(pr.reverse().map(p => p.clone()), 24).toNonIndexed(); pr.reverse(); const pg = part(g, c[0]), p = pg.attributes.position, k = pg.attributes.color, a = new T.Color(c[1]); for (let i = 0; i < p.count; i += 3) { const m = Math.atan2(p.getX(i) + p.getX(i + 1) + p.getX(i + 2), p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)); if (Math.floor((m + 3.15) / 6.3 * 12) % 2) for (let q = 0; q < 3; q++) k.setXYZ(i + q, a.r, a.g, a.b); } return merge([pg, part(new T.BoxGeometry(4, 3, 4), '#8a5a3c', 0, -23, 0), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(s => part(new T.CylinderGeometry(.1, .1, 9, 4), '#5c4030', s[0] * 1.9, -18, s[1] * 1.9))]); };
    const cs = [['#ff6b4a', '#ffe9c9'], ['#3f8fd0', '#ffffff'], ['#ffc845', '#e2503f'], ['#8a5fd0', '#ffd6f0'], ['#40b58a', '#fff3c4']], dbl = toon({ vertexColors: true, side: T.DoubleSide }); for (let i = 0; i < 14; i++) { const x = 4300 + R() * 3800, z = -900 + R() * 2900, y = H(x, z) + 90 + R() * 260, m = mesh(env(cs[i % 5]), dbl, x, y, z); const o = solids.sph(x, y, z, 13), b = { m, c: cs[i % 5][0], sw: 0, v: 0, pop: 0, y }; o.balloon = b; S.balloons.push(b); live.push((dt, t) => { if (b.pop) { b.v -= 9 * dt; m.position.y += b.v * dt; m.scale.set(.5, .8, .5); m.rotation.z += dt * .5; if (m.position.y < 0) m.visible = false; return; } b.v += (-b.sw * 1.2 - b.v * .5) * dt; b.sw += b.v * dt; m.position.y = y + Math.sin(t * .3 + i) * 3; m.rotation.set(b.sw, t * .03 + i, b.sw * .6); }); }
    const b = mesh(merge([part(new T.SphereGeometry(15, 28, 18), '#ff7a45', 0, 0, 0, 0, 0, 0, 1, 1, 3.4), part(new T.SphereGeometry(15.15, 28, 18, 0, 6.3, 1.25, .5), '#fff3e0', 0, 0, 0, 0, 0, 0, 1, 1, 3.4), part(new T.BoxGeometry(6, 5, 18), '#3e4a60', 0, -16, 4), ...[0, 1, 2, 3].map(i => part(new T.BoxGeometry(1, 16, 12), '#fff3e0', Math.sin(i * 1.571) * 11, Math.cos(i * 1.571) * 11, -42, 0, 0, -i * 1.571))]), plain); b.castShadow = true; live.push((dt, t) => { const a = t * .012; b.position.set(Math.cos(a) * 900, 430, Math.sin(a) * 900); b.rotation.y = -a; }); }

  // sky islands: land on them, water spilling off the edge
  { const P = [], falls = []; const isl = (x, y, z, r) => { const top = new T.CylinderGeometry(r, r * .93, r * .16, 26), under = new T.ConeGeometry(r * .93, r * 1.5, 18, 6), p = under.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .5 * noise(p.getX(i) / r * 3 + x, p.getY(i) / r * 3 + p.getZ(i) / r * 2); p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); } under.computeVertexNormals(); P.push(part(top, '#7ccb52', x, y - r * .08, z), part(under, '#b98a68', x, y - r * .16 - r * .75, z, Math.PI)); solids.cyl(x, z, r, y - r * .5, y); solids.sph(x, y - r * .75, z, r * .5);
      for (let i = 0; i < r / 4; i++) { const a = R() * 6.3, d = Math.sqrt(R()) * r * .84, s = .9 + R() * .9; if (d < r * .3) continue; flora.put(R() < .6 ? 'blossom' : 'oak', x + Math.cos(a) * d, y - .2, z + Math.sin(a) * d, s, pick(R, ['#ff9fb8', '#ffc0cf', '#9fe05a'])); } if (r > 60) { falls.push([x + r * .97, y, z, r]); P.push(part(new T.CylinderGeometry(r * .3, r * .3, .6, 20), '#49c8e6', x + r * .3, y + .1, z), part(new T.BoxGeometry(r * .7, .6, r * .16), '#49c8e6', x + r * .66, y + .1, z)); } };
    isl(-900, 1500, -700, 130); isl(-620, 1590, -520, 60); isl(-1080, 1640, -420, 44); isl(-1250, 1430, -900, 70); isl(-700, 1700, -1000, 36); isl(3300, 1750, 900, 110); isl(3520, 1830, 760, 40); isl(-4300, 1600, -900, 120); isl(-4080, 1700, -1080, 46);
    mesh(merge(P), plain).castShadow = true;
    const fm = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: U, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uSunC,uAmb; void main(){ float n=texture2D(uNoise,vec2(vU.x*.5,vU.y*1.4+uTime*.5)).g; float a=smoothstep(0.,.75,vU.y)*step(.42+.3*(1.-vU.y),n+.12)*smoothstep(0.,.1,vU.x)*smoothstep(1.,.9,vU.x); gl_FragColor=vec4(mix(vec3(.35,.8,.95),vec3(1.),step(.6,n))*(uSunC*.25+uAmb*.4),a*.9); }' });
    for (const [x, y, z, r] of falls) { const g = new T.PlaneGeometry(r * .17, 260).translate(0, -130, 0); for (const a of [Math.PI / 2, .9]) { const m = mesh(g, fm, x + 1, y, z); m.rotation.y = a; m.renderOrder = 3; } } }

  // volcano lava
  { const I = ISLES[1], m = new T.ShaderMaterial({ uniforms: U, vertexShader: `varying vec3 vWP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: 'varying vec3 vWP; uniform sampler2D uNoise; uniform float uTime; void main(){ float n=texture2D(uNoise,vWP.xz/160.+uTime*.004).b, k=texture2D(uNoise,vWP.xz/90.-uTime*.006).r; vec3 c=mix(vec3(2.6,.55,.06),vec3(.24,.05,.05),smoothstep(.3,.5,n*.7+k*.35)); gl_FragColor=vec4(mix(c,vec3(3.4,1.6,.3),smoothstep(.17,.08,n)),1.); }' }); mesh(new T.CircleGeometry(300, 40).rotateX(-Math.PI / 2), m, I.x, 585, I.z); }

  buildCities({ scene, world, solids, flora, R, S, live, push, boxes, cyls, roofs, cones, lamps, tower, drum, deco, house, build, sbox, spin, pick, turned, roads, TINT, roofKit });
  landmarks({ scene, world, solids, flora, R, H, S, live, mesh, push, boxes, cyls, roofs, cones, tower, drum, deco, house, build, plain, own, pick, turned, sbox });
  { const fb = facade(false), fc = facade(true), fo = { tile: 720, farD: 30000, extra: true, height: 1 }; boxes.refs = field.add([box], fb, boxes, fo); cyls.refs = field.add([cylG], fc, cyls, fo); roofs.refs = field.add([roofG], solid, roofs, { ...fo, extra: false }); cones.refs = field.add([coneG], solid, cones, { ...fo, extra: false }); lamps.refs = field.add([G.lamp], plain, lamps, { farD: CFG.lite ? 260 : 420, height: 10, tile: 240, mirror: false, cast: !CFG.lite }); S.lamps = lamps; S.facade = fb; S.L = [[boxes, box, fb], [cyls, cylG, fc], [roofs, roofG, solid], [cones, coneG, solid]]; }
  S.update = (dt, t, p, pl) => { for (const f of live) f(dt, t, p, pl); }; return S;
}
