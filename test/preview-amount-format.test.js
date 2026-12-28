import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function loadFormatter() {
  const src = await readFile('public/__preview/preview.js', 'utf8');
  const start = src.indexOf('var PV_FA =');
  const end = src.indexOf('window.RasinAmountFormat');
  assert.ok(start > 0 && end > start, 'formatter block present');
  const block = src.slice(start, end) + '\nwindow.RasinAmountFormat = { digits: pvMoneyDigits, format: pvFormatMoney, millionHint: pvMillionHint, isMoneyInput: pvIsMoneyInput };';
  const windowObj = {};
  const ctx = { window: windowObj, document: { activeElement: null } };
  vm.createContext(ctx);
  vm.runInContext(block, ctx);
  assert.ok(windowObj.RasinAmountFormat, 'formatter exported');
  return windowObj.RasinAmountFormat;
}

function appNum() {
  const faDigits = s => String(s ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  return function num(s) {
    if (typeof s === 'number') return s;
    let t = faDigits(s).replace(/\u2212/g, '-').replace(/[\u00A0\u200C\u200F\u202A-\u202E\s]/g, '').replace(/\u066B/g, '.').replace(/\u066C/g, ',');
    if (!t) return 0;
    const commas = (t.match(/,/g) || []).length;
    if (commas > 1 || (commas === 1 && t.includes('.'))) t = t.replace(/,/g, '');
    else if (commas === 1) {
      if (/^[+-]?0,\d+$/.test(t)) t = t.replace(',', '.');
      else if (/^[+-]?\d{1,3},\d{3}$/.test(t)) t = t.replace(',', '');
      else t = t.replace(',', '.');
    }
    return Number(t);
  };
}

function invParse(raw) {
  const toEn = s => String(s == null ? '' : s)
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const norm = toEn(String(raw == null ? '' : raw)).trim();
  if (!norm) return 0;
  const clean = norm.replace(/[\s,\u066C\u060C]/g, '');
  if (!/^\d+$/.test(clean)) return NaN;
  const n = Number(clean);
  return Number.isSafeInteger(n) ? n : NaN;
}

test('thousands formatting uses Persian digits and U+066C', async () => {
  const f = await loadFormatter();
  assert.equal(f.format('1234567'), '۱' + '\u066C' + '۲۳۴' + '\u066C' + '۵۶۷');
  assert.equal(f.format('۱۲۳۴۵۶۷'), '۱\u066C۲۳۴\u066C۵۶۷');
  assert.equal(f.format('١٢٣٤٥٦٧'), '۱\u066C۲۳۴\u066C۵۶۷');
  assert.equal(f.format('1,234,567'), '۱\u066C۲۳۴\u066C۵۶۷');
  assert.equal(f.format('۱٬۲۳۴٬۵۶۷'), '۱\u066C۲۳۴\u066C۵۶۷');
  assert.equal(f.format(''), '');
  assert.equal(f.format('0'), '۰');
  assert.equal(f.format('۰۰۰'), '۰');
  assert.equal(f.format('0001500'), '۱\u066C۵۰۰');
});

test('million-toman hint matches requested examples without float drift', async () => {
  const f = await loadFormatter();
  assert.equal(f.millionHint('1500000'), '۱.۵ میلیون تومان');
  assert.equal(f.millionHint('1000000'), '۱ میلیون تومان');
  assert.equal(f.millionHint('1250000'), '۱.۲۵ میلیون تومان');
  assert.equal(f.millionHint('500000'), '۰.۵ میلیون تومان');
  assert.equal(f.millionHint('50000'), '۰.۰۵ میلیون تومان');
  assert.equal(f.millionHint(''), '');
  assert.equal(f.millionHint('0'), '');
  const big = f.millionHint('1500000000');
  assert.equal(big, '۱\u066C۵۰۰ میلیون تومان (۱.۵ میلیارد تومان)');
  assert.ok(!/\d\.\d*0{4,}/.test(f.millionHint('1500001')));
  assert.equal(f.millionHint('1'), '۰.۰۰۰۰۰۱ میلیون تومان');
});

test('formatted values round-trip through app.js num() and investments parser', async () => {
  const f = await loadFormatter();
  const num = appNum();
  const samples = ['1234567', '1500000', '500000', '1500000000', '0', '42', '999', '1000'];
  for (const s of samples) {
    const shown = f.format(s);
    const expected = Number(s);
    assert.equal(num(shown), expected, 'num ' + s + ' -> ' + shown);
    assert.equal(invParse(shown), expected, 'inv ' + s + ' -> ' + shown);
  }
  const app = await readFile('public/app.js', 'utf8');
  assert.match(app, /function num\(s\)/);
  assert.match(app, /\\u066C/);
  const inv = await readFile('public/__preview/investments.js', 'utf8');
  assert.match(inv, /function parseAmountInput/);
  assert.match(inv, /\\u066C/);
});

test('money inputs are identified and non-money inputs are excluded', async () => {
  const f = await loadFormatter();
  function input(attrs, formAttrs) {
    const el = {
      tagName: 'INPUT',
      id: attrs.id || '',
      form: null,
      _attrs: { ...attrs },
      getAttribute(k) { return this._attrs[k] ?? null; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k); },
      closest() { return this.form; }
    };
    if (formAttrs) {
      el.form = {
        id: formAttrs.id || '',
        getAttribute(k) { return formAttrs[k] ?? null; }
      };
    }
    return el;
  }
  assert.equal(f.isMoneyInput(input({ name: 'amount', inputmode: 'numeric' }, { 'data-action': 'expense.create' })), true);
  assert.equal(f.isMoneyInput(input({ name: 'amount' }, { 'data-action': 'expense.update' })), true);
  assert.equal(f.isMoneyInput(input({ name: 'amount' }, { 'data-action': 'payment.create' })), true);
  assert.equal(f.isMoneyInput(input({ name: 'amount' }, { 'data-action': 'payout.create' })), true);
  assert.equal(f.isMoneyInput(input({ name: 'amount' }, { id: 'featureEditForm' })), true);
  assert.equal(f.isMoneyInput(input({ name: 'price' }, { 'data-action': 'project.create' })), true);
  assert.equal(f.isMoneyInput(input({ name: 'price' }, { 'data-action': 'project.update' })), true);
  assert.equal(f.isMoneyInput(input({ id: 'importNewProjPrice' })), true);
  for (const id of ['invTxnAmt', 'invExpAmt', 'invSalePrice', 'invSaleFees', 'invFormPrice']) {
    assert.equal(f.isMoneyInput(input({ id, type: 'text' })), true, id);
  }
  assert.equal(f.isMoneyInput(input({ id: 'invContrib1', 'data-inv-contrib': '1' })), true);

  assert.equal(f.isMoneyInput(input({ id: 'colWeight', name: 'weight_kg', inputmode: 'decimal' })), false);
  assert.equal(f.isMoneyInput(input({ name: 'expected_count', inputmode: 'numeric' }, { 'data-action': 'phase.create' })), false);
  assert.equal(f.isMoneyInput(input({ name: 'count' }, { 'data-action': 'priority.bulk' })), false);
  assert.equal(f.isMoneyInput(input({ id: 'invMetaYear', inputmode: 'numeric' })), false);
  assert.equal(f.isMoneyInput(input({ id: 'invMetaMileage', inputmode: 'numeric' })), false);
  assert.equal(f.isMoneyInput(input({ id: 'invMetaArea', inputmode: 'decimal' })), false);
  assert.equal(f.isMoneyInput(input({ id: 'authPin', type: 'password', inputmode: 'numeric' })), false);
  assert.equal(f.isMoneyInput(input({ type: 'search', id: 'invSearchInput' })), false);
  assert.equal(f.isMoneyInput(input({ name: 'work_date' })), false);
  assert.equal(f.isMoneyInput(input({ name: 'invoice_no' })), false);
});

