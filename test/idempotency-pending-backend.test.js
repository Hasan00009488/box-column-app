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
  const mod = await import(pathToFileURL(path.join(root, 'src', 'worker.generated.js')).href + '?idem=' + Date.now() + '-' + Math.random());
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

async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Buffer.from(digest).toString('base64url');
}

test('same idempotency key inside the pending window returns 409 with structured code IDEMPOTENCY_PENDING', async () => {
  const { db, call, adminCookie } = await boot();
  const body = { type: 'note.create', payload: { note_date: '2026-12-01', body: 'pending-check' } };
  // Simulate the first attempt still being processed: a fresh pending row
  // whose hash matches this exact body (same sha256Base64Url the worker uses).
  const hash = await sha256Base64Url(JSON.stringify(body));
  await db.prepare(
    'INSERT INTO idempotency_keys(actor_email,key,response,created_at) VALUES(?,?,?,?)'
  ).bind(ADMIN_EMAIL, 'pending-key-1', JSON.stringify({ hash, pending: true }), Date.now()).run();

  const res = await call('/api/action', {
    method: 'POST', cookie: adminCookie, body,
    headers: { 'idempotency-key': 'pending-key-1' },
  });
  assert.equal(res.status, 409, JSON.stringify(res.data));
  assert.equal(res.data.code, 'IDEMPOTENCY_PENDING', 'structured code lets clients retry without matching Persian text');
  assert.match(res.data.error || '', /در حال انجام/, 'Persian message kept for older clients');

  // The pending row must survive untouched so the retry can replay it.
  const row = await db.prepare('SELECT response FROM idempotency_keys WHERE key=?').bind('pending-key-1').first();
  assert.ok(row, 'pending row kept');
  assert.equal(JSON.parse(row.response).pending, true);
});

test('same key with a different body inside the pending window is still a hard 409 conflict (no code)', async () => {
  const { db, call, adminCookie } = await boot();
  const firstBody = { type: 'note.create', payload: { note_date: '2026-12-01', body: 'first' } };
  const hash = await sha256Base64Url(JSON.stringify(firstBody));
  await db.prepare(
    'INSERT INTO idempotency_keys(actor_email,key,response,created_at) VALUES(?,?,?,?)'
  ).bind(ADMIN_EMAIL, 'pending-key-2', JSON.stringify({ hash, pending: true }), Date.now()).run();

  const res = await call('/api/action', {
    method: 'POST', cookie: adminCookie,
    body: { type: 'note.create', payload: { note_date: '2026-12-01', body: 'different' } },
    headers: { 'idempotency-key': 'pending-key-2' },
  });
  assert.equal(res.status, 409, JSON.stringify(res.data));
  assert.notEqual(res.data.code, 'IDEMPOTENCY_PENDING', 'hash mismatch must not be treated as retryable pending');
});
