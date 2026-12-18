/* DRIVER headless test bots (kept in the repo, not a scratchpad).
   Runs the real game code (data, cars, world, game) without a browser and drives it with bots.
   usage: node tools/sim.js [runs=20] [seconds=240]
   Prints per bot: average / best distance, death causes, and checks that a fixed seed rebuilds
   the same track and that the ghost recording plays back on the recorded path. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const RUNS = +process.argv[2] || 20, SECS = +process.argv[3] || 240;
const root = path.join(__dirname, '..');

function makeSandbox(seedRand) {
  let s = seedRand >>> 0;
  const rand = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
  const canvas = { getContext: () => ctx2d, clientWidth: 800, clientHeight: 600, width: 800, height: 600 };
  const noop = () => {};
  const sb = {
    console, Map, Set, JSON, Array, Object, Number, String, Boolean, Symbol, Promise, Proxy, Error, isFinite, parseFloat, parseInt,
    Math: Object.assign(Object.create(Math), { random: rand }),
    performance: { now: () => 0 }, requestAnimationFrame: () => 1, setTimeout: (f) => 0, clearTimeout: noop,
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    document: { createElement: () => canvas, visibilityState: 'hidden', addEventListener: noop },
  };
  sb.window = sb; sb.addEventListener = noop; sb.devicePixelRatio = 1;
  vm.createContext(sb);
  for (const f of ['data', 'store', 'cars', 'world', 'scenery', 'game']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), sb, { filename: f + '.js' });
  }
  const R = sb.RIDER;
  R.Audio = new Proxy({}, { get: () => noop });
  R.Store.load && R.Store.load();
  R.Game.canvas = canvas; R.Game.ctx = ctx2d; R.Game.W = 800; R.Game.H = 600; R.Game.dpr = 1;
  R.Game.resize = noop; R.Game.loop = noop; R.Game.raf = 1;
  return R;
}

const BOTS = {
  hold: (G, t) => { G.setHold(true); G.setBrake(false); },
  flipper: (G, t) => { const c = G.car; const air = c.air > 0.15; G.setHold(!air || Math.cos(c.a) > 0.2 ? true : false); G.setBrake(false); },
  pulse: (G, t) => { G.setHold((t % 90) < 70); G.setBrake(false); },
};

function runOnce(bot, seed, ghost) {
  const R = makeSandbox(seed ^ 0x9e3779b9);
  const G = R.Game;
  let ended = null;
  G.onEnd = (run) => { ended = run; };
  G.start('endless', { seed, ghost });
  const steps = SECS * 60;
  let i = 0, maxGhostErr = 0;
  for (; i < steps; i++) {
    BOTS[bot](G, i);
    G.update();
    if (ghost && i > 10 && i % 30 === 0) { const p = G.ghostPose(1); if (p && !p.end) maxGhostErr = Math.max(maxGhostErr, Math.abs(p.x - G.car.x)); }
    if (G.car.dead && G.car.deadT == null) G.car.deadT = i;
    if (G.car.dead && i - G.car.deadT > 120) break;
  }
  return { dist: G.run.distance, dead: G.car.dead, cause: G.car.deathCause || G.lastCause || (G.car.dead ? 'crash' : '-'), steps: i, rec: G.rec.slice(), zones: G.world.zones.map(z => z.id).join(','), maxGhostErr };
}

const out = {};
for (const bot of Object.keys(BOTS)) {
  const d = [], causes = {};
  for (let r = 0; r < RUNS; r++) {
    const res = runOnce(bot, 1000 + r * 7919);
    d.push(res.dist);
    causes[res.dead ? res.cause : 'alive at end'] = (causes[res.dead ? res.cause : 'alive at end'] || 0) + 1;
  }
  d.sort((a, b) => a - b);
  out[bot] = { avg: Math.round(d.reduce((a, b) => a + b, 0) / d.length), median: Math.round(d[d.length >> 1]), best: Math.round(d[d.length - 1]), causes };
}
console.log(JSON.stringify(out, null, 1));

// same seed -> same track; ghost replay follows its own recording exactly
const a = runOnce('hold', 424242), b = runOnce('hold', 424242, a.rec);
console.log('same seed, same zones:', a.zones === b.zones, '| same distance:', Math.round(a.dist) === Math.round(b.dist), Math.round(a.dist), Math.round(b.dist));
console.log('ghost frames:', a.rec.length / 3, '| max ghost vs car gap on identical run (px):', Math.round(b.maxGhostErr));
