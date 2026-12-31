-- Column-only access list. Accounts listed here may only register and edit
-- columns (server-enforced). Kept outside users.role so the users CHECK
-- constraint and sessions foreign key are untouched. The Worker also creates
-- this table lazily (ensureColumnEditorTable).
CREATE TABLE IF NOT EXISTS column_editor_accounts (
  user_id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
