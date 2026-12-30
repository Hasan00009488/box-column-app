import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Mandatory APK install (Hasan: «نصب APK تازه رو هم اجباری کن»): inside an
// APK older than 3.3 a full-screen blocking Persian message requires
// installing APK 3.3; there is no dismiss. APK 3.3 identifies itself with
// RasinSaze/3.3 in the user agent (and the RasinNative bridge); older APKs
// are plain Android WebViews with no version signal, and that absence means
// old. Browser, installed PWA and iPhone are never blocked.
test('old APK is blocked until APK 3.3 is installed', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  assert.match(app, /const REQUIRED_APK_VERSION='3\.3';/);
  assert.match(app, /RasinSaze\\\/\(\\d\+\)\\\.\(\\d\+\)/);
  assert.match(app, /function apkInstallRequired\(\)/);
  // Version signal present: only older than 3.3 is blocked.
  assert.match(app, /if\(v\) return v\[0\]<3\|\|\(v\[0\]===3&&v\[1\]<3\);/);
  // No version signal but native bridge (APK 3.3): not blocked.
  assert.match(app, /if\(nativeNotifyBridge\(\)\) return false;/);
  // No signal at all: only the Android WebView (old APK) is blocked, so
  // browser / PWA / iPhone keep working.
  assert.match(app, /return isAndroidWebViewApp\(\);/);
  assert.match(app, /نصب نسخه‌ی جدید برنامه اجباری است/);
  assert.match(app, /تا نصب آن ادامه‌ی کار ممکن نیست/);
  assert.match(app, /id="apkMandatoryDownloadBtn"[^>]*>دانلود با مرورگر گوشی</);
  assert.match(app, /id="apkMandatoryCopyBtn">کپی لینک دانلود</);
  assert.match(app, /id="apkMandatoryHelpBtn">راهنمای نصب</);
  assert.match(app, /اگر نصب روی نسخه‌ی قبلی نشد، اول نسخه‌ی قبلی را حذف/);
  assert.doesNotMatch(app, /apkMandatoryLater|apkMandatoryDismiss|apkMandatoryClose/);
  // Full-screen blocking overlay above the forced-update banner, below the
  // download-help modal (z-index 1000).
  assert.match(css, /#updateBanner,#apkMandatoryBanner\{position:fixed;inset:0;z-index:900;/);
  assert.match(css, /#apkMandatoryBanner\{z-index:950\}/);
  assert.match(css, /\.modal-backdrop\{[^}]*z-index:1000;/);
});

test('mandatory install still warns about unsaved work and queues', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /const pending=pendingWorkSummary\(\);/);
  assert.match(app, /پیش از حذف نسخه‌ی قبلی به اینترنت وصل شوید تا ارسال شوند/);
  assert.match(app, /صف‌های ارسال‌نشده و فرم نیمه‌پرشده پاک می‌شوند/);
  // Forced in-app update and permanent download card stay.
  assert.match(app, /این بروزرسانی اجباری است/);
  assert.match(app, /دانلود نسخه‌ی جدید برنامه \(APK ۳\.۳\)/);
  assert.match(app, /const APP_SHELL_VERSION='81';/);
});
