import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const stamp = (name: string) => timestamp(name, { withTimezone: true });
const sync = () => ({
  updatedAt: stamp('updated_at').notNull(),
  deletedAt: stamp('deleted_at'),
  deviceId: uuid('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

export const pgTransactionGroupsTable = pgTable(
  'transaction_groups',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    accountId: uuid('account_id').notNull(),
    totalMinor: integer('total_minor').notNull(),
    currency: text('currency').notNull().default('INR'),
    occurredOn: text('occurred_on').notNull(),
    merchant: text('merchant'),
    note: text('note'),
    source: text('source').notNull().default('manual'),
    ...sync(),
  },
  (table) => [uniqueIndex('idx_pg_transaction_groups_user_id').on(table.userId, table.id)],
);

export const pgHousingAgreementsTable = pgTable(
  'housing_agreements',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    propertyName: text('property_name').notNull(),
    address: text('address'),
    occupancyType: text('occupancy_type').notNull(),
    status: text('status').notNull().default('active'),
    startOn: text('start_on'),
    endOn: text('end_on'),
    rentDueDay: integer('rent_due_day'),
    billingCycleMode: text('billing_cycle_mode').notNull().default('unconfigured'),
    billingCycleConfirmed: boolean('billing_cycle_confirmed').notNull().default(false),
    billingIssueTiming: text('billing_issue_timing').notNull().default('month_end'),
    billingIssueDay: integer('billing_issue_day'),
    rentPeriodOffsetMonths: integer('rent_period_offset_months').notNull().default(0),
    meteredPeriodOffsetMonths: integer('metered_period_offset_months').notNull().default(0),
    defaultDueAfterDays: integer('default_due_after_days'),
    monthlyRentMinor: integer('monthly_rent_minor').notNull().default(0),
    securityDepositDueMinor: integer('security_deposit_due_minor').notNull().default(0),
    lockInMonths: integer('lock_in_months'),
    noticePeriodDays: integer('notice_period_days'),
    minimumStayMonths: integer('minimum_stay_months'),
    currency: text('currency').notNull().default('INR'),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [index('idx_pg_housing_agreements_user_status').on(table.userId, table.status)],
);

export const pgHousingChargeDefinitionsTable = pgTable(
  'housing_charge_definitions',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    agreementId: uuid('agreement_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    pricingMode: text('pricing_mode').notNull(),
    unitCode: text('unit_code').notNull(),
    rateMinor: integer('rate_minor').notNull(),
    categoryId: uuid('category_id'),
    isActive: boolean('is_active').notNull().default(true),
    effectiveFrom: text('effective_from'),
    effectiveTo: text('effective_to'),
    servicePeriodOffsetMonths: integer('service_period_offset_months'),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [index('idx_pg_housing_charge_agreement').on(table.userId, table.agreementId)],
);

export const pgHousingMeterReadingsTable = pgTable(
  'housing_meter_readings',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    agreementId: uuid('agreement_id').notNull(),
    chargeDefinitionId: uuid('charge_definition_id').notNull(),
    readingOn: text('reading_on').notNull(),
    readingMilli: bigint('reading_milli', { mode: 'number' }).notNull(),
    note: text('note'),
    sourceDataJson: jsonb('source_data_json').$type<Record<string, unknown>>(),
    ...sync(),
  },
  (table) => [
    uniqueIndex('idx_pg_housing_meter_reading_unique').on(
      table.userId,
      table.chargeDefinitionId,
      table.readingOn,
    ),
    index('idx_pg_housing_meter_readings_series').on(
      table.userId,
      table.chargeDefinitionId,
      table.readingOn,
    ),
  ],
);

export const pgHousingBillsTable = pgTable(
  'housing_bills',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    agreementId: uuid('agreement_id').notNull(),
    periodStart: text('period_start').notNull(),
    periodEnd: text('period_end').notNull(),
    billingMonth: text('billing_month'),
    invoiceOn: text('invoice_on'),
    rentPeriodStart: text('rent_period_start'),
    rentPeriodEnd: text('rent_period_end'),
    utilityPeriodStart: text('utility_period_start'),
    utilityPeriodEnd: text('utility_period_end'),
    dueOn: text('due_on'),
    status: text('status').notNull().default('draft'),
    currency: text('currency').notNull().default('INR'),
    totalMinor: integer('total_minor').notNull().default(0),
    paidMinor: integer('paid_minor').notNull().default(0),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [
    index('idx_pg_housing_bills_user_agreement_period').on(
      table.userId,
      table.agreementId,
      table.periodStart,
    ),
  ],
);

export const pgHousingBillItemsTable = pgTable(
  'housing_bill_items',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    billId: uuid('bill_id').notNull(),
    chargeDefinitionId: uuid('charge_definition_id'),
    name: text('name').notNull(),
    pricingMode: text('pricing_mode').notNull(),
    unitCode: text('unit_code').notNull(),
    servicePeriodStart: text('service_period_start'),
    servicePeriodEnd: text('service_period_end'),
    servicePeriodOffsetMonths: integer('service_period_offset_months'),
    previousReadingMilli: bigint('previous_reading_milli', { mode: 'number' }),
    currentReadingMilli: bigint('current_reading_milli', { mode: 'number' }),
    quantityMilli: bigint('quantity_milli', { mode: 'number' }),
    rateMinor: integer('rate_minor').notNull(),
    calculatedAmountMinor: integer('calculated_amount_minor').notNull(),
    manualAmountMinor: integer('manual_amount_minor'),
    amountMinor: integer('amount_minor').notNull(),
    isManualOverride: boolean('is_manual_override').notNull().default(false),
    overrideReason: text('override_reason'),
    categoryId: uuid('category_id'),
    calculationSnapshotJson: jsonb('calculation_snapshot_json')
      .notNull()
      .$type<Record<string, unknown>>(),
    ...sync(),
  },
  (table) => [index('idx_pg_housing_bill_items_bill').on(table.userId, table.billId)],
);

export const pgHousingPaymentsTable = pgTable(
  'housing_payments',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    billId: uuid('bill_id').notNull(),
    paidOn: text('paid_on').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    paidBy: text('paid_by'),
    paymentMethod: text('payment_method'),
    transactionGroupId: uuid('transaction_group_id'),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [index('idx_pg_housing_payments_bill').on(table.userId, table.billId)],
);

export const pgHousingPaymentAllocationsTable = pgTable('housing_payment_allocations', {
  id: uuid('id').primaryKey(),
  userId: text('user_id').notNull(),
  paymentId: uuid('payment_id').notNull(),
  billItemId: uuid('bill_item_id').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  updatedAt: stamp('updated_at').notNull(),
});

export const pgHousingDepositsTable = pgTable(
  'housing_deposits',
  {
    id: uuid('id').primaryKey(),
    userId: text('user_id').notNull(),
    agreementId: uuid('agreement_id').notNull(),
    depositType: text('deposit_type').notNull().default('security'),
    dueMinor: integer('due_minor').notNull().default(0),
    paidMinor: integer('paid_minor').notNull().default(0),
    refundedMinor: integer('refunded_minor').notNull().default(0),
    retainedMinor: integer('retained_minor').notNull().default(0),
    appliedMinor: integer('applied_minor').notNull().default(0),
    paidOn: text('paid_on'),
    refundOn: text('refund_on'),
    transactionGroupId: uuid('transaction_group_id'),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [index('idx_pg_housing_deposits_agreement').on(table.userId, table.agreementId)],
);

export const pgHousingSchema = {
  transactionGroups: pgTransactionGroupsTable,
  housingAgreements: pgHousingAgreementsTable,
  housingChargeDefinitions: pgHousingChargeDefinitionsTable,
  housingMeterReadings: pgHousingMeterReadingsTable,
  housingBills: pgHousingBillsTable,
  housingBillItems: pgHousingBillItemsTable,
  housingPayments: pgHousingPaymentsTable,
  housingPaymentAllocations: pgHousingPaymentAllocationsTable,
  housingDeposits: pgHousingDepositsTable,
};
