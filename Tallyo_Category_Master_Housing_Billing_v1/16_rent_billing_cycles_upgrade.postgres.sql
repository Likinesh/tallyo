-- Optional upgrade for databases that already applied the original v1 housing schema.
-- If using the updated 08_housing_billing_schema.postgres.sql for a fresh install, do not run this file.
BEGIN;
ALTER TABLE housing_agreements ADD COLUMN billing_cycle_mode text NOT NULL DEFAULT 'unconfigured';
ALTER TABLE housing_agreements ADD COLUMN billing_issue_timing text NOT NULL DEFAULT 'month_end';
ALTER TABLE housing_agreements ADD COLUMN billing_issue_day integer;
ALTER TABLE housing_agreements ADD COLUMN rent_period_offset_months integer NOT NULL DEFAULT 0;
ALTER TABLE housing_agreements ADD COLUMN metered_period_offset_months integer NOT NULL DEFAULT 0;
ALTER TABLE housing_agreements ADD COLUMN default_due_after_days integer;
ALTER TABLE housing_charge_definitions ADD COLUMN service_period_offset_months integer;
ALTER TABLE housing_bills ADD COLUMN billing_month text;
ALTER TABLE housing_bills ADD COLUMN invoice_on text;
ALTER TABLE housing_bills ADD COLUMN rent_period_start text;
ALTER TABLE housing_bills ADD COLUMN rent_period_end text;
ALTER TABLE housing_bills ADD COLUMN utility_period_start text;
ALTER TABLE housing_bills ADD COLUMN utility_period_end text;
ALTER TABLE housing_bill_items ADD COLUMN service_period_start text;
ALTER TABLE housing_bill_items ADD COLUMN service_period_end text;
ALTER TABLE housing_bill_items ADD COLUMN service_period_offset_months integer;
-- NOT VALID preserves legacy rows while enforcing the rule on new/updated rows.
ALTER TABLE housing_bill_items
  ADD CONSTRAINT chk_housing_manual_override_reason
  CHECK (is_manual_override = false OR (manual_amount_minor IS NOT NULL AND override_reason IS NOT NULL AND length(btrim(override_reason)) > 0)) NOT VALID;
COMMIT;
