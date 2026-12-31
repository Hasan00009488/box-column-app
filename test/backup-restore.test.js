import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash, pbkdf2Sync } from 'node:crypto';
import {
  buildRestoreSql,
  stripCredentials,
  verifyExternalPayload,
  assembleExternalBackupDir,
  resolveSeparatedPhotos,
  sha256Hex,
} from '../scripts/restore-external-backup.mjs';

// Backup hardening (local preparation, not deployed):
//  1. In-D1 snapshot() size guard: auto snapshots that overflow the D1 row
//     cap are skipped with a recorded health warning instead of silently
//     failing on INSERT; manual/pre-restore fail loudly (BACKUP_TOO_LARGE).
//  2. External KV payload excludes credential columns (password/PIN hashes).
//  3. scripts/restore-external-backup.mjs verifies + rebuilds an empty DB.

function fakeSnapshotDb(capture) {
  return {
    prepare(sql) {
      return {
        args: null,
        bind(...args) { this.args = args; return this; },
        async first() {
          if (sql.includes('FROM backup_health')) return capture.health || null;
          return null;
        },
        async run() {
          if (sql.includes('INSERT INTO backups')) capture.backups.push(this.args);
          if (sql.includes('INSERT INTO backup_health')) {
            const [at, kind, status, size, error, updated] = this.args;
            capture.health = { last_snapshot_at: at, last_snapshot_kind: kind, last_snapshot_status: status, last_snapshot_size: size, last_snapshot_error: error, updated_at: updated };
          }
          return {};
        },
      };
    },
  };
}

async function loadSnapshot({ maxChars = 1800 * 1024, nowTs = 1767225600000 } = {}) {
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const start = worker.indexOf('let backupHealthTableReady = false;');
  const endMarker = '__name(snapshot, "snapshot");';
  const end = worker.indexOf(endMarker) + endMarker.length;
  assert.ok(start > 0 && end > start, 'snapshot block not found');
  const code = worker.slice(start, end);
  const noop = async () => {};
  const factory = new Function(
    '__name', 'now', 'uid', 'all', 'TABLES', 'OPTIONAL_BACKUP_TABLES',
    'ensureSupportTicketsTable', 'ensureProjectPartsTable', 'ensureInvestmentAssetTables',
    'ensureUsernameColumn', 'ensureColumnPhotosTable',
    'BACKUP_PAYLOAD_MAX_CHARS', 'AUTO_BACKUP_THROTTLE_MS', 'httpError',
    code + '\nreturn { snapshot, getBackupHealth };'
  );
  return factory(
    (fn) => fn, () => nowTs, () => 'test-uid',
    async (env, sql) => {
      const m = /FROM (\w+)/.exec(sql);
      return structuredClone(env.__rows?.[m[1]] || []);
    },
    ['users', 'projects'], [],
    noop, noop, noop, noop, noop,
    maxChars, 5 * 60 * 1000,
    (message, status = 400, codeErr) => Object.assign(new Error(message), { status, code: codeErr })
  );
}

const bigRows = {
  users: [{ id: 'u1', email: 'owner@example.com', role: 'admin' }],
  projects: [{ id: 'p1', name: 'x'.repeat(2000) }],
  column_photos: [{ id: 'ph1', column_id: 'c1', data_base64: 'aGVsbG8=' }],
  investment_asset_photos: [],
};

test('auto snapshot over the D1 cap is skipped, recorded as too_large, never inserted', async () => {
  const { snapshot, getBackupHealth } = await loadSnapshot({ maxChars: 400 });
  const capture = { backups: [], health: null };
  const env = { DB: fakeSnapshotDb(capture), __rows: structuredClone(bigRows) };
  const result = await snapshot(env, 'auto');
  assert.equal(result, null);
  assert.equal(capture.backups.length, 0, 'no backups INSERT may be attempted');
  const health = await getBackupHealth(env);
  assert.equal(health.last_status, 'too_large');
  assert.match(health.last_error, /سقف پشتیبان داخلی/);
  assert.ok(health.last_size > 400);
});

test('manual snapshot over the cap fails loudly with BACKUP_TOO_LARGE', async () => {
  const { snapshot } = await loadSnapshot({ maxChars: 400 });
  const capture = { backups: [], health: null };
  const env = { DB: fakeSnapshotDb(capture), __rows: structuredClone(bigRows) };
  await assert.rejects(
    () => snapshot(env, 'manual'),
    (e) => e.code === 'BACKUP_TOO_LARGE' && /سقف/.test(e.message)
  );
  assert.equal(capture.backups.length, 0);
});

