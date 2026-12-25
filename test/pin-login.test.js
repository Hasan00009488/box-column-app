import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Username + 5-digit PIN login; legacy username/password login must stay
// until every user has set a PIN. No phone number, no SMS.
test('username PIN login and legacy fallback are wired', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  // UI: username+PIN form is the default, legacy path reachable.
  assert.match(app, /id="pinAuthForm"/);
  assert.match(app, /\/api\/auth\/login-pin/);
  assert.match(app, /\/api\/auth\/set-pin/);
  assert.match(app, /\/api\/auth\/admin-set-pin/);
  assert.match(app, /ورود با نام کاربری و رمز \(روش قبلی\)/);
  assert.match(app, /id="pinForm"/);
  assert.match(app, /data-pin-user/);
  // PIN is exactly 5 digits everywhere.
  assert.match(app, /پین پنج‌رقمی/);
  assert.match(app, /maxlength="5"/);
  assert.match(worker, /پین باید دقیقاً پنج رقم باشد/);
  assert.doesNotMatch(app, /چهاررقمی/);
  // Server: hashed PIN, strict PIN lockout, generic errors.
  assert.match(worker, /async function hashPin/);
  assert.match(worker, /PIN_LOCK_MAX_FAILURES = 5/);
  assert.match(worker, /نام کاربری یا پین اشتباه است/);
  // No phone/SMS leftovers in code or UI.
  assert.doesNotMatch(app, /شماره تلفن|پیامک|login-phone|request-otp/);
  assert.doesNotMatch(worker, /normalizePhone|sms_otps|SMS_PROVIDER|login-phone|request-otp/);
  // Legacy login endpoint untouched and still present.
  assert.match(worker, /url\.pathname === "\/api\/auth\/login"/);
});
