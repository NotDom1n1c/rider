/* ============================================================
   DRIVER — gameplay: rigid-body car physics, tricks, camera, render
   ============================================================ */
window.RIDER = window.RIDER || {};

(function (R) {
  'use strict';

  const STEP = 1 / 60;            // fixed physics step (s)
  const SUB = 8;                  // substeps per step
  const H = STEP / SUB;
  const MAX_STEPS = 5;
  const G0 = 900;                 // gravity px/s^2
  const K_SPRING = 105, C_DAMP = 10.5, TRAVEL = 10;
  const PXM = 10;
  const GHOST_EVERY = 3;          // ghost keeps one pose every 3 fixed steps (20 per second)

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function norm(a) { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; }

  // nearest surface hit along a ray (surfaces are one-sided: only hit from the front)
  function rayCast(segs, ax, ay, dx, dy, L) {
    let best = null, bt = L;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (dx * s.nx + dy * s.ny > -0.05) continue;
      const ex = s.bx - s.ax, ey = s.by - s.ay;
      const den = dx * ey - dy * ex;
      if (den > -1e-9 && den < 1e-9) continue;
      const qx = s.ax - ax, qy = s.ay - ay;
      const t = (qx * ey - qy * ex) / den;
      if (t < -2 || t > bt) continue;
      const u = (qx * dy - qy * dx) / den;
      if (u < 0 || u > 1) continue;
      bt = t; best = s;
    }
    return best ? { t: bt, seg: best } : null;
  }

  const name0 = L => (L.flips === 1 ? '' : L.flips === 2 ? 'DOUBLE ' : L.flips === 3 ? 'TRIPLE ' : L.flips + 'x ') + (L.back ? 'BACKFLIP' : 'FRONTFLIP');
  const zone0 = W => W.zone.id;
  const Game = {
    canvas: null, ctx: null, W: 0, H: 0, dpr: 1,
    raf: null, running: false, mode: 'endless', attract: false,
    holding: false, braking: false, world: null, car: null,
    cam: { x: 0, y: 0, z: 1 }, run: null, opts: null, level: null,
    particles: [], floats: [], pops: [], trail: [], onEnd: null, onUpdate: null,
    time: 0, shake: 0, _q: [], _q2: [],

    init(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.resize();
      // 3D picture on its own canvas below this one. No WebGL (or it failed to load): the 2D drawing below still works
      try { this.v3 = R.View3D && !/[?&]2d\b/.test(location.search) && R.View3D.init(this) ? R.View3D : null; } catch (e) { console.warn('3D view off:', e); this.v3 = null; }
      window.addEventListener('resize', () => this.resize());
    },

    resize() {
      const c = this.canvas;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2, this.dprCap || 2);
      this.W = c.clientWidth || 800; this.H = c.clientHeight || 600;
      c.width = Math.round(this.W * this.dpr); c.height = Math.round(this.H * this.dpr);
      if (this.v3) this.v3.resize();
    },

    theme() {
      const id = this.level ? this.level.theme : R.Store.get().theme;
      return R.THEMES.find(t => t.id === id) || R.THEMES[0];
    },
    bikeDef() {
      const id = R.Store.get().currentBike;
      return R.BIKES.find(b => b.id === id) || R.BIKES[0];
    },
    baseZoom() {
      const W = this.W, Hh = this.H;
      return W > Hh ? Hh / 470 : Math.max(W / 400, Hh / 860);
    },

    // ---------------- start ----------------
    start(mode, opts) {
      this.resize();
      this.mode = mode;
      this.attract = mode === 'menu';
      this.opts = opts || {};
      this.level = mode === 'level' ? this.opts.level : null;
      const bd = this.bikeDef();
      const st = bd.stats;
      const phys = {
        vmax: 640 + 200 * (st.speed - 0.92),
        accel: 600 * (0.75 + 0.3 * st.speed),
        g: G0 * st.weight,
        spin: 12.5 * st.flip
      };
      this.world = new R.World({
        seed: this.level ? this.level.seed : (this.opts.seed != null ? this.opts.seed : (Math.random() * 1e9 | 0)),
        baseY: 0, difficulty: this.level ? this.level.difficulty : 1.0, phys,
        track: this.opts.track ? this.opts.track.map(p => ({ ...p })) : null
      });
      this.car = this.makeCar(bd, phys, 0);
      this.cam = { x: this.car.x + 160, y: this.car.y - 40, z: this.baseZoom() };
      this.cam.prev = { x: this.cam.x, y: this.cam.y, z: this.cam.z };
      this.run = {
        score: 0, distance: 0, coins: 0, flips: 0, startX: this.car.x,
        segments: 0, flipPoints: 0, loops: 0, loopPoints: 0, trickPoints: 0,
        landStreak: 0, maxCombo: 0, hugeJumps: 0, alive: true, goalDone: false, zone: 0
      };
      this.particles = []; this.floats = []; this.pops = []; this.trail = [];
      // ghost: recorded pose every GHOST_EVERY steps; the old best run plays back as a see-through car
      this.rec = []; this.stepN = 0; this.ghost = this.opts.ghost || null;
      this.holding = false; this.braking = false;
      this._finishing = false;
      this.startCountdown = 150;
      this.zoneToast = null; this._lastZone = -1;
      this.running = true; this.replay = null;
      if (R.Replay) R.Replay.start(this);
      if (this.v3) this.v3.reset();
      this._acc = 0; this._last = null;
      R.Audio.startEngine();
      if (!this.raf) this.loop();
    },

    makeCar(bd, phys, x) {
      const model = R.CAR_MODELS[bd.model] || R.CAR_MODELS.rider;
      const Gl = 21, sag = (G0 * phys.g / G0) * 0.5 / K_SPRING;
      const wheels = model.wheels.map(wx => ({
        lx: wx, ly: Gl - model.r - TRAVEL + sag, r: model.r, comp: sag, contact: false, rot: 0, spin: 0, vis: TRAVEL - sag, surf: null
      }));
      const L2 = model.len / 2, top = model.top;
      const hull = [
        { lx: L2 - 1, ly: Gl - 9, r: 3.5 }, { lx: -L2 + 1, ly: Gl - 9, r: 3.5 },
        { lx: L2 - 9, ly: Gl - top * 0.6, r: 3.5 }, { lx: -L2 + 5, ly: Gl - top * 0.62, r: 3.5 },
        { lx: -2, ly: Gl - top, r: 4, roof: true }, { lx: 0, ly: Gl - 6.5, r: 3 }
      ];
      const y = this.world.groundY(x) - Gl;
      return {
        x, y, vx: 120, vy: 0, a: 0, w: 0, m: 1, I: 720, model, wheels, hull, Gl, len: model.len, top,
        vmax: phys.vmax, accel: phys.accel, g: phys.g, spin: phys.spin,
        air: 0, airborne: false, spinAcc: 0, airT: 0, maxAirH: 0, landing: null,
        dead: false, nitro: 0, boostT: 0, wheelie: 0, bounceCD: 0, upsideT: 0, contacts: 0, hullHit: false,
        hitCD: 0, crushed: false
      };
    },

    stop() { this.running = false; R.Audio.stopEngine(); },
    setHold(v) { this.holding = v; },
    setBrake(v) { this.braking = v; },

    loop(now) {
      this.raf = requestAnimationFrame((t) => this.loop(t));
      if (now == null) now = performance.now();
      const dt = this._last == null ? STEP * 1000 : Math.min(250, now - this._last);
      this._last = now;
      if (this.running) {
        this._acc = (this._acc || 0) + dt * this.timeScale();
        let n = 0;
        while (this._acc >= STEP * 1000 && n < MAX_STEPS) { this.update(); this._acc -= STEP * 1000; n++; }
        if (n === MAX_STEPS) this._acc = 0;
      } else this._acc = 0;
      // lag guard: if frames stay slow while visible, render at a lower resolution
      if (this.running && document.visibilityState === 'visible' && dt < 100) {
        this._ema = (this._ema || 16.7) * 0.97 + dt * 0.03;
        if (this._ema > 21 && (this._slow = (this._slow || 0) + 1) > 150) {
          if (this.v3 && this.v3.quality > 0.55) { this.v3.quality -= 0.15; this._slow = 0; this._ema = 16.7; this.v3.resize(); }
          else if (this.dpr > 1) { this.dprCap = Math.max(1, this.dpr - 0.5); this._slow = 0; this._ema = 16.7; this.resize(); }
        }
      }
      if (this.replay) this.replay.tick(dt / 1000);
      const t0 = performance.now();
      this.render(this.running ? this._acc / (STEP * 1000) : 1);
      this.renderMs = (this.renderMs || 0) * 0.95 + (performance.now() - t0) * 0.05;
    },

    // the world runs slower for a moment when it matters (crash). Only the clock changes, never the physics step
    timeScale() {
      if (!this.v3 || !this.car || !this.car.dead || this.car.deadAt == null) return 1;
      const t = (performance.now() - this.car.deadAt) / 1000;
      return t < 0.9 ? 0.22 : clamp(0.22 + (t - 0.9) * 1.1, 0.22, 1);
    },

    // ============================================================
    //  update (one fixed step)
    // ============================================================
    update() {
      const c = this.car, W = this.world, run = this.run;
      this.time += STEP;
      if (this.startCountdown > 0) this.startCountdown--;
      if (this.attract) this.attractAI();
      c.prev = { x: c.x, y: c.y, a: c.a };
      W.generateTo(c.x + (this.v3 ? 900 : 0));
      if (W.finish && !W.finish.gate && !this.v3) { W.finish.gate = true; W.gates.push({ x: W.finish.x, y: W.finish.y, zone: zone0(W), idx: 0, name: 'Finish' }); }
      const zone = W.zoneAt(c.x);
      this.gm = zone.def.g;
      W.step(STEP, c);

      if (!c.dead) {
        const gs = this.slopeUnder();
        c.gRate = c.gSlope != null && c.contacts > 0 ? clamp(norm(gs - c.gSlope) / STEP, -3, 3) : 0;
        c.gSlope = gs;
        this.airControl();
        for (let i = 0; i < SUB; i++) {
          if (c.rail) this.railStep(); else this.subStep();
          if (c.dead) break;
        }
        this.afterPhysics(zone);
      } else {
        this.deadStep();
      }
      if (!this.attract) {
        if (this.stepN % GHOST_EVERY === 0 && this.rec.length < 24000) this.rec.push(Math.round(c.x), Math.round(c.y), Math.round(c.a * 100) / 100);
        this.stepN++;
      }
      if (R.Replay && !this.attract) R.Replay.record(this);
      this.updateProps();
      this.updateTrail();
      this.updateCamera();
      this.updateFx();

      // zone change
      if (zone.idx !== this._lastZone) {
        if (this._lastZone >= 0 && !c.dead) { this.zoneToast = { name: zone.def.name, idx: zone.idx, t: 0 }; R.Audio.zone(); }
        this._lastZone = zone.idx; run.zone = zone.idx;
      }

      run.distance = Math.max(run.distance, (c.x - run.startX) / PXM);
      run.score = run.segments + run.flipPoints + run.loopPoints + run.trickPoints;

      R.Audio.setEngine(clamp(Math.hypot(c.vx, c.vy) / c.vmax, 0, 1.3), this.holding && c.contacts > 0 && !c.dead);

      if (W.features.length > 60 || W.runs.length > 40) W.cull(c.x);
      else if ((this.time * 60 | 0) % 120 === 0) W.cull(c.x);

      if (this.level && !run.goalDone) {
        const g = this.level.goal;
        let done = false;
        if (g.type === 'distance') done = run.distance >= g.target;
        else if (g.type === 'flips') done = run.flips >= g.target;
        else if (g.type === 'coins') done = run.coins >= g.target;
        if (done) { run.goalDone = true; this.pop('GOAL!', '#54ff9f', 1.4); R.Audio.reward(); }
      }
      if (this.level && run.goalDone && !this._finishing) {
        this._finishing = true;
        setTimeout(() => { if (this.running && this.onEnd) { this.onEnd(this.run); this.running = false; R.Audio.stopEngine(); } }, 1100);
      }
      // hand-built track: clock runs from the start, stops under the finish gate
      if (this.opts.track && !c.dead && !run.goalDone) {
        run.time = this.stepN * STEP;
        if (W.finish && c.x > W.finish.x) {
          run.goalDone = true; this._finishing = true; this.pop('FINISH', '#ffffff', 1.5); R.Audio.reward();
          const car = c; setTimeout(() => { if (car === this.car && this.running) { this.running = false; R.Audio.stopEngine(); if (this.onEnd) this.onEnd(this.run); } }, 1300);
        }
      }
      if (this.onUpdate) this.onUpdate(run);
    },

    // demo driver behind the menus: full throttle, levels itself in the air
    attractAI() {
      const c = this.car;
      this.holding = c.contacts > 0 || c.air < 0.05;
      this.braking = false;
    },

    // ---------------- air control (per step) ----------------
    airControl() {
      const c = this.car;
      if (c.air <= 0.06) c.carried = this.holding || this.braking;
      else if (!this.holding && !this.braking) c.carried = false;
      if (c.air > 0.06) {
        if (this.attract) {
          const gy = this.world.groundY(c.x + c.vx * 0.3);
          const gy2 = this.world.groundY(c.x + c.vx * 0.3 + 30);
          const target = (gy != null && gy2 != null) ? Math.atan2(gy2 - gy, 30) : 0;
          c.w += (clamp(norm(target - c.a) * 6, -8, 8) - c.w) * 0.25;
          return;
        }
        const k = Math.min(1, 13 * STEP);
        // holding through a little hop is still "gas": the spin only starts after 0.2 s,
        // a fresh press in the air spins straight away
        const ready = c.air > 0.2 || !c.carried;
        if (this.holding && !this.braking && ready) { c.w += (-c.spin - c.w) * k; c.spun = true; }
        else if (this.braking && !this.holding && ready) { c.w += (c.spin - c.w) * k; c.spun = true; }
        else {
          c.w *= Math.exp(-6.5 * STEP);
          // landing assist: close to the ground, line the car up with the slope it will land on
          const td = this.touchdown();
          if (td && td.t < 0.5) {
            const off = norm(td.slope - c.a);
            if (Math.abs(off) < 1.7) c.w += (off / Math.max(0.1, td.t) - c.w) * 0.25;
          }
        }
      }
    },

    // where will the car land? (ballistic path vs. the static track)
    touchdown() {
      const c = this.car, W = this.world, g = c.g * this.gm, dt = 1 / 30;
      let x = c.x, y = c.y, vx = c.vx, vy = c.vy;
      for (let t = 0; t < 1.2; t += dt) {
        vy += g * dt; x += vx * dt; y += vy * dt;
        const gy = W.groundY(x);
        if (gy != null && y + 20 >= gy) {
          const a = W.groundY(x - 14), b = W.groundY(x + 14);
          return { t, x, slope: a != null && b != null ? Math.atan2(b - a, 28) : 0 };
        }
      }
      return null;
    },

    // ---------------- one physics substep ----------------
    subStep() {
      const c = this.car, W = this.world, h = H;
      const ca = Math.cos(c.a), sa = Math.sin(c.a);
      const dx = -sa, dy = ca;               // car "down"
      const fx = ca, fy = sa;                // car "forward"
      const gm = this.gm;
      let Fx = 0, Fy = c.m * c.g * gm, T = 0;
      const segs = W.query(c.x - 90, c.x + 90, this._q);
      const gas = this.holding && !this.braking, brake = this.braking;
      const nitro = c.nitro > 0;
      const vmax = c.vmax * (nitro ? 1.3 : 1);
      const hard = this._hard || (this._hard = []);
      hard.length = 0;
      let contacts = 0;

      for (const wh of c.wheels) {
        const ax = c.x + wh.lx * ca - wh.ly * sa, ay = c.y + wh.lx * sa + wh.ly * ca;
        const L = TRAVEL + wh.r + 4;
        const hit = rayCast(segs, ax, ay, dx, dy, L);
        wh.contact = false;
        if (!hit) { wh.vis += (TRAVEL + 2 - wh.vis) * 0.2; continue; }
        const comp = TRAVEL + wh.r - hit.t;
        if (comp <= 0) { wh.vis = Math.min(TRAVEL + 2, hit.t - wh.r); continue; }
        const s = hit.seg, nx = s.nx, ny = s.ny;
        const px = ax + dx * hit.t, py = ay + dy * hit.t;
        const rx = px - c.x, ry = py - c.y;
        let svx = 0, svy = 0;
        if (s.obj && s.obj.segVel) { const v = s.obj.segVel(s, px, py); svx = v[0]; svy = v[1]; }
        const vpx = c.vx - c.w * ry - svx, vpy = c.vy + c.w * rx - svy;
        const vn = vpx * nx + vpy * ny;
        let Fs = K_SPRING * comp + 6 * comp * comp * comp - C_DAMP * vn;
        if (Fs < 0) Fs = 0;
        let tx = -ny, ty = nx;
        if (tx * fx + ty * fy < 0) { tx = -tx; ty = -ty; }
        const vt = vpx * tx + vpy * ty;
        const S = R.SURF[s.surf] || R.SURF.asphalt;
        const fmax = S.mu * Fs * 1.2;
        let Ft = 0;
        if (gas) {
          const q = vt / vmax, k = vt < 0 ? 1 : Math.max(0, 1 - q * q * q * q);
          Ft += c.m * c.accel * (nitro ? 1.7 : 1) * k * 0.5;
        }
        if (brake) Ft -= Math.sign(vt) * Math.min(c.m * 1300 * 0.5, Math.abs(vt) / h * 0.25);
        const roll = S.roll * 0.5 * c.m * Math.min(2, Fs / (c.m * G0 * 0.5));
        Ft -= Math.sign(vt) * Math.min(Math.abs(vt) / h * 0.2, roll);
        wh.slip = false;
        if (Math.abs(Ft) > fmax) { wh.slip = true; Ft = Math.sign(Ft) * fmax; }
        if (S.boost && vt < c.vmax * 1.4) { Ft += S.boost * 0.5 * c.m; c.boostT = 0.4; }
        const Fxw = nx * Fs + tx * Ft, Fyw = ny * Fs + ty * Ft;
        // only the normal force tips the body; drive/brake act through the centre
        Fx += Fxw; Fy += Fyw; T += rx * (ny * Fs) - ry * (nx * Fs);
        if (s.obj && s.obj.react) s.obj.react(s, px, py, -Fxw * h, -Fyw * h);
        wh.contact = true; contacts++;
        wh.surf = s.surf; wh.seg = s; wh.vt = vt; wh.comp = comp; wh.vis = TRAVEL - comp;
        wh.spin = wh.slip && gas ? vt / wh.r + 30 : vt / wh.r;
        if (S.bounce && c.bounceCD <= 0 && comp > 1) {
          if (s.aim) {                                   // springs you up and forward, onto the far side
            const vx = Math.max(c.vx, 320), g = c.g * gm, T = Math.max(0.6, (s.aim.x - c.x) / vx);
            c.vx = vx; c.vy = clamp(((s.aim.y - 24 - c.y) - 0.5 * g * T * T) / T, -1300, -420);
          } else {
            const vnc = c.vx * nx + c.vy * ny, target = 820 * Math.sqrt(gm);
            if (vnc < target) { c.vx += nx * (target - vnc); c.vy += ny * (target - vnc); }
          }
          c.bounceCD = 0.45; this.event('bounce', px, py);
        }
        if (comp > TRAVEL - 0.8) hard.push({ px, py, nx, ny, pen: comp - (TRAVEL - 0.8), s, wheel: true });
      }
      c.contacts = contacts;

      // engine torque pitches the nose up (wheelie), brakes pitch it down
      if (contacts > 0) {
        const spd = clamp(Math.hypot(c.vx, c.vy) / c.vmax, 0, 1);
        // pitch relative to the ground under the wheels (+ = nose up)
        let sx = 0, sy = 0;
        for (const wh of c.wheels) if (wh.contact) { sx += wh.seg.tx; sy += wh.seg.ty; }
        const rel = norm(Math.atan2(sy, sx) - c.a);
        if (gas) T -= c.I * 0.9 * (1 - spd * 0.75) * clamp(1 - rel / 0.42, -1.5, 1);
        if (brake) T += c.I * 2.0 * clamp(1 + rel / 0.42, -1.5, 1);
        // self-righting when balanced on one wheel
        // stabilizer: wheels on the ground damp pitching and pull the body toward the slope
        // (strong when nose-down, gentle when nose-up so wheelies still happen)
        const kal = rel < 0 ? 46 : 12;
        T += c.I * (kal * rel - 7 * (c.w - (c.gRate || 0))) * (contacts === 2 ? 1 : 0.7);
        if (contacts === 1 && c.hullHit && Math.abs(rel) > 0.45) T += c.I * 14 * (rel - Math.sign(rel) * 0.4);
      }

      // integrate velocities
      c.vx += Fx / c.m * h; c.vy += Fy / c.m * h; c.w += T / c.I * h;
      // air drag keeps downhill speed sane
      const sp = Math.hypot(c.vx, c.vy);
      if (sp > 1) { const d = 2.6e-4 * sp * sp * h; c.vx -= c.vx / sp * d; c.vy -= c.vy / sp * d; }

      // hard contacts: suspension bottoming out
      for (const k of hard) {
        this.impulse(k.px, k.py, k.nx, k.ny, 0.05, 0.02, k.s);
        c.x += k.nx * k.pen * 0.6; c.y += k.ny * k.pen * 0.6;
      }
      // body collision points
      c.hullHit = false;
      let upTouch = false;
      for (const hp of c.hull) {
        const px = c.x + hp.lx * ca - hp.ly * sa, py = c.y + hp.lx * sa + hp.ly * ca;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          const ux = px - s.ax, uy = py - s.ay;
          let u = (ux * s.tx + uy * s.ty);
          let nx = s.nx, ny = s.ny, sd;
          if (u < 0 || u > s.len) {
            const qx = u < 0 ? s.ax : s.bx, qy = u < 0 ? s.ay : s.by;
            const ex = px - qx, ey = py - qy, d = Math.hypot(ex, ey);
            if (d > hp.r || d < 1e-6) continue;
            if (ex * s.nx + ey * s.ny < -0.5) continue;
            nx = ex / d; ny = ey / d; sd = d;
            if (nx * s.nx + ny * s.ny < 0.5) { nx = s.nx; ny = s.ny; }   // edges lift you, never act as a wall
          } else {
            sd = ux * nx + uy * ny;
            if (sd >= hp.r || sd < -14) continue;
          }
          let svx = 0, svy = 0;
          if (s.obj && s.obj.segVel) { const v = s.obj.segVel(s, px, py); svx = v[0]; svy = v[1]; }
          const rx = px - c.x, ry = py - c.y;
          const vn = (c.vx - c.w * ry - svx) * nx + (c.vy + c.w * rx - svy) * ny;
          if (vn > 40 && sd < 0) continue;            // coming up from behind a one-way surface
          if (s.crush && s.obj && s.obj.vy > 60) { this.crash('crushed'); return; }
          if (hp.roof && !s.soft) { this.crash('crash'); return; }
          const pen = hp.r - sd;
          this.impulse(px, py, nx, ny, 0.12, 0.45, s);
          c.x += nx * pen * 0.8; c.y += ny * pen * 0.8;
          c.hullHit = true;
          if (sa * nx - ca * ny < -0.2) upTouch = true;   // car "up" points into the surface
        }
      }
      if (upTouch) { c.upsideT += h; if (c.upsideT > 0.35) { this.crash('crash'); return; } }
      else c.upsideT = Math.max(0, c.upsideT - h);

      // integrate positions
      const px0 = c.x;
      c.x += c.vx * h; c.y += c.vy * h; c.a += c.w * h;
      // drove into the bottom of a loop: ride the rail
      if (contacts > 0) for (const L of W.loops) {
        if (L.phase === 0 && px0 < L.cx && c.x >= L.cx && Math.abs(c.y + c.Gl - (L.cy + L.R)) < 30) {
          c.rail = { L, phi: 0, s: Math.max(0, c.vx) }; L.phase = 1; R.Audio.jump();
        }
      }

      // air bookkeeping
      if (contacts === 0 && !c.hullHit) {
        c.air += h;
        if (c.air > 0.06) c.spinAcc += c.w * h;
      } else {
        if (c.air > 0.3 && !c.landing) this.beginLanding();
        c.air = 0;
      }
      for (const wh of c.wheels) wh.rot += wh.spin * h;
    },

    // loop-the-loop: the car rides the inside of the ring. Gravity slows it on the
    // way up, the engine pushes; too slow at the top and it falls off.
    railStep() {
      const c = this.car, S = c.rail, L = S.L, h = H;
      const Rc = L.R - c.Gl;
      const g = c.g * this.gm;
      let at = -g * Math.sin(S.phi);
      if (this.holding && !this.braking) at += c.accel * Math.max(0, 1 - Math.pow(S.s / (c.vmax * 1.3), 4));
      if (this.braking) at -= 700;
      S.s += at * h;
      const grip = S.s * S.s / Rc + g * Math.cos(S.phi) + g * 0.25;   // push of the rail on the car
      if (S.s < 30 || (grip < 0 && S.phi > 0.3)) {
        c.rail = null; L.phase = 3;
        c.vx = Math.cos(S.phi) * S.s; c.vy = -Math.sin(S.phi) * S.s;
        c.w = 0; c.air = 0.07;
        this.pop('TOO SLOW', '#ff6b6b', 0.9);
        return;
      }
      S.phi += S.s / Rc * h;
      if (S.phi >= Math.PI * 2) {
        const over = (S.phi - Math.PI * 2) * Rc;
        c.rail = null; L.phase = 2;
        c.x = L.cx + over; c.y = L.cy + L.R - c.Gl; c.vx = S.s; c.vy = 0; c.a = 0; c.w = 0;
        this.run.loops++; this.run.loopPoints += 3; this.pop('LOOP  +3', this.pal().accent, 1.2); R.Audio.flip(); if (R.Replay) R.Replay.stunt(2.6, 'LOOP', 1.3);
        return;
      }
      c.x = L.cx + Rc * Math.sin(S.phi); c.y = L.cy + Rc * Math.cos(S.phi);
      c.vx = Math.cos(S.phi) * S.s; c.vy = -Math.sin(S.phi) * S.s;
      c.a = -S.phi; c.w = -S.s / Rc;
      c.contacts = 2; c.air = 0; c.hullHit = false;
      for (const wh of c.wheels) { wh.contact = true; wh.vis = TRAVEL - 6; wh.spin = S.s / wh.r; wh.rot += wh.spin * h; wh.surf = 'metal'; wh.vt = S.s; }
    },

    impulse(px, py, nx, ny, e, mu, s) {
      const c = this.car;
      const rx = px - c.x, ry = py - c.y;
      let svx = 0, svy = 0;
      if (s && s.obj && s.obj.segVel) { const v = s.obj.segVel(s, px, py); svx = v[0]; svy = v[1]; }
      const vpx = c.vx - c.w * ry - svx, vpy = c.vy + c.w * rx - svy;
      const vn = vpx * nx + vpy * ny;
      if (vn >= 0) return 0;
      const rn = rx * ny - ry * nx;
      const j = -(1 + e) * vn / (1 / c.m + rn * rn / c.I);
      let ix = nx * j, iy = ny * j;
      const tx = -ny, ty = nx, vt = vpx * tx + vpy * ty, rt = rx * ty - ry * tx;
      const jt = clamp(-vt / (1 / c.m + rt * rt / c.I), -mu * j, mu * j);
      ix += tx * jt; iy += ty * jt;
      c.vx += ix / c.m; c.vy += iy / c.m; c.w += (rx * iy - ry * ix) / c.I;
      if (s && s.obj && s.obj.react) s.obj.react(s, px, py, -ix, -iy);
      if (j > 260) { this.shake = Math.min(1, this.shake + j / 1600); }
      return j;
    },

    // ---------------- landings & tricks ----------------
    beginLanding() {
      const c = this.car;
      const turns = c.spinAcc / (Math.PI * 2);
      const flips = Math.floor(Math.abs(turns) + 0.12);
      c.landing = { t: 0, flips, back: turns < 0, airT: c.airT, wheelsAt: [], hull: c.hullHit, h: c.maxAirH };
      c.spinAcc = 0;
    },
    judgeLanding() {
      const c = this.car, L = c.landing, run = this.run;
      c.landing = null;
      const slope = this.slopeUnder();
      const off = Math.abs(norm(c.a - slope));
      if (L.flips > 0) {
        if (off > 1.05 || L.hull && off > 0.7) { this.pop('SLOPPY', '#ffb86b', 0.9); run.landStreak = 0; return; }
        const pts = L.flips * 2;
        run.flips += L.flips; run.flipPoints += pts;
        if (R.Replay) R.Replay.stunt(L.flips * 3 + L.airT, name0(L) + (L.airT > 0.5 ? '  ' + L.airT.toFixed(1) + ' s' : ''), L.airT);
        run.maxCombo = Math.max(run.maxCombo, L.flips);
        const name = name0(L);
        this.pop(name + '  +' + pts, this.pal().accent, 1.25);
        R.Audio.flip();
      }
      else if (L.airT > 0.7 && R.Replay && off < 1) R.Replay.stunt(L.airT * 1.2, 'JUMP  ' + L.airT.toFixed(1) + ' s', L.airT);
      if (L.airT > 1.25) { run.hugeJumps++; run.trickPoints += 1; this.pop('BIG AIR  +1', '#ffffff', 1); }
      if (off < 0.2 && !L.hull && L.airT > 0.6) {
        run.trickPoints += 1; run.landStreak++;
        this.pop('PERFECT  +1', '#7dffb0', 0.95);
        this.spawn(c.x, c.y + 18, this.pal().dust, 14, 3);
      } else if (!L.hull) run.landStreak++;
    },
    slopeUnder() {
      const c = this.car, W = this.world;
      const segs = W.query(c.x - 30, c.x + 30, this._q2);
      const hit = rayCast(segs, c.x, c.y - 10, 0, 1, 120);
      if (!hit) return 0;
      return Math.atan2(hit.seg.ty, hit.seg.tx);
    },

    afterPhysics(zone) {
      const c = this.car, W = this.world, run = this.run;
      if (c.nitro > 0) c.nitro -= STEP;
      if (c.boostT > 0) c.boostT -= STEP;
      if (c.bounceCD > 0) c.bounceCD -= STEP;
      if (c.hitCD > 0) c.hitCD -= STEP;
      // air time / height
      if (c.air > 0.06) {
        c.airT = c.air;
        const gy = W.groundY(c.x);
        if (gy != null) c.maxAirH = Math.max(c.maxAirH, gy - c.y);
        c.airborne = true;
      } else if (c.contacts > 0) { c.airborne = false; c.maxAirH = 0; }
      if (c.landing) { c.landing.t += STEP; if (c.landing.t > 0.14) { this.judgeLanding(); c.airT = 0; } }
      // landing thump
      if (c.landing && c.landing.t === STEP) {
        R.Audio.land();
        this.spawn(c.x, c.y + 20, this.pal().dust, 10, 2.5);
      }
      // wheelie
      const wc = c.wheels;
      if (wc[1].contact === false && wc[0].contact && c.air === 0 && Math.abs(norm(c.a - this.slopeUnder())) > 0.18) {
        c.wheelie += STEP;
        if (c.wheelie > 1.2 && !c.wheelieScored) { c.wheelieScored = true; run.trickPoints += 1; this.pop('WHEELIE  +1', '#ffffff', 0.9); }
      } else { c.wheelie = 0; c.wheelieScored = false; }

      // jets: geysers and updrafts aim you at the far side
      for (const j of W.jets) {
        if (j.t < 0 || j.used) continue;
        if (Math.abs(c.x - j.x) < j.hw && c.y < j.base && c.y > j.base - 900) {
          const vx = Math.max(220, c.vx);
          const T = Math.max(0.5, (j.landX - c.x) / vx);
          const g = c.g * this.gm;
          const vyT = clamp(((j.landY - 24 - c.y) - 0.5 * g * T * T) / T, -1250, -260);
          if (j.kind === 'geyser') { c.vy = Math.min(c.vy, vyT); c.vx = vx; j.used = true; R.Audio.geyser(); this.shake = 0.5; }
          else { c.vy += (vyT - c.vy) * 0.3; c.vx += (vx - c.vx) * 0.3; if (Math.abs(c.vy - vyT) < 30) j.used = true; }
        }
      }
      // icicles
      const ca = Math.cos(c.a), sa = Math.sin(c.a);
      for (const ic of W.icicles) {
        if (ic.state !== 2 || c.hitCD > 0) continue;
        for (const k of [0.4, 1]) {
          const px = ic.x - c.x, py = ic.y + ic.dy + ic.len * k - c.y;
          const lx = px * ca + py * sa, ly = -px * sa + py * ca;
          if (Math.abs(lx) < c.len / 2 && ly > c.Gl - c.top - 2 && ly < c.Gl) {
            ic.state = 3; ic.shatter = 1; c.hitCD = 0.4;
            c.vx *= 0.55; c.w += 3;
            run.iceHit = (run.iceHit || 0) + 1;
            this.pop('OUCH', '#bff3ff', 0.9); R.Audio.smash(); this.shake = 0.6;
            this.spawn(ic.x, ic.y + ic.dy + ic.len, '#dff8ff', 16, 4);
            break;
          }
        }
      }
      // coins & nitro
      for (const k of W.coins) {
        if (!k.got && Math.abs(k.x - c.x) < 30 && Math.abs(k.y - c.y) < 34) {
          k.got = true; run.coins++; if (!this.opts.track) R.Store.addCoins(1); R.Audio.coin();
          this.addFloat(k.x, k.y, '+1', this.pal().accent);
          this.spawn(k.x, k.y, this.pal().line, 6, 2);
        }
      }
      for (const k of W.nitros) {
        if (!k.got && Math.abs(k.x - c.x) < 34 && Math.abs(k.y - c.y) < 38) {
          k.got = true; c.nitro = 1.8; this.pop('NITRO', '#ffb347', 1); R.Audio.nitro();
          this.spawn(k.x, k.y, '#ffb347', 18, 4);
        }
      }
      // obstacles passed
      for (const f of W.features) {
        if (!f.scored && c.x > f.x1) {
          f.scored = true; run.segments++;
          let label = null;
          if (f.label === 'DODGED' && f.kind === 'cave') label = (run.iceHit || 0) === (f.iceAt || 0) ? 'DODGED' : null;
          else if (f.label === 'SMASH') label = f.smashed ? 'SMASH' : null;
          else label = f.label;
          this.addFloat(c.x, c.y - 50, label ? label + ' +1' : '+1', this.pal().accent);
        }
        if (!f.started && c.x > f.x0) { f.started = true; f.iceAt = run.iceHit || 0; }
      }
      // falling out of the world
      const pit = W.pitAt(c.x);
      if (pit) {
        if (pit.kind === 'lava' && c.y + 10 > pit.bottom) { this.die('lava'); this.spawn(c.x, pit.bottom, '#ffb347', 30, 6); }
        else if (pit.kind === 'water' && c.y + 10 > pit.bottom) { this.die('water'); this.spawn(c.x, pit.bottom, '#bff3ff', 30, 6); R.Audio.splash(); }
        else if (c.y > Math.max(pit.y1, pit.y2) + 620) this.die('gap');
      }
      if (c.y > this.world.baseY + 2500) this.die('gap');
      // stalled for good (stuck in a dip with no way out)
      if (!this.attract && Math.hypot(c.vx, c.vy) < 8 && !this.holding) { c.stall = (c.stall || 0) + STEP; } else c.stall = 0;
    },

    crash(cause) {
      const c = this.car;
      if (c.dead) return;
      this.shake = 1;
      this.spawn(c.x, c.y, '#ffffff', 10, 4);
      this.spawn(c.x, c.y, this.pal().line, 22, 5);
      this.die(cause);
    },

    die(cause) {
      const c = this.car;
      if (c.dead) return;
      if (this.attract) { this.respawn(); return; }
      c.dead = true; this.run.alive = false; this.run.cause = cause;
      if (this.v3) { c.deadAt = performance.now(); this.v3.crash(c, cause); }
      this.holding = false; this.braking = false;
      R.Audio.crash(); R.Audio.stopEngine();
      setTimeout(() => { if (this.onEnd && c === this.car) this.onEnd(this.run); this.running = false; }, this.v3 ? 2500 : 1000);
    },

    // tumbling wreck after a crash
    deadStep() {
      const c = this.car, W = this.world;
      c.vy += c.g * this.gm * STEP; c.x += c.vx * STEP; c.y += c.vy * STEP; c.a += c.w * STEP;
      c.vx *= 0.985;
      const gy = W.groundY(c.x);
      if (gy != null && c.y > gy - 14 && c.y < gy + 40 && !W.pitAt(c.x)) {
        c.y = gy - 14; c.vy = -Math.abs(c.vy) * 0.35; c.vx *= 0.8; c.w = c.w * 0.7 + c.vx * 0.004;
      }
    },

    safeSpot(from) {
      const W = this.world;
      W.generateTo(from + 2400);
      let x = from;
      for (let i = 0; i < 600; i++, x += 12) {
        const a = W.groundY(x - 40), b = W.groundY(x + 40);
        if (a == null || b == null || Math.abs(a - b) > 14) continue;
        if (W.pitAt(x - 60) || W.pitAt(x + 400)) continue;
        if (W.loops.some(l => x > l.x0 - 60 && x < l.x1 + 60)) continue;
        if (W.dyn.some(o => x > o.x0 - 80 && x < o.x1 + 80)) continue;
        if (W.ceils.some(cl => x > cl.pts[0].x - 40 && x < cl.pts[cl.pts.length - 1].x + 40)) continue;
        return x;
      }
      return x;
    },
    placeAt(x) {
      const c = this.car, W = this.world;
      c.x = x; c.y = W.groundY(x) - c.Gl;
      c.vx = c.vmax * 0.45; c.vy = 0; c.a = 0; c.w = 0; c.dead = false; c.air = 0; c.landing = null; c.spinAcc = 0;
      c.upsideT = 0; c.nitro = 0; c.rail = null; c.crushed = false;
      c.prev = { x: c.x, y: c.y, a: 0 };
      this.trail = []; c.deadAt = null;
      if (this.v3) this.v3.reset();
    },
    respawn() { this.placeAt(this.safeSpot(this.car.x + 100)); },
    revive() {
      const c = this.car;
      this.placeAt(this.safeSpot(c.x + 80));
      this.run.alive = true; this._finishing = false; this.running = true;
      this.cam.x = c.x + 160; this.cam.y = c.y - 40; this.cam.prev = { x: this.cam.x, y: this.cam.y, z: this.cam.z };
      R.Audio.startEngine();
    },

    // ---------------- crates, barrels ----------------
    updateProps() {
      const W = this.world, c = this.car, g = c.g * this.gm;
      const ca = Math.cos(c.a), sa = Math.sin(c.a);
      for (const p of W.props) {
        if (Math.abs(p.x - c.x) > 1400) continue;
        // car hits prop (car body as a box)
        if (!c.dead) {
          const dx = p.x - c.x, dy = p.y - c.y;
          const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
          const qx = clamp(lx, -c.len / 2, c.len / 2), qy = clamp(ly, c.Gl - c.top, c.Gl);
          const ex = lx - qx, ey = ly - qy, d = Math.hypot(ex, ey);
          if (d < p.r) {
            const nlx = d > 0.01 ? ex / d : 1, nly = d > 0.01 ? ey / d : 0;
            const nx = nlx * ca - nly * sa, ny = nlx * sa + nly * ca;
            const rvx = p.vx - c.vx, rvy = p.vy - c.vy, vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              const j = -(1.4) * vn / (1 + 1 / p.m);
              p.vx += nx * j / p.m; p.vy += ny * j / p.m - 120; c.vx -= nx * j; c.vy -= ny * j;
              p.av += (Math.random() - 0.4) * 14;
              if (p.sleep) { R.Audio.smash(); this.spawn(p.x, p.y, '#c8955a', 8, 3); }
              p.sleep = false; p.life = 0;
              const f = W.features.find(f => f.kind === 'crates' && p.x > f.x0 && p.x < f.x1); if (f) f.smashed = true;
            }
            p.x += nx * (p.r - d); p.y += ny * (p.r - d);
          }
        }
        if (p.sleep) continue;
        p.life += STEP;
        p.vy += g * STEP; p.x += p.vx * STEP; p.y += p.vy * STEP; p.a += p.av * STEP;
        const segs = W.query(p.x - 20, p.x + 20, this._q2);
        for (const s of segs) {
          const ux = p.x - s.ax, uy = p.y - s.ay, u = ux * s.tx + uy * s.ty;
          if (u < 0 || u > s.len) continue;
          const sd = ux * s.nx + uy * s.ny;
          if (sd < p.r && sd > -10) {
            p.x += s.nx * (p.r - sd); p.y += s.ny * (p.r - sd);
            const vn = p.vx * s.nx + p.vy * s.ny;
            if (vn < 0) { p.vx -= s.nx * vn * 1.3; p.vy -= s.ny * vn * 1.3; p.vx *= 0.9; p.av *= 0.85; }
          }
        }
        // wake neighbours it bumps into
        for (const q of W.props) {
          if (q === p) continue;
          const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
          if (d < p.r + q.r && d > 0.01) {
            const o = (p.r + q.r - d) / 2, nx = dx / d, ny = dy / d;
            q.x += nx * o; q.y += ny * o; p.x -= nx * o; p.y -= ny * o;
            if (q.sleep && Math.hypot(p.vx, p.vy) > 60) { q.sleep = false; q.vx += p.vx * 0.4; q.vy += p.vy * 0.4 - 60; q.av += (Math.random() - 0.5) * 8; }
          }
        }
        if (p.life > 6 && Math.hypot(p.vx, p.vy) < 20) p.sleep = true;
      }
    },

    // ---------------- camera ----------------
    updateCamera() {
      const c = this.car, cam = this.cam, W = this.world;
      cam.prev = { x: cam.x, y: cam.y, z: cam.z };
      const sp = Math.hypot(c.vx, c.vy);
      const gy = W.groundY(c.x + c.vx * 0.25);
      const hgt = gy != null ? clamp(gy - c.y, 0, 900) : 300;
      const zt = this.baseZoom() / (1 + clamp(sp / c.vmax, 0, 1.4) * 0.16 + hgt / 900 * 0.55);
      cam.z += (zt - cam.z) * 0.04;
      const look = clamp(c.vx * 0.38, -60, 360);
      const tx = c.x + look + this.W * 0.06 / cam.z;
      const ty = c.y - 30 - this.H * 0.07 / cam.z - (gy != null ? clamp((gy - c.y) * 0.35, 0, 220) : 0);
      cam.x += (tx - cam.x) * 0.1;
      cam.y += (ty - cam.y) * 0.08;
    },

    // ---------------- fx ----------------
    updateFx() {
      const c = this.car;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.98; p.life--;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.floats.length - 1; i >= 0; i--) {
        const f = this.floats[i]; f.y -= 0.8; f.life--;
        if (f.life <= 0) this.floats.splice(i, 1);
      }
      for (let i = this.pops.length - 1; i >= 0; i--) { this.pops[i].t += STEP; if (this.pops[i].t > 1.4) this.pops.splice(i, 1); }
      if (this.zoneToast) { this.zoneToast.t += STEP; if (this.zoneToast.t > 3.2) this.zoneToast = null; }
      this.shake *= 0.86;
      // surface dust from spinning / fast wheels
      if (!c.dead && c.contacts > 0 && (this.time * 60 | 0) % 3 === 0) {
        for (const wh of c.wheels) {
          if (!wh.contact) continue;
          const fast = Math.abs(wh.vt || 0) > 300 || wh.slip;
          if (!fast) continue;
          const s = wh.surf;
          const col = s === 'snow' || s === 'ice' ? '#ffffff' : s === 'sand' ? '#f2c98e' : s === 'boost' ? this.pal().glow : s === 'metal' ? '#ffd27a' : this.pal().dust;
          const ca = Math.cos(c.a), sa = Math.sin(c.a);
          const wx = c.x + wh.lx * ca - (c.Gl) * sa, wy = c.y + wh.lx * sa + c.Gl * ca;
          this.particles.push({ x: wx, y: wy, vx: -c.vx * 0.004 - Math.random(), vy: -Math.random() * 1.6, g: 0.05, life: 24, col, size: 1.5 + Math.random() * 2.5 });
        }
      }
      // crusher slam / seesaw thud / crumbling sounds
      for (const o of this.world.dyn) {
        if (o.slam) { o.slam = 0; if (Math.abs(o.x - c.x) < 900) { R.Audio.slam(); this.shake = Math.max(this.shake, 0.35); this.spawn(o.x + o.w / 2, o.gy, '#cfd6e0', 12, 3); } }
        if (o.thud) { o.thud = 0; R.Audio.land(); }
        if (o.cracked) { o.cracked = false; R.Audio.crumble(); this.spawn((o.xa + o.xb) / 2, o.y, '#7a5a50', 8, 2); }
      }
      for (const ic of this.world.icicles) if (ic.shatter) { ic.shatter = 0; this.spawn(ic.x, ic.y + ic.dy + ic.len, '#e6fbff', 12, 3); }
    },

    event(kind, x, y) {
      if (kind === 'bounce') { R.Audio.boing(); this.spawn(x, y, '#ffe066', 10, 3); this.pop('BOING', '#ffe066', 0.8); }
    },

    pal() {
      const z = this.world.zoneAt(this.cam.x);
      return R.zonePalette(z.id, this.theme());
    },

    addFloat(x, y, text, color) { if (!this.attract) this.floats.push({ x, y, text, color, life: 60 }); },
    pop(text, color, size) { if (this.attract) return; this.pops.push({ text, color, size: size || 1, t: 0 }); if (this.pops.length > 4) this.pops.shift(); },
    spawn(x, y, col, n, sp) {
      for (let i = 0; i < n; i++) this.particles.push({
        x, y, vx: (Math.random() - 0.5) * sp * 2, vy: -Math.random() * sp * 1.4 - 0.5, g: 0.16,
        life: 20 + Math.random() * 24, col, size: 1.4 + Math.random() * 2.6
      });
      if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
    },

    // ---- speed trail (world space ribbon) ----
    trailAnchor(x, y, a) {
      const lx = -this.car.len / 2 + 2, ly = 9;
      const c = Math.cos(a), s = Math.sin(a);
      return { x: x + c * lx - s * ly, y: y + s * lx + c * ly };
    },
    updateTrail() {
      const c = this.car, tr = this.trail;
      const fast = Math.hypot(c.vx, c.vy) > c.vmax * 0.82 || c.nitro > 0 || c.boostT > 0 || c.air > 0.15;
      if (c.dead || !fast) { tr.splice(0, 2); return; }
      const p = this.trailAnchor(c.x, c.y, c.a);
      const last = tr[tr.length - 1];
      if (last && Math.hypot(p.x - last.x, p.y - last.y) > 80) tr.length = 0;
      tr.push(p);
      if (tr.length > 18) tr.shift();
    },

    // ============================================================
    //  render
    // ============================================================
    render3D(alpha) {
      const cam = this.cam, cp = cam.prev || cam, c = this.car, pp = c.prev || c, ctx = this.ctx;
      const rc = this.rc = { x: cp.x + (cam.x - cp.x) * alpha, y: cp.y + (cam.y - cp.y) * alpha, z: cp.z + (cam.z - cp.z) * alpha };
      this._pose = { x: pp.x + (c.x - pp.x) * alpha, y: pp.y + (c.y - pp.y) * alpha, a: pp.a + norm(c.a - pp.a) * alpha };
      this.v3.draw({ W: this.world, c, pose: this._pose, cam: rc, t: this.time - (1 - alpha) * STEP, shake: this.shake, trail: this.trail, ghost: this.attract ? null : this.ghostPose(alpha), live: true, view: this.view3 });
      // words stay crisp on the 2D canvas on top
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.save(); ctx.textAlign = 'center'; ctx.font = '700 17px Outfit, sans-serif';
      for (const f of this.floats) { const q = this.v3.project(f.x, f.y, this.W, this.H); ctx.globalAlpha = clamp(f.life / 40, 0, 1); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText(f.text, q.x + 1, q.y + 1); ctx.fillStyle = f.color; ctx.fillText(f.text, q.x, q.y); }
      const g = this.attract ? null : this.ghostPose(alpha);
      if (g) { const q = this.v3.project(g.x, g.y - 34, this.W, this.H); ctx.globalAlpha = 0.8; ctx.fillStyle = '#fff'; ctx.font = '700 11px Outfit, sans-serif'; ctx.fillText(g.end ? 'BEST ENDED HERE' : 'BEST', q.x, q.y); }
      ctx.restore();
      this.drawOverlay(ctx, this.W, this.H, this.pal());
    },

    render(alpha) {
      if (this.v3 && this.world) {
        if (alpha == null) alpha = 1;
        if (this.replay) return this.replay.draw(this);
        if (this.editor) return this.editor.draw(this);
        return this.render3D(alpha);
      }
      const ctx = this.ctx, W = this.W, Hh = this.H, dpr = this.dpr;
      if (!this.world) { ctx.fillStyle = '#0a0620'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); return; }
      if (alpha == null) alpha = 1;
      const cam = this.cam, cp = cam.prev || cam;
      const rc = { x: cp.x + (cam.x - cp.x) * alpha, y: cp.y + (cam.y - cp.y) * alpha, z: cp.z + (cam.z - cp.z) * alpha };
      const c = this.car, pp = c.prev || c;
      this._pose = { x: pp.x + (c.x - pp.x) * alpha, y: pp.y + (c.y - pp.y) * alpha, a: pp.a + norm(c.a - pp.a) * alpha };
      const sh = this.shake * 7;
      rc.x += (Math.random() - 0.5) * sh / rc.z; rc.y += (Math.random() - 0.5) * sh / rc.z;
      this.rc = rc;
      const Wd = this.world, t = this.time;
      // zone blend: crossfade over the first 900px of a new zone
      const zA = Wd.zoneAt(rc.x), th = this.theme();
      const palA = R.zonePalette(zA.id, th);
      const prevZone = Wd.zones[Wd.zones.indexOf(zA) - 1];
      const blend = prevZone ? clamp((rc.x - zA.x0 + 200) / 900, 0, 1) : 1;

      // ---- screen-space background ----
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const horizon = Hh / 2 + (Wd.baseY + 60 - rc.y) * rc.z * 0.35;
      this.drawBackground(ctx, zA.id, palA, horizon, rc, 1);
      if (blend < 1) {
        ctx.save(); ctx.globalAlpha = 1 - blend;
        this.drawBackground(ctx, prevZone.id, R.zonePalette(prevZone.id, th), horizon, rc, 1 - blend);
        ctx.restore();
      }

      // ---- world space ----
      const z = rc.z;
      ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - rc.x * z), dpr * (Hh / 2 - rc.y * z));
      const view = { x0: rc.x - W / 2 / z - 60, x1: rc.x + W / 2 / z + 60, y0: rc.y - Hh / 2 / z - 60, y1: rc.y + Hh / 2 / z + 60 };
      this.view = view;
      this.drawPits(ctx, view, t);
      this.drawCeilings(ctx, view);
      this.drawLoops(ctx, view, true);
      this.drawGround(ctx, view, t);
      this.drawDecor(ctx, view, t);
      this.drawJets(ctx, view, t);
      this.drawDyn(ctx, view, t);
      this.drawProps(ctx, view);
      this.drawIcicles(ctx, view, t);
      this.drawPickups(ctx, view, t);
      this.drawParticles(ctx);
      this.drawTrail(ctx);
      this.drawGhost(ctx, alpha);
      this.drawCar(ctx);
      this.drawLoops(ctx, view, false);
      this.drawFloats(ctx);

      // ---- screen-space overlay ----
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const wzone = blend < 0.5 && prevZone ? prevZone.id : zA.id;
      R.Scenery.drawWeather(ctx, W, Hh, wzone, blend < 0.5 && prevZone ? R.zonePalette(prevZone.id, th) : palA, t, rc.x * z * 0.5);
      this.drawSpeedLines(ctx, W, Hh);
      this.drawOverlay(ctx, W, Hh, palA);
    },

    drawBackground(ctx, zone, pal, horizon, rc) {
      R.Scenery.drawSky(ctx, this.W, this.H, zone, pal, this.time);
      R.Scenery.drawLayers(ctx, this.W, this.H, zone, pal, rc.x, horizon, rc.z);
    },

    surfColor(s, pal) {
      switch (s) {
        case 'ice': return '#c9f6ff';
        case 'snow': return '#ffffff';
        case 'wood': return '#c48a4a';
        case 'metal': return '#d7dde6';
        case 'boost': return pal.glow;
        case 'bounce': return '#ffd23f';
        default: return pal.line;
      }
    },

    drawGround(ctx, view, t) {
      const Wd = this.world, th = this.theme();
      for (const run of Wd.runs) {
        const P = run.pts;
        if (P.length < 2 || P[P.length - 1].x < view.x0 || P[0].x > view.x1) continue;
        const pal = R.zonePalette(run.zone, th);
        let i0 = 0, i1 = P.length - 1;
        while (i0 < i1 && P[i0 + 1].x < view.x0) i0++;
        while (i1 > i0 && P[i1 - 1].x > view.x1) i1--;
        // body
        let minY = Infinity;
        for (let i = i0; i <= i1; i++) if (P[i].y < minY) minY = P[i].y;
        const bottom = run.island ? null : view.y1 + 40;
        ctx.beginPath();
        ctx.moveTo(P[i0].x, P[i0].y);
        for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(P[i].x, P[i].y);
        if (run.island) {
          // floating island: rocky underside
          for (let i = i1; i >= i0; i -= 2) ctx.lineTo(P[i].x, P[i].y + 50 + Math.abs(Math.sin(P[i].x * 0.013)) * 70 + (i === i0 || i === i1 ? -40 : 0));
          ctx.lineTo(P[i0].x, P[i0].y + 10);
        } else {
          ctx.lineTo(P[i1].x, bottom); ctx.lineTo(P[i0].x, bottom);
        }
        ctx.closePath();
        const g = ctx.createLinearGradient(0, minY, 0, minY + (run.island ? 140 : 420));
        g.addColorStop(0, pal.fill); g.addColorStop(1, run.island ? pal.fill2 : pal.fill2);
        ctx.fillStyle = g; ctx.fill();
        // strata: faint layers that follow the surface
        if (!run.island) {
          ctx.save();
          ctx.strokeStyle = R.Scenery.hexA(pal.line, 0.07); ctx.lineWidth = 3;
          for (const d of [38, 92, 170]) {
            ctx.beginPath();
            for (let i = i0; i <= i1; i += 2) { const y = P[i].y + d + Math.sin(P[i].x * 0.011 + d) * 6; i === i0 ? ctx.moveTo(P[i].x, y) : ctx.lineTo(P[i].x, y); }
            ctx.stroke();
          }
          ctx.restore();
        }
        // dark band right under the surface for depth
        ctx.save();
        ctx.translate(0, 7);
        ctx.beginPath(); ctx.moveTo(P[i0].x, P[i0].y);
        for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(P[i].x, P[i].y);
        ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineJoin = 'round'; ctx.stroke();
        ctx.restore();
        // surface strip, grouped by surface type
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        let k = i0 + 1;
        while (k <= i1) {
          const s = P[k].s;
          ctx.beginPath(); ctx.moveTo(P[k - 1].x, P[k - 1].y);
          let e = k;
          while (e <= i1 && P[e].s === s) { ctx.lineTo(P[e].x, P[e].y); e++; }
          const col = this.surfColor(s, pal);
          if (run.zone === 'neon' || s === 'boost') { ctx.lineWidth = 11; ctx.strokeStyle = R.Scenery.hexA(pal.glow, 0.22); ctx.stroke(); }
          ctx.lineWidth = s === 'snow' || s === 'ice' ? 6 : 4.5; ctx.strokeStyle = col; ctx.stroke();
          if (s === 'bounce') { ctx.setLineDash([7, 7]); ctx.strokeStyle = '#1b1b1b'; ctx.stroke(); ctx.setLineDash([]); }
          if (s === 'boost') {                           // moving chevrons
            ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
            for (let m = k; m < e; m++) {
              const a = P[m - 1], b = P[m];
              const len = b.x - a.x, n = Math.floor(len / 22);
              for (let q = 0; q < n; q++) {
                const u = ((q * 22 + (t * 180) % 22) / len);
                if (u > 1) continue;
                const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u - 9;
                ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 2, y); ctx.lineTo(x - 4, y + 4); ctx.stroke();
              }
            }
            ctx.restore();
          }
          if (s === 'ice') { ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.save(); ctx.translate(0, -2); ctx.stroke(); ctx.restore(); }
          k = e;
        }
      }
    },

    drawPits(ctx, view, t) {
      const Wd = this.world;
      for (const p of Wd.pits) {
        if (p.x2 < view.x0 || p.x1 > view.x1) continue;
        if (p.kind === 'lava') {
          const y = p.bottom;
          const g = ctx.createLinearGradient(0, y - 40, 0, y + 120);
          g.addColorStop(0, 'rgba(255,120,30,0)'); g.addColorStop(0.3, 'rgba(255,110,30,0.35)'); g.addColorStop(1, 'rgba(255,90,20,0)');
          ctx.fillStyle = g; ctx.fillRect(p.x1 - 20, y - 60, p.x2 - p.x1 + 40, 180);
          ctx.beginPath(); ctx.moveTo(p.x1 - 20, view.y1);
          for (let x = p.x1 - 20; x <= p.x2 + 20; x += 14) ctx.lineTo(x, y + Math.sin(x * 0.05 + t * 3) * 3);
          ctx.lineTo(p.x2 + 20, view.y1); ctx.closePath();
          const lg = ctx.createLinearGradient(0, y, 0, y + 140);
          lg.addColorStop(0, '#ffcf3a'); lg.addColorStop(0.15, '#ff6a1f'); lg.addColorStop(1, '#5a0d04');
          ctx.fillStyle = lg; ctx.fill();
          ctx.fillStyle = 'rgba(255,240,170,0.8)';
          for (let x = p.x1; x < p.x2; x += 37) { const b = (t * 0.8 + x * 0.13) % 1; ctx.beginPath(); ctx.arc(x + Math.sin(x) * 10, y + 6 - b * 6, 3 * (1 - b), 0, Math.PI * 2); ctx.fill(); }
        } else if (p.kind === 'water') {
          const y = p.bottom;
          ctx.fillStyle = '#0d3550'; ctx.fillRect(p.x1 - 20, y, p.x2 - p.x1 + 40, view.y1 - y);
          ctx.fillStyle = 'rgba(200,245,255,0.75)';
          for (let x = p.x1 + 20; x < p.x2 - 20; x += 64) ctx.fillRect(x + Math.sin(t + x) * 6, y - 2 + Math.sin(t * 2 + x) * 1.5, 26, 5);
          ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(p.x1 - 20, y); ctx.lineTo(p.x2 + 20, y); ctx.stroke();
        } else if (p.kind === 'void' || p.kind === 'canyon') {
          // chasm: darkening depth + rock walls so a gap reads as a gap
          const top = Math.min(p.y1, p.y2);
          const g = ctx.createLinearGradient(0, top, 0, top + 380);
          g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.78)');
          ctx.fillStyle = g; ctx.fillRect(p.x1, top, p.x2 - p.x1, view.y1 - top + 10);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath(); ctx.moveTo(p.x1, p.y1); ctx.lineTo(p.x1 + 26, p.y1 + 60); ctx.lineTo(p.x1 + 8, p.y1 + 160); ctx.lineTo(p.x1 + 30, view.y1); ctx.lineTo(p.x1, view.y1); ctx.fill();
          ctx.beginPath(); ctx.moveTo(p.x2, p.y2); ctx.lineTo(p.x2 - 22, p.y2 + 70); ctx.lineTo(p.x2 - 6, p.y2 + 170); ctx.lineTo(p.x2 - 28, view.y1); ctx.lineTo(p.x2, view.y1); ctx.fill();
        } else if (p.kind === 'cloud') {
          const y = Math.max(p.y1, p.y2) + 230;
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          for (let x = p.x1 - 40; x < p.x2 + 40; x += 46) { ctx.beginPath(); ctx.arc(x, y + Math.sin(x * 0.07 + t * 0.5) * 10, 38 + (x * 7 % 20), 0, Math.PI * 2); ctx.fill(); }
        }
      }
    },

    drawCeilings(ctx, view) {
      for (const cl of this.world.ceils) {
        const P = cl.pts;
        if (P[P.length - 1].x < view.x0 || P[0].x > view.x1) continue;
        ctx.beginPath(); ctx.moveTo(P[0].x, view.y0 - 200);
        for (const p of P) ctx.lineTo(p.x, p.y);
        ctx.lineTo(P[P.length - 1].x, view.y0 - 200); ctx.closePath();
        const g = ctx.createLinearGradient(0, P[0].y - 260, 0, P[0].y);
        g.addColorStop(0, '#0e2a40'); g.addColorStop(1, '#5f9cb9');
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = '#d9f6ff'; ctx.lineWidth = 4;
        ctx.beginPath(); for (let i = 0; i < P.length; i++) i ? ctx.lineTo(P[i].x, P[i].y) : ctx.moveTo(P[i].x, P[i].y); ctx.stroke();
        ctx.fillStyle = 'rgba(210,245,255,0.7)';
        for (let i = 1; i < P.length; i += 2) { const p = P[i]; ctx.beginPath(); ctx.moveTo(p.x - 6, p.y); ctx.lineTo(p.x, p.y + 10 + (i * 5 % 9)); ctx.lineTo(p.x + 6, p.y); ctx.fill(); }
      }
    },

    // loop: back half drawn behind the car, a translucent front rail in front of it
    drawLoops(ctx, view, back) {
      const pal = this.pal();
      for (const L of this.world.loops) {
        if (L.x1 < view.x0 || L.x0 > view.x1) continue;
        ctx.save();
        if (back) {
          ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 6;
          for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(L.cx + s * (L.R + 8), L.cy); ctx.lineTo(L.cx + s * (L.R + 20), L.cy + L.R); ctx.stroke(); }
          ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(10,10,20,0.75)';
          ctx.beginPath(); ctx.arc(L.cx, L.cy, L.R + 8, 0, Math.PI * 2); ctx.stroke();
          ctx.lineWidth = 11; ctx.strokeStyle = R.Scenery.hexA(pal.glow, 0.2);
          ctx.beginPath(); ctx.arc(L.cx, L.cy, L.R, 0, Math.PI * 2); ctx.stroke();
          ctx.lineWidth = 4.5; ctx.strokeStyle = '#d7dde6';
          ctx.beginPath(); ctx.arc(L.cx, L.cy, L.R, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.strokeStyle = pal.line;
          ctx.beginPath(); ctx.arc(L.cx, L.cy, L.R + 16, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
        }
        ctx.restore();
      }
    },

    drawDecor(ctx, view, t) {
      const th = this.theme();
      for (const d of this.world.decor) {
        if (d.x < view.x0 - 40 || d.x > view.x1 + 40) continue;
        R.Scenery.drawDecor(ctx, d, R.zonePalette(d.zone, th), t);
      }
      for (const g of this.world.gates) {
        if (g.x < view.x0 - 120 || g.x > view.x1 + 120) continue;
        R.Scenery.drawGate(ctx, g, R.zonePalette(g.zone, th), t);
      }
    },

    drawJets(ctx, view, t) {
      for (const j of this.world.jets) {
        if (j.x < view.x0 - 100 || j.x > view.x1 + 100) continue;
        ctx.save();
        if (j.kind === 'geyser') {
          const on = j.t >= 0, hgt = on ? Math.min(1, j.t * 2.2) * 560 : 0;
          ctx.globalCompositeOperation = 'lighter';
          // vent glow
          const vg = ctx.createRadialGradient(j.x, j.base, 0, j.x, j.base, 70);
          vg.addColorStop(0, 'rgba(255,200,80,0.9)'); vg.addColorStop(1, 'rgba(255,90,20,0)');
          ctx.fillStyle = vg; ctx.fillRect(j.x - 70, j.base - 70, 140, 140);
          if (hgt > 0) {
            const g = ctx.createLinearGradient(0, j.base - hgt, 0, j.base);
            g.addColorStop(0, 'rgba(255,200,90,0)'); g.addColorStop(0.4, 'rgba(255,150,50,0.5)'); g.addColorStop(1, 'rgba(255,230,140,0.9)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.moveTo(j.x - 18, j.base);
            for (let y = 0; y <= hgt; y += 30) ctx.lineTo(j.x - 18 - y * 0.06 + Math.sin(y * 0.05 + t * 12) * 6, j.base - y);
            for (let y = hgt; y >= 0; y -= 30) ctx.lineTo(j.x + 18 + y * 0.06 + Math.sin(y * 0.05 + t * 12 + 2) * 6, j.base - y);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,240,200,0.8)';
            for (let k = 0; k < 14; k++) { const u = (t * 1.6 + k / 14) % 1; ctx.beginPath(); ctx.arc(j.x + Math.sin(k * 7 + t) * (10 + u * 34), j.base - u * hgt, 3 + u * 5, 0, Math.PI * 2); ctx.fill(); }
          }
        } else {
          ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
          for (let k = 0; k < 9; k++) {
            const u = (t * 0.7 + k / 9) % 1, x = j.x - j.hw + (k / 8) * j.hw * 2;
            const y = j.base - u * 760;
            ctx.globalAlpha = Math.sin(u * Math.PI) * 0.8;
            ctx.beginPath(); ctx.moveTo(x + Math.sin(y * 0.02) * 8, y); ctx.lineTo(x + Math.sin((y - 50) * 0.02) * 8, y - 50); ctx.stroke();
          }
        }
        ctx.restore();
      }
    },

    drawDyn(ctx, view, t) {
      const pal = this.pal();
      for (const o of this.world.dyn) {
        if (o.x1 < view.x0 || o.x0 > view.x1) continue;
        if (o.kind === 'bridge') {
          const N = o.nodes;
          ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2;
          ctx.beginPath(); N.forEach((n, i) => i ? ctx.lineTo(n.x, n.y - 26) : ctx.moveTo(n.x, n.y - 26)); ctx.stroke();
          for (const n of N) { ctx.beginPath(); ctx.moveTo(n.x, n.y - 26); ctx.lineTo(n.x, n.y); ctx.lineWidth = 1; ctx.stroke(); }
          for (const end of [N[0], N[N.length - 1]]) { ctx.fillStyle = '#4a321c'; ctx.fillRect(end.x - 3, end.y - 40, 6, 40); }
          for (let i = 0; i < N.length - 1; i++) {
            if (o.missing.includes(i)) continue;
            const a = N[i], b = N[i + 1], ang = Math.atan2(b.y - a.y, b.x - a.x), len = Math.hypot(b.x - a.x, b.y - a.y);
            ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(ang);
            ctx.fillStyle = i % 2 ? '#a8733f' : '#b98248'; ctx.fillRect(1, -1, len - 2, 7);
            ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(1, 4, len - 2, 2);
            ctx.restore();
          }
        } else if (o.kind === 'seesaw') {
          ctx.fillStyle = '#3a2a22';
          ctx.beginPath(); ctx.moveTo(o.px - 22, o.py + 46); ctx.lineTo(o.px, o.py); ctx.lineTo(o.px + 22, o.py + 46); ctx.fill();
          ctx.save(); ctx.translate(o.px, o.py); ctx.rotate(o.ang);
          ctx.fillStyle = '#8f6a44'; ctx.fillRect(-o.L / 2, -5, o.L, 10);
          ctx.fillStyle = pal.accent; ctx.fillRect(-o.L / 2, -5, 10, 10); ctx.fillRect(o.L / 2 - 10, -5, 10, 10);
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
          for (let x = -o.L / 2 + 30; x < o.L / 2; x += 30) { ctx.beginPath(); ctx.moveTo(x, -5); ctx.lineTo(x, 5); ctx.stroke(); }
          ctx.restore();
          ctx.fillStyle = '#d7dde6'; ctx.beginPath(); ctx.arc(o.px, o.py, 4, 0, Math.PI * 2); ctx.fill();
        } else if (o.kind === 'crumble') {
          if (o.dy > 260) continue;
          const jit = o.state === 1 ? Math.sin(t * 90) * 1.5 : 0;
          ctx.save(); ctx.translate((o.xa + o.xb) / 2 + jit, o.y + o.dy); ctx.rotate(o.rot * (o.xa % 2 ? 1 : -1));
          const w = o.xb - o.xa;
          ctx.fillStyle = '#2b1d1a';
          ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.lineTo(w / 2 - 8, 26); ctx.lineTo(4, 40); ctx.lineTo(-w / 2 + 10, 28); ctx.fill();
          ctx.strokeStyle = this.pal().line; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
          if (o.state > 0) { ctx.strokeStyle = 'rgba(255,140,60,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(2, 14); ctx.lineTo(-3, 26); ctx.moveTo(8, 0); ctx.lineTo(12, 12); ctx.stroke(); }
          ctx.restore();
        } else if (o.kind === 'crusher') {
          const x = o.x, w = o.w, b = o.yb, top = b - 64;
          ctx.fillStyle = '#3b3f48'; ctx.fillRect(x + w / 2 - 9, view.y0 - 50, 18, top - view.y0 + 50);
          ctx.fillStyle = '#9aa3b2'; ctx.fillRect(x + w / 2 - 5, view.y0 - 50, 4, top - view.y0 + 50);
          ctx.fillStyle = '#4a4f5a'; ctx.fillRect(x, top, w, 64);
          ctx.save(); ctx.beginPath(); ctx.rect(x, b - 14, w, 14); ctx.clip();
          for (let k = -2; k < w / 10 + 2; k++) { ctx.fillStyle = k % 2 ? '#ffd23f' : '#1b1b1b'; ctx.beginPath(); ctx.moveTo(x + k * 10, b); ctx.lineTo(x + k * 10 + 10, b); ctx.lineTo(x + k * 10 + 24, b - 14); ctx.lineTo(x + k * 10 + 14, b - 14); ctx.fill(); }
          ctx.restore();
          const p = ((o.t % 2.7) + 2.7) % 2.7, warn = p > 0.9 && p < 1.5;
          ctx.fillStyle = warn && Math.sin(t * 30) > 0 ? '#ff3b3b' : '#5a1a1a';
          ctx.beginPath(); ctx.arc(x + w / 2, top + 14, 6, 0, Math.PI * 2); ctx.fill();
        }
      }
    },

    drawProps(ctx, view) {
      for (const p of this.world.props) {
        if (p.x < view.x0 || p.x > view.x1) continue;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        if (p.kind === 'crate') {
          ctx.fillStyle = '#b07a3e'; ctx.fillRect(-13, -13, 26, 26);
          ctx.strokeStyle = '#6b4520'; ctx.lineWidth = 2; ctx.strokeRect(-12, -12, 24, 24);
          ctx.beginPath(); ctx.moveTo(-12, -12); ctx.lineTo(12, 12); ctx.moveTo(12, -12); ctx.lineTo(-12, 12); ctx.stroke();
        } else {
          ctx.fillStyle = '#2f6b8a'; ctx.fillRect(-11, -13, 22, 26);
          ctx.fillStyle = '#ffd23f'; ctx.fillRect(-11, -6, 22, 3); ctx.fillRect(-11, 4, 22, 3);
          ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-8, -13, 4, 26);
        }
        ctx.restore();
      }
    },

    drawIcicles(ctx, view, t) {
      for (const ic of this.world.icicles) {
        if (ic.state === 3 || ic.x < view.x0 || ic.x > view.x1) continue;
        const jit = ic.state === 1 ? Math.sin(t * 80) * 1.6 : 0;
        const y = ic.y + ic.dy;
        ctx.fillStyle = 'rgba(205,245,255,0.95)';
        ctx.beginPath(); ctx.moveTo(ic.x - 8 + jit, y); ctx.lineTo(ic.x + jit, y + ic.len); ctx.lineTo(ic.x + 8 + jit, y); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(ic.x - 3 + jit, y, 2, ic.len * 0.6);
      }
    },

    drawPickups(ctx, view, t) {
      const pal = this.pal();
      for (const k of this.world.coins) {
        if (k.got || k.x < view.x0 || k.x > view.x1) continue;
        const s = 7 + Math.sin(t * 5 + k.x) * 1.2;
        ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = R.Scenery.hexA(pal.accent, 0.28); ctx.fillRect(-s, -s, s * 2, s * 2);
        ctx.fillStyle = pal.accent; ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-s / 4, -s / 4, s / 3, s / 3);
        ctx.restore();
      }
      for (const k of this.world.nitros) {
        if (k.got || k.x < view.x0 || k.x > view.x1) continue;
        const r = 12 + Math.sin(t * 6) * 1.5;
        ctx.save(); ctx.translate(k.x, k.y);
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.2);
        g.addColorStop(0, 'rgba(255,200,90,0.9)'); g.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g; ctx.fillRect(-r * 2.2, -r * 2.2, r * 4.4, r * 4.4);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#1a0d05'; ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffcf3a';
        ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(-5, 1); ctx.lineTo(0, 1); ctx.lineTo(-2, 8); ctx.lineTo(5, -1); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    },

    drawParticles(ctx) {
      for (const p of this.particles) {
        ctx.globalAlpha = clamp(p.life / 26, 0, 1);
        ctx.fillStyle = p.col;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    },

    drawFloats(ctx) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.font = '700 15px Outfit, sans-serif';
      for (const f of this.floats) {
        ctx.globalAlpha = clamp(f.life / 40, 0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText(f.text, f.x + 1, f.y + 1);
        ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
      }
      ctx.restore();
    },

    drawTrail(ctx) {
      const tr = this.trail;
      if (!tr || tr.length < 2) return;
      const pose = this._pose;
      const pts = tr.slice();
      if (!this.car.dead) pts.push(this.trailAnchor(pose.x, pose.y, pose.a));
      const n = pts.length, hot = this.car.nitro > 0 || this.car.boostT > 0;
      const col = hot ? '#ff9a3c' : this.bikeDef().color, maxW = hot ? 13 : 9;
      const left = [], right = [];
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        let dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        const hw = maxW * 0.5 * Math.pow(i / (n - 1), 0.8);
        left.push({ x: pts[i].x - dy * hw, y: pts[i].y + dx * hw });
        right.push({ x: pts[i].x + dy * hw, y: pts[i].y - dx * hw });
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[n - 1].x, pts[n - 1].y);
      grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, col);
      ctx.beginPath(); ctx.moveTo(left[0].x, left[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
      ctx.closePath(); ctx.globalAlpha = 0.6; ctx.fillStyle = grad; ctx.fill();
      ctx.restore();
    },

    // pose of the ghost at the current step (null when it has no frames left)
    ghostPose(alpha) {
      const g = this.ghost; if (!g || !g.length) return null;
      const f = (this.stepN - 2 + (alpha == null ? 1 : alpha)) / GHOST_EVERY, i = Math.floor(f), k = f - i;
      const n = g.length / 3; if (i < 0 || i >= n - 1) return i >= n - 1 ? { x: g[(n - 1) * 3], y: g[(n - 1) * 3 + 1], a: g[(n - 1) * 3 + 2], end: true } : null;
      const j = i * 3;
      return { x: g[j] + (g[j + 3] - g[j]) * k, y: g[j + 1] + (g[j + 4] - g[j + 1]) * k, a: g[j + 2] + norm(g[j + 5] - g[j + 2]) * k };
    },
    ghostGap() { const p = this.ghostPose(1); return p && this.car ? (this.car.x - p.x) / PXM : null; },
    drawGhost(ctx, alpha) {
      const p = this.ghostPose(alpha); if (!p || this.attract) return;
      if (p.x < this.view.x0 - 80 || p.x > this.view.x1 + 80) return;
      ctx.save();
      ctx.globalAlpha = p.end ? 0.18 : 0.34;
      ctx.translate(p.x, p.y); ctx.rotate(p.a);
      this.drawBikeShape(ctx, this.bikeDef(), null);
      ctx.rotate(-p.a);
      ctx.globalAlpha = p.end ? 0.35 : 0.8;
      ctx.fillStyle = '#ffffff'; ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(p.end ? 'BEST ENDED HERE' : 'BEST', 0, -30);
      ctx.restore();
    },

    drawCar(ctx) {
      const c = this.car, bd = this.bikeDef(), pose = this._pose;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.a);
      // nitro flame from the exhaust
      if (!c.dead && (c.nitro > 0 || c.boostT > 0)) {
        const L = -c.len / 2, fl = 14 + Math.random() * 12;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(L, 0, L - fl, 0);
        g.addColorStop(0, 'rgba(255,240,180,0.95)'); g.addColorStop(0.4, 'rgba(255,140,40,0.8)'); g.addColorStop(1, 'rgba(255,60,20,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(L, c.Gl - 12); ctx.lineTo(L - fl, c.Gl - 9); ctx.lineTo(L, c.Gl - 6); ctx.fill();
        ctx.restore();
      }
      this.drawBikeShape(ctx, bd, c.wheels);
      ctx.restore();
    },

    // body at rest height; each wheel drawn where its suspension really is
    drawBikeShape(ctx, bd, wheels) {
      const model = R.CAR_MODELS[bd.model] || R.CAR_MODELS.rider;
      const G = 21;
      const P = {
        body: bd.color, hi: bd.accent,
        dark: this.shade(bd.color, -0.45), mid: this.shade(bd.color, -0.22),
        tire: bd.wheel || '#0b0e14', glass: 'rgba(20,28,40,0.88)'
      };
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      for (const wx of model.wheels) { ctx.beginPath(); ctx.arc(wx, G - model.r, model.r + 1.6, Math.PI, 0); ctx.fill(); }
      model.body(ctx, P, G, this);
      model.wheels.forEach((wx, i) => {
        const wh = wheels && wheels[i];
        const wy = wh ? wh.ly + clamp(wh.vis, -1, TRAVEL + 2) : G - model.r;
        const rot = wh ? wh.rot : 0.6;
        if (wh) {                                         // suspension strut
          ctx.strokeStyle = '#9aa1ad'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(wx, wh.ly - 2); ctx.lineTo(wx, wy); ctx.stroke();
        }
        R.drawWheel(ctx, wx, wy, model.r, rot, P, model.knobby);
      });
      if (model.front) model.front(ctx, P, G, this);
    },

    renderBikePreview(ctx, bd, cx, cy, scale) {
      ctx.save();
      ctx.translate(cx, cy - 8 * scale); ctx.scale(scale, scale);
      this.drawBikeShape(ctx, bd, null);
      ctx.restore();
    },

    drawSpeedLines(ctx, W, Hh) {
      const c = this.car;
      if (!c || c.dead) return;
      const sp = Math.hypot(c.vx, c.vy) / c.vmax;
      const k = clamp((sp - 0.95) * 3, 0, 1) + (c.nitro > 0 ? 0.6 : 0);
      if (k <= 0) return;
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,' + (0.18 * k).toFixed(3) + ')'; ctx.lineWidth = 1.2;
      for (let i = 0; i < 14; i++) {
        const y = ((i * 97 + this.time * 37) % 1) * Hh, y2 = (i * 137.5) % Hh;
        const x = W - ((this.time * 2400 + i * 311) % (W + 300));
        ctx.beginPath(); ctx.moveTo(x, y2); ctx.lineTo(x + 80 + k * 80, y2); ctx.stroke();
      }
      ctx.restore();
    },

    drawOverlay(ctx, W, Hh, pal) {
      // trick pop-ups, stacked under the score
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let y = Hh * 0.27;
      for (let i = this.pops.length - 1; i >= 0; i--) {
        const p = this.pops[i];
        const inS = Math.min(1, p.t / 0.12), out = clamp((1.4 - p.t) / 0.4, 0, 1);
        const s = (0.7 + 0.3 * inS + (p.t < 0.12 ? 0.25 * (1 - inS) : 0)) * p.size;
        ctx.globalAlpha = out;
        ctx.font = `800 ${Math.round(20 * s)}px Unbounded, sans-serif`;
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillText(p.text, W / 2 + 2, y + 2);
        ctx.fillStyle = p.color; ctx.fillText(p.text, W / 2, y);
        y += 30 * p.size;
      }
      ctx.globalAlpha = 1;
      // zone toast
      if (this.zoneToast) {
        const zt = this.zoneToast, a = clamp(zt.t / 0.3, 0, 1) * clamp((3.2 - zt.t) / 0.6, 0, 1);
        const slide = (1 - clamp(zt.t / 0.35, 0, 1)) * 40;
        ctx.globalAlpha = a;
        const ty = Hh - 70; ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, ty - 34, W, 68);
        ctx.fillStyle = pal.accent; ctx.fillRect(0, ty - 34, W * clamp(zt.t / 0.6, 0, 1), 2);
        ctx.font = '600 12px Outfit, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillText('ZONE ' + String(zt.idx + 1).padStart(2, '0'), W / 2 + slide, ty - 13);
        ctx.font = '800 26px Unbounded, sans-serif'; ctx.fillStyle = '#ffffff';
        ctx.fillText(zt.name.toUpperCase(), W / 2 - slide, ty + 12);
        ctx.globalAlpha = 1;
      }
      // controls hint at the start
      if (this.startCountdown > 0 && !this.attract) {
        ctx.globalAlpha = clamp(this.startCountdown / 40, 0, 1);
        ctx.font = '600 15px Outfit, sans-serif'; ctx.fillStyle = '#ffffff';
        ctx.fillText('HOLD  =  gas   ·   in the air: backflip', W / 2, Hh * 0.8);
        ctx.font = '500 12px Outfit, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillText('left side of the screen / ← / A  =  brake   ·   in the air: frontflip', W / 2, Hh * 0.8 + 22);
      }
      ctx.restore();
    },

    _shadeCache: {},
    _shadeCtx: null,
    shade(col, amt) {
      const key = col + '|' + amt;
      if (this._shadeCache[key]) return this._shadeCache[key];
      if (!this._shadeCtx) this._shadeCtx = document.createElement('canvas').getContext('2d');
      this._shadeCtx.fillStyle = col; const hex = this._shadeCtx.fillStyle;
      let r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), bl = parseInt(hex.slice(5, 7), 16);
      const f = amt < 0 ? 1 + amt : 1, t = amt < 0 ? 0 : 255 * amt;
      r = Math.round(r * f + t); g = Math.round(g * f + t); bl = Math.round(bl * f + t);
      const out = `rgb(${clamp(r, 0, 255)},${clamp(g, 0, 255)},${clamp(bl, 0, 255)})`;
      this._shadeCache[key] = out;
      return out;
    }
  };

  R.Game = Game;
  R.rayCast = rayCast;
})(window.RIDER);
