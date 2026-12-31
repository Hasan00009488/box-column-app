import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const swJs = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

function extract(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.notEqual(s, -1, 'missing ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.notEqual(e, -1, 'missing ' + endMarker);
  return src.slice(s, e);
}

const resp = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
});

function uuidSeq(prefix) {
  let n = 0;
  return () => prefix + '-' + (++n);
}

function makeQueueCtx({ uploadImpl } = {}) {
  const state = { photos: [], loadCalls: 0, syncRequested: 0 };
  const ctx = {
    console,
    S: { me: { email: 'a@b.c' } },
    offlineMode: false,
    navigator: { onLine: true },
    crypto: { randomUUID: uuidSeq('q-uuid') },
    PHOTO_QUEUE_KEY: 'rasin_photo_queue_v1',
    photoQueue: () => state.photos,
    savePhotoQueue: (q) => { state.photos = q; },
    writeKVCommitted: async (key, value) => { state.photos = JSON.parse(value); return true; },
    requestBackgroundSync: async () => { state.syncRequested++; },
    offlineIdMap: () => ({}),
    isLocalId: (id) => typeof id === 'string' && id.startsWith('local-'),
    uploadColumnPhoto: uploadImpl || (async () => ({ id: 'srv-1' })),
    load: async () => { state.loadCalls++; },
    myPhotoQueue: () => state.photos.filter((i) => i.owner === 'a@b.c'),
    scheduleSyncRetry: () => {},
  };
  const block = extract(appJs, 'async function queueColumnPhotos(columnId,photos){', '\nconst myPendingQueue');
  vm.runInNewContext(block + '\nthis.queueColumnPhotos = queueColumnPhotos; this.flushPhotoQueue = flushPhotoQueue;', ctx);
  return { ctx, state };
}

test('queueColumnPhotos mints one key, stores it on the item, and reuses it for the same photo object', async () => {
  const { ctx, state } = makeQueueCtx();
  const ph = { mimeType: 'image/jpeg', dataBase64: 'AA==', name: 'a.jpg' };
  const items = await ctx.queueColumnPhotos('col-1', [ph]);
  assert.equal(items.length, 1);
  assert.ok(items[0].key, 'queued item carries a stable key');
  assert.equal(items[0].idempotencyKey, items[0].key);
  assert.equal(ph.idempotencyKey, items[0].key, 'photo object mutated with the same key');

  // Simulate: direct upload attempt assigned a key, failed ambiguously, then the same object was queued.
  const ph2 = { mimeType: 'image/jpeg', dataBase64: 'BB==', name: 'b.jpg', idempotencyKey: 'direct-key-7' };
  const items2 = await ctx.queueColumnPhotos('col-1', [ph2]);
  assert.equal(items2[0].idempotencyKey, 'direct-key-7');
  assert.equal(items2[0].key, 'direct-key-7');
  assert.equal(state.photos.length, 2);
  assert.equal(state.syncRequested, 2);
});

test('flushPhotoQueue retries a failed photo with the exact same key', async () => {
  const seenKeys = [];
  let attempts = 0;
  const { ctx, state } = makeQueueCtx({
    uploadImpl: async (columnId, item) => {
      attempts++;
      seenKeys.push(item.idempotencyKey || item.key);
      if (attempts === 1) throw new Error('response lost');
      return { id: 'srv-9' };
    },
  });
  const ph = { mimeType: 'image/jpeg', dataBase64: 'AA==', name: 'a.jpg' };
  await ctx.queueColumnPhotos('col-1', [ph]);
  const first = await ctx.flushPhotoQueue();
  assert.equal(first.uploaded, 0);
  assert.equal(state.photos.length, 1, 'item stays queued after a lost response');
  const second = await ctx.flushPhotoQueue();
  assert.equal(second.uploaded, 1);
  assert.equal(state.photos.length, 0, 'queue drained after confirmed upload');
  assert.equal(seenKeys.length, 2);
  assert.ok(seenKeys[0] && seenKeys[0] === seenKeys[1], 'retry must reuse the same idempotency key, got ' + JSON.stringify(seenKeys));
});

