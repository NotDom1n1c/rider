/* one material for the whole world. Vertex colour = base colour, aS = [glow, roughness, kind].
   The kind picks a procedural surface in the shader, so every texture stays sharp and nothing has to load. */
import * as T from './lib/three.module.js';
export const K = { plain: 0, terrain: 1, asphalt: 2, windows: 3, sand: 4, snow: 5, basalt: 6, wood: 7, metal: 8, boost: 9, grass: 10, ice: 11, bounce: 12, dirt: 13, strata: 14, hazard: 15, rust: 16, leaf: 17 };
export const U = { uT: { value: 0 }, uFog: { value: new T.Color('#223') }, uFogR: { value: new T.Vector2(900, 3800) }, uMist: { value: new T.Color('#000') }, uMistY: { value: new T.Vector2(-260, -760) }, uLine: { value: new T.Color('#f0f') } };
const NOISE = `
uniform float uT; uniform vec3 uFog, uMist, uLine; uniform vec2 uFogR, uMistY;
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ return vn(p)*.55+vn(p*2.13+7.)*.29+vn(p*4.7+3.)*.16; }
float ln(float d,float w){ float a=fwidth(d); return 1.-smoothstep(w-a,w+a,abs(d)); }
`;
export function patch(mat, opt) {
  opt = opt || {};
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aS; varying vec3 vS, vW; varying vec2 vQ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=aS; vQ=uv; vec4 wp0=vec4(position,1.);\n#ifdef USE_INSTANCING\n wp0=instanceMatrix*wp0;\n#endif\nvW=(modelMatrix*wp0).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vS, vW; varying vec2 vQ; float gGlow, gR, gH;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
 { int k=int(vS.z+.5); vec3 c=diffuseColor.rgb; float r=vS.y, g=vS.x, h=0.; vec3 w=vW; float dist=length(cameraPosition-w); float nearK=1.-smoothstep(500.,1500.,dist);
 float up=0.; { vec3 n0=normalize(cross(dFdx(w),dFdy(w))); up=abs(n0.y); }
 if(k==1||k==14){ float n=fb(w*.05), m=fb(w*.21+9.); float st=sin(w.y*.16+n*5.)*.5+.5; c*=.62+n*.5+m*.3*nearK; if(k==14||up<.72) c*=mix(1.,.72+.42*st,.75); h=m*1.6*nearK; r=.92; }
 else if(k==2){ float n=fb(w*1.3), p=fb(vec3(w.x*.025,2.,w.z*.05)); float wet=smoothstep(.5,.62,p); c*=.75+n*.5*nearK; r=mix(.62,.12,wet); h=(1.-wet)*n*.7*nearK;
   float d=ln(vQ.y,.022)*step(fract(vQ.x/46.),.5); float e=ln(abs(vQ.y)-.9,.022); c=mix(c,vec3(.85),d*.8+e*.7); g+=0.; }
 else if(k==3){ vec2 q=vQ*vec2(1.,1.); vec2 id=floor(q), f=fract(q); float on=step(.68,h31(vec3(id,floor(vS.x*97.)))); float a=step(.2,f.x)*step(f.x,.8)*step(.25,f.y)*step(f.y,.78); a*=1.-smoothstep(1800.,3200.,dist)*.6; vec3 wc=mix(vec3(1.,.78,.45),uLine,step(.8,h31(vec3(id*1.7,3.)))); c*=.8+.35*step(.18,f.y); c=mix(c,wc*.3,a*on); gGlow=0.; g=a*on*(.7+.9*h31(vec3(id*2.3,8.))); if(a*on>.01) c=wc; r=.35; }
 else if(k==4){ float n=fb(w*.04), rp=sin(w.x*.35+w.z*.22+n*14.+fb(w*.12)*5.); c*=.82+n*.32; h=rp*.55*nearK*smoothstep(.55,.8,up); c*=1.+rp*.05*nearK; if(up<.7){ float st=sin(w.y*.2+n*4.); c*=.78+.2*st; } r=.95; float t=smoothstep(.72,.95,sin(vQ.y*9.)*sin(vQ.y*9.))*step(.01,abs(vQ.y)); }
 else if(k==5){ float n=fb(w*.05); c*=.9+n*.16; h=fb(w*.18)*1.3*nearK; r=.72; if(up<.62){ float m=fb(w*vec3(.12,.05,.12)); c=mix(c,vec3(.23,.33,.42)*(.6+m*.8),smoothstep(.62,.45,up)*.9); }
   float sp=step(.985,h31(floor(w*3.)))*nearK; g+=sp*.9*step(.6,up); }
 else if(k==6){ float n=fb(w*.06), m=fb(w*.3); c*=.7+n*.6; h=m*2.*nearK; r=.8; float cr=abs(fb(w*.045+20.)-.5); float a=smoothstep(.02,.0,cr)*smoothstep(.55,.68,fb(w*.009)); vec3 lv=mix(vec3(1.,.18,.02),vec3(1.,.62,.15),a); c=mix(c,lv,a); g+=a*(1.5+.5*sin(uT*1.4+w.x*.02)); }
 else if(k==7){ float b=fract(vQ.x/17.); float n=vn(vec3(floor(vQ.x/17.),3.,1.)); float gr=vn(vec3(vQ.x*1.1,w.z*.12,w.y*.12)); c*=.62+n*.4+gr*.22; c*=smoothstep(0.,.07,b)*smoothstep(1.,.93,b)*.55+.45; r=.82; h=gr*.5*nearK; }
 else if(k==8){ float n=fb(w*.18), l=vn(vec3(w.x*.3,w.y*6.,w.z*.3)); c*=.8+.25*n+.12*l; r=.3+n*.25; }
 else if(k==9){ float n=fb(w*1.3); float q=fract((vQ.x+abs(vQ.y)*16.-uT*150.)/34.); float a=smoothstep(.0,.08,q)*smoothstep(.4,.32,q)*smoothstep(.86,.8,abs(vQ.y)); vec3 bc=c; c=mix(vec3(.03,.035,.05)*(.7+n*.6),bc,a); g=a*2.6; r=.25; }
 else if(k==10){ float n=fb(w*.045), m=vn(w*vec3(1.4,.5,1.4)); c*=.7+n*.55; c=mix(c,c*vec3(1.25,1.18,.6),smoothstep(.45,.7,fb(w*.02+4.))*.6); c*=.86+.3*m*nearK; h=m*1.2*nearK; r=.95; if(up<.6){ float st=sin(w.y*.22+n*6.); c=mix(c,vec3(.33,.24,.17)*(.8+.25*st),smoothstep(.62,.5,up)); } if(abs(vQ.y)>.001){ float tr=smoothstep(.2,.0,abs(abs(vQ.y)-.36)); c=mix(c,vec3(.36,.27,.17)*(.7+n*.5),tr*.85); } }
 else if(k==11){ float n=fb(w*.05), cr=abs(fb(w*vec3(.07,.07,.07)+5.)-.5); c*=.8+n*.35; c+=smoothstep(.02,0.,cr)*.28*nearK; r=.07+n*.12; }
 else if(k==12){ float a=step(.5,fract((vQ.x+vQ.y*8.)/16.)); c=mix(vec3(.05),c,a); g=a*.35; r=.5; }
 else if(k==13){ float n=fb(w*.06), m=fb(w*.4); c*=.66+n*.5+m*.25*nearK; float tr=smoothstep(.2,.0,abs(abs(vQ.y)-.36)); if(abs(vQ.y)>.001) c*=1.-tr*.32; h=m*1.4*nearK*(1.-tr*.6); r=.95; }
 else if(k==15){ float a=step(.5,fract((vQ.x+vQ.y)/9.)); c=mix(vec3(.05),c,a); r=.5; }
 else if(k==16){ float n=fb(w*.11), m=fb(w*.5); float ru=smoothstep(.42,.62,n+m*.15); c=mix(c,vec3(.34,.15,.07)*(.6+m*.8),ru*.85); r=mix(.4,.95,ru); h=m*.8*nearK*ru; }
 else if(k==17){ float n=fb(w*.35); c*=.6+n*.8; h=n*1.5*nearK; r=.9; }
 diffuseColor.rgb=c; gGlow=g; gR=r; gH=h; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gR,.05,1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 { vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); vec3 gr=sign(det)*(dFdx(gH)*r1+dFdy(gH)*r2); normal=normalize(abs(det)*normal-gr*.9); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=diffuseColor.rgb*gGlow;')
      .replace('#include <fog_fragment>', `{ float d=length(cameraPosition-vW); float f=smoothstep(uFogR.x,uFogR.y,d); float m=smoothstep(uMistY.x,uMistY.y,vW.y); gl_FragColor.rgb=mix(gl_FragColor.rgb,uMist,m*(1.-min(gGlow,1.)*.7)); gl_FragColor.rgb=mix(gl_FragColor.rgb,uFog,f*f*.97); }`);
  };
  mat.customProgramCacheKey = () => 'drv' + (opt.key || '');
  return mat;
}
export const WORLD = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: .04 }));
export const METAL = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: .75 }), { key: 'm' });
export const ICE = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: .1, transparent: true, opacity: .86 }), { key: 'i' });