test('normal manual snapshot still inserts, records ok health and lists photo tables', async () => {
  const { snapshot, getBackupHealth } = await loadSnapshot({});
  const capture = { backups: [], health: null };
  const rows = {
    users: [{ id: 'u1', email: 'owner@example.com', role: 'admin' }],
    projects: [{ id: 'p1', name: 'پروژه یک' }],
    column_photos: [{ id: 'ph1', column_id: 'c1', data_base64: 'aGVsbG8=' }],
    investment_asset_photos: [{ id: 'iph1', asset_id: 'ia1', data_base64: 'aGk=' }],
  };
  const env = { DB: fakeSnapshotDb(capture), __rows: rows };
  const payload = await snapshot(env, 'manual');
  assert.equal(capture.backups.length, 1);
  const parsed = JSON.parse(payload);
  assert.equal(parsed.photos_included, true);
  assert.deepEqual(parsed.photo_tables_omitted, []);
  assert.equal(parsed.data.column_photos.length, 1);
  const health = await getBackupHealth(env);
  assert.equal(health.last_status, 'ok');
  assert.equal(health.last_error, null);
});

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
    code + '\nreturn { runExternalBackup, readExternalBackup };'
  );
  return factory((fn) => fn, () => nowTs,
    async (env, sql) => { const m = /FROM (\w+)/.exec(sql); return structuredClone(rows[m[1]] || []); },
    ['users', 'projects'], [], noop, noop, noop, noop, noop, noop, noop,
    workerBytesToBase64, workerBase64ToBytes,
    ['personal_people', 'personal_entries', 'personal_entry_history', 'finance_accounts', 'finance_categories', 'finance_transactions', 'finance_journal_entries', 'finance_journal_lines'], noop);
}

test('external KV payload excludes all credential columns (v4, photos separated)', async () => {
  const ts = Date.UTC(2026, 11, 25, 20, 45);
  const rows = {
    users: [{
      id: 'u1', email: 'owner@example.com', username: 'owner', role: 'admin', display_name: 'Owner',
      password_hash: 'LEAKED_PASSWORD_HASH', password_salt: 'LEAKED_SALT', password_iterations: 100000,
      pin_hash: 'LEAKED_PIN_HASH', pin_salt: 'LEAKED_PIN_SALT', pin_iterations: 100000, pin_updated_at: 1,
    }],
    projects: [{ id: 'p1', name: 'پروژه' }],
    column_photos: [],
    investment_asset_photos: [],
  };
  const { runExternalBackup, readExternalBackup } = await loadExternal(ts, rows);
  const kv = fakeKv();
  const env = { DB: fakeExternalDb(), BACKUP_KV: kv };
  const result = await runExternalBackup(env, 'cron', { chunkBytes: 1024 * 1024 });
  assert.equal(result.ok, true);
  const restored = await readExternalBackup(env, result.key);
  assert.ok(!restored.payload.includes('LEAKED'), 'no credential material may leave D1');
  const parsed = JSON.parse(restored.payload);
  assert.equal(parsed.version, 4);
  assert.equal(parsed.photos_separated, true);
  assert.equal(parsed.credentials_excluded, true);
  assert.deepEqual(parsed.data.personal_people, []);
  assert.deepEqual(parsed.data.finance_transactions, []);
  assert.deepEqual(Object.keys(parsed.data.users[0]).sort(), ['display_name', 'email', 'id', 'role', 'username']);
});


