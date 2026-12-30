-- Additive, idempotent migration for owner-only personal finance (v82).
-- Accounts, categories, finance transactions and a double-entry journal.
-- Strictly isolated: never part of TABLES, OPTIONAL_BACKUP_TABLES, /api/state,
-- events, shared idempotency storage, notifications or general/KV backups.

ALTER TABLE personal_entries ADD COLUMN account_id TEXT;

CREATE TABLE IF NOT EXISTS finance_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK(kind IN ('bank','cash','wallet')),
  opening_balance INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS finance_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('income','expense')),
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_finance_categories_norm ON finance_categories(kind, normalized_name);

CREATE TABLE IF NOT EXISTS finance_transactions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('income','expense','transfer','opening','receivable','debt','received','paid')),
  amount INTEGER NOT NULL CHECK(amount >= 0),
  tx_date TEXT NOT NULL,
  account_id TEXT,
  to_account_id TEXT,
  category_id TEXT,
  person_id TEXT,
  personal_entry_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_finance_tx_date ON finance_transactions(tx_date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_finance_tx_entry ON finance_transactions(personal_entry_id);
CREATE INDEX IF NOT EXISTS idx_finance_tx_account ON finance_transactions(account_id, deleted_at);

CREATE TABLE IF NOT EXISTS finance_journal_entries (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  memo TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('posted','reversal')),
  reverses_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_finance_je_tx ON finance_journal_entries(transaction_id, created_at);

CREATE TABLE IF NOT EXISTS finance_journal_lines (
  id TEXT PRIMARY KEY,
  journal_entry_id TEXT NOT NULL,
  ledger TEXT NOT NULL CHECK(ledger IN ('account','person','income','expense','equity','clearing')),
  account_id TEXT,
  person_id TEXT,
  category_id TEXT,
  debit INTEGER NOT NULL DEFAULT 0 CHECK(debit >= 0),
  credit INTEGER NOT NULL DEFAULT 0 CHECK(credit >= 0),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_finance_jl_je ON finance_journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_finance_jl_account ON finance_journal_lines(account_id);
CREATE INDEX IF NOT EXISTS idx_finance_jl_person ON finance_journal_lines(person_id);
