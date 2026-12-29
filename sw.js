// Offline cache for the app shell only. No health data passes through here; entries live in localStorage.
const CACHE = 'healthlog-v21';
const SHELL = ['./', 'index.html', 'app.css?v=21', 'catalog.js?v=21', 'commonfoods.js?v=21', 'journey.js?v=21', 'game.js?v=21', 'food.js?v=21', 'plan.js?v=21', 'today.js?v=21', 'calendar.js?v=21', 'photo.js?v=21', 'journeyui.js?v=21', 'gameui.js?v=21', 'sync.js?v=21', 'data/cnf.json', 'manifest.json', 'icon-lighthouse-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
// Network first, checking with the server each time, so a new page never runs with old scripts. Falls back to the cache when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request.url, copy))); }
    return r;
  }).catch(() => caches.match(e.request.url).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
