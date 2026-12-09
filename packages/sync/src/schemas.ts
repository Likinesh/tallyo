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

/** Synced table names matching docs/DATA_MODEL.md and docs/SYNC_AND_API.md. */
export const SyncedTableSchema = z.enum([
  'accounts',
  'categories',
  'transactions',
  'tags',
  'transaction_tags',
  'budgets',
  'recurring_rules',
  'goals',
  'merchant_rules',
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
      recurringRuleId: UuidSchema.nullable().default(null),
      source: TransactionSourceSchema.default('manual'),
      aiCategoryConfidence: z.number().min(0).max(1).nullable().default(null),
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
