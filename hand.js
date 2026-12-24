/*
 * hand.js — a hand.
 *
 * Give it lines and it draws them the way a person with a pen would. Two
 * sources feed it: a map (`Hand.map`) and a picture (`Hand.trace`). Both return
 * a SCENE, a plain list of strokes, and everything after that is shared:
 *
 *     Hand.ink(scene, frame)      strokes -> wet ink, frame 0..n redraws it
 *     Hand.svg(scene, {...})      poster file, or a self-playing animated file
 *     Hand.play(canvas, scene)    draws itself on, then keeps breathing
 *     Hand.paint(canvas, scene)   one still, at any size, for print
 *     Hand.json(scene)            stroke data + projection, for an app
 *
 * No dependencies, no DOM outside `play`. Runs in a browser and in node.
 * Where the drawing style comes from is in docs/HAND.md.
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Hand = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

// ------------------------------------------------------------------ chance
// Seeded, always. The same seed and the same input give the same drawing.

function hash(s) {
  let h = 2166136261 >>> 0;
  s = String(s);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}
function rng(seed) {
  let a = hash(seed);
  const f = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.in = (lo, hi) => lo + (hi - lo) * f();
  f.pick = a => a[Math.floor(f() * a.length)];
  return f;
}
const lattice = (i, seed) => {
  let h = Math.imul(i, 374761393) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
const ease = t => t * t * t * (t * (t * 6 - 15) + 10);
function noise1(x, seed) {
  const i = Math.floor(x), t = ease(x - i);
  return lattice(i, seed) * (1 - t) + lattice(i + 1, seed) * t;
}
function noise2(x, y, seed) {
  const j = Math.floor(y), t = ease(y - j);
  return noise1(x, seed + j * 7919) * (1 - t) + noise1(x, seed + (j + 1) * 7919) * t;
}

// ---------------------------------------------------------------- pens
// w       nominal width on a page whose long side is 1000
// nib     how much the width answers to speed (0 = felt tip, 1 = dip pen)
// room    how much space the pen needs around it; a fat pen draws less
// smooth  how far the hand rounds off what it copies

const PENS = {
  nib:    { w: 1.75, nib: 0.85, room: 1.0,  smooth: 1.0, restate: 0.16 },
  marker: { w: 3.9,  nib: 0.16, room: 1.75, smooth: 1.7, restate: 0.0 },
  liner:  { w: 0.95, nib: 0.10, room: 0.85, smooth: 0.8, restate: 0.05 },
};
const STYLE = { pen: 'nib', weight: 1, shake: 1, loose: 1, boil: 1 };
const styleOf = s => {
  const o = Object.assign({}, STYLE, s || {});
  return Object.assign({}, PENS[o.pen] || PENS.nib, o);
};

// ---------------------------------------------------------------- colour
// Black and white is the drawing. Colour is laid under it afterwards, the way
// printed maps were coloured by hand: flat thin washes that miss the line a
// little and gather at the edge. Take the colour away and nothing is lost.

const PALETTES = {
  ink: { ink: '#111', paper: '#fff', halo: '#fff' },
  green: { ink: '#14201a', paper: '#fff', halo: '#fff', green: '#b9d8a6', tree: '#7fb06c', water: '#cfe6e4', hill: '#e6edd8', dome: '#8dbb7a', stone: '#fff', accent: '#2f6b41', leaf: '#8dbb7a', ribbon: '#dcebd0' },
  vintage: { ink: '#38281e', paper: '#f5ead2', halo: '#fbf2de', land: ['#f2d79c', '#efc3a0', '#dcd6a4', '#eab7a0', '#f3cb8a', '#d3d5ae'],
    green: '#93b56f', tree: '#5d8c4c', water: '#86bcc0', build: '#cd7a58', main: '#fff6dc', hill: '#cdb67c', hill2: '#9d8a58', stone: '#fdf3da', dome: '#3f9c9b', door: '#80503a',
    accent: '#a2351f', band: '#c4573c', ribbon: '#efc98a', fruit: '#b83a2a', leaf: '#6f9a55', stain: '#a9793c', limit: '#c4573c' },
};

// Your own colours over a palette. One colour for the ground becomes a family of
// near relations, because no two washes from one pan ever dry the same.
function paints(pal, own) {
  const p = Object.assign({}, pal), c = Object.assign({}, own); for (const k in c) if (!/^#[0-9a-f]{6}$/i.test(c[k] || '')) delete c[k];
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = v => '#' + v.map(e => Math.round(Math.max(0, Math.min(255, e))).toString(16).padStart(2, '0')).join(''), mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
  if (c.paper) { p.paper = c.paper; p.halo = pal.halo === pal.paper ? c.paper : mix(c.paper, '#ffffff', .3); }
  if (c.land && pal.land) p.land = [[0, 0, 0], [6, -22, -10], [-16, 4, 0], [8, -34, 2], [4, -8, -26], [-24, 2, 8]].map(d => hex(rgb(c.land).map((v, i) => v + d[i])));
  if (c.green) { p.green = c.green; p.tree = mix(c.green, '#1c3a1c', .38); p.leaf = mix(c.green, '#1c3a1c', .25); }
  for (const k of ['ink', 'water', 'build', 'accent', 'main']) if (c[k]) p[k] = c[k]; if (c.band) { p.band = c.band; if (pal.limit) p.limit = c.band; }
  return p;
}

// ------------------------------------------------------------ polylines

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function lengthOf(p) { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; }

function resample(p, step) {
  const L = lengthOf(p);
  if (L < 1e-6) return p.slice(0, 1);
  const n = Math.max(1, Math.round(L / step)), d = L / n, out = [p[0].slice(0, 2)];
  let i = 1, a = p[0], left = d;
  while (i < p.length && out.length < n) {
    const s = dist(a, p[i]);
    if (s >= left && s > 0) {
      const t = left / s;
      a = [a[0] + (p[i][0] - a[0]) * t, a[1] + (p[i][1] - a[1]) * t];
      out.push(a); left = d;
    } else { left -= s; a = p[i]; i++; }
  }
  out.push(p[p.length - 1].slice(0, 2));
  return out;
}

function simplify(p, eps) {                       // Douglas-Peucker
  if (p.length < 3) return p.slice();
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const st = [[0, p.length - 1]];
  while (st.length) {
    const [i, j] = st.pop(), a = p[i], b = p[j];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    let far = -1, best = eps * eps;
    for (let k = i + 1; k < j; k++) {
      let t = L ? ((p[k][0] - a[0]) * dx + (p[k][1] - a[1]) * dy) / L : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = p[k][0] - a[0] - dx * t, ey = p[k][1] - a[1] - dy * t, e = ex * ex + ey * ey;
      if (e > best) { best = e; far = k; }
    }
    if (far > 0) { keep[far] = 1; st.push([i, far], [far, j]); }
  }
  return p.filter((_, i) => keep[i]);
}
function simplifyRing(p, eps) {                   // closed: split at the far side
  let far = 0, best = -1;
  for (let i = 1; i < p.length - 1; i++) { const d = dist(p[0], p[i]); if (d > best) { best = d; far = i; } }
  return simplify(p.slice(0, far + 1), eps).concat(simplify(p.slice(far), eps).slice(1));
}

// Copy a shape the way a person does: keep the real corners, round the rest.
function soften(p, corner) {
  if (p.length < 3) return p;
  const cosc = Math.cos((corner || 55) * Math.PI / 180), out = [p[0]];
  let run = [p[0]];
  const flush = () => {
    for (let r = 0; r < 2 && run.length > 2; r++) {
      const q = [run[0]];
      for (let i = 0; i < run.length - 1; i++) {
        const a = run[i], b = run[i + 1];
        if (i > 0) q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25]);
        if (i < run.length - 2) q.push([a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
      }
      q.push(run[run.length - 1]); run = q;
    }
    for (let i = 1; i < run.length; i++) out.push(run[i]);
  };
  for (let i = 1; i < p.length - 1; i++) {
    run.push(p[i]);
    const ax = p[i][0] - p[i - 1][0], ay = p[i][1] - p[i - 1][1];
    const bx = p[i + 1][0] - p[i][0], by = p[i + 1][1] - p[i][1];
    const c = (ax * bx + ay * by) / ((Math.hypot(ax, ay) * Math.hypot(bx, by)) || 1);
    if (c < cosc) { flush(); run = [p[i]]; }
  }
  run.push(p[p.length - 1]); flush();
  return out;
}

// Keep the parts of a line where ok(x, y); drop crumbs shorter than `min`.
function cut(p, ok, min) {
  const out = []; let run = [], len = 0;
  const end = () => { if (run.length > 1 && len >= min) out.push(run); run = []; len = 0; };
  for (const q of p) {
    if (ok(q[0], q[1])) { if (run.length) len += dist(run[run.length - 1], q); run.push(q); } else end();
  }
  end();
  return out;
}

// Join pieces that meet, going as straight as possible through each junction.
// Streets arrive as hundreds of fragments; a person draws the whole street.
function chain(lines, maxTurn) {
  const ends = new Map(), key = q => Math.round(q[0] * 50) + ',' + Math.round(q[1] * 50);
  const dir = (p, e) => {                         // heading out of the line, at end e
    const a = e ? p[p.length - 1] : p[0]; let b = a;
    for (let k = 1; k < p.length; k++) { b = e ? p[p.length - 1 - k] : p[k]; if (dist(a, b) > 6) break; }
    const L = dist(a, b) || 1; return [(a[0] - b[0]) / L, (a[1] - b[1]) / L];
  };
  lines.forEach((p, i) => [0, 1].forEach(e => {
    const k = key(e ? p[p.length - 1] : p[0]);
    if (!ends.has(k)) ends.set(k, []);
    ends.get(k).push([i, e, dir(p, e)]);
  }));
  const mate = new Map(), lim = -Math.cos(maxTurn * Math.PI / 180);
  for (const list of ends.values()) {
    const pairs = [];
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      if (list[a][0] === list[b][0]) continue;
      const c = list[a][2][0] * list[b][2][0] + list[a][2][1] * list[b][2][1];
      if (c < lim) pairs.push([c, list[a], list[b]]);
    }
    pairs.sort((x, y) => x[0] - y[0]);
    for (const [, a, b] of pairs) {
      const ka = a[0] * 2 + a[1], kb = b[0] * 2 + b[1];
      if (!mate.has(ka) && !mate.has(kb)) { mate.set(ka, kb); mate.set(kb, ka); }
    }
  }
  const used = new Uint8Array(lines.length), out = [];
  const walk = (i, e) => {                        // e = the end we leave through
    let pts = e ? lines[i].slice() : lines[i].slice().reverse();
    used[i] = 1;
    for (let m = mate.get(i * 2 + e); m !== undefined; ) {
      const j = m >> 1, je = m & 1; if (used[j]) break;
      used[j] = 1;
      pts = pts.concat((je ? lines[j].slice().reverse() : lines[j]).slice(1));
      m = mate.get(j * 2 + (1 - je));
    }
    return pts;
  };
  lines.forEach((_, i) => { if (!used[i]) for (const e of [0, 1]) if (!mate.has(i * 2 + e)) { out.push(walk(i, 1 - e)); break; } });
  lines.forEach((_, i) => { if (!used[i]) out.push(walk(i, 1)); });      // loops
  return out;
}

// --------------------------------------------------------------- the paper
// A coarse picture of what is already on the page. It is how one thing goes
// behind another without a single white fill: lines simply stop where
// something nearer has been drawn.

class Grid {
  constructor(w, h, cell, pad) {
    this.cell = cell; this.pad = pad;
    this.nx = Math.ceil((w + pad * 2) / cell) + 1; this.ny = Math.ceil((h + pad * 2) / cell) + 1;
    this.v = new Float32Array(this.nx * this.ny);
  }
  fill(x) { this.v.fill(x); return this; }
  at(x, y) {
    const i = Math.round((x + this.pad) / this.cell), j = Math.round((y + this.pad) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.ny ? undefined : this.v[j * this.nx + i];
  }
  // v = min(v, distance to segment - r): the union of round brushes
  brush(p, r, reach) {
    const c = this.cell, R = r + reach;
    for (let k = 1; k < p.length; k++) {
      const ax = p[k - 1][0] + this.pad, ay = p[k - 1][1] + this.pad;
      const dx = p[k][0] + this.pad - ax, dy = p[k][1] + this.pad - ay, L = dx * dx + dy * dy || 1e-9;
      const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - R) / c)), i1 = Math.min(this.nx - 1, Math.ceil((Math.max(ax, ax + dx) + R) / c));
      const j0 = Math.max(0, Math.floor((Math.min(ay, ay + dy) - R) / c)), j1 = Math.min(this.ny - 1, Math.ceil((Math.max(ay, ay + dy) + R) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * c - ax, y = j * c - ay; let t = (x * dx + y * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const q = j * this.nx + i, ex = x - dx * t, ey = y - dy * t, m = this.v[q] + r; if (m <= 0 || ex * ex + ey * ey > m * m * 1.000001) continue;   // something nearer is already here
        const d = Math.hypot(ex, ey) - r;
        if (d < this.v[q]) this.v[q] = d;
      }
    }
  }
  polygon(rings, val) {                           // even-odd scanline fill
    const c = this.cell;
    let y0 = Infinity, y1 = -Infinity;
    for (const r of rings) for (const q of r) { if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    const j0 = Math.max(0, Math.floor((y0 + this.pad) / c)), j1 = Math.min(this.ny - 1, Math.ceil((y1 + this.pad) / c));
    for (let j = j0; j <= j1; j++) {
      const y = j * c - this.pad + 1e-4, xs = [];
      for (const r of rings) for (let k = 0; k < r.length; k++) {
        const a = r[k], b = r[(k + 1) % r.length];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] + this.pad) / c)), i1 = Math.min(this.nx - 1, Math.floor((xs[k + 1] + this.pad) / c));
        for (let i = i0; i <= i1; i++) this.v[j * this.nx + i] = val;
      }
    }
  }
  contours() {                                    // marching squares at zero
    const { nx, ny, v, cell, pad } = this, next = new Map(), pt = new Map();
    const H = (i, j) => j * nx * 2 + i * 2, V = (i, j) => j * nx * 2 + i * 2 + 1;
    const put = (id, x, y) => { if (!pt.has(id)) pt.set(id, [x * cell - pad, y * cell - pad]); return id; };
    const f = (a, b) => a / (a - b);
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = v[j * nx + i], b = v[j * nx + i + 1], c = v[(j + 1) * nx + i + 1], d = v[(j + 1) * nx + i];
      const m = (a < 0) | (b < 0) << 1 | (c < 0) << 2 | (d < 0) << 3;
      if (!m || m === 15) continue;
      const T = () => put(H(i, j), i + f(a, b), j), B = () => put(H(i, j + 1), i + f(d, c), j + 1);
      const L = () => put(V(i, j), i, j + f(a, d)), R = () => put(V(i + 1, j), i + 1, j + f(b, c));
      const e = (p, q) => next.set(p, q);         // solid kept on one side
      if (m === 1) e(L(), T()); else if (m === 2) e(T(), R()); else if (m === 3) e(L(), R());
      else if (m === 4) e(R(), B()); else if (m === 5) { e(L(), T()); e(R(), B()); } else if (m === 6) e(T(), B());
      else if (m === 7) e(L(), B()); else if (m === 8) e(B(), L()); else if (m === 9) e(B(), T());
      else if (m === 10) { e(T(), R()); e(B(), L()); } else if (m === 11) e(B(), R()); else if (m === 12) e(R(), L());
      else if (m === 13) e(R(), T()); else if (m === 14) e(T(), L());
    }
    const out = [], heads = new Set(next.keys()); for (const q of next.values()) heads.delete(q);
    const run = s => {
      const p = [pt.get(s)]; let k = s;
      while (next.has(k)) { const n = next.get(k); next.delete(k); p.push(pt.get(n)); k = n; if (k === s) break; }
      out.push(p);
    };
    for (const s of heads) run(s);
    for (const s of [...next.keys()]) if (next.has(s)) run(s);
    return out;
  }
}

const BOX = new WeakMap();                       // how far each ring reaches
function inRings(rings, x, y) {
  let on = false;
  for (const r of rings) {
    let b0 = BOX.get(r); if (!b0 || b0[4] !== r.length) { b0 = [1e99, 1e99, -1e99, -1e99, r.length]; for (const q of r) { if (q[0] < b0[0]) b0[0] = q[0]; if (q[0] > b0[2]) b0[2] = q[0]; if (q[1] < b0[1]) b0[1] = q[1]; if (q[1] > b0[3]) b0[3] = q[1]; } BOX.set(r, b0); }
    if (x < b0[0] - 1 || x > b0[2] + 1 || y < b0[1] - 1 || y > b0[3] + 1) continue;      // nowhere near it
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) on = !on;
    }
  }
  return on;
}
function areaOf(r) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(s) / 2; }

// ================================================================== the hand
// scene.strokes[k] = { p: [[x, y]...], w: weight, g: layer, z: closed?, a: anchor? }

// Decide once, per stroke, how the hand will make it: where the pen lifts,
// where it starts again, whether it goes over the line twice.
function plan(s, st, seed) {
  const R = rng(seed + '|' + s.id), out = [];
  let p = s.p;
  const L = lengthOf(p);
  if (s.z && p.length > 3) {                      // a loop: start anywhere, miss the start
    const body = dist(p[0], p[p.length - 1]) < 1e-6 ? p.slice(0, -1) : p;
    const k = s.still ? 0 : Math.floor(R() * body.length);
    p = body.slice(k).concat(body.slice(0, k)); p.push(p[0]);
    const over = Math.min(L * 0.12, R.in(-1.5, 7) * st.loose);
    if (over > 0) { let d = 0; for (let i = 1; i < body.length && d < over; i++) { p.push(p[i]); d += dist(p[i - 1], p[i]); } }
    else if (p.length > 6) p = p.slice(0, -1);
  }
  const reach = (s.reach || 190) * R.in(0.75, 1.3), n = Math.max(1, Math.round(L / reach));
  if (n === 1) out.push({ p, k: 0 });
  else {
    const q = resample(p, 3), per = q.length / n; let at = 0;
    for (let i = 0; i < n; i++) {
      const to = i === n - 1 ? q.length : Math.round(per * (i + 1) + R.in(-0.16, 0.16) * per);
      const slip = Math.round(R.in(-1.6, 2.2) * st.loose);     // small gap, or small overlap
      const piece = q.slice(Math.max(0, at + (i ? slip : 0)), to + 1);
      if (piece.length > 2) out.push({ p: piece, k: i, f0: Math.max(0, at + (i ? slip : 0)) / q.length, f1: (to + 1) / q.length });
      at = to;
    }
  }
  if (!s.once && L > 26 && R() < st.restate * st.loose) {      // goes over it again
    const q = resample(p, 3), a = Math.floor(q.length * R.in(0, 0.35)), b = Math.ceil(q.length * R.in(0.62, 1));
    if (b - a > 6) out.push({ p: q.slice(a, b), k: 'again', w: 0.7 });
  }
  return out;
}

// One pass of the pen -> centreline with a width at every point.
//
// Speed first. A reaching hand follows a minimum-jerk profile (Flash & Hogan
// 1985): slow, fast, slow. Near an end, distance grows as t^3 and speed as
// t^2, so speed ~ distance^(2/3). In a bend speed falls as curvature^(-1/3)
// (the two-thirds power law, Lacquaniti 1983). Ink is laid down at a steady
// rate, so where the hand is slow the line is fat, and that is also where the
// tremor shows.
const RAMP = 34;
function pass(piece, s, st, seed, frame, scene) {
  const step = s.fine ? 1.6 : 3, q = resample(piece.p, step), n = q.length;
  if (n < 2) return null;
  const sd = hash(seed + '|' + s.id + '|' + piece.k), W = st.w * st.weight * (s.w || 1) * (piece.w || 1);
  const u = scene.unit, L = lengthOf(piece.p), small = Math.min(1, L / 70);
  const amp = st.shake * u * (s.calm === undefined ? 1 : s.calm) * (0.25 + 0.75 * small);
  const off = piece.k === 'again' ? 1.5 * st.loose * u : 0;
  const bs = hash(seed + 'boil' + frame), bo = frame ? st.boil * u : 0;
  const x = new Array(n), y = new Array(n), w = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = q[i ? i - 1 : 0], b = q[i < n - 1 ? i + 1 : n - 1];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const at = i * L / (n - 1), end = Math.min(at, L - at);
    // curvature from the turn over three samples
    let bend = 0;
    if (i > 0 && i < n - 1) {
      const c = (q[i][0] - a[0]) * (b[1] - q[i][1]) - (q[i][1] - a[1]) * (b[0] - q[i][0]);
      bend = Math.abs(c) / (step * step * step);
    }
    let v = Math.pow(Math.min(1, (end + 1.5) / RAMP), 2 / 3) * Math.pow(1 + bend * 14, -1 / 3);
    const hold = 0.35 + 0.65 * Math.min(1, end / 16);           // ends are aimed, middles wander
    let d = amp * hold * (1.25 * noise1(at / (92 * u) + 3.1, sd)
                        + 0.55 * noise1(at / (27 * u) + 9.7, sd + 1))
          + amp * 0.17 * (1.25 - v) * noise1(at / (6.2 * u), sd + 2);
    d += off * (0.6 + 0.4 * noise1(at / 60, sd + 4));
    let X = q[i][0] - ty * d, Y = q[i][1] + tx * d;
    if (bo) {                                     // the redraw: whole neighbourhoods shift together
      X += bo * (0.62 * noise2(X / 58, Y / 58, bs) + 0.3 * noise1(at / 19, sd + bs));
      Y += bo * (0.62 * noise2(X / 58 + 40, Y / 58, bs + 5) + 0.3 * noise1(at / 19 + 30, sd + bs));
    }
    const press = 1 + st.nib * 0.24 * noise1(at / 44, sd + 7) + (bo ? st.nib * 0.06 * noise1(at / 30, bs) : 0);
    let wi = W * press * (1 + st.nib * (s.press ? 0.12 * (1 - v) : 0.72 * (1 - v) - 0.24));
    if (st.nib > 0.4 && !s.press && !s.dot) wi *= 0.42 + 0.58 * Math.min(1, (L - at + 0.5) / Math.min(13, L * 0.4));   // the flick off the page
    if (s.wv) { const f0 = piece.f0 || 0, f1 = piece.f1 === undefined ? 1 : piece.f1, e = Math.max(0, Math.min(1, f0 + (f1 - f0) * at / (L || 1))) * (s.wv.length - 1), j = Math.floor(e); wi *= s.wv[j] + ((s.wv[j + 1] === undefined ? s.wv[j] : s.wv[j + 1]) - s.wv[j]) * (e - j); }
    x[i] = X; y[i] = Y; w[i] = Math.max(0.28 * st.weight, wi);
  }
  return { x, y, w, L };
}

// A filled black. Its rim is unsteady and it shifts a little in each redraw.
function blot(s, st, scene, f) {
  const a = hash(scene.seed + s.id), b = hash(scene.seed + 'boil' + f), m = 1.1 * st.shake, bo = f ? st.boil * scene.unit : 0, q = resample(s.p, 3.4), x = [], y = [];
  for (const e of q) { x.push(e[0] + m * noise2(e[0] / 7, e[1] / 7, a) + bo * .62 * noise2(e[0] / 58, e[1] / 58, b)); y.push(e[1] + m * noise2(e[0] / 7 + 40, e[1] / 7, a + 1) + bo * .62 * noise2(e[0] / 58 + 40, e[1] / 58, b + 5)); }
  return { x, y, w: x.map(() => 1), L: lengthOf(q), blot: 1 };
}

function ink(scene, frame) {
  const st = styleOf(scene.style), out = [];
  for (const s of scene.strokes) {
    const list = [];
    if (s.fill) { out.push([blot(s, st, scene, frame || 0)]); continue; }
    if (!s._plan) Object.defineProperty(s, '_plan', { value: plan(s, st, scene.seed), configurable: true, writable: true });
    for (const piece of s._plan) { const r = pass(piece, s, st, scene.seed, frame || 0, scene); if (r) list.push(r); }
    out.push(list);
  }
  return out;
}

const F = v => { const s = (Math.round(v * 10) / 10).toString(); return s; };

// The ink itself: the outline of a stroke whose width varies along it.
function outline(r) {
  if (r.blot) { const n = r.x.length - 1; let d = 'M' + F((r.x[0] + r.x[1]) / 2) + ' ' + F((r.y[0] + r.y[1]) / 2); for (let i = 1; i <= n; i++) { const a = i % n, b = (i + 1) % n; d += 'Q' + F(r.x[a]) + ' ' + F(r.y[a]) + ' ' + F((r.x[a] + r.x[b]) / 2) + ' ' + F((r.y[a] + r.y[b]) / 2); } return d + 'Z'; }
  const n = r.x.length, A = [], B = [];
  for (let i = 0; i < n; i++) {
    const a = i ? i - 1 : 0, b = i < n - 1 ? i + 1 : n - 1;
    let tx = r.x[b] - r.x[a], ty = r.y[b] - r.y[a]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const h = r.w[i] / 2;
    if (i === 0) A.push([r.x[0] - tx * h * 0.8, r.y[0] - ty * h * 0.8]);
    A.push([r.x[i] - ty * h, r.y[i] + tx * h]); B.push([r.x[i] + ty * h, r.y[i] - tx * h]);
    if (i === n - 1) A.push([r.x[i] + tx * h * 0.8, r.y[i] + ty * h * 0.8]);
  }
  const q = A.concat(B.reverse()), m = q.length;
  const mid = i => [(q[i % m][0] + q[(i + 1) % m][0]) / 2, (q[i % m][1] + q[(i + 1) % m][1]) / 2];
  let s = mid(0), d = 'M' + F(s[0]) + ' ' + F(s[1]);
  for (let i = 1; i <= m; i++) { const c = q[i % m], e = mid(i); d += 'Q' + F(c[0]) + ' ' + F(c[1]) + ' ' + F(e[0]) + ' ' + F(e[1]); }
  return d + 'Z';
}
// The same outline, straight into a path that is already open.
function trail(c, r) {
  const n = r.x.length, q = []; if (r.blot || n < 2) return;
  const put = (i, side) => { const a = i ? i - 1 : 0, b = i < n - 1 ? i + 1 : n - 1; let tx = r.x[b] - r.x[a], ty = r.y[b] - r.y[a]; const l = Math.hypot(tx, ty) || 1, h = r.w[i] / 2; tx = tx / l * h; ty = ty / l * h; if (side && i === 0) q.push(r.x[0] - tx * .8, r.y[0] - ty * .8); q.push(r.x[i] - side * ty + (side ? 0 : ty), r.y[i] + side * tx - (side ? 0 : tx)); if (side && i === n - 1) q.push(r.x[i] + tx * .8, r.y[i] + ty * .8); };
  for (let i = 0; i < n; i++) put(i, 1); for (let i = n - 1; i >= 0; i--) put(i, 0);
  const m = q.length; let x = q[m - 2], y = q[m - 1]; c.moveTo((x + q[0]) / 2, (y + q[1]) / 2);
  for (let i = 0; i < m; i += 2) { x = q[i]; y = q[i + 1]; const j = (i + 2) % m; c.quadraticCurveTo(x, y, (x + q[j]) / 2, (y + q[j + 1]) / 2); }
}
// The same stroke as a plain centreline: lighter, and editable as a line.
function centre(r) {
  const n = r.x.length; let d = 'M' + F(r.x[0]) + ' ' + F(r.y[0]);
  for (let i = 1; i < n - 1; i++) d += 'Q' + F(r.x[i]) + ' ' + F(r.y[i]) + ' ' + F((r.x[i] + r.x[i + 1]) / 2) + ' ' + F((r.y[i] + r.y[i + 1]) / 2);
  return d + 'L' + F(r.x[n - 1]) + ' ' + F(r.y[n - 1]);
}

// ================================================================== things
// Landmarks stand up in elevation on a flat plan, as Matrakci Nasuh drew them
// in Tabriz and Soltaniyeh in the 1530s. They are built, not stamped: each one
// chooses its own domes, storeys, arches and windows, so no two are the same.
// One unit tall, on (0, 0), y up. h = areas to hatch, always on the right-hand
// side: the light comes from the left.

const arc = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
});
const rect = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]];
const archway = (x, y, w, h) => Object.assign([[x - w, y], [x - w, y + h * .6], [x - w * .55, y + h * .86], [x, y + h], [x + w * .55, y + h * .86], [x + w, y + h * .6], [x + w, y]], { door: 1 });
function domeOf(R, x, y, w) {
  const k = R(), h = w * (k < .4 ? 1.75 : k < .75 ? 1.35 : 1.05), b = k < .75 ? 1.1 : 1;
  const l = [[x - w, y], [x - w * b, y + h * .28], [x - w * .8, y + h * .6], [x - w * .34, y + h * .87], [x, y + h], [x + w * .34, y + h * .87], [x + w * .8, y + h * .6], [x + w * b, y + h * .28], [x + w, y]];
  l.dome = 1; return { l, top: y + h, h: [[x + w * .1, y], [x + w * .22, y + h * .5], [x + w * .1, y + h * .9], [x + w * .34, y + h * .87], [x + w * .8, y + h * .6], [x + w * b, y + h * .28], [x + w, y]] };
}
const THINGS = {
  mosque(R) {
    const lines = [], h = [], w = R.in(.36, .52), wall = R.in(.26, .38), dw = R.in(.16, .23), dx = R.in(-.1, .1);
    lines.push([[-w - .07, 0], [w + .09, 0]], [[-w, 0], [-w, wall], [w, wall], [w, 0]]);
    const d = domeOf(R, dx, wall + .05, dw); lines.push(d.l, [[dx - dw * .95, wall], [dx - dw * .95, wall + .05], [dx + dw * .95, wall + .05], [dx + dw * .95, wall]], [[dx, d.top], [dx + .01, d.top + .1]]); h.push(d.h);
    lines.push(archway(0, 0, .08, wall * .92)); const n = 1 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) lines.push(archway(s * (.17 + i * (w - .2) / Math.max(1, n)), .03, .032, wall * .55));
    h.push([[w * .8, 0], [w * .8, wall], [w, wall], [w, 0]]);
    let x0 = -w, x1 = w; const mn = R.pick([0, 1, 1, 2, 2]);
    for (let i = 0; i < mn; i++) {
      const s = i ? -1 : 1, x = s * (w + .06), t = R.in(.82, 1.05);
      lines.push([[x - .026, 0], [x - .02, t * .8]], [[x + .026, 0], [x + .02, t * .8]], rect(x - .045, t * .8, x + .045, t * .84), [[x - .02, t * .84], [x - .018, t * .92], [x, t], [x + .018, t * .92], [x + .02, t * .84]]);
      if (s > 0) x1 = x + .05; else x0 = x - .05;
    }
    return { lines, h, body: [[x0, 0], [x0, mn > 1 ? .8 : wall], [dx - dw, wall + .1], [dx, d.top], [dx + dw, wall + .1], [x1, mn ? .85 : wall], [x1, 0]] };
  },
  houses(R) {                                     // flat roofs, deep eaves, one step of ground
    const lines = [], h = [], n = 2 + Math.floor(R() * 3), tops = []; let x = 0;
    for (let i = 0; i < n; i++) {
      const w = R.in(.2, .36), t = R.in(.3, .85), e = R.in(.03, .055);
      lines.push([[x, 0], [x, t]], [[x + w, 0], [x + w, t]], rect(x - e, t, x + w + e, t + .05)); tops.push([x, t + .05], [x + w, t + .05]);
      if (R() < .75) lines.push(archway(x + w * R.in(.3, .7), 0, .035, .19)); if (t > .5) lines.push(rect(x + w * .3, t * .62, x + w * .3 + .06, t * .62 + .09)); if (t > .6 && R() < .7) lines.push(rect(x + w * .62, t * .62, x + w * .62 + .055, t * .62 + .085));
      if (R() < .6) h.push([[x + w * .72, 0], [x + w * .72, t], [x + w, t], [x + w, 0]]);
      x += w + (R() < .4 ? 0 : R.in(-.02, .02));
    }
    lines.push([[-.09, -.015], [x + .08, 0]]); const mv = q => [q[0] - x / 2, q[1]];
    return { lines: lines.map(l => Object.assign(l.map(mv), { door: l.door })), h: h.map(l => l.map(mv)), body: [[-.05, 0], ...tops, [x + .05, 0]].map(mv) };
  },
  bazaar(R) {
    const n = 4 + Math.floor(R() * 3), w = .24, W = n * w, lines = [[[-W / 2 - .06, 0], [W / 2 + .05, 0]], [[-W / 2, 0], [-W / 2, .42], [W / 2, .42], [W / 2, 0]]], h = [];
    for (let i = 0; i < n; i++) { const x = -W / 2 + w * (i + .5); lines.push(archway(x, 0, w * .33, .33)); const d = domeOf(R, x, .42, w * .36); lines.push(d.l); if (R() < .8) h.push(d.h); }
    return { lines, h, body: [[-W / 2, 0], [-W / 2, .6], [W / 2, .6], [W / 2, 0]] };
  },
  palace(R) {                                     // a talar: thin columns under a flat roof
    const w = R.in(.5, .68), n = 4 + Math.floor(R() * 3), lines = [rect(-w, 0, w, .09), [[-w * .92, .62], [w * .92, .62]], rect(-w - .04, .66, w + .04, .74)], h = [rect(-w * .55, .13, w * .55, .58)];
    for (let i = 0; i < n; i++) { const x = -w * .86 + 1.72 * w * i / (n - 1); lines.push([[x, .09], [x, .57]], [[x - .03, .62], [x, .57], [x + .03, .62]]); }
    lines.push(R() < .5 ? [[-w * .4, .74], [0, .98], [w * .4, .74]] : [[-w * .3, .74], [-w * .3, .92], [w * .3, .92], [w * .3, .74]]);
    return { lines, h, body: [[-w, 0], [-w - .04, .74], [0, .95], [w + .04, .74], [w, 0]] };
  },
  hall(R) {                                       // two storeys of arched windows
    const w = R.in(.42, .62), n = 3 + Math.floor(R() * 4), t = R.in(.5, .66), lines = [[[-w - .06, 0], [w + .06, 0]], [[-w, 0], [-w, t], [w, t], [w, 0]], [[-w - .03, t], [-w - .03, t + .04], [w + .03, t + .04], [w + .03, t]], [[-w, t * .5], [w, t * .5]]], h = [rect(w * .84, 0, w, t)], sx = w * 1.62 / n, door = Math.floor(n / 2);
    for (let i = 0; i < n; i++) { const x = -w * .9 + sx * (i + .5); lines.push(archway(x, t * .58, sx * .24, t * .3)); lines.push(archway(x, i === door ? 0 : t * .1, sx * (i === door ? .32 : .24), t * (i === door ? .42 : .28))); }
    if (R() < .6) lines.push([[-w * .3, t + .04], [0, t + R.in(.16, .26)], [w * .3, t + .04]]);
    return { lines, h, body: [[-w, 0], [-w - .03, t + .04], [0, t + .2], [w + .03, t + .04], [w, 0]] };
  },
  shams() {                                       // Shams-ol-Emareh: two towers and a clock between
    const L = [[[-.42, 0], [.42, 0]], [[-.36, 0], [-.36, .5], [.36, .5], [.36, 0]], [[-.36, .27], [.36, .27]]], h = [rect(.3, 0, .36, .5)];
    for (const x of [-.25, .25]) { L.push([[x - .1, .5], [x - .1, .86], [x + .1, .86], [x + .1, .5]], [[x - .13, .86], [x, 1], [x + .13, .86], [x - .13, .86]], archway(x, .57, .05, .2)); h.push(rect(x + .05, .5, x + .1, .86)); }
    L.push([[-.09, .5], [-.09, .68], [.09, .68], [.09, .5]], arc(0, .595, .045, .05, 0, 370, 10), [[0, .68], [0, .8]]); for (const x of [-.26, -.13, 0, .13, .24]) L.push(archway(x, 0, .042, .2), archway(x, .3, .036, .14));
    return { lines: L, h, body: [[-.36, 0], [-.38, .86], [-.25, 1], [-.1, .7], [.1, .7], [.25, 1], [.38, .86], [.36, 0]] };
  },
  church(R) { const t = R.in(.8, 1); return { lines: [[[-.4, 0], [.42, 0]], [[-.12, 0], [-.12, .5], [-.17, .5], [0, t], [.15, .5], [.1, .5], [.1, 0]], [[0, t], [0, t + .16]], [[-.05, t + .1], [.05, t + .1]], [[.1, .36], [.38, .36], [.38, 0]], archway(-.01, 0, .045, .2), archway(.24, .06, .03, .16)], h: [[[.04, 0], [.04, .5], [.1, .5], [.1, 0]], [[.02, .5], [0, t], [.15, .5]]], body: [[-.12, 0], [-.17, .5], [0, t], [.15, .5], [.38, .36], [.38, 0]] }; },
  tower(R) { const w = R.in(.1, .14), t = R.in(.72, .84); return { lines: [[[-.25, 0], [.25, 0]], [[-w, 0], [-w * .8, t]], [[w, 0], [w * .8, t]], rect(-w * 1.25, t, w * 1.25, t + .05), [[-w, t + .05], [0, 1.12], [w, t + .05]], archway(0, 0, .04, .17), archway(0, t * .6, .028, .1), [[-w * .9, t * .45], [w * .9, t * .45]]], h: [[[w * .3, 0], [w * .25, t], [w * .8, t], [w, 0]], [[w * .2, t + .05], [0, 1.12], [w, t + .05]]], body: [[-w, 0], [-w * 1.2, t], [0, 1.1], [w * 1.2, t], [w, 0]] }; },
  milad() { return { lines: [[[-.2, 0], [.2, 0]], [[-.07, 0], [-.032, .3], [-.028, .62]], [[.07, 0], [.032, .3], [.028, .62]], [[-.028, .62], [-.13, .69], [-.14, .73], [-.09, .79], [.09, .79], [.14, .73], [.13, .69], [.028, .62]], [[-.137, .705], [.137, .705]], [[-.138, .73], [.138, .73]], [[-.012, .79], [0, 1.15], [.012, .79]]], h: [[[.02, .62], [.03, .79], [.09, .79], [.14, .73], [.13, .69]]], body: [[-.07, 0], [-.03, .62], [-.14, .72], [0, .82], [.14, .72], [.03, .62], [.07, 0]] }; },
  azadi() { return { lines: [[[-.62, 0], [.62, 0]], [[-.56, 0], [-.4, .14], [-.28, .36], [-.22, .62], [-.2, .92], [.2, .92], [.22, .62], [.28, .36], [.4, .14], [.56, 0]], [[-.34, 0], [-.27, .2], [-.15, .39], [0, .5], [.15, .39], [.27, .2], [.34, 0]], [[-.2, .84], [.2, .84]], [[-.12, .84], [-.11, .6], [0, .5]], [[.12, .84], [.11, .6], [0, .5]], [[-.05, .84], [-.04, .62]], [[.05, .84], [.04, .62]], [[-.14, .92], [-.14, .97], [.14, .97], [.14, .92]]], h: [[[.34, 0], [.27, .2], [.15, .39], [.22, .6], [.28, .36], [.4, .14], [.56, 0]]], body: [[-.56, 0], [-.28, .36], [-.2, .95], [.2, .95], [.28, .36], [.56, 0]] }; },
  gate(R) { const w = R.in(.38, .5); return { lines: [[[-w - .1, 0], [w + .1, 0]], [[-w, 0], [-w, .68], [w, .68], [w, 0]], archway(0, 0, .17, .52), archway(0, 0, .13, .45), archway(-w * .7, .06, .06, .24), archway(w * .7, .06, .06, .24), rect(-w * .98, .68, -w * .7, .92), rect(w * .7, .68, w * .98, .92), [[-w * .7, .68], [-w * .7, .74], [-.1, .74], [-.1, .8], [.1, .8], [.1, .74], [w * .7, .74], [w * .7, .68]]], h: [archway(0, 0, .13, .45), rect(w * .88, 0, w, .68)], body: [[-w, 0], [-w, .92], [w, .92], [w, 0]] }; },
  tomb(R) { const w = R.in(.16, .22), t = R.in(.42, .55), d = domeOf(R, 0, t + .04, w * .85); return { lines: [[[-w - .12, 0], [w + .12, 0]], [[-w, 0], [-w, t], [w, t], [w, 0]], [[-w * .9, t], [-w * .9, t + .04], [w * .9, t + .04], [w * .9, t]], archway(0, 0, w * .45, t * .75), d.l, [[0, d.top], [0, d.top + .1]]], h: [d.h, rect(w * .62, 0, w, t)], body: [[-w, 0], [-w, t], [0, d.top], [w, t], [w, 0]] }; },
  stadium() { return { lines: [arc(0, .3, .62, .27, 95, 468, 24), arc(0, .33, .4, .14, 60, 425, 18), arc(0, .33, .5, .2, 200, 340, 9), [[-.62, .28], [-.6, .12]], [[.62, .28], [.6, .12]], arc(0, .12, .6, .24, 180, 360, 14)], h: [arc(0, .12, .6, .24, 290, 360, 6).concat(arc(0, .3, .62, .27, 360, 290, 6))], body: arc(0, .24, .63, .36, 0, 360, 16) }; },
  airport() { return { lines: [[[-.55, .36], [-.1, .5], [.36, .72], [.52, .8], [.56, .7], [.42, .58], [-.02, .36], [-.48, .22], [-.55, .36]], [[.06, .58], [-.2, .92], [-.08, .94], [.24, .66]], [[.1, .42], [.2, .04], [.31, .1], [.3, .52]], [[-.45, .4], [-.6, .6], [-.5, .62], [-.32, .44]]], h: [], body: [[-.6, .2], [-.6, .62], [-.2, .94], [.56, .82], [.3, .04]] }; },
  theatre() {                                     // the City Theatre: a drum behind a ring of columns
    const n = 9, L = [arc(0, .62, .6, .1, 0, 370, 26), arc(0, .56, .6, .1, 180, 360, 16), arc(0, .06, .56, .1, 180, 360, 16), [[-.6, .62], [-.6, .56]], [[.6, .62], [.6, .56]], arc(0, .72, .3, .06, 0, 370, 18), [[-.3, .72], [-.3, .66]], [[.3, .72], [.3, .66]]], h = [];
    for (let i = 0; i < n; i++) { const a = Math.PI * (1 + (i + .5) / n), x = Math.cos(a), y = Math.sin(a) * .1; L.push([[x * .56, .07 + y], [x * .56, .4 + y], [x * .56 - .045, .55 + y]], [[x * .56, .4 + y], [x * .56 + .045, .55 + y]]); }
    h.push([[.22, .0], [.24, .44], [.5, .5], [.5, .03]]);
    return { lines: L, h, body: [[-.6, 0], [-.62, .6], [-.3, .78], [.3, .78], [.62, .6], [.6, 0], [0, -.06]] };
  },
  tabiat() {                                      // the Tabiat bridge: a curved truss on two trees of steel
    const top = arc(0, -1.1, 1.75, 1.75, 62, 118, 12), low = top.map(q => [q[0] * .98, q[1] - .13]), L = [top, low], n = top.length;
    for (let i = 0; i < n - 1; i++) L.push([i % 2 ? low[i] : top[i], i % 2 ? top[i + 1] : low[i + 1]]);
    for (const x of [-.36, .36]) L.push([[x, 0], [x - .03, .22], [x - .17, .47]], [[x, 0], [x + .03, .22], [x + .17, .47]], [[x - .1, 0], [x + .1, 0]]);
    L.push([[-.86, .4], [-.8, .43]], [[.86, .4], [.8, .43]]); return { lines: L, h: [], body: [[-.86, .3], [-.8, .5], [0, .7], [.8, .5], [.86, .3], [.4, 0], [-.4, 0]] };
  },
  arcade() {                                      // two storeys of arches over water
    const L = [[[-.8, .5], [.8, .5]], [[-.8, .27], [.8, .27]], [[-.8, 0], [-.8, .5]], [[.8, 0], [.8, .5]]]; for (let i = 0; i < 8; i++) L.push(archway(-.7 + i * .2, 0, .06, .21)); for (let i = 0; i < 12; i++) L.push(archway(-.72 + i * .131, .3, .036, .15));
    return { lines: L, h: [], body: [[-.8, 0], [-.8, .5], [.8, .5], [.8, 0]] };
  },
  cypress(R) {                                    // sarv
    const w = R.in(0.11, 0.16), l = R.in(-0.03, 0.03), leaf = [[0, .13], [-w * .8, .18], [-w, .36], [-w * .78, .62], [-w * .3, .88], [l, 1], [w * .34, .86], [w * .82, .6], [w, .34], [w * .75, .17], [0, .13]];
    return { lines: [leaf, [[0, .13], [0, 0]]], h: [[[w * .05, .15], [w * .1, .5], [l, .97], [w * .34, .86], [w * .82, .6], [w, .34], [w * .75, .17]]], body: leaf };
  },
};
// Places everyone in the city knows, first to last. They go on the page before
// anything else does.
const FAMOUS = [[/برج آزادی|azadi tower/i, 'azadi', 'برج آزادی', 'Azadi Tower'], [/برج میلاد|milad tower/i, 'milad', 'برج میلاد', 'Milad Tower'], [/^بازار بزرگ|grand bazaar/i, 'bazaar', 'بازار بزرگ', 'Grand Bazaar'], [/بازار تجریش|تکیه تجریش|tajrish bazaar/i, 'bazaar', 'بازار تجریش', 'Tajrish Bazaar'], [/کاخ موزه گلستان|کاخ گلستان|golestan palace/i, 'palace', 'کاخ گلستان', 'Golestan Palace'],
  [/پل طبیعت|tabi.?at bridge/i, 'tabiat', 'پل طبیعت', 'Tabiat Bridge'], [/^ورزشگاه آزادی|^azadi stadium/i, 'stadium', 'ورزشگاه آزادی', 'Azadi Stadium'], [/عبدالعظیم|shah abd/i, 'mosque', 'شاه عبدالعظیم', 'Shah Abdol-Azim'], [/فرودگاه.*مهرآباد|mehrabad.*airport/i, 'airport', 'مهرآباد', 'Mehrabad'], [/سعدآباد|sa.?d.?abad/i, 'palace', 'سعدآباد', "Sa'dabad"], [/تئاتر شهر|city theat/i, 'theatre', 'تئاتر شهر', 'City Theatre'],
  [/نیاوران.*کاخ|کاخ.*نیاوران|niavaran.*palace/i, 'palace', 'کاخ نیاوران', 'Niavaran Palace'], [/^ایستگاه راه آهن تهران|^tehran railway/i, 'hall', 'راه آهن', 'Railway Station'], [/شمس.?العماره|shams.?ol/i, 'shams', 'شمس العماره', 'Shams ol-Emareh'], [/برج طغرل|t(ug|og)hrol tower/i, 'tower', 'برج طغرل', 'Toghrol Tower'], [/عمارت مسعودیه|masoudi/i, 'palace', 'عمارت مسعودیه', 'Masoudieh']];
// The quarters a person from Tehran would name first. Elsewhere the map falls
// back on how much has been written about a place.
const KNOWN = 'تجریش,ونک,نارمک,ری,سعادت آباد,یوسف آباد,پونک,تهرانسر,نازی آباد,شهرک اکباتان,پیروزی,دربند,چیتگر,نیاوران,صادقیه,تهرانپارس شرقی,جوادیه,جنت آباد,منیریه,سوهانک,امیرآباد,شهران شمالی,قلهک,شوش,ولنجک,نظام آباد,کن,مرزداران,فرحزاد,سنگلج,درکه,دزاشیب,الهیه,زعفرانیه,قیطریه,دروس,ازگل,مجیدیه,ستارخان,گیشا,اوین,حکیمیه,توحید,افسریه شمالی,خانی آباد شمالی,یافت آباد شمالی'.split(',');
// The great shrines. Everybody finds their way by them, so they go down first.
const GREAT = /العتبة|حرم مطهر|آستان (حضرت|قدس)/;
const KIND = { theatre: 'hall', station: 'hall', bridge: 'arcade', museum: 'hall', monument: 'houses', flag: 'houses' };

function place(name, x, y, size, R) {
  const t = THINGS[name](R), tilt = R.in(-.035, .035), c = Math.cos(tilt), s = Math.sin(tilt);
  const go = q => { const X = q[0] * size, Y = -q[1] * size; return [x + X * c - Y * s, y + X * s + Y * c]; };
  return { lines: t.lines.map(l => Object.assign(l.map(go), { dome: l.dome, door: l.door })), body: t.body.map(go), h: t.h.map(l => l.map(go)) };
}

// ================================================================== a map
// The grammar comes from two maps of Tehran: Krziz, 1857 and Abdolghaffar,
// 1891. Streets are the paper left between walls. The wall on the south and
// east side of a street is heavy. Notable buildings are hatched, each at its
// own angle, and their courtyards are left empty. A garden is a wall with
// marks in it. Water is short dashes. Names are written where there is room,
// at whatever angle the place asks for, and the name of a quarter is written
// large, straight across everything. See docs/HAND.md.

// OSM draws every coastline with land on the left and sea on the right. The
// shore cuts the page into regions; each region is asked, all along its edge,
// which side it is on, and the majority decides. A pier is too thin to vote.
function seaOf(shore, W, H) {
  if (!shore.length) return null;
  const g = new Grid(W, H, 3, 32), v = g.v, reg = new Int32Array(v.length), votes = [0];
  const idx = (x, y) => { const i = Math.round((x + g.pad) / g.cell), j = Math.round((y + g.pad) / g.cell); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : j * g.nx + i; };
  for (const c of shore) for (const q of resample(c, 1.2)) { const i = idx(q[0], q[1]); if (i >= 0) reg[i] = -1; }
  for (let s = 0; s < reg.length; s++) if (!reg[s]) {
    const id = votes.length, st = [s]; votes.push(0); reg[s] = id;
    while (st.length) {
      const k = st.pop(), i = k % g.nx;
      if (i > 0 && !reg[k - 1]) { reg[k - 1] = id; st.push(k - 1); }
      if (i < g.nx - 1 && !reg[k + 1]) { reg[k + 1] = id; st.push(k + 1); }
      if (k >= g.nx && !reg[k - g.nx]) { reg[k - g.nx] = id; st.push(k - g.nx); }
      if (k + g.nx < reg.length && !reg[k + g.nx]) { reg[k + g.nx] = id; st.push(k + g.nx); }
    }
  }
  for (const c of shore) {
    const q = resample(c, 5);
    for (let i = 1; i < q.length; i++) for (const sd of [1, -1]) {
      const a = q[i - 1], b = q[i], L = dist(a, b) || 1, k = idx((a[0] + b[0]) / 2 - sd * (b[1] - a[1]) / L * 5, (a[1] + b[1]) / 2 + sd * (b[0] - a[0]) / L * 5);
      if (k >= 0 && reg[k] > 0) votes[reg[k]] += sd;
    }
  }
  for (let k = 0; k < v.length; k++) v[k] = reg[k] > 0 && votes[reg[k]] > 0 ? 1 : 0;
  return g;
}

const MAPSTYLE = { detail: 0.62, frame: 'atlas', palette: 'ink', sheet: 1000, text: 1, labels: true, lang: 'fa', things: true, trees: true, compass: true, credit: true, title: '', show: {}, edits: {}, own: [], colours: {} };
const LAYERS = ['ground', 'water', 'coast', 'limits', 'streets', 'alleys', 'rail', 'buildings', 'gardens', 'landmarks', 'wall', 'compass', 'frame'];
const bounds = r => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of r) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; };

// One small thing in a garden, or a tree on an avenue: 0 a hatched crown, 1 a ring, 2 two ticks, 3 a dot, 4 the
// dot of an avenue. Where it stands decides how it looks, so a phone that knows the spot can draw the same one.
function tuft(kind, x, y, su) {
  const Q = rng('tuft' + x + ',' + y), o = { r: 0, lines: [] }, put = (p, w, calm, f) => o.lines.push({ g: 'gardens', p, w, calm, once: 1, fine: f & 1, dot: f & 2 });
  if (kind === 0) {
    const r = o.r = Q.in(2.5, 4.3) * su, tilt = Q.in(-.5, .5), e = Q.in(.68, .95), a0 = Q.in(0, 6), m = r > 3.2 * su ? 3 : 2;
    put(o.crown = Array.from({ length: 10 }, (_, j) => { const a = a0 + j * .7, X = Math.cos(a) * r, Y = Math.sin(a) * r * e * (1 + .08 * Math.sin(j * 2.3)); return [x + X * Math.cos(tilt) - Y * Math.sin(tilt), y + X * Math.sin(tilt) + Y * Math.cos(tilt)]; }), .62, .3, 1);
    for (let j = 0; j < m; j++) { const t = (j + 1) / (m + 1) * 2 - 1, h = Math.sqrt(1 - t * t) * r * .86 * e; put([[x + t * r + h * .18, y - h], [x + t * r - h * .18, y + h]], .5, .2, 0); }
  } else if (kind === 1) { const r = o.r = Q.in(1, 1.7) * su, a0 = Q.in(0, 6), full = Q() < .5; put(Array.from({ length: 6 }, (_, j) => { const a = a0 + j * (full ? 1.15 : .75); return [x + Math.cos(a) * r, y + Math.sin(a) * r * .85]; }), .52, .15, 1); }
  else if (kind === 2) { o.r = 1.7 * su; for (const e of [0, 1.7]) put([[x + e * su, y - 1.4 * su], [x + (e + .3) * su, y + 1.2 * su]], .5, .1, 0); }
  else if (kind === 3) { o.r = su; put([[x - .3, y - .15], [x + .35, y + .3]], Q.in(.6, 1.05), 0, 2); }
  else put([[x - .35, y - .2], [x + .4, y + .25]], .95, 0, 2);
  return o;
}

function map(data, opt) {
  const o = Object.assign({}, MAPSTYLE, opt), st = styleOf(o.style), seed = String(o.seed === undefined ? 1 : o.seed);
  const V = data.view, asp = V.aspect || 1, S0 = o.near ? o.sheet : Math.max(600, Math.min(o.vast || 2600, o.sheet)), W0 = asp >= 1 ? S0 : S0 * asp, H0 = asp >= 1 ? S0 / asp : S0;
  // The nearest view of a whole city (o.near) is too large for one table. First every choice is made for the
  // city as a whole: which streets, which names, where they stand (o.plan). Then it is drawn a window at a
  // time (o.part), each a little wider than what it keeps, so that neighbours draw the same line where they meet.
  const part = o.part, W = part ? part.w + 2 * part.m : W0, H = part ? part.h + 2 * part.m : H0, ox = part ? part.x - part.m : 0, oy = part ? part.y - part.m : 0, zb = S0 / 1000;
  const tehran = Math.hypot((V.lon - 51.4) * .81, V.lat - 35.7) < .6, known = tehran ? KNOWN : [], famous = tehran ? FAMOUS : [];
  const z = o.near ? 1 : S0 / 1000, zz = Math.sqrt(z), A = W * H / 1e6, pal = paints(PALETTES[o.palette] || PALETTES.ink, o.colours), washes = [], more = o.names || 1;   // a bigger sheet: same pen, more city. o.names: more names than one page would hold
  // Any layer can be taken off. The drawing is worked out in full either way, so
  // the rest does not move when one goes.
  const on = k => !(o.show && o.show[k] === false); let mute = false; const layer = k => { mute = !on(k); };
  const kx = Math.cos(V.lat * Math.PI / 180) * 111.2, k = S0 / V.km;          // page units per km
  const u = st.room, su = Math.sqrt(u); let R = rng(seed + 'map'), owner = null;      // owner: the point that says which window keeps a thing
  const flat = (lon, lat) => [W0 / 2 + (lon - V.lon) * kx * k, H0 / 2 - (lat - V.lat) * 111.2 * k];
  // Nobody copies proportions exactly. One slow bend over the whole page, so
  // streets still meet where they should.
  const ws = hash(seed + 'warp'), wa = (o.bend || 9) * st.loose;   // o.bend: the same bend on a bigger sheet, so levels of one map lie on each other
  const back = (x, y) => { let X = x, Y = y; for (let i = 0; i < 6; i++) { X = x - wa * noise2(X / (240 * zb), Y / (240 * zb), ws); Y = y - wa * noise2(X / (240 * zb) + 9, Y / (240 * zb), ws + 3); } return [V.lon + (X - W0 / 2) / (kx * k), V.lat - (Y - H0 / 2) / (111.2 * k)]; };   // page -> lon, lat
  const P = q => { const [x, y] = flat(q[0], q[1]); return [x - ox + wa * noise2(x / (240 * zb), y / (240 * zb), ws), y - oy + wa * noise2(x / (240 * zb) + 9, y / (240 * zb), ws + 3)]; };
  const line = p => p.map(P);
  const strokes = [], labels = [], grown = [], spot = v => Math.round(v * 4) / 4;      // grown: near, what stands in gardens, as kind and place
  const add = (g, p, w, x) => { if (p.length > 1 && !mute) strokes.push(Object.assign({ g, p, w, id: g + strokes.length }, owner ? { own: owner } : null, x)); };
  const d = Math.max(0, Math.min(1, o.detail)), atlas = o.frame === 'atlas', M = (atlas ? 54 : 46) * zz, es = hash(seed + 'edge');

  // ---- the edge of the drawing
  const border = data.border ? data.border.map(line) : null;
  const big = border ? border.filter(r => areaOf(r) > 900).map(r => simplifyRing(r, 5 * st.smooth)) : [];
  let inside;
  if (o.frame === 'city' && border) inside = (x, y) => x > M * .5 && y > M * .5 && x < W - M * .5 && y < H - M * .5 && inRings(big, x, y);
  else if (o.frame === 'loose') inside = (x, y) => {            // the drawing just stops
    if (o.near) { x += ox; y += oy; }
    const e = o.near ? 2 : 1, a = Math.atan2((y - H0 / 2) / H0, (x - W0 / 2) / W0), r = Math.hypot((x - W0 / 2) / (W0 / 2 - 22 * e), (y - H0 / 2) / (H0 / 2 - 22 * e));      // near, the same edge as one step back
    const sq = Math.pow(Math.pow(Math.abs(Math.cos(a)), 3.2) + Math.pow(Math.abs(Math.sin(a)), 3.2), -1 / 3.2);
    return r < sq * (.93 + .06 * noise1(a * 5, es) + .045 * noise2(x / 30 / e, y / 30 / e, es));
  };
  else inside = (x, y) => x > M && y > M && x < W - M && y < H - M;

  // ---- colour. A wash is a flat shape, a hair off the line, wavering a little
  const wash = (g, c, a, rings, x) => {
    if (!c || mute) return; const ws2 = hash(seed + 'wash');
    const p = rings.filter(r => r.length > 2).map(r => (x && x.sharp ? r : resample(r.concat([r[0]]), 7)).map(q => x && x.sharp ? q : [q[0] + 1.1 + 1.7 * noise2(q[0] / 26, q[1] / 26, ws2), q[1] + .8 + 1.7 * noise2(q[0] / 26 + 7, q[1] / 26, ws2 + 1)]));
    if (p.length) washes.push(Object.assign({ g, c, a, p }, owner ? { own: owner } : null, x));
  };
  const spread = (...a) => (part ? a[4].length && washes.push(Object.assign({ g: a[1], c: a[2], a: a[3], p: a[4] }, owner ? { own: owner } : null)) : bleed(...a));      // near, the paint is let run where it is laid, on the phone
  // ---- the paper, and what is on it
  const occ = new Grid(W, H, o.plan ? 8 : 2, 60), free = (x, y) => occ.at(x, y) === 0, seen = (x, y) => inside(x, y) && free(x, y);
  const roadF = new Grid(W, H, o.plan ? 2 : 1, 60).fill(99), off = (x, y) => { const v = roadF.at(x, y); return v === undefined ? 99 : v; };
  const block = (r, v) => { if (!mute) occ.polygon([r], v === undefined ? 1 : v); };

  // ---- choose the streets, the important and the long first. One that would
  // run close beside one already chosen is left out, which is what people do.
  const room = c => k * [3.2, 2.2, 1.05, .55, .3, .16, .08, .08, .08][c] / u;   // usual spacing, page units
  const zf = Math.max(.52, Math.min(1, Math.sqrt(k / 210)));       // a whole city is drawn with a finer street
  const wide = c => Math.min([13, 11, 8.5, 6.2, 4.9, 4, 3.7, 3.7, 4][c] * zf, Math.max(3.2, room(c) * .13 + 2.4)) * Math.pow(u, .8);
  const gap = (30 - 20 * Math.pow(d, .75)) * u * (.35 + .65 * zf), near = new Grid(W, H, o.plan ? 3 : 2, 60).fill(99), chosen = [], single = [];
  const cand = [], here = q => [q[0] - ox, q[1] - oy];
  if (part) for (const [from, to] of [[part.plan.chosen, chosen], [part.plan.single, single]]) for (const e of from) { const p = e.p.map(here); to.push(Object.assign({}, e, { p })); near.brush(p, gap, 1); }
  else for (let c = 0; c < 9; c++) for (const bz of [0, 1]) {
    if (c > 4 && !bz && !on('alleys')) continue; const set = data.roads.filter(r => r.c === c && !r.l && !r.t && !!r.b === !!bz);
    for (const p of chain(set.map(r => line(r.p)), 40)) cand.push({ c: bz ? 3.5 : c, p, L: lengthOf(p), bz });
  }
  cand.sort((a, b) => a.c - b.c || b.L - a.L);
  const minL = (40 - 26 * d) * u;
  for (const m of cand) {
    if (m.L < (m.c < 4 ? minL * .6 : minL)) continue;
    // A draughtsman's street is a few straight runs and a corner, not a curve.
    const c0 = Math.floor(m.c), s = simplify(m.p, (c0 < 4 ? 1.6 : 2.6) * st.smooth), q = resample(s, 3);
    const g = m.bz ? gap * .6 : c0 < 2 ? gap * .35 : c0 < 4 ? gap * .55 : gap, keep = cut(q, (x, y) => near.at(x, y) > 0 || near.at(x, y) === undefined, minL * .8);
    const free1 = keep.reduce((a, p) => a + lengthOf(p), 0) / (m.L || 1);
    const parts = c0 < 4 && free1 > .5 ? [q] : keep;
    for (const p of parts) {
      // reach back to the street it came from, so a dead end still has a mouth
      const i0 = q.indexOf(p[0]), i1 = q.indexOf(p[p.length - 1]), back = Math.ceil(g / 3) + 1;
      const full = p === q ? q : q.slice(Math.max(0, i0 - back), Math.min(q.length, i1 + back + 1));
      const w = m.bz ? 4.9 * u : wide(c0), e = { p: simplify(full, .9), c: c0, w, bz: m.bz };
      if (room(c0) < 11 && c0 > 3 && !m.bz) single.push(e); else chosen.push(e);
    }
    for (const p of parts) near.brush(p, g, 1);
  }
  if (o.plan) near.v = null; for (const e of chosen) roadF.brush(e.p, e.w / 2, 7);
  {
    const g = roadF, mark = new Uint8Array(g.v.length);
    for (let s = 0; s < g.v.length; s++) if (!mark[s] && g.v[s] < 0) {
      const st = [s], all = []; mark[s] = 1;
      while (st.length) { const c = st.pop(); all.push(c); for (const e of [c - 1, c + 1, c - g.nx, c + g.nx]) if (e >= 0 && e < g.v.length && !mark[e] && g.v[e] < 0) { mark[e] = 1; st.push(e); } }
      if (all.length < (o.near ? 2500 * u / g.cell / g.cell : 1500 * u * A) && !part) for (const c of all) g.v[c] = 1.2;
    }
    if (o.plan) for (let i = chosen.length - 1; i >= 0; i--) { const p = chosen[i].p, q = p[p.length >> 1]; if (off(q[0], q[1]) > 1) chosen.splice(i, 1); }
    if (!o.near) for (let i = 0; i < g.v.length; i++) if (g.v[i] >= 0 && g.v[i] < 7 && !mark[i]) { let by = false; for (let r = 1; r <= 8 && !by; r++) by = !!(mark[i + r] && g.v[i + r] < 0 || mark[i - r] && g.v[i - r] < 0 || mark[i + r * g.nx] && g.v[i + r * g.nx] < 0 || mark[i - r * g.nx] && g.v[i - r * g.nx] < 0); if (!by) g.v[i] = 9; }
  }
  const bazF = new Grid(W, H, o.plan ? 9 : 2, 60).fill(99); if (!o.plan) for (const e of chosen) if (e.bz) bazF.brush(e.p, e.w / 2 + 3, 1);

  if (pal.land && on('tint') && !o.near) {                   // the quarters, coloured in by hand
    // A colourist took one quarter at a time, went straight over the streets, and
    // let the paint gather along the boundary. No printed map was ever filled in
    // block by block.
    const cell = 5 * zz, nx = Math.ceil(W / cell) + 5, ny = Math.ceil(H / cell) + 5, Q = rng(seed + 'quarters'), seeds = [], apart = 185 * zz, town = big.length && V.km > 12;
    const well = data.places.map(p => ({ n: p.n, q: P(p.at), s: (p.s || 0) + Math.max(0, 60 - known.indexOf(p.n)) * (known.includes(p.n) ? 1 : 0) })).sort((a, b) => b.s - a.s || (a.n < b.n ? -1 : 1));
    for (const p of well) if (p.q[0] > -80 && p.q[1] > -80 && p.q[0] < W + 80 && p.q[1] < H + 80 && seeds.every(e => dist(e, p.q) > apart)) seeds.push(p.q);
    for (let i = 0; i < 260; i++) { const q = [Q() * W, Q() * H]; if (seeds.every(e => dist(e, q) > apart * 1.25)) seeds.push(q); }
    const who = new Int16Array(nx * ny), nb = seeds.map(() => new Set());
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = (i - 2) * cell, y = (j - 2) * cell, X = x + 34 * zz * noise2(x / (85 * zz), y / (85 * zz), ws + 50) + 9 * noise2(x / 22, y / 22, ws + 51), Y = y + 34 * zz * noise2(x / (85 * zz) + 7, y / (85 * zz), ws + 52) + 9 * noise2(x / 22 + 7, y / 22, ws + 53);
      let b = 1e18, a = 0; for (let n = 0; n < seeds.length; n++) { const e = (seeds[n][0] - X) ** 2 + (seeds[n][1] - Y) ** 2; if (e < b) { b = e; a = n; } } who[j * nx + i] = town && !inRings(big, x, y) ? -1 : a;
    }
    for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) { const a = who[j * nx + i]; for (const b of [who[j * nx + i - 1], who[(j - 1) * nx + i]]) if (a !== b && a >= 0 && b >= 0) { nb[a].add(b); nb[b].add(a); } }
    const col = seeds.map(() => -1), used = pal.land.map(() => 0); seeds.forEach((_, a) => { const bad = new Set([...nb[a]].map(b => col[b])); let best = 0, bs = 1e9; pal.land.forEach((_, c) => { const v = used[c] + (bad.has(c) ? 100 : 0) + Q() * .5; if (v < bs) { bs = v; best = c; } }); col[a] = best; used[best]++; });
    seeds.forEach((_, a) => {
      const m = new Float32Array(nx * ny); let any = 0; for (let i = 0; i < m.length; i++) if (who[i] === a) { m[i] = 1; any++; } if (any < 12) return;
      const f1 = blur(m, nx, ny, .9), f2 = blur(m, nx, ny, 2.6 * zz), rings = (f, v) => { const g = new Grid(W, H, cell, cell * 2); for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) g.v[j * g.nx + i] = i && j && i < g.nx - 1 && j < g.ny - 1 && i < nx && j < ny ? v - f[j * nx + i] : 1; return g.contours().filter(r => areaOf(r) > 160).map(r => simplifyRing(r, 1.4)); };
      const full = rings(f1, .5), core = rings(f2, .86); if (!full.length) return; const c = pal.land[col[a]], t = Q.in(.42, .62);
      bleed(washes, 'land', c, t, full, seed + a, 2.6); washes.push({ g: 'land', c, a: .42, p: full.concat(core).map(r => resample(r.concat([r[0]]), 7).map(q => [q[0] + 2 * noise2(q[0] / 30, q[1] / 30, ws + a), q[1] + 2 * noise2(q[0] / 30 + 5, q[1] / 30, ws + a)])), edge: .3 });
    });
  }
  if (!o.near) for (const e of chosen) if (e.c < 2 && pal.main && on('streets')) washes.push({ g: 'roads', c: pal.main, a: .8, w: Math.max(1.5, e.w - 1.8), line: 1, p: [e.p] });

  // ---- names and landmarks take their places
  const taken = [], name = q => (o.lang === 'fa' ? q.fa || q.n : o.lang === 'local' ? q.n : q.en || q.n) || '';
  const clash = (x0, y0, x1, y1, m) => taken.some(t => x0 < t[2] + m && x1 > t[0] - m && y0 < t[3] + m && y1 > t[1] - m);
  const fits = (x0, y0, x1, y1) => inside(x0, y0) && inside(x1, y0) && inside(x0, y1) && inside(x1, y1);
  const face = {}; for (const r in FACES) face[r] = Object.assign({ size: 1, look: 'ink' }, FACES[r], (o.fonts || {})[r]);
  const E = r => face[r].em * face[r].size / (r === 'title' ? 1.23 : .78);      // so that every font comes out the same height
  const measure = (t, s, k) => (o.measure ? o.measure(t, roleOf(k)) : t.length * .67 * face[roleOf(k)].em) * s;   // the page passes a real ruler
  // "District 7" is an office's name for a place, not a person's
  const office = /^(ناحیه|منطقه|شهرداری|محله|district|region|zone|sector|area)\s*[\d۰-۹]+$/i;
  const foreign = q => o.lang === 'en' && !q.en && RTL.test(q.n) ? 1 : 0;
  // What is hidden keeps its room among the names, so nothing else moves. Only the lines run on through it.
  const T = String(o.title || ''), titled = on('title'), edits = o.edits || {}, spots = [], moved = id => (edits[id] && edits[id].page) || null;
  let titleBox = null;
  const cs = Math.pow(z, .7) * (atlas ? 1.12 : 1), rose = o.compass && o.frame !== 'city', rosy = rose && on('compass'), cp = moved('compass|'), rx = cp ? Math.max(M + 70 * cs, Math.min(W - M - 70 * cs, cp[0] * W)) : W - M - 84 * cs, ry = cp ? Math.max(M + 74 * cs, Math.min(H - M - 74 * cs, cp[1] * H)) : M + 80 * cs;
  if (rosy) { spots.push({ id: 'compass|', kind: 'compass', t: '', x: rx, y: ry, q: [[rx - 70 * cs, ry - 72 * cs], [rx + 70 * cs, ry - 72 * cs], [rx + 70 * cs, ry + 72 * cs], [rx - 70 * cs, ry + 72 * cs]] }); }
  if (rose) { const b = [rx - 62 * cs, ry - 66 * cs, rx + 62 * cs, ry + 66 * cs]; taken.push([b[0] - 22 * cs, b[1], b[2] + 22 * cs, b[3] + 14 * cs]); if (rosy) block(arc(rx, ry, 64 * cs, 68 * cs, 0, 350, 26).map((q, i) => { const e = 1 + .16 * noise1(i * .8, es + 3); return [rx + (q[0] - rx) * e, ry + (q[1] - ry) * e]; })); }
  if (atlas || o.frame === 'paper') { const b = [W - M - 320 * z, H - M - 62 * zz, W - M, H - M]; taken.push(b); if (on('scale')) block([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]); }
  let ribbon = null;
  const quiet = mute; if (!titled) mute = true;
  if (T) {
    const s = 74 * Math.pow(z, .8) * Math.pow(u, .3) * E('title'), w = Math.max(measure(T, s, 'title'), s * 1.7), tp = o.frame === 'city' || o.frame === 'paper' ? null : moved('title|'), y = tp ? Math.max(M + s * 1.5, Math.min(H - M - s * .5, tp[1] * H)) : H - M - s * .82;
    titleBox = { x: M + s * .95 + w / 2, y, t: T, s, k: 'title' };
    if (tp) titleBox.x = Math.max(M + s * .8 + w / 2, Math.min(W - M - s * .8 - w / 2, tp[0] * W)); spots.push({ id: 'title|', kind: 'title', t: T, x: titleBox.x, y, fixed: o.frame === 'city' || o.frame === 'paper', q: [[titleBox.x - w / 2 - s * .3, y - s * .84], [titleBox.x + w / 2 + s * .3, y - s * .84], [titleBox.x + w / 2 + s * .3, y + s * .4], [titleBox.x - w / 2 - s * .3, y + s * .4]] });
    if (o.frame === 'city') { titleBox.x = W / 2; titleBox.y = H - 26 * zz; }
    else if (o.frame === 'paper') { const b = [M - 6.5, y - s * .86, M + s * .95 + w + s * .45, H - M + 6.5]; taken.push(b); for (const [e, wt] of [[0, 1.5], [5, .55]]) { add('frame', [[b[0], b[1] + e], [b[2] - e + 2, b[1] + e]], wt, { reach: 5000, calm: .35, press: 1, once: 1 }); add('frame', [[b[2] - e, b[1] + e - 2], [b[2] - e, b[3]]], wt, { reach: 5000, calm: .35, press: 1, once: 1 }); } block([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]); }
    else {                                        // a paper ribbon, with a pomegranate on it
      const h = s * 1.22, x0 = titleBox.x - w / 2 - s * .22, x1 = titleBox.x + w / 2 + s * .22, y0 = y - s * .84, y1 = y0 + h, t = s * .5, dy = h * .2, sag = s * .05, cx = (x0 + x1) / 2;
      const body = [[x0, y0], [cx, y0 + sag], [x1, y0], [x1, y1], [cx, y1 + sag], [x0, y1], [x0, y0]], tail = m => [[m > 0 ? x1 : x0, y0 + dy], [(m > 0 ? x1 : x0) + m * t, y0 + dy], [(m > 0 ? x1 : x0) + m * t * .62, (y0 + y1) / 2 + dy], [(m > 0 ? x1 : x0) + m * t, y1 + dy], [(m > 0 ? x1 : x0) - m * t * .5, y1 + dy], [(m > 0 ? x1 : x0) - m * t * .5, y1 + sag * .6]], fold = m => [[m > 0 ? x1 : x0, y1], [(m > 0 ? x1 : x0) - m * t * .5, y1 + sag * .6], [(m > 0 ? x1 : x0) - m * t * .5, y1 + dy]];
      const r = s * .19, fy = y0 - r * .72, ball = arc(cx, fy, r, r * .94, 100, 455, 18), crown = [[cx - r * .36, fy - r * .86], [cx - r * .5, fy - r * 1.42], [cx - r * .16, fy - r * 1.14], [cx, fy - r * 1.54], [cx + r * .18, fy - r * 1.14], [cx + r * .5, fy - r * 1.42], [cx + r * .36, fy - r * .86]];
      const leaf = (m, a, l) => { const go = (e, f) => [cx + m * (r * .8 + (Math.cos(a) * e - Math.sin(a) * f) * l), fy + r * .45 - (Math.sin(a) * e + Math.cos(a) * f) * l]; return [[go(0, 0), go(.3, .2), go(.7, .17), go(1, 0), go(.7, -.14), go(.3, -.17), go(0, 0)], [go(0, 0), go(.9, .01)]]; };
      const leaves = [leaf(1, .5, r * 2.3), leaf(1, -.02, r * 2.7), leaf(-1, .55, r * 2.4), leaf(-1, .02, r * 2.6)];
      ribbon = { body, tails: [tail(-1), tail(1)], folds: [fold(-1), fold(1)], ball, crown, leaves, r, s }; const pad = 6 * zz;
      taken.push([x0 - t, y0 - r * 2.6, x1 + t, y1 + dy]); block([[x0 - pad, y0 - pad], [x1 + pad, y0 - pad], [x1 + pad, y1 + pad], [x0 - pad, y1 + pad]]); for (const q of ribbon.tails) block([[Math.min(...q.map(e => e[0])) - pad, y0 + dy - pad], [Math.max(...q.map(e => e[0])) + pad, y0 + dy - pad], [Math.max(...q.map(e => e[0])) + pad, y1 + dy + pad], [Math.min(...q.map(e => e[0])) - pad, y1 + dy + pad]]); block(arc(cx, fy, r * 1.35, r * 1.75, 0, 340, 14)); for (const l of leaves) block(l[0]);
    }
  }
  mute = quiet; if (!titled && T) { titleBox = ribbon = null; spots.splice(spots.findIndex(q => q.id === 'title|'), 1); }

  // hatch a region (rings, even-odd) with strokes at one angle
  const hatch = (g, rings, ang, sp, w, ok, x) => {
    const [x0, y0, x1, y1] = bounds(rings[0]), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rr = Math.hypot(x1 - x0, y1 - y0) / 2 + 2, c = Math.cos(ang), s = Math.sin(ang);
    for (let t = -rr + R() * sp; t < rr; t += sp * R.in(.84, 1.16)) {
      const xs = [], ax = cx - c * rr - s * t, ay = cy - s * rr + c * t, bx = ax + c * rr * 2, by = ay + s * rr * 2;
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length], dp = (p[0] - ax) * -s + (p[1] - ay) * c, dq = (q[0] - ax) * -s + (q[1] - ay) * c;
        if ((dp > 0) !== (dq > 0)) { const f = dp / (dp - dq); xs.push((p[0] + (q[0] - p[0]) * f - ax) * c + (p[1] + (q[1] - p[1]) * f - ay) * s); }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = xs[i] + R.in(-.5, 1.1), b = xs[i + 1] + R.in(-1.1, .7); if (b - a < 1.6) continue;
        const p = resample([[ax + c * a, ay + s * a], [ax + c * b, ay + s * b]], 2);
        for (const e of ok ? cut(p, ok, 1.6) : [p]) add(g, [e[0], e[e.length - 1]], w, Object.assign({ once: 1, calm: .3, reach: 900 }, x));
      }
    }
  };
  const stand = (g, kind, x, y, size, w, extra) => {
    const Q = rng(seed + g + (x + ox).toFixed(0) + ',' + (y + oy).toFixed(0)), t = place(kind, x, y, size, Q), fine = Object.assign({ fine: 1, calm: .5, once: 1, reach: 400 }, extra);
    if (pal.stone) {
      wash('things', kind === 'cypress' ? '' : pal.paper, .9, [t.body], { sharp: 1 });
      for (const l of t.lines) { const e = l[l.length - 1], shut = dist(l[0], e) < size * .03, base = Math.abs(l[0][1] - e[1]) < size * .09 && l.length > 3; if (l.length > 3 && (shut || base) && areaOf(l) > size * size * .004) wash('things', kind === 'cypress' ? pal.tree : l.dome ? pal.dome : l.door ? pal.door : pal.stone, l.door ? .55 : .92, [soften(l, 42)], { sharp: 1 }); }
    }
    for (const l of t.lines) {
      const c = resample(soften(l, 42), 1.6), z = dist(l[0], l[l.length - 1]) < size * .02 && l.length > 4;
      if (z && c.every(q => seen(q[0], q[1]))) add(g, soften(l, 42), w, Object.assign({ z: 1 }, fine));
      else for (const e of cut(c, seen, Math.min(2, size * .06))) add(g, e, w, fine);
    }
    for (const h of t.h) hatch(g, [h], Q.pick([-1.05, -.8, -.62]), Math.max(2, size * .05) * su, w * .62, seen, extra);
    block(t.body);
  };

  // ---- names. Large enough to read, level wherever they can be, and each letter
  // keeps a little clear paper around it. Better ten names than thirty scraps.
  const tx = Math.pow(u, .3) * Math.pow(z, .86) * o.text * .78, fa = o.lang === 'fa', digits = n => (fa ? String(n).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]).replace('.', '٫') : String(n));
  const neat = t => t.replace(/\s*[(（][^)）]*[)）]?\s*/g, ' ').replace(/^(خیابان|بلوار|محله|شهرک(?= اکباتان))\s+/, '').replace(/\s+(Street|St\.?|Boulevard|Blvd\.?|Neighbou?rhood)$/i, '').replace(/\s+[-–—]\s+/g, ' ').replace(/\s+/g, ' ').trim();
  const fold2 = t => { if (t.length < 15) return [t]; let b = -1; for (let i = 0; i < t.length; i++) if (t[i] === ' ' && Math.abs(i - t.length / 2) < Math.abs(b - t.length / 2)) b = i; return b > 2 && b < t.length - 3 ? [t.slice(0, b), t.slice(b + 1)] : [t]; };
  const spotFor = (x, y, w, h, far, angs) => {     // try spots and angles, keep the clearest
    let best = null; const hw = w / 2, hh = h / 2;
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4, r = far * Math.sqrt(i / 34), X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r * .8;
      for (const g of angs) {
        const c = Math.cos(g), n = Math.sin(g), bx = Math.abs(c) * hw + Math.abs(n) * hh, by = Math.abs(n) * hw + Math.abs(c) * hh, b = [X - bx, Y - by, X + bx, Y + by];
        if (!fits(...b) || clash(...b, 2)) continue; let hit = 0, all = 0;
        for (let t = -hw; t <= hw; t += 6) for (let v = -hh * .7; v <= hh * .71; v += hh * .7) { all++; if (off(X + c * t - n * v, Y + n * t + c * v) < 2) hit++; }
        const bad = r / far * .9 + Math.abs(g) * .4 + 2.6 * hit / all; if (!best || bad < best.bad) best = { bad, x: X, y: Y, g, b };
      }
    }
    return best;
  };
  // Two languages share one drawing: a name takes the room of the longer of the two, and both stand on the same spot
  const pair = new Map(), also = (t, q) => { if (o.twin) pair.set(t, neat(q.en || '') || t); return t; }, both = (t, s, kind, w, n) => { if (!o.twin) return [w, n]; const e = pair.get(t) || t, ls = kind === 'street' || kind === 'peak' || kind === 'quarter' ? [e] : fold2(e); return [Math.max(w, Math.max(...ls.map(l => o.twin.measure(l, roleOf(kind)) * s * o.twin.size[roleOf(kind)] * (kind === 'quarter' ? .84 : 1))) + s * .2), Math.max(n, ls.length)]; };
  const soft = [];                                // where texture stops for a word
  // Put a name down. src: where on earth it belongs.
  const lay = (id, t, s, kind, x, y, g, tilt, src, c, x2) => {
    if (!/^#[0-9a-f]{3,6}$/i.test(c || '')) c = undefined;
    const lone = kind === 'street' || kind === 'peak' || kind === 'quarter', ls = lone ? [t] : fold2(t), [w, rows] = both(t, s, kind, Math.max(...ls.map(l => measure(l, s, kind))) + s * .2, ls.length), lf = face[roleOf(kind)], lh = lf.line, h = (rows - 1) * s * lh + s * lh * .97, cs2 = Math.cos(g), n = Math.sin(g), at = (a, b) => [x + cs2 * a - n * b, y + n * a + cs2 * b];
    const q = [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)]; soft.push(q); spots.push(Object.assign({ id, kind, t, x, y, turn: g * 180 / Math.PI, q }, x2));
    ls.forEach((l, i) => { const e = at(0, (i - (ls.length - 1) / 2) * s * lh + s * lf.mid); labels.push({ id, x: e[0], y: e[1], t: l, s, k: kind, c, r: g * 180 / Math.PI + (ls.length > 1 ? 0 : tilt), lon: src ? src[0] : undefined, lat: src ? src[1] : undefined }); });
    if (o.twin) { const e = pair.get(t) || t, r = roleOf(kind), l2 = lone ? [e] : fold2(e), s2 = s * o.twin.size[r] * (kind === 'quarter' ? .84 : 1), f2 = o.twin.face[r]; l2.forEach((l, i) => { const p = at(0, (i - (l2.length - 1) / 2) * s2 * f2.line + s2 * f2.mid); o.twin.labels.push({ id, x: p[0], y: p[1], t: l, s: s2, k: kind, c, f: r, r: g * 180 / Math.PI + (l2.length > 1 ? 0 : tilt) }); }); }
  };
  const NAMED = { street: 'streetNames', quarter: 'areaNames', place: 'placeNames', landmark: 'landmarkNames', peak: 'peaks' };
  const broad = [];                               // where the large names went, hidden or not
  const write = (t, q, s, kind, far, angs, limit, src, c) => {
    const ls = kind === 'street' || kind === 'peak' || kind === 'quarter' ? [t] : fold2(t), [w, rows] = both(t, s, kind, Math.max(...ls.map(l => measure(l, s, kind))) + s * .2, ls.length), lh = face[roleOf(kind)].line, f = spotFor(q[0], q[1], w, (rows - 1) * s * lh + s * lh * .97, far, angs); if (!f || f.bad > limit) return false;
    const tilt = ls.length > 1 ? 0 : R.in(-.8, .8) * st.loose, id = kind + '|' + t, e = edits[id] || {}; taken.push(f.b); if (kind === 'quarter') { const b = s * face[roleOf(kind)].mid; broad.push([f.x - Math.sin(f.g) * b, f.y + Math.cos(f.g) * b]); } if (e.hide || !on(NAMED[kind])) return true;
    let to = e.at ? P(e.at) : null; if (to && !inside(to[0], to[1])) to = null;    // moved by hand: it stays with that spot on the ground
    lay(id, e.t || t, s * (e.size || 1), kind, to ? to[0] : f.x, to ? to[1] : f.y, e.turn === undefined ? f.g : e.turn * Math.PI / 180, e.turn === undefined ? tilt : 0, src && src.at, e.c || c, { edited: !!edits[id], from: t }); return true;
  };
  // ---- landmarks. A building goes down together with its name, or not at all
  const key = t => neat(t).toLowerCase(), said = new Set([T.toLowerCase()]), marks = [];
  // your own names and marks come before anyone else's
  if (on('own')) for (const m of o.own || []) {
    const q = P(m.at); if (!inside(q[0], q[1])) continue; const kind = { area: 'quarter', street: 'street' }[m.k] || 'place', s = { quarter: 50, street: 21, place: 31 }[kind] * tx * E(roleOf(kind)) * (m.size || 1), sz = 46 * su * Math.pow(z, .9) * Math.pow(o.text, .5) * (m.icon === 'dot' ? .2 : 1) * (m.size || 1), y = m.icon ? q[1] + s * .78 + (m.icon === 'dot' ? sz * .9 : sz * .3) : q[1];
    if (m.icon && m.icon !== 'dot' && THINGS[m.icon]) { marks.push({ own: 1, kind: m.icon, x: q[0], y: q[1] + sz * .3, size: sz, at: m.at }); taken.push([q[0] - sz * .6, q[1] - sz * .8, q[0] + sz * .6, q[1] + sz * .33]); }
    if (m.icon === 'dot') { const r = sz * .62, ring = arc(q[0], q[1], r, r, 0, 350, 16); wash('things', pal.accent || pal.ink, .95, [ring], { sharp: 1 }); add('landmarks', ring, 1.5, { z: 1, fine: 1, calm: .3 }); block(ring); taken.push([q[0] - r, q[1] - r, q[0] + r, q[1] + r]); }
    if (m.t) { const w = measure(m.t, s, kind) / 2; taken.push([q[0] - w, y - s * .6, q[0] + w, y + s * .6]); lay('own|' + m.id, m.t, s, kind, q[0], y, (m.turn || 0) * Math.PI / 180, 0, m.at, m.c || (kind === 'quarter' ? pal.accent : undefined), { own: m.id, ax: q[0], ay: q[1] }); said.add(key(m.t)); }
    else { const r = sz * .6; spots.push({ id: 'own|' + m.id, own: m.id, kind, t: '', x: q[0], y: q[1], ax: q[0], ay: q[1], q: [[q[0] - r, q[1] - r], [q[0] + r, q[1] - r], [q[0] + r, q[1] + r], [q[0] - r, q[1] + r]] }); }
  }
  if (o.things && !part) {
    const size = 46 * su * Math.pow(z, .9) * Math.pow(o.text, .5), most = Math.round((4 + 9 * d) * Math.pow(A, .4) / u * more), used = new Set(), count = {};
    const pool = data.marks.concat(data.places.filter(p => p.n === 'بازار' && k < 260).map(p => Object.assign({}, p, { k: 'bazaar', n: 'بازار بزرگ' })));
    const fame = new Map(pool.map(m => [m, famous.findIndex(f => f[0].test(m.n) || f[0].test(m.en || ''))])), rank = m => (fame.get(m) < 0 ? 99 : fame.get(m)), dull = m => (/قبرستان|cemetery|metro|مترو/i.test(m.n + (m.en || '')) || KIND[m.k] === undefined && !THINGS[m.k] ? 9 : m.k === 'flag' || m.k === 'station' ? 4 : 0);
    for (const m of pool.sort((a, b) => rank(a) - rank(b) || dull(a) - dull(b) || b.s - a.s || (a.n < b.n ? -1 : 1))) {
      if (marks.length >= most) break; const q = P(m.at), f = fame.get(m), all = (m.n + ' ' + (m.en || '')).toLowerCase(); let kind = KIND[m.k] || m.k;
      if (k < 260 && (dull(m) === 9 || (k < 60 && f < 0 && dull(m)) || (f < 0 && m.s < (k < 60 ? 7 : 2))) || (foreign(m) && f < 0)) continue;
      if (f >= 0) { if (used.has('f' + f)) continue; kind = famous[f][1]; } else if (/tomb|mausoleum|imamzadeh|emamzadeh|آرامگاه|امامزاده|بقعه/.test(all)) kind = 'tomb'; else if (/sardar|gate\b|سردر|دروازه/.test(all)) kind = 'gate'; else if (/bazaar|بازار/.test(all)) kind = 'bazaar'; else if (/palace|کاخ/.test(all)) kind = 'palace';
      const t = also(f >= 0 && o.lang !== 'local' ? famous[f][fa ? 2 : 3] : neat(name(m)), f >= 0 ? { en: famous[f][3] } : m);
      if (!t || used.has(m.n) || !THINGS[kind] || (f < 0 && (count[kind] || 0) >= Math.max(2, Math.ceil(most / 6)))) continue;
      const great = GREAT.test(m.n + (m.fa || '')) && kind === 'mosque', s = size * (great ? 1.3 : { tower: 1.25, milad: k < 60 ? 1.45 : 1.9, azadi: 1.15, bazaar: .85, palace: .95, shams: 1.1, houses: .8, airport: .8, tabiat: 1.1, arcade: .8 }[kind] || 1), hw = { bazaar: .75, tabiat: .9, arcade: .85 }[kind] || .62, tall = { milad: 1.05, azadi: .75, tower: 1.05, cypress: 1 }[kind] || .72;
      // two great shrines side by side, as in Karbala: closer than the pen can draw them, so it moves them apart
      const twin = great && marks.find(m => m.great && Math.abs(m.x - q[0]) < s * 1.36 && Math.abs(m.y - s * .3 - q[1]) < s * .8); if (twin) { q[0] = twin.x + (q[0] < twin.x ? -1 : 1) * s * 1.36; q[1] = twin.y - s * .3; }
      const b = [q[0] - s * hw, q[1] + s * (.3 - tall), q[0] + s * hw, q[1] + s * .33]; if (!fits(...b) || clash(...b, 5 * u)) continue;
      const sz = (great ? 27 : 23) * tx * E('place'), deep = (fold2(t).length - 1) * sz * face.place.line / 2;      // two lines need more room under the building
      taken.push(b); if (o.labels && (t.length > 30 || said.has(key(t)) || !write(t, twin ? [q[0], b[1] - 13 * tx - deep] : [q[0], q[1] + s * .3 + 17 * tx + deep], sz, 'landmark', (great ? 44 : 26) * tx, [0], 5, m))) { taken.pop(); continue; }
      said.add(key(t)); used.add(m.n); if (f >= 0) used.add('f' + f); count[kind] = (count[kind] || 0) + 1; if (!(edits['landmark|' + t] || {}).bare) marks.push(Object.assign({}, m, { kind, great, x: q[0], y: q[1] + s * .3, size: s }));
    }
  }
  // summits: a surveyor's triangle, the name, and the height in metres
  const tops = [], summit = (x, y) => { const r = 6 * su * zz, tri = [[x - r, y + r * .7], [x, y - r], [x + r, y + r * .7], [x - r * .9, y + r * .75]]; owner = [x, y]; layer('peaks'); add('ground', tri, 1.1, { once: 1, calm: .3 }); block(arc(x, y, r * 1.9, r * 1.8, 0, 340, 10)); mute = false; owner = null; };
  for (const p of part ? [] : (data.peaks || []).map(p => Object.assign({}, p, { q: P(p.at) })).sort((a, b) => (b.ele || 0) - (a.ele || 0) || (a.n < b.n ? -1 : 1))) {
    if (tops.length >= Math.round(2 + 3 * d) * (o.near ? 20 : 1)) break;
    const [x, y] = p.q, r = 6 * su * zz; if (!p.n || !fits(x - 70 * tx, y - 12, x + 70 * tx, y + 34 * tx) || clash(x - r, y - r, x + r, y + r, 4) || tops.some(t => Math.abs(t.q[0] - x) < 170 * tx && Math.abs(t.q[1] - y) < 60 * tx)) continue;
    tops.push(p); taken.push([x - r - 1, y - r - 1, x + r + 1, y + r]); const tri = [[x - r, y + r * .7], [x, y - r], [x + r, y + r * .7], [x - r * .9, y + r * .75]];
    layer('peaks'); add('ground', tri, 1.1, { once: 1, calm: .3 }); wash('things', pal.accent && pal.stone && pal.land ? pal.accent : '', .8, [tri], { sharp: 1 }); block(arc(x, y, r * 1.9, r * 1.8, 0, 340, 10)); mute = false;
  }
  if (o.labels && !part) {
    const tier = { city: 0, town: 1, suburb: 2, quarter: 2, village: 3, neighbourhood: 3 }, level = [0, -.05, .05];
    const home = p => { const i = known.indexOf(p.n); return (i >= 0 ? 90 - i : 0) + (big.length && inRings(big, p.q[0], p.q[1]) ? 6 : 0) - (p.k === 'village' ? 3 : 0); };
    const places = data.places.map(p => Object.assign({}, p, { q: P(p.at), r: tier[p.k] === undefined ? 3 : tier[p.k] })).filter(p => name(p) && !office.test(name(p)) && inside(p.q[0], p.q[1])).sort((a, b) => foreign(a) - foreign(b) || (b.s || 0) + home(b) - (a.s || 0) - home(a) || a.r - b.r || b.pop - a.pop || (a.n < b.n ? -1 : 1));
    // two or three quarters, written large across the streets
    let huge = Math.round((1 + 2 * d) * Math.pow(A, .3)); const hugeS = (places.length > 14 ? 50 : 60) * tx * (fa ? 1 : .84) / Math.sqrt(Math.max(1, o.text)), anyKnown = places.some(p => known.includes(p.n));
    for (const p of places) {
      if (!huge) break; const t = also(neat(name(p)), p); if (!t || t.length > 11 || said.has(key(t)) || (anyKnown && !known.includes(p.n)) || (!tehran && p.k === 'village')) continue;
      if (broad.some(l => Math.hypot(l[0] - p.q[0], l[1] - p.q[1]) < 260 * z)) continue;
      if (!write(t, p.q, hugeS * E('area'), 'quarter', 60 * tx, [R.pick([-1, 1]) * R.in(.05, .16)], 2.4, p, pal.accent)) continue;
      said.add(key(t)); huge--;
    }
    for (const p of tops) { const m = Math.round(p.ele || 0), t = also(neat(name(p)) + (m ? ' ' + digits(m) : ''), { en: (p.en || name(p)) + (m ? ' ' + m : '') }); if (t.length < 27 && write(t, [p.q[0], p.q[1] + 22 * tx], 21 * tx * E('place'), 'peak', 30 * tx, [0], 5, p, pal.accent)) said.add(key(name(p))); }
    let left = Math.round((4 + 12 * d) * Math.pow(A, .5) / Math.max(1, o.text) / Math.pow(u, .5) * more);
    for (const p of places) { if (!left) break; const t = also(neat(name(p)), p); if (!t || t.length > 24 || said.has(key(t))) continue; if (write(t, p.q, [38, 33, 29, 26][p.r] * tx * E('place'), 'place', 44 * tx, level, 1.9, p)) { left--; said.add(key(t)); } }
    // street names lie along their street, in the ground beside it
    let few = Math.round((2 + 13 * d) * Math.pow(A, .4) / Math.max(1, o.text) / u * more), longest = {};
    for (const r of data.roads) { if (r.l || r.t || !name(r) || /کنارگذر|کندرو|تونل|tunnel/i.test(name(r))) continue; const t = neat(name(r)); if (!t || t.length > 20) continue; const p = line(r.p), L = lengthOf(p); if (!longest[t] || L > longest[t].L) longest[t] = { t, p, L, c: r.c, f: foreign(r) }; }
    if (o.near) {
      const cell = 700, by = new Map(); longest = {};
      for (const r of data.roads) { if (r.l || r.t || !name(r) || /کنارگذر|کندرو|تونل|tunnel/i.test(name(r))) continue; const t = neat(name(r)); if (!t || t.length > 20 || (r.en && neat(r.en).length > 26)) continue; also(t, r); const p = line(r.p), q = p[p.length >> 1], at = t + '|' + Math.floor(q[0] / cell) + ',' + Math.floor(q[1] / cell); if (!by.has(at)) by.set(at, { t, c: r.c, f: r.en ? 0 : 1, l: [] }); const e = by.get(at); e.l.push(p); e.c = Math.min(e.c, r.c); }
      for (const [at, e] of by) for (const p of chain(e.l, 50)) { const L = lengthOf(p); if (!longest[at] || L > longest[at].L) longest[at] = { t: e.t, p, L, c: e.c, f: e.f, at }; }
    }
    for (const e of Object.values(longest).sort((a, b) => a.f - b.f || a.c - b.c || b.L - a.L)) {
      if (!few) break; const s = (e.c < 4 ? 21 : 19.5) * tx * E('street'), w = measure(e.t, s, 'street'); if (said.has(e.at || key(e.t)) || e.L < w * (o.near ? .8 : .5)) continue;
      const q = resample(e.p, 4), i = Math.floor(q.length / 2), a = q[Math.max(0, i - 8)], b = q[Math.min(q.length - 1, i + 8)]; let g = Math.atan2(b[1] - a[1], b[0] - a[0]); if (g > Math.PI / 2) g -= Math.PI; if (g < -Math.PI / 2) g += Math.PI;
      if (Math.abs(g) > 1.2) continue; let done = false;    // nobody should have to turn the page to read it
      for (const side of R() < .5 ? [1, -1] : [-1, 1]) { const o2 = wide(e.c) / 2 + s * .52; if (!done && write(e.t, [q[i][0] - Math.sin(g) * o2 * side, q[i][1] + Math.cos(g) * o2 * side], s, 'street', 9 * tx, [g], 1.5, null)) { few--; said.add(e.at || key(e.t)); done = true; } }
    }
  }
  if (o.plan) return { w: W0, h: H0, chosen, single, marks, tops: tops.map(p => p.q), taken, soft, labels: labels.map(l => Object.assign(l, { f: roleOf(l.k) })), geo: { lat: V.lat, lon: V.lon, km: V.km, unitsPerKm: k, bend: wa, per: 240 * zb } };
  if (part) { const near1 = (x, y, r) => x > -r && y > -r && x < W + r && y < H + r, P1 = part.plan; for (const t of P1.taken) if (t[2] - ox > -60 && t[0] - ox < W + 60 && t[3] - oy > -60 && t[1] - oy < H + 60) taken.push([t[0] - ox, t[1] - oy, t[2] - ox, t[3] - oy]); for (const r of P1.soft) { const q = r.map(here); if (q.some(e => near1(e[0], e[1], 300))) soft.push(q); } for (const t of P1.tops) if (near1(t[0] - ox, t[1] - oy, 60)) summit(t[0] - ox, t[1] - oy); for (const m of P1.marks) { const [x, y] = here([m.x, m.y]); if (near1(x, y, m.size * 2)) marks.push(Object.assign({}, m, { x, y })); } }
  const softF = new Grid(W, H, 2, 60); for (const r of soft) softF.polygon([r], 1);
  const clear = (x, y) => softF.at(x, y) !== 1;

  for (const m of marks.sort((a, b) => b.y - a.y)) layer(m.own ? 'own' : 'landmarks'), (owner = part ? [m.x, m.y] : null), stand('landmarks', m.kind, m.x, m.y, m.size, .82, { a: m.at });
  owner = null;

  // ---- walls. The page is cut where the light changes: the wall on the south
  // and east of a street is pressed hard, the other is a thin line. A bazaar
  // is heavy on both sides, broken wherever an alley comes in.
  // What is smaller than the margin is seen whole by every window it reaches into, and drawn the same by all: one of them keeps it
  const whole = r => { if (!part) return null; const b = bounds(r); return b[2] - b[0] < part.m - 12 && b[3] - b[1] < part.m - 12 ? r[0] : null; };
  layer('streets'); const wall = (g, c, wt, isRoad) => {
    const q = resample(c, 2), n = q.length; let run = [q[0]], kind = -1;
    const flush = () => { if (run.length > 1) add(g, simplify(run, .45), kind === 2 ? 1.9 / Math.pow(u, .8) : kind === 1 ? wt * 1.32 : wt * .55, { reach: 420, calm: .42, press: kind ? 1 : 0 }); };
    for (let i = 1; i < n; i++) {
      const a = q[Math.max(0, i - 4)], b = q[Math.min(n - 1, i + 3)], L = dist(a, b) || 1; let nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
      if (isRoad(q[i][0] + nx * 1.6, q[i][1] + ny * 1.6)) { nx = -nx; ny = -ny; }        // n points away from the street
      const dd = nx * .72 + ny * .69, bz = bazF.at(q[i][0], q[i][1]) < 0, v = bz ? 2 : dd > (kind === 1 ? -.05 : .12) ? 1 : 0;
      if (v !== kind) { if (kind >= 0) flush(); run = [q[i - 1]]; kind = v; }
      run.push(q[i]);
    }
    flush();
  };
  const onStreet = (x, y) => off(x, y) < 0, see2 = (x, y) => seen(x, y) && clear(x, y);
  for (const c of roadF.contours()) {
    if (lengthOf(c) < 15 * u) continue;
    const loop = dist(c[0], c[c.length - 1]) < 1e-6; if (loop && areaOf(c) < 45 * u) continue;
    owner = loop ? whole(c) : null; const s = loop ? simplifyRing(c, .95 * st.smooth) : simplify(c, .95 * st.smooth), q = resample(s, 1.5);
    for (const p of cut(q, seen, o.frame === 'loose' ? 16 * u : 5)) wall('streets', simplify(p, .4), 1, onStreet);
  }
  owner = null;
  layer('alleys'); for (const e of single) for (const p of cut(resample(e.p, 2), (x, y) => seen(x, y) && off(x, y) > .3, 9 * u)) add('alleys', simplify(p, .5), .55, { reach: 200, calm: .5 });
  // trees along the avenues: Tehran's streets are lined, and the 1891 map puts
  // a dot for every one
  layer('trees'); if (o.trees && k > 90) for (const e of chosen) if (e.c < 4 && e.w > 6.4 * Math.pow(u, .8)) {
    const q = resample(e.p, 6.5 * su); for (let i = 1; i < q.length - 1; i++) { const a = q[i - 1], b = q[i + 1], L = dist(a, b) || 1; for (const sd of [1, -1]) { const m = (e.w / 2 - 1.9 * u) * sd, x = q[i][0] - (b[1] - a[1]) / L * m, y = q[i][1] + (b[0] - a[0]) / L * m; if (seen(x, y) && off(x, y) < -1.2 * u && off(x, y) > -2.9 * u && R() < .93) { if (part) grown.push([4, spot(x + ox), spot(y + oy)]); else add('streets', [[x - .35, y - .2], [x + .4, y + .25]], .95, { once: 1, calm: 0, dot: 1 }); } } }
  }

  // ---- gardens: a wall, and inside it hatched crowns, small rings, little c
  // marks, dots and ticks, thrown in unevenly
  const shore = chain(data.coast.map(line), 175), sea = seaOf(shore, W, H);
  const wets = data.water.map(line).filter(r => areaOf(r) > 26 * u), wet = new Grid(W, H, 2, 60); for (const r of wets) wet.polygon([r], 1);
  // islands: land inside the water
  const isles = (data.isles || []).map(line).filter(r => areaOf(r) > 14 * u), dry = r => isles.filter(h => inRings([r], h[0][0], h[0][1])); for (const h of isles) wet.polygon([h], 0);
  const amid = (x, y) => [[4, 0], [-4, 0], [0, 4], [0, -4]].every(q => wet.at(x + q[0], y + q[1]) === 1);   // where two pieces of one river meet there is no shore
  const builds = data.buildings.map(b => (Array.isArray(b[0][0]) ? b : [b]).map(line)).filter(b => areaOf(b[0]) > 34 * u && areaOf(b[0]) < 60000).sort((a, b) => areaOf(b[0]) - areaOf(a[0]));
  const built = new Grid(W, H, 2, 60); for (const b of builds) built.polygon([b[0]], 1);
  const gd = new Grid(W, H, 2, 60), greens = data.green.map(line).filter(r => areaOf(r) > 60 * u); for (const r of greens) gd.polygon([r], 1);
  if (pal.green) {
    for (const r of greens) if (on('parks')) spread(washes, 'green', pal.green, .85, [simplifyRing(r, 1.6)], seed + r.length, 1.9);
    layer('parks'); for (const r of data.graves.map(line)) if (areaOf(r) > 120) wash('green', pal.green, .4, [simplifyRing(r, 1.6)]);
    layer('water'); for (const r of wets) if (!mute) spread(washes, 'water', pal.water, .9, [r, ...dry(r)].map(q => simplifyRing(q, 1.2)), seed + r.length, 1.4);
    if (sea) { const f = new Grid(W, H, 3, 60); for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) f.v[j * f.nx + i] = i && j && i < f.nx - 1 && j < f.ny - 1 && sea.at(i * 3 - 60, j * 3 - 60) === 1 ? -1 : 1; const c = f.contours().filter(r => areaOf(r) > 80).map(r => simplifyRing(r, 1.4)); if (c.length) wash('water', pal.water, .7, c, { edge: .7 }); }
    layer('buildings'); if (pal.build) for (const b of builds.slice(0, 900)) wash('build', pal.build, .8, b.map(r => simplifyRing(r, 1.3)));
  }
  layer('trees'); if (o.trees) {
    const g = 'gardens', dots = [], ok = (x, y) => gd.at(x, y) === 1 && see2(x, y) && off(x, y) > 1.6 && wet.at(x, y) !== 1 && built.at(x, y) !== 1 && !(sea && sea.at(x, y) === 1);
    const cells = new Map(), cs = 8 * su, key = (i, j) => i * 4096 + j;
    const clearOf = (x, y, r) => { const i = Math.floor(x / cs), j = Math.floor(y / cs); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const q of cells.get(key(a, b)) || []) if (Math.hypot(q[0] - x, q[1] - y) < q[2] + r) return false; const c = key(i, j); if (!cells.has(c)) cells.set(c, []); cells.get(c).push([x, y, r]); return true; };
    let cover = 0; for (const v of gd.v) if (v) cover++; cover *= 4;
    const Q = rng(seed + 'garden'), cap = Math.min(5200 * A, cover / (17 * u)) * (.35 + .9 * d), crowns = [], tries = Math.min(90000 * A, cap * 22 * Math.max(1, W * H / Math.max(cover, 1) * .5)); let n = 0;
    for (let i = 0; i < tries && n < cap; i++) {
      const x = Q() * W, y = Q() * H; if (!ok(x, y)) continue;
      const clump = noise2((x + ox) / 24, (y + oy) / 24, ws + 77), z = Q(); let r;
      if (part) { const kind = z < .1 + .2 * Math.max(0, clump) && i < tries * .5 ? 0 : z < .42 ? 1 : z < .56 ? 2 : 3, X = spot(x + ox), Y = spot(y + oy); r = tuft(kind, X, Y, su).r; if ((kind === 0 && (!ok(x + r, y) || !ok(x - r, y) || !ok(x, y + r) || !ok(x, y - r))) || !clearOf(x, y, kind === 3 ? (1 - .35 * clump) * su : r + .6)) continue; grown.push([kind, X, Y]); n++; continue; }
      if (z < .1 + .2 * Math.max(0, clump) && i < tries * .5) {                         // a crown, hatched
        r = Q.in(2.5, 4.3) * su; if (!ok(x + r, y) || !ok(x - r, y) || !ok(x, y + r) || !ok(x, y - r) || !clearOf(x, y, r + .7)) continue;
        const tilt = Q.in(-.5, .5), e = Q.in(.68, .95), a0 = Q.in(0, 6), ring = Array.from({ length: 10 }, (_, j) => { const a = a0 + j * .7, X = Math.cos(a) * r, Y = Math.sin(a) * r * e * (1 + .08 * Math.sin(j * 2.3)); return [x + X * Math.cos(tilt) - Y * Math.sin(tilt), y + X * Math.sin(tilt) + Y * Math.cos(tilt)]; });
        crowns.push(ring); add(g, ring, .62, { fine: 1, once: 1, calm: .3 }); const m = r > 3.2 * su ? 3 : 2; for (let j = 0; j < m; j++) { const t = (j + 1) / (m + 1) * 2 - 1, h = Math.sqrt(1 - t * t) * r * .86 * e; add(g, [[x + t * r + h * .18, y - h], [x + t * r - h * .18, y + h]], .5, { once: 1, calm: .2 }); }
      } else if (z < .42) { r = Q.in(1, 1.7) * su; if (!clearOf(x, y, r + .6)) continue; const a0 = Q.in(0, 6), full = Q() < .5; add(g, Array.from({ length: 6 }, (_, j) => { const a = a0 + j * (full ? 1.15 : .75); return [x + Math.cos(a) * r, y + Math.sin(a) * r * .85]; }), .52, { fine: 1, once: 1, calm: .15 }); }
      else if (z < .56) { if (!clearOf(x, y, 1.7 * su)) continue; for (const e of [0, 1.7]) add(g, [[x + e * su, y - 1.4 * su], [x + (e + .3) * su, y + 1.2 * su]], .5, { once: 1, calm: .1 }); }
      else { if (!clearOf(x, y, (1 - .35 * clump) * su)) continue; add(g, [[x - .3, y - .15], [x + .35, y + .3]], Q.in(.6, 1.05), { once: 1, calm: 0, dot: 1 }); }
      n++;
    }
    if (crowns.length && !part) wash('trees', pal.tree, .75, crowns, { sharp: 1 });
    // a few cypresses stand up in pairs, as they do around Tabriz in 1538
    let pairs = Math.round(Math.min(9, cover / 9000) / u); for (let i = 0; i < 900 && pairs > 0; i++) { const x = Q() * W, y = Q() * H, s = 27 * su; if (!ok(x, y) || !ok(x + 6 * su, y) || !ok(x, y - s * .7) || clash(x - 9 * su, y - s, x + 14 * su, y, 4)) continue; taken.push([x - 9 * su, y - s, x + 14 * su, y]); for (const e of [0, 7.5]) { const X = x + e * su, S = s * Q.in(.85, 1.1), clr = arc(X, y - S * .52, S * .2, S * .56, 0, 360, 14); for (let j = strokes.length - 1; j >= 0 && strokes[j].g === g; j--) if (inRings([clr], strokes[j].p[0][0], strokes[j].p[0][1])) strokes.splice(j, 1); if (part) for (let j = grown.length - 1; j >= 0; j--) if (Math.abs(grown[j][1] - ox - X) < S && inRings([clr], grown[j][1] - ox, grown[j][2] - oy)) grown.splice(j, 1); stand('landmarks', 'cypress', X, y, S, .7); } pairs--; }
    layer('parks'); const inGarden = (x, y) => gd.at(x, y) === 1;
    for (const r of greens) for (const p of cut(resample(((owner = whole(r)), simplifyRing(r, 1.8 * st.smooth)), 1.6), (x, y) => see2(x, y) && off(x, y) > 1.8, 8)) wall('gardens', simplify(p, .4), .85, (x, y) => !inGarden(x, y));
    owner = null;
  }

  // ---- buildings of note: tight hatching, each at its own slant, the
  // courtyards left as paper
  layer('buildings'); for (const b of builds.slice(0, 900)) {
    if (part) { owner = whole(b[0]); R = rng(seed + 'b' + Math.round(b[0][0][0] + ox) + ',' + Math.round(b[0][0][1] + oy)); }
    const s = b.map(r => simplifyRing(r, 1.3)), c = areaOf(s[0]); if (s[0].length < 4) continue;
    const ok = (x, y) => see2(x, y) && off(x, y) > .8, vis = resample(s[0], 2); if (vis.filter(q => ok(q[0], q[1])).length < vis.length * .55) continue;
    let ax = 0, ay = 0, bl = 0; for (let i = 1; i < s[0].length; i++) { const L = dist(s[0][i - 1], s[0][i]); if (L > bl) { bl = L; ax = s[0][i][0] - s[0][i - 1][0]; ay = s[0][i][1] - s[0][i - 1][1]; } }
    const a = Math.atan2(ay, ax) + R.pick([-1, 1]) * R.in(.55, .95), rings = s.map(r => r.slice(0, -1));
    if (c > 60 * u) hatch('buildings', rings, a, (c > 900 ? 3.5 : 2.9) * Math.pow(u, .8), .52, ok); if (c > 700 && R() < .22) hatch('buildings', rings, a + 1.35, 3.6 * Math.pow(u, .8), .45, ok);
    const inB = (x, y) => inRings(rings, x, y); for (const r of s) for (const p of cut(resample(r, 1.6), ok, 4)) wall('buildings', simplify(p, .4), .8, (x, y) => !inB(x, y));
  }
  owner = null;
  layer('parks'); for (const r of data.graves.map(line)) {        // graveyards: rows of short dashes
    if (areaOf(r) < 120 * u) continue; const [x0, y0, x1, y1] = bounds(r); let row = 0;
    for (let y = Math.max(y0, 0); y < Math.min(y1, H); y += 4.6 * su, row++) for (let x = Math.max(x0, 0) + (row % 2) * 4; x < Math.min(x1, W); x += R.in(7, 9.5) * su) if (inRings([r], x, y) && inRings([r], x + 4, y) && see2(x, y) && off(x, y) > 2) add('gardens', [[x, y], [x + R.in(3, 4.6) * su, y + R.in(-.4, .4)]], .55, { once: 1, calm: .2 });
    for (const p of cut(resample(simplifyRing(r, 1.8), 1.6), (x, y) => see2(x, y) && off(x, y) > 1.8, 8)) add('gardens', simplify(p, .4), .6, { calm: .4 });
  }

  // ---- water: short broken dashes
  layer('water'); const under = (x, y) => see2(x, y) && off(x, y) > .6;
  for (const r of wets) {
    if (part) { owner = whole(r); R = rng(seed + 'w' + Math.round(r[0][0] + ox) + ',' + Math.round(r[0][1] + oy)); }
    const holes = dry(r), body = [r, ...holes].map(q => (q.length > 300 ? simplifyRing(q, 1) : q));
    for (const q of [r, ...holes]) for (const c of cut(resample(simplifyRing(q, 1.3 * st.smooth), 2), (x, y) => under(x, y) && !amid(x, y), 5)) add('water', simplify(c, .4), .85, { calm: .5 });
    const [x0, y0, x1, y1] = bounds(r); let row = 0; if (areaOf(r) < 60 * u) continue;
    for (let y = Math.max(y0, 0) + 3; y < Math.min(y1, H); y += 3.7 * su, row++) for (let x = Math.max(x0, 0) + R.in(0, 6); x < Math.min(x1, W);) { const L = R.in(3.5, 8) * su; if (inRings(body, x - 1.5, y) && inRings(body, x + L + 1.5, y) && under(x, y) && under(x + L, y)) add('water', [[x, y], [x + L, y + R.in(-.3, .3)]], .5, { once: 1, calm: .25 }); x += L + R.in(2.2, 4.5) * su; }
  }
  owner = null;
  if (sea) {
    // From the 1570s nearly every engraver marked the wet side of a coast with
    // short level strokes; far out, the sea is left alone but for a few waves.
    for (const c of shore) for (const p of cut(resample(simplify(c, 1.4 * st.smooth), 2), under, 8)) add('coast', simplify(p, .4), 1.35, { calm: .55 });
    for (let y = M; y < H - M; y += 4.1 * su) {
      let prev = false; const row = [];
      for (let x = 0; x <= W; x += 2) { const w = sea.at(x, y) === 1; if (w !== prev) row.push([x, w]); prev = w; }
      for (const [x, on] of row) { if (Math.abs(x) < 3) continue; const L = (6 + 15 * (.5 + .5 * noise2(x / 60, y / 26, ws + 3)) + R.in(-3, 4)) * su, x0 = on ? x + .5 : x - L, x1 = on ? x + L : x - .5; for (const e of cut(resample([[x0, y], [x1, y + R.in(-.4, .4)]], 1.5), (a, b) => sea.at(a, b) === 1 && under(a, b), 2.5)) add('coast', [e[0], e[e.length - 1]], .5, { once: 1, calm: .25 }); }
    }
    const open = (x, y) => sea.at(x, y) === 1 && under(x, y), spots = [];
    for (let i = 0; i < 700 && spots.length < 15 / u; i++) { const x = R.in(0, W), y = R.in(0, H); if (spots.some(q => dist(q, [x, y]) < 95 * u) || ![[0, 0], [-42, 0], [42, 0], [0, -34], [0, 34]].every(q => open(x + q[0], y + q[1]))) continue; spots.push([x, y]); const n = 1 + Math.floor(R() * 3); for (let j = 0; j < n; j++) { const s = R.in(6, 13) * su, X = x + R.in(-8, 8), Y = y + j * 5.5 * su; add('water', resample(soften([[X - s, Y], [X - s * .5, Y - s * .2], [X, Y + s * .06], [X + s * .55, Y - s * .17], [X + s, Y + s * .04]], 170), 1.6), .62, { once: 1, fine: 1, calm: .4 }); } }
  }
  const rivers = { river: [], canal: [], stream: [] }; for (const r of data.rivers) (rivers[r.k] || rivers.stream).push(line(r.p));
  for (const kind of ['river', 'canal', 'stream']) {
    if (kind === 'stream' && d < .3) continue;
    for (const c of chain(rivers[kind], 100)) { if (lengthOf(c) < 34 * u) continue; const s = resample(soften(simplify(c, 1.9 * st.smooth), 80), 2), ok = (x, y) => under(x, y) && wet.at(x, y) !== 1 && gd.at(x, y) !== 1; for (const p of cut(s, ok, 8)) add('water', p, kind === 'stream' ? .55 : .95, { reach: 120 }); }
  }

  // ---- the city limits: a long dash and a dot, as on the plan of 1891
  layer('limits'); if (o.frame !== 'city' && V.km > 12) for (const r of big) {
    const see = (x, y) => see2(x, y) && off(x, y) > 1.5; if (pal.limit && !mute) washes.push({ g: 'limit', c: pal.limit, a: .32, w: 7 * zz, line: 1, p: [resample(r, 9)] });
    const q = resample(r, 2.2 * zz); for (let i = 0; i + 9 < q.length; i += 9) { if (see(...q[i]) && see(...q[i + 5])) add('limits', q.slice(i, i + 6), 1.15, { once: 1, calm: .3 }); if (see(...q[i + 7])) add('limits', [[q[i + 7][0] - .4, q[i + 7][1]], [q[i + 7][0] + .5, q[i + 7][1] + .2]], 1.5, { once: 1, calm: 0, dot: 1 }); }
  }

  // ---- the ground. Short strokes run downhill, closer and heavier where it is
  // steeper, and heavier again on the side away from the light. Level ground
  // and the ridge itself are left white. (Lehmann, 1799.)
  layer('hills'); if (data.relief && data.relief.h) {
    const g = data.relief, cell = (g.e - g.w) * kx / (g.nx - 1), at = (i, j) => g.h[Math.max(0, Math.min(g.ny - 1, j)) * g.nx + Math.max(0, Math.min(g.nx - 1, i))];
    const gradAt = (x, y) => { const lon = V.lon + (x + ox - W0 / 2) / (kx * k), lat = V.lat - (y + oy - H0 / 2) / (111.2 * k), fi = (lon - g.w) / (g.e - g.w) * (g.nx - 1), fj = (g.n - lat) / (g.n - g.s) * (g.ny - 1), i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j; if (i < 0 || j < 0 || i > g.nx - 2 || j > g.ny - 2) return [0, 0]; const G = (p, q) => [(at(p + 1, q) - at(p - 1, q)) / (2000 * cell), (at(p, q + 1) - at(p, q - 1)) / (2000 * cell)], A = G(i, j), B = G(i + 1, j), C = G(i, j + 1), D = G(i + 1, j + 1); return [0, 1].map(m => (A[m] * (1 - a) + B[m] * a) * (1 - b) + (C[m] * (1 - a) + D[m] * a) * b); };
    const Q = rng(seed + 'ground'), nr = new Grid(W, H, 1.5, 60).fill(99), t0 = .19, open = (x, y) => see2(x, y) && off(x, y) > 3 && gd.at(x, y) !== 1 && built.at(x, y) !== 1 && wet.at(x, y) !== 1; let n = 0; const cap = 3800 / u * (.45 + d) * A;
    if (pal.hill && !part) for (const [lim, c, a, dark] of [[t0 * .9, pal.hill, .6, 0], [.36, pal.hill2, .3, 1]]) {
      if (!c) continue; const f = new Grid(W, H, 6, 60);
      for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) { const v = gradAt(i * 6 - 60, j * 6 - 60), m = Math.hypot(v[0], v[1]); f.v[j * f.nx + i] = i && j && i < f.nx - 1 && j < f.ny - 1 ? lim - m * (dark ? .55 - .45 * (v[0] * .7 + v[1] * .7) / (m || 1) : 1) : 1; }
      const r = f.contours().filter(r => areaOf(r) > 260); if (r.length && !mute) bleed(washes, 'hill', c, a, r.map(e => simplifyRing(e, 2)), seed + dark, 3.4);
    }
    for (let y = M; y < H; y += 4.5 * su) for (let x = M; x < W; x += 3.1 * su) {
      if (n > cap) break; const px = x + Q.in(-1.5, 1.5) * su, py = y + Q.in(-2.2, 2.2) * su, v = gradAt(px, py), m = Math.hypot(v[0], v[1]); if (m < t0 || !open(px, py)) continue;
      const steep = Math.min(1, (m - t0) / .55), shade = .5 - .5 * (v[0] * .7 + v[1] * .7) / m * -1, sp = (5.6 - 3.1 * steep - 1.1 * shade) * su; if (nr.at(px, py) < sp) continue;
      const p = [[px, py]], L = (5 + 9 * steep) * su * Q.in(.75, 1.2); let X = px, Y = py;
      for (let e = 0; e < L; e += 1.8) { const w = gradAt(X, Y), l = Math.hypot(w[0], w[1]); if (l < t0 * .7) break; X -= w[0] / l * 1.8; Y -= w[1] / l * 1.8; if (!open(X, Y)) break; p.push([X, Y]); }
      if (p.length < 3) continue; nr.brush(p, 0, 8); add('ground', simplify(p, .3), .42 + .62 * shade * (.4 + .6 * steep), { once: 1, calm: .3, fine: 1 }); n++;
    }
  }

  // ---- rail: one line, short ticks
  layer('rail'); for (const c of chain(data.rail.map(line), 40)) {
    if (lengthOf(c) < 60 * u) continue; const s = resample(simplify(c, 1.8), 2);
    for (const p of cut(s, (x, y) => under(x, y) && near.at(x, y) > -gap * .5, 24 * u)) { add('rail', simplify(p, .4), .62, { calm: .5 }); near.brush(p, gap * .5 + 5, 1); const e = Math.round(5.5 * u); for (let i = 3; i < p.length - 3; i += e) { const a = p[i - 1], b = p[i + 1], l = dist(a, b) || 1, nx = -(b[1] - a[1]) / l * 3 * su, ny = (b[0] - a[0]) / l * 3 * su; add('rail', [[p[i][0] - nx, p[i][1] - ny], [p[i][0] + nx, p[i][1] + ny]], .5, { once: 1, calm: .2 }); } }
  }

  // ---- the frame: ruled with a ruler, a thin line inside a heavy one
  layer('title'); if (ribbon) {
    const b = ribbon, f = { reach: 900, calm: .4, once: 1 }, g = 'compass'; for (const t of b.tails) { wash('title', pal.ribbon && pal.band ? pal.band : pal.ribbon, .8, [t], { sharp: 1 }); add(g, t, 1.25, f); } for (const t of b.folds) { hatch(g, [t], .2, 2.3 * zz, .8); add(g, t.concat([t[0]]), 1.1, f); }
    wash('title', pal.ribbon && pal.land ? pal.ribbon : pal.stone, 1, [b.body], { sharp: 1 }); add(g, soften(b.body, 60), 1.7, Object.assign({ z: 1, press: 1 }, f));
    for (const l of b.leaves) { wash('title', pal.leaf, .85, [l[0]]); add(g, soften(l[0], 90), .9, f); add(g, l[1], .6, f); } wash('title', pal.fruit || pal.leaf, .9, [b.ball], {}); wash('title', pal.fruit || pal.leaf, .9, [b.crown], {});
    add(g, b.ball, 1.25, f); add(g, b.crown, 1.05, f); hatch(g, [arc((b.body[0][0] + b.body[2][0]) / 2, b.ball.reduce((a, q) => a + q[1], 0) / b.ball.length, b.r * .86, b.r * .84, -72, 72, 10)], -.95, 2.9 * zz, .55);
  }
  layer('frame'); const rule = (e, w) => { const c = [[e, e], [W - e, e], [W - e, H - e], [e, H - e]]; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], l = dist(a, b), t = 2.2 * st.loose, n = [(b[0] - a[0]) / l * t * R(), (b[1] - a[1]) / l * t * R()]; add('frame', [[a[0] - n[0], a[1] - n[1]], [b[0] + n[0], b[1] + n[1]]], w, { reach: 5000, calm: .3, press: 1, once: 1 }); } };
  if (atlas) {                                    // four rules, and between them the barred border of an old atlas
    const e0 = M - 32 * zz, e1 = M - 24 * zz, e2 = M - 11 * zz, e3 = M - 5 * zz; rule(e0, 2.7); rule(e1, .7); rule(e2, .7); rule(e3, 1.35);
    for (const [len, at] of [[W, (a, b) => [a, b]], [W, (a, b) => [a, H - b]], [H, (a, b) => [b, a]], [H, (a, b) => [W - b, a]]]) {
      const L = len - 2 * e2, n = Math.max(3, Math.round(L / (40 * zz) / 2) * 2 + 1), w = L / n;
      for (let i = 0; i < n; i++) { const a = e2 + i * w, b = a + w; if (i) add('frame', [at(a, e1), at(a, e2)], .8, { once: 1, calm: .2 }); if (i % 2) continue; wash('frame', pal.band || pal.leaf, .85, [[at(a, e1), at(b, e1), at(b, e2), at(a, e2)]], { sharp: 1, free: 1 }); if (!pal.land) for (let j = 1; j < 5; j++) { const v = e1 + (e2 - e1) * j / 5; add('frame', [at(a + 1 + R() * 2, v), at(b - 1 - R() * 2, v)], .72, { once: 1, calm: .2, reach: 900 }); } }
    }
    for (const x of [(e1 + e2) / 2, W - (e1 + e2) / 2]) for (const y of [(e1 + e2) / 2, H - (e1 + e2) / 2]) { const r = (e2 - e1) * .36; add('frame', arc(x, y, r, r, 0, 370, 12), .85, { once: 1, fine: 1, calm: .2 }); add('frame', [[x - .4, y], [x + .4, y]], 1.4, { once: 1, dot: 1, calm: 0 }); wash('frame', pal.main || pal.stone, 1, [arc(x, y, r, r, 0, 345, 12)], { sharp: 1, free: 1 }); }
  }
  if (o.frame === 'paper') for (const [e, w] of [[M - 14, 2.6], [M - 6.5, .6]]) { const c = [[e, e], [W - e, e], [W - e, H - e], [e, H - e]]; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], l = dist(a, b), t = 2.4 * st.loose, n = [(b[0] - a[0]) / l * t * R(), (b[1] - a[1]) / l * t * R()]; add('frame', [[a[0] - n[0], a[1] - n[1]], [b[0] + n[0], b[1] + n[1]]], w, { reach: 5000, calm: .35, press: 1, once: 1 }); } }
  else if (o.frame === 'city') for (const r of big) {            // the city wall, with its round towers
    add('wall', r, 1.9, { z: 1, reach: 420, calm: .5, press: 1 }); const q = resample(r, 27 * su);
    for (let i = 1; i < q.length - 1; i++) { const a = q[i - 1], b = q[i + 1], L = dist(a, b) || 1, t = Math.atan2(b[1] - a[1], b[0] - a[0]), s = inRings([r], q[i][0] - (b[1] - a[1]) / L * 5, q[i][1] + (b[0] - a[0]) / L * 5) ? -1 : 1; add('wall', Array.from({ length: 7 }, (_, j) => { const e = t + s * Math.PI * j / 6; return [q[i][0] + Math.cos(e) * 5 * su, q[i][1] + Math.sin(e) * 5 * su]; }), .8, { fine: 1, once: 1, calm: .3 }); }
  }
  mute = false; if (rosy) {                                     // a star of four points, each half hatched to its own weight
    const A2 = R.in(-.02, .02), rot = (r, a) => [rx + Math.sin(a + A2) * r * cs, ry - Math.cos(a + A2) * r * cs];
    if (atlas) { wash('things', pal.stone, .8, [arc(rx, ry, 31 * cs, 31 * cs, 0, 350, 24)]); add('compass', arc(rx, ry, 31 * cs, 31 * cs, 20, 385, 30), .9, { once: 1, calm: .3, reach: 900 }); add('compass', arc(rx, ry, 27 * cs, 27 * cs, 200, 565, 30), .5, { once: 1, calm: .3, reach: 900 }); for (let i = 0; i < 4; i++) { const a = (i + .5) * Math.PI / 2, t = rot(29, a), l = rot(8, a - .8), r = rot(8, a + .8); add('compass', [l, t, r], .7, { once: 1, calm: .2, fine: 1 }); hatch('compass', [[[rx, ry], t, r]], a - .4, 2.4 * zz, .5); } }
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, tip = rot(i % 2 ? 46 : 54, a), l = rot(11, a - Math.PI / 4), r = rot(11, a + Math.PI / 4), c = [rx, ry];
      add('compass', [l, tip, r], .8, { once: 1, calm: .25, fine: 1 }); add('compass', [tip, c], .6, { once: 1, calm: .2 });
      wash('things', pal.band || pal.dome, .9, [[c, tip, r]], { sharp: 1 }); wash('things', pal.stone, 1, [[c, l, tip]], { sharp: 1 }); hatch('compass', [[c, l, tip]], a - .9, 2.9 * su, .42); hatch('compass', [[c, tip, r]], a - .55, 1.9 * su, .62);
    }
    const L = o.lang === 'fa' ? ['شمال', 'مشرق', 'جنوب', 'مغرب'] : ['N', 'E', 'S', 'W']; L.forEach((t, i) => { const q = rot((i % 2 ? 58 : 65) + (o.lang === 'fa' && i % 2 ? 9 : 0), i * Math.PI / 2); labels.push({ x: q[0], y: q[1] + 6 * cs, t, s: 20 * cs * face.place.em * Math.min(1.3, o.text), k: 'compass', r: R.in(-4, 4) }); });
  }
  // ---- a scale bar, in whole kilometres or tidy fractions of one
  layer('scale'); if ((o.frame === 'paper' || atlas) && !mute) {
    const nice = [10, 5, 2, 1, .5, .2, .1].find(v => v * k * 3 < 240 * z) || .1, step = nice * k, unit = fa ? 'کیلومتر' : 'km', us = 19 * face.place.em * Math.pow(z, .8), uw = measure(unit, us, 'scale'), x0 = W - M - step * 3 - uw - 24 * zz, y0 = H - M - 27 * zz, ls = 19 * face.place.em * Math.pow(z, .8), th = 4.8 * zz, bx = [x0 - 16 * zz, y0 - ls * 1.5, W - M + 2, H - M + 2];
    for (let i = strokes.length - 1; i >= 0; i--) { const s = strokes[i]; if (s.g !== 'frame' && s.g !== 'compass' && s.p.some(q => q[0] > bx[0] && q[1] > bx[1] && q[0] < bx[2] && q[1] < bx[3])) strokes.splice(i, 1); }
    for (let i = labels.length - 1; i >= 0; i--) if (labels[i].x > x0 - 60 * z && labels[i].y > bx[1] - 4 && labels[i].k !== 'title') labels.splice(i, 1);
    wash('title', pal.stone, .85, [[[bx[0], bx[1]], [bx[2], bx[1]], [bx[2], bx[3]], [bx[0], bx[3]]]], {});
    labels.push({ x: x0 + step * 3 + 9 * zz + uw / 2, y: y0 + th + us * .34, t: unit, s: us, k: 'scale', r: 0 });
    for (const y of [0, th, th * 2]) add('frame', [[x0, y0 + y], [x0 + step * 3, y0 + y]], .7, { reach: 5000, once: 1, calm: .2 });
    for (let i = 0; i <= 3; i++) {
      add('frame', [[x0 + step * i, y0 - 2], [x0 + step * i, y0 + th * 2 + 2]], .8, { once: 1, calm: .2 }); labels.push({ x: x0 + step * i, y: y0 - 6 * zz, t: digits(Math.round(nice * i * 10) / 10), s: ls, k: 'scale', r: 0 });
      if (i < 3) { const b = rect(x0 + step * i, y0 + (i % 2 ? th : 0), x0 + step * (i + 1), y0 + (i % 2 ? th * 2 : th)).slice(0, 4); hatch('frame', [b], -1.1, 2.1 * zz, .55); wash('title', pal.band || pal.leaf, .8, [b], { sharp: 1 }); }
    }
  }
  if (titleBox) labels.push(Object.assign({ r: R.in(-1.2, 1.2) * st.loose }, titleBox));
  if (o.credit) labels.push({ x: W - (atlas ? 24 : 34) * zz, y: H - (atlas ? 7 : 12) * zz, t: '© OpenStreetMap contributors', s: (atlas ? 12 : 13) * z * 1.05 * face.place.em, k: 'credit', r: 0, right: 1 });

  // Names are not typed. The page hands over the shape of each word in the font
  // you chose, and the same hand that drew the streets draws it.
  for (const l of labels) { l.f = roleOf(l.k); const d = o.glyphs && o.glyphs(l.t, l.f); if (d) { l.d = d; if (l.right) l.ox = -measure(l.t, .5, l.k); } }

  mute = false; if (pal.stain && on('stains')) {                                // an old sheet has been folded and has met tea
    const Q = rng(seed + 'paper'), old = []; for (let i = 0; i < 6; i++) { const x = Q.pick([Q.in(0, .16), Q.in(.84, 1)]) * W, y = Q() * H, r = Q.in(60, 170) * z; old.push({ g: 'paper', c: pal.stain, a: Q.in(.05, .1), free: 1, edge: .5, p: [Array.from({ length: 30 }, (_, j) => { const a = j * Math.PI / 15, e = r * (1 + .22 * noise1(j * .5, es + i * 9)); return [x + Math.cos(a) * e, y + Math.sin(a) * e * .8]; })] }); }
    for (const f of [1 / 3, 2 / 3]) old.push({ g: 'fold', c: pal.stain, a: .16, w: 1.6 * zz, line: 1, free: 1, p: [[[W * f, 0], [W * f + 1, H]]] }); old.push({ g: 'fold', c: pal.stain, a: .16, w: 1.6 * zz, line: 1, free: 1, p: [[[0, H / 2], [W, H / 2 + 1]]] }); washes.push(...old);
  }
  const WET = ['paper', 'frame', 'land', 'hill', 'limit', 'green', 'trees', 'water', 'build', 'roads', 'things', 'title', 'fold']; washes.forEach((w, i) => { w.i = i; }); washes.sort((a, b) => WET.indexOf(a.g) - WET.indexOf(b.g) || a.i - b.i); for (const w of washes) delete w.i;
  let clip = [[M - 5 * zz, M - 5 * zz], [W - M + 5 * zz, M - 5 * zz], [W - M + 5 * zz, H - M + 5 * zz], [M - 5 * zz, H - M + 5 * zz]];
  if (o.frame === 'city') clip = big[0] || clip; else if (o.frame === 'loose') clip = Array.from({ length: 120 }, (_, i) => { const a = i * Math.PI / 60; let r = 20; while (r < W + H && inside(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r)) r += 4; return [W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r]; });

  mute = false; strokes.sort((a, b) => LAYERS.indexOf(a.g) - LAYERS.indexOf(b.g));
  return { kind: 'map', w: W, h: H, unit: Math.pow(u, .35), seed, style: o.style || {}, strokes, labels, washes, clip, grown, fonts: face, palette: { ink: pal.ink, paper: pal.paper, halo: pal.halo },
    geo: { lat: V.lat, lon: V.lon, km: V.km, unitsPerKm: k, bend: wa, per: 240 * z, inset: M, project: (lon, lat) => P([lon, lat]), unproject: back }, spots };
}

