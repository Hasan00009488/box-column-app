import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createMemoryDb } from './memory-d1.mjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function cookieFrom(res) {
  const raw = res.headers.get('set-cookie') || '';
  const m = /__Host-box-session=([^;]+)/.exec(raw);
  return m ? '__Host-box-session=' + m[1] : '';
}

async function call(worker, env, pathname, { method = 'GET', cookie = '', body, origin = 'https://boxcolumnapp.dpdns.org', includeAppHeader = true } = {}) {
  const headers = {};
  if (includeAppHeader) headers['x-box-app'] = '1';
  if (cookie) headers.cookie = cookie;
  if (method !== 'GET' && method !== 'HEAD') {
    if (origin) headers.origin = origin;
    headers['content-type'] = 'application/json';
  }
  return worker.fetch(new Request('https://boxcolumnapp.dpdns.org' + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { waitUntil() {} });
}

async function bootHarness() {
  const db = createMemoryDb();
  for (const name of (await readdir(path.join(root, 'migrations'))).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(await readFile(path.join(root, 'migrations', name), 'utf8'));
  }
  const mod = await import(pathToFileURL(path.join(root, 'src', 'worker.generated.js')).href + '?inv=' + Date.now() + Math.random());
  const worker = mod.default;
  const env = {
    DB: db,
    ASSETS: { async fetch() { return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }); } },
    ADMIN_EMAIL: 'hasan@rasin.test',
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false',
  };

  // Setup admin (partner_slot = 1)
  const setupRes = await call(worker, env, '/api/auth/setup', {
    method: 'POST',
    body: { email: env.ADMIN_EMAIL, password: 'correct horse battery' },
  });
  assert.equal(setupRes.status, 200);
  const adminCookie = cookieFrom(setupRes);

  // Create editor (partner_slot = 2) and viewer (partner_slot = 3)
  const { hashPassword } = await import(pathToFileURL(path.join(root, 'src', 'auth.js')).href);
  const mkUser = async (email, display_name, role, partner_slot) => {
    const ts = Date.now();
    const uid = 'u-' + role + '-' + partner_slot;
    const hashed = await hashPassword('partner password 123');
    await db.prepare(
      'INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,0,?,?)'
    ).bind(uid, email, display_name, role, partner_slot, hashed.password_hash, hashed.password_salt, hashed.password_iterations, ts, ts).run();
    const login = await call(worker, env, '/api/auth/login', {
      method: 'POST',
      body: { email, password: 'partner password 123' },
    });
    assert.equal(login.status, 200, 'login should succeed: ' + await login.clone().text());
    return cookieFrom(login);
  };
  const editorCookie = await mkUser('partner2@rasin.test', 'امین', 'editor', 2);
  const viewerCookie = await mkUser('partner3@rasin.test', 'نظرگیر', 'viewer', 3);

  const togglePreview = async (enabled, cookie = adminCookie) => {
    const r = await call(worker, env, '/api/preview-channel', {
      method: 'POST',
      cookie,
      body: { enabled },
    });
    return r;
  };

  return { db, worker, env, adminCookie, editorCookie, viewerCookie, togglePreview };
}

// Valid minimal magic-byte payloads
const VALID_JPEG_B64 = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]).toString('base64');
const VALID_PNG_B64 = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52]).toString('base64');
const VALID_WEBP_B64 = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x14, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]).toString('base64');
const FAKE_SVG_B64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
const FAKE_HTML_B64 = Buffer.from('<!doctype html><html><body>hi</body></html>').toString('base64');

