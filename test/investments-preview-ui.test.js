import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import worker from '../src/worker.generated.js';
import { createMemoryDb } from './memory-d1.mjs';

test('investments preview UI: strict preview-only isolation, CSP hygiene, no localStorage, no infinite animations', async () => {
  const js = await readFile('public/__preview/investments.js', 'utf8');
  const css = await readFile('public/__preview/investments.css', 'utf8');
  const stableHtml = await readFile('public/index.html', 'utf8');
  const stableApp = await readFile('public/app.js', 'utf8');
  const stableCss = await readFile('public/styles.css', 'utf8');
  const workerSrc = await readFile('src/worker.generated.js', 'utf8');

  assert.match(workerSrc, /(?:var|const) PREVIEW_VERSION = "82-preview\.1";/);
  assert.ok(workerSrc.includes('/__preview/investments.css?v='));
  assert.ok(workerSrc.includes('/__preview/investments.js?v='));

  assert.ok(!stableHtml.includes('investments.js') && !stableHtml.includes('investments.css'));
  assert.ok(stableApp.includes('/api/investments') && stableApp.includes('isAdminSession()'));
  assert.ok(stableCss.includes('.inv-asset-card') && stableCss.includes('.inv-shell') && stableHtml.includes('data-ui="v82"'));

  assert.doesNotMatch(js, /\son(?:click|change|input|submit|keydown|keyup|focus|blur|load|error)\s*=/i);
  assert.doesNotMatch(js, /<script\b/i);
  assert.doesNotMatch(js, /localStorage|boxOfflineState/);

  assert.doesNotMatch(css, /\binfinite\b/i);
  assert.doesNotMatch(css, /backdrop-filter/i);
  assert.ok(css.includes('@media print'));
  assert.ok(css.includes('prefers-reduced-motion'));
  assert.ok(js.includes('BigInt('));
});

test('investments preview UI: BigInt live sale preview math matches backend invariants', async () => {
  const js = await readFile('public/__preview/investments.js', 'utf8');
  const docEl = { getAttribute: (k) => (k === 'data-channel' ? 'preview' : null) };
  const sandbox = {
    window: {},
    addEventListener: () => {},
    document: {
      documentElement: docEl,
      readyState: 'complete',
      addEventListener: () => {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      body: {}
    },
    location: { hash: '', pathname: '/', search: '' },
    history: { pushState: () => {}, replaceState: () => {} },
    requestAnimationFrame: () => {},
    BigInt, Number, Math, String, Array, Object, Date
  };
  sandbox.window = sandbox;
  vm.runInNewContext(js, sandbox);
  const { splitProportionalBigInt, computeSalePreview } = sandbox.__rasinInvestments;

  const shares3 = splitProportionalBigInt(10000000, [100000000, 100000000, 100000000]);
  assert.equal(shares3.reduce((a, b) => a + b, 0), 10000000);

  const prev = computeSalePreview(1250000000, 0, [650000000, 400000000, 0], 0);
  assert.equal(prev.net_profit, 200000000);
  assert.deepEqual([...prev.profit_shares], [123809524, 76190476, 0]);
  assert.deepEqual([...prev.settlements], [773809524, 476190476, 0]);

  const loss = computeSalePreview(4850000000, 50000000, [3500000000, 1500000000, 0], 0);
  assert.equal(loss.net_profit, -200000000);
  assert.equal(loss.profit_shares.reduce((a, b) => a + b, 0), -200000000);
  assert.equal(loss.profit_shares[2], 0);
});

test('investments preview UI: /__preview/investments.* returns 403 without admin preview session', async () => {
  const db = createMemoryDb();
  const env = {
    DB: db,
    ASSETS: { fetch: async (req) => new Response('ok:' + new URL(req.url).pathname, { status: 200 }) }
  };
  for (const p of ['/__preview/investments.js', '/__preview/investments.css']) {
    const res = await worker.fetch(new Request('https://example.test' + p), env);
    assert.equal(res.status, 403, p + ' must be 403 without preview cookie');
    assert.match(res.headers.get('cache-control') || '', /no-store/);
  }
});

test('investments redesign: floating entry and scoped navy-gold theme', async () => {
  const js = await readFile('public/__preview/investments.js', 'utf8');
  const css = await readFile('public/__preview/investments.css', 'utf8');
  assert.ok(js.includes("kept.className = 'inv-fab'"));
  assert.ok(js.includes('document.body.appendChild(kept)'));
  assert.ok(!js.includes('menu-card inv-home-card'));
  assert.ok(js.includes('inv-section-open'));
  assert.ok(js.includes('inv-summary-card'));
  assert.ok(js.includes('inv-partner-blocks'));
  assert.ok(css.includes('#14213d'));
  assert.ok(css.includes('#f7f4ec'));
  assert.ok(css.includes('#0e1424'));
  assert.ok(css.includes('#e2c27a'));
  assert.ok(css.includes('inv-section-open body #bottomNav'));
  assert.doesNotMatch(css, /fonts\.googleapis|cdn\./i);
});
