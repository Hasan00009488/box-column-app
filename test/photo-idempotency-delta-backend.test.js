import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMemoryDb } from './memory-d1.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://boxcolumnapp.dpdns.org';
const ADMIN_EMAIL = 'hasan@rasin.test';
const VALID_JPEG_B64 = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]).toString('base64');
const BASE = 1700000000000;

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
  // Fresh module per boot so runtime ensure-* ready flags reset.
  const mod = await import(pathToFileURL(path.join(root, 'src', 'worker.generated.js')).href + '?p9=' + Date.now() + '-' + Math.random());
  const worker = mod.default;
  const env = {
    DB: db,
    ASSETS: { fetch: async (req) => new Response('asset:' + new URL(req.url).pathname, { status: 200 }) },
    ADMIN_EMAIL,
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false'
  };
  const call = async (urlPath, { method = 'GET', cookie = '', body = undefined, headers: extra = {} } = {}) => {
    const headers = { 'x-box-app': '1', ...extra };
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET' && method !== 'HEAD') {
      headers.origin = ORIGIN;
      headers['content-type'] = 'application/json';
    }
    const res = await worker.fetch(new Request(ORIGIN + urlPath, {
      method, headers, body: body !== undefined ? JSON.stringify(body) : undefined
    }), env, { waitUntil() {} });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text();
    return { status: res.status, headers: res.headers, data };
  };
  const setup = await call('/api/auth/setup', { method: 'POST', body: { email: ADMIN_EMAIL, password: 'correct horse battery' } });
  assert.equal(setup.status, 200, JSON.stringify(setup.data));
  return { db, env, worker, call, adminCookie: cookieFrom(setup) };
}

