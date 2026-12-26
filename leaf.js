/* leaf.js: a page of the guide, as one would find it in a notebook.
 * The dish and the stone it was given stand on one table, a line is ruled under every
 * line of words, and a piece of the map is stuck in below. All of it is drawn by the
 * same hand as the map (hand.js), draws itself on when it is first seen, and then keeps
 * moving a little. Nothing here is needed to read the page: without it the words stay. */
(function (root) {
'use strict';
const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const STYLE = { shake: 1.05, loose: .9, nib: .85, boil: 1.15, weight: 1.22, restate: .14 }, live = { story: [], more: [] };
const make = (n, c) => { const e = document.createElement(n); if (c) e.className = c; if (n === 'canvas') e.setAttribute('aria-hidden', 'true'); return e; }, inkc = () => getComputedStyle(document.documentElement).getPropertyValue('--i').trim() || '#111';
const scene = (w, h, seed, strokes) => ({ format: 'hand-scene/1', kind: 'picture', w, h, unit: 1, seed, style: STYLE, labels: [], washes: [], strokes: strokes.map((s, i) => Object.assign({ g: 'food', id: seed + i, reach: 900, calm: 1, once: 0, press: 1 }, s)) });

// what is on a page starts when it is seen, and stops when the page is closed
function seen(page, e, go) { const o = new IntersectionObserver(l => { if (l.some(q => q.isIntersecting)) { o.disconnect(); go(); } }, { rootMargin: '0px 0px -6% 0px' }); o.observe(e); live[page].push({ stop: () => o.disconnect() }); }
function stop(page) { for (const e of live[page].splice(0)) e.stop(); }
function put(page, c, w, h, seed, strokes, o) {
  o = o || {}; c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const s = scene(w, h, seed, strokes);
  const go = () => { live[page].push(root.Hand.play(c, s, { paper: null, draw: still() || o.draw === 0 ? .01 : o.draw || .8, color: inkc() })); if (o.then) o.then(); };
  seen(page, c, () => { if (!o.after || still()) return go(); const k = setTimeout(go, o.after); live[page].push({ stop: () => clearTimeout(k) }); });
}
// stones keep turning a little to the light
function stones(page, board, list) { const all = () => { for (const [c, p, size, o] of list) { const k = c.width / 100, g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, 0, 0); const q = Object.assign({ near: true, bare: true, pen: 1.5 }, typeof o === 'function' ? o() : o); board.stone(g, p, 50, q.stand ? 97 - foot(p, size || 92) : 50, size || 92, q); } }; all(); if (still()) return all; const k = setInterval(() => { if (!document.hidden) all(); }, 170); live[page].push({ stop: () => clearInterval(k) }); return all; }

// ---- lines
const run = (R, x0, y0, x1, y1, d) => { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 24)), p = []; let o = 0; for (let i = 0; i <= n; i++) { o = o * .72 + R.in(-1, 1) * (d === undefined ? .8 : d); const t = i / n, L = Math.hypot(x1 - x0, y1 - y0) || 1; p.push([mix(x0, x1, t) - (y1 - y0) / L * o, mix(y0, y1, t) + (x1 - x0) / L * o]); } return p; };
const arc = (x, y, a, b, t0, t1) => { const n = Math.max(8, Math.ceil(Math.abs(t1 - t0) * 6)); return Array.from({ length: n + 1 }, (_, i) => { const t = mix(t0, t1, i / n); return [x + Math.cos(t) * a, y + Math.sin(t) * b]; }); };
// a corner of a box drawn by hand is turned, not cut; and the end of the line overshoots its beginning
const box = (R, x, y, w, h, r) => { const p = [], c = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]]; p.push(...run(R, x + r + 6, y + R.in(-1, 1), x + w - r, y, .5)); c.forEach(([a, b, t], i) => { p.push(...arc(a, b, r + R.in(-1.5, 1.5), r + R.in(-1.5, 1.5), t, t + Math.PI / 2)); const s = [[x + w, y + r, x + w, y + h - r], [x + w - r, y + h, x + r, y + h], [x, y + h - r, x, y + r]][i]; if (s) p.push(...run(R, ...s, .5)); }); p.push([x + r + 10, y + 1.5]); return p; };
// salt: small cubes that landed on a corner, and dust
const salt = (R, x, y, r) => { const o = { once: 1, calm: .15 }, t = R.in(-.5, .5), q = i => [x + Math.cos(t + i * TAU / 6 + .52) * r, y + Math.sin(t + i * TAU / 6 + .52) * r]; if (r < 1.8) return [Object.assign({ p: [[x - r * .6, y], [x + r * .6, y + .3]], w: 1 }, o)]; if (r < 3.4) return [Object.assign({ p: [0, 1.5, 3, 4.5, 0].map(q), w: .62 }, o)]; return [Object.assign({ p: [0, 1, 2, 3, 4, 5, 0].map(q), w: .72 }, o), Object.assign({ p: [q(5), [x, y], q(3)], w: .42 }, o), Object.assign({ p: [[x, y], q(1)], w: .42 }, o)]; };
// thrown grains do not lie on top of each other
const grains = (R, n, at) => { const had = [], out = []; for (let i = 0; i < n * 3 && had.length < n; i++) { const [x, y, r] = at(R, i); if (x === null || had.some(h => Math.hypot(h[0] - x, h[1] - y) < h[2] + r + 2.4)) continue; had.push([x, y, r]); out.push(...salt(R, x, y, r)); } return out; };
// how far down a stone reaches when it is drawn at this size, so that it can be stood on a line
const foot = (p, size) => { let f = 0; for (const q of p.stone.fnear || []) for (let i = 4; i < q.length; i += 2) f = Math.max(f, q[i]); if (!f) for (let i = 1; i < p.stone.edge.length; i += 2) f = Math.max(f, p.stone.edge[i]); return (f - 50) / 100 * size; };

