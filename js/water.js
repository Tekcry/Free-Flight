// The ocean: moving swell, a true mirror of the world, foam, and what it looks like from below.
import * as T from 'three';
import { U, BEND, FOG, v3, CFG } from './util.js';
import { HALF } from './gen.js';

const W = [[.82, .57, 74, .42, .9], [-.45, .89, 41, .24, .75], [.95, -.31, 23, .13, 1.1], [-.7, -.71, 14, .07, 1.3]]; // direction, length, height, pace
const WAVES = `vec4 swell(vec2 p,float t){ vec4 o=vec4(0.); float k,a,s,c; ${W.map(w => { const k = 6.2832 / w[2], om = Math.sqrt(9.8 * k) * w[4]; return `a=dot(p,vec2(${w[0].toFixed(3)},${w[1].toFixed(3)}))*${k.toFixed(5)}-t*${om.toFixed(4)}; s=sin(a); c=cos(a); o.x+=s*${w[3].toFixed(3)}; o.yz+=vec2(${w[0].toFixed(3)},${w[1].toFixed(3)})*c*${(k * w[3]).toFixed(5)}; o.w+=max(0.,s)*${w[3].toFixed(3)};`; }).join('\n')} return o; }`;
export const swellAt = (x, z, t) => { let h = 0; for (const w of W) { const k = 6.2832 / w[2]; h += Math.sin((x * w[0] + z * w[1]) * k - t * Math.sqrt(9.8 * k) * w[4]) * w[3]; } return h; };

