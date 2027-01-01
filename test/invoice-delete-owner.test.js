import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker from '../src/worker.js';
import { createMemoryDb } from './memory-d1.mjs';

// Delete a statement/invoice (invoice.delete) from the owner payments panel:
// server stays admin-only, soft-deletes once, releases its columns, and
// blocks deletion while an active linked payment exists or status is paid.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://boxcolumnapp.dpdns.org';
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
    ASSETS: { fetch: async () => new Response('ok', { status: 200, headers: { 'content-type': 'text/html' } }) },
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

async function insertInvoice(db, { id, no, status = 'draft', total = 10000000 }) {
  const ts = Date.now();
  await db.prepare('INSERT INTO invoices(id,invoice_no,period_ym,project_id,status,sent_date,note,total_count,total_grams,total_amount,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, no, '1405-10', 'project-narenjestan', status, null, '', 1, 1000000, total, 'hasan@rasin.test', ts, ts).run();
  await db.prepare('INSERT INTO invoice_columns(id,invoice_id,column_id,created_at) VALUES(?,?,?,?)')
    .bind('ic-' + id, id, 'col-' + id, ts).run();
  return id;
}

test('invoice.delete: admin soft-deletes once and releases columns; editor denied; linked payment and paid block', async () => {
  const { db, call, owner, editor } = await boot();
  const inv1 = await insertInvoice(db, { id: 'inv-plain', no: '10/09', total: 13164970 });
  const inv2 = await insertInvoice(db, { id: 'inv-linked', no: '11/01', total: 8000000 });
  const invPaid = await insertInvoice(db, { id: 'inv-paid', no: '12/01', status: 'paid', total: 5000000 });

  const denied = await act(call, editor, 'invoice.delete', { id: inv1 });
  assert.equal(denied.status, 403, 'editor delete -> ' + denied.status);

  const unknown = await act(call, owner, 'invoice.delete', { id: 'no-such-invoice' });
  assert.equal(unknown.status, 404, 'unknown invoice -> ' + unknown.status);

  const del = await act(call, owner, 'invoice.delete', { id: inv1 });
  assert.equal(del.status, 200, JSON.stringify(del.data));
  const row = await db.prepare('SELECT deleted_at FROM invoices WHERE id=?').bind(inv1).first();
  assert.ok(row.deleted_at, 'invoice is soft-deleted, not hard-deleted');
  const link = await db.prepare('SELECT released_at FROM invoice_columns WHERE invoice_id=?').bind(inv1).first();
  assert.ok(link.released_at, 'invoice columns are released for reuse');

  let st = await call('/api/state', { cookie: owner });
  assert.equal(st.status, 200);
  assert.ok(!st.data.invoices.some((x) => x.id === inv1), 'deleted invoice leaves state');

  const again = await act(call, owner, 'invoice.delete', { id: inv1 });
  assert.equal(again.status, 404, 'repeat delete -> ' + again.status);

  const paidBlock = await act(call, owner, 'invoice.delete', { id: invPaid });
  assert.equal(paidBlock.status, 409, 'paid invoice -> ' + paidBlock.status);
  assert.match(String(paidBlock.data && paidBlock.data.error || ''), /پرداخت‌شده/, 'paid block message is clear');

  const pay = await act(call, owner, 'payment.create', { amount: 3000000, pay_date: '1405-10-12', invoice_id: inv2, note: 'دریافتی لینک‌شده نمونه تست' });
  assert.equal(pay.status, 200, JSON.stringify(pay.data));

  const linkedBlock = await act(call, owner, 'invoice.delete', { id: inv2 });
  assert.equal(linkedBlock.status, 409, 'linked payment invoice -> ' + linkedBlock.status);
  assert.match(String(linkedBlock.data && linkedBlock.data.error || ''), /دریافتی ثبت‌شده|دریافتی فعال/, 'linked-payment block message is clear');

  st = await call('/api/state', { cookie: owner });
  assert.ok(st.data.invoices.some((x) => x.id === inv2), 'blocked invoice stays in state');
  const payId = st.data.payments.find((p) => String(p.invoice_id) === inv2).id;
  assert.ok(payId, 'linked payment id present');

  const payDel = await act(call, owner, 'payment.delete', { id: payId });
  assert.equal(payDel.status, 200, JSON.stringify(payDel.data));

  const del2 = await act(call, owner, 'invoice.delete', { id: inv2 });
  assert.equal(del2.status, 200, 'delete succeeds after linked payment removal: ' + JSON.stringify(del2.data));
});

test('wiring: owner panel pending invoice rows have invoice delete with clear confirm and linked guard', () => {
  assert.match(ownerJs, /data-or-delete-invoice=/, 'owner pending rows have invoice delete button');
  assert.match(ownerJs, /حذف صورت‌وضعیت/, 'button label names the statement');
  assert.match(ownerJs, /data-or-focus-pay=/, 'pending rows keep ثبت دریافت button');
  assert.match(ownerJs, /window\.confirmAction\('invoice\.delete', inv\.id, msg\)/, 'delete goes through confirmAction');
  assert.match(ownerJs, /linkedPays\.length/, 'active linked payments guard the client action');
  assert.match(ownerJs, /اول دریافتی لینک‌شده را حذف کن/, 'linked guard tells the user what to do first');
  assert.match(ownerJs, /ستون‌های این صورت‌وضعیت آزاد می‌شوند/, 'confirm explains columns are released');
  assert.match(ownerCss, /\.or-receipt-actions/, 'actions wrapper style for the paired buttons');
});
