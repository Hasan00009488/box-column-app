import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Page switches felt sticky («صفحه ها گیر دارن موقع جابه جایی»): every
// navigation replayed the rs-enter entry animation on <main> and every
// card/badge with stagger delays, html smooth-scroll animated the jump
// back to top, the bottom-nav backdrop blur repainted over scrolling
// content, and the columns list built BOTH the desktop table and the
// mobile cards (60 rows each) on every visit.
test('page navigation is instant and light', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const index = await readFile('public/index.html', 'utf8');

  // No entry animation replay on page switch; no smooth-scroll jump.
  assert.match(index, /main,\.page,\.page-content,\.app-content\{animation:none!important\}/);
  assert.match(index, /\.badge,\.chip,\.status-badge\{animation:none!important\}/);
  assert.match(index, /html\{scroll-behavior:auto!important\}/);
  assert.match(index, /#bottomNav\{backdrop-filter:none!important/);
  assert.match(index, /\.col-card\{content-visibility:auto/);

  // Navigation scrolls to top instantly.
  assert.match(app, /window\.scrollTo\(\{top:0,left:0,behavior:'instant'\}\)/);

  // Columns list renders only the variant for this viewport.
  assert.match(app, /const isMobileCols=window\.matchMedia&&window\.matchMedia\('\(max-width:640px\)'\)\.matches/);
  assert.match(app, /const desktopTable=isMobileCols\?'':/);
  assert.match(app, /const mobileCards=!isMobileCols\?'':/);
  // Pagination from the register-perf fix stays.
  assert.match(app, /let colRenderLimit=60/);
  assert.match(app, /allCols\.slice\(0,colRenderLimit\)/);

  // Bottom nav DOM is built once; only the active state moves.
  assert.match(app, /let _navSig=''/);
  assert.match(app, /if\(sig!==_navSig\|\|!el\.children\.length\)/);
});
