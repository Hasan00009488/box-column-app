// Pure integer-toman partner-fund financial allocation engine (BigInt exact math).
// Mirrors the embedded engine inside src/worker.generated.js.

export const DEFAULT_PARTNER_SLOTS = [1, 2, 3];

export function toBigIntAmount(value) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error('Amount must be a finite integer: ' + value);
    }
    return BigInt(value);
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  throw new Error('Invalid integer amount: ' + value);
}

export function fromBigIntAmount(value) {
  const b = typeof value === 'bigint' ? value : BigInt(value);
  if (b > BigInt(Number.MAX_SAFE_INTEGER) || b < BigInt(Number.MIN_SAFE_INTEGER)) {
    return Number(b);
  }
  return Number(b);
}

export function partnerIdForSlot(slot) {
  return 'partner_' + Number(slot);
}

/**
 * Summarize each partner's capital, withdrawals, and reimbursable expenses as of a timestamp.
 * Reversal entries undo the exact bucket of the entry they reference.
 */
export function summarizePartnerCapital(ledgerEntries, asOfTimestamp = Infinity, partnerSlots = DEFAULT_PARTNER_SLOTS) {
  const entries = Array.isArray(ledgerEntries) ? ledgerEntries : [];
  const cutoff = asOfTimestamp == null ? Infinity : Number(asOfTimestamp);
  const byId = new Map();
  for (const e of entries) {
    if (e && e.id) byId.set(String(e.id), e);
  }

  const buckets = new Map();
  for (const slot of partnerSlots) {
    buckets.set(Number(slot), {
      partner_slot: Number(slot),
      partner_id: partnerIdForSlot(slot),
      total_contributions: 0n,
      total_withdrawals: 0n,
      reimbursable_expenses: 0n,
      reimbursable_repaid: 0n
    });
  }

  const applyEffect = (slot, entryType, delta) => {
    const b = buckets.get(Number(slot));
    if (!b) return;
    if (entryType === 'contribution') b.total_contributions += delta;
    else if (entryType === 'withdrawal') b.total_withdrawals += delta;
    else if (entryType === 'reimbursable_expense') b.reimbursable_expenses += delta;
    else if (entryType === 'reimbursable_repayment') b.reimbursable_repaid += delta;
  };

  for (const e of entries) {
    if (!e) continue;
    const effAt = Number(e.effective_at ?? e.created_at ?? 0);
    if (effAt > cutoff) continue;
    const slot = Number(e.partner_slot);
    if (!buckets.has(slot)) continue;
    const amt = toBigIntAmount(e.amount ?? 0);
    if (amt <= 0n) continue;

    if (e.entry_type === 'reversal') {
      const orig = e.reverses_entry_id ? byId.get(String(e.reverses_entry_id)) : null;
      const origType = orig ? orig.entry_type : (e.reverses_entry_type || null);
      if (origType) {
        applyEffect(slot, origType, -amt);
      } else {
        const signed = toBigIntAmount(e.signed_amount ?? 0);
        if (signed < 0n) applyEffect(slot, 'contribution', signed);
        else if (signed > 0n) applyEffect(slot, 'withdrawal', -signed);
      }
    } else {
      applyEffect(slot, e.entry_type, amt);
    }
  }

  let totalNetCapital = 0n;
  let totalContributions = 0n;
  let totalWithdrawals = 0n;
  let totalReimbursableOwed = 0n;
  let totalPositiveCapital = 0n;

  const partners = partnerSlots.map((slot) => {
    const b = buckets.get(Number(slot));
    const netContribution = b.total_contributions - b.total_withdrawals;
    const reimbursableOwed = b.reimbursable_expenses - b.reimbursable_repaid;
    totalContributions += b.total_contributions;
    totalWithdrawals += b.total_withdrawals;
    totalNetCapital += netContribution;
    totalReimbursableOwed += reimbursableOwed;
    if (netContribution > 0n) totalPositiveCapital += netContribution;
    return {
      partner_slot: b.partner_slot,
      partner_id: b.partner_id,
      total_contributions: fromBigIntAmount(b.total_contributions),
      total_withdrawals: fromBigIntAmount(b.total_withdrawals),
      net_contribution: fromBigIntAmount(netContribution),
      reimbursable_expenses: fromBigIntAmount(b.reimbursable_expenses),
      reimbursable_repaid: fromBigIntAmount(b.reimbursable_repaid),
      reimbursable_owed: fromBigIntAmount(reimbursableOwed),
      _net_bigint: netContribution
    };
  });

  const partnersWithPct = partners.map((p) => {
    const sharePct =
      totalPositiveCapital > 0n && p._net_bigint > 0n
        ? Number((p._net_bigint * 10000n) / totalPositiveCapital) / 100
        : 0;
    const { _net_bigint, ...rest } = p;
    return { ...rest, share_pct: sharePct };
  });

  return {
    as_of: cutoff,
    partners: partnersWithPct,
    total_contributions: fromBigIntAmount(totalContributions),
    total_withdrawals: fromBigIntAmount(totalWithdrawals),
    total_net_capital: fromBigIntAmount(totalNetCapital),
    total_positive_capital: fromBigIntAmount(totalPositiveCapital),
    total_reimbursable_owed: fromBigIntAmount(totalReimbursableOwed)
  };
}

