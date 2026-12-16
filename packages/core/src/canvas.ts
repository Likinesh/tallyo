import { addMoney, subtractMoney } from './money.js';
import type { Budget, Category, Transaction } from './types.js';

/** Default housing/rent category names excluded from routine daily burn rate. */
export const DEFAULT_HOUSING_CATEGORY_NAMES: readonly string[] = [
  '1RK GGN',
  'Noida PG',
  'Rent',
  'Rent & PG',
  'Housing',
  'PG / Hostel',
  'Rent & Maintenance',
];

const RENT_PG_CATEGORY_ID = '0192f0c4-0000-7000-8000-000000000301';

function isHousingRentCategory(
  cat: Category | undefined,
  housingNamesLower: ReadonlySet<string>,
): boolean {
  if (!cat) return false;
  if (cat.id === RENT_PG_CATEGORY_ID) return true;
  return housingNamesLower.has(cat.name.trim().toLowerCase());
}

const DEFAULT_PALETTE = [
  '#4F46E5',
  '#2563EB',
  '#F59E0B',
  '#14B8A6',
  '#0EA5E9',
  '#EC4899',
  '#8B5CF6',
  '#F43F5E',
  '#22C55E',
  '#64748B',
] as const;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Category spending share item in the Expense Canvas. */
export interface CanvasCategoryShare {
  categoryId: string | null;
  categoryName: string;
  color: string;
  spentMinor: number;
  sharePercent: number;
  transactionCount: number;
}

/** Monthly comparison card metrics in the Expense Canvas. */
export interface CanvasMonthCard {
  month: string;
  label: string;
  shortLabel: string;
  totalSpentMinor: number;
  livingRoutineMinor: number;
  housingSpentMinor: number;
  calendarDays: number;
  startDate: string;
  endDate: string;
  dailyAvgExclRentMinor: number;
  transactionCount: number;
  highestCategoryName: string | null;
  highestCategoryMinor: number;
}

/** Daily peak / top-spend summary entry. */
export interface CanvasDaySpend {
  occurredOn: string;
  spentMinor: number;
}

/** Enriched expense ledger row with same-day continuation and day-total markers. */
export interface CanvasLedgerRow {
  transaction: Transaction;
  categoryName: string;
  categoryColor: string;
  occurredOn: string;
  amountSpentMinor: number;
  isSameDayContinuation: boolean;
  dayTotalMinor: number | null;
}

/** Budget target vs. actual spending comparison row per category. */
export interface CanvasBudgetRow {
  categoryId: string;
  categoryName: string;
  color: string;
  actualSpentMinor: number;
  targetMinor: number;
  varianceMinor: number;
  percentUsed: number | null;
}

/** Housing/lease payment entry for the Housing & Leases tab. */
export interface CanvasHousingPayment {
  transaction: Transaction;
  residenceName: string;
  description: string;
  amountSpentMinor: number;
  occurredOn: string;
}

/** Complete pure analytics snapshot for the Monthly Expense Tracker Canvas. */
export interface ExpenseCanvasAnalytics {
  scopeMonth: string;
  availableMonths: string[];
  kpis: {
    totalSpentMinor: number;
    housingSpentMinor: number;
    routineLivingSpentMinor: number;
    startDate: string | null;
    endDate: string | null;
    calendarDays: number;
    dailyAverageExclRentMinor: number;
    highestCategory: CanvasCategoryShare | null;
    peakDay: CanvasDaySpend | null;
    loggedDatesCount: number;
    transactionCount: number;
  };
  monthlyComparison: CanvasMonthCard[];
  categoryShares: CanvasCategoryShare[];
  topDailySpends: CanvasDaySpend[];
  ledgerRows: CanvasLedgerRow[];
  budgetComparison: CanvasBudgetRow[];
  housingPayments: CanvasHousingPayment[];
  totalHousingMinor: number;
}

