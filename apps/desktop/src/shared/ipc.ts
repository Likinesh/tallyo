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
} from '@tallyo/core';

/** Allow-listed Electron IPC channel names (contextIsolation + zero raw SQL exposure). */
export const IPC_CHANNELS = {
  ACCOUNTS_LIST: 'tallyo:accounts:list',
  ACCOUNTS_CREATE: 'tallyo:accounts:create',
  ACCOUNTS_UPDATE: 'tallyo:accounts:update',
  ACCOUNTS_DELETE: 'tallyo:accounts:delete',
  CATEGORIES_LIST: 'tallyo:categories:list',
  CATEGORIES_CREATE: 'tallyo:categories:create',
  CATEGORIES_DELETE: 'tallyo:categories:delete',
  TX_SEARCH: 'tallyo:transactions:search',
  TX_CREATE: 'tallyo:transactions:create',
  TX_UPDATE: 'tallyo:transactions:update',
  TX_DELETE: 'tallyo:transactions:delete',
  TX_BULK_CATEGORY: 'tallyo:transactions:bulkUpdateCategory',
  TX_BULK_DELETE: 'tallyo:transactions:bulkSoftDelete',
  TX_LIST_TRASH: 'tallyo:transactions:listTrash',
  TX_RESTORE: 'tallyo:transactions:restore',
  TX_PERMANENT_DELETE: 'tallyo:transactions:permanentDelete',
  TX_CREATE_TRANSFER: 'tallyo:transactions:createTransfer',
  TX_EXPORT_CSV: 'tallyo:transactions:exportCsv',
  TX_PREVIEW_CSV: 'tallyo:transactions:previewCsv',
  TX_PREVIEW_CSV_CUSTOM: 'tallyo:transactions:previewCsvCustom',
  TX_IMPORT_CSV: 'tallyo:transactions:importCsv',
  TX_IMPORT_CSV_CUSTOM: 'tallyo:transactions:importCsvCustom',
  RECEIPT_ATTACH: 'tallyo:receipts:attach',
  RECEIPT_GET: 'tallyo:receipts:get',
  RECEIPT_REMOVE: 'tallyo:receipts:remove',
  RECEIPT_LIST_ALL: 'tallyo:receipts:listAll',
  SPLITS_CREATE: 'tallyo:splits:create',
  SPLITS_GET: 'tallyo:splits:getById',
  MERCHANT_RULES_LIST: 'tallyo:merchantRules:list',
  MERCHANT_RULES_UPSERT: 'tallyo:merchantRules:upsert',
  MERCHANT_RULES_UPDATE: 'tallyo:merchantRules:update',
  MERCHANT_RULES_DELETE: 'tallyo:merchantRules:softDelete',
  MERCHANT_RULES_APPLY: 'tallyo:merchantRules:applyToPast',
  ACTIVITY_RECENT: 'tallyo:activity:listRecent',
  BUDGETS_PROGRESS: 'tallyo:budgets:progress',
  BUDGETS_UPSERT: 'tallyo:budgets:upsert',
  BUDGETS_DELETE: 'tallyo:budgets:delete',
  RECURRING_LIST: 'tallyo:recurring:list',
  RECURRING_CREATE: 'tallyo:recurring:create',
  RECURRING_UPDATE: 'tallyo:recurring:update',
  RECURRING_DELETE: 'tallyo:recurring:delete',
  RECURRING_GENERATE: 'tallyo:recurring:generateDue',
  GOALS_LIST: 'tallyo:goals:listWithProgress',
  GOALS_CREATE: 'tallyo:goals:create',
  GOALS_UPDATE: 'tallyo:goals:update',
  GOALS_CONTRIBUTE: 'tallyo:goals:contribute',
  GOALS_DELETE: 'tallyo:goals:delete',
  REPORTS_DASHBOARD: 'tallyo:reports:dashboard',
  REPORTS_CANVAS: 'tallyo:reports:canvas',
  REPORTS_CASHFLOW: 'tallyo:reports:cashflow',
  REPORTS_CALENDAR: 'tallyo:reports:calendar',
  HOUSING_AGREEMENTS_LIST: 'tallyo:housing:agreements:list',
  HOUSING_AGREEMENT_CREATE: 'tallyo:housing:agreements:create',
  HOUSING_AGREEMENT_UPDATE: 'tallyo:housing:agreements:update',
  HOUSING_AGREEMENT_DELETE: 'tallyo:housing:agreements:delete',
  HOUSING_IMPORT_PRESETS: 'tallyo:housing:agreements:importPresets',
  HOUSING_CHARGES_LIST: 'tallyo:housing:charges:list',
  HOUSING_CHARGE_CREATE: 'tallyo:housing:charges:create',
  HOUSING_CHARGE_UPDATE: 'tallyo:housing:charges:update',
  HOUSING_CHARGE_DELETE: 'tallyo:housing:charges:delete',
  HOUSING_METER_READINGS_LIST: 'tallyo:housing:meterReadings:list',
  HOUSING_METER_READING_RECORD: 'tallyo:housing:meterReadings:record',
  HOUSING_BILLS_LIST: 'tallyo:housing:bills:list',
  HOUSING_BILL_CREATE: 'tallyo:housing:bills:create',
  HOUSING_BILL_UPDATE: 'tallyo:housing:bills:update',
  HOUSING_BILL_DELETE: 'tallyo:housing:bills:delete',
  HOUSING_BILL_ITEMS_LIST: 'tallyo:housing:billItems:list',
  HOUSING_BILL_ITEMS_REPLACE: 'tallyo:housing:billItems:replace',
  HOUSING_BILL_ISSUE: 'tallyo:housing:bills:issue',
  HOUSING_PAYMENTS_LIST: 'tallyo:housing:payments:list',
  HOUSING_PAYMENT_CREATE: 'tallyo:housing:payments:create',
  HOUSING_PAYMENT_ALLOCATE: 'tallyo:housing:payments:allocate',
  HOUSING_DEPOSITS_LIST: 'tallyo:housing:deposits:list',
  HOUSING_DEPOSIT_CREATE: 'tallyo:housing:deposits:create',
  HOUSING_DEPOSIT_DELETE: 'tallyo:housing:deposits:delete',
  HOUSING_PREPAID_RENT_APPLY: 'tallyo:housing:prepaidRent:apply',
  MIGRATION_PREVIEW: 'tallyo:migration:previewLegacy',
  MIGRATION_APPLY: 'tallyo:migration:applyLegacy',
  MIGRATION_HOUSING_RECONCILIATION: 'tallyo:migration:housingReconciliation',
  AI_SUGGEST_CATEGORY: 'tallyo:ai:suggestCategory',
  AI_PARSE_NL: 'tallyo:ai:parseNl',
  AI_MONTHLY_SUMMARY: 'tallyo:ai:monthlySummary',
  AI_CHAT: 'tallyo:ai:chat',
  AI_OCR_RECEIPT: 'tallyo:ai:ocrReceipt',
  AI_PARSE_SMS: 'tallyo:ai:parseSmsAlert',
  SETTINGS_GET_ALL: 'tallyo:settings:getAll',
  SETTINGS_SET: 'tallyo:settings:set',
  LOCAL_DATA_CLEAR: 'tallyo:local-data:clear',
  SYNC_STATUS: 'tallyo:sync:status',
  SYNC_NOW: 'tallyo:sync:now',
  SYNC_DISMISS_WARNINGS: 'tallyo:sync:dismissWarnings',
  BACKUP_EXPORT: 'tallyo:backup:export',
  BACKUP_VERIFY: 'tallyo:backup:verify',
  BACKUP_RESTORE: 'tallyo:backup:restore',
  BACKUP_PICK_FOLDER: 'tallyo:backup:pickScheduledFolder',
  BACKUP_RUN_SCHEDULED: 'tallyo:backup:runScheduledNow',
  BACKUP_SCHEDULE_SESSION: 'tallyo:backup:scheduleForSession',
  BACKUP_SCHEDULE_STATUS: 'tallyo:backup:scheduleStatus',
  AUTH_GET_STATE: 'tallyo:auth:getState',
  AUTH_SIGN_UP: 'tallyo:auth:signUp',
  AUTH_SIGN_IN: 'tallyo:auth:signIn',
  AUTH_SIGN_OUT: 'tallyo:auth:signOut',
  AUTH_FORGOT_PASSWORD: 'tallyo:auth:forgotPassword',
  AUTH_RESET_PASSWORD: 'tallyo:auth:resetPassword',
  AUTH_DEVICES_LIST: 'tallyo:auth:listDevices',
  AUTH_DEVICE_RENAME: 'tallyo:auth:renameDevice',
  AUTH_DEVICE_REVOKE: 'tallyo:auth:revokeDevice',
  AUTH_SIGN_OUT_EVERYWHERE: 'tallyo:auth:signOutEverywhere',
  AUTH_PAIRING_CREATE: 'tallyo:auth:pairingCreate',
  AUTH_PAIRING_VERIFY: 'tallyo:auth:pairingVerify',
  NOTIFICATION_SHOW: 'tallyo:notification:show',
  ON_OPEN_QUICK_ADD: 'tallyo:ui:openQuickAdd',
  ON_SYSTEM_LOCK: 'tallyo:ui:systemLock',
  APP_LOCK_STATE: 'tallyo:app:lockState',
} as const;