test('A1-A3: strict admin + preview gate, headers, CSRF, stable /api/state & sw.js isolation', async () => {
  const { worker, env, adminCookie, editorCookie, viewerCookie, togglePreview } = await bootHarness();

  // Unauthenticated -> 401 with private, no-store + Vary: Cookie
  const unauth = await call(worker, env, '/api/investments');
  assert.equal(unauth.status, 401);
  assert.match(unauth.headers.get('cache-control') || '', /private.*no-store|no-store.*private/i);
  assert.match(unauth.headers.get('vary') || '', /cookie/i);

  // Non-admin (editor & viewer) -> 403
  for (const ck of [editorCookie, viewerCookie]) {
    const r = await call(worker, env, '/api/investments', { cookie: ck });
    assert.equal(r.status, 403);
    assert.match(r.headers.get('cache-control') || '', /private.*no-store/i);
    assert.match(r.headers.get('vary') || '', /cookie/i);
  }

  // Admin WITHOUT preview channel -> 200 on stable (promoted in v80, admin-only with private no-store)
  const adminNoPv = await call(worker, env, '/api/investments', { cookie: adminCookie });
  assert.equal(adminNoPv.status, 200);
  const noPvBody = await adminNoPv.json();
  assert.equal(noPvBody.ok, true);
  assert.match(adminNoPv.headers.get('cache-control') || '', /private.*no-store/i);

  // Enable preview channel -> 200
  assert.equal((await togglePreview(true)).status, 200);
  const adminWithPv = await call(worker, env, '/api/investments', { cookie: adminCookie });
  assert.equal(adminWithPv.status, 200);
  assert.match(adminWithPv.headers.get('cache-control') || '', /private.*no-store/i);
  assert.match(adminWithPv.headers.get('vary') || '', /cookie/i);
  const listData = await adminWithPv.json();
  assert.equal(listData.ok, true);
  assert.deepEqual(listData.assets, []);
  assert.equal(listData.partnerNames[1], 'حسن');
  assert.equal(listData.partnerNames[2], 'امین');
  assert.equal(listData.partnerNames[3], 'نظرگیر');

  // CSRF check: missing x-box-app header on POST -> 403
  const noCsrf = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    includeAppHeader: false,
    body: { title: 'تست CSRF', asset_type: 'car' },
  });
  assert.equal(noCsrf.status, 403);

  // Stable /api/state must not expose investment_assets
  const stateRes = await call(worker, env, '/api/state', { cookie: adminCookie });
  assert.equal(stateRes.status, 200);
  const stateJson = await stateRes.json();
  assert.equal('investment_assets' in stateJson, false);

  // sw.js explicitly bypasses /api/investments
  const swText = await readFile(path.join(root, 'public', 'sw.js'), 'utf8');
  assert.match(swText, /\/api\/investments/);
});

