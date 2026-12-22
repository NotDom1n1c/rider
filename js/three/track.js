/* turns the 2D track of world.js into a 3D landscape. World px = 3D units, y is flipped, z = depth.
   The driving line is z = 0, so what you see is exactly what the physics touches. */
import * as T from './lib/three.module.js';
import { K, WORLD, METAL, ICE, Pen, col, mixc, dim, hash, noise2 } from './surface.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
export const HALF = 34;                                             // half road width
const CH = 40;                                                      // points per chunk
const BACK = [[36, 0, .5, 0], [46, 0, 3, 1], [74, .25, 10, 4], [125, .6, 20, 12], [205, .9, 30, 26], [335, 1, 40, 46], [540, 1, 44, 74], [840, 1, 34, 120], [1300, 1, 0, 170], [2100, 1, -20, 240]];
const FRONT = [[36, 0, .5, 0], [46, 0, 3.5, 1], [70, .15, 22, 4], [112, .4, 62, 9], [180, .7, 140, 16], [300, .9, 280, 26], [560, 1, 640, 30]];
const STY = {
  neon:    { k: K.asphalt, t: K.metal || 8, amp: .12, terr: 0, edge: 1 },
  scrap:   { k: K.dirt, t: K.dirt, amp: .75, edge: 0 }, canyon: { k: K.sand, t: K.sand, amp: 1.15, edge: 0 },
  glacier: { k: K.snow, t: K.snow, amp: 1.35, edge: 0 }, magma: { k: K.asphalt, t: K.basalt, amp: 1.1, edge: 1 }, sky: { k: K.grass, t: K.grass, amp: .5, edge: 0 }
};
const SURFK = { ice: K.ice, snow: K.snow, wood: K.wood, metal: K.metal, boost: K.boost, bounce: K.bounce, sand: K.sand, dirt: K.dirt, basalt: K.asphalt, grass: K.grass, asphalt: K.asphalt, rock: K.terrain };
function groundCol(zone, pal) {
  switch (zone) {
    case 'neon': return mixc(mixc(pal.mtn || pal.far, '#4a4f6e', .45), pal.fill, .15);
    case 'scrap': return col('#7a6448'); case 'canyon': return col('#c67a45'); case 'glacier': return col('#e6f1f8');
    case 'magma': return col('#3b302e'); default: return col('#6fa04a');
  }
}
function surfCol(s, zone, pal) {
  switch (s) {
    case 'ice': return col('#a9dcee'); case 'snow': return col('#f1f7fb'); case 'wood': return col('#a2703c'); case 'metal': return col('#8b929e');
    case 'boost': return col(pal.glow); case 'bounce': return col('#ffd23f'); case 'sand': return col('#dda268'); case 'dirt': return col('#8d7352');
    case 'grass': return col('#79ad50'); case 'basalt': return col('#4a4040'); default: return zone === 'neon' ? col('#3a3d4c') : col('#5a5d66');
  }
}

export class Track3D {
  constructor(R, zonePal) { this.R = R; this.pal = zonePal; this.g = new T.Group(); this.runs = new Map(); this.obj = new Map(); this.shared = {}; }
  dispose() { for (const [, r] of this.runs) r.ch.forEach(c => this.kill(c)); for (const [, o] of this.obj) this.kill(o); this.runs.clear(); this.obj.clear(); this.g.removeFromParent(); }
  kill(o) { if (!o) return; o.removeFromParent(); o.traverse(m => { if (m.geometry && !m.geometry.keep) m.geometry.dispose(); }); }

