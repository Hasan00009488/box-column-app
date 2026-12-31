import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import {
  PASSWORD_ITERATIONS, SESSION_TTL_MS, SESSION_IDLE_MS, SESSION_TOUCH_MS,
  validatePassword, validatePin, hashPin, verifyPin, hashPassword, verifyPassword,
} from '../src/auth.js';

// Item 7: the deployable Worker must be reproducible from repo text sources
// alone — src/lib.js + src/auth.js + src/worker-main.js through
// scripts/build-worker.mjs — with no snapshot unpacking and no fetching
// from the live site in any build path.

test('committed Worker bundle matches its text sources (build-worker --check)', () => {
  const out = execFileSync(process.execPath, ['scripts/build-worker.mjs', '--check'], { encoding: 'utf8' });
  assert.match(out, /Worker bundle is up to date/);
});

test('auth.js constants match what the shipped Worker uses', async () => {
  assert.equal(PASSWORD_ITERATIONS, 100000);
  assert.equal(SESSION_TTL_MS, 7 * 24 * 60 * 60 * 1000);
  assert.equal(SESSION_IDLE_MS, 24 * 60 * 60 * 1000);
  assert.equal(SESSION_TOUCH_MS, 5 * 60 * 1000);
  const worker = await readFile('src/worker.generated.js', 'utf8');
  assert.ok(worker.includes('const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;'));
  assert.ok(worker.includes('const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;'));
  assert.ok(worker.includes('// src/worker-main.js'));
});

test('aligned password policy: weak rejected, strong accepted, admin minimum enforced', async () => {
  assert.equal(validatePassword('correct horse battery'), 'correct horse battery');
  assert.throws(() => validatePassword('password123'), (e) => e.code === 'WEAK_PASSWORD');
  assert.throws(() => validatePassword('12345678'), (e) => e.code === 'WEAK_PASSWORD');
  assert.equal(validatePassword('Abcdef1!'), 'Abcdef1!'); // 8-char mixed password is allowed for non-admins
  assert.throws(() => validatePassword('Abcdef1!', { role: 'admin' }), (e) => e.code === 'WEAK_PASSWORD'); // admins need 10+ chars
});

test('aligned PIN helpers round-trip and reject weak PINs', async () => {
  assert.equal(validatePin('24680'), '24680');
  assert.throws(() => validatePin('11111'), (e) => e.code === 'WEAK_PIN');
  assert.throws(() => validatePin('12345'), (e) => e.code === 'WEAK_PIN');
  const hashed = await hashPin('24680');
  assert.equal(await verifyPin('24680', hashed), true);
  assert.equal(await verifyPin('13579', hashed), false);
  const pw = await hashPassword('correct horse battery', 1000);
  assert.equal(await verifyPassword('correct horse battery', pw), true);
  assert.equal(await verifyPassword('wrong password value', pw), false);
});

test('no build path unpacks the legacy snapshot or fetches live assets', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  for (const name of ['build', 'build:worker', 'verify:local', 'verify:live', 'materialize:embedded', 'typecheck']) {
    assert.ok(!String(pkg.scripts[name] || '').includes('unpack-live-snapshot'), name);
    assert.ok(!String(pkg.scripts[name] || '').includes('fetch-live-assets'), name);
  }
  assert.equal(pkg.scripts.prebuild, undefined);
  const wrangler = await readFile('wrangler.toml', 'utf8');
  const buildSection = wrangler.split('[assets]')[0];
  assert.ok(!buildSection.includes('unpack-live-snapshot'));
  assert.ok(!buildSection.includes('fetch-live-assets'));
  assert.ok(buildSection.includes('scripts/build-worker.mjs'));
  const verifyLocal = await readFile('scripts/verify-local.mjs', 'utf8');
  assert.ok(!verifyLocal.includes('unpack-live-snapshot'));
  assert.ok(!verifyLocal.includes('fetch-live-assets'));
});
