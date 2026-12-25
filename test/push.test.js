import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Web Push: standard RFC 8291/8292, permission only from the in-app button,
// subscriptions in D1, actor never notified, backup failure only to the
// primary owner, expired subscriptions deleted. VAPID keys are generated
// inside the Worker and the private key lives only in D1 (or an optional
// Cloudflare secret override) -- never in the repo.

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const fromB64url = (s) => new Uint8Array(Buffer.from(s, 'base64url'));

async function loadPush() {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const start = worker.indexOf('// --- Web Push notifications');
  const endMarker = '// --- End Web Push ---';
  const end = worker.indexOf(endMarker) + endMarker.length;
  assert.ok(start > 0 && end > start, 'push block not found');
  const code = worker.slice(start, end);
  const factory = new Function(
    '__name', 'now', 'uid', 'httpError', 'adminEmail', 'isPrimaryOwner',
    code + `\nreturn { getVapidKeys, vapidAuthorization, encryptPushPayload, validatePushSubscription,
      savePushSubscription, removePushSubscription, getPushStatus, sendPushNotification,
      notifyColumnCreated, notifyAttendance, notifyBackupFailure };`
  );
  let counter = 0;
  return factory(
    (fn) => fn,
    () => 1766700000000,
    () => 'id-' + (++counter),
    (message, status = 400) => Object.assign(new Error(message), { status }),
    (env) => String(env.ADMIN_EMAIL || '').trim().toLowerCase(),
    (u, env) => !!u && String(u.email || '').trim().toLowerCase() === String(env.ADMIN_EMAIL || '').trim().toLowerCase()
  );
}

function fakeDb({ users = [], projects = [] } = {}) {
  const state = { vapid: null, subs: [], prefs: new Map(), users, projects };
  const db = {
    state,
    prepare(sql) {
      const stmt = {
        args: [],
        bind(...args) { this.args = args; return this; },
        async run() {
          const a = this.args;
          if (sql.includes('INSERT OR IGNORE INTO push_vapid_keys')) {
            if (!state.vapid) state.vapid = { public_key: a[0], private_jwk: a[1], created_at: a[2] };
          } else if (sql.includes('INSERT INTO push_subscriptions')) {
            const [id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at] = a;
            const existing = state.subs.find((s) => s.endpoint === endpoint);
            if (existing) Object.assign(existing, { user_id, p256dh, auth, user_agent, updated_at, failure_count: 0 });
            else state.subs.push({ id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at, failure_count: 0, last_success_at: null });
          } else if (sql.includes('INSERT INTO push_preferences')) {
            state.prefs.set(a[0], sql.includes('VALUES(?,0,?)') ? 0 : 1);
          } else if (sql.includes('DELETE FROM push_subscriptions WHERE user_id=?')) {
            const before = state.subs.length;
            state.subs = state.subs.filter((s) => s.user_id !== a[0]);
            return { meta: { changes: before - state.subs.length } };
          } else if (sql.includes('DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?')) {
            const before = state.subs.length;
            state.subs = state.subs.filter((s) => !(s.endpoint === a[0] && s.user_id === a[1]));
            return { meta: { changes: before - state.subs.length } };
          } else if (sql.includes('DELETE FROM push_subscriptions WHERE id=?')) {
            const before = state.subs.length;
            state.subs = state.subs.filter((s) => s.id !== a[0]);
            return { meta: { changes: before - state.subs.length } };
          } else if (sql.includes('UPDATE push_subscriptions SET last_success_at')) {
            const sub = state.subs.find((s) => s.id === a[1]);
            if (sub) { sub.last_success_at = a[0]; sub.failure_count = 0; }
          } else if (sql.includes('UPDATE push_subscriptions SET failure_count')) {
            const sub = state.subs.find((s) => s.id === a[0]);
            if (sub) sub.failure_count += 1;
          }
          return { meta: { changes: 1 } };
        },
        async first() {
          const a = this.args;
          if (sql.includes('FROM push_vapid_keys')) return state.vapid;
          if (sql.includes('COUNT(*) n FROM push_subscriptions')) {
            return { n: state.subs.filter((s) => s.user_id === a[0]).length };
          }
          if (sql.includes('FROM push_preferences')) {
            return state.prefs.has(a[0]) ? { enabled: state.prefs.get(a[0]) } : null;
          }
          if (sql.includes('FROM projects')) return state.projects.find((p) => p.id === a[0]) || null;
          if (sql.includes('FROM users WHERE partner_slot')) {
            return state.users.find((u) => u.partner_slot === a[0]) || null;
          }
          return null;
        },
        async all() {
          if (sql.includes('FROM push_subscriptions s')) {
            // Mirror the SQL join + filters (active users, preference enabled).
            const results = [];
            for (const s of state.subs) {
              const u = state.users.find((x) => x.id === s.user_id);
              if (!u || !u.is_active) continue;
              if (state.prefs.get(s.user_id) === 0) continue;
              results.push({ ...s, email: u.email, display_name: u.display_name, role: u.role, is_active: u.is_active });
            }
            return { results };
          }
          return { results: [] };
        },
      };
      return stmt;
    },
  };
  return db;
}

