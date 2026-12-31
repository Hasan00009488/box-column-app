ALTER TABLE column_photos ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_column_photos_idem ON column_photos(idempotency_key) WHERE idempotency_key IS NOT NULL;
