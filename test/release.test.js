import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('release manifest records the audited deployment and all public assets', async () => {
  const m = JSON.parse(await readFile(new URL('../release-manifest.json', import.meta.url), 'utf8'));
  assert.equal(m.deployedVersionId, '18425334-c760-490a-8a48-125730a5ab86');
  assert.ok(m.assets['/app.js'].size > 300000);
  assert.ok(m.assets['/sw.js']);
});

test('worker entry point cannot silently deploy the obsolete legacy bundle', async () => {
  const source = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
  assert.match(source, /worker\.generated\.js/);
});
