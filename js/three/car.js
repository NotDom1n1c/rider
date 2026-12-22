/* DRIVER — real 3D cars.
   Every body is lofted from the same side outline the 2D art and the physics use (h = height above the road,
   x = forward), with wheel openings cut into the sides. Doors, bonnet, boot lid, bumpers, wings and wheels are
   separate meshes over a dark inner shell, so a crash can really take them off. */
import * as T from './lib/three.module.js';

const G = 21;                                   // wheel bottoms sit 21 below the body centre (same as the physics)
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function curve(P) {                             // smooth interpolation through [x, value] points (monotone cubic)
  const n = P.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return x => {
    if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0; while (x > P[i + 1][0]) i++;
    const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return P[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + P[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}

/* belt = shoulder line, top = roof line, plan = half width along the car, cab = [rear glass foot, roof rear, roof front, windscreen foot] */
export const SPEC = {
  rider:   { bot: 4, plan: [[-25.5, 10.2], [-20, 12.6], [-13, 13], [0, 11.8], [14, 12.6], [22, 11.4], [27.5, 7.5]],
             belt: [[-25.5, 13], [-15, 15.6], [0, 13.6], [14, 13.6], [22, 11], [27.5, 7.6]],
             top: [[-25.5, 13.6], [-15, 17], [-6, 22.6], [2, 24], [8, 22.4], [16, 15], [23, 11.8], [27.5, 8]],
             cab: [-15, -5, 5, 15.5], door: [-8, 9], roofW: .6, wing: { x: -23.5, h: 22.5, w: 12.5, c: 7 }, exhaust: 2, stripe: 0, intake: 1 },
  muscle:  { bot: 4.6, plan: [[-27.5, 11.4], [-18, 13], [0, 12.4], [18, 13], [26, 12.4], [29.5, 10.8]],
             belt: [[-27.5, 14.4], [-16, 15.6], [0, 14.8], [12, 14.6], [26, 13.8], [29.5, 11.6]],
             top: [[-27.5, 15], [-18, 16.2], [-9, 23], [3, 23.6], [6, 22.4], [12, 15.6], [26, 14.8], [29.5, 12]],
             cab: [-18, -9, 4, 12], door: [-9, 9], roofW: .72, scoop: [18, 15.2], exhaust: 2, stripe: 2, chrome: 1 },
  rally:   { bot: 5, plan: [[-22.5, 11], [-15, 12.8], [0, 12.2], [15, 12.8], [21, 11.8], [24.5, 9.6]],
             belt: [[-22.5, 15.6], [-10, 16], [4, 15.6], [12, 14.8], [21, 13.6], [24.5, 11]],
             top: [[-22.5, 20], [-21, 24], [-16, 25.6], [3, 25.6], [6, 23.8], [12.5, 16], [21, 14.4], [24.5, 11.6]],
             cab: [-22.6, -20, 4, 12.5], door: [-6, 9], roofW: .8, wing: { x: -23, h: 26.4, w: 10.5, c: 5, roof: 1 }, bar: [-3, 26.8, 3], num: '7', flaps: 1, exhaust: 1 },
  monster: { bot: 17, plan: [[-27, 11], [-18, 11.8], [0, 11.8], [18, 11.8], [25, 11], [28.5, 9.6]],
             belt: [[-27, 26], [-6, 26.2], [12, 25.4], [25, 24.4], [28.5, 21.6]],
             top: [[-27, 26.2], [-7.4, 26.4], [-6, 33.6], [-3, 35], [5, 35], [7, 33.4], [13, 26.2], [25, 25], [28.5, 22]],
             cab: [-7.6, -5, 5.6, 13], door: [-5, 10], roofW: .78, bed: [-26, -8.5, 20.5], bar: [1.5, 36.2, 4], noArch: 1, frame: 1, exhaust: 2, tw: 9 },
  buggy:   { bot: 7.5, plan: [[-22, 7.5], [-14, 9], [4, 9], [18, 7], [26, 4]],
             belt: [[-22, 14.5], [-10, 15.4], [6, 15.2], [18, 14.8], [26, 11.6]],
             top: [[-22, 15], [-10, 15.8], [6, 15.8], [18, 15.4], [26, 12]],
             noArch: 1, open: 1, cage: 1, driver: [-3, 21.5], engine: 1, spare: 1, tw: 6 },
  formula: { bot: 5, plan: [[-25, 4.4], [-14, 7], [-4, 8.6], [6, 6.4], [16, 4], [31, 2.4]],
             belt: [[-25, 11.5], [-10, 13], [2, 12.6], [12, 11.4], [31, 7]],
             top: [[-25, 13], [-14, 15.6], [-8, 21], [-6, 21.4], [-4.4, 15.4], [4, 14], [12, 12.4], [31, 7.6]],
             noArch: 1, open: 1, halo: 1, driver: [-.5, 17], pods: 1, wing: { x: -26.5, h: 24, w: 11, c: 8, tall: 1 }, fwing: 1, num: '1', tw: 6.4 },
  pickup:  { bot: 5.4, plan: [[-28.5, 12], [-18, 12.8], [0, 12.8], [18, 12.8], [25, 12], [28.5, 10.6]],
             belt: [[-28.5, 16.6], [-7, 16.8], [10, 16.4], [25, 15], [28.5, 12.4]],
             top: [[-28.5, 16.8], [-8.2, 17], [-7, 25.4], [-4, 27], [4, 27], [6, 25.4], [12, 17.2], [25, 15.8], [28.5, 13]],
             cab: [-8.4, -6, 5, 12], door: [-6, 9], roofW: .82, bed: [-27.4, -9.5, 10], cargo: 1, chrome: 1, exhaust: 1 },
  retro:   { bot: 5.6, plan: [[-25, 7.5], [-19, 10.4], [-6, 10.8], [8, 10.6], [18, 9.4], [25, 6.6]],
             belt: [[-25, 10], [-18, 15.4], [-4, 17], [10, 16.4], [19, 14.4], [25, 9.6]],
             top: [[-25, 10.6], [-20, 18.6], [-12, 25.4], [0, 28.4], [6, 26.6], [12.6, 18.4], [20, 15.4], [25, 10.4]],
             cab: [-18, -9, 4, 12.6], door: [-7, 8], roofW: .7, fenders: 1, roundLamps: 1, chrome: 1, exhaust: 2, board: 1 }
};

const cache = {};
function std(color, rough, metal, extra) { return new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra)); }
export const M = {
  dark: std('#0d0f13', .85, .1, { side: T.DoubleSide }), trim: std('#1a1d23', .55, .3), metal: std('#a9b0bb', .32, .95), chrome: std('#e9edf2', .1, 1),
  rubber: std('#15161a', .92, 0), rim: std('#c3c9d3', .26, .95), disc: std('#6d727b', .4, .9), wood: std('#a8763f', .8, 0),
  skin: std('#e9edf5', .3, .05), glass: new T.MeshPhysicalMaterial({ color: '#0a1016', roughness: .04, metalness: 0, transparent: true, opacity: .74, envMapIntensity: 1.6, side: T.DoubleSide }),
  lamp: new T.MeshStandardMaterial({ color: '#fff3cf', emissive: '#ffe9b0', emissiveIntensity: 3.2, roughness: .2 }),
  tail: new T.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1a1a', emissiveIntensity: 2.4, roughness: .3 }),
  amber: new T.MeshStandardMaterial({ color: '#ffd873', emissive: '#ffb52e', emissiveIntensity: 3, roughness: .3 })
};
const paints = {}, cctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
export function css(col) { cctx.fillStyle = '#000'; cctx.fillStyle = col; return cctx.fillStyle; }          // "hsl(94 78% 55%)" -> "#rrggbb"
function paint(col, dim) {
  const k = col + dim; if (paints[k]) return paints[k];
  const c = new T.Color(css(col)); if (dim) c.multiplyScalar(dim);
  return paints[k] = new T.MeshPhysicalMaterial({ color: c, roughness: .38, metalness: .3, envMapIntensity: .8, clearcoat: 1, clearcoatRoughness: .05, side: T.DoubleSide });
}

/* loft one body; returns { partName: BufferGeometry } */
function loft(key, model) {
  if (cache[key]) return cache[key];
  const S = SPEC[key], plan = curve(S.plan), belt = curve(S.belt), top = curve(S.top);
  const x0 = S.plan[0][0], x1 = S.plan[S.plan.length - 1][0], R = model.r + 1.7, cab = S.cab;
  const xs = []; const n0 = Math.round((x1 - x0) / .8); for (let i = 0; i <= n0; i++) { const x = x0 + (x1 - x0) * i / n0; if (S.noArch || !model.wheels.some(w => Math.abs(x - w) < R + .3)) xs.push(x); }
  if (!S.noArch) for (const w of model.wheels) { for (let k = 0; k <= 26; k++) xs.push(w - R * Math.cos(k / 26 * Math.PI)); xs.push(w - R - .04, w + R + .04); }
  xs.sort((a, b) => a - b); const n = xs.length - 1;
  const arch = x => { if (S.noArch) return 0; let a = 0; for (const wx of model.wheels) { const d = Math.abs(x - wx); if (d < R + .01) a = Math.max(a, model.r + Math.sqrt(Math.max(0, R * R - d * d))); } return a; };
  const inBed = x => S.bed && x > S.bed[0] && x < S.bed[1];
  const rows = xs.map(x => {
    const w = plan(x), b = Math.max(belt(x), S.bot + 3), t = Math.max(top(x), b + .25), a = Math.max(S.bot, arch(x)), g = clamp((t - b) / 5, 0, 1);
    const lo = Math.min(a, b - 1.2), mid = Math.max(lo + .5, S.bot + (b - S.bot) * .5), rw = w * (S.roofW || .62);
    const L = (p, q) => p + (q - p) * g;
    if (inBed(x)) return [[0, S.bot], [w - 6.5, S.bot], [w - 6.5, lo], [w * .975, lo], [w, mid], [w * .995, b - 1], [w * .97, b], [w * .9, b], [w * .88, S.bed[2]], [w * .5, S.bed[2]], [0, S.bed[2]]];
    return [[0, S.bot], [Math.max(1, w - 6.5), S.bot], [Math.max(1, w - 6.5), lo], [w * .965, lo], [w, mid], [w * .985, b - 1.3], [w * .93, b - .15],
      [L(w * .72, w * .87), L(b + (t - b) * .55, b + .5)], [L(w * .5, rw + .6), L(b + (t - b) * .8, t - 1.7)], [L(w * .3, rw * .8), L(b + (t - b) * .95, t - .25)], [0, t]];
  });
  const J = rows[0].length, out = {};
  const part = name => out[name] || (out[name] = { p: [], i: [], m: new Map() });
  const vid = (P, i, j, s) => { const k = i * 64 + j * 2 + (s < 0 ? 1 : 0); let v = P.m.get(k); if (v == null) { v = P.p.length / 3; P.m.set(k, v); const q = rows[i][j]; P.p.push(xs[i], q[1], q[0] * s); } return v; };
  const nm = (x, j, s) => {
    if (j < 3) return 'under';
    if (x > x1 - 3.4) return 'bumperF'; if (x < x0 + 3.2) return 'bumperR';
    const side = s > 0 ? 'L' : 'R';
    if (inBed(x)) return j >= 7 ? 'under' : 'body';
    if (cab) {
      const inCab = x > cab[0] && x < cab[3];
      if (inCab && j === 7 && x > cab[0] + 1.6 && x < cab[3] - 1.6 && Math.abs(x - (S.door[0])) > .8) return 'glass';      // side windows, body-coloured pillars
      if (j >= 8 && x > cab[2] + .6 && x < cab[3] - .4) return 'glass';                                                    // windscreen
      if (j >= 8 && x > cab[0] + .6 && x < cab[1] - .6) return 'glass';                                                    // rear window
      if (j >= 3 && j <= 6 && x > S.door[0] && x < S.door[1]) return 'door' + side;
      if (j >= 6 && x >= cab[3] - .4) return 'hood';
      if (j >= 6 && x <= cab[0] + .6) return 'trunk';
    } else if (j >= 7 && x > 7) return 'hood';
    if (S.open && j >= 8 && x > -7 && x < 3.5 && S.driver) return 'under';                                                  // cockpit opening
    return 'body';
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < J - 1; j++) for (const s of [1, -1]) {
    const P = part(nm((xs[i] + xs[i + 1]) / 2, j, s));
    const a = vid(P, i, j, s), b = vid(P, i + 1, j, s), c = vid(P, i + 1, j + 1, s), d = vid(P, i, j + 1, s);
    s > 0 ? P.i.push(a, b, c, a, c, d) : P.i.push(a, c, b, a, d, c);
  }
  for (const [i, name, f] of [[0, 'bumperR', 1], [n, 'bumperF', -1]]) {                                                     // close nose and tail
    const P = part(name), base = P.p.length / 3, pts = [];
    for (let j = 3; j < J; j++) pts.push([rows[i][j][1], rows[i][j][0]]); for (let j = J - 2; j >= 3; j--) pts.push([rows[i][j][1], -rows[i][j][0]]);
    P.p.push(xs[i] - f * .6, (belt(xs[i]) + S.bot) / 2, 0); pts.forEach(q => P.p.push(xs[i], q[0], q[1]));
    for (let k = 0; k < pts.length; k++) { const u = base + 1 + k, v = base + 1 + (k + 1) % pts.length; f > 0 ? P.i.push(base, v, u) : P.i.push(base, u, v); }
  }
  const geo = {};
  for (const k in out) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(out[k].p, 3)); g.setIndex(out[k].i); g.computeVertexNormals(); g.computeBoundingBox(); geo[k] = g; }
  return cache[key] = { geo, S, plan, belt, top, x0, x1 };
}

