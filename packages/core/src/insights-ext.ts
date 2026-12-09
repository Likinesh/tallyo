import type { BudgetProgress } from './budgets.js';
import { addDays, shiftMonthKey } from './dates.js';
import { formatMoney } from './format.js';
import { parseMoney } from './money.js';
import type { Account, Category, RecurringRule, Transaction } from './types.js';

/** Weekly spend pace digest summary (F-10). */
export interface WeeklyDigestReport {
  thisWeekSpentMinor: number;
  previousWeekSpentMinor: number;
  deltaMinor: number;
  topCategoryName: string | null;
  topCategorySpentMinor: number;
  suggestion: string;
}

/** Median 3-month category budget recommendation (F-12). */
export interface BudgetSuggestionItem {
  categoryId: string;
  categoryName: string;
  suggestedLimitMinor: number;
  monthsSampled: number;
}

/** Local proactive alert or reminder item computed offline (F-15). */
export interface LocalAlertItem {
  id: string;
  kind: 'upcoming_bill' | 'budget_warning' | 'stale_backup' | 'sync_stuck' | 'unusual_spend';
  severity: 'info' | 'warn';
  title: string;
  detail: string;
}

/** Ask Tallyo natural-language search result surfacing the local query tool run (F-11). */
export interface AskTallyoSearchResult {
  toolDescription: string;
  totalMinor: number;
  matches: Transaction[];
  answer: string;
}

/** Local spending trend series for category, weekday, and no-spend analysis (F-14). */
export interface SpendingTrendsReport {
  categorySeries: Array<{
    categoryId: string;
    categoryName: string;
    monthlyMinor: number[];
  }>;
  months: string[];
  weekdayPattern: Array<{ day: string; spentMinor: number }>;
  noSpendStreakDays: number;
}

/** Build local category/month trends, weekday patterns, and the current no-spend streak. */
export function buildSpendingTrends(input: {
  today: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  monthsCount?: number;
}): SpendingTrendsReport {
  const monthsCount = Math.max(1, Math.min(24, Math.trunc(input.monthsCount ?? 6)));
  const months = Array.from({ length: monthsCount }, (_, index) =>
    shiftMonthKey(input.today.slice(0, 7), index - monthsCount + 1),
  );
  const monthIndex = new Map(months.map((month, index) => [month, index]));
  const categories = input.categories.filter((category) => !category.deletedAt);
  const categoryTotals = new Map<string, number[]>(
    categories.map((category) => [category.id, Array.from({ length: monthsCount }, () => 0)]),
  );
  const weekdayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const weekdayTotals = Array.from({ length: 7 }, () => 0);
  const spendDays = new Set<string>();

  for (const tx of input.transactions) {
    if (tx.deletedAt || tx.transferGroupId || tx.amountMinor >= 0 || tx.occurredOn > input.today) {
      continue;
    }
    const spend = Math.abs(tx.amountMinor);
    const date = new Date(`${tx.occurredOn}T00:00:00Z`);
    weekdayTotals[date.getUTCDay()] = (weekdayTotals[date.getUTCDay()] ?? 0) + spend;
    spendDays.add(tx.occurredOn);
    const index = monthIndex.get(tx.occurredOn.slice(0, 7));
    const monthly = tx.categoryId ? categoryTotals.get(tx.categoryId) : undefined;
    if (index !== undefined && monthly) monthly[index] = (monthly[index] ?? 0) + spend;
  }

  let noSpendStreakDays = 0;
  const firstSpendDay = [...spendDays].sort()[0];
  if (firstSpendDay) {
    for (
      let cursor = input.today;
      cursor >= firstSpendDay && !spendDays.has(cursor);
      cursor = addDays(cursor, -1)
    ) {
      noSpendStreakDays += 1;
    }
  }

  return {
    months,
    categorySeries: categories
      .filter((category) => category.kind === 'expense')
      .map((category) => ({
        categoryId: category.id,
        categoryName: category.name,
        monthlyMinor:
          categoryTotals.get(category.id) ?? Array.from({ length: monthsCount }, () => 0),
      })),
    weekdayPattern: weekdayNames.map((day, index) => ({
      day,
      spentMinor: weekdayTotals[index] ?? 0,
    })),
    noSpendStreakDays,
  };
}

function medianOfSorted(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const mid = Math.floor(values.length / 2);
  const midVal = values[mid] ?? 0;
  if (values.length % 2 === 1) return midVal;
  return Math.round(((values[mid - 1] ?? 0) + midVal) / 2);
}