test('uploadColumnPhoto sends the same Idempotency-Key header and body key on every attempt', async () => {
  const sent = [];
  const ctx = {
    console,
    crypto: { randomUUID: uuidSeq('up-uuid') },
    fetchTimeout: async (url, opts) => { sent.push({ url, opts }); return resp(201, { ok: true, photo: { id: 'ph-1' } }); },
  };
  const block = extract(appJs, 'async function uploadColumnPhoto(columnId,photo){', '\nasync function deleteColumnPhotoApi');
  vm.runInNewContext(block + '\nthis.uploadColumnPhoto = uploadColumnPhoto;', ctx);

  const ph = { mimeType: 'image/jpeg', dataBase64: 'AA==' };
  await ctx.uploadColumnPhoto('col 1', ph);
  assert.ok(ph.idempotencyKey && ph.key === ph.idempotencyKey, 'key assigned onto the photo object before sending');
  await ctx.uploadColumnPhoto('col 1', ph);
  assert.equal(sent.length, 2);
  for (const s of sent) {
    assert.equal(s.url, '/api/columns/col%201/photos');
    assert.equal(s.opts.headers['idempotency-key'], ph.idempotencyKey);
    assert.equal(JSON.parse(s.opts.body).idempotencyKey, ph.idempotencyKey);
  }

  const legacy = { mimeType: 'image/jpeg', dataBase64: 'AA==', key: 'legacy-1' };
  await ctx.uploadColumnPhoto('col-1', legacy);
  assert.equal(sent[2].opts.headers['idempotency-key'], 'legacy-1', 'legacy queued key is reused as-is');
});

test('applyStateDelta merges changed/deleted rows, replaces full sections, rebuilds column photos', () => {
  const normalizeBlock = extract(appJs, 'function normalizeState(st){', '\nfunction cachedState()');
  const deltaBlock = extract(appJs, 'const STATE_DELTA_SKEW_MS', '\nfunction notifySwClearUserCaches()');
  const ctx = {
    console,
    STATE_ARRAYS: ['users', 'archivedProjects', 'projects', 'project_parts', 'phases', 'priorities', 'columns', 'payments', 'payouts', 'expenses', 'attendance', 'notes', 'invoices', 'invoiceColumns', 'backups', 'events'],
  };
  vm.runInNewContext(normalizeBlock + '\n' + deltaBlock + '\nthis.applyStateDelta = applyStateDelta;', ctx);

  const prev = {
    me: { email: 'a@b.c' }, users: [], projects: [], archivedProjects: [], project_parts: [],
    phases: [{ id: 'ph-old' }], priorities: [], invoiceColumns: [], backups: [], events: [],
    columns: [
      { id: 'c1', code: 'OLD', work_date: '2026-12-02', created_at: 2, photos: [{ id: 'p-old' }] },
      { id: 'c2', code: 'GONE', work_date: '2026-12-01', created_at: 1, photos: [] },
    ],
    payments: [
      { id: 'pay1', pay_date: '2026-12-01', created_at: 1, amount: 1 },
      { id: 'pay-old', pay_date: '2026-12-03', created_at: 3, amount: 3 },
    ],
    payouts: [], expenses: [], attendance: [], notes: [], invoices: [],
    summary: { totalAmount: 0, totalGrams: 0, shares: [0, 0, 0] },
    push: { old: true }, previewChannel: { channel: 'stable' },
  };
  const delta = {
    delta: true, serverTime: 123,
    me: { email: 'a@b.c' }, users: [{ id: 'u1' }],
    push: { fresh: true }, previewChannel: { channel: 'stable', enabled: false },
    summary: { totalAmount: 42, totalGrams: 1, shares: [42] },
    full: {
      phases: [{ id: 'ph-new' }], projects: [{ id: 'pr1' }], archivedProjects: [], project_parts: [],
      priorities: [], invoiceColumns: [], backups: [], events: [],
      columnPhotos: [{ id: 'p-new', column_id: 'c1', mime_type: 'image/png', size_bytes: 9, created_at: '2026-12-01T00:00:00.000Z' }],
    },
    changed: {
      columns: [{ id: 'c1', code: 'NEW', work_date: '2026-12-02', created_at: 2 }],
      payments: [
        { id: 'pay2', pay_date: '2026-12-04', created_at: 4, amount: 2 },
        { id: 'pay1', pay_date: '2026-12-05', created_at: 5, amount: 11 },
      ],
      payouts: [], expenses: [], attendance: [], notes: [], invoices: [],
    },
    deleted: { columns: ['c2'], payments: ['pay-old'], payouts: [], expenses: [], attendance: [], notes: [], invoices: [] },
  };

  const merged = ctx.applyStateDelta(prev, delta);
  assert.ok(merged, 'valid delta must merge');
  assert.equal(JSON.stringify(merged.columns.map((c) => c.id)), JSON.stringify(['c1']), 'deleted column removed');
  assert.equal(merged.columns[0].code, 'NEW');
  assert.equal(JSON.stringify(merged.columns[0].photos), JSON.stringify([{ id: 'p-new', url: '/api/column-photos/p-new', mimeType: 'image/png', sizeBytes: 9, createdAt: '2026-12-01T00:00:00.000Z' }]));
  assert.equal(JSON.stringify(merged.payments.map((p) => p.id)), JSON.stringify(['pay1', 'pay2']), 'payments merged by id and sorted newest first');
  assert.equal(merged.payments[0].amount, 11);
  assert.equal(JSON.stringify(merged.phases), JSON.stringify([{ id: 'ph-new' }]));
  assert.equal(merged.summary.totalAmount, 42);
  assert.equal(JSON.stringify(merged.push), JSON.stringify({ fresh: true }));
  assert.equal(ctx.applyStateDelta(prev, {}), null, 'non-delta payload rejected');
  assert.equal(ctx.applyStateDelta(null, delta), null, 'missing previous state rejected');
});

