import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function loadPreviewApi() {
  const js = await readFile('public/__preview/preview.js', 'utf8');
  const elements = new Map();
  function makeEl(tag, id = '') {
    const classes = new Set();
    const attrs = new Map();
    const children = [];
    const evMap = {};
    const el = {
      tagName: tag.toUpperCase(),
      id,
      disabled: false,
      textContent: '',
      _innerHTML: '',
      style: {},
      children,
      isConnected: true,
      parentNode: null,
      classList: {
        add: (...c) => c.forEach(x => classes.add(x)),
        remove: (...c) => c.forEach(x => classes.delete(x)),
        contains: c => classes.has(c)
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: k => attrs.has(k) ? attrs.get(k) : null,
      removeAttribute: k => attrs.delete(k),
      appendChild: c => { c.parentNode = el; children.push(c); if (c.id) elements.set(c.id, c); return c; },
      insertBefore: c => { c.parentNode = el; children.unshift(c); if (c.id) elements.set(c.id, c); return c; },
      removeChild: c => { const i = children.indexOf(c); if (i >= 0) children.splice(i, 1); if (c.id) elements.delete(c.id); },
      addEventListener: (ev, fn) => { evMap[ev] = evMap[ev] || []; evMap[ev].push(fn); },
      click: () => { (evMap.click || []).forEach(fn => fn({ target: el })); },
      querySelector: sel => {
        if (sel === '.pv-async-banner-msg') return el._msgSpan;
        if (sel === '[data-pv-retry]') return el._retryBtn;
        return null;
      },
      querySelectorAll: () => []
    };
    Object.defineProperty(el, 'firstChild', { get: () => children[0] || null });
    Object.defineProperty(el, 'innerHTML', {
      get: () => el._innerHTML,
      set: v => {
        el._innerHTML = String(v);
        if (el._innerHTML.includes('pv-async-banner-msg')) {
          el._msgSpan = makeEl('span');
          el._retryBtn = makeEl('button');
        }
      }
    });
    return el;
  }

  const body = makeEl('body');
  const appEl = makeEl('div', 'app');
  const mainEl = makeEl('main');
  appEl.appendChild(mainEl);
  body.appendChild(appEl);
  elements.set('app', appEl);

  const document = {
    readyState: 'complete',
    body,
    documentElement: { setAttribute: () => {}, getAttribute: () => 'preview' },
    createElement: tag => makeEl(tag),
    getElementById: id => elements.get(id) || null,
    querySelector: sel => {
      if (sel === '#app main') return mainEl;
      if (sel === 'meta[name="rasin-preview-version"]') return { content: '79-preview.4' };
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: () => {}
  };

  const windowObj = {
    document,
    location: { hash: '#home' },
    scrollY: 0,
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: fn => setTimeout(() => fn(performance.now()), 0),
    addEventListener: () => {},
    performance
  };
  windowObj.window = windowObj;

  const context = {
    window: windowObj,
    document,
    navigator: { userAgent: 'Mozilla/5.0', onLine: true },
    location: windowObj.location,
    performance,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: windowObj.requestAnimationFrame,
    Map,
    Promise,
    Date,
    Number,
    String,
    Math,
    Object,
    Array,
    Error,
    AbortController
  };
  vm.runInNewContext(js, context);
  return { api: windowObj.RASIN_PREVIEW_API, makeEl, document, elements };
}

test('Scenario 1: fetchWithRetry enforces AbortController timeout, retries transient 5xx/network errors, and recovers', async () => {
  const { api } = await loadPreviewApi();

  // Case A: First attempt hangs past timeout, second attempt succeeds
  let calls = 0;
  const res = await api.fetchWithRetry('/api/state', { method: 'GET' }, {
    timeoutMs: 35,
    retries: 2,
    baseDelayMs: 10,
    fetchImpl: (_url, opts) => {
      calls++;
      if (calls === 1) {
        return new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) });
    }
  });
  assert.equal(calls, 2);
  assert.equal(res.status, 200);

  // Case B: Persistent timeout rejects with clear Persian timeout error
  await assert.rejects(
    () => api.fetchWithRetry('/api/state', { method: 'GET' }, {
      timeoutMs: 20,
      retries: 1,
      baseDelayMs: 5,
      fetchImpl: (_url, opts) => new Promise((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
      })
    }),
    /زمان انتظار سرور تمام شد/
  );
});

