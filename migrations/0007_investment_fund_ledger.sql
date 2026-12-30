-- Additive, idempotent migration for the central partner-fund ledger and settlement tables (v81).
CREATE TABLE IF NOT EXISTS investment_partners (
  id TEXT PRIMARY KEY,
  partner_slot INTEGER NOT NULL UNIQUE CHECK(partner_slot IN (1,2,3)),
  display_name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS investment_contribution_ledger (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL REFERENCES investment_partners(id),
  partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
  entry_type TEXT NOT NULL CHECK(entry_type IN (
    'contribution',
    'withdrawal',
    'reimbursable_expense',
    'reimbursable_repayment',
    'reversal'
  )),
  amount INTEGER NOT NULL CHECK(amount > 0),
  signed_amount INTEGER NOT NULL,
  effective_date TEXT NOT NULL,
  effective_at INTEGER NOT NULL,
  asset_id TEXT,
  reverses_entry_id TEXT,
  idempotency_key TEXT UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inv_ledger_partner ON investment_contribution_ledger(partner_slot, effective_at);
CREATE INDEX IF NOT EXISTS idx_inv_ledger_date ON investment_contribution_ledger(effective_date);
CREATE INDEX IF NOT EXISTS idx_inv_ledger_reverses ON investment_contribution_ledger(reverses_entry_id);

CREATE TABLE IF NOT EXISTS investment_settlement_payments (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL REFERENCES investment_partners(id),
  partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
  direction TEXT NOT NULL CHECK(direction IN ('to_partner','from_partner')),
  amount INTEGER NOT NULL CHECK(amount > 0),
  payment_date TEXT NOT NULL,
  effective_at INTEGER NOT NULL,
  asset_id TEXT,
  idempotency_key TEXT UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inv_settle_partner ON investment_settlement_payments(partner_slot, effective_at);
CREATE INDEX IF NOT EXISTS idx_inv_settle_date ON investment_settlement_payments(payment_date);
