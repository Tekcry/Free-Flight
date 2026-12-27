// The land: one baked height map drives the mesh, the colours, the physics and what grows where.
import * as T from 'three';
import { U, BEND, FOG, GUST, toon, clamp, v3, lerp, CFG } from './util.js';
import { N, CELL, HALF, B, bakeRows } from './gen.js';
export * from './gen.js';

const MAXC = 40, L = CFG.lite, hq = (s, t = '') => L ? t : s;
export class World {
  constructor() { this.H = new Float32Array(N * N); this.biome = new Uint8Array(N * N); this.grass = new Uint8Array(N * N); this.A = new Uint8Array(N * N * 4); this.M = new Uint8Array(N * N * 4); this.cr = []; this.crN = 0; this.uCr = { value: [...Array(MAXC)].map(() => new T.Vector4(0, 0, 0, 0)) }; this.uCrT = { value: new Float32Array(MAXC).fill(-99) }; this.uCrB = { value: new T.Vector4(0, 0, 0, 0) }; }
  put({ j0, H, bio, A, M }) { const o = j0 * N; this.H.set(H, o); this.biome.set(bio, o); this.A.set(A, o * 4); for (let i = 0; i < bio.length; i++) { this.M[(o + i) * 4 + 2] = M[i * 2]; this.M[(o + i) * 4 + 3] = M[i * 2 + 1]; this.grass[o + i] = A[i * 4 + 3]; } }
  async bake(progress) {
    const S = 80, jobs = []; for (let j = 0; j < N; j += S) jobs.push([j, Math.min(N, j + S)]); const total = jobs.length; let done = 0;
    const slowly = async () => { while (jobs.length) { this.put(bakeRows(...jobs.pop())); progress(++done / total); await new Promise(r => setTimeout(r)); } };
    const make = () => window.BAKE_SRC ? new Worker(URL.createObjectURL(new Blob([window.BAKE_SRC], { type: 'text/javascript' }))) : new Worker(new URL('./bake-worker.js', import.meta.url), { type: 'module' });
    try { await Promise.all([...Array(clamp((navigator.hardwareConcurrency || 4) - 1, 2, 8))].map(() => new Promise((ok, no) => { const w = make(); let job = null; const next = () => { job = jobs.pop(); if (!job) { w.terminate(); ok(); } else w.postMessage(job); }; w.onmessage = e => { this.put(e.data); progress(++done / total); next(); }; w.onerror = e => { if (job) jobs.push(job); w.terminate(); no(e); }; next(); }))); this.how = 'threads'; } catch { this.how = 'main'; }
    if (done < total) { await new Promise(r => setTimeout(r, 200)); jobs.length = 0; for (let j = 0; j < N; j += S) jobs.push([j, Math.min(N, j + S)]); done = 0; await slowly(); }
    const { H, A, M } = this; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, a = H[i ? k - 1 : k], b = H[i < N - 1 ? k + 1 : k], c = H[j ? k - N : k], d = H[j < N - 1 ? k + N : k]; const x = a - b, z = c - d, l = Math.hypot(x, 2 * CELL, z); M[k * 4] = (x / l * .5 + .5) * 255; M[k * 4 + 1] = (z / l * .5 + .5) * 255;
      // hollows go darker, ridges lighter
      if (i > 3 && j > 3 && i < N - 4 && j < N - 4 && this.biome[k] !== B.CITY) { const cv = (H[k - 4] + H[k + 4] + H[k - 4 * N] + H[k + 4 * N]) * .25 - H[k], ao = clamp(1 - cv * .012, .66, 1.16); A[k * 4] = Math.min(255, A[k * 4] * ao); A[k * 4 + 1] = Math.min(255, A[k * 4 + 1] * ao); A[k * 4 + 2] = Math.min(255, A[k * 4 + 2] * ao); } }
    const tex = (d, srgb) => { const t = new T.DataTexture(d, N, N); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = L ? 2 : 4; if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { t.onUpdate = null; t.source.data.data = null; }; return t; };
    const ht = new T.DataTexture(H, N, N, T.RedFormat, T.FloatType); ht.needsUpdate = true;
    this.tex = { uH: { value: ht }, uAlb: { value: tex(A, true) }, uMask: { value: tex(M) } }; this.A = this.M = null;
    // which 480 m squares hold any water, so reflections can be skipped inland
    this.wn = Math.ceil(N / 40); this.wetMap = new Uint8Array(this.wn ** 2); for (let k = 0; k < N * N; k += 3) if (H[k] < -1) this.wetMap[((k / N | 0) / 40 | 0) * this.wn + ((k % N) / 40 | 0)] = 1;
  }
  waterNear(x, z, r) { const n = this.wn, q = v => Math.floor((v + HALF) / 480); for (let j = q(z - r); j <= q(z + r); j++) for (let i = q(x - r); i <= q(x + r); i++) if (i < 0 || j < 0 || i >= n || j >= n || this.wetMap[j * n + i]) return true; return false; }
  base(x, z) { const { H } = this, u = clamp((x + HALF) / CELL - .5, 0, N - 1.001), v = clamp((z + HALF) / CELL - .5, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b; }
  dent(x, z) { let h = 0; const b = this.uCrB.value; if (this.crN && Math.abs(x - b.x) < b.z && Math.abs(z - b.y) < b.z) for (const c of this.uCr.value) { if (!c.z) continue; const dx = x - c.x, dz = z - c.y; if (dx * dx + dz * dz > c.z * c.z * 3.3) continue; const a = Math.atan2(dz, dx), r = c.z * (1 + .13 * Math.sin(a * 5 + c.x) + .09 * Math.sin(a * 9 + c.y)), t = Math.hypot(dx, dz) / r; h += c.w * (t < 1 ? -1 + 1.28 * t * t * t : .28 * Math.max(0, 1 - (t - 1) / .75) ** 2); } return h; }
  height(x, z) { return this.base(x, z) + (this.crN ? this.dent(x, z) : 0); }
  normal(x, z, o) { const e = this.crN ? 1 : 4; return o.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize(); }
  idx(x, z) { return clamp((z + HALF) / CELL | 0, 0, N - 1) * N + clamp((x + HALF) / CELL | 0, 0, N - 1); }
  biomeAt(x, z) { return this.biome[this.idx(x, z)]; }
  // punches a bowl in the ground; mesh, colour and physics all read the same list
  crater(x, z, r, depth) { const i = this.crN++ % MAXC, c = this.uCr.value; c[i].set(x, z, r, depth); this.uCrT.value[i] = U.uTime.value; let a = 1e9, b = 1e9, e = -1e9, f = -1e9; for (const q of c) if (q.z) { a = Math.min(a, q.x - q.z * 2); e = Math.max(e, q.x + q.z * 2); b = Math.min(b, q.y - q.z * 2); f = Math.max(f, q.y + q.z * 2); } this.uCrB.value.set((a + e) / 2, (b + f) / 2, Math.max(e - a, f - b) / 2, 1); }
  heal() { this.crN = 0; for (const c of this.uCr.value) c.set(0, 0, 0, 0); this.uCrB.value.set(0, 0, 0, 0); }

  build(scene) {
    const HT = `uniform highp sampler2D uH;
      float th(ivec2 i){return texelFetch(uH,clamp(i,ivec2(0),ivec2(${N - 1})),0).r;}
      float hgt(vec2 p){ vec2 u=(p+${HALF}.)/${CELL}.-.5; vec2 f=fract(u); ivec2 i=ivec2(floor(u)); return mix(mix(th(i),th(i+ivec2(1,0)),f.x),mix(th(i+ivec2(0,1)),th(i+1),f.x),f.y); }`;
    this.HT = HT; const cu = { uCr: this.uCr, uCrT: this.uCrT, uCrB: this.uCrB };
    const DENT = `uniform vec4 uCr[${MAXC}],uCrB; uniform float uCrT[${MAXC}];
      vec3 dent(vec2 p){ vec3 o=vec3(0.,0.,0.); if(uCrB.w<.5||abs(p.x-uCrB.x)>uCrB.z||abs(p.y-uCrB.y)>uCrB.z) return o; for(int i=0;i<${MAXC};i++){ vec4 c=uCr[i]; if(c.z<=0.) continue; vec2 d=p-c.xy; if(dot(d,d)>c.z*c.z*3.3) continue; float a=atan(d.y,d.x), r=c.z*(1.+.13*sin(a*5.+c.x)+.09*sin(a*9.+c.y)), t=length(d)/r;
        o.x+=c.w*(t<1.?-1.+1.28*t*t*t:.28*pow(max(0.,1.-(t-1.)/.75),2.)); o.y=max(o.y,smoothstep(1.7,.85,t)); o.z=max(o.z,smoothstep(.95,.1,t)*exp(-(uTime-uCrT[i])*.5)); } return o; }`;
    this.DENT = DENT; this.cu = cu;
    // nested rings of grid around the camera; edges morph to the coarser grid so there are no cracks
    const G = L ? 32 : 64, G2 = G / 2 - 1, grid = hole => { const p = [], ix = [], id = new Map(), V = (x, z) => { const k = x * 1000 + z; let i = id.get(k); if (i === undefined) { i = p.length / 3; p.push(x, 0, z); id.set(k, i); } return i; };
      for (let x = -G; x < G; x++) for (let z = -G; z < G; z++) { if (hole && x >= -G2 && x < G2 + 1 && z >= -G2 && z < G2 + 1) continue; const a = V(x, z), b = V(x, z + 1), c = V(x + 1, z + 1), d = V(x + 1, z); ix.push(a, b, d, b, c, d); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix); return g; };
    const mat = toon({}, s => {
      Object.assign(s.uniforms, this.tex, cu);
      s.vertexShader = s.vertexShader.replace('void main() {', HT + DENT + 'varying vec2 vDt; void main() {').replace('#include <begin_vertex>', `
        float S=modelMatrix[0][0]; vec2 cc=modelMatrix[3].xz, g=position.xz; vec2 w=g*S+cc;
        float m=max(abs(w.x-cameraPosition.x),abs(w.y-cameraPosition.z))/S, al=clamp((m-${(G * .72).toFixed(1)})/${(G * .19).toFixed(1)},0.,1.);
        g-=fract(g*.5)*2.*al; vec3 dt_=dent(g*S+cc); vDt=dt_.yz; vec3 transformed=vec3(g.x,(hgt(g*S+cc)+dt_.x)/S,g.y);`);
      s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform sampler2D uAlb,uMask; varying vec2 vDt; vec3 wetN; float wetK;
        void main() {`).replace('#include <map_fragment>', /* glsl */`
        vec2 P=vWP.xz; vec4 n1=texture2D(uNoise,P/310.), n2=texture2D(uNoise,P/37.), n3=${hq('texture2D(uNoise,P/7.3)', 'n2.gbra')}; float far=length(vWP-cameraPosition), nearK=1.-smoothstep(300.,1500.,far), close=1.-smoothstep(30.,170.,far);
        vec2 uv=(P+${HALF}.)/${N * CELL}., wv=uv+(n1.rg-.5)*.0012+(n2.rg-.5)*.0004;
        vec4 alb=texture2D(uAlb,wv), mk=texture2D(uMask,uv), mw=${hq('texture2D(uMask,wv)', 'mk')};
        vec3 tn; tn.xz=(mk.rg-.5)*2.; tn.y=sqrt(max(0.,1.-dot(tn.xz,tn.xz))); float ny=tn.y; wetK=0.;
        vec3 col=alb.rgb; float blot=n1.r*.6+n2.g*.4, sandy=(1.-smoothstep(.0,.15,alb.a))*smoothstep(.80,.92,ny)*(1.-smoothstep(.2,.6,mw.a));
        col*=1.+.10*(smoothstep(.5,.54,blot)-smoothstep(.45,.41,blot));
        // meadow: clumps, clover and bare soil close up
        col=mix(col,col*vec3(1.12,1.10,.72),alb.a*smoothstep(.52,.62,n1.g)*.55); col*=1.-.16*nearK*alb.a*smoothstep(.55,.72,n2.b); col*=1.+alb.a*close*.34*(n3.g-.5);
        col=mix(col,vec3(.24,.16,.10),alb.a*close*.6*smoothstep(.70,.78,n2.r*.7+n3.r*.3)*step(vWP.y,240.));
        float y=vWP.y+(n1.r-.5)*26.+(n2.r-.5)*6.;
        // red rock layers
        float band=fract(y/46.); vec3 st=mix(vec3(.62,.16,.07),vec3(.80,.36,.15),smoothstep(.28,.32,band)); st=mix(st,vec3(.93,.62,.34),smoothstep(.60,.64,band)); st=mix(st,vec3(.70,.24,.11),smoothstep(.78,.82,band)); st*=.9+.25*texture2D(uNoise,vec2(y/9.,(P.x+P.y)/160.)).g;
        float cliff=smoothstep(.80,.74,ny+(n2.g-.5)*.12); col=mix(col,st,mw.b*cliff);
        // bare stone on steep ground elsewhere, streaked down the face
        float str=${hq('texture2D(uNoise,P/140.+vec2(y/210.,-y/170.)).r*.6+texture2D(uNoise,P/52.+vec2(-y/90.,y/70.)).g*.4', 'texture2D(uNoise,P/90.+vec2(y/110.,-y/90.)).g')}; vec3 rock=mix(vec3(.21,.22,.30),vec3(.37,.38,.46),smoothstep(.40,.60,n1.g*.4+str*.6));
        rock=mix(rock,vec3(.16,.30,.15),smoothstep(.55,.70,n2.r*.5+n1.r*.5)*step(vWP.y,330.)*alb.a*.8);
        float steep=smoothstep(.76,.69,ny+(n2.g-.5)*.16)*(1.-mw.b)*step(3.,vWP.y); float icy=smoothstep(.6,.75,alb.b)*(1.-alb.a)*step(.0,vWP.y); col=mix(col,mix(rock,vec3(.30,.56,.74),icy),steep*(alb.a>.02||mw.a>.05?1.:icy>.5?.8:.55));
        float snow=mw.a*smoothstep(330.,372.,y+n1.g*110.)*smoothstep(.55,.64,ny+(n2.r-.5)*.1); col=mix(col,vec3(.90,.95,1.),snow);
        // ripples in sand and snow, small bumps elsewhere
        ${hq(`{ float rp=sin(dot(P,vec2(.72,.35))*1.9+n2.r*9.); float am=sandy*close*step(1.2,vWP.y); vec2 e=vec2(.35,0.); vec2 g3=vec2(texture2D(uNoise,(P+e.xy)/7.3).g-n3.g,texture2D(uNoise,(P+e.yx)/7.3).g-n3.g); tn.xz+=vec2(.72,.35)*rp*.20*am-g3*close*(1.1+2.2*steep+.5*alb.a); col*=1.+.05*rp*am;
          vec2 g2=vec2(texture2D(uNoise,(P+vec2(2.,0.))/37.).g-n2.g,texture2D(uNoise,(P+vec2(0.,2.))/37.).g-n2.g); tn.xz-=g2*nearK*(.5+2.6*max(steep,mw.b*cliff)); }`)}
        // wet sand at the waterline
        float wl=1.-smoothstep(.35,1.1,vWP.y+n2.r*.6); col*=mix(1.,.66,wl*step(-1.5,vWP.y)); wetK=wl*step(-.3,vWP.y)*.5;
        // blast damage: torn soil, cracks and a glowing middle
        if(vDt.x>.01){ float ck_=abs(texture2D(uNoise,P/26.+n3.rg*.05).r-.5), ck3=abs(texture2D(uNoise,P/15.+.37).r-.48), ck2=texture2D(uNoise,P/3.3).b, dk=vDt.x*(.75+.5*(n3.g-.5)); vec3 soil=mix(vec3(.17,.12,.10),vec3(.30,.23,.18),n3.r); if(mw.a>.5&&vWP.y>300.) soil=mix(soil,vec3(.34,.36,.45),.8); if(sandy>.5) soil=mix(soil,alb.rgb*.55,.7);
          col=mix(col,soil*(.7+.7*ck2),smoothstep(.25,.6,dk)); col*=1.-.75*max(smoothstep(.016,.004,ck_),smoothstep(.012,.003,ck3))*smoothstep(.02,.3,vDt.x); wetK*=1.-vDt.x; vec3 dx=dFdx(vWP), dy=dFdy(vWP); vec3 gn=normalize(cross(dx,dy)); gn*=sign(gn.y); tn=normalize(mix(tn,gn,smoothstep(.0,.2,vDt.x))); }
        wetN=normalize(tn); diffuseColor.rgb*=col;`)
        .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*tn);')
        .replace('#include <emissivemap_fragment>', `
        if(vDt.y>.01) totalEmissiveRadiance+=mix(vec3(1.6,.35,.05),vec3(2.6,1.4,.4),vDt.y)*smoothstep(.03,.004,min(abs(texture2D(uNoise,P/26.).r-.5),abs(texture2D(uNoise,P/15.+.37).r-.48)))*vDt.y*1.4;`)
        [L ? 'trim' : 'replace']('#include <opaque_fragment>', `if(wetK>.02&&uEnvK>.01&&far<1400.){ vec3 V=normalize(vWP-cameraPosition); float fr=.06+.94*pow(1.-max(-dot(V,wetN),0.),4.); vec3 rr=reflect(V,normalize(wetN+vec3(n3.g-.5,0.,n3.r-.5)*.05)); rr.y=abs(rr.y); outgoingLight+=textureLod(uEnv,rr,2.).rgb*fr*wetK*uEnvK*(1.-smoothstep(900.,1400.,far)); }
        #include <opaque_fragment>`);
    });
    this.rings = []; const g0 = grid(false), g1 = grid(true);
    for (let i = 0; i < 10; i++) { const m = new T.Mesh(i ? g1 : g0, mat); m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; if (i > 1) m.layers.enable(1); scene.add(m); this.rings.push(m); }

    // grass, flowers and seagrass that follow the player and read the ground from the same textures
    const carpet = (g, n, D, size, body, frag) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = Math.random() * D; o[i * 4 + 1] = Math.random() * D; o[i * 4 + 2] = .7 + Math.random() * .8; o[i * 4 + 3] = Math.random(); } g.setAttribute('aO', new T.InstancedBufferAttribute(o, 4)); g.instanceCount = n;
      const m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, ...this.tex, ...cu, uC: { value: v3() } }, vertexShader: `attribute vec4 aO; attribute vec2 aT; varying vec3 vC,vWP; varying vec2 vT; uniform vec3 uC,uSunC,uAmb,uPlayer,uSunDir; uniform float uTime; uniform vec4 uWind; uniform sampler2D uAlb,uNoise,uMask; ${BEND} ${GUST} ${HT} ${DENT}
        void main(){ vec2 b=aO.xy+floor((uC.xz-aO.xy)/${D}.+.5)*${D}.; float r=length(b-uC.xz), H0=hgt(b); vec3 dn=dent(b); vec4 alb=texture2D(uAlb,(b+${HALF}.)/${N * CELL}.); vec4 n=texture2D(uNoise,b/60.); vT=aT; float s; vec3 p;
          ${body}
          s*=(1.-smoothstep(${(D * .34).toFixed(1)},${(D * .48).toFixed(1)},r))*(1.-smoothstep(.1,.4,dn.y)); p=position*s*${size}; if(H0<-2.5) p.xz*=.42; float c=cos(aO.w*6.3), q=sin(aO.w*6.3); p.xz=mat2(c,q,-q,c)*p.xz;
          vec2 away=b-uPlayer.xz; float dl=length(away), push=smoothstep(7.,.5,dl)*smoothstep(9.,1.,uPlayer.y-H0); vec3 gu=gust(vec3(b.x,H0+1.,b.y)); float gl=min(1.6,length(gu.xz)); vec2 wind=vec2(sin(uTime*2.1+b.x*.12+b.y*.07),cos(uTime*1.7+b.y*.11))*.14*(H0<0.?2.:1.)+(H0<0.?vec2(0.):uWind.xy*(.07+.34*pow(.5+.5*sin(dot(b,uWind.xy)*.05-uTime*1.3+sin(b.x*.013+b.y*.017)*2.5),2.)))+gu.xz*.55+gl*vec2(sin(uTime*31.+b.x),cos(uTime*27.+b.y))*.12; vec2 off=(wind+away/max(dl,.1)*push*.6)*aT.x*aT.x*s*${size}; p.xz+=off; p.y-=dot(off,off)*.35;
          p.xz+=b; p.y+=H0+dn.x-.05; vWP=p; gl_Position=projectionMatrix*viewMatrix*vec4(planet(p),1.); if(s<.05) gl_Position=vec4(2.,2.,2.,1.); }`,
        fragmentShader: `varying vec3 vC,vWP; varying vec2 vT; ${FOG} void main(){ ${frag || ''} gl_FragColor=vec4(haze(vC,vWP),1.); }` })); m.frustumCulled = false; scene.add(m); return m; };
    { const p = [], c = []; for (let i = 0; i < 7; i++) { const a = i * 2.4, r = .1 + .05 * i, x = Math.cos(a) * r, z = Math.sin(a) * r, w = .045, dx = Math.sin(a) * w, dz = -Math.cos(a) * w, h = .5 + .32 * (i % 3) / 2, mx = x * 1.25, mz = z * 1.25, tx = x * 1.9, tz = z * 1.9; p.push(x - dx, 0, z - dz, x + dx, 0, z + dz, mx + dx * .8, h * .55, mz + dz * .8, x - dx, 0, z - dz, mx + dx * .8, h * .55, mz + dz * .8, mx - dx * .8, h * .55, mz - dz * .8, mx - dx * .8, h * .55, mz - dz * .8, mx + dx * .8, h * .55, mz + dz * .8, tx, h, tz); for (const t of [0, 0, .55, 0, .55, .55, .55, .55, 1]) c.push(t, i / 7); }
      const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('aT', new T.Float32BufferAttribute(c, 2)); if (L) g.setDrawRange(0, 36);
      this.tufts = carpet(g, L ? 10000 : 46000, L ? 96 : 150, L ? '1.5' : '1.25', `float gr=smoothstep(.35,.7,alb.a); if(H0<-2.5){ s=aO.z*(1.0+1.7*n.r)*smoothstep(-75.,-20.,H0)*smoothstep(.46,.56,n.r); vC=mix(vec3(.02,.16,.13),mix(vec3(.12,.46,.24),vec3(.34,.50,.16),n.g),aT.x)*(uSunC*.24*exp(H0/160.)+uAmb*.42*exp(H0/300.)); }
          else { s=aO.z*gr*(.34+.62*n.r)*smoothstep(1.2,4.5,distance(vec3(b.x,H0,b.y),cameraPosition)); vec3 gc=mix(alb.rgb,alb.rgb*vec3(1.35,1.2,.6),smoothstep(.45,.65,n.g)*.6); vC=gc*mix(.42,1.5,aT.x)*(.85+.3*aO.w)*(uSunC*.25+uAmb*.42)+uSunC*gc*.14*aT.x*pow(max(dot(normalize(vec3(b.x,H0,b.y)-cameraPosition),uSunDir),0.),4.); }`); }
    { // flowers: five petals and a stem
      const p = [], c = []; p.push(-.02, 0, 0, .02, 0, 0, 0, .5, 0); c.push(0, 0, 0, 0, .8, 0); for (let i = 0; i < 6; i++) { const a = i * 1.047, b = a + .8, r = .13; p.push(0, .5, 0, Math.cos(a) * r, .55, Math.sin(a) * r, Math.cos(b) * r, .55, Math.sin(b) * r); c.push(1, 1, 1, .6, 1, .6); }
      const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('aT', new T.Float32BufferAttribute(c, 2));
      this.blooms = carpet(g, L ? 2200 : 9000, L ? 96 : 150, '1.35', `s=aO.z*smoothstep(.5,.8,alb.a)*smoothstep(.53,.60,n.r)*(.5+.35*aO.w); float hu=fract(n.g*2.3+floor(aO.w*3.)*.21); vec3 fc=hu<.25?vec3(1.,.82,.18):hu<.45?vec3(1.,.36,.42):hu<.65?vec3(.98,.96,1.):hu<.82?vec3(.62,.40,1.):vec3(1.,.55,.16); vC=(aT.y<.1?vec3(.16,.42,.12):mix(fc,vec3(1.,.9,.4),step(.9,aT.y)))*(uSunC*.27+uAmb*.45);`); }
  }
  update(cam) {
    const p = cam.position; let s = L ? 1.5 : .75;
    this.rings.forEach((m, i) => { const q = 2 * s, x = Math.floor(p.x / q) * q, z = Math.floor(p.z / q) * q; m.matrix.set(s, 0, 0, x, 0, s, 0, 0, 0, 0, s, z, 0, 0, 0, 1); m.matrixWorld.copy(m.matrix); m.visible = s > 6 || p.y < 6000; s *= 2; });
    const lo = p.y - this.height(p.x, p.z) < 90; let gr = false; if (lo) { const R = (CFG.lite ? 50 : 76) + CELL, { grass: A, H } = this; for (let z = -R; z <= R && !gr; z += CELL) for (let x = -R; x <= R; x += CELL) { const i = clamp(Math.round((p.x + x + HALF) / CELL - .5), 0, N - 1), j = clamp(Math.round((p.z + z + HALF) / CELL - .5), 0, N - 1), k = j * N + i; if (A[k] > 64 || H[k] < -1.2 && H[k] > -82) { gr = true; break; } } } // on streets, sand, rock and snow there is no grass to draw: its blades would all be folded away in the shader, at full cost
    for (const m of [this.tufts, this.blooms]) { m.material.uniforms.uC.value.copy(p); m.visible = lo && gr && m.geometry.instanceCount > 0; } if (p.y < 0) this.blooms.visible = false;
  }
}
