import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Regression: tapping "camera" opened the gallery. The capture inputs were
// already correct for browsers/PWA; the Android APK WebView ignores
// capture="environment" (its file chooser always uses ACTION_GET_CONTENT)
// and has no CAMERA permission, so the UI must say so inside the WebView
// and point to Chrome / the installed PWA, without breaking gallery picks.
test('camera inputs capture directly and gallery inputs stay separate', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const cameraInputs = app.match(/<input type="file" id="(?:inputTakePhoto|quickTakePhotoInput)"[^>]*>/g) || [];
  assert.equal(cameraInputs.length, 2, 'both camera inputs exist (form + quick chooser)');
  for (const input of cameraInputs) {
    assert.match(input, /accept="image\/\*"/);
    assert.match(input, /capture="environment"/, 'camera must open the rear camera directly');
    assert.doesNotMatch(input, /multiple/, 'direct capture takes one photo');
  }
  const galleryInputs = app.match(/<input type="file" id="(?:inputGalleryPhoto|quickGalleryPhotoInput)"[^>]*>/g) || [];
  assert.equal(galleryInputs.length, 2, 'both gallery inputs exist (form + quick chooser)');
  for (const input of galleryInputs) {
    assert.match(input, /accept="image\/\*"/);
    assert.match(input, /multiple/, 'gallery keeps multi-select');
    assert.doesNotMatch(input, /capture=/, 'gallery must not force the camera');
  }
});

test('APK WebView gets a clear camera hint and honest button label', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /function isAndroidWebViewApp\(\)\{\s*return \/;\\s\*wv\\\)\/i\.test\(navigator\.userAgent\|\|''\);/);
  assert.match(app, /function cameraWebViewHintHtml\(\)\{\s*if\(!isAndroidWebViewApp\(\)\) return '';/);
  assert.match(app, /در نسخه APK دکمه دوربین گالری را باز می‌کند و عکاسی مستقیم ندارد/);
  assert.match(app, /برنامه را در Chrome باز کنید یا نسخه نصب‌شده روی صفحه اصلی گوشی را استفاده کنید/);
  assert.match(app, /اول با دوربین گوشی عکس بگیرید و بعد از «انتخاب از گالری» ثبت کنید/);
  assert.equal((app.match(/\$\{cameraWebViewHintHtml\(\)\}/g) || []).length, 2,
    'hint shows in both the column form and the quick photo chooser');
  assert.equal((app.match(/دوربین \(در این نسخه گالری باز می‌شود\)/g) || []).length, 2,
    'camera button label is honest inside the WebView');
  assert.equal((app.match(/📷 عکس گرفتن با دوربین/g) || []).length, 2,
    'browser/PWA keeps the direct-camera label');
  // Durable photo queue from PR #5 must stay intact.
  assert.match(app, /PHOTO_QUEUE_KEY='rasin_photo_queue_v1'/);
  assert.match(app, /await queueColumnPhotos\(res\.id,toUpload\)/);
});