test('external v4 stores each photo blob once and readExternalBackup reassembles it', async () => {
  const ts = Date.UTC(2026, 11, 25, 20, 45);
  const rows = {
    users: [{ id: 'u1', email: 'owner@example.com', username: 'owner', role: 'admin' }],
    projects: [{ id: 'p1', name: 'پروژه' }],
    column_photos: [
      { id: 'ph1', column_id: 'c1', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: 'aGVsbG8=', size_bytes: 5, created_at: 1, created_by: 'u1' },
      { id: 'ph2', column_id: 'c1', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: 'aGVsbG8=', size_bytes: 5, created_at: 2, created_by: 'u1' },
      { id: 'ph3', column_id: 'c2', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: 'd29ybGQ=', size_bytes: 5, created_at: 3, created_by: 'u1' },
    ],
    investment_asset_photos: [
      { id: 'iph1', asset_id: 'ia1', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: 'aGk=', size_bytes: 2, created_at: 1, created_by: 'u1' },
      { id: 'iph2', asset_id: 'ia1', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: null, size_bytes: 0, created_at: 2, created_by: 'u1' },
    ],
  };
  const { runExternalBackup, readExternalBackup } = await loadExternal(ts, rows);
  const kv = fakeKv();
  let blobPuts = 0;
  const origPut = kv.put.bind(kv);
  kv.put = async (k, v) => { if (k.startsWith('photos/sha256/')) blobPuts += 1; return origPut(k, v); };
  const env = { DB: fakeExternalDb(), BACKUP_KV: kv };
  const result = await runExternalBackup(env, 'cron', { chunkBytes: 1024 * 1024 });
  assert.equal(result.ok, true);
  // hello (twice, deduped) + world + hi = 3 unique blobs, 12 bytes total.
  assert.equal(result.photo_blobs.unique_blobs, 3);
  assert.equal(result.photo_blobs.new_blobs, 3);
  assert.equal(result.photo_blobs.blob_bytes, 12);
  assert.equal(result.photo_blobs.photo_rows_with_data, 4);
  assert.equal(result.photo_blobs.photo_rows_without_data, 1);
  const blobKeys = [...kv.store.keys()].filter((k) => k.startsWith('photos/sha256/'));
  assert.equal(blobKeys.length, 3);
  assert.equal(blobPuts, 3);
  // Stored payload itself carries references only, never the binaries.
  const manifest = JSON.parse(kv.store.get(result.key + '/manifest.json'));
  const parts = [];
  for (let i = 0; i < manifest.chunks; i++) parts.push(Buffer.from(kv.store.get(result.key + '/part-' + String(i).padStart(4, '0'))));
  const storedText = (manifest.encoding === 'gzip' ? gunzipSync(Buffer.concat(parts)) : Buffer.concat(parts)).toString('utf8');
  const stored = JSON.parse(storedText);
  assert.equal(stored.version, 4);
  assert.equal(stored.photos_separated, true);
  assert.ok(!storedText.includes('aGVsbG8='), 'photo binary must not be copied into the payload');
  assert.equal(stored.data.column_photos[0].data_base64, undefined);
  assert.match(stored.data.column_photos[0].blob_key, /^photos\/sha256\/[0-9a-f]{64}$/);
  assert.equal(stored.data.column_photos[0].blob_key, stored.data.column_photos[1].blob_key, 'duplicate photo content shares one blob');
  // Reading reassembles a complete payload (what Settings download returns).
  const assembled = JSON.parse((await readExternalBackup(env, result.key)).payload);
  assert.deepEqual(assembled.data.column_photos.map((p) => p.data_base64), ['aGVsbG8=', 'aGVsbG8=', 'd29ybGQ=']);
  assert.equal(assembled.data.investment_asset_photos[0].data_base64, 'aGk=');
  assert.equal(assembled.data.investment_asset_photos[1].data_base64, null);
  for (const list of [assembled.data.column_photos, assembled.data.investment_asset_photos]) {
    for (const row of list) assert.equal('blob_key' in row, false);
  }
  // Next day: existing blobs are not rewritten, storage stays at 3 blobs.
  blobPuts = 0;
  const second = await loadExternal(ts + 86400000, rows);
  const env2 = { DB: fakeExternalDb(), BACKUP_KV: kv };
  const result2 = await second.runExternalBackup(env2, 'cron', { chunkBytes: 1024 * 1024 });
  assert.equal(result2.ok, true);
  assert.equal(result2.photo_blobs.unique_blobs, 3);
  assert.equal(result2.photo_blobs.new_blobs, 0);
  assert.equal(blobPuts, 0, 'unchanged photo blobs must not be re-PUT');
  assert.equal([...kv.store.keys()].filter((k) => k.startsWith('photos/sha256/')).length, 3);
  // A missing blob fails the read loudly instead of returning photo-less data.
  const helloSha = sha256Hex(Buffer.from('hello'));
  kv.store.delete('photos/sha256/' + helloSha);
  await assert.rejects(() => second.readExternalBackup(env2, result2.key), /بلاب عکس/);
});

