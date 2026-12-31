// Offline asset materialization for the Cloudflare build.
//
// Some binary public assets (the PNG icons and the Android APK) also live
// inside the Worker bundle as base64 (ICON_PNGS / APK_*_B64 in
// src/worker.generated.js), because the Worker serves them itself. They are
// not tracked in git, so a clean checkout is missing them. This script
// writes them from the bundle — no network, no live-site fetch — and
// verifies each file against release-manifest.json. Assets that are neither
// tracked nor embedded (currently only /fonts/Vazirmatn.woff2 and
// /theme-init.js) cannot be recreated here; scripts/verify-local.mjs lists
// them as a known gap until they are tracked in the repo.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const manifest = JSON.parse(await readFile(path.join(root, 'release-manifest.json'), 'utf8'));
const worker = await readFile(path.join(root, 'src', 'worker.generated.js'), 'utf8');

const embedded = {};
const iconBlock = worker.match(/var ICON_PNGS = \{([\s\S]*?)\n\};/);
if (iconBlock) {
  for (const [, assetPath, b64] of iconBlock[1].matchAll(/"([^"]+)": "([^"]+)"/g)) {
    embedded[assetPath] = Buffer.from(b64, 'base64');
  }
}
const apkBlock = worker.match(/var APK_\d+_\d+_B64 =\n([\s\S]*?);/);
if (apkBlock) {
  embedded['/rasin-saze.apk'] = Buffer.from([...apkBlock[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).join(''), 'base64');
}

let written = 0;
for (const [assetPath, data] of Object.entries(embedded)) {
  const info = manifest.assets[assetPath];
  if (!info) throw new Error(`Embedded asset ${assetPath} is not in release-manifest.json`);
  if (sha256(data) !== info.sha256File) {
    throw new Error(`Embedded asset hash mismatch for ${assetPath}; refusing to write unverified file`);
  }
  const dest = path.join(root, 'public', assetPath);
  let existing = null;
  try { existing = await readFile(dest); } catch { /* missing; write below */ }
  if (existing) {
    if (sha256(existing) !== info.sha256File) {
      throw new Error(`Existing ${assetPath} does not match release-manifest.json; refusing to overwrite`);
    }
    continue;
  }
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, data);
  written++;
  console.log(`Materialized embedded asset ${assetPath} (${data.length} bytes, sha256 verified).`);
}
console.log(written ? `Materialized ${written} embedded asset(s) from the Worker bundle.` : 'All embedded assets already present and verified.');
