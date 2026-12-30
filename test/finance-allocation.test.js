import test from 'node:test';
import assert from 'node:assert/strict';
import {
  summarizePartnerCapital,
  allocateByCapital,
  calculateSettlement,
  computeFundCashBalance,
  buildPartnerCapitalHistory,
  buildFundTrendSeries
} from '../src/finance-allocation.js';

test('allocateByCapital: largest-remainder exact sum, unequal partners & deterministic tie-break', () => {
  // 100 / 3 equal partners -> [34, 33, 33] (lower partner_slot wins exact tie)
  const eq = allocateByCapital(100, [1000, 1000, 1000]);
  assert.deepEqual(eq.shares.map((s) => s.amount), [34, 33, 33]);
  assert.equal(eq.shares.reduce((s, x) => s + x.amount, 0), 100);

  // Unequal 650M vs 400M on 200M profit -> [123809524, 76190476, 0]
  const uneq = allocateByCapital(200_000_000, [650_000_000, 400_000_000, 0]);
  assert.deepEqual(uneq.shares.map((s) => s.amount), [123_809_524, 76_190_476, 0]);
  assert.equal(uneq.shares.reduce((s, x) => s + x.amount, 0), 200_000_000);
});

test('allocateByCapital: losses (negative totals) are sign-symmetric and sum exactly', () => {
  const pos = allocateByCapital(100, [1000, 1000, 1000]);
  const neg = allocateByCapital(-100, [1000, 1000, 1000]);
  assert.deepEqual(neg.shares.map((s) => s.amount), pos.shares.map((s) => -s.amount));
  assert.equal(neg.shares.reduce((s, x) => s + x.amount, 0), -100);

  const negUneq = allocateByCapital(-200_000_000, [650_000_000, 400_000_000, 0]);
  assert.deepEqual(negUneq.shares.map((s) => s.amount), [-123_809_524, -76_190_476, 0]);
  assert.equal(negUneq.shares.reduce((s, x) => s + x.amount, 0), -200_000_000);
});

test('allocateByCapital: single partner, zero-balance partners, all-zero balances, and huge multi-trillion amounts', () => {
  const single = allocateByCapital(77_777_777, [0, 500_000_000, 0]);
  assert.deepEqual(single.shares.map((s) => s.amount), [0, 77_777_777, 0]);

  const allZero = allocateByCapital(50_000_000, [0, 0, 0]);
  assert.deepEqual(allZero.shares.map((s) => s.amount), [0, 0, 0]);
  assert.equal(allZero.unallocated, 50_000_000);

  // Huge amounts (multi-trillion toman, safe BigInt arithmetic without float drift)
  const hugeTotal = 900_000_000_001; // 900 billion + 1
  const huge = allocateByCapital(hugeTotal, [300_000_000_000, 200_000_000_000, 100_000_000_000]);
  assert.equal(huge.shares.reduce((s, x) => s + x.amount, 0), hugeTotal);
  assert.deepEqual(huge.shares.map((s) => s.amount), [450_000_000_001, 300_000_000_000, 150_000_000_000]);
});

test('summarizePartnerCapital: keeps contributions, withdrawals, reimbursables & reversals strictly distinct', () => {
  const ledger = [
    { id: 'e1', partner_slot: 1, entry_type: 'contribution', amount: 500_000_000, effective_at: 100, effective_date: '1405-01-01' },
    { id: 'e2', partner_slot: 2, entry_type: 'contribution', amount: 300_000_000, effective_at: 100, effective_date: '1405-01-01' },
    // Reimbursable expense by partner 2 must NOT change net_contribution
    { id: 'e3', partner_slot: 2, entry_type: 'reimbursable_expense', amount: 25_000_000, effective_at: 150, effective_date: '1405-01-05' },
    // Withdrawal by partner 1 after deposit
    { id: 'e4', partner_slot: 1, entry_type: 'withdrawal', amount: 200_000_000, effective_at: 200, effective_date: '1405-01-10' },
    // Partial reimbursable repayment to partner 2
    { id: 'e5', partner_slot: 2, entry_type: 'reimbursable_repayment', amount: 10_000_000, effective_at: 250, effective_date: '1405-01-12' },
    // Accidental contribution by partner 3 then reversed
    { id: 'e6', partner_slot: 3, entry_type: 'contribution', amount: 100_000_000, effective_at: 300, effective_date: '1405-01-15' },
    { id: 'e7', partner_slot: 3, entry_type: 'reversal', reverses_entry_id: 'e6', amount: 100_000_000, effective_at: 310, effective_date: '1405-01-15' }
  ];

  // As of t=150 (before partner 1's withdrawal): P1=500M, P2=300M (reimbursable 25M separate!)
  const at150 = summarizePartnerCapital(ledger, 150);
  assert.equal(at150.partners[0].net_contribution, 500_000_000);
  assert.equal(at150.partners[1].net_contribution, 300_000_000);
  assert.equal(at150.partners[1].reimbursable_owed, 25_000_000);
  assert.equal(at150.total_net_capital, 800_000_000);

  // As of end (t=Infinity): P1=300M, P2=300M (50/50!), P3=0 (reversed), reimbursable owed to P2=15M
  const atEnd = summarizePartnerCapital(ledger, Infinity);
  assert.equal(atEnd.partners[0].net_contribution, 300_000_000);
  assert.equal(atEnd.partners[1].net_contribution, 300_000_000);
  assert.equal(atEnd.partners[2].net_contribution, 0);
  assert.equal(atEnd.partners[0].share_pct, 50);
  assert.equal(atEnd.partners[1].share_pct, 50);
  assert.equal(atEnd.partners[1].reimbursable_owed, 15_000_000);
});

