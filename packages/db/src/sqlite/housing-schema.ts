import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const sync = () => ({
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  deviceId: text('device_id').notNull(),
  version: integer('version').notNull().default(1),
});

export const housingAgreementsTable = sqliteTable(
  'housing_agreements',
  {
    id: text('id').primaryKey(),
    propertyName: text('property_name').notNull(),
    address: text('address'),
    occupancyType: text('occupancy_type', { enum: ['rental', 'pg', 'other'] }).notNull(),
    status: text('status', { enum: ['draft', 'active', 'notice_given', 'vacated', 'closed'] })
      .notNull()
      .default('active'),
    startOn: text('start_on'),
    endOn: text('end_on'),
    rentDueDay: integer('rent_due_day'),
    billingCycleMode: text('billing_cycle_mode', {
      enum: [
        'month_end_current_period',
        'month_start_previous_utilities',
        'custom',
        'unconfigured',
      ],
    })
      .notNull()
      .default('unconfigured'),
    billingCycleConfirmed: integer('billing_cycle_confirmed', { mode: 'boolean' })
      .notNull()
      .default(false),
    billingIssueTiming: text('billing_issue_timing', {
      enum: ['month_end', 'month_start', 'custom_day'],
    })
      .notNull()
      .default('month_end'),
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
  (table) => [index('idx_housing_agreements_status').on(table.status)],
);

export const housingChargeDefinitionsTable = sqliteTable(
  'housing_charge_definitions',
  {
    id: text('id').primaryKey(),
    agreementId: text('agreement_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    pricingMode: text('pricing_mode', {
      enum: ['fixed', 'metered', 'quantity', 'per_day', 'per_person', 'per_item'],
    }).notNull(),
    unitCode: text('unit_code', {
      enum: ['flat', 'unit', 'kwh', 'litre', 'cylinder', 'day', 'person', 'item', 'month'],
    }).notNull(),
    rateMinor: integer('rate_minor').notNull(),
    categoryId: text('category_id'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    effectiveFrom: text('effective_from'),
    effectiveTo: text('effective_to'),
    servicePeriodOffsetMonths: integer('service_period_offset_months'),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [
    uniqueIndex('idx_housing_charge_unique').on(table.agreementId, table.code, table.effectiveFrom),
    index('idx_housing_charge_agreement').on(table.agreementId),
  ],
);

export const housingMeterReadingsTable = sqliteTable(
  'housing_meter_readings',
  {
    id: text('id').primaryKey(),
    agreementId: text('agreement_id').notNull(),
    chargeDefinitionId: text('charge_definition_id').notNull(),
    readingOn: text('reading_on').notNull(),
    readingMilli: integer('reading_milli').notNull(),
    note: text('note'),
    sourceDataJson: text('source_data_json'),
    ...sync(),
  },
  (table) => [
    uniqueIndex('idx_housing_meter_reading_unique').on(table.chargeDefinitionId, table.readingOn),
    index('idx_housing_meter_readings_series').on(table.chargeDefinitionId, table.readingOn),
  ],
);

export const housingBillsTable = sqliteTable(
  'housing_bills',
  {
    id: text('id').primaryKey(),
    agreementId: text('agreement_id').notNull(),
    periodStart: text('period_start').notNull(),
    periodEnd: text('period_end').notNull(),
    billingMonth: text('billing_month'),
    invoiceOn: text('invoice_on'),
    rentPeriodStart: text('rent_period_start'),
    rentPeriodEnd: text('rent_period_end'),
    utilityPeriodStart: text('utility_period_start'),
    utilityPeriodEnd: text('utility_period_end'),
    dueOn: text('due_on'),
    status: text('status', { enum: ['draft', 'issued', 'part_paid', 'paid', 'overdue', 'void'] })
      .notNull()
      .default('draft'),
    currency: text('currency').notNull().default('INR'),
    totalMinor: integer('total_minor').notNull().default(0),
    paidMinor: integer('paid_minor').notNull().default(0),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [index('idx_housing_bills_agreement_period').on(table.agreementId, table.periodStart)],
);

export const housingBillItemsTable = sqliteTable(
  'housing_bill_items',
  {
    id: text('id').primaryKey(),
    billId: text('bill_id').notNull(),
    chargeDefinitionId: text('charge_definition_id'),
    name: text('name').notNull(),
    pricingMode: text('pricing_mode', {
      enum: ['fixed', 'metered', 'quantity', 'per_day', 'per_person', 'per_item'],
    }).notNull(),
    unitCode: text('unit_code', {
      enum: ['flat', 'unit', 'kwh', 'litre', 'cylinder', 'day', 'person', 'item', 'month'],
    }).notNull(),
    servicePeriodStart: text('service_period_start'),
    servicePeriodEnd: text('service_period_end'),
    servicePeriodOffsetMonths: integer('service_period_offset_months'),
    previousReadingMilli: integer('previous_reading_milli'),
    currentReadingMilli: integer('current_reading_milli'),
    quantityMilli: integer('quantity_milli'),
    rateMinor: integer('rate_minor').notNull(),
    calculatedAmountMinor: integer('calculated_amount_minor').notNull(),
    manualAmountMinor: integer('manual_amount_minor'),
    amountMinor: integer('amount_minor').notNull(),
    isManualOverride: integer('is_manual_override', { mode: 'boolean' }).notNull().default(false),
    overrideReason: text('override_reason'),
    categoryId: text('category_id'),
    calculationSnapshotJson: text('calculation_snapshot_json').notNull(),
    ...sync(),
  },
  (table) => [index('idx_housing_bill_items_bill').on(table.billId)],
);

export const housingPaymentsTable = sqliteTable(
  'housing_payments',
  {
    id: text('id').primaryKey(),
    billId: text('bill_id').notNull(),
    paidOn: text('paid_on').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    paidBy: text('paid_by'),
    paymentMethod: text('payment_method'),
    transactionGroupId: text('transaction_group_id'),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [index('idx_housing_payments_bill').on(table.billId)],
);

export const housingPaymentAllocationsTable = sqliteTable(
  'housing_payment_allocations',
  {
    id: text('id').primaryKey(),
    paymentId: text('payment_id').notNull(),
    billItemId: text('bill_item_id').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [uniqueIndex('idx_housing_payment_allocation').on(table.paymentId, table.billItemId)],
);

export const housingDepositsTable = sqliteTable(
  'housing_deposits',
  {
    id: text('id').primaryKey(),
    agreementId: text('agreement_id').notNull(),
    depositType: text('deposit_type', {
      enum: ['security', 'key', 'utility', 'prepaid_rent', 'other'],
    })
      .notNull()
      .default('security'),
    dueMinor: integer('due_minor').notNull().default(0),
    paidMinor: integer('paid_minor').notNull().default(0),
    refundedMinor: integer('refunded_minor').notNull().default(0),
    retainedMinor: integer('retained_minor').notNull().default(0),
    appliedMinor: integer('applied_minor').notNull().default(0),
    paidOn: text('paid_on'),
    refundOn: text('refund_on'),
    transactionGroupId: text('transaction_group_id'),
    notes: text('notes'),
    ...sync(),
  },
  (table) => [index('idx_housing_deposits_agreement').on(table.agreementId)],
);

export const sqliteHousingSchema = {
  housingAgreements: housingAgreementsTable,
  housingChargeDefinitions: housingChargeDefinitionsTable,
  housingMeterReadings: housingMeterReadingsTable,
  housingBills: housingBillsTable,
  housingBillItems: housingBillItemsTable,
  housingPayments: housingPaymentsTable,
  housingPaymentAllocations: housingPaymentAllocationsTable,
  housingDeposits: housingDepositsTable,
};
