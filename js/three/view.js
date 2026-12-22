/* DRIVER — 3D view. The game (physics, rules, 2D fallback) lives in js/game.js, this file only looks at it. */
import * as T from './lib/three.module.js';
import { buildCar, poseWheels, css } from './car.js';
import { makeEnv } from './env.js';
import { Track3D, liqU } from './track.js';
import { U, hash } from './surface.js';
import { Post } from './post.js';
const R = window.RIDER, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* light and air of each zone. sun = colour, power, direction. sky = drawn by the sky shader (kind) */
const AIR = {
  neon:    { kind: 0, sun: '#b9c6ff', p: 3.4, dir: [-.5, .75, .55], hemi: 5.5, ex: 1.25, fog: [700, 2900], bloom: .62, head: 1, dark: 1 },
  scrap:   { kind: 1, sun: '#ffd9a3', p: 3.8, dir: [-.62, .55, .5], hemi: 1.5, ex: 1.0, fog: [1100, 5200], bloom: .3, head: .3 },
  canyon:  { kind: 2, sun: '#ffd7a0', p: 4.4, dir: [-.6, .5, .55], hemi: 1.5, ex: .98, fog: [1200, 5200], bloom: .24, head: 0 },
  glacier: { kind: 3, sun: '#cfe4ff', p: 3.0, dir: [.35, .55, .7], hemi: 1.9, ex: 1.0, fog: [900, 4200], bloom: .32, head: .7 },
  magma:   { kind: 4, sun: '#ff9a5c', p: 2.8, dir: [.3, .6, .7], hemi: 2.2, ex: 1.12, fog: [700, 3000], bloom: .6, head: 1, dark: 1 },
  sky:     { kind: 5, sun: '#ffe9cf', p: 3.8, dir: [-.5, .7, .55], hemi: 1.7, ex: 1.0, fog: [1500, 6000], bloom: .28, head: 0 }
};
const PALX = { scrap: { sky: ['#4f83a6', '#e6c594'] }, canyon: { sky: ['#4f9fd0', '#f6d3a2'] }, glacier: { sky: ['#0e2b52', '#7fb4d0'] }, magma: { sky: ['#160606', '#6e1f0c'] }, sky: { sky: ['#1f78d4', '#ffb9a6'] } };

const SKY_FS = `varying vec3 d; uniform vec3 a0,b0,a1,b1,sun,sd,acc; uniform float k0,k1,mx,t,cx,pw;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ return n(p)*.5+n(p*2.03+7.)*.27+n(p*4.1+3.)*.15+n(p*8.3)*.08; }
vec3 sky(float kind,vec3 A,vec3 B){ vec3 v=normalize(d); float y=v.y*2.3+.13; vec3 c=mix(B,A,pow(clamp(y*2.9,0.,1.),.7)); float az=atan(v.x,-v.z); float s=max(0.,dot(v,sd)); int k=int(kind+.5);
 if(k==0){ c*=.8; vec2 g=v.xy*180./max(.2,-v.z); float st=step(.988,h(floor(g)))*smoothstep(.05,.35,y); c+=st*vec3(.9,.95,1.)*(.5+.5*sin(t*2.+h(floor(g))*40.)); float m=length(vec2(az+.35,y-.34)*vec2(1.,1.)); c+=mix(vec3(1.),acc,.35)*(smoothstep(.074,.07,m)*1.6*(.7+.4*fb(vec2(az,y)*22.)))+acc*.12*exp(-m*5.); c+=B*1.7*exp(-abs(y)*9.);
   for(int i=0;i<2;i++){ float f=float(i), W=20.+f*12., x=az*W+cx*(.0011+f*.0007)*W*.2; float id=floor(x); float H2=(.02+.24*h(vec2(id,3.+f))*h(vec2(id,9.)))*(1.1-f*.45); float in1=step(y,H2); vec2 q=vec2(fract(x)*7.,y*150.); float w=step(.8,h(floor(q)+id*7.))*step(.3,fract(q.x))*step(.35,fract(q.y)); vec3 bc=mix(B*.55,B*.22+vec3(.012,.014,.03),f)+w*mix(vec3(1.,.75,.4),acc,step(.7,h(vec2(id,1.))))*(.35+.35*f); c=mix(c,bc,in1*step(-.06,y)); } }
 else if(k==1){ float f=fb(vec2(az*3.+t*.004,y*8.)); c=mix(c,vec3(1.,.9,.74),smoothstep(.45,.8,f)*.55*smoothstep(-.02,.2,y)); c+=sun*pow(s,220.)*3.; c+=sun*pow(s,7.)*.35; }
 else if(k==2){ c+=sun*pow(s,900.)*14.+sun*pow(s,9.)*.3; float f=fb(vec2(az*2.4+t*.003,y*11.)); c=mix(c,vec3(1.1,1.02,.95),smoothstep(.52,.78,f)*.7*smoothstep(.05,.3,y)); for(int i=0;i<2;i++){ float q=float(i); float r=floor(fb(vec2(az*(3.+q*2.)+cx*(.00016+q*.0001)+q*9.,1.))*7.)/7.; float hh=.02+r*(.13-q*.04); c=mix(c,mix(vec3(.80,.47,.31),B,.55-q*.25),smoothstep(hh+.004,hh,y)); } }
 else if(k==3){ float g=step(.985,h(floor(v.xy*170./max(.2,-v.z))))*smoothstep(.12,.4,y); c+=g*.8; float w=fb(vec2(az*2.2+t*.02,t*.03)); for(int i=0;i<3;i++){ float q=float(i); float yy=.26+q*.09+.09*sin(az*3.+w*5.+q*2.+t*.1); float e=y-yy; float ray=.55+.45*n(vec2(az*46.+q*13.+w*8.,t*.35)); c+=mix(vec3(.1,1.,.62),vec3(.35,.35,1.),clamp(e*4.,0.,1.))*smoothstep(0.,.02,e)*exp(-max(0.,e)*11.)*ray*(.62-q*.14); }
   for(int i=0;i<2;i++){ float q=float(i); float x=az*(4.+q*3.)+cx*(.00016+q*.00012)+q*5.; float r=abs(fb(vec2(x,2.))-.5)*-2.+1.; float hh=r*r*(.24-q*.08)-.02; float sn=smoothstep(hh-.05,hh-.01,y+n(vec2(x*24.,y*60.))*.02); c=mix(c,mix(mix(vec3(.20,.32,.45),vec3(.72,.84,.93),sn),B,.55-q*.2),smoothstep(hh+.003,hh,y)); } }
 else if(k==4){ float f=fb(vec2(az*2.6+t*.012,y*6.-t*.01)); c=mix(c,vec3(.03,.014,.013),smoothstep(.35,.75,f)*.85); c+=vec3(1.,.24,.05)*exp(-max(0.,y)*8.)*(.35+.6*fb(vec2(az*5.,t*.08))); for(int i=0;i<2;i++){ float q=float(i); float x=az*(2.6+q*2.)+cx*(.00016+q*.0001)+q*3.; float cc=abs(fract(x)-.5); float hh=max(.0,.27-q*.1-cc*(.62)); hh=max(hh-step(cc,.045)*.03,fb(vec2(x*2.,3.))*.09); vec3 mc=mix(vec3(.075,.03,.026),B,.5-q*.25); float la=smoothstep(.012,.0,abs(cc-.05-.05*n(vec2(y*50.,floor(x)))))*step(y,hh); c=mix(c,mc+vec3(2.6,.6,.08)*la,smoothstep(hh+.003,hh,y)); } }
 else { c+=sun*pow(s,700.)*12.+sun*pow(s,6.)*.28; float f=fb(vec2(az*2.+t*.006,y*7.)); c=mix(c,vec3(1.12,1.06,1.05),smoothstep(.42,.72,f)*.85*smoothstep(-.4,.12,y)); float l=fb(vec2(az*4.+cx*.0002,y*10.+3.)); c=mix(c,mix(vec3(1.08,.98,.98),B,.35),smoothstep(.06,-.10,y+(l-.5)*.2)); }
 return c; }
void main(){ vec3 c=sky(k1,a1,b1); if(mx<.999) c=mix(sky(k0,a0,b0),c,mx); gl_FragColor=vec4(c*pw,1.); }`;