async function makeUaSubscription(endpoint) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    pair,
    auth,
    subscription: { endpoint, keys: { p256dh: b64url(publicRaw), auth: b64url(auth) } },
    row: { endpoint, p256dh: b64url(publicRaw), auth: b64url(auth) },
  };
}

// Receiver side of RFC 8291, to prove the Worker's encryption round-trips.
async function decryptPush(ua, body) {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const ciphertext = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.pair.privateKey, 256));
  const uaPublic = fromB64url(ua.row.p256dh);
  const hkdf = async (ikm, saltBytes, info, bits) => {
    const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info }, key, bits));
  };
  const keyInfo = new Uint8Array([...new TextEncoder().encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(secret, ua.auth, keyInfo, 256);
  const cek = await hkdf(ikm, salt, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 128);
  const nonce = await hkdf(ikm, salt, new TextEncoder().encode('Content-Encoding: nonce\0'), 96);
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aesKey, ciphertext));
  assert.equal(plain[plain.length - 1], 2, 'final-record padding delimiter');
  return new TextDecoder().decode(plain.slice(0, -1));
}

const OWNER = { id: 'u-owner', email: 'owner@example.com', display_name: 'حسن', role: 'admin', partner_slot: 1, is_active: 1 };
const AMIN = { id: 'u-amin', email: 'amin@example.com', display_name: 'امین', role: 'editor', partner_slot: 2, is_active: 1 };
const AKBAR = { id: 'u-akbar', email: 'akbar@example.com', display_name: 'اکبر', role: 'viewer', partner_slot: 3, is_active: 1 };
const INACTIVE = { id: 'u-off', email: 'off@example.com', display_name: 'خاموش', role: 'editor', partner_slot: null, is_active: 0 };

test('VAPID keys are generated once inside the Worker and kept only in D1', async () => {
  const push = await loadPush();
  const env = { DB: fakeDb(), ADMIN_EMAIL: OWNER.email };
  const first = await push.getVapidKeys(env);
  const second = await push.getVapidKeys(env);
  assert.equal(first.source, 'd1');
  assert.equal(first.publicKey, second.publicKey, 'same stored pair on every call');
  assert.equal(fromB64url(first.publicKey).length, 65);
  assert.ok(env.DB.state.vapid.private_jwk.includes('"d"'), 'private key stored in D1 only');
  const status = await push.getPushStatus(env, OWNER);
  assert.equal(status.enabled, true);
  assert.equal(status.publicKey, first.publicKey);
  assert.ok(!JSON.stringify(status).includes('private'), 'status never leaks the private key');
});

