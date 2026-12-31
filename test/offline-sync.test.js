import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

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

function makeSyncCtx({ queue, fetchImpl }) {
  const state = {
    queue: queue.map(x => ({ ...x })),
    failed: [],
    idmap: {},
    timers: [],
    toasts: [],
    loads: 0,
    fetchKeys: [],
  };
  let timerSeq = 0;
  const ctx = {
    console,
    S: { me: { email: 'a@b.c' } },
    offlineMode: false,
    document: { hidden: false },
    navigator: { onLine: true },
    crypto: { randomUUID: () => 'uuid-x' },
    setTimeout: (cb, delay) => { const t = { cb, delay, id: ++timerSeq }; state.timers.push(t); return t.id; },
    clearTimeout: (id) => { state.timers = state.timers.filter(t => t.id !== id); },
    offlineQueue: () => state.queue,
    saveOfflineQueue: (q) => { state.queue = q; },
    offlineFailed: () => state.failed,
    saveOfflineFailed: (l) => { state.failed = l; },
    offlineIdMap: () => state.idmap,
    saveOfflineIdMap: (m) => { state.idmap = m; },
    isLocalId: (id) => typeof id === 'string' && id.startsWith('local-'),
    resolvePayloadIds: (p, map) => {
      const out = { ...p };
      for (const k of ['id', 'project_id', 'phase_id', 'priority_id', 'invoice_id']) {
        if (typeof out[k] === 'string' && out[k].startsWith('local-')) out[k] = map[out[k]] || out[k];
      }
      return out;
    },
    isRetryableOfflineStatus: (s) => s === 0 || s === 401 || s === 408 || s === 429 || s >= 500,
    offlineActionLabel: (t) => t,
    offlinePayloadSummary: () => '',
    fetchTimeout: async (url, opts) => {
      state.fetchKeys.push(opts.headers['idempotency-key'] || null);
      return fetchImpl(url, opts);
    },
    toast: (...a) => state.toasts.push(a),
    fmt: (n) => String(n),
    load: async () => { state.loads++; ctx.offlineMode = false; },
    flushPhotoQueue: async () => ({ uploaded: 0, remaining: 0 }),
    myPendingQueue: () => state.queue.filter(i => i.owner === 'a@b.c'),
    myPhotoQueue: () => [],
    rebuildOfflineView: () => {},
    render: () => {},
    requestBackgroundSync: () => {},
  };
  const block = extract(appJs, 'let syncing=false;', '\nwindow.retryOfflineSync');
  vm.runInNewContext(block + '\nthis.syncQueue = syncQueue;', ctx);
  return { ctx, state };
}

const item = (key, extra = {}) => ({
  key, type: 'column.create', owner: 'a@b.c', queuedAt: 1,
  payload: { code: 'C1', project_id: 'p1' }, ...extra,
});

test('network break during sync schedules an automatic retry that later sends the item', async () => {
  let calls = 0;
  const { ctx, state } = makeSyncCtx({
    queue: [item('k1', { localId: 'local-1' })],
    fetchImpl: async () => {
      calls++;
      if (calls === 1) throw new Error('network down');
      return resp(200, { ok: true, result: { id: 'real-1' } });
    },
  });
  await ctx.syncQueue();
  assert.equal(state.queue.length, 1, 'item stays queued after network break');
  assert.ok(state.timers.length >= 1, 'a retry must be scheduled after a retryable break');
  const t = state.timers[0];
  assert.ok(t.delay >= 10000, 'retry delay should be tens of seconds, got ' + t.delay);
  await t.cb();
  assert.equal(state.queue.length, 0, 'item sent on scheduled retry');
  assert.equal(state.failed.length, 0);
});

test('an item that keeps returning server 500 does not block the queue forever', async () => {
  const { ctx, state } = makeSyncCtx({
    queue: [item('bad'), item('good')],
    fetchImpl: async (url, opts) => {
      const k = opts.headers['idempotency-key'];
      if (k === 'bad') return resp(500, { error: 'server boom' });
      return resp(200, { ok: true, result: { id: 'real-good' } });
    },
  });
  for (let i = 0; i < 25 && state.queue.length; i++) {
    await ctx.syncQueue();
    if (state.timers.length) { const cb = state.timers.shift().cb; await cb(); }
  }
  assert.equal(state.queue.length, 0, 'queue drains: poison item parked, good item sent');
  assert.ok(state.failed.some(f => f.key === 'bad'), 'poison item moved to failed list, got: ' + JSON.stringify(state.failed.map(f => f.key)));
  assert.ok(state.fetchKeys.includes('good'), 'item behind the poison item was attempted');
});

test('401 during sync keeps the queue intact for after re-login and does not burn attempts', async () => {
  const { ctx, state } = makeSyncCtx({
    queue: [item('k1')],
    fetchImpl: async () => resp(401, { error: 'auth required' }),
  });
  await ctx.syncQueue();
  assert.equal(state.queue.length, 1, 'queued item preserved on 401');
  assert.equal(state.failed.length, 0, '401 must not fail the item');
  assert.ok(state.loads >= 1, '401 triggers a reload that lands on the login screen');
});

