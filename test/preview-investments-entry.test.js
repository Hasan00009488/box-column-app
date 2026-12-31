import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import worker from '../src/worker.generated.js';
import { createMemoryDb } from './memory-d1.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const ORIGIN = 'https://boxcolumnapp.dpdns.org';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

function chromePath() {
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    try { requireFs(p); return p; } catch {}
  }
  return null;
}
function requireFs(p) { return require('node:fs').accessSync(p); }
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.next = 1;
    this.pending = new Map();
    this.buf = Buffer.alloc(0);
    this.socket.on('data', (chunk) => this.onData(chunk));
  }
  onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (this.buf.length >= 2) {
      const b1 = this.buf[1];
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (this.buf.length < off + len) return;
      const payload = this.buf.subarray(off, off + len);
      this.buf = this.buf.subarray(off + len);
      const msg = JSON.parse(payload.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    }
  }
  sendFrame(text) {
    const payload = Buffer.from(text);
    const mask = randomBytes(4);
    let header;
    if (payload.length < 126) header = Buffer.from([0x81, 0x80 | payload.length]);
    else if (payload.length < 65536) { header = Buffer.alloc(4); header[0] = 0x81; header[1] = 0x80 | 126; header.writeUInt16BE(payload.length, 2); }
    else { header = Buffer.alloc(10); header[0] = 0x81; header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
    const masked = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
    this.socket.write(Buffer.concat([header, mask, masked]));
  }
  call(method, params = {}, sessionId) {
    const id = this.next++;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    this.sendFrame(JSON.stringify(msg));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

async function connectCdp(wsUrl) {
  const u = new URL(wsUrl);
  const socket = net.connect(Number(u.port), u.hostname);
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
  const key = randomBytes(16).toString('base64');
  socket.write('GET ' + u.pathname + ' HTTP/1.1\r\nHost: ' + u.host + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
  await new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx < 0) return;
      socket.off('data', onData);
      const head = buf.subarray(0, idx).toString();
      if (!head.includes('101')) reject(new Error('websocket handshake failed'));
      else { socket.unshift(buf.subarray(idx + 4)); resolve(); }
    };
    socket.on('data', onData);
    socket.once('error', reject);
  });
  return new Cdp(socket);
}

async function startServer() {
  const db = createMemoryDb();
  for (const name of (await fs.readdir(path.join(ROOT, 'migrations'))).filter((n) => n.endsWith('.sql')).sort()) {
    db.exec(await fs.readFile(path.join(ROOT, 'migrations', name), 'utf8'));
  }
  const env = {
    DB: db,
    ADMIN_EMAIL: 'hasan@rasin.test',
    ADMIN_NAME: 'حسن',
    ALLOW_DEV_AUTH: 'false',
    ASSETS: {
      fetch: async (req) => {
        const u = new URL(req.url);
        let rel = u.pathname === '/' ? '/index.html' : u.pathname;
        rel = decodeURIComponent(rel).replace(/^\/+/, '');
        try {
          const buf = await fs.readFile(path.join(PUBLIC, rel));
          return new Response(buf, { status: 200, headers: { 'content-type': MIME[path.extname(rel).toLowerCase()] || 'application/octet-stream' } });
        } catch {
          return new Response('Not found', { status: 404 });
        }
      }
    }
  };
  async function wCall(pathname, { method = 'GET', cookie = '', body } = {}) {
    const headers = { 'x-box-app': '1' };
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET' && method !== 'HEAD') { headers.origin = ORIGIN; headers['content-type'] = 'application/json'; }
    return worker.fetch(new Request(ORIGIN + pathname, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }), env);
  }
  const setupRes = await wCall('/api/auth/setup', { method: 'POST', body: { email: 'hasan@rasin.test', password: 'correct horse battery' } });
  assert.equal(setupRes.status, 200);
  const m0 = /__Host-box-session=([^;]+)/.exec(setupRes.headers.get('set-cookie') || '');
  const primaryCookie = '__Host-box-session=' + m0[1];
  assert.equal((await wCall('/api/action', { method: 'POST', cookie: primaryCookie, body: { type: 'user.create', payload: { email: 'admin2@rasin.test', display_name: 'مدیر دوم', role: 'admin', password: 'SecondAdminPassword123!' } } })).status, 200);
  await db.prepare('UPDATE users SET must_change_password=0 WHERE email=?').bind('admin2@rasin.test').run();
  const loginRes = await wCall('/api/auth/login', { method: 'POST', body: { email: 'admin2@rasin.test', password: 'SecondAdminPassword123!' } });
  assert.equal(loginRes.status, 200);
  const m = /__Host-box-session=([^;]+)/.exec(loginRes.headers.get('set-cookie') || '');
  const adminCookie = '__Host-box-session=' + m[1];
  assert.equal((await wCall('/api/preview-channel', { method: 'POST', cookie: adminCookie, body: { enabled: true } })).status, 200);

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bodyBuf = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (!v || k === 'host' || k === 'connection') continue;
      if (k === 'cookie') headers.set('cookie', String(v).replace(/box-test-session=/g, '__Host-box-session='));
      else if (k === 'origin') headers.set('origin', ORIGIN);
      else if (k === 'referer') headers.set('referer', ORIGIN + '/');
      else headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    }
    const wRes = await worker.fetch(new Request(ORIGIN + req.url, { method: req.method, headers, body: (req.method === 'GET' || req.method === 'HEAD') ? undefined : bodyBuf }), env);
    const out = {};
    wRes.headers.forEach((val, key) => {
      if (key.toLowerCase() === 'set-cookie') out['set-cookie'] = val.replace(/__Host-box-session=/g, 'box-test-session=').replace(/;\s*Secure/gi, '');
      else if (key.toLowerCase() !== 'content-encoding' && key.toLowerCase() !== 'transfer-encoding') out[key] = val;
    });
    res.writeHead(wRes.status, out);
    res.end(Buffer.from(await wRes.arrayBuffer()));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: 'http://127.0.0.1:' + server.address().port, session: m[1] };
}

