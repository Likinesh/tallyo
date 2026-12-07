import { diffDays, getMonthRange, parseLocalDate, shiftMonthKey, toMonthKey } from './dates.js';
import { calculateAccountBalance } from './ledger.js';
import { addMoney, subtractMoney } from './money.js';
import { collectDueRecurringOccurrences } from './recurring.js';
import type { Account, RecurringRule, Transaction } from './types.js';

/** Month-end cashflow forecast and safe-to-spend breakdown (FR-15). */
export interface MonthForecast {
  month: string;
  currentBalanceMinor: number;
  upcomingRecurringNetMinor: number;
  daysRemainingInMonth: number;
  averageDailyVariableSpendMinor: number;
  safeToSpendTodayMinor: number;
  projectedEndBalanceMinor: number;
  projectedRangeMinor: {
    low: number;
    high: number;
  };
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const loVal = sorted[lower] ?? 0;
  const hiVal = sorted[upper] ?? loVal;
  if (lower === upper) return loVal;
  return loVal + (hiVal - loVal) * (index - lower);
}

/** Calculate month-end balance forecast and daily safe-to-spend from pure ledger math. */
export function calculateMonthForecast(params: {
  today: string;
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  recurringRules: readonly RecurringRule[];
}): MonthForecast {
  const todayParts = parseLocalDate(params.today);
  const month = toMonthKey(params.today);
  const { end: monthEnd } = getMonthRange(month);
  const daysRemainingInMonth = Math.max(0, diffDays(params.today, monthEnd));

  // Current liquid balance across non-loan active accounts
  let currentBalanceMinor = 0;
  for (const acc of params.accounts) {
    if (acc.deletedAt !== null || acc.archived || acc.type === 'loan') continue;
    currentBalanceMinor = addMoney(
      currentBalanceMinor,
      calculateAccountBalance(acc, params.transactions),
    );
  }

  // Project remaining recurring items between today and monthEnd
  let upcomingRecurringNetMinor = 0;
  for (const rule of params.recurringRules) {
    if (rule.deletedAt !== null) continue;
    const { dueDates } = collectDueRecurringOccurrences(rule, monthEnd, params.transactions);
    for (const d of dueDates) {
      if (d >= params.today && d <= monthEnd) {
        upcomingRecurringNetMinor = addMoney(upcomingRecurringNetMinor, rule.template.amountMinor);
      }
    }
  }

  // Trailing 3 months variable spend (excluding transfers & recurring, plus >95th percentile outliers)
  const startMonth = shiftMonthKey(month, -3);
  const { start: windowStart } = getMonthRange(startMonth);
  const { end: prevMonthEnd } = getMonthRange(shiftMonthKey(month, -1));
  const windowDays = Math.max(1, diffDays(windowStart, prevMonthEnd) + 1);

  const variableTxAmounts: number[] = [];
  const dailyTotals = new Map<string, number>();

  for (const tx of params.transactions) {
    if (tx.deletedAt !== null) continue;
    if (tx.transferGroupId !== null || tx.recurringRuleId !== null) continue;
    if (tx.amountMinor >= 0) continue;
    if (tx.occurredOn < windowStart || tx.occurredOn > prevMonthEnd) continue;
    const absAmt = Math.abs(tx.amountMinor);
    variableTxAmounts.push(absAmt);
  }

  const sortedTx = [...variableTxAmounts].sort((a, b) => a - b);
  const p95Threshold = sortedTx.length >= 10 ? percentile(sortedTx, 0.95) : Number.MAX_SAFE_INTEGER;

  for (const tx of params.transactions) {
    if (tx.deletedAt !== null) continue;
    if (tx.transferGroupId !== null || tx.recurringRuleId !== null) continue;
    if (tx.amountMinor >= 0) continue;
    if (tx.occurredOn < windowStart || tx.occurredOn > prevMonthEnd) continue;
    const absAmt = Math.abs(tx.amountMinor);
    if (absAmt > p95Threshold) continue;
    dailyTotals.set(tx.occurredOn, (dailyTotals.get(tx.occurredOn) ?? 0) + absAmt);
  }

  let totalFilteredSpend = 0;
  const activeDayValues: number[] = [];
  for (const val of dailyTotals.values()) {
    totalFilteredSpend = addMoney(totalFilteredSpend, val);
    activeDayValues.push(val);
  }

  const averageDailyVariableSpendMinor = Math.round(totalFilteredSpend / windowDays);
  const sortedDays = [...activeDayValues].sort((a, b) => a - b);
  // Pad inactive days with 0 for realistic daily percentile distribution
  const zeroDaysCount = Math.max(0, windowDays - sortedDays.length);
  const fullDistribution = [...Array.from({ length: zeroDaysCount }, () => 0), ...sortedDays];
  const p25Daily = Math.round(percentile(fullDistribution, 0.25));
  const p75Daily = Math.round(percentile(fullDistribution, 0.75));

  const expectedRemainingVariable = averageDailyVariableSpendMinor * daysRemainingInMonth;
  const safeToSpendTodayMinor = subtractMoney(
    addMoney(currentBalanceMinor, upcomingRecurringNetMinor),
    expectedRemainingVariable,
  );

  // Remaining days projected balance range (higher daily spend -> lower end balance)
  const projectedEndBalanceMinor = safeToSpendTodayMinor;
  const projectedLow = subtractMoney(
    addMoney(currentBalanceMinor, upcomingRecurringNetMinor),
    p75Daily * daysRemainingInMonth,
  );
  const projectedHigh = subtractMoney(
    addMoney(currentBalanceMinor, upcomingRecurringNetMinor),
    p25Daily * daysRemainingInMonth,
  );

  void todayParts;
  return {
    month,
    currentBalanceMinor,
    upcomingRecurringNetMinor,
    daysRemainingInMonth,
    averageDailyVariableSpendMinor,
    safeToSpendTodayMinor,
    projectedEndBalanceMinor,
    projectedRangeMinor: {
      low: Math.min(projectedLow, projectedEndBalanceMinor),
      high: Math.max(projectedHigh, projectedEndBalanceMinor),
    },
  };
}
