/* app.js: the guide. A drawn city, its stones, and one stone in your hand.
 * Nothing about whoever is holding it leaves their phone. */
(async () => {
'use strict';
const T = {
  fa: { app: 'نمک', about: 'سنگ نمک چیست', all: 'همه‌ی سنگ‌ها', city: 'شهر', whole: 'همه‌ی شهر', here: 'من کجا هستم', you: 'اینجایی', salt: 'نمک بپاش', hint: 'نمک بپاش', paint: { bloom: 'رنگ: دور سنگ‌ها', full: 'رنگ: همه‌ی شهر', ink: 'رنگ: فقط مرکب' }, dark: 'تاریک', light: 'روشن', near: 'کوچه‌ها را می‌کشیم', weather: 'هوا از Open-Meteo', close: 'بستن', map: 'روی نقشه', go: 'برویم', eat: 'نمکش را خوردم', ate: 'نمک‌گیرش شدم', send: 'بفرست', sent: 'نشانی‌اش کپی شد', insta: 'اینستاگرام', stone: y => 'سنگ نمک، ' + y, sample: 'این یک نمونه است و وجود ندارد.', count: n => (n ? 'نمک‌گیر ' + n + ' جا هستی.' : ''), out: 'بیرون از این نقشه‌ای.', lost: 'جایت را پیدا نکردم.', none: 'هنوز سنگی نداده‌ایم.', search: 'بگرد', km: 'کیلومتر', m: 'متر',
    when: { morning: 'صبح', noon: 'ظهر', evening: 'عصر', night: 'شب' }, price: ['', 'ارزان', 'میانه', 'گران'], and: ' و ', lang: 'English', keep: n => 'کل شهر را در گوشی نگه دار (' + n + ' مگابایت)', keeping: n => n + '٪', kept: 'کل شهر در گوشی است', add: 'بگذارش روی گوشی', ios: 'برای نگه داشتنش روی آیفون: دکمه‌ی اشتراک، بعد Add to Home Screen.',
    text: ['سنگ نمک را به جایی می‌دهیم که نمک‌گیرمان کرده باشد: با یک غذا، یک استکان چای، یا طرز راه دادن به آدم.', 'چرخ‌دستی باشد یا رستوران، فرقی ندارد.', 'هر سنگ از نام همان جا ساخته می‌شود. هیچ دو سنگی یکی نیست.', 'هر سال دوباره سر می‌زنیم. سنگ را می‌شود پس گرفت.'], small: 'جاهایی که نمکشان را خورده‌ای فقط روی همین گوشی می‌ماند.', fail: 'نقشه نرسید. اینترنت را ببین و دوباره باز کن.' },
  en: { app: 'Namak', about: 'What the salt stone is', all: 'Every stone', city: 'City', whole: 'The whole city', here: 'Where I am', you: 'You', salt: 'Throw some salt', hint: 'Throw some salt', paint: { bloom: 'Colour: around the stones', full: 'Colour: the whole city', ink: 'Colour: ink only' }, dark: 'Dark', light: 'Light', near: 'Drawing the small streets', weather: 'Weather: Open-Meteo', close: 'Close', map: 'On the map', go: 'Take me there', eat: 'I have eaten its salt', ate: 'I am in its debt', send: 'Send', sent: 'Its address is copied', insta: 'Instagram', stone: y => 'Salt stone, ' + y, sample: 'This is an example. The place does not exist.', count: n => (n ? 'You are in debt to ' + n + (n === 1 || n === '1' ? ' place.' : ' places.') : ''), out: 'You are outside this map.', lost: 'I could not find you.', none: 'No stones yet.', search: 'Search', km: 'km', m: 'm',
    when: { morning: 'morning', noon: 'noon', evening: 'late afternoon', night: 'night' }, price: ['', 'cheap', 'middling', 'dear'], and: ' and ', lang: 'فارسی', keep: n => 'Keep the whole city on this phone (' + n + ' MB)', keeping: n => n + '%', kept: 'The whole city is on this phone', add: 'Put it on your home screen', ios: 'To keep it on an iPhone: the Share button, then Add to Home Screen.',
    text: ['We give a salt stone to a place that has put us in its debt: with one dish, one glass of tea, or the way it lets a person in.', 'A cart or a dining room, it makes no difference.', 'Each stone is grown from the name of its place. No two are alike.', 'We go back every year. A stone can be taken away.'], small: 'The places whose salt you have eaten are kept on this phone only.', fail: 'The map did not arrive. Check the connection and open it again.' },
};
const $ = s => document.querySelector(s), body = document.body, el = (n, t, c) => { const e = document.createElement(n); if (t) e.textContent = t; if (c) e.className = c; return e; };
const box = { get(k) { try { return JSON.parse(localStorage.getItem('namak.' + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('namak.' + k, JSON.stringify(v)); } catch (e) {} } };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, wait = ms => new Promise(r => setTimeout(r, ms));
let lang = box.get('lang') === 'en' ? 'en' : 'fa', t = T[lang], book = { places: [], cities: [] }, city = null, board, you = null, busy = false, picked = null, open = null, look = 'bloom', LOOKS = ['bloom', 'full', 'ink'], sky = null, style = {}, ev = null, alone = null, dusk = box.get('dark') === true;
const eaten = new Set(box.get('eaten') || []), recent = [], num = n => (lang === 'fa' ? Number(n).toLocaleString('fa', { useGrouping: false }) : String(n)), other = () => (lang === 'fa' ? 'en' : 'fa');
const say1 = (p, k) => (p[lang] && p[lang][k]) || (p[other()] && p[other()][k]) || '', area = p => (p.area && (p.area[lang] || p.area[other()])) || '', either = o => (o && (o[lang] || o[other()])) || '', where = p => [say1(p, 'name'), area(p)].filter(Boolean).join(' · '), cityName = c => c.names[lang] || c.names.en;
const here = () => book.places.filter(p => p.city === city);
let hush = 0; const tell = (s, ms) => { clearTimeout(hush); $('#say').textContent = s; $('#say').classList.toggle('on', !!s); if (s && ms) hush = setTimeout(() => $('#say').classList.remove('on'), ms); };

// ------------------------------------------------------------------- the words
function dress() {
  t = T[lang]; const h = document.documentElement; h.lang = lang; h.dir = lang === 'fa' ? 'rtl' : 'ltr'; document.title = t.app; if (board) board.o.lang = lang;
  for (const [s, n, l] of [['#about', 'info', t.about], ['#all', 'list', t.all], ['#whole', 'whole', t.whole], ['#here', 'here', t.here], ['#paint', 'paint', t.paint[look]], ['#night', dusk ? 'sun' : 'moon', dusk ? t.light : t.dark], ['.send', 'share', t.send], ['.insta', 'insta', t.insta]]) { const e = $(s); e.replaceChildren(icon(n)); e.setAttribute('aria-label', l); e.title = l; }
  $('#salt').replaceChildren(stoneIcon()); $('#salt').setAttribute('aria-label', t.salt); $('#salt').title = t.salt;
  for (const e of document.querySelectorAll('.close')) { e.replaceChildren(icon('x')); e.setAttribute('aria-label', t.close); } $('#event').hidden = !ev || !(either(ev.title) || either(ev.line)); $('#event b').textContent = ev ? either(ev.title) : ''; $('#event span').textContent = ev ? either(ev.line) : ''; const c = book.cities.find(e => e.id === city); $('#city').textContent = c ? cityName(c) + (sky ? '  \u2066' + num(Math.round(sky.temp) || 0).replace('-', '\u2212') + '°\u2069' : '') : ''; $('#board').setAttribute('aria-label', t.all);
}

// ------------------------------------------------------------------- the board
const day = () => { const h = new Date().getHours(); return h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 16 ? 'noon' : h >= 16 && h < 20 ? 'evening' : 'night'; };
const far = (p, q) => Math.hypot((p.at[0] - q[0]) * Math.cos(q[1] * Math.PI / 180), p.at[1] - q[1]) * 111.2;
async function show(id) { city = id; await board.open(id, lang, alone ? [alone] : here()); air(); board.you = you ? mine() : null; const v = board.look(board.places, { pad: 90, tall: 300, most: 3 }); Object.assign(board.cam, v); board.hold(); dress(); box.set('city', id); }
// The sky over that city. Only the city's own position is asked about, never the reader's.
async function air() {
  const g = board.map.geo, k = 'sky.' + city, old = box.get(k), force = new URLSearchParams(location.search).get('sky'), set = v => { sky = v; if (v) board.weather({ cover: v.cover, rain: v.rain, snow: v.snow, wind: v.wind, from: v.from }); else board.weather(null); const c = book.cities.find(e => e.id === city); if (c) dress(); };
  if (!board.shows('weather')) return set(null);
  if (force) { const [n, h] = force.split(','); if (h) board.hour = +h; return set(Object.assign({ cover: 20, rain: 0, snow: 0, wind: 9, from: 250, temp: 14 }, { rain: { cover: 90, rain: .8, wind: 16 }, snow: { cover: 90, snow: .8, wind: 8, temp: -2 }, wind: { cover: 40, wind: 42 }, clear: { cover: 0 } }[n])); }
  if (old && Date.now() - old.at < 18e5) return set(old); set(null); const id = city;
  try { const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + g.lat.toFixed(2) + '&longitude=' + g.lon.toFixed(2) + '&current=temperature_2m,rain,showers,snowfall,cloud_cover,wind_speed_10m,wind_direction_10m', { referrerPolicy: 'no-referrer', credentials: 'omit' }), c = (await r.json()).current, wet = c.rain + c.showers, v = { at: Date.now(), temp: c.temperature_2m, cover: c.cloud_cover, rain: wet > 0 ? Math.min(1, .3 + wet / 3) : 0, snow: c.snowfall > 0 ? Math.min(1, .35 + c.snowfall) : 0, wind: c.wind_speed_10m, from: c.wind_direction_10m }; if (!Object.values(v).every(Number.isFinite)) return; box.set(k, v); if (city === id) set(v); } catch (e) {}
}
const mine = () => { const [x, y] = board.to(you[0], you[1]); return x > 0 && y > 0 && x < 1000 && y < board.map.h ? { x, y, t: t.you } : null; };
function pick(p) { picked = p; board.pick = p ? board.places.find(q => q.id === p.id) : null; board.dirty = true; const c = $('#card'); c.hidden = true; if (!p) return; c.firstChild.textContent = say1(p, 'what'); c.lastChild.textContent = where(p); void c.offsetWidth; c.hidden = false; tell(''); }

// While the phone draws the small streets, our stone is drawn too: as many of its lines as there are streets ready.
// It drops a little salt on the map, and hops when all is there. A short wait says nothing.
const wait1 = { t: 0, p: 0, on: false, bye: 0 };
function drawing(p, bad) {
  const e = $('#near'), w = wait1, now = performance.now(); if (p >= 1 || bad || alone || open) { w.t = 0; if (!w.on) return; w.on = false; ink1(1); e.classList.add('done'); clearTimeout(w.bye); w.bye = setTimeout(() => e.classList.remove('on', 'done'), bad || calm ? 0 : 620); return; }
  if (!w.t) { w.t = now; w.p = 0; } if (now - w.t < 450) return; w.p = Math.max(w.p, p); if (!w.on) { w.on = true; clearTimeout(w.bye); e.lastChild.textContent = t.near; e.classList.remove('done'); e.classList.add('on'); } ink1(w.p);
}
function ink1(p) {
  const i = $('#near').firstChild; if (!i.firstChild) { i.append(stoneIcon()); i.querySelectorAll('path:not(.cut)').forEach(q => q.setAttribute('pathLength', 1)); for (let k = 0; k < 4; k++) { const g = i.firstChild.cloneNode(false); g.setAttribute('class', 'd grain'); g.innerHTML = '<path d="M24 9 L39 16 L38 33 L24 41 L10 33 L9 16 Z M9 16 L24 23 L39 16 M24 23 L24 41"/>'; i.append(g); } }
  const L = i.firstChild.querySelectorAll('path:not(.cut)'); L.forEach((q, k) => { q.style.strokeDashoffset = 1 - Math.max(0, Math.min(1, (.06 + .94 * p) * L.length - k)); });
}

// Salt decides. It leans to what suits the hour, to what is near, and to what you have not eaten.
function choose() {
  const now = day(), a = here().map(p => { let w = 1; if (p.when) w *= p.when.includes(now) ? 3 : .35; if (eaten.has(p.id)) w *= .3; if (recent.includes(p.id)) w *= .04; if (you) w *= 1 / (1 + (far(p, you) / 4) ** 2); return [p, w]; }); let r = Math.random() * a.reduce((s, e) => s + e[1], 0); for (const [p, w] of a) if ((r -= w) <= 0) return p; return a.length ? a[0][0] : null;
}
async function pour() {
  if (busy) return; const p = choose(); if (!p) return tell(t.none, 3000); busy = true; pick(null); tell(''); box.set('met', 1); recent.push(p.id); if (recent.length > Math.min(4, here().length - 1)) recent.shift();
  const q = board.places.find(e => e.id === p.id), near = board.places.slice().sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y)).slice(0, 5), v = board.look(near, { pad: 130, tall: 380, most: 2.4 }); body.classList.add('pour');
  await board.fly(Object.assign(v, { lean: .22 }), { ms: calm ? 0 : 800 }); if (!calm) await shake(() => rain([q])); board.grow(p.id); await board.fly({ x: q.x, y: q.y + 26 / 4.6, s: 4.6 }, { ms: calm ? 0 : 1300 }); body.classList.remove('pour'); busy = false; pick(p);
}
function rain(places, loose) { const b = board, r = Math.min(b.w, b.h) * .3 / b.cam.s; return b.throwSalt({ from: b.mouth(Math.max(110, b.h * .2)), at: [b.cam.x, b.cam.y], places, loose: loose || 120, spread: r }); }
// The stone goes up, is struck, and gives its salt. What it gives never makes it smaller.
async function shake(go) {
  const s = $('#salt'), r = s.getBoundingClientRect(); s.style.setProperty('--up', Math.round(Math.max(110, board.h * .2) - 34 - (r.top + r.height / 2)) + 'px'); s.classList.add('up', 'shake'); await wait(560); const done = go(); await wait(1150); s.classList.remove('up', 'shake'); return done;
}

// ------------------------------------------------------------ through the stone
const arts = new Map(), art = p => { if (!p.art) return Promise.resolve(null); if (!arts.has(p.id)) arts.set(p.id, piece('art.bin?v=' + book.art, ...p.art).then(b => JSON.parse(new TextDecoder().decode(b))).catch(() => { arts.delete(p.id); return null; })); return arts.get(p.id); };
async function enter(p, quiet) {
  if (busy || open) return; busy = true; pick(null); tell(''); for (const d of ['#list', '#more']) if ($(d).open) $(d).close(); if (p.city !== city) await show(p.city); body.classList.add('in'); const drawing = art(p); board.locked = true; Leaf.stop('story');
  if (!quiet) history.pushState({ p: p.id }, '', '#' + p.id); if (await board.enter(p) === false && !board.in) { const q = board.places.find(e => e.id === p.id); Object.assign(board.cam, { x: q.x, y: q.y }); board.in = q; board.thru = 1; }
  open = p; fill(p); const d = $('#story'); d.classList.remove('shut'); d.showModal(); d.scrollTop = 0; busy = false; const o = leafy(); Leaf.words(d, p, o); Leaf.scrap(d, p, o).catch(() => {}); const s = await drawing; if (open !== p) return; Leaf.table(d, p, s, o); }
const leafy = () => ({ board, rtl: lang === 'fa', colour: look !== 'ink', eaten: p => eaten.has(p.id) });
let turned = 0; addEventListener('resize', () => { clearTimeout(turned); turned = setTimeout(() => { const d = $('#story'); if (open && +d.dataset.w !== innerWidth) { d.dataset.w = innerWidth; Leaf.words(d, open, Object.assign(leafy(), { first: false })); } }, 250); });
async function leave() { if (!open) return; const d = $('#story'), p = open; open = null; d.classList.add('shut'); await wait(calm ? 0 : 170); d.close(); Leaf.stop('story'); board.eaten = eaten; body.classList.remove('in'); board.locked = false; await board.leave(); if (open) return p; $('#board').focus({ preventScroll: true }); if (alone) pick(p); return p; }
const back = () => { if (history.state && history.state.p) history.back(); else { history.replaceState(null, '', location.pathname + location.search); leave(); } };
function fill(p) {
  const d = $('#story'), q = s => d.querySelector(s); q('h1').replaceChildren(el('span', say1(p, 'what'))); d.dataset.w = innerWidth; q('.name').textContent = where(p); const why = q('.why'); why.replaceChildren(); say1(p, 'why').split(/\s+/).filter(Boolean).forEach((w, i) => { const e = el('i', w); e.style.animationDelay = (calm ? 0 : .5 + i * .07) + 's'; why.append(e, ' '); });
  const sign = (k, w) => { const e = el('li'), c = el('canvas'); c.dataset.sign = k; c.setAttribute('aria-hidden', 'true'); e.append(c, el('span', w)); return e; }; q('.facts').replaceChildren(...(p.when || []).filter(w => t.when[w]).map(w => sign(w, t.when[w])), ...(p.price ? [sign('coins ' + p.price, t.price[p.price])] : [])); q('.note').textContent = ''; q('.scrap').setAttribute('aria-label', t.map); q('.scrap').title = t.map;
  const g = q('.go'); g.replaceChildren(el('span', p.sample ? t.sample : t.go)); if (p.sample) { g.removeAttribute('href'); } else { g.append(icon('arrow-left')); g.href = way(p); } q('.insta').hidden = !p.insta || !!p.sample; if (p.insta) q('.insta').href = 'https://www.instagram.com/' + encodeURIComponent(p.insta) + '/';
  const y = p.year ? (lang === 'fa' ? new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' }).format(new Date(p.year, 6, 1)).replace(/[^۰-۹]/g, '') : p.year) : ''; q('.mark').textContent = t.stone(y); ate(p);
}
function ate(p) { const e = $('.eat'), on = eaten.has(p.id); e.setAttribute('aria-pressed', on); e.textContent = on ? t.ate : t.eat; if ($('#story').redo) $('#story').redo(); }
// One button. The phone knows which app its owner drives with.
function way(p) { const [x, y] = p.at, n = encodeURIComponent(say1(p, 'name') || say1(p, 'what')), u = navigator.userAgent; if (/Android/.test(u)) return 'geo:' + y + ',' + x + '?q=' + y + ',' + x + '(' + n + ')'; if (/iPhone|iPad|iPod/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1)) return 'https://maps.apple.com/?daddr=' + y + ',' + x; return 'https://www.google.com/maps/dir/?api=1&destination=' + y + ',' + x; }
async function send(p) { const u = location.origin + location.pathname + (ev && ev.on === 'link' ? '?event' : '') + '#' + p.id, d = { title: say1(p, 'what'), text: [say1(p, 'what'), where(p)].filter(Boolean).join('، '.replace('،', lang === 'fa' ? '،' : ',')), url: u }; try { if (navigator.share) return await navigator.share(d); await navigator.clipboard.writeText(u); const n = $('#story .note'); n.textContent = t.sent; } catch (e) {} }

// ---------------------------------------------------------- the list, the about
function list() {
  const d = $('#list'), ol = d.querySelector('ol'), n = here().filter(p => eaten.has(p.id)).length, inp = d.querySelector('input'); d.querySelector('h1').textContent = t.all; d.querySelector('.count').textContent = here().length ? t.count(n ? num(n) : 0) : t.none; d.scrollTop = 0;
  const cs = d.querySelector('.cities'); cs.replaceChildren(); if (book.cities.length > 1) for (const c of book.cities) { const b = el('button', cityName(c)); if (c.id === city) b.setAttribute('aria-current', 'true'); b.onclick = async () => { d.close(); if (c.id === city) return; pick(null); board.show = { x: 500, y: 333, r: 0 }; await show(c.id); reveal(1.6); }; cs.append(b); }
  const all = here().sort((a, b) => (you ? far(a, you) - far(b, you) : say1(a, 'what').localeCompare(say1(b, 'what'), lang))); inp.hidden = all.length < 13; inp.placeholder = t.search; inp.setAttribute('aria-label', t.search); inp.value = '';
  const put = f => { ol.replaceChildren(); for (const p of all) { if (f && ![p.fa, p.en, p.area].some(e => e && Object.values(e).join(' ').toLowerCase().includes(f))) continue; const li = el('li'), b = el('button'), c = el('canvas'), w = el('div'); c.width = c.height = 116; const g = c.getContext('2d'); g.scale(2, 2); board.stone(g, p, 29, 29, 54, { eaten: eaten.has(p.id), pen: 1.5 }); const k = you ? far(p, you) : 0; w.append(el('b', say1(p, 'what')), el('span', [where(p), you ? (k < 1 ? num(Math.round(k * 20) * 50) + ' ' + t.m : num(Math.round(k * 10) / 10) + ' ' + t.km) : '', eaten.has(p.id) ? t.ate : ''].filter(Boolean).join(' · '))); b.append(c, w); b.onclick = () => { d.close(); enter(p); }; li.append(b); ol.append(li); } }; inp.oninput = () => put(inp.value.trim().toLowerCase()); put(''); d.showModal();
}
let install = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; });
function more() {
  const d = $('#more'), q = s => d.querySelector(s); q('h1').textContent = t.about; q('.text').replaceChildren(...t.text.map(e => el('p', e))); q('.lang').textContent = t.lang; q('.lang').lang = other();
  const app = navigator.standalone || matchMedia('(display-mode:standalone)').matches, ios = /iPhone|iPad|iPod/.test(navigator.userAgent); q('.add').hidden = !install || app; q('.add').textContent = t.add; q('.how').textContent = ios && !app ? t.ios : ''; const m = board.map, k = q('.keep'); k.hidden = !('serviceWorker' in navigator) || !m; k.disabled = false; k.textContent = box.get('kept') === m.id + m.lang + m.v ? t.kept : t.keep(num(((m.mb || {})[m.lang] || 16) + ((m.mb || {}).wash || 0) + ((m.mb || {}).near || 0)));
  const s = q('.small'), a = (x, h) => { const e = el('a', x); e.href = h; e.target = '_blank'; e.rel = 'noopener'; return e; }; s.replaceChildren(t.small, el('br'), a('© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'), ' · ', ...(board.shows('weather') ? [a(t.weather, 'https://open-meteo.com/'), ' · '] : []), a('Licences', 'LICENSES.txt')); d.scrollTop = 0; if (!d.open) d.showModal();
  Leaf.about(d, Object.assign(leafy(), { lang: q('.lang'), places: here().concat(book.places.filter(p => p.city !== city)), name: p => say1(p, 'name') || say1(p, 'what'), go: p => { d.close(); enter(p); } })).catch(() => {});
}
$('#more').addEventListener('close', () => { if (!$('#more').open) Leaf.stop('more'); });
async function keep() {
  const m = board.map, k = $('.keep'), all = [...m.have.values()], sum = all.length; if (k.disabled) return; k.disabled = true; const put = (x, end) => { k.firstChild.nodeValue = x; if (end !== undefined) Leaf.edge('more', k, 24); }; put(t.keeping(num(0)), 0); let n = 0, bad = 0; const one = async () => { for (let q; (q = all.pop());) { try { await piece(...q); } catch (e) { bad++; } n++; put(t.keeping(num(Math.round(n / sum * 100)))); } }; await Promise.all([1, 2, 3, 4, 5].map(one)); k.disabled = false; if (bad) { put(t.fail, 1); return; } box.set('kept', m.id + m.lang + m.v); put(t.kept, 1); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

// ------------------------------------------------------------------- the start
const colour = ms => setTimeout(() => board.setLook(look), calm ? 0 : ms), reveal = v => { board.show.x = board.cam.x; board.show.y = board.cam.y; board.show.go = v; board.dirty = true; if (calm) board.show = { x: 500, y: 333, r: 1e5 }; };
async function word() { const w = await fetch('words.json').then(r => r.json()), g = w.namak, s = $('#mark'); let x0 = 9, y0 = 9, x1 = -9, y1 = -9, n = ''; const ps = []; for (const k in g) if (/^\d+$/.test(k)) { for (const [x, y] of g[k]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } n += 'M' + g[k].map(e => e.join(' ')).join('L') + 'Z'; } s.setAttribute('viewBox', [x0, y0, x1 - x0, y1 - y0].join(' ')); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', n); p.setAttribute('pathLength', 1); s.append(p); }
// The night of an event: one stone on white paper. Behind it the city waits, and opens around it when asked
let shift = 0; async function stand() {
  const all = here(), b = board; let i = 0; if (!all.length) return tell(t.none); body.classList.remove('still'); body.classList.add('alone'); b.show.r = 0; colour(0); $('#whole').title = t.whole; const awake = () => { if (navigator.wakeLock && Math.min(innerWidth, innerHeight) > 600 && !document.hidden) navigator.wakeLock.request('screen').catch(() => {}); }; awake(); document.addEventListener('visibilitychange', awake);
  const fall = (p, loose) => { const q = b.places.find(e => e.id === p.id); return b.throwSalt({ from: b.mouth(Math.max(60, b.h * .1)), at: [q.x, q.y], places: loose ? [] : [q], loose: loose || 70, spread: Math.min(b.w, b.h) * .2 / b.cam.s }); };
  const next = async () => { const p = alone = all[i++ % all.length]; pick(null); b.set([p]); if (!calm) b.pop.set(p.id, 0); b.one(1, p); if (!calm) await Promise.race([fall(p), wait(1500)]); if (alone === p && !open) pick(p); };
  await next(); shift = setInterval(() => { if (!alone || open || busy || document.hidden) return; b.woke = performance.now(); if (all.length > 1) next(); else if (!calm) fall(alone, 45); }, all.length > 1 ? 11000 : 14000);
}
async function open1() { const b = board, q = b.places[0]; clearInterval(shift); alone = null; pick(null); body.classList.remove('alone'); b.set(here()); b.one(0); b.show = { x: q.x, y: q.y, r: 0 }; if (calm) b.show.r = 1e5; else b.show.go = .8; await b.fly(b.look(b.places, { pad: 90, tall: 340, most: 3 }), { ms: calm ? 0 : 1500 }); tell(t.hint, 4000); }
async function begin() {
  if (ev && ev.as === 'stone' && !location.hash.slice(1)) return stand();
  const first = !box.get('met') && !location.hash.slice(1), b = board; if (calm || !first) { b.show.r = calm ? 1e5 : 0; if (!calm) reveal(1.5); body.classList.remove('still'); if (!box.get('met')) tell(t.hint); colour(700); return; }
  busy = true; b.locked = true; b.show.r = 0; for (const p of b.places) b.pop.set(p.id, 0); let skip; const jump = new Promise(r => { skip = r; }); $('#board').addEventListener('pointerdown', () => skip(), { once: true });
  await Promise.race([word().catch(() => {}), wait(1500)]); $('#mark').classList.add('on'); await Promise.race([wait(1750), jump]); body.classList.remove('still'); $('#mark').classList.remove('on'); const s = shake(() => { setTimeout(() => reveal(.85), 700); return rain(b.places, 150); }); await Promise.race([s, jump.then(() => wait(60))]); await wait(150); for (const p of b.places) if (b.pop.get(p.id) === 0) b.grow(p.id); b.locked = false; busy = false; if (b.show.r < 1e5 && !b.show.go) reveal(1.5); colour(500); tell(t.hint);
}
document.addEventListener('click', e => { if (e.target.closest('.close')) { const d = e.target.closest('dialog'); d.id === 'story' ? back() : d.close(); } });
$('#story').addEventListener('cancel', e => { e.preventDefault(); back(); }); addEventListener('popstate', () => { const p = book.places.find(q => q.id === location.hash.slice(1)); if (!p) leave(); else if (!open) enter(p, true); });
$('#salt').onclick = pour; $('#card').onclick = () => picked && enter(picked); $('#all').onclick = list; $('#city').onclick = () => (book.places.length > 1 || book.cities.length > 1 ? list() : $('#whole').onclick()); $('#about').onclick = more; $('.eat').onclick = () => { const p = open; if (!p) return; eaten.has(p.id) ? eaten.delete(p.id) : eaten.add(p.id); box.set('eaten', [...eaten]); if (eaten.has(p.id) && navigator.vibrate) try { navigator.vibrate([8, 40, 14]); } catch (e) {} ate(p); if (eaten.has(p.id)) { const c = $('.seal'); c.classList.remove('hop'); void c.offsetWidth; c.classList.add('hop'); } board.eaten = eaten; }; $('.scrap').onclick = back; $('.send').onclick = () => open && send(open); $('.keep').onclick = keep;
$('.add').onclick = async () => { if (install) { install.prompt(); await install.userChoice; install = null; $('.add').hidden = true; } };
$('.lang').onclick = async () => { lang = other(); box.set('lang', lang); const c = Object.assign({}, board.cam); await show(city); Object.assign(board.cam, c); board.hold(); more(); if (picked) { const p = picked; pick(null); pick(p); } if ($('#say').classList.contains('on')) tell(t.hint); };
$('#paint').onclick = () => { look = LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length]; box.set('look', look); shade(dusk); board.setLook(look); dress(); if (!picked) tell(t.paint[look], 1800); };
$('#night').onclick = () => { const v = !dusk; box.set('dark', v); board.o.dark = v; board.woke = performance.now(); board.dirty = true; if (!picked) tell(v ? t.dark : t.light, 1400); };
$('#whole').onclick = () => { if (busy) return; if (alone) return open1(); pick(null); board.fly({ x: 500, y: board.map.h / 2, s: board.least }); };
$('#here').onclick = () => { if (busy) return; if (!navigator.geolocation) return tell(t.lost, 3500); navigator.geolocation.getCurrentPosition(g => { you = [g.coords.longitude, g.coords.latitude]; board.you = mine(); board.dirty = true; if (!board.you) return tell(t.out, 3500); pick(null); board.fly({ x: board.you.x, y: board.you.y, s: 5 }); }, () => tell(t.lost, 3500), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }); };
$('#board').addEventListener('keydown', e => { if (busy || open) return; if (alone) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enter(alone); } return; } const b = board, s = 90 / b.cam.s, m = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (m) { e.preventDefault(); b.stop(); b.woke = performance.now(); b.cam.x += m[0]; b.cam.y += m[1]; b.hold(); b.dirty = true; } else if (e.key === '+' || e.key === '=') b.fly({ s: b.cam.s * 1.8 }, { ms: 300 }); else if (e.key === '-') b.fly({ s: b.cam.s / 1.8 }, { ms: 300 }); else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picked ? enter(picked) : pour(); } });

