import { SQLITE_MIGRATION_0001, type SqliteMigration } from './0001_initial.js';
import { SQLITE_MIGRATION_0003 } from './0003_receipt_vault_bytes.js';
import { SQLITE_MIGRATION_0004 } from './0004_categories_housing_splits.js';
import { SQLITE_MIGRATION_0005 } from './0005_housing_meter_readings.js';
import { SQLITE_MIGRATION_0006 } from './0006_housing_prepaid_rent.js';
import { SQLITE_MIGRATION_0007 } from './0007_consolidate_categories.js';

/** Migration 0002: covering partial index for fast month/trend/category reporting queries. */
export const SQLITE_MIGRATION_0002: SqliteMigration = {
  version: 2,
  name: '0002_reporting_index',
  sql: `
CREATE INDEX IF NOT EXISTS idx_tx_report_date
  ON transactions(occurred_on, amount_minor, category_id)
  WHERE deleted_at IS NULL AND transfer_group_id IS NULL;
`,
};

/** Complete ordered list of all SQLite migrations. */
export const ALL_SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  SQLITE_MIGRATION_0001,
  SQLITE_MIGRATION_0002,
  SQLITE_MIGRATION_0003,
  SQLITE_MIGRATION_0004,
  SQLITE_MIGRATION_0005,
  SQLITE_MIGRATION_0006,
  SQLITE_MIGRATION_0007,
];
