/* near.js: the small streets. Beyond the last ready picture the phone draws the city
 * itself, beside the page and never in it, so nothing stops while it works.
 *
 * What arrives is where every line runs, a few kilobytes for a neighbourhood. The hand
 * in hand.js does the rest, the same one that draws in the studio. So the lines are as
 * fine as the screen, however close you come. Packed by hand/near.js. */
'use strict';
importScripts('hand.js', 'piece.js');
const SIDE = 1008, FINE = 4, IN = 1008, FULL = 1024, EDGE = 8, LAYERS = ['streets', 'alleys', 'gardens', 'buildings', 'water', 'rail', 'ground', 'limits', 'landmarks', 'coast', 'wall'], NAMES = ['quarter', 'place', 'landmark', 'peak', 'street'], ROLE = ['area', 'place', 'place', 'place', 'street'], WASHES = ['hill', 'land', 'roads', 'things', 'green', 'water', 'build'];
let A = null, from = '', tongue = 0, turn = 0, line = Promise.resolve(); const pieces = new Map();
const hex = v => '#' + v.toString(16).padStart(6, '0'), ring = p => { let d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1); for (let i = 1; i < p.length; i++) d += 'L' + p[i][0].toFixed(1) + ' ' + p[i][1].toFixed(1); return d; };

