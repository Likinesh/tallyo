import { z } from 'zod';
import type { Account, RecurringRule, Transaction } from './types.js';

/** Evaluation of Monthly Close readiness and lock state (F-09). */
export interface MonthCloseStatus {
  month: string;
  uncategorizedCount: number;
  pendingRecurringCount: number;
  accountsCount: number;
  summaryReviewed: boolean;
  locked: boolean;
  readyToLock: boolean;
}

const LockedMonthsSchema = z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).max(120);

/** Parse JSON array of locked YYYY-MM months stored in local settings. */
export function parseLockedMonthsJson(raw: string | undefined | null): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const validated = LockedMonthsSchema.safeParse(parsedJson);
    return validated.success ? validated.data : [];
  } catch {
    return [];
  }
}

/** Serialize locked YYYY-MM month list to JSON. */
export function serializeLockedMonthsJson(months: readonly string[]): string {
  return JSON.stringify([...new Set(months)].slice(0, 120));
}

/** Toggle lock status for a YYYY-MM calendar month. */
export function toggleLockedMonth(months: readonly string[], month: string): string[] {
  return months.includes(month) ? months.filter((m) => m !== month) : [...months, month];
}

/** Return true if a YYYY-MM-DD transaction date falls inside any locked month. */
export function isDateInLockedMonth(occurredOn: string, lockedMonths: readonly string[]): boolean {
  const month = occurredOn.slice(0, 7);
  return lockedMonths.includes(month);
}

/** Evaluate Month Close checklist criteria for the selected month. */
export function evaluateMonthCloseChecklist(input: {
  month: string;
  transactions: readonly Transaction[];
  recurringRules: readonly RecurringRule[];
  accounts: readonly Account[];
  summaryReviewedMonths: readonly string[];
  lockedMonths: readonly string[];
  today: string;
}): MonthCloseStatus {
  const uncategorizedCount = input.transactions.filter(
    (tx) =>
      !tx.deletedAt &&
      !tx.transferGroupId &&
      tx.occurredOn.startsWith(`${input.month}-`) &&
      !tx.categoryId,
  ).length;

  const dueCutoff = input.today.startsWith(`${input.month}-`) ? input.today : `${input.month}-31`;
  const pendingRecurringCount = input.recurringRules.filter(
    (r) => !r.deletedAt && r.nextDueOn <= dueCutoff && r.nextDueOn.startsWith(`${input.month}-`),
  ).length;

  const activeAccountsCount = input.accounts.filter((a) => !a.deletedAt && !a.archived).length;
  const summaryReviewed = input.summaryReviewedMonths.includes(input.month);
  const locked = input.lockedMonths.includes(input.month);

  return {
    month: input.month,
    uncategorizedCount,
    pendingRecurringCount,
    accountsCount: activeAccountsCount,
    summaryReviewed,
    locked,
    readyToLock:
      uncategorizedCount === 0 &&
      pendingRecurringCount === 0 &&
      activeAccountsCount > 0 &&
      summaryReviewed,
  };
}
