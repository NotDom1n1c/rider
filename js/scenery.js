/* ============================================================
   DRIVER — scenery: zone skies, parallax layers, weather, roadside
   decoration and zone gates. Layers are pre-rendered once per zone.
   ============================================================ */
window.RIDER = window.RIDER || {};

(function (R) {
  'use strict';

  function rng(seed) {
    let a = seed | 0;
    return function () {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hexA(col, a) {
    // '#rrggbb' -> rgba string
    if (col[0] !== '#') return col;
    const n = parseInt(col.slice(1), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }
  function mix(c1, c2, t) {
    const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
    const r = Math.round((a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t);
    const g = Math.round((a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t);
    const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  }

  const TW = 1400, TH = 460;   // layer tile size (css px, drawn at 1x)

  // ---------------- layer painters ----------------
  const PAINT = {
    neon: {
      far(c, p, r) {
        let x = 0;
        while (x < TW) {
          const w = 30 + r() * 70, h = 70 + r() * 230;
          c.fillStyle = p.far; c.fillRect(x, TH - h, w, h);
          c.fillStyle = hexA(p.line, 0.35);
          for (let wy = TH - h + 10; wy < TH - 8; wy += 11) for (let wx = x + 5; wx < x + w - 6; wx += 9) if (r() < 0.32) c.fillRect(wx, wy, 4, 5);
          if (r() < 0.35) { c.fillStyle = p.far; c.fillRect(x + w / 2 - 1, TH - h - 26, 2, 26); c.fillStyle = '#ff4a5a'; c.fillRect(x + w / 2 - 2, TH - h - 28, 4, 4); }
          x += w + r() * 10;
        }
      },
      near(c, p, r) {
        c.fillStyle = mix(p.near, '#000000', 0.25);
        c.beginPath(); c.moveTo(0, TH);
        for (let x = 0; x <= TW; x += 20) c.lineTo(x, TH - 70 - Math.sin(x * 0.006) * 30 - Math.sin(x * 0.017) * 12);
        c.lineTo(TW, TH); c.fill();
        for (let x = 60; x < TW; x += 230) {
          const y = TH - 70 - Math.sin(x * 0.006) * 30 - Math.sin(x * 0.017) * 12;
          c.fillStyle = mix(p.near, '#000000', 0.35); c.fillRect(x, y - 150, 5, 150); c.fillRect(x - 18, y - 150, 30, 4);
          const g = c.createRadialGradient(x - 12, y - 146, 0, x - 12, y - 146, 60);
          g.addColorStop(0, hexA(p.glow, 0.5)); g.addColorStop(1, hexA(p.glow, 0));
          c.fillStyle = g; c.fillRect(x - 72, y - 206, 120, 120);
        }
      }
    },
    scrap: {
      far(c, p, r) {
        c.fillStyle = p.far;
        for (let i = 0; i < 9; i++) {
          const cx = r() * TW, w = 160 + r() * 260, h = 90 + r() * 140;
          c.beginPath(); c.moveTo(cx - w / 2, TH);
          for (let k = 0; k <= 16; k++) { const t = k / 16; c.lineTo(cx - w / 2 + w * t, TH - Math.sin(t * Math.PI) * h + (r() - 0.5) * 18); }
          c.fill();
        }
        // crane
        const x = 300 + r() * 700;
        c.strokeStyle = p.far; c.lineWidth = 6;
        c.beginPath(); c.moveTo(x, TH); c.lineTo(x, TH - 330); c.lineTo(x + 280, TH - 300); c.stroke();
        c.lineWidth = 2; c.beginPath(); c.moveTo(x + 240, TH - 303); c.lineTo(x + 240, TH - 190); c.stroke();
        c.fillStyle = p.far; c.beginPath(); c.arc(x + 240, TH - 180, 18, 0, Math.PI * 2); c.fill();
        c.lineWidth = 1.5;
        for (let y = TH - 330; y < TH; y += 22) { c.beginPath(); c.moveTo(x - 8, y); c.lineTo(x + 8, y + 22); c.stroke(); }
      },
      near(c, p, r) {
        const col = p.near;
        c.fillStyle = col; c.fillRect(0, TH - 40, TW, 40);
        c.strokeStyle = hexA('#000000', 0.45); c.lineWidth = 1;
        for (let x = 0; x < TW; x += 14) { c.beginPath(); c.moveTo(x, TH - 150); c.lineTo(x + 50, TH - 40); c.moveTo(x + 50, TH - 150); c.lineTo(x, TH - 40); c.stroke(); }
        c.fillStyle = col;
        for (let x = 0; x < TW; x += 120) c.fillRect(x, TH - 160, 6, 160);
        c.fillRect(0, TH - 160, TW, 4);
        for (let i = 0; i < 7; i++) {
          const x = r() * TW, n = 3 + (r() * 4 | 0);
          for (let k = 0; k < n; k++) { c.beginPath(); c.ellipse(x, TH - 46 - k * 15, 26, 8, 0, 0, Math.PI * 2); c.fill(); }
        }
      }
    },
    canyon: {
      far(c, p, r) {
        for (let i = 0; i < 6; i++) {
          const cx = r() * TW, w = 200 + r() * 260, h = 120 + r() * 170;
          const top = TH - h;
          c.fillStyle = p.far;
          c.beginPath(); c.moveTo(cx - w / 2 - 40, TH); c.lineTo(cx - w / 2, top + 10); c.lineTo(cx - w / 2 + 14, top);
          c.lineTo(cx + w / 2 - 10, top); c.lineTo(cx + w / 2, top + 14); c.lineTo(cx + w / 2 + 50, TH); c.fill();
          c.fillStyle = hexA('#ffffff', 0.08);
          for (let y = top + 18; y < TH; y += 22 + r() * 16) c.fillRect(cx - w / 2 - (y - top) * 0.2, y, w + (y - top) * 0.45, 5);
        }
      },
      near(c, p, r) {
        c.fillStyle = p.near;
        for (let i = 0; i < 5; i++) {
          const x = r() * TW, h = 120 + r() * 160, w = 26 + r() * 30;
          c.beginPath(); c.moveTo(x - w, TH); c.quadraticCurveTo(x - w * 0.3, TH - h * 0.5, x - w * 0.45, TH - h);
          c.lineTo(x + w * 0.45, TH - h); c.quadraticCurveTo(x + w * 0.3, TH - h * 0.5, x + w, TH); c.fill();
          c.beginPath(); c.ellipse(x, TH - h, w * 0.8, 10, 0, 0, Math.PI * 2); c.fill();
        }
        // natural arch
        const ax = 200 + r() * 900;
        c.beginPath(); c.moveTo(ax - 160, TH); c.lineTo(ax - 140, TH - 190); c.quadraticCurveTo(ax, TH - 260, ax + 150, TH - 180);
        c.lineTo(ax + 170, TH); c.lineTo(ax + 110, TH); c.quadraticCurveTo(ax + 100, TH - 150, ax, TH - 165);
        c.quadraticCurveTo(ax - 95, TH - 150, ax - 100, TH); c.fill();
        c.fillRect(0, TH - 26, TW, 26);
      }
    },
    glacier: {
      far(c, p, r) {
        let x = -100;
        while (x < TW + 100) {
          const w = 160 + r() * 220, h = 160 + r() * 200;
          c.fillStyle = p.far;
          c.beginPath(); c.moveTo(x, TH); c.lineTo(x + w * 0.45, TH - h); c.lineTo(x + w * 0.55, TH - h + 12); c.lineTo(x + w, TH); c.fill();
          c.fillStyle = hexA('#e8f8ff', 0.85);
          c.beginPath(); c.moveTo(x + w * 0.45, TH - h); c.lineTo(x + w * 0.55, TH - h + 12); c.lineTo(x + w * 0.66, TH - h * 0.62);
          c.lineTo(x + w * 0.56, TH - h * 0.68); c.lineTo(x + w * 0.5, TH - h * 0.6); c.lineTo(x + w * 0.4, TH - h * 0.7); c.lineTo(x + w * 0.31, TH - h * 0.62); c.fill();
          x += w * 0.6;
        }
      },
      near(c, p, r) {
        c.fillStyle = p.near; c.fillRect(0, TH - 30, TW, 30);
        for (let i = 0; i < 26; i++) {
          const x = r() * TW, h = 70 + r() * 110, w = h * 0.38;
          c.fillStyle = p.near;
          for (let k = 0; k < 4; k++) {
            const y = TH - 30 - h + k * h * 0.22;
            c.beginPath(); c.moveTo(x, y); c.lineTo(x - w * (0.4 + k * 0.2), y + h * 0.32); c.lineTo(x + w * (0.4 + k * 0.2), y + h * 0.32); c.fill();
          }
          c.fillStyle = hexA('#ffffff', 0.55);
          c.beginPath(); c.moveTo(x, TH - 30 - h); c.lineTo(x - w * 0.22, TH - 30 - h + h * 0.18); c.lineTo(x + w * 0.22, TH - 30 - h + h * 0.18); c.fill();
        }
      }
    },
    magma: {
      far(c, p, r) {
        const vx = 300 + r() * 800;
        c.fillStyle = p.far;
        c.beginPath(); c.moveTo(vx - 520, TH); c.lineTo(vx - 70, TH - 320); c.lineTo(vx + 70, TH - 320); c.lineTo(vx + 560, TH); c.fill();
        const g = c.createRadialGradient(vx, TH - 320, 5, vx, TH - 320, 120);
        g.addColorStop(0, hexA(p.line, 0.9)); g.addColorStop(1, hexA(p.line, 0));
        c.fillStyle = g; c.fillRect(vx - 120, TH - 440, 240, 240);
        c.strokeStyle = hexA(p.line, 0.55); c.lineWidth = 3;
        for (let k = 0; k < 4; k++) {
          c.beginPath(); let x = vx - 50 + k * 34, y = TH - 318; c.moveTo(x, y);
          while (y < TH) { y += 22; x += (r() - 0.5) * 26 + (k - 1.5) * 9; c.lineTo(x, y); }
          c.stroke();
        }
      },
      near(c, p, r) {
        c.fillStyle = p.near; c.fillRect(0, TH - 50, TW, 50);
        let x = 0;
        while (x < TW) {
          const w = 50 + r() * 90, h = 60 + r() * 140;
          c.fillStyle = p.near; c.fillRect(x, TH - h, w, h);
          if (r() < 0.6) { c.fillRect(x + w * 0.6, TH - h - 90, 14, 90); }
          c.fillStyle = hexA(p.line, 0.5);
          for (let k = 0; k < 4; k++) if (r() < 0.6) c.fillRect(x + 6 + r() * (w - 16), TH - h + 12 + r() * (h - 30), 8, 6);
          x += w + 20 + r() * 60;
        }
        c.strokeStyle = p.near; c.lineWidth = 9;
        c.beginPath(); c.moveTo(0, TH - 90); c.lineTo(TW, TH - 96); c.stroke();
      }
    },
    sky: {
      far(c, p, r) {
        for (let i = 0; i < 7; i++) {
          const x = r() * TW, y = 80 + r() * 230, w = 50 + r() * 110;
          c.fillStyle = hexA('#8a6a8f', 0.55);
          c.beginPath(); c.moveTo(x - w, y); c.lineTo(x + w, y); c.lineTo(x + w * 0.2, y + w * 0.9); c.lineTo(x - w * 0.3, y + w * 0.6); c.fill();
          c.fillStyle = hexA('#9ac27a', 0.7); c.fillRect(x - w, y - 6, w * 2, 8);
          c.fillStyle = hexA('#ffffff', 0.45); c.fillRect(x + w * 0.5, y, 3, 120 + r() * 120);
        }
      },
      near(c, p, r) {
        for (let i = 0; i < 16; i++) {
          const x = r() * TW, y = TH - 30 - r() * 110, s = 40 + r() * 60;
          c.fillStyle = hexA('#ffffff', 0.78);
          for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + (k - 2) * s * 0.5, y - Math.sin(k / 4 * Math.PI) * s * 0.35, s * (0.45 + 0.2 * Math.sin(k)), 0, Math.PI * 2); c.fill(); }
        }
        c.fillStyle = hexA('#ffffff', 0.85); c.fillRect(0, TH - 40, TW, 40);
      }
    }
  };

  const cache = {};
  function layer(zone, which, pal) {
    const key = zone + which + pal.far + pal.near;
    if (cache[key]) return cache[key];
    const cv = document.createElement('canvas');
    cv.width = TW; cv.height = TH;
    const c = cv.getContext('2d');
    // paint three times (shifted by one tile) so shapes crossing the edge wrap seamlessly
    for (const ox of [-TW, TW, 0]) {
      c.save(); c.translate(ox, 0);
      PAINT[zone][which](c, pal, rng(zone.length * 977 + (which === 'far' ? 13 : 71)));
      c.restore();
    }
    cache[key] = cv;
    return cv;
  }

  // ---------------- sky ----------------
  const stars = [];
  for (let i = 0; i < 90; i++) stars.push({ x: Math.random(), y: Math.random() * 0.6, s: Math.random() * 1.4 + 0.3, p: Math.random() * 6 });

  function drawSky(ctx, W, H, zone, pal, t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, pal.sky[0]); g.addColorStop(1, pal.sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (zone === 'neon' || zone === 'glacier' || zone === 'magma') {
      ctx.fillStyle = '#ffffff';
      for (const s of stars) { ctx.globalAlpha = (zone === 'magma' ? 0.25 : 0.6) * (0.6 + 0.4 * Math.sin(t * 2 + s.p)); ctx.fillRect(s.x * W, s.y * H, s.s, s.s); }
      ctx.globalAlpha = 1;
    }
    if (zone === 'glacier') {                       // aurora
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 24) {
          const y = H * (0.16 + k * 0.07) + Math.sin(x * 0.004 + t * 0.4 + k) * 40 + Math.sin(x * 0.011 - t * 0.7) * 14;
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.lineWidth = 46 - k * 10; ctx.strokeStyle = k === 1 ? 'rgba(170,120,255,0.10)' : 'rgba(110,255,200,0.13)';
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(240,250,255,0.9)'; ctx.beginPath(); ctx.arc(W * 0.8, H * 0.14, 20, 0, Math.PI * 2); ctx.fill();
    } else if (zone === 'canyon' || zone === 'sky' || zone === 'scrap') {
      const sx = W * (zone === 'scrap' ? 0.7 : 0.78), sy = H * (zone === 'scrap' ? 0.45 : 0.17), sr = zone === 'scrap' ? 60 : 34;
      const sg = ctx.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 4);
      sg.addColorStop(0, 'rgba(255,250,230,0.55)'); sg.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = sg; ctx.fillRect(sx - sr * 4, sy - sr * 4, sr * 8, sr * 8);
      ctx.fillStyle = zone === 'scrap' ? 'rgba(255,214,150,0.85)' : 'rgba(255,253,240,0.95)';
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
      if (zone === 'scrap') {                      // smog bands across the sun
        ctx.fillStyle = hexA(pal.sky[1], 0.35);
        for (let k = 0; k < 3; k++) ctx.fillRect(0, sy - 30 + k * 22, W, 7);
      }
    } else if (zone === 'magma') {
      const sg = ctx.createLinearGradient(0, H * 0.4, 0, H);
      sg.addColorStop(0, 'rgba(255,90,20,0)'); sg.addColorStop(1, 'rgba(255,90,20,0.25)');
      ctx.fillStyle = sg; ctx.fillRect(0, H * 0.4, W, H * 0.6);
    } else if (zone === 'neon') {
      const sg = ctx.createLinearGradient(0, H * 0.35, 0, H * 0.75);
      sg.addColorStop(0, hexA(pal.glow, 0)); sg.addColorStop(1, hexA(pal.glow, 0.18));
      ctx.fillStyle = sg; ctx.fillRect(0, H * 0.35, W, H * 0.4);
    }
  }

  // parallax layers; horizon = screen y of the world's base ground line
  function drawLayers(ctx, W, H, zone, pal, camX, horizon, z) {
    const scale = Math.max(0.75, Math.min(1.6, H / 760));
    const specs = [['far', 0.1, 0.55], ['near', 0.24, 0.3]];
    for (const [which, pf, lift] of specs) {
      const img = layer(zone, which, pal);
      const w = TW * scale, h = TH * scale;
      const bottom = horizon + (which === 'far' ? -10 : 40) * scale;
      const top = bottom - h;
      let ox = -((camX * z * pf) % w);
      if (ox > 0) ox -= w;
      for (let x = ox; x < W; x += w) ctx.drawImage(img, x, top, w, h);
      // fill below the layer so a high camera never shows a gap
      ctx.fillStyle = which === 'far' ? pal.far : (zone === 'sky' ? 'rgba(255,255,255,0.85)' : pal.near);
      if (bottom < H) ctx.fillRect(0, bottom - 1, W, H - bottom + 1);
    }
  }

  // ---------------- weather (screen space) ----------------
  const parts = [];
  for (let i = 0; i < 80; i++) parts.push({ x: Math.random(), y: Math.random(), s: Math.random(), p: Math.random() * 10 });
  function drawWeather(ctx, W, H, zone, pal, t, dx) {
    ctx.save();
    for (const q of parts) {
      let x, y;
      if (zone === 'snow' || zone === 'glacier') {
        x = (q.x * W - dx * (0.4 + q.s) + Math.sin(t + q.p) * 20) % W; y = (q.y * H + t * (30 + q.s * 50)) % H;
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.globalAlpha = 0.4 + q.s * 0.5;
        ctx.beginPath(); ctx.arc(x < 0 ? x + W : x, y, 1 + q.s * 2.2, 0, Math.PI * 2); ctx.fill();
      } else if (zone === 'magma') {
        x = (q.x * W - dx * (0.3 + q.s) + Math.sin(t * 2 + q.p) * 12) % W; y = H - ((q.y * H + t * (40 + q.s * 70)) % H);
        ctx.fillStyle = q.s > 0.5 ? '#ffb347' : '#ff5a1a'; ctx.globalAlpha = 0.35 + q.s * 0.5;
        ctx.fillRect(x < 0 ? x + W : x, y, 2 + q.s * 2, 2 + q.s * 2);
      } else if (zone === 'canyon') {
        x = (q.x * W - dx * (1 + q.s) - t * (260 + q.s * 300)) % W; y = q.y * H;
        ctx.strokeStyle = hexA(pal.dust, 0.25 + q.s * 0.25); ctx.lineWidth = 1;
        const xx = x < 0 ? x + W : x;
        ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx + 20 + q.s * 40, y + 1); ctx.stroke();
      } else if (zone === 'sky') {
        x = (q.x * W - dx * (0.2 + q.s * 0.5) - t * 8) % W; y = q.y * H;
        ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.25 + q.s * 0.35;
        ctx.beginPath(); ctx.arc(x < 0 ? x + W : x, y, 1 + q.s * 1.6, 0, Math.PI * 2); ctx.fill();
      } else if (zone === 'scrap') {
        x = (q.x * W - dx * (0.5 + q.s) + Math.sin(t * 0.7 + q.p) * 30) % W; y = (q.y * H + Math.cos(t * 0.5 + q.p) * 20) % H;
        ctx.fillStyle = hexA(pal.dust, 0.4); ctx.globalAlpha = 0.3 + q.s * 0.3;
        ctx.fillRect(x < 0 ? x + W : x, y, 2, 2);
      } else {
        x = (q.x * W - dx * (0.6 + q.s)) % W; y = H - ((q.y * H + t * (20 + q.s * 40)) % H);
        ctx.fillStyle = pal.glow; ctx.globalAlpha = 0.2 + q.s * 0.45;
        ctx.fillRect(x < 0 ? x + W : x, y, 1.5 + q.s * 1.5, 1.5 + q.s * 1.5);
      }
    }
    ctx.restore();
  }

  // ---------------- roadside decoration (world space) ----------------
  function drawDecor(ctx, d, pal, t) {
    const s = d.s, v = d.v;
    ctx.save();
    ctx.translate(d.x, d.y + 2); ctx.scale(s, s);
    switch (d.zone) {
      case 'neon':
        if (v < 0.45) {                                   // light post
          ctx.fillStyle = '#20193d'; ctx.fillRect(-2, -78, 4, 78); ctx.fillRect(-2, -78, 16, 3);
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = hexA(pal.glow, 0.18); ctx.beginPath(); ctx.moveTo(10, -75); ctx.lineTo(-10, 0); ctx.lineTo(34, 0); ctx.fill();
          ctx.fillStyle = pal.line; ctx.fillRect(9, -76, 8, 3);
        } else if (v < 0.75) {                            // chevron board
          ctx.fillStyle = '#15102c'; ctx.fillRect(-1, -30, 2, 30); ctx.fillRect(24, -30, 2, 30);
          ctx.fillStyle = '#100a24'; ctx.fillRect(-6, -48, 38, 20);
          ctx.strokeStyle = pal.line; ctx.lineWidth = 3;
          for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(k * 10, -44); ctx.lineTo(k * 10 + 7, -38); ctx.lineTo(k * 10, -32); ctx.stroke(); }
        } else {                                          // cone
          ctx.fillStyle = '#ff7a2a'; ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(0, -20); ctx.lineTo(7, 0); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.fillRect(-4, -11, 8, 3);
        }
        break;
      case 'scrap':
        if (v < 0.4) {                                    // tyre stack
          for (let k = 0; k < 3; k++) { ctx.fillStyle = '#16120f'; ctx.beginPath(); ctx.ellipse(0, -6 - k * 11, 15, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#3a312a'; ctx.stroke(); }
        } else if (v < 0.75) {                            // wrecked car shell
          ctx.fillStyle = '#4a3328'; ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(-26, -14); ctx.lineTo(-12, -16); ctx.lineTo(-6, -26); ctx.lineTo(12, -26); ctx.lineTo(18, -15); ctx.lineTo(28, -12); ctx.lineTo(28, 0); ctx.fill();
          ctx.fillStyle = '#1e1410'; ctx.fillRect(-4, -23, 7, 7); ctx.fillRect(6, -23, 6, 7);
          ctx.fillStyle = '#6b4a36'; ctx.fillRect(-26, -9, 54, 2);
        } else {                                          // oil drum
          ctx.fillStyle = '#7a3b22'; ctx.fillRect(-8, -24, 16, 24); ctx.fillStyle = '#a65530'; ctx.fillRect(-8, -18, 16, 2); ctx.fillRect(-8, -8, 16, 2);
        }
        break;
      case 'canyon':
        if (v < 0.45) {                                   // saguaro
          ctx.fillStyle = '#3f6b3a';
          ctx.fillRect(-4, -58, 8, 58); ctx.beginPath(); ctx.arc(0, -58, 4, 0, Math.PI * 2); ctx.fill();
          ctx.fillRect(-16, -38, 4, 18); ctx.fillRect(-16, -24, 14, 4); ctx.beginPath(); ctx.arc(-14, -38, 2, 0, Math.PI * 2); ctx.fill();
          ctx.fillRect(12, -46, 4, 20); ctx.fillRect(2, -30, 14, 4); ctx.beginPath(); ctx.arc(14, -46, 2, 0, Math.PI * 2); ctx.fill();
        } else if (v < 0.8) {                             // boulder
          ctx.fillStyle = '#8a4426'; ctx.beginPath(); ctx.ellipse(0, -9, 18, 11, 0, Math.PI, 0); ctx.fill();
          ctx.fillStyle = 'rgba(255,230,190,0.18)'; ctx.beginPath(); ctx.ellipse(-4, -14, 8, 4, -0.3, 0, Math.PI * 2); ctx.fill();
        } else {                                          // tumbleweed, rolling
          ctx.rotate(t * 3); ctx.strokeStyle = '#b08850'; ctx.lineWidth = 1.2;
          ctx.beginPath(); for (let k = 0; k < 9; k++) { ctx.moveTo(0, -9); ctx.arc(0, -9, 9, k, k + 2); } ctx.stroke();
        }
        break;
      case 'glacier':
        if (v < 0.55) {                                   // snowy pine
          for (let k = 0; k < 3; k++) {
            ctx.fillStyle = '#1f4d4a'; ctx.beginPath(); ctx.moveTo(0, -62 + k * 16); ctx.lineTo(-16 - k * 4, -34 + k * 16); ctx.lineTo(16 + k * 4, -34 + k * 16); ctx.fill();
            ctx.fillStyle = '#f2fbff'; ctx.beginPath(); ctx.moveTo(0, -62 + k * 16); ctx.lineTo(-6 - k * 2, -54 + k * 16); ctx.lineTo(6 + k * 2, -54 + k * 16); ctx.fill();
          }
          ctx.fillStyle = '#3b2a20'; ctx.fillRect(-3, -14, 6, 14);
        } else if (v < 0.85) {                            // ice crystals
          ctx.fillStyle = 'rgba(190,240,255,0.85)';
          for (const [x, h, a] of [[-8, 26, -0.25], [2, 38, 0.05], [10, 20, 0.3]]) { ctx.save(); ctx.translate(x, 0); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(0, -h); ctx.lineTo(4, 0); ctx.fill(); ctx.restore(); }
        } else {                                          // snowman
          ctx.fillStyle = '#f4fbff';
          ctx.beginPath(); ctx.arc(0, -9, 9, 0, Math.PI * 2); ctx.arc(0, -24, 6.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ff8a3a'; ctx.beginPath(); ctx.moveTo(3, -24); ctx.lineTo(10, -23); ctx.lineTo(3, -22); ctx.fill();
          ctx.fillStyle = '#111'; ctx.fillRect(-6, -33, 12, 3); ctx.fillRect(-4, -40, 8, 7);
        }
        break;
      case 'magma':
        if (v < 0.5) {                                    // basalt columns
          ctx.fillStyle = '#2a1c1a';
          for (const [x, h] of [[-12, 24], [-4, 38], [4, 30], [12, 18]]) ctx.fillRect(x - 4, -h, 8, h);
          ctx.fillStyle = hexA(pal.line, 0.5 + 0.3 * Math.sin(t * 3 + d.x)); ctx.fillRect(-1, -36, 1.5, 30);
        } else {                                          // glowing crack pool
          ctx.globalCompositeOperation = 'lighter';
          const gl = ctx.createRadialGradient(0, -2, 0, 0, -2, 26);
          gl.addColorStop(0, hexA(pal.line, 0.55 + 0.2 * Math.sin(t * 4 + d.x))); gl.addColorStop(1, hexA(pal.line, 0));
          ctx.fillStyle = gl; ctx.fillRect(-26, -28, 52, 30);
        }
        break;
      case 'sky':
        if (v < 0.4) {                                    // round tree
          ctx.fillStyle = '#5a3a26'; ctx.fillRect(-2, -20, 4, 20);
          ctx.fillStyle = '#7fbf5a'; ctx.beginPath(); ctx.arc(0, -28, 13, 0, Math.PI * 2); ctx.arc(-9, -22, 8, 0, Math.PI * 2); ctx.arc(9, -22, 8, 0, Math.PI * 2); ctx.fill();
        } else if (v < 0.8) {                             // flowers
          for (let k = 0; k < 5; k++) {
            const x = (k - 2) * 6, h = 6 + (k * 7 % 5);
            ctx.strokeStyle = '#4f8a3a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + Math.sin(t * 2 + k) * 1.5, -h); ctx.stroke();
            ctx.fillStyle = k % 2 ? '#ffd2f0' : '#fff2a8'; ctx.beginPath(); ctx.arc(x + Math.sin(t * 2 + k) * 1.5, -h, 2, 0, Math.PI * 2); ctx.fill();
          }
        } else {                                          // little windmill
          ctx.fillStyle = '#f2e6d8'; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-3, -34); ctx.lineTo(3, -34); ctx.lineTo(6, 0); ctx.fill();
          ctx.translate(0, -34); ctx.rotate(t * 1.5); ctx.fillStyle = '#c89a6a';
          for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.fillRect(-1.5, 0, 3, 20); }
        }
        break;
    }
    ctx.restore();
  }

  function drawGate(ctx, g, pal, t) {
    ctx.save();
    ctx.translate(g.x, g.y);
    const w = 150, h = 150;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(-w / 2 - 8, -h, 12, h); ctx.fillRect(w / 2 - 4, -h, 12, h);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(-w / 2 - 8, -h, 12, 4); ctx.fillRect(w / 2 - 4, -h, 12, 4);
    // banner
    ctx.fillStyle = 'rgba(8,6,16,0.82)';
    ctx.fillRect(-w / 2 - 18, -h - 34, w + 36, 40);
    ctx.fillStyle = pal.accent; ctx.fillRect(-w / 2 - 18, -h + 2, (w + 36) * (0.5 + 0.5 * Math.sin(t * 3)) , 3);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '600 9px Outfit, sans-serif';
    ctx.fillText('ZONE ' + String(g.idx + 1).padStart(2, '0'), 0, -h - 23);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 14px Unbounded, sans-serif';
    ctx.fillText(g.name.toUpperCase(), 0, -h - 8);
    ctx.restore();
  }

  R.Scenery = { drawSky, drawLayers, drawWeather, drawDecor, drawGate, hexA, mix };
})(window.RIDER);
