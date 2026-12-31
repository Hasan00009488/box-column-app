// Repack the five shipped files into snapshots/live-v87 and refresh the
// matching hashes in release-manifest.json.
//
// The Cloudflare build (`[build]` command in wrangler.toml) unpacks this
// snapshot OVER public/ and the worker bundle before every deploy, so any
// source edit that is not inside the snapshot is silently discarded (this is
// how the v76 changes were lost). After editing public/app.js, public/sw.js,
// public/index.html, public/styles.css or src/worker.generated.js, run:
//   node scripts/refresh-live.mjs
// then npm run build (verify:live + typecheck + tests) before deploying.
import { readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { brotliCompressSync, constants } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';

const FILES = [
  'public/app.js',
  'public/styles.css',
  'public/index.html',
  'public/sw.js',
  'src/worker.generated.js',
];

const payload = { files: {} };
for (const rel of FILES) payload.files[rel] = { text: await readFile(rel, 'utf8') };

const compressed = brotliCompressSync(Buffer.from(JSON.stringify(payload)), {
  params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY },
});
const b64 = compressed.toString('base64');

// Rewrite the parts from scratch: leftover parts from the previous packing
// would be appended by the unpack script and corrupt the payload.
const partsDir = path.join('snapshots', 'live-v87');
for (const name of await readdir(partsDir)) {
  if (/^part-\d+\.b64$/.test(name)) await unlink(path.join(partsDir, name));
}
const PART_CHARS = 100000;
let i = 0;
for (; i * PART_CHARS < b64.length; i++) {
  await writeFile(path.join(partsDir, `part-${String(i + 1).padStart(3, '0')}.b64`), b64.slice(i * PART_CHARS, (i + 1) * PART_CHARS));
}

// Keep the manifest in sync so verify-live.mjs (run on every build) passes.
const manifest = JSON.parse(await readFile('release-manifest.json', 'utf8'));
for (const rel of FILES) {
  if (!rel.startsWith('public/')) continue;
  const assetPath = '/' + rel.slice('public/'.length);
  const entry = manifest.assets[assetPath];
  if (!entry) continue;
  const raw = await readFile(rel);
  entry.size = raw.length;
  entry.hash = createHash('md5').update(raw).digest('hex');
  entry.sha256File = createHash('sha256').update(raw).digest('hex');
}
manifest.workerSha256 = createHash('sha256').update(await readFile('src/worker.generated.js')).digest('hex');
await writeFile('release-manifest.json', JSON.stringify(manifest, null, 2) + '\n');

console.log(`Repacked ${FILES.length} files into ${i} snapshot part(s) and refreshed release-manifest.json hashes.`);
