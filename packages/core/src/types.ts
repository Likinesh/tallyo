import { z } from 'zod';

/** Default ISO 4217 currency for Tallyo. */
export const DEFAULT_CURRENCY = 'INR';

/** Default BCP 47 locale for Tallyo. */
export const DEFAULT_LOCALE = 'en-IN';

/** Schema for ISO 4217 three-letter currency codes. */
export const CurrencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO 4217 code');

/** Three-letter ISO 4217 currency code. */
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

/** Schema for supported account types. */
export const AccountTypeSchema = z.enum(['cash', 'bank', 'card', 'wallet', 'loan', 'investment']);

/** Supported account type. */
export type AccountType = z.infer<typeof AccountTypeSchema>;

/** Schema for category kinds. */
export const CategoryKindSchema = z.enum(['expense', 'income']);

/** Category kind (expense or income). */
export type CategoryKind = z.infer<typeof CategoryKindSchema>;

/** Schema for transaction entry sources. */
export const TransactionSourceSchema = z.enum(['manual', 'import', 'nl', 'receipt', 'recurring']);

/** Transaction entry source. */
export type TransactionSource = z.infer<typeof TransactionSourceSchema>;

/** Schema for recurring rule frequencies. */
export const RecurringFrequencySchema = z.enum(['daily', 'weekly', 'monthly', 'yearly']);

/** Recurring rule frequency. */
export type RecurringFrequency = z.infer<typeof RecurringFrequencySchema>;

/** Schema for UUID strings. */
export const UuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Invalid UUID');

/** Schema for calendar month keys in YYYY-MM format. */
export const MonthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format');

/** Schema for integer minor units (e.g. paise). */
export const MinorUnitsSchema = z.number().int().safe();

/** Sync metadata present on every synced entity. */
export interface SyncMetadata {
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  version: number;
}

/** Account domain entity. */
export interface Account extends SyncMetadata {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  openingBalanceMinor: number;
  archived: boolean;
}

/** Category domain entity. */
export interface Category extends SyncMetadata {
  id: string;
  name: string;
  parentId: string | null;
  kind: CategoryKind;
  icon: string | null;
  color: string | null;
  isSystem?: boolean;
}

/** Transaction domain entity. */
export interface Transaction extends SyncMetadata {
  id: string;
  accountId: string;
  categoryId: string | null;
  amountMinor: number;
  currency: string;
  occurredOn: string;
  merchant: string | null;
  note: string | null;
  transferGroupId: string | null;
  splitGroupId?: string | null;
  recurringRuleId: string | null;
  source: TransactionSource;
  aiCategoryConfidence: number | null;
}

/** Tag domain entity. */
export interface Tag extends SyncMetadata {
  id: string;
  name: string;
}

/** Budget domain entity. */
export interface Budget extends SyncMetadata {
  id: string;
  categoryId: string;
  month: string;
  limitMinor: number;
  rollover: boolean;
}

/** Template payload stored inside a recurring rule. */
export interface RecurringTemplate {
  accountId: string;
  categoryId: string | null;
  amountMinor: number;
  currency: string;
  merchant: string | null;
  note: string | null;
}

/** Recurring rule domain entity. */
export interface RecurringRule extends SyncMetadata {
  id: string;
  template: RecurringTemplate;
  frequency: RecurringFrequency;
  intervalN: number;
  nextDueOn: string;
  endsOn: string | null;
}

/** Savings goal domain entity. */
export interface Goal extends SyncMetadata {
  id: string;
  name: string;
  targetMinor: number;
  savedMinor: number;
  dueOn: string | null;
}

/** Merchant categorization rule domain entity. */
export interface MerchantRule extends SyncMetadata {
  id: string;
  pattern: string;
  categoryId: string;
  hits: number;
}
