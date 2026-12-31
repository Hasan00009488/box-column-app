// DEPRECATED (manual use only): downloads missing assets from the live site.
// The build no longer fetches anything from production; embedded assets are
// materialized offline by scripts/materialize-embedded-assets.mjs. Kept only
// as an explicit, manual repair tool.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(projectRoot, 'release-manifest.json'), 'utf8'));
const baseUrl = (process.env.LIVE_ASSETS_BASE_URL || manifest.baseUrl || '').replace(/\/$/, '');
if (!baseUrl) throw new Error('release-manifest.json has no baseUrl for live assets');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// Binary assets that ship inside the Worker bundle (icon PNGs in
// ICON_PNGS and the Android APK) are materialized from the bundle first,
// so a deploy that changes them does not depend on the live site already
// serving the new file. Hashes are still verified against the manifest.
const embedded = {};
try {
  const worker = await readFile(path.join(projectRoot, 'src', 'worker.generated.js'), 'utf8');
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
} catch { /* no bundle; live fetch below still applies */ }

let fetched = 0;
for (const [assetPath, info] of Object.entries(manifest.assets)) {
  const dest = path.join(projectRoot, 'public', assetPath);
  try {
    const existing = await readFile(dest);
    if (sha256(existing) === info.sha256File) continue;
  } catch { /* missing locally; embedded/live below */ }
  if (embedded[assetPath] && sha256(embedded[assetPath]) === info.sha256File) {
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, embedded[assetPath]);
    fetched++;
    console.log(`Materialized embedded asset ${assetPath} (${embedded[assetPath].length} bytes, sha256 verified).`);
    continue;
  }
  const url = baseUrl + assetPath;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  } catch (err) {
    throw new Error(`Failed to fetch live asset ${assetPath} from ${url}: ${err.message}`);
  }
  if (!res.ok) throw new Error(`Failed to fetch live asset ${assetPath}: HTTP ${res.status} from ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha256(buf) !== info.sha256File) {
    throw new Error(`Live asset hash mismatch for ${assetPath}; refusing to use unverified file`);
  }
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, buf);
  fetched++;
  console.log(`Fetched live asset ${assetPath} (${buf.length} bytes, sha256 verified).`);
}
console.log(fetched ? `Fetched ${fetched} missing live asset(s).` : 'All live assets already present and verified.');