test('C1, C2, C3, C5: 1/2/3 unequal partners, partner vs pool expenses, BigInt multi-billion & exact rounding', async () => {
  const { worker, env, adminCookie, togglePreview } = await bootHarness();
  assert.equal((await togglePreview(true)).status, 200);

  // C1a: 1 partner (100%) with partner-paid expense: 100M deposit + 10M partner1 expense -> cost 110M, sell 130M -> profit 20M, settlement 130M
  let r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'پژو ۲۰۷',
      asset_type: 'car',
      purchase_price: 100_000_000,
      purchase_date: '1405-01-10',
      meta: { brand: 'ایران‌خودرو', model: '۲۰۷ اتومات', year: 1403, mileage: 12000, plate: '12ب345-66' },
      contributions: [{ partner_slot: 1, amount: 100_000_000, txn_date: '1405-01-10' }],
    },
  });
  assert.equal(r.status, 201);
  const c1a = (await r.json()).asset;
  r = await call(worker, env, `/api/investments/${c1a.id}/expenses`, {
    method: 'POST',
    cookie: adminCookie,
    body: { amount: 10_000_000, exp_date: '1405-01-15', category: 'تعمیر', payer: 'partner1' },
  });
  assert.equal(r.status, 201);
  const c1aExp = (await r.json()).asset;
  assert.equal(c1aExp.summary.total_capital, 110_000_000);
  assert.equal(c1aExp.summary.cost_basis, 110_000_000);

  r = await call(worker, env, `/api/investments/${c1a.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 130_000_000, sale_fees: 0, sale_date: '1405-02-01' },
  });
  assert.equal(r.status, 200);
  const c1aSold = (await r.json()).asset;
  assert.equal(c1aSold.summary.sale_summary.net_profit, 20_000_000);
  assert.deepEqual(c1aSold.summary.sale_summary.profit_shares, [20_000_000, 0, 0]);
  assert.deepEqual(c1aSold.summary.sale_summary.settlements, [130_000_000, 0, 0]);

  // C1b + C5 (pool expense without double-counting): 100M deposit + 10M shared pool expense -> cost 110M, sell 130M -> netProceeds 120M, profit 20M, settlement 120M
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'زمین تست استخر هزینه',
      asset_type: 'land',
      purchase_price: 100_000_000,
      purchase_date: '1405-01-10',
      meta: { area_sqm: 250, location: 'تهران', deed_status: 'تک‌برگ' },
      contributions: [{ partner_slot: 1, amount: 100_000_000, txn_date: '1405-01-10' }],
    },
  });
  const c1b = (await r.json()).asset;
  await call(worker, env, `/api/investments/${c1b.id}/expenses`, {
    method: 'POST',
    cookie: adminCookie,
    body: { amount: 10_000_000, exp_date: '1405-01-20', category: 'کمیسیون', payer: 'shared' },
  });
  r = await call(worker, env, `/api/investments/${c1b.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 130_000_000, sale_fees: 0, sale_date: '1405-02-05' },
  });
  const c1bSold = (await r.json()).asset;
  assert.equal(c1bSold.summary.sale_summary.cost_basis, 110_000_000);
  assert.equal(c1bSold.summary.sale_summary.net_proceeds, 120_000_000);
  assert.equal(c1bSold.summary.sale_summary.net_profit, 20_000_000);
  assert.deepEqual(c1bSold.summary.sale_summary.settlements, [120_000_000, 0, 0]);

  // C2: 2 unequal partners (70% / 30%)
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'هایما S7',
      asset_type: 'car',
      purchase_date: '1405-01-05',
      contributions: [
        { partner_slot: 1, amount: 700_000_000, txn_date: '1405-01-05' },
        { partner_slot: 2, amount: 300_000_000, txn_date: '1405-01-05' },
      ],
    },
  });
  const c2 = (await r.json()).asset;
  assert.deepEqual(c2.summary.shares_pct, [70, 30, 0]);
  r = await call(worker, env, `/api/investments/${c2.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 1_100_000_000, sale_fees: 0, sale_date: '1405-02-10' },
  });
  const c2Sold = (await r.json()).asset;
  assert.deepEqual(c2Sold.summary.sale_summary.profit_shares, [70_000_000, 30_000_000, 0]);
  assert.deepEqual(c2Sold.summary.sale_summary.settlements, [770_000_000, 330_000_000, 0]);

  // C3a: Exact حسابرس example (600M + 50M partner1 exp = 650M, partner2 = 400M, partner3 = 0; sell 1.25B -> profit 200M)
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'مثال حسابرس',
      asset_type: 'car',
      purchase_date: '1405-01-01',
      contributions: [
        { partner_slot: 1, amount: 600_000_000, txn_date: '1405-01-01' },
        { partner_slot: 2, amount: 400_000_000, txn_date: '1405-01-01' },
      ],
    },
  });
  const c3a = (await r.json()).asset;
  await call(worker, env, `/api/investments/${c3a.id}/expenses`, {
    method: 'POST',
    cookie: adminCookie,
    body: { amount: 50_000_000, exp_date: '1405-01-10', category: 'تعمیر', payer: 'partner1' },
  });
  r = await call(worker, env, `/api/investments/${c3a.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 1_250_000_000, sale_fees: 0, sale_date: '1405-02-01' },
  });
  const c3aSold = (await r.json()).asset;
  assert.deepEqual(c3aSold.summary.sale_summary.profit_shares, [123_809_524, 76_190_476, 0]);
  assert.deepEqual(c3aSold.summary.sale_summary.settlements, [773_809_524, 476_190_476, 0]);

  // C3b: 3 equal partners indivisible 10,000,000 / 3
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'تقسیم سه‌نفره',
      asset_type: 'other',
      purchase_date: '1405-01-01',
      contributions: [
        { partner_slot: 1, amount: 10_000_000, txn_date: '1405-01-01' },
        { partner_slot: 2, amount: 10_000_000, txn_date: '1405-01-01' },
        { partner_slot: 3, amount: 10_000_000, txn_date: '1405-01-01' },
      ],
    },
  });
  const c3b = (await r.json()).asset;
  r = await call(worker, env, `/api/investments/${c3b.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 40_000_000, sale_fees: 0, sale_date: '1405-02-01' },
  });
  const c3bSold = (await r.json()).asset;
  assert.deepEqual(c3bSold.summary.sale_summary.profit_shares, [3_333_334, 3_333_333, 3_333_333]);
  assert.equal(c3bSold.summary.sale_summary.profit_shares.reduce((a, b) => a + b, 0), 10_000_000);

  // C3c: Multi-billion BigInt safety (> 5B where amount * C_i exceeds Number.MAX_SAFE_INTEGER)
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'زمین چندمیلیاردی',
      asset_type: 'land',
      purchase_date: '1405-01-01',
      contributions: [
        { partner_slot: 1, amount: 6_000_000_000, txn_date: '1405-01-01' },
        { partner_slot: 2, amount: 4_000_000_000, txn_date: '1405-01-01' },
        { partner_slot: 3, amount: 2_000_000_000, txn_date: '1405-01-01' },
      ],
    },
  });
  const c3c = (await r.json()).asset;
  r = await call(worker, env, `/api/investments/${c3c.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 15_000_000_001, sale_fees: 0, sale_date: '1405-03-01' },
  });
  const c3cSold = (await r.json()).asset;
  const ss = c3cSold.summary.sale_summary;
  assert.equal(ss.net_profit, 3_000_000_001);
  assert.equal(ss.profit_shares.reduce((a, b) => a + b, 0), 3_000_000_001);
  assert.equal(ss.settlements.reduce((a, b) => a + b, 0), 15_000_000_001);
});

