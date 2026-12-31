// DEPRECATED (manual use only): extracts the legacy snapshots/live-v86 archive.
// The build, the tests, and the Cloudflare build command no longer call this;
// canonical sources are the text files in src/ and public/. Kept only so the
// old archive remains readable.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { brotliDecompressSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destRoot = process.env.SNAPSHOT_DEST ? path.resolve(process.env.SNAPSHOT_DEST) : projectRoot;
const partsDir = path.join(projectRoot, 'snapshots', 'live-v86');
const names = (await readdir(partsDir)).filter((n) => /^part-\d+\.b64$/.test(n)).sort();
if (!names.length) throw new Error('Live export snapshot parts are missing');
const b64 = (await Promise.all(names.map((n) => readFile(path.join(partsDir, n), 'utf8')))).join('').replace(/\s+/g, '');
const payload = JSON.parse(brotliDecompressSync(Buffer.from(b64, 'base64')).toString('utf8'));
for (const [rel, entry] of Object.entries(payload.files)) {
  if (!['public/app.js', 'public/styles.css', 'public/index.html', 'public/sw.js', 'src/worker.generated.js'].includes(rel)) throw new Error('Unsafe path: ' + rel);
  const dest = path.join(destRoot, rel);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, entry.text);
}
console.log('Live v86 snapshot extracted.');
