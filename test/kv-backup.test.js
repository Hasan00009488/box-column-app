import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// External backup: nightly full D1 dump (tables + photos) to Workers KV,
// which is in the Workers Free plan and needs no payment method (unlike R2
// activation). Payload is gzipped and chunked under the 25 MiB KV value cap
// with a SHA-256 manifest for verified restore. Status/manual run are
// primary-owner only; a missing binding must never break the app.

async function loadExternalBackup(nowTs) {
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const start = worker.indexOf('// --- External backup');
  const endMarker = '__name(runExternalBackup, "runExternalBackup");';
  const end = worker.indexOf(endMarker) + endMarker.length;
  assert.ok(start > 0 && end > start, 'external backup block not found');
  const code = worker.slice(start, end);
  const rows = {
    users: [{ id: 'u1', email: 'owner@example.com' }],
    projects: [{ id: 'p1', name: 'پروژه' }],
    box_columns: [{ id: 'c1', code: 'A1' }],
    column_photos: [{ id: 'ph1', column_id: 'c1', storage_type: 'd1', r2_key: null, mime_type: 'image/jpeg', data_base64: 'aGVsbG8=', size_bytes: 5, created_at: '1', created_by: 'owner@example.com' }],
  };
  const all = async (env, sql) => {
    const m = /FROM (\w+)/.exec(sql);
    return rows[m[1]] || [];
  };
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
    code + '\nreturn { runExternalBackup, readExternalBackup, getExternalBackupStatus, tehranDateParts };'
  );
  return factory(
    (fn) => fn, () => nowTs, all,
    ['users', 'projects', 'phases', 'priorities', 'box_columns', 'company_payments', 'partner_payouts', 'expenses', 'attendance', 'daily_notes', 'invoices', 'invoice_columns'],
    ['support_tickets', 'project_parts', 'investment_assets', 'investment_asset_partner_txns', 'investment_asset_expenses'],
    noop, noop, noop, noop, noop, noop, noop,
    workerBytesToBase64, workerBase64ToBytes,
    ['personal_people', 'personal_entries', 'personal_entry_history', 'finance_accounts', 'finance_categories', 'finance_transactions', 'finance_journal_entries', 'finance_journal_lines'], noop
  );
}

function fakeDb() {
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

function fakeKv(seed = {}) {
  const store = new Map(Object.entries(seed));
  return {
    store,
    async put(key, value) { store.set(key, value); },
    async get(key, opts) {
      const value = store.get(key);
      if (value === undefined) return null;
      if (opts && opts.type === 'arrayBuffer') {
        return value instanceof Uint8Array ? value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) : new TextEncoder().encode(String(value)).buffer;
      }
      return typeof value === 'string' ? value : new TextDecoder().decode(value);
    },
    async list({ prefix }) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
    },
    async delete(key) { store.delete(key); },
  };
}

test('missing KV binding records not_enabled and never throws', async () => {
  const ts = Date.UTC(2026, 11, 25, 20, 45);
  const { runExternalBackup, getExternalBackupStatus } = await loadExternalBackup(ts);
  const env = { DB: fakeDb() };
  const result = await runExternalBackup(env, 'cron');
  assert.equal(result.ok, false);
  assert.equal(result.enabled, false);
  const status = await getExternalBackupStatus(env);
  assert.equal(status.enabled, false);
  assert.equal(status.status, 'not_enabled');
  assert.match(status.last_error, /فعال نشده/);
});

