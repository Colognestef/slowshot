// Netz zuerst, damit Änderungen sofort ankommen; ohne Netz aus dem Cache.
const CACHE = 'neun-uhr-13';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'film.js', 'sound.js', 'lens.js', 'camera.js', 'party.js', 'config.js', 'qr.js', 'manifest.json', 'fonts/barlow-300.woff2', 'fonts/barlow-400.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/dseg7.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('neun-uhr-') && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); } return r; })
    .catch(async () => await caches.match(e.request, { ignoreSearch: true }) ?? Response.error()));
});
