import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(projectRoot, 'release-manifest.json'), 'utf8'));
const baseUrl = (process.env.LIVE_ASSETS_BASE_URL || manifest.baseUrl || '').replace(/\/$/, '');
if (!baseUrl) throw new Error('release-manifest.json has no baseUrl for live assets');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
let fetched = 0;
for (const [assetPath, info] of Object.entries(manifest.assets)) {
  const dest = path.join(projectRoot, 'public', assetPath);
  try {
    const existing = await readFile(dest);
    if (sha256(existing) === info.sha256File) continue;
  } catch { /* missing locally; fetch below */ }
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
