import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker from '../src/worker.js';
import { createMemoryDb } from './memory-d1.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://boxcolumnapp.dpdns.org';

function cookieFrom(res) {
  const raw = res.headers.get('set-cookie') || '';
  const m = /__Host-box-session=([^;]+)/.exec(raw);
  return m ? '__Host-box-session=' + m[1] : '';
}

async function boot() {
  const db = createMemoryDb();
  for (const name of (await readdir(path.join(root, 'migrations'))).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(await readFile(path.join(root, 'migrations', name), 'utf8'));
  }
  const kvStore = new Map();
  const env = {
    DB: db,
    BACKUP_KV: {
      async put(k, v) { kvStore.set(k, v); },
      async get(k) { return kvStore.get(k) ?? null; }
    },
    ASSETS: {
      fetch: async (req) => {
        const u = new URL(req.url);
        if (u.pathname.startsWith('/__personal/')) return new Response('/* personal bundle */', { status: 200 });
        return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
      }
    },
    ADMIN_EMAIL: 'hasan@rasin.test',
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false'
  };

  const call = async (urlPath, { method = 'GET', cookie = '', body = undefined } = {}) => {
    const headers = { 'x-box-app': '1' };
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET' && method !== 'HEAD') {
      headers.origin = ORIGIN;
      headers['content-type'] = 'application/json';
    }
    const res = await worker.fetch(new Request(ORIGIN + urlPath, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    }), env, { waitUntil() {} });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text();
    return { status: res.status, headers: res.headers, data };
  };

  // Setup primary owner admin
  const setup = await call('/api/auth/setup', {
    method: 'POST',
    body: { email: 'hasan@rasin.test', password: 'StrongOwnerPassword123!' }
  });
  assert.equal(setup.status, 200);
  const ownerCookie = cookieFrom(setup);
  const ownerRow = await db.prepare('SELECT * FROM users WHERE email=?').bind('hasan@rasin.test').first();

  const { hashPassword } = await import(pathToFileURL(path.join(root, 'src', 'auth.js')).href);
  const mkUser = async (id, email, display_name, role, partner_slot) => {
    const ts = Date.now();
    const h = await hashPassword('StrongOtherPassword123!');
    await db.prepare(
      'INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,0,?,?)'
    ).bind(id, email, display_name, role, partner_slot, h.password_hash, h.password_salt, h.password_iterations, ts, ts).run();
    const l = await call('/api/auth/login', { method: 'POST', body: { email, password: 'StrongOtherPassword123!' } });
    assert.equal(l.status, 200);
    return cookieFrom(l);
  };

  // Second admin (role = admin, NOT primary owner) + normal viewer
  const secondAdminCookie = await mkUser('u-admin2', 'amin@rasin.test', 'امین', 'admin', 2);
  const viewerCookie = await mkUser('u-viewer', 'akbar@rasin.test', 'اکبر', 'viewer', 3);

  return { db, env, kvStore, call, ownerCookie, ownerRow, secondAdminCookie, viewerCookie };
}

test('Security: only primary owner accesses /api/personal/* and /__personal/*; second admin & viewer blocked', async () => {
  const { call, ownerCookie, secondAdminCookie, viewerCookie } = await boot();

  for (const p of ['/api/personal/summary', '/api/personal/report', '/api/personal/report.csv', '/api/personal/backups', '/api/personal/backup']) {
    assert.equal((await call(p)).status, 401, 'unauth ' + p);
    const rAdmin2 = await call(p, { cookie: secondAdminCookie });
    assert.equal(rAdmin2.status, 403, 'second admin blocked on ' + p);
    assert.equal(rAdmin2.data.code, 'PRIMARY_OWNER_ONLY');
    assert.match(rAdmin2.headers.get('cache-control') || '', /private.*no-store/);

    const rViewer = await call(p, { cookie: viewerCookie });
    assert.equal(rViewer.status, 403, 'viewer blocked on ' + p);

    const rOwner = await call(p, { cookie: ownerCookie });
    assert.equal(rOwner.status, 200, 'owner allowed on ' + p);
    assert.match(rOwner.headers.get('cache-control') || '', /private.*no-store/);
  }

  // Static personal bundle served ONLY to primary owner
  for (const asset of ['/__personal/personal.js', '/__personal/personal.css']) {
    assert.equal((await call(asset)).status, 403, 'unauth ' + asset);
    assert.equal((await call(asset, { cookie: secondAdminCookie })).status, 403, 'second admin ' + asset);
    assert.equal((await call(asset, { cookie: viewerCookie })).status, 403, 'viewer ' + asset);
    const rOwner = await call(asset, { cookie: ownerCookie });
    assert.equal(rOwner.status, 200, 'owner ' + asset);
    assert.match(rOwner.headers.get('cache-control') || '', /private.*no-store/);
  }
});