// ---- colour: a little water, laid on in four coats
const TONES = { a: ['#f2c49a', '#e9a27c'], b: ['#cfe6ee', '#8fc1d6'], c: ['#f6dfa8', '#e8bd6a'], g: ['#cfe0ae', '#8fb873'], p: ['#f7cdd2', '#e893a0'], o: ['#f3c38c', '#d98a4b'] };
function wash(c, x, y, a, b, tone, seed) {
  const R = root.Hand.rng('wash ' + seed), [A, B] = TONES[tone]; for (let l = 0; l < 4; l++) { const f = [R() * 6, R() * 6, R() * 6], big = 1 - l * .08; c.globalAlpha = .24; c.fillStyle = l % 2 ? B : A; c.beginPath(); for (let i = 0; i <= 70; i++) { const t = i / 70 * TAU, r = big * (.9 + .1 * Math.sin(t * 2 + f[0]) + .07 * Math.sin(t * 3 + f[1]) + .03 * Math.sin(t * 7 + f[2])); c[i ? 'lineTo' : 'moveTo'](x + Math.cos(t) * r * a, y + Math.sin(t) * r * b); } c.fill(); c.globalAlpha = .13; c.strokeStyle = B; c.lineWidth = 1.4; c.stroke(); } c.globalAlpha = 1;
}