/**
 * Allocate an integer totalAmount across partners using the largest-remainder (Hamilton) method.
 * - Uses exact BigInt arithmetic.
 * - Sign-symmetric for negative amounts (losses): allocateByCapital(-X, b) == -allocateByCapital(X, b).
 * - Only partners with positive balance receive a share.
 * - Deterministic tie-breaking: larger remainder -> larger balance -> lower partner_slot.
 * - Accepts either an array of numbers/BigInts (indexed by slot 1..N) or [{ partner_slot, balance }].
 */
export function allocateByCapital(totalAmount, partnerBalances) {
  const total = toBigIntAmount(totalAmount);
  const items = (Array.isArray(partnerBalances) ? partnerBalances : []).map((entry, idx) => {
    if (entry && typeof entry === 'object') {
      const bal = toBigIntAmount(entry.balance ?? entry.net_contribution ?? 0);
      return {
        partner_slot: Number(entry.partner_slot ?? idx + 1),
        balance: bal > 0n ? bal : 0n
      };
    }
    const bal = toBigIntAmount(entry ?? 0);
    return { partner_slot: idx + 1, balance: bal > 0n ? bal : 0n };
  });

  const totalWeight = items.reduce((s, it) => s + it.balance, 0n);
  if (totalWeight <= 0n || total === 0n) {
    return {
      total: fromBigIntAmount(total),
      total_weight: fromBigIntAmount(totalWeight),
      unallocated: totalWeight <= 0n ? fromBigIntAmount(total) : 0,
      shares: items.map((it) => ({
        partner_slot: it.partner_slot,
        balance: fromBigIntAmount(it.balance),
        share_pct: 0,
        amount: 0
      }))
    };
  }

  const sign = total < 0n ? -1n : 1n;
  const absTotal = total < 0n ? -total : total;

  const work = items.map((it, idx) => {
    const num = absTotal * it.balance;
    const base = num / totalWeight;
    const rem = num % totalWeight;
    return { idx, partner_slot: it.partner_slot, balance: it.balance, base, rem };
  });

  let allocated = work.reduce((s, w) => s + w.base, 0n);
  let leftover = absTotal - allocated;

  // Deterministic order for distributing remainder units (+1 toman each)
  const order = work
    .filter((w) => w.balance > 0n)
    .slice()
    .sort((a, b) => {
      if (a.rem !== b.rem) return a.rem > b.rem ? -1 : 1;
      if (a.balance !== b.balance) return a.balance > b.balance ? -1 : 1;
      return a.partner_slot - b.partner_slot;
    });

  for (let i = 0; leftover > 0n && i < order.length; i++) {
    order[i].base += 1n;
    leftover -= 1n;
  }

  const shares = work.map((w) => {
    const signedAmt = w.base === 0n ? 0n : sign * w.base;
    const sharePct =
      w.balance > 0n ? Number((w.balance * 10000n) / totalWeight) / 100 : 0;
    return {
      partner_slot: w.partner_slot,
      balance: fromBigIntAmount(w.balance),
      share_pct: sharePct,
      amount: fromBigIntAmount(signedAmt)
    };
  });

  return {
    total: fromBigIntAmount(total),
    total_weight: fromBigIntAmount(totalWeight),
    unallocated: 0,
    shares
  };
}

