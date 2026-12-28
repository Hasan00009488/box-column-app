import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

test('heavy and infinite idle animations are completely removed from Stable and Preview', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const [index, styles, pvCss] = await Promise.all([
    readFile('public/index.html', 'utf8'),
    readFile('public/styles.css', 'utf8'),
    readFile('public/__preview/preview.css', 'utf8')
  ]);

  // Only one #rs-motion-theme block in index.html
  const motionBlocks = index.match(/id="rs-motion-theme"/g) || [];
  assert.equal(motionBlocks.length, 1, 'exactly one #rs-motion-theme style block');

  // Zero legacy heavy/infinite keyframes remain
  for (const banned of [
    'rs-ambient', 'rs-hue', 'rs-borderglow', 'rs-buttonbeat',
    'rs-navshine', 'rs-cardfloat', 'rs-ring', 'rs-shimmer', 'skelShimmer'
  ]) {
    assert.ok(!index.includes(banned), `index.html must not contain ${banned}`);
    assert.ok(!styles.includes(banned), `styles.css must not contain ${banned}`);
  }

  // Zero infinite animations across index.html, styles.css, and preview.css
  assert.doesNotMatch(index, /animation\s*:[^;{}]*\binfinite\b/i);
  assert.doesNotMatch(styles, /animation\s*:[^;{}]*\binfinite\b/i);
  assert.doesNotMatch(pvCss, /animation\s*:[^;{}]*\binfinite\b/i);
});

test('live micro-interactions use GPU-only transform/opacity and honor prefers-reduced-motion', async () => {
  const [index, styles, pvCss, app] = await Promise.all([
    readFile('public/index.html', 'utf8'),
    readFile('public/styles.css', 'utf8'),
    readFile('public/__preview/preview.css', 'utf8'),
    readFile('public/app.js', 'utf8')
  ]);

  // GPU-only keyframes in styles.css
  assert.match(styles, /@keyframes rsViewIn\{from\{opacity:\.01;transform:translate3d\(0,6px,0\)\}to\{opacity:1;transform:translate3d\(0,0,0\)\}\}/);
  assert.match(styles, /@keyframes rsBackdropIn\{from\{opacity:0\}to\{opacity:1\}\}/);
  assert.match(styles, /@keyframes rsSheetUp\{from\{transform:translate3d\(0,18px,0\);opacity:0\}to\{transform:translate3d\(0,0,0\);opacity:1\}\}/);
  assert.match(styles, /@keyframes rsToastIn\{from\{opacity:0;transform:translate3d\(0,10px,0\) scale\(0\.97\)\}to\{opacity:1;transform:translate3d\(0,0,0\) scale\(1\)\}\}/);

  // Reduced-motion support in all three stylesheets
  assert.match(index, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(pvCss, /@media \(prefers-reduced-motion: reduce\)/);

  // Safe haptic helper & view entrance & async lazy images in app.js
  assert.match(app, /function rsPrefersReducedMotion\(\)/);
  assert.match(app, /function rsHaptic\(/);
  assert.match(app, /function triggerViewEnter\(\)/);
  assert.match(app, /loading="lazy" decoding="async"/);
});
