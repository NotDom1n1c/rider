/* ============================================================
   DRIVER — replay. The run is remembered frame by frame (car, wheels,
   everything that moves near it). Afterwards the track is built again
   from its seed and the best stunt is filmed from three cranes.
   ============================================================ */
(function (R) {
  'use strict';
  const FPS = 60, KEEP = 11 * FPS, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const turn = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 6.28318531; while (d < -Math.PI) d += 6.28318531; return a + d * t; };
  const LISTS = { dyn: 1, props: 1, icicles: 1, jets: 1, loops: 1 };

  function snap(G) {
    const c = G.car, W = G.world, x = c.x, near = (a, b) => b > x - 900 && a < x + 1700; W.number();
    const f = { x: c.x, y: c.y, a: c.a, vx: c.vx, vy: c.vy, phi: c.rail ? c.rail.phi : null, nitro: c.nitro, boostT: c.boostT, contacts: c.contacts, hullHit: c.hullHit, dead: c.dead, crushed: c.crushed, z: G.cam.z,
      w: c.wheels.map(w => [w.vis, w.rot, w.contact, w.surf, w.vt, w.slip]), o: [] };
    for (const o of W.dyn) if (near(o.x0, o.x1)) f.o.push(['dyn', o._n, o.kind === 'bridge' ? o.nodes.map(n => [n.x, n.y]) : o.kind === 'seesaw' ? { ang: o.ang } : o.kind === 'crusher' ? { yb: o.yb } : { state: o.state, dy: o.dy, rot: o.rot, t: o.t }]);
    for (const p of W.props) if (near(p.x, p.x)) f.o.push(['props', p._n, { x: p.x, y: p.y, a: p.a }]);
    for (const p of W.icicles) if (near(p.x, p.x)) f.o.push(['icicles', p._n, { state: p.state, dy: p.dy }]);
    for (const j of W.jets) if (near(j.x, j.x)) f.o.push(['jets', j._n, { t: j.t }]);
    for (const l of W.loops) if (near(l.x0, l.x1)) f.o.push(['loops', l._n, { phase: l.phase }]);
    return f;
  }

  const Rec = R.Replay = {
    start(G) { this.ring = []; this.n = 0; this.best = null; this.want = null; this.crash = null; this.meta = null; },
    record(G) {
      if (!G.v3 || !this.ring) return;
      this.ring.push(snap(G)); this.n++; if (this.ring.length > KEEP) this.ring.shift();
      if (this.want && this.n >= this.want.at) { const w = this.want; this.want = null; this.best = this.cut(G, w); }
      // the crash is a clip of its own: used when there was no stunt, or picked by hand
      if (G.car.dead && !this.crash && this._dead == null) this._dead = this.n;
      if (this._dead != null && this.n === this._dead + 26) { this.crash = this.cut(G, { from: this._dead - 90, score: 0, name: G.run.cause === 'crash' || G.run.cause === 'crushed' ? 'CRASH' : 'WIPEOUT', mid: 90 }); this.crash.cause = G.run.cause; this._dead = null; }
      if (!G.car.dead) { this.crash = null; this._dead = null; }
    },
    stunt(score, name, air) {
      if (!this.ring || (this.best && this.best.score >= score) || (this.want && this.want.score >= score)) return;
      const len = Math.round((air + .7) * FPS) + 9; this.want = { at: this.n + 42, from: this.n - len, score, name, mid: Math.round(.7 * FPS + air * FPS * .5) };
    },
    cut(G, w) { const first = this.n - this.ring.length, a = Math.max(0, w.from - first), W = G.world; return { score: w.score, name: w.name, mid: w.mid / Math.max(1, this.ring.length - a), f: this.ring.slice(a), bd: G.bikeDef(), world: { seed: W.seed, baseY: W.baseY, difficulty: W.d0, phys: W.phys, track: W.plan }, len: G.car.len, vmax: G.car.vmax, lx: G.car.wheels.map(q => [q.lx, q.ly, q.r]) }; },
    // finish a stunt that was still being recorded when the run ended
    flush(G) { if (this.want && this.ring) { const w = this.want; this.want = null; const b = this.cut(G, w); if (b.f.length > 30) this.best = b; } },
    clip() { return this.best && this.best.score > 1.3 ? this.best : this.crash && this.crash.f.length > 40 ? this.crash : this.best; }
  };

  /* three cranes: beside and low, chase from behind, wide from the front. yaw/pitch/zoom from → to */
  const CRANES = [
    { yaw: [-.95, .35], pitch: [.1, .16], zoom: [2.1, 2.9], fov: 34, roll: [.05, -.04] },
    { yaw: [-1.32, -.85], pitch: [.16, .3], zoom: [2.5, 2.0], fov: 44, roll: [-.04, .05] },
    { yaw: [.95, .2], pitch: [.05, .24], zoom: [1.5, 2.4], fov: 26, roll: [0, .03] }
  ];

  function Player(G, clip, onDone) {
    this.G = G; this.k = clip; this.onDone = onDone; this.t = 0; this.crane = 0; this.trail = [];
    const w = this.W = new R.World({ ...clip.world, track: clip.world.track ? clip.world.track.map(p => ({ ...p })) : null });
    w.generateTo(clip.f[clip.f.length - 1].x + 1200); w.number(); this.map = {}; for (const l in LISTS) { const m = this.map[l] = new Map(); for (const o of w[l]) m.set(o._n, o); }
    this.props = w.props; w.coins.length = w.nitros.length = 0;
    this.car = { x: 0, y: 0, vx: 0, vy: 0, len: clip.len, vmax: clip.vmax, wheels: clip.lx.map(q => ({ lx: q[0], ly: q[1], r: q[2] })), rail: null };
    G.v3.reset(); this.apply(0);
  }
  Player.prototype = {
    apply(i) {
      const F = this.k.f, a = Math.floor(clamp(i, 0, F.length - 1)), b = Math.min(F.length - 1, a + 1), t = i - a, A = F[a], B = F[b], c = this.car;
      Object.assign(c, { vx: A.vx, vy: A.vy, nitro: A.nitro, boostT: A.boostT, contacts: A.contacts, hullHit: A.hullHit, dead: A.dead, crushed: A.crushed });
      c.x = lerp(A.x, B.x, t); c.y = lerp(A.y, B.y, t); c.rail = A.phi != null ? { phi: B.phi != null ? lerp(A.phi, B.phi, t) : A.phi } : null; this.pose = { x: c.x, y: c.y, a: turn(A.a, B.a, t) }; this.z = A.z;
      c.wheels.forEach((w, q) => { const u = A.w[q], v = B.w[q]; w.vis = lerp(u[0], v[0], t); w.rot = lerp(u[1], v[1], t); w.contact = u[2]; w.surf = u[3]; w.vt = u[4]; w.slip = u[5]; });
      const next = new Map(); for (const o of B.o) next.set(o[0] + o[1], o[2]); const props = [];
      for (const [l, n, s] of A.o) { const o = this.map[l].get(n); if (!o) continue; if (l === 'props') props.push(o); const e = next.get(l + n); if (Array.isArray(s)) s.forEach((p, q) => { const z = e ? e[q] : p; o.nodes[q].x = lerp(p[0], z[0], t); o.nodes[q].y = lerp(p[1], z[1], t); }); else for (const key in s) o[key] = e && typeof s[key] === 'number' && key !== 'state' && key !== 'phase' ? lerp(s[key], e[key], t) : s[key]; }
      this.W.props = props; return A;
    },
    // real speed at both ends, a quarter of it around the highest point
    speed(p) { const d = (p - this.k.mid) / .2; return lerp(1, .24, Math.exp(-d * d)); },
    tick(dt) {
      if (this.paused) return; const n = this.k.f.length - 1, p = this.t / n; this.t += Math.min(dt, .05) * FPS * this.speed(p); this.clock = (this.clock || 0) + dt;
      const A = this.apply(Math.min(this.t, n)); if (A.dead && !this.boom) { this.boom = true; this.G.v3.crash(this.car, this.k.cause || 'crash'); R.Audio.crash(); }
      const a = this.pose; this.trail.push({ x: a.x - Math.cos(a.a) * this.k.len * .46, y: a.y - Math.sin(a.a) * this.k.len * .46 + 8 }); if (this.trail.length > 20) this.trail.shift();
      if (this.t >= n + 26 * (this.boom ? 1.6 : .5)) { this.t = 0; this.boom = false; this.trail = []; this.crane = (this.crane + 1) % CRANES.length; this.G.v3.reset(); this.apply(0); if (this.crane === 0) { this.loops = (this.loops || 0) + 1; if (this.onLoop) this.onLoop(); } }
    },
    draw(G) {
      const n = this.k.f.length - 1, p = clamp(this.t / n, 0, 1), k = CRANES[this.crane], e = sm(p), mix = q => lerp(q[0], q[1], e), port = G.H > G.W ? .62 : 1, gy = this.W.groundY(this.pose.x), h = gy == null ? 60 : clamp(gy - this.pose.y - 21, 0, 260);
      const z = G.baseZoom() * mix(k.zoom) * port / (1 + h / 300); this.cam = { x: this.pose.x + this.car.vx * .04, y: this.pose.y + h * .28 - 6, z };
      G.v3.draw({ W: this.W, c: this.car, bd: this.k.bd, pose: this.pose, cam: this.cam, t: this.t / FPS + this.crane * 40, trail: this.trail, view: { yaw: mix(k.yaw), pitch: mix(k.pitch), fov: k.fov, roll: mix(k.roll), zoom: 1, z: G.v3.carZ(this.W, this.car), noBlur: true } });
      const x = G.ctx, d = G.dpr, w = G.W, H = G.H, bar = Math.round(H * (H > w ? .06 : .085)), S = Math.min(1, w / 900); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, G.canvas.width, G.canvas.height); x.setTransform(d, 0, 0, d, 0, 0);
      x.fillStyle = '#000'; x.fillRect(0, 0, w, bar); x.fillRect(0, H - bar, w, bar);
      const s = sm((p - this.k.mid + .16) / .08) * (1 - sm((p - .93) / .07)); x.textAlign = 'left'; x.globalAlpha = s; x.fillStyle = '#fff'; x.font = `800 ${Math.round(46 * S + 6)}px Unbounded, sans-serif`; x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 18; x.fillText(this.k.name, w * .05 - (1 - s) * 40, H - bar - 34 * S - 8); x.shadowBlur = 0; x.globalAlpha = 1;
      x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(w * .05, H - bar + bar * .5, w * .9, 2); x.fillStyle = '#fff'; x.fillRect(w * .05, H - bar + bar * .5, w * .9 * p, 2);
      if (this.film) this.film(G);
    },
    // my addition: save all three camera shots as a video file
    save(done) {
      const G = this.G, gl = G.v3.c, k = Math.min(1, 1280 / G.W), c = document.createElement('canvas'); c.width = Math.round(G.W * k / 2) * 2; c.height = Math.round(G.H * k / 2) * 2; const x = c.getContext('2d');
      const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!type || !c.captureStream) return done(null);
      const rec = new MediaRecorder(c.captureStream(60), { mimeType: type, videoBitsPerSecond: 12e6 }), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data); rec.onstop = () => done(new Blob(parts, { type: type.split(';')[0] }), type.includes('mp4') ? 'mp4' : 'webm');
      this.t = 0; this.crane = 0; this.boom = false; this.trail = []; G.v3.reset(); this.film = () => { x.drawImage(gl, 0, 0, c.width, c.height); x.drawImage(G.canvas, 0, 0, c.width, c.height); }; this.onLoop = () => { this.film = this.onLoop = null; rec.stop(); }; rec.start(); this.stopFilm = () => { if (rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } this.film = this.onLoop = null; };
    },
    end() { if (this.stopFilm) this.stopFilm(); this.G.replay = null; this.G.v3.reset(); }
  };
  Rec.play = (G, clip) => { G.running = false; return G.replay = new Player(G, clip); };
})(window.RIDER);
