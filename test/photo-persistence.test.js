import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Regression: a column photo must never be reported as saved before the
// server confirms it, and a failed/interrupted upload must stay queued.
test('column photos are queued durably before upload and confirmed by server', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /PHOTO_QUEUE_KEY='rasin_photo_queue_v1'/);
  assert.match(app, /OFFLINE_KV_KEYS=\[[^\]]*PHOTO_QUEUE_KEY\]/);
  const queueAt = app.indexOf('await queueColumnPhotos(res.id,toUpload)');
  const clearAt = app.indexOf('pendingColumnPhotos=[];', queueAt);
  assert.ok(queueAt > 0 && clearAt > queueAt, 'photos must be queued before pending list is cleared');
  assert.match(app, /suppressSuccessToast:hasPendingPhotos/);
  assert.match(app, /if\(!d\.photo\|\|!d\.photo\.id\) throw/);
  assert.match(app, /syncQueue\(\)\.then\(\(\)=>flushPhotoQueue\(\)\)/);
  assert.match(app, /const columnId=idMap\[item\.columnId\]\|\|item\.columnId/);
});
