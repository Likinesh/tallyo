# Tallyo Data Model

The same logical schema runs in local SQLite and server Postgres. Define it once per dialect in `packages/db` with Drizzle and generate migrations from it.

## Rules every table follows

- **IDs:** UUIDv7 strings generated on the client.
- **Money:** integer minor units (paise for INR) in `amount_minor`. Never floats. Display formatting lives in `packages/core`.
- **Currency:** an ISO 4217 code stored beside every amount.
- **Time:** `occurred_on` is a local calendar date (`YYYY-MM-DD`). Audit timestamps are UTC epoch milliseconds in SQLite and `timestamptz` in Postgres.
- **Deletes:** soft delete with `deleted_at`; rows are never physically removed during sync.
- **Sync columns on every synced table:** `updated_at`, `deleted_at`, `device_id`, `version`.
- **Signs:** expenses are negative, income positive, and a transfer is two rows with opposite signs sharing a `transfer_group_id`.
- **Category identity:** SQLite category IDs are local primary keys; Postgres category identity is `(user_id, id)` so each user can sync the same stable system IDs. `is_system` marks reserved catalog records. PostgreSQL seeds the canonical 115-entry catalog for existing users during migration and for new users on account creation.
- **Splits:** `transaction_groups` retains the source payment total and metadata; child transaction lines carry the categorized amounts. Child amounts must sum exactly to the header, and reporting counts child rows only.

## Core tables (SQLite)

```sql
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('cash','bank','card','wallet','loan','investment')),
  currency TEXT NOT NULL DEFAULT 'INR',
  opening_balance_minor INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES categories(id),
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  icon TEXT, color TEXT,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE transactions (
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
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_tx_date ON transactions(occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_tx_account_date ON transactions(account_id, occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_tx_category_date ON transactions(category_id, occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_tx_report_date ON transactions(occurred_on, amount_minor, category_id) WHERE deleted_at IS NULL AND transfer_group_id IS NULL;

CREATE TABLE tags (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE transaction_tags (
  transaction_id TEXT NOT NULL REFERENCES transactions(id),
  tag_id TEXT NOT NULL REFERENCES tags(id),
  PRIMARY KEY (transaction_id, tag_id)
);

CREATE TABLE budgets (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  month TEXT NOT NULL,
  limit_minor INTEGER NOT NULL,
  rollover INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
  UNIQUE (category_id, month)
);

CREATE TABLE recurring_rules (
  id TEXT PRIMARY KEY,
  template_json TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly','yearly')),
  interval_n INTEGER NOT NULL DEFAULT 1,
  next_due_on TEXT NOT NULL,
  ends_on TEXT,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_minor INTEGER NOT NULL,
  saved_minor INTEGER NOT NULL DEFAULT 0,
  due_on TEXT,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE merchant_rules (
  id TEXT PRIMARY KEY,
  pattern TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  hits INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);
```

Note: `transactions` references `recurring_rules`; create `recurring_rules` first in the migration, or declare the foreign key after both tables exist.

## Housing and billing tables

The SQLite schema and the PostgreSQL schema define tenant-scoped housing agreements, charge definitions, bills, bill items, payments, payment allocations, and deposit records. Housing is an additive module for Tallyo's personal-finance product. Despite the PostgreSQL tables, housing entities are not currently included in client sync allowlists, remote-apply handlers, or sync snapshots; they remain local-vault data. Amounts remain integer minor units; meter readings and quantities are stored in thousandths. Dated meter readings are persisted separately from bill-item snapshots so original evidence and issued calculations remain available. Agreement billing-cycle fields keep invoice date, rent service period, utility service period, and due date distinct. Refundable deposit asset balance is paid minus refunded and retained amounts. Available prepaid-rent asset balance is paid minus refunded, retained, and applied amounts; applying credit to an issued rent line reduces the prepaid asset and bill balance atomically, while remaining separate from cash receipts. Neither refundable deposits nor unapplied prepaid rent are consumption expenses. Issued-bill immutability, allocation balancing, and calculation rules belong to the domain/repository layer and are not implied by schema migrations.

## Local-only tables (never synced)

```sql
CREATE TABLE change_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('upsert','delete')),
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  pushed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- keys: device_id, pull_cursor, last_sync_at

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- keys: currency, locale, ai_enabled, ai_cloud_enabled, week_starts_on

CREATE TABLE receipt_attachments (
  id TEXT PRIMARY KEY,
  transaction_id TEXT REFERENCES transactions(id),
  local_path TEXT NOT NULL,
  thumbnail_data_url TEXT,
  extracted_text TEXT,
  created_at INTEGER NOT NULL
);
-- Receipt images remain local on the capturing device in v1; only extracted transaction fields sync.
```

## Server-only tables (Postgres)

```sql
CREATE TABLE users (id uuid PRIMARY KEY, email text UNIQUE NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE devices (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), name text, last_seen_at timestamptz);
CREATE TABLE server_changes (
  server_seq bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  device_id uuid NOT NULL,
  table_name text NOT NULL,
  row_id uuid NOT NULL,
  op text NOT NULL,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX idx_changes_user_seq ON server_changes(user_id, server_seq);
```

The synced tables above also exist in Postgres with a `user_id text NOT NULL` column and `timestamptz` audit columns. Category and cross-table foreign keys are tenant-scoped. Every server query filters by `user_id`.

## Derived values

- Account balance = `opening_balance_minor` + sum of non-deleted transaction amounts. Compute it in a query; never store it.
- Budget spent = sum of negative amounts in the category (and its children) for the month, excluding transfers.
- Net worth = sum of account balances, with loans counted as negative.

## Seed categories

Expense: Food and Dining, Groceries, Transport, Fuel, Rent, Utilities, Mobile and Internet, Shopping, Health, Education, Entertainment, Travel, Subscriptions, Insurance, EMI and Loans, Gifts and Donations, Personal Care, Other. Income: Salary, Business, Interest, Refunds, Other Income.

## Migration rules

- Migrations are forward-only and numbered. Never edit an applied migration.
- Run migrations on app start before any query, inside a transaction.
- Each migration ships with a test that upgrades a fixture database from the previous version.