/* geometry pen: everything static in a chunk goes into one buffer */
const tc = new T.Color(), cc = new Map();
export function col(c) { let q = cc.get(c); if (!q) { tc.set(c); q = [tc.r, tc.g, tc.b]; cc.set(c, q); } return q; }
export function mixc(a, b, t) { const p = Array.isArray(a) ? a : col(a), q = Array.isArray(b) ? b : col(b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; }
export function dim(a, k) { const p = Array.isArray(a) ? a : col(a); return [p[0] * k, p[1] * k, p[2] * k]; }
export class Pen {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.u = []; this.i = []; }
  v(x, y, z, nx, ny, nz, c, g, r, k, u, w) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.s.push(g, r, k); this.u.push(u || 0, w || 0); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  face(P, c, g, r, k, uv) { const [a, b, d] = P, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const id = P.map((q, i) => this.v(q[0], q[1], q[2], nx, ny, nz, c, g, r, k, uv ? uv[i][0] : 0, uv ? uv[i][1] : 0)); for (let i = 1; i < id.length - 1; i++) this.tri(id[0], id[i], id[i + 1]); }
  // box standing on y, turned by ry, optional taper of the top
  box(x, y, z, w, h, d, ry, c, o) { o = o || {}; c = Array.isArray(c) ? c : col(c); const g = o.g || 0, r = o.r == null ? .8 : o.r, k = o.k || 0, t = o.t == null ? 1 : o.t, cs = Math.cos(ry || 0), sn = Math.sin(ry || 0), lean = o.lean || 0;
    const P = (a, b, e) => { const f = b ? t : 1, X = a * w / 2 * f + (b ? lean : 0), Z = e * d / 2 * f; return [x + X * cs + Z * sn, y + b * h, z - X * sn + Z * cs]; }, S = o.uv || 0, su = w / S, sd = d / S, sh = h / (o.uh || S);
    const U4 = (a, b) => S ? [[0, 0], [a, 0], [a, b], [0, b]] : null;
    this.face([P(-1, 0, 1), P(1, 0, 1), P(1, 1, 1), P(-1, 1, 1)], c, g, r, k, U4(su, sh)); this.face([P(1, 0, 1), P(1, 0, -1), P(1, 1, -1), P(1, 1, 1)], c, g, r, k, U4(sd, sh)); this.face([P(1, 0, -1), P(-1, 0, -1), P(-1, 1, -1), P(1, 1, -1)], c, g, r, k, U4(su, sh)); this.face([P(-1, 0, -1), P(-1, 0, 1), P(-1, 1, 1), P(-1, 1, -1)], c, g, r, k, U4(sd, sh));
    this.face([P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], c, o.topg == null ? (k === K.windows ? 0 : g) : o.topg, r, k === K.windows ? 0 : k); if (o.bottom) this.face([P(-1, 0, -1), P(1, 0, -1), P(1, 0, 1), P(-1, 0, 1)], c, g, r, k); }
  // round thing between two points with two radii
  rod(a, b, r0, r1, seg, c, o) { o = o || {}; c = Array.isArray(c) ? c : col(c); const g = o.g || 0, r = o.r == null ? .8 : o.r, k = o.k || 0, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; d[0] /= l; d[1] /= l; d[2] /= l; const q = Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let e = [d[1] * q[2] - d[2] * q[1], d[2] * q[0] - d[0] * q[2], d[0] * q[1] - d[1] * q[0]]; const m = Math.hypot(...e); e = e.map(v => v / m); const f = [e[1] * d[2] - e[2] * d[1], e[2] * d[0] - e[0] * d[2], e[0] * d[1] - e[1] * d[0]], base = this.p.length / 3, sl = (r0 - r1) / l;
    for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), n = [e[0] * x + f[0] * y + d[0] * sl, e[1] * x + f[1] * y + d[1] * sl, e[2] * x + f[2] * y + d[2] * sl]; for (const [p, R, u] of [[a, r0, 0], [b, r1, l]]) this.v(p[0] + (e[0] * x + f[0] * y) * R, p[1] + (e[1] * x + f[1] * y) * R, p[2] + (e[2] * x + f[2] * y) * R, n[0], n[1], n[2], c, g, r, k, u, i / seg * 8); }
    for (let i = 0; i < seg; i++) { const A = base + i * 2; this.quad(A, A + 1, A + 3, A + 2); }
    if (o.cap !== 0 && r1 > .2) { const ce = this.v(...b, ...d, c, o.capg == null ? g : o.capg, r, k); let pr = null; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), q2 = this.v(b[0] + (e[0] * x + f[0] * y) * r1, b[1] + (e[1] * x + f[1] * y) * r1, b[2] + (e[2] * x + f[2] * y) * r1, ...d, c, o.capg == null ? g : o.capg, r, k); if (pr != null) this.tri(ce, q2, pr); pr = q2; } } }
  // lumpy ball: rocks, tree crowns, clouds
  blob(x, y, z, rx, ry, rz, c, o) { o = o || {}; c = Array.isArray(c) ? c : col(c); const a = o.a || 8, b = o.b || 6, j = o.j == null ? .25 : o.j, sd = o.seed || 1, base = this.p.length / 3, rad = [];
    for (let i = 0; i <= b; i++) for (let q = 0; q <= a; q++) { const t = i / b * Math.PI, f = (q % a) / a * Math.PI * 2, n = hash(sd * 7.3 + (i === 0 || i === b ? 0 : q % a) * 3.1 + i * 17.7), R = 1 - j + n * j * 1.6, sx = Math.sin(t) * Math.cos(f), sy = Math.cos(t), sz = Math.sin(t) * Math.sin(f); this.v(x + sx * rx * R, y + sy * ry * R, z + sz * rz * R, sx / rx * ry, sy, sz / rz * ry, c, o.g || 0, o.r == null ? .9 : o.r, o.k || 0); }
    for (let i = 0; i < b; i++) for (let q = 0; q < a; q++) { const A = base + i * (a + 1) + q; this.quad(A, A + 1, A + a + 2, A + a + 1); } }
  ring(x, y, z, R, r, seg, c, o) { let p = null; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, q = [x + Math.cos(t) * R, y + Math.sin(t) * R, z]; if (p) this.rod(p, q, r, r, 6, c, Object.assign({ cap: 0 }, o)); p = q; } }
  geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('aS', new T.Float32BufferAttribute(this.s, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); return g; }
  mesh(mat, o) { const m = new T.Mesh(this.geo(), mat || WORLD); m.castShadow = !(o && o.noCast); m.receiveShadow = true; return m; }
}
export function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise2(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (a, b) => hash(a * 1.37 + b * 57.31); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }
