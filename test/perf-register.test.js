import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Slowness on «ثبت ستون» + «تاریخ ثبت»: infinite purple motion on every
// button/card (incl. 30+ Jalali day buttons), O(parts*columns) autocomplete
// per keystroke, full /api/state reload awaited after every column create,
// synchronous whole-state JSON.stringify, and the columns list rendering
// every column twice with no pagination.
test('register/date path is light', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const index = await readFile('public/index.html', 'utf8');

  // Infinite animations neutralised; static layout/gradient kept.
  assert.match(index, /body:before\{animation:none!important;inset:0\}/);
  assert.match(index, /:is\(button,\.btn\):not\(:disabled\)\{animation:none!important\}/);
  assert.match(index, /\.jp-day,\.jp-months button[^{]*\{animation:none!important\}/);
  assert.doesNotMatch(index, /@keyframes rs-enter\{[^}]*blur/);

  // Autocomplete counts registered columns in one pass.
  assert.match(app, /function acRegisteredCounts\(pid\)/);
  assert.match(app, /acPartInfo\(pid,p,counts\)/);

  // Every successful action refreshes in the background instead of awaiting
  // the full state reload; the column-register draft survives it.
  assert.match(app, /backgroundLoad:form\.dataset\.action==='column\.create'/);
  assert.match(app, /Refresh in the background:[\s\S]*?load\(\)\.catch\(\(\)=>\{\}\);/);
  assert.doesNotMatch(app, /if\(opts\.backgroundLoad\)\{ load\(\)\.catch/);
  assert.match(app, /let regDraft=null/);

  // Whole-state cache write is deferred off the render path.
  assert.match(app, /requestIdleCallback\(write/);

  // Columns list is paginated instead of rendering everything twice.
  assert.match(app, /let colRenderLimit=60/);
  assert.match(app, /allCols\.slice\(0,colRenderLimit\)/);
  assert.match(app, /showMoreColumns/);
});