test('load() attempts delta only with a cached cursor and otherwise keeps the plain full fetch', () => {
  assert.ok(appJs.includes("'/api/state?delta=1&since='"), 'delta request wired in load()');
  assert.ok(appJs.includes('applyStateDelta(cachedSnap.state,dd)'), 'delta merges onto the cached server snapshot');
  assert.ok(appJs.includes("fetchTimeout('/api/state'"), 'full-load fallback preserved');
  assert.ok(appJs.includes('stateCursor:cursorStamp'), 'cursor persisted in the offline cache wrapper');
});

// --- Service Worker replay (fake IndexedDB, same shape as offline-background-sync.test.js) ---
const ME = 'a@b.c';
const PQ = 'rasin_photo_queue_v1';
const Q = 'rasin_offline_queue_v1';
const MAP = 'rasin_offline_idmap_v1';
const ST = 'rasin_offline_state_v1';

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

function makeSwCtx({ fetchImpl }) {
  const store = new Map();
  const handlers = {};
  const calls = [];
  const ctx = {
    console, setTimeout, clearTimeout, AbortController, URL, Headers, Response, Request,
    crypto: { randomUUID: uuidSeq('sw-uuid') },
    indexedDB: makeFakeIDB(store),
    caches: {
      open: async () => ({ match: async () => null, put: async () => {}, delete: async () => {} }),
      keys: async () => [],
      delete: async () => {},
    },
    fetch: async (url, opts) => { calls.push({ url, opts }); return fetchImpl(url, opts); },
  };
  ctx.self = {
    location: { origin: 'https://app.example' },
    clients: { matchAll: async () => [] },
    registration: { showNotification: async () => {} },
    skipWaiting: () => {},
    addEventListener: (name, fn) => { (handlers[name] ??= []).push(fn); },
  };
  vm.createContext(ctx);
  vm.runInContext(swJs, ctx);
  const fire = () => {
    let p = null;
    const ev = { tag: 'rasin-offline-sync', waitUntil: (x) => { p = x; } };
    for (const fn of handlers.sync || []) fn(ev);
    return p;
  };
  return { ctx, store, calls, fire };
}

function seedSw(store) {
  store.set(ST, JSON.stringify({ savedAt: Date.now(), state: { me: { email: ME } } }));
  store.set(Q, JSON.stringify([]));
  store.set(MAP, JSON.stringify({ 'local-1': 'real-9' }));
}

test('service worker sends the stored photo key (legacy ph1) as Idempotency-Key', async () => {
  const { store, calls, fire } = makeSwCtx({
    fetchImpl: async () => resp(200, { ok: true, photo: { id: 'photo-1' } }),
  });
  seedSw(store);
  store.set(PQ, JSON.stringify([{ key: 'ph1', columnId: 'local-1', mimeType: 'image/jpeg', dataBase64: 'AA==', owner: ME, queuedAt: 1 }]));
  const out = await fire();
  assert.equal(out.sent, 1);
  assert.equal(calls[0].url, '/api/columns/real-9/photos');
  assert.equal(calls[0].opts.headers['idempotency-key'], 'ph1');
  assert.equal(JSON.parse(calls[0].opts.body).idempotencyKey, 'ph1');
  assert.equal(JSON.parse(store.get(PQ)).length, 0);
});

test('service worker generates a missing photo key once, persists it, and reuses it on the next wake', async () => {
  let mode = 'fail';
  const { store, calls, fire } = makeSwCtx({
    fetchImpl: async () => (mode === 'fail' ? resp(500, { error: 'boom' }) : resp(201, { ok: true, photo: { id: 'photo-2' } })),
  });
  seedSw(store);
  store.set(PQ, JSON.stringify([{ columnId: 'real-9', mimeType: 'image/jpeg', dataBase64: 'AA==', owner: ME, queuedAt: 1 }]));

  await assert.rejects(fire());
  const persisted = JSON.parse(store.get(PQ));
  assert.equal(persisted.length, 1, 'photo stays queued after a 500');
  assert.ok(persisted[0].idempotencyKey && persisted[0].key === persisted[0].idempotencyKey, 'generated key persisted into the queue');
  const firstKey = calls[0].opts.headers['idempotency-key'];
  assert.equal(firstKey, persisted[0].idempotencyKey);

  mode = 'ok';
  const out = await fire();
  assert.equal(out.sent, 1);
  assert.equal(calls[1].opts.headers['idempotency-key'], firstKey, 'second wake reuses the persisted key');
  assert.equal(JSON.parse(store.get(PQ)).length, 0);
});
