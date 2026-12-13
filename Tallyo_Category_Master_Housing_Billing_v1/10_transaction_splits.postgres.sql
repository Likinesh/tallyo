-- Optional transaction split support for PostgreSQL. Add to migration 0002.
BEGIN;
CREATE TABLE transaction_groups (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id),
  total_minor integer NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  occurred_on text NOT NULL,
  merchant text,
  note text,
  source text NOT NULL DEFAULT 'manual',
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);
ALTER TABLE transactions ADD COLUMN split_group_id uuid REFERENCES transaction_groups(id);
CREATE INDEX idx_pg_tx_split_group ON transactions(user_id,split_group_id) WHERE split_group_id IS NOT NULL AND deleted_at IS NULL;
COMMIT;
