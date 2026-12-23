import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
test('release manifest records the deployed version and assets', async () => {
  const m = JSON.parse(await readFile(new URL('../release-manifest.json', import.meta.url), 'utf8'));
  assert.equal(m.deployedVersionId, 'd71d8d95-a739-4e08-944b-321d898d0ffa');
  assert.ok(m.assets['/app.js'].size > 300000);
});
test('worker entry point uses the synchronized bundle', async () => {
  const source = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
  assert.match(source, /worker\.generated\.js/);
});