test('preview-only isolation and CSP cleanliness', async () => {
  const previewJs = await readFile('public/__preview/preview.js', 'utf8');
  const previewCss = await readFile('public/__preview/preview.css', 'utf8');
  const app = await readFile('public/app.js', 'utf8');
  const html = await readFile('public/index.html', 'utf8');
  const css = await readFile('public/styles.css', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');
  assert.match(worker, /var PREVIEW_VERSION = "79-preview\.9";/);
  assert.match(app, /const APP_SHELL_VERSION='79'/);
  assert.ok(!app.includes('pv-money-hint'));
  assert.ok(!html.includes('pv-money-hint'));
  assert.ok(!css.includes('pv-money-hint'));
  assert.ok(previewJs.includes('pv-money-hint'));
  assert.ok(previewCss.includes('.pv-money-hint'));
  assert.ok(!/\son[a-z]+\s*=/.test(previewJs.slice(previewJs.indexOf('Live money input'))));
  assert.ok(!/\.pv-money-hint[\s\S]{0,400}infinite/.test(previewCss));
  const hintBlock = previewCss.slice(previewCss.indexOf('.pv-money-hint'));
  assert.ok(!/animation\s*:[^;]*infinite/.test(hintBlock));
  assert.match(previewCss, /\.pv-money-hint\{[\s\S]*?font-size:12\.5px/);
});