/** Build a 7-day rolling spend comparison digest with one actionable suggestion (F-10). */
export function buildWeeklyDigest(input: {
  today: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
}): WeeklyDigestReport {
  const thisWeekStart = addDays(input.today, -6);
  const prevWeekStart = addDays(input.today, -13);
  const prevWeekEnd = addDays(input.today, -7);

  let thisWeekSpentMinor = 0;
  let previousWeekSpentMinor = 0;
  const byCategory = new Map<string, number>();

  for (const tx of input.transactions) {
    if (tx.deletedAt || tx.transferGroupId || tx.amountMinor >= 0) continue;
    const spend = Math.abs(tx.amountMinor);
    if (tx.occurredOn >= thisWeekStart && tx.occurredOn <= input.today) {
      thisWeekSpentMinor += spend;
      const catKey = tx.categoryId ?? '__uncategorized__';
      byCategory.set(catKey, (byCategory.get(catKey) ?? 0) + spend);
    } else if (tx.occurredOn >= prevWeekStart && tx.occurredOn <= prevWeekEnd) {
      previousWeekSpentMinor += spend;
    }
  }

  const catNameById = new Map(input.categories.map((c) => [c.id, c.name]));
  let topCategoryName: string | null = null;
  let topCategorySpentMinor = 0;
  for (const [catId, total] of byCategory.entries()) {
    if (total > topCategorySpentMinor) {
      topCategorySpentMinor = total;
      topCategoryName =
        catId === '__uncategorized__' ? 'Uncategorized' : (catNameById.get(catId) ?? null);
    }
  }

  const deltaMinor = thisWeekSpentMinor - previousWeekSpentMinor;
  let suggestion = 'Spending pace matches last week.';
  if (deltaMinor > 0 && topCategoryName) {
    suggestion = `Weekly spend rose by ${formatMoney(deltaMinor)}; review ${topCategoryName} expenses or set a tighter weekly target.`;
  } else if (deltaMinor < 0) {
    suggestion = `You spent ${formatMoney(Math.abs(deltaMinor))} less than the prior 7 days.`;
  }

  return {
    thisWeekSpentMinor,
    previousWeekSpentMinor,
    deltaMinor,
    topCategoryName,
    topCategorySpentMinor,
    suggestion,
  };
}

/** Suggest monthly category budgets from the median spend of the prior 3 calendar months (F-12). */
export function suggestMonthlyBudgets(input: {
  targetMonth: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
}): BudgetSuggestionItem[] {
  const priorMonths = [
    shiftMonthKey(input.targetMonth, -1),
    shiftMonthKey(input.targetMonth, -2),
    shiftMonthKey(input.targetMonth, -3),
  ];

  const expenseCategories = input.categories.filter((c) => !c.deletedAt && c.kind === 'expense');
  const results: BudgetSuggestionItem[] = [];

  for (const cat of expenseCategories) {
    const monthlyTotals = priorMonths.map((month) => {
      let total = 0;
      for (const tx of input.transactions) {
        if (
          !tx.deletedAt &&
          !tx.transferGroupId &&
          tx.amountMinor < 0 &&
          tx.categoryId === cat.id &&
          tx.occurredOn.startsWith(`${month}-`)
        ) {
          total += Math.abs(tx.amountMinor);
        }
      }
      return total;
    });

    if (monthlyTotals.every((total) => total === 0)) continue;
    const median = medianOfSorted([...monthlyTotals].sort((a, b) => a - b));
    results.push({
      categoryId: cat.id,
      categoryName: cat.name,
      suggestedLimitMinor: median,
      monthsSampled: monthlyTotals.length,
    });
  }

  return results.sort((a, b) => b.suggestedLimitMinor - a.suggestedLimitMinor);
}

