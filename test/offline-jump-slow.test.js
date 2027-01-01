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

// --- JUMP: a background render must never wipe the column form mid-entry ---
function makePreserveCtx(over) {
  const ctx = {
    console,
    document: { querySelector: () => (over.form ? {} : null) },
    page: 'home',
    editingColumnId: null,
    regFormDirty: false,
    pendingColumnPhotos: [],
    ...over.ctx,
  };
  const block = extract(appJs, 'function regFormPreserveNeeded(){', '\nfunction render(){');
  vm.runInNewContext(block + '\nthis.regFormPreserveNeeded = regFormPreserveNeeded;', ctx);
  return ctx;
}

test('edit form open over another page is preserved across renders', () => {
  const ctx = makePreserveCtx({ form: true, ctx: { page: 'home', editingColumnId: 42 } });
  assert.equal(ctx.regFormPreserveNeeded(), true, 'open edit form must survive background renders');
});

test('dirty create form (typed values or picked photos) is preserved', () => {
  assert.equal(makePreserveCtx({ form: true, ctx: { page: 'register', regFormDirty: true } }).regFormPreserveNeeded(), true);
  assert.equal(makePreserveCtx({ form: true, ctx: { page: 'register', pendingColumnPhotos: [{ key: 'p1' }] } }).regFormPreserveNeeded(), true);
});

test('clean register form and absent form are not preserved', () => {
  assert.equal(makePreserveCtx({ form: true, ctx: { page: 'register' } }).regFormPreserveNeeded(), false);
  assert.equal(makePreserveCtx({ form: true, ctx: { page: 'columns' } }).regFormPreserveNeeded(), false);
  assert.equal(makePreserveCtx({ form: false, ctx: { page: 'register', regFormDirty: true } }).regFormPreserveNeeded(), false);
});

test('editColumn marks the editing target and go() clears it', () => {
  const edit = extract(appJs, 'window.editColumn=', '\nfunction filteredColumns()');
  assert.ok(edit.includes('editingColumnId=id'), 'editColumn must record the open edit target');
  const go = extract(appJs, 'window.go=(p,push=true)=>{', "\nwindow.addEventListener('popstate'");
  assert.ok(go.includes('editingColumnId=null'), 'navigation must clear the editing target');
});

test('typing in the column form marks it dirty', () => {
  assert.ok(appJs.includes("e.target.closest('#columnForm')"), 'input listener must flag column-form edits');
  assert.ok(appJs.includes('regFormDirty=true'), 'flag must be set on input');
});

// --- SLOW: registration must not wait for the full state reload ---
function makeActionCtx({ fetchImpl, loadImpl }) {
  const state = { loads: 0, queued: [], toasts: [], fetchKeys: [] };
  const ctx = {
    console,
    S: { columns: [], me: { email: 'a@b.c' } },
    offlineMode: false,
    navigator: { onLine: true },
    crypto: { randomUUID: () => 'uuid-action-1' },
    setTimeout, clearTimeout,
    newLocalId: () => 'local-stub-1',
    ACTION_STALL_MS: 20,
    OFFLINE_QUEUEABLE: new Set(['column.create', 'note.create']),
    ONLINE_ONLY_MSG: 'این عملیات نیاز به اینترنت دارد',
    normalizeCode: (c) => String(c || ''),
    offlineQueue: () => [],
    toast: (...a) => state.toasts.push(a),
    successMessage: () => 'ثبت شد',
    fmt: (n) => String(n),
    editingExpenseId: null, editingPaymentId: null,
    fetchTimeout: (url, opts) => { state.fetchKeys.push(opts.headers['idempotency-key']); return fetchImpl(url, opts); },
    load: async () => { state.loads++; if (loadImpl) return loadImpl(); },
    queueOfflineItem: async (type, payload, key, localId) => { const item = { key: key || 'uuid-action-1', type, payload, localId }; state.queued.push(item); return item; },
    applyOptimistic: () => {},
    offlineActionLabel: (t) => t,
    render: () => {},
  };
  const block = extract(appJs, 'let actionBusy=false;', '\nwindow.changeStatus');
  vm.runInNewContext(block + '\nthis.action = action;', ctx);
  return { ctx, state };
}

const okResp = (result) => ({ status: 200, ok: true, json: async () => ({ ok: true, result }) });

test('successful action returns without waiting for the state reload', async () => {
  const { ctx, state } = makeActionCtx({
    fetchImpl: async () => okResp({ id: 7 }),
    loadImpl: () => new Promise(() => {}), // reload hangs forever
  });
  const res = await Promise.race([
    ctx.action('note.create', { body: 'x' }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('action waited for load')), 3000)),
  ]);
  assert.deepEqual(res, { id: 7 });
  assert.equal(state.loads, 1, 'background reload still starts');
  assert.equal(state.queued.length, 0);
});

test('stalled network queues a queueable action fast, with the same idempotency key', async () => {
  const { ctx, state } = makeActionCtx({
    fetchImpl: () => new Promise(() => {}), // connection hangs (dead wifi)
    loadImpl: async () => {},
  });
  const t0 = Date.now();
  const res = await ctx.action('column.create', { code: 'C9', project_id: 1 });
  assert.equal(res.queued, true); assert.equal(res.id, 'local-stub-1');
  assert.ok(Date.now() - t0 < 3000, 'must queue at the stall limit, not the 30s fetch timeout');
  assert.equal(state.queued.length, 1);
  assert.equal(state.queued[0].key, 'uuid-action-1');
  assert.equal(state.fetchKeys[0], 'uuid-action-1', 'queued copy reuses the in-flight request key (server dedupes)');
});

test('stalled network still waits for non-queueable actions', async () => {
  const { ctx, state } = makeActionCtx({
    fetchImpl: async () => { await new Promise(r => setTimeout(r, 60)); return okResp({ id: 9 }); },
    loadImpl: async () => {},
  });
  const res = await ctx.action('user.create', { name: 'x' });
  assert.deepEqual(res, { id: 9 });
  assert.equal(state.queued.length, 0);
});

// --- syncQueue: 409 pending (same key in flight) stays queued, not parked ---
test('409 pending during sync keeps the item queued for retry', async () => {
  const pendingResp = () => {
    const r = {
      status: 409, ok: false,
      json: async () => ({ error: 'درخواست قبلی هنوز در حال انجام است؛ چند ثانیه دیگر دوباره تلاش کنید' }),
    };
    r.clone = () => r;
    return r;
  };
  const state = { queue: [{ key: 'k1', type: 'column.create', owner: 'a@b.c', queuedAt: 1, payload: { code: 'C1' } }], failed: [], idmap: {}, timers: [], loads: 0 };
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
    resolvePayloadIds: (p) => ({ ...p }),
    isRetryableOfflineStatus: (s) => s === 0 || s === 401 || s === 408 || s === 429 || s >= 500,
    offlineActionLabel: (t) => t,
    offlinePayloadSummary: () => '',
    fetchTimeout: async () => pendingResp(),
    toast: () => {},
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
  await ctx.syncQueue();
  assert.equal(state.queue.length, 1, 'pending item stays queued');
  assert.equal(state.failed.length, 0, 'pending item is not parked as failed');
  assert.ok(state.timers.length >= 1, 'a retry is scheduled');
});

test('service worker treats 409 pending as retryable, not as a dead item', () => {
  assert.ok(swJs.includes('bsync pending 409'), 'sw replay must retry on pending-409');
  assert.ok(swJs.includes(/در حال انجام/.source) || swJs.includes('در حال انجام'), 'sw must recognise the pending message');
});
