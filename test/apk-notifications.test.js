import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Native APK notifications (Hasan: «اعلان رو داخل خود APK اضافه کن»):
// no Firebase / third-party push service and no extra account or token.
// The Worker records the same events it web-pushes, and the Android shell
// polls /api/notifications about every 15 minutes with the user's own
// session cookie, then shows a native notification. The actor never gets
// their own event and the last seen id prevents repeats.
test('server records notification events and serves them to the APK', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const worker = await readFile('src/worker.generated.js', 'utf8');
  assert.match(worker, /CREATE TABLE IF NOT EXISTS notification_events/);
  assert.match(worker, /async function recordNotificationEvent/);
  assert.match(worker, /await recordNotificationEvent\(env, payload, filter\)/);
  assert.match(worker, /url\.pathname === "\/api\/notifications"/);
  // Actor excluded, backup failure only for the primary owner.
  assert.match(worker, /audience='others' AND COALESCE\(actor_user_id,''\) <> \?/);
  assert.match(worker, /audience='primary' AND \? = 1/);
  // First poll only sets the baseline; old events are not replayed.
  assert.match(worker, /if \(!Number\.isFinite\(afterId\) \|\| afterId <= 0\) return \{ events: \[\], latestId \}/);
  assert.match(worker, /version: "60", apkUrl: "\/rasin-saze\.apk", apkVersion: "3\.3"/);
});

test('web settings card uses the native bridge inside the APK', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /function nativeNotifyBridge\(\)/);
  assert.match(app, /window\.RasinNative/);
  assert.match(app, /if\(nativeNotifyBridge\(\)\)return nativeNotifyCardHtml\(\);/);
  assert.match(app, /uiEnableNativeNotify/);
  assert.match(app, /uiTestNativeNotify/);
  assert.match(app, /uiDisableNativeNotify/);
  assert.match(app, /اعلان روی این گوشی فعال است/);
  assert.match(app, /حدود هر ۱۵ دقیقه/);
  assert.match(app, /const APP_SHELL_VERSION='60';/);
});

test('android shell polls in background and shows native notifications', async () => {
  const manifest = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  const main = await readFile('android/app/src/main/java/com/boxcolumn/app/MainActivity.java', 'utf8');
  const poller = await readFile('android/app/src/main/java/com/boxcolumn/app/NotificationPoller.java', 'utf8');
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
  assert.match(manifest, /android\.permission\.RECEIVE_BOOT_COMPLETED/);
  assert.match(manifest, /versionCode="7"/);
  assert.match(manifest, /versionName="3\.3"/);
  assert.match(manifest, /android:label="Rasin Sazeh"/);
  assert.match(main, /addJavascriptInterface/);
  assert.match(main, /"RasinNative"/);
  assert.match(main, /enableNotifications\(\)/);
  assert.match(main, /RasinSaze\/3\.3/);
  assert.match(poller, /setPeriodic\(15 \* 60 \* 1000L\)/);
  assert.match(poller, /setPersisted\(true\)/);
  assert.match(poller, /api\/notifications/);
  assert.match(poller, /CookieManager\.getInstance\(\)\.getCookie/);
  assert.match(poller, /KEY_LAST_ID/);
  assert.match(poller, /اعلان‌های رصین سازه/);
  assert.match(poller, /setAutoCancel\(true\)/);
});
