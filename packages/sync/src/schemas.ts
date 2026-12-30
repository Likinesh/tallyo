import { z } from 'zod';
import {
  AccountTypeSchema,
  CategoryKindSchema,
  CurrencyCodeSchema,
  LocalDateSchema,
  MinorUnitsSchema,
  MonthKeySchema,
  RecurringFrequencySchema,
  TransactionSourceSchema,
  UuidSchema,
} from '@tallyo/core';

const HousingOccupancyTypeSchema = z.enum(['rental', 'pg', 'other']);
const HousingAgreementStatusSchema = z.enum([
  'draft',
  'active',
  'notice_given',
  'vacated',
  'closed',
]);
const HousingBillingCycleModeSchema = z.enum([
  'month_end_current_period',
  'month_start_previous_utilities',
  'custom',
  'unconfigured',
]);
const HousingBillingIssueTimingSchema = z.enum(['month_end', 'month_start', 'custom_day']);
const HousingPricingModeSchema = z.enum([
  'fixed',
  'metered',
  'quantity',
  'per_day',
  'per_person',
  'per_item',
]);
const HousingUnitCodeSchema = z.enum([
  'flat',
  'unit',
  'kwh',
  'litre',
  'cylinder',
  'day',
  'person',
  'item',
  'month',
]);
const HousingBillStatusSchema = z.enum(['draft', 'issued', 'part_paid', 'paid', 'overdue', 'void']);
const HousingDepositTypeSchema = z.enum(['security', 'key', 'utility', 'prepaid_rent', 'other']);

/** Synced table names matching docs/DATA_MODEL.md and docs/SYNC_AND_API.md. */
export const SyncedTableSchema = z.enum([
  'accounts',
  'categories',
  'transaction_groups',
  'transactions',
  'tags',
  'transaction_tags',
  'budgets',
  'recurring_rules',
  'goals',
  'merchant_rules',
  'housing_agreements',
  'housing_charge_definitions',
  'housing_meter_readings',
  'housing_bills',
  'housing_bill_items',
  'housing_payments',
  'housing_payment_allocations',
  'housing_deposits',
]);

/** Union of all synced table names. */
export type SyncedTable = z.infer<typeof SyncedTableSchema>;