test('C4, C6, C7, C8: withdrawals, negative-capital guard, sold lock, cancel-sale, loss & negative net proceeds', async () => {
  const { worker, env, adminCookie, togglePreview } = await bootHarness();
  assert.equal((await togglePreview(true)).status, 200);

  // Create asset with zero initial capital -> C8: selling with 0 total capital fails 400
  let r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: { title: 'دارایی بدون سرمایه', asset_type: 'car', purchase_date: '1405-01-01' },
  });
  const a = (await r.json()).asset;
  r = await call(worker, env, `/api/investments/${a.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 50_000_000, sale_date: '1405-01-10' },
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'ZERO_CAPITAL');

  // C4: Multi-step deposit & withdrawal
  r = await call(worker, env, `/api/investments/${a.id}/txns`, {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 1, kind: 'deposit', amount: 100_000_000, txn_date: '1405-01-02' },
  });
  assert.equal(r.status, 201);
  const dep1Id = (await r.json()).id;

  r = await call(worker, env, `/api/investments/${a.id}/txns`, {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 2, kind: 'deposit', amount: 100_000_000, txn_date: '1405-01-02' },
  });
  assert.equal(r.status, 201);

  // Over-withdrawal (>100M) -> 400 NEGATIVE_CAPITAL
  r = await call(worker, env, `/api/investments/${a.id}/txns`, {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 1, kind: 'withdrawal', amount: 120_000_000, txn_date: '1405-01-03' },
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'NEGATIVE_CAPITAL');

  // Valid partial withdrawal of 50M by partner 1 -> C1=50M, C2=100M
  r = await call(worker, env, `/api/investments/${a.id}/txns`, {
    method: 'POST',
    cookie: adminCookie,
    body: { partner_slot: 1, kind: 'withdrawal', amount: 50_000_000, txn_date: '1405-01-03' },
  });
  assert.equal(r.status, 201);
  assert.deepEqual((await r.json()).asset.summary.capitals, [50_000_000, 100_000_000, 0]);

  // Deleting deposit dep1Id (100M) would leave partner 1 at -50M -> 400 NEGATIVE_CAPITAL
  r = await call(worker, env, `/api/investments/${a.id}/txns/${dep1Id}`, {
    method: 'DELETE',
    cookie: adminCookie,
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'NEGATIVE_CAPITAL');

  // C7a: Loss sale (sell for 134,999,999 vs 150,000,000 capital -> net profit -15,000,001)
  r = await call(worker, env, `/api/investments/${a.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 134_999_999, sale_fees: 0, sale_date: '1405-02-01' },
  });
  assert.equal(r.status, 200);
  const soldLoss = (await r.json()).asset;
  assert.equal(soldLoss.summary.sale_summary.net_profit, -15_000_001);
  assert.equal(soldLoss.summary.sale_summary.profit_shares[2], 0);
  assert.equal(soldLoss.summary.sale_summary.profit_shares.reduce((x, y) => x + y, 0), -15_000_001);
  assert.equal(soldLoss.summary.sale_summary.settlements.reduce((x, y) => x + y, 0), 134_999_999);

  // C6: Sold lock on PUT, POST /txns, POST /expenses, POST /photos, DELETE asset -> all 409
  assert.equal((await call(worker, env, `/api/investments/${a.id}`, { method: 'PUT', cookie: adminCookie, body: { title: 'تغییر قفل' } })).status, 409);
  assert.equal((await call(worker, env, `/api/investments/${a.id}/txns`, { method: 'POST', cookie: adminCookie, body: { partner_slot: 1, kind: 'deposit', amount: 1000, txn_date: '1405-02-02' } })).status, 409);
  assert.equal((await call(worker, env, `/api/investments/${a.id}/expenses`, { method: 'POST', cookie: adminCookie, body: { amount: 1000, exp_date: '1405-02-02', payer: 'shared' } })).status, 409);
  assert.equal((await call(worker, env, `/api/investments/${a.id}/photos`, { method: 'POST', cookie: adminCookie, body: { dataBase64: VALID_JPEG_B64 } })).status, 409);
  assert.equal((await call(worker, env, `/api/investments/${a.id}`, { method: 'DELETE', cookie: adminCookie })).status, 409);

  // Cancel sale -> unlocks asset, clears snapshot, allows extreme loss with negative NetProceeds
  r = await call(worker, env, `/api/investments/${a.id}/cancel-sale`, { method: 'POST', cookie: adminCookie, body: {} });
  assert.equal(r.status, 200);
  const unlocked = (await r.json()).asset;
  assert.equal(unlocked.status, 'active');
  assert.equal(unlocked.summary.sale_summary, null);

  // C7b: Extreme loss where sale_fees > sale_price -> negative NetProceeds
  r = await call(worker, env, `/api/investments/${a.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 10_000_000, sale_fees: 25_000_000, sale_date: '1405-02-15' },
  });
  assert.equal(r.status, 200);
  const extremeLoss = (await r.json()).asset.summary.sale_summary;
  assert.equal(extremeLoss.net_proceeds, -15_000_000);
  assert.equal(extremeLoss.net_profit, -165_000_000);
  assert.deepEqual(extremeLoss.settlements, [-5_000_000, -10_000_000, 0]);
  assert.equal(extremeLoss.settlements.reduce((x, y) => x + y, 0), -15_000_000);
});

test('C9 + Dashboard invariants: validation, Persian digits, meta_json sanitization & dashboard totals', async () => {
  const { worker, env, adminCookie, togglePreview } = await bootHarness();
  assert.equal((await togglePreview(true)).status, 200);

  // Invalid Jalali date 1405-09-31 -> 400
  let r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: { title: 'تست تاریخ', asset_type: 'car', purchase_date: '1405-09-31' },
  });
  assert.equal(r.status, 400);

  // Decimal comma / float rejected -> 400
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: { title: 'تست اعشار', asset_type: 'car', purchase_price: '12,5' },
  });
  assert.equal(r.status, 400);

  // Persian digits + meta_json allowlist stripping unknown keys + custom_fields
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'زمین شمال',
      asset_type: 'land',
      purchase_price: '۵۰۰,۰۰۰,۰۰۰',
      purchase_date: '۱۴۰۵-۰۳-۱۰',
      meta: {
        area_sqm: '350',
        location: 'گیلان',
        national_id_secret: 'SHOULD_BE_STRIPPED',
        custom_fields: [{ label: 'بر زمین', value: '۱۲ متر' }],
      },
      contributions: [
        { partner_slot: 1, amount: '۳۰۰۰۰۰۰۰۰', txn_date: '۱۴۰۵-۰۳-۱۰' },
        { partner_slot: 3, amount: '۲۰۰۰۰۰۰۰۰', txn_date: '۱۴۰۵-۰۳-۱۰' },
      ],
    },
  });
  assert.equal(r.status, 201);
  const land = (await r.json()).asset;
  assert.equal(land.purchase_price, 500_000_000);
  assert.equal(land.meta.area_sqm, 350);
  assert.equal('national_id_secret' in land.meta, false);
  assert.equal(land.meta.custom_fields[0].label, 'بر زمین');

  // sale_date < purchase_date -> 400
  r = await call(worker, env, `/api/investments/${land.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 600_000_000, sale_date: '1405-02-01' },
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'INVALID_SALE_DATE');

  // Create a second asset and sell it to check dashboard invariants across active + sold
  r = await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'خودرو فروخته‌شده',
      asset_type: 'car',
      purchase_date: '1405-01-01',
      contributions: [
        { partner_slot: 1, amount: 400_000_000, txn_date: '1405-01-01' },
        { partner_slot: 2, amount: 200_000_000, txn_date: '1405-01-01' },
      ],
    },
  });
  const soldCar = (await r.json()).asset;
  await call(worker, env, `/api/investments/${soldCar.id}/sell`, {
    method: 'POST',
    cookie: adminCookie,
    body: { sale_price: 750_000_000, sale_fees: 0, sale_date: '1405-02-01' },
  });

  const dashRes = await call(worker, env, '/api/investments', { cookie: adminCookie });
  const { dashboard } = await dashRes.json();
  assert.equal(dashboard.engaged_capital, 500_000_000);
  assert.equal(dashboard.realized_profit, 150_000_000);
  assert.equal(
    dashboard.per_partner.reduce((sum, p) => sum + p.engaged_capital, 0),
    dashboard.engaged_capital
  );
  assert.equal(
    dashboard.per_partner.reduce((sum, p) => sum + p.realized_profit, 0),
    dashboard.realized_profit
  );
});

