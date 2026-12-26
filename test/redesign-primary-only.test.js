import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Redesign preview (Hasan: «رو برنامه باشه زنده فقط خودم ببینم واسه کسی فعلا
// نره»): the professional redesign is live only for the primary owner. The
// server marks only his own session (me.is_primary); other users, including
// other admins, keep the current look and never see the toggle.
test('redesign is gated by the server primary-owner flag', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  // Server: is_primary is computed from ADMIN_EMAIL and sent in own session.
  assert.match(worker, /is_primary: env && isPrimaryOwner\(u, env\) \? 1 : 0/);
  assert.match(worker, /me: publicUser\(user, env\)/);
  // Client: redesign only when the server flag is present.
  assert.match(app, /function redesignAllowed\(\)\{return !!\(typeof S!=='undefined'&&S&&S\.me&&S\.me\.is_primary\);\}/);
  assert.match(app, /document\.body\.classList\.toggle\('rd',redesignOn\(\)\)/);
  // Toggle card renders nothing for anyone else.
  assert.match(app, /function redesignCard\(\)\{\s+if\(!redesignAllowed\(\)\)return '';/);
  assert.match(app, /ظاهر تازه برنامه/);
  assert.match(app, /فقط برای خود شما فعال است و بقیه همان ظاهر قبلی را می‌بینند/);
  assert.match(app, /خاموش‌کردن ظاهر تازه/);
  // Logout drops the redesign class so the login page is untouched.
  assert.match(app, /document\.body\.classList\.remove\('rd'\)/);
  // Hero home, sticky register submit, report hero, floating pill nav.
  assert.match(app, /rd-hero-value/);
  assert.match(app, /rd-sticky-submit/);
  assert.match(app, /rd-report-hero/);
  assert.match(css, /body\.rd #bottomNav\{[^}]*border-radius:28px/);
  assert.match(css, /body\.rd #bottomNav button\[data-nav-id="register"\] \.nav-ic\{[^}]*border-radius:50%/);
  // No infinite animation or blur in the redesign layer.
  const rdCss = css.slice(css.indexOf('Redesign preview'));
  assert.doesNotMatch(rdCss, /animation:[^;]*infinite/);
  assert.match(rdCss, /backdrop-filter:none/);
});
