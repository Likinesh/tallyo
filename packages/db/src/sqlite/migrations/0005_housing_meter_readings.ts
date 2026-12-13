import type { SqliteMigration } from './0001_initial.js';

/** Migration 0005: preserve dated meter readings independently of bill snapshots. */
export const SQLITE_MIGRATION_0005: SqliteMigration = {
  version: 5,
  name: '0005_housing_meter_readings',
  sql: `
CREATE TABLE housing_meter_readings (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES housing_agreements(id) ON DELETE CASCADE,
  charge_definition_id TEXT NOT NULL REFERENCES housing_charge_definitions(id),
  reading_on TEXT NOT NULL,
  reading_milli INTEGER NOT NULL CHECK (reading_milli >= 0),
  note TEXT,
  source_data_json TEXT,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE (charge_definition_id, reading_on)
);
CREATE INDEX idx_housing_meter_readings_series ON housing_meter_readings(charge_definition_id, reading_on) WHERE deleted_at IS NULL;
`,
};
