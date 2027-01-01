import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const swJs = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const ME = 'a@b.c';
const Q = 'rasin_offline_queue_v1';
const PQ = 'rasin_photo_queue_v1';
const FQ = 'rasin_offline_failed_v1';
const MAP = 'rasin_offline_idmap_v1';
const ST = 'rasin_offline_state_v1';

const resp = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
});

function makeFakeIDB(store) {
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => ({}),
    transaction: () => {
      const tx = {
        oncomplete: null, onerror: null, onabort: null,
        objectStore: () => ({
          get: (k) => {
            const r = { result: undefined, onsuccess: null, onerror: null };
            queueMicrotask(() => { r.result = store.has(k) ? store.get(k) : undefined; if (r.onsuccess) r.onsuccess(); });
            return r;
          },
          put: (v, k) => {
            store.set(k, v);
            queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
            return {};
          },
          delete: (k) => {
            store.delete(k);
            queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
            return {};
          },
        }),
      };
      return tx;
    },
  };
  return {
    open: () => {
      const req = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => { if (req.onsuccess) req.onsuccess(); });
      return req;
    },
  };
}

function makeSwCtx({ clients = [], fetchImpl }) {
  const store = new Map();
  const handlers = {};
  const puts = [];
  const calls = [];
  const ctx = {
    console, setTimeout, clearTimeout, AbortController, URL, Headers, Response, Request,
    indexedDB: makeFakeIDB(store),
    caches: {
      open: async () => ({ match: async () => null, put: async (req) => { puts.push(req); }, delete: async () => {} }),
      keys: async () => [],
      delete: async () => {},
    },
    fetch: async (url, opts) => { calls.push({ url, opts }); return fetchImpl(url, opts); },
  };
  ctx.self = {
    location: { origin: 'https://app.example' },
    clients: { matchAll: async () => clients },
    registration: { showNotification: async () => {} },
    skipWaiting: () => {},
    addEventListener: (name, fn) => { (handlers[name] ??= []).push(fn); },
  };
  vm.createContext(ctx);
  vm.runInContext(swJs, ctx);
  const fire = (tag = 'rasin-offline-sync') => {
    let p = null;
    const ev = { tag, waitUntil: (x) => { p = x; } };
    for (const fn of handlers.sync || []) fn(ev);
    for (const fn of handlers.periodicsync || []) fn(ev);
    return p;
  };
  return { ctx, store, calls, fire, handlers, puts };
}

function seedState(store) {
  store.set(ST, JSON.stringify({ savedAt: Date.now(), state: { me: { email: ME } } }));
}

const colItem = (extra = {}) => ({
  key: 'k1', type: 'column.create', owner: ME, queuedAt: 1, localId: 'local-1',
  payload: { code: 'C1', project_id: 'p1' }, ...extra,
});

test('sync event with no open window replays the queued action and records the id map', async () => {
  const { store, calls, fire } = makeSwCtx({
    clients: [],
    fetchImpl: async () => resp(200, { ok: true, result: { id: 'real-1' } }),
  });
  seedState(store);
  store.set(Q, JSON.stringify([colItem()]));
  store.set(MAP, JSON.stringify({}));
  const out = await fire();
  assert.equal(out.sent, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/action');
  assert.equal(calls[0].opts.headers['idempotency-key'], 'k1', 'same idempotency key as the page path');
  assert.equal(JSON.parse(store.get(Q)).length, 0, 'queue drained in IndexedDB');
  assert.deepEqual(JSON.parse(store.get(MAP)), { 'local-1': 'real-1' });
});

test('sync event with an open window delegates to the page and sends nothing itself', async () => {
  const messages = [];
  const client = { url: 'https://app.example/', postMessage: (m) => messages.push(m) };
  const { store, calls, fire } = makeSwCtx({
    clients: [client],
    fetchImpl: async () => resp(200, { ok: true, result: { id: 'real-1' } }),
  });
  seedState(store);
  store.set(Q, JSON.stringify([colItem()]));
  const out = await fire();
  assert.equal(out.delegated, true);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, 'RASIN_QUEUE_SYNC');
  assert.equal(calls.length, 0, 'worker must not double-send while a page is alive');
  assert.equal(JSON.parse(store.get(Q)).length, 1, 'queue untouched for the page to own');
});

test('network failure during worker replay keeps the item queued and rejects so the browser retries', async () => {
  const { store, fire } = makeSwCtx({
    clients: [],
    fetchImpl: async () => { throw new Error('network down'); },
  });
  seedState(store);
  store.set(Q, JSON.stringify([colItem()]));
  await assert.rejects(fire());
  assert.equal(JSON.parse(store.get(Q)).length, 1, 'item stays queued after network break');
});

test('worker drains the photo queue once the column id is resolved', async () => {
  const { store, calls, fire } = makeSwCtx({
    clients: [],
    fetchImpl: async () => resp(200, { ok: true, photo: { id: 'photo-1' } }),
  });
  seedState(store);
  store.set(Q, JSON.stringify([]));
  store.set(MAP, JSON.stringify({ 'local-1': 'real-9' }));
  store.set(PQ, JSON.stringify([{ key: 'ph1', columnId: 'local-1', mimeType: 'image/jpeg', dataBase64: 'AA==', owner: ME, queuedAt: 1 }]));
  const out = await fire();
  assert.equal(out.sent, 1);
  assert.equal(calls[0].url, '/api/columns/real-9/photos');
  assert.equal(JSON.parse(store.get(PQ)).length, 0, 'photo removed after server confirmation');
});