test('Security: second admin cannot alter primary owner account (username, PIN, password, sessions, restore)', async () => {
  const { db, call, ownerCookie, ownerRow, secondAdminCookie } = await boot();

  // 1. user.update on primary owner by second admin -> 403
  const rUpd = await call('/api/action', {
    method: 'POST',
    cookie: secondAdminCookie,
    body: { type: 'user.update', payload: { id: ownerRow.id, username: 'hijacked', display_name: 'هک' } }
  });
  assert.equal(rUpd.status, 403);

  // 2. admin-set-pin on primary owner by second admin -> 403
  const rPin = await call('/api/auth/admin-set-pin', {
    method: 'POST',
    cookie: secondAdminCookie,
    body: { userId: ownerRow.id, pin: '48291' }
  });
  assert.equal(rPin.status, 403);

  // 2b. admin-set-pin on another non-primary user by second admin -> 403; on himself -> 200
  const rPinOther = await call('/api/auth/admin-set-pin', {
    method: 'POST',
    cookie: secondAdminCookie,
    body: { userId: 'u-viewer', pin: '48291' }
  });
  assert.equal(rPinOther.status, 403, 'second admin must not set PIN for another user');
  const rPinSelf = await call('/api/auth/admin-set-pin', {
    method: 'POST',
    cookie: secondAdminCookie,
    body: { userId: 'u-admin2', pin: '48291' }
  });
  assert.equal(rPinSelf.status, 200, 'second admin may still set his own PIN');

  // 3. user.resetPassword on primary owner by second admin -> 409
  const rPwd = await call('/api/action', {
    method: 'POST',
    cookie: secondAdminCookie,
    body: { type: 'user.resetPassword', payload: { id: ownerRow.id, password: 'NewHijackPassword123!' } }
  });
  assert.equal(rPwd.status, 409);

  // 4. session.revokeUser on primary owner by second admin -> 403
  const rRev = await call('/api/action', {
    method: 'POST',
    cookie: secondAdminCookie,
    body: { type: 'session.revokeUser', payload: { user_id: ownerRow.id } }
  });
  assert.equal(rRev.status, 403);

  // 5. Internal backup create/restore/download are primary-owner only; second admin is blocked and personal data stays intact
  await call('/api/personal/entries', {
    method: 'POST',
    cookie: ownerCookie,
    body: { person_name: 'مشتری خصوصی', kind: 'receivable', amount: 7_000_000, entry_date: '1405-10-01' }
  });
  const rCreate2 = await call('/api/action', { method: 'POST', cookie: secondAdminCookie, body: { type: 'backup.create', payload: {} } });
  assert.equal(rCreate2.status, 403, 'second admin must not create an internal backup');
  const rCreate = await call('/api/action', { method: 'POST', cookie: ownerCookie, body: { type: 'backup.create', payload: {} } });
  assert.equal(rCreate.status, 200, 'primary owner creates an internal backup');
  const bRow = await db.prepare('SELECT id, payload FROM backups ORDER BY created_at DESC').first();
  assert.ok(!bRow.payload.includes('personal_people'), 'general backup must NOT contain personal_people');
  assert.ok(!bRow.payload.includes('مشتری خصوصی'), 'general backup must NOT contain personal data');

  const rRestore = await call('/api/action', {
    method: 'POST',
    cookie: secondAdminCookie,
    body: { type: 'backup.restore', payload: { id: bRow.id } }
  });
  assert.equal(rRestore.status, 403, 'second admin must not restore an internal backup');
  const state2 = await call('/api/state', { cookie: secondAdminCookie });
  assert.equal(state2.status, 200);
  assert.equal((state2.data.backups || []).length, 0, 'second admin must not see internal backups in state');
  const rDl = await call('/api/backups/' + bRow.id + '/download', { cookie: secondAdminCookie });
  assert.equal(rDl.status, 403, 'second admin must not download an internal backup');
  const state1 = await call('/api/state', { cookie: ownerCookie });
  assert.ok((state1.data.backups || []).length > 0, 'primary owner still sees internal backups');

  // Primary owner session is STILL alive and personal ledger data is STILL intact!
  const stillAlive = await call('/api/personal/summary', { cookie: ownerCookie });
  assert.equal(stillAlive.status, 200);
  assert.equal(stillAlive.data.totals.total_receivables, 7_000_000);
});