function parseDateUtcMs(dateStr: string): number {
  const [y = 2026, m = 1, d = 1] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function diffDaysInclusive(startDate: string, endDate: string): number {
  const msPerDay = 86_400_000;
  const diff = Math.round((parseDateUtcMs(endDate) - parseDateUtcMs(startDate)) / msPerDay);
  return diff >= 0 ? diff + 1 : 1;
}

function formatMonthLabels(monthKey: string): { label: string; shortLabel: string } {
  const [yStr = '2026', mStr = '01'] = monthKey.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const full = FULL_MONTHS[mIdx] ?? monthKey;
  const short = SHORT_MONTHS[mIdx] ?? mStr;
  return {
    label: `${full} ${yStr}`,
    shortLabel: `${short} '${yStr.slice(-2)}`,
  };
}

function resolveColor(cat: Category | undefined, fallbackIdx: number): string {
  if (cat?.color) return cat.color;
  return DEFAULT_PALETTE[fallbackIdx % DEFAULT_PALETTE.length] ?? '#4F46E5';
}

function computeScopeSummary(
  expenses: readonly Transaction[],
  categoryMap: ReadonlyMap<string, Category>,
  housingNamesLower: ReadonlySet<string>,
) {
  let totalSpentMinor = 0;
  let housingSpentMinor = 0;
  let startDate: string | null = null;
  let endDate: string | null = null;

  const byDay = new Map<string, number>();
  const byCat = new Map<string, { cat: Category | undefined; spentMinor: number; count: number }>();

  for (const tx of expenses) {
    const absMinor = Math.abs(tx.amountMinor);
    totalSpentMinor = addMoney(totalSpentMinor, absMinor);

    if (!startDate || tx.occurredOn < startDate) startDate = tx.occurredOn;
    if (!endDate || tx.occurredOn > endDate) endDate = tx.occurredOn;

    byDay.set(tx.occurredOn, addMoney(byDay.get(tx.occurredOn) ?? 0, absMinor));

    const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
    if (isHousingRentCategory(cat, housingNamesLower)) {
      housingSpentMinor = addMoney(housingSpentMinor, absMinor);
    }

    const catKey = tx.categoryId ?? '__uncategorized__';
    const prev = byCat.get(catKey);
    if (prev) {
      prev.spentMinor = addMoney(prev.spentMinor, absMinor);
      prev.count += 1;
    } else {
      byCat.set(catKey, { cat, spentMinor: absMinor, count: 1 });
    }
  }

  const routineLivingSpentMinor = subtractMoney(totalSpentMinor, housingSpentMinor);
  const calendarDays = startDate && endDate ? diffDaysInclusive(startDate, endDate) : 0;
  const dailyAverageExclRentMinor =
    calendarDays > 0 ? Math.round(routineLivingSpentMinor / calendarDays) : 0;

  let colorIdx = 0;
  const categoryShares: CanvasCategoryShare[] = [...byCat.entries()]
    .map(([key, entry]) => {
      const sharePercent =
        totalSpentMinor > 0 ? Number(((entry.spentMinor / totalSpentMinor) * 100).toFixed(1)) : 0;
      const color = resolveColor(entry.cat, colorIdx++);
      return {
        categoryId: key === '__uncategorized__' ? null : key,
        categoryName: entry.cat?.name ?? 'Uncategorized',
        color,
        spentMinor: entry.spentMinor,
        sharePercent,
        transactionCount: entry.count,
      };
    })
    .sort((a, b) => b.spentMinor - a.spentMinor);

  const topDailySpends: CanvasDaySpend[] = [...byDay.entries()]
    .map(([occurredOn, spentMinor]) => ({ occurredOn, spentMinor }))
    .sort((a, b) => b.spentMinor - a.spentMinor || b.occurredOn.localeCompare(a.occurredOn));

  return {
    totalSpentMinor,
    housingSpentMinor,
    routineLivingSpentMinor,
    startDate,
    endDate,
    calendarDays,
    dailyAverageExclRentMinor,
    highestCategory: categoryShares[0] ?? null,
    peakDay: topDailySpends[0] ?? null,
    loggedDatesCount: byDay.size,
    transactionCount: expenses.length,
    categoryShares,
    topDailySpends: topDailySpends.slice(0, 5),
    byDay,
  };
}

/** Build complete pure analytics for the Monthly Expense Tracker Canvas (integer minor units). */
export function buildExpenseCanvasAnalytics(params: {
  transactions: readonly Transaction[];
  categories: readonly Category[];
  budgets: readonly Budget[];
  scopeMonth?: string | 'ALL';
  housingCategoryNames?: readonly string[];
}): ExpenseCanvasAnalytics {
  const scopeMonth = params.scopeMonth && params.scopeMonth !== 'ALL' ? params.scopeMonth : 'ALL';
  const housingSet = new Set(
    (params.housingCategoryNames ?? DEFAULT_HOUSING_CATEGORY_NAMES).map((n) =>
      n.trim().toLowerCase(),
    ),
  );

  const categoryMap = new Map<string, Category>();
  for (const c of params.categories) {
    if (c.deletedAt === null) {
      categoryMap.set(c.id, c);
    }
  }

  // Only non-deleted, non-transfer expense transactions belong on the expense tracker canvas
  const allExpenses = params.transactions.filter(
    (tx) => tx.deletedAt === null && tx.transferGroupId === null && tx.amountMinor < 0,
  );

  const monthGroups = new Map<string, Transaction[]>();
  for (const tx of allExpenses) {
    const m = tx.occurredOn.slice(0, 7);
    const list = monthGroups.get(m);
    if (list) {
      list.push(tx);
    } else {
      monthGroups.set(m, [tx]);
    }
  }

  const availableMonths = [...monthGroups.keys()].sort();
  const monthlyComparison: CanvasMonthCard[] = availableMonths.map((month) => {
    const list = monthGroups.get(month) ?? [];
    const summary = computeScopeSummary(list, categoryMap, housingSet);
    const { label, shortLabel } = formatMonthLabels(month);
    return {
      month,
      label,
      shortLabel,
      totalSpentMinor: summary.totalSpentMinor,
      livingRoutineMinor: summary.routineLivingSpentMinor,
      housingSpentMinor: summary.housingSpentMinor,
      calendarDays: summary.calendarDays,
      startDate: summary.startDate ?? `${month}-01`,
      endDate: summary.endDate ?? `${month}-01`,
      dailyAvgExclRentMinor: summary.dailyAverageExclRentMinor,
      transactionCount: summary.transactionCount,
      highestCategoryName: summary.highestCategory?.categoryName ?? null,
      highestCategoryMinor: summary.highestCategory?.spentMinor ?? 0,
    };
  });

  const scopedExpenses = scopeMonth === 'ALL' ? allExpenses : (monthGroups.get(scopeMonth) ?? []);
  const scopedSummary = computeScopeSummary(scopedExpenses, categoryMap, housingSet);

  // Sort scoped ledger newest-first, grouping same-day items sequentially
  const sortedLedger = [...scopedExpenses].sort(
    (a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.updatedAt - a.updatedAt,
  );
  const ledgerRows: CanvasLedgerRow[] = sortedLedger.map((tx, idx) => {
    const prev = sortedLedger[idx - 1];
    const next = sortedLedger[idx + 1];
    const isSameDayContinuation = prev !== undefined && prev.occurredOn === tx.occurredOn;
    const isLastOfDay = next === undefined || next.occurredOn !== tx.occurredOn;
    const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
    return {
      transaction: tx,
      categoryName: cat?.name ?? 'Uncategorized',
      categoryColor: cat?.color ?? '#64748B',
      occurredOn: tx.occurredOn,
      amountSpentMinor: Math.abs(tx.amountMinor),
      isSameDayContinuation,
      dayTotalMinor: isLastOfDay ? (scopedSummary.byDay.get(tx.occurredOn) ?? null) : null,
    };
  });

  // Budget vs actuals across categories with spend or budget targets in scope
  const budgetTargetByCat = new Map<string, number>();
  for (const b of params.budgets) {
    if (b.deletedAt !== null) continue;
    if (scopeMonth !== 'ALL' && b.month !== scopeMonth) continue;
    budgetTargetByCat.set(
      b.categoryId,
      addMoney(budgetTargetByCat.get(b.categoryId) ?? 0, b.limitMinor),
    );
  }

  const shareByCatId = new Map<string, CanvasCategoryShare>();
  for (const s of scopedSummary.categoryShares) {
    if (s.categoryId) shareByCatId.set(s.categoryId, s);
  }

  const budgetCatIds = new Set<string>([...shareByCatId.keys(), ...budgetTargetByCat.keys()]);
  let bColorIdx = 0;
  const budgetComparison: CanvasBudgetRow[] = [...budgetCatIds]
    .map((categoryId) => {
      const cat = categoryMap.get(categoryId);
      const share = shareByCatId.get(categoryId);
      const actualSpentMinor = share?.spentMinor ?? 0;
      const targetMinor = budgetTargetByCat.get(categoryId) ?? 0;
      const varianceMinor = subtractMoney(targetMinor, actualSpentMinor);
      const percentUsed =
        targetMinor > 0 ? Math.round((actualSpentMinor / targetMinor) * 100) : null;
      return {
        categoryId,
        categoryName: cat?.name ?? share?.categoryName ?? 'Uncategorized',
        color: resolveColor(cat, bColorIdx++),
        actualSpentMinor,
        targetMinor,
        varianceMinor,
        percentUsed,
      };
    })
    .sort((a, b) => b.actualSpentMinor - a.actualSpentMinor);

  const housingPayments: CanvasHousingPayment[] = sortedLedger
    .filter((tx) => {
      const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
      return isHousingRentCategory(cat, housingSet);
    })
    .map((tx) => ({
      transaction: tx,
      residenceName: tx.categoryId
        ? (categoryMap.get(tx.categoryId)?.name ?? 'Housing')
        : 'Housing',
      description: tx.merchant ?? tx.note ?? 'Rent / Housing payment',
      amountSpentMinor: Math.abs(tx.amountMinor),
      occurredOn: tx.occurredOn,
    }));

  return {
    scopeMonth,
    availableMonths,
    kpis: {
      totalSpentMinor: scopedSummary.totalSpentMinor,
      housingSpentMinor: scopedSummary.housingSpentMinor,
      routineLivingSpentMinor: scopedSummary.routineLivingSpentMinor,
      startDate: scopedSummary.startDate,
      endDate: scopedSummary.endDate,
      calendarDays: scopedSummary.calendarDays,
      dailyAverageExclRentMinor: scopedSummary.dailyAverageExclRentMinor,
      highestCategory: scopedSummary.highestCategory,
      peakDay: scopedSummary.peakDay,
      loggedDatesCount: scopedSummary.loggedDatesCount,
      transactionCount: scopedSummary.transactionCount,
    },
    monthlyComparison,
    categoryShares: scopedSummary.categoryShares,
    topDailySpends: scopedSummary.topDailySpends,
    ledgerRows,
    budgetComparison,
    housingPayments,
    totalHousingMinor: scopedSummary.housingSpentMinor,
  };
}
