import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'inherit' });
execFileSync(process.execPath, ['scripts/fetch-live-assets.mjs'], { stdio: 'inherit' });
const manifest = JSON.parse(await readFile('release-manifest.json', 'utf8'));
for (const [assetPath, info] of Object.entries(manifest.assets)) {
  const raw = await readFile(path.join('public', assetPath));
  if (createHash('sha256').update(raw).digest('hex') !== info.sha256File) throw new Error('Asset hash mismatch: ' + assetPath);
}
const worker = await readFile('src/worker.generated.js');
if (createHash('sha256').update(worker).digest('hex') !== manifest.workerSha256) throw new Error('Worker bundle hash mismatch');
console.log(`Exact live Worker and all ${Object.keys(manifest.assets).length} public assets verified.`);
