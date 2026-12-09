import type { SqliteMigration } from './0001_initial.js';

/** Migration 0003: keep receipt image bytes inside the encrypted local vault. */
export const SQLITE_MIGRATION_0003: SqliteMigration = {
  version: 3,
  name: '0003_receipt_vault_bytes',
  sql: `
ALTER TABLE receipt_attachments ADD COLUMN image_bytes TEXT;
`,
};