/**
 * Calculate per-partner settlement balances from:
 * - ledgerEntries (immutable contribution/withdrawal/reimbursable ledger)
 * - realizedDeals: [{ id, title, sale_date, finalized_at, net_profit, fallback_capitals? }]
 * - settlementPayments: [{ partner_slot, direction: 'to_partner'|'from_partner', amount }]
 * - unrealizedTotal: integer unrealized P/L across active assets (kept strictly separate from realized & settlement)
 */
export function calculateSettlement({
  ledgerEntries = [],
  realizedDeals = [],
  settlementPayments = [],
  unrealizedTotal = 0,
  partnerSlots = DEFAULT_PARTNER_SLOTS
} = {}) {
  const currentSummary = summarizePartnerCapital(ledgerEntries, Infinity, partnerSlots);
  const perPartner = new Map();
  for (const p of currentSummary.partners) {
    perPartner.set(p.partner_slot, {
      ...p,
      allocated_realized_pl: 0n,
      allocated_unrealized_pl: 0n,
      settled_to_partner: 0n,
      settled_from_partner: 0n,
      per_deal_allocations: []
    });
  }

  const dealAllocations = [];
  for (const deal of realizedDeals || []) {
    if (!deal) continue;
    const finalizedAt = Number(deal.finalized_at ?? deal.updated_at ?? Infinity);
    const snapAtDeal = summarizePartnerCapital(ledgerEntries, finalizedAt, partnerSlots);
    let basis = snapAtDeal.partners.map((p) => ({
      partner_slot: p.partner_slot,
      balance: p.net_contribution
    }));
    let basisSource = 'fund_ledger';

    // Backward-compatibility fallback for legacy per-asset deals with no fund ledger balance
    if (snapAtDeal.total_positive_capital <= 0 && Array.isArray(deal.fallback_capitals)) {
      basis = partnerSlots.map((slot, i) => ({
        partner_slot: slot,
        balance: Number(deal.fallback_capitals[i]) || 0
      }));
      basisSource = 'asset_capital';
    }

    const alloc = allocateByCapital(deal.net_profit ?? 0, basis);
    dealAllocations.push({
      deal_id: deal.id || null,
      title: deal.title || '',
      sale_date: deal.sale_date || null,
      finalized_at: finalizedAt,
      net_profit: fromBigIntAmount(toBigIntAmount(deal.net_profit ?? 0)),
      basis_source: basisSource,
      shares: alloc.shares
    });

    for (const sh of alloc.shares) {
      const rec = perPartner.get(sh.partner_slot);
      if (!rec) continue;
      rec.allocated_realized_pl += toBigIntAmount(sh.amount);
      rec.per_deal_allocations.push({
        deal_id: deal.id || null,
        title: deal.title || '',
        sale_date: deal.sale_date || null,
        finalized_at: finalizedAt,
        deal_net_profit: fromBigIntAmount(toBigIntAmount(deal.net_profit ?? 0)),
        balance_at_finalization: sh.balance,
        share_pct: sh.share_pct,
        allocated_pl: sh.amount
      });
    }
  }

  // Unrealized P/L allocation (informational only; NEVER added to gross_entitlement or settlement_balance)
  const unrealizedAlloc = allocateByCapital(
    unrealizedTotal ?? 0,
    currentSummary.partners.map((p) => ({ partner_slot: p.partner_slot, balance: p.net_contribution }))
  );
  for (const sh of unrealizedAlloc.shares) {
    const rec = perPartner.get(sh.partner_slot);
    if (rec) rec.allocated_unrealized_pl = toBigIntAmount(sh.amount);
  }

  for (const pay of settlementPayments || []) {
    if (!pay) continue;
    const rec = perPartner.get(Number(pay.partner_slot));
    if (!rec) continue;
    const amt = toBigIntAmount(pay.amount ?? 0);
    if (amt <= 0n) continue;
    if (pay.direction === 'from_partner') rec.settled_from_partner += amt;
    else rec.settled_to_partner += amt;
  }

  let totalRealizedPl = 0n;
  let totalSettledTo = 0n;
  let totalSettledFrom = 0n;
  let totalSettlementBalance = 0n;

  const partners = partnerSlots.map((slot) => {
    const rec = perPartner.get(Number(slot));
    const netContrib = toBigIntAmount(rec.net_contribution);
    const reimbOwed = toBigIntAmount(rec.reimbursable_owed);
    const grossEntitlement = netContrib + reimbOwed + rec.allocated_realized_pl;
    const netSettled = rec.settled_to_partner - rec.settled_from_partner;
    const settlementBalance = grossEntitlement - netSettled;

    totalRealizedPl += rec.allocated_realized_pl;
    totalSettledTo += rec.settled_to_partner;
    totalSettledFrom += rec.settled_from_partner;
    totalSettlementBalance += settlementBalance;

    return {
      partner_slot: rec.partner_slot,
      partner_id: rec.partner_id,
      total_contributions: rec.total_contributions,
      total_withdrawals: rec.total_withdrawals,
      net_contribution: rec.net_contribution,
      reimbursable_expenses: rec.reimbursable_expenses,
      reimbursable_repaid: rec.reimbursable_repaid,
      reimbursable_owed: rec.reimbursable_owed,
      share_pct: rec.share_pct,
      allocated_realized_pl: fromBigIntAmount(rec.allocated_realized_pl),
      allocated_unrealized_pl: fromBigIntAmount(rec.allocated_unrealized_pl),
      gross_entitlement: fromBigIntAmount(grossEntitlement),
      settled_to_partner: fromBigIntAmount(rec.settled_to_partner),
      settled_from_partner: fromBigIntAmount(rec.settled_from_partner),
      net_settled: fromBigIntAmount(netSettled),
      settlement_balance: fromBigIntAmount(settlementBalance),
      per_deal_allocations: rec.per_deal_allocations
    };
  });

  return {
    capital_summary: currentSummary,
    partners,
    deal_allocations: dealAllocations,
    totals: {
      total_net_capital: currentSummary.total_net_capital,
      total_reimbursable_owed: currentSummary.total_reimbursable_owed,
      total_realized_pl: fromBigIntAmount(totalRealizedPl),
      total_unrealized_pl: fromBigIntAmount(toBigIntAmount(unrealizedTotal ?? 0)),
      total_settled_to_partner: fromBigIntAmount(totalSettledTo),
      total_settled_from_partner: fromBigIntAmount(totalSettledFrom),
      total_settlement_balance: fromBigIntAmount(totalSettlementBalance)
    }
  };
}