// ================================================================ a picture
// No model and no training set. This is what an eye does before a hand moves:
// find where light turns to dark, follow it, decide what matters.

function blur(src, w, h, sg) {
  const r = Math.max(1, Math.ceil(sg * 2.6)), k = new Float32Array(r + 1); let s = 0;
  for (let i = 0; i <= r; i++) { k[i] = Math.exp(-i * i / (2 * sg * sg)); s += i ? 2 * k[i] : k[i]; }
  for (let i = 0; i <= r; i++) k[i] /= s;
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = src[y * w + x] * k[0];
    for (let i = 1; i <= r; i++) v += k[i] * (src[y * w + (x - i < 0 ? 0 : x - i)] + src[y * w + (x + i >= w ? w - 1 : x + i)]);
    t[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = t[y * w + x] * k[0];
    for (let i = 1; i <= r; i++) v += k[i] * (t[(y - i < 0 ? 0 : y - i) * w + x] + t[(y + i >= h ? h - 1 : y + i) * w + x]);
    o[y * w + x] = v;
  }
  return o;
}

// Flatten texture, keep edges (a small bilateral filter).
function calm(src, w, h, sr) {
  const o = new Float32Array(w * h), R = 3, g = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R + 1) g.push([i, j, Math.exp(-(i * i + j * j) / 8)]);
  const lut = new Float32Array(256); for (let i = 0; i < 256; i++) lut[i] = Math.exp(-(i / 255) * (i / 255) / (2 * sr * sr));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = src[y * w + x]; let s = 0, n = 0;
    for (const [i, j, a] of g) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const v = src[Y * w + X], q = a * lut[Math.min(255, Math.abs(v - c) * 255) | 0]; s += v * q; n += q; }
    o[y * w + x] = s / n;
  }
  return o;
}

