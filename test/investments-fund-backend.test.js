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

async function makeEnv() {
  const db = createMemoryDb();
  for (const name of (await readdir(path.join(root, 'migrations'))).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(await readFile(path.join(root, 'migrations', name), 'utf8'));
  }
  const env = {
    DB: db,
    ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
    ADMIN_EMAIL: 'hasan@example.com',
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false'
  };
  const r1 = await worker.fetch(new Request(ORIGIN + '/api/auth/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-box-app': '1' },
    body: JSON.stringify({ email: 'hasan@example.com', display_name: 'حسن', password: 'StrongPassword123!' })
  }), env, { waitUntil() {} });
  assert.equal(r1.status, 200);
  const adminCookie = cookieFrom(r1);

  const { hashPassword } = await import(pathToFileURL(path.join(root, 'src', 'auth.js')).href);
  const mkUser = async (email, display_name, role, partner_slot) => {
    const ts = Date.now();
    const hashed = await hashPassword('StrongPassword123!');
    await db.prepare(
      'INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,0,?,?)'
    ).bind('u-' + partner_slot, email, display_name, role, partner_slot, hashed.password_hash, hashed.password_salt, hashed.password_iterations, ts, ts).run();
    const rl = await worker.fetch(new Request(ORIGIN + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-box-app': '1' },
      body: JSON.stringify({ email, password: 'StrongPassword123!' })
    }), env, { waitUntil() {} });
    assert.equal(rl.status, 200);
    return cookieFrom(rl);
  };
  const editorCookie = await mkUser('amin@example.com', 'امین', 'editor', 2);
  const viewerCookie = await mkUser('akbar@example.com', 'اکبر', 'viewer', 3);

  return { db, env, adminCookie, editorCookie, viewerCookie };
}

async function req(env, urlPath, { method = 'GET', cookie = '', body = null } = {}) {
  const headers = { origin: ORIGIN, 'x-box-app': '1' };
  if (cookie) headers.cookie = cookie;
  if (body != null) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request(ORIGIN + urlPath, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined
  }), env, { waitUntil() {} });
  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

test('Fund API: strict 401/403 admin-only gate and private no-store headers on all new endpoints', async () => {
  const { env, adminCookie, editorCookie, viewerCookie } = await makeEnv();

  for (const p of ['/api/investments/fund', '/api/investments/partners/1', '/api/investments/report']) {
    const unauth = await req(env, p);
    assert.equal(unauth.status, 401, 'unauth ' + p);

    for (const c of [editorCookie, viewerCookie]) {
      const denied = await req(env, p, { cookie: c });
      assert.equal(denied.status, 403, 'non-admin ' + p);
      assert.equal(denied.data.code, 'ADMIN_ONLY');
    }

    const admin = await req(env, p, { cookie: adminCookie });
    assert.equal(admin.status, 200, 'admin ' + p);
    assert.match(admin.headers.get('cache-control') || '', /private.*no-store/);
  }

  const viewerPost = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: viewerCookie,
    body: { partner_slot: 1, entry_type: 'contribution', amount: 1000000, effective_date: '1405-10-01' }
  });
  assert.equal(viewerPost.status, 403);
});