/**
 * Compute central fund cash balance.
 */
export function computeFundCashBalance({
  capitalSummary,
  activeAssets = [],
  soldAssets = [],
  settlementPayments = []
} = {}) {
  let cash = toBigIntAmount(capitalSummary?.total_net_capital ?? 0);
  // Reimbursable repayments reduce fund cash
  for (const p of capitalSummary?.partners || []) {
    cash -= toBigIntAmount(p.reimbursable_repaid ?? 0);
  }
  // Active assets cash outflow (purchase price + pool expenses paid by fund)
  for (const a of activeAssets || []) {
    const purchase = toBigIntAmount(a.purchase_price ?? a.summary?.total_capital ?? 0);
    const poolExp = toBigIntAmount(a.summary?.pool_expenses ?? 0);
    cash -= purchase + poolExp;
  }
  // Sold assets net cash gain/loss (sale_price - sale_fees - purchase_price - pool_expenses)
  for (const a of soldAssets || []) {
    const salePrice = toBigIntAmount(a.sale_price ?? a.summary?.sale_summary?.sale_price ?? 0);
    const saleFees = toBigIntAmount(a.sale_fees ?? a.summary?.sale_summary?.sale_fees ?? 0);
    const purchase = toBigIntAmount(a.purchase_price ?? a.summary?.total_capital ?? 0);
    const poolExp = toBigIntAmount(a.summary?.pool_expenses ?? 0);
    cash += (salePrice - saleFees) - (purchase + poolExp);
  }
  // Settlement payments
  for (const pay of settlementPayments || []) {
    const amt = toBigIntAmount(pay.amount ?? 0);
    if (pay.direction === 'from_partner') cash += amt;
    else cash -= amt;
  }
  return fromBigIntAmount(cash);
}