// Coherent lines: difference of Gaussians across the edge, then averaged
// along it (Kang, Lee & Chui 2007). The flow field comes from the smoothed
// structure tensor (Kyprianidis & Doellner 2008).
function edges(L, w, h, sigma, tauPhi) {
  const n = w * h, gx = new Float32Array(n), gy = new Float32Array(n);
  const at = (x, y) => L[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + (x < 0 ? 0 : x >= w ? w - 1 : x)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x + 1, y - 1), d = at(x - 1, y), e = at(x + 1, y), f = at(x - 1, y + 1), g = at(x, y + 1), i = at(x + 1, y + 1);
    gx[y * w + x] = (c + 2 * e + i - a - 2 * d - f) / 4; gy[y * w + x] = (f + 2 * g + i - a - 2 * b - c) / 4;
  }
  const E = new Float32Array(n), Fm = new Float32Array(n), G = new Float32Array(n);
  for (let i = 0; i < n; i++) { E[i] = gx[i] * gx[i]; Fm[i] = gx[i] * gy[i]; G[i] = gy[i] * gy[i]; }
  const Es = blur(E, w, h, sigma * 2.2), Fs = blur(Fm, w, h, sigma * 2.2), Gs = blur(G, w, h, sigma * 2.2);
  const tx = new Float32Array(n), ty = new Float32Array(n), D = new Float32Array(n);
  const sample = (A, x, y) => {
    x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, q = j * w + i;
    return (A[q] * (1 - fx) + A[q + 1] * fx) * (1 - fy) + (A[q + w] * (1 - fx) + A[q + w + 1] * fx) * fy;
  };
  const sc = sigma, ss = sigma * 1.6, T = Math.ceil(ss * 2.4), kc = [], ks = []; let nc = 0, ns = 0;
  for (let i = 0; i <= T; i++) { kc[i] = Math.exp(-i * i / (2 * sc * sc)); ks[i] = Math.exp(-i * i / (2 * ss * ss)); nc += i ? 2 * kc[i] : kc[i]; ns += i ? 2 * ks[i] : ks[i]; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = Es[i], b = Fs[i], c = Gs[i], l = (a + c + Math.sqrt((a - c) * (a - c) + 4 * b * b)) / 2;
    let vx = l - a, vy = -b; const m = Math.hypot(vx, vy);           // eigenvector along the edge
    if (m < 1e-9) { vx = a > c ? 0 : 1; vy = a > c ? 1 : 0; } else { vx /= m; vy /= m; }
    tx[i] = vx; ty[i] = vy;
    let C = L[i] * kc[0], S = L[i] * ks[0];
    for (let k = 1; k <= T; k++) { const v = sample(L, x - vy * k, y + vx * k) + sample(L, x + vy * k, y - vx * k); C += v * kc[k]; S += v * ks[k]; }
    D[i] = C / nc - tauPhi * S / ns;
  }
  const O = new Float32Array(n), sm = sigma * 2.6, N = Math.ceil(sm * 2), km = []; for (let i = 0; i <= N; i++) km[i] = Math.exp(-i * i / (2 * sm * sm));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = D[i], s = 1;
    for (const sg of [1, -1]) {
      let px = x, py = y, dx = tx[i] * sg, dy = ty[i] * sg;
      for (let k = 1; k <= N; k++) {
        px += dx; py += dy; if (px < 0 || py < 0 || px > w - 1 || py > h - 1) break;
        const q = Math.round(py) * w + Math.round(px); let ex = tx[q], ey = ty[q]; if (ex * dx + ey * dy < 0) { ex = -ex; ey = -ey; }
        dx = ex; dy = ey; v += D[q] * km[k]; s += km[k];
      }
    }
    O[i] = -v / s;                                // positive = the dark side of an edge
  }
  return { O, tx, ty };
}

