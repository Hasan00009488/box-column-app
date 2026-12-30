import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanPersonName,
  normalizePersonName,
  entryBalanceDelta,
  formatFirstPersonStatus,
  computeLedgerSummary,
  computePersonalReport,
  escapeCsvCell,
  currentOpenCycle,
  settlementWarning
} from '../src/personal-ledger.js';

test('normalizePersonName: collapses spaces and unifies Arabic ي/ك with Persian ی/ک', () => {
  assert.equal(normalizePersonName('  علي   كريمي  '), normalizePersonName('علی کریمی'));
  assert.equal(cleanPersonName('  علي   كريمي  '), 'علی کریمی');
  assert.equal(normalizePersonName('حسین‌رضا'), normalizePersonName('حسین رضا'));
});

test('entryBalanceDelta & first-person status strings cover all 4 kinds and full settlement', () => {
  assert.equal(entryBalanceDelta('receivable', 10_000_000), 10_000_000n);
  assert.equal(entryBalanceDelta('received', 4_000_000), -4_000_000n);
  assert.equal(entryBalanceDelta('debt', 5_000_000), -5_000_000n);
  assert.equal(entryBalanceDelta('paid', 2_000_000), 2_000_000n);

  assert.equal(formatFirstPersonStatus('سعید', 6_000_000), '۶٬۰۰۰٬۰۰۰ تومان از سعید طلب دارم');
  assert.equal(formatFirstPersonStatus('رضا', -3_000_000), '۳٬۰۰۰٬۰۰۰ تومان به رضا بدهکارم');
  assert.equal(formatFirstPersonStatus('مهدی', 0), 'حسابم با مهدی تسویه است');
});

test('computeLedgerSummary: running balance, totals, overdue-first sorting & soft-deleted exclusion', () => {
  const people = [
    { id: 'p1', name: 'علی', normalized_name: 'علی' },
    { id: 'p2', name: 'رضا', normalized_name: 'رضا' },
    { id: 'p3', name: 'مهدی', normalized_name: 'مهدی' }
  ];
  const entries = [
    // علی: +10M receivable (no due), -4M received -> +6M receivable
    { id: 'e1', person_id: 'p1', kind: 'receivable', amount: 10_000_000, entry_date: '1405-09-01', created_at: 1 },
    { id: 'e2', person_id: 'p1', kind: 'received', amount: 4_000_000, entry_date: '1405-09-05', created_at: 2 },
    // رضا: -5M debt with overdue due_date 1405-09-10 -> -5M debt (OVERDUE!)
    { id: 'e3', person_id: 'p2', kind: 'debt', amount: 5_000_000, entry_date: '1405-09-02', due_date: '1405-09-10', created_at: 3 },
    // مهدی: +2M receivable, -2M received -> 0 settled
    { id: 'e4', person_id: 'p3', kind: 'receivable', amount: 2_000_000, entry_date: '1405-09-01', created_at: 4 },
    { id: 'e5', person_id: 'p3', kind: 'received', amount: 2_000_000, entry_date: '1405-09-03', created_at: 5 },
    // Soft-deleted entry must be ignored
    { id: 'e6', person_id: 'p1', kind: 'receivable', amount: 99_000_000, entry_date: '1405-09-04', created_at: 6, deleted_at: 100 }
  ];

  const sum = computeLedgerSummary(people, entries, '1405-10-09');
  assert.equal(sum.totals.total_receivables, 6_000_000);
  assert.equal(sum.totals.total_debts, 5_000_000);
  assert.equal(sum.totals.net_balance, 1_000_000);
  assert.equal(sum.totals.overdue_count, 1);
  // Overdue person (رضا) must sort first, then open (علی), then settled (مهدی)
  assert.deepEqual(sum.people.map((p) => p.id), ['p2', 'p1', 'p3']);
  assert.equal(sum.people[0].is_overdue, true);
  assert.equal(sum.people[1].balance, 6_000_000);
  assert.equal(sum.people[2].direction, 'settled');
});