const shade = v => { dusk = v; const h = document.documentElement.classList; h.toggle('dusk', v); h.toggle('coal', v && look === 'ink'); $('meta[name=theme-color]').content = !v ? '#ffffff' : look === 'ink' ? '#0f1013' : '#141824'; dress(); };
if (dusk) shade(true);
dress();
try {
  const face = f => document.fonts.load("700 20px '" + f + "'", 'نمک Namak').catch(() => {}), [r, l] = await Promise.all([fetch('places.json'), fetch('look.json').then(q => q.json()).catch(() => ({})), face('Namak Names'), face('Namak Own')]); book = await r.json(); style = l;
  LOOKS = style.looks || LOOKS; look = LOOKS.includes(box.get('look')) ? box.get('look') : style.first || LOOKS[0]; $('#paint').hidden = LOOKS.length < 2; ev = style.event || null; if (ev && ((ev.on === 'link' && !new URLSearchParams(location.search).has('event')) || (ev.until && new Date() > new Date(ev.until + 'T23:59:59')))) ev = null;
  if (ev) { const p = book.places.filter(q => ev.ids.includes(q.id)); if (p.length) { book.places = p; book.cities = book.cities.filter(c => p.some(q => q.city === c.id)); body.classList.toggle('few', p.length < 2); } else ev = null; }
  const want = book.places.find(p => p.id === location.hash.slice(1));
  board = new Board($('#board'), { near: 'near.js', drawing, lang, look: 'ink', how: style, name: p => say1(p, 'what'), dark: typeof box.get('dark') === 'boolean' ? box.get('dark') : style.dark === 'dark' ? true : style.dark, tap: p => enter(p), ground: () => { if (picked) pick(null); }, moved: b => { const v = b.dim > .5; if (v !== dusk) shade(v); } }); board.eaten = eaten; const kept = box.get('city'), near = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; const c = book.cities.find(e => e.id === (want ? want.city : kept)) || book.cities.find(e => near.toLowerCase().includes(e.id)) || book.cities[0];
  if (!c) { body.classList.remove('still'); tell(t.none); return; } await show(c.id); self.namak = { board, pour, enter, leave, style }; begin(); if (want) { history.replaceState(null, '', '#' + want.id); await wait(calm ? 0 : 900); enter(want, true); }
} catch (e) { console.error(e); body.classList.remove('still'); tell(t.fail); }
if ('serviceWorker' in navigator && (location.protocol === 'https:' || /[?&]sw/.test(location.search))) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
