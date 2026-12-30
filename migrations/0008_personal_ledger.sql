-- Additive, idempotent migration for owner-only Personal Ledger (v82).
-- Strictly isolated from shared company tables, backups, events, and notifications.

CREATE TABLE IF NOT EXISTS personal_people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_personal_people_norm ON personal_people(normalized_name);

CREATE TABLE IF NOT EXISTS personal_entries (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES personal_people(id),
  kind TEXT NOT NULL CHECK(kind IN ('receivable','debt','received','paid')),
  amount INTEGER NOT NULL CHECK(amount > 0),
  entry_date TEXT NOT NULL,
  due_date TEXT,
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_personal_entries_person ON personal_entries(person_id, deleted_at, entry_date);
CREATE INDEX IF NOT EXISTS idx_personal_entries_date ON personal_entries(entry_date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_personal_entries_due ON personal_entries(due_date, deleted_at);

CREATE TABLE IF NOT EXISTS personal_entry_history (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('create','update','delete','restore')),
  before_json TEXT,
  after_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_personal_history_entry ON personal_entry_history(entry_id, created_at);
CREATE INDEX IF NOT EXISTS idx_personal_history_person ON personal_entry_history(person_id, created_at);

CREATE TABLE IF NOT EXISTS personal_backups (
  id TEXT PRIMARY KEY,
  reason TEXT NOT NULL DEFAULT 'auto',
  payload TEXT NOT NULL,
  people_count INTEGER NOT NULL DEFAULT 0,
  entries_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_personal_backups_created ON personal_backups(created_at DESC);
