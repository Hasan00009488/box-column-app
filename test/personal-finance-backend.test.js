import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  const env = {
    DB: db,
    ASSETS: { fetch: async (req) => new Response('asset:' + new URL(req.url).pathname, { status: 200 }) },
    ADMIN_EMAIL: 'hasan@rasin.test',
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false'
  };
  const call = async (urlPath, { method = 'GET', cookie = '', body = undefined, origin = ORIGIN } = {}) => {
    const headers = { 'x-box-app': '1' };
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET' && method !== 'HEAD') {
      headers.origin = origin;
      headers['content-type'] = 'application/json';
    }
    const res = await worker.fetch(new Request(ORIGIN + urlPath, {
      method, headers, body: body !== undefined ? JSON.stringify(body) : undefined
    }), env, { waitUntil() {} });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text();
    return { status: res.status, headers: res.headers, data };
  };
  const setup = await call('/api/auth/setup', { method: 'POST', body: { email: 'hasan@rasin.test', password: 'StrongOwnerPassword123!' } });
  assert.equal(setup.status, 200);
  return { db, env, call, owner: cookieFrom(setup) };
}

async function journalBalanced(db) {
  const jes = await db.prepare('SELECT id FROM finance_journal_entries').all();
  const rows = jes.results || jes;
  for (const je of rows) {
    const ls = await db.prepare('SELECT debit, credit FROM finance_journal_lines WHERE journal_entry_id=?').bind(je.id).all();
    const lines = ls.results || ls;
    const d = lines.reduce((a, l) => a + Number(l.debit), 0);
    const c = lines.reduce((a, l) => a + Number(l.credit), 0);
    if (d !== c || lines.length < 2) return false;
  }
  return true;
}

test('finance: accounts, categories, income/expense/transfer post balanced journals; dashboard reconciles', async () => {
  const { db, call, owner } = await boot();
  const cats = await call('/api/personal/categories', { cookie: owner });
  assert.equal(cats.status, 200);
  assert.ok(cats.data.categories.some((c) => c.kind === 'income' && c.name === 'حقوق'));
  assert.ok(cats.data.categories.some((c) => c.kind === 'expense' && c.name === 'خوراک'));
  const incomeCat = cats.data.categories.find((c) => c.kind === 'income').id;
  const expenseCat = cats.data.categories.find((c) => c.kind === 'expense').id;

  const bank = await call('/api/personal/accounts', { method: 'POST', cookie: owner, body: { name: 'بانک نمونه', kind: 'bank', opening_balance: 10000000 } });
  assert.equal(bank.status, 201, JSON.stringify(bank.data));
  const cash = await call('/api/personal/accounts', { method: 'POST', cookie: owner, body: { name: 'صندوق نمونه', kind: 'cash', opening_balance: 2000000 } });
  assert.equal(cash.status, 201);

  const inc = await call('/api/personal/finance', { method: 'POST', cookie: owner, body: { kind: 'income', amount: 5000000, account_id: bank.data.account.id, category_id: incomeCat, idempotency_key: 'inc-1' } });
  assert.equal(inc.status, 201, JSON.stringify(inc.data));
  const dup = await call('/api/personal/finance', { method: 'POST', cookie: owner, body: { kind: 'income', amount: 5000000, account_id: bank.data.account.id, category_id: incomeCat, idempotency_key: 'inc-1' } });
  assert.equal(dup.data.idempotent, true);
  const exp = await call('/api/personal/finance', { method: 'POST', cookie: owner, body: { kind: 'expense', amount: 1500000, account_id: cash.data.account.id, category_id: expenseCat } });
  assert.equal(exp.status, 201, JSON.stringify(exp.data));
  const tr = await call('/api/personal/finance', { method: 'POST', cookie: owner, body: { kind: 'transfer', amount: 1000000, account_id: bank.data.account.id, to_account_id: cash.data.account.id } });
  assert.equal(tr.status, 201, JSON.stringify(tr.data));
  const badTr = await call('/api/personal/finance', { method: 'POST', cookie: owner, body: { kind: 'transfer', amount: 1, account_id: bank.data.account.id, to_account_id: bank.data.account.id } });
  assert.equal(badTr.status, 400);

  // Person entries with optional account
  const lend = await call('/api/personal/entries', { method: 'POST', cookie: owner, body: { person_name: 'رضا نمونه', kind: 'receivable', amount: 3000000, account_id: cash.data.account.id, idempotency_key: 'lend-1' } });
  assert.equal(lend.status, 201, JSON.stringify(lend.data));

  const dash = await call('/api/personal/dashboard?months=6', { cookie: owner });
  assert.equal(dash.status, 200, JSON.stringify(dash.data));
  const accs = Object.fromEntries(dash.data.accounts.map((a) => [a.name, a.balance]));
  // bank: 10M + 5M - 1M transfer = 14M ; cash: 2M - 1.5M + 1M - 3M lent = -1.5M
  assert.equal(accs['بانک نمونه'], 14000000);
  assert.equal(accs['صندوق نمونه'], -1500000);
  assert.equal(dash.data.kpi.accounts_total, 12500000);
  assert.equal(dash.data.kpi.receivables, 3000000);
  assert.equal(dash.data.kpi.net_worth, 15500000);
  assert.equal(dash.data.kpi.month_income, 5000000);
  assert.equal(dash.data.kpi.month_expense, 1500000);
  assert.equal(dash.data.kpi.savings, 3500000);
  assert.equal(dash.data.kpi.savings_rate, 70);
  assert.equal(dash.data.trend.length, 6);
  assert.equal(dash.data.reconciled, true);
  assert.equal(await journalBalanced(db), true);

  // Edit expense -> reverse + repost
  const upd = await call('/api/personal/finance/' + exp.data.transaction.id, { method: 'PUT', cookie: owner, body: { amount: 500000 } });
  assert.equal(upd.status, 200, JSON.stringify(upd.data));
  let d2 = await call('/api/personal/dashboard', { cookie: owner });
  assert.equal(d2.data.accounts.find((a) => a.name === 'صندوق نمونه').balance, -500000);
  assert.equal(d2.data.kpi.month_expense, 500000);
  // Delete transfer -> reverse
  const del = await call('/api/personal/finance/' + tr.data.transaction.id, { method: 'DELETE', cookie: owner });
  assert.equal(del.status, 200);
  d2 = await call('/api/personal/dashboard', { cookie: owner });
  assert.equal(d2.data.accounts.find((a) => a.name === 'بانک نمونه').balance, 15000000);
  assert.equal(d2.data.reconciled, true);
  assert.equal(await journalBalanced(db), true);
  const posted = await db.prepare("SELECT COUNT(*) AS n FROM finance_journal_entries WHERE status='reversal'").all();
  assert.ok(Number((posted.results || posted)[0].n) >= 2, 'edits/deletes add reversal entries');

  // Delete the person entry reverses its posting
  const delE = await call('/api/personal/entries/' + lend.data.entry.id, { method: 'DELETE', cookie: owner });
  assert.equal(delE.status, 200);
  d2 = await call('/api/personal/dashboard', { cookie: owner });
  assert.equal(d2.data.accounts.find((a) => a.name === 'صندوق نمونه').balance, 1500000);
  assert.equal(d2.data.kpi.receivables, 0);
  assert.equal(d2.data.reconciled, true);

  const rep = await call('/api/personal/category-report', { cookie: owner });
  assert.equal(rep.status, 200);
  assert.equal(rep.data.total_income, 5000000);
  assert.equal(rep.data.total_expense, 500000);

  // Private backup includes finance tables and restores them
  const bk = await call('/api/personal/backup', { cookie: owner });
  assert.equal(bk.status, 200);
  const parsed = typeof bk.data === 'string' ? JSON.parse(bk.data) : bk.data;
  assert.equal(parsed.schema, 'rasin-personal-ledger-v2');
  assert.ok(parsed.data.finance_accounts.length >= 2 && parsed.data.finance_journal_lines.length > 0);
  await call('/api/personal/accounts', { method: 'POST', cookie: owner, body: { name: 'کیف پول اضافه', kind: 'wallet' } });
  const rs = await call('/api/personal/restore', { method: 'POST', cookie: owner, body: { payload: typeof bk.data === 'string' ? bk.data : JSON.stringify(bk.data) } });
  assert.equal(rs.status, 200, JSON.stringify(rs.data));
  const after = await call('/api/personal/dashboard', { cookie: owner });
  assert.equal(after.data.accounts.length, 2);
  assert.equal(after.data.reconciled, true);
});

