-- 0011_runtime_tables.sql
-- Objects the Worker also creates lazily at runtime (ensure* functions),
-- declared here so a fresh D1 matches the deployed schema without waiting
-- for first use. CREATEs are no-ops when the tables already exist; the
-- support_tickets column is applied once (tracked by the migration ledger)
-- and the runtime ensure tolerates duplicates.

ALTER TABLE support_tickets ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_support_tickets_user_idem
  ON support_tickets(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS preview_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  enabled_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS backup_health (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_snapshot_at INTEGER,
  last_snapshot_kind TEXT,
  last_snapshot_status TEXT,
  last_snapshot_size INTEGER,
  last_snapshot_error TEXT,
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS external_backup_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_run_at INTEGER,
  last_success_at INTEGER,
  last_status TEXT,
  last_error TEXT,
  last_key TEXT,
  last_size INTEGER,
  last_trigger TEXT
);

CREATE TABLE IF NOT EXISTS push_vapid_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_key TEXT NOT NULL,
  private_jwk TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_success_at INTEGER,
  failure_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notification_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id TEXT,
  audience TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT,
  tag TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS push_preferences (
  user_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
