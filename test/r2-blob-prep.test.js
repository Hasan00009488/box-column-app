import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, mkdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  buildGcReport,
  selectRetainedPayloads,
  collectReferencedBlobShas,
} from '../scripts/gc-photo-blobs-dry-run.mjs';

// Item 11 preparation only: R2 blob backend behind a flag whose default is
// the current KV behaviour. No R2 is activated, no blob is ever removed,
// and wrangler.toml must carry no active R2 binding.

function fakeExternalDb() {
  const state = { row: null };
  return {
    state,
    prepare(sql) {
      return {
        bind(...args) { this.args = args; return this; },
        async run() {
          if (sql.includes('INSERT INTO external_backup_status')) {
            const [last_run_at, last_success_at, last_status, last_error, last_key, last_size, last_trigger] = this.args;
            state.row = { last_run_at, last_success_at, last_status, last_error, last_key, last_size, last_trigger };
          }
          return {};
        },
        async first() { return state.row; },
      };
    },
  };
}

function fakeKv() {
  const store = new Map();
  return {
    store,
    async put(k, v) { store.set(k, v); },
    async get(k, opts) {
      const v = store.get(k);
      if (v === undefined) return null;
      if (opts?.type === 'arrayBuffer') return v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : new TextEncoder().encode(String(v)).buffer;
      return typeof v === 'string' ? v : new TextDecoder().decode(v);
    },
    async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
    async delete(k) { store.delete(k); },
  };
}

function fakeR2() {
  const store = new Map();
  return {
    store,
    async put(k, v) { store.set(k, v instanceof Uint8Array ? v : new TextEncoder().encode(String(v))); },
    async get(k) {
      const v = store.get(k);
      if (v === undefined) return null;
      return { arrayBuffer: async () => v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) };
    },
  };
}

async function loadExternal(nowTs, rows) {
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const start = worker.indexOf('// --- External backup');
  const endMarker = '__name(runExternalBackup, "runExternalBackup");';
  const end = worker.indexOf(endMarker) + endMarker.length;
  assert.ok(start > 0 && end > start, 'external backup block not found');
  const code = worker.slice(start, end);
  const noop = async () => {};
  const workerBytesToBase64 = (bytes) => Buffer.from(bytes).toString('base64');
  const workerBase64ToBytes = (b64) => {
    const clean = String(b64 || '').replace(/\s+/g, '');
    return { bytes: Uint8Array.from(Buffer.from(clean, 'base64')), clean };
  };
  const factory = new Function(
    '__name', 'now', 'all', 'TABLES', 'OPTIONAL_BACKUP_TABLES',
    'ensureSupportTicketsTable', 'ensureProjectPartsTable', 'ensureUsernameColumn',
    'ensurePinColumns', 'ensureLastSeenColumn', 'ensureColumnPhotosTable', 'ensureInvestmentAssetTables',
    'bytesToBase64', 'base64ToBytes', 'PERSONAL_BACKUP_TABLES', 'ensurePersonalLedgerTables',
    code + '\nreturn { runExternalBackup, readExternalBackup, getExternalBackupStatus, photoBlobBackend, backupBlobR2Bound, getPhotoBlobBytes };'
  );
  return factory((fn) => fn, () => nowTs,
    async (env, sql) => { const m = /FROM (\w+)/.exec(sql); return structuredClone(rows[m[1]] || []); },
    ['users', 'projects'], [], noop, noop, noop, noop, noop, noop, noop,
    workerBytesToBase64, workerBase64ToBytes,
    ['personal_people', 'personal_entries', 'personal_entry_history', 'finance_accounts', 'finance_categories', 'finance_transactions', 'finance_journal_entries', 'finance_journal_lines'], noop);
}

const ROWS = {
  users: [{ id: 'u1', email: 'owner@example.com', username: 'owner', role: 'admin' }],
  projects: [{ id: 'p1', name: 'پروژه' }],
  column_photos: [
    { id: 'ph1', column_id: 'c1', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: 'aGVsbG8=', size_bytes: 5, created_at: 1, created_by: 'u1' },
    { id: 'ph2', column_id: 'c1', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: 'd29ybGQ=', size_bytes: 5, created_at: 2, created_by: 'u1' },
  ],
  investment_asset_photos: [],
};
const TS = Date.UTC(2026, 11, 25, 20, 45);
const HELLO_SHA = createHash('sha256').update('hello').digest('hex');

test('default backend is KV and stays KV when the r2 flag has no binding', async () => {
  const { photoBlobBackend, backupBlobR2Bound, runExternalBackup } = await loadExternal(TS, ROWS);
  const kv = fakeKv();
  const plain = { DB: fakeExternalDb(), BACKUP_KV: kv };
  assert.equal(photoBlobBackend(plain), 'kv');
  assert.equal(backupBlobR2Bound(plain), false);
  const flaggedNoBinding = { DB: fakeExternalDb(), BACKUP_KV: kv, PHOTO_BLOB_BACKEND: 'r2' };
  assert.equal(photoBlobBackend(flaggedNoBinding), 'kv', 'r2 flag without a binding must fall back to KV');
  const result = await runExternalBackup(flaggedNoBinding, 'cron', { chunkBytes: 1024 * 1024 });
  assert.equal(result.ok, true);
  assert.equal(result.photo_blobs.unique_blobs, 2);
  const blobKeys = [...kv.store.keys()].filter((k) => k.startsWith('photos/sha256/'));
  assert.equal(blobKeys.length, 2, 'new blobs must land in KV by default');
});

