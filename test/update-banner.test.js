import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// In-app update banner: a newer deploy must surface «نسخه‌ی جدید برنامه
// آماده است» with mandatory «بروزرسانی همین‌جا» instead of the old silent auto-reload
// (service worker skipWaiting + controllerchange reload), which could yank
// a half-filled column form away. Detection is dual: waiting service
// worker + /api/app-version polling (APK WebView may not fire SW updates).
test('update banner replaces silent auto-reload', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const sw = await readFile('public/sw.js', 'utf8');
  const index = await readFile('public/index.html', 'utf8');

  assert.match(app, /نسخه‌ی جدید برنامه آماده است/);
  assert.match(app, /id="updateNowBtn">بروزرسانی همین‌جا</);
  assert.doesNotMatch(app, /updateLaterBtn/, 'mandatory update has no dismiss');
  assert.doesNotMatch(app, /UPDATE_SNOOZE/, 'mandatory update has no snooze');
  // No silent reload on controllerchange: only after the user's tap.
  assert.doesNotMatch(app, /if\(hadController&&!reloaded\)\{reloaded=true;location\.reload\(\);\}/);
  assert.match(app, /if\(updateState\.applying&&!updateState\.reloaded\)/);
  // Service worker waits for the user's tap.
  assert.doesNotMatch(sw, /\.then\(\(\) => self\.skipWaiting\(\)\)/);
  assert.match(sw, /event\.data\.type === 'SKIP_WAITING'/);
  assert.match(app, /waiting\.postMessage\(\{type:'SKIP_WAITING'\}\)/);
  // Version stays in sync across shell, page and worker endpoint.
  const v = sw.match(/const VERSION = '(\d+)'/)[1];
  assert.match(app, new RegExp(`APP_SHELL_VERSION='${v}'`));
  assert.ok(index.includes(`app.js?v=${v}`), 'index.html ?v= matches sw VERSION');
  assert.ok(index.includes(`styles.css?v=${v}`));
});

test('server version endpoint powers the banner in the APK WebView', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  assert.match(worker, /url\.pathname === "\/api\/app-version"/);
  assert.match(worker, /version: "\d+"/);
  assert.match(app, /fetch(?:Timeout)?\('\/api\/app-version',\{cache:'no-store'/);
  assert.match(app, /String\(d\.version\)!==SHELL_VERSION/);
  assert.match(app, /isAndroidWebViewApp\(\)/, 'banner wording covers the WebView shell');
});

test('applying an update warns about unsaved work and keeps durable queues', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /function pendingWorkSummary\(\)/);
  assert.match(app, /offlineQueue\(\)\.length/);
  assert.match(app, /photoQueue\(\)\.length/);
  assert.match(app, /hasUnsavedForm\(\)/);
  assert.match(app, /صف آفلاین و عکس‌ها روی گوشی نگه داشته می‌شوند/);
  assert.match(app, /showConfirmModal\(\{title:'بروزرسانی برنامه'/);
});


test('update is in-place with feedback, not a silent download', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  // Wording says plainly that no file is downloaded.
  assert.match(app, /بروزرسانی داخل برنامه فایل دانلود نمی‌کند/);
  // Applying state stays visible instead of the banner vanishing.
  assert.match(app, /در حال بروزرسانی…/);
  assert.match(app, /if\(updateState\.applying\)\{/);
  // WebView reload busts the HTTP cache so the old shell cannot return.
  assert.match(app, /u\.searchParams\.set\('t',String\(Date\.now\(\)\)\)/);
  assert.match(app, /location\.replace\(u\.toString\(\)\)/);
  // Success is confirmed after landing on the new shell.
  assert.match(app, /rasinUpdateAppliedTo/);
  assert.match(app, /برنامه به نسخه‌ی جدید بروزرسانی شد/);
  // Separate, clearly labelled APK download inside the WebView banner,
  // and the worker serves the new 3.2 camera APK at that address.
  assert.match(app, /دانلود نسخه‌ی جدید برنامه \(APK ۳\.۳\)/);
  assert.match(worker, /APK_3_3_B64/);
  assert.match(worker, /url\.pathname === "\/rasin-saze\.apk"/);
  assert.match(worker, /apkVersion: "3\.3"/);
});
