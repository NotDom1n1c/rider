/* small self-built light studio per zone: gives the paint, chrome and glass something real to reflect */
import * as T from './lib/three.module.js';
export function makeEnv(renderer, skyTop, skyBottom, ground, sun, power, neon) {
  const s = new T.Scene(), box = (w, h, d, x, y, z, col, k) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
  const g = new T.SphereGeometry(50, 32, 24), c = [], a = new T.Color(skyTop), b = new T.Color(skyBottom), f = new T.Color(ground), t = new T.Color(), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const h = P.getY(i) / 50; if (h > 0) t.copy(b).lerp(a, Math.pow(h, .55)).multiplyScalar(.55 + .75 * power); else t.copy(b).multiplyScalar(.5).lerp(f, Math.min(1, -h * 5)); c.push(t.r, t.g, t.b); }
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  s.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
  box(26, 1, 9, 4, 30, -8, sun, 5 * power); box(1.5, 14, 26, 38, 16, 6, sun, 2.6 * power); box(36, .7, 1.4, 0, 13, 34, '#ffffff', 2.2);
  if (neon) { box(1, 9, 1, -30, 6, 22, neon, 7); box(1, 13, 1, 26, 8, 26, neon, 6); box(30, .6, .6, 0, 4, 38, neon, 6); }
  const p = new T.PMREMGenerator(renderer), rt = p.fromScene(s, .02); p.dispose(); g.dispose();
  return rt.texture;
}
