import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Last visit per user: persisted on the user row, stamped on login and on
// throttled session activity, and exposed ONLY to the primary owner.
test('last visit is recorded and primary-owner only', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  // Persisted column + seeding from live sessions.
  assert.match(worker, /ALTER TABLE users ADD COLUMN last_seen_at INTEGER/);
  assert.match(worker, /SELECT MAX\(last_seen_at\) FROM sessions/);
  // Stamped on login and on throttled activity (SESSION_TOUCH_MS).
  assert.match(worker, /async function touchUserLastSeen/);
  assert.match(worker, /touchUserLastSeen\(env, userId, t\)/);
  assert.match(worker, /touchUserLastSeen\(env, row\.id, t\)/);
  assert.match(worker, /last_seen_at<\?/);
  // API gating: field included only for the primary owner, stripped otherwise.
  assert.match(worker, /isPrimaryOwner\(user, env\) \? \{ last_seen_at: last_seen_at \?\? null \} : \{\}/);
  assert.match(worker, /const \{ last_seen_at, \.\.\.rest \} = u; return \{ \.\.\.rest, email: "", phone: null \}/);
  // UI: shown under each user only when the server sent the field.
  assert.match(app, /'last_seen_at' in u/);
  assert.match(app, /آخرین بازدید: /);
  assert.match(app, /هنوز ثبت نشده/);
  assert.match(app, /دقیقه پیش/);
  assert.match(app, /Asia\/Tehran/);
});