/** Per-table Zod schemas validating change payload data on push. */
export const TABLE_DATA_SCHEMAS: Readonly<Record<SyncedTable, z.ZodType<Record<string, unknown>>>> =
  {
    accounts: z.object({
      name: z.string().trim().min(1).max(100),
      type: AccountTypeSchema,
      currency: CurrencyCodeSchema.default('INR'),
      openingBalanceMinor: MinorUnitsSchema.default(0),
      archived: z.boolean().default(false),
    }),
    categories: z.object({
      name: z.string().trim().min(1).max(80),
      parentId: UuidSchema.nullable().default(null),
      kind: CategoryKindSchema,
      icon: z.string().max(40).nullable().default(null),
      color: z.string().max(20).nullable().default(null),
    }),
    transactions: z.object({
      accountId: UuidSchema,
      categoryId: UuidSchema.nullable().default(null),
      amountMinor: MinorUnitsSchema,
      currency: CurrencyCodeSchema.default('INR'),
      occurredOn: LocalDateSchema,
      merchant: z.string().max(200).nullable().default(null),
      note: z.string().max(1000).nullable().default(null),
      transferGroupId: UuidSchema.nullable().default(null),
      splitGroupId: UuidSchema.nullable().default(null),
      recurringRuleId: UuidSchema.nullable().default(null),
      source: TransactionSourceSchema.default('manual'),
      aiCategoryConfidence: z.number().min(0).max(1).nullable().default(null),
    }),
    transaction_groups: z.object({
      accountId: UuidSchema,
      totalMinor: MinorUnitsSchema,
      currency: CurrencyCodeSchema.default('INR'),
      occurredOn: LocalDateSchema,
      merchant: z.string().max(200).nullable().default(null),
      note: z.string().max(1000).nullable().default(null),
      source: TransactionSourceSchema.default('manual'),
    }),
    tags: z.object({
      name: z.string().trim().min(1).max(50),
    }),
    transaction_tags: z.object({
      transactionId: UuidSchema,
      tagId: UuidSchema,
    }),
    budgets: z.object({
      categoryId: UuidSchema,
      month: MonthKeySchema,
      limitMinor: MinorUnitsSchema.nonnegative(),
      rollover: z.boolean().default(false),
    }),
    recurring_rules: z.object({
      templateJson: z.string().min(2),
      frequency: RecurringFrequencySchema,
      intervalN: z.number().int().positive(),
      nextDueOn: LocalDateSchema,
      endsOn: LocalDateSchema.nullable().default(null),
    }),
    goals: z.object({
      name: z.string().trim().min(1).max(120),
      targetMinor: MinorUnitsSchema.positive(),
      savedMinor: MinorUnitsSchema.nonnegative().default(0),
      dueOn: LocalDateSchema.nullable().default(null),
    }),
    merchant_rules: z.object({
      pattern: z.string().trim().min(1).max(150),
      categoryId: UuidSchema,
      hits: z.number().int().nonnegative().default(0),
    }),
    housing_agreements: z.object({
      propertyName: z.string().trim().min(1).max(150),
      address: z.string().max(300).nullable().default(null),
      occupancyType: HousingOccupancyTypeSchema,
      status: HousingAgreementStatusSchema.default('active'),
      startOn: LocalDateSchema.nullable().default(null),
      endOn: LocalDateSchema.nullable().default(null),
      rentDueDay: z.number().int().min(1).max(28).nullable().default(null),
      billingCycleMode: HousingBillingCycleModeSchema.default('unconfigured'),
      billingCycleConfirmed: z.boolean().default(false),
      billingIssueTiming: HousingBillingIssueTimingSchema.default('month_end'),
      billingIssueDay: z.number().int().min(1).max(28).nullable().default(null),
      rentPeriodOffsetMonths: z.number().int().min(-12).max(0).default(0),
      meteredPeriodOffsetMonths: z.number().int().min(-12).max(0).default(0),
      defaultDueAfterDays: z.number().int().min(0).max(90).nullable().default(null),
      monthlyRentMinor: MinorUnitsSchema.nonnegative().default(0),
      securityDepositDueMinor: MinorUnitsSchema.nonnegative().default(0),
      lockInMonths: z.number().int().nonnegative().nullable().default(null),
      noticePeriodDays: z.number().int().nonnegative().nullable().default(null),
      minimumStayMonths: z.number().int().nonnegative().nullable().default(null),
      currency: CurrencyCodeSchema.default('INR'),
      notes: z.string().max(2000).nullable().default(null),
    }),
    housing_charge_definitions: z.object({
      agreementId: UuidSchema,
      code: z.string().trim().min(1).max(60),
      name: z.string().trim().min(1).max(120),
      pricingMode: HousingPricingModeSchema,
      unitCode: HousingUnitCodeSchema,
      rateMinor: MinorUnitsSchema.nonnegative(),
      categoryId: UuidSchema.nullable().default(null),
      isActive: z.boolean().default(true),
      effectiveFrom: LocalDateSchema.nullable().default(null),
      effectiveTo: LocalDateSchema.nullable().default(null),
      servicePeriodOffsetMonths: z.number().int().min(-12).max(0).nullable().default(null),
      notes: z.string().max(1000).nullable().default(null),
    }),
    housing_meter_readings: z.object({
      agreementId: UuidSchema,
      chargeDefinitionId: UuidSchema,
      readingOn: LocalDateSchema,
      readingMilli: z.number().int().nonnegative().safe(),
      note: z.string().max(500).nullable().default(null),
      sourceDataJson: z
        .union([z.string(), z.record(z.string(), z.unknown())])
        .nullable()
        .default(null),
    }),
    housing_bills: z.object({
      agreementId: UuidSchema,
      periodStart: LocalDateSchema,
      periodEnd: LocalDateSchema,
      billingMonth: MonthKeySchema.nullable().default(null),
      invoiceOn: LocalDateSchema.nullable().default(null),
      rentPeriodStart: LocalDateSchema.nullable().default(null),
      rentPeriodEnd: LocalDateSchema.nullable().default(null),
      utilityPeriodStart: LocalDateSchema.nullable().default(null),
      utilityPeriodEnd: LocalDateSchema.nullable().default(null),
      dueOn: LocalDateSchema.nullable().default(null),
      status: HousingBillStatusSchema.default('draft'),
      currency: CurrencyCodeSchema.default('INR'),
      totalMinor: MinorUnitsSchema.nonnegative().default(0),
      paidMinor: MinorUnitsSchema.nonnegative().default(0),
      notes: z.string().max(2000).nullable().default(null),
    }),
    housing_bill_items: z.object({
      billId: UuidSchema,
      chargeDefinitionId: UuidSchema.nullable().default(null),
      name: z.string().trim().min(1).max(120),
      pricingMode: HousingPricingModeSchema,
      unitCode: HousingUnitCodeSchema,
      servicePeriodStart: LocalDateSchema.nullable().default(null),
      servicePeriodEnd: LocalDateSchema.nullable().default(null),
      servicePeriodOffsetMonths: z.number().int().min(-12).max(0).nullable().default(null),
      previousReadingMilli: z.number().int().nonnegative().safe().nullable().default(null),
      currentReadingMilli: z.number().int().nonnegative().safe().nullable().default(null),
      quantityMilli: z.number().int().nonnegative().safe().nullable().default(null),
      rateMinor: MinorUnitsSchema.nonnegative(),
      calculatedAmountMinor: MinorUnitsSchema.nonnegative(),
      manualAmountMinor: MinorUnitsSchema.nonnegative().nullable().default(null),
      amountMinor: MinorUnitsSchema.nonnegative(),
      isManualOverride: z.boolean().default(false),
      overrideReason: z.string().max(500).nullable().default(null),
      categoryId: UuidSchema.nullable().default(null),
      calculationSnapshotJson: z.union([z.string(), z.record(z.string(), z.unknown())]),
    }),
    housing_payments: z.object({
      billId: UuidSchema,
      paidOn: LocalDateSchema,
      amountMinor: MinorUnitsSchema.positive(),
      paidBy: z.string().max(100).nullable().default(null),
      paymentMethod: z.string().max(60).nullable().default(null),
      transactionGroupId: UuidSchema.nullable().default(null),
      notes: z.string().max(1000).nullable().default(null),
    }),
    housing_payment_allocations: z.object({
      paymentId: UuidSchema,
      billItemId: UuidSchema,
      amountMinor: MinorUnitsSchema.positive(),
    }),
    housing_deposits: z.object({
      agreementId: UuidSchema,
      depositType: HousingDepositTypeSchema.default('security'),
      dueMinor: MinorUnitsSchema.nonnegative().default(0),
      paidMinor: MinorUnitsSchema.nonnegative().default(0),
      refundedMinor: MinorUnitsSchema.nonnegative().default(0),
      retainedMinor: MinorUnitsSchema.nonnegative().default(0),
      appliedMinor: MinorUnitsSchema.nonnegative().default(0),
      paidOn: LocalDateSchema.nullable().default(null),
      refundOn: LocalDateSchema.nullable().default(null),
      transactionGroupId: UuidSchema.nullable().default(null),
      notes: z.string().max(1000).nullable().default(null),
    }),
  };

