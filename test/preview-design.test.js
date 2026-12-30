import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Preview design system: one token layer + shell components scoped to
// html[data-channel="preview"], so the stable shell that normal users receive
// is untouched. No infinite animations and no backdrop blur (performance).
test('preview design system is scoped to the preview channel', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const css = await readFile('public/__preview/preview.css', 'utf8');
  const init = await readFile('public/__preview/preview-init.js', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');

  // Tokens: light + dark, typography from the locally served Vazirmatn font.
  assert.match(css, /html\[data-channel="preview"\]\{/);
  assert.match(css, /html\[data-channel="preview"\]\[data-theme="dark"\]\{/);
  assert.match(css, /--pv-font:'Vazirmatn'/);
  assert.match(css, /--pv-accent:/);
  assert.match(css, /--pv-bg:/);
  assert.match(css, /--pv-surface:/);
  assert.match(css, /--pv-radius-lg:/);
  assert.match(css, /--pv-shadow-sm:/);

  // Shell components are styled throughout the preview channel, independently
  // of the stable-shell redesign preference.
  assert.ok(css.includes('html[data-channel="preview"] body header{'));
  assert.ok(css.includes('html[data-channel="preview"] body .card,'));
  assert.ok(css.includes('html[data-channel="preview"] body .kpi-card{'));
  assert.ok(css.includes('html[data-channel="preview"] body .menu-card{'));
  assert.ok(css.includes('html[data-channel="preview"] body #bottomNav{'));
  assert.ok(css.includes('html[data-channel="preview"] body .modal-sheet{'));
  assert.ok(css.includes('html[data-channel="preview"] body #toast{'));
  assert.ok(css.includes('html[data-channel="preview"] body .skel-line{'));
  assert.ok(css.includes('html[data-channel="preview"] body .empty-state-box{'));
  assert.ok(css.includes('html[data-channel="preview"] body input:focus'));
  assert.doesNotMatch(css, /html\[data-channel="preview"\] body\.rd/);

  // Accessibility: visible keyboard focus + a real print sheet.
  assert.match(css, /:focus-visible\{/);
  assert.ok(css.includes('outline:2px solid var(--pv-accent)!important'));
  assert.match(css, /@media print\{/);
  // Motion safety: no infinite animations, no backdrop blur in the preview layer.
  assert.doesNotMatch(css, /animation:[^;]*infinite/);
  assert.doesNotMatch(css, /backdrop-filter:\s*blur/);
  // Tablet + small phone breakpoints exist.
  assert.match(css, /@media \(min-width:720px\)\{/);
  assert.match(css, /@media \(max-width:560px\)\{/);

  // The bootstrap runs before paint: sets the channel + saved palette early.
  assert.ok(init.includes("d.setAttribute('data-channel','preview')"));
  assert.ok(init.includes("rasinPreviewPalette"));

  // Worker injects the bootstrap script, stylesheet and overlay with the preview version.
  assert.ok(worker.includes('preview-init.js'));
  assert.ok(worker.includes('String(html).replace(/\\?v=81\\b/g, "?v=" + PREVIEW_VERSION)'));
  assert.ok(worker.includes('<script src="/__preview/preview-init.js?v=\' + PREVIEW_VERSION + \'"></script>'));
});
