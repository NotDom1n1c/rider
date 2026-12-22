/* ============================================================
   DRIVER — workshop: build a track, drive it, send it as a link.
   The whole track is one line along the bottom, drawn from the
   real generated ground. Tap a stretch to work on it.
   ============================================================ */
(function (R) {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const ZK = ['neon', 'scrap', 'canyon', 'glacier', 'magma', 'sky'], KEY = 'driver_tracks_v1', MAX = 40;
  const NAME = { rampGap: 'Gap', boostGap: 'Boost gap', loop: 'Loop', rollers: 'Rollers', bigAir: 'Big air', table: 'Tabletop', whoops: 'Whoops', stepDown: 'Stairs', crateWall: 'Crate wall', tires: 'Tyre jump', seesaw: 'Seesaw', crusher: 'Crusher', junk: 'Scrap heap', kicker: 'Kicker', bridge: 'Rope bridge', cliff: 'Cliff drop', mesa: 'Mesa jump', dunes: 'Dunes', iceCave: 'Ice cave', iceSlide: 'Ice slide', geyser: 'Geyser', crumble: 'Falling slabs', islands: 'Islands', bouncePad: 'Bounce pad', updraft: 'Updraft' };
  const KK = Object.keys(NAME);                                     // order = letters in the share link, only ever add at the end
  const LINE = { neon: '#c77dff', scrap: '#ffb85c', canyon: '#ff9d5c', glacier: '#c4ecff', magma: '#ff6a2a', sky: '#9be36b' };
  const seed = () => Math.random() * 1296 | 0;
  const I = d => `<svg viewBox="0 0 24 24" class="ic" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = { left: I('<path d="M14 6l-6 6 6 6"/>'), right: I('<path d="M10 6l6 6-6 6"/>'), dice: I('<path d="M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5"/>'), bin: I('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'), link: I('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>'), x: I('<path d="M6 6l12 12M18 6L6 18"/>'), folder: I('<path d="M3 6h6l2 3h10v10H3z"/>'), flag: I('<path d="M6 21V4M6 4h12l-3 4 3 4H6"/>') };

  // ---------------- link: 1.<name>.<time in ms, base 36>.<5 characters per piece>
  const enc = (t) => '1.' + encodeURIComponent(t.name || 'Track').replace(/\./g, '%2E') + '.' + (t.best ? Math.round(t.best * 1000).toString(36) : '0') + '.' + t.p.map(p => ZK.indexOf(p.z) + '' + KK.indexOf(p.k).toString(36) + Math.round(p.q * 9) + p.s.toString(36).padStart(2, '0')).join('');
  function dec(str) {
    try {
      const a = String(str).split('.'); if (a[0] !== '1' || a.length !== 4) return null; const p = [], b = a[3]; if (!b || b.length % 5 || b.length > MAX * 5) return null;
      for (let i = 0; i < b.length; i += 5) { const z = ZK[+b[i]], k = KK[parseInt(b[i + 1], 36)], q = +b[i + 2] / 9, s = parseInt(b.slice(i + 3, i + 5), 36); if (!z || !k || !(q >= 0) || !(s >= 0)) return null; p.push({ z, k, q, s }); }
      const ms = parseInt(a[2], 36) || 0; return { name: decodeURIComponent(a[1]).slice(0, 24), beat: ms > 1000 && ms < 36e5 ? ms / 1000 : 0, p };
    } catch (e) { return null; }
  }
  const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return (m ? m + ':' + String(Math.floor(s)).padStart(2, '0') : Math.floor(s)) + '.' + String(Math.floor(t * 100) % 100).padStart(2, '0'); };

  const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(t => t && Array.isArray(t.p)) : []; } catch (e) { return []; } };
  const store = a => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };
  const demo = () => ({ id: Date.now().toString(36), name: 'My track', best: 0, p: [['neon', 'boostGap', .5], ['neon', 'loop', .5], ['canyon', 'bridge', .6], ['magma', 'geyser', .4], ['sky', 'bouncePad', .5]].map(([z, k, q]) => ({ z, k, q, s: seed() })) });

  const WS = R.Workshop = {
    enc, dec, fmt, NAME, sel: 0, zone: 'neon',
    phys(G) { const st = G.bikeDef().stats; return { vmax: 640 + 200 * (st.speed - .92), accel: 600 * (.75 + .3 * st.speed), g: 900 * st.weight, spin: 12.5 * st.flip }; },
    world(p) { const G = R.Game, w = new R.World({ seed: 7, baseY: 0, difficulty: 1, phys: this.physOf || this.phys(G), track: p.map(q => ({ ...q })) }); w.generateTo(1e6); return w; },

    open(t) { this.all = load(); this.t = t || this.t || this.all[0] || demo(); if (!this.all.find(q => q.id === this.t.id)) this.all.unshift(this.t); this.sel = Math.min(this.sel, this.t.p.length - 1); R.UI.show('workshop'); },
    persist() { store(this.all); },
    leave() { R.Game.editor = null; },

    render() {
      const G = R.Game, sc = $('[data-screen="workshop"]'); G.running = false; G.replay = null; R.Audio.stopEngine();
      sc.innerHTML = `<div class="ws">
        <div class="ws-top"><button class="ws-r" id="ws-x" aria-label="Back to menu">${IC.x}</button><input id="ws-name" maxlength="24" spellcheck="false" aria-label="Track name" value="${esc(this.t.name)}"><button class="ws-r" id="ws-open" aria-label="My tracks">${IC.folder}</button><button class="ws-share" id="ws-share">${IC.link}<span>Copy link</span></button></div>
        <div class="ws-low">
          <div class="ws-tool" id="ws-tool"></div>
          <div class="ws-line"><canvas id="ws-c"></canvas><button class="ws-go" id="ws-go" aria-label="Drive this track">${IC.flag}<span>Drive</span></button></div>
          <div class="ws-zones" id="ws-zones">${ZK.map(z => `<button data-z="${z}" style="--c:${LINE[z]}">${R.ZONES[z].name}</button>`).join('')}</div>
          <div class="ws-parts" id="ws-parts"></div>
        </div></div>`;
      $('#ws-x').onclick = () => { R.Audio.click(); this.persist(); this.leave(); R.UI.show('menu'); };
      $('#ws-name').oninput = e => { this.t.name = e.target.value; this.persist(); };
      $('#ws-name').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); };
      $('#ws-share').onclick = () => this.share($('#ws-share span'));
      $('#ws-open').onclick = () => this.pickTrack();
      $('#ws-go').onclick = () => this.drive(this.t);
      $('#ws-zones').onclick = e => { const z = e.target.dataset.z; if (z) { this.zone = z; this.shelf(); } };
      const c = $('#ws-c'); let drag = null;
      const at = e => { const r = c.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
      c.onpointerdown = e => { const x = this.x0 + at(e) * (this.x1 - this.x0), P = this.W.plan; let i = P.findIndex(p => x < p.x1); if (i < 0) i = P.length - 1; this.select(i); drag = { i, x: e.clientX }; try { c.setPointerCapture(e.pointerId); } catch (_) {} };
      c.onpointermove = e => { if (!drag || Math.abs(e.clientX - drag.x) < 14) return; const x = this.x0 + at(e) * (this.x1 - this.x0), P = this.W.plan; let j = P.findIndex(p => x < p.x1); if (j < 0) j = P.length - 1; if (j !== this.sel && Math.abs(x - (P[j].x0 + P[j].x1) / 2) < (P[j].x1 - P[j].x0) * .4) { this.move(j); drag.x = e.clientX; } };
      c.onpointerup = c.onpointercancel = () => drag = null;
      if (this.ro) this.ro.disconnect(); this.ro = new ResizeObserver(() => this.drawLine()); this.ro.observe(c);
      this.camX = null; this.build(); this.shelf(); G.editor = this;
    },
    build() { this.W = this.world(this.t.p); this.x0 = -200; this.x1 = this.W.finish.x + 500; R.Game.world = this.W; if (this.sel < 0) this.sel = 0; this.tool(); this.drawLine(); },
    changed() { this.t.best = 0; this.build(); this.persist(); },     // another track now, so the old time no longer counts
    select(i) { this.sel = i; if (this.t.p[i] && this.t.p[i].z !== this.zone) { this.zone = this.t.p[i].z; this.shelf(); } this.tool(); this.drawLine(); },
    move(j) { const p = this.t.p, i = this.sel; if (j < 0 || j >= p.length || j === i) return; const [q] = p.splice(i, 1); p.splice(j, 0, q); this.sel = j; this.changed(); },
    add(k) { const p = this.t.p; if (p.length >= MAX) return; R.Audio.click(); p.splice(this.sel + 1, 0, { z: this.zone, k, q: .5, s: seed() }); this.sel = Math.min(p.length - 1, this.sel + 1); this.changed(); },

    // tools stand on the stretch they change
    tool() {
      const e = $('#ws-tool'), p = this.t.p[this.sel]; if (!e) return; if (!p) { e.innerHTML = '<p>Pick a part below to start your track.</p>'; return; }
      const id = p.s + p.k; if (e.dataset.id !== id + this.sel) { e.dataset.id = id + this.sel;
        e.innerHTML = `<b style="--c:${LINE[p.z]}">${NAME[p.k]}</b><button class="ws-r" data-a="l" aria-label="Move earlier">${IC.left}</button><button class="ws-r" data-a="r" aria-label="Move later">${IC.right}</button><label><span>Size</span><input type="range" min="0" max="9" step="1" value="${Math.round(p.q * 9)}" aria-label="Size"></label><button class="ws-r" data-a="d" aria-label="Another version">${IC.dice}</button><button class="ws-r" data-a="x" aria-label="Remove">${IC.bin}</button>`;
        $('input', e).oninput = v => { p.q = +v.target.value / 9; this.changed(); };
        e.onclick = v => { const b = v.target.closest('[data-a]'); if (!b) return; R.Audio.click(); const a = b.dataset.a; if (a === 'l') this.move(this.sel - 1); else if (a === 'r') this.move(this.sel + 1); else if (a === 'd') { p.s = seed(); this.changed(); } else { this.t.p.splice(this.sel, 1); this.sel = Math.max(0, this.sel - 1); this.changed(); } }; }
    },
    profile(x, W, a, b, w, h, mid, k, sel) {                           // the real ground between a and b, as a line
      for (const r of W.runs) { const P = r.pts; if (P[P.length - 1].x < a || P[0].x > b) continue; x.beginPath(); let on = false; for (const p of P) { if (p.x < a - 40 || p.x > b + 40) continue; const X = (p.x - a) / (b - a) * w, Y = mid + p.y * k; on ? x.lineTo(X, Y) : x.moveTo(X, Y); on = true; } if (!on) continue; x.strokeStyle = LINE[r.zone]; x.stroke(); }
      for (const l of W.loops) if (l.cx > a && l.cx < b) { x.beginPath(); const rr = l.R * Math.min(k, w / (b - a) * 1.3); x.arc((l.cx - a) / (b - a) * w, mid + (l.cy + l.R) * k - rr, rr, 0, 7); x.stroke(); }
      for (const o of W.dyn) { if (o.x1 < a || o.x0 > b) continue; x.beginPath(); const X = v => (v - a) / (b - a) * w; if (o.kind === 'bridge') o.nodes.forEach((n, i) => i ? x.lineTo(X(n.x), mid + n.y * k) : x.moveTo(X(n.x), mid + n.y * k)); else if (o.kind === 'seesaw') { const s = o.segs[0]; x.moveTo(X(s.ax), mid + s.ay * k); x.lineTo(X(s.bx), mid + s.by * k); } else if (o.kind === 'crumble') { x.moveTo(X(o.xa), mid + o.y * k); x.lineTo(X(o.xb), mid + o.y * k); } else { x.rect(X(o.x), mid + (o.yb - 90) * k, o.w * w / (b - a), 90 * k); } x.stroke(); }
      for (const p of W.props) if (p.x > a && p.x < b) { x.beginPath(); x.rect((p.x - 12 - a) / (b - a) * w, mid + (p.y - 12) * k, 24 * w / (b - a), 24 * k); x.stroke(); }
      for (const c of W.ceils) if (c.pts[0].x < b && c.pts[c.pts.length - 1].x > a) { x.beginPath(); c.pts.forEach((p, i) => { const X = (p.x - a) / (b - a) * w; i ? x.lineTo(X, mid + p.y * k) : x.moveTo(X, mid + p.y * k); }); x.stroke(); }
      for (const j of W.jets) if (j.x > a && j.x < b) { const X = (j.x - a) / (b - a) * w; x.beginPath(); for (const s of [-1, 0, 1]) { x.moveTo(X + s * 5, mid + (j.landY + 60) * k); x.lineTo(X + s * 9, mid + (j.landY - 190) * k); } x.stroke(); }
    },
    drawLine() {
      const c = $('#ws-c'); if (!c || !c.clientWidth || !this.W) return; const d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, W = this.W; if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
      let lo = 1e9, hi = -1e9; for (const r of W.runs) for (const p of r.pts) { if (p.x > this.x1) continue; lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); } for (const l of W.loops) lo = Math.min(lo, l.cy - l.R * .3); for (const j of W.jets) lo = Math.min(lo, j.landY - 190); const k = Math.min(w / (this.x1 - this.x0) * 1.7, (h - 26) / (hi - lo + 60)), mid = h / 2 - (lo + hi) / 2 * k, X = v => (v - this.x0) / (this.x1 - this.x0) * w;
      const s = W.plan[this.sel]; if (s) { const a = X(s.x0), b = X(s.x1); x.fillStyle = 'rgba(255,255,255,.13)'; x.beginPath(); x.roundRect(a, 2, b - a, h - 4, 8); x.fill(); }
      x.fillStyle = 'rgba(255,255,255,.22)'; for (const p of W.plan) if (p !== W.plan[0]) x.fillRect(X(p.x0), h - 9, 1, 7);
      x.lineWidth = 2.6; x.lineJoin = x.lineCap = 'round'; this.profile(x, W, this.x0, this.x1, w, h, mid, k);
      const f = X(W.finish.x), y = mid + W.finish.y * k; x.fillStyle = '#fff'; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) x.fillRect(f + i * 4, y - 26 + j * 4, 4, 4); x.fillRect(f - 1, y - 27, 2, 27);
    },
    shelf() {
      document.querySelectorAll('#ws-zones button').forEach(b => b.classList.toggle('on', b.dataset.z === this.zone));
      const e = $('#ws-parts'); e.innerHTML = ''; for (const [k] of R.ZONES[this.zone].pool) {
        const b = document.createElement('button'); b.innerHTML = `<canvas></canvas><span>${NAME[k]}</span>`; b.title = 'Add ' + NAME[k]; b.onclick = () => this.add(k); e.appendChild(b);
        const c = $('canvas', b), d = 2, w = 104, h = 40; c.width = w * d; c.height = h * d; const x = c.getContext('2d'); x.scale(d, d); const W = this.world([{ z: this.zone, k, q: .5, s: 11 }]), p = W.plan[0], a = p.xs - 30, z = p.x1 + 30; let lo = 1e9, hi = -1e9; for (const r of W.runs) for (const q of r.pts) if (q.x > a && q.x < z) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); } if (W.loops.length) lo = Math.min(lo, W.loops[0].cy - W.loops[0].R); if (W.jets.length || W.dyn.some(o => o.kind === 'crusher')) lo -= 170; for (const q of W.ceils) for (const u of q.pts) lo = Math.min(lo, u.y);
        const s = Math.min(w / (z - a), (h - 8) / (hi - lo + 20)); x.lineWidth = 2; x.lineJoin = x.lineCap = 'round'; const ww = s * (z - a); x.translate((w - ww) / 2, 0); this.profile(x, W, a, z, ww, h, h / 2 - (lo + hi) / 2 * s, s); }
    },
    draw(G) {                                                          // the camera flies to the stretch you work on
      const s = this.W.plan[this.sel], port = G.H > G.W, a = s ? s.xs : 0, b = s ? s.x1 : 400, tx = (a + b) / 2, L = clamp(b - a, 420, 1500), z = Math.max(G.H / 1250, Math.min(G.W / (L * 1.5), G.H / 620)), gy = this.W.groundY(tx); let y = 0, n = 0; for (let i = 0; i <= 6; i++) { const q = this.W.groundY(a + (b - a) * i / 6); if (q != null) { y += q; n++; } } y = n ? y / n : gy || 0;
      if (this.camX == null) { this.camX = tx; this.camY = y; this.camZ = z; } const now = performance.now(), k = 1 - Math.exp(-Math.min(.1, (now - (this.last || now)) / 1000) * 5); this.last = now; this.camX += (tx - this.camX) * k; this.camY += (y - this.camY) * k; this.camZ += (z - this.camZ) * k;
      const px = (s ? s.xs : 60) - 90, p0 = this.W.groundY(px), pa = this.W.groundY(px - 14), pb = this.W.groundY(px + 14), pose = { x: px, y: (p0 || 0) - 20, a: Math.atan2((pb || 0) - (pa || 0), 28) }, c = this.car || (this.car = G.makeCar(G.bikeDef(), this.phys(G), 0)); c.vx = c.vy = 0; c.x = pose.x; c.y = pose.y;
      if (!this.hold || now - this.hold > 0) for (const o of this.W.dyn) if (o.kind === 'crusher') o.step(1 / 60);
      G.v3.draw({ W: this.W, c, pose, cam: { x: this.camX, y: this.camY + G.H * (port ? .1 : .13) / this.camZ, z: this.camZ }, t: now / 1000 % 1000, view: { yaw: -.3 + Math.sin(now / 4000) * .05, pitch: .3, zoom: 1, noBlur: true, clear: true }, trail: [] });
      const x = G.ctx; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, G.canvas.width, G.canvas.height);
    },

    drive(t) { if (!t.p.length) return; R.Audio.click(); this.persist(); this.leave(); R.UI.startGame('track', { track: t.p, t, seed: 7 }); },
    url(t) { return location.origin + location.pathname + '#t=' + enc(t); },
    share(label) { const u = this.url(this.t), old = 'Copy link', say = s => { label.textContent = s; setTimeout(() => { label.textContent = old; }, 1800); }; if (!this.t.p.length) return say('Empty track'); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => say('Link copied'), () => { R.UI.modal(`<h2>Share</h2><p class="ws-url">${esc(u)}</p><div class="modal-btns"><button class="mbtn" id="m-c">Close</button></div>`); $('#m-c').onclick = () => R.UI.closeModal(); }); },
    pickTrack() {
      const list = this.all; R.UI.modal(`<h2>My tracks</h2><div class="ws-list">${list.map((t, i) => `<div><button data-i="${i}"><b>${esc(t.name || 'Track')}</b><small>${t.p.length} pieces${t.best ? ' · ' + fmt(t.best) + ' s' : ''}</small></button><button class="ws-r" data-d="${i}" aria-label="Delete ${esc(t.name || 'track')}">${IC.bin}</button></div>`).join('')}</div><div class="modal-btns"><button class="mbtn" id="m-c">Close</button><button class="mbtn primary" id="m-n">New track</button></div>`);
      $('#m-c').onclick = () => R.UI.closeModal(); $('#m-n').onclick = () => { const t = demo(); t.name = 'Track ' + (list.length + 1); t.p = []; list.unshift(t); this.t = t; this.sel = 0; this.persist(); R.UI.closeModal(); this.render(); };
      $('.ws-list').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.d != null) { const i = +b.dataset.d; if (b.dataset.sure) { list.splice(i, 1); if (!list.length) list.push(demo()); if (!list.includes(this.t)) this.t = list[0]; this.sel = 0; this.persist(); R.UI.closeModal(); this.render(); } else { b.dataset.sure = 1; b.classList.add('sure'); b.innerHTML = 'Delete?'; } } else { this.t = list[+b.dataset.i]; this.sel = 0; R.UI.closeModal(); this.render(); } };
    },
    // opened through a friend's link
    fromLink() { const m = /^#t=(.+)$/.exec(location.hash); if (!m) return false; const t = dec(m[1]); history.replaceState(null, '', location.pathname + location.search); if (!t) { R.UI.modal('<h2>Broken link</h2><p class="ws-url">This track link is incomplete. Ask for it again and copy the whole line.</p><div class="modal-btns"><button class="mbtn" id="m-c">OK</button></div>'); $('#m-c').onclick = () => R.UI.closeModal(); return true; }
      const id = 'l' + t.p.map(p => p.s).join('') + t.p.length, all = load(); let mine = all.find(q => q.id === id); if (!mine) { mine = { id, name: t.name, best: 0, beat: t.beat, p: t.p }; all.unshift(mine); store(all); } else if (t.beat && (!mine.beat || t.beat < mine.beat)) { mine.beat = t.beat; store(all); } this.t = mine; this.all = all;
      R.UI.modal(`<h2>${esc(mine.name || 'Track')}</h2><p class="ws-url">${mine.p.length} pieces, ${[...new Set(mine.p.map(p => R.ZONES[p.z].name))].join(', ')}.${mine.beat ? `<br>Time to beat: <b>${fmt(mine.beat)} s</b>` : ''}</p><div class="modal-btns"><button class="mbtn" id="m-c">Later</button><button class="mbtn primary" id="m-g">Drive it</button></div>`); $('#m-c').onclick = () => R.UI.closeModal(); $('#m-g').onclick = () => { R.UI.closeModal(); this.drive(mine); }; return true; },
    // end of a run on a hand-built track
    result(run) { const t = R.UI.activeOpts.t, done = run.goalDone, was = t.best; let nb = false; if (done && (!was || run.time < was)) { t.best = run.time; nb = true; const a = this.all && this.all.includes(t) ? this.all : load(), i = a.findIndex(q => q.id === t.id); if (i >= 0) a[i] = t; else a.unshift(t); store(a); this.all = a; }
      const pct = Math.floor(clamp((R.Game.car.x) / (R.Game.world.finish ? R.Game.world.finish.x : t.p.length * 900), 0, 1) * 100), won = done && t.beat && run.time < t.beat; return { t, done, nb, won, html: `<h2 class="go-title">${done ? won ? 'You beat it' : 'Finished' : 'Crashed'}</h2><div class="go-score"><div class="go-main">${done ? fmt(run.time) : pct + '%'}</div><div class="go-label">${done ? 'seconds' : 'of ' + esc(t.name || 'the track')}</div></div>${t.beat ? `<div class="lvl-res ${won ? 'win' : ''}">Time to beat ${fmt(t.beat)} s</div>` : ''}${nb && was ? '<div class="new-record">New best time</div>' : t.best && !nb ? `<div class="lvl-res">Your best ${fmt(t.best)} s</div>` : ''}` }; }
  };
})(window.RIDER);
