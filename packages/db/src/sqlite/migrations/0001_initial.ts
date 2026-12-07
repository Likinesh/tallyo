import { SEED_CATEGORIES, SEED_DEVICE_ID } from '../seed.js';

/** Represents a forward-only numbered SQLite migration. */
export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
}

const seedInserts = SEED_CATEGORIES.map(
  (c) =>
    `INSERT OR IGNORE INTO categories (id, name, parent_id, kind, icon, color, updated_at, deleted_at, device_id, version) VALUES ('${c.id}', '${c.name.replaceAll("'", "''")}', NULL, '${c.kind}', '${c.icon}', '${c.color}', 0, NULL, '${SEED_DEVICE_ID}', 1);`,
).join('\n');

/** Migration 0001: initial Tallyo SQLite tables, indexes, constraints, and seed categories. */
export const SQLITE_MIGRATION_0001: SqliteMigration = {
  version: 1,
  name: '0001_initial',
  sql: `
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('cash','bank','card','wallet','loan','investment')),
  currency TEXT NOT NULL DEFAULT 'INR',
  opening_balance_minor INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES categories(id),
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  icon TEXT,
  color TEXT,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS recurring_rules (
  id TEXT PRIMARY KEY,
  template_json TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly','yearly')),
  interval_n INTEGER NOT NULL DEFAULT 1,
  next_due_on TEXT NOT NULL,
  ends_on TEXT,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  category_id TEXT REFERENCES categories(id),
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  occurred_on TEXT NOT NULL,
  merchant TEXT,
  note TEXT,
  transfer_group_id TEXT,
  recurring_rule_id TEXT REFERENCES recurring_rules(id),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','import','nl','receipt','recurring')),
  ai_category_confidence REAL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tx_account_date ON transactions(account_id, occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tx_category_date ON transactions(category_id, occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tx_transfer_group ON transactions(transfer_group_id) WHERE transfer_group_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS transaction_tags (
  transaction_id TEXT NOT NULL REFERENCES transactions(id),
  tag_id TEXT NOT NULL REFERENCES tags(id),
  PRIMARY KEY (transaction_id, tag_id)
);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  month TEXT NOT NULL,
  limit_minor INTEGER NOT NULL,
  rollover INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE (category_id, month)
);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_minor INTEGER NOT NULL,
  saved_minor INTEGER NOT NULL DEFAULT 0,
  due_on TEXT,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS merchant_rules (
  id TEXT PRIMARY KEY,
  pattern TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  hits INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS change_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('upsert','delete')),
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  pushed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_changelog_unpushed ON change_log(pushed, seq);

CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS receipt_attachments (
  id TEXT PRIMARY KEY,
  transaction_id TEXT REFERENCES transactions(id),
  local_path TEXT NOT NULL,
  thumbnail_data_url TEXT,
  extracted_text TEXT,
  created_at INTEGER NOT NULL
);

${seedInserts}
`,
};

/** Ordered list of all SQLite migrations. */
export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [SQLITE_MIGRATION_0001];
