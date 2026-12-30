// App-shell service worker (v23): the cached shell is served FIRST for every
// navigation (instant open, online or offline) and refreshed in the background
// (stale-while-revalidate). v19 waited up to 6s for the network on every open,
// which on a slow/flaky mobile connection left the app on a blank/loading screen.
// Cached navigations are always re-created as plain 200 responses, because
// /index.html is a 307 redirect on the server and a cached redirected response
// must never be handed to a navigation request.
// API/financial data is never cached here (offline data is kept explicitly by
// app.js in IndexedDB and cleared on logout).
// Bump VERSION with every shell change and keep the ?v= query in index.html in sync.
const VERSION = '82';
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
const PREVIEW_FLAG = '/__sw-preview-active';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(SHELL.map(u =>
        fetch(new Request(u, { cache: 'reload' }))
          .then(async r => {
            if (!r || !r.ok) return null;
            // Never seed the stable shell cache with a preview-channel document.
            if (u === '/') {
              if (isPreviewResponse(r)) return null;
              return cache.put('/', await plainHtml(r));
            }
            return cache.put(u, r);
          })
          .catch(() => null)
      )))
      // Do NOT skipWaiting automatically: the page shows an update banner
      // («نسخه‌ی جدید برنامه آماده است») and only activates the new worker
      // when the user taps «بروزرسانی», so a half-filled form is never
      // reloaded away without warning.
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

const PRESERVED_SECURITY_HEADERS = [
  'content-security-policy',
  'content-security-policy-report-only',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
  'strict-transport-security',
  'vary'
];

// Copy into a fresh, non-redirected 200 response while preserving CSP & security headers.
async function plainHtml(res) {
  const body = await res.clone().arrayBuffer();
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache'
  });
  if (res && res.headers) {
    for (const h of PRESERVED_SECURITY_HEADERS) {
      const v = res.headers.get(h);
      if (v) headers.set(h, v);
    }
  }
  return new Response(body, { status: 200, statusText: 'OK', headers });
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

function isPreviewResponse(res) {
  if (!res || !res.headers) return false;
  if ((res.headers.get('x-rasin-channel') || '') === 'preview') return true;
  const cc = res.headers.get('cache-control') || '';
  return /no-store/i.test(cc) && /private/i.test(cc);
}

async function cachedShellIsPreview() {
  const cache = await caches.open(CACHE);
  const cached = (await cache.match('/')) || (await cache.match('/index.html'));
  if (!cached) return false;
  try {
    const text = await cached.clone().text();
    return text.includes('name="rasin-channel"') && text.includes('content="preview"');
  } catch (e) {
    return false;
  }
}

async function refreshShell(request) {
  const res = await fetch(request);
  if (res && res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
    // Preview HTML is personal (X-Rasin-Channel: preview, private, no-store).
    // Storing it would make the next cache-first navigation flash the beta shell
    // after the admin turns preview off, or trap the session on the other channel.
    const cache = await caches.open(CACHE);
    if (!isPreviewResponse(res)) {
      await cache.delete(PREVIEW_FLAG).catch(() => {});
      await cache.put('/', await plainHtml(res)).catch(() => {});
    } else {
      // Mark this browser session as preview-active so online navigations go
      // network-first, while keeping any valid stable '/' shell intact as an
      // offline fallback (only delete cached root if it was preview HTML).
      await cache.put(PREVIEW_FLAG, new Response('1', { headers: { 'content-type': 'text/plain' } })).catch(() => {});
      if (await cachedShellIsPreview()) {
        await cache.delete('/').catch(() => {});
        await cache.delete('/index.html').catch(() => {});
      }
    }
  }
  return res;
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE);
  const previewCached = await cachedShellIsPreview();
  const previewFlag = !!(await cache.match(PREVIEW_FLAG));
  const haveShell = !previewCached && !!((await cache.match('/')) || (await cache.match('/index.html')));
  const network = refreshShell(request);
  // Forced reloads (applying an update, switching preview/stable channel) carry
  // ?t=: prefer the network so a cached shell of the other channel is never
  // served back. Only when the network fails do we fall back to the cache.
  // A cached preview document is treated the same way while online.
  const bust = new URL(request.url).searchParams.has('t') || previewCached || previewFlag;
  if (bust) {
    try {
      const res = await Promise.race([network, timeout(NAV_TIMEOUT_MS)]);
      if (res) return res;
    } catch (e) {}
    network.catch(() => {});
    return cachedShell();
  }
  if (haveShell) {
    // Serve the cached shell immediately; update it in the background.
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
  // Never cache any API endpoint (especially sensitive /api/backups and /api/events).
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/api/investments') || url.pathname.startsWith('/api/backups') || url.pathname.startsWith('/api/events')) return;
  if (url.pathname.endsWith('.apk')) return;
  // Preview assets are session-gated. Never satisfy them from the stable cache,
  // or a 200 cached while preview was on could bypass the later 403.
  if (url.pathname.startsWith('/__preview/') || url.pathname.startsWith('/__personal/')) return;

  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (STATIC_RE.test(url.pathname)) {
    event.respondWith(handleStatic(request, url));
  }
});


// --- Web Push: show notifications even when the app is closed, and open the
// related page on click. Payload: {title, body, url, tag} from the Worker.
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

// The browser may rotate a subscription; re-subscribe with the same key and
// hand the new endpoint to the server (session cookie rides along).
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
    } catch (e) { /* next app open re-syncs the subscription */ }
  })());
});

// The page asks the waiting worker to take over only after the user taps
// «بروزرسانی» in the in-app update banner.
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'PREVIEW_MODE') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      if (event.data.enabled) {
        await cache.put(PREVIEW_FLAG, new Response('1', { headers: { 'content-type': 'text/plain' } })).catch(() => {});
        if (await cachedShellIsPreview()) {
          await cache.delete('/').catch(() => {});
          await cache.delete('/index.html').catch(() => {});
        }
      } else {
        await cache.delete(PREVIEW_FLAG).catch(() => {});
      }
    })());
  }
  if (event.data && event.data.type === 'CLEAR_USER_CACHES') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      await cache.delete(PREVIEW_FLAG).catch(() => {});
      if (await cachedShellIsPreview()) {
        await cache.delete('/').catch(() => {});
        await cache.delete('/index.html').catch(() => {});
      }
      const keys = await caches.keys().catch(() => []);
      await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k).catch(() => {})));
    })());
  }
});