/**
 * Build chronological net-contribution balance history for a single partner.
 */
export function buildPartnerCapitalHistory(ledgerEntries, partnerSlot) {
  const slot = Number(partnerSlot);
  const byId = new Map();
  for (const e of ledgerEntries || []) if (e && e.id) byId.set(String(e.id), e);

  const relevant = (ledgerEntries || [])
    .filter((e) => e && Number(e.partner_slot) === slot)
    .slice()
    .sort((a, b) => Number(a.effective_at || 0) - Number(b.effective_at || 0) || Number(a.created_at || 0) - Number(b.created_at || 0));

  let running = 0n;
  const points = [];
  for (const e of relevant) {
    const amt = toBigIntAmount(e.amount ?? 0);
    let delta = 0n;
    if (e.entry_type === 'contribution') delta = amt;
    else if (e.entry_type === 'withdrawal') delta = -amt;
    else if (e.entry_type === 'reversal') {
      const orig = e.reverses_entry_id ? byId.get(String(e.reverses_entry_id)) : null;
      if (orig?.entry_type === 'contribution') delta = -amt;
      else if (orig?.entry_type === 'withdrawal') delta = amt;
    } else {
      continue; // reimbursable entries do not change capital balance
    }
    running += delta;
    points.push({
      id: e.id || null,
      date: e.effective_date || '',
      effective_at: Number(e.effective_at || 0),
      entry_type: e.entry_type,
      delta: fromBigIntAmount(delta),
      balance: fromBigIntAmount(running),
      note: e.note || ''
    });
  }
  return points;
}

/**
 * Build chronological fund trend series for dashboard chart.
 */
export function buildFundTrendSeries({ ledgerEntries = [], assets = [], settlementPayments = [] } = {}) {
  const dateSet = new Set();
  for (const e of ledgerEntries) if (e?.effective_date) dateSet.add(String(e.effective_date));
  for (const a of assets) {
    if (a?.purchase_date) dateSet.add(String(a.purchase_date));
    if (a?.sale_date) dateSet.add(String(a.sale_date));
  }
  for (const p of settlementPayments) if (p?.payment_date) dateSet.add(String(p.payment_date));

  const dates = Array.from(dateSet).sort();
  if (!dates.length) return [];

  const byId = new Map();
  for (const e of ledgerEntries) if (e?.id) byId.set(String(e.id), e);

  return dates.map((d) => {
    const le = ledgerEntries.filter((e) => String(e.effective_date || '') <= d);
    // Use Infinity cutoff since we already filtered by effective_date <= d
    const cap = summarizePartnerCapital(le, Infinity);
    const activeAtDate = [];
    const soldAtDate = [];
    let assetsValue = 0n;
    for (const a of assets) {
      const pDate = String(a.purchase_date || '');
      if (pDate && pDate > d) continue;
      if (a.status === 'sold' && a.sale_date && String(a.sale_date) <= d) {
        soldAtDate.push(a);
      } else if (a.status !== 'archived') {
        activeAtDate.push(a);
        const estVal = a.estimated_value != null ? a.estimated_value : (a.purchase_price ?? a.summary?.cost_basis ?? 0);
        assetsValue += toBigIntAmount(estVal);
      }
    }
    const pays = settlementPayments.filter((p) => String(p.payment_date || '') <= d);
    const fundCash = computeFundCashBalance({
      capitalSummary: cap,
      activeAssets: activeAtDate,
      soldAssets: soldAtDate,
      settlementPayments: pays
    });
    return {
      date: d,
      net_capital: cap.total_net_capital,
      assets_value: fromBigIntAmount(assetsValue),
      fund_cash: fundCash
    };
  });
}