// ---- signs. When to go, and what it costs
const SIGNS = {
  morning: () => [{ p: [[3, 34], [20, 33.4], [40, 34.4], [57, 34]], w: 1.2 }, { p: arc(30, 33, 11, 11, Math.PI, TAU), w: 1.2 }, ...[-1.25, -.65, 0, .65, 1.25].map(a => ({ p: [[30 + Math.sin(a) * 15.5, 33 - Math.cos(a) * 15.5], [30 + Math.sin(a) * 22, 33 - Math.cos(a) * 22]], w: 1.05 })), { p: [[12, 39.5], [22, 39]], w: .8 }, { p: [[36, 39.5], [45, 39.2]], w: .8 }],
  noon: () => [{ p: arc(30, 24, 9.6, 9.6, -.4, TAU - .2), w: 1.25 }, ...Array.from({ length: 9 }, (_, i) => { const a = i * TAU / 9 + .1; return { p: [[30 + Math.cos(a) * 14, 24 + Math.sin(a) * 14], [30 + Math.cos(a) * 20, 24 + Math.sin(a) * 20]], w: 1.05 }; })],
  evening: () => [{ p: arc(27, 25, 10.5, 10.5, Math.PI * .93, TAU + .1), w: 1.2 }, { p: [[2, 36], [10, 30], [19, 26.5], [28, 29], [36, 34], [41, 37]], w: 1.2 }, { p: [[31, 31], [39, 25.5], [47, 26.5], [54, 32], [58, 36]], w: 1.2 }, { p: [[14, 9], [17, 6.6], [19.4, 9], [22, 6.4], [25, 8.6]], w: .9 }, { p: [[42, 13.6], [44.4, 11.6], [46.4, 13.4], [48.6, 11.4], [51, 13]], w: .8 }, { p: [[8, 40.5], [22, 40]], w: .8 }, { p: [[32, 41], [50, 40.4]], w: .8 }],
  night: () => [{ p: arc(27, 24, 13.5, 13.5, -1.05, Math.PI + 1.9).concat(arc(34.4, 18.4, 11.4, 11.4, 3.6, .74)), w: 1.2 }, ...[[47, 13, 4], [51, 29, 2.8], [9, 9, 2.6]].flatMap(([x, y, r]) => [{ p: [[x - r, y], [x + r, y]], w: .95 }, { p: [[x, y - r], [x, y + r]], w: .95 }])],
  coins: n => { const r = 11.5, c = Array.from({ length: n }, (_, i) => [30 + (i - (n - 1) / 2) * 13.5, 25 + (i % 2) * 2]), out = []; c.forEach(([x, y], i) => { const next = c[i + 1]; for (const [m, w] of [[1, 1.2], [.66, .7]]) { let p = []; for (const q of arc(x, y, r * m, r * m, -.5, TAU - .35)) if (next && Math.hypot(q[0] - next[0], q[1] - next[1]) < r + 1.4) { if (p.length > 2) out.push({ p, w }); p = []; } else p.push(q); if (p.length > 2) out.push({ p, w }); } if (!next) out.push({ p: [[x - 2.4, y + 2.8], [x + 2.6, y - 2.6]], w: .9 }); }); return out; },
};