/** Bounds structured-clone input size before any IPC handler receives it. */
export const IpcArgumentsSchema = z.array(z.unknown()).max(12);

/** Reject pathological payloads before channel-specific validation or repository work. */
export function assertBoundedIpcArguments(rawArgs: unknown[]): void {
  const args = IpcArgumentsSchema.parse(rawArgs);
  let totalCharacters = 0;
  const visit = (value: unknown, depth: number): void => {
    if (depth > 12) throw new Error('IPC payload is too deeply nested.');
    if (typeof value === 'string') {
      totalCharacters += value.length;
      if (value.length > 12_000_000 || totalCharacters > 16_000_000) {
        throw new Error('IPC payload exceeds the permitted size.');
      }
      return;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error('IPC numeric values must be finite.');
    }
    if (Array.isArray(value)) {
      if (value.length > 10_000) throw new Error('IPC arrays exceed the permitted item count.');
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (value && typeof value === 'object') {
      const entries = Object.entries(value);
      if (entries.length > 500) throw new Error('IPC objects exceed the permitted field count.');
      for (const [key, item] of entries) {
        totalCharacters += key.length;
        visit(item, depth + 1);
      }
    }
  };
  visit(args, 0);
}

/** Zod schema validating CSV import IPC arguments. */
export const ImportCsvArgsSchema = z.object({
  csvText: z.string().min(1).max(10_000_000),
  preset: z.enum(['tallyo', 'hdfc', 'icici', 'sbi', 'upi']),
  accountId: z.string().min(1),
});

/** Zod schema validating custom column-mapping CSV import IPC arguments. */
export const ImportCsvCustomArgsSchema = z.object({
  csvText: z.string().min(1).max(10_000_000),
  mapping: z.object({
    name: z.string().min(1),
    dateColumn: z.string().min(1),
    dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'MM/DD/YYYY']),
    amountColumn: z.string().optional(),
    debitColumn: z.string().optional(),
    creditColumn: z.string().optional(),
    typeColumn: z.string().optional(),
    merchantColumn: z.string().optional(),
    noteColumn: z.string().optional(),
    accountColumn: z.string().optional(),
    categoryColumn: z.string().optional(),
    currencyColumn: z.string().optional(),
  }),
  accountId: z.string().min(1),
});

