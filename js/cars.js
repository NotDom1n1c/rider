/* ============================================================
   DRIVER — car artwork (8 models). Car space: origin = body centre,
   +x forward, wheel bottoms at y = +21 when the suspension rests.
   ============================================================ */
window.RIDER = window.RIDER || {};
(function (R) {
  'use strict';
  function bodyFill(ctx, P, G, top) {
    const g = ctx.createLinearGradient(0, G - top, 0, G - 3);
    g.addColorStop(0, P.hi); g.addColorStop(0.45, P.body); g.addColorStop(1, P.mid);
    ctx.save();
    ctx.shadowColor = P.body; ctx.shadowBlur = 10;
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.8; ctx.stroke();
  }
  function light(ctx, x, y, rx, ry, col) {
    ctx.save(); ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  function poly(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }

  function drawWheel(ctx, x, y, r, rot, P, knobby) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = P.tire;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    if (knobby) {                                   // chunky off-road tread
      for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.fillRect(-1.7, -r - 1.5, 3.4, 2.6);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, r - 1.3, 0, Math.PI * 2); ctx.stroke();
    const rr = r * 0.6;
    ctx.fillStyle = '#c9ced8';                      // rim
    ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5b616e';
    ctx.beginPath(); ctx.arc(0, 0, rr * 0.78, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = P.hi; ctx.lineWidth = Math.max(1.1, r * 0.16); ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {                   // spokes -> you can see the wheel turn
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -rr * 0.92); ctx.stroke();
      ctx.rotate(Math.PI * 2 / 5);
    }
    ctx.fillStyle = '#eef1f6';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.17, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  const CAR_MODELS = {
    // sleek hypercar with a rear wing (the default green "Rider")
    rider: {
      r: 6.5, wheels: [-15, 15], len: 52,
      body(ctx, P, G) {
        // rear wing
        ctx.strokeStyle = P.dark; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(-20, G - 15); ctx.lineTo(-22, G - 21); ctx.stroke();
        ctx.fillStyle = P.dark; ctx.fillRect(-28, G - 23.5, 11, 2.6);
        ctx.beginPath();
        ctx.moveTo(-25, G - 4.5); ctx.lineTo(-25.5, G - 12);
        ctx.quadraticCurveTo(-23, G - 16, -14, G - 17);
        ctx.quadraticCurveTo(-6, G - 25, 3, G - 24);
        ctx.quadraticCurveTo(10, G - 23, 15, G - 16);
        ctx.quadraticCurveTo(23, G - 14, 27.5, G - 9);
        ctx.quadraticCurveTo(28.5, G - 5, 24, G - 4.5);
        ctx.closePath();
        bodyFill(ctx, P, G, 25);
        // canopy glass
        ctx.beginPath();
        ctx.moveTo(-9, G - 18.5); ctx.quadraticCurveTo(-4, G - 23.5, 3, G - 22.6);
        ctx.quadraticCurveTo(9, G - 22, 12.5, G - 16.5); ctx.lineTo(-9, G - 16.5); ctx.closePath();
        ctx.fillStyle = P.glass; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-6, G - 20.5); ctx.quadraticCurveTo(-1, G - 22.8, 5, G - 21.8); ctx.stroke();
        // side intake + stripe
        ctx.fillStyle = P.dark; poly(ctx, [[-7, G - 11], [3, G - 11], [0, G - 8], [-9, G - 8]]); ctx.fill();
        ctx.strokeStyle = P.hi; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(-22, G - 13); ctx.lineTo(24, G - 9.5); ctx.stroke();
        light(ctx, 25.5, G - 8.5, 2, 1.2, '#fff6c8');
        light(ctx, -25, G - 11, 1, 1.6, '#ff3b3b');
      }
    },

    // long-hood muscle car with racing stripes and a hood scoop
    muscle: {
      r: 7, wheels: [-16, 16], len: 56,
      body(ctx, P, G) {
        ctx.beginPath();
        ctx.moveTo(-27.5, G - 5); ctx.lineTo(-27.5, G - 14.5); ctx.lineTo(-18, G - 15.5);
        ctx.quadraticCurveTo(-13, G - 23, -7, G - 23.5);
        ctx.lineTo(3, G - 23.5);
        ctx.quadraticCurveTo(8, G - 22.5, 11, G - 15.5);
        ctx.lineTo(26, G - 14.5);
        ctx.quadraticCurveTo(29.5, G - 13.5, 29.5, G - 8.5);
        ctx.lineTo(28.5, G - 5);
        ctx.closePath();
        bodyFill(ctx, P, G, 24);
        // windows
        ctx.fillStyle = P.glass;
        poly(ctx, [[-14, G - 16.5], [-9.5, G - 21.8], [-3, G - 21.8], [-3, G - 16.5]]); ctx.fill();
        poly(ctx, [[-1, G - 16.5], [-1, G - 21.8], [3, G - 21.8], [8.5, G - 16.5]]); ctx.fill();
        // twin racing stripes
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4;
        for (const dy of [9, 11.6]) { ctx.beginPath(); ctx.moveTo(-27, G - dy); ctx.lineTo(29, G - dy); ctx.stroke(); }
        // hood scoop, chrome bumpers, exhaust
        ctx.fillStyle = P.dark; ctx.fillRect(15, G - 17.5, 7, 3);
        ctx.fillStyle = '#d7dbe3'; ctx.fillRect(26.5, G - 6, 3.5, 1.6); ctx.fillRect(-28.5, G - 6, 3, 1.6);
        ctx.fillStyle = '#7b8190'; ctx.fillRect(-30, G - 4.5, 4, 1.4);
        light(ctx, 28, G - 11, 1.3, 1.8, '#fff6c8');
        light(ctx, -27.5, G - 12, 1, 1.8, '#ff3b3b');
      }
    },

    // boxy rally hatchback: roof light bar, door number, mud flaps
    rally: {
      r: 7, wheels: [-13, 14], len: 48,
      body(ctx, P, G) {
        ctx.fillStyle = P.dark; ctx.fillRect(-25, G - 27, 6, 2);           // roof spoiler
        ctx.beginPath();
        ctx.moveTo(-21.5, G - 5); ctx.lineTo(-22.5, G - 21);
        ctx.quadraticCurveTo(-21.5, G - 25.5, -16, G - 25.5);
        ctx.lineTo(4, G - 25.5); ctx.lineTo(11.5, G - 16.5); ctx.lineTo(21, G - 14.5);
        ctx.quadraticCurveTo(24.5, G - 13.5, 24.5, G - 8.5); ctx.lineTo(23.5, G - 5);
        ctx.closePath();
        bodyFill(ctx, P, G, 26);
        ctx.fillStyle = P.glass;
        poly(ctx, [[-19, G - 17.5], [-18.5, G - 23.5], [-6, G - 23.5], [-6, G - 17.5]]); ctx.fill();
        poly(ctx, [[-4, G - 17.5], [-4, G - 23.5], [3, G - 23.5], [8.5, G - 17.5]]); ctx.fill();
        // light bar
        ctx.fillStyle = '#1a1d24'; ctx.fillRect(-10, G - 28.5, 14, 2.5);
        for (const lx of [-7.5, -3, 1.5]) light(ctx, lx, G - 27.2, 1.4, 1.4, '#ffe066');
        // door number
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-4, G - 11.5, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111'; ctx.font = '700 6px Outfit, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('7', -4, G - 11.2);
        ctx.fillStyle = P.hi; ctx.fillRect(-21, G - 8, 44, 1.3);
        light(ctx, 23.5, G - 11, 1.4, 1.7, '#fff6c8');
        light(ctx, -22, G - 15, 1, 1.8, '#ff3b3b');
      },
      front(ctx, P, G) {
        ctx.fillStyle = '#15171d'; ctx.fillRect(-22.5, G - 8, 2, 7);        // mud flap
      }
    },

    // lifted monster truck on huge knobby tyres with visible suspension
    monster: {
      r: 11, wheels: [-16, 17], len: 56, knobby: true,
      body(ctx, P, G) {
        // suspension springs from the frame to each wheel hub
        ctx.strokeStyle = '#9aa1ad'; ctx.lineWidth = 1.2;
        for (const wx of [-16, 17]) {
          ctx.beginPath(); ctx.moveTo(wx, G - 11);
          for (let i = 1; i <= 5; i++) ctx.lineTo(wx + (i % 2 ? 2.4 : -2.4), G - 11 - i * 1.3);
          ctx.stroke();
        }
        ctx.fillStyle = '#23262e'; ctx.fillRect(-21, G - 18, 42, 3.5);       // frame
        ctx.beginPath();
        ctx.moveTo(-27, G - 17.5); ctx.lineTo(-27, G - 26); ctx.lineTo(-6, G - 26);
        ctx.lineTo(-5, G - 35); ctx.lineTo(6, G - 35); ctx.lineTo(12.5, G - 26);
        ctx.lineTo(25, G - 25); ctx.quadraticCurveTo(28.5, G - 24, 28.5, G - 20);
        ctx.lineTo(27, G - 17.5);
        ctx.closePath();
        bodyFill(ctx, P, G, 36);
        ctx.fillStyle = P.glass;
        poly(ctx, [[-3.5, G - 27], [-3, G - 33], [5, G - 33], [10, G - 27]]); ctx.fill();
        ctx.strokeStyle = P.dark; ctx.lineWidth = 1;                         // bed rail
        ctx.beginPath(); ctx.moveTo(-26, G - 24.5); ctx.lineTo(-7, G - 24.5); ctx.stroke();
        for (const lx of [-2, 2.5]) light(ctx, lx, G - 36.4, 1.4, 1.2, '#ffe066');   // roof lights
        // flame decal
        ctx.fillStyle = P.hi; ctx.globalAlpha = 0.9;
        poly(ctx, [[8, G - 21], [22, G - 22.5], [16, G - 20.5], [24, G - 19.5], [10, G - 18.8]]); ctx.fill();
        ctx.globalAlpha = 1;
        light(ctx, 27.5, G - 22.5, 1.3, 1.6, '#fff6c8');
        light(ctx, -26.5, G - 23, 1, 1.8, '#ff3b3b');
      }
    },

    // open dune buggy: tube roll cage, visible driver, spare tyre, engine at the back
    buggy: {
      r: 8, wheels: [-15, 16], len: 52, knobby: true,
      body(ctx, P, G) {
        // engine + exhaust
        ctx.fillStyle = '#2b2f38'; ctx.fillRect(-25, G - 19, 9, 7);
        ctx.strokeStyle = '#9aa1ad'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(-24, G - 19); ctx.quadraticCurveTo(-27, G - 23, -29, G - 22); ctx.stroke();
        // spare tyre
        ctx.fillStyle = P.tire; ctx.beginPath(); ctx.arc(-27, G - 14, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#6a707c'; ctx.beginPath(); ctx.arc(-27, G - 14, 2, 0, Math.PI * 2); ctx.fill();
        // tub
        ctx.beginPath();
        ctx.moveTo(-22, G - 9); ctx.lineTo(20, G - 9); ctx.lineTo(26, G - 13);
        ctx.lineTo(20, G - 16); ctx.lineTo(-18, G - 16); ctx.lineTo(-22, G - 13);
        ctx.closePath();
        bodyFill(ctx, P, G, 17);
        // driver
        ctx.fillStyle = '#e9edf5'; ctx.beginPath(); ctx.arc(-3, G - 22, 4.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = P.glass; ctx.beginPath(); ctx.ellipse(-0.5, G - 22, 2.4, 1.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = P.dark; ctx.fillRect(-6, G - 18, 5, 3);
        // roll cage
        ctx.strokeStyle = P.hi; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-17, G - 16); ctx.lineTo(-12, G - 31); ctx.lineTo(4, G - 31); ctx.lineTo(13, G - 16);
        ctx.moveTo(-12, G - 31); ctx.lineTo(-5, G - 16);
        ctx.moveTo(4, G - 31); ctx.lineTo(21, G - 15);
        ctx.stroke();
        light(ctx, 25, G - 13, 1.5, 1.5, '#fff6c8');
      }
    },

    // open-wheel formula racer with front and rear wings
    formula: {
      r: 7.5, wheels: [-18, 19], len: 62,
      body(ctx, P, G) {
        // rear wing on a pylon
        ctx.strokeStyle = P.dark; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-23, G - 13); ctx.lineTo(-25, G - 23); ctx.stroke();
        ctx.fillStyle = P.dark; ctx.fillRect(-32, G - 26.5, 12, 3.2);
        ctx.fillStyle = P.body; ctx.fillRect(-32, G - 27.5, 2, 6);
        ctx.beginPath();
        ctx.moveTo(-25, G - 6); ctx.lineTo(-25, G - 14);
        ctx.lineTo(-11, G - 15.5);
        ctx.quadraticCurveTo(-6, G - 24, 0, G - 18);             // air box over the driver
        ctx.lineTo(9, G - 13.5); ctx.lineTo(31, G - 8.5);
        ctx.quadraticCurveTo(34, G - 6.8, 30, G - 5.5);
        ctx.closePath();
        bodyFill(ctx, P, G, 24);
        // helmet + halo
        ctx.fillStyle = P.hi; ctx.beginPath(); ctx.arc(-1.5, G - 17.5, 3.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = P.glass; ctx.fillRect(-0.5, G - 18.6, 3.2, 1.8);
        ctx.strokeStyle = '#2a2d35'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-6, G - 15.5); ctx.quadraticCurveTo(0, G - 23, 6, G - 14.5); ctx.stroke();
        // side pod number
        ctx.fillStyle = '#fff'; ctx.font = '700 5.5px Outfit, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('1', 13, G - 9.8);
      },
      front(ctx, P, G) {
        ctx.fillStyle = P.dark; ctx.fillRect(21, G - 5, 14, 2.4);            // front wing (in front of the wheel)
        ctx.fillStyle = P.hi; ctx.fillRect(33, G - 7, 1.8, 4.5);
      }
    },

    // pickup truck with a load bed
    pickup: {
      r: 7, wheels: [-17, 16], len: 58,
      body(ctx, P, G) {
        ctx.beginPath();
        ctx.moveTo(-28.5, G - 5); ctx.lineTo(-28.5, G - 16.5); ctx.lineTo(-7.5, G - 16.5);
        ctx.lineTo(-6.5, G - 27); ctx.lineTo(5, G - 27); ctx.lineTo(11.5, G - 17.5);
        ctx.lineTo(25, G - 15.5); ctx.quadraticCurveTo(28.5, G - 14.5, 28.5, G - 9.5);
        ctx.lineTo(27.5, G - 5);
        ctx.closePath();
        bodyFill(ctx, P, G, 27);
        ctx.fillStyle = P.glass;
        poly(ctx, [[-4.5, G - 18.5], [-4, G - 25], [4, G - 25], [8.8, G - 18.5]]); ctx.fill();
        // bed: inner shadow + tie-down rail + a crate
        ctx.fillStyle = P.dark; ctx.fillRect(-27, G - 16.5, 18.5, 2.2);
        ctx.fillStyle = '#b8864b'; ctx.fillRect(-22, G - 22, 8, 6);
        ctx.strokeStyle = '#7a5530'; ctx.lineWidth = 0.8; ctx.strokeRect(-22, G - 22, 8, 6);
        ctx.fillStyle = '#d7dbe3'; ctx.fillRect(26, G - 13, 3, 4);           // grille
        ctx.fillStyle = P.hi; ctx.fillRect(-28, G - 9, 56, 1.2);
        light(ctx, 27.5, G - 12, 1.3, 1.8, '#fff6c8');
        light(ctx, -28, G - 13.5, 1, 2, '#ff3b3b');
      }
    },

    // round retro bug with fenders and a big round headlight
    retro: {
      r: 7, wheels: [-14, 15], len: 50,
      body(ctx, P, G) {
        ctx.beginPath();
        ctx.moveTo(-25, G - 5.5);
        ctx.bezierCurveTo(-27, G - 20, -13, G - 29.5, 0, G - 28.5);
        ctx.bezierCurveTo(12, G - 27.5, 19, G - 19, 25, G - 13.5);
        ctx.quadraticCurveTo(27.5, G - 9, 24.5, G - 5.5);
        ctx.closePath();
        bodyFill(ctx, P, G, 29);
        // fenders
        ctx.fillStyle = P.mid;
        for (const wx of [-14, 15]) { ctx.beginPath(); ctx.arc(wx, G - 7, 9.5, Math.PI * 1.05, Math.PI * 1.95); ctx.lineTo(wx + 8, G - 7); ctx.closePath(); ctx.fill(); }
        // rounded side window split in two
        ctx.fillStyle = P.glass;
        ctx.beginPath(); ctx.moveTo(-15, G - 17); ctx.quadraticCurveTo(-11, G - 26, -2, G - 26); ctx.lineTo(-2, G - 17); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, G - 17); ctx.lineTo(0, G - 26); ctx.quadraticCurveTo(8, G - 25, 12, G - 17); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#d7dbe3'; ctx.fillRect(-20, G - 6, 38, 1.4);        // running board
        light(ctx, 22, G - 13, 2.2, 2.2, '#fff6c8');
        light(ctx, -24.5, G - 12, 1, 1.8, '#ff3b3b');
      }
    }
  };
  R.CAR_MODEL_NAMES = { rider: 'Hypercar', muscle: 'Muscle car', rally: 'Rally hatch', monster: 'Monster truck', buggy: 'Dune buggy', formula: 'Formula', pickup: 'Pickup', retro: 'Retro bug' };

  // roof height above the ground line (for the roof crash sensor) per model
  const TOPS = { rider: 24, muscle: 23, rally: 26, monster: 35, buggy: 30, formula: 19, pickup: 26, retro: 28 };
  for (const k in CAR_MODELS) CAR_MODELS[k].top = TOPS[k] || 24;
  R.CAR_MODELS = CAR_MODELS;
  R.drawWheel = drawWheel;
})(window.RIDER);
