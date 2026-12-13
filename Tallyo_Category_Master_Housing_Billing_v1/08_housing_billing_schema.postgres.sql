-- Tallyo housing and rental billing module - PostgreSQL / Neon.
-- Apply once as a later PostgreSQL migration AFTER migration 0001. First run 00_postgres_category_tenant_key.sql (or implement its composite key in Drizzle), then seed categories for the user before adding housing charge rows. The category and housing foreign keys are tenant-scoped.
-- Replace :user_id at application migration time; do NOT use psql variables inside migration runners.
BEGIN;

CREATE TABLE housing_agreements (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_name text NOT NULL,
  address text,
  occupancy_type text NOT NULL CHECK (occupancy_type IN ('rental','pg','other')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','notice_given','vacated','closed')),
  start_on text,
  end_on text,
  rent_due_day integer CHECK (rent_due_day BETWEEN 1 AND 28),
  billing_cycle_mode text NOT NULL DEFAULT 'unconfigured' CHECK (billing_cycle_mode IN ('month_end_current_period','month_start_previous_utilities','custom','unconfigured')),
  billing_issue_timing text NOT NULL DEFAULT 'month_end' CHECK (billing_issue_timing IN ('month_start','month_end','custom_day')),
  billing_issue_day integer CHECK (billing_issue_day BETWEEN 1 AND 28),
  rent_period_offset_months integer NOT NULL DEFAULT 0 CHECK (rent_period_offset_months BETWEEN -12 AND 0),
  metered_period_offset_months integer NOT NULL DEFAULT 0 CHECK (metered_period_offset_months BETWEEN -12 AND 0),
  default_due_after_days integer CHECK (default_due_after_days BETWEEN 0 AND 90),
  monthly_rent_minor integer NOT NULL DEFAULT 0 CHECK (monthly_rent_minor >= 0),
  security_deposit_due_minor integer NOT NULL DEFAULT 0 CHECK (security_deposit_due_minor >= 0),
  lock_in_months integer,
  notice_period_days integer,
  minimum_stay_months integer,
  currency text NOT NULL DEFAULT 'INR',
  notes text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  UNIQUE(user_id,id)
);
CREATE INDEX idx_pg_housing_agreements_user_status ON housing_agreements(user_id,status) WHERE deleted_at IS NULL;

CREATE TABLE housing_charge_definitions (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agreement_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  pricing_mode text NOT NULL CHECK (pricing_mode IN ('fixed','metered','quantity','per_day','per_person','per_item')),
  unit_code text NOT NULL CHECK (unit_code IN ('flat','unit','kwh','litre','cylinder','day','person','item','month')),
  rate_minor integer NOT NULL CHECK (rate_minor >= 0),
  category_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  effective_from text,
  effective_to text,
  service_period_offset_months integer,
  notes text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  UNIQUE(user_id,agreement_id,code,effective_from),
  UNIQUE(user_id,id),
  FOREIGN KEY (user_id,agreement_id) REFERENCES housing_agreements(user_id,id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, category_id) REFERENCES categories(user_id,id)
);
CREATE INDEX idx_pg_housing_charge_agreement ON housing_charge_definitions(user_id,agreement_id) WHERE deleted_at IS NULL;

CREATE TABLE housing_bills (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agreement_id uuid NOT NULL,
  period_start text NOT NULL,
  period_end text NOT NULL,
  billing_month text,
  invoice_on text,
  rent_period_start text,
  rent_period_end text,
  utility_period_start text,
  utility_period_end text,
  due_on text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','part_paid','paid','overdue','void')),
  currency text NOT NULL DEFAULT 'INR',
  total_minor integer NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
  paid_minor integer NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  notes text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  CHECK (period_end >= period_start),
  UNIQUE(user_id,id),
  FOREIGN KEY (user_id,agreement_id) REFERENCES housing_agreements(user_id,id)
);
CREATE INDEX idx_pg_housing_bills_user_agreement_period ON housing_bills(user_id,agreement_id,period_start) WHERE deleted_at IS NULL;

CREATE TABLE housing_bill_items (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bill_id uuid NOT NULL,
  charge_definition_id uuid,
  name text NOT NULL,
  pricing_mode text NOT NULL CHECK (pricing_mode IN ('fixed','metered','quantity','per_day','per_person','per_item')),
  unit_code text NOT NULL CHECK (unit_code IN ('flat','unit','kwh','litre','cylinder','day','person','item','month')),
  service_period_start text,
  service_period_end text,
  service_period_offset_months integer,
  previous_reading_milli bigint,
  current_reading_milli bigint,
  quantity_milli bigint,
  rate_minor integer NOT NULL CHECK (rate_minor >= 0),
  calculated_amount_minor integer NOT NULL CHECK (calculated_amount_minor >= 0),
  manual_amount_minor integer CHECK (manual_amount_minor >= 0),
  amount_minor integer NOT NULL CHECK (amount_minor >= 0),
  is_manual_override boolean NOT NULL DEFAULT false,
  override_reason text,
  category_id uuid,
  calculation_snapshot_json jsonb NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  CHECK (is_manual_override = false OR (manual_amount_minor IS NOT NULL AND override_reason IS NOT NULL AND length(btrim(override_reason)) > 0)),
  CHECK (current_reading_milli IS NULL OR previous_reading_milli IS NULL OR current_reading_milli >= previous_reading_milli),
  UNIQUE(user_id,id),
  FOREIGN KEY (user_id,bill_id) REFERENCES housing_bills(user_id,id) ON DELETE CASCADE,
  FOREIGN KEY (user_id,charge_definition_id) REFERENCES housing_charge_definitions(user_id,id),
  FOREIGN KEY (user_id, category_id) REFERENCES categories(user_id,id)
);
CREATE INDEX idx_pg_housing_bill_items_bill ON housing_bill_items(user_id,bill_id) WHERE deleted_at IS NULL;

CREATE TABLE housing_payments (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bill_id uuid NOT NULL,
  paid_on text NOT NULL,
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  paid_by text,
  payment_method text,
  transaction_group_id uuid,
  notes text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  UNIQUE(user_id,id),
  FOREIGN KEY (user_id,bill_id) REFERENCES housing_bills(user_id,id)
);
CREATE INDEX idx_pg_housing_payments_bill ON housing_payments(user_id,bill_id) WHERE deleted_at IS NULL;

CREATE TABLE housing_payment_allocations (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL,
  bill_item_id uuid NOT NULL,
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  updated_at timestamptz NOT NULL,
  UNIQUE(payment_id,bill_item_id),
  FOREIGN KEY (user_id,payment_id) REFERENCES housing_payments(user_id,id) ON DELETE CASCADE,
  FOREIGN KEY (user_id,bill_item_id) REFERENCES housing_bill_items(user_id,id)
);

CREATE TABLE housing_deposits (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agreement_id uuid NOT NULL,
  deposit_type text NOT NULL DEFAULT 'security' CHECK (deposit_type IN ('security','key','utility','other')),
  due_minor integer NOT NULL DEFAULT 0 CHECK (due_minor >= 0),
  paid_minor integer NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  refunded_minor integer NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  retained_minor integer NOT NULL DEFAULT 0 CHECK (retained_minor >= 0),
  paid_on text,
  refund_on text,
  transaction_group_id uuid,
  notes text,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  CHECK (refunded_minor + retained_minor <= paid_minor),
  FOREIGN KEY (user_id,agreement_id) REFERENCES housing_agreements(user_id,id)
);
CREATE INDEX idx_pg_housing_deposits_agreement ON housing_deposits(user_id,agreement_id) WHERE deleted_at IS NULL;

COMMIT;
