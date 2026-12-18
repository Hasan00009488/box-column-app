-- In-app username/password login. Cloudflare Access / Zero Trust is not used.
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN password_salt TEXT;
ALTER TABLE users ADD COLUMN password_iterations INTEGER;
ALTER TABLE users ADD COLUMN password_updated_at INTEGER;
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;

-- Exactly one main admin may exist. This also makes first-run setup atomic:
-- concurrent setup attempts cannot both insert an admin account.
CREATE UNIQUE INDEX uq_one_admin ON users(role) WHERE role='admin';

CREATE TABLE sessions(
 id TEXT PRIMARY KEY, -- SHA-256 hash of the opaque cookie token, never the token itself
 user_id TEXT NOT NULL REFERENCES users(id),
 created_at INTEGER NOT NULL,
 last_seen_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE login_attempts(
 attempt_key TEXT PRIMARY KEY, -- hash of normalized username + client IP
 failures INTEGER NOT NULL DEFAULT 0,
 window_started_at INTEGER NOT NULL,
 locked_until INTEGER,
 updated_at INTEGER NOT NULL
);
CREATE INDEX idx_login_attempts_updated ON login_attempts(updated_at);