test('restore script resolves separated photo blobs and refuses unresolved ones', async () => {
  const sha = sha256Hex(Buffer.from('hello'));
  const parsed = {
    kind: 'external-kv', version: 4, photos_separated: true, created_at: 1767225600000,
    data: {
      users: [{ id: 'u1', email: 'owner@example.com', role: 'admin' }],
      column_photos: [{ id: 'ph1', column_id: 'c1', blob_sha256: sha, blob_key: 'photos/sha256/' + sha, blob_bytes: 5 }],
    },
  };
  assert.throws(() => buildRestoreSql(parsed, { replaceConfirmed: true }), /unresolved separated photo blob/);
  const dir = await mkdtemp(path.join(tmpdir(), 'ext-photos-'));
  await assert.rejects(() => resolveSeparatedPhotos(parsed, path.join(dir, 'no-such-dir')), /missing photo blob/);
  await writeFile(path.join(dir, sha), Buffer.from('hello'));
  const resolved = await resolveSeparatedPhotos(parsed, dir);
  assert.equal(resolved.resolved, 1);
  assert.equal(resolved.parsed.data.column_photos[0].data_base64, 'aGVsbG8=');
  assert.equal(resolved.parsed.data.column_photos[0].blob_key, undefined);
  const { sql } = buildRestoreSql(resolved.parsed, { replaceConfirmed: true });
  assert.match(sql, /INSERT INTO "column_photos"/);
  assert.match(sql, /'aGVsbG8='/);
  assert.ok(!sql.includes('blob_sha256'), 'blob bookkeeping columns are not D1 columns');
  await writeFile(path.join(dir, sha), Buffer.from('bye!!'));
  await assert.rejects(() => resolveSeparatedPhotos(parsed, dir), /SHA-256 mismatch/);
});

test('restore script strips credentials, escapes SQL, resets primary PIN verifiably', () => {
  const parsed = {
    kind: 'external-kv', version: 2, created_at: 1767225600000,
    data: {
      users: [{ id: 'u1', email: 'Owner@Example.com', role: 'admin', password_hash: 'LEAKED', pin_hash: 'LEAKED2' }],
      projects: [{ id: 'p1', name: "O'Brien site" }],
    },
  };
  assert.throws(() => buildRestoreSql(parsed, {}), /replaceConfirmed/);
  const { sql, strippedCount, primaryUpdated } = buildRestoreSql(parsed, {
    replaceConfirmed: true, primaryEmail: 'owner@example.com', primaryPin: '73921', now: 1767225600000,
  });
  assert.equal(strippedCount, 2);
  assert.ok(!sql.includes('LEAKED'));
  assert.match(sql, /INSERT INTO "projects" .*VALUES \('p1','O''Brien site'\)/);
  assert.equal(primaryUpdated, true);
  const m = /pin_hash='([^']+)',pin_salt='([^']+)'/.exec(sql);
  assert.ok(m, 'PIN update present');
  const expect1 = pbkdf2Sync('pin:73921', Buffer.from(m[2], 'base64url'), 100000, 32, 'sha256').toString('base64url');
  assert.equal(m[1], expect1, 'emitted PIN hash verifies with the Worker algorithm');
  const again = stripCredentials(parsed.data);
  assert.equal(again.data.users[0].password_hash, undefined);
});

test('chunk assembly verifies SHA-256 and rejects tampered manifests', async () => {
  const payloadObj = { version: 3, kind: 'external-kv', created_at: 1, credentials_excluded: true, counts: { projects: 1 }, data: { projects: [{ id: 'p1' }] } };
  const text = JSON.stringify(payloadObj);
  const gz = gzipSync(Buffer.from(text, 'utf8'));
  const dir = await mkdtemp(path.join(tmpdir(), 'ext-backup-'));
  await writeFile(path.join(dir, 'part-0000'), gz.subarray(0, 10));
  await writeFile(path.join(dir, 'part-0001'), gz.subarray(10));
  const sha = createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
  const manifest = { version: 2, kind: 'external-kv', chunks: 2, encoding: 'gzip', sha256: sha };
  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  const assembled = await assembleExternalBackupDir(dir);
  assert.equal(assembled.parsed.data.projects[0].id, 'p1');
  assert.equal(verifyExternalPayload(text, manifest).kind, 'external-kv');
  await assert.rejects(() => assembleExternalBackupDir(dir).then(() => {
    throw new Error('unreachable');
  }).catch(async (e) => {
    await writeFile(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, sha256: '0'.repeat(64) }));
    return assembleExternalBackupDir(dir);
  }), /SHA-256 mismatch/);
});

test('wiring: primary-only health + external download, UI warning, runbook present', async () => {
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const app = await readFile('public/app.js', 'utf8');
  assert.match(worker, /const backupHealth = isPrimaryOwner\(user, env\) \? await getBackupHealth\(env\) : void 0;/);
  assert.match(worker, /url\.pathname === "\/api\/backups\/external\/download"/);
  assert.match(worker, /readExternalBackup\(env, key\)/);
  assert.match(app, /S\.backupHealth/);
  assert.match(app, /هشدار پشتیبان داخلی/);
  assert.match(app, /\/api\/backups\/external\/download/);
  const runbook = await readFile('BACKUP_RECOVERY.md', 'utf8');
  assert.match(runbook, /restore-external-backup\.mjs/);
  assert.match(runbook, /wrangler/);
});