function thin(m, w, h) {                          // Zhang-Suen
  let moved = true;
  while (moved) {
    moved = false;
    for (let st = 0; st < 2; st++) {
      const del = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; if (!m[i]) continue;
        const a = m[i - w], b = m[i - w + 1], c = m[i + 1], d = m[i + w + 1], e = m[i + w], f = m[i + w - 1], g = m[i - 1], k = m[i - w - 1];
        const n = a + b + c + d + e + f + g + k; if (n < 2 || n > 6) continue;
        const t = (!a && b) + (!b && c) + (!c && d) + (!d && e) + (!e && f) + (!f && g) + (!g && k) + (!k && a); if (t !== 1) continue;
        if (st ? !(a && c && g) && !(a && e && g) : !(a && c && e) && !(c && e && g)) del.push(i);
      }
      for (const i of del) m[i] = 0; if (del.length) moved = true;
    }
  }
}

function skeletonLines(m, w, h) {
  const nb = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1], deg = new Uint8Array(w * h), on = [];
  const linked = i => { const r = []; for (const d of nb) if (m[i + d]) { if ((d === -w - 1 || d === -w + 1 || d === w - 1 || d === w + 1)) { const vx = d < 0 ? -w : w, hx = d - vx; if (m[i + vx] || m[i + hx]) continue; } r.push(i + d); } return r; };
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (m[i]) { on.push(i); deg[i] = linked(i).length; } }
  const done = new Set(), out = [], P = i => [i % w, (i / w) | 0], ek = (a, b) => a < b ? a * 1e7 + b : b * 1e7 + a;
  const go = (a, b) => { const p = [P(a), P(b)]; done.add(ek(a, b)); let pr = a, c = b; while (deg[c] === 2) { const n = linked(c).find(q => q !== pr && !done.has(ek(c, q))); if (n === undefined) break; done.add(ek(c, n)); p.push(P(n)); pr = c; c = n; } return { p, tip: deg[a] === 1 || deg[c] === 1, junction: deg[a] > 2 || deg[c] > 2 }; };
  for (const i of on) if (deg[i] !== 2) for (const n of linked(i)) if (!done.has(ek(i, n))) out.push(go(i, n));
  for (const i of on) if (deg[i] === 2) { const n = linked(i).find(q => !done.has(ek(i, q))); if (n !== undefined && !linked(i).some(q => done.has(ek(i, q)))) out.push(go(i, n)); }
  return out;
}