test('finance: unusual received/paid requires confirmation server-side', async () => {
  const { call, owner } = await boot();
  await call('/api/personal/entries', { method: 'POST', cookie: owner, body: { person_name: 'سارا نمونه', kind: 'receivable', amount: 1000000 } });
  const over = await call('/api/personal/entries', { method: 'POST', cookie: owner, body: { person_name: 'سارا نمونه', kind: 'received', amount: 1500000 } });
  assert.equal(over.status, 409);
  assert.equal(over.data.code, 'CONFIRM_REQUIRED');
  const ok = await call('/api/personal/entries', { method: 'POST', cookie: owner, body: { person_name: 'سارا نمونه', kind: 'received', amount: 1500000, confirm_unusual: true } });
  assert.equal(ok.status, 201);
  const normal = await call('/api/personal/entries', { method: 'POST', cookie: owner, body: { person_name: 'مینا نمونه', kind: 'debt', amount: 700000 } });
  assert.equal(normal.status, 201);
  const pay = await call('/api/personal/entries', { method: 'POST', cookie: owner, body: { person_name: 'مینا نمونه', kind: 'paid', amount: 700000 } });
  assert.equal(pay.status, 201);
});

test('security: finance routes and encoded/alternate personal paths stay owner-only', async () => {
  const { call, owner } = await boot();
  for (const p of ['/api/personal/dashboard', '/api/personal/accounts', '/api/personal/categories', '/api/personal/finance', '/api/personal/category-report']) {
    assert.equal((await call(p)).status, 401, p);
    assert.equal((await call(p, { cookie: owner })).status, 200, p);
  }
  for (const p of ['/__personal/personal.js', '/%5F%5Fpersonal/personal.js', '/__personal%2Fpersonal.js', '/__PERSONAL/personal.js', '/__personal/../__personal/personal.js', '/x/../__personal/personal.js']) {
    const r = await call(p);
    assert.notEqual(r.status, 200, 'unauth must not get ' + p + ' got ' + r.status + ' ' + String(r.data).slice(0, 40));
  }
  const head = await call('/__personal/personal.js', { method: 'HEAD' });
  assert.notEqual(head.status, 200);
  const cross = await call('/api/personal/accounts', { method: 'POST', cookie: owner, origin: 'https://evil.example', body: { name: 'x' } });
  assert.equal(cross.status, 403);
});