function read(b, X, Y) {
  let n = 0; const u = () => { let v = 0, s = 0, q; do { q = b[n++]; v |= (q & 127) << s; s += 7; } while (q > 127); return v >>> 0; }, s = () => { const v = u(); return (v >>> 1) ^ -(v & 1); };
  const points = c => { const L = Array.from({ length: c }, () => new Array(u())); let x = 0, y = 0; for (const p of L) p[0] = [x += s(), 0]; for (const p of L) p[0][1] = y += s(); for (const p of L) for (let i = 1; i < p.length; i++) p[i] = [p[i - 1][0] + s(), 0]; for (const p of L) for (let i = 1; i < p.length; i++) p[i][1] = p[i - 1][1] + s(); return L; };
  const real = p => p.map(q => [X + q[0] / FINE, Y + q[1] / FINE]), out = { strokes: [], washes: [], labels: [], tufts: [] }, crowns = [];
  for (let k = u(); k; k--) {
    const g = LAYERS[u()], w = u() / 100, reach = u() || undefined, calm = u() / 100, f = u();
    for (const q of points(u())) { const p = real(q); let a = 1e9, c = 1e9, d = -1e9, e = -1e9; for (const [x, y] of p) { if (x < a) a = x; if (x > d) d = x; if (y < c) c = y; if (y > e) e = y; }
      // Its name is where it begins, so a line that runs on into the next piece is the same line there
      out.strokes.push({ g, w, reach, calm, press: f & 1, once: f & 2, fine: f & 4, z: f & 8, dot: f & 16, p, id: g + (X * FINE + q[0][0]) + ',' + (Y * FINE + q[0][1]) + ',' + q.length, box: [a - 9, c - 9, d + 9, e + 9] }); }
  }
  for (let k = 0; k < 5; k++) { const c = u(), xs = []; let x = 0, y = 0; for (let i = 0; i < c; i++) xs.push(x += s()); for (let i = 0; i < c; i++) { y += s(); out.tufts.push([k, X + xs[i] / FINE, Y + y / FINE, 0]); } }
  const list = Array.from({ length: u() }, () => [WASHES[u()], hex(u()), u() / 100, u() / 10, u(), u()]), rings = points(list.reduce((a, e) => a + e[5], 0)).map(real); let at = 0;
  for (const [g, c, a, w, flat, many] of list) { const p = rings.slice(at, at += many), one = { g, c, a, w, p }; if ((g === 'green' && a > .5) || g === 'water') Hand.bleed(out.washes, g, c, a, p, A.seed, g === 'green' ? 1.9 : 1.4); else out.washes.push(one); }
  for (const t of out.tufts) if (t[0] === 0) crowns.push(Hand.tuft(0, t[1], t[2], A.su).crown); if (crowns.length) out.washes.push({ g: 'trees', c: '#ff0000', a: .75, p: crowns });
  for (const w of out.washes) { w.path = new Path2D(w.p.map(r => ring(r) + (w.w ? '' : 'Z')).join('')); delete w.p; }
  for (let l = 0; l < A.langs.length; l++) {
    const words = Array.from({ length: u() }, () => { const t = new Uint8Array(u()); for (let i = 0; i < t.length; i++) t[i] = u(); return [new TextDecoder().decode(t), u()]; }), all = points(words.reduce((a, e) => a + e[1], 0)); let i = 0; const shapes = words.map(([t, c]) => [t, all.slice(i, i += c)]);
    for (let k = u(); k; k--) { const [t, d] = shapes[u()], m = u(), o = { t, k: NAMES[m], f: ROLE[m], x: X + s() / FINE, y: Y + s() / FINE, s: u() / 20, r: s() / 20 }, c = u(); if (c) o.c = hex(c - 1); o.raw = d; if (l === tongue) out.labels.push(o); }
  }
  return out;
}
const shaped = l => { if (!l.d) l.d = l.raw.map(r => { const q = r.map(e => [e[0] / 128, e[1] / 128]), v = Hand.resample(q.concat([q[0]]), .045); return v.length > 4 ? v.slice(0, -1) : q; }); return l; };
async function load(k) {
  if (pieces.has(k)) { const p = pieces.get(k); pieces.delete(k); pieces.set(k, p); return p; }
  const p = (async () => { const [at, size] = A.tiles[k], b = new Uint8Array(await piece(from + 'near.bin?v=' + A.v, at, size)), raw = new Uint8Array(await new Response(new Blob([b.subarray(4, size - 4)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), [i, j] = k.split('_'); return read(raw, i * SIDE, j * SIDE); })();
  pieces.set(k, p); p.catch(() => pieces.delete(k)); while (pieces.size > 14) pieces.delete(pieces.keys().next().value); return p;
}

let pen = null, brush = null; const table = n => new OffscreenCanvas(n, n).getContext('2d', { alpha: false });
function square(P, l, i, j, wash) {
  const q = 2 ** (l - 4), far = SIDE / 2 / q, m = EDGE / 2 / q, X = i * far - m, Y = j * far - m, end = far + 2 * m, hit = b => b[2] > X && b[0] < X + end && b[3] > Y && b[1] < Y + end;
  if (wash) {
    const n = FULL / 2, g = brush = brush || table(n), k = n / end; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.setTransform(k, 0, 0, k, -X * k, -Y * k); g.lineCap = g.lineJoin = 'round';
    for (const w of P.washes) { g.globalAlpha = Math.min(1, w.a * (w.g === 'land' || w.g === 'hill' || w.g === 'roads' ? 1 : 1.25)); g.fillStyle = g.strokeStyle = w.c; if (w.w) { g.lineWidth = w.w; g.stroke(w.path); continue; } g.fill(w.path, 'evenodd'); if (w.g === 'land') { g.lineWidth = 5; g.stroke(w.path); } } return g.canvas.transferToImageBitmap();
  }
  const st = P.strokes.filter(s => hit(s.box)).concat(P.tufts.filter(t => hit([t[1] - 6, t[2] - 6, t[1] + 6, t[2] + 6])).flatMap(t => t[3] = t[3] || Hand.tuft(t[0], t[1], t[2], A.su).lines.map((e, i) => Object.assign(e, { id: 't' + i + t[1] + ',' + t[2] })))), lb = P.labels.filter(e => e.x > X - 240 && e.x < X + end + 240 && e.y > Y - 240 && e.y < Y + end + 240); if (!st.length && !lb.length) return null;
  const g = pen = pen || table(FULL), k = FULL / end, S = { seed: A.seed, style: A.style, unit: A.unit, strokes: st, labels: lb.map(shaped), fonts: (A.faces || {})[A.langs[tongue]], palette: Hand.PALETTES.ink };
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(0, 0, FULL, FULL); g.setTransform(k, 0, 0, k, -X * k, -Y * k); g.fillStyle = g.strokeStyle = '#111';
  const wet = Hand.ink(S, 0); let c = 0; g.beginPath(); for (const L of wet) for (const r of L) { Hand.trail(g, r); if (++c > 160) { g.fill(); g.beginPath(); c = 0; } } g.fill();
  if (S.labels.length) Hand.words(g, S, 0); return g.canvas.transferToImageBitmap();
}

onmessage = async e => {
  const m = e.data; if (m.open) { A = m.open; from = m.from; tongue = Math.max(0, A.langs.indexOf(m.lang)); const room = Hand.styleOf(A.style).room; A.unit = Math.pow(room, .35); A.su = Math.sqrt(room); turn = m.turn; pieces.clear(); return; }
  try {
    const mine = m.turn, half = 2 ** (m.l - 3), P = await load(Math.floor(m.i / half) + '_' + Math.floor(m.j / half)); if (mine !== turn) return postMessage({ id: m.id, gone: 1 }); postMessage({ id: m.id, come: 1 });
    line = line.then(() => new Promise(r => setTimeout(r, 0))).then(() => { const b = mine === turn ? square(P, m.l, m.i, m.j, m.w) : null; postMessage({ id: m.id, b }, b ? [b] : []); }).catch(x => postMessage({ id: m.id, error: String(x && x.message || x) }));
  } catch (x) { postMessage({ id: m.id, error: String(x && x.message || x) }); }
};
try { new OffscreenCanvas(1, 1).getContext('2d').fillRect(0, 0, 1, 1); new DecompressionStream('deflate'); postMessage({ ready: 1 }); } catch (e) { postMessage({ ready: 0 }); }
