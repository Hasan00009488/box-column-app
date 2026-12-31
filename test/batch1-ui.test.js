import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Batch 1: home status + primary PIN reminder + discoverable section
// entries + settings tabs + bottom-nav state/clearance.
test('batch1 home status, PIN reminder, section entries and settings tabs are wired', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const personal = await readFile('public/__personal/personal.js', 'utf8');

  // Home status card sits above the install/push banners in homePage.
  const homeStart = app.indexOf('function homePage()');
  const homeEnd = app.indexOf('function options(', homeStart);
  const home = app.slice(homeStart, homeEnd);
  assert.ok(home.indexOf('homeStatusCard()') > -1 && home.indexOf('homeStatusCard()') < home.indexOf('pwaInstallCard(false)'), 'status card above banners');
  assert.match(app, /function primaryPinReminderCard\(\)/);
  assert.match(app, /data-pin-reminder="1"/);
  assert.match(app, /Number\(S\.me\.is_primary\)===1/);
  assert.match(app, /data-home-status="1"/);
  assert.match(app, /S\.externalBackup/);
  assert.match(app, /myPendingQueue\(\)/);

  // Discoverable section entries: personal primary-only (reuses the
  // injected-card hook), investments admin-only.
  assert.match(app, /data-section-entry="personal"/);
  assert.match(app, /isPrimaryMe\(\)\?`[^`]*data-pl-home-card="1"/);
  assert.match(app, /data-section-entry="investments"/);
  assert.match(app, /window\.openPersonalSection=/);
  assert.match(app, /window\.openInvestmentsSection=/);
  assert.match(personal, /openMain: openMain/);

  // Settings is tabbed; panels keep every existing form in the DOM.
  assert.match(app, /data-settings-tab-btn=/);
  assert.match(app, /data-settings-panel=/);
  assert.match(app, /window\.setSettingsTab=/);
  for (const id of ['security', 'access', 'backup', 'appearance', 'events']) {
    assert.match(app, new RegExp("data-settings-panel=\"\\$\\{id\\}\"|_panelOpen\\('" + id + "'\\)"));
  }
  assert.match(app, /id="pinForm"/);
  assert.match(app, /id="userChangePassword"/);
  assert.match(app, /data-action="user\.create"/);
  assert.match(app, /uiBackupCreate/);
  // Non-primary admins do not get other users' PIN forms or backup actions in UI.
  assert.match(app, /meIsPrimary\|\|u\.id===S\.me\.id/);
  assert.match(app, /Number\(S\.me\.is_primary\)===1\?`<button[^>]*uiBackupCreate/);

  // Bottom nav: no misleading active state while a section shell is open,
  // and desktop content clearance stays above the floating nav.
  assert.match(app, /const secOpen=/);
  assert.match(app, /const on=!secOpen&&b\.dataset\.navId===page/);
  assert.match(css, /html\.pl-section-open #bottomNav button\.active/);
  assert.match(css, /html\.inv-section-open #bottomNav button\.active/);
  assert.match(css, /@media \(min-width:1024px\)\{\s*html\[data-ui="v82"\] body\{padding-bottom:172px!important\}/);

  // Server gates for non-primary admins.
  assert.match(worker, /فقط مدیر اصلی می‌تواند برای کاربران دیگر پین تنظیم کند/);
  assert.match(worker, /فقط مدیر اصلی می‌تواند پشتیبان داخلی بگیرد/);
  assert.match(worker, /فقط مدیر اصلی می‌تواند بازیابی کند/);
  assert.match(worker, /فقط مدیر اصلی می‌تواند پشتیبان داخلی را دانلود کند/);
  assert.match(worker, /isPrimaryOwner\(user, env\) \? all\(env, "SELECT id,kind,label,created_at,length\(payload\) AS size FROM backups/);
});

test('owner bento layout is primary-only and print-safe', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  assert.match(app, /function syncOwnerLayout\(\)\{try\{if\(isPrimaryMe\(\)\)document\.documentElement\.dataset\.ownerLayout='bento';else delete document\.documentElement\.dataset\.ownerLayout;\}catch\{\}\}/);
  assert.match(app, /function render\(\)\{\s*syncOwnerLayout\(\);/);
  const homeStart = app.indexOf('function homePage()');
  const home = app.slice(homeStart, app.indexOf('function options(', homeStart));
  assert.match(home, /const ownerBento=isPrimaryMe\(\);/);
  assert.match(home, /owner-bento-home/);
  assert.match(home, /owner-hero-register/);
  assert.match(home, /owner-bento-tools/);
  assert.match(css, /html\[data-owner-layout="bento"\][\s\S]*\.owner-bento-tools/);
  assert.match(css, /html\[data-owner-layout="bento"\][\s\S]*\.owner-hero-register\{order:-1/);
  assert.match(css, /html\[data-owner-layout="bento"\][\s\S]*#bottomNav\{left:14px!important/);
  assert.match(css, /@media print\{\s*html\[data-owner-layout="bento"\] body\{background:#fff!important/);
});
