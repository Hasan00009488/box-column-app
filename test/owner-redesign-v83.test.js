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

  // Setup primary owner
  const setup = await call('/api/auth/setup', { method: 'POST', body: { email: 'hasan@rasin.test', password: 'StrongOwnerPassword123!' } });
  assert.equal(setup.status, 200);
  const owner = cookieFrom(setup);

  // Create second admin & normal user
  const u2 = await call('/api/action', {
    method: 'POST', cookie: owner,
    body: { type: 'user.create', payload: { email: 'admin2@rasin.test', display_name: 'مدیر دوم', role: 'admin', password: 'SecondAdminPassword123!' } }
  });
  assert.equal(u2.status, 200);
  await db.prepare('UPDATE users SET must_change_password=0').run();
  const login2 = await call('/api/auth/login', { method: 'POST', body: { email: 'admin2@rasin.test', password: 'SecondAdminPassword123!' } });
  assert.equal(login2.status, 200);
  const secondAdmin = cookieFrom(login2);

  const u3 = await call('/api/action', {
    method: 'POST', cookie: owner,
    body: { type: 'user.create', payload: { email: 'editor@rasin.test', display_name: 'کاربر عادی', role: 'editor', password: 'NormalUserPassword123!' } }
  });
  assert.equal(u3.status, 200);
  await db.prepare('UPDATE users SET must_change_password=0').run();
  const login3 = await call('/api/auth/login', { method: 'POST', body: { email: 'editor@rasin.test', password: 'NormalUserPassword123!' } });
  assert.equal(login3.status, 200);
  const normalUser = cookieFrom(login3);

  return { db, env, call, owner, secondAdmin, normalUser };
}

test('v83 owner-only gating: assets and portfolio APIs allow only primary owner', async () => {
  const { call, owner, secondAdmin, normalUser } = await boot();

  // Owner gets 200 on redesign assets and portfolio API
  for (const p of ['/__personal/owner-redesign.js', '/__personal/owner-redesign.css', '/api/personal/portfolio']) {
    const r = await call(p, { cookie: owner });
    assert.equal(r.status, 200, 'owner should access ' + p);
    assert.match(r.headers.get('cache-control') || '', /no-store/);
  }

  // Second admin gets 403 on all owner assets and portfolio APIs
  for (const p of ['/__personal/owner-redesign.js', '/__personal/owner-redesign.css', '/api/personal/portfolio']) {
    const r = await call(p, { cookie: secondAdmin });
    assert.equal(r.status, 403, 'second admin must get 403 on ' + p);
  }
  const post2 = await call('/api/personal/portfolio/txns', {
    method: 'POST', cookie: secondAdmin,
    body: { kind: 'buy', asset_kind: 'gold', amount: 1000000, tx_date: '1405-10-10' }
  });
  assert.equal(post2.status, 403);

  // Normal user gets 403 on all owner assets and portfolio APIs
  for (const p of ['/__personal/owner-redesign.js', '/__personal/owner-redesign.css', '/api/personal/portfolio']) {
    const r = await call(p, { cookie: normalUser });
    assert.equal(r.status, 403, 'normal user must get 403 on ' + p);
  }

  // Unauthenticated gets 403 on assets and 401 on API
  assert.equal((await call('/__personal/owner-redesign.js')).status, 403);
  assert.equal((await call('/api/personal/portfolio')).status, 401);
});