const wheelCache = {};
function wheel(r, w, knobby, accent) {
  const key = r + '|' + w + '|' + knobby; let g = wheelCache[key];
  if (!g) {
    const hw = w / 2, ri = r * .64;
    const prof = [[ri, -hw * .92], [r * .9, -hw], [r * .985, -hw * .8], [r, -hw * .45], [r, hw * .45], [r * .985, hw * .8], [r * .9, hw], [ri, hw * .92], [ri * .97, hw * .5], [ri * .97, -hw * .5], [ri, -hw * .92]].map(p => new T.Vector2(p[0], p[1]));
    g = wheelCache[key] = { tyre: new T.LatheGeometry(prof, 36).rotateX(Math.PI / 2), rim: new T.LatheGeometry([[ri * .98, hw * .5], [ri * .99, hw * .8], [ri * .88, hw * .86], [ri * .84, hw * .3], [ri * .84, -hw * .5]].map(p => new T.Vector2(p[0], p[1])), 32).rotateX(Math.PI / 2) };
    const sp = new T.Shape(); sp.moveTo(-r * .1, 0); sp.lineTo(-r * .055, ri * .9); sp.lineTo(r * .055, ri * .9); sp.lineTo(r * .1, 0);
    g.spoke = new T.ExtrudeGeometry(sp, { depth: .8, bevelEnabled: true, bevelSize: .16, bevelThickness: .16, bevelSegments: 1 }).translate(0, 0, hw * .42);
    g.disc = new T.CylinderGeometry(ri * .66, ri * .66, .5, 24).rotateX(Math.PI / 2); g.hub = new T.CylinderGeometry(r * .15, r * .18, .9, 12).rotateX(Math.PI / 2).translate(0, 0, hw * .62);
    g.knob = new T.BoxGeometry(r * .34, r * .16, w * .46);
  }
  const o = new T.Group(), spin = new T.Group(); o.add(spin); o.spin = spin;
  spin.add(new T.Mesh(g.tyre, M.rubber), new T.Mesh(g.rim, M.rim), new T.Mesh(g.hub, M.chrome));
  for (let i = 0; i < 5; i++) { const m = new T.Mesh(g.spoke, accent); m.rotation.z = i * Math.PI * 2 / 5; spin.add(m); }
  if (knobby) for (let i = 0; i < 32; i++) { const a = i * Math.PI / 16, m = new T.Mesh(g.knob, M.rubber); m.position.set(Math.cos(a) * r, Math.sin(a) * r, (i % 2 ? 1 : -1) * w * .24); m.rotation.z = a + Math.PI / 2; spin.add(m); }
  bake(spin); o.add(new T.Mesh(g.disc, M.disc));
  o.traverse(m => { if (m.isMesh) m.castShadow = true; });
  return o;
}
/* bake all meshes below a group into one mesh per material (few draw calls) */
export function bake(root, skip) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map(), gone = [], v = new T.Vector3(), nm = new T.Matrix3(), mm = new T.Matrix4();
  root.traverse(o => { if (!o.isMesh || (skip && skip(o))) return; if (!by.has(o.material)) by.set(o.material, { p: [], n: [], u: [], i: [] }); const B = by.get(o.material), g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, base = B.p.length / 3; mm.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(mm);
    for (let k = 0; k < P.count; k++) { v.fromBufferAttribute(P, k).applyMatrix4(mm); B.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); B.n.push(v.x, v.y, v.z); B.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0); }
    const flip = mm.determinant() < 0; if (g.index) { const I = g.index; for (let k = 0; k < I.count; k += 3) flip ? B.i.push(base + I.getX(k), base + I.getX(k + 2), base + I.getX(k + 1)) : B.i.push(base + I.getX(k), base + I.getX(k + 1), base + I.getX(k + 2)); } else for (let k = 0; k < P.count; k++) B.i.push(base + k); gone.push(o); });
  gone.forEach(o => o.parent && o.parent.remove(o));
  for (const [mat, B] of by) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(B.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(B.u, 2)); g.setIndex(B.i); const m = new T.Mesh(g, mat); m.castShadow = mat !== M.glass; m.receiveShadow = true; root.add(m); }
  return root;
}
const cyl = (r, l, mat, seg) => new T.Mesh(new T.CylinderGeometry(r, r, l, seg || 12), mat);
function tube(pts, r, mat) { return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), false, 'catmullrom', .12), pts.length * 8, r, 8), mat); }
function rbox(w, h, d, r, mat) {                                     // box with rounded long edges
  const s = new T.Shape(), a = w / 2 - r, b = h / 2 - r; s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b);
  const g = new T.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 2 }); g.translate(0, 0, -(d - 2 * r) / 2);
  return new T.Mesh(g, mat);
}
const numTex = {};
function numberPlate(txt) {
  if (!numTex[txt]) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill(); x.fillStyle = '#111'; x.font = '800 88px Outfit, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 64, 70); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; numTex[txt] = new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 }); }
  return numTex[txt];
}