test('an item at the server-error attempt limit is parked in failed instead of blocking forever', async () => {
  const { store, fire } = makeSwCtx({
    clients: [],
    fetchImpl: async () => resp(500, { error: 'server boom' }),
  });
  seedState(store);
  store.set(Q, JSON.stringify([colItem({ _attempts: 4 })]));
  store.set(FQ, JSON.stringify([]));
  const out = await fire();
  assert.equal(out.sent, 0);
  assert.equal(JSON.parse(store.get(Q)).length, 0);
  const failed = JSON.parse(store.get(FQ));
  assert.equal(failed.length, 1);
  assert.equal(failed[0].key, 'k1');
  assert.equal(failed[0].status, 500);
});

test('page registers one-shot and periodic background sync when supported', async () => {
  const s = appJs.indexOf('async function requestBackgroundSync(){');
  assert.notEqual(s, -1);
  const e = appJs.indexOf('\nfunction queueColumn(', s);
  assert.notEqual(e, -1);
  const block = appJs.slice(s, e);
  const tags = [];
  const periodic = [];
  const ctx = {
    navigator: {
      serviceWorker: {
        getRegistration: async () => ({
          sync: { register: async (t) => { tags.push(t); } },
          periodicSync: { register: async (t, o) => { periodic.push([t, o.minInterval]); } },
        }),
      },
      permissions: { query: async () => ({ state: 'granted' }) },
    },
  };
  vm.runInNewContext(block + '\nthis.requestBackgroundSync = requestBackgroundSync;', ctx);
  await ctx.requestBackgroundSync();
  assert.deepEqual(tags, ['rasin-offline-sync']);
  assert.equal(periodic.length, 1);
  assert.equal(periodic[0][0], 'rasin-offline-periodic');
  assert.ok(periodic[0][1] >= 12 * 60 * 60 * 1000);
});

test('page background-sync registration is a harmless no-op without SyncManager (WebView-like)', async () => {
  const s = appJs.indexOf('async function requestBackgroundSync(){');
  const e = appJs.indexOf('\nfunction queueColumn(', s);
  const block = appJs.slice(s, e);
  const ctx = { navigator: { serviceWorker: { getRegistration: async () => ({}) } } };
  vm.runInNewContext(block + '\nthis.requestBackgroundSync = requestBackgroundSync;', ctx);
  await ctx.requestBackgroundSync(); // must resolve, not throw
});

test('worker replay sends the stable queue key with offline support tickets', async () => {
  const { store, calls, fire } = makeSwCtx({
    clients: [],
    fetchImpl: async () => resp(201, { ok: true, ticket: { id: 7 } }),
  });
  seedState(store);
  store.set(Q, JSON.stringify([{ key: 'tk1', type: 'ticket.create', owner: ME, queuedAt: 1, payload: { subject: 's', message: 'm', category: 'bug' } }]));
  const out = await fire();
  assert.equal(out.sent, 1);
  assert.equal(calls[0].url, '/api/support/tickets');
  assert.equal(JSON.parse(calls[0].opts.body).idempotencyKey, 'tk1', 'ticket replay must carry the stable queue key so a lost response cannot duplicate');
  assert.equal(JSON.parse(store.get(Q)).length, 0);
});

test('worker parks a permanently rejected photo in the failed list instead of retrying forever', async () => {
  const { store, fire } = makeSwCtx({
    clients: [],
    fetchImpl: async () => resp(400, { ok: false, error: 'فرمت عکس پشتیبانی نمی‌شود' }),
  });
  seedState(store);
  store.set(Q, JSON.stringify([]));
  store.set(MAP, JSON.stringify({}));
  store.set(PQ, JSON.stringify([{ key: 'ph1', idempotencyKey: 'ph1', columnId: 'real-1', mimeType: 'image/jpeg', dataBase64: 'AA==', owner: ME, queuedAt: 1 }]));
  const out = await fire();
  assert.equal(out.sent, 0);
  assert.equal(JSON.parse(store.get(PQ)).length, 0, 'doomed photo leaves the retry queue');
  const failed = JSON.parse(store.get(FQ));
  assert.equal(failed.length, 1);
  assert.equal(failed[0].kind, 'photo');
  assert.equal(failed[0].status, 400);
});

test('notificationclick only opens same-origin app paths', () => {
  assert.match(swJs, /!rawTarget\.startsWith\('\/\/'\)/);
});

test('SW fetch bypasses /__personal/ (never cached, never respondWith) but still serves the app shell offline', async () => {
  const { handlers, puts } = makeSwCtx({
    clients: [],
    fetchImpl: async () => ({ ...resp(200, { ok: true }), type: 'basic', clone() { return this; } }),
  });
  const fireFetch = (url) => {
    let responded = null;
    const ev = {
      request: { method: 'GET', url, mode: 'cors' },
      respondWith: (p) => { responded = p; },
    };
    for (const fn of handlers.fetch || []) fn(ev);
    return responded;
  };
  // Owner-only assets stay session-gated: no SW handling at all, so nothing
  // personal can be replayed from cache after logout or for another user.
  assert.equal(fireFetch('https://app.example/__personal/personal.js?v=94'), null, '__personal bypasses the SW entirely');
  assert.equal(fireFetch('https://app.example/__personal/owner-redesign.js?v=94'), null, 'owner redesign bypasses the SW entirely');
  // The stable shell asset still gets cache-first handling with revalidation.
  const shell = fireFetch('https://app.example/app.js?v=94');
  assert.ok(shell, 'stable shell asset is handled by the SW');
  const res = await shell;
  assert.equal(res.status, 200);
  assert.ok(puts.length >= 1, 'shell asset re-cached after revalidation (personal assets never are)');
});
