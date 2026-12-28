-- 0006_investment_assets.sql
-- Additive schema for the Investment Assets module (cars, land, and extensible asset types).

CREATE TABLE IF NOT EXISTS investment_assets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  asset_type TEXT NOT NULL DEFAULT 'other' CHECK(length(asset_type) BETWEEN 1 AND 40),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','sold','archived')),
  purchase_price INTEGER CHECK(purchase_price IS NULL OR purchase_price >= 0),
  purchase_date TEXT,
  seller TEXT NOT NULL DEFAULT '',
  purchase_note TEXT NOT NULL DEFAULT '',
  sale_price INTEGER CHECK(sale_price IS NULL OR sale_price >= 0),
  sale_fees INTEGER NOT NULL DEFAULT 0 CHECK(sale_fees >= 0),
  sale_date TEXT,
  buyer TEXT NOT NULL DEFAULT '',
  sale_note TEXT NOT NULL DEFAULT '',
  sale_snapshot_json TEXT,
  settlement_status TEXT NOT NULL DEFAULT 'none' CHECK(settlement_status IN ('none','pending','partial','settled')),
  meta_json TEXT NOT NULL DEFAULT '{}',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  updated_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_inv_assets_status ON investment_assets(status, deleted_at);
CREATE INDEX IF NOT EXISTS idx_inv_assets_type ON investment_assets(asset_type, deleted_at);

CREATE TABLE IF NOT EXISTS investment_asset_partner_txns (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES investment_assets(id) ON DELETE CASCADE,
  partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
  kind TEXT NOT NULL CHECK(kind IN ('deposit','withdrawal')),
  amount INTEGER NOT NULL CHECK(amount > 0),
  txn_date TEXT NOT NULL,
  txn_month TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  updated_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_inv_txns_asset_slot ON investment_asset_partner_txns(asset_id, partner_slot, deleted_at);
CREATE INDEX IF NOT EXISTS idx_inv_txns_date ON investment_asset_partner_txns(txn_date);

CREATE TABLE IF NOT EXISTS investment_asset_expenses (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES investment_assets(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL CHECK(amount > 0),
  exp_date TEXT NOT NULL,
  exp_month TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  payer TEXT NOT NULL DEFAULT 'shared' CHECK(payer IN ('shared','company','partner1','partner2','partner3')),
  receipt_note TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  updated_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_inv_exp_asset ON investment_asset_expenses(asset_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_inv_exp_date ON investment_asset_expenses(exp_date);

-- Intentionally NO foreign key on asset_id (matching column_photos) so photo-free backup restores
-- neither fail with FK errors nor wipe surviving photos before orphan cleanup runs.
CREATE TABLE IF NOT EXISTS investment_asset_photos (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL,
  storage_type TEXT NOT NULL DEFAULT 'd1',
  r2_key TEXT,
  mime_type TEXT NOT NULL,
  data_base64 TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  caption TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_cover INTEGER NOT NULL DEFAULT 0 CHECK(is_cover IN (0,1)),
  created_at TEXT NOT NULL,
  created_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_inv_photos_asset ON investment_asset_photos(asset_id, sort_order, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_inv_photos_cover ON investment_asset_photos(asset_id) WHERE is_cover=1;