test('Personal Ledger: free-form person, Arabic ي/ك duplicate prevention, rename, edit/soft-delete history, idempotency, zero leakage, CSV & private backup/restore', async () => {
  const { db, kvStore, call, ownerCookie } = await boot();

  // 1. Free-form person created automatically on entry save (with Arabic ي/ك and extra spaces)
  const e1 = await call('/api/personal/entries', {
    method: 'POST',
    cookie: ownerCookie,
    body: {
      person_name: '  علي   كريمي  ',
      kind: 'receivable',
      amount: 10_000_000,
      entry_date: '1405-09-01',
      due_date: '1405-09-15',
      note: '=SUM(A1:A2) قرض دستی',
      idempotency_key: 'pl-key-1'
    }
  });
  assert.equal(e1.status, 201);
  assert.equal(e1.data.person.name, 'علی کریمی');

  // Idempotent replay returns same entry without duplicating
  const e1Dup = await call('/api/personal/entries', {
    method: 'POST',
    cookie: ownerCookie,
    body: {
      person_name: 'علی کریمی',
      kind: 'receivable',
      amount: 10_000_000,
      entry_date: '1405-09-01',
      idempotency_key: 'pl-key-1'
    }
  });
  assert.equal(e1Dup.status, 200);
  assert.equal(e1Dup.data.idempotent, true);
  assert.equal(e1Dup.data.entry.id, e1.data.entry.id);

  // Typing Persian variant links to the SAME person (no duplicate person!)
  const e2 = await call('/api/personal/entries', {
    method: 'POST',
    cookie: ownerCookie,
    body: { person_name: 'علی کریمی', kind: 'received', amount: 4_000_000, entry_date: '1405-09-10', note: 'قسط اول' }
  });
  assert.equal(e2.status, 201);
  assert.equal(e2.data.person.id, e1.data.person.id);

  // Explicit duplicate person creation is rejected with 409 DUPLICATE_PERSON
  const dupP = await call('/api/personal/people', {
    method: 'POST',
    cookie: ownerCookie,
    body: { name: 'علي کريمي' }
  });
  assert.equal(dupP.status, 409);
  assert.equal(dupP.data.code, 'DUPLICATE_PERSON');

  // Rename person works
  const ren = await call('/api/personal/people/' + e1.data.person.id, {
    method: 'PUT',
    cookie: ownerCookie,
    body: { name: 'علی کریمی (تهران)' }
  });
  assert.equal(ren.status, 200);
  assert.equal(ren.data.person.name, 'علی کریمی (تهران)');

  // Edit entry & soft-delete entry keep private audit history
  const upd = await call('/api/personal/entries/' + e2.data.entry.id, {
    method: 'PUT',
    cookie: ownerCookie,
    body: { amount: 3_000_000, note: 'اصلاح قسط اول' }
  });
  assert.equal(upd.status, 200);

  const eTemp = await call('/api/personal/entries', {
    method: 'POST',
    cookie: ownerCookie,
    body: { person_name: 'شخص موقت', kind: 'debt', amount: 2_000_000, entry_date: '1405-09-12' }
  });
  const del = await call('/api/personal/entries/' + eTemp.data.entry.id, { method: 'DELETE', cookie: ownerCookie });
  assert.equal(del.status, 200);

  const pDetail = await call('/api/personal/people/' + e1.data.person.id, { cookie: ownerCookie });
  assert.equal(pDetail.status, 200);
  assert.equal(pDetail.data.person.balance, 7_000_000);
  assert.equal(pDetail.data.person.status_text, '۷٬۰۰۰٬۰۰۰ تومان از علی کریمی (تهران) طلب دارم');
  assert.ok(pDetail.data.history.length >= 3); // create, create, update

  // CSV formula-injection defense
  const csv = await call('/api/personal/report.csv', { cookie: ownerCookie });
  assert.equal(csv.status, 200);
  assert.ok(csv.data.includes("'=SUM(A1:A2)"), 'CSV must neutralize leading = formula');

  // Zero leakage into /api/state, events, and shared idempotency_keys
  const state = await call('/api/state', { cookie: ownerCookie });
  assert.equal(state.status, 200);
  assert.ok(!JSON.stringify(state.data).includes('علی کریمی'));
  const evs = (await db.prepare('SELECT action FROM events').all()).results || [];
  assert.ok(!evs.some((x) => String(x.action).includes('personal')), 'no personal actions in shared events');
  const sharedIdem = (await db.prepare('SELECT key FROM idempotency_keys').all()).results || [];
  assert.ok(!sharedIdem.some((x) => x.key === 'pl-key-1'), 'no personal key in shared idempotency_keys');

  // Private backup & isolated restore
  assert.ok(kvStore.has('personal-owner-only:latest'), 'automatic private KV snapshot written');
  const dlBackup = await call('/api/personal/backup', { cookie: ownerCookie });
  assert.equal(dlBackup.status, 200);
  const backupJson = dlBackup.data;

  // Add another entry, then restore the earlier backup and verify state rolls back cleanly
  await call('/api/personal/entries', {
    method: 'POST',
    cookie: ownerCookie,
    body: { person_name: 'شخص بعد از بکاپ', kind: 'debt', amount: 50_000_000, entry_date: '1405-10-01' }
  });
  const rest = await call('/api/personal/restore', {
    method: 'POST',
    cookie: ownerCookie,
    body: backupJson
  });
  assert.equal(rest.status, 200);
  const afterRest = await call('/api/personal/summary', { cookie: ownerCookie });
  assert.equal(afterRest.data.totals.total_receivables, 7_000_000);
  assert.equal(afterRest.data.totals.total_debts, 0);
});


