import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) throw new Error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required');
const manifest = JSON.parse(await (await import('node:fs/promises')).readFile('release-manifest.json', 'utf8'));
const api = `https://api.cloudflare.com/client/v4/accounts/${account}`;
const res = await fetch(`${api}/workers/scripts/box-column-app`, { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) throw new Error(`Worker download failed: ${res.status}`);
const form = await res.formData();
const workerPart = form.get('worker.js');
if (!workerPart || typeof workerPart.text !== 'function') throw new Error('worker.js part missing');
await mkdir('src', { recursive: true });
await writeFile('src/worker.generated.js', await workerPart.text());
for (const assetPath of Object.keys(manifest.assets)) {
  const url = `${manifest.baseUrl}${assetPath}?export=${encodeURIComponent(manifest.release)}`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Asset download failed ${assetPath}: ${r.status}`);
  const dest = path.join('public', assetPath);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, Buffer.from(await r.arrayBuffer()));
}
console.log('Live Worker and all release assets exported. Run npm run build before deployment.');
