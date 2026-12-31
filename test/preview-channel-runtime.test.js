import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createMemoryDb } from './memory-d1.mjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Runtime checks against the actual Worker handler, with a local SQLite D1
// stand-in and the real public assets. These are HTTP/session checks, not
// source-text assertions.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function assetsBinding() {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      let rel = decodeURIComponent(url.pathname);
      if (rel === '/' || rel.endsWith('/')) rel = '/index.html';
      const file = path.join(root, 'public', rel);
      try {
        const body = await readFile(file);
        const ext = path.extname(file);
        const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
        return new Response(body, { status: 200, headers: { 'content-type': types[ext] || 'application/octet-stream' } });
      } catch {
        const html = await readFile(path.join(root, 'public', 'index.html'));
        return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
    },
  };
}

function cookieFrom(res) {
  const raw = res.headers.get('set-cookie') || '';
  const m = /__Host-box-session=([^;]+)/.exec(raw);
  return m ? '__Host-box-session=' + m[1] : '';
}

async function call(worker, env, pathname, { method = 'GET', cookie = '', body, origin = 'https://boxcolumnapp.dpdns.org' } = {}) {
  const headers = { 'x-box-app': '1' };
  if (cookie) headers.cookie = cookie;
  if (method !== 'GET') {
    headers.origin = origin;
    headers['content-type'] = 'application/json';
  }
  const res = await worker.fetch(new Request('https://boxcolumnapp.dpdns.org' + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { waitUntil() {} });
  return res;
}

test('preview channel runtime: sessions, 403s, headers and toggle', async () => {
  const db = createMemoryDb();
  for (const name of (await readdir(path.join(root, 'migrations'))).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(await readFile(path.join(root, 'migrations', name), 'utf8'));
  }
  const mod = await import(pathToFileURL(path.join(root, 'src', 'worker.js')).href + '?t=' + Date.now());
  const worker = mod.default;
  const env = {
    DB: db,
    ASSETS: await assetsBinding(),
    ADMIN_EMAIL: 'hasantahmasebi2004@gmail.com',
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false',
  };

  const setup = await call(worker, env, '/api/auth/setup', { method: 'POST', body: { email: env.ADMIN_EMAIL, password: 'correct horse battery' } });
  assert.equal(setup.status, 200, await setup.clone().text());
  const adminCookie = cookieFrom(setup);
  assert.ok(adminCookie, 'admin session cookie');

  // Second admin session of the same account must stay independent.
  const login2 = await call(worker, env, '/api/auth/login', { method: 'POST', body: { email: env.ADMIN_EMAIL, password: 'correct horse battery' } });
  assert.equal(login2.status, 200, await login2.clone().text());
  const adminCookieB = cookieFrom(login2);
  assert.ok(adminCookieB && adminCookieB !== adminCookie);

  const now = Date.now();
  db.prepare("INSERT INTO users(id,email,display_name,role,partner_slot,is_active,created_at,updated_at,must_change_password) VALUES(?,?,?,?,?,?,?,?,0)")
    .run('editor-1', 'editor@example.com', 'ویرایشگر', 'editor', 2, 1, now, now);
  const { hashPassword } = await import(pathToFileURL(path.join(root, 'src', 'auth.js')).href);
  const hashed = await hashPassword('editor password 1');
  db.prepare('UPDATE users SET password_hash=?, password_salt=?, password_iterations=? WHERE id=?')
    .run(hashed.password_hash, hashed.password_salt, hashed.password_iterations, 'editor-1');
  const editorLogin = await call(worker, env, '/api/auth/login', { method: 'POST', body: { email: 'editor@example.com', password: 'editor password 1' } });
  assert.equal(editorLogin.status, 200, await editorLogin.clone().text());
  const editorCookie = cookieFrom(editorLogin);
  assert.ok(editorCookie);

  for (const asset of ['/__preview/preview.css', '/__preview/preview.js', '/__preview/preview-init.js']) {
    const anon = await call(worker, env, asset);
    assert.equal(anon.status, 403, 'unauthenticated ' + asset);
    assert.match(anon.headers.get('cache-control') || '', /no-store/);
    assert.match(anon.headers.get('cache-control') || '', /private/);
    assert.match(anon.headers.get('vary') || '', /cookie/i);

    const editor = await call(worker, env, asset, { cookie: editorCookie });
    assert.equal(editor.status, 403, 'non-admin ' + asset);
  }

  const editorVersion = await (await call(worker, env, '/api/app-version', { cookie: editorCookie })).json();
  assert.equal(editorVersion.channel, 'stable');
  assert.equal(editorVersion.version, '85');
  const editorState = await (await call(worker, env, '/api/state', { cookie: editorCookie })).json();
  assert.equal(editorState.previewChannel.channel, 'stable');
  assert.equal(editorState.previewChannel.available, false);

  const editorToggle = await call(worker, env, '/api/preview-channel', { method: 'POST', cookie: editorCookie, body: { enabled: true } });
  assert.equal(editorToggle.status, 403);

  const adminOffHome = await call(worker, env, '/', { cookie: adminCookie });
  assert.equal(adminOffHome.status, 200);
  const adminOffHtml = await adminOffHome.text();
  assert.equal(adminOffHtml.includes('/__preview/'), false);
  assert.notEqual(adminOffHome.headers.get('x-rasin-channel'), 'preview');
  const adminOffVersion = await (await call(worker, env, '/api/app-version', { cookie: adminCookie })).json();
  assert.equal(adminOffVersion.channel, 'stable');
  assert.equal(adminOffVersion.version, '85');

  const on = await call(worker, env, '/api/preview-channel', { method: 'POST', cookie: adminCookie, body: { enabled: true } });
  assert.equal(on.status, 200, await on.clone().text());
  const onBody = await on.json();
  assert.equal(onBody.preview.channel, 'preview');

  const previewHome = await call(worker, env, '/', { cookie: adminCookie });
  const previewHtml = await previewHome.text();
  assert.equal(previewHome.status, 200);
  assert.match(previewHtml, /\/__preview\/preview\.css/);
  assert.match(previewHtml, /rasin-channel/);
  assert.match(previewHome.headers.get('cache-control') || '', /private/);
  assert.match(previewHome.headers.get('cache-control') || '', /no-store/);
  assert.match(previewHome.headers.get('vary') || '', /cookie/i);
  assert.equal(previewHome.headers.get('x-rasin-channel'), 'preview');

  for (const asset of ['/__preview/preview.css', '/__preview/preview.js']) {
    const ok = await call(worker, env, asset, { cookie: adminCookie });
    assert.equal(ok.status, 200, asset);
    assert.match(ok.headers.get('cache-control') || '', /no-store/);
    assert.equal(ok.headers.get('x-rasin-channel'), 'preview');
  }
  const previewVersion = await (await call(worker, env, '/api/app-version', { cookie: adminCookie })).json();
  assert.equal(previewVersion.channel, 'preview');
  assert.match(String(previewVersion.version), /^82-preview\./);

  // Another admin session and a normal user stay on stable at the same time.
  const otherAdminHome = await call(worker, env, '/', { cookie: adminCookieB });
  assert.equal((await otherAdminHome.text()).includes('/__preview/'), false);
  const otherAdminVersion = await (await call(worker, env, '/api/app-version', { cookie: adminCookieB })).json();
  assert.equal(otherAdminVersion.channel, 'stable');
  const editorDuring = await call(worker, env, '/__preview/preview.css', { cookie: editorCookie });
  assert.equal(editorDuring.status, 403);
  const editorDuringVersion = await (await call(worker, env, '/api/app-version', { cookie: editorCookie })).json();
  assert.equal(editorDuringVersion.channel, 'stable');
  const editorDuringState = await (await call(worker, env, '/api/state', { cookie: editorCookie })).json();
  assert.equal(editorDuringState.previewChannel.channel, 'stable');

  // A preview opt-in left over from before the v80 promotion returns to stable.
  const workerSource = await readFile(path.join(root, 'src', 'worker.generated.js'), 'utf8');
  const cutoff = Number(workerSource.match(/var PREVIEW_V80_CUTOFF = (\d+);/)[1]);
  assert.ok(cutoff > 0);
  db.prepare('UPDATE preview_sessions SET enabled_at=?').run(cutoff - 1);
  for (const pathname of ['/', '/index.html']) {
    const legacyHome = await call(worker, env, pathname, { cookie: adminCookie });
    assert.equal(legacyHome.status, 200);
    assert.notEqual(legacyHome.headers.get('x-rasin-channel'), 'preview');
    const legacyHtml = await legacyHome.text();
    assert.match(legacyHtml, /data-ui="v82"/);
    assert.equal(legacyHtml.includes('/__preview/'), false);
    assert.equal(legacyHtml.includes('rasin-channel'), false);
  }
  const legacyVersion = await (await call(worker, env, '/api/app-version', { cookie: adminCookie })).json();
  assert.equal(legacyVersion.channel, 'stable');
  assert.equal(legacyVersion.version, '85');
  const legacyStateRes = await call(worker, env, '/api/state', { cookie: adminCookie });
  assert.equal(legacyStateRes.status, 200);
  const legacyState = await legacyStateRes.json();
  assert.equal(legacyState.previewChannel.enabled, false);
  assert.equal(legacyState.previewChannel.channel, 'stable');
  assert.equal(legacyState.previewChannel.available, true);
  assert.equal((await call(worker, env, '/__preview/preview.js', { cookie: adminCookie })).status, 403);
  assert.equal((await call(worker, env, '/api/investments', { cookie: adminCookie })).status, 200);
  assert.equal((await call(worker, env, '/api/investments', { cookie: editorCookie })).status, 403);
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM preview_sessions').get().n), 1, 'old preview rows are retained');

  // The admin can explicitly opt in again for future previews.
  const again = await call(worker, env, '/api/preview-channel', { method: 'POST', cookie: adminCookie, body: { enabled: true } });
  assert.equal(again.status, 200, await again.clone().text());
  const againVersion = await (await call(worker, env, '/api/app-version', { cookie: adminCookie })).json();
  assert.equal(againVersion.channel, 'preview');

  const off = await call(worker, env, '/api/preview-channel', { method: 'POST', cookie: adminCookie, body: { enabled: false } });
  assert.equal(off.status, 200, await off.clone().text());
  const offHome = await call(worker, env, '/', { cookie: adminCookie });
  assert.equal((await offHome.text()).includes('/__preview/'), false);
  assert.notEqual(offHome.headers.get('x-rasin-channel'), 'preview');
  const offAsset = await call(worker, env, '/__preview/preview.js', { cookie: adminCookie });
  assert.equal(offAsset.status, 403);
  const offVersion = await (await call(worker, env, '/api/app-version', { cookie: adminCookie })).json();
  assert.equal(offVersion.channel, 'stable');
  const rows = db.prepare('SELECT COUNT(*) AS n FROM preview_sessions').get();
  assert.equal(Number(rows.n), 0);
});
