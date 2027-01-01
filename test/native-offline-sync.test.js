import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const appJs = read('public/app.js');
const swJs = read('public/sw.js');
const manifest = read('android/app/src/main/AndroidManifest.xml');
const main = read('android/app/src/main/java/com/boxcolumn/app/MainActivity.java');
const job = read('android/app/src/main/java/com/boxcolumn/app/NativeSyncJob.java');
const store = read('android/app/src/main/java/com/boxcolumn/app/NativeSyncStore.java');
const boot = read('android/app/src/main/java/com/boxcolumn/app/BootReceiver.java');

const ME = 'a@b.c';

function extract(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.notEqual(s, -1, 'missing ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.notEqual(e, -1, 'missing ' + endMarker);
  return src.slice(s, e);
}

function makeNativeCtx({ outcome = {}, queue = [], photos = [], failed = [], idmap = {}, withBridge = true } = {}) {
  const state = {
    queue: queue.map(x => ({ ...x })),
    photos: photos.map(x => ({ ...x })),
    failed: failed.map(x => ({ ...x })),
    idmap: { ...idmap },
    mirrors: [],
    clears: 0,
  };
  const native = withBridge ? {
    mirrorSync: (json) => { state.mirrors.push(JSON.parse(json)); return '{"ok":true}'; },
    nativeSyncOutcomes: () => JSON.stringify(outcome),
    clearNativeSyncOutcomes: () => { state.clears++; },
    nativeSyncPing: () => {},
  } : null;
  const ctx = {
    console,
    S: { me: { email: ME } },
    window: native ? { RasinNative: native } : {},
    offlineQueue: () => state.queue,
    photoQueue: () => state.photos,
    offlineIdMap: () => state.idmap,
    offlineFailed: () => state.failed,
    saveOfflineQueue: (q) => { state.queue = q; },
    savePhotoQueue: (q) => { state.photos = q; },
    saveOfflineIdMap: (m) => { state.idmap = m; },
    saveOfflineFailed: (l) => { state.failed = l; },
    offlineActionLabel: (t) => 'LABEL:' + t,
    offlinePayloadSummary: () => '',
  };
  const block = extract(appJs, 'function nativeSyncBridge(){', '\nconst readJSON=');
  vm.runInNewContext(
    block + '\nthis.mirrorQueuesToNative = mirrorQueuesToNative; this.reconcileNativeSyncOutcomes = reconcileNativeSyncOutcomes;',
    ctx,
  );
  return { ctx, state };
}

const op = (key, owner = ME, extra = {}) => ({
  key, type: 'column.create', owner, queuedAt: 1,
  payload: { code: 'C1', project_id: 'p1' }, ...extra,
});
const photo = (key, owner = ME, extra = {}) => ({
  key, idempotencyKey: key, columnId: 'c1', mimeType: 'image/jpeg',
  dataBase64: 'AA==', owner, queuedAt: 1, ...extra,
});

test('page mirrors only the current owner queues (same payloads and keys) to native', () => {
  const { ctx, state } = makeNativeCtx({
    queue: [op('k1'), op('k-other', 'other@b.c')],
    photos: [photo('ph1'), photo('ph-other', 'other@b.c')],
    idmap: { 'local-1': 'real-1' },
  });
  ctx.mirrorQueuesToNative();
  assert.equal(state.mirrors.length, 1);
  assert.equal(state.mirrors[0].owner, ME);
  assert.deepEqual(state.mirrors[0].ops.map(i => i.key), ['k1']);
  assert.deepEqual(state.mirrors[0].photos.map(i => i.key), ['ph1']);
  assert.deepEqual(state.mirrors[0].idMap, { 'local-1': 'real-1' });
});

test('reconcile applies native sent/failed outcomes once and re-mirrors', () => {
  const { ctx, state } = makeNativeCtx({
    queue: [op('k1'), op('k2', ME, { type: 'column.update', _attempts: 3 }), op('k3', 'other@b.c')],
    photos: [photo('ph1'), photo('ph2'), photo('ph3', 'other@b.c')],
    outcome: {
      sentOpKeys: ['k1'],
      sentPhotoKeys: ['ph1'],
      failedOps: [{ item: op('k2', ME, { type: 'column.update', _attempts: 3 }), error: 'boom', status: 500 }],
      failedPhotos: [{ item: photo('ph2'), error: 'too big', status: 413 }],
      idMap: { 'local-1': 'real-1' },
    },
  });
  ctx.reconcileNativeSyncOutcomes();
  assert.deepEqual({ ...state.idmap }, { 'local-1': 'real-1' });
  assert.deepEqual(state.queue.map(i => i.key), ['k3'], 'sent+parked ops removed, other owner untouched');
  assert.deepEqual(state.photos.map(i => i.key), ['ph3'], 'sent+parked photos removed, other owner untouched');
  assert.equal(state.failed.length, 2);
  const fop = state.failed.find(f => f.key === 'k2');
  assert.equal(fop.error, 'boom');
  assert.equal(fop.status, 500);
  assert.equal(fop.kind, 'op');
  assert.equal(fop._attempts, undefined, 'attempt counter stripped from parked item');
  const fph = state.failed.find(f => f.key === 'ph2');
  assert.equal(fph.kind, 'photo');
  assert.equal(fph.actionLabel, 'آپلود عکس');
  assert.equal(fph.dataBase64, 'AA==', 'photo payload kept for retry');
  assert.equal(state.clears, 1, 'outcomes cleared after applying');
  const lastMirror = state.mirrors[state.mirrors.length - 1];
  assert.deepEqual(lastMirror.ops.map(i => i.key), [], 'final mirror matches reconciled web queues');
  // A second reconcile of the same outcome (crash before clear) is a no-op.
  ctx.reconcileNativeSyncOutcomes();
  assert.equal(state.failed.length, 2, 'parking is deduped by key');
});

test('without the native bridge, mirror and reconcile are harmless no-ops', () => {
  const { ctx, state } = makeNativeCtx({ withBridge: false, queue: [op('k1')] });
  ctx.mirrorQueuesToNative();
  ctx.reconcileNativeSyncOutcomes();
  assert.equal(state.queue.length, 1);
  assert.equal(state.mirrors.length, 0);
});

test('retrying a parked photo failure returns it to the photo queue with its key', async () => {
  const state = { failed: [{ ...photo('ph2'), kind: 'photo', actionLabel: 'آپلود عکس', error: 'too big', status: 413 }], photos: [], queue: [], flushes: 0, syncs: 0 };
  const ctx = {
    console,
    S: { me: { email: ME } },
    offlineMode: false,
    crypto: { randomUUID: () => 'uuid-new' },
    offlineFailed: () => state.failed,
    saveOfflineFailed: (l) => { state.failed = l; },
    photoQueue: () => state.photos,
    savePhotoQueue: (q) => { state.photos = q; },
    offlineQueue: () => state.queue,
    saveOfflineQueue: (q) => { state.queue = q; },
    toast: () => {},
    render: () => {},
    flushPhotoQueue: async () => { state.flushes++; },
    syncQueue: async () => { state.syncs++; },
  };
  ctx.window = ctx;
  const block = extract(appJs, 'window.retryFailedItem=', '\nwindow.deleteFailedItem=');
  vm.runInNewContext(block, ctx);
  await ctx.retryFailedItem('ph2');
  assert.equal(state.failed.length, 0);
  assert.equal(state.photos.length, 1);
  assert.equal(state.photos[0].key, 'ph2', 'same idempotency key kept on retry');
  assert.equal(state.photos[0].idempotencyKey, 'ph2');
  assert.equal(state.photos[0].columnId, 'c1');
  assert.equal(state.photos[0].dataBase64, 'AA==');
  assert.equal(state.flushes, 1);
  assert.equal(state.syncs, 0);
});

test('retrying a parked operation failure still goes back to the op queue', async () => {
  const state = { failed: [{ ...op('k9'), kind: 'op', error: 'boom', status: 500 }], photos: [], queue: [], flushes: 0, syncs: 0 };
  const ctx = {
    console,
    S: { me: { email: ME } },
    offlineMode: false,
    crypto: { randomUUID: () => 'uuid-new' },
    offlineFailed: () => state.failed,
    saveOfflineFailed: (l) => { state.failed = l; },
    photoQueue: () => state.photos,
    savePhotoQueue: (q) => { state.photos = q; },
    offlineQueue: () => state.queue,
    saveOfflineQueue: (q) => { state.queue = q; },
    toast: () => {},
    render: () => {},
    flushPhotoQueue: async () => { state.flushes++; },
    syncQueue: async () => { state.syncs++; },
  };
  ctx.window = ctx;
  const block = extract(appJs, 'window.retryFailedItem=', '\nwindow.deleteFailedItem=');
  vm.runInNewContext(block, ctx);
  await ctx.retryFailedItem('k9');
  assert.equal(state.failed.length, 0);
  assert.equal(state.queue.length, 1);
  assert.equal(state.queue[0].key, 'k9');
  assert.equal(state.queue[0].type, 'column.create');
  assert.equal(state.syncs, 1);
  assert.equal(state.flushes, 0);
});

test('queue writes mirror to native and load/sync reconcile outcomes first', () => {
  assert.match(appJs, /const saveOfflineQueue=q=>\{[^}]*mirrorQueuesToNative\(\);/);
  assert.match(appJs, /const savePhotoQueue=q=>\{[^}]*mirrorQueuesToNative\(\);/);
  assert.match(appJs, /const saveOfflineIdMap=m=>\{[^}]*mirrorQueuesToNative\(\);/);
  // Direct committed queue writes mirror too (page-open queueing paths).
  const qop = extract(appJs, 'async function queueOfflineItem(', '\n// Ask the browser to wake the service worker');
  assert.match(qop, /typeof mirrorQueuesToNative==='function'/);
  const qph = extract(appJs, 'async function queueColumnPhotos(', '\nlet flushingPhotos=');
  assert.match(qph, /typeof mirrorQueuesToNative==='function'/);
  // Reconcile runs before the queue is read in syncQueue and after a fresh
  // state load (before rebuildOfflineView shows optimistic rows).
  const sync = extract(appJs, 'async function syncQueue(){', '\nlet syncRetryTimer=');
  assert.ok(sync.indexOf('reconcileNativeSyncOutcomes()') < sync.indexOf('let q=offlineQueue()'));
  const load = extract(appJs, 'async function load(attempt=0){', '\nconst SUCCESS_MESSAGES=');
  assert.ok(load.indexOf('reconcileNativeSyncOutcomes()') < load.indexOf('cacheState(S)'));
  // Resume pings native liveness; background sync registration stays.
  assert.match(appJs, /nativeSyncPing/);
  assert.match(appJs, /reg\.sync\.register\('rasin-offline-sync'\)/);
});

test('android shell exposes the mirror bridge and schedules the job on pending work', () => {
  assert.match(manifest, /versionCode="8"/);
  assert.match(manifest, /versionName="3\.4"/);
  assert.match(manifest, /android:name="\.NativeSyncJob"/);
  assert.match(manifest, /android:name="\.NotificationPoller"/);
  assert.match(manifest, /android:permission="android\.permission\.BIND_JOB_SERVICE"/);
  assert.match(manifest, /fullBackupContent="@xml\/native_sync_backup"/);
  assert.match(manifest, /dataExtractionRules="@xml\/native_sync_extraction"/);
  assert.match(main, /RasinSaze\/3\.4/);
  assert.match(main, /public String mirrorSync\(String json\)/);
  assert.match(main, /public String nativeSyncOutcomes\(\)/);
  assert.match(main, /public void clearNativeSyncOutcomes\(\)/);
  assert.match(main, /public void nativeSyncPing\(\)/);
  assert.match(main, /"RasinNative"/);
  assert.match(main, /NativeSyncStore\.pendingCount\(this\) > 0/);
  assert.match(main, /NativeSyncJob\.schedule\(this\)/);
  assert.match(boot, /NativeSyncStore\.pendingCount\(context\) > 0/);
  assert.match(boot, /NativeSyncJob\.schedule\(context\)/);
  const backupXml = read('android/app/src/main/res/xml/native_sync_backup.xml');
  const extractionXml = read('android/app/src/main/res/xml/native_sync_extraction.xml');
  assert.match(backupXml, /<exclude domain="file" path="native_sync" \/>/);
  assert.match(extractionXml, /<cloud-backup>/);
  assert.match(extractionXml, /<device-transfer>/);
  assert.match(extractionXml, /<exclude domain="file" path="native_sync" \/>/);
});

test('native job replays with the WebView cookie, same keys, and no retry loop on 401', () => {
  assert.match(job, /NETWORK_TYPE_ANY/);
  assert.match(job, /setPersisted\(true\)/);
  assert.match(job, /BACKOFF_POLICY_EXPONENTIAL/);
  assert.match(job, /CookieManager\.getInstance\(\)\.getCookie/);
  assert.match(job, /"\/api\/action"/);
  assert.match(job, /"\/api\/support\/tickets"/);
  assert.match(job, /"\/api\/columns\/"/);
  assert.match(job, /setRequestProperty\("idempotency-key", idempotencyKey\)/);
  assert.match(job, /RasinSaze\/3\.4 Android/);
  assert.match(job, /SERVER_FAIL_LIMIT = 5/);
  assert.match(job, /resp\.status == 401/);
  assert.match(job, /RESULT_STOP/);
  assert.match(job, /recordSentOp/);
  assert.match(job, /recordSentPhoto/);
  assert.match(job, /recordFailedOp/);
  assert.match(job, /recordFailedPhoto/);
  // Ticket replay is skipped while a live page owns the queue (no server key).
  assert.match(job, /ticket\.create/);
  assert.match(job, /pageAliveRecently/);
  // No credential is read, stored, or written by the native side.
  assert.doesNotMatch(job, /setCookie/);
  assert.doesNotMatch(store, /getCookie|setCookie/);
  assert.match(store, /isSensitiveKey/);
  assert.match(store, /native_sync/);
  const mirrorBlock = extract(main, 'public String mirrorSync(String json)', 'public String nativeSyncOutcomes()');
  assert.doesNotMatch(mirrorBlock, /getCookie|password/i);
});

test('PWA service worker fallback is untouched and APK 3.4 is the required shell', () => {
  assert.match(swJs, /replayOfflineQueues/);
  assert.match(swJs, /rasin-offline-sync/);
  assert.match(appJs, /const REQUIRED_APK_VERSION='3\.4';/);
  assert.match(appJs, /v\[1\]<4/);
  assert.match(appJs, /rasin-saze\.apk\?v=3\.4/);
});

test('native ticket replay carries the stable idempotency key', () => {
  assert.match(job, /ticketBody\.put\("idempotencyKey", key\)/);
});

test('native replay keeps a 409 idempotency-pending item queued (retry, never park) in both ops and photos', () => {
  const helper = extract(job, 'private static boolean isIdempotencyPending', 'private static String errorMessage');
  assert.match(helper, /resp\.status != 409/);
  assert.match(helper, /IDEMPOTENCY_PENDING/);
  assert.match(helper, /در حال انجام/, 'Persian fallback kept for older servers');
  assert.doesNotMatch(helper, /bumpOpAttempts|bumpPhotoAttempts|recordFailed|removeOp|removePhoto/);
  const retryChecks = job.split('if (isIdempotencyPending(resp)) return RESULT_RETRY;').length - 1;
  assert.equal(retryChecks, 2, 'pending check exists in both replayOps and replayPhotos');
  // The pending check must win over the permanent-failure branch in each loop.
  for (const marker of ['private int replayOps', 'private int replayPhotos']) {
    const start = job.indexOf(marker);
    assert.ok(start > 0, marker + ' exists');
    const seg = job.slice(start, start + 6000);
    const pendingAt = seg.indexOf('isIdempotencyPending(resp)) return RESULT_RETRY');
    const parkAt = seg.indexOf('if (resp.status >= 400)');
    assert.ok(pendingAt > 0 && parkAt > 0 && pendingAt < parkAt, marker + ': pending retry is checked before the >=400 park branch');
  }
});
