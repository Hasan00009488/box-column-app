// App-shell service worker (v24): forced update version.
// The cached shell is served FIRST for every navigation (instant open, online or offline)
// and refreshed in the background (stale-while-revalidate).
// API/financial data is never cached here.
// VERSION is bumped on every shell change. New installs force activate and claim clients.
const VERSION = '76';
const CACHE = 'box-shell-v' + VERSION;
const SHELL = [
  '/',
  '/theme-init.js?v=' + VERSION,
  '/styles.css?v=' + VERSION,
  '/fonts/Vazirmatn.woff2',
  '/app.js?v=' + VERSION,
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-maskable.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-192-maskable.png',
  '/icon-512-maskable.png',
  '/apple-touch-icon.png'
];
const STATIC_RE = /\.(js|css|svg|png|ico|webmanifest|woff2)$/;
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', event => {
  self.skipWaiting(); // Force activate immediately for mandatory updates
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(SHELL.map(u =>
        fetch(new Request(u, { cache: 'reload' }))
          .then(async r => {
            if (!r || !r.ok) return null;
            if (u === '/') return cache.put('/', await plainHtml(r));
            return cache.put(u, r);
          })
          .catch(() => null)
      )))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => {
        // Force reload all open clients so they pick up the new version immediately
        return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
          clients.forEach(client => {
            client.postMessage({ type: 'FORCE_RELOAD' });
          });
        });
      })
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function plainHtml(res) {
  const body = await res.clone().arrayBuffer();
  return new Response(body, { status: 200, statusText: 'OK', headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
}

async function cachedShell() {
  const cache = await caches.open(CACHE);
  const cached = (await cache.match('/')) || (await cache.match('/index.html')) ||
                 (await caches.match('/', { ignoreSearch: true }));
  if (cached && cached.ok) {
    try { return await plainHtml(cached); } catch (e) {}
  }
  return new Response('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>اپ هنوز برای حالت آفلاین ذخیره نشده</h2><p>یک بار با اینترنت اپ را باز کن.</p><a href="/">دوباره تلاش کن</a></body></html>',
    { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

async function refreshShell(request) {
  const res = await fetch(request);
  if (res && res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
    const cache = await caches.open(CACHE);
    await cache.put('/', await plainHtml(res)).catch(() => {});
  }
  return res;
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE);
  const haveShell = !!((await cache.match('/')) || (await cache.match('/index.html')));
  const network = refreshShell(request);
  if (haveShell) {
    network.catch(() => {});
    return cachedShell();
  }
  try {
    const res = await Promise.race([network, timeout(NAV_TIMEOUT_MS)]);
    if (res) return res;
  } catch (e) {}
  return cachedShell();
}

async function handleStatic(request, url) {
  const cache = await caches.open(CACHE);
  let cached = await cache.match(request);
  if (!cached) cached = await cache.match(request, { ignoreSearch: true });
  const fromNetwork = fetch(request).then(response => {
    if (response && response.ok && response.type === 'basic') {
      const v = url.searchParams.get('v');
      if (!v || v === VERSION) cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  });
  if (cached) {
    fromNetwork.catch(() => {});
    return cached;
  }
  try {
    return await fromNetwork;
  } catch (e) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.endsWith('.apk')) return;

  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (STATIC_RE.test(url.pathname)) {
    event.respondWith(handleStatic(request, url));
  }
});

// Web Push handlers (unchanged)
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'رصین سازه';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    dir: 'rtl',
    lang: 'fa',
    tag: data.tag || 'rasin',
    renotify: false,
    data: { url: data.url || '/' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        client.postMessage({ type: 'push-open', url: target });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    try {
      const options = (event.oldSubscription && event.oldSubscription.options) || { userVisibleOnly: true };
      const sub = event.newSubscription || await self.registration.pushManager.subscribe(options);
      await fetch('/api/push/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-box-app': '1' },
        body: JSON.stringify({ subscription: sub.toJSON() })
      });
    } catch (e) { /* next app open re-syncs */ }
  })());
});

// Still support manual SKIP_WAITING if needed
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