test('Scenario 2: offline/error banner renders clear Persian message and working Retry button', async () => {
  const { api, elements } = await loadPreviewApi();
  let retried = 0;
  api.showAsyncBanner('اتصال اینترنت قطع است', 'offline', async () => { retried++; });

  const banner = elements.get('pvAsyncErrorBanner');
  assert.ok(banner, 'error banner must be mounted');
  assert.equal(banner.getAttribute('data-kind'), 'offline');
  assert.equal(banner.querySelector('.pv-async-banner-msg').textContent, 'اتصال اینترنت قطع است');

  const retryBtn = banner.querySelector('[data-pv-retry]');
  assert.ok(retryBtn, 'retry button must exist');
  retryBtn.click();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(retried, 1, 'clicking Retry must invoke retry callback');
  assert.equal(elements.get('pvAsyncErrorBanner'), undefined, 'successful retry clears error banner');
});

test('Scenario 3: double-submit lock blocks rapid duplicate POSTs and always unlocks in finally (success & error)', async () => {
  const { api, makeEl } = await loadPreviewApi();
  const btn = makeEl('button');
  let executions = 0;

  let release;
  const p1 = api.runWithSubmitLock('column.create', btn, () => new Promise(resolve => {
    executions++;
    release = () => resolve({ ok: true });
  }));

  // While p1 is in flight, button is locked and second call is blocked
  assert.equal(btn.disabled, true);
  assert.equal(btn.classList.contains('pv-submitting'), true);
  const p2 = await api.runWithSubmitLock('column.create', btn, () => { executions++; });
  assert.equal(p2.blocked, true);
  assert.equal(executions, 1);

  release();
  await p1;
  assert.equal(btn.disabled, false, 'button must unlock in finally after success');
  assert.equal(btn.classList.contains('pv-submitting'), false);

  // Also unlocks in finally after an error (zero infinite spinner!)
  await assert.rejects(
    () => api.runWithSubmitLock('column.create', btn, async () => { throw new Error('boom'); }),
    /boom/
  );
  assert.equal(btn.disabled, false, 'button must unlock in finally after error');
  assert.equal(btn.classList.contains('pv-submitting'), false);
});

test('Scenario 4: safeStorage falls back to in-memory store on QuotaExceededError / SecurityError without crashing', async () => {
  const { api } = await loadPreviewApi();
  const brokenStorage = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; },
    removeItem: () => { throw new Error('SecurityError'); }
  };
  const safe = api.createSafeStorage(brokenStorage);
  assert.equal(safe.setItem('rasinPreviewPalette', 'emerald'), false);
  assert.equal(safe.isFallback(), true);
  assert.equal(safe.getItem('rasinPreviewPalette'), 'emerald');
  safe.removeItem('rasinPreviewPalette');
  assert.equal(safe.getItem('rasinPreviewPalette'), null);
});

test('Scenario 5: Service Worker controllerchange reloads at most once and safeRegister times out cleanly if SW hangs', async () => {
  const { api } = await loadPreviewApi();
  let reloads = 0;
  const listeners = [];
  const fakeSw = {
    addEventListener: (ev, fn) => { if (ev === 'controllerchange') listeners.push(fn); },
    register: () => new Promise(() => {}) // hangs forever
  };
  const memStore = api.createSafeStorage(null);
  const guard = api.createSwConflictGuard(fakeSw, () => { reloads++; }, memStore);

  // Fire controllerchange 3 times -> reloads strictly once
  listeners.forEach(fn => fn());
  listeners.forEach(fn => fn());
  listeners.forEach(fn => fn());
  assert.equal(reloads, 1, 'controllerchange must reload at most once');

  // Even a new guard instance within 15s will NOT trigger a reload loop
  const guard2 = api.createSwConflictGuard(fakeSw, () => { reloads++; }, memStore);
  assert.equal(guard2.onControllerChange(), false);
  assert.equal(reloads, 1, 'anti-loop timestamp must prevent rapid repeat reloads');

  // Stalled SW registration resolves safely on timeout instead of hanging boot
  const regRes = await guard.safeRegister('/sw.js', 30);
  assert.equal(regRes.ok, false);
  assert.equal(regRes.reason, 'timeout');
});

test('Scenario 6: /api/app-version uses fetchTimeout in preview mode without altering stable mode', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.ok(app.includes("IS_PREVIEW_SHELL?await fetchTimeout('/api/app-version',{cache:'no-store',headers:{'x-box-app':'1'}},8000):await fetch('/api/app-version'"));
});
