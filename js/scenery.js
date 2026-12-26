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
// small places far from town go into lists of their own, drawn only when near; RE swaps the lists while they are built
let RE = null; const re = d => RE && RE.get(d) || d;
// While a town is laid out on its nominal level, DR tells how far the real ground at a point stands above that level. A building is
// lifted as one piece (to its lowest corner, so no wall hangs in the air); anything else is lifted where it stands.
let DR = null; const lift = (x, z) => DR ? (cg ? cg.dy : DR(x, z)) : 0, up = o => { if (DR && !o.lf) { const dy = lift(o.x, o.z); o.y0 += dy; if (o.y1 !== undefined) o.y1 += dy; o.lf = 1; } return o; };
const push = (d, x, y, z, sx, sy, sz, ry, c, e0 = 0, e1 = 0, vary = 0) => { d = re(d); if (cg) cg.parts.push([d, d.length / 12]); col.set(c); const k = 1 + vary; if (rots.length) { [x, z] = spin(x, z); ry += ang(); } d.push(x, y + lift(x, z), z, sx, sy, sz, ry, col.r * k, col.g * k, col.b * k, e0, e1); };

// Building skin: windows, bands, fins, glass, or a glowing sign, chosen by aE.x; aE.y is a seed.
function facade(cyl) {
  const m = toon({ vertexColors: false, side: T.DoubleSide }, s => { Object.assign(s.uniforms, { uDmg, uDmgT, uDmgN });
    s.vertexShader = s.vertexShader.replace('void main() {', `uniform vec4 uDmg[${DMG}]; uniform int uDmgN; flat varying ivec4 vD0,vD1; attribute vec2 aE; flat varying vec2 vE; varying vec3 vL,vNo,vDm; void main() { vE=aE; { ivec4 a=ivec4(-1),b=ivec4(-1); int di=0; vec3 hs=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz))*.5; if(abs(instanceMatrix[0].z)>.01) hs.xz=vec2(length(hs.xz)); vec3 ce=instanceMatrix[3].xyz+vec3(0.,hs.y,0.); for(int i=0;i<uDmgN;i++){ vec4 g=uDmg[i]; if(g.w<=0.) continue; vec3 q=abs(g.xyz-ce)-hs; if(max(q.x,max(q.y,q.z))<g.w*1.6&&di<8){ if(di<4) a[di]=i; else b[di-4]=i; di++; } } vD0=a; vD1=b; }` + ' vDm=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vL=position*vDm; vNo=normal;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec4 uDmg[${DMG}]; uniform float uDmgT[${DMG}]; flat varying ivec4 vD0,vD1; flat varying vec2 vE; varying vec3 vL,vNo,vDm; vec3 glow_; float ho,heat;
      void bite(int i){ if(i<0) return; vec4 g=uDmg[i]; vec3 d=vWP-g.xyz; float n=texture2D(uNoise,(vWP.xz+vWP.y*vec2(.7,-.4))/(g.w*2.6)).b*.55+texture2D(uNoise,(vWP.zx-vWP.y*vec2(.3,.8))/(g.w*.9)).g*.35; float e=length(d)/g.w+(n-.42)*.75; if(e<ho){ ho=e; heat=exp(-(uTime-uDmgT[i])*.45); } }
      float h2(vec2 p){ return fract(sin(dot(p,vec2(12.7,78.2)))*4375.5); }
      void main() { glow_=vec3(0.); ho=9.; heat=0.; if(vD0.x>=0){ for(int j=0;j<4;j++){ bite(vD0[j]); bite(vD1[j]); } if(ho<1.) discard; }`).replace('#include <map_fragment>', /* glsl */`
      { vec3 b=diffuseColor.rgb; float st=floor(vE.x+.5), sd=fract(vE.y), gr=step(1.5,vE.y), far=length(vWP-cameraPosition);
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
          // a wall on the street: a small one is a house with a front door, a big one has shops or a lobby along the pavement
          float sm=${cyl ? '0.' : 'gr*step(vDm.y,14.5)*step(max(vDm.x,vDm.z),19.5)'}, lk=1.-smoothstep(110.,340.,far), dO=0., dU=0.;
          ${cyl ? '' : 'if(sm>.5){ float fc=abs(vNo.x)>.5?(vNo.x>0.?1.:3.):(vNo.z>0.?0.:2.); dO=step(abs(fc-floor(h2(vec2(sd*7.,3.))*4.)),.5); dU=u-(h2(vec2(sd,5.))-.5)*W*.8; }'}
          w*=step(mix(2.6,mix(4.5,.9,sm),gr),v)*step(v,vDm.y-1.6)*step(abs(u),W-.7)*(1.-dO*step(abs(dU),1.25)*step(v,2.7));
          float r=h2(c+sd*91.), sk=clamp(v/vDm.y,0.,1.); vec3 gl=mix(vec3(.10,.22,.36),mix(vec3(.25,.52,.72),uFogC,.35),sk*.8+.1); gl*=.86+.28*mix(.5,r,lod);
          gl+=vec3(.16,.2,.22)*step(.93,fract((u+v*.7)/38.+sd))*lod;
          // blinds half drawn, a sill under each window
          if(st<1.5){ float bl=h2(c*2.3+sd*11.), by=(f.y-lo.y)/(hi.y-lo.y); gl=mix(gl,vec3(.84,.81,.74)*(.72+.28*r),step(.5,bl)*step(1.-(bl-.5)*1.5,by)*.88*lod); b=mix(b,b*1.16,(1.-w)*lod*step(lo.y-.07,f.y)*step(f.y,lo.y)*step(lo.x-.04,f.x)*step(f.x,hi.x+.04)*step(2.6,v)); }
          float on=step(.52,h2(c*1.7+sd*37.)); vec3 lc=mix(vec3(1.,.70,.34),vec3(.65,.85,1.),step(.86,r));
          glow_=lc*w*mix(.24,on*(.6+.6*r),lod)*uNight*.95; b=mix(b,gl,w);
          if(uEnvK>.01&&far<3800.){ vec3 Vd=(vWP-cameraPosition)/far, Nw=normalize(vNo+(vec3(r,h2(c.yx+3.),h2(c+9.))-.5)*.05*lod); float fr=.16+.84*pow(clamp(1.-abs(dot(Vd,Nw)),0.,1.),3.); glow_+=textureLod(uEnv,reflect(Vd,Nw),.6+far/700.).rgb*fr*w*(st>3.5?.95:.75)*uEnvK*(1.-smoothstep(2600.,3800.,far)); }
          float ed=W-abs(u); b*=1.+.16*step(ed,.7)*lod; b*=.94+.12*texture2D(uNoise,vec2(u/19.+sd*3.,v/61.)).r;
          // weather: streaks run down from the roof line, damp climbs from the pavement
          { float sn=texture2D(uNoise,vec2(u/2.7+sd*7.,v/70.+sd)).g, tp=smoothstep(vDm.y-12.,vDm.y-.5,v); b*=1.-(.24*smoothstep(.42,.8,sn)*tp+.15*smoothstep(3.,.2,v)*(.5+sn))*(1.-w)*(1.-smoothstep(150.,500.,far)); }
          if(gr<.5) b=mix(b,b*.72,step(v,2.6)*(1.-w));
          else if(sm>.5){ float dr=dO*step(abs(dU),.52)*step(.16,v)*step(v,2.2), fm=dO*step(abs(dU),.66)*step(v,2.34); vec3 dc=.34+.3*cos(6.28*(sd*9.+vec3(0.,.33,.67)));
            b=mix(b,b*.78,step(v,.4)); b=mix(b,vec3(.92,.9,.86),fm*lk); b=mix(b,dc,dr*lk); b=mix(b,dc*.6,dr*lk*step(abs(abs(dU)-.26),.16)*step(abs(v-1.45),.42)); b=mix(b,vec3(.95,.82,.3),dr*step(abs(dU-.38),.04)*step(abs(v-1.1),.05)*lk); b=mix(b,vec3(.62,.62,.64),dO*step(abs(dU),1.)*step(v,.16)*lk);
            glow_+=vec3(1.,.74,.4)*dO*exp(-(dU*dU+(v-2.75)*(v-2.75))*3.5)*uNight*1.1; }
          else if(v<4.3){ vec3 wl=diffuseColor.rgb; float lob=step(1.5,st), nb=max(1.,floor(W*2./mix(5.4,7.4,lob))), bx=(u+W)/(W*2.)*nb, bi=floor(bx), bw=W*2./nb, du=(fract(bx)-.5)*bw, hs=h2(vec2(bi,sd*53.));
            vec3 sc=mix(.5+.42*cos(6.28*(hs*5.+vec3(0.,.33,.67))),vec3(.17,.19,.23),lob);
            float gls=step(abs(du),bw*.5-mix(.42,.16,lob))*step(mix(.5,.14,lob),v)*step(v,mix(3.,3.75,lob)), dr=mix(step(.45,h2(vec2(bi+3.,sd*17.)))*step(abs(du),1.)*step(v,2.5),step(abs(bi-floor(nb*.5)),.5)*step(abs(du),1.6)*step(v,3.),lob);
            float it=h2(floor(vec2(du/.55,v/.6))+bi*7.+sd); vec3 inr=(.5+.5*cos(6.28*(it*3.+vec3(0.,.33,.67))))*step(.45,it)*step(v,2.1)*step(.75,v)*(1.-lob);
            vec3 g0=mix(mix(vec3(.06,.09,.13),uFogC*.55,.3+.25*smoothstep(.5,3.,v)),inr*.55,.4*(1.-lob)), o=mix(wl*.8,g0,gls);
            o=mix(o,mix(vec3(.05,.07,.10),sc*.45,.5*(1.-lob)),dr); o=mix(o,vec3(.78),dr*max(step(.93,abs(du)/mix(1.,1.6,lob)),step(abs(du),.035)));
            float sg=step(3.12,v)*step(v,3.86)*step(abs(du),bw*.5-.15)*(1.-lob), aw=step(.55,h2(vec2(bi,sd)));
            vec3 sgc=mix(sc,vec3(.95),aw*step(.5,fract(du/.62))*step(v,3.5)); o=mix(o,sgc,sg); o=mix(o,vec3(.96),sg*(1.-aw)*step(3.34,v)*step(v,3.64)*step(abs(du),bw*.3)*step(.3,h2(vec2(floor(du/.2),bi+sd))));
            o=mix(o,vec3(.2,.22,.26),lob*step(3.75,v)*step(v,4.05)); o=mix(o,wl*.7,step(v,.28)*(1.-dr)); o=mix(o,wl*.9,step(4.05,v));
            b=mix(mix(wl*.8,g0,.55),o,lk); float op=step(.22,h2(vec2(bi,sd*5.+2.)));
            glow_+=mix(vec3(1.,.8,.52)*.3*step(.5,v)*step(v,3.),gls*(vec3(1.,.84,.6)*mix(.25+.5*op,.6,lob)+inr*.45*op)+sg*sgc*.5*op+dr*vec3(1.,.82,.55)*.35,lk)*uNight; }
          }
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
  const boxes = [], cyls = [], roofs = [], cones = [], lamps = [], groups = [], kits = { corner: [], rest: [], serv: [], stop: [], pcar: [] }, nearL = [[], [], [], []];
  const sbox = (x, y, z, w, h, d) => { const [X, Z] = spin(x, z); return own(solids.box(X, y, Z, w, h, d, ang()), boxes); };
  const own = (o, l) => { l = re(l); up(o); o.grp = cg; o.part = [l, l.length / 12 - 1]; if (cg) cg.solids.push(o); return o; };
  const build = (x, z, w, h, f) => { const [X, Z] = spin(x, z); cg = { parts: [], solids: [], x: X, z: Z, w, h, y: 1e9, hp: w * w * h, dmg: 0, dy: 0 }; if (DR) { const q = w * .45; cg.dy = Math.min(DR(X, Z), DR(X + q, Z + q), DR(X - q, Z + q), DR(X + q, Z - q), DR(X - q, Z - q)); } f(); cg.y = Math.min(...cg.parts.map(p => p[0][p[1] * 12 + 1])); groups.push(cg); cg = null; };
  const TINT = ['#f4efe4', '#e9d3b6', '#f0b48c', '#d98872', '#a9c4d6', '#7fa7c4', '#c9ccd6', '#8a93ab', '#f3d58e', '#b9d3c2', '#6c7fa3', '#e6a6a0'];
  const GL = { y: -1e9 }, atG = y => y <= GL.y + 1.2 ? 2 : 0; // marks a wall that stands on the street, so it gets doors and shop fronts
  const tower = (x, z, w, d, h, c, st, seed, y = 10) => { push(boxes, x, y, z, w, h, d, 0, c, st, seed + atG(y)); return sbox(x, y, z, w, h, d); };
  const drum = (x, z, w, h, c, st, seed, y = 10) => { push(cyls, x, y, z, w, h, w, 0, c, st, seed + (st ? atG(y) : 0)); const [X, Z] = spin(x, z); return own(solids.cyl(X, Z, w / 2, y, y + h), cyls); };
  const deco = (x, y, z, w, h, d, c) => push(boxes, x, y, z, w, h, d, 0, c, 0, 0);
  const roofKit = (x, y, z, w, d) => { const n = 1 + R() * 4 | 0; for (let i = 0; i < n; i++) { const a = 2 + R() * 4, b = 1.4 + R() * 2.4; deco(x + (R() - .5) * (w - a - 2), y, z + (R() - .5) * (d - a - 2), a, b, a, pick(R, ['#8b95a5', '#b4bcc6', '#6d7686'])); } if (R() < .3) { const tx = x + (R() - .5) * w * .5, tz = z + (R() - .5) * d * .5; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) deco(tx + a * 1.4, y, tz + b * 1.4, .3, 3.2, .3, '#6b4b3a'); push(cyls, tx, y + 3, tz, 4.4, 4.4, 4.4, 0, '#a8623f'); push(cones, tx, y + 7.4, tz, 5, 2, 5, 0, '#6b4b3a'); } };
  const house = (x, z, y, w, d, h, c, rc, ov = 2) => build(x, z, w, h, () => { tower(x, z, w, d, h, c, 1, R(), y); push(roofs, x, y + h, z, w + ov, 5 + R() * 2, d + Math.max(ov, 1.2), 0, rc || pick(R, ['#c9573f', '#8a5144', '#4f6b8f', '#d9824a', '#5f7f63'])); { const [X, Z] = spin(x, z); own(solids.pyr(X, Z, Math.min(w, d) / 2 + .8, y + h, 5, ang()), roofs); } deco(x + w * .28, y + h, z, 1.4, 5, 1.4, '#8a5f50'); });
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
    // street furniture, in clusters so a whole pavement costs a handful of draws. +z faces the road.
    corner: (() => { const B = (w, h, d) => new T.BoxGeometry(w, h, d), g = [part(new T.CylinderGeometry(.11, .16, 5.7, 6), '#3a4254', 0, 2.85, 0), part(B(.16, .16, 5.2), '#3a4254', 0, 5.5, 2.5), part(B(1.5, .3, .05), '#2f8a55', 0, 4.9, .14), part(B(.05, .3, 1.5), '#2f8a55', .14, 4.55, 0), part(B(.3, .44, .22), '#20242e', 0, 2.5, .2), part(B(.2, .16, .04), '#ff5a3c', 0, 2.6, .32), part(new T.CylinderGeometry(.27, .22, .95, 7), '#2f4d3a', -1.3, .48, .1), part(new T.CylinderGeometry(.29, .29, .08, 7), '#1d2a24', -1.3, .99, .1)];
      for (const z of [2.3, 4.6]) { g.push(part(B(.3, 1.05, .34), '#20242e', 0, 4.85, z)); [['#ff4a3a', .34], ['#ffb52e', 0], ['#3fe07a', -.34]].forEach(([c, y]) => g.push(part(B(.34, .2, .2), c, 0, 4.85 + y, z))); } return merge(g); })(),
    rest: (() => { const B = (w, h, d) => new T.BoxGeometry(w, h, d), wd = '#9a6a42', g = [part(B(1.9, .07, .5), wd, 0, .48, 0), part(B(1.9, .5, .07), wd, 0, .82, -.25, -.16), part(new T.CylinderGeometry(.27, .22, .95, 7), '#2f4d3a', 1.6, .48, 0), part(B(.95, .6, .95), '#a8a39a', -1.9, .3, 0), part(new T.IcosahedronGeometry(.56, 1), '#4f9a3f', -1.9, .95, 0), part(new T.IcosahedronGeometry(.2, 0), '#ff7fa8', -1.75, 1.36, .2), part(new T.IcosahedronGeometry(.17, 0), '#ffd23e', -2.1, 1.3, -.15)];
      for (const x of [-.8, .8]) g.push(part(B(.08, .48, .5), '#3a4254', x, .24, 0)); return merge(g); })(),
    serv: (() => { const B = (w, h, d) => new T.BoxGeometry(w, h, d), C = (r, r2, h, x, y, z, c) => part(new T.CylinderGeometry(r, r2, h, 7), c, x, y, z); return merge([C(.13, .17, .62, 0, .31, 0, '#d8402e'), part(new T.IcosahedronGeometry(.15, 0), '#d8402e', 0, .68, 0), part(B(.44, .1, .1), '#d8402e', 0, .44, 0), part(B(.5, .85, .46), '#2f5fb0', 1.5, .78, 0), part(B(.52, .16, .48), '#244a8c', 1.5, 1.24, 0), part(B(.4, .36, .4), '#2f5fb0', 1.5, .18, 0), part(B(.48, .95, .42), '#f2c230', 2.35, .5, 0), part(B(.4, .34, .04), '#20242e', 2.35, .68, .21), C(.04, .04, 2.5, -1.3, 1.25, 0, '#8a919c'), part(B(.5, .62, .04), '#f4f4f0', -1.3, 2.2, .04), part(B(.34, .2, .05), '#3f7fd0', -1.3, 2.3, .05), part(new T.CylinderGeometry(.45, .45, .03, 10), '#4a4e58', 3.6, .02, .3)]); })(),
    stop: (() => { const B = (w, h, d) => new T.BoxGeometry(w, h, d), g = [part(B(3.8, .09, 1.5), '#3a4254', 0, 2.5, 0), part(B(3.6, 1.7, .05), '#9fc4d8', 0, 1.45, -.68), part(B(.05, 1.9, 1.3), '#e85a3a', -1.85, 1.3, 0), part(B(.06, 1.2, .9), '#fff4d0', -1.82, 1.4, 0), part(B(2.2, .07, .42), '#9a6a42', .3, .48, -.4), part(new T.CylinderGeometry(.05, .05, 2.9, 6), '#8a919c', 2.5, 1.45, .5), part(B(.5, .5, .05), '#2f6fd0', 2.5, 2.65, .5), part(B(.3, .12, .06), '#f4f4f0', 2.5, 2.7, .5)];
      for (const [x, z] of [[-1.82, .68], [1.82, .68], [1.82, -.68], [-1.82, -.68]]) g.push(part(B(.07, 2.5, .07), '#3a4254', x, 1.25, z)); for (const x of [-.5, 1.1]) g.push(part(B(.07, .46, .36), '#3a4254', x, .23, -.4)); return merge(g); })(),
    pcar: (() => { const B = (w, h, d) => new T.BoxGeometry(w, h, d), g = [part(B(4.3, .5, 1.8), W, 0, .6, 0), part(B(4.34, .15, 1.84), '#2a2d36', 0, .3, 0), part(B(3.0, .12, 1.74), W, -.25, .9, 0), part(new T.CylinderGeometry(1.0, 1.5, .5, 4).rotateY(Math.PI / 4), '#232c3a', -.3, 1.2, 0, 0, 0, 0, 1.08, 1, .76), part(B(1.5, .05, 1.06), W, -.3, 1.47, 0), part(B(.06, .15, 1.5), '#fff2c8', 2.16, .68, 0), part(B(.06, .13, 1.5), '#d8402e', -2.16, .7, 0), part(B(.3, .07, 1.86), '#c9ced6', 2.1, .42, 0), part(B(.3, .07, 1.86), '#c9ced6', -2.1, .42, 0)];
      for (const x of [-1.38, 1.38]) for (const z of [-.84, .84]) { g.push(part(new T.CylinderGeometry(.33, .33, .22, 10).rotateX(Math.PI / 2), '#17181c', x, .33, z), part(new T.CylinderGeometry(.17, .17, .24, 6).rotateX(Math.PI / 2), '#aeb4be', x, .33, z)); } return merge(g); })(),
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

  buildCities({ drape: f => { DR = f; }, dr: (x, z) => DR ? DR(x, z) : 0, scene, world, solids: { box: (...a) => up(solids.box(...a)), cyl: (...a) => up(solids.cyl(...a)) }, flora, R, S, live, push, boxes, cyls, roofs, cones, lamps, tower, drum, deco, house, build, sbox, spin, pick, turned, roads, TINT, roofKit, GL, kits });
  landmarks({ scene, world, solids, flora, R, H, S, live, mesh, push, boxes, cyls, roofs, cones, tower, drum, deco, house, build, plain, own, pick, turned, sbox, GL, kits, local: on => { RE = on ? new Map([[boxes, nearL[0]], [cyls, nearL[1]], [roofs, nearL[2]], [cones, nearL[3]]]) : null; } });
  // --- a last look over everything built: nothing may stand in a carriageway or inside a wall ---
  { const C = 80, G = new Map(); for (const P of roads.plans) for (const e of P.edges) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], k = Math.floor((a[0] + b[0]) / 2 / C) * 8192 + Math.floor((a[1] + b[1]) / 2 / C), s = [a[0], a[1], b[0], b[1], e.hw]; G.has(k) ? G.get(k).push(s) : G.set(k, [s]); }
    const onRoad = (x, z, pad) => { const a = Math.floor(x / C), b = Math.floor(z / C); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = G.get((a + i) * 8192 + b + j); if (l) for (const s of l) { const dx = s[2] - s[0], dz = s[3] - s[1], t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1)); if (Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t) < s[4] - pad) return true; } } return false; };
    const inWall = (x, y, z, pad) => { const L = solids.near(x, z); if (L) for (const q of L) { if (q.off || q.lamp !== undefined || q.deck || q.leaf || q.t > 1 || y + 1 < q.y0 || y + 1 > q.y1) continue; if (q.t === 0) { let lx = x - q.x, lz = z - q.z; if (q.c !== undefined) { const a = lx * q.c - lz * q.s; lz = lx * q.s + lz * q.c; lx = a; } if (q.w > 2.5 && q.d > 2.5 && Math.abs(lx) < q.w / 2 - pad && Math.abs(lz) < q.d / 2 - pad) return true; } else if (q.r > 1.6 && (x - q.x) ** 2 + (z - q.z) ** 2 < (q.r - pad) ** 2) return true; } return false; };
    const gone = { buildings: 0, plants: 0, props: 0 }, zero = (d, o) => { d[o + 3] = d[o + 4] = d[o + 5] = 0; };
    // a building with a corner in the road goes, walls, roof and all
    for (const g of groups) { let bad = false; for (const q of g.solids) { if (bad || q.t !== 0 || q.w < 4 || q.y1 - q.y0 < 3 || q.y0 > H(q.x, q.z) + 3) continue; for (const [a, b] of [[0, 0], [.46, .46], [-.46, .46], [.46, -.46], [-.46, -.46], [0, .46], [0, -.46], [.46, 0], [-.46, 0]]) { const lx = a * q.w, lz = b * q.d; if (onRoad(q.c !== undefined ? q.x + lx * q.c + lz * q.s : q.x + lx, q.c !== undefined ? q.z - lx * q.s + lz * q.c : q.z + lz, -3.8)) { bad = true; break; } } }
      if (bad) { for (const [d, i] of g.parts) zero(d, i * 12); for (const q of g.solids) q.off = true; g.hp = 0; gone.buildings++; } }
    // lamps, signals, benches and parked cars
    for (const q of solids.list) if (q.lamp !== undefined && !q.off) { const d = q.kit || lamps, o = q.lamp * 12; if (inWall(q.x, d[o + 1], q.z, .1) || q.kit !== kits.pcar && onRoad(q.x, q.z, .5)) { zero(d, o); q.off = true; gone.props++; } }
    // trees and bushes
    { const F = flora.F, tall = F.kinds.map(k => (k.h || 0) > 2), bad = (k, x, y, z) => inWall(x, y, z, .3) || tall[k] && onRoad(x, z, .8); F.kinds.forEach((K, k) => { const d = K.d; for (let o = 0; o < d.length; o += 12) if (d[o + 3] && bad(k, d[o], d[o + 1], d[o + 2])) { zero(d, o); gone.plants++; } }); const a = F.a; for (let o = 0; o < a.length; o += 6) if (a[o + 3] && bad(a[o + 4], a[o], a[o + 1], a[o + 2])) a[o + 3] = 0; }
    S.tidied = gone; }
  { const fb = facade(false), fc = facade(true), fo = { tile: 720, farD: 30000, extra: true, height: 1 }; boxes.refs = field.add([box], fb, boxes, fo); cyls.refs = field.add([cylG], fc, cyls, fo); roofs.refs = field.add([roofG], solid, roofs, { ...fo, extra: false }); cones.refs = field.add([coneG], solid, cones, { ...fo, extra: false }); lamps.refs = field.add([G.lamp], plain, lamps, { farD: CFG.lite ? 260 : 420, height: 10, tile: 240, mirror: false, cast: !CFG.lite }); S.lamps = lamps; for (const k in kits) if (kits[k].length) kits[k].refs = field.add([G[k]], plain, kits[k], { farD: (CFG.lite ? 150 : 240) * (k === 'pcar' ? 1.5 : 1), height: 6, tile: 240, mirror: false, cast: !CFG.lite }); S.kits = kits; S.facade = fb; S.L = [[boxes, box, fb], [cyls, cylG, fc], [roofs, roofG, solid], [cones, coneG, solid]]; [[box, fb], [cylG, fc], [roofG, solid], [coneG, solid]].forEach(([g, m], i) => { const l = nearL[i]; if (!l.length) return; l.refs = field.add([g], m, l, { tile: 720, farD: CFG.lite ? 1200 : 2200, extra: i < 2, height: 1 }); S.L.push([l, g, m]); }); }
  S.update = (dt, t, p, pl) => { for (const f of live) f(dt, t, p, pl); }; return S;
}
