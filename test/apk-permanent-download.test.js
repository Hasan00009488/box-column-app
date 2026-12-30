import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Permanent APK download entry: inside the APK WebView isStandaloneMode()
// is true, so the install card used to hide itself everywhere and the only
// download button lived in the update banner — which disappears once the
// in-place update is applied. Hasan then tapped download, only saw
// «برنامه به نسخه‌ی جدید بروزرسانی شد», nothing downloaded and the phone
// icon/name never changed. The settings/login card must always show, the
// WebView button must open the help modal (browser intent + copy link),
// and every download tap must give visible in-app feedback.
test('permanent APK download card + tap feedback in every environment', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const sw = await readFile('public/sw.js', 'utf8');
  const index = await readFile('public/index.html', 'utf8');

  // Card is hidden only for the dismissible home banner, never when
  // alwaysShow (settings / login) — even standalone / inside the APK.
  assert.match(app, /if\(!alwaysShow&&\(isStandaloneMode\(\)\|\|pwaInstalled\|\|installBannerDismissed\)\) return '';/);
  assert.doesNotMatch(app, /if\(isStandaloneMode\(\)\|\|pwaInstalled\|\|/);
  // Settings (admin + non-admin) render the permanent card.
  assert.ok((app.match(/\$\{pwaInstallCard\(true\)\}/g) || []).length >= 4);
  // Clear label + honest explanation that icon/name change after install.
  assert.match(app, /install-card-title">دانلود نسخه‌ی جدید برنامه \(APK ۳\.۳\)/);
  assert.match(app, /آیکون و نام برنامه روی گوشی \(Rasin Sazeh\) بعد از دانلود و نصب همین فایل عوض می‌شود/);
  // WebView button opens help modal; browser/PWA gets the direct download.
  assert.match(app, /data-ui="click:openApkDownloadHelp">دانلود نسخه‌ی جدید برنامه \(APK ۳\.۳\)/);
  assert.match(app, /apkDownloadAttrs\(\)\} data-ui="click:apkDownloadFeedback">دانلود نسخه‌ی جدید برنامه \(APK ۳\.۳\)/);
  assert.match(app, /data-ui="click:copyApkDownloadLink">کپی لینک دانلود/);
  // Tap feedback: handed to phone browser / download started + copy fallback.
  assert.match(app, /window\.apkDownloadFeedback=/);
  assert.match(app, /دانلود به مرورگر گوشی سپرده شد؛ بالای صفحه‌ی گوشی نشانه‌ی دانلود را ببینید/);
  assert.match(app, /اگر مرورگر باز نشد، «کپی لینک دانلود» را بزنید و در Chrome بچسبانید/);
  assert.match(app, /دانلود شروع شد؛ بالای صفحه‌ی گوشی یا در اعلان‌ها نشانه‌ی دانلود را ببینید/);
  assert.match(app, /id="apkDlStatus"/);
  assert.ok((app.match(/click:apkDownloadFeedback/g) || []).length >= 4);
  // After the in-place update, WebView users are pointed at the APK install.
  assert.match(app, /برای آیکون و نام تازه، APK ۳\.۳ را از تنظیمات دانلود و نصب کنید/);
  // Shell version bumped everywhere so the update banner fires once more.
  assert.match(app, /const APP_SHELL_VERSION='82';/);
  assert.match(sw, /const VERSION = '82';/);
  assert.match(worker, /version: "82", apkUrl: "\/rasin-saze\.apk", apkVersion: "3\.3"/);
  assert.ok(!index.includes('?v=62') && index.includes('?v=82'));
});
