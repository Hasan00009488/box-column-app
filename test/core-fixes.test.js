import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const swJs = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const stylesCss = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const workerJs = fs.readFileSync(new URL('../src/worker.generated.js', import.meta.url), 'utf8');

function extractFunc(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.notEqual(s, -1, 'missing ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.notEqual(e, -1, 'missing ' + endMarker);
  return src.slice(s, e);
}

test('Package 1: login #authPassword has no minlength="10" lockout while setup keeps policy', () => {
  const line = appJs.split('\n').find(l => l.includes('id="authPassword"'));
  assert.ok(line, 'authPassword input must exist');
  assert.ok(!/minlength="10"\s+required/.test(line), 'login must not hardcode minlength="10" unconditionally');
  assert.match(line, /\$\{setup\?'minlength="10" ':''\}required/, 'minlength="10" must apply only when setup is true');
  // Worker login route must not invoke validatePassword
  const loginStart = workerJs.indexOf('if (url.pathname === "/api/auth/login"');
  const loginEnd = workerJs.indexOf('if (url.pathname === "/api/auth/login-pin"');
  assert.ok(loginStart > 0 && loginEnd > loginStart);
  const loginBlock = workerJs.slice(loginStart, loginEnd);
  assert.ok(!loginBlock.includes('validatePassword'), 'server /api/auth/login must not call validatePassword');
});

test('Package 2: num() accurately handles decimal commas, thousands separators, and Persian/Arabic digits', () => {
  const faDigitsLine = appJs.split('\n').find(l => l.startsWith('const faDigits='));
  const numBlock = extractFunc(appJs, 'function num(s){', '\nlet S=null');
  const ctx = {};
  vm.runInNewContext(faDigitsLine + '\n' + numBlock + '\nthis.num = num;', ctx);
  const { num } = ctx;

  // Decimal comma cases (the 10x weight bug)
  assert.equal(num('12,5'), 12.5);
  assert.equal(num('۱۲,۵'), 12.5);
  assert.equal(num('١٢,٥'), 12.5);
  assert.equal(num('12,25'), 12.25);
  assert.equal(num('0,5'), 0.5);
  assert.equal(num('0,125'), 0.125);
  assert.equal(num('1250,5'), 1250.5);
  assert.equal(num('3,1415'), 3.1415);
  assert.equal(num('\u2212۱۲,۵'), -12.5);

  // Arabic decimal & thousands separators
  assert.equal(num('۱۲٫۵'), 12.5);
  assert.equal(num('۱٬۲۵۰'), 1250);
  assert.equal(num('۱٬۲۵۰٬۰۰۰'), 1250000);
  assert.equal(num('۱٬۲۵۰٫۵'), 1250.5);

  // ASCII thousands separators
  assert.equal(num('1,250'), 1250);
  assert.equal(num('12,500'), 12500);
  assert.equal(num('1,250,000'), 1250000);
  assert.equal(num('1,250,000.5'), 1250000.5);
  assert.equal(num('1,250.5'), 1250.5);

  // Edge values
  assert.equal(num(''), 0);
  assert.equal(num(null), 0);
  assert.equal(num(12.5), 12.5);
  assert.equal(num(' 45.75 '), 45.75);
});

test('Package 3: archived project column edit, cancelled invoice print, payable balance, and P1 guards', () => {
  // Archived project support
  assert.match(appJs, /const findProject=id=>\(S\.projects\|\|\[\]\)\.find/);
  assert.match(appJs, /\(بایگانی‌شده\)/, 'archived project must be labeled in column edit dropdown');
  assert.match(appJs, /select name="project_id" id="colProject">\$\{options\(colProjects,pid\)\}/);
  assert.match(workerJs, /archivedProjects: await all\(env, "SELECT \* FROM projects WHERE archived<>0/);

  // Cancelled invoice snapshot + payable balance
  assert.match(workerJs, /SELECT ic\.\* FROM invoice_columns ic JOIN invoices i ON i\.id=ic\.invoice_id WHERE i\.deleted_at IS NULL/);
  const balBlock = extractFunc(appJs, 'function invoiceBalance(inv){', '\nfunction renderOfficialStatementHtml');
  const ctx = { S: { payments: [{ invoice_id: 'inv1', amount: 300000 }, { invoice_id: 'inv1', amount: 200000 }] } };
  vm.runInNewContext(balBlock + '\nthis.invoiceBalance = invoiceBalance;', ctx);
  const activeBal = ctx.invoiceBalance({ id: 'inv1', status: 'sent', total_amount: 1200000 });
  assert.equal(activeBal.paidTotal, 500000);
  assert.equal(activeBal.remain, 700000);
  assert.equal(activeBal.isCancelled, false);
  const cancelBal = ctx.invoiceBalance({ id: 'inv2', status: 'cancelled', total_amount: 1200000 });
  assert.equal(cancelBal.remain, 0);
  assert.equal(cancelBal.isCancelled, true);
  assert.match(appJs, /inv-cancelled-banner/, 'cancelled invoice print must render cancelled banner');

  // bootStorage does not delete localStorage if idbPut fails
  const bootBlock = extractFunc(appJs, 'async function bootStorage(){', '\nfunction writeKV');
  assert.match(bootBlock, /canRemoveLS=false/);
  assert.match(bootBlock, /if\(idbReady && canRemoveLS\)/);

  // syncQueue uses try/finally and retryFailedItem preserves item.key
  const syncBlock = extractFunc(appJs, 'async function syncQueue(){', '\nwindow.retryOfflineSync');
  assert.match(syncBlock, /try\{[\s\S]*\}finally\{\s*syncing=false;\s*\}/);
  const retryBlock = extractFunc(appJs, 'window.retryFailedItem=', '\nwindow.deleteFailedItem');
  assert.match(retryBlock, /key:item\.key\|\|crypto\.randomUUID\(\)/);

  // #columnForm submit button has type="submit" and bindForms ignores type="button"
  assert.match(appJs, /<button type="submit" class="primary">\$\{edit\?'ذخیره ویرایش':'ثبت ستون'\}<\/button>/);
  assert.match(appJs, /button\[type="submit"\],button\.primary:not\(\[type="button"\]\),button:not\(\[type="button"\]\)/);

  // Print CSS dark-mode muted contrast
  assert.match(stylesCss, /@media print\{[\s\S]*?\.muted[^{]*\{color:#333!important\}/);
});

test('Package 4: SW preserves CSP/security headers, avoids caching backups/events, TTL & logout cleanup, photoQueue warning', async () => {
  // Execute plainHtml directly in VM
  const plainBlock = extractFunc(swJs, 'const PRESERVED_SECURITY_HEADERS', '\nasync function cachedShell');
  const ctx = { Headers, Response };
  vm.runInNewContext(plainBlock + '\nthis.plainHtml = plainHtml;', ctx);
  const srcRes = new Response('<html>ok</html>', {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline';",
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'permissions-policy': 'camera=(self)',
      'vary': 'Cookie'
    }
  });
  const outRes = await ctx.plainHtml(srcRes);
  assert.equal(outRes.status, 200);
  assert.equal(outRes.headers.get('content-security-policy'), "default-src 'self'; style-src 'self' 'unsafe-inline';");
  assert.equal(outRes.headers.get('x-frame-options'), 'DENY');
  assert.equal(outRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(outRes.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(outRes.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  assert.equal(outRes.headers.get('permissions-policy'), 'camera=(self)');
  assert.equal(outRes.headers.get('vary'), 'Cookie');

  // SW never caches /api/backups or /api/events and handles CLEAR_USER_CACHES
  assert.match(swJs, /url\.pathname\.startsWith\('\/api\/backups'\)/);
  assert.match(swJs, /url\.pathname\.startsWith\('\/api\/events'\)/);
  assert.match(swJs, /CLEAR_USER_CACHES/);
  assert.match(swJs, /if \(await cachedShellIsPreview\(\)\)/, 'preview mode must keep stable offline shell fallback intact');

  // Client strips backups/events before offline cache, enforces TTL, clears SW on logout, warns photoQueue
  const sanBlock = extractFunc(appJs, 'function sanitizeStateForOffline(d){', '\nfunction cacheState');
  const sCtx = {};
  vm.runInNewContext(sanBlock + '\nthis.sanitizeStateForOffline = sanitizeStateForOffline;', sCtx);
  const cleaned = sCtx.sanitizeStateForOffline({ me: { email: 'a@b.c' }, backups: [{ id: 1 }], events: [{ id: 2 }], activeSessions: { u1: 1 }, columns: [{ id: 'c1' }] });
  assert.equal(cleaned.backups.length, 0);
  assert.equal(cleaned.events.length, 0);
  assert.equal(cleaned.activeSessions, undefined);
  assert.equal(cleaned.columns.length, 1);

  assert.match(appJs, /OFFLINE_CACHE_TTL_MS=48\*60\*60\*1000/);
  assert.match(appJs, /notifySwClearUserCaches\(\)/);
  assert.match(appJs, /const photoN=myPhotoQueue\(\)\.length/);
  assert.match(appJs, /const photos=myPhotoQueue\(\)/);
});