test('r2 flag with a binding writes new blobs to R2; KV keeps only payload chunks', async () => {
  const { photoBlobBackend, backupBlobR2Bound, runExternalBackup, readExternalBackup } = await loadExternal(TS, ROWS);
  const kv = fakeKv();
  const r2 = fakeR2();
  const env = { DB: fakeExternalDb(), BACKUP_KV: kv, BACKUP_PHOTOS_R2: r2, PHOTO_BLOB_BACKEND: 'r2' };
  assert.equal(backupBlobR2Bound(env), true);
  assert.equal(photoBlobBackend(env), 'r2');
  const result = await runExternalBackup(env, 'cron', { chunkBytes: 1024 * 1024 });
  assert.equal(result.ok, true);
  assert.equal([...r2.store.keys()].filter((k) => k.startsWith('photos/sha256/')).length, 2);
  assert.equal([...kv.store.keys()].filter((k) => k.startsWith('photos/sha256/')).length, 0, 'no blob may be written to KV in r2 mode');
  assert.ok([...kv.store.keys()].some((k) => k.startsWith('daily/backup-')), 'payload chunks stay in KV');
  const assembled = JSON.parse((await readExternalBackup(env, result.key)).payload);
  assert.deepEqual(assembled.data.column_photos.map((p) => p.data_base64), ['aGVsbG8=', 'd29ybGQ=']);
});

test('dual-read: in r2 mode a blob missing from R2 falls back to its KV copy', async () => {
  const { runExternalBackup, readExternalBackup, getPhotoBlobBytes } = await loadExternal(TS, ROWS);
  const kv = fakeKv();
  const r2 = fakeR2();
  const env = { DB: fakeExternalDb(), BACKUP_KV: kv, BACKUP_PHOTOS_R2: r2, PHOTO_BLOB_BACKEND: 'r2' };
  const result = await runExternalBackup(env, 'cron', { chunkBytes: 1024 * 1024 });
  assert.equal(result.ok, true);
  // Transition state: R2 copy gone, KV copy still present.
  r2.store.delete('photos/sha256/' + HELLO_SHA);
  kv.store.set('photos/sha256/' + HELLO_SHA, new TextEncoder().encode('hello'));
  const bytes = await getPhotoBlobBytes(env, 'photos/sha256/' + HELLO_SHA);
  assert.equal(new TextDecoder().decode(bytes), 'hello');
  const assembled = JSON.parse((await readExternalBackup(env, result.key)).payload);
  assert.deepEqual(assembled.data.column_photos.map((p) => p.data_base64), ['aGVsbG8=', 'd29ybGQ=']);
});

test('external backup status exposes the blob backend without changing defaults', async () => {
  const { getExternalBackupStatus } = await loadExternal(TS, ROWS);
  const kv = fakeKv();
  const plain = await getExternalBackupStatus({ DB: fakeExternalDb(), BACKUP_KV: kv });
  assert.equal(plain.photo_blob_backend, 'kv');
  assert.equal(plain.photo_blob_r2_bound, false);
  const flagged = await getExternalBackupStatus({ DB: fakeExternalDb(), BACKUP_KV: kv, BACKUP_PHOTOS_R2: fakeR2(), PHOTO_BLOB_BACKEND: 'r2' });
  assert.equal(flagged.photo_blob_backend, 'r2');
  assert.equal(flagged.photo_blob_r2_bound, true);
});

test('GC retention windows match the nightly prune (30 daily / 12 monthly, conservative undated)', () => {
  const names = [
    'backup-2027-01-30.json', // today, retained
    'backup-2027-01-01.json', // oldest retained daily (today-29)
    'backup-2026-12-31.json', // expired daily
    'backup-2026-02.json', // oldest retained monthly for 2027-01
    'backup-2026-01.json', // expired monthly
    'payload.json', // undated -> retained, always
  ].map((name) => ({ name, parsed: { data: { column_photos: [], investment_asset_photos: [] } } }));
  const { retained, expired, dailyCutoff, monthlyCutoff } = selectRetainedPayloads(names, { today: '2027-01-30' });
  assert.equal(dailyCutoff, '2027-01-01');
  assert.equal(monthlyCutoff, '2026-02');
  assert.deepEqual(retained.map((x) => x.name), ['backup-2027-01-30.json', 'backup-2027-01-01.json', 'backup-2026-02.json', 'payload.json']);
  assert.deepEqual(expired.map((x) => x.name), ['backup-2026-12-31.json', 'backup-2026-01.json']);
});