// Join lines whose ends point at each other across a small gap. An edge fades
// for a moment and a detector stops; a hand carries on.
function bridge(lines, gap) {
  const ends = [], alive = lines.map(() => true), out = lines.map(p => p.slice()), d = (p, e) => { const n = p.length, a = e ? p[n - 1] : p[0], b = e ? p[Math.max(0, n - 7)] : p[Math.min(n - 1, 6)], L = dist(a, b) || 1; return [(a[0] - b[0]) / L, (a[1] - b[1]) / L]; };
  const cells = new Map(), key = (x, y) => Math.floor(x / gap) * 4096 + Math.floor(y / gap);
  out.forEach((p, i) => { if (dist(p[0], p[p.length - 1]) < 2.5) return; for (const e of [0, 1]) { const q = e ? p[p.length - 1] : p[0], o = { i, e, q, v: d(p, e) }; ends.push(o); const k = key(q[0], q[1]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o); } });
  const pairs = [];
  for (const a of ends) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const b of cells.get(key(a.q[0] + x * gap, a.q[1] + y * gap)) || []) {
    if (b.i <= a.i) continue; const L = dist(a.q, b.q); if (L > gap || L < .01) continue; const ux = (b.q[0] - a.q[0]) / L, uy = (b.q[1] - a.q[1]) / L, c1 = a.v[0] * ux + a.v[1] * uy, c2 = -(b.v[0] * ux + b.v[1] * uy), c3 = -(a.v[0] * b.v[0] + a.v[1] * b.v[1]);
    if (c3 > .72 && (L < 3 || (c1 > .75 && c2 > .75))) pairs.push([L * (2.2 - c3), a, b]);
  }
  pairs.sort((x, y) => x[0] - y[0]); const own = lines.map((_, i) => i), root = i => { while (own[i] !== i) i = own[i]; return i; }, tip = new Set();
  for (const [, a, b] of pairs) {
    const ka = a.i * 2 + a.e, kb = b.i * 2 + b.e; if (tip.has(ka) || tip.has(kb)) continue; const A = root(a.i), B = root(b.i); if (A === B) continue;
    let p = out[A], q = out[B]; if (dist(p[p.length - 1], a.q) > dist(p[0], a.q)) p = p.slice().reverse(); if (dist(q[0], b.q) > dist(q[q.length - 1], b.q)) q = q.slice().reverse();
    out[A] = p.concat(q); alive[B] = false; own[B] = A; tip.add(ka); tip.add(kb);
  }
  return out.filter((_, i) => alive[i]);
}