test('computePersonalReport & escapeCsvCell formula-injection guard', () => {
  const people = [{ id: 'p1', name: 'علی', normalized_name: 'علی' }];
  const entries = [
    { id: 'e1', person_id: 'p1', kind: 'received', amount: 3_000_000, entry_date: '1405-09-15', created_at: 1 },
    { id: 'e2', person_id: 'p1', kind: 'paid', amount: 1_000_000, entry_date: '1405-09-20', created_at: 2 },
    { id: 'e3', person_id: 'p1', kind: 'received', amount: 9_000_000, entry_date: '1405-08-01', created_at: 3 }
  ];
  const rep = computePersonalReport(people, entries, { fromDate: '1405-09-01', toDate: '1405-09-30', todayJalali: '1405-10-09' });
  assert.equal(rep.period.received, 3_000_000);
  assert.equal(rep.period.paid, 1_000_000);
  assert.equal(rep.period.net_cashflow, 2_000_000);
  assert.equal(rep.period.entry_count, 2);

  // Formula-injection defense
  assert.equal(escapeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('-2+3'), "'-2+3");
  assert.equal(escapeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');
});

test('stale due dates: only the current open cycle counts (since balance last hit zero or flipped sign)', () => {
  const people = [{ id: 'p1', name: 'علی', normalized_name: 'علی' }];
  // Cycle 1: receivable with old due 1405-01-10, fully settled -> balance 0
  // Cycle 2: new receivable due 1405-11-20 -> only the new due counts
  const settled = [
    { id: 'a', person_id: 'p1', kind: 'receivable', amount: 5_000_000, entry_date: '1405-01-01', due_date: '1405-01-10', created_at: 1 },
    { id: 'b', person_id: 'p1', kind: 'received', amount: 5_000_000, entry_date: '1405-02-01', created_at: 2 },
    { id: 'c', person_id: 'p1', kind: 'receivable', amount: 3_000_000, entry_date: '1405-10-01', due_date: '1405-11-20', created_at: 3 }
  ];
  let sum = computeLedgerSummary(people, settled, '1405-10-09');
  assert.equal(sum.people[0].next_due_date, '1405-11-20');
  assert.equal(sum.people[0].is_overdue, false);

  // Sign flip without zero: receivable 5M due old, then debt 8M due new -> balance -3M, old receivable due ignored
  const flip = [
    { id: 'a', person_id: 'p1', kind: 'receivable', amount: 5_000_000, entry_date: '1405-01-01', due_date: '1405-01-10', created_at: 1 },
    { id: 'b', person_id: 'p1', kind: 'debt', amount: 8_000_000, entry_date: '1405-03-01', due_date: '1405-12-01', created_at: 2 }
  ];
  sum = computeLedgerSummary(people, flip, '1405-10-09');
  assert.equal(sum.people[0].balance, -3_000_000);
  assert.equal(sum.people[0].next_due_date, '1405-12-01');

  // Same cycle partial payment keeps the original due date
  const partial = [
    { id: 'a', person_id: 'p1', kind: 'receivable', amount: 5_000_000, entry_date: '1405-01-01', due_date: '1405-01-10', created_at: 1 },
    { id: 'b', person_id: 'p1', kind: 'received', amount: 2_000_000, entry_date: '1405-02-01', created_at: 2 }
  ];
  sum = computeLedgerSummary(people, partial, '1405-10-09');
  assert.equal(sum.people[0].next_due_date, '1405-01-10');
  assert.equal(sum.people[0].is_overdue, true);
  assert.equal(currentOpenCycle(partial).length, 2);
});

test('settlementWarning flags over-settlement and opposite-direction receipts/payments', () => {
  assert.equal(settlementWarning('received', 1_000, 5_000, 'علی'), null);
  assert.equal(settlementWarning('received', 5_000, 5_000, 'علی'), null);
  assert.match(settlementWarning('received', 6_000, 5_000, 'علی'), /بیشتر است/);
  assert.match(settlementWarning('received', 1_000, 0, 'علی'), /طلبی ندارید/);
  assert.equal(settlementWarning('paid', 1_000, -5_000, 'علی'), null);
  assert.match(settlementWarning('paid', 6_000, -5_000, 'علی'), /بیشتر است/);
  assert.match(settlementWarning('paid', 1_000, 2_000, 'علی'), /بدهی ندارید/);
  assert.equal(settlementWarning('receivable', 1_000, 0, 'علی'), null);
});
