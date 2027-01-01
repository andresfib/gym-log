// Serves the whole app from a cache so that it opens without a signal.
// scripts/build.mjs fills in these two lines. Served straight from app/, this does nothing.
const VERSION = 'dev';
const FILES = [];
const CACHE = `gym-log-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('gym-log-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// A new version waits until the person taps Update, so the page never mixes two versions.
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request.mode === 'navigate' ? 'index.html' : request, {
        ignoreSearch: true,
      });
      return hit || fetch(request);
    })(),
  );
});
