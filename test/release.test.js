import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

test('exact live v75 release metadata and snapshot integrity', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const manifest = JSON.parse(await readFile('release-manifest.json', 'utf8'));
  assert.equal(manifest.deployedVersionId, 'f3e3a8aa-5ac2-425a-b901-ccd86ceabc82');
  execFileSync(process.execPath, ['scripts/verify-live.mjs'], { stdio: 'pipe' });
});
