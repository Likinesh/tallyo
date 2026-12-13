import type { SqliteMigration } from './0001_initial.js';

/** Extend housing asset records for prepaid-rent tracking without rewriting the applied 0004 migration. */
export const SQLITE_MIGRATION_0006: SqliteMigration = {
  version: 6,
  name: '0006_housing_prepaid_rent',
  sql: `
ALTER TABLE housing_agreements ADD COLUMN billing_cycle_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (billing_cycle_confirmed IN (0,1));
CREATE TABLE housing_deposits_new (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES housing_agreements(id),
  deposit_type TEXT NOT NULL DEFAULT 'security' CHECK (deposit_type IN ('security','key','utility','prepaid_rent','other')),
  due_minor INTEGER NOT NULL DEFAULT 0 CHECK (due_minor >= 0),
  paid_minor INTEGER NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  retained_minor INTEGER NOT NULL DEFAULT 0 CHECK (retained_minor >= 0),
  applied_minor INTEGER NOT NULL DEFAULT 0 CHECK (applied_minor >= 0),
  paid_on TEXT,
  refund_on TEXT,
  transaction_group_id TEXT,
  notes TEXT,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  CHECK (refunded_minor + retained_minor + applied_minor <= paid_minor)
);
INSERT INTO housing_deposits_new (
  id, agreement_id, deposit_type, due_minor, paid_minor, refunded_minor, retained_minor,
  paid_on, refund_on, transaction_group_id, notes, updated_at, deleted_at, device_id, version
)
SELECT
  id, agreement_id, deposit_type, due_minor, paid_minor, refunded_minor, retained_minor,
  paid_on, refund_on, transaction_group_id, notes, updated_at, deleted_at, device_id, version
FROM housing_deposits;
DROP TABLE housing_deposits;
ALTER TABLE housing_deposits_new RENAME TO housing_deposits;
CREATE INDEX idx_housing_deposits_agreement ON housing_deposits(agreement_id) WHERE deleted_at IS NULL;
`,
};