export class Water {
  constructor(scene, world) {
    this.world = world; this.rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }); this.cam = new T.PerspectiveCamera(); this.cam.layers.set(1); this.cam.layers.enable(2); this.tm = new T.Matrix4(); this.k = { value: 0 }; this.on = true;
    const p = [0, 0, 0], ix = [], R = CFG.lite ? 80 : 150, S = CFG.lite ? 96 : 176; for (let i = 0; i < R; i++) { const r = 1.2 * Math.pow(46000 / 1.2, i / (R - 1)); for (let j = 0; j < S; j++) { const a = (j + (i & 1) * .5) / S * 6.283185307; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
    for (let j = 0; j < S; j++) { ix.push(0, 1 + (j + 1) % S, 1 + j); for (let i = 0; i < R - 1; i++) { const a = 1 + i * S + j, b = 1 + i * S + (j + 1) % S; ix.push(a, b, a + S, b, b + S, a + S); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    const m = this.m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, uniforms: { ...U, uH: world.tex.uH, uMir: { value: this.rt.texture }, uTM: { value: this.tm }, uMK: this.k },
      vertexShader: `varying vec3 vWP; varying vec4 vM; uniform float uTime; uniform mat4 uTM; ${BEND} ${WAVES} void main(){ vec4 w=modelMatrix*vec4(position,1.); float r=length(position.xz); w.y+=swell(w.xz,uTime).x*(1.-smoothstep(${CFG.lite ? '60.,260.' : '180.,700.'},r)); vWP=w.xyz; vec3 q=planet(w.xyz); vM=uTM*vec4(w.x,0.,w.z,1.); gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: /* glsl */`varying vec3 vWP; varying vec4 vM; uniform float uTime,uNight,uMK,uCloud; uniform vec2 uWindO; uniform sampler2D uNoise,uMir; uniform vec3 uSunC,uZen,uAmb,uJet,uPlayer; ${FOG} ${world.HT} ${WAVES}
      void main(){ vec2 P=vWP.xz; vec3 V=cameraPosition-vWP; float far=length(V); V/=far; float det=1.-smoothstep(200.,3500.,far), t=uTime;
        float dep=-hgt(P); vec4 a=texture2D(uNoise,P/97.+vec2(t*.010,t*.007)), b=texture2D(uNoise,P/43.-vec2(t*.016,-t*.010)), c=texture2D(uNoise,P/1300.+t*.0008), e4=texture2D(uNoise,P/11.+vec2(-t*.05,t*.04));
        vec4 sw=swell(P,t); float calm=smoothstep(.5,10.,dep)*(1.-smoothstep(500.,2500.,far));
        vec2 g=((a.rg-.5)*.30+(b.gr-.5)*.26+(e4.rg-.5)*.16*det)*(.45+.75*c.r); vec3 n=normalize(vec3(-sw.y*1.3*calm+g.x,1.,-sw.z*1.3*calm+g.y)); if(!gl_FrontFacing) n=-n;
        float cs=${CFG.lite ? 'texture2D(uNoise,(P-uWindO)/5200.).r' : 'texture2D(uNoise,(P-uWindO)/6100.).r*.68+texture2D(uNoise,(P-uWindO)/1500.).r*.32'}, sh=1.-.5*uCloud*smoothstep(.53,.60,cs); vec3 lit=uSunC*.27*sh+uAmb*.42;
        float d=dep+(a.r-.5)*3.; vec3 col=mix(vec3(.22,.85,.74),vec3(.02,.50,.62),smoothstep(1.,14.,d)); col=mix(col,vec3(.008,.20,.42),smoothstep(12.,70.,d)); col=mix(col,vec3(.006,.10,.28),smoothstep(100.,360.,d)); col*=.85+.3*c.g;
        col*=lit; float crest=clamp((sw.x+.25)*1.1,0.,1.)*calm; col+=vec3(.02,.42,.36)*uSunC*.16*sh*crest*pow(max(dot(-V,normalize(uSunDir*vec3(1.,.2,1.)))*.5+.5,0.),2.);
        vec3 Rf=reflect(-V,n); Rf.y=abs(Rf.y); float nv=max(dot(V,n),0.), fr=.03+.97*pow(clamp(1.-nv,0.,1.),5.); fr=mix(fr,.04+.6*pow(1.-max(V.y,0.),4.),smoothstep(900.,4000.,far));
        vec3 sky=mix(uFogC,uZen,smoothstep(.0,.55,Rf.y)); vec2 mu=vM.xy/vM.w+n.xz*vec2(.16,.10)*(1.-smoothstep(400.,4000.,far)*.75); vec3 mr=texture2D(uMir,clamp(mu,.002,.998)).rgb; vec3 refl=mix(sky,mr,uMK);
        float sp=max(dot(reflect(-V,n),uSunDir),0.); vec3 glint=uSunC*sh*(smoothstep(.988,.996,sp)*1.0+pow(max(sp,0.),90.)*.22)*(.35+.65*det);
        float foam=0.; if(dep<8.){ float e=dep+(b.r-.5)*2.6+sin(t*.7+a.r*7.)*.5; foam=max(smoothstep(.42,.2,e),smoothstep(.22,.07,abs(e-1.5+sin(t*.5)*.5))*smoothstep(.42,.55,b.g)); foam=max(foam,.7*smoothstep(.16,.05,abs(e-3.1+sin(t*.4+2.)*.6))*smoothstep(.5,.6,a.g)); }
        foam=max(foam,smoothstep(.40,.62,sw.w)*smoothstep(.50,.64,e4.g*.5+b.g*.5)*calm*det*.85); foam*=.75+.25*e4.r; foam*=1.-.85*smoothstep(1500.,1300.,distance(P,vec2(-8000.,-3050.)));
        vec3 jl=uPlayer-vWP; float jd=dot(jl,jl); vec3 jet=uJet*(18./(18.+jd))*(.5+3.*pow(max(dot(reflect(-V,n),normalize(jl)),0.),30.));
        if(gl_FrontFacing){ float al=mix(.42,.96,smoothstep(.5,22.,dep)); al=max(al,fr); col=mix(col,refl,fr); col+=glint+jet*.5; col=mix(col,vec3(1.)*(lit+.10),foam*.94); al=max(al,foam); gl_FragColor=vec4(haze(col,vWP),al); }
        else { // seen from below: a bright window straight up, mirror-dark at the edges
          float up=max(-V.y,0.), win=smoothstep(.62,.74,up+g.x*.8); vec3 deepc=uFogC*1.1; vec3 c2=mix(deepc,mix(uZen,uFogC+vec3(.4),.5)*1.2+uSunC*pow(max(dot(-V,uSunDir),0.),40.)*.8,win); c2+=uSunC*.12*smoothstep(.07,.0,abs(a.r-b.g)); gl_FragColor=vec4(haze(c2,vWP),.96); } }` })); m.frustumCulled = false; m.renderOrder = 1; m.layers.enable(1); scene.add(m);
    this.a = v3(); this.q = v3(); this.t = v3(); this.mt = new T.Matrix4(); this.im = new T.Matrix4(); this.pl = new T.Vector4(); this.v4 = new T.Vector4();
  }
  update(cam) { this.m.position.set(cam.position.x, 0, cam.position.z); }
  // draws the world upside down through the surface
  mirror(r, scene, cam, field, w, h, share) {
    const on = this.on && cam.position.y > .3 && cam.position.y < 1400 && this.world.waterNear(cam.position.x, cam.position.z, 900 + cam.position.y * 5); this.k.value += ((on ? 1 : 0) - this.k.value) * .12; if (!on) return;
    const W2 = Math.max(4, w * share | 0), H2 = Math.max(4, h * share | 0); if (this.rt.width !== W2 || this.rt.height !== H2) this.rt.setSize(W2, H2);
    const c = this.cam, m = this.mt.extractRotation(cam.matrixWorld), a = this.a.set(0, 0, -1).applyMatrix4(m), u = this.q.set(0, 1, 0).applyMatrix4(m); c.position.set(cam.position.x, -cam.position.y, cam.position.z); a.y *= -1; u.y *= -1; this.t.copy(c.position).add(a); c.up.copy(u); c.lookAt(this.t); c.updateMatrixWorld(true); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    this.tm.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // a flat world for this pass, and a near plane laid along the water so nothing below it is drawn
    const cv = U.uCurv.value; U.uCurv.value = 1e-9; field.update(c, 0, 1); const pl = this.pl.set(0, 1, 0, .15).applyMatrix4(this.im.copy(c.matrixWorldInverse).invert().transpose()), P = c.projectionMatrix.elements, V4 = this.v4.set((Math.sign(pl.x) + P[8]) / P[0], (Math.sign(pl.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]), sc = 2 / pl.dot(V4); P[2] = pl.x * sc; P[6] = pl.y * sc; P[10] = pl.z * sc + 1; P[14] = pl.w * sc;
    U.uMirror.value = 1; this.m.visible = false; const au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.render(scene, c); r.shadowMap.autoUpdate = au; this.m.visible = true; U.uMirror.value = 0; U.uCurv.value = cv;
  }
}

// A small cube picture of the surroundings, one side a frame, for glass, metal and wet roads.
export class Probe {
  constructor(size = CFG.lite ? 96 : 192) {
    this.rt = [0, 1].map(() => new T.WebGLCubeRenderTarget(size, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })); this.w = 0; this.f = 0; this.full = 0;
    this.cc = this.rt.map(rt => { const c = new T.CubeCamera(1.5, 60000, rt); return c; }); U.uEnv.value = this.rt[1].texture;
  }
  step(r, scene, pos, field, mesh) {
    const c = this.cc[this.w]; if (this.f === 0) { for (const q of this.cc) q.position.copy(pos); c.updateMatrixWorld(true); if (c.coordinateSystem !== r.coordinateSystem) for (const q of this.cc) { q.coordinateSystem = r.coordinateSystem; q.updateCoordinateSystem(); q.updateMatrixWorld(true); } for (const k of c.children) { k.layers.set(1); } }
    const cam = c.children[this.f]; cam.updateMatrixWorld(true); const wp = cam.position.clone(); cam.position.copy(pos); field.update(Object.assign(this.fake ||= {}, { position: pos, projectionMatrix: cam.projectionMatrix, matrixWorldInverse: cam.matrixWorldInverse }), 0, 2); cam.position.copy(wp);
    const au = r.shadowMap.autoUpdate, mv = mesh.visible; r.shadowMap.autoUpdate = false; mesh.visible = true; const t = this.rt[this.w].texture, gm = t.generateMipmaps; t.generateMipmaps = this.f === 5; r.setRenderTarget(this.rt[this.w], this.f); r.render(scene, cam); t.generateMipmaps = gm; r.shadowMap.autoUpdate = au; mesh.visible = mv;
    if (++this.f === 6) { this.f = 0; U.uEnv.value = this.rt[this.w].texture; this.w ^= 1; this.full++; U.uEnvK.value = 1; }
  }
}
