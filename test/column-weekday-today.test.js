import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const stylesCss = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const ownerJs = fs.readFileSync(new URL('../public/__personal/owner-redesign.js', import.meta.url), 'utf8');

function extract(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.notEqual(s, -1, 'missing ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.notEqual(e, -1, 'missing ' + endMarker);
  return src.slice(s, e);
}

const sampleCols = [
  { id: 1, code: 'C-FRI', status: 'assembled', project_id: 1, phase_id: 1, priority_id: 1, work_date: '1405-10-11', weight_grams: 1000, price_per_kg: 1850, amount: 1850000, photos: [] },
  { id: 2, code: 'C-SAT', status: 'delivered', project_id: 1, phase_id: 1, priority_id: 1, work_date: '1405-10-12', weight_grams: 2000, price_per_kg: 1850, amount: 3700000, photos: [] },
  { id: 3, code: 'C-EMPTY', status: 'assembled', project_id: 1, phase_id: 1, priority_id: 1, work_date: '', weight_grams: 500, price_per_kg: 1850, amount: 925000, photos: [] },
];

function makeCtx() {
  const state = { pickerHtml: '', applied: [] };
  const ctx = {
    console,
    esc: (s) => String(s ?? ''),
    faNum: (v) => String(v),
    fmt: (n) => String(n),
    kg: (g) => String(g),
    todayJalali: () => '1405-10-11',
    thisMonth: () => '1405-10',
    openJpModal: (html) => { state.pickerHtml = html; },
    jpState: { view: 'days', viewY: 1405, viewM: 10, selectedDate: '1405-10-11', selectedYM: '1405-10', mode: 'date', clearable: true },
    STATUS: { assembled: 'در حال مونتاژ', delivered: 'تحویل شده', approved: 'تأیید شرکت' },
    S: { columns: sampleCols },
    filteredColumns: () => sampleCols,
    sums: (a) => ({ count: a.length, grams: 3500, amount: 6475000 }),
    renderStatusStackBar: () => '',
    activeColumnFilterCount: () => 0,
    emptyState: () => 'EMPTY',
    canEdit: () => true,
    isAdmin: () => true,
    statusBadge: (s) => String(s),
    pendingBadge: () => '',
    projectName: () => 'پروژه نمونه',
    phaseName: () => 'فاز نمونه',
    priorityName: () => 'اولویت نمونه',
    svgIcon: () => '',
    colCheckHtml: () => '',
    ownerColShapeTile: () => '',
    isPrimaryMe: () => false,
    colRenderLimit: 60,
    colSelectMode: false,
    colSelected: new Set(),
    window: { matchMedia: () => ({ matches: false }) },
  };
  const faDigitsLine = appJs.split('\n').find((l) => l.startsWith('const faDigits='));
  assert.ok(faDigitsLine, 'faDigits line exists');
  const calBlock = extract(appJs, 'const JALALI_MONTHS=', 'function parseJalaliYM');
  const dateBlock = extract(appJs, 'const faDate=', '\nfunction faDateTime');
  const listBlock = extract(appJs, 'function renderColumnsList()', '\nif(window.matchMedia)');
  const pickerBlock = extract(appJs, 'function renderJalaliPicker(){', '\nwindow.openJalaliPicker');
  const script = faDigitsLine + '\n' + calBlock + '\n' + dateBlock + '\n' + listBlock + '\n' + pickerBlock
    + '\nthis.jalaliWeekdayName = jalaliWeekdayName; this.renderColumnsList = renderColumnsList; this.renderJalaliPicker = renderJalaliPicker; this.dateWithWeekdayHtml = dateWithWeekdayHtml;';
  vm.runInNewContext(script, ctx);
  return { ctx, state };
}

test('jalaliWeekdayName maps known dates (Fri/Sat/Sun/Thu) and is empty for invalid dates', () => {
  const { ctx } = makeCtx();
  // Known anchors: 1405-10-11 = 2027-01-01 (Friday), 1405-10-12 = Saturday.
  assert.equal(ctx.jalaliWeekdayName('1405-10-11'), 'جمعه');
  assert.equal(ctx.jalaliWeekdayName('1405-10-12'), 'شنبه');
  assert.equal(ctx.jalaliWeekdayName('1405-09-01'), 'یکشنبه');
  assert.equal(ctx.jalaliWeekdayName('1405-10-10'), 'پنجشنبه');
  assert.equal(ctx.jalaliWeekdayName('1405-01-01'), 'شنبه');
  assert.equal(ctx.jalaliWeekdayName('۱۴۰۵/۱۰/۱۱'), 'جمعه', 'Persian digits and slashes parse too');
  assert.equal(ctx.jalaliWeekdayName(''), '');
  assert.equal(ctx.jalaliWeekdayName(null), '');
  assert.equal(ctx.jalaliWeekdayName('1405-13-01'), '');
  assert.equal(ctx.jalaliWeekdayName('1405-12-30'), '', '1405 is not a leap year');
  assert.equal(ctx.jalaliWeekdayName('not-a-date'), '');
});

test('columns list shows weekday next to the date on desktop and on mobile card (head + meta)', () => {
  const { ctx } = makeCtx();
  const desktop = ctx.renderColumnsList();
  assert.match(desktop, /col-date-wd">جمعه</, 'desktop row shows Friday next to its date');
  assert.match(desktop, /col-date-wd">شنبه</, 'desktop row shows Saturday next to its date');
  assert.ok(desktop.includes('1405-10-11'), 'desktop row keeps the Jalali date itself');
  assert.equal((desktop.match(/col-date-wd/g) || []).length, 2, 'empty work_date renders no weekday span');

  ctx.window = { matchMedia: () => ({ matches: true }) };
  const mobile = ctx.renderColumnsList();
  assert.match(mobile, /col-card-date/, 'mobile card head date present');
  assert.match(mobile, /تاریخ ثبت/, 'mobile meta date label present');
  assert.equal((mobile.match(/col-date-wd">جمعه/g) || []).length, 2, 'Friday appears in card head and in date meta');
  assert.equal((mobile.match(/col-date-wd">شنبه/g) || []).length, 2, 'Saturday appears in card head and in date meta');
});

test('dateWithWeekdayHtml keeps invalid/empty dates clean (no weekday, no placeholder text)', () => {
  const { ctx } = makeCtx();
  const fri = ctx.dateWithWeekdayHtml('1405-10-11');
  assert.match(fri, /جمعه/);
  assert.ok(fri.includes('1405-10-11'));
  assert.equal(ctx.dateWithWeekdayHtml(''), '');
  const bad = ctx.dateWithWeekdayHtml('1405-13-01');
  assert.doesNotMatch(bad, /شنبه|جمعه|undefined|null/, 'invalid date shows only the raw date html, no weekday');
});

test('picker days view: today is marked with tag, dot and aria-label, distinct even when selected', () => {
  const { ctx, state } = makeCtx();
  ctx.jpState = { view: 'days', viewY: 1405, viewM: 10, selectedDate: '1405-10-11', selectedYM: '1405-10', mode: 'date', clearable: true };
  ctx.renderJalaliPicker();
  const html = state.pickerHtml;
  assert.ok(html, 'picker rendered');
  assert.match(html, /class="jp-day[^"]*\btoday\b[^"]*\bselected\b/, 'today cell also carries selected when today is picked');
  assert.equal((html.match(/jp-today-tag">امروز/g) || []).length, 1, 'exactly one visible today tag in days view');
  assert.match(html, /jp-today-dot/, 'today dot present');
  assert.ok(html.includes('aria-label="11 دی 1405 — امروز (جمعه) — انتخاب‌شده"'), 'today aria-label names today and the weekday');
});

test('picker months view: current month carries today tag and aria-label, even when selected', () => {
  const { ctx, state } = makeCtx();
  ctx.jpState = { view: 'months', viewY: 1405, viewM: 10, selectedDate: '', selectedYM: '1405-10', mode: 'date', clearable: true };
  ctx.renderJalaliPicker();
  const html = state.pickerHtml;
  assert.ok(html.includes('aria-label="دی — امروز"'), 'current month aria-label names today');
  assert.ok(html.includes('class="selected today"'), 'today month also carries selected when picked');
  assert.ok(html.includes('>دی<span class="jp-today-tag">امروز</span>'), 'today+selected month shows the today tag');
  assert.equal((html.match(/jp-today-tag">امروز/g) || []).length, 1, 'exactly one visible today tag in months view');
});

test('picker pick/clear/today behavior is unchanged', () => {
  const applied = [];
  const ctx = {
    console,
    jpState: { viewY: 1405, viewM: 10, mode: 'date' },
    jpApplyValue: (v) => applied.push(v),
    todayJalali: () => '1405-10-11',
    thisMonth: () => '1405-10',
    window: {},
  };
  const faDigitsLine = appJs.split('\n').find((l) => l.startsWith('const faDigits='));
  const calBlock = extract(appJs, 'const JALALI_MONTHS=', 'function parseJalaliYM');
  const pickBlock = extract(appJs, 'window.jpPickDay=', '\nfunction datePickBtn');
  vm.runInNewContext(faDigitsLine + '\n' + calBlock + '\n' + pickBlock, ctx);
  ctx.window.jpPickDay(11);
  ctx.window.jpPickToday();
  ctx.jpState.mode = 'month';
  ctx.window.jpPickToday();
  ctx.window.jpClear();
  assert.deepEqual(applied, ['1405-10-11', '1405-10-11', '1405-10', ''], 'day/today/month-today/clear apply the same values as before');
});

test('today indicator CSS is strong and separate from selected, incl. owner bento override', () => {
  assert.match(stylesCss, /\.jp-day\.today\{[^}]*border:2\.5px solid/, 'today day has a thick border');
  assert.match(stylesCss, /\.jp-day\.today\.selected\{/, 'today+selected day has its own rule');
  assert.match(stylesCss, /\.jp-months button\.today\{[^}]*border:2\.5px solid/, 'today month has a thick border');
  assert.match(stylesCss, /\.jp-months button\.today\.selected\{/, 'today+selected month has its own rule');
  assert.match(stylesCss, /\.jp-today-tag\{/, 'visible today tag style exists');
  assert.match(stylesCss, /\.jp-today-dot/, 'today dot style exists');
  assert.match(stylesCss, /\[data-owner-layout="bento"\][^{]*\.jp-day\.today\.selected\{/, 'bento today+selected stays distinct');
  assert.match(stylesCss, /\[data-owner-layout="bento"\][^{]*\.jp-months button\.today\{/, 'bento today month is gold and visible');
});

test('owner theme card weekday comes through the bridge helper, with no copied weekday calc', () => {
  assert.match(appJs, /jalaliWeekdayName: jalaliWeekdayName/, 'bridge exposes the weekday helper to the owner theme');
  assert.match(ownerJs, /b\.jalaliWeekdayName \? b\.jalaliWeekdayName\(c\.work_date\)/, 'owner card reads weekday via bridge');
  assert.match(ownerJs, /or-col-date/, 'owner card date slot unchanged');
  assert.ok(ownerJs.includes('colDateTxt'), 'owner card renders the combined weekday+date text');
  assert.doesNotMatch(ownerJs, /JALALI_WEEKDAYS_FULL/, 'owner theme does not copy the weekday calculation');
});