async function insertColumn(db, { id, code, created_at = BASE - 5000, updated_at = BASE - 1000, deleted_at = null, amount = 1000, weight_grams = 500 }) {
  await db.prepare(
    'INSERT INTO box_columns(id,project_id,phase_id,priority_id,code,code_norm,weight_grams,price_per_kg,amount,work_date,work_month,status,note,created_by,updated_by,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(id, 'project-narenjestan', null, null, code, code.toLowerCase(), weight_grams, 1850, amount, '2026-12-01', '2026-12', 'assembled', '', ADMIN_EMAIL, ADMIN_EMAIL, created_at, updated_at, deleted_at).run();
}

async function photoRows(db, columnId) {
  const rows = await db.prepare('SELECT id,idempotency_key FROM column_photos WHERE column_id=? ORDER BY created_at ASC').bind(columnId).all();
  return rows.results || rows;
}

async function uploadPhoto(call, adminCookie, columnId, { key = null, bodyKey = null } = {}) {
  const headers = {};
  if (key) headers['idempotency-key'] = key;
  const body = { mimeType: 'image/jpeg', dataBase64: VALID_JPEG_B64 };
  if (bodyKey) body.idempotencyKey = bodyKey;
  return call('/api/columns/' + encodeURIComponent(columnId) + '/photos', { method: 'POST', cookie: adminCookie, body, headers });
}

test('column photo upload: same Idempotency-Key replays the same photo without a duplicate row', async () => {
  const { db, call, adminCookie } = await boot();
  await insertColumn(db, { id: 'col-a', code: 'A1' });
  await insertColumn(db, { id: 'col-b', code: 'B1' });

  const first = await uploadPhoto(call, adminCookie, 'col-a', { key: 'photo-key-1' });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  const photoId = first.data.photo.id;
  assert.ok(photoId);

  const replay = await uploadPhoto(call, adminCookie, 'col-a', { key: 'photo-key-1' });
  assert.equal(replay.status, 200, JSON.stringify(replay.data));
  assert.equal(replay.data.idempotent, true);
  assert.equal(replay.data.photo.id, photoId);
  assert.equal((await photoRows(db, 'col-a')).length, 1, 'replay must not create a duplicate photo row');
  assert.equal((await photoRows(db, 'col-a'))[0].idempotency_key, 'photo-key-1');

  const otherKey = await uploadPhoto(call, adminCookie, 'col-a', { key: 'photo-key-2' });
  assert.equal(otherKey.status, 201);
  assert.notEqual(otherKey.data.photo.id, photoId);
  assert.equal((await photoRows(db, 'col-a')).length, 2, 'a different key is a different photo');

  const bodyFirst = await uploadPhoto(call, adminCookie, 'col-a', { bodyKey: 'body-key-1' });
  assert.equal(bodyFirst.status, 201, JSON.stringify(bodyFirst.data));
  const bodyReplay = await uploadPhoto(call, adminCookie, 'col-a', { bodyKey: 'body-key-1' });
  assert.equal(bodyReplay.status, 200);
  assert.equal(bodyReplay.data.photo.id, bodyFirst.data.photo.id);

  const keyless1 = await uploadPhoto(call, adminCookie, 'col-a');
  const keyless2 = await uploadPhoto(call, adminCookie, 'col-a');
  assert.equal(keyless1.status, 201);
  assert.equal(keyless2.status, 201);
  assert.notEqual(keyless1.data.photo.id, keyless2.data.photo.id, 'keyless uploads keep legacy behavior');
  assert.equal((await photoRows(db, 'col-a')).length, 5);

  const crossColumn = await uploadPhoto(call, adminCookie, 'col-b', { key: 'photo-key-1' });
  assert.equal(crossColumn.status, 409, 'same key on another column is a conflict');
  assert.equal((await photoRows(db, 'col-b')).length, 0);
});

test('getState delta: changed/deleted tombstone tables plus full sections; default state unchanged', async () => {
  const { db, call, adminCookie } = await boot();
  await insertColumn(db, { id: 'col-old', code: 'OLD', amount: 1000 });
  await insertColumn(db, { id: 'col-new', code: 'NEW', amount: 2000, created_at: BASE + 500, updated_at: BASE + 1000 });
  await insertColumn(db, { id: 'col-del', code: 'DEL', amount: 9000, deleted_at: BASE + 2000 });
  await db.prepare("INSERT INTO company_payments(id,amount,pay_date,pay_month,note,created_by,created_at,updated_at,deleted_at) VALUES('pay-new',5000,'2026-12-03','2026-12','',?,?," + (BASE + 1000) + ",NULL)")
    .bind(ADMIN_EMAIL, BASE + 900).run();
  await db.prepare("INSERT INTO company_payments(id,amount,pay_date,pay_month,note,created_by,created_at,updated_at,deleted_at) VALUES('pay-del',7000,'2026-12-03','2026-12','',?," + (BASE - 1000) + "," + (BASE - 1000) + "," + (BASE + 2000) + ")")
    .bind(ADMIN_EMAIL).run();
  await db.prepare("INSERT INTO partner_payouts(id,partner_slot,kind,amount,pay_date,pay_month,note,created_by,created_at,updated_at,deleted_at) VALUES('payout-new',1,'payout',3000,'2026-12-03','2026-12','',?," + (BASE + 900) + "," + (BASE + 1000) + ",NULL)")
    .bind(ADMIN_EMAIL).run();
  await db.prepare("INSERT INTO expenses(id,exp_date,exp_month,description,amount,payer,note,created_by,created_at,updated_at,deleted_at) VALUES('exp-new','2026-12-03','2026-12','هزینه',800,'shared','',?," + (BASE + 900) + "," + (BASE + 1000) + ",NULL)")
    .bind(ADMIN_EMAIL).run();
  await db.prepare("INSERT INTO daily_notes(id,note_date,note_month,body,created_by,created_at,updated_at,deleted_at) VALUES('note-new','2026-12-03','2026-12','یادداشت',?," + (BASE + 900) + "," + (BASE + 1000) + ",NULL)")
    .bind(ADMIN_EMAIL).run();
  await db.prepare("INSERT INTO invoices(id,invoice_no,period_ym,status,note,total_count,total_grams,total_amount,created_by,created_at,updated_at,deleted_at) VALUES('inv-new','INV-1','2026-12','draft','',0,0,0,?," + (BASE + 900) + "," + (BASE + 1000) + ",NULL)")
    .bind(ADMIN_EMAIL).run();
  await db.prepare("INSERT INTO phases(id,project_id,name,expected_count,sort_order,created_at,updated_at) VALUES('phase-1','project-narenjestan','فاز تست',10,0," + (BASE - 1000) + "," + (BASE - 1000) + ")").run();
  await db.prepare("INSERT INTO column_photos(id,column_id,storage_type,r2_key,mime_type,data_base64,size_bytes,created_at,created_by,idempotency_key) VALUES('ph-full','col-old','d1',NULL,'image/jpeg','AA==',1,'2026-12-01T00:00:00.000Z',?,NULL)")
    .bind(ADMIN_EMAIL).run();

  const delta = await call('/api/state?delta=1&since=' + BASE, { cookie: adminCookie });
  assert.equal(delta.status, 200, JSON.stringify(delta.data).slice(0, 500));
  assert.equal(delta.data.delta, true);
  assert.equal(delta.data.since, BASE);
  assert.ok(Number(delta.data.serverTime) > BASE);
  assert.deepEqual(delta.data.changed.columns.map((c) => c.id), ['col-new']);
  assert.deepEqual(delta.data.deleted.columns, ['col-del']);
  assert.deepEqual(delta.data.changed.payments.map((c) => c.id), ['pay-new']);
  assert.deepEqual(delta.data.deleted.payments, ['pay-del']);
  assert.deepEqual(delta.data.changed.payouts.map((c) => c.id), ['payout-new']);
  assert.deepEqual(delta.data.changed.expenses.map((c) => c.id), ['exp-new']);
  assert.deepEqual(delta.data.changed.notes.map((c) => c.id), ['note-new']);
  assert.deepEqual(delta.data.changed.invoices.map((c) => c.id), ['inv-new']);
  assert.deepEqual(delta.data.changed.attendance, []);
  // Tables without safe tombstones are always full, never delta-merged.
  assert.ok(Array.isArray(delta.data.full.phases) && delta.data.full.phases.some((p) => p.id === 'phase-1'));
  assert.ok(Array.isArray(delta.data.full.projects));
  assert.ok(Array.isArray(delta.data.full.columnPhotos) && delta.data.full.columnPhotos.some((p) => p.id === 'ph-full'));
  assert.equal(delta.data.summary.totalAmount, 3000);
  assert.ok(Array.isArray(delta.data.users));

  const plain = await call('/api/state', { cookie: adminCookie });
  assert.equal(plain.status, 200);
  assert.ok(!('delta' in plain.data), 'default /api/state shape must stay unchanged');
  assert.ok(!('changed' in plain.data));
  assert.ok(!('deltaFallback' in plain.data));
  assert.deepEqual(plain.data.columns.map((c) => c.id).sort(), ['col-new', 'col-old']);

  const noSince = await call('/api/state?delta=1', { cookie: adminCookie });
  assert.equal(noSince.status, 200);
  assert.ok(!('delta' in noSince.data), 'delta without a valid since falls back to plain full');
  assert.ok(!('deltaFallback' in noSince.data));
});

test('getState delta: limit truncation, future since, and backup.restore all fall back to full', async () => {
  const { db, call, adminCookie } = await boot();
  await insertColumn(db, { id: 'col-1', code: 'C1', updated_at: BASE + 1000 });
  await insertColumn(db, { id: 'col-2', code: 'C2', updated_at: BASE + 1000 });

  const truncated = await call('/api/state?delta=1&since=' + BASE + '&limit=1', { cookie: adminCookie });
  assert.equal(truncated.status, 200);
  assert.equal(truncated.data.deltaFallback, true);
  assert.ok(!truncated.data.delta);
  assert.deepEqual(truncated.data.columns.map((c) => c.id).sort(), ['col-1', 'col-2']);
  assert.ok(Number(truncated.data.serverTime) > 0);

  const future = await call('/api/state?delta=1&since=' + (Date.now() + 10000000), { cookie: adminCookie });
  assert.equal(future.data.deltaFallback, true);

  await db.prepare("INSERT INTO events(id,actor_email,action,detail,created_at) VALUES('ev-restore',?,'backup.restore','',?)")
    .bind(ADMIN_EMAIL, BASE + 5000).run();
  const afterRestore = await call('/api/state?delta=1&since=' + BASE, { cookie: adminCookie });
  assert.equal(afterRestore.data.deltaFallback, true, 'a restore after since must force full load');
  assert.ok(Array.isArray(afterRestore.data.columns));
});

test('payout.update stamps updated_at so the edit is visible to delta', async () => {
  const { db, call, adminCookie } = await boot();
  const T0 = Date.now();
  await db.prepare("INSERT INTO partner_payouts(id,partner_slot,kind,amount,pay_date,pay_month,note,created_by,created_at,updated_at,deleted_at) VALUES('payout-1',1,'payout',1000,'1405-09-10','1405-09','',?," + (T0 - 10000) + "," + (T0 - 10000) + ",NULL)")
    .bind(ADMIN_EMAIL).run();
  const upd = await call('/api/action', {
    method: 'POST', cookie: adminCookie,
    body: { type: 'payout.update', payload: { id: 'payout-1', partner_slot: 1, kind: 'payout', amount: 777, pay_date: '1405-09-11', note: 'ویرایش' } }
  });
  assert.equal(upd.data.ok, true, JSON.stringify(upd.data));
  const delta = await call('/api/state?delta=1&since=' + (T0 - 5000), { cookie: adminCookie });
  assert.equal(delta.data.delta, true, JSON.stringify(delta.data).slice(0, 400));
  const row = delta.data.changed.payouts.find((r) => r.id === 'payout-1');
  assert.ok(row, 'edited payout must appear in delta changed rows');
  assert.equal(row.amount, 777);
});

test('column photo upload rejects bytes that are not a real image despite a jpeg mime claim', async () => {
  const { db, call, adminCookie } = await boot();
  await insertColumn(db, { id: 'col-fake', code: 'F1' });
  const fakeB64 = Buffer.from('this is not a jpeg file at all').toString('base64');
  const res = await call('/api/columns/col-fake/photos', {
    method: 'POST', cookie: adminCookie,
    body: { mimeType: 'image/jpeg', dataBase64: fakeB64, idempotencyKey: 'fake-key-1' },
  });
  assert.equal(res.status, 400, JSON.stringify(res.data));
  assert.equal(res.data.code, 'INVALID_IMAGE_MAGIC');
  assert.equal((await photoRows(db, 'col-fake')).length, 0, 'no row stored for fake image bytes');
});

test('support ticket create is idempotent by queue key and never leaks the key', async () => {
  const { db, call, adminCookie } = await boot();
  const body = { subject: 'کمک', message: 'متن تیکت', category: 'general', idempotencyKey: 'ticket-key-1' };
  const first = await call('/api/support/tickets', { method: 'POST', cookie: adminCookie, body });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(first.data.ticket.idempotency_key, undefined);
  const second = await call('/api/support/tickets', { method: 'POST', cookie: adminCookie, body });
  assert.equal(second.status, 200, JSON.stringify(second.data));
  assert.equal(second.data.idempotent, true);
  assert.equal(second.data.ticket.id, first.data.ticket.id, 'retry returns the same ticket');
  const rows = await db.prepare('SELECT id FROM support_tickets').all();
  assert.equal((rows.results || rows).length, 1, 'no duplicate ticket row');
  const list = await call('/api/support/tickets', { cookie: adminCookie });
  assert.equal(list.status, 200);
  assert.ok((list.data.tickets || []).every((t) => t.idempotency_key === undefined), 'list must not expose idempotency keys');
});