test('Fund API: immutable ledger, idempotency_key, negative-balance guard, reversal, settlements & partner detail page', async () => {
  const { env, adminCookie } = await makeEnv();

  const c1 = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 1, entry_type: 'contribution', amount: 600_000_000, effective_date: '1405-10-01', effective_at: 1000, idempotency_key: 'k-c1', note: 'آورده اول حسن' }
  });
  assert.equal(c1.status, 201);

  const c1Dup = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 1, entry_type: 'contribution', amount: 600_000_000, effective_date: '1405-10-01', effective_at: 1000, idempotency_key: 'k-c1' }
  });
  assert.equal(c1Dup.status, 200);
  assert.equal(c1Dup.data.idempotent, true);
  assert.equal(c1Dup.data.entry.id, c1.data.entry.id);

  await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 2, entry_type: 'contribution', amount: 400_000_000, effective_date: '1405-10-01', effective_at: 1000, note: 'آورده اول امین' }
  });

  const reimb = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 2, entry_type: 'reimbursable_expense', amount: 15_000_000, effective_date: '1405-10-02', effective_at: 1100, note: 'بیمه خودرو' }
  });
  assert.equal(reimb.status, 201);

  const badW = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 2, entry_type: 'withdrawal', amount: 450_000_000, effective_date: '1405-10-03', effective_at: 1200 }
  });
  assert.equal(badW.status, 400);
  assert.equal(badW.data.code, 'NEGATIVE_BALANCE');

  const w1 = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 1, entry_type: 'withdrawal', amount: 100_000_000, effective_date: '1405-10-03', effective_at: 1200, note: 'برداشت موقت' }
  });
  assert.equal(w1.status, 201);

  const rev = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { entry_type: 'reversal', reverses_entry_id: w1.data.entry.id, effective_date: '1405-10-04', effective_at: 1300, note: 'اصلاح اشتباه' }
  });
  assert.equal(rev.status, 201);

  const revDup = await req(env, '/api/investments/ledger', {
    method: 'POST',
    cookie: adminCookie,
    body: { entry_type: 'reversal', reverses_entry_id: w1.data.entry.id, effective_date: '1405-10-04', effective_at: 1301 }
  });
  assert.equal(revDup.status, 409);
  assert.equal(revDup.data.code, 'ALREADY_REVERSED');

  const assetRes = await req(env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'پژو ۲۰۷',
      asset_type: 'car',
      purchase_price: 700_000_000,
      purchase_date: '1405-10-05',
      meta: { brand: 'ایران‌خودرو', estimated_value: 800_000_000 }
    }
  });
  assert.equal(assetRes.status, 201);

  const payRes = await req(env, '/api/investments/settlements', {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 1, direction: 'to_partner', amount: 50_000_000, payment_date: '1405-10-06', effective_at: 1500, idempotency_key: 'settle-1', note: 'علی‌الحساب' }
  });
  assert.equal(payRes.status, 201);

  const fund = await req(env, '/api/investments/fund', { cookie: adminCookie });
  assert.equal(fund.status, 200);
  assert.equal(fund.data.summary.total_net_capital, 1_000_000_000);
  assert.equal(fund.data.summary.active_assets_value, 800_000_000);
  assert.equal(fund.data.summary.unrealized_pl, 100_000_000);
  assert.equal(fund.data.summary.realized_pl, 0);
  assert.equal(fund.data.summary.fund_cash, 250_000_000);
  assert.equal(fund.data.partners[0].share_pct, 60);
  assert.equal(fund.data.partners[1].share_pct, 40);
  assert.equal(fund.data.partners[1].reimbursable_owed, 15_000_000);
  assert.ok(fund.data.trend.length >= 3);

  const p1 = await req(env, '/api/investments/partners/1', { cookie: adminCookie });
  assert.equal(p1.status, 200);
  assert.equal(p1.data.partner.net_contribution, 600_000_000);
  assert.equal(p1.data.partner.allocated_unrealized_pl, 60_000_000);
  assert.equal(p1.data.partner.settled_to_partner, 50_000_000);
  assert.equal(p1.data.partner.settlement_balance, 550_000_000);
  assert.equal(p1.data.capital_history.length, 3);
  assert.equal(p1.data.settlement_payments.length, 1);
  assert.equal(p1.data.active_asset_shares.length, 1);
  assert.equal(p1.data.active_asset_shares[0].partner_unrealized_pl, 60_000_000);
});

test('Fund API: idempotent migration skips soft-deleted assets and never double-counts active legacy txns', async () => {
  const { db, env, adminCookie } = await makeEnv();
  const ts = Date.now();
  // Seed one soft-deleted asset with a txn (like live D1) and one live asset with a txn
  await db.prepare(
    "INSERT INTO investment_assets(id,title,asset_type,status,purchase_price,purchase_date,seller,purchase_note,sale_price,sale_fees,sale_date,buyer,sale_note,sale_snapshot_json,settlement_status,meta_json,note,created_by,updated_by,created_at,updated_at,deleted_at) VALUES('del-1','پراید حذفی','car','active',500000000,'1405-10-01','','',NULL,0,NULL,'','',NULL,'none','{}','','hasan','hasan',?,?,?)"
  ).bind(ts, ts, ts).run();
  await db.prepare(
    "INSERT INTO investment_asset_partner_txns(id,asset_id,partner_slot,kind,amount,txn_date,txn_month,note,created_by,updated_by,created_at,updated_at,deleted_at) VALUES('t-del','del-1',1,'deposit',500000000,'1405-10-01','1405-10','deleted','hasan','hasan',?,?,NULL)"
  ).bind(ts, ts).run();

  await db.prepare(
    "INSERT INTO investment_assets(id,title,asset_type,status,purchase_price,purchase_date,seller,purchase_note,sale_price,sale_fees,sale_date,buyer,sale_note,sale_snapshot_json,settlement_status,meta_json,note,created_by,updated_by,created_at,updated_at,deleted_at) VALUES('live-1','زمین فعال','land','active',300000000,'1405-10-02','','',NULL,0,NULL,'','',NULL,'none','{}','','hasan','hasan',?,?,NULL)"
  ).bind(ts, ts).run();
  await db.prepare(
    "INSERT INTO investment_asset_partner_txns(id,asset_id,partner_slot,kind,amount,txn_date,txn_month,note,created_by,updated_by,created_at,updated_at,deleted_at) VALUES('t-live','live-1',2,'deposit',300000000,'1405-10-02','1405-10','active','hasan','hasan',?,?,NULL)"
  ).bind(ts, ts).run();

  const f1 = await req(env, '/api/investments/fund', { cookie: adminCookie });
  assert.equal(f1.status, 200);
  assert.equal(f1.data.summary.total_net_capital, 300_000_000);
  assert.equal(f1.data.partners[0].net_contribution, 0); // soft-deleted asset txn skipped!
  assert.equal(f1.data.partners[1].net_contribution, 300_000_000); // live asset txn migrated!

  // Second call must not double-count
  const f2 = await req(env, '/api/investments/fund', { cookie: adminCookie });
  assert.equal(f2.data.summary.total_net_capital, 300_000_000);
  assert.equal(f2.data.ledger.length, 1);
});