test('Personal people delete: blocked while entries exist, soft-deletes after, gated to primary owner', async () => {
  const { call, ownerCookie, secondAdminCookie, viewerCookie } = await boot();

  const created = await call('/api/personal/people', {
    method: 'POST', cookie: ownerCookie, body: { name: 'شخص حذفی' }
  });
  assert.equal(created.status, 201);
  const pid = created.data.person.id;

  const entry = await call('/api/personal/entries', {
    method: 'POST', cookie: ownerCookie,
    body: { person_id: pid, kind: 'receivable', amount: 1_000_000, entry_date: '1405-09-01' }
  });
  assert.equal(entry.status, 201);

  // Nobody but the primary owner can delete (and the UI bundle is owner-only too)
  assert.equal((await call('/api/personal/people/' + pid, { method: 'DELETE', cookie: secondAdminCookie })).status, 403);
  assert.equal((await call('/api/personal/people/' + pid, { method: 'DELETE', cookie: viewerCookie })).status, 403);
  assert.equal((await call('/api/personal/people/' + pid, { method: 'DELETE' })).status, 401);

  // Blocked while an active entry exists; the person and its ledger stay intact
  const blocked = await call('/api/personal/people/' + pid, { method: 'DELETE', cookie: ownerCookie });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'PERSON_IN_USE');
  assert.equal((await call('/api/personal/people/' + pid, { cookie: ownerCookie })).status, 200);

  // Remove the entry first, then the person deletes (soft) cleanly
  assert.equal((await call('/api/personal/entries/' + entry.data.entry.id, { method: 'DELETE', cookie: ownerCookie })).status, 200);
  const del = await call('/api/personal/people/' + pid, { method: 'DELETE', cookie: ownerCookie });
  assert.equal(del.status, 200);
  assert.equal((await call('/api/personal/people/' + pid, { cookie: ownerCookie })).status, 404);
  const sum = await call('/api/personal/summary', { cookie: ownerCookie });
  assert.ok(!sum.data.people.some((p) => p.id === pid), 'deleted person leaves the summary list');
  assert.equal((await call('/api/personal/people/' + pid, { method: 'DELETE', cookie: ownerCookie })).status, 404);

  // Re-adding the same name resurrects the soft-deleted person (no UNIQUE crash);
  // its old soft-deleted entries stay deleted.
  const readd = await call('/api/personal/people', {
    method: 'POST', cookie: ownerCookie, body: { name: 'شخص حذفی' }
  });
  assert.equal(readd.status, 201);
  assert.equal(readd.data.person.id, pid);
  const again = await call('/api/personal/people/' + pid, { cookie: ownerCookie });
  assert.equal(again.status, 200);
  assert.equal((again.data.person.entries || []).length, 0);

  // A person with no entries deletes directly
  const p2 = await call('/api/personal/people', {
    method: 'POST', cookie: ownerCookie, body: { name: 'بدون ثبت' }
  });
  assert.equal(p2.status, 201);
  assert.equal((await call('/api/personal/people/' + p2.data.person.id, { method: 'DELETE', cookie: ownerCookie })).status, 200);
});
