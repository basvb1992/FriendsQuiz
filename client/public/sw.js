// Only shows offline.html when a page cannot be fetched at all. Nothing else is cached or served from the cache, so a deploy is never
// hidden behind an old app. To remove the service worker later, ship a sw.js that unregisters itself; deleting this file is not enough.
const cacheName = 'roundmates-offline-v1';
const offline = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.add(new Request(offline, { cache: 'reload' })))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith('roundmates-') && name !== cacheName).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  if (/^\/(\.auth|api|cast-receiver)(\/|$)/.test(new URL(request.url).pathname)) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(offline)) ?? Response.error()));
});
