-- Additive, idempotent migration for owner-only personal investment portfolio (v83).
-- Strictly isolated from partner investment fund (v81) and from all shared tables,
-- TABLES, OPTIONAL_BACKUP_TABLES, /api/state, events, notifications, and general backups.

CREATE TABLE IF NOT EXISTS personal_portfolio_assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  asset_kind TEXT NOT NULL CHECK(asset_kind IN ('gold','usd','fund','other')),
  unit_label TEXT NOT NULL DEFAULT 'واحد',
  quantity REAL NOT NULL DEFAULT 0,
  cost_basis INTEGER NOT NULL DEFAULT 0 CHECK(cost_basis >= 0),
  current_value INTEGER NOT NULL DEFAULT 0 CHECK(current_value >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ppa_kind ON personal_portfolio_assets(asset_kind, deleted_at);

CREATE TABLE IF NOT EXISTS personal_portfolio_txns (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('buy','sell','revalue')),
  amount INTEGER NOT NULL CHECK(amount >= 0),
  quantity REAL NOT NULL DEFAULT 0,
  tx_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ppt_asset ON personal_portfolio_txns(asset_id, deleted_at, tx_date);
CREATE INDEX IF NOT EXISTS idx_ppt_date ON personal_portfolio_txns(tx_date, deleted_at);