/** Sync change record envelope matching docs/SYNC_AND_API.md. */
export const ChangeRecordSchema = z.object({
  table: SyncedTableSchema,
  rowId: z.string().min(1),
  op: z.enum(['upsert', 'delete']),
  version: z.number().int().positive(),
  updatedAt: z.number().int().nonnegative(),
  deviceId: UuidSchema,
  data: z.record(z.string(), z.unknown()).optional(),
});

/** Sync change record type. */
export type ChangeRecord = z.infer<typeof ChangeRecordSchema>;

/** Request body schema for POST /api/sync/push (max 500 changes). */
export const PushRequestSchema = z.object({
  changes: z.array(ChangeRecordSchema).max(500),
});

/** Synced amount/account conflict flagged for user review rather than silent loss. */
export const SyncConflictWarningSchema = z.object({
  table: SyncedTableSchema,
  rowId: z.string(),
  field: z.string(),
  localValue: z.union([z.number(), z.string(), z.null()]),
  incomingValue: z.union([z.number(), z.string(), z.null()]),
  resolution: z.enum(['applied_incoming_flagged', 'kept_local_flagged']),
});

/** Synced conflict warning type. */
export type SyncConflictWarning = z.infer<typeof SyncConflictWarningSchema>;

/** Response body schema for POST /api/sync/push. */
export const PushResponseSchema = z.object({
  accepted: z.array(z.string()),
  rejected: z.array(
    z.object({
      rowId: z.string(),
      reason: z.string(),
    }),
  ),
  serverSeq: z.number().int().nonnegative(),
  conflictsResolved: z.number().int().nonnegative().default(0),
  conflictWarnings: z.array(SyncConflictWarningSchema).optional(),
});

/** Push response payload type. */
export type PushResponse = z.infer<typeof PushResponseSchema>;

/** Response body schema for GET /api/sync/pull. */
export const PullResponseSchema = z.object({
  changes: z.array(ChangeRecordSchema),
  nextCursor: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});

/** Pull response payload type. */
export type PullResponse = z.infer<typeof PullResponseSchema>;

/** Response body schema for GET /api/sync/snapshot. */
export const SnapshotResponseSchema = z.object({
  snapshotSeq: z.number().int().nonnegative(),
  changes: z.array(ChangeRecordSchema),
});

/** Snapshot response payload type. */
export type SnapshotResponse = z.infer<typeof SnapshotResponseSchema>;

/** Request schema for POST /api/auth/sign-up. */
export const AuthSignUpSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(100).optional(),
});

/** Request schema for POST /api/auth/sign-in. */
export const AuthSignInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

/** Request schema for POST /api/auth/forgot-password. */
export const AuthForgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

/** Request schema for POST /api/auth/reset-password. */
export const AuthResetPasswordSchema = z.object({
  token: z.string().trim().min(1).max(512),
  newPassword: z.string().min(8).max(128),
});

/** Request schema for POST /api/devices. */
export const RegisterDeviceSchema = z.object({
  deviceId: UuidSchema,
  name: z.string().trim().min(1).max(100),
  platform: z.enum(['desktop', 'mobile', 'web', 'unknown']).default('unknown'),
});

/** Standard API error payload matching docs/SYNC_AND_API.md. */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