const tmpC = new T.Color(), V3 = T.Vector3;
class FX {                                                            // soft round sprites: dust, smoke, sparks, fire
  constructor(scene) {
    this.n = 900; this.i = 0; const g = this.g = new T.BufferGeometry(), n = this.n; this.P = new Float32Array(n * 3); this.C = new Float32Array(n * 4); this.S = new Float32Array(n * 2); this.d = Array.from({ length: n }, () => ({ l: 0 }));
    g.setAttribute('position', new T.BufferAttribute(this.P, 3)); g.setAttribute('c', new T.BufferAttribute(this.C, 4)); g.setAttribute('s', new T.BufferAttribute(this.S, 2)); g.boundingSphere = new T.Sphere(new V3(), 1e9);
    const mk = add => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, uniforms: this.u = this.u || { sc: { value: 1 } }, vertexShader: 'attribute vec4 c; attribute vec2 s; varying vec4 C; varying float K; uniform float sc; void main(){ C=c; K=s.y; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(420.,s.x*sc/-p.z); if(' + (add ? 'K<1.' : 'K>=1.') + ') gl_Position=vec4(2.,2.,2.,1.); }', fragmentShader: add ? 'varying vec4 C; varying float K; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float a=exp(-r*4.5)*(1.-r); gl_FragColor=vec4(C.rgb*a*C.a,1.); }' : 'varying vec4 C; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } varying float K; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); float m=n(q*2.4+C.a*9.)*.6+n(q*5.+3.)*.4; float a=smoothstep(1.,.25,r+m*.55)*C.a; if(a<.004) discard; gl_FragColor=vec4(C.rgb*(.75+.45*m-.25*q.y),a); }' });
    this.soft = new T.Points(g, mk(false)); this.glow = new T.Points(g, mk(true)); this.soft.renderOrder = 6; this.glow.renderOrder = 7; scene.add(this.soft, this.glow);
  }
  add(x, y, z, vx, vy, vz, o) { const p = this.d[this.i]; p.i = this.i; this.i = (this.i + 1) % this.n; Object.assign(p, { x, y, z, vx, vy, vz, g: 0, drag: .6, s0: 3, s1: 3, a: 1, floor: null, glow: false }, o); p.L = p.l; const c = tmpC.set(o.col || '#fff'); p.r = c.r * (o.k || 1); p.gn = c.g * (o.k || 1); p.b = c.b * (o.k || 1); }
  step(dt) { const P = this.P, C = this.C, S = this.S; this.d.forEach((p, i) => { if (p.l <= 0) { S[i * 2] = 0; C[i * 4 + 3] = 0; return; } p.l -= dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.floor != null && p.y < p.floor) { p.y = p.floor; p.vy = -p.vy * .4; p.vx *= .7; } const t = 1 - Math.max(0, p.l) / p.L; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; C[i * 4] = p.r; C[i * 4 + 1] = p.gn; C[i * 4 + 2] = p.b; C[i * 4 + 3] = p.a * (p.glow ? 1 - t * t : Math.min(1, t * 8) * (1 - t) * (1 - t * .3)); S[i * 2] = lerp(p.s0, p.s1, Math.sqrt(t)); S[i * 2 + 1] = p.glow ? 1 : 0; }); this.g.attributes.position.needsUpdate = this.g.attributes.c.needsUpdate = this.g.attributes.s.needsUpdate = true; }
  clear() { this.d.forEach(p => p.l = 0); }
}