// ------------------------------------------------------------------- one place
// The dish stands away from the button that closes the page, the stone below it. One table under both
function table(d, p, s, o) {
  const page = 'story', H1 = d.querySelector('.hero'), art = H1.querySelector('#art'), seal = H1.querySelector('.seal'), wet = H1.querySelector('.wet'), R = root.Hand.rng('leaf ' + p.id), W = 400, L = [], rtl = o.rtl, low = z => foot(p, z);
  let H, Y, size = 116, at = rtl ? W - 78 : 78, dish = null; wet.style.backgroundImage = ''; wet.classList.remove('on');
  if (s) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of s.strokes) for (const [x, y] of q.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const k = Math.min(246 / (x1 - x0), 262 / (y1 - y0), 1.12), w = (x1 - x0) * k, h = (y1 - y0) * k, X = rtl ? 18 : W - 18 - w; H = Math.max(h, 176) + 34; const base = H - 20; Y = base - Math.min(20, h * .1); dish = [X, base - h, w, h];
    const move = ([x, y]) => [X + (x - x0) * k, base - (y1 - y) * k], own = s.strokes.map(q => Object.assign({}, q, { p: q.p.map(move) })); let a = 1e9, b = -1e9; for (const q of own) for (const [x, y] of q.p) if (Math.abs(y - Y) < 5) { a = Math.min(a, x); b = Math.max(b, x); } if (a > b) { a = X + w * .2; b = X + w * .8; }
    L.push(...own, { p: run(R, -8, Y, a - 5, Y + .6), w: 1.25 }, { p: run(R, b + 5, Y + .4, W + 8, Y - .4), w: 1.25 });
  } else { size = 236; H = 262; Y = 226; at = W / 2; L.push({ p: run(R, -8, Y, W + 8, Y), w: 1.25 }); }
  const cy = Y + (s ? 9 : 14) - low(size), half = size * .42; L.push(...grains(R, 13, (R, i) => { const x = at + (i % 2 ? 1 : -1) * (half * R.in(.8, 1) + Math.pow(R(), 1.5) * 70), y = Y + R.in(6, 19), r = i < 4 ? R.in(3.6, 5.4) : R.in(.9, 3); return x < 8 || x > W - 8 || (dish && x > dish[0] - 6 && x < dish[0] + dish[2] + 6) ? [null, 0, 0] : [x, y, r]; }));
  Object.assign(seal.style, { width: size / W * 100 + '%', left: (at - size / 2) / W * 100 + '%', top: (cy - size / 2) / H * 100 + '%' }); seal.width = seal.height = Math.round(size * 2.4);
  if (dish && o.colour) { const [x, y, w, h] = dish, m = 34, ww = w + m * 2, hh = h + m * 1.2; Object.assign(wet.style, { left: (x - m) / W * 100 + '%', top: (y - m * .5) / H * 100 + '%', width: ww / W * 100 + '%', height: hh / H * 100 + '%', backgroundImage: 'url(' + o.board.wet(o.board.places.find(q => q.id === p.id) || p, Math.round(ww * 1.4), Math.round(hh * 1.4)).toDataURL() + ')' }); void wet.offsetWidth; wet.classList.add('on'); }
  H1.style.aspectRatio = W + '/' + H; put(page, art, W, H, 'table ' + p.id, L, { draw: 2.4 }); d.redo = stones(page, o.board, [[seal, p, 97, () => ({ eaten: o.eaten(p), pen: 1.75, bare: false })]]);
}
// The words, with a line ruled under each line of them, and the small signs
function words(d, p, o) {
  const page = 'story', h = d.querySelector('h1'), R = root.Hand.rng('words ' + p.id), first = o.first !== false; for (const e of d.querySelectorAll('.drawn')) e.remove();
  { const c = make('canvas', 'drawn under'), w = Math.min(h.offsetWidth, h.firstChild ? h.firstChild.offsetWidth + 26 : 200), a = o.rtl ? w - 3 : 3, b = o.rtl ? 3 : w - 3, m = (u, y) => [mix(a, b, u), y]; c.style.width = w + 'px'; h.append(c); put(page, c, w, 18, 'under ' + p.id, [{ p: [m(0, 6), m(.2, 4.6), m(.45, 5.6), m(.75, 3.8), m(1, 5)], w: 1.9 }, { p: [m(.97, 7), m(.7, 9.4), m(.42, 11), m(.24, 13)], w: 1.3 }], { draw: first ? .7 : 0, after: first ? 350 : 0 }); }
  const y = d.querySelector('.why'), n = y.offsetHeight ? Math.round(y.offsetHeight / parseFloat(getComputedStyle(y).lineHeight)) : 0; if (n) { const c = make('canvas', 'drawn rule'), w = y.offsetWidth, H = y.offsetHeight, l = H / n; y.append(c); put(page, c, w, H + 6, 'rule ' + p.id, Array.from({ length: n }, (_, i) => { const v = l * (i + 1) - 1, q = run(R, 1, v, w - 1, v + R.in(-1, 1), .55); return { p: o.rtl ? q.reverse() : q, w: .72, calm: .7, once: 1 }; }), { draw: first ? .5 + n * .55 : 0, after: first ? 480 : 0 }); }
  for (const c of d.querySelectorAll('.facts canvas')) { const [k, v] = c.dataset.sign.split(' '); put(page, c, 60, 46, c.dataset.sign, SIGNS[k](+v || 0), { draw: first ? .8 : 0, after: first ? 900 : 0 }); }
  const g = d.querySelector('.go'); if (!g.hasAttribute('href')) edge(page, g, 24); const i = d.querySelector('.insta:not([hidden])'); if (i) i.classList.add('on');
}
// a shaky line round anything
function edge(page, e, r) { const c = make('canvas', 'drawn round'), w = e.offsetWidth + 6, h = e.offsetHeight + 6; if (w < 20) return; for (const q of e.querySelectorAll('.round')) q.remove(); c.style.width = w + 'px'; e.append(c); put(page, c, w, h, 'round ' + Math.round(w), [{ p: box(root.Hand.rng('round ' + Math.round(w + h)), 4, 4, w - 8, h - 8, Math.min(r, h / 2 - 4)), w: 1.35 }], { draw: .7 }); }

