import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker from '../src/worker.js';
import { createMemoryDb } from './memory-d1.mjs';

// Safe delete of a mistaken company receipt (payment.delete):
// server soft-deletes once, rejects repeats/missing ids, stays admin-only;
// client can queue the delete offline and removes the row optimistically.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://boxcolumnapp.dpdns.org';
const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const ownerJs = fs.readFileSync(new URL('../public/__personal/owner-redesign.js', import.meta.url), 'utf8');
const ownerCss = fs.readFileSync(new URL('../public/__personal/owner-redesign.css', import.meta.url), 'utf8');

function cookieFrom(res) {
  const m = /__Host-box-session=([^;]+)/.exec(res.headers.get('set-cookie') || '');
  return m ? '__Host-box-session=' + m[1] : '';
}

async function boot() {
  const db = createMemoryDb();
  for (const name of (await readdir(path.join(root, 'migrations'))).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(await readFile(path.join(root, 'migrations', name), 'utf8'));
  }
  const env = {
    DB: db,
    ASSETS: { fetch: async () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }) },
    ADMIN_EMAIL: 'hasan@rasin.test',
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false',
  };
  const call = async (urlPath, { method = 'GET', cookie = '', body } = {}) => {
    const headers = { 'x-box-app': '1' };
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET' && method !== 'HEAD') { headers.origin = ORIGIN; headers['content-type'] = 'application/json'; }
    const res = await worker.fetch(new Request(ORIGIN + urlPath, {
      method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
    }), env, { waitUntil() {} });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text();
    return { status: res.status, headers: res.headers, data };
  };
  const setup = await call('/api/auth/setup', { method: 'POST', body: { email: 'hasan@rasin.test', password: 'StrongOwnerPassword123!' } });
  assert.equal(setup.status, 200);
  const owner = cookieFrom(setup);

  const { hashPassword } = await import(pathToFileURL(path.join(root, 'src', 'auth.js')).href);
  const ts = Date.now();
  const h = await hashPassword('editor password 123');
  await db.prepare('INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,0,?,?)')
    .bind('u-editor', 'editor@rasin.test', 'کاربر عادی', 'editor', 2, h.password_hash, h.password_salt, h.password_iterations, ts, ts).run();
  const login = await call('/api/auth/login', { method: 'POST', body: { email: 'editor@rasin.test', password: 'editor password 123' } });
  assert.equal(login.status, 200);
  return { db, call, owner, editor: cookieFrom(login) };
}

const act = (call, cookie, type, payload) => call('/api/action', { method: 'POST', cookie, body: { type, payload } });

test('payment.delete: admin deletes once; repeat/missing rejected; editor denied; balance source loses the row', async () => {
  const { call, owner, editor } = await boot();

  const created = await act(call, owner, 'payment.create', { amount: 5000000, pay_date: '1405-10-01', note: 'دریافتی نمونه تست' });
  assert.equal(created.status, 200, JSON.stringify(created.data));

  let st = await call('/api/state', { cookie: owner });
  assert.equal(st.status, 200);
  assert.equal(st.data.payments.length, 1);
  const payId = st.data.payments[0].id;
  assert.ok(payId, 'payment id present in state');

  // Non-admin editor cannot delete a receipt server-side.
  const denied = await act(call, editor, 'payment.delete', { id: payId });
  assert.equal(denied.status, 403, 'editor delete -> ' + denied.status);

  // Missing / unknown ids are explicit errors, never silent success.
  const missing = await act(call, owner, 'payment.delete', {});
  assert.equal(missing.status, 400, 'missing id -> ' + missing.status + ' ' + JSON.stringify(missing.data));
  const unknown = await act(call, owner, 'payment.delete', { id: 'no-such-payment' });
  assert.equal(unknown.status, 404, 'unknown id -> ' + unknown.status);

  // The real delete succeeds once and the row disappears from state
  // (all balances are derived from this list, so they revert cleanly).
  const del = await act(call, owner, 'payment.delete', { id: payId });
  assert.equal(del.status, 200, JSON.stringify(del.data));
  st = await call('/api/state', { cookie: owner });
  assert.equal(st.data.payments.length, 0, 'deleted payment no longer in state');

  // Second delete of the same receipt is rejected, not silently OK.
  const again = await act(call, owner, 'payment.delete', { id: payId });
  assert.equal(again.status, 404, 'repeat delete -> ' + again.status);
});

test('client: payment.delete is offline-queueable and removes the row optimistically', () => {
  assert.match(appJs, /OFFLINE_QUEUEABLE=new Set\(\[[^\]]*'payment\.delete'/, 'payment.delete must be queueable offline');
  assert.match(appJs, /'payment\.delete':'حذف دریافتی'/, 'offline label for payment.delete');
  assert.match(appJs, /case 'payment\.delete':\s*\n\s*S\.payments=S\.payments\.filter\(x=>x\.id!==p\.id\)/, 'optimistic removal in applyOptimistic');

  const start = appJs.indexOf('function applyOptimistic(type,p,localId){');
  assert.notEqual(start, -1);
  const end = appJs.indexOf('\nfunction rebuildOfflineView', start);
  assert.notEqual(end, -1);
  const block = appJs.slice(start, end);
  const ctx = {
    console,
    S: { payments: [{ id: 'pay1', amount: 100 }, { id: 'pay2', amount: 200 }], columns: [], summary: {} },
    newLocalId: () => 'local-test',
    monthOfDate: (d) => String(d || '').slice(0, 7),
    localAmount: () => ({ grams: 0, amount: 0 }),
    recalcSummary: () => {},
    normalizeCode: (c) => String(c || ''),
    splitShares: (n) => [n, 0, 0],
  };
  vm.runInNewContext(block + '\nthis.applyOptimistic = applyOptimistic;', ctx);
  ctx.applyOptimistic('payment.delete', { id: 'pay1' }, null);
  assert.deepEqual(ctx.S.payments.map((x) => x.id), ['pay2'], 'only the deleted receipt is removed locally');
});

test('wiring: clear confirm message in list + delete button on received rows in owner panel', () => {
  // Classic payments list uses the detailed message helper.
  assert.match(appJs, /function deletePaymentMessage\(p, invNo\)/, 'deletePaymentMessage helper exists');
  assert.match(appJs, /'payment\.delete', p\.id, deletePaymentMessage\(p, invNo\)/, 'list delete uses detailed message');

  // Owner panel: received rows get a delete button wired to the same
  // confirmation flow; pending (invoice) rows keep the focus-create button.
  assert.match(ownerJs, /data-or-delete-pay=/, 'owner panel received rows have delete button');
  assert.match(ownerJs, /window\.confirmAction\('payment\.delete', pay\.id, msg\)/, 'owner panel delete goes through confirmAction');
  assert.match(ownerJs, /data-or-focus-pay=/, 'pending rows keep ثبت دریافت focus button');
  assert.match(ownerCss, /\.or-btn-danger-outline/, 'danger outline style for the delete button');
});