test('daily + monthly chunked dump includes photos, verified restore, retention prunes old keys', async () => {
  // 2026-12-31 20:45 UTC = 2027-01-01 00:15 Tehran (first of month).
  const ts = Date.UTC(2026, 11, 31, 20, 45);
  const { runExternalBackup, readExternalBackup, getExternalBackupStatus } = await loadExternalBackup(ts);
  const kv = fakeKv({
    'daily/backup-2026-11-01/manifest.json': '{}',
    'daily/backup-2026-11-01/part-0000': new Uint8Array([1]),
    'monthly/backup-2025-12/manifest.json': '{}',
    'monthly/backup-2025-12/part-0000': new Uint8Array([2]),
  });
  const env = { DB: fakeDb(), BACKUP_KV: kv };
  // Tiny chunk size forces multi-chunk storage in the test.
  const result = await runExternalBackup(env, 'cron', { chunkBytes: 64 });
  assert.equal(result.ok, true);
  assert.equal(result.key, 'daily/backup-2027-01-01');
  assert.equal(result.monthly_key, 'monthly/backup-2027-01');
  const manifest = JSON.parse(kv.store.get('daily/backup-2027-01-01/manifest.json'));
  assert.equal(manifest.kind, 'external-kv');
  assert.ok(manifest.chunks > 1, 'payload must be chunked');
  assert.match(manifest.sha256, /^[0-9a-f]{64}$/);
  const restored = await readExternalBackup(env, 'daily/backup-2027-01-01');
  const parsed = JSON.parse(restored.payload);
  assert.equal(parsed.kind, 'external-kv');
  assert.equal(parsed.photos_included, true);
  assert.equal(parsed.data.column_photos[0].data_base64, 'aGVsbG8=');
  assert.equal(parsed.data.box_columns[0].code, 'A1');
  assert.ok(!('sessions' in parsed.data) && !('backups' in parsed.data));
  assert.deepEqual(parsed.data.personal_people, [], 'personal tables ride along in the external dump');
  assert.deepEqual(parsed.data.finance_journal_lines, []);
  assert.ok(!('personal_backups' in parsed.data), 'the snapshot store itself is excluded');
  const monthly = await readExternalBackup(env, 'monthly/backup-2027-01');
  assert.equal(monthly.payload, restored.payload, 'monthly copy must be the same full payload');
  assert.ok(!kv.store.has('daily/backup-2026-11-01/manifest.json'), 'stale daily pruned');
  assert.ok(!kv.store.has('monthly/backup-2025-12/manifest.json'), 'stale monthly pruned');
  const status = await getExternalBackupStatus(env);
  assert.equal(status.enabled, true);
  assert.equal(status.status, 'ok');
  assert.equal(status.last_success_at, ts);
  assert.equal(status.last_key, 'daily/backup-2027-01-01');
  assert.ok(status.last_size > 0);
});

test('KV failure is recorded as error status, not thrown', async () => {
  const ts = Date.UTC(2026, 11, 25, 20, 45);
  const { runExternalBackup, getExternalBackupStatus } = await loadExternalBackup(ts);
  const env = {
    DB: fakeDb(),
    BACKUP_KV: {
      async put() { throw new Error('kv unavailable'); },
      async get() { return null; },
      async list() { return { keys: [], list_complete: true }; },
      async delete() {},
    },
  };
  const result = await runExternalBackup(env, 'manual');
  assert.equal(result.ok, false);
  assert.equal(result.enabled, true);
  const status = await getExternalBackupStatus(env);
  assert.equal(status.status, 'error');
  assert.match(status.last_error, /kv unavailable/);
});

test('wiring: cron + KV binding without id or R2, primary-owner gate, scheduled handler, settings UI', async () => {
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const app = await readFile('public/app.js', 'utf8');
  const wrangler = await readFile('wrangler.toml', 'utf8');
  assert.match(wrangler, /\[triggers\]\s*\ncrons = \["45 20 \* \* \*"\]/);
  assert.match(wrangler, /\[\[kv_namespaces\]\]\s*\nbinding = "BACKUP_KV"/);
  // No ACTIVE R2 binding may ship (commented future-migration guidance in
  // wrangler.toml is inert text and stays allowed; see BACKUP_R2_MIGRATION.md).
  assert.doesNotMatch(wrangler, /^\[\[r2_buckets\]\]/m);
  assert.doesNotMatch(wrangler, /^binding\s*=\s*"[^"]*_R2"/m);
  assert.doesNotMatch(wrangler, /box-column-backups|ACCOUNT_ID|API_TOKEN/);
  assert.doesNotMatch(worker, /env\.BACKUP_R2/);
  // Status only for the primary owner in the API payload.
  assert.match(worker, /const externalBackup = isPrimaryOwner\(user, env\) \? await getExternalBackupStatus\(env\) : void 0;/);
  assert.match(worker, /\.\.\.\(externalBackup \? \{ externalBackup \} : \{\}\)/);
  // Manual run only for the primary owner.
  assert.match(worker, /case "backup\.externalRun":\s*\n\s*case "backup\.r2Run": \{\s*\n\s*if \(!isPrimaryOwner\(user, env\)\) throw httpError/);
  // Cron entry points on both the inner worker and the exported wrapper.
  assert.match(worker, /var worker_default = \{\s*\n\s*async scheduled\(controller, env, ctx\)/);
  assert.match(worker, /var worker_secure = \{\s*\n\s*async scheduled\(controller, env, ctx\) \{\s*\n\s*return worker_default\.scheduled/);
  // Settings UI renders only when the server sent the field (primary owner).
  assert.match(app, /S\.externalBackup\?/);
  assert.match(app, /پشتیبان بیرونی رایگان \(Workers KV\)/);
  assert.match(app, /فعال نشده/);
  assert.match(app, /uiBackupR2Run\(\)\{ action\('backup\.externalRun'/);
});
