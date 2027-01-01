// App-shell service worker (v23): the cached shell is served FIRST for every
// navigation (instant open, online or offline) and refreshed in the background
// column-only access shell refresh
// (stale-while-revalidate). v19 waited up to 6s for the network on every open,
// which on a slow/flaky mobile connection left the app on a blank/loading screen.
// Cached navigations are always re-created as plain 200 responses, because
// /index.html is a 307 redirect on the server and a cached redirected response
// must never be handed to a navigation request.
// API/financial data is never cached here (offline data is kept explicitly by
// app.js in IndexedDB and cleared on logout).
// Bump VERSION with every shell change and keep the ?v= query in index.html in sync.
const VERSION = '94';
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
  const rawTarget = (event.notification.data && event.notification.data.url) || '/';
  const target = (typeof rawTarget === 'string' && rawTarget.startsWith('/') && !rawTarget.startsWith('//')) ? rawTarget : '/';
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
// --- Background Sync: drain the offline queue even when the window is closed --
// The page registers the one-shot tag 'rasin-offline-sync' whenever an item is
// queued (and 'rasin-offline-periodic' as a safety net). In an installed PWA
// the browser wakes this worker with a 'sync' event when connectivity returns,
// even with no window open, and replayOfflineQueues() below drains the same
// IndexedDB queues the page uses (rasin-offline/kv), with the same
// idempotency keys, so a record made offline lands on the server after the
// app was closed. If a window client exists, the wake is delegated to the
// page instead (postMessage): the page then owns replay, which avoids
// double-sending the non-idempotent path (support tickets). Column photos
// are idempotent now: the queued stable key is sent as Idempotency-Key.
// from two contexts at once.
// Limits: Background Sync needs a Chromium PWA/browser process. In the
// Android WebView shell this worker runs inside the app process, so a
// force-stopped or swiped-away app cannot be woken by connectivity returning;
// its queue stays durable in IndexedDB and syncs via the page resume triggers
// on the next launch. A native JobScheduler/WorkManager job would be needed
// for a hard guarantee there (the existing NotificationPoller already shows
// the native side can wake on a schedule, but it cannot read WebView IDB).
const BSYNC_TAG = 'rasin-offline-sync';
const BSYNC_PERIODIC_TAG = 'rasin-offline-periodic';
const BSYNC_Q = 'rasin_offline_queue_v1';
const BSYNC_PQ = 'rasin_photo_queue_v1';
const BSYNC_FQ = 'rasin_offline_failed_v1';
const BSYNC_MAP = 'rasin_offline_idmap_v1';
const BSYNC_STATE = 'rasin_offline_state_v1';
const BSYNC_SERVER_FAIL_LIMIT = 5;
const BSYNC_STATE_TTL_MS = 48 * 60 * 60 * 1000;
let _bsyncDb = null;
function bsyncOpenDb() {
  if (_bsyncDb) return Promise.resolve(_bsyncDb);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('rasin-offline', 1);
    req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv'); };
    req.onsuccess = () => { _bsyncDb = req.result; resolve(req.result); };
    req.onerror = () => reject(req.error || new Error('idb open'));
  });
}
async function bsyncGet(key) {
  const db = await bsyncOpenDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction('kv', 'readonly').objectStore('kv').get(key);
    r.onsuccess = () => resolve(r.result === undefined ? null : r.result);
    r.onerror = () => reject(r.error);
  });
}
async function bsyncPut(key, val) {
  const db = await bsyncOpenDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(val, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('idb put'));
    tx.onabort = () => reject(tx.error || new Error('idb abort'));
  });
}
const bsyncParse = (raw, fb) => { try { const v = raw == null ? fb : JSON.parse(raw); return v ?? fb; } catch { return fb; } };
const bsyncIsLocal = id => typeof id === 'string' && id.startsWith('local-');
function bsyncResolveLocal(id, map) { let n = 0; while (bsyncIsLocal(id) && map[id] && n++ < 10) id = map[id]; return id; }
function bsyncResolvePayload(p, map) {
  const out = { ...(p || {}) };
  for (const k of ['id', 'project_id', 'phase_id', 'priority_id', 'invoice_id']) if (bsyncIsLocal(out[k])) out[k] = bsyncResolveLocal(out[k], map);
  return out;
}
const bsyncRetryable = st => st === 0 || st === 401 || st === 408 || st === 429 || st >= 500;
async function bsyncFetch(url, opts, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); }
  finally { clearTimeout(timer); }
}
async function replayOfflineQueues() {
  // A live page owns replay (and its load/offlineMode state machine); hand the
  // wake-up to it instead of racing it. Only a closed window reaches the rest.
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = (clients || []).filter(c => { try { return new URL(c.url).origin === self.location.origin; } catch { return false; } });
    if (open.length) { open.forEach(c => { try { c.postMessage({ type: 'RASIN_QUEUE_SYNC' }); } catch {} }); return { delegated: true }; }
  } catch {}
  // Only replay for the account whose cached state (and session cookie) this
  // device currently holds; anything else stays queued for the page after
  // the next login, exactly like the page-side owner filter.
  const cached = bsyncParse(await bsyncGet(BSYNC_STATE), null);
  const me = cached && cached.state && cached.state.me && cached.state.me.email;
  if (!me) return { skipped: 'no-session' };
  if (!cached.savedAt || (Date.now() - Number(cached.savedAt)) > BSYNC_STATE_TTL_MS) return { skipped: 'stale-state' };
  let queue = bsyncParse(await bsyncGet(BSYNC_Q), []);
  let failed = bsyncParse(await bsyncGet(BSYNC_FQ), []);
  let idMap = bsyncParse(await bsyncGet(BSYNC_MAP), {});
  if (!Array.isArray(queue)) queue = [];
  if (!Array.isArray(failed)) failed = [];
  if (!idMap || typeof idMap !== 'object' || Array.isArray(idMap)) idMap = {};
  const persist = async () => {
    await bsyncPut(BSYNC_Q, JSON.stringify(queue));
    await bsyncPut(BSYNC_FQ, JSON.stringify(failed));
    await bsyncPut(BSYNC_MAP, JSON.stringify(idMap));
  };
  const park = (item, error, status) => {
    const { _attempts, ...rest } = item;
    failed.unshift({ ...rest, actionLabel: item.type || 'عملیات آفلاین', summary: '', error, status, failedAt: Date.now() });
  };
  let sent = 0;
  for (const item of queue.filter(i => i.owner === me)) {
    const isTicket = item.type === 'ticket.create';
    const payload = bsyncResolvePayload(item.payload || {}, idMap);
    if (Object.values(payload).some(bsyncIsLocal)) {
      queue = queue.filter(i => i.key !== item.key);
      park(item, 'به موردی وابسته است که سرور نپذیرفت', 409);
      await persist();
      continue;
    }
    let r;
    try {
      r = isTicket
        ? await bsyncFetch('/api/support/tickets', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'x-box-app': '1' }, body: JSON.stringify({ ...payload, idempotencyKey: item.key }), cache: 'no-store' }, 30000)
        : await bsyncFetch('/api/action', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'idempotency-key': item.key, 'x-box-app': '1' }, body: JSON.stringify({ type: item.type, payload }), cache: 'no-store' }, 30000);
    } catch (e) {
      await persist();
      throw e; // browser retries the sync event with its own backoff
    }
    if (r.status === 409) {
      let d409 = null; try { d409 = await r.clone().json(); } catch {}
      if (d409 && (d409.code === 'IDEMPOTENCY_PENDING' || /در حال انجام/.test(d409.error || ''))) throw new Error('bsync pending 409');
    }
    if (bsyncRetryable(r.status)) {
      if (r.status === 401) { await persist(); return { sent, auth: true }; }
      if (r.status >= 500) {
        const att = (Number(item._attempts) || 0) + 1;
        if (att >= BSYNC_SERVER_FAIL_LIMIT) {
          let d = {}; try { d = await r.json(); } catch {}
          queue = queue.filter(i => i.key !== item.key);
          park(item, (d && d.error) || ('خطای سرور (' + r.status + ')'), r.status);
          await persist();
          continue;
        }
        item._attempts = att;
      }
      await persist();
      throw new Error('bsync retryable ' + r.status);
    }
    let d;
    try { d = await r.json(); }
    catch (e) { await persist(); throw e; }
    queue = queue.filter(i => i.key !== item.key);
    if (r.ok) {
      sent++;
      const realId = d && d.result && d.result.id;
      if (item.localId && realId) idMap[item.localId] = realId;
    } else {
      park(item, (d && d.error) || ('خطای درخواست (' + r.status + ')'), r.status);
    }
    await persist();
  }
  // Photos once their column exists on the server (mirror of flushPhotoQueue;
  // same-origin fetch carries the session cookie, owner already matched).
  let photos = bsyncParse(await bsyncGet(BSYNC_PQ), []);
  if (!Array.isArray(photos)) photos = [];
  for (const item of photos.filter(i => i.owner === me)) {
    const columnId = idMap[item.columnId] || item.columnId;
    if (bsyncIsLocal(columnId)) continue;
    // Stable per-photo key: created once and persisted back into the queue
    // before the first send, so page retries and later worker wakes replay
    // the exact same key and the server returns the existing photo instead
    // of storing a duplicate.
    let photoKey = item.idempotencyKey || item.key;
    if (!photoKey || !item.key || !item.idempotencyKey) {
      photoKey = photoKey || crypto.randomUUID();
      item.idempotencyKey = photoKey;
      item.key = photoKey;
      await bsyncPut(BSYNC_PQ, JSON.stringify(photos));
    }
    let r;
    try {
      r = await bsyncFetch('/api/columns/' + encodeURIComponent(columnId) + '/photos', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'idempotency-key': photoKey, 'x-box-app': '1' }, body: JSON.stringify({ mimeType: item.mimeType, dataBase64: item.dataBase64, idempotencyKey: photoKey }), cache: 'no-store' }, 45000);
    } catch (e) { throw e; }
    if (r.status === 401) return { sent, auth: true };
    if (bsyncRetryable(r.status)) throw new Error('bsync photo retryable ' + r.status);
    let d; try { d = await r.json(); } catch { d = {}; }
    if (r.ok && d && d.photo && d.photo.id) {
      photos = photos.filter(i => i.key !== item.key);
      await bsyncPut(BSYNC_PQ, JSON.stringify(photos));
      sent++;
    } else if (r.status >= 400 && r.status < 500) {
      // Permanent rejection (401/408/429 already handled above as retryable):
      // park it in the failed list the page shows, instead of retrying the
      // same doomed photo on every background-sync wake forever.
      const { _attempts, ...rest } = item;
      photos = photos.filter(i => i.key !== item.key);
      failed.unshift({ ...rest, kind: 'photo', actionLabel: 'آپلود عکس', summary: '', error: (d && d.error) || ('خطای درخواست (' + r.status + ')'), status: r.status, failedAt: Date.now() });
      await bsyncPut(BSYNC_PQ, JSON.stringify(photos));
      await bsyncPut(BSYNC_FQ, JSON.stringify(failed));
    }
    // Any other failure (an ok response without a photo id): item stays
    // queued, exactly like the page path.
  }
  return { sent };
}
self.addEventListener('sync', event => {
  if (event.tag === BSYNC_TAG) event.waitUntil(replayOfflineQueues());
});
self.addEventListener('periodicsync', event => {
  if (event.tag === BSYNC_PERIODIC_TAG) event.waitUntil(replayOfflineQueues());
});
