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
  assert.equal(state.timers[0].delay, 5000, 'first retry after a pending 409 is 5s, not the 30s base backoff');
});

test('service worker treats 409 pending as retryable, not as a dead item', () => {
  assert.ok(swJs.includes('bsync pending 409'), 'sw replay must retry on pending-409');
  assert.ok(swJs.includes(/در حال انجام/.source) || swJs.includes('در حال انجام'), 'sw must recognise the pending message');
});

// --- Critique round 2: code-only 409, change-dirty, real submit path, owner cold-start ---

function makeSyncHarness(respFactory) {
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
    fetchTimeout: async () => respFactory(),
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
  return { ctx, state };
}

test('structured IDEMPOTENCY_PENDING code alone (no Persian text) keeps item queued with 5s retry', async () => {
  const { ctx, state } = makeSyncHarness(() => {
    const r = { status: 409, ok: false, json: async () => ({ code: 'IDEMPOTENCY_PENDING', error: 'pending' }) };
    r.clone = () => r;
    return r;
  });
  await ctx.syncQueue();
  assert.equal(state.queue.length, 1, 'code-only pending stays queued');
  assert.equal(state.failed.length, 0, 'code-only pending is not parked');
  assert.equal(state.timers[0].delay, 5000, 'first retry after pending is 5s');
});

test('non-pending 409 (other conflict) is not mistaken for pending', async () => {
  const { ctx, state } = makeSyncHarness(() => {
    const r = { status: 409, ok: false, json: async () => ({ error: 'این کد قبلاً ثبت شده است' }) };
    r.clone = () => r;
    return r;
  });
  await ctx.syncQueue();
  assert.equal(state.queue.length, 0, 'permanent 409 leaves the queue');
  assert.equal(state.failed.length, 1, 'permanent 409 is parked as failed');
});

test('select/date change (not just input) marks the column form dirty', () => {
  const captured = {};
  const ctx = {
    console,
    regFormDirty: false,
    document: { addEventListener: (name, fn) => { (captured[name] ??= []).push(fn); } },
  };
  const block = extract(appJs, 'const markColumnFormDirty=', "document.addEventListener('change',markColumnFormDirty);");
  vm.runInNewContext(block + "\ndocument.addEventListener('change',markColumnFormDirty);", ctx);
  assert.ok(captured.input?.length, 'input listener registered');
  assert.ok(captured.change?.length, 'change listener registered for select/date controls');
  const inForm = { target: { closest: (sel) => (sel === '#columnForm' ? {} : null) } };
  captured.change[0](inForm);
  assert.equal(ctx.regFormDirty, true, 'change inside column form marks dirty');
  ctx.regFormDirty = false;
  captured.input[0](inForm);
  assert.equal(ctx.regFormDirty, true, 'input inside column form still marks dirty');
  ctx.regFormDirty = false;
  captured.change[0]({ target: { closest: () => null } });
  assert.equal(ctx.regFormDirty, false, 'change outside the column form does not mark dirty');
});