test('Photos & Magic Bytes: valid JPEG/PNG/WebP, spoofed SVG/HTML rejected, max 10 photos, secure GET headers', async () => {
  const { worker, env, adminCookie, togglePreview } = await bootHarness();
  assert.equal((await togglePreview(true)).status, 200);

  const asset = (await (await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: { title: 'دارایی عکسی', asset_type: 'car' },
  })).json()).asset;

  // Reject spoofed SVG claiming to be PNG
  let r = await call(worker, env, `/api/investments/${asset.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: 'data:image/png;base64,' + FAKE_SVG_B64, mimeType: 'image/png' },
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'INVALID_IMAGE_MAGIC');

  // Reject spoofed HTML
  r = await call(worker, env, `/api/investments/${asset.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: FAKE_HTML_B64, mimeType: 'image/jpeg' },
  });
  assert.equal(r.status, 400);

  // Accept valid JPEG, PNG, WebP
  const jpegRes = await call(worker, env, `/api/investments/${asset.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: VALID_JPEG_B64, caption: 'نمای جلو' },
  });
  assert.equal(jpegRes.status, 201);
  const jpegPhoto = (await jpegRes.json()).photo;
  assert.equal(jpegPhoto.mime_type, 'image/jpeg');
  assert.equal(jpegPhoto.is_cover, 1);

  const pngRes = await call(worker, env, `/api/investments/${asset.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: VALID_PNG_B64 },
  });
  assert.equal(pngRes.status, 201);
  assert.equal((await pngRes.json()).photo.mime_type, 'image/png');

  const webpRes = await call(worker, env, `/api/investments/${asset.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: VALID_WEBP_B64, is_cover: true },
  });
  assert.equal(webpRes.status, 201);
  const webpPhoto = (await webpRes.json()).photo;
  assert.equal(webpPhoto.mime_type, 'image/webp');
  assert.equal(webpPhoto.is_cover, 1);

  // GET photo headers
  const getPh = await call(worker, env, `/api/investments/photos/${webpPhoto.id}`, { cookie: adminCookie });
  assert.equal(getPh.status, 200);
  assert.equal(getPh.headers.get('content-type'), 'image/webp');
  assert.equal(getPh.headers.get('x-content-type-options'), 'nosniff');
  assert.match(getPh.headers.get('cache-control') || '', /private.*no-store/i);
  assert.match(getPh.headers.get('vary') || '', /cookie/i);

  // Fill up to 10 photos, then 11th must fail with 400 PHOTO_LIMIT_REACHED
  for (let i = 3; i < 10; i++) {
    const up = await call(worker, env, `/api/investments/${asset.id}/photos`, {
      method: 'POST',
      cookie: adminCookie,
      body: { dataBase64: VALID_JPEG_B64 },
    });
    assert.equal(up.status, 201);
  }
  const eleventh = await call(worker, env, `/api/investments/${asset.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: VALID_JPEG_B64 },
  });
  assert.equal(eleventh.status, 400);
  assert.equal((await eleventh.json()).code, 'PHOTO_LIMIT_REACHED');

  // Delete a photo
  const delPh = await call(worker, env, `/api/investments/photos/${jpegPhoto.id}`, { method: 'DELETE', cookie: adminCookie });
  assert.equal(delPh.status, 200);
});

