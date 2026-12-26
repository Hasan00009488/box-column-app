import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// میانگین روزانه: مبلغ به میلیون تومان و وزن به تن، جدا بر اساس روزهای
// کاری دارای ثبت و روزهای تقویمی، در صفحه‌ی اصلی و گزارش ماهانه.
test('daily average math: workdays vs calendar days, best day', async () => {
  execFileSync(process.execPath, ['scripts/unpack-live-snapshot.mjs'], { stdio: 'pipe' });
  const app = await readFile('public/app.js', 'utf8');

  const start = app.indexOf('function dailyAverageStats');
  const end = app.indexOf('function millionToman');
  assert.ok(start >= 0 && end > start, 'dailyAverageStats exists');
  const dailyAverageStats = new Function(app.slice(start, end) + '; return dailyAverageStats;')();

  const cols = [
    { work_date: '1405-09-01', amount: 10_000_000, weight_grams: 2_000_000 },
    { work_date: '1405-09-01', amount: 20_000_000, weight_grams: 3_000_000 },
    { work_date: '1405-09-03', amount: 30_000_000, weight_grams: 5_000_000 },
    { work_date: '', amount: 999, weight_grams: 999 },
  ];
  const st = dailyAverageStats(cols, 10);
  assert.equal(st.count, 3);
  assert.equal(st.amount, 60_000_000);
  assert.equal(st.grams, 10_000_000);
  assert.equal(st.workDays, 2);
  assert.equal(st.calendarDays, 10);
  assert.equal(st.avgWorkAmount, 30_000_000); // ۳۰ میلیون تومان / روز کاری
  assert.equal(st.avgWorkGrams, 5_000_000); // ۵ تن / روز کاری
  assert.equal(st.avgCalAmount, 6_000_000);
  assert.equal(st.avgCalGrams, 1_000_000);
  assert.equal(st.best.day, '1405-09-01'); // tie on amount, heavier day wins
  assert.equal(st.best.count, 2);

  const empty = dailyAverageStats([], 30);
  assert.equal(empty.workDays, 0);
  assert.equal(empty.avgWorkAmount, 0);
  assert.equal(empty.best, null);
});

test('daily average section is on home and monthly report, shell bumped', async () => {
  const app = await readFile('public/app.js', 'utf8');
  const sw = await readFile('public/sw.js', 'utf8');
  const index = await readFile('public/index.html', 'utf8');
  const worker = await readFile('src/worker.generated.js', 'utf8');

  assert.match(app, /میانگین روزانه/);
  assert.match(app, /dailyAverageHomeCard\(\)/);
  assert.match(app, /dailyAverageReportCard\(cols,reportMonth\)/);
  assert.match(app, /میلیون تومان/);
  assert.match(app, /بهترین روز/);
  assert.match(app, /میانگین تقویمی/);
  // No heavy chart library / infinite animation added for this section.
  assert.doesNotMatch(app, /daily-bars[^<]*animation/);

  const v = sw.match(/const VERSION = '(\d+)'/)[1];
  assert.ok(Number(v) >= 52, 'shell version at least 52');
  assert.match(app, new RegExp(`APP_SHELL_VERSION='${v}'`));
  assert.ok(index.includes(`app.js?v=${v}`));
  assert.match(worker, new RegExp(`version: "${v}"`));
});
