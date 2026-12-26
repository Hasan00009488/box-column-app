import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// APK download: the installed old APK (2.0) is a WebView shell without a
// DownloadListener, so a plain <a download> to the attachment response
// died silently (Hasan tapped «دانلود نسخه‌ی جدید» and nothing downloaded).
// Inside the WebView the file must be handed to the phone browser via an
// intent:// VIEW link, with a help modal + copy-link fallback; in a real
// browser/PWA the plain same-origin download stays.
test('apk download escapes the old WebView via browser intent + fallback', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');

  assert.match(app, /function apkDownloadHref\(\)/);
  assert.match(app, /intent:\/\//, 'WebView hands download to phone browser');
  assert.match(app, /android\.intent\.action\.VIEW/);
  assert.match(app, /browser_fallback_url/);
  assert.match(app, /openApkDownloadHelp/, 'help modal with exact steps');
  assert.match(app, /کپی لینک دانلود/, 'copy-link fallback');
  assert.match(app, /id="updateApkBtn">دانلود نسخه‌ی جدید برنامه \(APK ۳\.۳\)/);
  assert.match(app, /apkBtn\.onclick=\(\)=>window\.openApkDownloadHelp\(\)/);
  // No bare download links left that the old WebView would swallow.
  assert.doesNotMatch(app, /href="\/rasin-saze\.apk" download=/);
  // Worker serves the fresh 3.2 APK as a real attachment.
  assert.match(worker, /url\.pathname === "\/rasin-saze\.apk"/);
  assert.match(worker, /application\/vnd\.android\.package-archive/);
  assert.ok(worker.includes('attachment; filename="rasin-saze.apk"'));
  assert.match(worker, /apkVersion: "3\.3"/);
});