// A piece torn out of the map, with the stone where it lies
async function scrap(d, p, o) {
  const page = 'story', e = d.querySelector('.scrap'), b = o.board, m = b.map, q = b.places.find(s => s.id === p.id); if (!q || !m) { e.hidden = true; return; } e.hidden = false; e.classList.remove('on'); e.replaceChildren();
  const w = Math.min(560, e.offsetWidth), h = Math.round(w * .5), D = Math.min(2.4, Math.max(1.5, devicePixelRatio || 1)), A = 66, k = w / A, U = 63, x0 = q.x - A / 2, y0 = q.y - h / k / 2, c = make('canvas'), g = c.getContext('2d'), R = root.Hand.rng('scrap ' + p.id); c.width = Math.round(w * D); c.height = Math.round(h * D); e.append(c);
  // the tear: three sides pulled apart, the fourth cut along a ruler
  const T = [], tear = (a, z, n, j) => { for (let i = 0; i < n; i++) { const t = i / n, l = Math.hypot(z[0] - a[0], z[1] - a[1]), o1 = j * (Math.sin(t * 9 + a[0]) * 1.5 + R.in(-1.7, 1.7)); T.push([mix(a[0], z[0], t) - (z[1] - a[1]) / l * o1, mix(a[1], z[1], t) + (z[0] - a[0]) / l * o1]); } }, I = 7; tear([I, I + 2], [w - I, I], 34, .5); tear([w - I, I], [w - I - 3, h - I], 20, 1.1); tear([w - I - 3, h - I], [I + 4, h - I - 2], 38, 1.1); tear([I + 4, h - I - 2], [I, I + 2], 20, 1); T.push(T[0]);
  const paper = document.createElement('canvas'), a = paper.getContext('2d', { willReadFrequently: true }); paper.width = c.width; paper.height = c.height; a.fillStyle = '#fff'; a.fillRect(0, 0, paper.width, paper.height); a.globalCompositeOperation = 'multiply'; a.imageSmoothingQuality = 'high'; const jobs = [];
  for (let i = Math.floor(x0 / U); i * U < x0 + A; i++) for (let j = Math.floor(y0 / U); j * U < y0 + h / k; j++) { const f = m.have.get('3_' + i + '_' + j); if (f) jobs.push(root.piece(...f).then(z => createImageBitmap(new Blob([z], { type: 'image/png' }))).then(z => { const s = U * k * D; const n = z.width / 128; a.drawImage(z, n, n, z.width - 2 * n, z.height - 2 * n, (i * U - x0) * k * D, (j * U - y0) * k * D, s, s); z.close(); })); }
  await Promise.allSettled(jobs); if (!e.contains(c)) return;
  const px = a.getImageData(0, 0, paper.width, paper.height), v = px.data, I1 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(inkc()) || [0, '11', '11', '11'], ink = [1, 2, 3].map(i => parseInt(I1[i], 16)); for (let i = 0; i < v.length; i += 4) { v[i + 3] = 255 - v[i]; v[i] = ink[0]; v[i + 1] = ink[1]; v[i + 2] = ink[2]; } a.putImageData(px, 0, 0);
  g.save(); g.scale(D, D); g.beginPath(); T.forEach((t, i) => g[i ? 'lineTo' : 'moveTo'](t[0], t[1])); g.closePath(); g.clip(); if (o.colour) { const z = Math.round(h * 1.05); g.drawImage(b.wet(q, z * 2, Math.round(z * 1.7)), w / 2 - z * .62, h / 2 - z * .5, z * 1.24, z); } g.globalAlpha = .9; g.drawImage(paper, 0, 0, w, h); g.restore();
  const line = make('canvas', 'line'), s = make('canvas', 'pin'); s.width = s.height = 168; e.append(line, s); stones(page, b, [[s, p, 94, () => ({ eaten: o.eaten(p), bare: false, pen: 2 })]]);
  const sx = T.map(t => [t[0], t[1]]); put(page, line, w, h, 'tear ' + p.id, [{ p: sx, w: 1.2, calm: .5 }, { p: sx.slice(56, 88).map(([x, y]) => [x + 2, y + 4.4]), w: .6, once: 1, calm: .5 }], { draw: 1.1, then: () => e.classList.add('on') });
}

