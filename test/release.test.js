import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

test('exact v86 release metadata and local offline verification', async () => {
  const manifest = JSON.parse(await readFile('release-manifest.json', 'utf8'));
  assert.equal(manifest.deployedVersionId, 'f3e3a8aa-5ac2-425a-b901-ccd86ceabc82');
  execFileSync(process.execPath, ['scripts/verify-live.mjs'], { stdio: 'pipe' });
});