test('optional env secret override is used without touching D1', async () => {
  const push = await loadPush();
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const env = { DB: fakeDb(), ADMIN_EMAIL: OWNER.email, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: jwk.d };
  const keys = await push.getVapidKeys(env);
  assert.equal(keys.source, 'env');
  assert.equal(keys.publicKey, publicKey);
  assert.equal(env.DB.state.vapid, null, 'no D1 key row when the secret override is set');
  const auth = await push.vapidAuthorization(env, keys, 'https://fcm.googleapis.com/fcm/send/x');
  assert.match(auth, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
});

test('payload encryption round-trips and VAPID JWT verifies', async () => {
  const push = await loadPush();
  const env = { DB: fakeDb(), ADMIN_EMAIL: OWNER.email };
  const ua = await makeUaSubscription('https://fcm.googleapis.com/fcm/send/abc');
  const body = await push.encryptPushPayload(ua.row, JSON.stringify({ title: 'ستون تازه ثبت شد', body: 'امین ستون «A1» را ثبت کرد' }));
  const plain = JSON.parse(await decryptPush(ua, body));
  assert.equal(plain.title, 'ستون تازه ثبت شد');

  const keys = await push.getVapidKeys(env);
  const auth = await push.vapidAuthorization(env, keys, ua.row.endpoint);
  const jwt = /t=([\w-]+\.[\w-]+\.[\w-]+)/.exec(auth)[1];
  const [header, claims, signature] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url').toString()), { typ: 'JWT', alg: 'ES256' });
  const parsedClaims = JSON.parse(Buffer.from(claims, 'base64url').toString());
  assert.equal(parsedClaims.aud, 'https://fcm.googleapis.com');
  assert.equal(parsedClaims.sub, 'mailto:' + OWNER.email);
  assert.ok(parsedClaims.exp > Math.floor(1766700000000 / 1000));
  const verifyKey = await crypto.subtle.importKey('raw', fromB64url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' }, verifyKey, fromB64url(signature),
    new TextEncoder().encode(header + '.' + claims));
  assert.equal(ok, true, 'ES256 signature must verify with the public key');
});

test('subscription validation gate: only real push endpoints and valid keys', async () => {
  const push = await loadPush();
  const env = { DB: fakeDb({ users: [OWNER] }), ADMIN_EMAIL: OWNER.email };
  const ua = await makeUaSubscription('https://fcm.googleapis.com/fcm/send/ok');
  await push.savePushSubscription(env, OWNER, { subscription: ua.subscription }, 'test-agent');
  assert.equal(env.DB.state.subs.length, 1);
  assert.equal(env.DB.state.prefs.get(OWNER.id), 1, 'subscribing re-enables the preference');

  for (const bad of [
    { endpoint: 'http://fcm.googleapis.com/fcm/send/x', keys: ua.subscription.keys },
    { endpoint: 'https://evil.example.com/push', keys: ua.subscription.keys },
    { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'AAAA', auth: ua.subscription.keys.auth } },
    { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: ua.subscription.keys.p256dh, auth: 'AAAA' } },
    { endpoint: 'not-a-url', keys: ua.subscription.keys },
  ]) {
    await assert.rejects(() => push.savePushSubscription(env, OWNER, { subscription: bad }, ''), /معتبر نیست/);
  }
  assert.equal(env.DB.state.subs.length, 1, 'invalid subscriptions are never stored');

  // Another user cannot remove the owner's subscription.
  const removed = await push.removePushSubscription(env, AMIN, { endpoint: ua.subscription.endpoint });
  assert.equal(removed.removed, 0);
  assert.equal(env.DB.state.subs.length, 1);
  // Disable-all removes own devices and flips the preference off.
  const all = await push.removePushSubscription(env, OWNER, { all: true });
  assert.equal(all.removed, 1);
  assert.equal(env.DB.state.prefs.get(OWNER.id), 0);
});

