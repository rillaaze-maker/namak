/* board.js: the city as a board you fly over.
 *
 * Two canvases. The lower one is the drawn map, on the graphics card, so it can
 * tilt, shake like a hand-drawn film, take light and colour, and give a little
 * when something lands on it. The upper one holds what stands on the map: stones,
 * what flowers around them, weather, and falling salt.
 *
 * The city is ink. Colour comes from the stones: it blooms around each one, and
 * further around those whose salt you have eaten. Only the places are bright, so
 * the eye goes to them and nowhere else.
 *
 * The light is where the sun is over that city now, worked out from the date. The
 * weather is the weather there. One unit of the board is one millimetre of a
 * sheet one metre wide, and salt falls on it as salt falls.
 */
(function (root) {
'use strict';
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const SIDE = 504, IN = 1008, FULL = 1024, EDGE = 8, TOP = 15, CLOSE = 28;      // CLOSE: how near one can come where there are small streets

// ------------------------------------------------------------- the lower canvas
const VERT = `attribute vec2 a; uniform vec4 rect; uniform vec4 cam; uniform vec4 lens; varying vec2 uv; varying vec2 at; varying float deep;
void main(){ at = rect.xy + a * rect.zw; vec2 q = (at - cam.xy) * cam.z; deep = 1. - q.y * lens.y / lens.w; uv = a; gl_Position = vec4(q.x * cam.w, -q.y * lens.x * lens.z, 0., deep); }`;
// Shared by ink and colour: how the hand shakes, what a landing does, how far one sees
const HAND = `precision highp float; varying vec2 uv; varying vec2 at; varying float deep; uniform sampler2D tex; uniform vec4 shake; uniform vec4 hit[4]; uniform vec4 show; uniform float k; uniform float px; uniform float fade; uniform float dust;
// A square of the small streets does not fade in. It comes grain by grain, in drifts, as salt lands
float come(){ if (dust < .5) return fade; vec2 c = mod(floor(at * px / 2.2), 289.), q = at * px; float n = fract(sin(dot(c, vec2(12.9898, 78.233))) * 437.585), d = .5 + .25 * sin(q.x * .023 + 1.7 * sin(q.y * .011)) + .25 * sin(q.y * .027 + 1.3 * sin(q.x * .013)), e = .5 * n + .5 * d; return smoothstep(e, e + .22, fade * 1.22); }
vec2 moved(){
  vec2 q = at * px, o = vec2(sin(q.y * .13 + shake.x) + sin(q.x * .071 + shake.y), sin(q.x * .117 + shake.z) + sin(q.y * .067 + shake.x)) * shake.w;
  for (int i = 0; i < 4; i++) { vec2 d = at - hit[i].xy; float l = length(d) + .001, e = (l - hit[i].z) * k / 16.; o += d / l * hit[i].w * exp(-e * e); }
  return (uv * ${IN}. + ${EDGE}. + clamp(o, -3.6, 3.6) * 2.) / ${FULL}.; }
float seen(){ float r = length(at - show.xy) + 26. * sin(at.x * .043 + 1.) * sin(at.y * .057) + 9. * sin(at.x * .21) * sin(at.y * .17 + 2.); return (1. - smoothstep(1.5, 2.5, deep)) * (1. - smoothstep(show.z - 46., show.z, r)); }
`;
const INK = HAND + `void main(){ float a = come(); gl_FragColor = vec4(vec3(1. - (1. - texture2D(tex, moved()).r) * seen()) * a, a); }`;
const WASH = HAND + `void main(){ float a = come(); gl_FragColor = vec4(texture2D(tex, moved()).rgb * seen() * a, a); }`;
// A soft round spot on the ground: red is bloom, green is a cloud's shadow, blue is a lamp
const SPOT = `precision highp float; varying vec2 uv; varying vec2 at; uniform vec3 kind; uniform float seed;
void main(){ vec2 d = uv * 2. - 1.; float a = atan(d.y, d.x), r = length(d) * (1. + .1 * sin(a * 3. + seed) + .06 * sin(a * 5. + seed * 2.3) + .035 * sin(a * 11. + seed * 4.1)); float v = 1. - smoothstep(.0, 1., r); gl_FragColor = vec4(kind * v, 1.); }`;
// Everything together. Paint is thinner in the middle of a wash and gathers at its edge
const FLAT = `attribute vec2 a; varying vec2 uv; void main(){ uv = a; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;
const LAST = `precision highp float; varying vec2 uv; uniform sampler2D ink; uniform sampler2D wash; uniform sampler2D spot; uniform sampler2D grain; uniform vec4 view; uniform vec4 lens; uniform vec2 one; uniform vec3 pal[13]; uniform float full; uniform float on; uniform float night; uniform float dark; uniform float snow; uniform float wet;
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return texture2D(grain, (i + f + .5) / 256.).r; }
void main(){
  vec2 v = (vec2(uv.x, 1. - uv.y) - .5) * view.zw; float Y = v.y * lens.w / max(lens.w * .1, lens.w * lens.x + v.y * lens.y); vec2 at = view.xy + vec2(v.x * (lens.w - Y * lens.y) / lens.w, Y) / lens.z;
  float line = 1. - texture2D(ink, uv).r; vec3 s = texture2D(spot, uv).rgb, m = texture2D(wash, uv).rgb;
  float g1 = n(at * .11) * .6 + n(at * .33) * .4, g2 = n(at * 1.7);
  float b = max(full, smoothstep(.2, .34, s.r + (g1 - .5) * .22)) * on;
  float rim = on * (1. - full) * smoothstep(.2, .25, s.r + (g1 - .5) * .22) * (1. - smoothstep(.25, .4, s.r + (g1 - .5) * .22));
  vec3 e = abs(m - texture2D(wash, uv + one * 2.2).rgb) + abs(m - texture2D(wash, uv - one * 2.2).rgb);
  float street = smoothstep(.8, .96, m.g) * (1. - smoothstep(.3, .6, m.r)), brick = smoothstep(.5, .75, min(m.r, m.g)), quarter = clamp((m.g - .2) / .55, 0., 1.);
  vec3 c = mix(pal[0], mix(mix(pal[1], pal[2], smoothstep(0., .5, quarter)), pal[3], smoothstep(.5, 1., quarter)), smoothstep(.08, .2, m.g));
  c = mix(c, mix(pal[6], pal[7], smoothstep(.27, .45, m.b)), smoothstep(.05, .22, m.b) * (1. - smoothstep(.5, .6, m.b)) * (1. - step(.12, m.g) * .75));
  c = mix(c, pal[8], street); c = mix(c, pal[9], brick);
  c = mix(c, mix(pal[4], pal[5], smoothstep(.62, .95, m.r)), smoothstep(.12, .5, m.r) * (1. - brick) * (1. - street));
  c = mix(c, pal[10], smoothstep(.6, .85, m.b) * (1. - step(.6, min(m.r, m.g)))); c = mix(c, pal[8], smoothstep(.6, .9, min(m.b, min(m.r, m.g))));
  c = mix(c, c * c, clamp((e.r + e.g * .8 + e.b) * .3, 0., .32) * (1. - night * .7)); c = mix(c, pal[0], .16 * g1 + .07 * g2 * (1. - night));
  vec3 ground = mix(vec3(1.), pal[0], night); c = mix(ground, c, b); c = mix(c, c * vec3(.93, .87, .83), rim * .55 * (1. - night));
  c = mix(c, mix(vec3(.97, .98, 1.), vec3(.42, .47, .62), night * on), snow * on * mix(smoothstep(.25, .75, g1 + .25 * g2), .5 + .22 * g1, night) * (1. - .8 * street));
  float under = smoothstep(.2, .26, s.g + (g1 - .5) * .16), hl = abs(fract((at.x + at.y * .62 + .9 * n(at * .07)) / 4.6) - .5) * 4.6, hw = .34 / lens.z + .12; float shade = under * (1. - smoothstep(hw, hw + .7 / lens.z, hl)); c *= 1. - on * .07 * under; c = mix(c, c * vec3(.86, .9, .95), wet * on);
  c += on * night * s.b * s.b * pal[12] * .85;
  vec3 pen = mix(vec3(.0), pal[11], max(on * b, night)); float lay = max(line * mix(dark, mix(dark, 1., .5), b), shade * .34 * (.6 + .4 * g2) * (1. - night)); gl_FragColor = vec4(mix(c, pen, lay), 1.);
}`;
const hex = a => a.split(' ').flatMap(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
//            paper  three quarters       park   trees  hill   high   street brick  water  ink    lamp
const LIGHT = {
  day:   hex('fffdf7 fdeec6 fbd6a8 f4bfa6 b4d58f 5d9f5f e9dcae c9b277 fffaf0 dd7a55 62bcc4 2b1c14 ffd58a'),
  gold:  hex('fff4e6 ffe0ad ffbf94 f2a099 c0bf77 7f9356 f0c794 cf9468 fff1d6 d9644a 7fb4c4 3a1c1c ffc680'),
  night: hex('141824 262b3c 3b3138 4c352f 1f3f38 3f8268 1c2230 262e40 f0b65c cf6c4b 2a6f8f f0e7d3 ffbe62'),
};
const COAL = hex('0f1013 f3efe4');               // ink only, at night: the same drawing in chalk
const INKS = ['paper', 'quarter1', 'quarter2', 'quarter3', 'park', 'trees', 'hill', 'high', 'street', 'brick', 'water', 'ink', 'lamp'];
// A colour changed for the day carries into the evening and the night by as much, unless those were chosen too
function paints(own) {
  own = own || {}; const o = {}; for (const w in LIGHT) { o[w] = LIGHT[w].slice(); INKS.forEach((k, i) => { const c = (own[w] || {})[k], d = (own.day || {})[k]; for (let j = 0; j < 3; j++) { const n = i * 3 + j, v = h => parseInt(h.slice(1 + j * 2, 3 + j * 2), 16) / 255; if (c) o[w][n] = v(c); else if (d && w !== 'day' && k !== 'ink' && k !== 'lamp') o[w][n] = clamp(o[w][n] * clamp((v(d) + .02) / (LIGHT.day[n] + .02), .3, 2.4), 0, 1); } }); } return o;
}
// Where the sun stands over a place now, in degrees above the horizon
function sun(lat, lon, t) { const d = t / 864e5 - 10957.5, r = Math.PI / 180, g = (357.529 + .98560028 * d) * r, l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r, ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), H = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * r - ra; return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(H)) / r; }
// Salt as it is found: clear, rose and amber from iron, violet and blue where
// the crystal itself was strained, as in Semnan
const SALT = [[30, '#ffffff', '#a9d3df'], [54, '#ffe1dc', '#ec8088'], [74, '#fff0c4', '#f0a03c'], [92, '#dcebff', '#4a82dc'], [100, '#f4ecfb', '#a48bc4']], rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), ink3 = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * clamp(t, 0, 1))).join() + ')';
const saltOf = s => SALT.find(e => (s.tint || 0) < e[0]) || SALT[0];

// Six fair-weather clouds. A cumulus has a flat floor, at the height where the rising air turns to
// water, and heaps on top of it; so a row of circles stands on a line, and larger ones stand on them
const PUFFS = Array.from({ length: 6 }, (_, k) => {
  let s = 71 + k * 977; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, c = [], m = 5 + k % 2, n = 2 + k % 3; for (let i = 0; i < 9; i++) R();
  for (let i = 0; i < m; i++) { const t = i / (m - 1) * 2 - 1, r = .085 + .075 * (1 - t * t) + R() * .022; c.push([t * .37, -r, r]); } for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) * 2 - 1 : 0, r = .125 + R() * .05 - Math.abs(t) * .02; c.push([t * .085 * n + (R() - .5) * .05, -.215 - (1 - t * t) * .07 - R() * .04, r]); }
  const heap = (f, e) => { const p = new Path2D(); c.forEach(([x, y, r], i) => { const a = x + .0055 * Math.sin(i * 7 + f * 2.1), b = y + .004 * Math.sin(i * 5 + f * 3.7); p.moveTo(a + r - e, b - e); p.arc(a, b - e, r - e, 0, TAU); }); p.moveTo(.37, -.1 - e); for (let i = 14; i >= 0; i--) { const x = -.37 + .74 * i / 14; p.lineTo(x, -e * 2 + .0065 * Math.sin(x * 13 + k * 2 + f * .5) + .004 * Math.sin(x * 31 + k)); } p.lineTo(-.37, -.1 - e); p.closePath(); return p; };
  const curl = new Path2D(), top = c.slice(m); top.forEach(([x, y, r], i) => { if (i % 2) { curl.moveTo(x + r * .1, y - r * .56); curl.arc(x, y, r * .57, 4.9, 5.9); } else { curl.moveTo(x + Math.cos(3.3) * r * .6, y + Math.sin(3.3) * r * .6); curl.arc(x, y, r * .6, 3.3, 4.55); } }); const [a, b, r] = c[m - 2]; curl.moveTo(a + Math.cos(4.4) * r * .55, b + Math.sin(4.4) * r * .55); curl.arc(a, b, r * .55, 4.4, 5.8); for (const [x, y, l] of [[-.3, -.034, .1], [-.13, -.026, .06], [.12, -.032, .13]]) { curl.moveTo(x, y); curl.lineTo(x + l, y + .002); }
  return { at: [0, 1, 2].map(f => heap(f, 0)), lit: [0, 1, 2].map(f => heap(f, .022)), curl };
});

const heave = (c, P, f, z, D, [top, base, line], curls) => { c.save(); c.translate(.4 * D, .7 * D); c.scale(z, z); c.strokeStyle = line; c.lineWidth = 3.3 * D / z; c.stroke(P.at[f]); c.restore(); c.save(); c.scale(z, z); c.fillStyle = base || top; c.fill(P.at[f]); if (base) { c.fillStyle = top; c.fill(P.lit[f]); } if (curls) { c.strokeStyle = line; c.lineWidth = 1.4 * D / z; c.stroke(P.curl); } c.restore(); };

class Board {
  constructor(host, o) {
    this.o = Object.assign({ path: 'map/', lang: 'fa', look: 'ink', tap() {}, ground() {}, moved() {} }, o); this.host = host;
    this.low = document.createElement('canvas'); this.top = document.createElement('canvas'); for (const c of [this.low, this.top]) { c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none'; c.setAttribute('aria-hidden', 'true'); host.append(c); }
    this.c = this.top.getContext('2d'); this.cam = { x: 500, y: 333, s: 1, p: 0 }; this.lean = 0;       // lean: tilt asked for on top of the usual
    this.places = []; this.stones = new Map(); this.grains = []; this.hits = []; this.show = { x: 500, y: 333, r: 1e5 }; this.tiles = new Map(); this.busy = 0; this.turn = 0; this.f = 0; this.pop = new Map(); this.eaten = new Set(); this.w = this.h = 0; this.anim = null; this.push = null; this.paint = o && o.look && o.look !== 'ink' ? 1 : 0; this.whole1 = o && o.look === 'full' ? 1 : 0; this.hour = o ? o.hour : undefined; this.sky = { clouds: [], rain: 0, snow: 0, wind: 6, from: 250, known: false }; this.fingers = new Map(); this.dirty = true; this.woke = performance.now();
    this.veil = this.o.dark === true ? 1 : 0; this.alone = 0; this.face = "'Namak Own','Namak Names',serif"; this.type = 1; this.dress(this.o.how); this.start(); this.listen(); new ResizeObserver(() => this.size()).observe(host); this.size();
    const loop = t => { requestAnimationFrame(loop); this.tick(t); }; requestAnimationFrame(loop);
  }
  // what the panel chose. Nothing chosen is the guide as it was designed
  dress(d) { d = d || {}; this.how = Object.assign({ stone: 1, reach: 1, shake: 1 }, d); this.shows = k => !(d.show && d.show[k] === false); this.pal = paints(d.colours); if (!this.shows('clouds')) this.sky.clouds = []; this.woke = performance.now(); this.dirty = true; }
  // ---- the graphics card
  start() {
    const g = this.g = this.low.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'low-power' }); if (!g) return;
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x)); return x; };
    const prog = (v, f, names) => { const p = g.createProgram(), u = {}; g.attachShader(p, sh(g.VERTEX_SHADER, v)); g.attachShader(p, sh(g.FRAGMENT_SHADER, f)); g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p); for (const n of names) u[n] = g.getUniformLocation(p, n); return { p, u }; }, hand = ['rect', 'cam', 'lens', 'tex', 'shake', 'hit', 'show', 'k', 'px', 'fade', 'dust'];
    this.pen = prog(VERT, INK, hand); this.brush = prog(VERT, WASH, hand); this.dab = prog(VERT, SPOT, ['rect', 'cam', 'lens', 'kind', 'seed']); this.last1 = prog(FLAT, LAST, ['ink', 'wash', 'spot', 'grain', 'view', 'lens', 'one', 'pal', 'full', 'on', 'night', 'dark', 'snow', 'wet']); this.rooms = null;
    const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    this.white = g.createTexture(); g.bindTexture(g.TEXTURE_2D, this.white); g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE, 1, 1, 0, g.LUMINANCE, g.UNSIGNED_BYTE, new Uint8Array([255])); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
    this.none = g.createTexture(); g.bindTexture(g.TEXTURE_2D, this.none); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 1, 1, 0, g.RGB, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0])); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
    this.grain = g.createTexture(); g.bindTexture(g.TEXTURE_2D, this.grain); const spk = new Uint8Array(65536); for (let i = 0, a = 7; i < 65536; i++) { a = (a * 16807) % 2147483647; spk[i] = a >> 8; } g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE, 256, 256, 0, g.LUMINANCE, g.UNSIGNED_BYTE, spk); for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR);
    this.sharp = g.getExtension('EXT_texture_filter_anisotropic');
    if (!this.back) { this.back = 1; this.low.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); this.low.addEventListener('webglcontextrestored', () => { this.lost = false; this.tiles.clear(); this.start(); this.size(); }); }
  }
  room(w, h) { const g = this.g, t = g.createTexture(), f = g.createFramebuffer(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, f, w, h }; }
  size() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; const d = Math.min(2, devicePixelRatio || 1), first = !this.w; this.w = w; this.h = h; this.d = d; for (const c of [this.low, this.top]) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    this.D = 1.15 * Math.max(h, w * .7); if (this.g && !this.lost) { const g = this.g; if (this.rooms) for (const r of this.rooms) { g.deleteTexture(r.t); g.deleteFramebuffer(r.f); } const W = this.low.width, H = this.low.height; this.rooms = [this.room(W, H), this.room(W >> 1, H >> 1), this.room(W >> 2, H >> 2)]; } const B = this.body; this.least = Math.min(w / (B[2] - B[0]), h / (B[3] - B[1])) * .94; this.sea = null; if (!first && this.map) this.hold(); this.dirty = true;
  }
  // ---- a city
  async open(id, lang, places) {
    const r = await fetch(this.o.path + id + '/map.json'); if (!r.ok) throw new Error('no map'); const m = await r.json();
    m.lang = m.langs.includes(lang) ? lang : m.langs[0]; m.have = new Map(); for (const [n, w] of [[m.lang, ''], ['wash', 'w']]) for (const k in m.tiles[n] || {}) { const [a, b, c] = m.tiles[n][k]; m.have.set(w + k, [this.o.path + id + '/' + n + (c || '') + '.bin?v=' + m.v, a, b]); } if (m.near) for (const k in m.near.tiles) m.have.set('n' + k, [this.o.path + id + '/near.bin?v=' + m.near.v, ...m.near.tiles[k]]); this.map = m; this.ink1 = this.sea = null; this.square = null; this.id = id; const s = { w: m.w, h: m.h, seed: m.seed, geo: m.geo }; this.to = root.Hand.projector(s); this.from = root.Hand.unprojector(s);
    for (const t of this.tiles.values()) if (t.tex && !t.blank) this.g.deleteTexture(t.tex); this.tiles.clear(); this.level = undefined; this.fadeIn = {}; this.aside(m, id); this.size(); if (places) this.set(places); this.dirty = true;
  }
  // The small streets are drawn beside the page (near.js), once somebody comes that close. A phone that cannot do it keeps the ready pictures
  aside(m, id) {
    this.busy1 = 0; const old = this.aid; if (!m.near || !this.o.near || !root.Worker || !root.OffscreenCanvas || !root.DecompressionStream) { this.aid = null; return; }
    const a = this.aid = old || { wait: new Map(), n: 0, turn: 0 }, dead = () => { if (this.aid === a) { this.aid = null; this.hold(); this.dirty = true; } if (a.w) a.w.terminate(); for (const q of a.wait.values()) q.no(new Error('no')); a.wait.clear(); this.busy1 = 0; }; a.turn++;
    const start = () => { if (!a.w) { a.w = new Worker(this.o.near); a.w.onerror = dead; a.w.onmessage = e => { const v = e.data; if (v.ready !== undefined) { if (!v.ready) dead(); return; } const q = a.wait.get(v.id); if (!q) return; if (v.come) { q.t.half = 1; this.dirty = true; return; } a.wait.delete(v.id); v.error || v.gone ? q.no(new Error(v.error || 'gone')) : q.yes(v.b); }; } if (a.open !== a.turn) { a.open = a.turn; a.w.postMessage({ open: Object.assign({ seed: m.seed }, m.near), from: new URL(this.o.path + id + '/', location.href).href, lang: m.lang, turn: a.turn }); } };
    a.square = (l, i, j, w, t) => new Promise((yes, no) => { try { start(); } catch (e) { dead(); return no(e); } a.wait.set(++a.n, { yes, no, t }); a.w.postMessage({ id: a.n, l, i, j, w, turn: a.turn }); });
  }
  deep() { return this.map && this.aid && !this.square ? 6 : 4; }
  top1() { return this.map && this.aid && !this.square ? CLOSE : TOP; }
  set(places) { this.places = places.filter(p => p.at).map(p => { const [x, y] = this.to(p.at[0], p.at[1]); return Object.assign({}, p, { x, y }); }); this.dirty = true; }
  // the camera leans over as it comes down, as anyone does over a table
  tilt(s) { return clamp((.02 + .78 * step(Math.log2(1.1), Math.log2(7), Math.log2(s))) + this.lean, 0, .94); }
  aim() { this.cam.p = this.tilt(this.cam.s); this.cp = Math.cos(this.cam.p); this.sp = Math.sin(this.cam.p); }
  project(x, y, z) { const { cam } = this, X = (x - cam.x) * cam.s, Y = (y - cam.y) * cam.s, Z = (z || 0) * cam.s, k = this.D / Math.max(this.D * .05, this.D - Y * this.sp - Z * this.cp); return [this.w / 2 + X * k, this.h / 2 + (Y * this.cp - Z * this.sp) * k, k]; }
  ground(sx, sy) { const v = sy - this.h / 2, Y = v * this.D / Math.max(this.D * .12, this.D * this.cp + v * this.sp), k = this.D / (this.D - Y * this.sp); return [this.cam.x + (sx - this.w / 2) / k / this.cam.s, this.cam.y + Y / this.cam.s]; }
  get body() { const m = this.map; return (m && m.body) || [0, 0, 1000, m ? m.h : 667]; }      // where on the sheet the city is
  hold() { if (this.alone) return this.aim(); const c = this.cam, B = this.body; c.s = clamp(c.s, this.least, this.top1()); const w = this.w / c.s / 2, h = this.h / c.s / 2, a = Math.min((B[2] - B[0]) / 2, w * .75), b = Math.min((B[3] - B[1]) / 2, h * .75); c.x = clamp(c.x, B[0] + a, B[2] - a); c.y = clamp(c.y, B[1] + b, B[3] - b); this.aim(); }
  // ---- squares of the map
  need() {
    const m = this.map, L = clamp(Math.round(Math.log2(this.cam.s) + .12), 0, this.deep() - 1); if (this.level !== L) { this.was = this.level; this.level = L; this.fadeIn[L] = this.was === undefined ? 1 : 0; if (L > 3 && !(this.was > 3)) { this.since = this.now; setTimeout(() => { this.dirty = true; }, 520); } }      // half a second without streets, and the last ready pictures are asked for as well
    const p = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(q => this.ground(q[0], q[1])), x0 = Math.min(...p.map(q => q[0])), x1 = Math.max(...p.map(q => q[0])), y0 = Math.min(...p.map(q => q[1])), y1 = Math.max(...p.map(q => q[1]));
    return l => { const u = SIDE / 2 ** l, nx = Math.ceil(1000 / u - 1e-6), ny = Math.ceil(m.h / u - 1e-6), o = []; for (let j = Math.max(0, Math.floor(y0 / u)); j <= Math.min(ny - 1, Math.floor(y1 / u)); j++) for (let i = Math.max(0, Math.floor(x0 / u)); i <= Math.min(nx - 1, Math.floor(x1 / u)); i++) { const q = this.project((i + .5) * u, (j + .5) * u); if (q[2] > .38) o.push([l, i, j, u, Math.hypot(q[0] - this.w / 2, q[1] - this.h / 2)]); } return o.sort((a, b) => a[4] - b[4]); };
  }
  tile(l, i, j, w) {
    const k = (w ? 'w' : '') + l + '_' + i + '_' + j, h = l > 3 ? this.map.have.get('n' + (i >> (l - 3)) + '_' + (j >> (l - 3))) : this.map.have.get(k), own = this.square; let t = this.tiles.get(k); if (t) { t.used = this.now; if (t.turn === this.turn || t.asked === this.turn) return t; }
    else if (!own && !h) { t = { tex: w ? this.none : this.white, a: 1, used: 0, blank: 1, turn: this.turn }; this.tiles.set(k, t); return t; }
    if (l > 3) return this.fine(k, l, i, j, w, t);
    if (this.busy >= 6) return t || null; this.busy++; if (!t) { t = { a: 0, used: this.now, w, turn: this.turn }; this.tiles.set(k, t); } t.asked = this.turn; const turn = this.turn, tiles = this.tiles;
    (own ? own(l, i, j, w) : !h ? Promise.resolve(null) : root.piece(...h).then(b => new Blob([b], { type: 'image/png' })).then(b => (root.createImageBitmap ? createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : new Promise((y, n) => { const e = new Image(); e.onload = () => y(e); e.onerror = n; e.src = URL.createObjectURL(b); })))).then(b => { if (turn !== this.turn || tiles.get(k) !== t) { if (b && b.close) b.close(); return; } t.turn = turn; if (b && l === 0 && !w) this.inked(b, i, j, SIDE); if (b) t[t.tex ? 'next' : 'img'] = b; else { if (t.tex && !t.blank) this.g.deleteTexture(t.tex); t.tex = w ? this.none : this.white; t.a = t.blank = 1; } this.dirty = true; }).catch(() => { t.bad = 1; setTimeout(() => { if (tiles.get(k) === t && t.asked === turn) { if (t.tex) t.asked = undefined; else tiles.delete(k); } this.dirty = true; }, 4000); }).finally(() => { if (turn === this.turn) this.busy--; this.dirty = true; });
    return t;
  }
  fine(k, l, i, j, w, t) {
    const a = this.aid, tiles = this.tiles, turn = this.turn; if (!a || this.busy1 >= 4) return t || null; this.busy1++; if (!t) tiles.set(k, t = { a: 0, used: this.now, w, dust: 1, turn }); t.asked = turn;
    a.square(l, i, j, w, t).then(b => { if (tiles.get(k) !== t) { if (b) b.close(); return; } if (b) t.img = b; else { t.tex = w ? this.none : this.white; t.blank = 1; } }).catch(() => { t.bad = 1; setTimeout(() => { if (tiles.get(k) === t && !t.tex) tiles.delete(k); this.dirty = true; }, 4000); }).finally(() => { if (this.aid === a) this.busy1 = Math.max(0, this.busy1 - 1); this.dirty = true; }); return t;
  }
  // Another drawing of the same city. Each square stays until its new one is ready, so nothing blinks
  redraw(square) { this.square = square || null; this.turn++; this.busy = 0; this.dirty = true; }
  upload(t) {
    const g = this.g, x = t.tex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, x); const f = t.w ? g.RGB : g.LUMINANCE; g.texImage2D(g.TEXTURE_2D, 0, f, f, g.UNSIGNED_BYTE, t.img); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); for (const e of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, e, g.CLAMP_TO_EDGE); if (this.sharp) g.texParameteri(g.TEXTURE_2D, this.sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4); if (t.img.close) t.img.close(); t.img = null;
  }
  paper(dt) {
    const g = this.g, m = this.map; if (!g || this.lost || !this.rooms) return; const { cam } = this, at = this.need(), L = this.level, on = this.paint, f = this.f, still = calm() ? 0 : .16 * this.how.shake, h = new Float32Array(16); this.fadeIn[L] = Math.min(1, this.fadeIn[L] + dt / 260); this.hits.slice(-4).forEach((q, i) => h.set([q.x, q.y, q.r, q.a], i * 4)); let sent = 0, more = false, whole = true, late = 0;
    const use = p => { g.useProgram(p.p); const u = p.u; if (u.cam) { g.uniform4f(u.cam, cam.x, cam.y, cam.s, 2 / this.w); g.uniform4f(u.lens, this.cp, this.sp, 2 / this.h, this.D); } if (u.shake) { g.uniform1f(u.k, cam.s); g.uniform4f(u.show, this.show.x, this.show.y, this.show.r, 0); g.uniform1f(u.px, 2 ** L); g.uniform4f(u.shake, f * 2.1, f * 3.7, f * 5.3, still); g.uniform4fv(u.hit, h); } return u; }, into = (r, c) => { g.bindFramebuffer(g.FRAMEBUFFER, r ? r.f : null); g.viewport(0, 0, r ? r.w : this.low.width, r ? r.h : this.low.height); if (c) { g.clearColor(c[0], c[1], c[2], 1); g.clear(g.COLOR_BUFFER_BIT); } };
    const draw = (u, q, a, w) => { const t = this.tile(q[0], q[1], q[2], w); if (!t || t.turn !== this.turn || t.next || t.img) late++; if (!t || (!t.tex && !t.img)) return false; if (t.next) { if (sent > 1) more = true; else { const old = t.blank ? null : t.tex; sent++; t.img = t.next; t.next = null; t.blank = 0; this.upload(t); if (old) g.deleteTexture(old); } } if (!t.tex) { if (sent > 1) { more = true; return false; } sent++; this.upload(t); } if (t.a < 1) { t.a = Math.min(1, t.a + dt / (t.dust ? (calm() ? 120 : 900) : 240)); more = true; } g.bindTexture(g.TEXTURE_2D, t.tex); g.uniform4f(u.rect, q[1] * q[3], q[2] * q[3], q[3], q[3]); g.uniform1f(u.fade, a * t.a); g.uniform1f(u.dust, t.dust && t.a < 1 && !calm() ? 1 : 0); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); return t.a >= 1; };
    const layer = (u, top, w) => { const key = w ? 'w' : '', has = q => { const t = this.tiles.get(key + q[0] + '_' + q[1] + '_' + q[2]); return t && t.tex && t.a >= 1; }, want = at(top), a = top === L && top < 4 ? this.fadeIn[L] : 1; if (a < 1 || !want.every(has)) { const under = []; for (let l = 0; l < top; l++) under.push(l); if (!w) { if (this.was > L) under.push(this.was); else if (this.was !== undefined && this.was < L && !(L > 3 && this.was < 3)) under.push(under.splice(under.indexOf(this.was), 1)[0]); } for (const l of under) for (const q of at(l)) { const t = this.tiles.get(key + q[0] + '_' + q[1] + '_' + q[2]); if (l === 0 || (t && t.tex) || (top > 3 && l === (w ? 2 : 3) && this.now - this.since > 500)) draw(u, q, 1, w); } } for (const q of want) if (!draw(u, q, a, w)) whole = false; };
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); into(this.rooms[0], [1, 1, 1]); layer(use(this.pen), L, false);
    into(this.rooms[1], [0, 0, 0]); if (on > 0 && m.tiles.wash) layer(use(this.brush), L > 3 ? 4 : Math.min(L, 2), true);
    into(this.rooms[2], [0, 0, 0]); if (on > 0) { const u = use(this.dab), dab = (x, y, r, c, s) => { g.uniform4f(u.rect, x - r, y - r, r * 2, r * 2); g.uniform3f(u.kind, c[0], c[1], c[2]); g.uniform1f(u.seed, s); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }; g.blendFunc(g.ONE, g.ONE); for (const p of this.places) { const e = this.pop.has(p.id) ? clamp(this.pop.get(p.id), 0, 1) : 1, b = (p.bloom = mix(p.bloom === undefined ? 0 : p.bloom, e * this.reach(p), 1 - Math.pow(.02, dt / 1000))); if (Math.abs(b - e * this.reach(p)) > .4) this.dirty = true; if (b > 1) dab(p.x, p.y, b, [1, 0, 0], p.x); if (this.dim > .01 && !this.alone) dab(p.x, p.y, 46 / Math.sqrt(cam.s) + 6, [0, 0, .8 * e], p.y); } for (const c of this.sky.clouds) dab(c.x + 14, c.y + 20, c.r * 1.25, [0, .9 * c.a * this.high(), 0], c.seed); }
    into(null); g.disable(g.BLEND); g.useProgram(this.last1.p); const u = this.last1.u; [['ink', 0], ['wash', 1], ['spot', 2]].forEach(([n, i]) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, this.rooms[i].t); g.uniform1i(u[n], i); }); g.activeTexture(g.TEXTURE3); g.bindTexture(g.TEXTURE_2D, this.grain); g.uniform1i(u.grain, 3); g.uniform4f(u.view, cam.x, cam.y, this.w, this.h); g.uniform4f(u.lens, this.cp, this.sp, cam.s, this.D); g.uniform2f(u.one, 1 / this.rooms[1].w, 1 / this.rooms[1].h); g.uniform3fv(u.pal, this.light()); g.uniform1f(u.full, this.whole1); g.uniform1f(u.on, on); g.uniform1f(u.night, this.dim); g.uniform1f(u.dark, mix(mix(.56, .8, step(1, 3, Math.log2(cam.s))), .96, this.dim)); g.uniform1f(u.snow, this.sky.snow); g.uniform1f(u.wet, this.sky.rain); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); g.activeTexture(g.TEXTURE0); g.enable(g.BLEND);
    if (this.o.drawing) {      // how far the small streets are: a square counts half when its lines are here, and whole when it is drawn
      let all = 0, got = 0, bad = false; if (L > 3) for (const [w, l] of on > 0 ? [['', L], ['w', 4]] : [['', L]]) for (const q of at(l)) { const t = this.tiles.get(w + q[0] + '_' + q[1] + '_' + q[2]); all++; if (t) { got += t.tex || t.img ? 1 : t.half ? .5 : 0; if (t.bad) bad = true; } }
      this.o.drawing(all ? got / all : 1, bad);
    }
    if (!whole || more || this.fadeIn[L] < 1) this.dirty = true; this.whole = whole; this.late = late;
    if (this.tiles.size > 170) { const old = [...this.tiles].filter(e => e[1].tex && !e[1].blank && !/^w?0/.test(e[0])).sort((a, b) => a[1].used - b[1].used); for (const [k, t] of old.slice(0, Math.max(0, old.length - 90))) if (t.used !== this.now) { g.deleteTexture(t.tex); this.tiles.delete(k); } }
  }
  reach(p) { return this.o.alone ? 0 : (this.eaten.has(p.id) ? 118 : (this.pick && this.pick.id === p.id) ? 96 : 50) * this.how.reach; }        // how far a stone's colour runs
  // the colours of this moment
  // Light unless the reader asked for the dark, or the panel said to follow the sun. A low sun still warms the paper
  light() { const own = this.hour !== undefined, by = own || this.o.dark === 'sun', a = own ? this.hour : this.map ? sun(this.map.geo.lat, this.map.geo.lon, Date.now()) : 40, d = step(3, 14, by ? a : Math.abs(a)), n = by ? 1 - step(-9, -1, a) : this.veil; this.dim = n; const o = new Float32Array(39); for (let i = 0; i < 39; i++) { const q = i < 3 ? COAL[i] : i > 32 && i < 36 ? COAL[i - 30] : -1; o[i] = mix(mix(this.pal.gold[i], this.pal.day[i], d), q < 0 ? this.pal.night[i] : mix(q, this.pal.night[i], this.paint), n); } this.tone = o; return o; }
  get inkc() { const t = this.tone, d = this.dim || 0; return t && d ? ink3([17, 17, 17], [t[33] * 255, t[34] * 255, t[35] * 255], d) : '#111'; }
  get paperc() { const t = this.tone, d = this.dim || 0; return t && d ? ink3([255, 255, 255], [t[0] * 255, t[1] * 255, t[2] * 255], d) : '#fff'; }
  // ---- stones. The lines are namak_stone.py's; here they only get a pen
  shape(p) {
    const s = p.stone; let o = this.stones.get(s); if (o) return o; const path = (l, f, j) => { const q = new Path2D(); for (let i = 1; i < l.length - 1; i += 2) { const a = f ? j * Math.sin(l[i] * 1.7 + l[i + 1] * .9 + f * 2.4) : 0, b = f ? j * Math.sin(l[i] * 1.1 - l[i + 1] * 1.9 + f * 4.1) : 0; q[i > 1 ? 'lineTo' : 'moveTo'](l[i] + a, l[i + 1] + b); } return q; };
    const ring = e => { const q = new Path2D(); for (let i = 0; i < e.length; i += 2) q[i ? 'lineTo' : 'moveTo'](e[i], e[i + 1]); q.closePath(); return q; }; o = { cut: ring(s.edge), brim: ring(s.brim || s.edge), far: [], near: [], wide: Math.max(...s.far.map(l => l[0])), nib: Math.max(...s.near.map(l => l[0])) }; o.foot = 0; for (let i = 1; i < s.edge.length; i += 2) o.foot = Math.max(o.foot, s.edge[i]);
    for (const f of [0, 1, 2]) { o.far.push(s.far.map(l => [l[0], path(l, f, 1)])); o.near.push(s.near.map(l => [l[0], path(l, f, .5)])); } this.stones.set(s, o); return o;
  }
  stone(c, p, x, y, size, o) {                     // x, y: the middle
    o = o || {}; const q = this.shape(p), k = size / 100, near = size > 84 || o.near, cut = near ? q.cut : q.brim, f = calm() ? 0 : (this.f + Math.round(p.x || 0)) % 3; c.save(); c.translate(x - size / 2, y - size / 2); c.scale(k, k); c.lineCap = c.lineJoin = 'round'; c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.lineWidth = 9 / k; if (!o.bare) { c.strokeStyle = this.paperc; c.stroke(cut); } c.fill(cut);
    const tint = !this.shows('tint') ? 0 : o.tint === undefined ? this.paint : o.tint, F = near ? p.stone.fnear : p.stone.ffar; if (tint > 0 && F) { const e = saltOf(p.stone), A = rgb(e[1]), B = rgb(e[2]), a = (calm() ? 0 : performance.now() / 2600) + (p.x || 0), L = [-.42 + .3 * Math.sin(a), .66, .62 + .2 * Math.cos(a)], al = c.globalAlpha; c.globalAlpha = al * tint; for (const f of F) { const d = f[0] * L[0] + f[1] * L[1] + f[2] * L[2], g = Math.pow(Math.max(0, d), 26); c.fillStyle = c.strokeStyle = ink3(B, g > .02 ? [mix(A[0], 255, g), mix(A[1], 255, g), mix(A[2], 255, g)] : A, .5 + .62 * d); c.lineWidth = .7; c.beginPath(); for (let i = 3; i < f.length; i += 2) c[i > 3 ? 'lineTo' : 'moveTo'](f[i], f[i + 1]); c.closePath(); c.fill(); c.stroke(); } c.globalAlpha = al; }
    c.strokeStyle = '#111'; const pen = o.pen || 2.15; if (o.eaten) { c.save(); c.clip(cut); c.lineWidth = .8 / k; c.beginPath(); for (let i = -100; i < 100; i += 4.2 / Math.max(k, .35)) { c.moveTo(i, 104); c.lineTo(i + 72, -4); } c.stroke(); c.restore(); }
    for (const [w, d] of near ? q.near[f] : q.far[f]) { c.lineWidth = pen * Math.max(.42, w / (near ? q.nib : q.wide)) / k; c.stroke(d); } c.restore();
  }
  // What grows at its foot. Salt lets little grow; this is the other thing the word means: it has salt, it has charm
  flora(p) {
    if (p.flora) return p.flora; let a = Math.sin(p.x * 12.9898 + p.y * 78.233) * 43758.5453; const R = () => { a = Math.sin(a * 1.31 + 7.7) * 43758.5453; return a - Math.floor(a); }, o = []; for (let i = 0; i < 13; i++) { const t = R() * 2 - 1; o.push({ x: t * .66, y: .02 + (1 - t * t) * (R() * .3 - .1), h: .17 + R() * .19, l: R() * .5 - .25, k: i % 3 === 0 ? 0 : i % 3, r: .03 + R() * .018, p: R() * 6.3, e: i > 7 }); } return p.flora = o.sort((q, r) => q.y - r.y);
  }
  grass(c, p, x, y, s, e, front) {
    const t = calm() ? 0 : performance.now() / 1000, w = Math.min(1, this.sky.wind / 38), way = -Math.sin(this.sky.from * Math.PI / 180), col = saltOf(p.stone), on = this.paint, more = this.eaten.has(p.id) || (this.pick && this.pick.id === p.id); c.save(); c.lineCap = 'round'; c.strokeStyle = this.inkc;
    for (const f of this.flora(p)) { if (f.y > .05 !== front || (f.e && !more) || (s < 44 && f.k === 2 && !more)) continue; const h = f.h * s * e, X = x + f.x * s * (1 - .34 * this.alone), Y = y + f.y * s, b = (f.l + way * w * .9 + (.06 + w * .22) * Math.sin(t * (1.6 + w * 2) + f.p)) * h, tx = X + b, ty = Y - h; if (h < 2) continue; c.lineWidth = Math.max(1.3, s / 95); c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + b * .2, Y - h * .6, tx, ty); if (f.k !== 1) for (const m of [-1, 1]) { c.moveTo(X, Y); c.quadraticCurveTo(X + b * .3 + m * h * .1, Y - h * .4, X + b * .7 + m * h * .42, Y - h * .62); } if (on > .5) c.strokeStyle = ink3([63, 107, 69], [126, 176, 134], this.dim || 0); c.stroke(); c.strokeStyle = this.inkc;
      if (f.k === 1) { const r = Math.max(2.3, f.r * s) * e; c.fillStyle = on > .3 ? (col[2] === '#a9d3df' ? '#ffd76a' : col[2]) : '#fff'; c.lineWidth = Math.min(Math.max(1.2, s / 130), r * .26); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + f.p; c.beginPath(); c.arc(tx + Math.cos(a) * r, ty + Math.sin(a) * r * .85, r * .72, 0, TAU); c.fill(); c.stroke(); } c.fillStyle = on > .3 ? '#fff7d6' : '#fff'; c.beginPath(); c.arc(tx, ty, r * .55, 0, TAU); c.fill(); c.stroke(); } }
    c.restore();
  }
  // a loose wash of the stone's own colour, for behind a drawing of what is eaten there
  wet(p, w, h) {
    const e = document.createElement('canvas'), c = e.getContext('2d'), k = saltOf(p.stone), A = rgb(k[1]), B = rgb(k[2]); e.width = w; e.height = h; let a = p.x * 3.1 + p.y; const R = () => { a = Math.sin(a * 1.31 + 7.7) * 43758.5453; return a - Math.floor(a); };
    for (let l = 0; l < 4; l++) { const f = [R() * 6, R() * 6, R() * 6], big = 1 - l * .07; c.globalAlpha = .2; c.fillStyle = c.strokeStyle = ink3(A, B, .3 + l * .13); c.beginPath(); for (let i = 0; i <= 90; i++) { const t = i / 90 * TAU, r = big * (.8 + .09 * Math.sin(t * 2 + f[0]) + .06 * Math.sin(t * 3 + f[1]) + .025 * Math.sin(t * 7 + f[2]) + .012 * Math.sin(t * 17 + f[0])); c[i ? 'lineTo' : 'moveTo'](w * (.5 + (l - 1.5) * .012) + Math.cos(t) * r * w * .5, h * (.57 + (l % 2) * .012) + Math.sin(t) * r * h * .42); } c.fill(); c.lineWidth = w * .005; c.globalAlpha = .13; c.stroke(); }
    c.globalAlpha = 1; c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { c.globalAlpha = .05 + R() * .12; c.beginPath(); c.arc(R() * w, R() * h, w * (.001 + R() * .004), 0, TAU); c.fill(); } return e;
  }
  // every few seconds a face turns to the light
  gleam(c, p, x, y, s) { if (calm()) return; const t = (performance.now() / 1000 + p.x * 1.7 + p.y) % 6.4; if (t > .95) return; const a = Math.sin(t / .95 * Math.PI), q = this.shape(p), e = p.stone.edge; let bx = 0, by = 200; for (let i = 0; i < e.length; i += 2) if (e[i + 1] - e[i] * .5 < by) { by = e[i + 1] - e[i] * .5; bx = i; } const X = x + (e[bx] - 50) / 100 * s, Y = y + (e[bx + 1] - 50) / 100 * s, r = Math.min(26, 7 + s * .12) * a; c.save(); c.translate(X, Y); c.rotate(t * .5); c.fillStyle = this.paint > .3 ? '#fffbe6' : '#fff'; c.strokeStyle = this.inkc; c.lineWidth = 1.2; c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i < 8; i++) { const g = i * TAU / 8, m = i % 2 ? r * .22 : r; c[i ? 'lineTo' : 'moveTo'](Math.cos(g) * m, Math.sin(g) * m); } c.closePath(); c.fill(); c.stroke(); c.restore(); }

  // ---- weather. now: what the sky over that city is doing. Two clouds stay whatever happens, because a map likes them
  weather(now) {
    if (!this.shows('weather')) now = null;
    const o = Object.assign({ cover: 25, rain: 0, snow: 0, wind: 6, from: 250 }, now), n = this.shows('clouds') ? 2 + Math.round(o.cover / 100 * 7 + (o.rain || o.snow ? 1 : 0)) : 0, R = Math.random, old = this.sky.clouds, H = this.map ? this.map.h : 667; Object.assign(this.sky, { rain: clamp(o.rain, 0, 1), snow: clamp(o.snow, 0, 1), wind: o.wind, from: o.from, cover: o.cover, known: !!now }); while (old.length > n) old.pop();
    for (let i = old.length; i < n; i++) { const r = 34 + R() * 30, puff = [], m = 4 + Math.floor(R() * 2); for (let j = 0; j < m; j++) { const t = j / (m - 1) * 2 - 1; puff.push([t * .62, -.12 - (1 - t * t) * (.2 + R() * .16), .2 + (1 - t * t) * .16 + R() * .05]); } old.push({ x: 80 + ((i * .618 + R() * .2) % 1) * 840, y: i < 2 ? 40 + R() * H * .22 : R() * H * .92, r, z: 60 + R() * 50, seed: R() * 9, a: 1, puff, wet: 0 }); } this.dirty = true;
  }
  high() { return 1 - step(1.5, 3.1, this.cam.s); }
  cloud(c, q) {
    const v = this.high(); if (v <= .01) return; const [x, y, k] = this.project(q.x, q.y, q.z), s = q.r * 2.1 * this.cam.s * k; q.px = x; q.py = y; q.ps = s; if (x < -s || x > this.w + s || y < -s || y > this.h + s) return; const f = calm() ? 0 : (this.f >> 1) % 3, key = f + '|' + Math.round((this.dim || 0) * 5) + '|' + Math.round(this.paint * 3) + (q.wet || this.sky.rain ? 'r' : ''); q.img = q.img || new Map();
    if (!q.img.has(key)) { if (q.img.size > 8) q.img.clear(); const e = document.createElement('canvas'), g = e.getContext('2d'), Z = 260; e.width = Z; e.height = Z * .72; g.translate(Z / 2, Z * .56); g.scale(Z / 2.15, Z / 2.15); const put = m => { g.beginPath(); q.puff.forEach(([a, b, r], i) => { const j = .012 * Math.sin(i * 7 + f * 2.1); g.moveTo(a + r + m + j, b); g.arc(a + j, b, r + m, 0, TAU); }); g.moveTo(-.7, .02 + m); g.rect(-.66 - m, -.2, 1.32 + m * 2, .24 + m); g.fill(); }; const grey = q.wet || this.sky.rain, n = this.dim || 0, edge = this.paint > .5 ? ink3([17, 17, 17], [150, 161, 190], n) : this.inkc; g.fillStyle = edge; put(.022); g.fillStyle = this.paint > .5 ? ink3(grey ? [227, 232, 239] : [255, 255, 255], [46, 54, 77], n) : this.paperc; put(0); g.strokeStyle = edge; g.lineWidth = .016; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { const a = -.42 + i * .2 + .02 * f; g.beginPath(); g.moveTo(a, -.03 - (i % 2) * .05); g.lineTo(a + .15, -.05 - (i % 2) * .05); g.stroke(); } const [a, b, r] = q.puff[1]; g.beginPath(); g.arc(a, b, r * .66, 3.5, 4.6); g.stroke(); q.img.set(key, e); }
    c.save(); c.globalAlpha = v * q.a; const e = q.img.get(key); c.drawImage(e, x - s / 2, y - s * .36, s, s * .72); const now = performance.now(); if (q.wet > now) { c.strokeStyle = this.paint > .5 ? (this.dim > .5 ? '#9fc4ee' : '#4a90b8') : this.inkc; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i < 15; i++) { const X = x + (((i * .618 + this.f * .37) % 1) - .5) * s * .6, Y = y + s * .1 + ((i * .37 + this.f * .23) % 1) * s * .55; c.moveTo(X, Y); c.lineTo(X - 1.5, Y + 8); } c.stroke(); } else if (q.wet) { q.wet = 0; } c.restore();
  }
  above(c) {                                       // rain, snow, and now and then a gust you can see
    const { w, h } = this, S = this.sky, t = performance.now() / 1000, way = -Math.sin(S.from * Math.PI / 180), r1 = i => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v); }; 
    if (S.rain > 0) { const F = this.f + Math.floor(t * 6) * 13, sl = way * Math.min(14, S.wind * .35); c.save(); c.strokeStyle = this.paint > .5 ? (this.dim > .5 ? '#9fc4ee' : '#3f86ad') : this.inkc; c.lineCap = 'round'; c.lineWidth = 1.3; c.globalAlpha = .62; c.beginPath(); const n = 20 + 70 * S.rain; for (let i = 0; i < n; i++) { const x = r1(i + F) * (w + 40) - 20, y = r1(i * 1.7 + F + 5) * h, l = 9 + 9 * r1(i + 9); c.moveTo(x, y); c.lineTo(x + sl * l / 14, y + l); } c.stroke(); c.beginPath(); for (let i = 0; i < n / 5; i++) { const x = r1(i * 3.1 + F) * w, y = r1(i * 2.3 + F + 7) * h, r = 3 + 4 * r1(i + F); c.moveTo(x + r, y); c.ellipse(x, y, r, r * .45, 0, 0, TAU); } c.stroke(); c.restore(); }
    if (S.snow > 0) { c.save(); c.fillStyle = '#fff'; c.strokeStyle = this.dim > .5 ? '#c9d2ee' : this.inkc; c.lineWidth = .9; const n = 24 + 60 * S.snow; for (let i = 0; i < n; i++) { const v = .55 + r1(i) * .7, x = (((r1(i + 3) * w + Math.sin(t * v + i) * 14 + way * S.wind * t * 1.6) % (w + 20)) + w + 20) % (w + 20) - 10, y = (r1(i + 8) * h + t * 34 * v) % (h + 10) - 5; const r = 1.5 + 1.6 * r1(i + 2); c.beginPath(); if (i % 3) { c.arc(x, y, r, 0, TAU); c.fill(); c.stroke(); } else { for (let j = 0; j < 3; j++) { const a = j * Math.PI / 3 + t * .4 + i, X = Math.cos(a) * r * 2, Y = Math.sin(a) * r * 2; c.moveTo(x - X, y - Y); c.lineTo(x + X, y + Y); } c.lineWidth = 1.2; c.stroke(); c.lineWidth = .9; } } c.restore(); }
  }
  breeze(c) {                                      // the wind, as a line. It goes behind the stones
    const { w, h } = this, t = performance.now() / 1000, way = -Math.sin(this.sky.from * Math.PI / 180);
    for (const g of this.gusts || []) { const e = (t - g.t) / g.d; if (e < 0 || e > 1) continue; const L = g.p.length, a = Math.floor(clamp(e * 1.7 - .7, 0, 1) * L), b = Math.ceil(clamp(e * 1.7, 0, 1) * L); if (b - a < 2) continue; c.save(); c.translate(g.x * w + way * e * 50, g.y * h); c.scale(way < 0 ? -1 : 1, 1); c.lineCap = c.lineJoin = 'round'; c.beginPath(); for (let i = a; i < b; i++) c[i > a ? 'lineTo' : 'moveTo'](g.p[i][0] * g.s, g.p[i][1] * g.s); c.strokeStyle = this.paperc; const out = 1 - step(.62, .95, e); c.globalAlpha = .75 * out; c.lineWidth = 5.5; c.stroke(); c.strokeStyle = this.inkc; c.globalAlpha = .9 * out; c.lineWidth = 1.8; c.stroke(); c.restore(); }
  }
  gust() {
    if (!this.shows('weather')) return; const t = performance.now() / 1000, R = Math.random, S = this.sky; this.gusts = (this.gusts || []).filter(g => t - g.t < g.d); if (S.wind < 2 || calm() || this.gusts.length > 4 || R() > .016 + S.wind * .0034) return; S.blow = 1;
    const s = (.95 + R() * .6) * (1 + Math.min(.5, S.wind / 70)) * (this.w > 700 ? 1.3 : 1), x = .02 + R() * .5, y = .1 + R() * .76, d = 2.5 - Math.min(1, S.wind / 40); for (let j = 0; j < 3; j++) { const p = [], n = [34, 44, 22][j]; for (let i = 0; i <= n; i++) p.push([i * 4, Math.sin(i * .19 + j) * 4.5]); if (j !== 1) { const r0 = j ? 8 : 13, u = j ? -1 : 1, [ex, ey] = p[n]; for (let i = 0; i <= 28; i++) { const a = Math.PI / 2 - i * .21, r = r0 * (1 - i / 38); p.push([ex + Math.cos(a) * r, ey + u * (-r0 + Math.sin(a) * r)]); } } this.gusts.push({ x: x + j * .03, y: y + j * .019, s, p, t: t + j * .13, d }); }
  }
  cloudAt(x, y) { if (this.high() < .5) return null; return this.sky.clouds.find(q => q.ps && Math.abs(q.px - x) < q.ps * .36 && Math.abs(q.py - q.ps * .05 - y) < q.ps * .22); }
  // ---- the sea of clouds. Past the last street nothing is drawn, and there painters have always put
  // clouds. These are large. The wind over the city now carries them; they thin out where the city begins
  inked(b, i, j, u) {                              // where on the sheet there is ink, from the smallest squares
    const N = 4, W = 1000 / N, H = Math.ceil(this.map.h / N); if (!this.ink1) { const e = document.createElement('canvas'); e.width = W; e.height = H; const g = e.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); this.ink1 = { g, W, H, got: new Set() }; }
    const q = this.ink1; q.g.drawImage(b, i * u / N, j * u / N, u / N, u / N); q.got.add(i + '_' + j); for (const k of this.map.have.keys()) if (/^0_/.test(k) && !q.got.has(k.slice(2))) return; const px = q.g.getImageData(0, 0, q.W, q.H).data; q.at = []; for (let y = 0; y < q.H; y++) for (let x = 0; x < q.W; x++) if (px[(y * q.W + x) * 4] < 205) q.at.push(x * N, y * N); this.sea = null; this.dirty = true;
  }
  swell() {                                        // lay them out, and measure from everywhere how far the city is
    const B = this.body, w = this.w / this.least, h = this.h / this.least, U = clamp(Math.min(this.w, this.h) * .66, 210, 430) / this.least, X = Math.max(B[2] - B[0], w) / 2 + U + 90, Y = Math.max(B[3] - B[1], h) / 2 + U, cx = (B[0] + B[2]) / 2, cy = (B[1] + B[3]) / 2, C = 20, nx = Math.ceil(2 * X / C) + 1, ny = Math.ceil(2 * Y / C) + 1, d = new Float32Array(nx * ny).fill(1e4), A = this.ink1.at;
    for (let i = 0; i < A.length; i += 2) { const a = Math.round((A[i] - cx + X) / C), b = Math.round((A[i + 1] - cy + Y) / C); if (a >= 0 && a < nx && b >= 0 && b < ny) d[b * nx + a] = 0; }
    const r2 = Math.SQRT2, run = d => { const via = (k, a, b, q) => { if (a >= 0 && a < nx && b >= 0 && b < ny) d[k] = Math.min(d[k], d[b * nx + a] + q * C); }; for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) { const k = b * nx + a; via(k, a - 1, b, 1); via(k, a, b - 1, 1); via(k, a - 1, b - 1, r2); via(k, a + 1, b - 1, r2); } for (let b = ny - 1; b >= 0; b--) for (let a = nx - 1; a >= 0; a--) { const k = b * nx + a; via(k, a + 1, b, 1); via(k, a, b + 1, 1); via(k, a + 1, b + 1, r2); via(k, a - 1, b + 1, r2); } return d; };
    run(d); const out = new Uint8Array(nx * ny), edge = [0], sea = 26; out[0] = 1; while (edge.length) { const k = edge.pop(), a = k % nx, b = (k - a) / nx; for (const [u, v] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) { const q = v * nx + u; if (u >= 0 && u < nx && v >= 0 && v < ny && !out[q] && d[q] > sea) { out[q] = 1; edge.push(q); } } }
    const deep = run(new Float32Array(nx * ny).map((v, k) => out[k] ? 0 : 1e4)); for (let k = 0; k < d.length; k++) if (!out[k]) d[k] = sea - deep[k];        // out at sea: how far the city is. Inside it: less, the deeper in
    let s = 11; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, list = [];
    // large ones everywhere, each lying over the last; smaller ones only along the shore, where a large one has no room
    for (const [u, end] of [[1, 9e9], [.6, U * .5], [.34, U * .24]]) { const n = Math.ceil(2 * X / (U * u * .54)), m = 2 * Math.ceil(Y / (U * u * .24)); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) list.push({ a: (i + j % 2 * .5 + R() * .3) / n, b: (j + R() * .4) / m, r: u * (.84 + R() * .42), end, k: Math.floor(R() * PUFFS.length), flip: R() < .5 ? -1 : 1, wet: 0 }); } list.forEach((p, i) => { p.j = i * .618034 % 1; }); const far = (x, y) => { const u = clamp((x - cx + X) / C, 0, nx - 1.01), v = clamp((y - cy + Y) / C, 0, ny - 1.01), a = Math.floor(u), b = Math.floor(v), k = b * nx + a; return mix(mix(d[k], d[k + 1], u - a), mix(d[k + nx], d[k + nx + 1], u - a), v - b); }; this.sea = { U, X, Y, cx, cy, far, list };
  }
  get gather() { return (this.o.plain || this.o.alone || this.show.r < 9e4 || !this.shows('sea') || !this.ink1 || !this.ink1.at) ? 0 : 1; }
  waves(c) {
    const e = Math.min(this.come || 0, this.gather); this.crest = []; if (e <= .01 || this.alone > .6) return; if (!this.sea) this.swell(); const q = this.sea, S = this.sky, D = this.d, n = this.dim || 0, on = this.paint, way = -Math.sin(S.from * Math.PI / 180), grey = S.rain > 0 || S.snow > 0, f = calm() ? 0 : this.f >> 1, at = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(p => this.ground(p[0], p[1])), lo = i => Math.min(...at.map(p => p[i])), hi = i => Math.max(...at.map(p => p[i])), x0 = lo(0), x1 = hi(0), y0 = lo(1), y1 = hi(1);
    // The same clouds again at half the size, a quarter, and so on, so they stay as large on the screen however near you go.
    // No layer ever takes over from another. Every cloud has its own moment (j): the closer you come, one by one the large ones
    // sink and small ones puff up between them, and back again on the way out. How far, only the distance decides, so it can stop anywhere
    const puffed = h => (h >= 1 ? 1 : h <= 0 ? 0 : 1 + 2.4 * Math.pow(h - 1, 3) + 1.4 * (h - 1) * (h - 1)), soft = clamp((this.octv || 0) * .05, -.13, .13);
    const layer = L => { const near = (this.oct || 0) - L, z = Math.pow(2, -L), u = q.U * z, W = 2 * q.X * z, H = 2 * q.Y * z, over = u * (.09 + (S.cover || 0) / 100 * .08) * Math.pow(2, -1.5 * Math.max(0, near - .15)), list = [], first = (v, a, m) => v + Math.ceil((a - v) / m) * m;
      for (const p of q.list) { const live = L && near < .1 ? (near + .8 - .4 * p.j) / .4 : 1 - (near - .5 - .4 * p.j) / .36; if (live <= .02) continue; const grow = puffed(live), half = u * p.r / 2, end = p.end * z; for (let Y = first(q.cy + p.b * H + (S.dy || 0), y0 - u, H); Y < y1 + u; Y += H) for (let X = first(q.cx + p.a * W + (S.dx || 0), x0 - u, W); X < x1 + u; X += W) { const off = q.far(X, Y - half * .4); if (off > end) continue; let k = Math.min(1, (off + Math.min(over, half * .42)) / half) * (1 - step(.8, 1, off / end)); if (k < .34) continue; for (const e of this.places) k = Math.min(k, (Math.hypot(e.x - X, e.y - Y + half * .4) - 26) / half);      // a stone keeps its own street clear
        if (k < .34) continue; const g = this.project(X + (X - q.cx) * (1 - e) * .5, Y + (Y - q.cy) * (1 - e) * .5, 30 * this.least / this.cam.s), s = half * 2 * k * step(.32, .5, k) * Math.min(1, e * 1.4) * grow * this.cam.s * g[2]; if (s < 9 || g[0] < -s * .7 || g[0] > this.w + s * .7 || g[1] < -8 || g[1] - s * .75 > this.h) continue; list.push({ p, x: g[0], y: g[1] + (1 - Math.min(1, live)) * half * .55 * this.cam.s * g[2], s, q: soft * (.55 + .9 * p.j) }); } }
      return list; };
    const o = this.oct || 0, list = []; for (let L = Math.max(0, Math.ceil(o - 1.26)); L < o + .8; L++) list.push(...layer(L)); list.sort((a, b) => a.y - b.y);
    if (n > .02 && this.shows('weather')) { const B = this.body, tall = this.h - (B[3] - B[1]) * this.least > 330, X = tall ? B[0] + (B[2] - B[0]) * .22 : q.cx - (this.w / 2 - 76) / this.least, Y = tall ? B[1] - q.U * .62 : q.cy - this.h * .2 / this.least, g = this.project(X, Y), r = clamp(q.U * .15 * this.cam.s, 24, 70) * g[2] * (.6 + .4 * n); let i = list.findIndex(e => e.y > g[1] + r * .5 + q.U * this.cam.s * .4); if (i < 0) i = list.length; list.splice(i, 0, { moon: r, x: g[0], y: g[1] }); }        // it comes up behind the clouds
    const T = this.tone || LIGHT.day, rgbs = i => [T[i * 3] * 255, T[i * 3 + 1] * 255, T[i * 3 + 2] * 255], ink = ink3([17, 17, 17], rgbs(11), n), low = [255, 255, 255].map((v, i) => mix(v, rgbs(0)[i], .35)), top = on > .5 ? ink3(low, [35, 41, 59], n) : this.paperc, base = on > .5 ? ink3(rgbs(0).map((v, i) => mix(v, grey ? [176, 192, 208][i] : [188, 214, 228][i], .55)), [23, 27, 40], n) : null, line = ink3([98, 98, 98], on > .5 ? [122, 134, 166] : [148, 147, 142], n), lean = clamp(S.wind / 45, 0, 1) * .42 * way, now = performance.now();
    const hue = [top, base || '', line]; c.save(); c.lineCap = c.lineJoin = 'round'; for (const { p, x, y, s, moon, q: w } of list) {
      if (moon) { this.moon(c, x, y, moon, n); continue; } const e = s <= 540 && this.puff(p.k, f + p.k, s, hue, now); if (e) { const z = s / e.s; c.setTransform(z * p.flip * (1 + w), 0, -lean * z, z * (1 - w), x * D, y * D); c.drawImage(e.cv, -e.x, -e.y); }
      else { c.setTransform(p.flip * (1 + w), 0, -lean, 1 - w, x * D, y * D); heave(c, PUFFS[p.k], (f + p.k) % 3, s * D, D, hue, true); }
      if (p.wet > now) { c.setTransform(D, 0, 0, D, 0, 0); c.strokeStyle = on > .5 ? (n > .5 ? '#9fc4ee' : '#4a90b8') : ink; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i < 22; i++) { const X = x + (((i * .618 + this.f * .37) % 1) - .5) * s * .74, Y = y + 4 + ((i * .37 + this.f * .23) % 1) * s * .34; c.moveTo(X, Y); c.lineTo(X + way * 5, Y + 9); } c.stroke(); } this.crest.push({ p, x, y, s });
    } c.restore();
  }
  puff(k, f, s, hue, now) {                        // a cloud drawn once and stamped many times. Drawing two hundred of them line by line is too slow for a phone
    const near = (a, b) => { if (a === b) return true; const u = a.match(/\d+/g), v = b.match(/\d+/g); return !!u && !!v && u.length === v.length && u.every((q, i) => Math.abs(q - v[i]) < 5); }; let Q = this.puffs;
    if (!Q || Q.d !== this.d || !Q.hue.every((q, i) => near(q, hue[i]))) { if (Q) for (const e of Q.all.values()) e.cv.width = 0; Q = this.puffs = { d: this.d, hue, all: new Map(), area: 0 }; }
    const n = clamp(Math.floor(Math.log(460 / s) / Math.log(1.4) + 1e-6), 0, 8), S = 460 / Math.pow(1.4, n), key = k * 100 + n * 10 + f % (n < 2 ? 2 : 3); let e = Q.all.get(key);
    if (!e) { const z = S * this.d, cv = document.createElement('canvas'), x = .55 * z + 4, y = .56 * z + 4; cv.width = Math.ceil(x * 2); cv.height = Math.ceil(y + .05 * z + 4); const c = cv.getContext('2d'); c.lineCap = c.lineJoin = 'round'; c.translate(x, y); heave(c, PUFFS[k], f % (n < 2 ? 2 : 3), z, this.d, Q.hue, S > 50); e = { cv, x, y, s: S }; Q.area += cv.width * cv.height;
      if (Q.area > 14e6) for (const [q, o] of Q.all) if (now - o.t > 1500) { Q.area -= o.cv.width * o.cv.height; o.cv.width = 0; Q.all.delete(q); } Q.all.set(key, e); }
    e.t = now; return e;
  }
  // The moon as it is tonight. New on 6 January 2000 at 18:14, and every 29.530588 days since
  moon(c, x, y, r, n) {
    const D = this.d, age = ((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853 % 1 + 1) % 1, way = (age < .5 ? 1 : -1) * (this.map.geo.lat < 0 ? -1 : 1), k = Math.cos(age * TAU), f = calm() ? 0 : (this.f >> 1) % 3, disc = () => { c.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, m = r * (1 + .012 * Math.sin(a * 3 + f * 2.1) + .008 * Math.sin(a * 7 + f)); c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * m, Math.sin(a) * m); } c.closePath(); };
    c.save(); c.setTransform(D, 0, 0, D, x * D, y * D); c.globalAlpha = n; if (this.paint > .5) { const g = c.createRadialGradient(0, 0, r * .9, 0, 0, r * 2.6); g.addColorStop(0, 'rgba(255,226,160,.26)'); g.addColorStop(1, 'rgba(255,226,160,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 2.6, 0, TAU); c.fill(); }
    c.fillStyle = this.paperc; disc(); c.fill(); c.save(); disc(); c.clip(); c.scale(way, 1); c.fillStyle = this.paint > .5 ? '#ffe9b8' : '#f3efe4'; c.beginPath(); c.arc(0, 0, r * 1.03, -Math.PI / 2, Math.PI / 2); c.ellipse(0, 0, Math.abs(k) * r * 1.03, r * 1.03, 0, Math.PI / 2, -Math.PI / 2, k > 0); c.fill(); c.strokeStyle = this.paint > .5 ? '#c79a4e' : '#77746c'; c.lineWidth = 1.2; c.lineCap = 'round'; c.globalAlpha *= .75; c.beginPath(); for (let i = 0; i < 9; i++) { const u = .1 + i * .1, v = Math.sqrt(1 - u * u); c.moveTo(u * r, v * r); c.lineTo((u + .1) * r, (v - .16 - .34 * u) * r); } c.stroke(); c.restore();
    c.strokeStyle = this.inkc; c.lineWidth = 1.7; c.lineJoin = 'round'; disc(); c.stroke(); c.restore();
  }
  crestAt(x, y) { const q = (this.crest || []).slice().reverse().find(e => Math.abs(x - e.x) < e.s * .42 && y < e.y && y > e.y - e.s * .4); return q && q.p; }
  rainFrom(q) { q.wet = performance.now() + 3800; this.woke = performance.now(); this.dirty = true; }
  setLook(l) { this.o.look = l; this.woke = performance.now(); this.dirty = true; if (calm()) { this.paint = l === 'ink' ? 0 : 1; this.whole1 = l === 'full' ? 1 : 0; } }

  big() { const s = (42 + 26 * step(0, 3.2, Math.log2(this.cam.s))) * this.how.stone; return this.alone ? mix(s, Math.min(this.w * .62, this.h * .42), this.alone * this.alone * (3 - 2 * this.alone)) : s; }
  // One stone on white paper, as large as the screen lets it be. go: 1 to stand there, 0 to go back to the city
  one(go, p) { this.o.alone = go; if (go) { this.alone = 1; this.stop(); const s = 5, q = this.places.find(e => e.id === p.id); this.lean = 0; Object.assign(this.cam, { x: q.x, y: q.y, s }); this.aim(); this.cam.y = q.y - this.h * .14 / s / this.cp; } this.dirty = true; }
  over() {
    const c = this.c, { w, h } = this, fa = this.o.lang === 'fa'; c.setTransform(this.d, 0, 0, this.d, 0, 0); c.clearRect(0, 0, w, h); if (!this.map) return; const size = this.big(), list = []; this.seen = [];
    for (const p of this.places) { const e = this.pop.has(p.id) ? this.pop.get(p.id) : 1; if (e <= 0) continue; const q = this.project(p.x, p.y); if (q[0] < -80 || q[0] > w + 80 || q[1] < -60 || q[1] > h + 120 || q[2] < .42) continue; list.push({ p, x: q[0], y: q[1], s: size * e * Math.pow(q[2], .8) }); }
    if (this.you) { const [x, y, k] = this.project(this.you.x, this.you.y); c.strokeStyle = this.inkc; c.fillStyle = this.paperc; c.lineWidth = 1.8; const j = calm() ? 0 : this.f; for (const r of [9, 3.4]) { c.beginPath(); for (let i = 0; i < 23; i++) { const a = i / 20 * TAU + j, m = r * k * (1 + .07 * Math.sin(a * 3 + j)); c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * m, y + Math.sin(a) * m * (this.cp * .5 + .5)); } if (r > 5) c.fill(); c.stroke(); } this.word(c, this.you.t, x, y + 26, 17); }
    if (!this.o.plain && this.show.r > 9e4) { this.waves(c); for (const q of this.sky.clouds) this.cloud(c, q); this.breeze(c); }      // a stone stands up through a cloud, as a mountain does
    list.sort((a, b) => a.y - b.y); const boxes = [], name = this.o.name || (() => '');
    for (const e of list) {                        // it stands on the paper: a few strokes of shade beside it
      const { p, x, y, s } = e, q = this.shape(p), foot = (q.foot - 50) / 100 * s, cy = y - foot, up = this.pop.has(p.id) ? clamp(this.pop.get(p.id), 0, 1) : 1; if (e.p === this.in) continue; const green = !this.o.plain && this.shows('flowers'); if (green) this.grass(c, p, x, y, s, up, false); this.stone(c, p, x, cy, s, { eaten: this.eaten.has(p.id) && this.paint < .5, pen: s > 160 ? 2.15 + (s - 160) / 90 : undefined }); if (green) this.grass(c, p, x, y, s, up, true); if (!this.o.plain && this.shows('gleam')) this.gleam(c, p, x, cy, s); this.seen.push({ p, x, y: cy, r: s / 2 }); boxes.push([x - s * .42, cy - s * .42, x + s * .42, y]);
    }
    const near = this.cam.s > 2.1 && this.shows('names'); if ((near || this.pick) && !this.alone) for (const e of list.slice().reverse()) { if (e.p === this.in || (!near && e.p !== this.pick)) continue; const t = name(e.p); if (!t) continue; const z = 18 * this.type; c.font = "700 " + z + "px " + this.face; const l = c.measureText(t).width / 2 + 4, b = [e.x - l, e.y + 3, e.x + l, e.y + 27]; if (boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue; boxes.push(b); this.word(c, t, e.x, e.y + 20, z); }
    if (!this.o.plain && this.show.r > 9e4) this.above(c); this.salt(c); if (this.o.above) this.o.above(c, this);
    if (this.in) { const i = this.in, e = this.thru, b = this.project(i.x, i.y), s0 = size * Math.pow(b[2], .8), q = this.shape(i), k = e * e * (3 - 2 * e), s = s0 * Math.pow(6.4 * Math.max(w, h) / s0, Math.pow(e, 1.25)), y0 = b[1] - (q.foot - 50) / 100 * s0; if (e >= 1) { c.fillStyle = this.paperc; c.fillRect(0, 0, w, h); } else { this.stone(c, i, mix(b[0], w / 2, k), mix(y0, h / 2, k), s, { pen: 1.75 + 5 * e * e, near: e > .04, eaten: this.eaten.has(i.id) && e < .1 }); this.shells(c, q, mix(b[0], w / 2, k), mix(y0, h / 2, k), s, e); if (e > .72) { c.save(); c.globalAlpha = step(.72, .98, e); c.fillStyle = this.paperc; c.fillRect(0, 0, w, h); c.restore(); } } }
  }
  // Halite grows in shells, each around the last, and keeps the marks. Going in, they pass one by one
  shells(c, q, x, y, s, e) { const m = Math.max(this.w, this.h) * 1.5; c.save(); c.strokeStyle = '#111'; c.lineJoin = 'round'; for (let i = 1; i < 8; i++) { const r = s * Math.pow(.6, i), a = step(.1, .3, e) * step(16, 60, r) * (1 - step(m * .7, m, r)); if (a <= 0) continue; c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate((i % 2 ? 1 : -1) * .05 * i); c.scale(r / 100, r / 100); c.translate(-50, -50); c.lineWidth = (i % 3 ? .9 : 1.7) / (r / 100); c.stroke(q.cut); c.restore(); } c.restore(); }
  word(c, t, x, y, z) { c.font = '700 ' + z + "px " + this.face; c.textAlign = 'center'; c.direction = /[\u0600-\u06ff]/.test(t) ? 'rtl' : 'ltr'; c.lineJoin = 'round'; c.strokeStyle = this.paperc; c.lineWidth = 5; c.strokeText(t, x, y); c.fillStyle = this.inkc; c.fillText(t, x, y); }

  // ---- salt. Measured, as in namak_scatter.py: g, how much of its speed a grain
  // keeps when it bounces, how much the surface drags it sideways. Air is left
  // out: from this height it would slow a 3 mm grain by about two parts in a hundred.
  throwSalt(o) {
    const G = 9810, E = Board.BOUNCE, MU = Board.DRAG, H = this.hand(), R = Math.random, M = o.from, fall = Math.sqrt(2 * H / G), SLOW = .68 / fall;
    const run = v => { const seg = [[0, 0, H, v, 0]]; let t = fall, d = v * fall, vz = G * fall; for (let i = 0; i < 6 && vz > 60; i++) { v *= 1 - MU * (1 + E) * .35; vz *= E; seg.push([t, d, 0, v, vz]); const a = 2 * vz / G; t += a; d += v * a; } seg.push([t, d, 0, 0, 0]); return { seg, end: d, time: t }; };
    const way = (to, late, p) => { const dx = to[0] - M[0], dy = to[1] - M[1], L = Math.hypot(dx, dy) || .01; let a = 0, b = L / fall; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (run(m).end < L) a = m; else b = m; } const r = run((a + b) / 2); return { x: M[0], y: M[1], c: dx / L, n: dy / L, r, late, p, a: R() * TAU, b: R() * TAU, wa: (R() - .5) * 30, wb: (R() - .5) * 30, z: (p ? 1.25 : .6 + R() * .75), hit: 0 }; };
    const t0 = performance.now(), all = (o.places || []).map((p, i, q) => way([p.x, p.y], 130 + i / q.length * 700, p)); for (let i = 0; i < (o.loose || 0); i++) { const a = R() * TAU, r = Math.sqrt(-2 * Math.log(1 - R() * .97)) * o.spread; all.push(way([o.at[0] + Math.cos(a) * r, o.at[1] + Math.sin(a) * r * .8], R() * 900)); }
    this.grains = all.map(q => Object.assign(q, { t0, SLOW, G })); this.dirty = true; if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} return new Promise(y => { this.landed = y; });
  }
  salt(c) {
    if (!this.grains.length) return; const now = performance.now(); let left = false; const s = this.cam.s;
    for (const q of this.grains) {
      const t = (now - q.t0 - q.late) / 1000 / q.SLOW; if (t < 0) { left = true; continue; } const S = q.r.seg; let i = S.length - 1; while (i && S[i][0] > t) i--; const g = S[i], e = t - g[0], rest = i === S.length - 1; if (i > q.hit) { if (q.hit === 0 && (q.p || Math.random() < .12)) this.thump(q.x + q.c * g[1], q.y + q.n * g[1], q.p ? 3 : 1.4); q.hit = i; }
      const d = g[1] + g[3] * e, z = rest ? 0 : Math.max(0, g[2] + g[4] * e - q.G * e * e / 2), age = t - q.r.time; if (q.p && rest) { if (!q.up) { q.up = now; this.grow(q.p.id); } if (now - q.up > 200) continue; } const a = rest ? clamp(1 - (age * q.SLOW - .5) / .7, 0, 1) : 1; if (a <= 0) continue; left = true;
      const [x, y, k] = this.project(q.x + q.c * d, q.y + q.n * d, z + 3 / s), r = q.z * 5.2 * clamp(k, .5, 2.2), A = q.a + q.wa * (rest ? q.r.time : t) * .6, B = rest ? 0 : q.b + q.wb * t; this.cube(c, x, y, r, A, B, a);
    }
    if (!left) { this.grains = []; const f = this.landed; this.landed = null; if (f) f(); } this.dirty = true;
  }
  cube(c, x, y, r, a, b, alpha) {                  // halite breaks into cubes. Three faces show, never more
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cp = this.cp || 1, sp = this.sp || 0, rot = v => { const X = v[0] * ca - v[1] * sa, Y0 = v[0] * sa + v[1] * ca, Y = Y0 * cb - v[2] * sb, Z = Y0 * sb + v[2] * cb; return [X, Y * cp - Z * sp, Y * sp + Z * cp]; }, ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(rot); c.save(); c.globalAlpha = alpha; c.strokeStyle = '#111'; c.fillStyle = '#fff'; c.lineWidth = 1.2; c.lineJoin = 'round';
    for (let i = 0; i < 3; i++) { const n = ax[i], s = n[2] >= 0 ? 1 : -1, u = ax[(i + 1) % 3], v = ax[(i + 2) % 3]; if (Math.abs(n[2]) < .03) continue; c.beginPath(); [[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(([p, q], j) => c[j ? 'lineTo' : 'moveTo'](x + (n[0] * s + u[0] * p + v[0] * q) * r * .5, y + (n[1] * s + u[1] * p + v[1] * q) * r * .5)); c.closePath(); c.fill(); c.stroke(); } c.restore();
  }
  thump(x, y, a) { if (!calm()) this.hits.push({ x, y, a0: a, a, r: 0, t: performance.now() }); }
  grow(id) { const hop = !this.pop.has(id); this.growing = (this.growing || []).filter(e => e[0] !== id).concat([[id, performance.now(), hop]]); if (!hop) this.pop.set(id, .001); }
  // the hand is a quarter of a metre up, and comes lower as you come closer. mouth: where it must be to be seen near the top
  hand() { return Math.min(250, 330 / this.cam.s); }
  mouth(top) { this.aim(); const H = this.hand(); let y = this.cam.y; for (let i = 0; i < 40; i++) { const q = this.project(this.cam.x, y, H); y += (top - q[1]) / this.cam.s / Math.max(1, q[2]) * .6; } return [this.cam.x, y]; }

  // ---- moving. van Wijk & Nuij 2003: rise, cross, come down, so the eye never loses its place
  fly(to, o) {
    o = o || {}; this.stop(); this.woke = performance.now(); const c = this.cam, a = { x: c.x, y: c.y, s: c.s, l: this.lean }, b = { x: to.x === undefined ? c.x : to.x, y: to.y === undefined ? c.y : to.y, s: clamp(to.s || c.s, this.least, TOP), l: to.lean || 0 };
    const V = Math.max(this.w, this.h), r = 1.32, w0 = V / a.s, w1 = V / b.s, d = Math.hypot(b.x - a.x, b.y - a.y), q = r * r * d; let S, f;
    if (d < 1e-3) { S = Math.abs(Math.log(w1 / w0)) / r; f = t => [t, w0 * Math.exp((w1 < w0 ? -1 : 1) * r * t * S)]; }
    else { const b0 = (w1 * w1 - w0 * w0 + q * q) / (2 * w0 * q), b1 = (w1 * w1 - w0 * w0 - q * q) / (2 * w1 * q), r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1); S = (r1 - r0) / r; f = t => { const s = t * S, u = w0 / (r * r * d) * (Math.cosh(r0) * Math.tanh(r * s + r0) - Math.sinh(r0)); return [u, w0 * Math.cosh(r0) / Math.cosh(r * s + r0)]; }; }
    const ms = calm() ? 0 : o.ms || clamp(S * 620, 380, 2100); return new Promise(done => { this.anim = { t0: performance.now(), ms, done, run: t => { const e = o.ease ? o.ease(t) : t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, [u, w] = f(e); c.x = mix(a.x, b.x, t >= 1 ? 1 : u); c.y = mix(a.y, b.y, t >= 1 ? 1 : u); c.s = t >= 1 ? b.s : V / w; this.lean = mix(a.l, b.l, e); if (o.during) o.during(t); } }; this.dirty = true; });
  }
  stop() { const a = this.anim; this.anim = null; this.push = null; if (a) a.done(false); }
  look(list, o) {                                  // stand where all of these are in sight
    o = o || {}; const q = list.length ? list : [{ x: 250, y: this.map.h * .25 }, { x: 750, y: this.map.h * .75 }], x0 = Math.min(...q.map(e => e.x)), x1 = Math.max(...q.map(e => e.x)), y0 = Math.min(...q.map(e => e.y)), y1 = Math.max(...q.map(e => e.y)); return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - (o.up || 0), s: clamp(Math.min((this.w - (o.pad || 110)) / (x1 - x0 + 1), (this.h - (o.tall || 260)) / (y1 - y0 + 1)), this.least, o.most || 5) };
  }
  // through the stone, and back
  async enter(p) { const q = this.places.find(e => e.id === p.id) || p; this.pick = q; const s = Math.max(this.cam.s, 8.5), ok = this.alone || await this.fly({ x: q.x, y: q.y - 20 / s, s, lean: .16 }); if (ok === false) return false; if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} this.in = q; this.thru = 0; return this.slide(0, 1, calm() ? 0 : 760, t => t * t * (1.6 - .6 * t)); }
  async leave() { if (!this.in) return; this.thru = 1; await this.slide(1, 0, calm() ? 0 : 620, t => 1 - Math.pow(1 - t, 3)); this.in = null; this.pick = null; this.dirty = true; if (!this.alone) this.fly({ s: Math.min(this.cam.s, 5.2) }, { ms: 700 }); }
  slide(a, b, ms, ease) { return new Promise(done => { this.slip = { t0: performance.now(), ms, run: t => { this.thru = mix(a, b, ease(t)); }, done }; this.dirty = true; }); }

  tick(now) {
    if (!this.map || !this.w) return; const dt = Math.min(60, now - (this.now || now)), t = performance.now(), S = this.sky; this.now = now; this.lag = mix(this.lag || 16, dt, .04);      // a slow phone gets the clouds redrawn less often
    if (!calm() && t - this.woke < 60000 && now - (this.last || 0) > 155) { this.last = now; this.f = (this.f + 1) % 6; this.dirty = true; if (!this.o.plain && this.show.r > 9e4) { this.gust(); const a = S.from * Math.PI / 180, v = .155 * (1.1 + S.wind * .22); for (const c of S.clouds) { c.x -= Math.sin(a) * v; c.y += Math.cos(a) * v * .4; const e = c.r + 60; if (c.x < -e) c.x = 1000 + e; if (c.x > 1000 + e) c.x = -e; if (c.y < -e) c.y = this.map.h + e * .5; if (c.y > this.map.h + e) c.y = -e * .5; } } }
    for (const [k, g] of [['paint', this.o.look === 'ink' ? 0 : 1], ['whole1', this.o.look === 'full' ? 1 : 0], ['alone', this.o.alone ? 1 : 0]]) if (this[k] !== g) { const d = dt / 1100; this[k] = g > this[k] ? Math.min(g, this[k] + d) : Math.max(g, this[k] - d); this.dirty = true; }
    const veil = this.o.dark === true ? 1 : 0; if (this.veil !== veil) { this.veil = calm() ? veil : veil ? Math.min(1, this.veil + dt / 600) : Math.max(0, this.veil - dt / 600); this.dirty = true; }
    const sea = this.gather, moving = !calm() && t - this.woke < 60000; if (sea !== (this.come || 0) && (this.come = sea > (this.come || 0) && !calm() ? Math.min(sea, (this.come || 0) + dt / 1500) : sea) !== undefined) this.dirty = true; S.blow = Math.max(0, (S.blow || 0) - dt / 2600); if (sea && moving) { const a = S.from * Math.PI / 180, v = (4.5 + S.wind * .4) * (1 + 1.5 * S.blow) / this.cam.s * dt / 1000; S.dx = (S.dx || 0) - Math.sin(a) * v; S.dy = (S.dy || 0) + Math.cos(a) * v; }
    // the clouds follow the distance on a soft spring: a little late, a little too far, and at rest
    if (sea) { const z = Math.log2(this.cam.s / this.least) + .15; if (calm() || !this.come || this.oct === undefined) { if (this.oct !== z) this.dirty = true; this.oct = z; this.octv = 0; } else if (this.oct !== z || this.octv) { for (let e = dt / 1000; e > 0; e -= .012) { const h = Math.min(.012, e); this.octv += (-130 * (this.oct - z) - 12.5 * this.octv) * h; this.oct += this.octv * h; } if (Math.abs(this.oct - z) < .002 && Math.abs(this.octv) < .01) { this.oct = z; this.octv = 0; } this.dirty = true; } }
    let thin = !!sea && moving && now - (this.drew || 0) > (this.lag > 27 ? 150 : 40); for (const g of this.gusts || []) if (t / 1000 - g.t < g.d) thin = true; if (this.sky.snow && t - this.woke < 60000 && !calm()) thin = true; if (document.hidden) return;
    for (const k of ['anim', 'slip']) { const a = this[k]; if (!a) continue; const e = a.ms ? clamp((t - a.t0) / a.ms, 0, 1) : 1; a.run(e); this.dirty = true; if (e >= 1) { this[k] = null; a.done(true); } }
    if (this.push && !this.fingers.size) { const v = this.push, m = Math.pow(.0022, dt / 1000); this.cam.x += v[0] * dt; this.cam.y += v[1] * dt; v[0] *= m; v[1] *= m; if (Math.hypot(v[0], v[1]) * this.cam.s < .02) this.push = null; this.hold(); this.dirty = true; }
    if (this.hits.length) { for (const q of this.hits) { const e = (t - q.t) / 1000; q.r = e * 260 / this.cam.s; q.a = q.a0 * Math.max(0, 1 - e / .75); } this.hits = this.hits.filter(q => q.a > 0); this.dirty = true; }
    if (this.growing && this.growing.length) { this.growing = this.growing.filter(([id, t0, hop]) => { const e = (t - t0) / 520; if (e >= 1 || calm()) { this.pop.delete(id); return false; } if (hop) { this.pop.set(id, 1 + .5 * Math.sin(Math.PI * e) * (1 - e)); return true; } const q = e - 1; this.pop.set(id, Math.max(.05, 1 + 2.7 * q * q * q + 1.7 * q * q)); return true; }); this.dirty = true; }
    if (this.show.go) { this.show.r += this.show.go * dt; if (this.show.r > 1700) { this.show.r = 1e5; this.show.go = 0; } this.dirty = true; }
    if (!this.dirty) { if (thin && this.w) { this.drew = now; this.over(); } return; } this.dirty = false; this.aim(); this.paper(dt); this.over(); this.o.moved(this);
  }

  // ---- hands on the board
  at(x, y) { let b = null; for (const e of (this.seen || []).slice().reverse()) { const d = Math.hypot(e.x - x, e.y - y); if (d < Math.max(24, e.r + 4) && (!b || d < b.d)) b = { p: e.p, d }; } return b && b.p; }
  crowd(p) { const e = this.seen.find(q => q.p === p); return e ? this.seen.filter(q => Math.hypot(q.x - e.x, q.y - e.y) < 24).map(q => q.p) : [p]; }
  grip(x, y, g) { this.aim(); const n = this.ground(x, y); this.cam.x += g[0] - n[0]; this.cam.y += g[1] - n[1]; }
  zoomAt(x, y, k) { const g = this.ground(x, y); this.cam.s = clamp(this.cam.s * k, this.least, this.top1()); this.grip(x, y, g); this.hold(); this.dirty = true; }
  listen() {
    const e = this.top, F = this.fingers, pos = q => { const r = e.getBoundingClientRect(); return [q.clientX - r.left, q.clientY - r.top]; }; let hold = null, span = 0, down = null, track = [], lastTap = 0;
    const settle = () => { const p = [...F.values()]; if (!p.length) return; const m = [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length]; hold = this.ground(m[0], m[1]); span = p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0; };
    e.addEventListener('pointerdown', q => { this.woke = performance.now(); if (this.locked) return; e.setPointerCapture(q.pointerId); this.stop(); this.lean = 0; const p = pos(q); F.set(q.pointerId, p); down = F.size === 1 ? { p, t: performance.now(), far: false } : null; track = []; settle(); if (this.o.grab && F.size === 1) this.o.grab(p[0], p[1], this); });
    e.addEventListener('pointermove', q => {
      if (!F.has(q.pointerId)) { e.style.cursor = this.locked ? '' : this.at(...pos(q)) ? 'pointer' : 'grab'; return; } const n = pos(q); F.set(q.pointerId, n); if (down && !down.far && Math.hypot(n[0] - down.p[0], n[1] - down.p[1]) < 7) return; if (down) down.far = true; if (this.alone) return; if (this.o.drag && F.size === 1 && this.o.drag(n[0], n[1], this)) { this.dirty = true; return; }
      const p = [...F.values()], m = [p.reduce((a, r) => a + r[0], 0) / p.length, p.reduce((a, r) => a + r[1], 0) / p.length]; if (p.length > 1 && span) { const d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); this.cam.s = clamp(this.cam.s * d / span, this.least, this.top1()); span = d; } e.style.cursor = 'grabbing';
      const x = this.cam.x, y = this.cam.y; this.grip(m[0], m[1], hold); track.push([performance.now(), this.cam.x - x, this.cam.y - y]); this.hold(); const g = this.ground(m[0], m[1]); if (Math.hypot(g[0] - hold[0], g[1] - hold[1]) * this.cam.s > 2) hold = g; this.dirty = true;
    });
    const up = q => {
      if (!F.delete(q.pointerId)) return; if (F.size) { settle(); down = null; return; } const t = performance.now(), let_go = this.o.drop && this.o.drop(this); if (let_go || !down) return;
      if (down.far) { const r = track.filter(k => t - k[0] < 90); if (r.length > 1 && !calm()) { const d = Math.max(16, t - r[0][0]); this.push = [r.reduce((a, k) => a + k[1], 0) / d, r.reduce((a, k) => a + k[2], 0) / d]; } return; }
      if (q.type === 'pointercancel') return; const [x, y] = down.p, p = this.at(x, y); if (p) { const near = this.crowd(p); if (near.length > 1 && this.cam.s < 11 && !this.o.plain) { const v = this.look(near, { most: 13, pad: 150 }); if (v.s > this.cam.s * 1.35) { this.fly(v); return; } } return this.o.tap(p); }
      const puff = !this.o.plain && this.cloudAt(x, y); if (puff) { this.rainFrom(puff); if (navigator.vibrate) try { navigator.vibrate(6); } catch (e) {} return; } const big = this.crestAt(x, y); if (big) this.rainFrom(big);
      if (this.alone) return this.o.ground(null, this);
      if (t - lastTap < 330) { lastTap = 0; const g = this.ground(x, y), s = clamp(this.cam.s * 2.2, this.least, this.top1()); this.fly({ x: mix(this.cam.x, g[0], .55), y: mix(this.cam.y, g[1], .55), s }, { ms: 420 }); return; } lastTap = t; this.o.ground(this.from(...this.ground(x, y)), this);
    };
    e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
    e.addEventListener('wheel', q => { q.preventDefault(); this.woke = performance.now(); if (this.locked || this.alone) return; if (this.anim) this.stop(); this.lean = 0; const d = q.deltaMode ? q.deltaY * 30 : q.deltaY; this.zoomAt(...pos(q), Math.exp(-clamp(d, -160, 160) * (q.ctrlKey ? .012 : .0021))); }, { passive: false });
  }
}
Board.BOUNCE = .35; Board.DRAG = .55;           // halite on glazed ceramic: restitution, sliding friction. As in namak_scatter.py
Board.sun = sun; Board.INKS = INKS; Board.paints = paints; Board.LIGHT = LIGHT; root.Board = Board;
})(self);