test('v83 personal portfolio: buy/sell/revalue, idempotency, dashboard net_worth, isolation & backup/restore', async () => {
  const { call, owner, secondAdmin } = await boot();

  // Buy gold 5,000,000 with idempotency_key
  const b1 = await call('/api/personal/portfolio/txns', {
    method: 'POST', cookie: owner,
    body: { kind: 'buy', asset_kind: 'gold', asset_name: 'طلا', amount: 5000000, tx_date: '1405-09-01', idempotency_key: 'idem-gold-1' }
  });
  assert.equal(b1.status, 201);
  assert.equal(b1.data.total_value, 5000000);

  // Duplicate idempotency_key does not double count
  const b1Dup = await call('/api/personal/portfolio/txns', {
    method: 'POST', cookie: owner,
    body: { kind: 'buy', asset_kind: 'gold', asset_name: 'طلا', amount: 5000000, tx_date: '1405-09-01', idempotency_key: 'idem-gold-1' }
  });
  assert.equal(b1Dup.status, 200);
  assert.equal(b1Dup.data.duplicate, true);
  assert.equal(b1Dup.data.total_value, 5000000);

  // Revalue gold to 6,250,000 (+25%)
  const goldId = b1.data.asset_id;
  const rev = await call('/api/personal/portfolio/txns', {
    method: 'POST', cookie: owner,
    body: { kind: 'revalue', asset_id: goldId, amount: 6250000, tx_date: '1405-09-15' }
  });
  assert.equal(rev.status, 201);
  assert.equal(rev.data.total_value, 6250000);
  assert.equal(rev.data.total_profit, 1250000);
  assert.equal(rev.data.growth_pct, 25);

  // Buy USD 4,000,000
  const bUsd = await call('/api/personal/portfolio/txns', {
    method: 'POST', cookie: owner,
    body: { kind: 'buy', asset_kind: 'usd', asset_name: 'دلار', amount: 4000000, tx_date: '1405-09-16' }
  });
  assert.equal(bUsd.status, 201);
  assert.equal(bUsd.data.total_value, 10250000);
  assert.equal(bUsd.data.mix.length, 2);

  // Dashboard includes portfolio and updates net_worth
  const dash = await call('/api/personal/dashboard', { cookie: owner });
  assert.equal(dash.status, 200);
  assert.equal(dash.data.portfolio.total_value, 10250000);
  assert.equal(dash.data.portfolio.total_profit, 1250000);
  assert.equal(dash.data.kpi.net_worth, 10250000);

  // Isolation: second admin sees zero portfolio data in /api/state or events
  const st2 = await call('/api/state', { cookie: secondAdmin });
  assert.equal(st2.status, 200);
  const stStr = JSON.stringify(st2.data);
  assert.ok(!stStr.includes('personal_portfolio'), 'no portfolio table in /api/state');
  assert.ok(!stStr.includes('6250000'), 'no portfolio amounts leaked in /api/state');

  // Private backup & restore preserves portfolio
  const bak = await call('/api/personal/backup', { cookie: owner });
  assert.equal(bak.status, 200);
  assert.equal(bak.data.schema, 'rasin-personal-ledger-v2');
  assert.equal(bak.data.data.personal_portfolio_assets.length, 2);

  // Delete USD txn then restore backup
  await call('/api/personal/portfolio/txns/' + bUsd.data.id, { method: 'DELETE', cookie: owner });
  const afterDel = await call('/api/personal/portfolio', { cookie: owner });
  assert.equal(afterDel.data.total_value, 6250000);

  const rest = await call('/api/personal/restore', { method: 'POST', cookie: owner, body: bak.data });
  assert.equal(rest.status, 200);
  const afterRest = await call('/api/personal/portfolio', { cookie: owner });
  assert.equal(afterRest.data.total_value, 10250000);
});


test('owner column cards: real photos lead/strip/more, shape only without photos, photo click opens lightbox not edit', async () => {
  const js = await readFile('public/__personal/owner-redesign.js', 'utf8');
  const css = await readFile('public/__personal/owner-redesign.css', 'utf8');

  // Photos come from the same c.photos the main columns list uses.
  assert.match(js, /Array\.isArray\(c\.photos\)/);
  // Lead tile = first photo; shape tile remains only as the no-photo fallback.
  assert.match(js, /class="or-col-photo" data-or-photo="0"/);
  assert.match(js, /photos\[0\]\.url/);
  assert.match(js, /'<div class="or-col-cube">' \+ svgCubeTile\(\) \+ '<\/div>'/);
  // Extra photos: small strip (idx 1..3) + "+N" chip opening at idx 4, like the main list.
  assert.match(js, /photos\.slice\(1, 4\)/);
  assert.match(js, /data-or-photo="4"/);
  assert.match(js, /class="or-col-photo-more"/);
  // Photo clicks open the app lightbox and never fall through to column edit.
  assert.match(js, /window\.openPhotoLightbox\(cid, idx\)/);
  assert.match(js, /ev\.stopPropagation\(\)/);
  assert.match(js, /closest\('\[data-or-photo\]'\)/);
  // Tile/strip styling keeps the owner's compact card geometry.
  assert.match(css, /\.or-col-photo img \{[^}]*object-fit: cover/);
  assert.match(css, /\.or-col-thumb \{/);
  assert.match(css, /button\.or-col-photo-more:not\(\.primary\) \{/);
});
