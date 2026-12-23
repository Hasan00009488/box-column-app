import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
test('release manifest records the deployed version and assets', async () => {
  const m = JSON.parse(await readFile(new URL('../release-manifest.json', import.meta.url), 'utf8'));
  assert.equal(m.deployedVersionId, '8696d4ed-a4d2-45f6-9255-eb3b3b8be569');
  assert.ok(m.assets['/app.js'].size > 300000);
});
test('worker entry point uses the synchronized bundle', async () => {
  const source = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
  assert.match(source, /worker\.generated\.js/);
});
