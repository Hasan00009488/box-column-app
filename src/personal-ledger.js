// Pure integer-toman personal ledger engine (BigInt exact math).
// Mirrors the embedded engine inside src/worker.generated.js.

export const PERSONAL_ENTRY_KINDS = new Set(['receivable', 'debt', 'received', 'paid']);

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function toFaDigits(s) {
  return String(s ?? '').replace(/[0-9]/g, (d) => FA_DIGITS[+d]);
}

export function fmtToman(n) {
  const b = typeof n === 'bigint' ? n : BigInt(Math.trunc(Number(n) || 0));
  const neg = b < 0n;
  const abs = neg ? -b : b;
  const grouped = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
  return (neg ? '\u2212' : '') + toFaDigits(grouped);
}

/**
 * Clean display name (trims, collapses spaces, normalizes Arabic ي/ك to Persian ی/ک).
 */
export function cleanPersonName(raw) {
  return String(raw ?? '')
    .replace(/\u064A/g, '\u06CC') // ي -> ی
    .replace(/\u0643/g, '\u06A9') // ك -> ک
    .replace(/\u200C+/g, '\u200C')
    .replace(/[\u00A0\s]+/g, ' ')
    .trim();
}

/**
 * Normalized lookup key for duplicate prevention (Arabic ي/ك, extra spaces, digits, case).
 */
export function normalizePersonName(raw) {
  return cleanPersonName(raw)
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/\u200C/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function toBigIntToman(val) {
  if (typeof val === 'bigint') return val;
  const n = Number(val ?? 0);
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw new Error('Amount must be a finite integer toman: ' + val);
  }
  return BigInt(n);
}

/**
 * Signed delta on a person's running balance:
 * - receivable (طلبکار شدم): +amount
 * - paid (پول دادم): +amount
 * - debt (بدهکار شدم): -amount
 * - received (پول گرفتم): -amount
 */
export function entryBalanceDelta(kind, amount) {
  const amt = toBigIntToman(amount);
  if (amt <= 0n) throw new Error('Entry amount must be positive');
  if (kind === 'receivable' || kind === 'paid') return amt;
  if (kind === 'debt' || kind === 'received') return -amt;
  throw new Error('Invalid personal entry kind: ' + kind);
}

/**
 * First-person status sentence — never relies on color or minus sign alone.
 */
export function formatFirstPersonStatus(personName, balance) {
  const b = toBigIntToman(balance);
  const name = cleanPersonName(personName) || 'طرف حساب';
  if (b > 0n) return fmtToman(b) + ' تومان از ' + name + ' طلب دارم';
  if (b < 0n) return fmtToman(-b) + ' تومان به ' + name + ' بدهکارم';
  return 'حسابم با ' + name + ' تسویه است';
}


/**
 * Entries of the current open cycle for one person.
 * Input must be the person's active entries sorted oldest -> newest.
 * A cycle ends when the running balance reaches zero; a sign flip without
 * touching zero starts a new cycle AT the flipping entry.
 */
export function currentOpenCycle(sortedEntries) {
  let bal = 0n;
  let start = 0;
  const list = sortedEntries || [];
  for (let i = 0; i < list.length; i++) {
    const prev = bal;
    bal += entryBalanceDelta(list[i].kind, list[i].amount);
    if (prev !== 0n && bal === 0n) start = i + 1;
    else if (prev !== 0n && bal !== 0n && (prev > 0n) !== (bal > 0n)) start = i;
  }
  return list.slice(start);
}

/**
 * Warning check for «پول گرفتم» / «پول دادم».
 * Returns a Persian warning string when the entry exceeds the open balance or
 * moves it into (or deeper into) the opposite direction; otherwise null.
 */
export function settlementWarning(kind, amount, balanceBefore, personName) {
  const amt = toBigIntToman(amount);
  const bal = toBigIntToman(balanceBefore);
  const name = cleanPersonName(personName) || 'طرف حساب';
  if (kind === 'received') {
    if (bal <= 0n) return 'از ' + name + ' طلبی ندارید؛ ثبت «پول گرفتم» باعث می‌شود به ' + name + ' بدهکار شوید.';
    if (amt > bal) return 'مبلغ «پول گرفتم» از طلب شما (' + fmtToman(bal) + ' تومان) بیشتر است و مانده برعکس می‌شود.';
    return null;
  }
  if (kind === 'paid') {
    if (bal >= 0n) return 'به ' + name + ' بدهی ندارید؛ ثبت «پول دادم» باعث می‌شود از ' + name + ' طلبکار شوید.';
    if (amt > -bal) return 'مبلغ «پول دادم» از بدهی شما (' + fmtToman(-bal) + ' تومان) بیشتر است و مانده برعکس می‌شود.';
    return null;
  }
  return null;
}