  // everything near [x0, x1] exists, everything else is dropped. One new chunk per frame keeps it smooth.
  sync(W, x0, x1, all) {
    let budget = all ? 1e9 : 1;
    for (const run of W.runs) {
      const P = run.pts; if (P.length < 2 || P[0].x > x1) continue;
      let r = this.runs.get(run); if (!r) { r = { ch: new Map(), sm: null }; this.runs.set(run, r); }
      const n = P.length - 1, open = run === W.run;
      for (let k = 0; k * CH < n; k++) {
        const a = k * CH, b = Math.min(n, a + CH); if (P[a].x > x1 || P[b].x < x0) continue;
        const c = r.ch.get(k), sig = b + (open ? 0 : .5) * (b === n ? 1 : 0); if (c && (c.sig === sig || c.done)) continue;
        if (budget-- <= 0) return;
        if (c) this.kill(c);
        const m = this.chunk(run, r, a, b, b === n && !open, W); m.sig = sig; m.done = b - a === CH && b < n; r.ch.set(k, m); this.g.add(m);
      }
    }
    for (const [run, r] of this.runs) {
      const P = run.pts; if (P[P.length - 1].x < x0 - 900 || !W.runs.includes(run)) { r.ch.forEach(c => this.kill(c)); this.runs.delete(run); }
    }
  }
  smooth(run) {                                                     // running average of the height, the far landscape follows this
    const P = run.pts, n = P.length, o = new Float32Array(n); let a = 0, b = 0, S = 0;
    for (let i = 0; i < n; i++) { while (b < n && P[b].x <= P[i].x + 300) S += P[b++].y; while (P[a].x < P[i].x - 300) S -= P[a++].y; o[i] = S / (b - a); }
    return o;
  }
  height(run, sm, i, z) {                                           // y (down) of the land at point i and depth z
    const P = run.pts[i], az = Math.abs(z), R = z < 0 ? BACK : FRONT, s = STY[run.zone];
    if (az <= 36) return P.y;
    let j = 1; while (j < R.length - 1 && R[j][0] < az) j++;
    const p = R[j - 1], q = R[j], t = clamp((az - p[0]) / (q[0] - p[0]), 0, 1), b = lerp(p[1], q[1], t), d = lerp(p[2], q[2], t), am = lerp(p[3], q[3], t) * s.amp;
    let n = noise2(P.x * .006 + (z < 0 ? 0 : 40), z * .0062) * 1.35 - .35 + (noise2(P.x * .021, z * .02) - .5) * .4;
    if (run.zone === 'canyon' && z < -130) { const q2 = n * 3.2; n = (Math.floor(q2) + clamp((q2 % 1) * 4 - 2, 0, 1)) / 3.2 * 1.5; }
    if (run.zone === 'glacier' && z < -200) n = Math.pow(Math.max(0, n), 1.5) * 1.5;
    let y = lerp(P.y, sm[i], b) + d - n * am;
    if (z > 0) y = Math.max(y, P.y + d * .55); else if (az < 210) y = Math.max(y, P.y - (az - 40) * .55);
    return y;
  }
  chunk(run, r, a, b, last, W) {
    const P = run.pts, pal = this.pal(run.zone), sty = STY[run.zone], pen = new Pen(), g = new T.Group();
    if (!r.sm || r.sm.length !== P.length) r.sm = this.smooth(run);
    const sm = r.sm, isl = run.island || run.zone === 'sky', gc = groundCol(run.zone, pal), n = P.length - 1;
    const X0 = P[0].x, X1 = P[n].x;
    // ---- road deck: own vertices per surface so the change is crisp
    let u = 0; for (let i = a; i < b; i++) {
      const p = P[i], q = P[i + 1], sgx = q.x - p.x, sgy = q.y - p.y, len = Math.hypot(sgx, sgy); if (len < .01) continue;
      const tan = (k) => { const o = P[Math.max(0, k - 1)], e = P[Math.min(n, k + 1)], s = Math.abs((e.y - q.y) - 0) , dx = e.x - o.x, dy = e.y - o.y, l = Math.hypot(dx, dy) || 1; return [dy / l, dx / l]; };
      const n0 = tan(i), n1 = tan(i + 1), s = q.s, kk = SURFK[s] == null ? sty.k : (s === 'basalt' ? K.asphalt : SURFK[s]), c = surfCol(s, run.zone, pal), y0 = -p.y, y1 = -q.y, u0 = p.x, u1 = q.x, H = HALF + 2;
      const A = pen.v(p.x, y0, H, n0[0], n0[1], 0, c, 0, .8, kk, u0, 1), B = pen.v(q.x, y1, H, n1[0], n1[1], 0, c, 0, .8, kk, u1, 1), A0 = pen.v(p.x, y0, 0, n0[0], n0[1], 0, c, 0, .8, kk, u0, 0.0001), B0 = pen.v(q.x, y1, 0, n1[0], n1[1], 0, c, 0, .8, kk, u1, 0.0001), C = pen.v(q.x, y1, -H, n1[0], n1[1], 0, c, 0, .8, kk, u1, -1), D = pen.v(p.x, y0, -H, n0[0], n0[1], 0, c, 0, .8, kk, u0, -1);
      pen.quad(A, B, B0, A0); pen.quad(A0, B0, C, D);
      // rim: lit tubes in the neon and lava zones, posts and stones elsewhere
      if (sty.edge || s === 'boost') for (const z of [H, -H]) { const lc = s === 'boost' ? col(pal.glow) : col(pal.line); pen.rod([p.x, y0 + 1.6, z], [q.x + .3, y1 + 1.6, z], 1.35, 1.35, 6, lc, { g: run.zone === 'magma' && s !== 'boost' ? 1.4 : 2.4, cap: 0 }); }
      if (s === 'wood') for (const z of [H, -H]) pen.rod([p.x, y0 + 1, z], [q.x, y1 + 1, z], 2, 2, 6, col('#5b3c1e'), { k: K.wood, cap: 0 });
    }
    // ---- land on both sides
    if (isl) this.island(pen, run, sm, a, b, X0, X1, gc, pal);
    else {
      for (const [R, sg] of [[BACK, -1], [FRONT, 1]]) {
        const ids = [], Y = []; for (let i = Math.max(0, a - 1); i <= Math.min(n, b + 1); i++) Y.push(R.map(q => -this.height(run, sm, i, sg * q[0])));
        const o0 = Math.max(0, a - 1);
        for (let i = a; i <= b; i++) {
          const row = []; for (let j = 0; j < R.length; j++) {
            const il = Math.max(0, i - 1), ir = Math.min(n, i + 1), hx = (Y[ir - o0][j] - Y[il - o0][j]) / Math.max(1, P[ir].x - P[il].x), jl = Math.max(0, j - 1), jr = Math.min(R.length - 1, j + 1), hz = (Y[i - o0][jr] - Y[i - o0][jl]) / ((R[jr][0] - R[jl][0]) * sg), l = Math.hypot(hx, 1, hz);
            const f = clamp((R[j][0] - 60) / 1200, 0, 1); row.push(pen.v(P[i].x, Y[i - o0][j], sg * R[j][0], -hx / l, 1 / l, -hz / l, run.zone === 'neon' ? dim(gc, 1 - f * .4) : gc, 0, .92, sty.t === 8 ? K.terrain : sty.t, P[i].x, 0));
          } ids.push(row);
        }
        for (let i = 0; i < ids.length - 1; i++) for (let j = 0; j < R.length - 1; j++) sg > 0 ? pen.quad(ids[i][j], ids[i][j + 1], ids[i + 1][j + 1], ids[i + 1][j]) : pen.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
      }
      // cliff faces where the ground ends
      for (const [on, i, d] of [[a === 0 && X0 > -600, 0, -1], [last, n, 1]]) if (on) this.cliff(pen, run, sm, i, d, run.zone === 'canyon' ? col('#a8552e') : run.zone === 'glacier' ? col('#7fa5bd') : run.zone === 'neon' ? dim(gc, .8) : run.zone === 'magma' ? gc : dim(gc, .75));
    }
    this.decor(pen, run, sm, a, b, pal, W, isl);
    g.add(pen.mesh(WORLD)); g.children[0].frustumCulled = true;
    return g;
  }
  cliff(pen, run, sm, i, d, c) {
    const zs = [...FRONT.map(q => q[0]).reverse(), 0, ...BACK.map(q => -q[0])], x = run.pts[i].x, lv = [0, 12, 45, 110, 220, 420, 800], ids = [];
    for (const z of zs) { const top = -this.height(run, sm, i, z); ids.push(lv.map((q, k) => { const bul = k ? (noise2(z * .03 + i, q * .02) - .62) * Math.min(70, 8 + q * .25) : 0; return [x + d * Math.min(k ? 6 : 0, bul), top - q, z]; })); }
    const P = ids.map((r, a) => r.map((p, k) => { const u = ids[Math.min(ids.length - 1, a + 1)][k], w = ids[Math.max(0, a - 1)][k], t = r[Math.max(0, k - 1)], b = r[Math.min(r.length - 1, k + 1)], e = [u[0] - w[0], u[1] - w[1], u[2] - w[2]], f = [t[0] - b[0], t[1] - b[1], t[2] - b[2]]; let nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0]; const l = Math.hypot(nx, ny, nz) || 1, s = nx * d < 0 ? -1 : 1; return pen.v(p[0], p[1], p[2], nx / l * s, ny / l * s, nz / l * s, c, 0, .95, run.zone === 'magma' ? K.basalt : K.strata, 0, 0); }));
    for (let a = 0; a < P.length - 1; a++) for (let k = 0; k < lv.length - 1; k++) d > 0 ? pen.quad(P[a][k], P[a][k + 1], P[a + 1][k + 1], P[a + 1][k]) : pen.quad(P[a][k], P[a + 1][k], P[a + 1][k + 1], P[a][k + 1]);
  }
  island(pen, run, sm, a, b, X0, X1, gc, pal) {                     // floating rock with grass on top
    const P = run.pts, n = P.length - 1, rock = col('#6e5140'), prof = (i) => {
      const x = P[i].x, y = -P[i].y, e = clamp(Math.min(x - X0, X1 - x) / 130, 0, 1), k = Math.sqrt(e), dp = (70 + noise2(x * .008, 3) * 150) * (.15 + .85 * k), wF = 46 + noise2(x * .02, 9) * 26 * k, wB = 60 + noise2(x * .013, 5) * 150 * k;
      return [[36, y - .5, 0], [wF, y - 5, 0], [wF + 2, y - 14, 1], [wF * .72, y - dp * .45, 1], [wF * .2, y - dp * .85, 1], [-18, y - dp, 1], [-wB * .5, y - dp * .8, 1], [-wB * .92, y - dp * .38, 1], [-wB, y - 12, 1], [-wB + 3, y - 3 + noise2(x * .02, 2) * 6, 0], [-36, y - .5, 0]];
    };
    const row = []; for (let i = a; i <= b; i++) { const A = prof(i), l = prof(Math.max(0, i - 1)), r = prof(Math.min(n, i + 1)), dx = Math.max(1, P[Math.min(n, i + 1)].x - P[Math.max(0, i - 1)].x);
      row.push(A.map((q, j) => { const u = A[Math.max(0, j - 1)], w = A[Math.min(A.length - 1, j + 1)]; let ny = -(w[0] - u[0]), nz = w[1] - u[1]; const m = Math.hypot(ny, nz) || 1; ny /= m; nz /= m; if (j < 2 || j > 8) { ny = Math.abs(ny); } const nx = -((r[j][1] - l[j][1]) / dx) * ny; const L = Math.hypot(nx, ny, nz) || 1; return pen.v(P[i].x, q[1], q[0], nx / L, ny / L, nz / L, q[2] ? rock : gc, 0, .95, q[2] ? K.strata : K.grass, P[i].x, 0); })); }
    for (let i = 0; i < row.length - 1; i++) for (let j = 0; j < row[0].length - 1; j++) pen.quad(row[i][j], row[i][j + 1], row[i + 1][j + 1], row[i + 1][j]);
    for (const [on, i, d] of [[a === 0, 0, -1], [b === n, n, 1]]) if (on) { const A = prof(i); pen.face((d > 0 ? A : A.slice().reverse()).map(q => [P[i].x, q[1], q[0]]).reverse(), rock, 0, .95, K.strata); }
    // hanging roots
    for (let i = a; i < b; i += 3) if (hash(P[i].x) > .55) { const A = prof(i), q = A[4]; pen.rod([P[i].x, q[1] + 6, q[0]], [P[i].x + 4, q[1] - 18 - hash(P[i].x * 2) * 26, q[0] + 3], 1.1, .2, 5, col('#5b4030'), { k: K.leaf, cap: 0 }); }
  }

  // ---------------------------------------------------------------- scenery, every zone its own world
  decor(pen, run, sm, a, b, pal, W, isl) {
    const P = run.pts, n = P.length - 1, z0 = run.zone, H = (x, z) => { let i = a; while (i < b && P[i + 1].x < x) i++; const j = Math.min(n, i + 1), t = clamp((x - P[i].x) / Math.max(.1, P[j].x - P[i].x), 0, 1); return -lerp(this.height(run, sm, i, z), this.height(run, sm, j, z), t); };
    const xa = P[a].x, xb = P[b].x, clear = (x, m) => x > P[0].x + m && x < P[n].x - m;
    const each = (step, seed, fn) => { for (let k = Math.ceil(xa / step); k * step < xb; k++) { const h = hash(k * 1.7 + seed); fn(k * step + (h - .5) * step * .8, h, (q) => hash(k * 3.1 + seed * 9.7 + q * 13.3), k); } };
    const caves = W.ceils, inCave = x => caves.some(c => x > c.pts[0].x - 60 && x < c.pts[c.pts.length - 1].x + 60);
    if (z0 === 'neon') {
      const lc = col(pal.line), ac = col(pal.accent), bd = mixc(mixc(pal.fill, '#3a3f5c', .6), pal.mtn || pal.far, .3);
      each(150, 1, (x, h, r) => { if (!clear(x, 10) || r(12) < .22) return; const z = -(210 + r(1) * 190), w = 44 + r(2) * 50, H2 = 60 + r(3) * r(3) * 300, y = H(x, z) - 30; pen.box(x, y, z, w, H2, 40 + r(4) * 40, 0, bd, { k: K.windows, uv: 9, uh: 13, g: r(5), r: .3 }); if (r(6) > .5) pen.box(x, y + H2, z, w * .6, 20 + r(7) * 60, 26, 0, bd, { k: K.windows, uv: 9, uh: 13, g: r(8), r: .3 }); if (r(9) > .55) { pen.rod([x, y + H2, z], [x, y + H2 + 80, z], 1.4, .4, 5, bd, {}); pen.blob(x, y + H2 + 82, z, 2.6, 2.6, 2.6, col('#ff3b3b'), { g: 3, j: 0 }); } if (r(10) > .6) pen.box(x - w / 2 - .6, y + H2 * .35, z + 26, 1.6, H2 * .5, 12, 0, r(11) > .5 ? lc : ac, { g: 1.7 }); });
      each(300, 2, (x, h, r) => { const z = -(620 + r(1) * 700), w = 90 + r(2) * 90, H2 = 200 + r(3) * r(3) * 640; pen.box(x, H(x, z) - 60, z, w, H2, 80, 0, bd, { k: K.windows, uv: 13, uh: 18, g: r(5), r: .4 }); });
      each(210, 3, (x, h, r) => { if (!clear(x, 20)) return; const y = H(x, -52); pen.rod([x, y, -52], [x, y + 74, -52], 1.8, 1.2, 8, col('#4a4f60'), { r: .4 }); pen.rod([x, y + 74, -52], [x, y + 82, -26], 1.2, 1, 8, col('#4a4f60'), { r: .4 }); pen.box(x, y + 79.6, -22, 5, 1.6, 14, 0, lc, { g: 3.2 }); });
      each(520, 4, (x, h, r) => { if (!clear(x, 40) || r(1) < .35) return; const y = H(x, -86); pen.rod([x - 34, y, -86], [x - 34, y + 118, -86], 2.4, 2.4, 8, col('#4a4f60')); pen.rod([x + 34, y, -86], [x + 34, y + 118, -86], 2.4, 2.4, 8, col('#4a4f60')); pen.box(x, y + 74, -86, 92, 46, 4, 0, col('#090a12'), { r: .3 }); const cl = r(2) > .5 ? lc : ac; for (let q = 0; q < 5; q++) pen.box(x - 34 + q * 17, y + 80, -83.4, 7, 8 + r(q + 3) * 26, 1, 0, q % 2 ? cl : col(pal.dust), { g: 1.6 }); pen.box(x, y + 120, -84, 92, 1.6, 2, 0, cl, { g: 2.4 }); pen.box(x, y + 72.4, -84, 92, 1.6, 2, 0, cl, { g: 2.4 }); });
      each(64, 5, (x, h, r) => { const z = 74 + r(1) * 60; if (!clear(x, 10)) return; const y = H(x, z); pen.box(x, y - 4, z, 16 + r(2) * 26, 8 + r(3) * 18, 16, r(4), dim(bd, 1.6), { r: .4 }); if (r(5) > .5) pen.box(x, y + 4 + r(3) * 18, z + 8.2, 12, 1.4, .8, r(4), r(6) > .5 ? lc : ac, { g: 2 }); });
    } else if (z0 === 'scrap') {
      const RU = { k: K.rust, r: .8 }, cs = ['#a8432c', '#3f7f8c', '#c79a2f', '#7c8792', '#5f7a3c'];
      each(120, 1, (x, h, r) => { if (!clear(x, 26)) return; const z = -(84 + r(1) * 70); let y = H(x, z) - 3; const c = 1 + Math.floor(r(2) * 4); for (let q = 0; q < c; q++) { const cl = cs[Math.floor(r(q + 4) * 5)], ry = (r(q + 8) - .5) * .5, ox = (r(q + 12) - .5) * 8; pen.box(x + ox, y, z, 46, 9, 21, ry, cl, RU); pen.box(x + ox - 3, y + 9, z, 24, 7, 18, ry, dim(cl, .8), { k: K.rust, r: .8, t: .78 }); y += 14; } });
      each(170, 2, (x, h, r) => { if (!clear(x, 20)) return; const z = -(66 + r(1) * 20), y = H(x, z); for (let q = 0; q < 3 + r(2) * 4; q++) pen.rod([x + (r(q) - .5) * 3, y + q * 5.4, z], [x + (r(q) - .5) * 3, y + q * 5.4 + 5, z], 9, 9, 14, col('#1b1c1f'), { r: .95 }); });
      each(640, 3, (x, h, r) => { const z = -(300 + r(1) * 160), y = H(x, z) - 10, c = col('#d9a13b'), top = 330; for (const [dx, dz] of [[-16, -16], [16, -16], [-16, 16], [16, 16]]) pen.rod([x + dx, y, z + dz], [x + dx * .7, y + top, z + dz * .7], 3, 2.4, 6, c, RU); for (let q = 0; q < 9; q++) { const s = q % 2 ? 1 : -1; pen.rod([x - 14 * s, y + q * 36, z + 15], [x + 14 * s, y + q * 36 + 36, z + 14], 1.5, 1.5, 5, c, RU); } const d = r(2) > .5 ? 1 : -1; pen.rod([x - d * 80, y + top, z], [x + d * 260, y + top + 14, z], 6, 4, 6, c, RU); pen.box(x - d * 78, y + top - 24, z, 34, 26, 24, 0, col('#6d6f73'), RU); const cx = x + d * (120 + r(3) * 110); pen.rod([cx, y + top, z], [cx, y + top - 120 - r(4) * 60, z], .8, .8, 4, col('#22242a')); pen.rod([cx, y + top - 140 - r(4) * 60, z], [cx, y + top - 126 - r(4) * 60, z], 20, 16, 14, col('#54565c'), RU); });
      each(110, 4, (x, h, r) => { const z = -(230 + r(1) * 300), y = H(x, z) - 12; pen.blob(x, y, z, 70 + r(2) * 70, 40 + r(3) * 60, 50, col('#6b5138'), { k: K.rust, a: 11, b: 6, j: .45, seed: x }); });
      each(48, 5, (x, h, r) => { if (!clear(x, 6)) return; const f = r(1) > .5, z = f ? 58 + r(2) * 40 : -(50 + r(2) * 20), y = H(x, z); r(3) > .6 ? pen.box(x, y - 2, z, 8 + r(4) * 12, 3 + r(5) * 7, 8, r(6) * 3, cs[Math.floor(r(7) * 5)], RU) : pen.rod([x, y, z], [x + r(4) * 16 - 8, y + 5 + r(5) * 10, z + 5], 1.4, 1.4, 7, col('#74797f'), RU); });
      each(36, 6, (x, h, r) => { if (!clear(x, 8)) return; const y = H(x, -44); pen.rod([x, y - 2, -44], [x, y + 12, -44], 1.2, 1.2, 6, col('#77746c'), RU); });
    } else if (z0 === 'canyon') {
      const g = col('#5f8a45'), rk = col('#b45f35');
      each(130, 1, (x, h, r) => { if (!clear(x, 14)) return; const f = r(1) > .72, z = f ? 66 + r(2) * 40 : -(58 + r(2) * 120), y = H(x, z) - 2, s = .7 + r(3) * .8; pen.rod([x, y, z], [x, y + 46 * s, z], 5 * s, 4.4 * s, 10, g, { k: K.leaf }); pen.blob(x, y + 46 * s, z, 4.4 * s, 4.4 * s, 4.4 * s, g, { j: 0, k: K.leaf }); for (const d of [1, -1]) if (r(5 + d) > .3) { const q = (16 + r(8 + d) * 12) * s; pen.rod([x, y + q, z], [x + d * 13 * s, y + q + 3, z], 3 * s, 3 * s, 8, g, { k: K.leaf }); pen.rod([x + d * 13 * s, y + q + 1, z], [x + d * 13 * s, y + q + 18 * s, z], 3 * s, 2.6 * s, 8, g, { k: K.leaf }); pen.blob(x + d * 13 * s, y + q + 18 * s, z, 2.7 * s, 2.7 * s, 2.7 * s, g, { j: 0, k: K.leaf }); } });
      each(330, 2, (x, h, r) => { const z = -(330 + r(1) * 420), y = H(x, z) - 60, w = 70 + r(2) * 130, hh = 220 + r(3) * 380; pen.rod([x, y, z], [x, y + hh * .55, z], w * 1.25, w * .95, 11, rk, { k: K.strata }); pen.rod([x + 6, y + hh * .5, z], [x + 6, y + hh, z], w * .86, w * .76, 10, rk, { k: K.strata }); });
      each(900, 3, (x, h, r) => { if (r(1) < .4) return; const z = -250, y = H(x, z) - 30; let p = null; for (let q = 0; q <= 14; q++) { const t = q / 14 * Math.PI, c = [x - Math.cos(t) * 130, y + Math.sin(t) * 170, z], w = 34 + 18 * Math.abs(Math.cos(t)); if (p) pen.rod(p[0], c, p[1], w, 9, rk, { k: K.strata, cap: 0 }); p = [c, w]; } });
      each(58, 4, (x, h, r) => { if (!clear(x, 5)) return; const f = r(1) > .5, z = f ? 54 + r(2) * 60 : -(46 + r(2) * 90), s = 3 + r(3) * r(3) * 15; pen.blob(x, H(x, z), z, s * 1.3, s, s, rk, { k: K.terrain, j: .4, seed: x }); });
    } else if (z0 === 'glacier') {
      const tr = col('#24483c'), sn = col('#eef6fb');
      each(74, 1, (x, h, r) => { if (!clear(x, 10) || inCave(x)) return; const f = r(1) > .82, z = f ? 74 + r(2) * 40 : -(66 + r(2) * 230), y = H(x, z) - 3, s = .8 + r(3) * 1.1; pen.rod([x, y, z], [x, y + 12 * s, z], 2.4 * s, 2 * s, 7, col('#4b3526')); for (let q = 0; q < 4; q++) { const R = (17 - q * 3.7) * s, yy = y + (9 + q * 12) * s; pen.rod([x, yy, z], [x, yy + 17 * s, z], R, .3, 9, tr, { k: K.leaf, cap: 0 }); pen.rod([x, yy + 5.4 * s, z], [x, yy + 17.6 * s, z], R * .7, .3, 9, sn, { k: K.snow, cap: 0 }); } });
      each(210, 2, (x, h, r) => { if (!clear(x, 12) || inCave(x)) return; const z = -(56 + r(1) * 40), y = H(x, z) - 6; for (let q = 0; q < 5; q++) { const a2 = r(q) * 6.3, l = 16 + r(q + 5) * 38; pen.rod([x + Math.cos(a2) * 6, y, z + Math.sin(a2) * 5], [x + Math.cos(a2) * l * .5, y + l, z + Math.sin(a2) * 9], 4.6, .3, 6, col('#8fdcf5'), { k: K.ice, g: .25 }); } });
      each(300, 3, (x, h, r) => { const z = -(520 + r(1) * 600), y = H(x, z) - 90; pen.rod([x, y, z], [x + r(3) * 60 - 30, y + 380 + r(2) * 420, z], 250 + r(4) * 120, 3, 9, col('#dbe8f1'), { k: K.snow, cap: 0 }); });
      each(60, 4, (x, h, r) => { if (!clear(x, 5)) return; const f = r(1) > .5, z = f ? 54 + r(2) * 50 : -(46 + r(2) * 50), s = 3 + r(3) * 9; pen.blob(x, H(x, z), z, s * 1.3, s, s, col('#dfeaf2'), { k: K.snow, j: .35, seed: x }); });
    } else if (z0 === 'magma') {
      const rk = col('#352a29');
      each(66, 1, (x, h, r) => { if (!clear(x, 8)) return; const z = -(60 + r(1) * 90), y = H(x, z) - 8, c = 3 + Math.floor(r(2) * 5); for (let q = 0; q < c; q++) { const hh = 14 + r(q + 3) * 70; pen.rod([x + (q % 3) * 12 - 12, y, z - Math.floor(q / 3) * 11 - (q % 2) * 6], [x + (q % 3) * 12 - 12, y + hh, z - Math.floor(q / 3) * 11 - (q % 2) * 6], 7, 6.8, 6, rk, { k: K.basalt }); } });
      each(420, 2, (x, h, r) => { const z = -(560 + r(1) * 500), y = H(x, z) - 80, hh = 330 + r(2) * 330, w = 260 + r(3) * 120; pen.rod([x, y, z], [x, y + hh, z], w, 46, 13, rk, { k: K.basalt, capg: 3 }); pen.rod([x, y + hh - 4, z], [x, y + hh + 1, z], 40, 40, 13, col('#ff6a1f'), { g: 4 }); });
      each(380, 3, (x, h, r) => { if (!clear(x, 30) || r(1) < .3) return; const z = -(96 + r(2) * 40), y = H(x, z) - 6, m = col('#6a5148'); pen.rod([x, y, z], [x, y + 92, z], 17, 14, 14, m, { k: K.rust }); pen.rod([x + 30, y, z - 8], [x + 30, y + 128, z - 8], 9, 7, 12, m, { k: K.rust, capg: 3 }); pen.rod([x, y + 60, z], [x + 30, y + 74, z - 8], 5, 5, 9, m, { k: K.rust }); for (let q = 0; q < 3; q++) pen.box(x - 6 + q * 6, y + 40 + q * 14, z + 15.4 - q * .8, 3, 6, 1.6, 0, col('#ff9a3c'), { g: 3 }); });
      each(52, 4, (x, h, r) => { if (!clear(x, 5)) return; const f = r(1) > .5, z = f ? 54 + r(2) * 60 : -(46 + r(2) * 40), s = 3 + r(3) * 10; pen.blob(x, H(x, z), z, s * 1.3, s, s, rk, { k: K.basalt, j: .45, seed: x }); });
    } else {
      const yT = (x) => { let i = a; while (i < b && P[i + 1].x < x) i++; return -P[i].y; };
      each(96, 1, (x, h, r) => { if (!clear(x, 60)) return; const z = -(48 + r(1) * 34), y = yT(x) - 3, s = .75 + r(2) * .7, c = r(3) > .45 ? col('#f09ab8') : col('#7fb757'); pen.rod([x, y, z], [x + 3, y + 30 * s, z], 3.4 * s, 2.2 * s, 7, col('#6d4a35')); for (let q = 0; q < 4; q++) pen.blob(x + (r(q + 4) - .5) * 22 * s, y + (34 + r(q + 8) * 14) * s, z + (r(q + 12) - .5) * 18 * s, 13 * s, 11 * s, 13 * s, c, { k: K.leaf, seed: x + q, a: 9, b: 6 }); });
      each(420, 2, (x, h, r) => { if (!clear(x, 110) || r(1) < .35) return; const z = -66, y = yT(x) - 3, c = col('#e6dccb'); for (let q = 0; q < 4; q++) { const hh = q === 2 ? 26 : 58; pen.rod([x + q * 24, y, z], [x + q * 24, y + hh, z], 4.4, 3.8, 12, c, { r: .7 }); pen.box(x + q * 24, y - 1, z, 13, 4, 13, 0, c); if (q !== 2) pen.box(x + q * 24, y + hh, z, 12, 4, 12, 0, c); } pen.box(x + 12, y + 62, z, 38, 7, 13, 0, c); });
      each(260, 3, (x, h, r) => { const z = -(420 + r(1) * 700), y = -W.baseY + (r(2) - .35) * 420, s = 26 + r(3) * 60; pen.blob(x, y - s * .75, z, s * 1.2, s, s, col('#7a5a48'), { k: K.strata, j: .4, seed: x }); pen.rod([x, y - s * .16, z], [x, y, z], s * 1.36, s * 1.28, 12, col('#78ab4f'), { k: K.leaf }); pen.blob(x + s * .3, y + 12, z, s * .3, s * .34, s * .3, col('#f09ab8'), { k: K.leaf, seed: x }); if (r(5) > .55) pen.rod([x - s * .7, y - s * .2, z + s * 1.0], [x - s * .7, y - s * 4, z + s], 3, 7, 7, col('#dff4ff'), { g: .5, cap: 0 }); });
      each(150, 4, (x, h, r) => { const z = r(4) > .75 ? 260 + r(1) * 160 : -(200 + r(1) * 900), y = -W.baseY - 260 - r(2) * 200; for (let q = 0; q < 4; q++) pen.blob(x + q * 54 - 80, y + (r(q) - .5) * 26, z + (r(q + 5) - .5) * 60, 56 + r(q + 9) * 34, 26 + r(q + 7) * 14, 46, col('#fff3f2'), { r: 1, g: .22, j: .18, seed: x + q, a: 11, b: 7 }); });
    }
  }

  // ---------------------------------------------------------------- moving parts, pits, pickups
  make(key, o, fn) { let m = this.obj.get(o); if (!m) { m = fn(o); m.userData.kind = key; this.obj.set(o, m); this.g.add(m); } m.userData.seen = this.tick; return m; }
  inst(name, geo, mat, max) { let m = this.shared[name]; if (!m) { m = this.shared[name] = new T.InstancedMesh(geo(), mat, max); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.count = 0; m.geometry.keep = true; this.g.add(m); } return m; }
  live(W, x0, x1, t, pal, carZ) {
    this.tick = (this.tick || 0) + 1; const inV = (a, b) => b > x0 && a < x1, tmp = this._m || (this._m = new T.Matrix4()), q = this._q || (this._q = new T.Quaternion()), e = this._e || (this._e = new T.Euler()), p3 = this._p || (this._p = new T.Vector3()), s3 = this._s || (this._s = new T.Vector3());
    const put = (m, x, y, z, rx, ry, rz, sx, sy, sz) => { if (m.count >= m.instanceMatrix.count) return; e.set(rx || 0, ry || 0, rz || 0); q.setFromEuler(e); tmp.compose(p3.set(x, y, z), q, s3.set(sx || 1, sy || sx || 1, sz || sx || 1)); m.setMatrixAt(m.count++, tmp); };
    // pits
    for (const p of W.pits) { if (!inV(p.x1 - 900, p.x2 + 300) || (p.kind !== 'lava' && p.kind !== 'water')) continue;
      this.make('pit', p, () => { const lava = p.kind === 'lava', g = new T.PlaneGeometry(p.x2 - p.x1 + 60, 2400, 1, 1).rotateX(-Math.PI / 2), m = new T.Mesh(g, lava ? LAVA : WATER); m.position.set((p.x1 + p.x2) / 2, -p.bottom, -700); return m; }); }
    // ice cave
    for (const c of W.ceils) { if (!inV(c.pts[0].x - 200, c.pts[c.pts.length - 1].x + 200)) continue; this.make('cave', c, () => this.cave(c, W)); }
    for (const L of W.loops) { if (!inV(L.x0 - 300, L.x1 + 200)) continue; this.make('loop', L, () => this.loop(L, pal)); }
    for (const g of W.gates) { if (!inV(g.x - 500, g.x + 300)) continue; this.make('gate', g, () => this.gate(g)); }
    if (W.finish && inV(W.finish.x - 600, W.finish.x + 300)) this.make('finish', W.finish, () => this.finishGate(W.finish));
    for (const j of W.jets) { if (!inV(j.x - 500, j.x + 300)) continue; const m = this.make('jet', j, () => { const me = new T.Mesh(j.kind === 'geyser' ? JETG : DRAFTG, (j.kind === 'geyser' ? GEYSER : DRAFT).clone()); me.position.set(j.x, -j.base, 0); if (j.kind === 'geyser') me.material.uniforms = { uT: { value: 0 }, uH: { value: 0 } }; else me.material.uniforms = { uT: { value: 0 }, uW: { value: j.hw } }; me.renderOrder = 5; return me; }); m.material.uniforms.uT.value = t; if (j.kind === 'geyser') m.material.uniforms.uH.value = j.t >= 0 ? Math.min(1, j.t * 2.2) : 0; }
    // bridges, seesaws, slabs, crushers
    const plank = this.inst('plank', () => { const p = new Pen(); p.box(0, -7, 0, 1, 7, 66, 0, col('#a8733f'), { k: K.wood, bottom: 1, uv: 1 }); return p.geo(); }, WORLD, 260), rope = this.inst('rope', () => { const p = new Pen(); p.rod([0, 0, 0], [1, 0, 0], 1, 1, 6, col('#8a6a3c'), { cap: 0, k: K.leaf }); return p.geo(); }, WORLD, 900);
    plank.count = rope.count = 0;
    const seg = (x, y, z, X, Y, r) => { const l = Math.hypot(X - x, Y - y); put(rope, x, y, z, 0, 0, Math.atan2(Y - y, X - x), l, r, r); };
    for (const o of W.dyn) { if (!inV(o.x0 - 100, o.x1 + 100)) continue;
      if (o.kind === 'bridge') { const N = o.nodes; for (let i = 0; i < N.length - 1; i++) { const a = N[i], b = N[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y), an = Math.atan2(-(b.y - a.y), b.x - a.x); for (const z of [33, -33]) { seg(a.x, -a.y + 27, z, b.x, -b.y + 27, 1.3); seg(a.x, -a.y - 3, z, b.x, -b.y - 3, 1.5); if (i) seg(a.x, -a.y - 3, z, a.x + .01, -a.y + 27, .7); } if (!o.missing.includes(i)) for (const f of [.25, .75]) put(plank, a.x + (b.x - a.x) * f, -(a.y + (b.y - a.y) * f), 0, 0, 0, an, l * .46, 1, 1); }
        this.make('posts', o, () => { const p = new Pen(); for (const n of [N[0], N[N.length - 1]]) for (const z of [34, -34]) { p.rod([n.x, -n.y - 14, z], [n.x, -n.y + 38, z], 3.6, 3, 8, col('#5b3c1e'), { k: K.leaf }); p.rod([n.x, -n.y + 24, z], [n.x, -n.y + 30, z], 4.4, 4.4, 8, col('#8a6a3c')); } return p.mesh(); }); }
      else if (o.kind === 'seesaw') { const m = this.make('seesaw', o, () => { const g = new T.Group(), p = new Pen(), b = new Pen(), n = 8; for (let i = 0; i < n; i++) p.box(-o.L / 2 + (i + .5) * o.L / n, -5, 0, o.L / n - .6, 10, 62, 0, i === 0 || i === n - 1 ? col('#ffd23f') : col('#96714a'), i === 0 || i === n - 1 ? { k: K.hazard, uv: 1, bottom: 1 } : { k: K.wood, uv: 1, bottom: 1 }); g.add(p.mesh()); for (const z of [27, -27]) { b.rod([-24, -48, z], [0, 0, z], 3.4, 3, 8, col('#8b929e'), { k: K.metal }); b.rod([24, -48, z], [0, 0, z], 3.4, 3, 8, col('#8b929e'), { k: K.metal }); b.rod([-26, -45, z], [26, -45, z], 2.4, 2.4, 6, col('#8b929e'), { k: K.metal }); } b.rod([0, 0, -36], [0, 0, 36], 4, 4, 12, col('#c3c9d3'), { k: K.metal }); g.add(b.mesh()); g.position.set(o.px, -o.py, 0); return g; }); m.children[0].rotation.z = -o.ang; }
      else if (o.kind === 'crumble') { const m = this.make('slab', o, () => { const p = new Pen(), w = o.xb - o.xa, c = col('#4d413f'), lc = col('#ff7a2a'), q = 9, rim = []; for (let i = 0; i < q; i++) { const a = i / q * 6.283; rim.push([Math.cos(a) * w * .5 * (.86 + hash(i + o.xa) * .28), Math.sin(a) * 36 * (.86 + hash(i * 3 + o.xa) * .24)]); } const lo = rim.map((r, i) => [r[0] * .62, -26 - hash(i * 5 + o.xa) * 16, r[1] * .62]); p.face([[-w / 2, 0, 35], [w / 2, 0, 35], [w / 2, 0, -35], [-w / 2, 0, -35]], c, 0, .8, K.basalt); const R4 = [[-w / 2, 0, 35], [0, 0, 37], [w / 2, 0, 35], [w / 2 + 1, 0, 0], [w / 2, 0, -35], [0, 0, -37], [-w / 2, 0, -35], [-w / 2 - 1, 0, 0]]; for (let i = 0; i < 8; i++) { const a = R4[i], b = R4[(i + 1) % 8], la = [a[0] * .6, -24 - hash(i + o.xa) * 18, a[2] * .6], lb = [b[0] * .6, -24 - hash((i + 1) % 8 + o.xa) * 18, b[2] * .6]; p.face([a, la, lb, b], c, 0, .9, K.basalt); p.rod([a[0], .4, a[2]], [b[0], .4, b[2]], .9, .9, 5, lc, { g: 1.6, cap: 0 }); } return p.mesh(); }); m.position.set((o.xa + o.xb) / 2 + (o.state === 1 ? Math.sin(t * 90) * 1.5 : 0), -(o.y + o.dy), 0); m.rotation.z = -o.rot * (o.xa % 2 ? 1 : -1); m.rotation.x = o.rot * .4; m.visible = o.dy < 900; }
      else if (o.kind === 'crusher') { const m = this.make('crusher', o, () => { const g = new T.Group(), h = new T.Group(), p = new Pen(), f = new Pen(), w = o.w, st = col('#6d7480'); p.box(w / 2, 12, 0, w, 52, 66, 0, st, { k: K.rust }); p.box(w / 2, 0, 0, w + 1, 12, 68, 0, col('#ffd23f'), { k: K.hazard, uv: 1, bottom: 1 }); for (const [a, z] of [[.22, 18], [.78, 18], [.22, -18], [.78, -18]]) p.rod([w * a, 64, z], [w * a, 420, z], 5, 5, 12, col('#cdd3dc'), { k: K.metal }); h.add(p.mesh(METAL)); g.add(h); for (const [x, z] of [[-12, 44], [w + 12, 44], [-12, -44], [w + 12, -44]]) f.box(x, -4, z, 9, 340, 9, 0, col('#c98a2b'), { k: K.rust }); f.box(w / 2, 300, 0, w + 46, 40, 104, 0, col('#c98a2b'), { k: K.rust }); g.add(f.mesh(METAL)); const L = new T.Mesh(new T.SphereGeometry(4.5, 14, 10), new T.MeshBasicMaterial({ color: '#400' })); L.position.set(w / 2, 292, 53); g.add(L); g.lamp = L; g.head = h; g.position.set(o.x, -o.gy, 0); return g; }); m.head.position.y = o.gy - o.yb; const ph = ((o.t % 2.7) + 2.7) % 2.7, w = ph > .9 && ph < 1.5 && Math.sin(t * 30) > 0; m.lamp.material.color.setRGB(w ? 9 : .25, w ? .5 : .02, .02); }
    }
    plank.instanceMatrix.needsUpdate = rope.instanceMatrix.needsUpdate = true;
    // crates, barrels, icicles, coins
    const crate = this.inst('crate', () => { const p = new Pen(), c = col('#b07a3e'), d = col('#7d5128'); p.box(0, -12, 0, 24, 24, 24, 0, c, { k: K.wood, uv: 1, bottom: 1 }); for (const y of [-13, 10]) for (const [x, z, w, dd] of [[0, 11.5, 26, 3], [0, -11.5, 26, 3], [11.5, 0, 3, 26], [-11.5, 0, 3, 26]]) p.box(x, y, z, w, 3, dd, 0, d, { k: K.leaf, bottom: 1 }); for (const x of [11.5, -11.5]) for (const z of [11.5, -11.5]) p.box(x, -13, z, 3, 26, 3, 0, d, { k: K.leaf }); return p.geo(); }, WORLD, 90), barrel = this.inst('barrel', () => { const p = new Pen(), c = col('#2f7ea6'); p.rod([0, -13, 0], [0, 13, 0], 10.5, 10.5, 18, c, { k: K.rust }); p.rod([0, 13, 0], [0, -13, 0], 10.4, 10.4, 18, c, { k: K.rust }); for (const y of [-12.4, -4, 4, 12]) p.rod([0, y - .8, 0], [0, y + .8, 0], 11.3, 11.3, 18, y === 4 || y === -4 ? col('#ffd23f') : c, { k: K.rust, cap: 0 }); return p.geo(); }, WORLD, 60);
    crate.count = barrel.count = 0; for (const p of W.props) if (inV(p.x - 40, p.x + 40)) put(p.kind === 'crate' ? crate : barrel, p.x, -p.y, p.z3 || (p.z3 = (hash(p.x) - .5) * 5), p.a * .35, hash(p.x) * .4, -p.a, 1);
    if (this.extraCrates) for (const [x, y, z, s] of this.extraCrates) put(crate, x, y, z, 0, 0, 0, s);
    crate.instanceMatrix.needsUpdate = barrel.instanceMatrix.needsUpdate = true;
    const ici = this.inst('ici', () => { const p = new Pen(); p.rod([0, 0, 0], [0, -1, 0], .24, .01, 8, col('#bfeeff'), { k: K.ice, g: .18, cap: 0 }); return p.geo(); }, WORLD, 60); ici.count = 0;
    for (const c of W.icicles) if (c.state !== 3 && inV(c.x, c.x)) put(ici, c.x + (c.state === 1 ? Math.sin(t * 80) * 1.6 : 0), -(c.y + c.dy) + 3, 0, 0, c.x, 0, c.len * 1.05, c.len + 3, c.len * 1.05); ici.instanceMatrix.needsUpdate = true;
    const coin = this.inst('coin', () => { const p = new Pen(), c = [1, 1, 1], a = [[6.5, 0, 0], [0, 0, 6.5], [-6.5, 0, 0], [0, 0, -6.5]]; for (let i = 0; i < 4; i++) { const u = a[i], v = a[(i + 1) % 4]; p.face([v, u, [0, 8.4, 0]], c, .75, .12, 0); p.face([u, v, [0, -8.4, 0]], c, .4, .12, 0); } return p.geo(); }, COIN, 120); coin.count = 0; COIN.color.set(pal.accent);
    for (const c of W.coins) if (!c.got && inV(c.x, c.x)) put(coin, c.x, -c.y + Math.sin(t * 3 + c.x) * 1.6, 0, 0, t * 2.6 + c.x * .02, 0, 1); coin.instanceMatrix.needsUpdate = true;
    for (const k of W.nitros) { if (k.got || !inV(k.x, k.x)) continue; const m = this.make('nitro', k, () => { const p = new Pen(); p.rod([0, -11, 0], [0, 8, 0], 6, 6, 18, col('#1c6fd6'), { k: K.metal, r: .2 }); p.blob(0, 8, 0, 6, 5, 6, col('#1c6fd6'), { j: 0, a: 18, b: 10, k: K.metal }); p.rod([0, 11, 0], [0, 16, 0], 2, 2, 12, col('#d5dae2'), { k: K.metal }); p.rod([-4, 15.4, 0], [4, 15.4, 0], 1.1, 1.1, 8, col('#ff3b3b'), {}); p.rod([0, -4, 0], [0, 1, 0], 6.2, 6.2, 18, col('#ffb347'), { g: 2.2, cap: 0 }); return p.mesh(METAL); }); m.position.set(k.x, -k.y + Math.sin(t * 3) * 2, 0); m.rotation.set(.2, t * 2, .2); }
    for (const [o, m] of this.obj) if (m.userData.seen !== this.tick) { this.kill(m); this.obj.delete(o); }
  }
  cave(c, W) {
    const g = new T.Group(), p = new Pen(), P = c.pts, zs = [46, 30, 0, -40, -80, -112], ice = col('#6fa9c6'), rock = col('#56839d'), ids = [];
    for (const q of P) { const fl = W.groundY(clamp(q.x, P[0].x + 62, P[P.length - 1].x - 62)), y = -q.y, f = fl == null ? y - 160 : -fl; const row = zs.map((z, k) => [q.x, y + (k === 0 ? 16 : 0) - (k > 2 ? (k - 2) * 7 : 0) + (noise2(q.x * .03, z * .05) - .5) * 8, z]); row.push([q.x, (y + f) / 2 + 10, -124 + noise2(q.x * .02, 4) * 16], [q.x, f - 14, -108]); ids.push(row); }
    const V = ids.map((r, a) => r.map((q, k) => { const u = ids[Math.min(ids.length - 1, a + 1)][k], w = ids[Math.max(0, a - 1)][k], t = r[Math.max(0, k - 1)], b = r[Math.min(r.length - 1, k + 1)], e = [u[0] - w[0], u[1] - w[1], u[2] - w[2]], f = [b[0] - t[0], b[1] - t[1], b[2] - t[2]]; const n = [-(e[1] * f[2] - e[2] * f[1]), -(e[2] * f[0] - e[0] * f[2]), -(e[0] * f[1] - e[1] * f[0])], l = Math.hypot(...n) || 1, s = (k < 6 ? n[1] > 0 : n[2] < 0) ? -1 : 1; return p.v(q[0], q[1], q[2], n[0] / l * s, n[1] / l * s, n[2] / l * s, ice, .1, .1, K.ice); }));
    for (let a = 0; a < V.length - 1; a++) for (let k = 0; k < V[0].length - 1; k++) p.quad(V[a][k], V[a][k + 1], V[a + 1][k + 1], V[a + 1][k]);
    // the hill above the cave: cut face towards us, snow on top
    for (let a = 0; a < P.length - 1; a++) { const A = ids[a][0], B = ids[a + 1][0], ta = A[1] + 60 + noise2(A[0] * .012, 8) * 60, tb = B[1] + 60 + noise2(B[0] * .012, 8) * 60; p.face([A, B, [B[0], tb, 34], [A[0], ta, 34]], rock, 0, .5, K.strata); const N = [0, .94, .34]; let pr = null; for (const [z, up] of [[34, 0], [0, 22], [-80, 26], [-180, -30], [-330, -200]]) { const v = [p.v(A[0], ta + up, z, ...N, col('#eaf3f9'), 0, .8, K.snow), p.v(B[0], tb + up, z, ...N, col('#eaf3f9'), 0, .8, K.snow)]; if (pr) p.quad(pr[0], pr[1], v[1], v[0]); pr = v; } }
    for (let a = 2; a < P.length - 1; a++) for (let q = 0; q < 3; q++) { const h = hash(a * 7 + q), z = 40 - h * 130, y = ids[a][1][1] + (z > 34 ? 10 : 0); if (Math.abs(z) < 16) continue; p.rod([P[a].x + h * 20, y + 4, z], [P[a].x + h * 20, y - 14 - hash(a + q * 9) * 34, z], 4.2, .2, 6, col('#c5eeff'), { k: K.ice, g: .2, cap: 0 }); }
    g.add(p.mesh(WORLD_DS)); return g;
  }
  loop(L, pal) {                                                    // corkscrew: in on the near lane, out on the far one
    const p = new Pen(), n = 72, w = 17, z = t => 17 - 34 * (t - Math.sin(t * 6.283) / 6.283 * .6), c = surfCol('metal', 'neon', pal), lc = col(pal.line);
    let pr = null; for (let i = 0; i <= n; i++) { const t = i / n, f = t * Math.PI * 2, s = Math.sin(f), k = Math.cos(f), x = L.cx + s * L.R, y = -(L.cy + k * L.R), zc = z(t), N = [-s, k, 0], o = 4, v = [p.v(x, y, zc + w, ...N, c, 0, .4, K.asphalt, t * 860, 1), p.v(x, y, zc - w, ...N, c, 0, .4, K.asphalt, t * 860, -1), p.v(x + s * o, y - k * o, zc + w, s, -k, 0, c, 0, .4, K.metal), p.v(x + s * o, y - k * o, zc - w, s, -k, 0, c, 0, .4, K.metal)], e = [[x - s, y + k, zc + w], [x - s, y + k, zc - w]]; if (pr) { p.quad(pr.v[0], v[0], v[1], pr.v[1]); p.quad(pr.v[2], pr.v[3], v[3], v[2]); for (const q of [0, 1]) p.rod(pr.e[q], e[q], 1.7, 1.7, 6, lc, { g: 2.6, cap: 0 }); } pr = { v, e };
      if (i % 9 === 0 && i > 8 && i < 64) { const b = [L.cx + s * (L.R + 34), -(L.cy + k * (L.R + 34)), zc]; p.rod([x + s * 3, y - k * 3, zc], b, 2, 2, 6, col('#6a7080'), { k: K.metal }); } }
    p.ring(L.cx, -L.cy, -30, L.R + 34, 2.6, 40, col('#6a7080'), { k: K.metal }); for (const s of [-1, 1]) for (const zz of [-30, -74]) p.rod([L.cx + s * (L.R + 34) * .8, -L.cy - (L.R + 34) * .6, -30], [L.cx + s * (L.R + 80), -L.cy - L.R - 20, zz], 4, 4, 8, col('#6a7080'), { k: K.metal });
    return p.mesh(WORLD_DS);
  }
  gate(g) {
    const pal = this.pal(g.zone), p = new Pen(), x = g.x, y = -g.y, a = col(pal.accent), st = col('#3a3f4b'), G = new T.Group();
    for (const s of [1, -1]) { p.box(x, y - 8, s * 48, 12, 118, 12, 0, st, { r: .4, t: .8 }); p.box(x - 5.2, y + 8, s * 48, 1.4, 90, 4, 0, a, { g: 2.2 }); }
    p.box(x, y + 104, 0, 12, 26, 112, 0, st, { r: .4, bottom: 1 }); p.box(x - 6, y + 103, 0, 1.4, 1.6, 110, 0, a, { g: 2.6 }); p.box(x - 6, y + 128, 0, 1.4, 1.6, 110, 0, a, { g: 2.6 });
    G.add(p.mesh()); G.add(sign(g.name.toUpperCase(), '#fff', x - 6.8, y + 117, 0, 100, 18)); return G;
  }
  finishGate(f) {
    const p = new Pen(), x = f.x, y = -f.y, G = new T.Group(); for (const s of [1, -1]) p.box(x, y - 8, s * 48, 12, 132, 12, 0, col('#e8ebf0'), { r: .4 });
    for (let i = 0; i < 14; i++) for (let j = 0; j < 4; j++) p.box(x - 1, y + 96 + j * 8, -52 + i * 8, 4, 8, 8, 0, (i + j) % 2 ? col('#f4f6fa') : col('#101216'), { r: .5, bottom: 1 });
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) p.box(x - 12 + j * 8, y + .1, -32 + i * 8, 8, .5, 8, 0, (i + j) % 2 ? col('#f4f6fa') : col('#101216'), { r: .6 });
    G.add(p.mesh()); return G;
  }
}
const signs = {};
function sign(txt, c, x, y, z, w, h) { let t = signs[txt]; if (!t) { const k = document.createElement('canvas'); k.width = 1024; k.height = 184; const q = k.getContext('2d'); q.fillStyle = c; q.textAlign = 'center'; q.textBaseline = 'middle'; let f = 118; do { q.font = `800 ${f}px Unbounded, sans-serif`; f -= 6; } while (q.measureText(txt).width > 980); q.fillText(txt, 512, 98); t = signs[txt] = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; }
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, transparent: true, color: new T.Color(1.5, 1.5, 1.5) })); m.rotation.y = -Math.PI / 2; m.position.set(x, y, z); return m; }
const WORLD_DS = WORLD.clone(); WORLD_DS.onBeforeCompile = WORLD.onBeforeCompile; WORLD_DS.customProgramCacheKey = () => 'drvds'; WORLD_DS.side = T.DoubleSide;
const COIN = WORLD.clone(); COIN.onBeforeCompile = WORLD.onBeforeCompile; COIN.customProgramCacheKey = () => 'drvcoin'; COIN.metalness = .3;
const liq = (body) => new T.ShaderMaterial({ uniforms: liqU, vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: `varying vec3 w; uniform float uT; uniform vec3 uFog; uniform vec2 uFogR; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ return n(p)*.55+n(p*2.1+5.)*.3+n(p*4.3)*.15; } void main(){ vec3 V=normalize(cameraPosition-w); vec3 c; ${body} float d=length(cameraPosition-w), f=smoothstep(uFogR.x,uFogR.y,d); c=mix(c,uFog,f*f); gl_FragColor=vec4(c,1.); }` });
export const liqU = { uT: { value: 0 }, uFog: { value: new T.Color() }, uFogR: { value: new T.Vector2(900, 3800) }, uSky: { value: new T.Color() } };
const LAVA = liq(`vec2 q=w.xz*.012; float a=fb(q+vec2(uT*.03,fb(q*1.7-uT*.05)*1.6)); float cr=smoothstep(.40,.56,a); c=mix(vec3(5.2,1.9,.32),vec3(.10,.02,.012),cr); c+=vec3(2.4,.45,.03)*smoothstep(.62,.40,a)*(.7+.3*sin(uT*2.+w.x*.03));`);
const WATER = liq(`vec2 q=w.xz*.03; float e=.6; vec2 g=vec2(fb(q+vec2(e*.1,uT*.12))-fb(q-vec2(e*.1,-uT*.12)),fb(q+vec2(uT*.1,e*.1))-fb(q+vec2(uT*.1,-e*.1))); vec3 N=normalize(vec3(-g.x*2.2,1.,-g.y*2.2)); float fr=pow(1.-max(0.,dot(N,V)),4.); c=mix(vec3(.012,.07,.11),uFog*1.1,.12+.8*fr); c+=vec3(1.4)*pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.4,.6,-.6)))),90.); float fl=smoothstep(.66,.7,fb(w.xz*.018+3.)); c=mix(c,vec3(.75,.88,.95),fl*.85);`);
WATER.uniforms = LAVA.uniforms = liqU;
const JETG = new T.CylinderGeometry(1, .6, 1, 20, 24, true).translate(0, .5, 0); JETG.keep = true; const DRAFTG = new T.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, .5, 0); DRAFTG.keep = true;
const GEYSER = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: {}, vertexShader: 'uniform float uT,uH; varying vec2 q; void main(){ q=uv; vec3 p=position; float r=20.+p.y*46.; r*=1.+.16*sin(p.y*22.-uT*16.+atan(p.z,p.x)*3.); p.xz*=r; p.y*=uH*620.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }', fragmentShader: 'uniform float uT,uH; varying vec2 q; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } void main(){ if(uH<=.001) discard; float a=n(vec2(q.x*14.,q.y*9.-uT*7.))*.6+n(vec2(q.x*28.,q.y*20.-uT*11.))*.4; float s=smoothstep(.25+q.y*.45,.8,a); vec3 c=mix(vec3(1.6,.35,.05),vec3(3.6,2.1,.7),s*(1.-q.y)); gl_FragColor=vec4(c*s,s*(1.-pow(q.y,3.))); }' });
const DRAFT = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: {}, vertexShader: 'uniform float uT,uW; varying vec2 q; void main(){ q=uv; vec3 p=position; p.xz*=uW*(.55+p.y*.5); p.y*=900.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }', fragmentShader: 'uniform float uT; varying vec2 q; void main(){ float a=q.x*26.; float id=floor(a); float r=fract(sin(id*91.7)*437.5); float f=abs(fract(a+sin(q.y*14.+uT+id)*.18)-.5); float t=fract(q.y*1.3-uT*(.35+r*.4)+r); float l=smoothstep(.1,.0,f)*smoothstep(0.,.3,t)*smoothstep(1.,.55,t); gl_FragColor=vec4(vec3(1.25),l*.55*sin(q.y*3.1416)); }' });
