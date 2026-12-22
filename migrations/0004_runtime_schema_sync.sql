-- Idempotent synchronization for runtime-created tables and indexes.
-- This migration is non-destructive and is compatible with the current multi-admin model.
CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT, user_name TEXT, user_email TEXT,
  category TEXT DEFAULT 'general', subject TEXT NOT NULL, message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', admin_reply TEXT DEFAULT '', replied_by TEXT DEFAULT '',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created ON support_tickets(status, created_at);
CREATE TABLE IF NOT EXISTS column_photos (
  id TEXT PRIMARY KEY, column_id TEXT NOT NULL, storage_type TEXT NOT NULL DEFAULT 'd1',
  r2_key TEXT, mime_type TEXT NOT NULL, data_base64 TEXT, size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, created_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_column_photos_column_id ON column_photos(column_id, created_at);
CREATE TABLE IF NOT EXISTS project_parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, code TEXT NOT NULL,
  part_type TEXT NOT NULL DEFAULT '', unit_weight_kg REAL NOT NULL DEFAULT 0, total_qty INTEGER NOT NULL DEFAULT 1,
  description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(project_id, code)
);
CREATE INDEX IF NOT EXISTS idx_project_parts_project ON project_parts(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username ON users(lower(username)) WHERE username IS NOT NULL AND username <> '';