// Real submit path: run the actual bindForms() onsubmit handler for
// column.create with a pending photo, through online, offline-queued
// (owner cold-start), no-id and durable-queue-failure outcomes.
function makeSubmitHarness({ actionResult, queueResult }) {
  const calls = { events: [], toasts: [], queued: [] };
  const btn = { disabled: false, textContent: 'ثبت', innerHTML: 'ثبت', isConnected: true };
  const form = {
    dataset: { action: 'column.create' },
    _fields: { code: 'C77', weight_kg: '1200', project_id: '1', phase_id: '', priority_id: '', work_date: '1405-10-11', status: 'assembled', note: 'n' },
    querySelector: () => btn,
    onsubmit: null,
  };
  const ctx = {
    console,
    page: 'register',
    editingColumnId: null,
    regFormDirty: true,
    quickRegisterDate: 'x',
    pendingColumnPhotos: [{ key: 'ph1', idempotencyKey: 'ph1', mimeType: 'image/jpeg', dataBase64: 'AA==' }],
    $: () => null,
    document: { querySelectorAll: (sel) => (sel === 'form[data-action]' ? [form] : []) },
    FormData: class { constructor(f) { this._f = f; } entries() { return Object.entries(this._f._fields)[Symbol.iterator](); } },
    faDigits: (v) => String(v),
    num: (v) => Number(v),
    action: async () => actionResult,
    safeSetStorage: () => {},
    toast: (...a) => calls.toasts.push(a),
    fmt: (n) => String(n),
    render: () => calls.events.push({ ev: 'render', pending: ctx.pendingColumnPhotos.length, dirty: ctx.regFormDirty }),
    queueColumnPhotos: async (id, photos) => {
      calls.events.push({ ev: 'queue', id, keys: photos.map(p => p.key) });
      calls.queued.push({ id, photos });
      return queueResult === undefined ? photos.map(p => ({ key: p.key })) : queueResult;
    },
    flushPhotoQueue: async () => { calls.events.push({ ev: 'flush' }); },
    photoQueue: () => [],
    renderFormPhotoPreviews: () => calls.events.push({ ev: 'previews' }),
  };
  const block = extract(appJs, 'function bindForms(){', '\nfunction acRegisteredCounts');
  vm.runInNewContext(block + '\nthis.bindForms = bindForms;', ctx);
  ctx.bindForms();
  assert.equal(typeof form.onsubmit, 'function', 'bindForms must bind the submit handler');
  return { ctx, form, calls };
}
const submitEv = { preventDefault() {} };

test('real submit path (online, with photo): form renders fresh BEFORE photos are queued, queue gets copies', async () => {
  const { ctx, form, calls } = makeSubmitHarness({ actionResult: { id: 99 } });
  await form.onsubmit(submitEv);
  assert.deepEqual(calls.events.map(e => e.ev), ['render', 'queue', 'previews', 'flush'], 'fresh render first, then durable queue, then upload');
  assert.equal(calls.events[0].pending, 0, 'pending photos already cleared at render time (preserve guard cannot keep the filled form)');
  assert.equal(calls.events[0].dirty, false, 'dirty flag cleared before render');
  assert.deepEqual(calls.queued[0].id, 99);
  assert.deepEqual(calls.queued[0].photos.map(p => p.key), ['ph1'], 'photo copies queued under the new column id');
  assert.equal(ctx.pendingColumnPhotos.length, 0, 'no pending photos remain after success');
});

test('real submit path (owner version, offline from the start): column+photo queued under the local id, form fresh', async () => {
  const { ctx, form, calls } = makeSubmitHarness({ actionResult: { queued: true, id: 'local-owner-1' } });
  await form.onsubmit(submitEv);
  assert.deepEqual(calls.events.map(e => e.ev), ['render', 'queue', 'previews'], 'offline: render fresh, queue durably, no upload attempt');
  assert.equal(calls.queued[0].id, 'local-owner-1', 'photos attached to the offline local column id');
  assert.deepEqual(calls.queued[0].photos.map(p => p.key), ['ph1']);
  assert.equal(ctx.pendingColumnPhotos.length, 0);
  assert.ok(calls.toasts.some(t => String(t[0]).includes('آفلاین ذخیره شدند')), 'user told column+photos are queued offline');
});

test('real submit path (no column id returned): form and photos are kept, nothing queued or cleared', async () => {
  const { ctx, form, calls } = makeSubmitHarness({ actionResult: undefined });
  await form.onsubmit(submitEv);
  assert.equal(calls.queued.length, 0, 'no photo queue without a column id');
  assert.deepEqual(ctx.pendingColumnPhotos.map(p => p.key), ['ph1'], 'photos kept for retry');
  assert.equal(calls.events.some(e => e.ev === 'render'), false, 'filled form is not wiped');
  assert.ok(calls.toasts.some(t => String(t[0]).includes('نگه داشته شدند')), 'user told photos were kept');
});