test('Backup & Restore: old backup preserves investment tables; new backup restores cleanly with orphan photo cleanup', async () => {
  const { db, worker, env, adminCookie, togglePreview } = await bootHarness();
  assert.equal((await togglePreview(true)).status, 200);

  // Create an asset + txn + expense + photo
  const asset1 = (await (await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      title: 'ماشین بکاپ ۱',
      asset_type: 'car',
      purchase_date: '1405-01-10',
      contributions: [{ partner_slot: 1, amount: 250_000_000, txn_date: '1405-01-10' }],
    },
  })).json()).asset;
  await call(worker, env, `/api/investments/${asset1.id}/expenses`, {
    method: 'POST',
    cookie: adminCookie,
    body: { amount: 5_000_000, exp_date: '1405-01-12', payer: 'shared' },
  });
  const ph1 = (await (await call(worker, env, `/api/investments/${asset1.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: VALID_PNG_B64 },
  })).json()).photo;

  // 1) Simulate an OLD backup without any investment_* keys
  const oldBackupData = {
    users: [], projects: [], phases: [], priorities: [], box_columns: [],
    company_payments: [], partner_payouts: [], expenses: [], attendance: [],
    daily_notes: [], invoices: [], invoice_columns: [],
  };
  await db.prepare('INSERT INTO backups(id,kind,label,payload,created_at) VALUES(?,?,?,?,?)')
    .bind('old-bak-1', 'manual', 'old', JSON.stringify({ version: 1, created_at: Date.now() - 10000, data: oldBackupData }), Date.now() - 10000).run();

  const restoreOld = await call(worker, env, '/api/action', {
    method: 'POST',
    cookie: adminCookie,
    body: { type: 'backup.restore', payload: { id: 'old-bak-1' } },
  });
  assert.equal(restoreOld.status, 200, 'old backup restore must succeed: ' + await restoreOld.text());

  // Investment asset & photo MUST remain untouched after restoring old backup
  const afterOld = await (await call(worker, env, '/api/investments', { cookie: adminCookie })).json();
  assert.equal(afterOld.assets.length, 1);
  assert.equal(afterOld.assets[0].id, asset1.id);
  assert.equal(afterOld.assets[0].photos.length, 1);

  // 2) Take a NEW manual backup via backup.create action
  const mkManual = await call(worker, env, '/api/action', {
    method: 'POST',
    cookie: adminCookie,
    body: { type: 'backup.create', payload: {} },
  });
  assert.equal(mkManual.status, 200);
  const manualRow = await db.prepare("SELECT id, payload FROM backups WHERE kind='manual' ORDER BY created_at DESC LIMIT 1").first();
  const parsedManual = JSON.parse(manualRow.payload);
  assert.equal(parsedManual.data.investment_assets.length, 1);
  assert.equal(parsedManual.data.investment_asset_partner_txns.length, 1);
  assert.equal(parsedManual.data.investment_asset_expenses.length, 1);
  assert.equal(parsedManual.data.investment_asset_photos.length, 1);

  // Create a second asset + photo, then restore a photo-free backup containing ONLY asset1 -> asset2's photo becomes orphan and must be cleaned up, while asset1's photo survives!
  const asset2 = (await (await call(worker, env, '/api/investments', {
    method: 'POST',
    cookie: adminCookie,
    body: { title: 'ماشین موقت ۲', asset_type: 'car' },
  })).json()).asset;
  const ph2 = (await (await call(worker, env, `/api/investments/${asset2.id}/photos`, {
    method: 'POST',
    cookie: adminCookie,
    body: { dataBase64: VALID_JPEG_B64 },
  })).json()).photo;

  const photoFreeNewData = { ...parsedManual.data };
  delete photoFreeNewData.investment_asset_photos;
  delete photoFreeNewData.column_photos;
  await db.prepare('INSERT INTO backups(id,kind,label,payload,created_at) VALUES(?,?,?,?,?)')
    .bind('new-no-photos-1', 'manual', 'new-no-photos', JSON.stringify({ version: 1, created_at: Date.now(), data: photoFreeNewData }), Date.now()).run();

  const restoreNoPhotos = await call(worker, env, '/api/action', {
    method: 'POST',
    cookie: adminCookie,
    body: { type: 'backup.restore', payload: { id: 'new-no-photos-1' } },
  });
  assert.equal(restoreNoPhotos.status, 200);

  const afterRestore = await (await call(worker, env, '/api/investments', { cookie: adminCookie })).json();
  assert.equal(afterRestore.assets.length, 1);
  assert.equal(afterRestore.assets[0].id, asset1.id);
  // ph1 survived, ph2 (orphan) was cleaned up!
  assert.equal((await call(worker, env, `/api/investments/photos/${ph1.id}`, { cookie: adminCookie })).status, 200);
  assert.equal((await call(worker, env, `/api/investments/photos/${ph2.id}`, { cookie: adminCookie })).status, 404);
});