// Evenly spaced strokes that follow a field (Jobard & Lefer 1997). Each new row
// is started beside the last one, which is also how a hand shades.
//   dir(x, y) -> unit vector     space(x, y) -> gap to the next row, 0 = stop
function rows(W, H, R, dir, space, o) {
  const cs = 8, nx = Math.ceil(W / cs) + 2, ny = Math.ceil(H / cs) + 2, cell = Array.from({ length: nx * ny }, () => []), out = []; let id = 0;
  const free = (x, y, d, me) => { const i0 = Math.max(0, Math.floor((x - d) / cs)), i1 = Math.min(nx - 1, Math.floor((x + d) / cs)), j0 = Math.max(0, Math.floor((y - d) / cs)), j1 = Math.min(ny - 1, Math.floor((y + d) / cs)), dd = d * d; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const q of cell[j * nx + i]) if (q[2] !== me && (q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y) < dd) return false; return true; };
  const ok = (x, y) => x > 1 && y > 1 && x < W - 1 && y < H - 1;
  const grow = (x, y) => {
    const me = ++id, max = o.max * R.in(.6, 1.25), arms = [[], []]; let L = 0;
    for (const e of [0, 1]) { let X = x, Y = y, v = dir(X, Y); if (e) v = [-v[0], -v[1]]; const v0 = v;
      while (L < max) { X += v[0] * 2; Y += v[1] * 2; if (!ok(X, Y)) break; const g = space(X, Y); if (!g || !free(X, Y, g * .6, me)) break; let w = dir(X, Y); if (w[0] * v[0] + w[1] * v[1] < 0) w = [-w[0], -w[1]]; if (w[0] * v[0] + w[1] * v[1] < .8 || w[0] * v0[0] + w[1] * v0[1] < o.bend) break; v = w; arms[e].push([X, Y]); L += 2; } }
    const p = arms[1].reverse().concat([[x, y]], arms[0]); if (L < o.min) return null;
    for (const q of p) cell[Math.floor(q[1] / cs) * nx + Math.floor(q[0] / cs)].push([q[0], q[1], me]); return p;
  };
  const seeds = []; for (let y = 3; y < H; y += o.seed) for (let x = 3; x < W; x += o.seed) seeds.push([x + R.in(-1, 1) * o.seed * .5, y + R.in(-1, 1) * o.seed * .5]);
  for (let i = seeds.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [seeds[i], seeds[j]] = [seeds[j], seeds[i]]; }
  for (const c of seeds) {
    if (out.length > o.cap) break; const g = ok(c[0], c[1]) && space(c[0], c[1]); if (!g || !free(c[0], c[1], g, 0)) continue; const p = grow(c[0], c[1]); if (!p) continue; out.push(p); const line = [p];
    while (line.length && out.length < o.cap) { const a = line.shift(); for (const sd of [1, -1]) for (let i = Math.floor(a.length * .5) % 5; i < a.length; i += 5) { const v = dir(a[i][0], a[i][1]), G = space(a[i][0], a[i][1]); if (!G) continue; const e = G * R.in(.94, 1.12), x = a[i][0] - v[1] * e * sd, y = a[i][1] + v[0] * e * sd; if (!ok(x, y) || !space(x, y) || !free(x, y, G * .9, 0)) continue; const q = grow(x, y); if (q) { out.push(q); line.push(q); } } }
  }
  return out;
}