test('returning to the app (visibility/focus/pageshow) retries pending sync', async () => {
  const block = extract(appJs, 'let resumeSyncInFlight=false;', "\nwindow.addEventListener('offline'");
  const listeners = { document: {}, window: {} };
  const state = { loads: 0, photoFlushes: 0 };
  const ctx = {
    console,
    S: { me: { email: 'a@b.c' } },
    offlineMode: true,
    navigator: { onLine: true },
    document: {
      hidden: false,
      addEventListener: (ev, cb) => { listeners.document[ev] = cb; },
    },
    addEventListener: (ev, cb) => { listeners.window[ev] = cb; },
    myPendingQueue: () => [item('k1')],
    myPhotoQueue: () => [],
    load: async () => { state.loads++; ctx.offlineMode = false; },
    flushPhotoQueue: async () => { state.photoFlushes++; },
    scheduleSyncRetry: () => {},
  };
  ctx.window = ctx;
  vm.runInNewContext(block, ctx);
  assert.equal(typeof listeners.document.visibilitychange, 'function', 'visibilitychange resume listener registered');
  assert.equal(typeof listeners.window.focus, 'function', 'focus resume listener registered');
  assert.equal(typeof listeners.window.pageshow, 'function', 'pageshow resume listener registered');
  await listeners.document.visibilitychange();
  assert.ok(state.loads >= 1, 'becoming visible with pending items triggers a sync load');
});

test('column photo picked offline for an existing column is queued, not dropped', async () => {
  const block = extract(appJs, 'async function handleColumnPhotoFiles(files,editId){', '\nasync function handleQuickColumnPhotoFiles');
  const calls = { upload: 0, queued: [] };
  const ctx = {
    console,
    S: { me: { email: 'a@b.c' }, columns: [{ id: 'c1', photos: [] }] },
    offlineMode: true,
    navigator: { onLine: false },
    toast: () => {},
    fmt: (n) => String(n),
    compressColumnPhoto: async (f) => ({ mimeType: 'image/jpeg', dataBase64: 'AA==', name: f.name }),
    uploadColumnPhoto: async () => { calls.upload++; return { id: 'ph1' }; },
    queueColumnPhotos: async (columnId, photos) => { calls.queued.push({ columnId, n: photos.length }); return [{ key: 'q1' }]; },
    renderFormPhotoPreviews: () => {},
  };
  vm.runInNewContext(block + '\nthis.handleColumnPhotoFiles = handleColumnPhotoFiles;', ctx);
  await ctx.handleColumnPhotoFiles([{ name: 'a.jpg', type: 'image/jpeg' }], 'c1');
  assert.deepEqual(calls.queued, [{ columnId: 'c1', n: 1 }], 'offline photo must be durably queued');
  assert.equal(calls.upload, 0, 'no upload attempt while offline');
});

test('quick-add photo picked offline is queued, and the chooser is not blocked offline', async () => {
  const block = extract(appJs, 'async function handleQuickColumnPhotoFiles(target,files){', '\nwindow.quickAddColumnPhoto');
  const calls = { upload: 0, queued: [] };
  const ctx = {
    console,
    S: { me: { email: 'a@b.c' }, columns: [{ id: 'c1', photos: [] }] },
    offlineMode: true,
    navigator: { onLine: false },
    toast: () => {},
    fmt: (n) => String(n),
    closeModal: () => {},
    compressColumnPhoto: async (f) => ({ mimeType: 'image/jpeg', dataBase64: 'AA==', name: f.name }),
    uploadColumnPhoto: async () => { calls.upload++; return { id: 'ph1' }; },
    queueColumnPhotos: async (columnId, photos) => { calls.queued.push({ columnId, n: photos.length }); return [{ key: 'q1' }]; },
    updateColumnsList: () => {},
  };
  vm.runInNewContext(block + '\nthis.handleQuickColumnPhotoFiles = handleQuickColumnPhotoFiles;', ctx);
  await ctx.handleQuickColumnPhotoFiles('c1', [{ name: 'a.jpg', type: 'image/jpeg' }]);
  assert.deepEqual(calls.queued, [{ columnId: 'c1', n: 1 }], 'offline quick photo must be queued');
  assert.equal(calls.upload, 0);

  const chooser = extract(appJs, 'window.quickAddColumnPhoto=', '\nfunction renderPhotoLightbox');
  assert.ok(!chooser.includes('offlineMode||navigator.onLine===false'), 'photo chooser must open offline so the photo can be queued');
});

test('clearing auth data preserves the local-id map while offline items are still pending', () => {
  const block = extract(appJs, 'function clearOfflineAuthData(){', '\nasync function queueOfflineItem');
  const mk = (pending) => {
    const deleted = [];
    const ctx = {
      console,
      OFFLINE_IDMAP_KEY: 'rasin_offline_idmap_v1',
      clearCachedState: () => {},
      deleteKV: (k) => deleted.push(k),
      notifySwClearUserCaches: () => {},
      localStorage: { removeItem: () => {} },
      offlineQueue: () => (pending ? [item('k1')] : []),
    };
    vm.runInNewContext(block + '\nthis.clearOfflineAuthData = clearOfflineAuthData;', ctx);
    ctx.clearOfflineAuthData();
    return deleted;
  };
  assert.ok(!mk(true).includes('rasin_offline_idmap_v1'), 'id map kept while queue pending (dependents must resolve after re-login)');
  assert.ok(mk(false).includes('rasin_offline_idmap_v1'), 'id map cleared when nothing is pending');
});