test('real submit path (durable photo queue fails): photos restored to pending, not silently lost', async () => {
  const { ctx, form, calls } = makeSubmitHarness({ actionResult: { id: 5 }, queueResult: null });
  await form.onsubmit(submitEv);
  assert.deepEqual(ctx.pendingColumnPhotos.map(p => p.key), ['ph1'], 'photos restored after durable-save failure');
  assert.ok(calls.toasts.some(t => t[1] === 'error'), 'failure surfaced as an error toast');
});

// Owner cold-start: /__personal/ assets are session-gated and never cached by
// the SW, so offline they fail to load. The loader must retry after reconnect
// (MutationObserver) instead of sticking on loaded=true until a full reload.
test('owner asset loader retries after a failed (offline) load and stops once loaded', () => {
  const appended = [];
  const removed = [];
  const timers = [];
  let moCallback = null;
  const parent = { removeChild: (el) => removed.push(el) };
  const mkEl = (tag) => ({ tagName: tag, onload: null, onerror: null, setAttribute() {}, parentNode: parent });
  const ctx = {
    console,
    S: { me: { role: 'admin', is_primary: 1, email: 'owner@x' } },
    APP_SHELL_VERSION: '94',
    setTimeout: (cb) => { timers.push(cb); return timers.length; },
    MutationObserver: class { constructor(cb) { moCallback = cb; } observe() {} disconnect() {} },
    document: {
      createElement: (tag) => mkEl(tag),
      head: { appendChild: (el) => appended.push(el) },
      body: { appendChild: (el) => appended.push(el) },
    },
  };
  ctx.window = ctx;
  const start = appJs.indexOf('/* === v82/v94 OWNER-ONLY');
  assert.ok(start > 0, 'owner loader block present');
  vm.runInNewContext(appJs.slice(start), ctx);
  assert.equal(typeof ctx.__rasinIsPrimaryOwner, 'function');
  assert.equal(ctx.__rasinIsPrimaryOwner(), true);
  for (const cb of timers.splice(0)) cb(); // initial setTimeout(150) attempt, offline
  assert.equal(appended.length, 4, 'first attempt inserts 2 css + 2 js');
  const firstScripts = appended.filter(el => el.tagName === 'script');
  assert.equal(firstScripts.length, 2);
  for (const sc of firstScripts) assert.equal(typeof sc.onerror, 'function', 'script has an error hook');
  for (const sc of firstScripts) sc.onerror(); // offline: both loads fail
  assert.equal(removed.length, 2, 'failed script elements are dropped');
  moCallback(); // a DOM mutation (e.g. reconnect render) retries
  const secondScripts = appended.filter(el => el.tagName === 'script');
  assert.equal(secondScripts.length, 4, 'loader retries after reconnect instead of sticking');
  for (const sc of secondScripts.slice(2)) sc.onload(); // second attempt succeeds
  const before = appended.length;
  moCallback();
  assert.equal(appended.length, before, 'no further loads once the owner assets are in');
});

test('owner submit interception cannot touch the column form (personal handler only takes data-pl-form)', () => {
  const personalJs = fs.readFileSync(new URL('../public/__personal/personal.js', import.meta.url), 'utf8');
  const handler = extract(personalJs, "document.addEventListener('submit', function (e) {", "\n  window.addEventListener('hashchange'");
  assert.ok(handler.includes("form.getAttribute('data-pl-form')"), 'personal handler scopes to its own forms');
  assert.ok(handler.indexOf("form.getAttribute('data-pl-form')") < handler.indexOf('e.preventDefault()'), 'column form (no data-pl-form) returns before preventDefault');
  assert.ok(!appJs.includes('id="columnForm" data-pl-form') && !/columnForm[^>]*data-pl-form/.test(appJs), 'column form carries no data-pl-form marker');
});