// ----------------------------------------------------- what the salt stone is
async function about(d, o) {
  const page = 'more', t = d.querySelector('.text'), h = d.querySelector('h1'), b = o.board, R = root.Hand.rng('about'), rtl = o.rtl; stop(page); for (const e of d.querySelectorAll('.drawn')) e.remove();
  // our own stone, on a line that runs under the title. Salt has come off it
  { const w = h.offsetWidth, c = make('canvas', 'drawn top'), H = 150, k = 2.75, x = rtl ? 0 : w - 48 * k, L = root.STONE.lines.map(([z, q]) => ({ p: q.slice(1).split('L').map(e => { const [u, v] = e.split(' ').map(Number); return [x + u * k, 126 - (40.3 - v) * k]; }), w: Math.max(.6, z * .95), calm: .7, once: 1 })), Y = 126, side = rtl ? [x + 47 * k, w + 30] : [-30, x + 1 * k]; L.push({ p: run(R, side[0], Y - 6, side[1], Y - 6), w: 1.3 }, { p: rtl ? run(R, -30, Y - 6, x + 7 * k, Y - 6) : run(R, x + 46 * k, Y - 6, w + 30, Y - 6), w: 1.3 }); L.push(...grains(R, 15, (R, i) => { const u = Math.pow(R(), 1.4) * 170; return [rtl ? x + 42 * k + u : x + 6 * k - u, Y + R.in(3, 17), i < 5 ? R.in(3.6, 5.6) : R.in(.9, 3)]; })); c.style.width = w + 'px'; h.append(c); put(page, c, w, H, 'top', L, { draw: 1.8 }); }
  if (o.lang) edge(page, o.lang, 23); for (const e of d.querySelectorAll('.keep:not([hidden]),.add:not([hidden])')) edge(page, e, 24);
  let pages = null; try { pages = await (root.Leaf.pages = root.Leaf.pages || fetch('pages.json').then(r => r.json())); } catch (e) { root.Leaf.pages = null; } if (!d.open || t.children.length !== 4 || t.querySelector('.pic')) return;
  const pic = (k, i) => { if (!pages || !pages[k]) return null; const s = pages[k], f = make('div', 'pic ' + k), c = make('canvas'), W = make('canvas', 'wash'); f.style.aspectRatio = s.w + '/' + s.h; W.width = s.w * 1.5; W.height = s.h * 1.5; if (o.colour) { const g = W.getContext('2d'); g.scale(1.5, 1.5); for (const [n, e] of s.wet.entries()) wash(g, ...e, k + n); f.append(W); } f.append(c); t.children[i].prepend(f); put(page, c, s.w, s.h, 'page ' + k, s.strokes, { draw: 2.6, then: () => f.classList.add('on') }); return f; };
  pic('door', 0); pic('same', 1); const year = pic('year', 3);
  // four that were really given, each over its own name. No two alike
  const pool = o.places.slice(), four = []; while (pool.length && four.length < 4) { const i = pool.findIndex(p => !four.some(q => Math.abs((q.stone.tint || 0) - (p.stone.tint || 0)) < .12)); four.push(pool.splice(Math.max(0, i), 1)[0]); }
  if (four.length > 1) { const f = make('div', 'pic shelf'), c = make('canvas', 'board'), L = []; f.append(c); for (const p of four) { const u = make('button'), s = make('canvas'), n = make('span'); s.width = s.height = 190; n.textContent = o.name(p); u.append(s, n); u.onclick = () => o.go(p); f.append(u); L.push([s, p, 88, { pen: 1.6, stand: 1 }]); } t.children[2].prepend(f); stones(page, b, L); const w = f.offsetWidth, y = L[0][0].offsetHeight - 1; put(page, c, w, y + 26, 'shelf', [{ p: run(R, 0, y, w, y), w: 1.3 }, { p: run(R, 0, y + 6, w, y + 6, .5), w: .7 }, ...grains(R, 11, R => { const x = R.in(8, w - 8), r = R.in(1, 3.6); return [x, y - r - .6, r]; })], { draw: 1.1 }); }
  // the stone at the middle of the year: there, and then only the place where it was
  if (year && four.length) { const p = four[0], s = make('canvas', 'has'), g = make('canvas', 'gone'), e = p.stone.edge, x = g.getContext('2d'); s.width = s.height = g.width = g.height = 200; x.scale(2, 2); x.strokeStyle = inkc(); x.lineWidth = 1.7; x.lineCap = 'round'; x.setLineDash([4.5, 5]); x.beginPath(); for (let i = 0; i < e.length; i += 2) x[i ? 'lineTo' : 'moveTo'](50 + (e[i] - 50) * .92, 50 + (e[i + 1] - 50) * .92); x.closePath(); x.stroke(); year.append(g, s); stones(page, b, [[s, p, 92, { pen: 1.6 }]]); }
}

root.Leaf = { table, words, scrap, about, stop, edge };
})(self);