/** Payload for a local OS notification; text is bounded and contains no transaction data. */
export const LocalNotificationSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(160),
});

export const ReceiptAttachSchema = z.object({
  transactionId: z.string().min(1).max(100),
  imageBytesBase64: z.string().min(1).max(12_000_000),
  extractedText: z.string().max(20_000).nullable().optional(),
});

const IpcIdSchema = z.string().trim().min(1).max(100);
const IpcTextSchema = z.string().trim().max(20_000);
const IpcPassphraseSchema = z.string().min(8).max(512);
const IpcMonthSchema = z.union([MonthKeySchema, z.literal('ALL')]);
const IpcDateSchema = LocalDateSchema;
const IpcStrictObject = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict();

const AccountCreateSchema = IpcStrictObject({
  id: IpcIdSchema.optional(),
  name: z.string().trim().min(1).max(100),
  type: AccountTypeSchema,
  currency: CurrencyCodeSchema.optional(),
  openingBalanceMinor: MinorUnitsSchema.optional(),
  archived: z.boolean().optional(),
});
const AccountUpdateSchema = IpcStrictObject({
  name: z.string().trim().min(1).max(100).optional(),
  type: AccountTypeSchema.optional(),
  currency: CurrencyCodeSchema.optional(),
  openingBalanceMinor: MinorUnitsSchema.optional(),
  archived: z.boolean().optional(),
});
const CategoryCreateSchema = IpcStrictObject({
  id: IpcIdSchema.optional(),
  name: z.string().trim().min(1).max(80),
  parentId: IpcIdSchema.nullable().optional(),
  kind: CategoryKindSchema,
  icon: z.string().max(40).nullable().optional(),
  color: z.string().max(20).nullable().optional(),
});
const TransactionCreateSchema = IpcStrictObject({
  id: IpcIdSchema.optional(),
  accountId: IpcIdSchema,
  categoryId: IpcIdSchema.nullable().optional(),
  amountMinor: MinorUnitsSchema,
  currency: CurrencyCodeSchema.optional(),
  occurredOn: IpcDateSchema,
  merchant: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  transferGroupId: IpcIdSchema.nullable().optional(),
  recurringRuleId: IpcIdSchema.nullable().optional(),
  source: TransactionSourceSchema.optional(),
  aiCategoryConfidence: z.number().min(0).max(1).nullable().optional(),
  tagIds: z.array(IpcIdSchema).max(100).optional(),
});
const TransactionUpdateSchema = TransactionCreateSchema.partial().omit({ id: true });
const TransferCreateSchema = IpcStrictObject({
  fromAccountId: IpcIdSchema,
  toAccountId: IpcIdSchema,
  amountMinor: MinorUnitsSchema.positive(),
  currency: CurrencyCodeSchema.optional(),
  occurredOn: IpcDateSchema,
  note: z.string().trim().max(1000).nullable().optional(),
});
const SearchFilterSchema = IpcStrictObject({
  text: z.string().trim().max(120).optional(),
  fromDate: IpcDateSchema.optional(),
  toDate: IpcDateSchema.optional(),
  categoryId: IpcIdSchema.optional(),
  accountId: IpcIdSchema.optional(),
  minAmountMinor: MinorUnitsSchema.optional(),
  maxAmountMinor: MinorUnitsSchema.optional(),
  absMinAmountMinor: MinorUnitsSchema.nonnegative().optional(),
  uncategorizedOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(200).optional(),
  offset: z.number().int().min(0).max(1_000_000).optional(),
});
const MerchantRuleSchema = IpcStrictObject({
  pattern: z.string().trim().min(1).max(150),
  categoryId: IpcIdSchema,
});
const MerchantRuleUpdateSchema = MerchantRuleSchema.partial().extend({
  hits: z.number().int().min(1).optional(),
});
const BudgetSchema = IpcStrictObject({
  id: IpcIdSchema.optional(),
  categoryId: IpcIdSchema,
  month: MonthKeySchema,
  limitMinor: MinorUnitsSchema.nonnegative(),
  rollover: z.boolean().optional(),
});
const RecurringSchema = IpcStrictObject({
  id: IpcIdSchema.optional(),
  template: IpcStrictObject({
    accountId: IpcIdSchema,
    categoryId: IpcIdSchema.nullable().optional(),
    amountMinor: MinorUnitsSchema,
    currency: CurrencyCodeSchema.optional(),
    merchant: z.string().trim().max(200).nullable().optional(),
    note: z.string().trim().max(1000).nullable().optional(),
  }),
  frequency: RecurringFrequencySchema,
  intervalN: z.number().int().positive().max(365).optional(),
  nextDueOn: IpcDateSchema,
  endsOn: IpcDateSchema.nullable().optional(),
});
export const RecurringUpdatePatchSchema = IpcStrictObject({
  merchant: z.string().trim().max(200).nullable().optional(),
  amountMinor: MinorUnitsSchema.optional(),
  frequency: RecurringFrequencySchema.optional(),
  nextDueOn: IpcDateSchema.optional(),
  endsOn: IpcDateSchema.nullable().optional(),
});
const GoalSchema = IpcStrictObject({
  id: IpcIdSchema.optional(),
  name: z.string().trim().min(1).max(120),
  targetMinor: MinorUnitsSchema.positive(),
  savedMinor: MinorUnitsSchema.nonnegative().optional(),
  dueOn: IpcDateSchema.nullable().optional(),
});
const GoalUpdateSchema = IpcStrictObject({
  name: z.string().trim().min(1).max(120).optional(),
  targetMinor: MinorUnitsSchema.positive().optional(),
  savedMinor: MinorUnitsSchema.nonnegative().optional(),
  dueOn: IpcDateSchema.nullable().optional(),
});
const HousingAgreementSchema = IpcStrictObject({
  propertyName: z.string().trim().min(1).max(160),
  address: z.string().max(500).nullable().optional(),
  occupancyType: z.enum(['rental', 'pg', 'other']),
  status: z.enum(['draft', 'active', 'notice_given', 'vacated', 'closed']).optional(),
  startOn: IpcDateSchema.nullable().optional(),
  endOn: IpcDateSchema.nullable().optional(),
  rentDueDay: z.number().int().min(1).max(28).nullable().optional(),
  billingCycleMode: z
    .enum(['month_end_current_period', 'month_start_previous_utilities', 'custom', 'unconfigured'])
    .optional(),
  billingCycleConfirmed: z.boolean().optional(),
  billingIssueTiming: z.enum(['month_end', 'month_start', 'custom_day']).optional(),
  billingIssueDay: z.number().int().min(1).max(28).nullable().optional(),
  rentPeriodOffsetMonths: z.number().int().min(-120).max(120).optional(),
  meteredPeriodOffsetMonths: z.number().int().min(-120).max(120).optional(),
  defaultDueAfterDays: z.number().int().min(0).max(90).nullable().optional(),
  monthlyRentMinor: MinorUnitsSchema.nonnegative().optional(),
  securityDepositDueMinor: MinorUnitsSchema.nonnegative().optional(),
  currency: CurrencyCodeSchema.optional(),
  notes: z.string().max(2000).nullable().optional(),
});
const HousingChargeSchema = IpcStrictObject({
  agreementId: IpcIdSchema,
  code: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(160),
  pricingMode: z.enum(['fixed', 'metered', 'quantity', 'per_day', 'per_person', 'per_item']),
  unitCode: z.enum(['flat', 'unit', 'kwh', 'litre', 'cylinder', 'day', 'person', 'item', 'month']),
  rateMinor: MinorUnitsSchema.nonnegative(),
  categoryId: IpcIdSchema.nullable().optional(),
  effectiveFrom: IpcDateSchema.nullable().optional(),
  effectiveTo: IpcDateSchema.nullable().optional(),
  servicePeriodOffsetMonths: z.number().int().min(-120).max(120).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export const HousingChargeUpdatePatchSchema = IpcStrictObject({
  name: z.string().trim().min(1).max(160).optional(),
  pricingMode: z
    .enum(['fixed', 'metered', 'quantity', 'per_day', 'per_person', 'per_item'])
    .optional(),
  unitCode: z
    .enum(['flat', 'unit', 'kwh', 'litre', 'cylinder', 'day', 'person', 'item', 'month'])
    .optional(),
  rateMinor: MinorUnitsSchema.nonnegative().optional(),
  effectiveFrom: IpcDateSchema.nullable().optional(),
  effectiveTo: IpcDateSchema.nullable().optional(),
  servicePeriodOffsetMonths: z.number().int().min(-120).max(120).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
const HousingBillInputSchema = IpcStrictObject({
  agreementId: IpcIdSchema,
  billingMonth: MonthKeySchema,
  dueOn: IpcDateSchema.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export const HousingBillUpdatePatchSchema = IpcStrictObject({
  invoiceOn: IpcDateSchema.nullable().optional(),
  dueOn: IpcDateSchema.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
const HousingBillItemSchema = IpcStrictObject({
  chargeDefinitionId: IpcIdSchema.nullable(),
  name: z.string().trim().min(1).max(160),
  pricingMode: z.enum(['fixed', 'metered', 'quantity', 'per_day', 'per_person', 'per_item']),
  unitCode: z.enum(['flat', 'unit', 'kwh', 'litre', 'cylinder', 'day', 'person', 'item', 'month']),
  rateMinor: MinorUnitsSchema.nonnegative(),
  calculatedAmountMinor: MinorUnitsSchema.nonnegative(),
  manualAmountMinor: MinorUnitsSchema.nonnegative().nullable(),
  amountMinor: MinorUnitsSchema.nonnegative(),
  isManualOverride: z.boolean(),
  overrideReason: z.string().max(500).nullable(),
  categoryId: IpcIdSchema.nullable(),
  servicePeriodStart: IpcDateSchema.nullable(),
  servicePeriodEnd: IpcDateSchema.nullable(),
  servicePeriodOffsetMonths: z.number().int().min(-120).max(120).nullable(),
  previousReadingMilli: z.number().int().nonnegative().nullable(),
  currentReadingMilli: z.number().int().nonnegative().nullable(),
  quantityMilli: z.number().int().nonnegative().nullable(),
  calculationSnapshotJson: z.string().max(20_000),
});
const HousingPaymentSchema = IpcStrictObject({
  billId: IpcIdSchema,
  paidOn: IpcDateSchema,
  amountMinor: MinorUnitsSchema.positive(),
  paidBy: z.string().max(160).nullable().optional(),
  paymentMethod: z.string().max(80).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  allocation: IpcStrictObject({ billItemId: IpcIdSchema, amountMinor: MinorUnitsSchema.positive() })
    .nullable()
    .optional(),
});
const HousingDepositSchema = IpcStrictObject({
  agreementId: IpcIdSchema,
  depositType: z.enum(['security', 'key', 'utility', 'prepaid_rent', 'other']).optional(),
  dueMinor: MinorUnitsSchema.nonnegative().optional(),
  paidMinor: MinorUnitsSchema.nonnegative().optional(),
  paidOn: IpcDateSchema.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
const HousingPrepaidRentApplySchema = IpcStrictObject({
  depositId: IpcIdSchema,
  billId: IpcIdSchema,
  billItemId: IpcIdSchema,
  amountMinor: MinorUnitsSchema.positive(),
  appliedOn: IpcDateSchema,
});
export const SplitCreateSchema = IpcStrictObject({
  accountId: IpcIdSchema,
  totalMinor: MinorUnitsSchema.refine((n) => n !== 0),
  occurredOn: IpcDateSchema,
  currency: CurrencyCodeSchema.optional(),
  merchant: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  lines: z
    .array(
      IpcStrictObject({
        categoryId: IpcIdSchema.nullable(),
        amountMinor: MinorUnitsSchema,
        note: z.string().trim().max(1000).nullable().optional(),
      }),
    )
    .min(2)
    .max(50),
});
export const HousingMeterReadingSchema = IpcStrictObject({
  agreementId: IpcIdSchema,
  chargeDefinitionId: IpcIdSchema,
  readingOn: IpcDateSchema,
  readingMilli: z.number().int().nonnegative().safe(),
  note: z.string().max(1000).nullable().optional(),
});
export const HousingPaymentAllocateSchema = IpcStrictObject({
  paymentId: IpcIdSchema,
  billItemId: IpcIdSchema,
  amountMinor: MinorUnitsSchema.positive(),
});
export const MigrationApplyDecisionSchema = z
  .array(IpcStrictObject({ transactionId: IpcIdSchema, categoryId: IpcIdSchema }))
  .min(1)
  .max(500);
const ArgTuple = z.tuple;
const IpcArgumentSchemas: Partial<
  Record<(typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS], z.ZodType>
> = {
  [IPC_CHANNELS.CATEGORIES_LIST]: ArgTuple([]),
  [IPC_CHANNELS.ACCOUNTS_LIST]: ArgTuple([z.boolean().optional()]),
  [IPC_CHANNELS.ACCOUNTS_CREATE]: ArgTuple([AccountCreateSchema]),
  [IPC_CHANNELS.ACCOUNTS_UPDATE]: ArgTuple([IpcIdSchema, AccountUpdateSchema]),
  [IPC_CHANNELS.ACCOUNTS_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.CATEGORIES_CREATE]: ArgTuple([CategoryCreateSchema]),
  [IPC_CHANNELS.CATEGORIES_DELETE]: ArgTuple([IpcIdSchema, IpcIdSchema.optional()]),
  [IPC_CHANNELS.TX_SEARCH]: ArgTuple([SearchFilterSchema]),
  [IPC_CHANNELS.TX_CREATE]: ArgTuple([TransactionCreateSchema]),
  [IPC_CHANNELS.TX_UPDATE]: ArgTuple([IpcIdSchema, TransactionUpdateSchema]),
  [IPC_CHANNELS.TX_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.TX_BULK_CATEGORY]: ArgTuple([
    z.array(IpcIdSchema).min(1).max(500),
    IpcIdSchema.nullable(),
  ]),
  [IPC_CHANNELS.TX_BULK_DELETE]: ArgTuple([z.array(IpcIdSchema).min(1).max(500)]),
  [IPC_CHANNELS.TX_LIST_TRASH]: ArgTuple([z.number().int().min(1).max(500).optional()]),
  [IPC_CHANNELS.TX_RESTORE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.TX_PERMANENT_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.TX_CREATE_TRANSFER]: ArgTuple([TransferCreateSchema]),
  [IPC_CHANNELS.TX_EXPORT_CSV]: ArgTuple([]),
  [IPC_CHANNELS.TX_PREVIEW_CSV]: ArgTuple([ImportCsvArgsSchema]),
  [IPC_CHANNELS.TX_PREVIEW_CSV_CUSTOM]: ArgTuple([ImportCsvCustomArgsSchema]),
  [IPC_CHANNELS.TX_IMPORT_CSV]: ArgTuple([ImportCsvArgsSchema]),
  [IPC_CHANNELS.TX_IMPORT_CSV_CUSTOM]: ArgTuple([ImportCsvCustomArgsSchema]),
  [IPC_CHANNELS.RECEIPT_ATTACH]: ArgTuple([ReceiptAttachSchema]),
  [IPC_CHANNELS.RECEIPT_GET]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.RECEIPT_REMOVE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.RECEIPT_LIST_ALL]: ArgTuple([z.number().int().min(1).max(500).optional()]),
  [IPC_CHANNELS.SPLITS_CREATE]: ArgTuple([SplitCreateSchema]),
  [IPC_CHANNELS.SPLITS_GET]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.MERCHANT_RULES_LIST]: ArgTuple([]),
  [IPC_CHANNELS.MERCHANT_RULES_UPSERT]: ArgTuple([MerchantRuleSchema]),
  [IPC_CHANNELS.MERCHANT_RULES_UPDATE]: ArgTuple([IpcIdSchema, MerchantRuleUpdateSchema]),
  [IPC_CHANNELS.MERCHANT_RULES_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.MERCHANT_RULES_APPLY]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.ACTIVITY_RECENT]: ArgTuple([z.number().int().min(1).max(365).optional()]),
  [IPC_CHANNELS.BUDGETS_PROGRESS]: ArgTuple([MonthKeySchema]),
  [IPC_CHANNELS.BUDGETS_UPSERT]: ArgTuple([BudgetSchema]),
  [IPC_CHANNELS.BUDGETS_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.RECURRING_CREATE]: ArgTuple([RecurringSchema]),
  [IPC_CHANNELS.RECURRING_UPDATE]: ArgTuple([IpcIdSchema, RecurringUpdatePatchSchema]),
  [IPC_CHANNELS.RECURRING_LIST]: ArgTuple([]),
  [IPC_CHANNELS.RECURRING_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.RECURRING_GENERATE]: ArgTuple([IpcDateSchema.optional()]),
  [IPC_CHANNELS.GOALS_CREATE]: ArgTuple([GoalSchema]),
  [IPC_CHANNELS.GOALS_UPDATE]: ArgTuple([IpcIdSchema, GoalUpdateSchema]),
  [IPC_CHANNELS.GOALS_LIST]: ArgTuple([]),
  [IPC_CHANNELS.GOALS_CONTRIBUTE]: ArgTuple([IpcIdSchema, MinorUnitsSchema]),
  [IPC_CHANNELS.GOALS_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.REPORTS_DASHBOARD]: ArgTuple([MonthKeySchema]),
  [IPC_CHANNELS.REPORTS_CANVAS]: ArgTuple([IpcMonthSchema.optional()]),
  [IPC_CHANNELS.REPORTS_CASHFLOW]: ArgTuple([MonthKeySchema]),
  [IPC_CHANNELS.REPORTS_CALENDAR]: ArgTuple([MonthKeySchema]),
  [IPC_CHANNELS.HOUSING_AGREEMENTS_LIST]: ArgTuple([]),
  [IPC_CHANNELS.HOUSING_AGREEMENT_CREATE]: ArgTuple([HousingAgreementSchema]),
  [IPC_CHANNELS.HOUSING_AGREEMENT_UPDATE]: ArgTuple([IpcIdSchema, HousingAgreementSchema]),
  [IPC_CHANNELS.HOUSING_AGREEMENT_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_IMPORT_PRESETS]: ArgTuple([]),
  [IPC_CHANNELS.HOUSING_CHARGES_LIST]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_CHARGE_CREATE]: ArgTuple([HousingChargeSchema]),
  [IPC_CHANNELS.HOUSING_CHARGE_UPDATE]: ArgTuple([IpcIdSchema, HousingChargeUpdatePatchSchema]),
  [IPC_CHANNELS.HOUSING_CHARGE_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_METER_READINGS_LIST]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_METER_READING_RECORD]: ArgTuple([HousingMeterReadingSchema]),
  [IPC_CHANNELS.HOUSING_BILLS_LIST]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_BILL_CREATE]: ArgTuple([HousingBillInputSchema]),
  [IPC_CHANNELS.HOUSING_BILL_UPDATE]: ArgTuple([IpcIdSchema, HousingBillUpdatePatchSchema]),
  [IPC_CHANNELS.HOUSING_BILL_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_BILL_ITEMS_LIST]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_BILL_ITEMS_REPLACE]: ArgTuple([
    IpcIdSchema,
    z.array(HousingBillItemSchema).max(100),
  ]),
  [IPC_CHANNELS.HOUSING_BILL_ISSUE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_PAYMENTS_LIST]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_PAYMENT_CREATE]: ArgTuple([HousingPaymentSchema]),
  [IPC_CHANNELS.HOUSING_PAYMENT_ALLOCATE]: ArgTuple([HousingPaymentAllocateSchema]),
  [IPC_CHANNELS.HOUSING_DEPOSITS_LIST]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_DEPOSIT_CREATE]: ArgTuple([HousingDepositSchema]),
  [IPC_CHANNELS.HOUSING_DEPOSIT_DELETE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.HOUSING_PREPAID_RENT_APPLY]: ArgTuple([HousingPrepaidRentApplySchema]),
  [IPC_CHANNELS.MIGRATION_PREVIEW]: ArgTuple([]),
  [IPC_CHANNELS.MIGRATION_APPLY]: ArgTuple([MigrationApplyDecisionSchema]),
  [IPC_CHANNELS.MIGRATION_HOUSING_RECONCILIATION]: ArgTuple([]),
  [IPC_CHANNELS.AI_SUGGEST_CATEGORY]: ArgTuple([z.string().trim().max(200), MinorUnitsSchema]),
  [IPC_CHANNELS.AI_PARSE_NL]: ArgTuple([IpcTextSchema.max(2_000)]),
  [IPC_CHANNELS.AI_MONTHLY_SUMMARY]: ArgTuple([MonthKeySchema]),
  [IPC_CHANNELS.AI_CHAT]: ArgTuple([IpcTextSchema.max(4_000)]),
  [IPC_CHANNELS.AI_OCR_RECEIPT]: ArgTuple([z.string().min(1).max(12_000_000)]),
  [IPC_CHANNELS.AI_PARSE_SMS]: ArgTuple([IpcTextSchema.max(10_000)]),
  [IPC_CHANNELS.SETTINGS_SET]: ArgTuple([
    z.string().trim().min(1).max(100),
    z.string().max(20_000),
  ]),
  [IPC_CHANNELS.SETTINGS_GET_ALL]: ArgTuple([]),
  [IPC_CHANNELS.LOCAL_DATA_CLEAR]: ArgTuple([]),
  [IPC_CHANNELS.SYNC_STATUS]: ArgTuple([]),
  [IPC_CHANNELS.SYNC_NOW]: ArgTuple([]),
  [IPC_CHANNELS.SYNC_DISMISS_WARNINGS]: ArgTuple([]),
  [IPC_CHANNELS.BACKUP_EXPORT]: ArgTuple([IpcPassphraseSchema]),
  [IPC_CHANNELS.BACKUP_VERIFY]: ArgTuple([z.string().min(1).max(16_000_000), IpcPassphraseSchema]),
  [IPC_CHANNELS.BACKUP_RESTORE]: ArgTuple([z.string().min(1).max(16_000_000), IpcPassphraseSchema]),
  [IPC_CHANNELS.BACKUP_PICK_FOLDER]: ArgTuple([]),
  [IPC_CHANNELS.BACKUP_RUN_SCHEDULED]: ArgTuple([IpcPassphraseSchema]),
  [IPC_CHANNELS.BACKUP_SCHEDULE_SESSION]: ArgTuple([IpcPassphraseSchema.nullable()]),
  [IPC_CHANNELS.BACKUP_SCHEDULE_STATUS]: ArgTuple([]),
  [IPC_CHANNELS.AUTH_GET_STATE]: ArgTuple([]),
  [IPC_CHANNELS.AUTH_SIGN_UP]: ArgTuple([
    z.string().trim().email().max(320),
    z.string().min(8).max(512),
    z.string().trim().max(120).optional(),
  ]),
  [IPC_CHANNELS.AUTH_SIGN_IN]: ArgTuple([
    z.string().trim().email().max(320),
    z.string().min(1).max(512),
  ]),
  [IPC_CHANNELS.AUTH_SIGN_OUT]: ArgTuple([]),
  [IPC_CHANNELS.AUTH_FORGOT_PASSWORD]: ArgTuple([z.string().trim().email().max(320)]),
  [IPC_CHANNELS.AUTH_RESET_PASSWORD]: ArgTuple([
    z.string().trim().min(1).max(512),
    z.string().min(8).max(512),
  ]),
  [IPC_CHANNELS.AUTH_DEVICES_LIST]: ArgTuple([]),
  [IPC_CHANNELS.AUTH_DEVICE_RENAME]: ArgTuple([IpcIdSchema, z.string().trim().min(1).max(120)]),
  [IPC_CHANNELS.AUTH_DEVICE_REVOKE]: ArgTuple([IpcIdSchema]),
  [IPC_CHANNELS.AUTH_SIGN_OUT_EVERYWHERE]: ArgTuple([]),
  [IPC_CHANNELS.AUTH_PAIRING_CREATE]: ArgTuple([z.string().trim().min(4).max(64)]),
  [IPC_CHANNELS.AUTH_PAIRING_VERIFY]: ArgTuple([
    z.string().min(10).max(4000),
    z.string().trim().min(4).max(64),
  ]),
  [IPC_CHANNELS.NOTIFICATION_SHOW]: ArgTuple([LocalNotificationSchema]),
  [IPC_CHANNELS.APP_LOCK_STATE]: ArgTuple([z.boolean()]),
};

/** Parse and bound arguments for a specific Electron IPC channel before any service call. */
export function parseIpcArguments(channel: string, rawArgs: unknown[]): unknown[] {
  const schema = IpcArgumentSchemas[channel as keyof typeof IpcArgumentSchemas];
  if (!schema) return rawArgs;
  return schema.parse(rawArgs) as unknown[];
}
