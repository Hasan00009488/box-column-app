import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// External backup: nightly full D1 dump (tables + photos) to a private R2
// bucket from inside the main Worker (Cron Trigger + BACKUP_R2 binding, no
// API token / ACCOUNT_ID). Status is visible only to the primary owner, and
// a missing bucket must never break the app.

async function loadExternalBackup(nowTs) {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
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
  const factory = new Function(
    '__name', 'now', 'all', 'TABLES', 'OPTIONAL_BACKUP_TABLES',
    'ensureSupportTicketsTable', 'ensureProjectPartsTable', 'ensureUsernameColumn',
    'ensurePinColumns', 'ensureLastSeenColumn', 'ensureColumnPhotosTable',
    code + '\nreturn { runExternalBackup, getExternalBackupStatus, tehranDateParts };'
  );
  return factory(
    (fn) => fn, () => nowTs, all,
    ['users', 'projects', 'phases', 'priorities', 'box_columns', 'company_payments', 'partner_payouts', 'expenses', 'attendance', 'daily_notes', 'invoices', 'invoice_columns'],
    ['support_tickets', 'project_parts'],
    noop, noop, noop, noop, noop, noop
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

test('missing R2 binding records not_enabled and never throws', async () => {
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

test('daily + monthly dump includes photos, same payload, retention prunes old keys', async () => {
  // 2026-12-31 20:45 UTC = 2027-01-01 00:15 Tehran (first of month).
  const ts = Date.UTC(2026, 11, 31, 20, 45);
  const { runExternalBackup, getExternalBackupStatus } = await loadExternalBackup(ts);
  const puts = [];
  const deletes = [];
  const env = {
    DB: fakeDb(),
    BACKUP_R2: {
      async put(key, payload, options) { puts.push({ key, payload, options }); },
      async list({ prefix }) {
        const objects = prefix.startsWith('daily')
          ? [{ key: 'daily/backup-2026-11-01.json' }, { key: 'daily/backup-2027-01-01.json' }]
          : [{ key: 'monthly/backup-2025-12.json' }, { key: 'monthly/backup-2027-01.json' }];
        return { objects, truncated: false };
      },
      async delete(keys) { deletes.push(...keys); },
    },
  };
  const result = await runExternalBackup(env, 'cron');
  assert.equal(result.ok, true);
  assert.equal(result.key, 'daily/backup-2027-01-01.json');
  assert.equal(result.monthly_key, 'monthly/backup-2027-01.json');
  assert.equal(puts.length, 2);
  assert.equal(puts[0].payload, puts[1].payload, 'monthly copy must be the same full payload, not a consumed stream');
  const parsed = JSON.parse(puts[0].payload);
  assert.equal(parsed.kind, 'external-r2');
  assert.equal(parsed.photos_included, true);
  assert.equal(parsed.data.column_photos[0].data_base64, 'aGVsbG8=');
  assert.equal(parsed.data.box_columns[0].code, 'A1');
  assert.ok(!('sessions' in parsed.data) && !('backups' in parsed.data));
  assert.match(puts[0].options.customMetadata.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(deletes.sort(), ['daily/backup-2026-11-01.json', 'monthly/backup-2025-12.json']);
  const status = await getExternalBackupStatus(env);
  assert.equal(status.enabled, true);
  assert.equal(status.status, 'ok');
  assert.equal(status.last_success_at, ts);
  assert.equal(status.last_key, 'daily/backup-2027-01-01.json');
  assert.ok(status.last_size > 0);
});

test('R2 failure is recorded as error status, not thrown', async () => {
  const ts = Date.UTC(2026, 11, 25, 20, 45);
  const { runExternalBackup, getExternalBackupStatus } = await loadExternalBackup(ts);
  const env = {
    DB: fakeDb(),
    BACKUP_R2: {
      async put() { throw new Error('bucket unavailable'); },
      async list() { return { objects: [], truncated: false }; },
      async delete() {},
    },
  };
  const result = await runExternalBackup(env, 'manual');
  assert.equal(result.ok, false);
  assert.equal(result.enabled, true);
  const status = await getExternalBackupStatus(env);
  assert.equal(status.status, 'error');
  assert.match(status.last_error, /bucket unavailable/);
});

test('wiring: cron + R2 binding, primary-owner gate, scheduled handler, settings UI', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const app = await readFile('public/app.js', 'utf8');
  const wrangler = await readFile('wrangler.toml', 'utf8');
  assert.match(wrangler, /\[triggers\]\s*\ncrons = \["45 20 \* \* \*"\]/);
  assert.match(wrangler, /\[\[r2_buckets\]\]\s*\nbinding = "BACKUP_R2"\s*\nbucket_name = "box-column-backups"/);
  assert.doesNotMatch(wrangler, /ACCOUNT_ID|API_TOKEN/);
  // Status only for the primary owner in the API payload.
  assert.match(worker, /const externalBackup = isPrimaryOwner\(user, env\) \? await getExternalBackupStatus\(env\) : void 0;/);
  assert.match(worker, /\.\.\.\(externalBackup \? \{ externalBackup \} : \{\}\)/);
  // Manual run only for the primary owner.
  assert.match(worker, /case "backup\.r2Run": \{\s*\n\s*if \(!isPrimaryOwner\(user, env\)\) throw httpError/);
  // Cron entry points on both the inner worker and the exported wrapper.
  assert.match(worker, /var worker_default = \{\s*\n\s*async scheduled\(controller, env, ctx\)/);
  assert.match(worker, /var worker_secure = \{\s*\n\s*async scheduled\(controller, env, ctx\) \{\s*\n\s*return worker_default\.scheduled/);
  // Settings UI renders only when the server sent the field (primary owner).
  assert.match(app, /S\.externalBackup\?/);
  assert.match(app, /پشتیبان بیرونی \(R2\)/);
  assert.match(app, /فعال نشده/);
  assert.match(app, /uiBackupR2Run\(\)\{ action\('backup\.r2Run'/);
});
