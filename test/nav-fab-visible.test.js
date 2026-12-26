import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Hasan: «گزینه ثبت اون پایین نصفش دیده نمیشه». The circular register
// button rises above the floating pill nav (negative top margin), but the
// global button rule in index.html sets overflow:hidden, which clipped the
// top half of the circle. The redesign nav must opt out of that clipping
// and keep a safe bottom offset so the whole button is visible and tappable.
test('register fab in redesign nav is fully visible, not clipped', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const css = await readFile('public/styles.css', 'utf8');
  const index = await readFile('public/index.html', 'utf8');
  // The clipping source this guards against.
  assert.match(index, /button[^{]*\{[^}]*overflow:hidden/);
  // Nav container and its buttons do not clip the raised circle.
  assert.match(css, /body\.rd #bottomNav\{[^}]*overflow:visible/);
  assert.match(css, /body\.rd #bottomNav button\{[^}]*overflow:visible/);
  assert.match(css, /body\.rd #bottomNav button\[data-nav-id="register"\]\{[^}]*overflow:visible/);
  // Safe bottom offset above the phone gesture area.
  assert.match(css, /body\.rd #bottomNav\{[^}]*bottom:calc\(14px \+ env\(safe-area-inset-bottom\)\)/);
  // Circle keeps its raised professional look, fully sized for touch.
  assert.match(css, /body\.rd #bottomNav button\[data-nav-id="register"\] \.nav-ic\{[^}]*width:56px;height:56px/);
  assert.match(css, /body\.rd #bottomNav button\[data-nav-id="register"\] \.nav-ic\{[^}]*border-radius:50%/);
  // Content clearance so the floating nav does not cover page content.
  assert.match(css, /body\.rd\{[^}]*padding-bottom:calc\(132px \+ env\(safe-area-inset-bottom\)\)/);
});