const TRACESTYLE = { manner: 'sketch', detail: 0.5, hatch: 0.5, invert: 'auto', ground: 'auto', colour: 'none', edge: 'loose' };

// img: { data: RGBA bytes, width, height }. ~700-900 px on the long side is right.
//
// The order is a draughtsman's. The outline first, pressed hard where one thing
// ends and another begins, light inside. An empty background stays empty. Then
// shade in a few clear steps, in strokes that bend with the form, crossed where
// it is deeper, and last the blacks, filled in.
function trace(img, opt) {
  const o = Object.assign({}, TRACESTYLE, opt), st = styleOf(o.style), seed = String(o.seed === undefined ? 1 : o.seed);
  const w = img.width, h = img.height, n = w * h, A = img.data, d = Math.max(0, Math.min(1, o.detail)), big = Math.max(w, h) / 860;
  let L = new Float32Array(n), mean = 0; const Ca = new Float32Array(n), Cb = new Float32Array(n); let flat = 0;
  for (let i = 0; i < n; i++) { const a = A[i * 4 + 3] / 255, r = (A[i * 4] * a + 255 * (1 - a)) / 255, g = (A[i * 4 + 1] * a + 255 * (1 - a)) / 255, b = (A[i * 4 + 2] * a + 255 * (1 - a)) / 255; L[i] = Math.pow(.2126 * r + .7152 * g + .0722 * b, .75); Ca[i] = .5 + .45 * (r - g); Cb[i] = .5 + .3 * ((r + g) / 2 - b); if (i && Math.abs(L[i] - L[i - 1]) < .002) flat++; }
  // stretch to the picture's own black and white
  const hist = new Uint32Array(256); for (let i = 0; i < n; i++) hist[Math.min(255, L[i] * 255) | 0]++;
  const q = f => { let s = 0; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= n * f) return i / 255; } return 1; };
  const lo = q(.01), hi = Math.max(q(.985), lo + .12);
  for (let i = 0; i < n; i++) { L[i] = Math.max(0, Math.min(1, (L[i] - lo) / (hi - lo))); mean += L[i] / n; }
  // A dark screenshot is a light drawing on black: turn it over. A dark
  // photograph is not: it has shadows in it.
  const flip = o.invert === true || (o.invert === 'auto' && mean < .3 && flat > n * .72);
  if (flip) for (let i = 0; i < n; i++) L[i] = 1 - L[i];

  const S = 1000 / Math.max(w, h), W = w * S, H = h * S, u = Math.sqrt(st.room), strokes = [], R = rng(seed + 'picture'), es = hash(seed + 'edge');
  const add = (g, p, wt, x) => { const s = Object.assign({ g, p, w: wt, id: g + strokes.length }, x); strokes.push(s); return s; };
  const px = (M, x, y) => M[Math.max(0, Math.min(h - 1, (y / S) | 0)) * w + Math.max(0, Math.min(w - 1, (x / S) | 0))];
  let C = L; for (let k = 0; k < 2; k++) C = calm(C, w, h, .11 - .05 * d);
  const soft = blur(C, w, h, 2.2 * big), wide = blur(C, w, h, 7 * big);

  // ---- is there a background worth drawing?
  const back = new Uint8Array(n), O2 = new Float32Array(n); let backs = 0;
  if (o.ground !== 'draw') {
    for (const [ch, k] of [[C, 1], [Ca, .85], [Cb, .7]]) { const g = blur(ch, w, h, 1.6 * big); for (let i = w; i < n - w; i++) O2[i] = Math.max(O2[i], k * .5 * Math.hypot(g[i + 1] - g[i - 1], g[i + w] - g[i - w])); }
    const rim = []; for (let x = 0; x < w; x += 3) rim.push(x + w * 2, x + (h - 3) * w); for (let y = 0; y < h; y += 3) rim.push(y * w + 2, y * w + w - 3);
    const stack = rim.filter(i => { const x = i % w, y = (i / w) | 0; if (x < 3 || y < 3 || x > w - 4 || y > h - 4) return true; return Math.abs(soft[i + 2] - soft[i - 2]) + Math.abs(soft[i + 2 * w] - soft[i - 2 * w]) < .03; });
    // Each empty stretch at the rim is one region. The largest is the background;
    // another counts only if it is the same tone. The rest are things.
    const reg = new Int32Array(n), found = [];
    for (const s0 of stack) { if (reg[s0]) continue; const id = found.length + 1, st2 = [s0], r = { id, c: 0, t: 0 }; reg[s0] = id;
      while (st2.length) { const c = st2.pop(), x = c % w, y = (c / w) | 0; r.c++; r.t += soft[c]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (reg[j]) continue; const i1 = Math.min(w - 1, X + 2), i0 = Math.max(0, X - 2), j1 = Math.min(h - 1, Y + 2), j0 = Math.max(0, Y - 2); if (Math.abs(soft[Y * w + i1] - soft[Y * w + i0]) + Math.abs(soft[j1 * w + X] - soft[j0 * w + X]) < .022 && O2[j] < .012) { reg[j] = id; st2.push(j); } } }
      found.push(r); }
    found.sort((a, b) => b.c - a.c); const top = found[0], keep = new Set(found.filter(r => r.c > n * .004 && Math.abs(r.t / r.c - top.t / top.c) < .1).map(r => r.id)); for (let i = 0; i < n; i++) if (keep.has(reg[i])) { back[i] = 1; backs++; }
    if (backs < n * .14 && o.ground === 'auto') back.fill(0);
  }

  // ---- the outline
  const sig = Math.max(.8, (1.75 - .75 * d) * Math.pow(st.room, .45) * big), { O } = edges(C, w, h, sig, .994);
  for (const [ch, k] of [[Ca, .85], [Cb, .7]]) { const e = edges(blur(ch, w, h, .9 * big), w, h, sig * 1.15, .994); for (let i = 0; i < n; i++) if (e.O[i] * k > O[i]) O[i] = e.O[i] * k; }
  { const pos = new Float32Array(n); for (let i = 0; i < n; i++) pos[i] = Math.max(0, O[i]); const loc = blur(pos, w, h, 26 * big); let ref = 0; for (let i = 0; i < n; i++) ref += loc[i] / n; for (let i = 0; i < n; i++) if (O[i] > 0) O[i] *= Math.max(.62, Math.min(2.2, Math.sqrt(ref * 1.5 / (loc[i] + ref * .25)))); }
  const line = o.manner === 'line', hiT = (line ? .036 : .030) - .021 * d, loT = hiT * .4, m = new Uint8Array(n), stack = [];
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (O[i] > hiT && !m[i]) { m[i] = 1; stack.push(i); while (stack.length) { const c = stack.pop(); for (const e of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) { const j = c + e, X = j % w; if (j > w * 2 && j < n - w * 2 && X > 1 && X < w - 2 && !m[j] && O[j] > loT) { m[j] = 1; stack.push(j); } } } } }
  thin(m, w, h);
  const segs = skeletonLines(m, w, h).filter(s => !(s.tip && s.junction && lengthOf(s.p) < 8)).map(s => s.p);
  const str = p => { let s = 0; for (const c of p) s += O[Math.round(c[1]) * w + Math.round(c[0])]; return s / p.length; };
  // How much one side differs from the other, seen from a distance: this is
  // what makes a line an outline and not a crease.
  const step = (x, y, tx, ty) => { const g = 7 * big, a = Math.max(0, Math.min(h - 1, Math.round(y + tx * g))) * w + Math.max(0, Math.min(w - 1, Math.round(x - ty * g))), b = Math.max(0, Math.min(h - 1, Math.round(y - tx * g))) * w + Math.max(0, Math.min(w - 1, Math.round(x + ty * g))); return Math.max(Math.abs(wide[a] - wide[b]), back[a] !== back[b] ? .5 : 0); };
  let long = bridge(bridge(chain(segs, 46), 11 * big * (1.3 - .5 * d)), 24 * big * (1.2 - .6 * d)).map(p => ({ p, L: lengthOf(p) * S })).filter(s => s.p.length > 3);
  for (const s of long) { s.v = str(s.p); let t = 0, c = 0; for (let i = 3; i < s.p.length - 3; i += 3) { const a = s.p[i - 3], b = s.p[i + 3], l = dist(a, b) || 1; t += step(s.p[i][0], s.p[i][1], (b[0] - a[0]) / l, (b[1] - a[1]) / l); c++; } s.k = c ? t / c : 0; }
  const minL = (34 - 23 * d) * u; long = long.filter(s => s.L > minL * (1.25 - Math.min(.7, s.k)) && s.L * s.v > minL * hiT * 1.15);
  long.sort((a, b) => b.L * (b.v + .06 * b.k) - a.L * (a.v + .06 * a.k));
  const near = new Grid(W, H, 2, 10).fill(99), gap = (6.5 - 4 * d) * u, top = long.length ? long[Math.floor(long.length * .06)].v : 1;
  const inPage = (x, y) => { if (o.edge !== 'loose') return x > 3 && y > 3 && x < W - 3 && y < H - 3; const e = Math.min(x, y, W - x, H - y), g = 11 + 13 * noise2(x / 70, y / 70, es) + 6 * noise1((x + y) / 23, es + 2); return e > g; };
  for (const s of long) {
    const z = dist(s.p[0], s.p[s.p.length - 1]) < 2.5 && s.L > 24; let p = s.p.map(c => [(c[0] + .5) * S, (c[1] + .5) * S]);
    for (let k = 0; k < 3; k++) p = p.map((c, i) => i && i < p.length - 1 ? [(p[i - 1][0] + c[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + c[1] * 2 + p[i + 1][1]) / 4] : c);
    p = soften(z ? simplifyRing(p, 1.15 * st.smooth) : simplify(p, 1.15 * st.smooth), 58);
    const rs = resample(p, 2), crowd = rs.filter(c => near.at(c[0], c[1]) < 0).length / rs.length; if (crowd > .55) continue;
    near.brush(p, gap, 8);
    const out = Math.min(1, Math.max(0, s.k - .05) / .33), wt = (.58 + .3 * Math.min(1, s.v / top) + (line ? .75 : 1.15) * out) * (.72 + .28 * Math.min(1, s.L / 120)) * (line ? 1.25 : 1);
    for (const c of z && rs.every(e => inPage(e[0], e[1])) ? [p] : cut(rs, inPage, 9)) {
      const zz = z && c === p, wv = zz ? null : resample(c, 9).map((e, i, a) => { const f = a[Math.max(0, i - 1)], g = a[Math.min(a.length - 1, i + 1)], l = dist(f, g) || 1; return .62 + 1.15 * Math.min(1, step(e[0] / S, e[1] / S, (g[0] - f[0]) / l, (g[1] - f[1]) / l) / Math.max(.12, s.k * 1.5)); });   // presses harder where the shadow is
      add('line', zz ? p : simplify(c, .5), wt, { z: zz, calm: .8, fine: s.L < 60, reach: 330, wv });
    }
  }

  // Where the empty background stops there is always a line, however faint the
  // edge was in the picture. It is the first one anybody draws.
  const rimF = new Float32Array(n); for (let i = 0; i < n; i++) rimF[i] = back[i]; const rim2 = blur(rimF, w, h, 2.2 * big);
  if (backs) {
    const G = new Grid(W, H, 2.5, 7.5); for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) G.v[j * G.nx + i] = i && j && i < G.nx - 1 && j < G.ny - 1 ? .24 - px(rim2, i * 2.5 - 7.5, j * 2.5 - 7.5) : 1;
    for (const r of G.contours().sort((a, b) => areaOf(b) - areaOf(a)).slice(0, 14)) { if (areaOf(r) < 900 * u) continue; const q = resample(soften(simplifyRing(r, 1.7 * st.smooth), 58), 2); for (const c of cut(q, (x, y) => x > 9 && y > 9 && x < W - 9 && y < H - 9 && inPage(x, y) && !(near.at(x, y) < 4.5), 34 * u)) { add('line', simplify(c, .8), line ? 1.15 : 1.25, { calm: .8, reach: 330, wv: resample(c, 11).map((_, i) => .8 + .45 * noise1(i * .7, es + 31)) }); near.brush(c, gap, 8); } }
  }

  // ---- tone, spread out so that every picture gets some light and some dark
  const T = new Float32Array(n), far = blur(C, w, h, 38 * big); let tm = 0, tn = 0;
  for (let i = 0; i < n; i++) { T[i] = Math.max(0, Math.min(1, 1 - (soft[i] + .5 * (soft[i] - far[i])))); if (back[i] || rim2[i] > .3) T[i] = 0; else { tm += T[i]; tn++; } }
  const amount = Math.max(0, Math.min(1, o.hatch)), want = .1 + .5 * amount, pw = Math.max(.55, Math.min(3, Math.log(want) / Math.log(Math.max(.02, Math.min(.97, tm / Math.max(1, tn)))))); for (let i = 0; i < n; i++) T[i] = Math.pow(T[i], pw);

  if (amount > 0 && !line) {
    // which way the form runs: the structure tensor, looked at from further away
    const E = new Float32Array(n), Fm = new Float32Array(n), G = new Float32Array(n); let en = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = soft[i + 1] - soft[i - 1], b = soft[i + w] - soft[i - w]; E[i] = a * a; Fm[i] = a * b; G[i] = b * b; en += a * a + b * b; }
    const sg = (o.manner === 'engraving' ? 7 : 11) * big, e1 = blur(E, w, h, sg), f1 = blur(Fm, w, h, sg), g1 = blur(G, w, h, sg), base = -57 * Math.PI / 180, bn = [-Math.sin(base), Math.cos(base)], b0 = en / n * (o.manner === 'engraving' ? .12 : .3);
    const dirOf = turn => (x, y) => { const i = Math.max(0, Math.min(h - 1, (y / S) | 0)) * w + Math.max(0, Math.min(w - 1, (x / S) | 0)), a = e1[i] + b0 * bn[0] * bn[0], b = f1[i] + b0 * bn[0] * bn[1], c = g1[i] + b0 * bn[1] * bn[1], t = .5 * Math.atan2(2 * b, a - c) + Math.PI / 2 + turn + .16 * noise2(x / 90, y / 90, es + 7); return [Math.cos(t), Math.sin(t)]; };
    const tone = (x, y) => px(T, x, y) + .05 * noise2(x / 15, y / 15, es + 11), clearOfLine = (x, y) => near.at(x, y) > -gap + 1.3 * u;

    // the blacks: filled, with an uneven edge
    const deep = .8 - .1 * amount, bl = new Grid(W, H, 2.5, 10); if (o.manner !== 'dots') { for (let j = 0; j < bl.ny; j++) for (let i = 0; i < bl.nx; i++) { const x = i * 2.5 - 10, y = j * 2.5 - 10; bl.v[j * bl.nx + i] = x > 0 && y > 0 && x < W && y < H && inPage(x, y) ? deep + .035 * noise2(x / 9, y / 9, es + 5) - px(T, x, y) : 1; }
      for (const r of bl.contours()) if (areaOf(r) > 42 * u && r.length > 6) add('black', simplifyRing(r, .8), 1, { z: 1, fill: 1 }); }
    const solid = (x, y) => o.manner !== 'dots' && tone(x, y) > deep + .02;

    if (o.manner === 'dots') {
      const Q = rng(seed + 'dots'), cs = 6, nx = Math.ceil(W / cs) + 1, cell = new Map(); let k = 0;
      for (let i = 0; i < 160000 && k < 11000; i++) { const x = Q() * W, y = Q() * H, t = tone(x, y); if (t < .13 || !inPage(x, y)) continue; const g = Math.max(1.75, 7.2 * Math.pow(1 - t, 1.35) + 1.1) * u, a = Math.floor(x / cs), b = Math.floor(y / cs), e = Math.ceil(g / cs); let ok = 1; for (let I = a - e; I <= a + e && ok; I++) for (let J = b - e; J <= b + e && ok; J++) for (const c of cell.get(J * nx + I) || []) if ((c[0] - x) * (c[0] - x) + (c[1] - y) * (c[1] - y) < g * g) { ok = 0; break; } if (!ok) continue; const ky = b * nx + a; if (!cell.has(ky)) cell.set(ky, []); cell.get(ky).push([x, y]); add('dots', [[x - .35, y - .2], [x + .4, y + .25]], Q.in(.7, 1.15) + .5 * t, { once: 1, calm: 0, dot: 1 }); k++; }
    } else if (o.manner === 'engraving') {
      const sp = (x, y) => { const t = tone(x, y); return t < .1 || solid(x, y) || !inPage(x, y) || !clearOfLine(x, y) ? 0 : (4.9 - 1.5 * t) * u; };
      for (const p of rows(W, H, R, dirOf(0), sp, { max: 210, min: 9, bend: -.2, seed: 7, cap: 5200 })) add('hatch', simplify(p, .35), .5, { once: 1, calm: .32, reach: 5000, wv: resample(p, 7).map(e => .55 + 1.9 * Math.pow(Math.max(0, tone(e[0], e[1])), 1.2)) });
      const sp2 = (x, y) => (tone(x, y) < .6 || solid(x, y) || !inPage(x, y) || !clearOfLine(x, y) ? 0 : 4.4 * u); for (const p of rows(W, H, R, dirOf(1.05), sp2, { max: 90, min: 8, bend: .3, seed: 7, cap: 2600 })) add('hatch', simplify(p, .35), .55, { once: 1, calm: .32, reach: 5000 });
    } else {
      // three clear steps, not a smooth ramp: that is a decision, not a sensor
      const lv = (x, y) => { const t = tone(x, y); return !inPage(x, y) || !clearOfLine(x, y) || solid(x, y) ? 0 : t > .56 ? 3 : t > .38 ? 2 : t > .25 ? 1 : 0; }, hop = [0, 8.4, 5.1, 4.2];
      for (const p of rows(W, H, R, dirOf(0), (x, y) => hop[lv(x, y)] * u, { max: 58, min: 7, bend: .35, seed: 9, cap: 5200 })) add('hatch', simplify(p, .3), .5 + .22 * lv(p[p.length >> 1][0], p[p.length >> 1][1]) / 3, { once: 1, calm: .55, reach: 900 });
      for (const p of rows(W, H, R, dirOf(1.0), (x, y) => (lv(x, y) === 3 ? 5 * u : 0), { max: 40, min: 8, bend: .4, seed: 9, cap: 2600 })) add('hatch', simplify(p, .3), .56, { once: 1, calm: .55, reach: 900 });
    }
  }
  // Colour, if asked for: a few thin washes mixed from the picture's own
  // colours, put on after the drawing and not too carefully.
  const washes = o.colour === 'wash' ? tints(A, w, h, S, { back, seed, inPage, W, H }) : [];
  strokes.sort((a, b) => (a.g === 'black' ? 0 : a.g === 'line' ? 2 : 1) - (b.g === 'black' ? 0 : b.g === 'line' ? 2 : 1));
  return { kind: 'picture', w: W, h: H, unit: Math.pow(st.room, .35), seed, style: o.style || {}, strokes, labels: [], washes, palette: washes.length ? { ink: '#1c1815', paper: '#fbf8f0', halo: '#fbf8f0' } : undefined, clip: [[0, 0], [W, 0], [W, H], [0, H]], flipped: flip };
}

