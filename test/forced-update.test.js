import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Mandatory update (Hasan: «اینو اجباری کن آپدیت»): once a newer shell is on
// the server the old one cannot keep being used. The banner is a blocking
// full-screen overlay with no «بعداً» dismiss and no snooze; the only ways
// forward are «بروزرسانی همین‌جا» (and, in the APK, downloading the new APK).
// Half-filled forms and the durable offline/photo queues still get the
// Persian warning + safe choice before applying.
test('update is mandatory and cannot be dismissed', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  assert.match(app, /این بروزرسانی اجباری است و تا انجامش ادامه‌ی کار با نسخه‌ی قدیمی ممکن نیست/);
  assert.match(app, /id="updateNowBtn">بروزرسانی همین‌جا</);
  assert.doesNotMatch(app, /updateLaterBtn/, 'no «بعداً» dismiss button');
  assert.doesNotMatch(app, /UPDATE_SNOOZE/, 'no snooze state');
  assert.doesNotMatch(app, /updateSnoozedUntil/);
  // Full-screen blocking overlay above the app and bottom nav.
  assert.match(css, /#updateBanner,#apkMandatoryBanner\{position:fixed;inset:0;z-index:900;/);
  // APK download stays available inside the forced message, and its help
  // modal renders above the overlay.
  assert.match(app, /id="updateApkBtn">دانلود نسخه‌ی جدید برنامه \(APK ۳\.۳\)</);
  assert.match(css, /\.modal-backdrop\{[^}]*z-index:1000;/);
});

test('forced update still protects unsaved work and durable queues', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /function pendingWorkSummary\(\)/);
  assert.match(app, /offlineQueue\(\)\.length/);
  assert.match(app, /photoQueue\(\)\.length/);
  assert.match(app, /syncing\|\|flushingPhotos/);
  assert.match(app, /hasUnsavedForm\(\)/);
  assert.match(app, /صف آفلاین و عکس‌ها روی گوشی نگه داشته می‌شوند و بعد از بروزرسانی ارسال می‌شوند/);
  assert.match(app, /showConfirmModal\(\{title:'بروزرسانی برنامه'/);
  // Cancelling the warning returns to the forced banner, not to the old app.
  assert.match(app, /cancelText:'فعلاً نه'/);
});

test('home no longer shows the last five columns', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.doesNotMatch(app, /۵ ستون آخر/);
  assert.doesNotMatch(app, /S\.columns\.slice\(0,5\)/);
  // Main columns list and daily average stay.
  assert.match(app, /dailyAverageHomeCard\(\)/);
});
