/** Postgres migration 0001 creating Better Auth, sync, AI quota, and synced domain tables. */
export const PG_MIGRATION_0001_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  name text NOT NULL DEFAULT '',
  email_verified boolean NOT NULL DEFAULT false,
  image text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_accounts (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  provider_id text NOT NULL,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS verifications (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS devices (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  platform text NOT NULL DEFAULT 'unknown',
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS server_changes (
  server_seq bigserial PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id uuid NOT NULL,
  table_name text NOT NULL,
  row_id text NOT NULL,
  op text NOT NULL,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_changes_user_seq ON server_changes(user_id, server_seq);

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  opening_balance_minor integer NOT NULL DEFAULT 0,
  archived boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  parent_id uuid,
  kind text NOT NULL,
  icon text,
  color text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS recurring_rules (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_json text NOT NULL,
  frequency text NOT NULL,
  interval_n integer NOT NULL DEFAULT 1,
  next_due_on text NOT NULL,
  ends_on text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  category_id uuid,
  amount_minor integer NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  occurred_on text NOT NULL,
  merchant text,
  note text,
  transfer_group_id uuid,
  recurring_rule_id uuid,
  source text NOT NULL DEFAULT 'manual',
  ai_category_confidence real,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_pg_tx_user_date ON transactions(user_id, occurred_on);

CREATE TABLE IF NOT EXISTS tags (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_tags_user_name ON tags(user_id, name);

CREATE TABLE IF NOT EXISTS transaction_tags (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  PRIMARY KEY (user_id, transaction_id, tag_id)
);

CREATE TABLE IF NOT EXISTS budgets (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid NOT NULL,
  month text NOT NULL,
  limit_minor integer NOT NULL,
  rollover boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_budgets_user_cat_month ON budgets(user_id, category_id, month);

CREATE TABLE IF NOT EXISTS goals (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  target_minor integer NOT NULL,
  saved_minor integer NOT NULL DEFAULT 0,
  due_on text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS merchant_rules (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pattern text NOT NULL,
  category_id uuid NOT NULL,
  hits integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS ai_usage_daily (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date text NOT NULL,
  call_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, usage_date)
);

CREATE TABLE IF NOT EXISTS ai_cache (
  cache_key text PRIMARY KEY,
  endpoint text NOT NULL,
  response_json text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
`;
