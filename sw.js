/* sw.js: the guide without a connection.
 * The app, its places and drawings are kept whole. Squares of the map are kept as
 * they are seen, or all at once when asked. VERSION is written by namak_app.py. */
importScripts('piece.js');
const VERSION = '7b6d8972cb';
const SHELL = 'namak-' + VERSION, MAP = 'namak-map';
const FILES = ['./', 'app.css', 'look.css', 'app.js', 'board.js', 'piece.js', 'hand.js', 'near.js', 'leaf.js', 'icons.js', 'words.json', 'pages.json', 'places.json', 'look.json', 'fonts/names.woff2', 'manifest.webmanifest', 'icons/stone.svg', 'icons/192.png', 'LICENSES.txt'];
const fresh = u => new Request(u, { cache: 'reload' }), wrap = b => new Response(b, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(b.byteLength), 'X-Piece': '1' } });
const asked = u => { const m = /[?&]at=(\d+)-(\d+)$/.exec(u); return m && [u.slice(0, m.index), +m[1], +m[2]]; };
// A square of the map: from the phone if it is there, or fetched and kept
async function square(u) { const m = await caches.open(MAP), x = await m.match(u); if (x) return x; const [f, a, n] = asked(u), b = await piece(f, a, n), r = wrap(b); m.put(u, r.clone()).catch(() => {}); return r; }

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL); await c.addAll(FILES.map(fresh)); const read = async u => (await c.match(u)).json(), get = async u => { const r = await fetch(fresh(u)); if (r.ok) await c.put(u, r); }, book = await read('places.json'), look = await read('look.json');
  await Promise.allSettled([book.art && get('art.bin?v=' + book.art), look.font && get(look.font)]);
  for (const k of book.cities) try { const at = 'map/' + k.id + '/'; await get(at + 'map.json'); const d = await read(at + 'map.json'); await Promise.allSettled(Object.keys(d.tiles).flatMap(l => Object.entries(d.tiles[l]).filter(([t]) => t[0] === '0' || (t[0] === '1' && k === book.cities[0])).map(([, [a, n, p]]) => square(new URL(at + l + (p || '') + '.bin?v=' + d.v + '&at=' + a + '-' + n, self.registration.scope).href)))); } catch (e) {}
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('namak-') && k !== SHELL && k !== MAP) await caches.delete(k);
  const c = await caches.open(SHELL), m = await caches.open(MAP), now = new Set(); for (const r of await c.keys()) if (r.url.endsWith('/map.json')) { const d = await (await c.match(r)).json(); now.add(d.v); if (d.near) now.add(d.near.v); } for (const r of await m.keys()) if (!now.has(new URL(r.url).searchParams.get('v')) || !asked(r.url)) await m.delete(r);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin || !r.url.startsWith(self.registration.scope)) return;
  if (r.mode === 'navigate') return e.respondWith(caches.match('./', { cacheName: SHELL }).then(x => x || fetch(r)));
  if (u.pathname.endsWith('.bin') && asked(r.url)) return e.respondWith(/\/map\//.test(u.pathname) ? square(r.url) : (async () => { const [f, a, n] = asked(r.url), x = await (await caches.open(SHELL)).match(f); return wrap(x ? (await x.arrayBuffer()).slice(a, a + n) : await piece(f, a, n)); })());
  // What changes between visits is asked for first, and the kept copy answers when nobody else does
  const live = /\/(places|look)\.json$/.exec(u.pathname); if (live) return e.respondWith((async () => { const k = live[1] + '.json', c = await caches.open(SHELL), old = await c.match(k), net = fetch(r, { cache: 'no-cache' }).then(n => { if (!n.ok) throw 0; c.put(k, n.clone()).catch(() => {}); return n; }); if (!old) return net; return Promise.race([net.catch(() => old), new Promise(y => setTimeout(() => y(old.clone()), 2500))]); })());
  e.respondWith((async () => { const c = await caches.open(SHELL), x = await c.match(r, { ignoreSearch: true }); if (x) return x; const n = await fetch(r); if (n.ok) c.put(r, n.clone()).catch(() => {}); return n; })());
});
