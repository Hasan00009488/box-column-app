import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Regression: a column photo must never be reported as saved before the
// server confirms it, and a failed/interrupted upload must stay queued.
test('column photos are queued durably before upload and confirmed by server', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /PHOTO_QUEUE_KEY='rasin_photo_queue_v1'/);
  assert.match(app, /OFFLINE_KV_KEYS=\[[^\]]*PHOTO_QUEUE_KEY\]/);
  // Critique round 2: the pending list is cleared BEFORE render() so the
  // preserve guard cannot keep the just-submitted filled form, but the
  // photos are copied first and queued durably before any upload starts.
  const copyAt = app.indexOf('pendingColumnPhotos.slice()');
  const clearAt = app.indexOf('pendingColumnPhotos=[];', copyAt);
  const queueAt = app.indexOf('await queueColumnPhotos(savedColumnId,toUpload)');
  const flushAt = app.indexOf('await flushPhotoQueue()', queueAt);
  assert.ok(copyAt > 0 && clearAt > copyAt && queueAt > clearAt && flushAt > queueAt,
    'photos copied before the pending list is cleared, then queued durably before upload');
  assert.match(app, /suppressSuccessToast:hasPendingPhotos/);
  assert.match(app, /if\(!d\.photo\|\|!d\.photo\.id\) throw/);
  assert.match(app, /syncQueue\(\)\.then\(\(\)=>flushPhotoQueue\(\)\)/);
  assert.match(app, /const columnId=idMap\[item\.columnId\]\|\|item\.columnId/);
});
