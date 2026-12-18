const VERSION = 'mbm900-v5';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './store.js', './panel.js', './recipes.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/maskable.svg',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map(u => cache.add(u)));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    if (req.mode === 'navigate') {
      try { const fresh = await fetch(req); cache.put('./index.html', fresh.clone()); return fresh; }
      catch { return (await cache.match('./index.html')) || Response.error(); }
    }
    const hit = await cache.match(req);
    if (hit) return hit;
    try { const fresh = await fetch(req); if (fresh.ok) cache.put(req, fresh.clone()); return fresh; }
    catch { return hit || Response.error(); }
  })());
});