test('calculateSettlement: time-of-finalization profit share, withdrawal after deposit, unrealized separation & finalize-then-cancel', () => {
  const ledger = [
    { id: 'l1', partner_slot: 1, entry_type: 'contribution', amount: 600_000_000, effective_at: 100, effective_date: '1405-01-01' },
    { id: 'l2', partner_slot: 2, entry_type: 'contribution', amount: 400_000_000, effective_at: 100, effective_date: '1405-01-01' },
    { id: 'l3', partner_slot: 2, entry_type: 'reimbursable_expense', amount: 20_000_000, effective_at: 120, effective_date: '1405-01-02' },
    // Deal 1 finalizes at t=200 when ratio is 60/40
    // Then at t=300 partner 1 withdraws 200M so ratio becomes 400M / 400M (50/50)
    { id: 'l4', partner_slot: 1, entry_type: 'withdrawal', amount: 200_000_000, effective_at: 300, effective_date: '1405-02-01' }
  ];

  const deal1 = { id: 'd1', title: 'پژو', sale_date: '1405-01-20', finalized_at: 200, net_profit: 100_000_000 };
  const deal2 = { id: 'd2', title: 'زمین', sale_date: '1405-02-15', finalized_at: 400, net_profit: -40_000_000 };

  const res = calculateSettlement({
    ledgerEntries: ledger,
    realizedDeals: [deal1, deal2],
    settlementPayments: [
      { partner_slot: 1, direction: 'to_partner', amount: 50_000_000, payment_date: '1405-02-20' }
    ],
    unrealizedTotal: 300_000_000 // must NOT affect gross_entitlement or settlement_balance!
  });

  // Deal 1 (+100M at 60/40): P1 +60M, P2 +40M
  // Deal 2 (-40M at 50/50):  P1 -20M, P2 -20M
  // Net realized P/L: P1 +40M, P2 +20M, P3 0
  assert.equal(res.partners[0].allocated_realized_pl, 40_000_000);
  assert.equal(res.partners[1].allocated_realized_pl, 20_000_000);
  assert.equal(res.partners[2].allocated_realized_pl, 0);

  // Unrealized P/L (+300M at current 50/50): P1 +150M, P2 +150M, NOT in gross_entitlement
  assert.equal(res.partners[0].allocated_unrealized_pl, 150_000_000);
  assert.equal(res.partners[1].allocated_unrealized_pl, 150_000_000);

  // Gross entitlement:
  // P1 = 400M (net) + 0 (reimb) + 40M (realized) = 440M; paid 50M -> balance 390M
  // P2 = 400M (net) + 20M (reimb) + 20M (realized) = 440M; paid 0 -> balance 440M
  assert.equal(res.partners[0].gross_entitlement, 440_000_000);
  assert.equal(res.partners[0].settlement_balance, 390_000_000);
  assert.equal(res.partners[1].gross_entitlement, 440_000_000);
  assert.equal(res.partners[1].settlement_balance, 440_000_000);

  // Finalize-then-cancel: removing deal2 restores P1 realized to +60M and P2 to +40M
  const afterCancel = calculateSettlement({
    ledgerEntries: ledger,
    realizedDeals: [deal1],
    settlementPayments: [{ partner_slot: 1, direction: 'to_partner', amount: 50_000_000 }],
    unrealizedTotal: 300_000_000
  });
  assert.equal(afterCancel.partners[0].allocated_realized_pl, 60_000_000);
  assert.equal(afterCancel.partners[1].allocated_realized_pl, 40_000_000);
});

test('computeFundCashBalance, buildPartnerCapitalHistory & buildFundTrendSeries', () => {
  const ledger = [
    { id: 'c1', partner_slot: 1, entry_type: 'contribution', amount: 600_000_000, effective_at: 100, effective_date: '1405-01-01' },
    { id: 'c2', partner_slot: 2, entry_type: 'contribution', amount: 400_000_000, effective_at: 100, effective_date: '1405-01-01' },
    { id: 'w1', partner_slot: 1, entry_type: 'withdrawal', amount: 100_000_000, effective_at: 200, effective_date: '1405-01-10' }
  ];
  const cap = summarizePartnerCapital(ledger);
  // 900M net capital - 500M active car = 400M fund cash
  const cash = computeFundCashBalance({
    capitalSummary: cap,
    activeAssets: [{ purchase_price: 500_000_000, summary: { pool_expenses: 0 } }],
    soldAssets: [],
    settlementPayments: []
  });
  assert.equal(cash, 400_000_000);

  const hist = buildPartnerCapitalHistory(ledger, 1);
  assert.equal(hist.length, 2);
  assert.equal(hist[0].balance, 600_000_000);
  assert.equal(hist[1].balance, 500_000_000);

  const trend = buildFundTrendSeries({
    ledgerEntries: ledger,
    assets: [{ purchase_date: '1405-01-05', status: 'active', purchase_price: 500_000_000, estimated_value: 550_000_000, summary: { pool_expenses: 0 } }],
    settlementPayments: []
  });
  assert.equal(trend.length, 3);
  assert.equal(trend[0].date, '1405-01-01');
  assert.equal(trend[0].net_capital, 1_000_000_000);
  assert.equal(trend[1].date, '1405-01-05');
  assert.equal(trend[1].assets_value, 550_000_000);
  assert.equal(trend[1].fund_cash, 500_000_000);
  assert.equal(trend[2].date, '1405-01-10');
  assert.equal(trend[2].net_capital, 900_000_000);
  assert.equal(trend[2].fund_cash, 400_000_000);
});