/** Build local offline notification alerts for due bills, budget >=80%, stale backup, and sync delays (F-15). */
export function buildLocalAlerts(input: {
  today: string;
  nowMs: number;
  budgetsProgress: readonly BudgetProgress[];
  recurringRules: readonly RecurringRule[];
  lastBackupAt: string | number | null | undefined;
  pendingSyncCount: number;
  lastSyncedAt: number | null | undefined;
  unusualTransactions?: readonly Transaction[];
}): LocalAlertItem[] {
  const alerts: LocalAlertItem[] = [];
  const upcomingCutoff = addDays(input.today, 3);

  for (const rule of input.recurringRules) {
    if (!rule.deletedAt && rule.nextDueOn <= upcomingCutoff) {
      alerts.push({
        id: `alert-bill-${rule.id}-${rule.nextDueOn}`,
        kind: 'upcoming_bill',
        severity: rule.nextDueOn <= input.today ? 'warn' : 'info',
        title: `Recurring bill due ${rule.nextDueOn}`,
        detail: rule.template.merchant ?? 'Scheduled recurring item due soon.',
      });
    }
  }

  for (const b of input.budgetsProgress) {
    if (b.effectiveLimitMinor <= 0) continue;
    const ratio = b.spentMinor / b.effectiveLimitMinor;
    if (ratio >= 0.8) {
      alerts.push({
        id: `alert-budget-${b.budgetId}`,
        kind: 'budget_warning',
        severity: ratio >= 1 ? 'warn' : 'info',
        title: `Budget at ${Math.round(ratio * 100)}%`,
        detail: `${b.isOverBudget ? 'Exceeded' : 'Approaching'} limit for ${b.month}.`,
      });
    }
  }

  const backupTs = input.lastBackupAt ? Number(input.lastBackupAt) : 0;
  if (!backupTs || input.nowMs - backupTs > 7 * 86_400_000) {
    alerts.push({
      id: `alert-stale-backup-${input.today}`,
      kind: 'stale_backup',
      severity: 'warn',
      title: 'Encrypted backup overdue',
      detail: 'Export an encrypted backup in Settings (> 7 days since last verified backup).',
    });
  }

  if (
    input.pendingSyncCount > 0 &&
    input.lastSyncedAt &&
    input.nowMs - input.lastSyncedAt > 86_400_000
  ) {
    alerts.push({
      id: `alert-sync-stuck-${input.today}`,
      kind: 'sync_stuck',
      severity: 'warn',
      title: 'Sync pending over 24 hours',
      detail: `${input.pendingSyncCount} local changes waiting to sync when signed in and online.`,
    });
  }

  for (const tx of input.unusualTransactions ?? []) {
    if (tx.occurredOn < addDays(input.today, -1) || tx.occurredOn > input.today) continue;
    alerts.push({
      id: `alert-unusual-${tx.id}`,
      kind: 'unusual_spend',
      severity: 'warn',
      title: 'Unusual spending detected',
      detail: 'Review recent activity in Tallyo.',
    });
  }

  return alerts;
}

/** Run local deterministic NL search over transactions and report which query tool filters ran (F-11). */
export function runAskTallyoQuery(input: {
  question: string;
  today: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  accounts: readonly Account[];
}): AskTallyoSearchResult {
  const q = input.question.trim().toLowerCase();
  const daysMatch = /last\s+(\d+)\s+days?/i.exec(q);
  const daysWindow = daysMatch ? Math.min(365, Math.max(1, Number(daysMatch[1]))) : null;
  const fromDate = daysWindow ? addDays(input.today, -(daysWindow - 1)) : null;

  const overMatch = /(?:over|above|>=?)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)/i.exec(q);
  const minRupees = overMatch?.[1] ? Math.abs(parseMoney(overMatch[1])) : null;
  const wantUncat = q.includes('uncategorized');

  const matchedCat = input.categories.find((c) => !c.deletedAt && q.includes(c.name.toLowerCase()));
  const matchedAcc = input.accounts.find((a) => !a.deletedAt && q.includes(a.name.toLowerCase()));

  const stopWords = new Set([
    'last',
    'days',
    'day',
    'spend',
    'spent',
    'show',
    'total',
    'what',
    'how',
    'much',
    'on',
    'in',
    'for',
    'over',
    'above',
    'uncategorized',
  ]);
  const tokens = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w))
    .filter(
      (w) =>
        (!matchedCat || !matchedCat.name.toLowerCase().includes(w)) &&
        (!matchedAcc || !matchedAcc.name.toLowerCase().includes(w)),
    );

  const filtered = input.transactions.filter((tx) => {
    if (tx.deletedAt || tx.transferGroupId) return false;
    if (fromDate && tx.occurredOn < fromDate) return false;
    if (wantUncat && tx.categoryId !== null) return false;
    if (minRupees !== null && Math.abs(tx.amountMinor) < minRupees) return false;
    if (matchedCat && tx.categoryId !== matchedCat.id) return false;
    if (matchedAcc && tx.accountId !== matchedAcc.id) return false;
    if (tokens.length > 0) {
      const hay = `${tx.merchant ?? ''} ${tx.note ?? ''}`.toLowerCase();
      if (!tokens.some((t) => hay.includes(t))) return false;
    }
    return true;
  });

  const toolParts: string[] = [];
  if (matchedCat) toolParts.push(`category='${matchedCat.name}'`);
  if (matchedAcc) toolParts.push(`account='${matchedAcc.name}'`);
  if (daysWindow) toolParts.push(`lastDays=${daysWindow}`);
  if (minRupees !== null) toolParts.push(`minAmount=${formatMoney(minRupees)}`);
  if (wantUncat) toolParts.push('uncategorized=true');
  if (tokens.length > 0) toolParts.push(`keyword='${tokens.join(' ')}'`);

  const toolDescription = `filterTransactions(${toolParts.join(', ') || 'allNonTransfer'})`;
  const totalMinor = filtered.reduce((acc, tx) => acc + Math.abs(tx.amountMinor), 0);

  return {
    toolDescription,
    totalMinor,
    matches: filtered.slice(0, 25),
    answer: `Found ${filtered.length} matching transactions totaling ${formatMoney(totalMinor)}.`,
  };
}
