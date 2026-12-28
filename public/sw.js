// Lets MeeDoc open without internet. Pages come from the network when there is one; built files never change, so they are kept.
const C = 'meedoc-1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(['/', '/logo.svg', '/manifest.webmanifest'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('meedoc-') && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
const keep = async (key, r) => { if (r.ok) { const c = await caches.open(C); await c.put(key, r.clone()); } return r; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).then((r) => (u.pathname === '/' ? keep('/', r) : r)).catch(() => caches.match('/', { ignoreVary: true }))); return; }
  if (u.pathname.startsWith('/assets/') || /\.(svg|png|webmanifest)$/.test(u.pathname)) e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit || fetch(e.request).then((r) => keep(e.request, r))));
});
// the page sends the files it loaded before this worker took over
self.addEventListener('message', (e) => { if (Array.isArray(e.data)) e.waitUntil(caches.open(C).then(async (c) => { const want = new Set(e.data.filter((x) => typeof x === 'string' && x.startsWith('/assets/'))); for (const x of want) if (!(await c.match(x))) await c.add(x).catch(() => undefined); for (const r of await c.keys()) { const p = new URL(r.url).pathname; if (p.startsWith('/assets/index-') && !want.has(p)) await c.delete(r); } })); });
