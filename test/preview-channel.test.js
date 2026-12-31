import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Admin preview channel: a server-side, session-scoped beta channel. Until the
// admin flips the switch in settings, everyone gets the stable shell; while it
// is on, only that admin session receives the preview HTML/files/version and
// every other request for the preview files is rejected by the Worker.
test('preview channel is server-gated, session-scoped and admin-only', async () => {
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const app = await readFile('public/app.js', 'utf8');
  const sw = await readFile('public/sw.js', 'utf8');
  const previewJs = await readFile('public/__preview/preview.js', 'utf8');
  const previewCss = await readFile('public/__preview/preview.css', 'utf8');

  // Server-side state: one row per preview session, only valid for an active admin session.
  assert.match(worker, /(?:var|const) PREVIEW_VERSION = "82-preview\.\d+";/);
  assert.match(worker, /(?:var|const) PREVIEW_ASSET_PREFIX = "\/__preview\/";/);
  assert.match(worker, /CREATE TABLE IF NOT EXISTS preview_sessions \(session_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, enabled_at INTEGER NOT NULL\)/);
  assert.match(worker, /async function previewContext\(request, env\)/);
  assert.ok(worker.includes('FROM preview_sessions p JOIN sessions s ON s.id=p.session_id JOIN users u ON u.id=s.user_id'));
  assert.ok(worker.includes('if (!row || !(Number(row.preview_enabled_at) > PREVIEW_V80_CUTOFF) || !row.is_active || row.role !== "admin" || row.must_change_password || row.expires_at <= t || (t - row.last_seen_at) > SESSION_IDLE_MS) return null;'));

  // Preview files under /__preview/ are refused (403) unless the request carries
  // the admin session that turned the preview channel on.
  assert.match(worker, /if \(url\.pathname\.startsWith\(PREVIEW_ASSET_PREFIX\)\) \{/);
  assert.ok(worker.includes('if (!pv) return json({ error: "فایل آزمایشی فقط برای نشست مدیر با کانال آزمایشی روشن در دسترس است" }, 403'));
  assert.ok(worker.includes('"cache-control": "private, no-store", "vary": "Cookie"'));
  assert.ok(worker.includes('const previewSession = wantsHtml ? await previewContext(request, env) : null;'));
  assert.ok(worker.includes('if (previewSession && res.status === 200 && request.method === "GET") {'));
  assert.ok(worker.includes('body = injectPreviewShell(html);'));
  assert.ok(worker.includes('h.set("vary", "Cookie");'));
  assert.ok(worker.includes('h.set("x-rasin-channel", "preview");'));

  // Toggle endpoint: admin account + its own session only.
  assert.ok(worker.includes('if (url.pathname === "/api/preview-channel" && request.method === "POST") {'));
  assert.ok(worker.includes('if (actor.role !== "admin") throw httpError("کانال نسخه آزمایشی فقط برای مدیر در دسترس است", 403, "ADMIN_ONLY");'));
  assert.ok(worker.includes('INSERT INTO preview_sessions(session_id,user_id,enabled_at) VALUES(?,?,?) ON CONFLICT(session_id)'));
  assert.match(worker, /DELETE FROM preview_sessions WHERE session_id=\?/);

  // Version endpoint: preview version ONLY for the preview admin session; the
  // stable version (and channel "stable") for everyone else, always.
  assert.ok(worker.includes('if (pv) return json({ version: PREVIEW_VERSION, channel: "preview", apkUrl: "/rasin-saze.apk", apkVersion: "3.4" });'));
  assert.ok(worker.includes('return json({ version: "87", apkUrl: "/rasin-saze.apk", apkVersion: "3.4", channel: "stable" });'));

  // State tells admins whether the channel is available/enabled; non-admins
  // only ever hear "stable" (no preview version leaks to them).
  assert.ok(worker.includes('if (!user || user.role !== "admin") return { available: false, enabled: false, channel: "stable" };'));
  assert.ok(worker.includes('const previewChannel = await previewStateFor(env, user, sessionId);'));
  assert.ok(worker.includes('if (url.pathname === "/api/state" && request.method === "GET") return json(await getState(env, user, sessionId));'));

  // Client: channel + version come from the Worker-injected meta tags only.
  assert.ok(app.includes(`meta[name="rasin-channel"]`));
  assert.ok(app.includes("const IS_PREVIEW_SHELL=PREVIEW_META.channel==='preview';"));
  assert.ok(app.includes('const SHELL_VERSION=IS_PREVIEW_SHELL&&PREVIEW_META.version?PREVIEW_META.version:APP_SHELL_VERSION;'));
  assert.ok(app.includes('String(d.version)!==SHELL_VERSION'));
  // Badge «نسخه آزمایشی» at the top of every page on the preview shell.
  assert.ok(app.includes('<span class="preview-channel-badge no-print" title="فقط برای مدیر — نسخه آزمایشی">نسخه آزمایشی</span>'));
  // Settings switch «نمایش نسخه آزمایشی» (admin settings only) + channel switch.
  assert.ok(app.includes('id="previewChannelCard"'));
  assert.ok(app.includes('<b>نمایش نسخه آزمایشی</b>'));
  assert.ok(app.includes("data-ui=\"click:togglePreviewChannel\""));
  assert.ok(app.includes("await authPost('/api/preview-channel',{enabled:next})"));
  assert.ok(app.includes("await switchShellChannel(next?'preview':'stable');"));
  assert.ok(app.includes('function dropShellCaches(){'));
  // Leaving the preview shell drops cached shells so the stable HTML is fetched at once.
  assert.ok(app.includes("if(IS_PREVIEW_SHELL){ S=null; try{delete document.documentElement.dataset.ownerLayout;}catch{} await dropShellCaches(); location.replace('/?t='+Date.now()); return; }"));

  // Service worker: forced reloads (?t=) prefer the network so the other
  // channel's cached HTML is never handed back.
  assert.ok(sw.includes("searchParams.has('t')"));
  assert.ok(sw.includes('isPreviewResponse'));
  assert.ok(sw.includes("url.pathname.startsWith('/__preview/')"));
  assert.ok(sw.includes('async function handleNavigation(request)'));

  // Overlay files exist and are inert until loaded by the Worker injection.
  assert.ok(previewJs.includes('RASIN_PREVIEW_CHANNEL'));
  assert.ok(previewCss.includes('Preview channel design system'));
});

test('stable shell version stays in sync and preview overlay uses its own version', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const sw = await readFile('public/sw.js', 'utf8');
  const index = await readFile('public/index.html', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  const v = sw.match(/const VERSION = '(\d+)'/)[1];
  assert.equal(v, '87');
  assert.match(app, new RegExp(`APP_SHELL_VERSION='${v}'`));
  assert.ok(index.includes(`app.js?v=${v}`));
  assert.ok(index.includes(`styles.css?v=${v}`));
  assert.match(worker, new RegExp(`version: "${v}"`));
  // The preview version is a separate version the stable shell never advertises.
  const pv = worker.match(/(?:var|const) PREVIEW_VERSION = "([^"]+)"/)[1];
  assert.notEqual(pv, v);
  assert.ok(index.includes(`app.js?v=${v}`) && !index.includes(pv), 'stable index.html never references the preview version');
});
