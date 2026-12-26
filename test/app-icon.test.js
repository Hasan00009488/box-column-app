import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

// New app icon (box column + weld spark + «رصین سازه» name, design 1 chosen
// by Hasan) and English display name "Rasin Sazeh" (title, PWA manifest,
// home-screen label, APK label). Persian in-app text stays untouched.
test('new icon everywhere + English display name Rasin Sazeh', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const manifest = JSON.parse(await readFile('release-manifest.json', 'utf8'));
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const index = await readFile('public/index.html', 'utf8');
  const app = await readFile('public/app.js', 'utf8');
  const webmanifest = JSON.parse(await readFile('public/manifest.webmanifest', 'utf8'));

  // English display name in title, home-screen label and PWA manifest.
  assert.match(index, /<title>Rasin Sazeh<\/title>/);
  assert.match(index, /apple-mobile-web-app-title" content="Rasin Sazeh"/);
  assert.equal(webmanifest.name, 'Rasin Sazeh');
  assert.equal(webmanifest.short_name, 'Rasin Sazeh');

  // Every icon size exists, matches the release manifest hash, and is the
  // same bytes the Worker embeds in ICON_PNGS (so the build can
  // materialize them without the live site serving them first).
  const iconBlock = worker.match(/var ICON_PNGS = \{([\s\S]*?)\n\};/)[1];
  const embedded = Object.fromEntries(
    [...iconBlock.matchAll(/"([^"]+)": "([^"]+)"/g)].map((m) => [m[1], Buffer.from(m[2], 'base64')]),
  );
  for (const asset of ['/icon-192.png', '/icon-512.png', '/icon-192-maskable.png', '/icon-512-maskable.png', '/apple-touch-icon.png']) {
    const file = await readFile('public' + asset);
    assert.equal(createHash('sha256').update(file).digest('hex'), manifest.assets[asset].sha256File, asset);
    assert.ok(embedded[asset] && embedded[asset].equals(file), asset + ' embedded in worker');
    // PNG magic + expected dimensions from IHDR.
    assert.equal(file.subarray(1, 4).toString(), 'PNG', asset);
  }
  const dim = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  assert.deepEqual(dim(await readFile('public/icon-192.png')), [192, 192]);
  assert.deepEqual(dim(await readFile('public/icon-512.png')), [512, 512]);
  assert.deepEqual(dim(await readFile('public/icon-512-maskable.png')), [512, 512]);
  assert.deepEqual(dim(await readFile('public/apple-touch-icon.png')), [180, 180]);

  // Favicon SVGs wrap the new icon; in-app brand emblem uses it too.
  assert.match(await readFile('public/icon.svg', 'utf8'), /data:image\/png;base64,/);
  assert.match(await readFile('public/icon-maskable.svg', 'utf8'), /data:image\/png;base64,/);
  assert.match(app, /brandEmblemSvg\(\)\{\s*return '<img class="inv-logo" src="\/icon-192\.png"/);

  // APK 3.2 embedded in the worker matches the downloadable file + manifest.
  const apkBlock = worker.match(/var APK_3_2_B64 =\n([\s\S]*?);/)[1];
  const apk = Buffer.from([...apkBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]).join(''), 'base64');
  assert.equal(createHash('sha256').update(apk).digest('hex'), manifest.assets['/rasin-saze.apk'].sha256File);
  assert.match(worker, /apkVersion: "3\.2"/);
  assert.match(app, /rasin-saze\.apk\?v=3\.2/);
});
