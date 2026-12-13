/** Postgres migration 0003 adding prepaid rent to the housing asset ledger. */
export const PG_MIGRATION_0003_SQL = `
ALTER TABLE housing_agreements
  ADD COLUMN billing_cycle_confirmed boolean NOT NULL DEFAULT false;
ALTER TABLE housing_deposits
  DROP CONSTRAINT IF EXISTS housing_deposits_deposit_type_check;
ALTER TABLE housing_deposits
  ADD CONSTRAINT housing_deposits_deposit_type_check
  CHECK (deposit_type IN ('security','key','utility','prepaid_rent','other'));
ALTER TABLE housing_deposits
  ADD COLUMN applied_minor integer NOT NULL DEFAULT 0 CHECK (applied_minor >= 0);
ALTER TABLE housing_deposits
  ADD CONSTRAINT housing_deposits_asset_balance_check
  CHECK (refunded_minor + retained_minor + applied_minor <= paid_minor);
`;
