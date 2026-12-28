import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

function createMiniDom({ reducedMotion = false, ua = 'Mozilla/5.0 (Linux; Android 14)' } = {}) {
  const listeners = new Map();
  const docListeners = new Map();
  const attrs = new Map();
  const hapticCalls = [];
  const vibrateCalls = [];

  function makeEl(tag, id = '') {
    const classes = new Set();
    const elAttrs = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      id,
      hidden: false,
      disabled: false,
      textContent: '',
      innerHTML: '',
      style: {},
      children,
      isConnected: true,
      parentNode: null,
      parentElement: null,
      classList: {
        add: (...c) => c.forEach(x => classes.add(x)),
        remove: (...c) => c.forEach(x => classes.delete(x)),
        toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (f ? classes.add(c) : classes.delete(c))),
        contains: c => classes.has(c)
      },
      setAttribute: (k, v) => elAttrs.set(k, String(v)),
      getAttribute: k => elAttrs.has(k) ? elAttrs.get(k) : null,
      removeAttribute: k => elAttrs.delete(k),
      appendChild: child => {
        child.parentNode = el;
        child.parentElement = el;
        children.push(child);
        return child;
      },
      insertBefore: (child, ref) => {
        child.parentNode = el;
        child.parentElement = el;
        const idx = ref ? children.indexOf(ref) : -1;
        if (idx >= 0) children.splice(idx, 0, child);
        else children.unshift(child);
        return child;
      },
      remove: () => {
        if (el.parentNode) {
          const i = el.parentNode.children.indexOf(el);
          if (i >= 0) el.parentNode.children.splice(i, 1);
        }
      },
      addEventListener: (ev, fn) => {
        el._ev = el._ev || {};
        el._ev[ev] = el._ev[ev] || [];
        el._ev[ev].push(fn);
      },
      click: () => {
        ((el._ev && el._ev.click) || []).forEach(fn => fn({ target: el }));
      },
      querySelector: sel => el.querySelectorAll(sel)[0] || null,
      querySelectorAll: sel => {
        if (sel.includes('.pv-item')) return children.filter(c => c.classList.contains('pv-item'));
        if (sel.includes('.pv-load-more-wrap')) return children.filter(c => c.classList.contains('pv-load-more-wrap'));
        return [];
      }
    };
    Object.defineProperty(el, 'className', {
      get: () => Array.from(classes).join(' '),
      set: v => { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach(x => classes.add(x)); }
    });
    Object.defineProperty(el, 'firstChild', { get: () => children[0] || null });
    Object.defineProperty(el, 'childElementCount', { get: () => children.length });
    return el;
  }

  const body = makeEl('body');
  const appEl = makeEl('div', 'app');
  body.appendChild(appEl);

  const document = {
    readyState: 'complete',
    body,
    documentElement: {
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: k => attrs.get(k) || null
    },
    createElement: tag => makeEl(tag),
    getElementById: id => id === 'app' ? appEl : null,
    querySelector: sel => sel === 'meta[name="rasin-preview-version"]' ? { content: '79-preview.7' } : null,
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    }
  };

  const windowObj = {
    document,
    location: { hash: '#expenses' },
    scrollY: 0,
    scrollTo: () => {},
    matchMedia: q => ({ matches: q.includes('prefers-reduced-motion') ? reducedMotion : false }),
    requestAnimationFrame: fn => setTimeout(() => fn(performance.now()), 0),
    RasinNative: { haptic: kind => hapticCalls.push(kind) },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    performance
  };
  windowObj.window = windowObj;

  const context = {
    window: windowObj,
    document,
    navigator: { userAgent: ua, onLine: true, vibrate: p => vibrateCalls.push(p) },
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

  return { context, windowObj, makeEl, hapticCalls, vibrateCalls };
}

test('preview CSS uses GPU-only motion, honors reduced-motion, and keeps zero infinite animations or blur', async () => {
  const css = await readFile('public/__preview/preview.css', 'utf8');
  assert.match(css, /@keyframes pvPageEnter\{/);
  assert.match(css, /@keyframes pvSheetIn\{/);
  assert.match(css, /@keyframes pvFabIn\{/);
  assert.match(css, /.modal-backdrop.pv-closing/);
  assert.match(css, /.pv-ptr-indicator/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\{/);
  assert.doesNotMatch(css, /animation:[^;]*infinite/);
  assert.doesNotMatch(css, /backdrop-filter:s*blur/);
  assert.doesNotMatch(css, /html[data-channel="preview"] body.rd/);
});

test('Android haptic bridge calls RasinNative safely and falls back cleanly without throwing', async () => {
  const js = await readFile('public/__preview/preview.js', 'utf8');
  const env = createMiniDom();
  vm.runInNewContext(js, env.context);
  const api = env.windowObj.RASIN_PREVIEW_API;
  assert.equal(api.previewHaptic('light'), 'RasinNative');
  assert.equal(api.previewHaptic('success'), 'RasinNative');
  assert.deepEqual(env.hapticCalls, ['light', 'success']);

  // Without native bridge on Android browser -> navigator.vibrate fallback
  delete env.windowObj.RasinNative;
  assert.equal(api.previewHaptic('medium'), 'vibrate');
  assert.equal(env.vibrateCalls.length, 1);

  // Reduced-motion detection
  const rmEnv = createMiniDom({ reducedMotion: true });
  vm.runInNewContext(js, rmEnv.context);
  assert.equal(rmEnv.windowObj.RASIN_PREVIEW_API.prefersReducedMotion(), true);
});

test('performance budget: progressive rendering bounds 500-row list and loads batches under 100ms', async () => {
  const js = await readFile('public/__preview/preview.js', 'utf8');
  const env = createMiniDom();
  vm.runInNewContext(js, env.context);
  const api = env.windowObj.RASIN_PREVIEW_API;

  const container = env.makeEl('div', 'bigList');
  for (let i = 0; i < 500; i++) {
    const item = env.makeEl('div');
    item.classList.add('pv-item');
    item.textContent = 'ردیف ' + i;
    container.appendChild(item);
  }

  const t0 = performance.now();
  api.applyProgressiveList(container, '.pv-item', 30);
  const initialMs = performance.now() - t0;

  const items = container.querySelectorAll('.pv-item');
  const visibleInitial = items.filter(x => !x.hidden).length;
  assert.equal(visibleInitial, 30, 'initial render must show only 30 of 500 rows');
  assert.ok(initialMs < 100, `progressive batching took ${initialMs.toFixed(2)}ms (budget < 100ms)`);

  // Clicking "نمایش بیشتر" reveals next 30 rows under 100ms
  const wrap = container.querySelector('.pv-load-more-wrap');
  assert.ok(wrap, 'load-more control must exist');
  const btn = wrap.children[0];
  const t1 = performance.now();
  btn.click();
  const clickMs = performance.now() - t1;
  const visibleAfter = items.filter(x => !x.hidden).length;
  assert.equal(visibleAfter, 60, 'clicking load-more reveals next 30 rows');
  assert.ok(clickMs < 100, `load-more interaction took ${clickMs.toFixed(2)}ms (budget < 100ms)`);
});

test('app.js preview-only hooks keep stable channel untouched while bounding preview expenses list', async () => {
  const app = await readFile('public/app.js', 'utf8');
  assert.ok(app.includes('IS_PREVIEW_SHELL?(window.__pvExpenseLimit||30):fullList.length'));
  assert.ok(app.includes('IS_PREVIEW_SHELL&&window.__pvHooks&&window.__pvHooks.tryPartialRender'));
  assert.ok(app.includes('data-pv-more="expenses"'));
});
