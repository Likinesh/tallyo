import { addDays, addMonths, addYears, compareLocalDates, parseLocalDate } from './dates.js';
import { ValidationError } from './errors.js';
import type { RecurringFrequency, RecurringRule, Transaction } from './types.js';

/** Advance a YYYY-MM-DD date by one recurring interval. */
export function advanceRecurringDate(
  date: string,
  frequency: RecurringFrequency,
  intervalN: number,
): string {
  parseLocalDate(date);
  if (!Number.isInteger(intervalN) || intervalN <= 0) {
    throw new ValidationError(`Recurring intervalN must be a positive integer: ${intervalN}`);
  }
  switch (frequency) {
    case 'daily':
      return addDays(date, intervalN);
    case 'weekly':
      return addDays(date, intervalN * 7);
    case 'monthly':
      return addMonths(date, intervalN);
    case 'yearly':
      return addYears(date, intervalN);
  }
}

/** Due occurrence collection result for a single recurring rule. */
export interface DueRecurringCollection {
  dueDates: string[];
  nextDueOn: string;
}

/** Collect all due occurrence dates up to upToDate without duplicating existing transactions. */
export function collectDueRecurringOccurrences(
  rule: RecurringRule,
  upToDate: string,
  existingTransactions: readonly Pick<
    Transaction,
    'recurringRuleId' | 'occurredOn' | 'deletedAt'
  >[],
  maxOccurrences = 1000,
): DueRecurringCollection {
  parseLocalDate(upToDate);
  parseLocalDate(rule.nextDueOn);
  if (rule.endsOn !== null) {
    parseLocalDate(rule.endsOn);
  }

  if (rule.deletedAt !== null) {
    return { dueDates: [], nextDueOn: rule.nextDueOn };
  }

  const existingDates = new Set<string>();
  for (const tx of existingTransactions) {
    if (tx.deletedAt === null && tx.recurringRuleId === rule.id) {
      existingDates.add(tx.occurredOn);
    }
  }

  const effectiveCeiling =
    rule.endsOn !== null && compareLocalDates(rule.endsOn, upToDate) < 0 ? rule.endsOn : upToDate;

  const dueDates: string[] = [];
  let cursor = rule.nextDueOn;
  let guard = 0;

  while (compareLocalDates(cursor, effectiveCeiling) <= 0 && guard < maxOccurrences) {
    if (!existingDates.has(cursor)) {
      dueDates.push(cursor);
    }
    cursor = advanceRecurringDate(cursor, rule.frequency, rule.intervalN);
    guard++;
  }

  return {
    dueDates,
    nextDueOn: cursor,
  };
}