export function computePersonSummary(person, allEntries, todayJalali = '') {
  const active = (allEntries || [])
    .filter((e) => e && !e.deleted_at && e.person_id === person.id)
    .slice()
    .sort((a, b) =>
      String(a.entry_date || '').localeCompare(String(b.entry_date || '')) ||
      Number(a.created_at || 0) - Number(b.created_at || 0)
    );

  let balance = 0n;
  let totalReceivable = 0n;
  let totalDebt = 0n;
  let totalReceived = 0n;
  let totalPaid = 0n;

  const entriesWithBalance = active.map((e) => {
    const amt = toBigIntToman(e.amount);
    const delta = entryBalanceDelta(e.kind, amt);
    balance += delta;
    if (e.kind === 'receivable') totalReceivable += amt;
    else if (e.kind === 'debt') totalDebt += amt;
    else if (e.kind === 'received') totalReceived += amt;
    else if (e.kind === 'paid') totalPaid += amt;
    return {
      ...e,
      delta: Number(delta),
      running_balance: Number(balance)
    };
  });

  // Determine earliest relevant due_date when balance is non-zero.
  // Only due dates from the CURRENT open cycle count: the cycle starts right
  // after the balance last returned to zero, or at the entry that last flipped
  // its sign. Due dates of already-settled or reversed cycles are stale.
  let nextDueDate = null;
  let isOverdue = false;
  if (balance !== 0n) {
    const cycle = currentOpenCycle(active);
    const dueDates = cycle
      .filter((e) => e.due_date && ((balance > 0n && e.kind === 'receivable') || (balance < 0n && e.kind === 'debt')))
      .map((e) => String(e.due_date))
      .sort();
    if (dueDates.length) {
      nextDueDate = dueDates[0];
      if (todayJalali && nextDueDate < todayJalali) isOverdue = true;
    }
  }

  const balNum = Number(balance);
  return {
    id: person.id,
    name: person.name,
    normalized_name: person.normalized_name,
    note: person.note || '',
    balance: balNum,
    direction: balNum > 0 ? 'receivable' : (balNum < 0 ? 'debt' : 'settled'),
    status_text: formatFirstPersonStatus(person.name, balNum),
    total_receivable: Number(totalReceivable),
    total_debt: Number(totalDebt),
    total_received: Number(totalReceived),
    total_paid: Number(totalPaid),
    entry_count: active.length,
    last_entry_date: active.length ? active[active.length - 1].entry_date : null,
    next_due_date: nextDueDate,
    is_overdue: isOverdue,
    entries: entriesWithBalance.reverse() // newest first for display
  };
}

export function computeLedgerSummary(people, entries, todayJalali = '') {
  const activePeople = (people || []).filter((p) => p && !p.deleted_at);
  const activeEntries = (entries || []).filter((e) => e && !e.deleted_at);

  const summaries = activePeople.map((p) => computePersonSummary(p, activeEntries, todayJalali));

  // Default order: overdue first, then nearest upcoming due_date, then open non-zero by abs balance desc, then settled
  summaries.sort((a, b) => {
    if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
    if (a.is_overdue && b.is_overdue) return String(a.next_due_date).localeCompare(String(b.next_due_date));
    const aHasDue = a.balance !== 0 && !!a.next_due_date;
    const bHasDue = b.balance !== 0 && !!b.next_due_date;
    if (aHasDue !== bHasDue) return aHasDue ? -1 : 1;
    if (aHasDue && bHasDue) return String(a.next_due_date).localeCompare(String(b.next_due_date));
    const aOpen = a.balance !== 0;
    const bOpen = b.balance !== 0;
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    return Math.abs(b.balance) - Math.abs(a.balance) || a.name.localeCompare(b.name, 'fa');
  });

  let totalReceivables = 0n;
  let totalDebts = 0n;
  for (const s of summaries) {
    if (s.balance > 0) totalReceivables += BigInt(s.balance);
    else if (s.balance < 0) totalDebts += BigInt(-s.balance);
  }
  const net = totalReceivables - totalDebts;
  const overdue = summaries.filter((s) => s.is_overdue);

  return {
    totals: {
      total_receivables: Number(totalReceivables),
      total_debts: Number(totalDebts),
      net_balance: Number(net),
      people_count: summaries.length,
      open_count: summaries.filter((s) => s.balance !== 0).length,
      overdue_count: overdue.length
    },
    people: summaries,
    overdue
  };
}

export function computePersonalReport(people, entries, { fromDate = '', toDate = '', personId = '', todayJalali = '' } = {}) {
  const activePeople = (people || []).filter((p) => p && !p.deleted_at);
  const peopleById = new Map(activePeople.map((p) => [p.id, p]));
  const activeEntries = (entries || []).filter((e) => e && !e.deleted_at && peopleById.has(e.person_id));

  const filtered = activeEntries.filter((e) => {
    if (personId && e.person_id !== personId) return false;
    if (fromDate && String(e.entry_date || '') < fromDate) return false;
    if (toDate && String(e.entry_date || '') > toDate) return false;
    return true;
  }).sort((a, b) =>
    String(b.entry_date || '').localeCompare(String(a.entry_date || '')) ||
    Number(b.created_at || 0) - Number(a.created_at || 0)
  );

  let periodReceived = 0n;
  let periodPaid = 0n;
  let periodReceivables = 0n;
  let periodDebts = 0n;
  for (const e of filtered) {
    const amt = toBigIntToman(e.amount);
    if (e.kind === 'received') periodReceived += amt;
    else if (e.kind === 'paid') periodPaid += amt;
    else if (e.kind === 'receivable') periodReceivables += amt;
    else if (e.kind === 'debt') periodDebts += amt;
  }

  const fullSummary = computeLedgerSummary(activePeople, activeEntries, todayJalali);
  const statementPeople = personId
    ? fullSummary.people.filter((p) => p.id === personId)
    : fullSummary.people;

  return {
    filters: { from: fromDate || null, to: toDate || null, person_id: personId || null },
    period: {
      received: Number(periodReceived),
      paid: Number(periodPaid),
      net_cashflow: Number(periodReceived - periodPaid),
      new_receivables: Number(periodReceivables),
      new_debts: Number(periodDebts),
      entry_count: filtered.length
    },
    totals: fullSummary.totals,
    overdue: fullSummary.overdue,
    people: statementPeople,
    entries: filtered.map((e) => ({
      ...e,
      person_name: peopleById.get(e.person_id)?.name || ''
    }))
  };
}

/**
 * Formula-injection-safe RFC 4180 CSV cell escaping.
 * Neutralizes leading =, +, -, @, tab, CR so Excel/Sheets cannot execute formulas.
 */
export function escapeCsvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}
