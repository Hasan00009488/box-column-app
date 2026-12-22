import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const manifest = JSON.parse(await readFile('release-manifest.json', 'utf8'));
for (const [assetPath, info] of Object.entries(manifest.assets)) {
  const file = path.join('public', assetPath);
  const raw = await readFile(file).catch(() => null);
  if (!raw) throw new Error(`Missing ${file}. Run npm run export:live first.`);
  const sha = createHash('sha256').update(raw).digest('hex');
  if (sha !== info.sha256File) throw new Error(`Asset hash mismatch: ${file}; run npm run export:live`);
}
await stat('src/worker.generated.js').catch(() => { throw new Error('src/worker.generated.js missing. Run npm run export:live first.'); });
console.log('Release source and asset hashes verified.');