const V = {
  ok: false, yaw: -.42, pitch: .2, quality: 1,
  init(G) {
    const c = document.createElement('canvas'); c.id = 'gl-canvas'; G.canvas.parentNode.insertBefore(c, G.canvas);
    let r; try { r = new T.WebGLRenderer({ canvas: c, antialias: false, powerPreference: 'high-performance' }); } catch (e) { c.remove(); return false; }
    this.G = G; this.c = c; this.r = r; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.toneMapping = T.NoToneMapping; r.info.autoReset = false;
    const s = this.s = new T.Scene(); this.cam = new T.PerspectiveCamera(30, 1, 8, 9000); this.post = new Post(r);
    this.skyM = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position.z=gl_Position.w*.99999; }', fragmentShader: SKY_FS, uniforms: { a0: { value: new T.Color() }, b0: { value: new T.Color() }, a1: { value: new T.Color() }, b1: { value: new T.Color() }, sun: { value: new T.Color() }, sd: { value: new V3() }, acc: { value: new T.Color() }, k0: { value: 0 }, k1: { value: 0 }, mx: { value: 1 }, t: { value: 0 }, cx: { value: 0 }, pw: { value: 1 } } });
    const sky = new T.Mesh(new T.SphereGeometry(100, 48, 32), this.skyM); sky.frustumCulled = false; sky.renderOrder = -10; s.add(sky);
    this.sun = new T.DirectionalLight('#fff', 2); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.normalBias = 1.1; this.sun.shadow.bias = -.0004; this.sun.shadow.radius = 3; Object.assign(this.sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 10, far: 2400 }); s.add(this.sun, this.sun.target);
    this.hemi = new T.HemisphereLight('#fff', '#444', 1); s.add(this.hemi);
    this.head = new T.SpotLight('#fff0cf', 0, 620, .5, .7, .55); s.add(this.head, this.head.target); this.boom = new T.PointLight('#ff9a4a', 0, 420, 1); s.add(this.boom);
    this.fx = new FX(s); this.deb = []; this.envs = {}; this.cars = {};
    // tail light ribbons
    this.tr = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); this.tr.frustumCulled = false; this.trP = new Float32Array(22 * 2 * 2 * 3); this.trC = new Float32Array(22 * 2 * 2 * 3); this.tr.geometry.setAttribute('position', new T.BufferAttribute(this.trP, 3)); this.tr.geometry.setAttribute('color', new T.BufferAttribute(this.trC, 3)); const ix = []; for (let b = 0; b < 2; b++) for (let i = 0; i < 21; i++) { const a = b * 44 + i * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); } this.tr.geometry.setIndex(ix); s.add(this.tr);
    // exhaust flame
    this.flame = new T.Mesh(new T.ConeGeometry(1, 1, 14, 6, true).translate(0, .5, 0).rotateZ(Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 q; uniform float t; void main(){ q=uv; vec3 p=position; float k=1.+.25*sin(p.x*9.+t*60.); p.yz*=k; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }', fragmentShader: 'varying vec2 q; void main(){ float a=1.-q.y; vec3 c=mix(vec3(3.,.7,.12),vec3(1.2,2.2,4.5),pow(a,3.)); gl_FragColor=vec4(c*a*a*1.3,1.); }' })); this.flame2 = this.flame.clone(); s.add(this.flame, this.flame2);
    this.weather = this.makeWeather(); s.add(this.weather);
    this.ghostM = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec3 n,v; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); v=-p.xyz; n=normalMatrix*normal; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec3 n,v; uniform float k; void main(){ float f=1.-abs(dot(normalize(n),normalize(v))); gl_FragColor=vec4(mix(vec3(.35,.75,1.),vec3(1.4),f*f),(.10+.75*f*f)*k); }' });
    this.ok = true; this.resize(); return true;
  },
  makeWeather() {
    const n = 420, g = new T.BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) a[i] = hash(i * 1.3); g.setAttribute('position', new T.BufferAttribute(a, 3)); g.boundingSphere = new T.Sphere(new V3(), 1e9);
    const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: new V3() }, k: { value: 0 }, sc: { value: 1 }, col: { value: new T.Color() } }, vertexShader: 'uniform float t,k,sc; uniform vec3 c; varying float A; void main(){ vec3 B=vec3(1100.,620.,760.); vec3 p=position*B; float s=fract(position.x*37.7); vec3 v=k<3.5?vec3(-60.+40.*s,-70.-60.*s,10.):vec3(-30.+30.*s,46.+60.*s,0.); if(k<2.5) v=vec3(-420.-260.*s,-6.,0.); p+=v*t; p.x+=sin(t*1.3+s*40.)*16.; p.y+=cos(t*.9+s*30.)*8.; vec3 q=c-B*.5; p=q+mod(p-q,B); p.z-=60.; vec4 e=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*e; gl_PointSize=clamp((k<3.5?4.4:3.2)*(.5+s)*sc/-e.z,1.,22.); A=.35+.65*s; vec3 l=abs((p-q)/B-.5)*2.; A*=1.-smoothstep(.8,1.,max(l.x,l.y)); }', fragmentShader: 'uniform vec3 col; uniform float k; varying float A; void main(){ float r=length(gl_PointCoord*2.-1.); if(r>1.) discard; gl_FragColor=vec4(col,(1.-r*r)*A*(k<2.5?.35:.95)); }' })); m.frustumCulled = false; m.renderOrder = 8; return m;
  },
  resize() {
    if (!this.ok) return; const G = this.G, d = Math.min(window.devicePixelRatio || 1, 1.5) * this.quality, W = G.W, H = G.H; this.r.setPixelRatio(1); this.r.setSize(Math.round(W * d), Math.round(H * d), false); this.post.size(Math.round(W * d), Math.round(H * d)); this.cam.aspect = W / H; this.cam.updateProjectionMatrix(); this.pxH = H * d;
  },
  palOf(z) { return Object.assign({}, R.zonePalette(z, this.G.theme()), { mtn: (this.G.theme() || {}).mtn }, PALX[z]); },
  car(bd) { let c = this.cars[bd.id]; if (!c) c = this.cars[bd.id] = buildCar(bd, R.CAR_MODELS[bd.model] || R.CAR_MODELS.rider); return c; },
  setWorld(W) { if (this.W === W) return; if (this.track) this.track.dispose(); this.W = W; this.track = new Track3D(R, z => this.palOf(z)); this.track.themeId = this.G.theme().id; this.s.add(this.track.g); this.reset(); this.fresh = true; },
  reset() { this.deb.forEach(d => d.o.removeFromParent()); this.deb = []; this.fx.clear(); if (this.me) this.me.removeFromParent(); this.me = null; this.wreck = null; this.last = null; },
  myCar(bd) { if (!this.me) { this.me = buildCar(bd, R.CAR_MODELS[bd.model] || R.CAR_MODELS.rider); this.me.bd = bd; this.s.add(this.me); } return this.me; },

  carZ(W, c) {                                                        // loops are corkscrews: drift to the entry lane, come out on the other one
    if (c.rail) { const t = clamp(c.rail.phi / (Math.PI * 2), 0, 1); return 17 - 34 * (t - Math.sin(t * 6.283) / 6.283 * .6); }
    for (const L of W.loops) { const d = c.x - L.cx; if (L.phase !== 2 && L.phase !== 3 && d <= 0 && d > -230) return 17 * sm(1 + d / 230); if (L.phase === 2 && d >= 0 && d < 230) return -17 * (1 - sm(d / 230)); }
    return 0;
  },

  /* S = { W, c (car state), pose, cam:{x,y,z}, t, shake, ghost, view:{yaw,pitch,...} } */
  draw(S) {
    const { W, c, pose, cam, t } = S, G = this.G, s = this.s, HH = G.H; this.setWorld(W); if (this.track.themeId !== G.theme().id) { this.W = null; this.setWorld(W); }
    const dt = this.last == null ? 0 : clamp(t - this.last, 0, .05); this.last = t; const rt = clamp((performance.now() - (this.lastR || performance.now())) / 1000, 0, .1); this.lastR = performance.now();
    // camera: same framing as the 2D game at the driving line, seen a little from behind and above
    const v = S.view || {}, yaw = v.yaw == null ? this.yaw : v.yaw, pit = v.pitch == null ? this.pitch : v.pitch, fov = v.fov || 30, dz = this.dz = (this.dz || 0) + ((c.dead && S.live && this.wreck && this.wreck.cause === 'crash' ? 1 : 0) - (this.dz || 0)) * (1 - Math.exp(-rt * 3.2)), z = cam.z * (v.zoom || 1.28 + dz * .75), D = HH / (2 * Math.tan(fov / 2 * Math.PI / 180) * z), tg = this._tg || (this._tg = new V3()); tg.set(lerp(cam.x, pose.x, dz * .8), lerp(-cam.y, -pose.y + 14, dz * .8), v.z || 0);
    const C = this.cam; if (C.fov !== fov) { C.fov = fov; C.updateProjectionMatrix(); } C.position.set(tg.x + Math.sin(yaw) * Math.cos(pit) * D, tg.y + Math.sin(pit) * D, tg.z + Math.cos(yaw) * Math.cos(pit) * D); const sh = (S.shake || 0) * 5; C.up.set(Math.sin(v.roll || 0), 1, 0); C.lookAt(tg.x + (hash(t * 991) - .5) * sh, tg.y + (hash(t * 577) - .5) * sh, tg.z); C.updateMatrixWorld();
    // zone light, crossfaded like the 2D palettes
    const zA = W.zoneAt(cam.x), zi = W.zones.indexOf(zA), zP = W.zones[zi - 1], mx = zP ? sm((cam.x - zA.x0 + 200) / 900) : 1, A = AIR[zA.id], B = zP ? AIR[zP.id] : A, pa = this.palOf(zA.id), pb = zP ? this.palOf(zP.id) : pa, mix = k => lerp(B[k] || 0, A[k] || 0, mx), u = this.skyM.uniforms;
    u.a0.value.set(pb.sky[0]); u.b0.value.set(pb.sky[1]); u.a1.value.set(pa.sky[0]); u.b1.value.set(pa.sky[1]); u.k0.value = B.kind; u.k1.value = A.kind; u.mx.value = mx; u.t.value = t; u.cx.value = cam.x; u.acc.value.set(pa.accent); const sc = u.sun.value.set(B.sun).lerp(tmpC.set(A.sun), mx);
    const sd = u.sd.value.set(...B.dir).lerp(new V3(...A.dir), mx).normalize(); u.pw.value = 1.05;
    const fog = U.uFog.value.set(pb.sky[1]).lerp(tmpC.set(pa.sky[1]), mx); if (zA.id === 'neon' && mx > .5) fog.multiplyScalar(1.6); liqU.uFog.value.copy(fog); U.uFogR.value.set(lerp(B.fog[0], A.fog[0], mx), lerp(B.fog[1], A.fog[1], mx)); if (v.clear) U.uFogR.value.multiplyScalar(2.4); liqU.uFogR.value.copy(U.uFogR.value); const mist = U.uMist.value.copy(fog).multiplyScalar(zA.id === 'sky' ? 1 : zA.id === 'glacier' ? .55 : .28); const base = -W.groundRef || 0; U.uMistY.value.set(tg.y - (zA.id === 'sky' ? 420 : 300), tg.y - 1000); U.uT.value = liqU.uT.value = t; U.uLine.value.set(pa.accent); this.flame.material.uniforms.t.value = t;
    // light. shadow camera follows in whole texels so the edges don't crawl
    const px = 840 / 2048, cx = Math.round((tg.x + 90) / px) * px, cy = Math.round(tg.y / px) * px; this.sun.color.copy(sc); this.sun.intensity = mix('p'); this.sun.target.position.set(cx, cy, 0); this.sun.position.set(cx + sd.x * 1100, cy + sd.y * 1100, sd.z * 1100); this.hemi.color.set(pa.sky[0]).lerp(tmpC.set(pa.sky[1]), .5).lerp(tmpC.set('#fff'), .25); this.hemi.groundColor.set(css(pa.fill)).lerp(tmpC.set('#777'), .3); this.hemi.intensity = mix('hemi');
    const ek = zA.id + (zA.id === 'neon' ? G.theme().id : ''); if (!this.envs[ek]) this.envs[ek] = makeEnv(this.r, pa.sky[0], pa.sky[1], css(pa.fill), A.sun, A.dark ? .45 : 1, A.dark ? pa.line : null); s.environment = this.envs[ek]; s.environmentIntensity = A.dark ? .85 : .75;
    // track
    const halfW = G.W / 2 / z, x0 = cam.x - halfW * 1.6 - 700, x1 = cam.x + halfW * 1.5 + 1900; this.track.sync(W, x0, x1, this.fresh || S.all); this.fresh = false; this.track.live(W, x0 + 500, x1, t, pa);
    // car
    const bd = S.bd || G.bikeDef(), m = this.myCar(bd); if (m.bd !== bd && !this.wreck) { m.removeFromParent(); this.me = null; return this.draw(S); }
    const cz = this.carZ(W, c), w = this.wreck; m.visible = !S.hideCar; m.position.set(pose.x, -pose.y, cz + (w ? w.z : 0)); m.rotation.set(w ? w.rx : 0, w ? w.ry : 0, -pose.a, 'ZYX'); m.scale.set(1, c.crushed ? .42 : 1, 1); poseWheels(m, c.wheels, R.CAR_MODELS[bd.model].r);
    if (w) { w.z += w.vz * dt; w.rx += w.wx * dt; w.ry += w.wy * dt; const k = Math.exp(-1.3 * dt); w.vz *= k; w.wx *= k; w.wy *= k; if (w.cause === 'crash' && Math.random() < dt * 26) this.fx.add(pose.x + 14, -pose.y + 4, m.position.z, 6, 34, 0, { col: '#2a2623', l: 1.7, s0: 16, s1: 70, a: .55, drag: .4 }); }
    const ca = Math.cos(pose.a), sa = Math.sin(pose.a), wp = (lx, ly) => [pose.x + lx * ca + ly * sa, -pose.y - lx * sa + ly * ca];
    // lights of the car
    this.head.intensity = c.dead ? 0 : mix('head') * 9; const hp = wp(c.len / 2 - 2, -8), ht = wp(260, -40); this.head.position.set(hp[0], hp[1], cz); this.head.target.position.set(ht[0], ht[1], cz);
    const hot = !c.dead && (c.nitro > 0 || c.boostT > 0), ex = wp(-c.len / 2 - .5, -14); for (const [f, dz] of [[this.flame, 5.6], [this.flame2, -5.6]]) { f.visible = hot && m.visible; if (hot) { const L = (c.nitro > 0 ? 34 : 20) * (.8 + Math.random() * .4); f.position.set(ex[0], ex[1], cz + dz); f.rotation.set(0, 0, -pose.a, 'ZYX'); f.scale.set(L, 2.6, 2.6); } }
    this.flash = (this.flash || 0) * Math.exp(-dt * 5); this.boom.intensity = this.flash * 90 + (hot ? 7 : 0); this.boom.position.set(hot && this.flash < .05 ? ex[0] - 14 : pose.x, (hot && this.flash < .05 ? ex[1] : -pose.y) + 12, cz + 26);
    // dust and sparks from the wheels
    if (!c.dead && c.contacts > 0 && dt > 0 && m.visible) for (const wh of c.wheels) { if (!wh.contact) continue; const sf = wh.surf, fast = Math.abs(wh.vt || 0) > 260 || wh.slip; if (!fast || Math.random() > dt * 60 * .5) continue; const p = wp(wh.lx, -20), loose = sf === 'sand' || sf === 'snow' || sf === 'dirt'; const col = sf === 'snow' || sf === 'ice' ? '#eef6fb' : sf === 'sand' ? '#dfa86c' : sf === 'dirt' ? '#8a7050' : sf === 'grass' ? '#93ad68' : zA.id === 'magma' ? '#4a3f3c' : '#8d93a2'; for (const sz of [1, -1]) this.fx.add(p[0], p[1] + 2, cz + sz * 11, -c.vx * .12 + (Math.random() - .5) * 20, 12 + Math.random() * (loose ? 46 : 16), sz * (6 + Math.random() * 22), { col, l: loose ? .9 : .5, s0: 5, s1: loose ? 34 : 18, a: loose ? .5 : .2, g: loose ? 30 : 0, drag: 1.6 }); }
    if (c.hullHit && !c.dead && Math.abs(c.vx) > 150 && dt > 0) { const p = wp(0, -20); for (let i = 0; i < 3; i++) this.fx.add(p[0] + (Math.random() - .5) * 40, p[1] + 1, cz + (Math.random() - .5) * 20, c.vx * .5 + Math.random() * 60, 40 + Math.random() * 130, (Math.random() - .5) * 140, { col: '#ffc35a', k: 5, glow: true, l: .4 + Math.random() * .3, s0: 5, s1: 2, g: 420, drag: .2 }); }
    // little bursts the 2D game spawns (coins, landings, smashes) become glowing or dusty sprites
    if (S.live) { const L = G.particles, seen = this.seen || (this.seen = new WeakSet()); for (const p of L) if (!seen.has(p)) { seen.add(p); if (p.g === .05) continue; tmpC.set(css(p.col)); const lum = tmpC.getHSL({}).s > .35; this.fx.add(p.x, -p.y, cz + (Math.random() - .5) * 26, p.vx * 60 + c.vx * .25, -p.vy * 60, (Math.random() - .5) * 130, { col: css(p.col), k: lum ? 2.6 : 1, glow: lum, l: p.life / 60 * 1.1, s0: lum ? 7 : 6, s1: lum ? 2 : 22, a: lum ? 1 : .35, g: p.g * 1500, drag: .5 }); } }
    this.fx.step(dt); this.debris(dt, W); this.trail(S, pose, cz, bd, hot);
    // ghost
    const gp = S.ghost; if (gp) { if (!this.gh || this.gh.bd !== bd) { if (this.gh) this.gh.removeFromParent(); this.gh = buildCar(bd, R.CAR_MODELS[bd.model]); this.gh.bd = bd; this.gh.traverse(o => { if (o.isMesh) { o.material = this.ghostM; o.castShadow = o.receiveShadow = false; } }); s.add(this.gh); } this.gh.visible = true; this.gh.position.set(gp.x, -gp.y, 0); this.gh.rotation.z = -gp.a; poseWheels(this.gh, null, R.CAR_MODELS[bd.model].r); this.ghostM.uniforms.k.value = gp.end ? .35 : .8; } else if (this.gh) this.gh.visible = false;
    // weather + sprites need the pixel height
    const we = this.weather.material.uniforms, wk = zA.id === 'glacier' ? 3 : zA.id === 'magma' ? 4 : zA.id === 'canyon' ? 2 : 0; this.weather.visible = wk > 0; we.k.value = wk; we.t.value = t; we.c.value.set(tg.x, tg.y, 40); we.col.value.set(wk === 4 ? '#ff8a3a' : wk === 2 ? '#ffd9a8' : '#ffffff').multiplyScalar(wk === 4 ? 3 : 1); we.sc.value = this.fx.u.sc.value = this.pxH / (2 * Math.tan(fov / 2 * Math.PI / 180));
    // picture
    const o = this.post.out.uniforms, sp = Math.hypot(c.vx, c.vy) / c.vmax; o.ex.value = mix('ex'); o.bl.value = mix('bloom'); this.sp = lerp(this.sp || 0, c.dead ? 0 : clamp((sp - .92) * 1.1, 0, .5) + (c.nitro > 0 ? .7 : 0), .1); o.sp.value = v.noBlur ? 0 : this.sp; this.ca = (this.ca || 0) * Math.exp(-rt * 3); o.ca.value = this.ca; this.wf = (this.wf || 0) * Math.exp(-rt * 9); o.fl.value = this.wf; const sp2 = new V3(pose.x, -pose.y, 0).project(C); o.ce.value.set(sp2.x * .5 + .5, sp2.y * .5 + .5);
    this.r.info.reset(); this.post.render(s, C);
  },
  trail(S, pose, cz, bd, hot) {
    const tr = S.trail || [], P = this.trP, CC = this.trC, n = tr.length, c = S.c; this.tr.visible = n > 1; if (n < 2) return; tmpC.set(hot ? '#ff8a30' : '#ff2f2f'); const pts = tr.slice(-21); pts.push({ x: pose.x - Math.cos(pose.a) * (c.len / 2 - 1) - Math.sin(pose.a) * -2, y: pose.y - Math.sin(pose.a) * (c.len / 2 - 1) + 6 }); while (pts.length < 22) pts.unshift(pts[0]);
    for (let b = 0; b < 2; b++) for (let i = 0; i < 22; i++) { const k = i / 21, w = .5 + 1.7 * k, a = (b * 44 + i * 2) * 3, p = pts[i], z = cz + (b ? 9 : -9), f = k * k * (hot ? 2.2 : 1.1); P[a] = P[a + 3] = p.x; P[a + 1] = -p.y + 7 + w * .5; P[a + 4] = -p.y + 7 - w * .5; P[a + 2] = z; P[a + 5] = z + .8; for (const q of [0, 3]) { CC[a + q] = tmpC.r * f; CC[a + q + 1] = tmpC.g * f; CC[a + q + 2] = tmpC.b * f; } }
    this.tr.geometry.attributes.position.needsUpdate = this.tr.geometry.attributes.color.needsUpdate = true;
  },

  project(x, y, W, H) { const p = (this._pv || (this._pv = new V3())).set(x, -y, 0).project(this.cam); return { x: (p.x * .5 + .5) * W, y: (.5 - p.y * .5) * H }; },

  // ---------------------------------------------------------------- crash: the car really comes apart
  crash(c, cause) {
    const m = this.me; if (!m) return; const hard = cause !== 'gap' && cause !== 'water' && cause !== 'lava', fx = this.fx, z = m.position.z; this.wreck = { cause: hard ? 'crash' : cause, z: 0, rx: 0, ry: 0, vz: hard ? 26 + Math.random() * 40 : 0, wx: hard ? (Math.random() < .5 ? -1 : 1) * (2.4 + Math.random() * 3) : .8, wy: (Math.random() - .5) * 2.6 };
    if (!hard) return;
    this.flash = 1; this.wf = .55; this.ca = 1; m.updateMatrixWorld(true);
    const names = Object.keys(m.parts).filter(k => !m.parts[k].gone), sp = Math.hypot(c.vx, c.vy), wheels = names.filter(k => k.startsWith('wheel')); let keepWheel = 1 + Math.floor(Math.random() * 2);
    for (const k of names) { if (k.startsWith('wheel')) { if (keepWheel-- > 0) continue; } else if (Math.random() < .12) continue; this.tear(m, m.parts[k], c, sp); }
    if (m.glass) { m.glass.visible = false; for (let i = 0; i < 46; i++) this.shard(c, m, i); }
    for (let i = 0; i < 70; i++) fx.add(c.x + (Math.random() - .5) * 30, -c.y + (Math.random() - .3) * 20, z + (Math.random() - .5) * 20, c.vx * .5 + (Math.random() - .3) * 420, Math.random() * 380, (Math.random() - .5) * 460, { col: Math.random() < .5 ? '#ffb84a' : '#fff1c0', k: 7, glow: true, l: .5 + Math.random() * .9, s0: 6, s1: 2, g: 520, drag: .3, floor: -c.y - 16 });
    for (let i = 0; i < 16; i++) fx.add(c.x + (Math.random() - .5) * 26, -c.y + Math.random() * 10, z + (Math.random() - .5) * 26, c.vx * .2 + (Math.random() - .5) * 150, 20 + Math.random() * 90, (Math.random() - .5) * 150, { col: '#ff7a22', k: 3.4, glow: true, l: .3 + Math.random() * .3, s0: 30, s1: 74, drag: 2.6 });
    for (let i = 0; i < 20; i++) fx.add(c.x + (Math.random() - .5) * 34, -c.y + Math.random() * 14, z + (Math.random() - .5) * 34, c.vx * .16 + (Math.random() - .5) * 110, 26 + Math.random() * 60, (Math.random() - .5) * 110, { col: i % 3 ? '#4a4542' : '#8a8078', l: 1.2 + Math.random() * 1.4, s0: 24, s1: 105, a: .62, drag: 1.7 });
  },
  tear(m, o, c, sp) {
    const w = new T.Group(), wp = new V3(), wq = new T.Quaternion(), ws = new V3(); let ctr = new V3();
    if (o.isMesh) { o.geometry.computeBoundingBox(); o.geometry.boundingBox.getCenter(ctr); } const q = o.isMesh ? ctr.clone() : new V3(); o.localToWorld(q); o.matrixWorld.decompose(wp, wq, ws);
    const cl = o.clone(); cl.position.copy(ctr).multiplyScalar(-1); cl.quaternion.identity(); cl.scale.copy(ws); if (o.isMesh) cl.position.multiply(ws); w.add(cl); w.position.copy(q); w.quaternion.copy(wq); this.s.add(w); o.visible = false; o.gone = true;
    const out = q.clone().sub(m.position).normalize(), k = 90 + sp * .28;
    this.deb.push({ o: w, r: o.name === '' && o.spin ? 7 : 3.4, wheel: !!o.spin, v: new V3(c.vx * (.45 + Math.random() * .6) + out.x * k * .7, -c.vy * .3 + 70 + Math.random() * 190 + out.y * k * .6, out.z * k * (.6 + Math.random() * .8) + (Math.random() - .5) * 60), w: new V3((Math.random() - .5) * 16, (Math.random() - .5) * 12, (Math.random() - .5) * 18), t: 0 });
  },
  shard(c, m, i) { const s = 1 + Math.random() * 2.6, g = SHG[i % 4], o = new T.Mesh(g, SHM); o.scale.setScalar(s); o.position.set(c.x + (Math.random() - .5) * 24, -c.y + 2 + Math.random() * 6, m.position.z + (Math.random() - .5) * 18); this.s.add(o); this.deb.push({ o, r: .4, v: new V3(c.vx * (.4 + Math.random() * .5) + (Math.random() - .5) * 260, 60 + Math.random() * 240, (Math.random() - .5) * 300), w: new V3(Math.random() * 20 - 10, Math.random() * 20 - 10, Math.random() * 20 - 10), t: 0 }); },
  debris(dt, W) {
    if (!dt) return; for (const d of this.deb) { d.t += dt; if (d.rest) continue; const p = d.o.position; d.v.y -= 760 * dt; p.addScaledVector(d.v, dt); const l = d.w.length(); if (l > .01) d.o.quaternion.premultiply(Q1.setFromAxisAngle(A1.copy(d.w).divideScalar(l), l * dt));
      const gy = W.pitAt(p.x) ? null : W.groundY(p.x); if (gy == null) continue; const az = Math.abs(p.z), top = -gy - (az > 40 ? (az - 40) * (p.z > 0 ? .5 : .1) : 0) + d.r; if (p.y < top) { p.y = top; if (d.v.y < -60 && Math.random() < .5) this.fx.add(p.x, p.y, p.z, d.v.x * .2, 20, 0, { col: '#ffc35a', k: 4, glow: true, l: .3, s0: 5, s1: 2, g: 300 }); d.v.y = -d.v.y * (d.wheel ? .55 : .32); const f = d.wheel ? .93 : .72; d.v.x *= f; d.v.z *= f; if (d.wheel) d.w.set(d.w.x * .6, d.w.y * .6, -d.v.x / 7); else d.w.multiplyScalar(.6); if (Math.abs(d.v.y) < 18 && Math.hypot(d.v.x, d.v.z) < 12) d.rest = true; } }
  },

  // small pictures of cars for the garage and the menu (transparent background)
  thumb(bd, w, h, opt) {
    const key = bd.id + w + (opt ? opt.a : ''), TH = this.th || (this.th = {}); if (TH[key]) return TH[key];
    if (!this.tS) { const s = this.tS = new T.Scene(); s.environment = makeEnv(this.r, '#a9c4e4', '#f2e8da', '#6a6560', '#fff3dd', 1.05); const l = new T.DirectionalLight('#fff3df', 2.4); l.position.set(-60, 110, 90); s.add(l); this.tC = new T.PerspectiveCamera(20, 1, 1, 900); this.tP = new Post(this.r); }
    const s = this.tS, c = buildCar(bd, R.CAR_MODELS[bd.model]); poseWheels(c, null, R.CAR_MODELS[bd.model].r); c.rotation.y = opt && opt.a != null ? opt.a : -.62; s.add(c); const cam = this.tC; cam.aspect = w / h; const k = Math.max(1, 1.9 / cam.aspect); cam.position.set(0, 36 * k, 160 * k); cam.lookAt(0, -3, 0); cam.updateProjectionMatrix();
    const W = w * 2, H = h * 2, rt = new T.WebGLRenderTarget(W, H), P = this.tP; P.size(W, H); P.out.uniforms.alphaOut.value = 1; P.out.uniforms.vi.value = 0; P.out.uniforms.bl.value = .12; const cc = new T.Color(); this.r.getClearColor(cc); const ca = this.r.getClearAlpha(); this.r.setClearColor(0, 0); P.render(s, cam, rt); this.r.setClearColor(cc, ca);
    const px = new Uint8Array(W * H * 4); this.r.readRenderTargetPixels(rt, 0, 0, W, H, px); rt.dispose(); s.remove(c); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const im = new ImageData(W, H); for (let y = 0; y < H; y++) im.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); cv.getContext('2d').putImageData(im, 0, 0); return TH[key] = cv;
  }
};
const Q1 = new T.Quaternion(), A1 = new V3(), SHM = new T.MeshStandardMaterial({ color: '#cfe8f2', roughness: .05, metalness: .2, transparent: true, opacity: .75, side: T.DoubleSide }), SHG = [0, 1, 2, 3].map(i => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, .2 * i, .1, .3, .9 - .1 * i, 0], 3)); g.computeVertexNormals(); return g; });
R.View3D = V; window.dispatchEvent(new Event('view3d'));
