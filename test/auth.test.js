import test from 'node:test';
import assert from 'node:assert/strict';
import {hashPassword, verifyPassword, redactSecrets, sessionCookie, parseCookies, SESSION_COOKIE, PASSWORD_ITERATIONS} from '../src/auth.js';

test('default PBKDF2 iterations stay within the Cloudflare Workers limit', async () => {
  assert.equal(PASSWORD_ITERATIONS, 100000);
  const hashed = await hashPassword('correct horse battery');
  assert.equal(hashed.password_iterations, 100000);
  assert.equal(await verifyPassword('correct horse battery', hashed), true);
});

test('password hashing uses unique salt and verifies only the right password', async () => {
  const a = await hashPassword('correct horse battery', 1000);
  const b = await hashPassword('correct horse battery', 1000);
  assert.equal(a.password_iterations, 1000);
  assert.notEqual(a.password_salt, b.password_salt);
  assert.notEqual(a.password_hash, b.password_hash);
  assert.equal(await verifyPassword('correct horse battery', a), true);
  assert.equal(await verifyPassword('wrong password value', a), false);
});

test('session cookie is HttpOnly Secure SameSite and secrets are redacted', () => {
  const cookie = sessionCookie('abc123');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.equal(parseCookies(cookie)[SESSION_COOKIE], 'abc123');
  assert.deepEqual(redactSecrets({password: 'x', nested: {token: 'y', ok: 1}}),
    {password: '[حذف شد]', nested: {token: '[حذف شد]', ok: 1}});
  assert.deepEqual(redactSecrets({pin_hash: 'p', pin_salt: 's', nested: {password_iterations: 1, ok: 1}}),
    {pin_hash: '[حذف شد]', pin_salt: '[حذف شد]', nested: {password_iterations: '[حذف شد]', ok: 1}});
});