const OBSERVE = `
(() => {
  window.__entry = { removed: 0, inserted: 0, missingFrames: 0, homeFrames: 0, samples: [] };
  const note = (kind) => { window.__entry[kind]++; };
  const startObs = () => {
    new MutationObserver((records) => {
      for (const rec of records) {
        for (const n of rec.removedNodes) if (n.nodeType === 1 && (n.matches?.('[data-inv-entry="1"]') || n.querySelector?.('[data-inv-entry="1"]'))) note('removed');
        for (const n of rec.addedNodes) if (n.nodeType === 1 && (n.matches?.('[data-inv-entry="1"]') || n.querySelector?.('[data-inv-entry="1"]'))) note('inserted');
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObs); else startObs();
  const sample = () => {
    const grid = document.querySelector('#app .home-tools-grid');
    const entry = document.querySelector('[data-inv-entry="1"]');
    if (grid) {
      window.__entry.homeFrames++;
      if (!entry) window.__entry.missingFrames++;
    }
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
})();
`;

test('assets home entry stays stable across home re-renders', { timeout: 120000 }, async (t) => {
  const chrome = chromePath();
  if (!chrome) { t.skip('Chrome is not installed'); return; }
  const { server, base, session } = await startServer();
  const port = 9300 + Math.floor(Math.random() * 400);
  const userDir = await fs.mkdtemp('/tmp/rasin-entry-');
  const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port, '--user-data-dir=' + userDir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let chromeErr = '';
  proc.stderr.on('data', (d) => { chromeErr += d.toString(); });
  let cdp;
  try {
    let version;
    for (let i = 0; i < 80; i++) {
      try { version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); break; }
      catch { await new Promise((r) => setTimeout(r, 150)); }
    }
    assert.ok(version, 'chrome debugging endpoint: ' + chromeErr.slice(-800));
    cdp = await connectCdp(version.webSocketDebuggerUrl);
    const target = await cdp.call('Target.createTarget', { url: 'about:blank' });
    const attached = await cdp.call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
    const sid = attached.sessionId;
    const send = (method, params) => cdp.call(method, params, sid);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.setCookie', { name: 'box-test-session', value: session, url: base + '/' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVE });

    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
      return r.result.value;
    };
    const waitFor = async (expression, ms = 15000) => {
      const start = Date.now();
      while (Date.now() - start < ms) {
        if (await evaluate(expression)) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error('timeout ' + expression);
    };

    const cases = [
      ['mobile-light', 390, 844, 'light', true],
      ['mobile-dark', 390, 844, 'dark', true],
      ['desktop-light', 1280, 800, 'light', false],
      ['desktop-dark', 1280, 800, 'dark', false]
    ];
    const report = [];
    for (const [name, width, height, theme, mobile] of cases) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
      await send('Page.navigate', { url: base + '/' });
      await waitFor(`!!document.querySelector("[data-inv-entry='1']")`);
      await evaluate(`document.documentElement.setAttribute('data-theme', '${theme}')`);
      await new Promise((r) => setTimeout(r, 700));
      const idleMissing = await evaluate(`window.__entry.missingFrames`);

      await evaluate(`window.__entry.removed = 0; window.__entry.inserted = 0; window.__entry.missingFrames = 0; window.__entry.homeFrames = 0;`);
      for (let i = 0; i < 6; i++) {
        await evaluate(`window.load()`);
        await new Promise((r) => setTimeout(r, 250));
      }
      const rerender = await evaluate(`({ removed: window.__entry.removed, inserted: window.__entry.inserted, missingFrames: window.__entry.missingFrames, count: document.querySelectorAll("[data-inv-entry='1']").length })`);

      await evaluate(`document.querySelector("[data-inv-entry='1']").click()`);
      await waitFor(`!!document.querySelector(".inv-shell")`);
      await evaluate(`window.load()`);
      await new Promise((r) => setTimeout(r, 700));
      const afterOpenLoad = await evaluate(`({ inv: !!document.querySelector(".inv-shell"), home: !!document.querySelector(".home-tools-grid"), entry: document.querySelectorAll("[data-inv-entry='1']").length, hash: location.hash })`);

      await evaluate(`document.querySelector("#bottomNav button[data-nav-id='home']").click()`);
      await waitFor(`!!document.querySelector("#app .home-tools-grid")`);
      await new Promise((r) => setTimeout(r, 400));
      const back = await evaluate(`({ count: document.querySelectorAll("[data-inv-entry='1']").length, inv: !!document.querySelector(".inv-shell") })`);

      await evaluate(`document.querySelector("[data-inv-entry='1']").click()`);
      await waitFor(`!!document.querySelector(".inv-shell")`);
      const opened = await evaluate(`location.hash`);

      report.push({ name, idleMissing, rerender, afterOpenLoad, back, opened });
      assert.equal(rerender.count, 1, name + ' single entry after rerenders');
      assert.equal(rerender.missingFrames, 0, name + ' entry missing on a painted home frame: ' + JSON.stringify(rerender));
      assert.equal(afterOpenLoad.inv, true, name + ' background load keeps assets page ' + JSON.stringify(afterOpenLoad));
      assert.equal(back.count, 1, name + ' entry returns on home');
      assert.equal(opened, '#investments', name + ' entry opens assets');

      const inside = await evaluate(`({
        fab: document.querySelectorAll("[data-inv-entry='1']").length,
        section: document.documentElement.classList.contains('inv-section-open'),
        nav: getComputedStyle(document.querySelector('#bottomNav')).display
      })`);
      assert.equal(inside.fab, 0, name + ' floating entry hidden inside assets');
      assert.equal(inside.section, true, name + ' section theme applied');
      assert.equal(inside.nav, 'none', name + ' bottom nav hidden inside assets');

      await evaluate(`document.querySelector("[data-inv-action='exit-home']").click()`);
      await waitFor(`!!document.querySelector("#app .home-tools-grid")`);
      await new Promise((r) => setTimeout(r, 400));
      const cleaned = await evaluate(`({
        count: document.querySelectorAll("[data-inv-entry='1']").length,
        fab: !!document.querySelector("body > button.inv-fab[data-inv-entry='1']"),
        menu: !!document.querySelector("[data-inv-entry='1'].menu-card"),
        label: (document.querySelector("[data-inv-entry='1']") || {}).textContent || '',
        section: document.documentElement.classList.contains('inv-section-open') || document.body.classList.contains('inv-section-open'),
        nav: getComputedStyle(document.querySelector('#bottomNav')).display,
        bg: getComputedStyle(document.querySelector("[data-inv-entry='1']")).backgroundColor,
        h: document.querySelector("[data-inv-entry='1']").getBoundingClientRect().height
      })`);
      assert.equal(cleaned.count, 1, name + ' one floating entry after back button');
      assert.equal(cleaned.fab, true, name + ' entry mounted on body');
      assert.equal(cleaned.menu, false, name + ' entry is not a menu card');
      assert.equal(cleaned.label.trim(), 'سرمایه‌گذاری', name + ' entry label');
      assert.equal(cleaned.section, false, name + ' theme cleared after back');
      assert.notEqual(cleaned.nav, 'none', name + ' bottom nav restored after back');
      assert.ok(cleaned.h >= 44, name + ' touch target');
      assert.match(cleaned.bg, /rgb\(20, 33, 61\)/, name + ' navy button ' + cleaned.bg);
      report[report.length - 1].inside = inside;
      report[report.length - 1].cleaned = cleaned;
    }
    console.log(JSON.stringify(report));
  } finally {
    try { proc.kill('SIGKILL'); } catch {}
    server.close();
    await fs.rm(userDir, { recursive: true, force: true }).catch(() => {});
  }
});
