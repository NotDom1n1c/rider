/* ============================================================
   DRIVER — World: zones, procedural obstacles, collision segments
   and the moving parts of the track (bridges, seesaws, crushers ...)
   ============================================================ */
window.RIDER = window.RIDER || {};

(function (R) {
  'use strict';

  const BUCKET = 128;
  const PXM = 10;                      // world px per displayed metre
  const ZONE_M = 600;                  // length of one zone in metres

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  const D2R = Math.PI / 180;

  // ---------------- surfaces ----------------
  // mu = grip for engine/brake, roll = rolling resistance (px/s^2 at full load)
  const SURF = {
    asphalt: { mu: 1.0, roll: 18 },
    dirt:    { mu: 0.95, roll: 30 },
    sand:    { mu: 0.85, roll: 150 },
    snow:    { mu: 0.8, roll: 45 },
    ice:     { mu: 0.16, roll: 6 },
    basalt:  { mu: 1.0, roll: 22 },
    grass:   { mu: 0.9, roll: 30 },
    wood:    { mu: 0.95, roll: 26 },
    metal:   { mu: 0.9, roll: 16 },
    boost:   { mu: 1.0, roll: 0, boost: 1900 },
    bounce:  { mu: 0.9, roll: 30, bounce: 1 },
    rock:    { mu: 0.9, roll: 30 }
  };
  R.SURF = SURF;

  // ---------------- zones ----------------
  // pal: sky [top, bottom], far/near background, fill/fill2 ground, line = surface edge
  const ZONES = {
    neon: {
      name: 'Neon Circuit', surf: 'asphalt', g: 1, pit: 'void', weather: 'sparks',
      pool: [['boostGap', 3], ['loop', 2.4], ['rampGap', 2.5], ['rollers', 2], ['bigAir', 1.6], ['table', 1.5], ['whoops', 1.2], ['stepDown', 1]]
    },
    scrap: {
      name: 'Scrapyard', surf: 'dirt', g: 1, pit: 'void', weather: 'smog',
      pal: { sky: ['#f39a4a', '#46203a'], far: '#5a2c3c', near: '#311826', fill: '#3a261c', fill2: '#150c08', line: '#ffb85c', glow: '#ff9a3c', dust: '#c99a6b', accent: '#ffd166' },
      pool: [['crateWall', 3], ['tires', 2.2], ['seesaw', 2.4], ['crusher', 2.2], ['rampGap', 2], ['junk', 1.5], ['kicker', 1.2]]
    },
    canyon: {
      name: 'Dune Canyon', surf: 'sand', g: 1, pit: 'void', weather: 'sandwind',
      pal: { sky: ['#ffe2ad', '#e9825a'], far: '#cf6a48', near: '#a2452c', fill: '#b5602f', fill2: '#5a2410', line: '#ffe6b8', glow: '#ffc27a', dust: '#f0c48a', accent: '#ff8c42' },
      pool: [['bridge', 3], ['cliff', 2.4], ['mesa', 2.2], ['dunes', 2.2], ['rampGap', 1.6], ['stepDown', 1.2]]
    },
    glacier: {
      name: 'Glacier', surf: 'snow', g: 1, pit: 'water', weather: 'snow',
      pal: { sky: ['#071a33', '#2f6d8e'], far: '#18405e', near: '#2a6385', fill: '#d6edf7', fill2: '#4b7c99', line: '#ffffff', glow: '#a6ecff', dust: '#ffffff', accent: '#7dffd6' },
      pool: [['iceCave', 3], ['iceSlide', 2.4], ['rampGap', 2], ['kicker', 1.4], ['table', 1.4], ['whoops', 1]]
    },
    magma: {
      name: 'Magma Works', surf: 'basalt', g: 1, pit: 'lava', weather: 'embers',
      pal: { sky: ['#1c0606', '#5e1a0b'], far: '#3d1510', near: '#220b08', fill: '#211514', fill2: '#0b0606', line: '#ff8a3a', glow: '#ff5a1a', dust: '#ffb070', accent: '#ffcf3a' },
      pool: [['geyser', 3], ['crumble', 2.8], ['rampGap', 2.2], ['kicker', 1.2], ['whoops', 1], ['stepDown', 1]]
    },
    sky: {
      name: 'Sky Isles', surf: 'grass', g: 0.58, pit: 'cloud', weather: 'clouds',
      pal: { sky: ['#ffcfae', '#b88ed6'], far: '#efc0d9', near: '#fbe0ea', fill: '#6c9a4c', fill2: '#4d3426', line: '#d9ff9a', glow: '#f2ffcc', dust: '#ffffff', accent: '#ffe066' },
      pool: [['islands', 3], ['bouncePad', 2.4], ['updraft', 2.4], ['rampGap', 1.4], ['bigAir', 1.2]]
    }
  };
  R.ZONES = ZONES;
  const OTHER = ['scrap', 'canyon', 'glacier', 'magma', 'sky'];

  function paletteFromTheme(th) {
    return { sky: th.sky, far: th.mtn, near: th.fill, fill: th.fill, fill2: '#000000', line: th.line, glow: th.glow, dust: th.dust, accent: th.accent };
  }
  R.zonePalette = function (id, theme) { return id === 'neon' ? paletteFromTheme(theme) : ZONES[id].pal; };

  // ============================================================
  //  Moving parts. Each has segs (rebuilt every step), x0/x1 bounds,
  //  step(dt) and react(seg, px, py, ix, iy) to receive the car's push.
  // ============================================================
  function mkSeg(ax, ay, bx, by, surf, obj, flags) {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    const s = { ax, ay, bx, by, len, nx: dy / len, ny: -dx / len, tx: dx / len, ty: dy / len, surf, obj: obj || null, q: 0 };
    if (flags) Object.assign(s, flags);
    return s;
  }

  // rope bridge: position-based chain, pinned at both cliffs
  function Bridge(x1, y1, x2, y2, n, missing) {
    this.kind = 'bridge';
    this.nodes = [];
    const span = x2 - x1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const base = y1 + (y2 - y1) * t;
      this.nodes.push({ x: x1 + span * t, y: base + Math.sin(t * Math.PI) * span * 0.035, vx: 0, vy: 0, pin: i === 0 || i === n, base, max: base + 14 + Math.sin(t * Math.PI) * Math.min(48, span * 0.09) });
    }
    this.rest = [];
    for (let i = 0; i < n; i++) this.rest.push(Math.hypot(this.nodes[i + 1].x - this.nodes[i].x, this.nodes[i + 1].y - this.nodes[i].y));
    this.missing = missing || [];
    this.x0 = x1 - 10; this.x1 = x2 + 10;
    this.t = 0;
    this.segs = []; this.build();
  }
  Bridge.prototype.build = function () {
    const N = this.nodes; this.segs.length = 0;
    for (let i = 0; i < N.length - 1; i++) {
      if (this.missing.includes(i)) continue;
      const s = mkSeg(N[i].x, N[i].y, N[i + 1].x, N[i + 1].y, 'wood', this);
      s.i = i;
      s.vx0 = N[i].vx; s.vy0 = N[i].vy; s.vx1 = N[i + 1].vx; s.vy1 = N[i + 1].vy;
      this.segs.push(s);
    }
  };
  Bridge.prototype.segVel = function (s, px, py) {
    const t = clamp(((px - s.ax) * s.tx + (py - s.ay) * s.ty) / s.len, 0, 1);
    return [s.vx0 + (s.vx1 - s.vx0) * t, s.vy0 + (s.vy1 - s.vy0) * t];
  };
  Bridge.prototype.react = function (s, px, py, ix, iy) {
    const N = this.nodes, t = clamp(((px - s.ax) * s.tx + (py - s.ay) * s.ty) / s.len, 0, 1);
    const m = 0.4;
    const a = N[s.i], b = N[s.i + 1];
    if (!a.pin) { a.vx += ix * (1 - t) / m; a.vy += iy * (1 - t) / m; }
    if (!b.pin) { b.vx += ix * t / m; b.vy += iy * t / m; }
  };
  Bridge.prototype.step = function (dt, g) {
    const N = this.nodes; this.t += dt;
    const wind = Math.sin(this.t * 1.3) * 18;
    for (const p of N) {
      if (p.pin) continue;
      p.vy += g * dt; p.vx += wind * dt;
      p.vx *= 0.985; p.vy *= 0.985;
      p.ox = p.x; p.oy = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let it = 0; it < 22; it++) {
      for (let i = 0; i < N.length - 1; i++) {
        const a = N[i], b = N[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        const diff = (d - this.rest[i]) / d;
        const wa = a.pin ? 0 : b.pin ? 1 : 0.5, wb = b.pin ? 0 : a.pin ? 1 : 0.5;
        a.x += dx * diff * wa; a.y += dy * diff * wa;
        b.x -= dx * diff * wb; b.y -= dy * diff * wb;
      }
    }
    for (const p of N) {
      if (p.pin) continue;
      if (p.y > p.max) p.y = p.max;                 // ropes stop the planks sagging into a V
      p.vx = (p.x - p.ox) / dt; p.vy = (p.y - p.oy) / dt;
    }
    this.build();
  };

  // seesaw plank on a pivot; starts with its left end on the ground
  function Seesaw(px, py, L, maxA) {
    this.kind = 'seesaw';
    this.px = px; this.py = py; this.L = L; this.max = maxA;
    this.ang = -maxA; this.av = 0; this.Ip = 2.4 * (L / 2) * (L / 2);
    this.x0 = px - L / 2 - 10; this.x1 = px + L / 2 + 10;
    this.segs = []; this.thud = 0; this.build();
  }
  Seesaw.prototype.build = function () {
    const c = Math.cos(this.ang), s = Math.sin(this.ang), h = this.L / 2;
    this.segs.length = 0;
    // plank top surface sits 5px above the pivot line
    const ox = s * 5, oy = -c * 5;
    this.segs.push(mkSeg(this.px - c * h + ox, this.py - s * h + oy, this.px + c * h + ox, this.py + s * h + oy, 'wood', this));
  };
  Seesaw.prototype.segVel = function (sg, px, py) { return [-this.av * (py - this.py), this.av * (px - this.px)]; };
  Seesaw.prototype.react = function (sg, px, py, ix, iy) {
    this.av += ((px - this.px) * iy - (py - this.py) * ix) / this.Ip;
  };
  Seesaw.prototype.step = function (dt) {
    this.av *= 0.996;
    this.ang += this.av * dt;
    if (this.ang > this.max) { this.ang = this.max; if (this.av > 0.6) this.thud = 1; this.av = -this.av * 0.12; }
    if (this.ang < -this.max) { this.ang = -this.max; this.av = -this.av * 0.12; }
    this.build();
  };

  // basalt slab over lava: shakes when touched, then drops
  function Crumble(x1, x2, y) {
    this.kind = 'crumble';
    this.xa = x1; this.xb = x2; this.y = y; this.state = 0; this.t = 0; this.dy = 0; this.vy = 0; this.rot = 0;
    this.x0 = x1 - 4; this.x1 = x2 + 4; this.segs = []; this.build();
  }
  Crumble.prototype.build = function () {
    this.segs.length = 0;
    if (this.dy < 260) this.segs.push(mkSeg(this.xa, this.y + this.dy, this.xb, this.y + this.dy, 'basalt', this));
  };
  Crumble.prototype.segVel = function () { return [0, this.vy]; };
  Crumble.prototype.react = function () { if (this.state === 0) { this.state = 1; this.t = 0; this.cracked = true; } };
  Crumble.prototype.step = function (dt, g) {
    if (this.state === 1) { this.t += dt; if (this.t > 0.34) this.state = 2; }
    else if (this.state === 2) { this.vy += g * dt; this.dy += this.vy * dt; this.rot += dt * 0.6; }
    this.build();
  };

  // hydraulic crusher: slams onto the track on a fixed cycle
  function Crusher(x, w, gy, off) {
    this.kind = 'crusher';
    this.x = x; this.w = w; this.gy = gy; this.up = gy - 108; this.t = off; this.yb = this.up; this.vy = 0;
    this.x0 = x - 6; this.x1 = x + w + 6; this.segs = []; this.slam = 0; this.build();
  }
  Crusher.P = 2.7;
  Crusher.prototype.bottomAt = function (t) {
    const p = ((t % Crusher.P) + Crusher.P) % Crusher.P;
    if (p < 1.35) return this.up;
    if (p < 1.5) { const k = (p - 1.35) / 0.15; return this.up + (this.gy - this.up) * k * k; }
    if (p < 1.95) return this.gy;
    const k = (p - 1.95) / 0.75; return this.gy + (this.up - this.gy) * (k * k * (3 - 2 * k));
  };
  Crusher.prototype.build = function () {
    const x = this.x, w = this.w, b = this.yb, top = b - 64;
    this.segs.length = 0;
    this.segs.push(mkSeg(x + w, b, x, b, 'metal', this, { crush: true, soft: true }));   // underside (faces down)
    this.segs.push(mkSeg(x, b, x, top, 'metal', this, { soft: true }));                  // left wall (faces left)
    this.segs.push(mkSeg(x + w, top, x + w, b, 'metal', this, { soft: true }));          // right wall
    this.segs.push(mkSeg(x, top, x + w, top, 'metal', this, { soft: true }));            // top
  };
  Crusher.prototype.segVel = function () { return [0, this.vy]; };
  Crusher.prototype.react = function () {};
  Crusher.prototype.step = function (dt) {
    const prev = this.yb;
    this.t += dt;
    this.yb = this.bottomAt(this.t);
    this.vy = (this.yb - prev) / dt;
    if (prev < this.gy - 1 && this.yb >= this.gy - 0.5) this.slam = 1;
    this.build();
  };

  // ============================================================
  //  World
  // ============================================================
  function World(o) {
    this.seed = o.seed || (Math.random() * 1e9 | 0);
    this.rng = mulberry32(this.seed);
    this.baseY = o.baseY;
    this.d0 = o.difficulty || 1;
    this.diff = this.d0;
    this.phys = o.phys;                // { vmax, accel, g }
    this.buckets = new Map();
    this.qid = 1;
    this.runs = []; this.pits = []; this.ceils = []; this.loops = []; this.dyn = []; this.props = [];
    this.icicles = []; this.jets = []; this.coins = []; this.nitros = []; this.decor = []; this.gates = [];
    this.features = []; this.zones = []; this.hist = [];
    // zone order: neon first, the others shuffled (seeded); repeats as a new shuffled cycle
    this.zoneQueue = [];
    this.zoneIdx = -1;
    this.x = -700; this.y = this.baseY;
    this.surf = 'asphalt';
    this.newRun(false);
    this.plan = o.track || null;       // built by hand: [{ z: zone, k: obstacle, s: seed, q: size 0..1 }]
    this.pi = 0;
    if (this.plan) this.zoneQueue = [this.plan.length ? this.plan[0].z : 'neon'];
    this.nextZone();
    if (this.plan) { this.zone.x1 = Infinity; this.run.zone = this.zone.id; }
    this.flat(1150);
    this.decorate(-700, this.x);
  }
  World.PXM = PXM;

  World.prototype.r = function (a, b) {
    let t = this.rng();
    if (this.q != null) t = clamp(this.q * 0.86 + t * 0.14, 0, 0.9999);        // hand-built piece: the size slider decides, the dice only colour it
    return a + (b - a) * t;
  };
  World.prototype.ri = function (a, b) { return Math.floor(this.r(a, b + 1)); };

  World.prototype.nextZone = function () {
    if (!this.zoneQueue.length) {
      const q = OTHER.slice();
      for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
      if (this.zoneIdx < 0) q.unshift('neon'); else q.push('neon');
      this.zoneQueue = q;
    }
    const id = this.zoneQueue.shift();
    this.zoneIdx++;
    const z = { id, idx: this.zoneIdx, x0: this.x, x1: this.x + ZONE_M * PXM, def: ZONES[id] };
    this.zones.push(z);
    this.zone = z;
    this.run.island = this.run.island && id === 'sky';
    this.surf = z.def.surf;
    this.gm = z.def.g;
    this.diff = this.d0 + this.zoneIdx * 0.14;
    this.hist = [];
  };
  World.prototype.zoneAt = function (x) {
    const Z = this.zones;
    for (let i = Z.length - 1; i >= 0; i--) if (x >= Z[i].x0) return Z[i];
    return Z[0];
  };

  // ---------------- segment index ----------------
  World.prototype.addSeg = function (s) {
    const b0 = Math.floor(Math.min(s.ax, s.bx) / BUCKET), b1 = Math.floor(Math.max(s.ax, s.bx) / BUCKET);
    for (let b = b0; b <= b1; b++) {
      let arr = this.buckets.get(b);
      if (!arr) { arr = []; this.buckets.set(b, arr); }
      arr.push(s);
    }
    return s;
  };
  // all collision segments touching [x0, x1] (static + moving parts)
  World.prototype.query = function (x0, x1, out) {
    out.length = 0;
    const q = ++this.qid;
    const b0 = Math.floor(x0 / BUCKET), b1 = Math.floor(x1 / BUCKET);
    for (let b = b0; b <= b1; b++) {
      const arr = this.buckets.get(b);
      if (!arr) continue;
      for (const s of arr) {
        if (s.q === q || s.off) continue;
        s.q = q; out.push(s);
      }
    }
    for (const o of this.dyn) {
      if (o.x1 < x0 || o.x0 > x1) continue;
      for (const s of o.segs) out.push(s);
    }
    return out;
  };

  // ---------------- pen ----------------
  World.prototype.newRun = function (island) {
    this.run = { pts: [{ x: this.x, y: this.y, s: this.surf }], island: !!island, zone: this.zone ? this.zone.id : 'neon' };
    this.runs.push(this.run);
  };
  World.prototype.lineTo = function (x, y, surf) {
    const p = this.run.pts[this.run.pts.length - 1];
    const s = surf || this.surf;
    this.run.pts.push({ x, y, s });
    const sg = this.addSeg(mkSeg(p.x, p.y, x, y, s, null));
    this.x = x; this.y = y;
    return sg;
  };
  World.prototype.flat = function (len, surf) {
    const n = Math.max(1, Math.round(len / 48)), x0 = this.x, y = this.y;
    for (let i = 1; i <= n; i++) this.lineTo(x0 + len * i / n, y, surf);
  };
  // smooth S-curve height change
  World.prototype.ease = function (len, dy, surf) {
    const n = Math.max(2, Math.ceil(len / 16)), x0 = this.x, y0 = this.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.lineTo(x0 + len * t, y0 + dy * (1 - Math.cos(t * Math.PI)) / 2, surf);
    }
  };
  // concave launch ramp: slope grows from 0 to `deg` at the lip. returns its height
  World.prototype.ramp = function (len, deg, surf) {
    const n = Math.max(4, Math.ceil(len / 13)), dx = len / n, k = Math.tan(deg * D2R), y0 = this.y;
    for (let i = 1; i <= n; i++) this.lineTo(this.x + dx, this.y - k * (i / n) * dx, surf);
    return y0 - this.y;
  };
  // landing: steep at the top, flattening out at the bottom
  World.prototype.landing = function (len, deg, surf) {
    len *= Math.pow(1 / this.gm, 0.9);             // low gravity: you fly further, land further
    const n = Math.max(4, Math.ceil(len / 14)), dx = len / n, k = Math.tan(deg * D2R);
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n;
      this.lineTo(this.x + dx, this.y + k * dx * (t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45), surf);
    }
  };
  // start the next run after an empty space
  World.prototype.gap = function (w, dy, kind) {
    const pit = { x1: this.x, y1: this.y, x2: this.x + w, y2: this.y + dy, kind: kind || this.zone.def.pit, zone: this.zone.id };
    pit.bottom = Math.max(pit.y1, pit.y2) + (pit.kind === 'lava' ? 70 : pit.kind === 'water' ? 85 : 9999);
    this.pits.push(pit);
    this.x += w; this.y += dy;
    this.newRun(this.zone.id === 'sky');
    return pit;
  };
  World.prototype.feature = function (kind, x0, label) {
    const f = { kind, x0, x1: this.x, scored: false, label: label || null };
    this.features.push(f);
    return f;
  };

  // ---------------- jump maths (mirrors the car physics) ----------------
  World.prototype.lipSpeed = function (h, boost) {
    const P = this.phys, v0 = P.vmax * (boost ? 1.22 : 0.9);
    const g = P.g * this.gm;
    return Math.sqrt(Math.max(v0 * v0 * 0.3, v0 * v0 - 2 * g * h * 0.8));
  };
  World.prototype.range = function (v, deg, drop) {
    const g = this.phys.g * this.gm, a = deg * D2R * 0.85;   // the body leaves a little flatter than the lip
    const vx = v * Math.cos(a), vy = v * Math.sin(a);
    return vx * (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * drop))) / g;
  };
  World.prototype.gapFor = function (deg, h, drop, boost, mul) {
    const f = clamp(0.46 + this.diff * 0.055, 0.46, 0.68) * (mul || 1);
    return clamp(this.range(this.lipSpeed(h, boost), deg, drop) * f, 80, 1100);
  };
  // a run of coins along the flight path over a gap
  World.prototype.coinArc = function (x1, y1, x2, y2, n, lift) {
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1);
      this.coins.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * lift - 34, got: false });
    }
  };
  World.prototype.coinLine = function (x1, x2, n) {
    for (let i = 0; i < n; i++) {
      const x = x1 + (x2 - x1) * (i + 0.5) / n;
      this.coins.push({ x, y: this.groundY(x) - 40, got: false, line: true });
    }
  };
  // ground height at x along the static runs (for placing things)
  World.prototype.groundY = function (x) {
    for (let r = this.runs.length - 1; r >= 0; r--) {
      const P = this.runs[r].pts;
      if (P.length < 2 || x < P[0].x || x > P[P.length - 1].x) continue;
      for (let i = 1; i < P.length; i++) {
        if (P[i].x >= x && P[i].x > P[i - 1].x) {
          const t = (x - P[i - 1].x) / (P[i].x - P[i - 1].x);
          return P[i - 1].y + (P[i].y - P[i - 1].y) * t;
        }
      }
    }
    return null;
  };

  // ---------------- run-ups between obstacles ----------------
  // drift back toward the base height so the track never wanders off
  World.prototype.runUp = function (len) {
    const x0 = this.x;
    len = (len || this.r(300, 470)) * Math.pow(1 / this.gm, 0.6);
    const pull = clamp((this.baseY - this.y) * 0.5, -70, 70);
    const n = this.rng() < 0.5 ? 1 : 2;
    for (let i = 0; i < n; i++) this.ease(len / n, pull / n + this.r(-14, 14), null);
    if (this.rng() < 0.45) this.coinLine(x0 + 60, this.x - 40, this.ri(4, 7));
    this.decorate(x0, this.x);
  };

  World.prototype.decorate = function (x0, x1) {
    let x = x0 + this.r(30, 120);
    while (x < x1 - 20) {
      const y = this.groundY(x);
      if (y != null) this.decor.push({ x, y, zone: this.zoneAt(x).id, v: this.rng(), s: 0.75 + this.rng() * 0.6 });
      x += this.r(70, 220);
    }
  };

  World.prototype.generateTo = function (x) {
    let guard = 0;
    if (this.plan) { while (this.x < x + 1800 && !this.finish) this.buildPlanned(); return; }
    while (this.x < x + 1800 && guard++ < 40) {
      if (this.x > this.zone.x1) { this.buildGate(); continue; }
      this.runUp();
      this.buildFeature();
    }
  };

  // next piece of a hand-built track. Every piece has its own dice, so changing one never changes the others
  World.prototype.buildPlanned = function () {
    const p = this.plan[this.pi];
    if (!p) {
      this.rng = mulberry32(99); this.runUp(420);
      this.flat(140);
      this.finish = { x: this.x - 40, y: this.y };
      this.zone.x1 = this.x;
      this.flat(2600);
      this.decorate(this.x - 2600, this.x);
      return;
    }
    this.rng = mulberry32((p.s + 1) * 7919);
    const xa = this.x;
    if (p.z !== this.zone.id) {
      this.zone.x1 = this.x; this.zoneQueue = [p.z];
      this.buildGate(); this.zone.x1 = Infinity;
    }
    this.diff = this.d0;
    this.runUp(330);
    p.xs = this.x;                                    // where the obstacle itself starts
    this.q = p.q;
    this['f_' + p.k].call(this);
    this.q = null;
    p.x0 = xa; p.x1 = this.x;
    this.pi++;
  };

  // objects get a fixed number in the order they are built, so a replay can find them again in a rebuilt world
  World.prototype.number = function () {
    const N = this.nums || (this.nums = {});
    for (const k of ['dyn', 'props', 'icicles', 'jets', 'loops', 'coins', 'nitros']) for (const o of this[k]) if (o._n == null) o._n = N[k] = (N[k] || 0) + 1;
  };

  World.prototype.buildGate = function () {
    this.ease(240, clamp(this.baseY - this.y, -60, 60), null);
    this.nextZone();
    this.newRun(false);                              // new ground colours start at the gate
    const z = this.zone;
    this.gates.push({ x: this.x + 90, y: this.y, zone: z.id, idx: z.idx, name: z.def.name });
    this.flat(260);
    this.decorate(this.x - 260, this.x);
  };

  World.prototype.pick = function () {
    const pool = this.zone.def.pool.filter(([k]) => !this.hist.includes(k));
    const tot = pool.reduce((s, e) => s + e[1], 0);
    let p = this.rng() * tot;
    for (const [k, w] of pool) { if ((p -= w) <= 0) return k; }
    return pool[0][0];
  };

  World.prototype.buildFeature = function () {
    const kind = this.pick();
    this.hist.push(kind); if (this.hist.length > 3) this.hist.shift();
    const x0 = this.x;
    const fn = this['f_' + kind];
    fn.call(this);
    // occasionally a nitro orb on the run-up of the next obstacle
    if (this.rng() < 0.16) this.nitros.push({ x: this.x + 140, y: this.y - 46, got: false });
    return x0;
  };

  // ============================================================
  //  Obstacles
  // ============================================================
  // classic: ramp, empty space, landing ramp
  World.prototype.f_rampGap = function (o) {
    o = o || {};
    const x0 = this.x;
    if (o.boost) this.flat(o.boostLen || 170, 'boost');
    const deg = o.deg || this.r(20, 30);
    const h = this.ramp(o.rampLen || this.r(80, 130), deg, o.rampSurf);
    const drop = o.drop != null ? o.drop : this.r(10, 70);
    const w = o.w || this.gapFor(deg, h, drop, o.boost, o.mul);
    const lx = this.x, ly = this.y;
    const pit = this.gap(w, drop, o.pit);
    this.coinArc(lx, ly, this.x, this.y, Math.max(3, Math.round(w / 90)), Math.min(150, w * 0.32));
    this.landing(o.landLen || this.r(150, 220), this.r(16, 24), o.landSurf);
    this.feature(o.kind || 'gap', x0);
    return pit;
  };

  World.prototype.f_kicker = function () {
    const x0 = this.x;
    this.ramp(this.r(60, 85), this.r(30, 38));
    this.lineTo(this.x + 10, this.y);
    this.landing(this.r(260, 360), this.r(14, 22));
    this.feature('kicker', x0);
  };

  World.prototype.f_whoops = function () {
    const x0 = this.x, n = this.ri(3, 5), len = this.r(190, 260), hgt = this.r(12, 22);
    for (let i = 0; i < n; i++) { this.ease(len / 2, -hgt); this.ease(len / 2, hgt); }
    this.coinLine(x0 + 40, this.x - 40, n);
    this.feature('whoops', x0);
  };

  World.prototype.f_rollers = function () {
    const x0 = this.x;
    this.flat(60);
    const n = this.ri(2, 4);
    for (let i = 0; i < n; i++) { const h = this.r(26, 42), l = this.r(260, 340); this.ease(l / 2, -h); this.ease(l / 2, h); }
    this.feature('rollers', x0);
  };

  World.prototype.f_table = function () {
    const x0 = this.x, deg = this.r(18, 26);
    const h = this.ramp(this.r(90, 130), deg);
    this.flat(this.r(140, 260));
    this.landing(this.r(150, 200), deg * 0.9);
    this.feature('table', x0);
    return h;
  };

  World.prototype.f_stepDown = function () {
    const x0 = this.x, n = this.ri(2, 3);
    for (let i = 0; i < n; i++) {
      this.flat(this.r(90, 150));
      this.gap(this.r(26, 40), this.r(45, 75), 'step');
      this.landing(this.r(70, 110), 12);
    }
    this.feature('stairs', x0);
  };

  World.prototype.f_bigAir = function () {
    const x0 = this.x;
    this.flat(150, 'boost');
    this.ramp(this.r(100, 130), this.r(32, 38));
    this.lineTo(this.x + 12, this.y);
    this.landing(this.r(380, 480), this.r(18, 24));
    this.coinArc(x0 + 300, this.y - 160, this.x - 80, this.y - 60, 4, 110);
    this.feature('bigair', x0);
  };

  World.prototype.f_boostGap = function () {
    this.f_rampGap({ boost: true, boostLen: this.r(150, 220), deg: this.r(22, 30), mul: 1.08, kind: 'boostgap' });
  };

  // real loop: a circle of segments; parts switch on/off as you go round
  World.prototype.f_loop = function () {
    const x0 = this.x;
    const Rr = this.r(118, 138);
    this.flat(this.r(230, 280), 'boost');
    this.flat(40);
    const cx = this.x, gy = this.y, cy = gy - Rr;
    this.flat(10);
    const loop = { cx, cy, R: Rr, phase: 0, x0: cx - Rr - 30, x1: cx + Rr + 30 };
    this.loops.push(loop);
    this.flat(this.r(120, 180));
    for (const a of [0.55, 0.8, 1.0, 1.2, 1.45]) this.coins.push({ x: cx + (Rr - 24) * Math.sin(Math.PI * a), y: cy + (Rr - 24) * Math.cos(Math.PI * a), got: false });
    this.feature('loop', x0);
  };

  // ---- scrapyard ----
  World.prototype.f_crateWall = function () {
    const x0 = this.x;
    if (this.rng() < 0.5) { this.ramp(60, 16); this.lineTo(this.x + 8, this.y); this.landing(90, 12); }
    this.flat(this.r(380, 520));
    const cols = this.ri(2, 4);
    let cx = x0 + this.r(200, 260);
    for (let c = 0; c < cols; c++) {
      const hgt = this.ri(1, 3), kind = this.rng() < 0.35 ? 'barrel' : 'crate';
      for (let k = 0; k < hgt; k++) {
        const gy = this.groundY(cx);
        if (gy == null) break;
        this.props.push({ kind, x: cx + (k % 2 ? 2 : 0), y: gy - 13 - k * 26, vx: 0, vy: 0, a: 0, av: 0, r: 13, m: kind === 'barrel' ? 0.16 : 0.12, sleep: true, life: 0 });
      }
      cx += this.r(60, 110);
    }
    this.feature('crates', x0, 'SMASH');
  };

  World.prototype.f_tires = function () {
    const x0 = this.x;
    this.flat(80);
    // a mound of tyres: bouncy
    const pads = [this.lineTo(this.x + 40, this.y - 16, 'bounce'), this.lineTo(this.x + 40, this.y - 8, 'bounce'), this.lineTo(this.x + 40, this.y + 8, 'bounce')];
    const drop = this.r(30, 80);
    const pit = this.gap(this.r(220, 320), drop);
    const aim = { x: this.x + this.r(120, 200), y: this.y };
    pads.forEach(p => p.aim = aim);
    this.landing(this.r(380, 460), this.r(16, 22));
    this.coinArc(pit.x1, pit.y1 - 120, this.x - 200, this.y - 80, 5, 120);
    this.feature('tires', x0, 'BOING');
  };

  World.prototype.f_seesaw = function () {
    const x0 = this.x;
    this.flat(this.r(90, 140));
    const L = this.r(230, 280), ph = this.r(34, 46);
    const px = this.x + L / 2 + 6, gy = this.y;
    const maxA = Math.asin(Math.min(0.9, (ph - 2) / (L / 2)));
    this.flat(L + 160);
    const s = new Seesaw(px, gy - ph, L, maxA);
    this.dyn.push(s);
    this.feature('seesaw', x0);
  };

  World.prototype.f_crusher = function () {
    const x0 = this.x;
    this.flat(this.r(260, 320));
    const cx = this.x;
    this.flat(this.r(240, 300));
    const c = new Crusher(cx, this.r(70, 90), this.groundY(cx), this.r(0, Crusher.P));
    this.dyn.push(c);
    this.feature('crusher', x0, 'DODGED');
  };

  World.prototype.f_junk = function () {
    const x0 = this.x, up = this.r(50, 80);
    // lumpy heap of scrap, then a drop
    for (let i = 0; i < 6; i++) this.lineTo(this.x + this.r(30, 46), this.y - up / 6 + this.r(-5, 5), 'metal');
    this.lineTo(this.x + 20, this.y);
    this.landing(this.r(200, 260), this.r(18, 24));
    this.feature('junk', x0);
  };

  // ---- canyon ----
  World.prototype.f_bridge = function () {
    const x0 = this.x;
    this.flat(90, 'wood');
    const span = this.r(360, 560), dy = this.r(-10, 24);
    const x1 = this.x, y1 = this.y;
    const n = Math.round(span / 34);
    const missing = this.rng() < 0.5 ? [Math.floor(n * this.r(0.35, 0.65))] : [];
    this.gap(span, dy, 'canyon');
    this.dyn.push(new Bridge(x1, y1, x1 + span, y1 + dy, n, missing));
    this.flat(90, 'wood');
    this.feature('bridge', x0);
  };

  World.prototype.f_cliff = function () {
    const x0 = this.x;
    this.ease(this.r(200, 280), -this.r(40, 70));
    this.flat(40);
    this.gap(this.r(26, 40), this.r(130, 200), 'canyon');
    this.landing(this.r(380, 460), this.r(24, 30));
    this.feature('cliff', x0, 'DROP');
  };

  World.prototype.f_mesa = function () {
    const x0 = this.x;
    this.ramp(this.r(110, 150), this.r(20, 26));
    this.flat(this.r(140, 220));
    const deg = this.r(10, 16);
    const h = this.ramp(60, deg);
    const drop = this.r(70, 130) + h;
    const w = this.gapFor(deg, 0, drop, false, 0.95);
    const lx = this.x, ly = this.y;
    this.gap(w, drop, 'canyon');
    this.coinArc(lx, ly, this.x, this.y, 4, 70);
    this.landing(this.r(220, 280), this.r(20, 26));
    this.feature('mesa', x0);
  };

  World.prototype.f_dunes = function () {
    const x0 = this.x, n = this.ri(2, 4);
    for (let i = 0; i < n; i++) {
      const h = this.r(36, 60), l = this.r(330, 430);
      this.ease(l * 0.55, -h); this.ease(l * 0.45, h);
    }
    this.feature('dunes', x0);
  };

  // ---- glacier ----
  World.prototype.f_iceCave = function () {
    const x0 = this.x;
    const len = this.r(780, 1050);
    const ceilH = this.r(150, 175);
    // floor: gentle icy waves
    const floorX0 = this.x;
    const n = Math.round(len / 120);
    for (let i = 0; i < n; i++) this.ease(len / n, this.r(-14, 14) + clamp((this.baseY - this.y) * 0.2, -10, 10), i % 2 ? 'ice' : 'snow');
    // ceiling polyline (right -> left so the surface faces down)
    const pts = [];
    for (let x = floorX0 - 60; x <= this.x + 60; x += 36) {
      const fy = this.groundY(clamp(x, floorX0, this.x)) || this.y;
      const edge = x < floorX0 + 80 ? (floorX0 + 80 - x) * 1.6 : x > this.x - 80 ? (x - (this.x - 80)) * 1.6 : 0;
      pts.push({ x, y: fy - ceilH - edge - Math.abs(Math.sin(x * 0.05)) * 12 });
    }
    for (let i = pts.length - 1; i > 0; i--) {
      this.addSeg(mkSeg(pts[i].x, pts[i].y, pts[i - 1].x, pts[i - 1].y, 'ice', null, { soft: true }));
    }
    this.ceils.push({ pts, zone: 'glacier' });
    // icicles: each shakes, then drops when you get close (some early, some late)
    const k = this.ri(3, 6);
    for (let i = 0; i < k; i++) {
      const ix = floorX0 + 160 + (len - 300) * (i + this.r(0.1, 0.9)) / k;
      let cy = pts[0].y;
      for (const p of pts) if (p.x <= ix) cy = p.y;
      this.icicles.push({ x: ix, y: cy + 4, len: this.r(26, 42), trig: this.r(150, 420), state: 0, t: 0, dy: 0, vy: 0 });
    }
    this.coinLine(floorX0 + 80, this.x - 80, 8);
    this.feature('cave', x0, 'DODGED');
  };

  World.prototype.f_iceSlide = function () {
    const x0 = this.x;
    const drop = this.r(120, 190);
    this.ease(this.r(420, 560), drop, 'ice');
    this.flat(40, 'snow');
    const deg = this.r(24, 30);
    const h = this.ramp(this.r(80, 110), deg, 'snow');
    const ddrop = this.r(20, 60);
    const w = this.gapFor(deg, h, ddrop, false, 0.92);
    const lx = this.x, ly = this.y;
    this.gap(w, ddrop);
    this.coinArc(lx, ly, this.x, this.y, 4, 100);
    this.landing(this.r(200, 260), this.r(18, 24));
    this.feature('iceslide', x0);
  };

  // ---- magma ----
  World.prototype.f_geyser = function () {
    const x0 = this.x;
    const deg = this.r(18, 24);
    const h = this.ramp(this.r(80, 110), deg);
    const drop = this.r(0, 40);
    const w = this.gapFor(deg, h, drop, false, 1) * this.r(1.7, 2.2);
    const lx = this.x, ly = this.y;
    const pit = this.gap(w, drop, 'lava');
    const gx = lx + Math.min(w * this.r(0.38, 0.48), this.gapFor(deg, h, 60, false, 0.95));
    this.jets.push({ kind: 'geyser', x: gx, base: pit.bottom, landX: this.x + 120, landY: this.y, t: -1, used: false, hw: 52 });
    this.coinArc(gx, ly - 150, this.x, this.y - 40, 4, 130);
    this.landing(this.r(260, 320), this.r(18, 24));
    this.feature('geyser', x0, 'ERUPTION');
  };

  World.prototype.f_crumble = function () {
    const x0 = this.x;
    this.flat(60);
    const y = this.y, n = this.ri(5, 8);
    const sw = this.r(70, 92);
    const x1 = this.x;
    let x = x1;
    const slabs = [];
    for (let i = 0; i < n; i++) {
      const gapW = i === 0 ? 0 : this.r(2, 12);
      x += gapW;
      slabs.push([x, x + sw]);
      x += sw;
    }
    const span = x - x1;
    this.gap(span, 0, 'lava');
    for (const [a, b] of slabs) this.dyn.push(new Crumble(a, b, y));
    this.flat(80);
    this.coinLine(x1 + 20, x1 + span - 20, n);
    this.feature('crumble', x0);
  };

  // ---- sky ----
  World.prototype.f_islands = function () {
    const x0 = this.x, n = this.ri(2, 4);
    for (let i = 0; i < n; i++) {
      const deg = this.r(12, 22);
      const h = this.ramp(this.r(60, 90), deg);
      const drop = this.r(-40, 80);
      const w = this.gapFor(deg, h, drop, false, 0.78);
      const lx = this.x, ly = this.y;
      this.gap(w, drop, 'cloud');
      this.run.island = true;
      this.coinArc(lx, ly, this.x, this.y, 3, 90);
      this.landing(this.r(130, 170), 14);
      this.flat(this.r(240, 330));
    }
    this.feature('islands', x0);
  };

  World.prototype.f_bouncePad = function () {
    const x0 = this.x;
    this.flat(60);
    const pads = [this.lineTo(this.x + 70, this.y - 10, 'bounce'), this.lineTo(this.x + 20, this.y, 'bounce')];
    const drop = this.r(-20, 60);
    const lx = this.x, ly = this.y;
    this.gap(this.r(360, 520), drop, 'cloud');
    const aim = { x: this.x + this.r(120, 220), y: this.y };
    pads.forEach(p => p.aim = aim);
    this.run.island = true;
    this.coinArc(lx, ly - 120, this.x, this.y - 40, 5, 180);
    this.landing(this.r(300, 380), this.r(14, 20));
    this.feature('bounce', x0, 'BOING');
  };

  World.prototype.f_updraft = function () {
    const x0 = this.x;
    const deg = this.r(14, 20);
    const h = this.ramp(this.r(70, 100), deg);
    const drop = this.r(-30, 40);
    const w = this.gapFor(deg, h, drop, false, 1) * this.r(1.8, 2.3);
    const lx = this.x, ly = this.y;
    this.gap(w, drop, 'cloud');
    this.run.island = true;
    const gx = lx + Math.min(w * 0.42, this.gapFor(deg, h, 80, false, 0.9));
    this.jets.push({ kind: 'draft', x: gx, base: ly + 500, landX: this.x + 140, landY: this.y, t: -1, used: false, hw: 90 });
    this.coinArc(gx, ly - 160, this.x, this.y - 40, 4, 120);
    this.landing(this.r(260, 320), this.r(14, 20));
    this.feature('updraft', x0);
  };

  // ============================================================
  //  per-step update of moving parts, props, icicles, jets
  // ============================================================
  World.prototype.step = function (dt, car) {
    const g = this.phys.g;
    for (const o of this.dyn) if (o.x1 > car.x - 900 && o.x0 < car.x + 1400) o.step(dt, g * this.zoneAt(o.x0).def.g);
    // icicles
    for (const ic of this.icicles) {
      if (ic.state === 0 && car.x > ic.x - ic.trig && car.x < ic.x + 40) { ic.state = 1; ic.t = 0; }
      else if (ic.state === 1) { ic.t += dt; if (ic.t > 0.28) ic.state = 2; }
      else if (ic.state === 2) {
        ic.vy += g * dt; ic.dy += ic.vy * dt;
        const gy = this.groundY(ic.x);
        if (gy != null && ic.y + ic.dy + ic.len >= gy) { ic.state = 3; ic.shatter = 1; }
      }
    }
    // jets erupt when the car gets close
    for (const j of this.jets) {
      if (j.t < 0 && car.x > j.x - 520) j.t = 0;
      if (j.t >= 0) j.t += dt;
    }
  };

  // cull everything far behind the car
  World.prototype.cull = function (x) {
    const lim = x - 1800;
    const bl = Math.floor(lim / BUCKET);
    for (const k of this.buckets.keys()) if (k < bl) this.buckets.delete(k);
    const keep = (a, f) => { let j = 0; for (let i = 0; i < a.length; i++) if (f(a[i])) a[j++] = a[i]; a.length = j; };
    keep(this.runs, r => r.pts[r.pts.length - 1].x > lim || r === this.run);
    keep(this.pits, p => p.x2 > lim);
    keep(this.ceils, c => c.pts[c.pts.length - 1].x > lim);
    keep(this.loops, l => l.x1 > lim);
    keep(this.dyn, o => o.x1 > lim);
    keep(this.props, p => p.x > lim);
    keep(this.icicles, p => p.x > lim);
    keep(this.jets, p => p.x > lim);
    keep(this.coins, c => c.x > lim);
    keep(this.nitros, c => c.x > lim);
    keep(this.decor, c => c.x > lim);
    keep(this.gates, c => c.x > lim - 600);
    keep(this.features, f => f.x1 > lim);
    while (this.zones.length > 2 && this.zones[1].x1 < lim) this.zones.shift();
  };

  World.prototype.pitAt = function (x) {
    for (const p of this.pits) if (x > p.x1 && x < p.x2) return p;
    return null;
  };

  R.World = World;
  R.WorldParts = { Bridge, Seesaw, Crumble, Crusher, mkSeg };
})(window.RIDER);
