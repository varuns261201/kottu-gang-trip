// Kottu Gang trip app – offline support.
// With signal you always get the newest copy; without it (or on a very slow connection) you get the last copy saved on this phone.
// Saved: the app itself, your itinerary/lists/money data, and every ticket you can see. Edits still need signal.
const SHELL = 'trip-shell-v1';   // the app (HTML, JS, CSS, icons, map library, fonts)
const DATA = 'trip-data-v1';     // this person's data and tickets – wiped on sign-out
const TILES = 'trip-tiles-v1';   // map tiles you have already looked at
const FILES = ['/', '/index.html', '/app.js', '/validate.js', '/geo.js', '/styles.css', '/manifest.webmanifest', '/icon.svg', '/icon-180.png', '/icon-512.png',
  '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.allSettled(FILES.map(f => c.add(f)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => { for (const k of await caches.keys()) if (![SHELL, DATA, TILES].includes(k)) await caches.delete(k); await self.clients.claim(); })());
});

const offlineJSON = () => new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
const offlinePage = () => new Response('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font:16px system-ui;padding:40px 24px;text-align:center"><h2>You\'re offline</h2><p>Open the app once with signal and it will keep a copy for next time.</p>',
  { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

function withTimeout(p, ms) {
  return new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('timeout')), ms); p.then(v => { clearTimeout(t); resolve(v); }, er => { clearTimeout(t); reject(er); }); });
}

// try the network first (so you see fresh data); if it fails or is too slow, use what's saved
async function networkFirst(req, cacheName, ms, ignoreSearch = false) {
  const cache = await caches.open(cacheName);
  const net = fetch(req);
  try {
    const res = await withTimeout(net, ms);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    net.then(r => { if (r.ok) cache.put(req, r.clone()); }, () => {});           // keep updating the saved copy in the background
    return (await cache.match(req, { ignoreSearch })) || (req.mode === 'navigate' ? offlinePage() : offlineJSON());
  }
}
// tickets: once saved, open instantly (and offline)
async function cacheFirst(req) {
  const cache = await caches.open(DATA);
  const hit = await cache.match(req); if (hit) return hit;
  const res = await fetch(req); if (res.ok) cache.put(req, res.clone());
  return res;
}
async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL), hit = await cache.match(req);
  const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') cache.put(req, r.clone()); return r; }).catch(() => hit);
  return hit || net;
}

// map tiles: show what you've already looked at, even with no signal
async function tile(req) {
  const cache = await caches.open(TILES), hit = await cache.match(req); if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { cache.put(req, res.clone()); cache.keys().then(ks => { if (ks.length > 800) ks.slice(0, 120).forEach(k => cache.delete(k)); }); }
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url), p = url.pathname;
  if (url.origin === location.origin) {
    if (p.startsWith('/api/')) {
      if (/^\/api\/(state|me|config)$/.test(p) || (p === '/api/rates' && !url.search)) return e.respondWith(networkFirst(req, DATA, 4500));
      if (/^\/api\/files\/[\w-]+\/raw$/.test(p)) return e.respondWith(cacheFirst(req));
      return; // live-only: version polling, calendar files, admin activity …
    }
    return e.respondWith(networkFirst(req, SHELL, 3500, true));
  }
  if (url.hostname === 'tile.openstreetmap.org') return e.respondWith(tile(req));
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') e.respondWith(staleWhileRevalidate(req));
});
