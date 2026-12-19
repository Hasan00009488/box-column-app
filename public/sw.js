// App-shell service worker: cache-first with background refresh.
// API/financial data is never cached. Bump VERSION with every shell change
// and keep the ?v= query in index.html in sync.
const VERSION = '7';
const CACHE = 'box-shell-v' + VERSION;
const SHELL = [
  '/',
  '/index.html',
  '/styles.css?v=' + VERSION,
  '/app.js?v=' + VERSION,
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-maskable.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function refreshInBackground(event, request) {
  // Stale-while-revalidate: update the cached copy for next time without
  // making this load wait on a slow/flaky network.
  event.waitUntil(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          return caches.open(CACHE).then(cache => cache.put(request, response.clone()));
        }
      })
      .catch(() => {})
  );
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // financial data: network only, never cached

  if (request.mode === 'navigate') {
    // Serve the cached shell instantly; refresh it in the background.
    event.respondWith(
      caches.match('/index.html').then(cached => {
        if (cached) {
          refreshInBackground(event, '/index.html');
          return cached;
        }
        return fetch(request).catch(() => caches.match('/index.html'));
      })
    );
    return;
  }

  // Static shell assets: cache-first, background refresh.
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) {
        refreshInBackground(event, request);
        return cached;
      }
      return fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
