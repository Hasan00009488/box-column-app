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
  assert.match(app, /isPrimaryMe\(\)&&!ownerBento\?`[^`]*data-pl-home-card="1"/);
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

test('owner luxury shell is primary-only, moves section entries under the dashboard and stays print-safe', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  const homeStart = app.indexOf('function homePage()');
  const home = app.slice(homeStart, app.indexOf('function options(', homeStart));
  assert.match(home, /owner-lux-actions/);
  assert.match(home, /owner-lux-personal/);
  assert.match(home, /owner-lux-invest/);
  assert.match(home, /حساب شخصی من/);
  assert.match(home, /سرمایه‌گذاری تیم/);
  assert.match(home, /مشترک ادمین‌ها/);
  assert.match(home, /فقط مالک/);
  assert.match(home, /data-pl-home-card="1" data-section-entry="personal"/);
  // Owner gets the luxury actions instead of the tools-grid entries; every
  // other account keeps the previous tools-grid entries untouched.
  assert.match(home, /isPrimaryMe\(\)&&!ownerBento/);
  assert.match(home, /isAdmin\(\)&&!ownerBento/);
  // Logic gate, not just a hidden button: personal opens only for primary.
  assert.match(app, /window\.openPersonalSection=\(\)=>\{\s*if\(!isPrimaryMe\(\)\)return;/);
  const lux = css.slice(css.indexOf('Owner-only luxury shell'));
  assert.match(lux, /--own-navy-0:#07111F/);
  assert.match(lux, /--own-gold-1:#F3C969/);
  assert.match(lux, /--own-violet:#7C3AED/);
  assert.match(lux, /owner-lux-personal\{background:linear-gradient\(135deg,var\(--own-gold-1\),var\(--own-gold-2\)\)/);
  assert.match(lux, /owner-lux-invest\{background:linear-gradient\(135deg,var\(--own-violet\),var\(--own-cyan\)\)/);
  assert.match(lux, /#bottomNav\{border-radius:26px/);
  assert.match(lux, /button\[data-nav-id="register"\] \.nav-ic\{width:56px/);
  assert.match(lux, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(lux, /@media print\{[\s\S]*background:#fff!important/);
  // v88: rd light-theme overrides actually win on the owner shell, the
  // duplicate fixed investments pill is hidden there, and the entries sit
  // right under the dashboard hero.
  assert.match(lux, /body\.rd button\.owner-lux-personal\{background:linear-gradient/);
  assert.match(lux, /body\.rd button\.owner-lux-invest\{background:linear-gradient/);
  assert.match(lux, /body\.rd #bottomNav\{border-radius:26px/);
  assert.match(lux, /body\.rd button\.inv-fab\{display:none/);
  assert.match(lux, /owner-bento-home>\.owner-lux-actions\{order:3/);
  // v89: hero .dark-card mirrors the pv main>.card.dark-card selector so
  // the navy/gold gradient wins instead of the white pv surface.
  assert.match(lux, /body\.rd main>\.card\.dark-card\{background:radial-gradient/);
  assert.match(lux, /body\.rd main>\.card\.dark-card \.big\{color:var\(--own-gold-1\)/);
  const personalJs = await readFile('public/__personal/personal.js', 'utf8');
  assert.match(personalJs, /dataset\.ownerLayout === 'bento'/);
  // No unscoped luxury selectors: nothing leaks to non-owner accounts.
  assert.doesNotMatch(lux, /\n\.owner-lux/);
  assert.doesNotMatch(lux, /\n\.card\{/);
});

test('v90 owner luxury completion covers tables, personal and investments only under owner layout', async () => {
  const css = await readFile('public/styles.css', 'utf8');
  const lux = css.slice(css.indexOf('Owner-only luxury shell'));
  // Token layer: owner surfaces/text go midnight so every var(--pv-*) and
  // var(--surface) consumer (personal, investments, tables) inherits dark.
  assert.match(lux, /--pv-surface:#12233B!important/);
  assert.match(lux, /--pv-text:#F8FAFC!important/);
  assert.match(lux, /--surface:#12233B!important/);
  // Personal section page background wins over the module's light --pv-bg.
  assert.match(lux, /pl-section-open body[^}]*linear-gradient\(180deg,#07111F,#0A1626\)!important/);
  // Columns desktop table + mobile card internals are themed.
  assert.match(lux, /\.col-table-wrap\{background:linear-gradient\(145deg,#12233B,#0C1B2E\)!important/);
  assert.match(lux, /\.col-table th\{[^}]*color:var\(--own-gold-1\)!important/);
  assert.match(lux, /\.col-card-meta-grid[^}]*background:rgba\(255,255,255,\.05\)!important/);
  assert.match(lux, /\.col-card-amount\{color:var\(--own-gold-1\)!important\}/);
  // Personal module surfaces, gold primary, readable headings and amounts.
  assert.match(lux, /\.pl-hero\{background:radial-gradient/);
  assert.match(lux, /\.pl-btn-primary\{background:linear-gradient\(135deg,var\(--own-gold-1\),var\(--own-gold-2\)\)!important/);
  assert.match(lux, /\.pl-card h2[^}]*color:var\(--own-text\)!important/);
  assert.match(lux, /\.pl-tx-amt\.is-income\{color:#34D399!important\}/);
  assert.match(lux, /\.pl-tx-amt\.is-expense\{color:#FCA5A5!important\}/);
  // Investments module, in both stable and preview-channel selector forms.
  assert.match(lux, /\.inv-page-header,html\[data-owner-layout="bento"\]\[data-channel="preview"\] \.inv-page-header/);
  assert.match(lux, /\.inv-btn-primary,html\[data-owner-layout="bento"\]\[data-channel="preview"\] \.inv-btn-primary\{background:linear-gradient\(135deg,var\(--own-gold-1\)/);
  assert.match(lux, /\.inv-desktop-table th,html\[data-owner-layout="bento"\]\[data-channel="preview"\] \.inv-desktop-table th/);
  // Dock clearance for owner pages outside the section shells.
  assert.match(lux, /:not\(\.pl-section-open\):not\(\.inv-section-open\) body\{padding-bottom:calc\(138px/);
  // Print reset keeps paper white.
  assert.match(lux, /@media print\{[^}]*--pv-surface:#fff!important/);
  // Still owner-scoped: no bare luxury selectors leak to other accounts.
  assert.doesNotMatch(lux, /\n\.pl-card\{/);
  assert.doesNotMatch(lux, /\n\.inv-shell\{/);
  assert.doesNotMatch(lux, /\n\.col-table-wrap\{/);
});

test('v91 owner luxury layout match is primary-only and mobile-first', async () => {
  const css = await readFile('public/styles.css', 'utf8');
  const lux = css.slice(css.indexOf('v91 owner luxury layout match'));
  assert.ok(lux.length > 5000, 'v91 layer present');
  // Home: hero card first, owner buttons right under it, giant in-page
  // register block gone (register stays on the centre dock button).
  assert.match(lux, /\.owner-bento-home>\.dark-card\{order:1!important/);
  assert.match(lux, /\.owner-bento-home>\.owner-lux-actions\{order:2!important/);
  assert.match(lux, /\.owner-bento-home \.owner-hero-register\{display:none!important\}/);
  assert.match(lux, /\.owner-lux-btn\{overflow:visible!important\}/);
  assert.match(lux, /\.owner-lux-btn\{min-height:72px!important/);
  // Columns mobile: borderless pill search, big rounded cards, status pills.
  assert.match(lux, /\.cols-filter-card\{background:transparent!important/);
  assert.match(lux, /\.cols-search\{height:56px!important;border-radius:999px!important/);
  assert.match(lux, /\.col-card\{border-radius:26px!important;padding:18px!important/);
  assert.match(lux, /\.badge-delivered\{background:rgba\(20,184,166,\.18\)!important/);
  // Report actions stack full-width on phones.
  assert.match(lux, /\.report-actions\{flex-direction:column!important/);
  // Personal: gold hero value and active tab win over personal.css, and
  // the quick-action circles are tinted per kind.
  assert.match(lux, /\.pl-shell \.pl-hero-val\{font-size:36px!important;color:var\(--own-gold-1\)!important/);
  assert.match(lux, /\.pl-shell \.pl-tab\.is-active\{background:linear-gradient\(135deg,var\(--own-gold-1\)/);
  assert.match(lux, /\.pl-quick-ic\.is-income\{background:rgba\(52,211,153,\.20\)!important/);
  assert.match(lux, /\.pl-quick-ic\.is-expense\{background:rgba\(248,113,113,\.20\)!important/);
  // Investments: fund hero spans the KPI grid; primary wins over pv rules.
  assert.match(lux, /\.inv-section-open \.inv-shell \.inv-btn-primary\{background-image:linear-gradient\(135deg,#F3C969,#B98A2F\)!important/);
  assert.match(lux, /\.inv-kpi-grid \.inv-kpi-card\.is-hero\{grid-column:1\/-1!important\}/);
  // Everything stays inside @media screen: print keeps the v90 white reset.
  assert.match(lux, /@media screen\{/);
  assert.doesNotMatch(lux, /@media print\{[^}]*owner-hero-register\{display:block/);
});

test('owner column shape appears in register form and empty-photo card slot, primary-only', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  // JS gate: the tile helper renders nothing unless the signed-in user is
  // the primary owner, so admin accounts never get the shape in the DOM.
  assert.match(app, /function ownerColShapeSvg\(\)/);
  assert.match(app, /class="ocs-front"/);
  assert.match(app, /function ownerColShapeTile\(cls\)\{\s*if\(!isPrimaryMe\(\)\)return '';/);
  // Register form: owner-only preview block with the live code label.
  const regStart = app.indexOf('function registerPage(');
  const regEnd = app.indexOf('function renderColumnsList', regStart);
  assert.ok(regStart > -1 && regEnd > regStart, 'registerPage located');
  const reg = app.slice(regStart, regEnd);
  assert.match(reg, /owner-col-preview/);
  assert.match(reg, /ownerColShapeTile\('owner-col-shape-lg'\)/);
  assert.match(reg, /id="ownerColShapeCode"/);
  // The preview is just the shape tile + live code label: no heading and
  // no explanatory sentence above the form fields.
  assert.doesNotMatch(reg, /شکل ستون/);
  assert.doesNotMatch(reg, /همان شکلی که بعد از ثبت در کارت ستون می‌بینی/);
  // Live label follows typing and autocomplete picks.
  assert.match(app, /addEventListener\('input',updateShapeCode\)/);
  assert.match(app, /getElementById\('ownerColShapeCode'\)/);
  // Column card: shape fills the empty-photo slot only when no photo exists.
  const colStart = app.indexOf('function renderColumnsList()');
  const cols = app.slice(colStart, colStart + 9000);
  assert.match(cols, /isPrimaryMe\(\)\?ownerColShapeTile\('owner-col-shape-card'\)/);
  // CSS: every shape rule is scoped under the owner layout; no bare
  // selectors leak to other accounts, and the old outline ::before tile
  // is gone (replaced by this real filled tile).
  const shape = css.slice(css.indexOf('Owner column shape'));
  assert.ok(shape.length > 800, 'owner column shape layer present');
  assert.match(shape, /html\[data-owner-layout="bento"\] body \.owner-col-shape\{display:inline-flex/);
  assert.match(shape, /\.ocs-front\{fill:#B9C4D1/);
  assert.match(shape, /\.owner-col-shape-lg svg\{width:56px/);
  assert.match(shape, /\.owner-col-preview\{display:flex/);
  assert.doesNotMatch(shape, /^\.owner-col-shape/m);
  assert.doesNotMatch(css, /col-card-code-wrap::before/);
  // Print keeps paper clean: shape and preview are hidden.
  assert.match(shape, /@media print\{\s*html\[data-owner-layout="bento"\] body \.owner-col-shape,html\[data-owner-layout="bento"\] body \.owner-col-preview\{display:none!important\}/);
});

test('clean online banner is an icon-only signal chip; offline/queue bar unchanged', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  const start = app.indexOf('function offlineBanner()');
  const end = app.indexOf('function offlineQueueCard()', start);
  assert.ok(start > -1 && end > start, 'offlineBanner located');
  const banner = app.slice(start, end);
  // Clean-online branch: antenna/signal icon only, no visible text; the
  // full meaning stays available to assistive tech and as a tooltip.
  assert.match(banner, /online-bar online-signal/);
  assert.match(banner, /svgIcon\('signal','ui-ic'\)/);
  assert.match(banner, /aria-label="آنلاین — وصل به سرور و همه‌چیز همگام است"/);
  assert.match(banner, /title="آنلاین — وصل به سرور و همه‌چیز همگام است"/);
  assert.doesNotMatch(banner, /<b>آنلاین<\/b>/);
  // The signal icon is a real set entry (ascending bars).
  assert.match(app, /signal:'<path d="M5 20v-3"\/><path d="M10 20v-6"\/><path d="M15 20V9"\/><path d="M20 20V5"\/>',/);
  // Offline/pending/failed branch untouched: status text, sync action and
  // failed-items box still render exactly as before.
  assert.match(banner, /حالت آفلاین — نمایش آخرین داده‌های ذخیره‌شده/);
  assert.match(banner, /data-ui="click:retryOfflineSync"/);
  assert.match(banner, /offline-bar-failed/);
  // Chip CSS: shrink-wrapped pill at the bar's existing (global) scope.
  assert.match(css, /\.online-signal\{width:fit-content;flex-wrap:nowrap;/);
  assert.match(css, /\.online-signal-icon svg\{width:20px;height:20px;/);
});

test('refresh/reopen restores the current page and the owner entries do not jump', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  const personal = await readFile('public/__personal/personal.js', 'utf8');
  const ownerUi = await readFile('public/__personal/owner-redesign.js', 'utf8');
  // Route (name only, never data) is kept across refresh and across the
  // APK/PWA root open, which arrives without a hash.
  assert.match(app, /RASIN_ROUTE_KEY='rasinCurrentRoute'/);
  assert.match(app, /history\.replaceState\(null,'',_stored\)/);
  assert.match(app, /rs-route-restored/);
  assert.match(app, /rasinSaveRoute\('#'\+p\)/);
  assert.match(app, /window\.addEventListener\('hashchange',\(\)=>\{ if\(rasinValidRoute/);
  // Owner/admin routes are re-checked against the signed-in user after load.
  assert.match(app, /function rasinGuardRouteForUser\(\)/);
  assert.match(app, /if\(!isPrimaryMe\(\)\) bad=true/);
  assert.match(app, /rasinGuardRouteForUser\(\);/);
  // Logout clears the stored route so the next account never inherits it.
  assert.match(app, /rasinClearRoute\(\);/);
  // Personal/portfolio modules record their routes through the app helper
  // only; personal data itself is still never written to storage here.
  assert.match(personal, /__rasinSaveRoute\('#personal'\)/);
  assert.match(ownerUi, /__rasinSaveRoute\('#my-investments'\)/);
  assert.doesNotMatch(personal, /localStorage\.setItem/);
  // The personal portfolio entry lives only inside the personal section
  // now, so the home paint carries no portfolio card at all; the separate
  // team button stays, and opening the portfolio stays primary-gated.
  const homeStart = app.indexOf('function homePage()');
  const home = app.slice(homeStart, app.indexOf('function options(', homeStart));
  assert.match(home, /owner-lux-invest/);
  assert.match(home, /سرمایه‌گذاری تیم/);
  assert.doesNotMatch(home, /or-portfolio-home-card/);
  assert.doesNotMatch(home, /data-or-portfolio-entry/);
  assert.match(app, /window\.openOwnerPortfolio=\(\)=>\{\s*if\(!isPrimaryMe\(\)\)return;/);
  assert.doesNotMatch(css, /or-portfolio-home-card/);
  assert.match(css, /rs-route-restored body \.owner-lux-btn\{animation:none!important\}/);
});


test('personal portfolio and team investments are separate entries', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  const personal = await readFile('public/__personal/personal.js', 'utf8');
  const ownerUi = await readFile('public/__personal/owner-redesign.js', 'utf8');
  const worker = await readFile('src/worker-main.js', 'utf8');

  // Home: the team button is explicitly team/shared, never personal/owner-only.
  assert.match(app, /owner-lux-invest[^>]*aria-label="سرمایه‌گذاری تیم — مشترک بین ادمین‌ها"/);
  assert.match(app, /<span>سرمایه‌گذاری تیم<\/span><span class="owner-lux-chip">\$\{svgIcon\('users'\)\}<span>مشترک ادمین‌ها<\/span>/);
  assert.doesNotMatch(app, /سرمایه‌گذاری من — فقط مالک/);
  assert.doesNotMatch(app, /data-or-portfolio-entry/);
  assert.doesNotMatch(app, /or-portfolio-home-card/);
  assert.doesNotMatch(css, /or-portfolio-home-card/);
  // Non-owner admins get the same explicit team name in the tools grid.
  assert.match(app, /data-section-entry="investments" data-ui="click:openInvestmentsSection" aria-label="سرمایه‌گذاری تیم"/);
  assert.match(app, /<h1 class="inv-page-title">صندوق سرمایه‌گذاری تیم و دارایی‌ها<\/h1>/);
  assert.match(app, /setAttribute\('aria-label', 'سرمایه‌گذاری تیم'\)/);
  assert.match(app, /fabLabel\.textContent !== 'سرمایه‌گذاری تیم'/);

  // Personal side: the only portfolio entry is inside the personal section,
  // named as personal, and the overlay title matches.
  assert.match(personal, /data-pl-open-portfolio="1"/);
  assert.match(personal, /سرمایه‌گذاری شخصی من/);
  assert.match(personal, /خرید طلا، دلار و صندوق — فقط داخل حساب شخصی شما/);
  assert.match(ownerUi, /<h1>سرمایه‌گذاری شخصی من<\/h1>/);
  // The owner script must strip, never inject, a home portfolio card.
  assert.doesNotMatch(ownerUi, /ensureHomePortfolioCard/);
  assert.match(ownerUi, /function stripHomePortfolioCard\(\)/);
  assert.match(ownerUi, /else if \(currentPage === 'home'\) stripHomePortfolioCard\(\);/);
  // A cached/previous-account personal card node must never survive a
  // render for a non-primary user (momentary/cache leak guard).
  assert.match(app, /if\(pc&&isPrimaryMe\(\)\)\{ preservedPersonalCard=pc;/);
  assert.match(app, /if\(preservedPersonalCard&&page==='home'&&isPrimaryMe\(\)\)\{/);

  // Server contracts unchanged: personal APIs stay primary-owner gated and
  // the investments handler stays admin-only.
  assert.match(worker, /async function handlePersonalApi\(request, env, url, user\) \{\s*requirePrimaryOwnerAdmin\(user, env\);/);
  assert.match(worker, /async function handleInvestmentsApi\(request, env, url, user\) \{\s*if \(user\.role !== "admin"\)/);
});

test('personal people delete: confirm-gated UI in owner section, PERSON_IN_USE server guard', async () => {
  const personal = await readFile('public/__personal/personal.js', 'utf8');
  const worker = await readFile('src/worker-main.js', 'utf8');

  // Delete affordances live only inside the primary-owner personal bundle:
  // a trash button on each person card and a danger button on the person page.
  assert.match(personal, /data-pl-del-person="/);
  assert.match(personal, /data-pl-action="delete-person"/);
  assert.match(personal, /ic\('trash'\)/);
  assert.match(personal, /حذف شخص/);
  // Explicit confirmation before anything is deleted, warning when entries exist.
  assert.match(personal, /title: 'حذف شخص'/);
  assert.match(personal, /ثبت فعالی برای این شخص ثبت نشده است/);
  assert.match(personal, /api\('\/api\/personal\/people\/' \+ encodeURIComponent\(personId\), \{ method: 'DELETE' \}\)/);
  // Server: soft delete, refused with PERSON_IN_USE while active entries remain.
  assert.match(worker, /PERSON_IN_USE/);
  assert.match(worker, /UPDATE personal_people SET deleted_at=\?, updated_at=\? WHERE id=\?/);
  assert.match(worker, /SELECT id FROM personal_entries WHERE person_id=\? AND deleted_at IS NULL LIMIT 1/);
  // Re-adding a soft-deleted name resurrects it instead of a UNIQUE crash.
  assert.match(worker, /deleted_at IS NOT NULL/);
  // Still behind requirePrimaryOwnerAdmin at the top of handlePersonalApi.
  assert.match(worker, /async function handlePersonalApi\(request, env, url, user\) \{\s*requirePrimaryOwnerAdmin\(user, env\);/);
});