test('GC dry-run report lists exactly the unreferenced blobs and computes referenced shas from rows', () => {
  const shaOf = (s) => createHash('sha256').update(s).digest('hex');
  const a = shaOf('a'), b = shaOf('b'), c = shaOf('c');
  const payloads = [{
    name: 'backup-2027-01-30.json',
    parsed: { version: 4, data: {
      column_photos: [{ id: 'p1', blob_sha256: a, blob_key: 'photos/sha256/' + a }],
      investment_asset_photos: [{ id: 'p2', data_base64: Buffer.from('b').toString('base64') }],
    } },
  }];
  assert.deepEqual([...collectReferencedBlobShas(payloads)].sort(), [a, b].sort());
  const report = buildGcReport({
    payloads,
    blobs: [{ sha256: a, size: 5 }, { sha256: b, size: 7 }, { sha256: c, size: 9 }],
    today: '2027-01-30',
  });
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.removes_nothing, true);
  assert.deepEqual(report.orphan_blobs, [{ sha256: c, size: 9 }]);
  assert.equal(report.orphan_bytes, 9);
  assert.deepEqual(report.missing_referenced_blobs, []);
});

test('GC dry-run CLI reports orphans on a local fixture and leaves every file in place', async () => {
  const shaOf = (s) => createHash('sha256').update(s).digest('hex');
  const keepDaily = shaOf('keep-daily'), keepMonthly = shaOf('keep-monthly'), keepUndated = shaOf('keep-undated');
  const expiredOnly = shaOf('expired-only'), neverRef = shaOf('never-referenced');
  const dir = await mkdtemp(path.join(tmpdir(), 'rasin-gc-'));
  const payloadDir = path.join(dir, 'payloads');
  const blobDir = path.join(dir, 'blobs');
  await mkdir(payloadDir);
  await mkdir(blobDir);
  const payload = (shas) => JSON.stringify({ version: 4, data: {
    column_photos: shas.map((sha256, i) => ({ id: 'p' + i, blob_sha256: sha256, blob_key: 'photos/sha256/' + sha256, blob_bytes: 3 })),
    investment_asset_photos: [],
  } });
  await writeFile(path.join(payloadDir, 'backup-2027-01-30.json'), payload([keepDaily]));
  await writeFile(path.join(payloadDir, 'backup-2026-12.json'), payload([keepMonthly]));
  await writeFile(path.join(payloadDir, 'backup-2026-12-20.json'), payload([expiredOnly]));
  await writeFile(path.join(payloadDir, 'payload.json'), payload([keepUndated]));
  for (const sha of [keepDaily, keepMonthly, keepUndated, expiredOnly, neverRef]) {
    await writeFile(path.join(blobDir, sha), 'xyz');
  }
  const out = execFileSync('node', [
    'scripts/gc-photo-blobs-dry-run.mjs',
    '--payloads-dir', payloadDir, '--blobs-dir', blobDir, '--today', '2027-01-30',
  ], { encoding: 'utf8' });
  const report = JSON.parse(out);
  assert.equal(report.mode, 'dry-run');
  assert.deepEqual(report.orphan_blobs.map((o) => o.sha256).sort(), [expiredOnly, neverRef].sort());
  assert.deepEqual(report.retained_payloads, ['backup-2026-12.json', 'backup-2027-01-30.json', 'payload.json']);
  assert.deepEqual(report.expired_payloads, ['backup-2026-12-20.json']);
  // Nothing was removed: every fixture file still exists afterwards.
  for (const sha of [keepDaily, keepMonthly, keepUndated, expiredOnly, neverRef]) {
    await access(path.join(blobDir, sha));
  }
  await access(path.join(payloadDir, 'backup-2026-12-20.json'));
});

test('prep is inert: no active R2 binding or backend var, GC script cannot remove or call out, doc covers the plan', async () => {
  const [wrangler, gcSource, doc] = await Promise.all([
    readFile('wrangler.toml', 'utf8'),
    readFile('scripts/gc-photo-blobs-dry-run.mjs', 'utf8'),
    readFile('BACKUP_R2_MIGRATION.md', 'utf8'),
  ]);
  assert.doesNotMatch(wrangler, /^\[\[r2_buckets\]\]/m, 'no active r2_buckets binding may ship in this commit');
  assert.doesNotMatch(wrangler, /^PHOTO_BLOB_BACKEND\s*=/m, 'backend var must stay commented/absent (default KV)');
  assert.match(wrangler, /# binding = "BACKUP_PHOTOS_R2"/, 'commented future binding guidance stays');
  assert.doesNotMatch(gcSource, /delete|unlink|wrangler|fetch\s*\(|rmSync|https?:\/\//i, 'GC script must be local and removal-free');
  for (const needle of ['photos/sha256/', 'dual-read', 'SHA-256', 'rollback', 'BACKUP_PHOTOS_R2', 'PHOTO_BLOB_BACKEND', '۳۰', '۱۲']) {
    assert.ok(doc.includes(needle), `migration doc must mention ${needle}`);
  }
});