test('send logic: actor excluded, disabled/inactive skipped, expired deleted', async () => {
  const push = await loadPush();
  const users = [OWNER, AMIN, AKBAR, INACTIVE];
  const env = { DB: fakeDb({ users, projects: [{ id: 'p1', name: 'پروژه نمونه' }] }), ADMIN_EMAIL: OWNER.email };
  const uas = {};
  for (const user of users) {
    uas[user.id] = await makeUaSubscription('https://fcm.googleapis.com/fcm/send/' + user.id);
    await push.savePushSubscription(env, user, { subscription: uas[user.id].subscription }, '');
  }
  env.DB.state.prefs.set(AKBAR.id, 1);
  // Akbar's endpoint is expired (410); Amin is the actor; INACTIVE is inactive.
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith(AKBAR.id)) return new Response('gone', { status: 410 });
    return new Response('', { status: 201 });
  };
  try {
    const result = await push.notifyColumnCreated(env, AMIN, { code: 'A1', projectId: 'p1', weightKg: 120.5 });
    assert.equal(result.sent, 1, 'only the owner receives it');
    assert.equal(result.removed, 1, 'expired subscription deleted');
    assert.deepEqual(calls.map((c) => c.url).sort(), [
      'https://fcm.googleapis.com/fcm/send/' + AKBAR.id,
      'https://fcm.googleapis.com/fcm/send/' + OWNER.id,
    ], 'actor, inactive user get nothing');
    const ownerCall = calls.find((c) => c.url.endsWith(OWNER.id));
    assert.equal(ownerCall.options.headers['content-encoding'], 'aes128gcm');
    assert.match(ownerCall.options.headers.authorization, /^vapid t=/);
    const payload = JSON.parse(await decryptPush(uas[OWNER.id], new Uint8Array(ownerCall.options.body)));
    assert.equal(payload.title, 'ستون تازه ثبت شد');
    assert.match(payload.body, /امین/);
    assert.match(payload.body, /A1/);
    assert.equal(payload.url, '/#columns');
    assert.ok(!env.DB.state.subs.some((s) => s.user_id === AKBAR.id), '410 row removed from D1');

    // Attendance: owner + akbar (re-subscribed) get it, actor does not.
    await push.savePushSubscription(env, AKBAR, { subscription: uas[AKBAR.id].subscription }, '');
    calls.length = 0;
    globalThis.fetch = async (url, options) => { calls.push({ url, options }); return new Response('', { status: 201 }); };
    const att = await push.notifyAttendance(env, OWNER, { partnerSlot: 2, status: 'absent', attDate: '1404-10-05' });
    assert.equal(att.sent, 2);
    const attPayload = JSON.parse(await decryptPush(uas[AMIN.id], new Uint8Array(calls.find((c) => c.url.endsWith(AMIN.id)).options.body)));
    assert.match(attPayload.body, /امین — غایب/);
    assert.equal(attPayload.url, '/#attendance');

    // Backup failure: primary owner only, high urgency.
    calls.length = 0;
    const backup = await push.notifyBackupFailure(env, 'پشتیبان بیرونی شکست خورد: bucket unavailable');
    assert.equal(backup.sent, 1);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith(OWNER.id));
    assert.equal(calls[0].options.headers.urgency, 'high');

    // Disabled preference: no delivery at all.
    env.DB.state.prefs.set(OWNER.id, 0);
    calls.length = 0;
    const none = await push.notifyBackupFailure(env, 'خطا');
    assert.equal(none.sent, 0);
    assert.equal(calls.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('wiring: permission only on click, routes behind session, SW handlers', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const app = await readFile('public/app.js', 'utf8');
  const sw = await readFile('public/sw.js', 'utf8');
  const wrangler = await readFile('wrangler.toml', 'utf8');
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));

  // Permission is requested exactly once, inside the button handler.
  assert.equal(app.split('Notification.requestPermission').length - 1, 1);
  const enableStart = app.indexOf('async function enablePush()');
  const enableEnd = app.indexOf('async function disablePush');
  const permAt = app.indexOf('Notification.requestPermission');
  assert.ok(enableStart > 0 && permAt > enableStart && permAt < enableEnd, 'requestPermission only in enablePush');
  assert.match(app, /فعال‌کردن اعلان‌ها/);
  assert.match(app, /pushManager\.subscribe\(\{userVisibleOnly:true/);
  assert.match(app, /uiEnablePush\(\)\{ enablePush\(\); \}/);
  assert.match(app, /syncPushSubscription\(\);/);

  // Service worker shows the push and opens the related page on click.
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /showNotification/);
  assert.match(sw, /addEventListener\('notificationclick'/);
  assert.match(sw, /openWindow\(target\)/);
  assert.match(sw, /pushsubscriptionchange/);

  // API routes sit behind the session and same-origin check; every active
  // role may manage only its own subscription.
  const sessionAt = worker.indexOf('const { user, sessionId } = await sessionUser(request, env);');
  const pushRouteAt = worker.indexOf('url.pathname.startsWith("/api/push/")');
  assert.ok(sessionAt > 0 && pushRouteAt > sessionAt, 'push routes after session check');
  assert.match(worker, /requireRole\(user, \["admin", "editor", "viewer"\]\);\s*\n\s*if \(url\.pathname === "\/api\/push\/status"/);
  assert.match(worker, /WHERE u\.is_active = 1 AND COALESCE\(p\.enabled, 1\) = 1/);
  assert.match(worker, /body\.type === "column\.create" \|\| body\.type === "attendance\.upsert"/);
  assert.match(worker, /ctx\.waitUntil\(pushTask\)/);
  // Backup failure push: cron only, status transition only.
  assert.match(worker, /trigger === "cron" && \(!prevRow \|\| prevRow\.last_status !== "error"\)/);
  assert.match(worker, /trigger === "cron" && \(!prevRow \|\| prevRow\.last_status !== "not_enabled"\)/);
  // Push tables are not part of any backup payload list.
  assert.doesNotMatch(worker, /TABLES = \[[^\]]*push_/);
  assert.doesNotMatch(worker, /OPTIONAL_BACKUP_TABLES = \[[^\]]*push_/);

  // No private key material anywhere in config or client code.
  assert.doesNotMatch(wrangler, /VAPID_PRIVATE_KEY\s*=\s*"/);
  assert.doesNotMatch(app + sw, /private_jwk|VAPID_PRIVATE/);
  assert.ok(pkg.scripts.test.includes('test/push.test.js'));
});
