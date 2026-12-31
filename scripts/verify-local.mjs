// Offline verification of the exact files that will be deployed.
//
// - src/worker.generated.js must be the deterministic output of
//   scripts/build-worker.mjs (checked with --check) and its SHA-256 must
//   match release-manifest.json.
// - Every asset listed in release-manifest.json that is present under
//   public/ must match its recorded SHA-256.
// - Assets missing from this checkout are reported as warnings, not
//   silently fetched: the build never downloads from the live site or
//   unpacks snapshots/live-v91 any more. (Today the missing ones on a clean
//   clone are the untracked, non-embedded /fonts/Vazirmatn.woff2 and
//   /theme-init.js; the icons/APK are recreated by
//   scripts/materialize-embedded-assets.mjs from the bundle.)
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

execFileSync(process.execPath, [path.join(root, 'scripts', 'build-worker.mjs'), '--check'], { stdio: 'inherit', cwd: root });

const manifest = JSON.parse(await readFile(path.join(root, 'release-manifest.json'), 'utf8'));
const missing = [];
let verified = 0;
for (const [assetPath, info] of Object.entries(manifest.assets)) {
  let raw;
  try {
    raw = await readFile(path.join(root, 'public', assetPath));
  } catch {
    missing.push(assetPath);
    continue;
  }
  if (sha256(raw) !== info.sha256File) throw new Error('Asset hash mismatch: ' + assetPath);
  verified++;
}
for (const assetPath of missing) {
  console.warn(`WARNING: ${assetPath} is missing from this checkout (not tracked in git and not embedded in the Worker bundle). Run scripts/materialize-embedded-assets.mjs for embedded assets; track the rest in the repo before relying on a clean-clone deploy.`);
}
console.log(`Verified Worker bundle and ${verified} public asset(s) locally (offline). ${missing.length} asset(s) missing from this checkout.`);