// A handful of colours, each a set of loose shapes. Later ones go over earlier.
function tints(A, w, h, S, o) {
  const f = 5, nw = Math.floor(w / f), nh = Math.floor(h / f), N = nw * nh, ch = [0, 1, 2].map(c => { const v = new Float32Array(N); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += A[((y * f + j) * w + x * f + i) * 4 + c]; v[y * nw + x] = s / f / f / 255; } return blur(v, nw, nh, 1.3); });
  const R = rng(o.seed + 'tint'), P = i => [ch[0][i], ch[1][i], ch[2][i]], D = (a, b) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2, K = 7, live = i => !o.back[Math.min(h - 1, (i / nw | 0) * f + 2) * w + (i % nw) * f + 2];
  const on = []; for (let i = 0; i < N; i++) if (live(i)) on.push(i); if (on.length < 20) return [];
  const mid = [P(R.pick(on))]; while (mid.length < K) { let best = 0, at = on[0]; for (let i = 0; i < 700; i++) { const c = R.pick(on), e = Math.min(...mid.map(m => D(P(c), m))) * R.in(.6, 1); if (e > best) { best = e; at = c; } } mid.push(P(at)); }
  const who = new Uint8Array(N); for (let t = 0; t < 9; t++) { const s = mid.map(() => [0, 0, 0, 0]); for (const i of on) { const p = P(i); let b = 9, k = 0; mid.forEach((m, j) => { const e = D(p, m); if (e < b) { b = e; k = j; } }); who[i] = k; const q = s[k]; q[0] += p[0]; q[1] += p[1]; q[2] += p[2]; q[3]++; } s.forEach((q, j) => { if (q[3]) mid[j] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; }); }
  const out = [], hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
  mid.map((m, k) => [m, k, m[0] * .3 + m[1] * .6 + m[2] * .1]).sort((a, b) => b[2] - a[2]).forEach(([m, k, l]) => {
    if (l > .9) return; const g = m.reduce((a, b) => a + b) / 3, sat = 1.35, lift = .34, c = m.map(v => { const q = g + (v - g) * sat; return q + (1 - q) * lift; });
    const mask = new Float32Array(N); for (let i = 0; i < N; i++) mask[i] = who[i] === k && live(i) ? 1 : 0; const b = blur(mask, nw, nh, 1.5), G = new Grid(o.W, o.H, f * S, f * S * 2);
    for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) { const x = i * f * S - f * S * 2, y = j * f * S - f * S * 2, a = Math.floor(x / (f * S)), e = Math.floor(y / (f * S)); G.v[j * G.nx + i] = a < 1 || e < 1 || a >= nw - 1 || e >= nh - 1 || !o.inPage(x, y) ? 1 : .47 - b[e * nw + a]; }
    const rings = G.contours().filter(r => areaOf(r) > 130).map(r => simplifyRing(r, 1.6)); if (rings.length) bleed(out, 'tint', hex(c), .62, rings, o.seed + k, 3.2);
  });
  return out;
}
// Watercolour is never one flat shape. The same patch is laid down three times,
// each a little different at the rim, so the edge gathers and the middle varies.
function bleed(list, g, c, a, rings, seed, amp, x) {
  const s = hash(seed + 'bleed' + g), lay = (k, m) => rings.filter(r => r.length > 2).map(r => resample(r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r : r.concat([r[0]]), 6).map(q => [q[0] + 1 + m * (1.1 * noise2(q[0] / 34, q[1] / 34, s + k) + .5 * noise2(q[0] / 9, q[1] / 9, s + k + 3)), q[1] + .8 + m * (1.1 * noise2(q[0] / 34 + 9, q[1] / 34, s + k + 1) + .5 * noise2(q[0] / 9 + 9, q[1] / 9, s + k + 4))]));
  for (const [k, m, f] of [[0, 1, .55], [20, 1.7, .3], [40, .7, .28]]) list.push(Object.assign({ g, c, a: a * f, p: lay(k, amp * m), edge: k ? 0 : a * .42 }, x));
}

// ================================================================= outputs

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const RTL = /[\u0590-\u08ff]/;
// Which font writes what. em: size that makes it as tall as the others. line:
// distance between lines. mid: from the middle of the letters to the baseline.
// bold: extra ink around the letter. look: ink, open or hatched.
const FACE = 'Haiku KharamanUltraLight', NAMES = { family: 'Scheherazade New', weight: 700, em: .8, line: 1.35, mid: .2, bold: .008 };
const FACES = { title: { family: FACE, weight: 400, em: 1.23, line: .96, mid: .12, bold: .02 }, area: NAMES, place: NAMES, street: NAMES };
const roleOf = k => ({ title: 'title', quarter: 'area', street: 'street' }[k] || 'place');
const faceOf = (scene, l) => (scene.fonts || FACES)[l.f || roleOf(l.k)];
const labelWeight = (l, st, face) => Math.max(.05, l.s * face.bold * Math.pow(st.w / 1.75, .3) * (.4 + .6 * st.weight));

// The outline of a word, from a picture of it: alpha is a bitmap, px pixels to
// the em, (x0, y0) the place of the baseline's middle. Returns rings in ems.
function wordShape(alpha, w, h, px, x0, y0) {
  const g = new Grid(w - 1, h - 1, 1, 0); for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) g.v[j * g.nx + i] = i && j && i < w - 1 && j < h - 1 ? 127.5 - alpha[j * w + i] || .5 : 127;
  const r3 = v => Math.round(v * 1000) / 1000;
  return g.contours().filter(r => r.length > 5).map(r => { const q = resample(simplifyRing(r, .35), px * .045); return (q.length > 4 ? q.slice(0, -1) : r).map(e => [r3((e[0] - x0) / px), r3((e[1] - y0) / px)]); });
}
// The word again, drawn: every point goes through the same unsteady hand, the
// line of writing wanders a little, and the next frame draws it afresh.
function wordInk(l, st, f, seed) {
  const a = (l.r || 0) * Math.PI / 180, ws = hash(seed + l.t + l.k), bs = hash(seed + l.t + 'f' + f), c = Math.cos(a), n = Math.sin(a), ox = l.ox || 0;
  const amp = st.shake * (.009 + .085 / l.s), bo = f ? st.boil * (.007 + .07 / l.s) : 0, sh = .05 * st.loose * lattice(3, ws), lift = .035 * st.loose;
  const at = (x, y) => {
    const X = x + ox + sh * -y + amp * (1.2 * noise2(x * 2.1, y * 2.1, ws) + .7 * noise2(x * 6.3, y * 6.3, ws + 9)) + bo * noise2(x * 2.6, y * 2.6, bs);
    const Y = y + lift * noise1(x * .8, ws + 21) + amp * (1.2 * noise2(x * 2.1 + 30, y * 2.1, ws + 2) + .7 * noise2(x * 6.3 + 30, y * 6.3, ws + 11)) + bo * noise2(x * 2.6 + 30, y * 2.6, bs + 1);
    return [l.x + l.s * (X * c - Y * n), l.y + l.s * (X * n + Y * c)];
  };
  const F2 = v => String(Math.round(v * 100) / 100);
  return { at, d: k => l.d.map(r => { const q = r.filter((_, i) => i % k === 0).map(e => at(e[0], e[1])), m = q.length; if (m < 3) return ''; const md = i => { const u = q[i % m], v = q[(i + 1) % m]; return [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]; }; const b = md(0); let o = 'M' + F2(b[0]) + ' ' + F2(b[1]); for (let i = 1; i <= m; i++) { const e = md(i), v = q[i % m]; o += 'Q' + F2(v[0]) + ' ' + F2(v[1]) + ' ' + F2(e[0]) + ' ' + F2(e[1]); } return o + 'Z'; }).join(''),
    hatch: () => {                                // short slanting strokes inside the letters
      let y0 = 9, y1 = -9, x0 = 9e9, x1 = -9e9, o = ''; for (const r of l.d) for (const e of r) { x0 = Math.min(x0, e[0]); x1 = Math.max(x1, e[0]); y0 = Math.min(y0, e[1]); y1 = Math.max(y1, e[1]); }
      const g = .62, gap = Math.max(.07, 2.1 / l.s); for (let t = x0 - (y1 - y0) * g; t < x1; t += gap * (1 + .22 * noise1(t * 9, ws + 5))) { const xs = []; for (const r of l.d) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], dp = p[0] - t - (y1 - p[1]) * g, dq = q[0] - t - (y1 - q[1]) * g; if ((dp > 0) !== (dq > 0)) xs.push(p[1] + (q[1] - p[1]) * dp / (dp - dq)); } xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) { const u = at(t + (y1 - xs[i]) * g, xs[i]), v = at(t + (y1 - xs[i + 1]) * g, xs[i + 1]); o += 'M' + F2(u[0]) + ' ' + F2(u[1]) + 'L' + F2(v[0]) + ' ' + F2(v[1]); } }
      return o;
    } };
}
// What to put on the page for one name: [path, fill?, stroke width, colour]
function wordParts(scene, l, st, f, clear) {
  const w = wordInk(l, st, f, scene.seed), face = faceOf(scene, l), own = l.c || '', hc = scene.palette ? scene.palette.halo : '#fff';
  if (clear) return [[w.d(2), '', halo(l) + 2 * labelWeight(l, st, face), hc]];
  if (face.look === 'open' || face.look === 'hatched') { const line = Math.max(.75, l.s * (.018 + face.bold)); return [[w.d(1), hc, line, own]].concat(face.look === 'hatched' ? [[w.hatch(), '', Math.max(.5, l.s * .014), own]] : []); }
  return [[w.d(1), 'ink', labelWeight(l, st, face), own]];
}
// On white the clear paper around a name is simply white. Over a wash it is
// only lifted a little, or it would look like a sticker.
const lifted = scene => (!(scene.washes || []).length ? 1 : scene.palette && scene.palette.paper !== '#fff' ? .62 : .92);
const halo = l => (l.k === 'title' || l.k === 'credit' ? 0 : l.s * .2 + 2.6);
const ringD = (r, open) => 'M' + r.map(q => F(q[0]) + ' ' + F(q[1])).join('L') + (open ? '' : 'Z');
function washSvg(scene, id) {
  const one = w => (w.line ? '<path fill="none" stroke="' + w.c + '" stroke-opacity="' + F(w.a) + '" stroke-width="' + F(w.w) + '" stroke-linecap="round" stroke-linejoin="round" d="' : '<path fill="' + w.c + '" fill-opacity="' + w.a.toFixed(2) + '" fill-rule="evenodd"' + (w.edge ? ' stroke="' + w.c + '" stroke-opacity="' + F(w.edge) + '" stroke-width="1.6"' : '') + ' d="') + w.p.map(r => ringD(r, w.line)).join('') + '"/>';
  let out = '', g = null, free = null; const end = () => (g !== null ? '</g>' : '');
  for (const w of scene.washes) { if (w.g !== g || !!w.free !== free) { out += end() + '\n<g id="colour-' + w.g + '"' + (w.free ? '' : ' clip-path="url(#' + id + 'c)"') + '>'; g = w.g; free = !!w.free; } out += one(w); }
  return '<defs><clipPath id="' + id + 'c"><path d="' + ringD(scene.clip) + '"/></clipPath></defs>' + out + end();
}
function washPaint(c, scene) {
  for (const w of scene.washes || []) {
    c.save(); if (!w.free) c.clip(new Path2D(ringD(scene.clip))); const p = new Path2D(w.p.map(r => ringD(r, w.line)).join('')); c.globalAlpha = w.a; c.lineJoin = c.lineCap = 'round';
    if (w.line) { c.strokeStyle = w.c; c.lineWidth = w.w; c.stroke(p); } else { c.fillStyle = w.c; c.fill(p, 'evenodd'); if (w.edge) { c.globalAlpha = w.edge; c.strokeStyle = w.c; c.lineWidth = 1.6; c.stroke(p); } }
    c.restore();
  }
}
const inkOf = scene => (scene.palette || PALETTES.ink), paperOf = scene => (scene.palette && scene.palette.paper !== '#fff' ? scene.palette.paper : '');
function labelSvg(scene, l, st, f, clear) {
  if (l.d) return wordParts(scene, l, st, f, clear).map(([d, fill, w, c], i) => '<path d="' + d + '" fill-rule="evenodd"' + (fill === 'ink' ? (c ? ' fill="' + c + '"' : '') : ' fill="' + (fill || 'none') + '"') + (c ? ' stroke="' + c + '"' : '') + ' stroke-width="' + w.toFixed(2) + '"' + (f || clear || i ? '/>' : '><title>' + esc(l.t) + '</title></path>')).join('');
  const face = faceOf(scene, l), seed = scene.seed, j = f ? st.boil : 0, s = hash(seed + l.t + f), dx = j * .7 * lattice(1, s), dy = j * .7 * lattice(2, s), da = j * .5 * lattice(3, s), r = (l.r || 0) + da;
  return '<text x="' + F(l.x + dx) + '" y="' + F(l.y + dy) + '" font-size="' + F(l.s) + '" text-anchor="' + (l.right ? 'end' : 'middle') + '"'
    + (RTL.test(l.t) ? ' direction="rtl"' : '') + ' font-family="\'' + face.family + '\',sans-serif" font-weight="' + face.weight + '" stroke-width="' + (clear ? halo(l) : labelWeight(l, st, face)).toFixed(2) + '"' + (l.c && !clear ? ' fill="' + l.c + '" stroke="' + l.c + '"' : '')
    + (Math.abs(r) > .01 ? ' transform="rotate(' + F(r) + ' ' + F(l.x + dx) + ' ' + F(l.y + dy) + ')"' : '') + '>' + esc(l.t) + '</text>';
}

/* opt.frames   1 = still. 3-5 = a file that shivers by itself, no script
 * opt.lines    true = plain strokes (light, editable) instead of ink shapes
 * opt.color, opt.paper, opt.fps */
function svg(scene, opt) {
  const o = Object.assign({ frames: 1, lines: false, color: inkOf(scene).ink, paper: paperOf(scene), fps: 7 }, opt), st = styleOf(scene.style);
  const n = Math.max(1, o.frames | 0), id = 'h' + hash(scene.seed + scene.strokes.length).toString(36);
  let css = '';
  if (n > 1) {
    const T = (n / o.fps).toFixed(3);
    css += '#' + id + ' .f{visibility:hidden;animation:' + id + ' ' + T + 's step-end infinite}@keyframes ' + id + '{0%{visibility:visible}' + F(100 / n) + '%{visibility:hidden}}';
    for (let i = 0; i < n; i++) css += '#' + id + ' .f' + i + '{animation-delay:-' + ((n - i) / o.fps).toFixed(3) + 's}';
    css += '@media (prefers-reduced-motion:reduce){#' + id + ' .f{animation:none}#' + id + ' .f0{visibility:visible}}';
  }
  let out = '<svg xmlns="http://www.w3.org/2000/svg" id="' + id + '" viewBox="0 0 ' + F(scene.w) + ' ' + F(scene.h) + '" width="' + F(scene.w) + '" height="' + F(scene.h) + '" color="' + o.color + '">';
  if (scene.geo) out += '<metadata>' + esc(JSON.stringify({ lat: scene.geo.lat, lon: scene.geo.lon, km: scene.geo.km, unitsPerKm: scene.geo.unitsPerKm, source: 'OpenStreetMap contributors, ODbL' })) + '</metadata>';
  if (css) out += '<style>' + css + '</style>';
  if (o.paper) out += '<rect width="100%" height="100%" fill="' + o.paper + '"/>';
  if (scene.washes && scene.washes.length) out += washSvg(scene, id);
  for (let f = 0; f < n; f++) {
    const wet = ink(scene, f), paint = o.lines ? 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"';
    out += '\n<g ' + (n > 1 ? 'class="f f' + f + '" ' : '') + paint + '>';
    let g = null, d = '', dw = '';
    const flush = () => { if (d) { out += '<path ' + (dw ? 'stroke-width="' + dw + '" ' : '') + 'd="' + d + '"/>'; d = ''; } };
    scene.strokes.forEach((s, i) => {
      if (s.g !== g) { flush(); if (g !== null) out += '</g>'; g = s.g; out += '\n<g' + (n > 1 ? '' : ' id="' + g + '"') + '>'; dw = ''; }
      for (const r of wet[i]) {
        const mean = o.lines ? (r.w.reduce((a, b) => a + b, 0) / r.w.length).toFixed(1) : '';
        // A still file keeps every stroke separate, so it can be edited.
        if (n === 1 || mean !== dw) flush(); dw = mean;
        d += o.lines ? centre(r) : outline(r);
      }
    });
    flush(); if (g !== null) out += '</g>';
    const told = scene.labels.filter(l => halo(l)), hc = scene.palette ? scene.palette.halo : '';
    if (told.length && hc) out += '\n<g' + (n > 1 ? '' : ' id="clear-paper"') + ' fill="none" stroke="' + hc + '"' + (lifted(scene) < 1 ? ' stroke-opacity="' + lifted(scene) + '"' : '') + ' stroke-linejoin="round">' + told.map(l => labelSvg(scene, l, st, f, 1)).join('') + '</g>';
    if (scene.labels.length) out += '\n<g' + (n > 1 ? '' : ' id="names"') + ' fill="currentColor" stroke="currentColor" stroke-linejoin="round">' + [['title', 'title'], ['quarter', 'areas'], ['place', 'places'], ['landmark', 'landmarks'], ['peak', 'peaks'], ['street', 'streets'], ['', 'other']].map(([k, id], _, all) => { const q = scene.labels.filter(l => (k ? l.k === k : !all.some(a => a[0] === l.k))); return q.length ? '<g' + (n > 1 ? '' : ' id="names-' + id + '"') + '>' + q.map(l => labelSvg(scene, l, st, f)).join('') + '</g>' : ''; }).join('') + '</g>';
    out += '</g>';
  }
  return out + '\n</svg>';
}

function json(scene) {
  const g = scene.geo;
  return { format: 'hand-scene/1', kind: scene.kind, w: scene.w, h: scene.h, unit: scene.unit, seed: scene.seed, style: scene.style,
    geo: g ? { lat: g.lat, lon: g.lon, km: g.km, unitsPerKm: g.unitsPerKm, bend: g.bend, per: g.per, source: 'OpenStreetMap contributors, ODbL' } : null,
    labels: scene.labels, fonts: scene.fonts, palette: scene.palette, clip: scene.clip, washes: (scene.washes || []).map(w => Object.assign({}, w, { p: w.p.map(r => r.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10])) })), strokes: scene.strokes.map(s => Object.assign({}, s, { p: s.p.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]) })) };
}
// lon/lat -> page, for dropping pins on a scene that came back from JSON
function projector(scene) {
  if (scene.geo.project) return scene.geo.project;
  const g = scene.geo, kx = Math.cos(g.lat * Math.PI / 180) * 111.2, ws = hash(scene.seed + 'warp'), k = g.unitsPerKm, e = g.per;
  return (lon, lat) => { const x = scene.w / 2 + (lon - g.lon) * kx * k, y = scene.h / 2 - (lat - g.lat) * 111.2 * k; return [x + g.bend * noise2(x / e, y / e, ws), y + g.bend * noise2(x / e + 9, y / e, ws + 3)]; };
}

// page -> lon/lat, the same way back
function unprojector(scene) {
  if (scene.geo.unproject) return scene.geo.unproject;
  const g = scene.geo, kx = Math.cos(g.lat * Math.PI / 180) * 111.2, ws = hash(scene.seed + 'warp'), k = g.unitsPerKm, e = g.per;
  return (x, y) => { let X = x, Y = y; for (let i = 0; i < 6; i++) { X = x - g.bend * noise2(X / e, Y / e, ws); Y = y - g.bend * noise2(X / e + 9, Y / e, ws + 3); } return [g.lon + (X - scene.w / 2) / (kx * k), g.lat - (Y - scene.h / 2) / (111.2 * k)]; };
}

function paintWords(c, scene, f, upto) {
  const st = styleOf(scene.style);
  c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  const hc = scene.palette && scene.palette.halo;
  for (const clear of hc ? [1, 0] : [0]) scene.labels.forEach((l, i) => {
    if (clear && !halo(l)) return;
    if (upto !== undefined && i / scene.labels.length > upto) return;
    if (l.d) {
      for (const [d, fill, w, col] of wordParts(scene, l, st, f, clear)) { c.save(); if (clear) c.globalAlpha = lifted(scene); const q = new Path2D(d); if (col) c.strokeStyle = c.fillStyle = col; if (fill && fill !== 'ink') c.fillStyle = fill; if (fill) c.fill(q, 'evenodd'); c.lineWidth = w; c.stroke(q); c.restore(); }
      return;
    }
    const face = faceOf(scene, l), j = f ? st.boil : 0, s = hash(scene.seed + l.t + f);
    c.save(); c.translate(l.x + j * .7 * lattice(1, s), l.y + j * .7 * lattice(2, s)); c.rotate(((l.r || 0) + j * .5 * lattice(3, s)) * Math.PI / 180);
    c.font = face.weight + ' ' + l.s + "px '" + face.family + "', sans-serif"; c.textAlign = l.right ? 'right' : 'center'; c.direction = RTL.test(l.t) ? 'rtl' : 'ltr'; c.lineWidth = clear ? halo(l) : labelWeight(l, st, face);
    if (clear) c.strokeStyle = hc; else { if (l.c) c.fillStyle = c.strokeStyle = l.c; c.fillText(l.t, 0, 0); }
    c.strokeText(l.t, 0, 0); c.restore();
  });
}
// One finished drawing on a canvas, at any scale. scale 6 = 6000 px.
function paint(canvas, scene, opt) {
  const o = Object.assign({ scale: 1, frame: 0, color: inkOf(scene).ink, paper: paperOf(scene) }, opt), c = canvas.getContext('2d');
  canvas.width = Math.round(scene.w * o.scale); canvas.height = Math.round(scene.h * o.scale);
  if (o.paper) { c.fillStyle = o.paper; c.fillRect(0, 0, canvas.width, canvas.height); }
  c.setTransform(o.scale, 0, 0, o.scale, 0, 0); washPaint(c, scene); c.fillStyle = c.strokeStyle = o.color;
  for (const l of ink(scene, o.frame)) for (const r of l) c.fill(new Path2D(outline(r)));
  paintWords(c, scene, o.frame);
  return canvas;
}

/* Draw the scene on, stroke after stroke, then let it breathe.
 * Four drawings are made once and swapped, so a page full of ink costs
 * nothing to keep alive. Returns { stop, replay }. */
function play(canvas, scene, opt) {
  const o = Object.assign({ frames: 4, fps: 7, draw: 3.2, color: inkOf(scene).ink, paper: paperOf(scene), scale: 0 }, opt), st = styleOf(scene.style);
  if (o.paper) canvas.style.background = o.paper;      // otherwise the ink sits on whatever is behind it
  const doc = canvas.ownerDocument, calmly = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion:reduce)').matches;
  const px = o.scale || Math.min(2.4, Math.max(1, (canvas.clientWidth || 800) * (self.devicePixelRatio || 1) / scene.w));
  const W = canvas.width = Math.round(scene.w * px), H = canvas.height = Math.round(scene.h * px), ctx = canvas.getContext('2d');
  let alive = true, timer = 0, guard = 0;
  const prep = c => { c.setTransform(px, 0, 0, px, 0, 0); c.fillStyle = c.strokeStyle = o.color; c.lineCap = 'round'; };
  const still = f => paint(doc.createElement('canvas'), scene, { scale: px, frame: f, color: o.color });
  const sheets = [];
  const boil = () => {
    let f = 0, last = 0;
    if (calmly || !st.boil || o.frames < 2) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.drawImage(sheets[0] || (sheets[0] = still(0)), 0, 0); return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.drawImage(sheets[0] || (sheets[0] = still(0)), 0, 0);   // never blank, even in a hidden tab
    const tick = t => {
      if (!alive) return; timer = requestAnimationFrame(tick);
      if (t - last < 1000 / o.fps) return; last = t; f = (f + 1) % o.frames;
      if (!sheets[f]) sheets[f] = still(f);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.drawImage(sheets[f], 0, 0);
    };
    timer = requestAnimationFrame(tick);
  };
  const drawOn = () => {
    const all = [].concat(...ink(scene, 0)); let total = 0; for (const r of all) total += r.L + 14;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); prep(ctx); washPaint(ctx, scene);
    let i = 0, at = 0, t0 = 0, doneLen = 0, done = false;
    // A hidden or covered page gets no animation frames. The clock still runs,
    // so the drawing is finished anyway and nobody comes back to half a map.
    const finish = () => { if (done || !alive) return; done = true; clearTimeout(guard); cancelAnimationFrame(timer); sheets[0] = still(0); boil(); };
    clearTimeout(guard); guard = setTimeout(finish, o.draw * 1000 + 1500);
    const tick = t => {
      if (!alive || done) return; if (!t0) t0 = t;
      const e = Math.min(1, (t - t0) / 1000 / o.draw), goal = total * (e < .5 ? 2 * e * e : 1 - 2 * (1 - e) * (1 - e));
      while (i < all.length && doneLen < goal) {
        const r = all[i], n = r.x.length, step = r.L / Math.max(1, n - 1);
        while (at < n - 1 && doneLen < goal) { ctx.lineWidth = r.w[at + 1]; ctx.beginPath(); ctx.moveTo(r.x[at], r.y[at]); ctx.lineTo(r.x[at + 1], r.y[at + 1]); ctx.stroke(); at++; doneLen += step; }
        if (at >= n - 1) { i++; at = 0; doneLen += 14; }
      }
      if (e < 1) timer = requestAnimationFrame(tick);
      else finish();
    };
    timer = requestAnimationFrame(tick);
  };
  if (o.draw && !calmly) drawOn(); else boil();
  return { stop() { alive = false; clearTimeout(guard); cancelAnimationFrame(timer); }, replay() { cancelAnimationFrame(timer); alive = true; drawOn(); } };
}

return { map, trace, ink, bleed, tuft, simplify, trail, resample, styleOf, words: paintWords, svg, json, play, paint, projector, unprojector, paperOf, inkOf, PENS, PALETTES, THINGS, FACES, roleOf, wordShape, rng, hash };
});