/* the whole car. returned group: origin = body centre (like the physics), +x forward, y up.
   car.parts = everything a crash can tear off, car.wheels = [rear, front] pairs in the order of the physics */
export function buildCar(bd, modelDef) {
  const key = SPEC[bd.model] ? bd.model : 'rider', B = loft(key, modelDef), S = B.S;
  const car = new T.Group(), body = new T.Group(); body.position.y = -G; car.add(body);
  const col = paint(bd.color), hi = paint(bd.accent), dk = paint(bd.color, .42), parts = {};
  const add = (name, m, breakable) => { m.traverse(o => { if (o.isMesh) o.castShadow = o.material !== M.glass; }); body.add(m); if (breakable) { m.name = name; parts[name] = m; } return m; };
  for (const k in B.geo) {
    const mat = k === 'under' ? M.dark : k === 'glass' ? M.glass : col, m = new T.Mesh(B.geo[k], mat);
    add(k, m, !['under', 'body', 'glass'].includes(k)); if (k === 'glass') car.glass = m;
  }
  // inner shell: what you see once a panel is gone
  const cg = new T.Group(), L = B.x1 - B.x0;
  const eng = rbox(L * .22, 5, 11, .6, M.trim); eng.position.set(B.x1 - L * .2, B.belt(B.x1 - L * .2) - 4, 0); cg.add(eng);
  for (let i = 0; i < 4; i++) { const p = cyl(.7, 7, M.metal, 8); p.rotation.x = Math.PI / 2; p.position.set(B.x1 - L * .2 - 3 + i * 2, B.belt(B.x1 - L * .2) - 1.6, 0); cg.add(p); }
  const tub = rbox(L * .8, 3, Math.max(3, B.plan(0) * 1.3), .5, M.dark); tub.position.set(0, S.bot + 2, 0); cg.add(tub); add('core', cg);
  // driver
  const D = new T.Group(), dx = S.driver ? S.driver[0] : (S.cab ? (S.cab[1] + S.cab[2]) / 2 - 1 : 0), dh = S.driver ? S.driver[1] : B.top(dx) - 5.6;
  const helmet = new T.Mesh(new T.SphereGeometry(3.1, 20, 14), hi), visor = new T.Mesh(new T.SphereGeometry(3.2, 20, 8, -.9, 1.8, 1.15, .62), M.dark); visor.rotation.y = 0; helmet.scale.set(1.08, 1, .95);
  const torso = rbox(4.2, 6.5, 6, 1, M.trim); torso.position.set(-1.2, -5.6, 0); D.add(helmet, visor, torso);
  visor.rotation.y = Math.PI / 2 + Math.PI / 2; D.position.set(dx, dh, S.open ? 0 : B.plan(dx) * .34); add('driver', D); car.driver = D;

  // lamps
  const lampAt = (x, side, mat, sx, sy, sz, round) => { const m = round ? new T.Mesh(new T.SphereGeometry(sz, 16, 12), mat) : rbox(sx, sy, sz, .25, mat); if (round) m.scale.x = .55; const h = B.belt(x) - (B.belt(x) - S.bot) * .28; m.position.set(x - (round ? 0 : sx * .1), h, side * (B.plan(x) - sz * .62)); return m; };
  if (key !== 'formula') for (const s of [1, -1]) {
    const f = lampAt(B.x1 - (S.roundLamps ? 1.8 : .9), s, M.lamp, 1.6, S.chrome ? 2.2 : 1.5, S.roundLamps ? 1.9 : key === 'buggy' ? 1.4 : 3.6, S.roundLamps || key === 'buggy'); add('lamp', f);
    const t = lampAt(B.x0 + .3, s, M.tail, 1, S.chrome ? 2.2 : 1.3, key === 'rider' ? 6 : 3); add('tail', t);
  } else { const t = rbox(1, 2.2, 1.6, .2, M.tail); t.position.set(-25.6, 9, 0); add('tail', t); }

  if (S.wing) {
    const W = S.wing, g = new T.Group(), sh = new T.Shape(); sh.moveTo(-W.c / 2, .9); sh.quadraticCurveTo(0, 1.5, W.c / 2, 0); sh.quadraticCurveTo(0, .4, -W.c / 2, .9);
    const blade = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: W.w * 2, bevelEnabled: true, bevelSize: .18, bevelThickness: .2, bevelSegments: 1 }).translate(0, 0, -W.w), dk); g.add(blade);
    for (const s of [1, -1]) { const e = rbox(W.c + 1, W.tall ? 6.5 : 2.6, .6, .2, col); e.position.set(0, W.tall ? -1.2 : .3, s * W.w); g.add(e); if (!W.roof) { const h = W.h - B.top(W.x) + 1.5, p = rbox(1.6, h, .7, .2, M.trim); p.position.set(1, -h / 2, s * W.w * .5); p.rotation.z = -.16; g.add(p); } }
    if (W.tall) { const b2 = blade.clone(); b2.position.set(-1.4, -2.6, 0); b2.scale.set(.7, 1, .96); g.add(b2); }
    g.position.set(W.x, W.h, 0); add('wing', g, true);
  }
  if (S.fwing) { const g = new T.Group(), a = rbox(6, .7, 22, .25, dk), b = rbox(3.4, .5, 21, .2, hi); b.position.set(-1.6, 1.3, 0); g.add(a, b); for (const s of [1, -1]) { const e = rbox(7, 3.4, .5, .2, col); e.position.set(0, 1, s * 11); g.add(e); } g.position.set(30, 4, 0); add('fwing', g, true); }
  if (S.pods) for (const s of [1, -1]) { const p = rbox(19, 6.4, 5.4, 1.5, col); p.position.set(-5, 8.6, s * 9.4); add('pod' + (s > 0 ? 'L' : 'R'), p, true); const o = rbox(.8, 4, 3.6, .2, M.dark); o.position.set(9.6, 0, 0); p.add(o); }
  if (S.halo) { const h = tube([[-6, 14.6, 3.4], [-2, 19.8, 3.6], [3.4, 20, 0], [-2, 19.8, -3.6], [-6, 14.6, -3.4]], .55, M.trim), p = tube([[3.4, 20, 0], [6, 14.2, 0]], .5, M.trim); add('halo', h); add('halo', p); }
  if (S.stripe) for (const [from, to, owner] of [[B.x0 + .4, S.cab[0], 'trunk'], [S.cab[1] - .4, S.cab[2] + .4, null], [S.cab[3], B.x1 - .4, 'hood']]) for (const z of [-2.7, 2.7]) {   // racing stripes ride on the panel they are painted on
    const pos = [], idx = []; let k = 0;
    for (let x = from; ; x = Math.min(to, x + .8)) { const y = B.top(x) + .1; pos.push(x, y, z - 1.5, x, y, z + 1.5); if (k) idx.push(k * 2 - 2, k * 2 - 1, k * 2 + 1, k * 2 - 2, k * 2 + 1, k * 2); k++; if (x >= to) break; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, stripeMat); if (owner && parts[owner]) parts[owner].add(m); else add('stripe', m);
  }
  if (S.scoop) { const sc = rbox(8, 2.6, 7, .8, dk); sc.position.set(S.scoop[0], S.scoop[1] + .8, 0); add('scoop', sc, true); const o = rbox(.6, 1.6, 5.6, .15, M.dark); o.position.set(4, .1, 0); sc.add(o); }
  if (S.bar) { const g = new T.Group(), b = rbox(1.6, 1, 17, .3, M.trim); g.add(b); for (let i = 0; i < S.bar[2]; i++) { const l = cyl(1.5, 1.6, M.trim, 16), e = cyl(1.25, .3, M.amber, 16); l.rotation.z = e.rotation.z = Math.PI / 2; l.position.set(.4, 1.2, (i - (S.bar[2] - 1) / 2) * 4.2); e.position.set(1.3, 1.2, l.position.z); g.add(l, e); } g.position.set(S.bar[0], S.bar[1], 0); add('bar', g, true); }
  if (S.num) for (const s of [1, -1]) { const m = new T.Mesh(new T.CircleGeometry(S.pods ? 2.2 : 3.6, 24), numberPlate(S.num)); m.position.set(S.pods ? -4 : 1, S.pods ? 8.8 : 11.4, s * (S.pods ? 12.2 : B.plan(1) + .12)); if (s < 0) m.rotation.y = Math.PI; add('num', m); }
  if (S.intake) for (const s of [1, -1]) { const m = rbox(6, 3, 1.4, .4, M.dark); m.position.set(-4.4, 8, s * (B.plan(-4.4) - .35)); m.rotation.z = -.3; add('intake', m); }
  if (S.chrome) { for (const [x, d] of [[B.x1 - .2, 1], [B.x0 - .1, -1]]) { const m = tube([[x - d * 3, 7, -12.4], [x + d * .6, 7, -9], [x + d * 1, 7, 0], [x + d * .6, 7, 9], [x - d * 3, 7, 12.4]], .95, M.chrome); add(d > 0 ? 'barF' : 'barR', m, true); } const gr = new T.Group(); for (let i = 0; i < 4; i++) { const b = rbox(.7, .45, 12, .12, M.chrome); b.position.y = i * 1.15; gr.add(b); } gr.position.set(B.x1 - .1, 8.8, 0); add('grille', gr); }
  else if (!S.open) { const gr = rbox(1.2, 2.6, B.plan(B.x1 - 1) * 1.5, .3, M.dark); gr.position.set(B.x1 - .2, S.bot + 2.2, 0); add('grille', gr); }
  if (S.exhaust) for (const s of S.exhaust > 1 ? [1, -1] : [1]) { const p = new T.Mesh(new T.CylinderGeometry(1, 1, 4.5, 14, 1, true), M.chrome); p.material.side = T.DoubleSide; p.rotation.z = Math.PI / 2; p.position.set(B.x0 - .8, S.bot + 1, s * 5.6); add('ex', p); }
  if (S.fenders) for (const wx of modelDef.wheels) for (const s of [1, -1]) { const g = new T.TorusGeometry(modelDef.r + 1.9, 2.5, 12, 22, Math.PI * 1.02), m = new T.Mesh(g, dk); m.scale.z = 1.25; m.position.set(wx, modelDef.r - .2, s * 9.6); add('fender' + wx + s, m, true); }
  if (S.board) for (const s of [1, -1]) { const m = rbox(16, 1.1, 3.4, .4, M.chrome); m.position.set(0, 5.8, s * 11); add('board', m); }
  if (S.flaps) for (const s of [1, -1]) { const m = rbox(.5, 5, 4.6, .1, M.trim); m.position.set(-22, 4.8, s * 9.6); add('flap', m); }
  if (S.cargo) { const c = rbox(7.4, 6.4, 8, .3, M.wood); c.position.set(-20, 13.6, -2); add('cargo', c, true); const b = cyl(2.6, 7, paint('#2f6b8a'), 18); b.position.set(-13, 13.8, 5); add('cargo2', b, true); }
  if (S.frame) { const f = rbox(44, 3, 9, .6, M.trim); f.position.y = 15.6; add('frame', f); for (const wx of modelDef.wheels) { const ax = cyl(1.5, 25, M.metal); ax.rotation.x = Math.PI / 2; ax.position.set(wx, 11, 0); add('axle', ax); for (const s of [1, -1]) { const h = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 10; h.push([wx + Math.cos(a) * 1.7, 11 + i / 40 * 7, s * 7.6 + Math.sin(a) * 1.7]); } add('spring', tube(h, .38, M.amberMetal || (M.amberMetal = std('#ffb52e', .35, .6)))); } } }
  if (S.cage) {
    const t = (...p) => add('cage', tube(p, .72, hi));
    for (const s of [1, -1]) { t([-17, 15, 8 * s], [-12, 30.4, 6.6 * s], [4, 30.4, 6.6 * s], [13, 15.4, 7 * s]); t([4, 30.4, 6.6 * s], [20, 14.8, 5 * s]); t([-12, 30.4, 6.6 * s], [-4, 15.2, 8.6 * s]); }
    t([-12, 30.4, -6.6], [-12, 30.4, 6.6]); t([4, 30.4, -6.6], [4, 30.4, 6.6]); t([-12, 30.2, -6.4], [4, 30.2, 6.4]);
  }
  if (S.engine) { const e = rbox(9, 7, 9, .8, M.metal); e.position.set(-21, 16.6, 0); add('engine', e, true); for (const s of [1, -1]) add('pipe', tube([[-22, 18, 3 * s], [-26, 22.5, 4 * s], [-30, 22, 4.4 * s]], .8, M.chrome)); }
  if (S.spare) { const w = wheel(4.8, 3.4, true, hi); w.rotation.y = Math.PI / 2; w.position.set(-27.4, 13.6, 0); add('spare', w, true); }
  if (!S.open && !S.frame) for (const s of [1, -1]) { const m = rbox(1.6, 1.7, 2.6, .4, col); m.position.set(S.cab[3] - 4, B.belt(S.cab[3] - 4) + 1.6, s * (B.plan(S.cab[3] - 4) + 1)); add('mirror' + (s > 0 ? 'L' : 'R'), m, true); }

  // everything a crash can't tear off becomes a handful of meshes
  for (const k in parts) if (!parts[k].isMesh || parts[k].children.length) bakeKeep(parts[k]);
  const owned = new Set([car.glass]); for (const k in parts) parts[k].traverse(o => owned.add(o));
  bake(body, o => owned.has(o));

  // wheels: outside face at the body side, open-wheelers further out
  const tw = S.tw || 5.4, wz = S.noArch ? (key === 'monster' ? 14.5 : 12) : B.plan(0) - tw / 2 + .3;
  car.wheels = modelDef.wheels.map((wx, i) => [1, -1].map(s => {
    const w = wheel(modelDef.r, tw, modelDef.knobby, hi); w.position.set(wx, modelDef.r - G, s * wz); if (s < 0) w.rotation.y = Math.PI; w.side = s; car.add(w); parts['wheel' + i + s] = w;
    if (S.noArch && !S.frame) { const arm = tube([[wx, modelDef.r, s * wz * .9], [wx + (i ? -5 : 5), modelDef.r + 2.5, s * 4]], .5, M.trim); add('arm', arm); }
    return w;
  }));
  car.parts = parts; car.spec = S; car.bodyGroup = body; car.B = B; car.halfW = wz + tw / 2;
  return car;
}
function bakeKeep(g) { if (g.isMesh) return; const P = g.parent, p = g.position.clone(), q = g.quaternion.clone(), s = g.scale.clone(); if (P) P.remove(g); g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.set(1, 1, 1); bake(g); g.position.copy(p); g.quaternion.copy(q); g.scale.copy(s); if (P) P.add(g); }
const stripeMat = new T.MeshPhysicalMaterial({ color: '#f4f6fa', roughness: .3, metalness: .1, clearcoat: 1, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });

/* put the wheels where the suspension really is */
export function poseWheels(car, wheels, r) {
  car.wheels.forEach((pair, i) => pair.forEach(w => {
    if (w.gone) return; const p = wheels && wheels[i];
    w.position.y = p ? -(p.ly + clamp(p.vis, -1, 12)) : r - G; w.spin.rotation.z = -(p ? p.rot : .6) * w.side;
  }));
}
